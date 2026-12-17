import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { chromiumLaunchOptions, createTestBrowser } from './chromium'

const prefix = '--disable-features='
const protections = ['AutofillAiWalletPrivatePasses', 'AutofillAmbientAutofill']

test('Windows augments the installed Playwright defaults without launching Chromium', async (t) => {
  const launch = t.mock.method(chromium, 'launch', async () => assert.fail('unexpected launch'))
  const windows = await chromiumLaunchOptions('win32')
  const linux = await chromiumLaunchOptions('linux')
  assert.equal(launch.mock.callCount(), 0)
  assert.equal(windows.channel, 'chromium')
  assert.equal(windows.executablePath, process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)
  assert.equal(linux.ignoreDefaultArgs, undefined)
  assert.deepEqual(linux.args, [
    '--enable-unsafe-swiftshader',
    '--enable-unsafe-webgpu',
    '--use-webgpu-adapter=swiftshader',
  ])
  assert.ok(Array.isArray(windows.ignoreDefaultArgs))
  assert.equal(windows.ignoreDefaultArgs.length, 1)
  const [original] = windows.ignoreDefaultArgs
  assert.ok(original.startsWith(prefix))
  const defaults = original.slice(prefix.length).split(',')
  assert.ok(defaults.includes('HttpsUpgrades'))
  assert.deepEqual(windows.args, [
    ...linux.args,
    prefix + [...new Set([...defaults, ...protections])].join(','),
  ])
})

test('Windows rejects ambiguous defaults and never filters out an already protected switch', async (t) => {
  const connection = (chromium as unknown as { _connection: { toImpl(): unknown } })._connection
  let defaults: string[] = []
  t.mock.method(connection, 'toImpl', () => ({ defaultArgs: async () => defaults }))
  await assert.rejects(chromiumLaunchOptions('win32'), /--disable-features/)
  defaults = [prefix + 'One', prefix + 'Two']
  await assert.rejects(chromiumLaunchOptions('win32'), /--disable-features/)
  defaults = [prefix + 'Other,' + protections[0]]
  const partial = await chromiumLaunchOptions('win32')
  assert.deepEqual(partial.ignoreDefaultArgs, defaults)
  assert.equal(partial.args?.at(-1), prefix + 'Other,' + protections.join(','))
  defaults = [prefix + protections.join(',')]
  const protectedOptions = await chromiumLaunchOptions('win32')
  assert.equal(protectedOptions.ignoreDefaultArgs, undefined)
  assert.ok(!protectedOptions.args?.some((arg) => arg.startsWith(prefix)))
})

test('one lazy launch serves separate contexts and closes once', async (t) => {
  const close = t.mock.fn(async () => {})
  const newContext = t.mock.fn(async () => ({}))
  const launch = t.mock.method(chromium, 'launch', async () => ({ close, newContext }))
  const browser = createTestBrowser()
  assert.equal(launch.mock.callCount(), 0)
  const mobile = { viewport: { width: 390, height: 844 } }
  const [a, b] = await Promise.all([browser.newContext(mobile), browser.newContext()])
  assert.notEqual(a, b)
  assert.equal(launch.mock.callCount(), 1)
  assert.equal(newContext.mock.callCount(), 2)
  assert.deepEqual(newContext.mock.calls[0].arguments, [mobile])
  await browser.close()
  await browser.close()
  assert.equal(close.mock.callCount(), 1)
  await assert.rejects(browser.newContext(), /已关闭/)
  assert.equal(launch.mock.callCount(), 1)
})

test('a failed launch is shared across cases without retries', async (t) => {
  const launch = t.mock.method(chromium, 'launch', async () => {
    throw new Error('mock startup failure')
  })
  const browser = createTestBrowser()
  await assert.rejects(browser.newContext(), /mock startup failure/)
  await assert.rejects(browser.newContext(), /mock startup failure/)
  await browser.close()
  assert.equal(launch.mock.callCount(), 1)
})
