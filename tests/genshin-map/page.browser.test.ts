import assert from 'node:assert/strict'
import test from 'node:test'
import type { Locator } from 'playwright'
import { deferred } from './deferred'
import { liyue, markerId, mondstadt, openMapPage, waitForState } from './map-page'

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

test('the four debug switches update the map layers independently and persist on reload', async (t) => {
  const { page, errors } = await openMapPage(t, { waitForMarkerData: false })
  const openSettings = async () => {
    await page.locator('.collapse-button').click()
    await page.locator('.sider-button').filter({ hasText: '设置' }).click()
    await page.getByRole('switch', { name: '底图瓦片', disabled: false }).waitFor()
  }
  const switches = ['底图瓦片', '瓦片网格', '瓦片索引', '地图边界'].map((name) =>
    page.getByRole('switch', { name, exact: true }),
  )
  const checked = () => Promise.all(switches.map((control) => control.isChecked()))
  await openSettings()
  assert.deepEqual(await checked(), [true, false, false, false])

  // Observe the sublayers submitted by the mounted map, including bounds outside the viewport.
  const rendered = await page.evaluateHandle(async (entry) => {
    const { GenshinTileLayer } = (await import(
      entry
    )) as typeof import('../../src/feature/genshin-map/layers/genshin-tile-layer')
    const render = GenshinTileLayer.prototype.renderLayers
    const observed = { ids: [] as string[] }
    GenshinTileLayer.prototype.renderLayers = function () {
      const layers = render.call(this)
      observed.ids = layers
        .filter((layer) => layer.props.visible)
        .map((layer) => layer.id)
        .sort()
      return layers
    }
    return observed
  }, '/src/feature/genshin-map/layers/genshin-tile-layer/index.ts')
  const toggle = async (control: Locator, ids: string[]) => {
    await control.click()
    await page.waitForFunction(
      ({ rendered, expected }) => JSON.stringify(rendered.ids) === JSON.stringify(expected),
      { rendered, expected: ids },
    )
  }
  const [tiles, grid, index, bounds] = switches
  await toggle(grid, ['tiles-layout', 'tiles-surface/png'])
  await toggle(tiles, ['tiles-layout'])
  await toggle(index, ['tiles-labels', 'tiles-layout'])
  await toggle(bounds, ['tiles-bounds', 'tiles-labels', 'tiles-layout'])

  await page.reload()
  await openSettings()
  assert.deepEqual(await checked(), [false, true, true, true])
  assert.deepEqual(errors, [])
})

