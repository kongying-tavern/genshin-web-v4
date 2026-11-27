/// <reference lib="webworker.asynciterable" />
import { forgetDirectory, openDir, resolveDirectory } from './opfs-directory'
import type { TileCacheReply, TileCacheRequest } from './tile-cache.worker-protocol'

const scope: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope
// 与图层同时加载的瓦片数一致，打开中的句柄也占用预算。
const MAX_READERS = 64
const readers = new Map<string, FileSystemSyncAccessHandle>()
let openingReaders = 0
const operations = new Map<string, Promise<void>>()
const wantedReads = new Set<number>()
let closing = false

const releaseReader = (key: string) => {
  const reader = readers.get(key)
  if (reader) {
    readers.delete(key)
    reader.close()
  }
}

const readBytes = (reader: FileSystemSyncAccessHandle): ArrayBuffer | null => {
  const bytes = new ArrayBuffer(reader.getSize())
  if (!bytes.byteLength) return null
  let at = 0
  while (at < bytes.byteLength) {
    const count = reader.read(new Uint8Array(bytes, at), { at })
    if (!count) return null
    at += count
  }
  return bytes
}

// DOM 类型声明尚未包含支持多读者的 mode 参数。
type SharedReaderFile = FileSystemFileHandle & {
  createSyncAccessHandle(options: { mode: 'read-only' }): Promise<FileSystemSyncAccessHandle>
}

const readFromHandle = (key: string, reader: FileSystemSyncAccessHandle) => {
  readers.delete(key)
  try {
    const bytes = readBytes(reader)
    // 旧浏览器会忽略 mode 并持有独占锁，其句柄只用于本次同步读取。
    if (bytes && 'mode' in reader && reader.mode === 'read-only') readers.set(key, reader)
    return bytes
  } finally {
    if (!readers.has(key)) reader.close()
  }
}

const readTile = async (
  request: Extract<TileCacheRequest, { type: 'read' }>,
  key: string,
): Promise<ArrayBuffer | null> => {
  if (!wantedReads.has(request.id)) return null
  const cached = readers.get(key)
  if (cached) return readFromHandle(key, cached)

  const dir = await openDir(request.path)
  const file = await dir.getFileHandle(request.filename)
  if (!wantedReads.has(request.id)) return null
  if (typeof file.createSyncAccessHandle === 'function' && openingReaders < MAX_READERS) {
    if (readers.size + openingReaders >= MAX_READERS) releaseReader(readers.keys().next().value!)
    openingReaders++
    try {
      const reader = await (file as SharedReaderFile)
        .createSyncAccessHandle({ mode: 'read-only' })
        .catch(() => null)
      if (reader) {
        if (wantedReads.has(request.id)) return readFromHandle(key, reader)
        reader.close()
        return null
      }
    } finally {
      openingReaders--
    }
  }
  // 其他标签页可能正在写入，仍可用 getFile 读取上一次提交的文件。
  if (!wantedReads.has(request.id)) return null
  const snapshot = await file.getFile()
  return snapshot.size > 0 ? snapshot.arrayBuffer() : null
}

const writeTile = async (request: Extract<TileCacheRequest, { type: 'write' }>, key: string) => {
  releaseReader(key)
  const dir = await openDir(request.path)
  const file = await dir.getFileHandle(request.filename, { create: true })
  // 流关闭时原子替换，写入中断后读者仍只能看到上一次提交。
  await request.data.stream().pipeTo(await file.createWritable())
}

const invalidateTile = async (
  request: Extract<TileCacheRequest, { type: 'invalidate' }>,
  key: string,
) => {
  releaseReader(key)
  const dir = await resolveDirectory(request.path)
  const file = await (await dir.getFileHandle(request.filename)).getFile()
  // 其他页面可能已经修复同一瓦片，只移除本次解码失败的内容。
  if (file.size !== request.data.size) return
  const [current, invalid] = await Promise.all([file.arrayBuffer(), request.data.arrayBuffer()])
  const expected = new Uint8Array(invalid)
  if (new Uint8Array(current).every((byte, index) => byte === expected[index])) {
    await dir.removeEntry(request.filename)
  }
}

const listTiles = async ({ path, id }: Extract<TileCacheRequest, { type: 'list' }>) => {
  const sizes = new Map<string, number>()
  let directory: FileSystemDirectoryHandle
  try {
    directory = await resolveDirectory(path)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return sizes
    throw error
  }
  let batch: FileSystemFileHandle[] = []
  const inspect = async (handle: FileSystemFileHandle) => {
    // 中断的首次写入有可能留下一个空文件。
    try {
      const file = await handle.getFile()
      if (file.size > 0) sizes.set(handle.name, file.size)
    } catch (error) {
      // 目录遍历期间，地图可能刚移除了损坏的文件。
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error
    }
  }
  for await (const handle of directory.values()) {
    if (!wantedReads.has(id)) return null
    if (handle.kind !== 'file') continue
    batch.push(handle as FileSystemFileHandle)
    if (batch.length === 16) {
      await Promise.all(batch.map(inspect))
      batch = []
    }
  }
  await Promise.all(batch.map(inspect))
  return sizes
}

const reply = (id: number, data?: TileCacheReply['data']) =>
  scope.postMessage(
    { id, data } satisfies TileCacheReply,
    data instanceof ArrayBuffer ? [data] : [],
  )

scope.onmessage = ({ data: request }: MessageEvent<TileCacheRequest>) => {
  if (request.type === 'cancel') {
    wantedReads.delete(request.id)
    return
  }
  if (request.type === 'close') {
    closing = true
    void Promise.all(operations.values()).then(() => {
      for (const key of readers.keys()) releaseReader(key)
      reply(request.id)
      scope.close()
    })
    return
  }
  if (closing) {
    reply(request.id, null)
    return
  }
  const key = request.type === 'list' ? request.path : `${request.path}/${request.filename}`
  if (request.type === 'list' || request.type === 'read') wantedReads.add(request.id)
  // 同一文件按到达顺序读写；不同文件可以并行打开。
  const previous = operations.get(key) ?? Promise.resolve()
  const operation = previous
    .then(async () => {
      if (request.type === 'list' || request.type === 'read') {
        const result = await (
          request.type === 'list' ? listTiles(request) : readTile(request, key)
        ).catch(() => null)
        if (wantedReads.delete(request.id)) reply(request.id, result)
      } else {
        try {
          if (request.type === 'invalidate') await invalidateTile(request, key)
          else await writeTile(request, key)
          reply(request.id, true)
        } catch {
          forgetDirectory(request.path)
          reply(request.id, false)
        }
      }
    })
    .finally(() => {
      if (operations.get(key) === operation) operations.delete(key)
    })
  operations.set(key, operation)
}
