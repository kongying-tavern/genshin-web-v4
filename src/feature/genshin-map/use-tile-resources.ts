import { ref, shallowReactive, shallowRef, watch } from 'vue'
import { listTileCache } from '@/api/services/assets/opfs-cache'
import {
  getMissingTiles,
  isTileMissing,
  MissingTileError,
  onMissingTileChange,
} from '@/api/services/assets/tile-availability'
import {
  onTileCacheChange,
  preloadTile,
  tileDirectory,
  TileStorageError,
} from '@/api/services/assets/tile-resource'
import {
  getScopeTileLevels,
  isScopeTileFile,
  iterateScopeTileQueries,
  TILE_ZOOM_MAPPING,
} from './core/tile-grid'
import type { ScopeTileLevel, TileScope } from './core/tile-grid'

interface ResourceLevel extends ScopeTileLevel {
  loaded: number
  bytes: number
}

interface CacheDirectory {
  level: ResourceLevel
  declaredTotal: number
  path: string
  files: Map<string, number>
  missing: Set<string>
}

function setMissing(directory: CacheDirectory, filename: string, missing: boolean) {
  if (missing && !directory.files.has(filename)) directory.missing.add(filename)
  else directory.missing.delete(filename)
  directory.level.total = directory.declaredTotal - directory.missing.size
}

function* tilesToPreload(scope: TileScope, directories: CacheDirectory[]) {
  for (const { level, files, path } of directories) {
    for (const query of iterateScopeTileQueries(scope, level)) {
      const filename = `${query.x}_${query.y}.${query.extension}`
      if (!files.has(filename) && !isTileMissing(path, filename)) yield query
    }
  }
}

export function useTileResources(selected: () => TileScope | undefined) {
  const levels = shallowRef<ResourceLevel[]>([])
  const scanning = ref(false)
  const unavailable = ref(false)
  const running = ref(false)
  const failed = ref(0)
  const writeFailed = ref(false)
  let directories: CacheDirectory[] = []
  let job: AbortController | undefined

  function cancel() {
    job?.abort()
    job = undefined
    running.value = false
  }

  watch(
    selected,
    async (scope, _, onCleanup) => {
      unavailable.value = false
      failed.value = 0
      writeFailed.value = false
      scanning.value = Boolean(scope)
      levels.value = []
      directories = []
      if (!scope) return

      const current = getScopeTileLevels(scope).map((level) => ({
        level: shallowReactive({ ...level, loaded: 0, bytes: 0 }),
        declaredTotal: level.total,
        path: tileDirectory(scope.code, level.z + TILE_ZOOM_MAPPING),
        files: new Map<string, number>(),
        missing: new Set<string>(),
        observedDuringScan: new Set<string>(),
      }))
      directories = current
      levels.value = current.map(({ level }) => level)
      const scan = new AbortController()
      const directoryFor = (path: string, filename: string) => {
        const directory = current.find((item) => item.path === path)
        return directory && isScopeTileFile(directory.level, filename) ? directory : undefined
      }
      const stopMissing = onMissingTileChange((path, filename, missing) => {
        const directory = directoryFor(path, filename)
        if (directory) setMissing(directory, filename, missing)
      })
      // 扫描目录时地图还在加载；让较新的读取、写入结果覆盖目录快照。
      const stop = onTileCacheChange((path, filename, bytes) => {
        const directory = directoryFor(path, filename)
        if (!directory) return
        if (scanning.value) directory.observedDuringScan.add(filename)
        const previousBytes = directory.files.get(filename) ?? 0
        if (bytes === null) directory.files.delete(filename)
        else directory.files.set(filename, bytes)
        directory.level.bytes += (bytes ?? 0) - previousBytes
        setMissing(directory, filename, bytes === null && isTileMissing(path, filename))
        directory.level.loaded = directory.files.size
      })
      onCleanup(() => {
        stop()
        stopMissing()
        scan.abort()
        cancel()
      })

      try {
        await Promise.all(
          current.map(async (directory) => {
            const [sizes, missing] = await Promise.all([
              listTileCache(directory.path, scan.signal),
              getMissingTiles(directory.path),
            ])
            if (scan.signal.aborted) return
            if (!sizes) {
              unavailable.value = true
              return
            }
            let scannedBytes = 0
            for (const [name, bytes] of sizes) {
              if (
                !directory.observedDuringScan.has(name) &&
                isScopeTileFile(directory.level, name)
              ) {
                directory.files.set(name, bytes)
                scannedBytes += bytes
                directory.missing.delete(name)
              }
            }
            // 已有本地文件时优先计入可用资源，避免两种缓存重叠。
            for (const filename of missing.keys()) {
              if (!directory.files.has(filename) && isScopeTileFile(directory.level, filename)) {
                directory.missing.add(filename)
              }
            }
            directory.level.total = directory.declaredTotal - directory.missing.size
            directory.level.loaded = directory.files.size
            directory.level.bytes += scannedBytes
          }),
        )
      } catch {
        if (!scan.signal.aborted) unavailable.value = true
      } finally {
        for (const directory of current) directory.observedDuringScan.clear()
        if (!scan.signal.aborted) scanning.value = false
      }
    },
    { immediate: true, flush: 'sync' },
  )

  async function preload() {
    const scope = selected()
    if (!scope || scanning.value || unavailable.value || running.value) return
    const controller = new AbortController()
    job = controller
    running.value = true
    failed.value = 0
    writeFailed.value = false
    const tiles = tilesToPreload(scope, directories)
    const consume = async () => {
      while (!controller.signal.aborted) {
        const next = tiles.next()
        if (next.done) return
        try {
          await preloadTile(next.value, controller.signal)
        } catch (error) {
          if (controller.signal.aborted) return
          if (error instanceof TileStorageError) {
            writeFailed.value = true
            controller.abort()
          } else if (!(error instanceof MissingTileError)) {
            failed.value++
          }
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: 4 }, consume))
    } finally {
      if (job === controller) {
        job = undefined
        running.value = false
      }
    }
  }

  return { levels, scanning, unavailable, running, failed, writeFailed, preload, cancel }
}