test('tile settings preload one file per tile code and index across areas and restore progress after reload', async (t) => {
  const ruins = 'A:RU:RUINS'
  const chamber = 'A:RU:CHAMBER'
  const {
    page,
    requests: paths,
    errors,
  } = await openMapPage(t, {
    systemTiles: {
      [ruins]: { extend: 'ruins-floor', tilesOffset: [-256, -128], size: [768, 384] },
      [chamber]: { extend: 'ruins-floor', tilesOffset: [768, 0], size: [256, 256] },
      'ruins-floor': { extend: 'ruins-base' },
      'ruins-base': { code: 'ruins' },
      'island-base': { code: 'island', size: [256, 256] },
    },
  })
  assert.equal(paths.has('/config/system.json'), false)
  const requests: string[] = []
  const failedTile = '13/1_0.png'
  const missingTile = '13/3_0.png'
  const catalog = deferred<void>()
  await page.route(
    '**/config/system.json',
    async (route) => {
      await catalog.promise
      await route.continue()
    },
    { times: 1 },
  )
  await page.route('**/tiles_ruins/**', async (route) => {
    const tile = new URL(route.request().url()).pathname.split('/tiles_ruins/')[1]
    const fail = tile === failedTile && !requests.includes(tile)
    requests.push(tile)
    if (fail) await route.fulfill({ status: 503 })
    else if (tile === missingTile) await route.fulfill({ status: 404 })
    else await route.continue()
  })

  const card = page.getByRole('region', { name: '瓦片资源管理' })
  const scope = card.getByRole('combobox')
  const preload = card.getByRole('button', { name: '预加载', exact: true })
  const levels = card.getByRole('progressbar')
  const readLevels = () =>
    levels.evaluateAll((bars) =>
      bars.map((bar) => [
        Number(bar.getAttribute('aria-valuenow')),
        Number(bar.getAttribute('aria-valuemax')),
      ]),
    )
  const openCard = async () => {
    await page.locator('.collapse-button').click()
    await page.locator('.sider-button').filter({ hasText: '设置' }).click()
    await card.waitFor()
  }

  await page.setViewportSize({ width: 375, height: 700 })
  await openCard()
  const height = () => card.evaluate((element) => element.getBoundingClientRect().height)
  const loadingHeight = await height()
  const placeholderBars = await card.locator('.level-bar.skeleton').count()
  catalog.resolve()
  assert.equal(placeholderBars, 4)
  assert.equal(await scope.inputValue(), 'surface')
  assert.deepEqual(
    (await scope.getByRole('option').allTextContents()).map((s) => s.trim()).sort(),
    ['island', 'ruins', 'surface'],
  )
  assert.equal(paths.has('/config/system.json'), true)
  await card
    .locator('[role="progressbar"][aria-valuenow]:not([aria-valuenow="0"])')
    .first()
    .waitFor()
  assert.equal(await height(), loadingHeight)
  await scope.selectOption('ruins')
  await preload.click()
  const retry = card.getByRole('button', { name: '重试失败瓦片' })
  await retry.waitFor()
  assert.deepEqual(await readLevels(), [
    [4, 4],
    [4, 4],
    [5, 5],
    [5, 6],
  ])
  const expected: string[] = []
  for (const z of [10, 11, 12, 13]) {
    for (const x of z === 13 ? [-1, 0, 1] : [-1, 0]) {
      for (const y of [-1, 0]) expected.push(`${z}/${x}_${y}.png`)
    }
  }
  expected.push('12/1_0.png', '13/3_0.png')
  assert.deepEqual([...requests].sort(), expected.sort())
  await retry.click()
  await preload.waitFor()
  assert.deepEqual(await readLevels(), [
    [4, 4],
    [4, 4],
    [5, 5],
    [6, 6],
  ])
  assert.equal(await preload.isDisabled(), true)
  assert.equal(await height(), loadingHeight)
  assert.equal(requests.length, expected.length + 1)
  assert.equal(requests.at(-1), failedTile)
  assert.equal(await page.locator('[data-genshin-map]').getAttribute('data-map-area'), mondstadt)

  await page.reload()
  await openCard()
  await scope.selectOption('ruins')
  await card.locator('[role="progressbar"][aria-valuenow="6"][aria-valuemax="6"]').waitFor()
  assert.equal(await preload.isDisabled(), true)
  assert.equal(requests.length, expected.length + 1)
  assert.deepEqual(errors, [])
})

