import assert from 'node:assert/strict'
import test from 'node:test'
import type { Page } from 'playwright'
import { openMapBrowser } from './browser'

async function openSettings(page: Page, origin: string) {
  await page.goto(origin + '/user/123')
  await page.locator('#app[data-v-app]').waitFor({ state: 'attached' })
  const store = await page.evaluateHandle(async (moduleUrl) => {
    const { useSettingStore } = (await import(
      moduleUrl
    )) as typeof import('../../src/stores/setting')
    return useSettingStore()
  }, '/src/stores/setting/index.ts')
  await page.waitForFunction((settings) => settings.canEdit('app.theme'), store)
  return store
}

test('settings isolate accounts, inherit live device edits and protect concurrent and future values', async (t) => {
  const { page, origin } = await openMapBrowser(t)
  const first = await openSettings(page, origin)
  const secondPage = await page.context().newPage()
  const second = await openSettings(secondPage, origin)

  const edits = await first.evaluate(async (s) =>
    Promise.all([
      s.set('app.theme', 'light'),
      s.set('app.theme', 'auto'),
      s.set('app.theme', 'dark'),
    ]),
  )
  assert.deepEqual(edits, [true, true, true])
  await secondPage.waitForFunction((s) => s.theme === 'dark', second)
  const before = await second.evaluate((s) => s.revisionFor('app.theme'))
  assert.equal(before, 3)
  assert.equal(await first.evaluate((s) => s.set('app.theme', 'light')), true)
  await secondPage.waitForFunction((s) => s.theme === 'light', second)
  assert.equal(
    await second.evaluate((s, revision) => s.set('app.theme', 'auto', revision), before),
    false,
  )
  assert.equal(await second.evaluate((s) => s.theme), 'light')

  await first.evaluate((s) => s.setOwner(42))
  await page.waitForFunction((s) => s.canEdit('app.theme') && s.theme === 'light', first)
  assert.equal(await first.evaluate((s) => s.isInherited('app.theme')), true)
  assert.equal(await first.evaluate((s) => s.set('app.theme', 'auto')), true)
  await second.evaluate((s) => s.set('app.theme', 'dark'))
  assert.equal(await first.evaluate((s) => s.theme), 'auto')
  assert.equal(await first.evaluate((s) => s.reset('app.theme')), true)
  await page.waitForFunction((s) => s.isInherited('app.theme') && s.theme === 'dark', first)
  assert.equal(await first.evaluate((s) => s.set('app.locale', 'en')), true)
  await first.evaluate((s) => s.setOwner(7))
  await page.waitForFunction((s) => s.canEdit('app.locale') && s.locale === 'zh-CN', first)
  await first.evaluate((s) => s.setOwner(42))
  await page.waitForFunction((s) => s.locale === 'en', first)

  const db = await secondPage.evaluateHandle(
    async (moduleUrl) => ((await import(moduleUrl)) as typeof import('../../src/database')).db,
    '/src/database/index.ts',
  )
  await db.evaluate((database) =>
    database.userSettings.bulkPut([
      {
        ownerId: 42,
        settingKey: 'app.locale',
        mode: 'override',
        schemaVersion: 9,
        revision: 2,
        updatedAt: 100,
        settingValue: { code: 'en' },
      },
      {
        ownerId: 42,
        settingKey: 'app.brandColor',
        mode: 'override',
        schemaVersion: 1,
        revision: 1,
        updatedAt: 100,
        settingValue: { l: 2, c: 0, h: 0 },
      },
    ]),
  )
  await page.waitForFunction((s) => !s.canEdit('app.locale') && !s.canEdit('app.brandColor'), first)
  assert.deepEqual(
    await first.evaluate(async (s) => [
      s.locale,
      s.brandColor,
      await s.reset('app.locale'),
      await s.set('app.locale', 'en-US'),
      await s.reset('app.brandColor'),
      await s.set('app.theme', 'light'),
    ]),
    ['zh-CN', { l: 0.6, c: 0.1, h: 48 }, false, false, false, true],
  )
  assert.deepEqual(
    await db.evaluate(
      async (database) => (await database.userSettings.get([42, 'app.locale']))?.schemaVersion,
    ),
    9,
  )
})
