import { db } from '../../../database'

const MISSING_TTL = 24 * 60 * 60 * 1000
type Listener = (path: string, filename: string, missing: boolean) => void

interface Directory {
  path: string
  namespace: string
  files: Map<string, number>
  nextExpiry: number
  timer?: ReturnType<typeof setTimeout>
  ready?: Promise<void>
}

const directories = new Map<string, Directory>()
const listeners = new Set<Listener>()

export class MissingTileError extends Error {
  override name = 'MissingTileError'
}

export function onMissingTileChange(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(path: string, filename: string, missing: boolean) {
  for (const listener of listeners) listener(path, filename, missing)
}

function scheduleExpiry(dir: Directory, expiresAt: number) {
  if (expiresAt >= dir.nextExpiry) return
  clearTimeout(dir.timer)
  dir.nextExpiry = expiresAt
  dir.timer = setTimeout(() => expire(dir), Math.min(MISSING_TTL, expiresAt - Date.now()))
}

function expire(dir: Directory) {
  clearTimeout(dir.timer)
  dir.nextExpiry = Infinity
  const now = Date.now()
  let next = Infinity
  for (const [name, expiresAt] of dir.files) {
    if (expiresAt <= now) {
      dir.files.delete(name)
      notify(dir.path, name, false)
    } else {
      next = Math.min(next, expiresAt)
    }
  }
  scheduleExpiry(dir, next)
}

async function hydrate(dir: Directory) {
  // 读取并清理过期记录使用同一事务，避免删除其他页面刚写入的记录。
  try {
    await db.transaction('rw', db.kv, async () => {
      const rows = await db.kv.where('namespace').equals(dir.namespace).toArray()
      const now = Date.now()
      const expired: string[] = []
      for (const { key, value } of rows) {
        if (typeof value === 'number' && Number.isFinite(value) && value > now) {
          dir.files.set(key.slice(dir.namespace.length + 1), value)
          scheduleExpiry(dir, value)
        } else {
          expired.push(key)
        }
      }
      if (expired.length) await db.kv.bulkDelete(expired)
    })
  } catch {
    // 本地数据库不可用时，仍然在当前会话中记住探测结果。
  }
}

async function getDirectory(path: string) {
  let dir = directories.get(path)
  if (!dir) {
    dir = { path, namespace: `missing-tile:${path}`, files: new Map(), nextExpiry: Infinity }
    directories.set(path, dir)
    dir.ready = hydrate(dir)
  }
  await dir.ready
  if (dir.nextExpiry <= Date.now()) expire(dir)
  return dir
}

/** 只在首次访问该资源层级时读取数据库。返回的清单持续反映发现和到期。 */
export async function getMissingTiles(path: string): Promise<ReadonlyMap<string, number>> {
  return (await getDirectory(path)).files
}

export function isTileMissing(path: string, filename: string): boolean {
  const dir = directories.get(path)
  if (!dir) return false
  if (dir.nextExpiry <= Date.now()) expire(dir)
  return dir.files.has(filename)
}

export async function recordMissingTile(path: string, filename: string) {
  const dir = await getDirectory(path)
  const expiresAt = Date.now() + MISSING_TTL
  const known = dir.files.has(filename)
  dir.files.set(filename, expiresAt)
  scheduleExpiry(dir, expiresAt)
  if (!known) notify(path, filename, true)
  const key = `${dir.namespace}/${filename}`
  await db.kv.put({ key, namespace: dir.namespace, value: expiresAt }).catch(() => {})
}

export async function clearMissingTile(path: string, filename: string) {
  const dir = await getDirectory(path)
  const expiresAt = dir.files.get(filename)
  if (expiresAt === undefined) return
  dir.files.delete(filename)
  if (dir.files.size === 0) {
    clearTimeout(dir.timer)
    dir.nextExpiry = Infinity
  }
  notify(path, filename, false)
  const key = `${dir.namespace}/${filename}`
  await db
    .transaction('rw', db.kv, async () => {
      if ((await db.kv.get(key))?.value === expiresAt) await db.kv.delete(key)
    })
    .catch(() => {})
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    for (const dir of directories.values()) clearTimeout(dir.timer)
  })
}
