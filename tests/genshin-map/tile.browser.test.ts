import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { Page } from 'playwright'
import { openMapBrowser } from './browser'
import { deferred } from './deferred'

type Assets = typeof import('../../src/api/services/assets/apiDefinitions')
type TileResources = typeof import('../../src/api/services/assets/tile-resource')

const source = '/src/api/services/assets/apiDefinitions.ts'
const query = { pathId: 'surface', x: 1, y: 2, z: -1, zMapping: 13 }
const tilePath = '/assets/tiles_surface/12/1_2.png'
const png = readFileSync(new URL('../../src/assets/unknown.png', import.meta.url))

function load(page: Page) {
  return page.evaluate(
    async ({ source, query }) => {
      const { getTile } = (await import(source)) as Assets
      const image = await getTile(query)
      const width = image.width
      image.close()
      return width
    },
    { source, query },
  )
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
