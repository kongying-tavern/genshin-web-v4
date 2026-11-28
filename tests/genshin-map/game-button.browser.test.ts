import assert from 'node:assert/strict'
import test from 'node:test'
import { openMapBrowser } from './browser'

test('game buttons cancel a touch released just outside and accept the next tap', async (t) => {
  const { page, origin } = await openMapBrowser(t)
  const touch = await page.context().newCDPSession(page)
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  await page.goto(origin + '/development/game')

  const claim = page.getByRole('button', { name: '全部领取' })
  await claim.click({ trial: true })
  const bounds = await claim.boundingBox()
  assert.ok(bounds)
  const x = bounds.x + bounds.width / 2
  const status = page.getByRole('status')
  const initial = await status.textContent()

  // Stay below the browser's scrolling threshold so it still synthesizes a tap.
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: bounds.y + 2 }],
  })
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x, y: bounds.y - 3 }],
  })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  assert.equal(await status.textContent(), initial)

  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y: bounds.y + bounds.height / 2 }],
  })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await status.filter({ hasText: '全部领取' }).waitFor()

  await page.getByRole('button', { name: '删除已读' }).press('Space')
  await status.filter({ hasText: '删除已读' }).waitFor()
})
