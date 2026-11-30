import assert from 'node:assert/strict'
import test from 'node:test'
import type { Page } from 'playwright'
import sharp from 'sharp'
import type { RenderRequest, RenderResult } from '../../src/stores/icon/render.worker'
import { openMapBrowser } from './browser'
import type {} from './runtime-fixture'

// Sample the rendered canvas to cover the actual GPU shaders and bitmap upload.
async function waitForPixel(page: Page, x: number, y: number, expected: number[]) {
  const deadline = Date.now() + 12_000
  let color: number[] = []
  do {
    const png = await page.locator('canvas').screenshot()
    const pixel = await sharp(png)
      .extract({ left: x, top: y, width: 1, height: 1 })
      .removeAlpha()
      .raw()
      .toBuffer()
    color = [...pixel]
    if (color.every((value, i) => Math.abs(value - expected[i]) <= 5)) return
  } while (Date.now() < deadline)
  assert.fail(`Pixel (${x}, ${y}) was ${color}, expected ${expected}`)
}

test('real Deck renders tiles, replaces placeholders, picks markers and disposes during a flight', async (t) => {
  const { page, origin } = await openMapBrowser(t)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  t.after(() => assert.deepEqual(errors, []))
  await page.route('**/__map-test', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<link rel="icon" href="data:,"><main style="position:relative;width:320px;height:256px"><canvas></canvas></main>',
    }),
  )
  await page.goto(origin + '/__map-test')
  await page.evaluate(
    async (entry) => (await import(entry)).mount(),
    '/tests/genshin-map/runtime-fixture.ts',
  )
  await page.locator('[data-map-ready="true"][data-map-area="A"]').waitFor()
  await waitForPixel(page, 20, 20, [32, 48, 96])
  await waitForPixel(page, 160, 128, [255, 200, 0])
  const canvas = page.locator('canvas')
  await canvas.hover({ position: { x: 160, y: 128 } })
  await page.waitForFunction(
    () => JSON.parse(document.querySelector('main')!.dataset.mapState!).hoveredMarkerId === 'gem',
  )
  await canvas.click({ position: { x: 160, y: 128 } })
  await page.waitForFunction(() => window.fixture.click?.marker.id === 'gem')
  await canvas.hover({ position: { x: 20, y: 20 } })
  await page.waitForFunction(
    () => JSON.parse(document.querySelector('main')!.dataset.mapState!).hoveredMarkerId === null,
  )

  await page.evaluate(() => {
    const { map, scene } = window.fixture
    const atlas = document.createElement('canvas')
    atlas.width = 132
    atlas.height = 32
    const ctx = atlas.getContext('2d')!
    ctx.fillStyle = '#e02a6e'
    ctx.fillRect(0, 0, atlas.width, atlas.height)
    const nextAtlas = {
      url: atlas.toDataURL(),
      maxStateBits: 2,
      mapping: { gem: { x: 99, y: 0, width: 32, height: 32 } },
    }
    window.fixture.scene = { ...scene, atlas: nextAtlas }
    map.setScene(window.fixture.scene)
  })
  await waitForPixel(page, 160, 128, [224, 42, 110])

  await canvas.hover({ position: { x: 220, y: 160 } })
  await page.mouse.wheel(0, -100)
  await page.waitForFunction(() => {
    const state = JSON.parse(document.querySelector('main')!.dataset.mapState!)
    return state.camera.zoom > 0.49 && !state.interacting
  })
  const beforePan = await page.evaluate(() => window.fixture.map.camera.getSnapshot())
  const box = await canvas.boundingBox()
  assert.ok(box)
  await page.mouse.move(box.x + 200, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 235, box.y + 125, { steps: 5 })
  await page.mouse.up()
  await page.waitForFunction((x) => {
    const state = JSON.parse(document.querySelector('main')!.dataset.mapState!)
    return state.camera.target[0] < x && !state.interacting
  }, beforePan.target[0])
  const final = await page.evaluate(() => {
    const { map, scene } = window.fixture
    map.camera.flyTo({ target: [350, 450], zoom: 1 }, 500)
    map.setScene({ ...scene, tileset: { ...scene.tileset, id: 'B', center: [200, 300] } })
    map.setScene({ ...scene, tileset: { ...scene.tileset, id: 'C', center: [300, 400] } })
    return map.control.execute({ type: 'getState' })
  })
  assert.ok(final.ok && final.result && 'camera' in final.result)
  assert.deepEqual(final.result.camera, { target: [300, 400], zoom: 0 })
  await waitForPixel(page, 160, 128, [224, 42, 110])
  const disposed = await page.evaluate(() => {
    const map = window.fixture.map
    map.camera.flyTo({ target: [400, 500], zoom: 2 }, 500)
    map.dispose()
    map.dispose()
    return map.control.execute({ type: 'getState' })
  })
  assert.ok(!disposed.ok && disposed.error.code === 'disposed')
  assert.equal(await page.locator('[data-genshin-map], [data-map-state]').count(), 0)
})

