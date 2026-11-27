import type { TileCacheReply, TileCacheRequest } from './tile-cache.worker-protocol'

const IDLE_TIMEOUT_MS = 30_000
const pending = new Map<number, (data: ArrayBuffer | null) => void>()
let nextId = 0
let worker: Worker | undefined
let closing: Promise<void> | undefined
let idleTimer: ReturnType<typeof setTimeout> | undefined

function stopWorker() {
  clearTimeout(idleTimer)
  globalThis.removeEventListener('pagehide', closeTileCache)
  worker?.terminate()
  worker = undefined
  for (const finish of pending.values()) finish(null)
}

function getWorker() {
  if (worker) return worker
  try {
    if (!navigator.storage?.getDirectory || typeof Worker === 'undefined') return
    const target = new Worker(new URL('./tile-cache.worker.ts', import.meta.url), {
      type: 'module',
      name: 'tile-cache',
    })
    target.onmessage = ({ data }: MessageEvent<TileCacheReply>) => {
      pending.get(data.id)?.(data.data ?? null)
    }
    target.onerror = target.onmessageerror = (event: Event) => {
      event.preventDefault()
      if (worker === target) stopWorker()
    }
    globalThis.addEventListener('pagehide', closeTileCache)
    worker = target
    return worker
  } catch {
    // Worker 不可用时，调用方仍可从网络加载。
    return
  }
}

function send(target: Worker, request: TileCacheRequest, signal?: AbortSignal) {
  clearTimeout(idleTimer)
  return new Promise<ArrayBuffer | null>((resolve) => {
    const finish = (data: ArrayBuffer | null) => {
      pending.delete(request.id)
      signal?.removeEventListener('abort', abort)
      resolve(data)
      if (worker && !closing && pending.size === 0) {
        idleTimer = setTimeout(closeTileCache, IDLE_TIMEOUT_MS)
      }
    }
    const abort = () => {
      finish(null)
      target.postMessage({ id: request.id, type: 'cancel' } satisfies TileCacheRequest)
    }
    pending.set(request.id, finish)
    signal?.addEventListener('abort', abort, { once: true })
    try {
      target.postMessage(request)
    } catch {
      stopWorker()
    }
  })
}

/** 等待已发出的写入提交，释放句柄。下次访问时再启动 Worker。 */
export function closeTileCache(): Promise<void> {
  if (closing) return closing
  if (!worker) return Promise.resolve()
  closing = send(worker, { type: 'close', id: ++nextId }).then(() => {
    stopWorker()
    closing = undefined
  })
  return closing
}

async function requestCache(request: TileCacheRequest, signal?: AbortSignal) {
  if (closing) await closing
  signal?.throwIfAborted()
  const target = getWorker()
  return target ? send(target, request, signal) : null
}

export async function readTileCache(path: string, filename: string, signal?: AbortSignal) {
  const data = await requestCache({ id: ++nextId, type: 'read', path, filename }, signal)
  signal?.throwIfAborted()
  return data ? new Blob([data]) : null
}

export async function writeTileCache(path: string, filename: string, data: Blob) {
  await requestCache({ id: ++nextId, type: 'write', path, filename, data })
}

if (import.meta.hot) import.meta.hot.dispose(closeTileCache)
