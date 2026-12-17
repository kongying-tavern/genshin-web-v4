import assert from 'node:assert/strict'
import test from 'node:test'
import type { Locator, Page } from 'playwright'
import sharp from 'sharp'
import { deferred } from './deferred'
import { liyue, markerId, mondstadt, openMapPage, waitForState } from './map-page'

test('the Vue map page syncs actual filter selections, worker data, atlas and area routing', async (t) => {
  const { page, requests, unexpected, errors } = await openMapPage(t)
  await page.getByRole('button', { name: '过滤', exact: true }).click()
  const filter = page.getByRole('region', { name: '过滤', exact: true })
  await filter.getByRole('option', { name: 'Mint', exact: true }).click()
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
  await filter.getByRole('option', { name: 'Lotus', exact: true }).click()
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
  await filter.getByRole('button', { name: /City/ }).click()
  await filter.getByRole('option', { name: 'Liyue', exact: true }).click()
  await filter.getByRole('option', { name: 'Port', exact: true }).click()
  await waitForState(page, {
    areaId: liyue,
    markerCount: 0,
    camera: { target: [330, 545], zoom: 0 },
  })
  assert.equal(await root.getAttribute('data-map-area'), liyue)
  assert.equal(new URL(page.url()).searchParams.get('area'), liyue)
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

test('icon store hot updates refresh the atlas URL without writing to a readonly ref', async (t) => {
  const { page, viteClient, errors } = await openMapPage(t)
  const moduleUrl = '/src/stores/icon/index.ts'
  const store = await page.evaluateHandle(async (url) => {
    const { useIconStore } = (await import(url)) as typeof import('../../src/stores/icon')
    return useIconStore()
  }, moduleUrl)
  const previousUrl = await store.evaluate((icons) => icons.textureUrl)
  assert.ok(previousUrl)
  const warnings: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'warning' && message.text().includes('target is readonly')) {
      warnings.push(message.text())
    }
  })

  const module = await viteClient.moduleGraph.getModuleByUrl(moduleUrl)
  assert.ok(module)
  await viteClient.reloadModule(module)
  await page.waitForFunction(
    ({ store, previousUrl }) => store.textureUrl && store.textureUrl !== previousUrl,
    { store, previousUrl },
  )
  await waitForState(page, { atlasReady: true })
  assert.deepEqual(warnings, [])
  assert.deepEqual(errors, [])
})

