import { invalidateTileCache, readTileCache, writeTileCache } from './opfs-cache'
import {
  clearMissingTile,
  getMissingTiles,
  isTileMissing,
  MissingTileError,
  recordMissingTile,
} from './tile-availability'

interface TileQuery {
  pathId: string
  x: number
  y: number
  z: number
  zMapping?: number
  extension?: string
}

export const tileDirectory = (pathId: string, resourceZoom: number) =>
  `${import.meta.env.VITE_SERVICE_RESOURCE_URL}/tiles_${pathId}/${resourceZoom}`

const getDirectory = ({ pathId, z, zMapping = 0 }: TileQuery) => tileDirectory(pathId, z + zMapping)
const getFilename = ({ x, y, extension = 'png' }: TileQuery) => `${x}_${y}.${extension}`

export const isKnownMissingTile = (query: TileQuery) =>
  isTileMissing(getDirectory(query), getFilename(query))

type CacheListener = (path: string, filename: string, bytes: number | null) => void
const listeners = new Set<CacheListener>()

export function onTileCacheChange(listener: CacheListener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(path: string, filename: string, bytes: number | null) {
  for (const listener of listeners) listener(path, filename, bytes)
}

async function decodeTile(blob: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const image = await createImageBitmap(blob)
  if (signal?.aborted) {
    image.close()
    signal.throwIfAborted()
  }
  return image
}

interface TileData {
  blob: Blob
  image?: ImageBitmap
  stored: Promise<boolean>
}

interface SharedTile {
  controller: AbortController
  data: Promise<TileData>
  consumers: number
}

async function loadTile(path: string, filename: string, signal: AbortSignal): Promise<TileData> {
  const [cache] = await Promise.all([readTileCache(path, filename, signal), getMissingTiles(path)])
  if (cache) {
    try {
      const image = await decodeTile(cache, signal)
      if (isTileMissing(path, filename)) await clearMissingTile(path, filename)
      notify(path, filename, cache.size)
      return { blob: cache, image, stored: Promise.resolve(true) }
    } catch {
      signal.throwIfAborted()
      notify(path, filename, null)
      await invalidateTileCache(path, filename, cache)
    }
  }
  signal.throwIfAborted()
  const url = `${path}/${filename}`
  if (isTileMissing(path, filename)) throw new MissingTileError(url)
  const res = await fetch(url, { mode: 'cors', signal })
  signal.throwIfAborted()
  if (res.status === 404 || res.status === 410) {
    await recordMissingTile(path, filename)
    throw new MissingTileError(url)
  }
  if (!res.ok) throw new Error(res.statusText || '请求失败')
  const blob = await res.blob()
  const image = await decodeTile(blob, signal)
  if (isTileMissing(path, filename)) await clearMissingTile(path, filename)
  const stored = writeTileCache(path, filename, blob).then((written) => {
    if (written) notify(path, filename, blob.size)
    return written
  })
  return { blob, image, stored }
}

const pending = new Map<string, SharedTile>()

/** 同一地址共用读取、下载、校验和写入任务，最后一位消费者离开时才取消。 */
async function useTile<T>(
  query: TileQuery,
  signal: AbortSignal | undefined,
  consume: (data: TileData) => T | Promise<T>,
) {
  signal?.throwIfAborted()
  const path = getDirectory(query)
  const filename = getFilename(query)
  const url = `${path}/${filename}`
  let shared = pending.get(url)
  if (!shared) {
    const controller = new AbortController()
    shared = { controller, data: loadTile(path, filename, controller.signal), consumers: 0 }
    pending.set(url, shared)
  }
  const task = shared
  task.consumers++
  let released = false
  function release() {
    if (released) return
    released = true
    if (--task.consumers > 0) return
    pending.delete(url)
    task.controller.abort()
    // 只有预加载或所有调用都取消时，首张解码位图没有交给图层。
    void task.data.then(
      (data) => data.image?.close(),
      () => {},
    )
  }

  let onAbort: (() => void) | undefined
  try {
    const result = task.data.then((data) => {
      signal?.throwIfAborted()
      return consume(data)
    })
    if (!signal) return await result
    const cancelled = new Promise<never>((_, reject) => {
      onAbort = () => {
        release()
        reject(signal.reason)
      }
      signal.addEventListener('abort', onAbort, { once: true })
    })
    return await Promise.race([result, cancelled])
  } finally {
    if (onAbort) signal?.removeEventListener('abort', onAbort)
    release()
  }
}

/** 图层拥有返回的位图，每位读者可独立 close。 */
export const getTile = (query: TileQuery, signal?: AbortSignal): Promise<ImageBitmap> =>
  useTile(query, signal, (data) => {
    const image = data.image
    data.image = undefined
    return image ?? decodeTile(data.blob, signal)
  })

export class TileStorageError extends Error {}

export async function preloadTile(query: TileQuery, signal: AbortSignal) {
  await useTile(query, signal, async (data) => {
    if (!(await data.stored)) throw new TileStorageError('无法写入瓦片缓存')
  })
}
