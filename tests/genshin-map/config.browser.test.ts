import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import type { Page } from 'playwright'
import { deferred } from './deferred'
import { openMapPage } from './map-page'

const catalogKey = 'tile-catalog:v1'

async function readHashes(page: Page) {
  return page.evaluate(async (key) => {
    const moduleUrl = '/src/database/index.ts'
    const { db } = (await import(moduleUrl)) as typeof import('../../src/database')
    const row = await db.kv.get(key)
    if (!row) throw new Error('Missing persisted tile catalog')
    const { webappHash, systemHash } = row.value as { webappHash: string; systemHash: string }
    return [webappHash, systemHash]
  }, catalogKey)
}

async function revalidate(page: Page, which: 'webapp' | 'system' | 'both') {
  await page.evaluate(async (which) => {
    const moduleUrl = '/src/api/services/config/snapshot.ts'
    const { useSystemTilesConfig, useWebappConfig } = (await import(
      moduleUrl
    )) as typeof import('../../src/api/services/config/snapshot')
    await Promise.all([
      which !== 'webapp' && useSystemTilesConfig().reload(),
      which !== 'system' && useWebappConfig().reload(),
    ])
  }, which)
}

test('tile catalog restores from IndexedDB and invalidates when either configuration changes', async (t) => {
  const west = 'A:IS:WEST'
  const east = 'A:IS:EAST'
  const size: [number, number] = [256, 256]
  const blockedAreas: string[] = []
  const { page, origin, errors } = await openMapPage(t, {
    blockedAreas,
    systemTiles: {
      [west]: { code: 'island', size },
      [east]: { code: 'island', size: [256, 256], tilesOffset: [768, 0] },
    },
  })
  const card = page.getByRole('region', { name: '瓦片资源管理' })
  const openCard = async () => {
    await page.locator('.collapse-button').click()
    await page.locator('.sider-button').filter({ hasText: '设置' }).click()
    await card.getByRole('combobox').selectOption('island')
  }
  const waitForTotal = (n: number) =>
    card
      .getByRole('progressbar', { name: '缩放层级 0' })
      .and(card.locator(`[aria-valuenow="0"][aria-valuemax="${n}"]`))
      .waitFor()
  const expectedHashes = () =>
    Promise.all(
      ['webapp', 'system'].map(async (name) => {
        const response = await page.request.get(`${origin}/__map-test/config/${name}.json`)
        return createHash('sha256')
          .update(await response.body())
          .digest('hex')
      }),
    )

  await openCard()
  await waitForTotal(2)
  const initial = await readHashes(page)
  assert.deepEqual(initial, await expectedHashes())

  // On the next page, record writes to the derived catalog while allowing normal IDB reads.
  await page.addInitScript((key) => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (value?.key === key) sessionStorage.setItem('catalog-written', 'yes')
      return put.call(this, value, ...args)
    }
  }, catalogKey)
  const gate = deferred<void>()
  const configs = /\/config\/(?:webapp|system)\.json$/
  await page.route(configs, async (route) => {
    await gate.promise
    await route.continue()
  })
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await openCard()
    await waitForTotal(2)
  } finally {
    gate.resolve()
  }
  await revalidate(page, 'both')
  await page.unroute(configs)
  assert.equal(await page.evaluate(() => sessionStorage.getItem('catalog-written')), null)
  assert.deepEqual(await readHashes(page), initial)

  size[0] = 512
  await revalidate(page, 'system')
  await waitForTotal(3)
  const resized = await readHashes(page)
  assert.deepEqual(resized, await expectedHashes())
  assert.equal(resized[0], initial[0])
  assert.notEqual(resized[1], initial[1])
  assert.equal(await page.evaluate(() => sessionStorage.getItem('catalog-written')), 'yes')

  blockedAreas.push(east)
  await revalidate(page, 'webapp')
  await waitForTotal(2)
  const blocked = await readHashes(page)
  assert.deepEqual(blocked, await expectedHashes())
  assert.notEqual(blocked[0], resized[0])
  assert.equal(blocked[1], resized[1])
  assert.deepEqual(errors, [])
})