test('item search spans all categories and selections within the current area', async (t) => {
  const { page, errors } = await openMapPage(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: '过滤', exact: true }).click()
  const filter = page.getByRole('region', { name: '过滤', exact: true })
  const flowers = filter.getByRole('button', { name: /Flowers/ })
  const search = filter.getByRole('textbox', { name: '搜索物品' })
  const items = filter.getByRole('listbox', { name: '物品' })
  const names = () => items.getByRole('option').allTextContents()
  const mint = items.getByRole('option', { name: 'Mint' })
  const lotus = items.getByRole('option', { name: 'Lotus' })

  await flowers.click()
  await lotus.waitFor()
  assert.deepEqual(await names(), ['Lotus'])
  const categoryWidth = (await bounds(items)).width
  await search.focus()
  await mint.waitFor()
  assert.equal(await flowers.isVisible(), false)
  assert.ok((await bounds(items)).width > categoryWidth)
  assert.equal(await search.getAttribute('aria-controls'), await items.getAttribute('id'))
  assert.deepEqual(await names(), ['Mint', 'Lotus', 'Mushroom', 'Berry', 'Apple'])
  assert.equal(await filter.getByRole('button', { name: '完成' }).count(), 0)
  await search.fill('o')
  await mint.waitFor({ state: 'hidden' })
  assert.deepEqual(await names(), ['Lotus', 'Mushroom'])
  await search.fill('e')
  await items.getByRole('option', { name: 'Berry' }).waitFor()
  assert.deepEqual(await names(), ['Berry', 'Apple'])
  await search.fill('  mINt  ')
  await mint.click()
  await waitForState(page, { markerCount: 1 })
  assert.deepEqual(await names(), ['Mint'])
  await page.keyboard.press('Escape')
  assert.equal(await flowers.getAttribute('aria-pressed'), 'true')
  await lotus.waitFor()
  assert.deepEqual(await names(), ['Lotus'])

  await filter.getByRole('button', { name: /已选物品/ }).click()
  await mint.waitFor()
  assert.equal(await mint.getAttribute('aria-selected'), 'true')
  await search.focus()
  await filter.getByRole('button', { name: '清除搜索' }).click()
  await lotus.click()
  await waitForState(page, { markerCount: 2 })
  await page.keyboard.press('Escape')
  await lotus.waitFor()
  assert.deepEqual(await names(), ['Mint', 'Lotus'])

  await page.route('**/main/api/item/get/list', (route) => {
    const { areaIdList, current } = route.request().postDataJSON()
    if (areaIdList?.[0] !== 22) return route.continue()
    const record =
      current === 1
        ? Array.from({ length: 50 }, (_, i) => ({
            id: 100 + i,
            name: `Plant ${i}`,
            typeIdList: [1],
          }))
        : [{ id: 150, name: 'Silk Flower', typeIdList: [2] }]
    return route.fulfill({
      json: { data: { record, size: 50, total: 51 } },
    })
  })
  await search.fill('Mint')
  await filter.getByRole('button', { name: /City/ }).click()
  await filter.getByRole('option', { name: 'Liyue' }).click()
  await filter.getByRole('option', { name: 'Port' }).click()
  await waitForState(page, { areaId: liyue, markerCount: 0 })
  await items.getByRole('option', { name: 'Plant 0' }).waitFor()
  assert.equal(await search.inputValue(), '')
  await items.evaluate((el) => {
    el.scrollTop = 460
  })
  await search.focus()
  await items.evaluate((el) => {
    el.scrollTop = 920
  })
  await items.getByRole('option', { name: 'Plant 22' }).click()
  assert.equal(await items.evaluate((el) => el.scrollTop), 920)
  await search.press('Escape')
  await flowers.waitFor()
  assert.equal(await items.evaluate((el) => el.scrollTop), 460)

  await search.fill('silk')
  const silk = items.getByRole('option', { name: 'Silk Flower' })
  await silk.waitFor()
  assert.deepEqual(await names(), ['Silk Flower'])
  await search.press('Enter')
  assert.equal(await silk.getAttribute('aria-selected'), 'true')
  await search.fill('Mint')
  await filter.getByText('没有匹配的物品').waitFor()
  await search.fill('silk')
  await silk.waitFor()
  await search.press('Enter')
  assert.equal(await silk.getAttribute('aria-selected'), 'false')
  assert.deepEqual(errors, [])
})

test('item search debounces committed input and clears immediately', async (t) => {
  const { page, errors } = await openMapPage(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: '过滤', exact: true }).click()
  const filter = page.getByRole('region', { name: '过滤', exact: true })
  const search = filter.getByRole('textbox', { name: '搜索物品' })
  await search.focus()
  const rows = filter.locator('.search-results [role="option"]')
  await rows.first().waitFor()
  const all = await rows.allTextContents()
  const start = Date.now()
  await page.clock.install({ time: start })
  await page.clock.pauseAt(start + 1000)

  await search.fill('m')
  await page.clock.fastForward(100)
  await search.fill('lot')
  await search.press('Enter')
  await page.clock.fastForward(199)
  assert.deepEqual(await rows.allTextContents(), all)
  assert.equal(await filter.getByRole('button', { name: '清空选择' }).isDisabled(), true)
  await page.clock.fastForward(1)
  assert.deepEqual(await rows.allTextContents(), ['Lotus'])

  await search.dispatchEvent('compositionstart')
  await search.fill('min')
  await page.clock.fastForward(300)
  assert.deepEqual(await rows.allTextContents(), ['Lotus'])
  await search.dispatchEvent('compositionend')
  await page.clock.fastForward(200)
  assert.deepEqual(await rows.allTextContents(), ['Mint'])

  await search.fill('berry')
  await search.fill('')
  assert.deepEqual(await rows.allTextContents(), all)
  await page.clock.fastForward(300)
  assert.deepEqual(await rows.allTextContents(), all)
  assert.deepEqual(errors, [])
})

