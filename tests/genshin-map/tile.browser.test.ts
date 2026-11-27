import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { Page } from 'playwright'
import { openMapBrowser } from './browser'
import { deferred } from './deferred'

type Assets = typeof import('../../src/api/services/assets/apiDefinitions')
type TileResources = typeof import('../../src/api/services/assets/tile-resource')
type ResourceStats = typeof import('../../src/feature/genshin-map/use-tile-resources')
type TileGrid = typeof import('../../src/feature/genshin-map/core/tile-grid')

const source = '/src/api/services/assets/apiDefinitions.ts'
const query = { pathId: 'surface', x: 1, y: 2, z: -1, zMapping: 13 }
const tilePath = '/assets/tiles_surface/12/1_2.png'
const png = readFileSync(new URL('../../src/assets/unknown.png', import.meta.url))

function load(page: Page, tile = query) {
  return page.evaluate(
    async ({ source, query }) => {
      const { getTile } = (await import(source)) as Assets
      const image = await getTile(query)
      const width = image.width
      image.close()
      return width
    },
    { source, query: tile },
  )
}

function preload(page: Page, tile = query) {
  return page.evaluate(async (query) => {
    const source = '/src/api/services/assets/tile-resource.ts'
    const { preloadTile } = (await import(source)) as TileResources
    await preloadTile(query, new AbortController().signal)
  }, tile)
}

function closeTileCache(page: Page) {
  return page.evaluate(
    async (source) => (await import(source)).closeTileCache(),
    '/src/api/services/assets/opfs-cache.ts',
  )
}

test(
  'cancelled tile requests can be retried immediately and reused from OPFS after reload',
  { timeout: 60_000 },
  async (t) => {
    let requests = 0
    let body = png
    const firstRequest = deferred<void>()
    const { page, origin } = await openMapBrowser(t, (req, res) => {
      if (req.url === '/tiles-test') {
        res.writeHead(200, { 'Content-Type': 'text/html' }).end('<link rel="icon" href="data:,">')
      } else if (req.url === tilePath) {
        requests++
        // Hold the first response until the client cancels the request.
        if (requests === 1) {
          firstRequest.resolve()
        } else {
          res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' }).end(body)
        }
      } else {
        res.writeHead(404).end()
      }
    })
    await page.goto(origin + '/__map-test/tiles-test')
    const pending = await page.evaluateHandle(
      async ({ source, query }) => {
        const { getTile } = (await import(source)) as Assets
        const controller = new AbortController()
        const outcome = getTile(query, controller.signal).then(
          (image) => {
            image.close()
            return 'loaded'
          },
          (error: Error) => error.name,
        )
        return { controller, outcome, getTile, query }
      },
      { source, query },
    )
    await firstRequest.promise
    const first = await pending.evaluate(async ({ controller, outcome, getTile, query }) => {
      controller.abort()
      const image = await getTile(query)
      const width = image.width
      image.close()
      return { width, cancelled: await outcome }
    })
    await pending.dispose()
    assert.equal(first.cancelled, 'AbortError')
    assert.ok(first.width > 0)
    assert.equal(requests, 2)

    // Read while the background write is queued, then verify the worker retains the read handle.
    assert.equal(await load(page), first.width)
    const stats = await page.evaluateHandle(async ({ pathId, z }) => {
      const source = '/src/feature/genshin-map/use-tile-resources.ts'
      const { useTileResources } = (await import(source)) as ResourceStats
      const grid = '/src/feature/genshin-map/core/tile-grid.ts'
      const { getScopeTileLevels } = (await import(grid)) as TileGrid
      const declaredLevels = getScopeTileLevels({
        code: pathId,
        tilesets: [
          {
            id: pathId,
            pathId,
            center: [0, 0],
            tilesOffset: [0, 0],
            size: [1536, 1536],
            extension: 'png',
          },
        ],
      })
      const { levels, scanning } = useTileResources(() => ({
        code: pathId,
        levels: declaredLevels,
      }))
      return () => {
        if (scanning.value) return null
        const { loaded, bytes } = levels.value.find((level) => level.z === z)!
        return { loaded, bytes }
      }
    }, query)
    await page.waitForFunction((read) => read() !== null, stats)
    const cachedStats = { loaded: 1, bytes: png.length }
    assert.deepEqual(await stats.evaluate((read) => read()), cachedStats)
    const worker = page.workers().find((worker) => worker.url().includes('tile-cache.worker'))
    assert.ok(worker)
    const opens = await worker.evaluateHandle(() => {
      const calls = { count: 0 }
      const file = FileSystemFileHandle.prototype
      file.createSyncAccessHandle = new Proxy(file.createSyncAccessHandle, {
        apply(open, handle, args) {
          calls.count++
          return Reflect.apply(open, handle, args)
        },
      })
      return calls
    })
    assert.equal(await load(page), first.width)
    assert.equal(await opens.evaluate((calls) => calls.count), 0)
    assert.deepEqual(await stats.evaluate((read) => read()), cachedStats)
    await opens.dispose()
    const cached = await page.evaluateHandle(async () => {
      let dir = await navigator.storage.getDirectory()
      for (const name of ['__map-test', 'assets', 'tiles_surface', '12']) {
        dir = await dir.getDirectoryHandle(name)
      }
      return dir.getFileHandle('1_2.png')
    })
    assert.equal(await cached.evaluate(async (handle) => (await handle.getFile()).size), png.length)
    assert.equal(
      await cached.evaluate(async (handle) => {
        try {
          const writer = await handle.createWritable()
          await writer.abort()
          return 'unlocked'
        } catch (error) {
          return (error as DOMException).name
        }
      }),
      'NoModificationAllowedError',
    )

    const peer = await page.context().newPage()
    await peer.goto(page.url())
    assert.equal(await load(peer), first.width)
    assert.equal(requests, 2)
    await closeTileCache(peer)
    await peer.close()

    await closeTileCache(page)
    await cached.evaluate(async (handle) => {
      const writer = await handle.createWritable()
      await writer.write('corrupt cached tile')
      await writer.close()
    })
    body = Buffer.from('invalid downloaded tile')
    await assert.rejects(load(page), /decode|image/i)
    assert.deepEqual(await stats.evaluate((read) => read()), { loaded: 0, bytes: 0 })
    await closeTileCache(page)
    const remaining = await cached.evaluate(async (handle) => {
      try {
        return await (await handle.getFile()).text()
      } catch (error) {
        if ((error as DOMException).name === 'NotFoundError') return null
        throw error
      }
    })
    assert.equal(remaining, null)
    body = png
    assert.equal(await load(page), first.width)
    assert.equal(requests, 4)
    await closeTileCache(page)
    assert.deepEqual(await stats.evaluate((read) => read()), cachedStats)
    await stats.dispose()
    await cached.dispose()
    await page.reload()
    assert.equal(await load(page), first.width)
    assert.equal(requests, 4)

    await page.addInitScript(() => {
      Object.defineProperty(window, 'Worker', { value: undefined })
    })
    await page.reload()
    assert.equal(await load(page), first.width)
    assert.equal(requests, 5)
  },
)

