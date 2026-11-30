import { computed, ref, shallowReactive, shallowRef, watch } from 'vue'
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
import { useAsyncStore } from '@/stores/async'
import { isScopeTileFile, iterateScopeTileQueries, TILE_ZOOM_MAPPING } from './core/tile-grid'
import type { ScopeTileLevel, TileResourceScope } from './core/tile-grid'

interface ResourceLevel extends ScopeTileLevel {
  scanState: 'scanning' | 'ready' | 'unavailable'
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

interface TilePreloadTask {
  title: string
  writeFailed: string
  loadFailed: (count: number) => string
}

function setMissing(directory: CacheDirectory, filename: string, missing: boolean) {
  if (missing && !directory.files.has(filename)) directory.missing.add(filename)
  else directory.missing.delete(filename)
  if (directory.level.scanState === 'ready') {
    directory.level.total = directory.declaredTotal - directory.missing.size
  }
}

function* tilesToPreload(scope: TileResourceScope, directories: CacheDirectory[]) {
  for (const { level, files, path } of directories) {
    for (const query of iterateScopeTileQueries(scope, level)) {
      const filename = `${query.x}_${query.y}.${query.extension}`
      if (!files.has(filename) && !isTileMissing(path, filename)) yield query
    }
  }
}

export function useTileResources(selected: () => TileResourceScope | undefined) {
  const levels = shallowRef<ResourceLevel[]>([])
  const scanning = computed(() => levels.value.some((level) => level.scanState === 'scanning'))
  const unavailable = computed(() =>
    levels.value.some((level) => level.scanState === 'unavailable'),
  )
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
      failed.value = 0
      writeFailed.value = false
      levels.value = []
      directories = []
      if (!scope) return

      const current = scope.levels.map((level) => ({
        level: shallowReactive<ResourceLevel>({
          ...level,
          scanState: 'scanning',
          loaded: 0,
          bytes: 0,
        }),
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
        if (directory.level.scanState === 'scanning') directory.observedDuringScan.add(filename)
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

      await Promise.all(
        current.map(async (directory) => {
          try {
            const [sizes, missing] = await Promise.all([
              listTileCache(directory.path, scan.signal),
              getMissingTiles(directory.path),
            ])
            if (scan.signal.aborted) return
            if (!sizes) {
              directory.level.scanState = 'unavailable'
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
            directory.level.scanState = 'ready'
          } catch {
            if (!scan.signal.aborted) directory.level.scanState = 'unavailable'
          } finally {
            directory.observedDuringScan.clear()
          }
        }),
      )
    },
    { immediate: true, flush: 'sync' },
  )

  async function preload(task?: TilePreloadTask) {
    const scope = selected()
    if (!scope || scanning.value || unavailable.value || running.value) return
    const controller = new AbortController()
    job = controller
    running.value = true
    failed.value = 0
    writeFailed.value = false
    const tiles = tilesToPreload(scope, directories)
    const tasks = task ? useAsyncStore() : undefined
    const taskId = task && tasks?.create({ title: task.title, controller })
    const total = directories.reduce((sum, { level }) => sum + level.total - level.loaded, 0)
    let completed = 0
    let progress = 0
    let loadErrors = 0
    let cacheWriteFailed = false
    if (taskId) tasks?.update(taskId, { progress: 0 })

    const consume = async () => {
      while (!controller.signal.aborted) {
        const next = tiles.next()
        if (next.done) return
        try {
          await preloadTile(next.value, controller.signal)
        } catch (error) {
          if (controller.signal.aborted) return
          if (error instanceof TileStorageError) {
            cacheWriteFailed = true
            writeFailed.value = true
            controller.abort()
            return
          } else if (!(error instanceof MissingTileError)) {
            failed.value = ++loadErrors
          }
        }
        if (taskId && total > 0 && !controller.signal.aborted) {
          const percent = Math.min(100, Math.floor((++completed / total) * 100))
          if (percent > progress) {
            progress = percent
            tasks?.update(taskId, { progress: percent / 100 })
          }
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: 4 }, consume))
      if (task && taskId && tasks) {
        if (cacheWriteFailed) tasks.fail(taskId, task.writeFailed)
        else if (controller.signal.aborted) tasks.cancel(taskId)
        else if (loadErrors) tasks.fail(taskId, task.loadFailed(loadErrors))
        else tasks.finish(taskId)
      }
    } catch (error) {
      if (taskId) tasks?.fail(taskId, error)
      throw error
    } finally {
      if (job === controller) {
        job = undefined
        running.value = false
      }
    }
  }

  return { levels, scanning, unavailable, running, failed, writeFailed, preload, cancel }
}