test('the focused item search ring is visible on both sides', async (t) => {
  const { page } = await openMapPage(t)
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' })
  await page.getByRole('button', { name: '过滤', exact: true }).click()
  const filter = page.getByRole('region', { name: '过滤', exact: true })
  const search = filter.getByRole('textbox', { name: '搜索物品' })
  await search.focus()
  const { x, y, width, height } = await bounds(filter.locator('.menu-search'))
  // Sample the painted ring 2px outside each edge and the paper 5px away.
  const strip = await sharp(
    await page.screenshot({
      clip: { x: x - 5, y: y + height / 2, width: width + 10, height: 1 },
    }),
  )
    .greyscale()
    .raw()
    .toBuffer()
  assert.ok(strip[3] < strip[0] - 8)
  assert.ok(strip.at(-4)! < strip.at(-1)! - 8)
})

test('non-square icons fit their category, item and search result slots', async (t) => {
  const { page } = await openMapPage(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: '过滤', exact: true }).click()
  const filter = page.getByRole('region', { name: '过滤', exact: true })
  const checkIcon = async (row: Locator, width: number, height: number) => {
    const icon = row.locator('.item-icon')
    const image = icon.locator('img')
    await image.evaluate(
      async (el: HTMLImageElement, [w, h]) => {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`
        el.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
        await el.decode()
      },
      [width, height],
    )
    assert.equal(await image.evaluate((el) => getComputedStyle(el).objectFit), 'contain')
    assert.deepEqual(await bounds(image), await bounds(icon))
  }
  await checkIcon(filter.getByRole('button', { name: 'Items' }), 32, 96)
  const mint = filter.getByRole('option', { name: 'Mint' })
  await checkIcon(mint, 96, 32)
  await filter.getByRole('textbox', { name: '搜索物品' }).focus()
  await checkIcon(mint, 32, 96)
})

async function bounds(locator: Locator) {
  const box = await locator.boundingBox()
  assert.ok(box)
  return box
}

// Simulate a soft keyboard that changes the visual viewport without resizing the layout viewport.
async function setVisualViewport(page: Page, size?: { height: number; offsetTop: number }) {
  await page.evaluate((size) => {
    const viewport = window.visualViewport!
    if (size) {
      Object.defineProperties(viewport, {
        height: { value: size.height, configurable: true },
        offsetTop: { value: size.offsetTop, configurable: true },
      })
    } else {
      Reflect.deleteProperty(viewport, 'height')
      Reflect.deleteProperty(viewport, 'offsetTop')
    }
    viewport.dispatchEvent(new Event('resize'))
  }, size)
}

test('map panels animate both ways and stay interactive after an interrupted switch', async (t) => {
  const { page, errors } = await openMapPage(t)
  const nav = page.getByRole('navigation', { name: '地图菜单' })
  const toggle = nav.getByRole('button', { name: '过滤', exact: true })
  const locale = nav.getByRole('button', { name: '语言', exact: true })
  const panel = page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`)
  const localePanel = page.locator(`[id="${await locale.getAttribute('aria-controls')}"]`)
  const search = panel.getByRole('textbox', { name: '搜索物品' })

  // Inspect the transition in the browser, before Playwright waits for a stable panel.
  const toggleAndReadMotion = () =>
    toggle.evaluate(async (button: HTMLButtonElement) => {
      const panel = document.getElementById(button.getAttribute('aria-controls')!)!
      button.click()
      await Promise.resolve()
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const motion = panel
        .getAnimations()
        .find(
          (animation) =>
            animation instanceof CSSTransition && animation.transitionProperty === 'transform',
        )
      return { inert: panel.inert, easing: motion?.effect?.getTiming().easing }
    })

  const opening = await toggleAndReadMotion()
  assert.equal(opening.inert, false)
  assert.match(opening.easing ?? '', /^cubic-bezier\(/)
  await search.click({ trial: true })
  const closing = await toggleAndReadMotion()
  assert.equal(closing.inert, true)
  assert.match(closing.easing ?? '', /^cubic-bezier\(/)

  await locale.press('Enter')
  await toggle.press('Enter')
  assert.equal(await localePanel.evaluate((element) => element.hasAttribute('inert')), true)
  await search.click()
  assert.equal(await nav.locator('[aria-expanded=true]').count(), 1)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
  await localePanel.waitFor({ state: 'hidden' })
  await page.keyboard.press('Escape')
  await panel.getByRole('button', { name: '全部分类' }).waitFor()
  await search.and(page.locator(':focus')).waitFor()
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  await toggle.and(page.locator(':focus')).waitFor()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.deepEqual(await toggleAndReadMotion(), { inert: false, easing: undefined })
  assert.deepEqual(await toggleAndReadMotion(), { inert: true, easing: undefined })
  assert.deepEqual(errors, [])
})

test('both map panels slide against the navigation highlight as they crossfade', async (t) => {
  const { page, errors } = await openMapPage(t)
  const nav = page.getByRole('navigation', { name: '地图菜单' })
  const switchTo = (name: string) =>
    nav.getByRole('button', { name, exact: true }).evaluate(async (button: HTMLButtonElement) => {
      const nav = button.closest('nav')!
      const panels = [nav.querySelector('[aria-expanded=true]')!, button].map(
        (trigger) => document.getElementById(trigger.getAttribute('aria-controls')!)!,
      )
      const elements = [nav.querySelector('.nav-highlight')!, ...panels]

      // Settle the previous layout, then sample both ends of the switch in one frame.
      for (const element of elements) element.getAnimations().forEach((motion) => motion.finish())
      button.click()
      await Promise.resolve()
      const [highlight, leaving, entering] = elements.map((element) => {
        const start = element.getBoundingClientRect()
        const opacity = Number(getComputedStyle(element).opacity)
        element.getAnimations().forEach((motion) => motion.finish())
        const end = element.getBoundingClientRect()
        return {
          x: Math.sign(end.x - start.x),
          y: Math.sign(end.y - start.y),
          fade: Math.sign(Number(getComputedStyle(element).opacity) - opacity),
        }
      })
      // A quick follow-up click on the skipped panel should start on the correct side.
      const locale = nav.parentElement!.querySelector('.sider-panel--locale')!
      return { highlight, leaving, entering, localeMoving: locale.getAnimations().length > 0 }
    })

  const up = { x: 0, y: -1 }
  const down = { x: 0, y: 1 }
  const left = { x: -1, y: 0 }
  const right = { x: 1, y: 0 }
  await nav.getByRole('button', { name: '过滤' }).click()
  for (const [width, height, forward, backward] of [
    [1000, 700, down, up],
    [375, 700, right, left],
    [760, 360, down, up],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const [name, highlight, panels] of [
      ['设置', forward, backward],
      ['过滤', backward, forward],
    ] as const) {
      assert.deepEqual(await switchTo(name), {
        highlight: { ...highlight, fade: 0 },
        leaving: { ...panels, fade: -1 },
        entering: { ...panels, fade: 1 },
        localeMoving: false,
      })
    }
  }
  assert.deepEqual(errors, [])
})

test('dragging the mobile handle snaps back or dismisses without losing the filter', async (t) => {
  const { page, errors } = await openMapPage(t)
  await page.setViewportSize({ width: 375, height: 700 })
  const touch = await page.context().newCDPSession(page)
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const toggle = page.getByRole('button', { name: '过滤', exact: true })
  const filter = page.getByRole('region', { name: '过滤', exact: true })
  const handle = filter.locator('button[data-panel-handle]')
  const search = filter.getByRole('textbox', { name: '搜索物品' })
  const mint = filter.getByRole('option', { name: 'Mint', exact: true })
  const expected = { markerCount: 1, camera: { target: [120, 230] as const, zoom: 1 } }
  // The handle can pass a trial click on the first frame of the panel's spring transition.
  const settledY = () =>
    filter.evaluate(async (panel) => {
      await Promise.all(panel.getAnimations().map((motion) => motion.finished))
      return panel.getBoundingClientRect().y
    })
  await toggle.click()
  await search.fill('mint')
  await mint.click()
  await waitForState(page, expected)
  const startY = await settledY()

  const drag = async (distance: number, end: 'touchEnd' | 'touchCancel' = 'touchEnd') => {
    const box = await bounds(handle)
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + distance }],
    })
    assert.ok((await bounds(filter)).y > startY + 8)
    await touch.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] })
  }
  await drag(16)
  assert.ok(Math.abs((await settledY()) - startY) < 1)
  await drag(120, 'touchCancel')
  assert.ok(Math.abs((await settledY()) - startY) < 1)
  await drag(120)
  await filter.waitFor({ state: 'hidden' })
  await toggle.and(page.locator(':focus')).waitFor()
  await toggle.click()
  await handle.click({ trial: true })
  assert.equal(await search.inputValue(), 'mint')
  assert.equal(await mint.getAttribute('aria-selected'), 'true')
  await waitForState(page, expected)
  await touch.detach()
  assert.deepEqual(errors, [])
})

