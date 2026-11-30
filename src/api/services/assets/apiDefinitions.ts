import { openDir } from './opfs-directory'
export { getTile } from './tile-resource'

/**
 * 考虑到此系列接口会被高频调用，基于极致性能考虑，当前模块不接入到 alova 控制流中。
 */
const getUrlMeta = (url: string) => {
  const parts = url.replace(/^[a-z]+:\/\//i, '').split('/')
  if (!parts) {
    throw new Error(`无法匹配缓存目录: "${url}"`)
  }

  return {
    path: parts.slice(0, -1).join('/'), // 除了最后一个都是文件夹
    filename: parts[parts.length - 1], // 最后一个是文件名
  }
}

const getLockName = (dir: FileSystemDirectoryHandle, filename: string) =>
  `asset-cache:${dir.name}/${filename}`

const withCacheLock = <T>(
  dir: FileSystemDirectoryHandle,
  filename: string,
  callback: () => Promise<T>,
) => navigator.locks?.request(getLockName(dir, filename), callback) ?? callback()

const readCache = async (dir: FileSystemDirectoryHandle, filename: string) => {
  try {
    const file = await (await dir.getFileHandle(filename)).getFile()
    return file.size > 0 ? file : null
  } catch {
    return null
  }
}

const writeCache = async (dir: FileSystemDirectoryHandle, filename: string, data: Blob) => {
  try {
    await withCacheLock(dir, filename, async () => {
      if (await readCache(dir, filename)) return
      const handle = await dir.getFileHandle(filename, { create: true })
      await data.stream().pipeTo(await handle.createWritable())
    })
  } catch (error) {
    console.error('[writeCache] 写入失败:', error)
  }
}

/** 缓存优先的资源请求 */
export const getCacheableAsset = async (
  url: string,
  options?: { signal?: AbortSignal; cacheError?: boolean },
) => {
  const { signal, cacheError = false } = options ?? {}
  signal?.throwIfAborted()

  const { path, filename } = getUrlMeta(url)
  const errorFilename = `${filename}__error__.txt`
  const dir = await openDir(path)
  const cache = await withCacheLock(dir, filename, () => readCache(dir, filename))
  signal?.throwIfAborted()
  if (cache) {
    return cache
  }

  // 检测错误缓存
  if (cacheError) {
    const errorCache = await withCacheLock(dir, errorFilename, () => readCache(dir, errorFilename))
    signal?.throwIfAborted()
    if (errorCache) {
      const message = await errorCache.text()
      throw new Error(message)
    }
  }

  // 缓存 miss 的情况
  let res: Response
  try {
    res = await fetch(url, {
      mode: 'cors',
      method: 'GET',
      signal,
    })
  } catch (error) {
    // 请求失败时缓存错误消息
    if (cacheError && !signal?.aborted) {
      const message = error instanceof Error ? error.message : String(error)
      const errorBlob = new Blob([message], { type: 'text/plain' })
      void writeCache(dir, errorFilename, errorBlob)
    }
    throw error
  }
  // 请求失败直接不走缓存
  if (!res.ok) {
    const message = res.statusText || '请求失败'
    if (cacheError) {
      const errorBlob = new Blob([message], { type: 'text/plain' })
      void writeCache(dir, errorFilename, errorBlob)
    }
    throw new Error(message)
  }

  const blob = await res.blob()
  signal?.throwIfAborted()

  // 不需要等待缓存写入
  void writeCache(dir, filename, blob)

  return blob
}
