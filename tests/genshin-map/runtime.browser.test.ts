import assert from 'node:assert/strict'
import test from 'node:test'
import type { Page } from 'playwright'
import sharp from 'sharp'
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