test('the default area, selected items and locale work across compact layouts', async (t) => {
  const { page, origin, errors } = await openMapPage(t)
  await page.goto(`${origin}/map`)
  await waitForState(page, { ready: true, areaId: mondstadt, atlasReady: true })
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await page.setViewportSize({ width: 320, height: 568 })
  const nav = page.getByRole('navigation')
  await nav.getByRole('button', { name: '过滤' }).click()
  const panel = page.getByRole('region', { name: '过滤' })
  const items = panel.getByRole('listbox', { name: '物品' })
  const selected = panel.getByRole('button', { name: /已选物品/ })
  const clear = panel.getByRole('button', { name: '清空选择' })
  assert.equal(await clear.isDisabled(), true)
  await panel.getByRole('button', { name: 'Items' }).press('Enter')
  await items.getByRole('option', { name: 'Mint' }).click()
  await waitForState(page, { markerCount: 1 })
  const search = panel.getByRole('textbox')
  await search.fill('Lotus')
  await items.getByRole('option', { name: 'Lotus' }).click()
  await waitForState(page, { markerCount: 2 })
  await panel.getByRole('button', { name: '清除搜索' }).click()
  assert.equal(await search.inputValue(), '')
  await selected.click()
  assert.equal(await selected.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await items.getByRole('option').allTextContents(), ['Mint', 'Lotus'])

  await page.setViewportSize({ width: 760, height: 360 })
  const rail = await bounds(nav)
  assert.ok((await bounds(panel)).x >= rail.x + rail.width)
  await clear.click()
  await waitForState(page, { markerCount: 0 })
  await panel.getByText('还没有选择物品').waitFor()
  await selected.click()
  await items.getByRole('option', { name: 'Mint' }).waitFor()

  await nav.getByRole('button', { name: '语言' }).click()
  const locale = page.getByRole('region', { name: '语言' })
  await locale.getByRole('textbox').fill('en-US')
  await locale.getByRole('option', { name: /English/ }).click()
  await nav.getByRole('button', { name: 'Filter' }).click()
  await page.getByRole('textbox', { name: 'Search items' }).waitFor()
  assert.deepEqual(errors, [])
})

