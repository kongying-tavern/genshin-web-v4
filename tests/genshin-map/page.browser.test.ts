import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import type { Page } from 'playwright'
import protobuf from 'protobufjs'
import type { MapControlState } from '../../src/feature/genshin-map/core/map-control'
import { openMapBrowser } from './browser'

const mondstadt = 'A:MD:MENGDE'
const liyue = 'A:LY:LIYUE'
const markerId = '9007199254740999'

async function waitForState(page: Page, expected: Partial<MapControlState>) {
  await page.waitForFunction((fields) => {
    const json = document.querySelector('[data-genshin-map]')?.getAttribute('data-map-state')
    if (!json) return false
    const state = JSON.parse(json)
    return Object.entries(fields).every(
      ([key, value]) => JSON.stringify(state[key]) === JSON.stringify(value),
    )
  }, expected)
}

async function openMapPage(t: TestContext) {
  const png = readFileSync(new URL('../../src/assets/unknown.png', import.meta.url))
  const markerType = protobuf
    .loadSync(
      fileURLToPath(new URL('../../src/protobuf/schema/MarkerVoList.proto', import.meta.url)),
    )
    .lookupType('kongying.MarkerVoList')
  const encoded = markerType
    .encode(
      markerType.fromObject({
        markers: [
          {
            id: markerId,
            markerTitle: 'Windrise',
            position: '100,120',
            itemList: [{ itemId: 7, iconId: 3 }],
          },
          {
            id: '20',
            markerTitle: 'Harbor',
            position: '40,60',
            itemList: [{ itemId: 8, iconId: 3 }],
          },
        ],
      }),
    )
    .finish()
  const markers = gzipSync(encoded)
  const icons = gzipSync(JSON.stringify([{ id: 3, url: '/__map-test/assets/icon.png' }]))
  const requests = new Set<string>()
  const unexpected: string[] = []
  const { page, origin } = await openMapBrowser(t, (req, res) => {
    const path = new URL(req.url!, 'http://localhost').pathname
    requests.add(path)
    const json = (data: unknown) =>
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
    const bytes = (type: string, data: Buffer) =>
      res.writeHead(200, { 'Content-Type': type }).end(data)
    if (path.startsWith('/assets/tiles_') || path === '/assets/icon.png')
      return bytes('image/png', png)
    switch (path) {
      case '/config/webapp.json':
        return json({
          tiles: {
            [mondstadt]: {
              code: 'surface',
              center: [100, 200],
              size: [2048, 2048],
              settings: { center: [20, 30], zoom: 1 },
            },
            [liyue]: {
              code: 'surface',
              center: [300, 500],
              size: [2048, 2048],
              settings: { center: [30, 45], zoom: 0 },
            },
          },
        })
      case '/main/oauth/token':
        return json({
          access_token: 'test',
          token_type: 'bearer',
          expires_in: 3600,
          scope: 'all',
          jti: 'playwright',
        })
      case '/main/api/marker_doc/list_markers':
        return bytes('application/octet-stream', markers)
      case '/main/api/icon_doc/all_bin':
        return bytes('application/octet-stream', icons)
      case '/main/api/area/get/list':
        return json({
          data: [
            { code: 'C:MD', id: 1, name: 'Mondstadt' },
            { code: mondstadt, id: 11, parentId: 1, name: 'City' },
            { code: 'C:LY', id: 2, name: 'Liyue' },
            { code: liyue, id: 22, parentId: 2, name: 'Port' },
          ],
        })
      case '/main/api/item_type/get/list_all':
        return json({ data: [{ id: 1, name: 'Items', isFinal: true }] })
      case '/main/api/item/get/list':
        return json({
          data: {
            record: [
              { id: 7, name: 'Mint', iconId: 3, typeIdList: [1] },
              { id: 8, name: 'Lotus', iconId: 3, typeIdList: [1] },
            ],
          },
        })
      default:
        unexpected.push(path)
        res.writeHead(404).end()
    }
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${origin}/map?area=${encodeURIComponent(mondstadt)}`)
  try {
    await waitForState(page, { areaId: mondstadt, ready: true, atlasReady: true, markerCount: 0 })
  } catch (error) {
    const message = (await page.locator('body').innerText()).slice(0, 800)
    throw new Error(`Map startup failed: ${[...errors, message].join('\n')}`, { cause: error })
  }
  return { page, origin, requests, unexpected, errors }
}

test('the Vue map page syncs actual filter selections, worker data, atlas and area routing', async (t) => {
  const { page, requests, unexpected, errors } = await openMapPage(t)
  await page.locator('.collapse-button').click()
  await page.getByText('Mint', { exact: true }).click()
  await waitForState(page, { markerCount: 1 })

  const root = page.locator('[data-genshin-map]')
  const current = await root.evaluateHandle(async (element, moduleUrl) => {
    const { getMapControl } = (await import(
      moduleUrl
    )) as typeof import('../../src/feature/genshin-map/core/map-control')
    const handle = getMapControl(element as HTMLElement)
    if (!handle) throw new Error('Map control missing on map root')
    return { handle, element }
  }, '/src/feature/genshin-map/index.ts')
  const list = await current.evaluate(({ handle }) =>
    handle.execute({ type: 'listMarkers', limit: 5 }),
  )
  assert.deepEqual(list, {
    ok: true,
    result: {
      markers: [{ id: markerId, name: 'Windrise', pos: [100, 120] }],
      total: 1,
      nextOffset: null,
    },
  })
  assert.equal(
    (
      await current.evaluate(
        ({ handle }, id) => handle.execute({ type: 'focusMarker', id }),
        markerId,
      )
    ).ok,
    true,
  )
  const focused = { target: [200, 320] as const, zoom: 1 }
  await waitForState(page, { camera: focused })
  await page.getByText('Lotus', { exact: true }).click()
  await waitForState(page, { markerCount: 2, camera: focused })
  const combined = await current.evaluate(({ handle }) => handle.execute({ type: 'listMarkers' }))
  assert.ok(combined.ok && combined.result && 'markers' in combined.result)
  assert.deepEqual(
    combined.result.markers.map((marker) => marker.id),
    [markerId, '20'],
  )

  const navigate = async (path: string) =>
    page.evaluate(
      async ({ moduleUrl, path }) => {
        await (await import(moduleUrl)).router.push(path)
      },
      { moduleUrl: '/src/router/index.ts', path },
    )
  await navigate(`/map?area=${encodeURIComponent(liyue)}`)
  await waitForState(page, {
    areaId: liyue,
    markerCount: 0,
    camera: { target: [330, 545], zoom: 0 },
  })
  assert.equal(await root.getAttribute('data-map-area'), liyue)
  assert.equal(
    await current.evaluate(
      ({ element }) => element === document.querySelector('[data-genshin-map]'),
    ),
    true,
  )
  await navigate('/user/123')
  await root.waitFor({ state: 'detached' })
  const stale = await current.evaluate(({ element, handle }) => ({
    marker: element.getAttribute('data-genshin-map'),
    result: handle.execute({ type: 'getState' }),
  }))
  assert.equal(stale.marker, null)
  assert.ok(!stale.result.ok && stale.result.error.code === 'disposed')
  await current.dispose()
  assert.ok([...requests].some((url) => url.startsWith('/assets/tiles_surface/')))
  assert.ok(requests.has('/assets/icon.png'))
  assert.deepEqual(unexpected, [])
  assert.deepEqual(errors, [])
})

test('settings persist from the controls and apply on pages without a settings menu', async (t) => {
  const { page, origin, errors } = await openMapPage(t)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.locator('.collapse-button').click()
  await page.locator('.sider-button').filter({ hasText: '设置' }).click()

  const auto = page.getByRole('radio', { name: '跟随系统' })
  const dark = page.getByRole('radio', { name: '深色' })
  assert.equal(
    await page.getByRole('radio', { name: '使用默认值' }).getAttribute('aria-checked'),
    'true',
  )
  await dark.click()
  await page.locator('html.dark').waitFor()
  await auto.click()
  await page.locator('html.light').waitFor()
  assert.equal(await auto.getAttribute('aria-checked'), 'true')

  const previousColor = await page.evaluate(() =>
    getComputedStyle(document.body).getPropertyValue('--brand').trim(),
  )
  await page.locator('.sider-toolbar-right canvas').click({ position: { x: 90, y: 90 } })
  const color = await page.waitForFunction((previous) => {
    const value = getComputedStyle(document.body).getPropertyValue('--brand').trim()
    return value !== previous && value
  }, previousColor)
  const selectedColor = await color.jsonValue()

  await page.locator('.sider-button').filter({ hasText: '语言' }).click()
  await page.getByRole('option', { name: /en-US/ }).click()
  await page.locator('html[lang="en-US"]').waitFor()
  await page.getByPlaceholder('Search language (name / code)').waitFor()

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(`${origin}/user/123`)
  await page.locator('html.dark[lang="en-US"]').waitFor()
  assert.equal(await page.getByRole('radio').count(), 0)
  await page.waitForFunction(
    (expected) => getComputedStyle(document.body).getPropertyValue('--brand').trim() === expected,
    selectedColor,
  )
  await page.emulateMedia({ colorScheme: 'light' })
  await page.locator('html.light[lang="en-US"]').waitFor()
  assert.deepEqual(errors, [])
})