test('tile settings show estimated totals and update each level as its cache scan finishes', async (t) => {
  const { page, errors } = await openMapPage(t, {
    systemTiles: { 'island-base': { code: 'island', size: [1024, 1024] } },
  })
  const scans = await page.evaluateHandle(async () => {
    const resourceUrl = '/src/api/services/assets/tile-resource.ts'
    const availabilityUrl = '/src/api/services/assets/tile-availability.ts'
    const { preloadTile, tileDirectory } = (await import(
      resourceUrl
    )) as typeof import('../../src/api/services/assets/tile-resource')
    const { recordMissingTile } = (await import(
      availabilityUrl
    )) as typeof import('../../src/api/services/assets/tile-availability')
    await preloadTile({ pathId: 'island', z: 12, x: 0, y: 0 }, new AbortController().signal)
    await recordMissingTile(tileDirectory('island', 13), '3_3.png')

    // Hold only the four directory listings. Releasing one runs its real OPFS scan.
    const waiting = new Map<string, () => void>()
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (...args) {
      const [request] = args
      if (request.type === 'list' && request.path.includes('/tiles_island/')) {
        waiting.set(request.path, () => Reflect.apply(post, this, args))
      } else {
        Reflect.apply(post, this, args)
      }
    }
    return {
      waiting,
      release(zooms: number[]) {
        for (const z of zooms) {
          const path = tileDirectory('island', z)
          const send = waiting.get(path)
          if (!send) throw new Error(`No pending cache scan for ${path}`)
          waiting.delete(path)
          send()
        }
        if (!waiting.size) Worker.prototype.postMessage = post
      },
    }
  })

  await page.locator('.collapse-button').click()
  await page.locator('.sider-button').filter({ hasText: '设置' }).click()
  const card = page.getByRole('region', { name: '瓦片资源管理' })
  await card.getByRole('combobox').selectOption('island')
  await page.waitForFunction((gate) => gate.waiting.size === 4, scans)
  const counts = () =>
    card
      .locator('.level-count:visible:not(.skeleton)')
      .evaluateAll((labels) =>
        labels.map((label) => (label as HTMLElement).innerText.trim().replace(/\s+/g, ' ')),
      )
  const ready = card.locator('[role="progressbar"][aria-valuenow]')
  const preload = card.getByRole('button', { name: '预加载', exact: true })
  assert.deepEqual(await counts(), ['— / 预计 1', '— / 预计 1', '— / 预计 4', '— / 预计 16'])
  assert.equal(await ready.count(), 0)
  assert.deepEqual(
    await card
      .getByRole('progressbar')
      .evaluateAll((bars) => bars.map((bar) => Number(bar.getAttribute('aria-valuemax')))),
    [1, 1, 4, 16],
  )
  await card.getByText('已缓存 — / 预计 22 张', { exact: true }).waitFor()

  await scans.evaluate((gate) => gate.release([10, 11, 12]))
  await ready.nth(2).waitFor()
  assert.deepEqual(await counts(), ['0 / 1', '0 / 1', '1 / 4', '— / 预计 16'])
  assert.match(
    await card.locator('.level-bytes:visible:not(.skeleton)').nth(2).innerText(),
    /^[1-9]/,
  )
  assert.equal(await preload.isDisabled(), true)

  await scans.evaluate((gate) => gate.release([13]))
  await card.getByText('已缓存 1 / 21 张', { exact: true }).waitFor()
  assert.deepEqual(await counts(), ['0 / 1', '0 / 1', '1 / 4', '0 / 15'])
  assert.equal(await preload.isEnabled(), true)
  assert.deepEqual(errors, [])
})

test('switching areas on the same tile map keeps the current preload running', async (t) => {
  const { page, errors } = await openMapPage(t)
  await page.route('**/config/system.json', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await page.locator('.collapse-button').click()
  await page.locator('.sider-button').filter({ hasText: '设置' }).click()
  const card = page.getByRole('region', { name: '瓦片资源管理' })
  await card.getByRole('button', { name: '重试加载目录' }).click()
  const coarseTile = '**/tiles_surface/10/0_0.png'
  const release = deferred<void>()
  await page.route(coarseTile, async (route) => {
    await release.promise
    await route.continue()
  })
  const preload = card.getByRole('button', { name: '预加载', exact: true })
  const [request] = await Promise.all([page.waitForRequest(coarseTile), preload.click()])
  try {
    await page.evaluate(
      async (path) => {
        const entry = '/src/router/index.ts'
        await (await import(entry)).router.push(path)
      },
      `/map?area=${encodeURIComponent(liyue)}`,
    )
    await waitForState(page, { areaId: liyue })
    assert.equal(await card.getByRole('combobox').inputValue(), 'surface')
    assert.equal(await card.getByRole('button', { name: '取消预加载' }).isVisible(), true)
  } finally {
    release.resolve()
  }
  assert.equal((await request.response())?.status(), 200)
  await preload.waitFor()
  assert.equal(await preload.isDisabled(), true)
  assert.deepEqual(errors, [])
})