test('the map menu preserves filter and camera state across layouts and closes one layer at a time', async (t) => {
  const { page, errors } = await openMapPage(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const nav = page.getByRole('navigation', { name: '地图菜单' })
  const filter = page.getByRole('region', { name: '过滤', exact: true })
  const locale = page.getByRole('region', { name: '语言', exact: true })
  const settings = page.getByRole('region', { name: '设置', exact: true })
  const filterButton = nav.getByRole('button', { name: '过滤', exact: true })
  const localeButton = nav.getByRole('button', { name: '语言', exact: true })
  const close = filter.getByRole('button', { name: '关闭', exact: true })
  const horizontalOverflow = () =>
    filter.locator('.sider-panel-body').evaluate((body) => body.scrollWidth - body.clientWidth)
  const search = filter.getByRole('textbox', { name: '搜索物品' })
  const mint = filter.getByRole('option', { name: 'Mint', exact: true })
  const areaButton = filter.getByRole('button', { name: /City/ })
  const cancel = filter.getByRole('button', { name: '取消', exact: true })
  const root = page.locator('[data-genshin-map]')
  const readCamera = () => root.evaluate((element) => JSON.parse(element.dataset.mapState!).camera)
  const camera = { target: [120, 230] as const, zoom: 1 }

  assert.deepEqual(
    (await nav.getByRole('button').allTextContents()).map((name) => name.trim()),
    ['过滤', '追踪', '语言', '设置'],
  )
  assert.equal(await nav.getByRole('button', { name: '追踪', exact: true }).isDisabled(), true)
  assert.equal(await filter.isVisible(), false)
  assert.equal(await locale.isVisible(), false)
  assert.equal(await settings.isVisible(), false)
  assert.equal(await filterButton.getAttribute('aria-expanded'), 'false')

  await root.locator(':scope > canvas').focus()
  await page.keyboard.press('Tab')
  assert.equal(await filterButton.evaluate((button) => button.matches(':focus-visible')), true)
  await page.keyboard.press('Enter')
  await filter.waitFor()
  assert.equal(await filterButton.getAttribute('aria-expanded'), 'true')
  assert.equal(await filterButton.getAttribute('aria-controls'), await filter.getAttribute('id'))
  await search.fill('mint')
  await mint.click()
  await waitForState(page, { markerCount: 1, camera })

  for (const width of [831, 832, 831]) {
    await page.setViewportSize({ width, height: 700 })
    assert.equal(await horizontalOverflow(), 0, `Filter overflows at ${width}px`)
    const navBox = await bounds(nav)
    const panelBox = await bounds(filter)
    assert.equal(await nav.count(), 1)
    if (width === 832) {
      assert.ok(panelBox.x > navBox.x + navBox.width)
      assert.equal(panelBox.y, navBox.y)
    } else {
      assert.ok(panelBox.y + panelBox.height < navBox.y)
    }
    assert.equal(await search.inputValue(), 'mint')
    assert.equal(await mint.getAttribute('aria-selected'), 'true')
    await waitForState(page, { markerCount: 1, camera })
  }

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 375, height: 700 },
  ]) {
    await page.setViewportSize(viewport)
    const panelBox = await bounds(filter)
    assert.ok(panelBox.x >= 0 && panelBox.x + panelBox.width <= viewport.width)
    for (const control of [...(await nav.getByRole('button').all()), close]) {
      const { x, y, width, height } = await bounds(control)
      assert.ok(width >= 44 && height >= 44)
      assert.ok(x >= 0 && x + width <= viewport.width)
      assert.ok(y >= 0 && y + height <= viewport.height)
    }
    await areaButton.click()
    await cancel.click()
    await cancel.waitFor({ state: 'hidden' })
    assert.equal(
      await horizontalOverflow(),
      0,
      `Filter overflows after closing areas at ${viewport.width}px`,
    )
    assert.equal(await search.inputValue(), 'mint')
  }

  const visualViewport = { height: 360, offsetTop: 20 }
  await search.focus()
  await setVisualViewport(page, visualViewport)
  for (const control of [nav, close, search, mint]) {
    const { y, height } = await bounds(control)
    assert.ok(
      y >= visualViewport.offsetTop &&
        y + height <= visualViewport.offsetTop + visualViewport.height,
    )
  }
  await mint.click()
  await waitForState(page, { markerCount: 0, camera })
  await mint.click()
  await waitForState(page, { markerCount: 1, camera })

  await search.fill('')
  const items = filter.getByRole('listbox', { name: '物品' })
  await items.hover()
  const list = await items.elementHandle()
  await page.mouse.wheel(0, 120)
  await page.waitForFunction((element) => element.scrollTop > 0, list)
  await list.dispose()
  assert.deepEqual(await readCamera(), camera)
  await search.fill('mint')

  await areaButton.click()
  await cancel.waitFor()
  const cancelBox = await bounds(cancel)
  assert.ok(cancelBox.y + cancelBox.height <= visualViewport.offsetTop + visualViewport.height)
  await cancel.click()
  await cancel.waitFor({ state: 'hidden' })
  await setVisualViewport(page)

  await areaButton.click()
  await cancel.waitFor()
  await cancel.focus()
  await page.keyboard.press('Escape')
  await cancel.waitFor({ state: 'hidden' })
  await areaButton.and(page.locator(':focus')).waitFor()
  await page.keyboard.press('Escape')
  await filter.waitFor({ state: 'hidden' })
  await filterButton.and(page.locator(':focus')).waitFor()

  await filterButton.press('Enter')
  await page.mouse.move(100, 65)
  await page.mouse.down()
  await page.mouse.move(190, 95, { steps: 8 })
  await page.mouse.up()
  await page.waitForFunction((previous) => {
    const state = document.querySelector('[data-genshin-map]')?.getAttribute('data-map-state')
    const camera = state && JSON.parse(state).camera
    return camera && JSON.stringify(camera) !== JSON.stringify(previous)
  }, camera)
  assert.equal(await filter.isVisible(), true)
  await waitForState(page, { interacting: false })
  await page.mouse.wheel(0, 160)
  await page.waitForFunction((previousZoom) => {
    const state = document.querySelector('[data-genshin-map]')?.getAttribute('data-map-state')
    return state && JSON.parse(state).camera?.zoom < previousZoom
  }, camera.zoom)
  await waitForState(page, { interacting: false })
  assert.equal(await filter.isVisible(), true)

  const beforePinch = await readCamera()
  assert.ok(beforePinch)
  const session = await page.context().newCDPSession(page)
  // Chromium places fingers above and below the center. Keep both on the exposed map.
  await session.send('Input.synthesizePinchGesture', {
    x: 190,
    y: (await bounds(filter)).y / 2,
    scaleFactor: 1.5,
    gestureSourceType: 'touch',
  })
  await session.detach()
  await page.waitForFunction(
    (previousZoom) => {
      const state = document.querySelector('[data-genshin-map]')?.getAttribute('data-map-state')
      return state && JSON.parse(state).camera?.zoom > previousZoom
    },
    beforePinch.zoom,
    { timeout: 5000 },
  )
  assert.equal(await filter.isVisible(), true)

  await localeButton.click()
  await locale.waitFor()
  await filter.waitFor({ state: 'hidden' })
  await localeButton.click()
  await locale.waitFor({ state: 'hidden' })
  await filterButton.click()
  assert.equal(await search.inputValue(), 'mint')
  await close.click()
  await filter.waitFor({ state: 'hidden' })
  await filterButton.and(page.locator(':focus')).waitFor()
  assert.deepEqual(errors, [])
})

