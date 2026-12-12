import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { markerId, openMapPage, waitForState } from './map-page'

async function openMarkers(t: TestContext, mobile = false) {
  const { page, errors, unexpected } = await openMapPage(t)
  t.after(() => {
    assert.deepEqual(errors, [])
    assert.deepEqual(unexpected, [])
  })
  await page.emulateMedia({ colorScheme: mobile ? 'dark' : 'light', reducedMotion: 'reduce' })
  if (mobile) await page.setViewportSize({ width: 375, height: 700 })
  const toggle = page.getByRole('button', { name: '过滤', exact: true })
  const filter = page.getByRole('region', { name: '过滤', exact: true })
  await toggle.click()
  await filter.getByRole('option', { name: 'Mint' }).click()
  await filter.getByRole('option', { name: 'Lotus' }).click()
  await waitForState(page, { markerCount: 2 })
  const popup = page.getByRole('dialog', { name: 'Windrise' })
  return { page, toggle, filter, popup }
}

test('marker details follow the selected point, isolate media and close one layer at a time', async (t) => {
  const { page, toggle, filter, popup } = await openMarkers(t)
  const canvas = page.locator('[data-genshin-map] > canvas')
  // Windrise at (100,120) + (100,200), with target (120,230) and zoom 1.
  await canvas.click({ position: { x: 660, y: 530 } })
  await popup.getByText('次日0点').waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  const initial = await popup.boundingBox()
  assert.ok(initial && initial.x >= 0 && initial.x + initial.width < 660)
  const text = await popup.innerText()
  for (const field of [
    markerId,
    '100, 120',
    'Mint',
    '×3',
    '地下',
    '从大树的背面进入。',
    '沿石阶向下。',
  ]) {
    assert.ok(text.includes(field), text)
  }
  const video = popup.getByRole('link', { name: '查看视频' })
  assert.equal(await video.getAttribute('href'), 'https://example.org/guide')

  // Intercept the browser clipboard so the test never changes the user's clipboard.
  const clipboard = await page.evaluateHandle(() => {
    let value = ''
    navigator.clipboard.writeText = async (text) => {
      value = text
    }
    return () => value
  })
  await popup.getByRole('button', { name: '复制坐标' }).click()
  assert.equal(await clipboard.evaluate((read) => read()), '100,120')
  await popup.getByRole('button', { name: '查看大图' }).click()
  const preview = page.locator('dialog:modal')
  await preview.locator('img').evaluate((image: HTMLImageElement) => image.decode())
  await page.keyboard.press('Escape')
  await preview.waitFor({ state: 'hidden' })
  await popup.waitFor()

  // Move Windrise to (360,350). Its card must move to the right so Harbor stays accessible.
  const camera = { target: [270, 320] as const, zoom: 1 }
  await page.locator('[data-genshin-map]').evaluate(async (root, camera) => {
    const entry = '/src/feature/genshin-map/index.ts'
    const { getMapControl } = (await import(
      entry
    )) as typeof import('../../src/feature/genshin-map')
    const result = getMapControl(root as HTMLElement)!.execute({ type: 'setCamera', camera })
    if (!result.ok) throw new Error(result.error.message)
  }, camera)
  await waitForState(page, { camera })
  await page.waitForFunction(() => {
    const box = document.querySelector('[data-marker-popup]')?.getBoundingClientRect()
    return (
      box && box.left > 360 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight
    )
  })
  const harbor = { position: { x: 240, y: 230 } }
  await canvas.click(harbor)
  const next = page.getByRole('dialog', { name: 'Harbor' })
  await next.getByText('沿码头向北。').waitFor()
  assert.match(await next.innerText(), /Lotus/)
  assert.match(await next.innerText(), /46\s*小时/)
  await next.getByText('40, 60', { exact: true }).waitFor()
  await next.getByRole('button', { name: '复制坐标' }).click()
  assert.equal(await clipboard.evaluate((read) => read()), '40.0001234567,60')
  await clipboard.dispose()
  assert.equal(await next.getByRole('button', { name: '查看大图' }).count(), 0)
  assert.equal(await next.getByRole('link').count(), 0)
  assert.equal(await next.locator('[src^="data:image/svg"], [href^="javascript:"]').count(), 0)

  await toggle.click()
  await next.waitFor({ state: 'hidden' })
  await page.keyboard.press('Escape')
  await next.waitFor()
  await page.keyboard.press('Escape')
  await next.waitFor({ state: 'hidden' })
  await canvas.and(page.locator(':focus')).waitFor()

  for (const dismiss of [
    () => next.getByRole('button', { name: '关闭', exact: true }).click(),
    () => canvas.click(harbor),
    () => canvas.click({ position: { x: 160, y: 100 } }),
  ]) {
    await canvas.click(harbor)
    await next.waitFor()
    await dismiss()
    await next.waitFor({ state: 'hidden' })
  }
  await canvas.click(harbor)
  await next.waitFor()
  await toggle.click()
  await filter.getByRole('option', { name: 'Lotus' }).click()
  await waitForState(page, { markerCount: 1 })
  await toggle.click()
  assert.equal(await page.locator('[data-marker-popup]').count(), 0)
})

test('touch opens a bottom panel above navigation, reveals the marker and supports swipe dismissal', async (t) => {
  const { page, toggle, popup } = await openMarkers(t, true)
  await toggle.click()
  const touch = await page.context().newCDPSession(page)
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 348, y: 530 }],
  })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await popup.getByText('次日0点').waitFor()
  await page.waitForFunction(() => {
    const root = document.querySelector<HTMLElement>('[data-genshin-map]')!
    const { camera } = JSON.parse(root.dataset.mapState!)
    const box = document.querySelector('[data-marker-popup]')?.getBoundingClientRect()
    return box && innerHeight / 2 + (320 - camera.target[1]) * 2 ** camera.zoom < box.top
  })
  const nav = await page.getByRole('navigation').boundingBox()
  const panel = await popup.boundingBox()
  assert.ok(nav && panel && panel.y + panel.height <= nav.y)
  assert.ok(panel.x >= 0 && panel.x + panel.width <= 375)
  // A marker shifted above the portrait sheet can fall outside a short landscape viewport.
  await page.setViewportSize({ width: 740, height: 360 })
  await popup.locator('[data-panel-handle]').waitFor({ state: 'detached' })
  await popup.getByRole('button', { name: '关闭', exact: true }).click({ trial: true })
  await page.setViewportSize({ width: 375, height: 700 })
  await popup.locator('[data-panel-handle]').waitFor()
  // Scrolling to the last control must leave the header and handle reachable.
  await popup.getByRole('button', { name: '复制坐标' }).click({ trial: true })
  const handle = await popup.locator('button[data-panel-handle]').boundingBox()
  assert.ok(handle)
  const x = handle.x + handle.width / 2
  const y = handle.y + handle.height / 2
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x, y: y + 120 }],
  })
  const dragged = await popup.boundingBox()
  assert.ok(dragged && dragged.y > panel.y + 8, 'the panel must follow the touch gesture')
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await popup.waitFor({ state: 'hidden' })
  await touch.detach()
})