test('map and preload requests share a download and release their consumers independently', async (t) => {
  let requests = 0
  const requested = deferred<void>()
  const response = deferred<void>()
  const { page, origin } = await openMapBrowser(t, (req, res) => {
    if (req.url === tilePath) {
      requests++
      requested.resolve()
      void response.promise.then(() => res.writeHead(200, { 'Content-Type': 'image/png' }).end(png))
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html' }).end('<link rel="icon" href="data:,">')
    }
  })
  await page.goto(origin + '/__map-test/tiles-test')
  const handle = await page.evaluateHandle(async (query) => {
    const source = '/src/api/services/assets/tile-resource.ts'
    const { getTile, preloadTile } = (await import(source)) as TileResources
    const controller = new AbortController()
    const preload = preloadTile(query, controller.signal).then(
      () => 'loaded',
      (err: Error) => err.name,
    )
    const images = Promise.all([getTile(query), getTile(query)])
    return { controller, preload, images }
  }, query)
  await requested.promise
  assert.equal(
    await handle.evaluate(({ controller, preload }) => {
      controller.abort()
      return preload
    }),
    'AbortError',
  )
  response.resolve()
  const width = await handle.evaluate(async ({ images }) => {
    const [first, second] = await images
    first.close()
    const width = second.width
    second.close()
    return width
  })
  await handle.dispose()
  assert.ok(width > 0)
  assert.equal(await load(page), width)
  assert.equal(requests, 1)
})

test('confirmed missing tiles are skipped across reloads and checked again after 24 hours', async (t) => {
  const gone = { ...query, x: -4 }
  const gonePath = '/assets/tiles_surface/12/-4_2.png'
  const requests = new Map<string, number>()
  let restored = false
  const { page, origin } = await openMapBrowser(t, (req, res) => {
    const path = req.url!
    if (!path.startsWith('/assets/tiles_')) {
      res.writeHead(200, { 'Content-Type': 'text/html' }).end('<link rel="icon" href="data:,">')
      return
    }
    requests.set(path, (requests.get(path) ?? 0) + 1)
    res.setHeader('Cache-Control', 'no-store')
    if (!restored && (path === tilePath || path === gonePath)) {
      res.writeHead(path === tilePath ? 404 : 410).end()
    } else {
      res.writeHead(200, { 'Content-Type': 'image/png' }).end(png)
    }
  })

  const start = Date.now()
  const day = 24 * 60 * 60 * 1000
  await page.clock.setFixedTime(start)
  await page.goto(origin + '/__map-test/tiles-test')
  await assert.rejects(load(page))
  await assert.rejects(preload(page, gone))
  await assert.rejects(load(page, gone))

  assert.ok((await load(page, { ...query, y: query.y + 1 })) > 0)
  assert.ok((await load(page, { ...query, z: query.z + 1 })) > 0)
  await closeTileCache(page)
  await page.reload()
  await page.clock.setFixedTime(start + day - 1)
  await assert.rejects(preload(page))
  await assert.rejects(load(page, gone))
  assert.deepEqual(Object.fromEntries(requests), {
    [tilePath]: 1,
    [gonePath]: 1,
    '/assets/tiles_surface/12/1_3.png': 1,
    '/assets/tiles_surface/13/1_2.png': 1,
  })

  restored = true
  await page.clock.setFixedTime(start + day + 1)
  assert.ok((await load(page)) > 0)
  assert.ok((await load(page, gone)) > 0)
  assert.equal(requests.get(tilePath), 2)
  assert.equal(requests.get(gonePath), 2)
})

test('authorization, rate limiting and server errors leave a tile eligible to retry', async (t) => {
  const statuses = [403, 429, 503, 200]
  let requests = 0
  const { page, origin } = await openMapBrowser(t, (req, res) => {
    if (req.url !== tilePath) {
      res.writeHead(200, { 'Content-Type': 'text/html' }).end('<link rel="icon" href="data:,">')
      return
    }
    const status = statuses[requests++] ?? 500
    res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'image/png' })
    res.end(status === 200 ? png : undefined)
  })
  await page.goto(origin + '/__map-test/tiles-test')
  for (const status of statuses.slice(0, -1)) await assert.rejects(load(page), `HTTP ${status}`)
  assert.ok((await load(page)) > 0)
  assert.equal(requests, statuses.length)
})