test('settings persist from the controls and apply on pages without a settings menu', async (t) => {
  const { page, origin, errors } = await openMapPage(t)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const settings = page.getByRole('region', { name: '设置', exact: true })

  const auto = settings.getByRole('radio', { name: '跟随系统' })
  const dark = settings.getByRole('radio', { name: '深色' })
  assert.equal(
    await settings.getByRole('radio', { name: '使用默认值' }).getAttribute('aria-checked'),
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
  await settings.locator('canvas').click({ position: { x: 90, y: 90 } })
  const color = await page.waitForFunction((previous) => {
    const value = getComputedStyle(document.body).getPropertyValue('--brand').trim()
    return value !== previous && value
  }, previousColor)
  const selectedColor = await color.jsonValue()

  await page.getByRole('button', { name: '语言', exact: true }).click()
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
    await page.getByRole('button', { name: '设置', exact: true }).click()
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
    await page.getByRole('button', { name: '设置', exact: true }).click()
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

test('tile coverage fills whole squares row by row and recounts them on resize', async (t) => {
  const { page } = await openMapPage(t, {
    systemTiles: { 'island-base': { code: 'island', size: [4096, 4096] } },
  })
  const cacheTile = (x: number, y: number) =>
    page.evaluate(
      async ({ x, y }) => {
        const source = '/src/api/services/assets/tile-resource.ts'
        const { preloadTile } = (await import(
          source
        )) as typeof import('../../src/api/services/assets/tile-resource')
        await preloadTile({ pathId: 'island', z: 10, x, y }, new AbortController().signal)
      },
      { x, y },
    )
  await cacheTile(0, 0)
  await page.getByRole('button', { name: '设置', exact: true }).click()
  const card = page.getByRole('region', { name: '瓦片资源管理' })
  await card.getByRole('combobox').selectOption('island')
  const bar = card.getByRole('progressbar', { name: '缩放层级 -3' })
  await card.locator('[aria-valuenow="1"][aria-valuemax="4"]').waitFor()
  await page.addStyleTag({
    content: `
      .level-row { background: #888 }
      .level-bar { --menu-accent: white; --menu-muted: black; --menu-paper: black }
    `,
  })
  const sample = async (width: number) => {
    await bar.evaluate((el: HTMLElement, width) => {
      el.style.width = `${width}px`
    }, width)
    const pixels = await sharp(await bar.screenshot({ animations: 'disabled' }))
      .greyscale()
      .raw()
      .toBuffer()
    return (x: number, y: number) => pixels[y * width + x]
  }

  // 26 × 2 squares at 25%: only the first 13 squares of the top row are filled.
  const wide = await sample(310)
  assert.equal(wide(152, 5), 255)
  assert.equal(wide(157, 5), 0)
  assert.equal(wide(5, 17), 0)

  // 24 × 2 squares: the 13th square is now empty, with no clipped square at the right.
  const narrow = await sample(293)
  assert.equal(narrow(140, 5), 255)
  assert.equal(narrow(145, 5), 0)
  assert.equal(narrow(290, 5), 136)

  await cacheTile(1, 0)
  await cacheTile(0, 1)
  const updated = await sample(293)
  assert.equal(updated(284, 5), 255)
  assert.equal(updated(140, 17), 255)
  assert.equal(updated(145, 17), 0)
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

  await page.getByRole('button', { name: '设置', exact: true }).click()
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
  await page.setViewportSize({ width: 375, height: 700 })
  await page.route('**/config/system.json', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await page.getByRole('button', { name: '设置', exact: true }).click()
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
    const taskButton = page.getByRole('button', { name: '当前有 1 个任务正在进行' })
    const tasks = page.getByRole('dialog', { name: '异步任务' })
    await taskButton.waitFor()
    await page.setViewportSize({ width: 320, height: 568 })
    await setVisualViewport(page, { height: 280, offsetTop: 0 })
    const close = page
      .getByRole('region', { name: '设置', exact: true })
      .getByRole('button', { name: '关闭', exact: true })
    const closeBox = await bounds(close)
    assert.ok(closeBox.y >= 0 && closeBox.y + closeBox.height <= 280)
    assert.equal(
      await close.evaluate((button) => {
        const { x, y, width, height } = button.getBoundingClientRect()
        return button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
      }),
      true,
    )
    await setVisualViewport(page)
    await page.setViewportSize({ width: 375, height: 700 })
    await taskButton.click()
    await tasks
      .locator('.async-task-item')
      .filter({ has: page.getByText('预加载瓦片（surface）', { exact: true }) })
      .getByText(/\d+%/)
      .waitFor()
    const triggerBox = await bounds(taskButton)
    const taskBox = await bounds(tasks)
    const nav = page.getByRole('navigation', { name: '地图菜单' })
    assert.ok(triggerBox.y < 100)
    assert.ok(taskBox.y >= triggerBox.y + triggerBox.height)
    assert.ok(taskBox.y + taskBox.height < (await bounds(nav)).y)
    await nav.getByRole('button', { name: '语言', exact: true }).click()
    await page.getByRole('region', { name: '语言', exact: true }).waitFor()
    await tasks.waitFor({ state: 'hidden' })
    await nav.getByRole('button', { name: '设置', exact: true }).click()
    await page.getByRole('switch', { name: '地图边界', exact: true }).click()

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