test(
  'the icon worker preserves atlas layout and pixels when WebGPU is unavailable',
  { timeout: 30_000 },
  async (t) => {
    const png = await sharp({
      create: { width: 4, height: 2, channels: 4, background: '#224466' },
    })
      .png()
      .toBuffer()
    const { page, origin } = await openMapBrowser(t, (request, response) => {
      if (request.url === '/') {
        response
          .writeHead(200, { 'Content-Type': 'text/html' })
          .end('<link rel="icon" href="data:,">')
      } else if (request.url === '/no-webgpu.js') {
        response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(`
        Object.defineProperty(navigator, 'gpu', { value: undefined });
        await import('/src/stores/icon/render.worker.ts');
        postMessage('ready');
      `)
      } else if (request.url === '/icon.png') {
        response.writeHead(200, { 'Content-Type': 'image/png' }).end(png)
      } else {
        response.writeHead(404).end()
      }
    })
    await page.goto(`${origin}/__map-test/`)
    const atlas = await page.evaluate(async (invokeModule) => {
      const { invokeWorker } = (await import(
        invokeModule
      )) as typeof import('../../src/utils/worker')
      const worker = new Worker('/__map-test/no-webgpu.js', { type: 'module' })
      try {
        await new Promise<void>((resolve, reject) => {
          worker.addEventListener('message', () => resolve(), { once: true })
          worker.addEventListener('error', (event) => reject(new Error(event.message)), {
            once: true,
          })
        })
        const icon = `${location.origin}/__map-test/icon.png`
        const { texture, mapping } = await invokeWorker<RenderRequest, RenderResult>(
          worker,
          {
            data: [
              { id: 1, url: icon },
              { id: 2, url: `${location.origin}/__map-test/missing.png` },
            ],
            state: [{ key: 'default', url: icon }],
            render: { size: 8 },
          },
          { timeout: 10_000 },
        )
        const bitmap = await createImageBitmap(texture)
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const context = canvas.getContext('2d')!
        context.drawImage(bitmap, 0, 0)
        bitmap.close()
        return {
          size: [canvas.width, canvas.height],
          mapping,
          pixels: [
            [12, 4],
            [4, 13],
            [4, 9],
          ].map(([x, y]) => [...context.getImageData(x, y, 1, 1).data]),
        }
      } finally {
        worker.terminate()
      }
    }, '/src/utils/worker.ts')
    assert.deepEqual(atlas.size, [17, 17])
    assert.deepEqual(atlas.mapping[1], { x: 0, y: 9, width: 8, height: 8, anchorX: 4, anchorY: 4 })
    assert.deepEqual(atlas.mapping[2], atlas.mapping[-1])
    assert.deepEqual(atlas.pixels, [
      [34, 68, 102, 255],
      [34, 68, 102, 255],
      [0, 0, 0, 0],
    ])
  },
)
