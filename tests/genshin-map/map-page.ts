import { readFileSync } from 'node:fs'
import type { TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import type { Page } from 'playwright'
import protobuf from 'protobufjs'
import type { ConfigTileset } from '../../src/api/services/config/schema'
import type { MapControlState } from '../../src/feature/genshin-map/core/map-control'
import { openMapBrowser } from './browser'

export const mondstadt = 'A:MD:MENGDE'
export const liyue = 'A:LY:LIYUE'
export const markerId = '9007199254740999'

export async function waitForState(page: Page, expected: Partial<MapControlState>) {
  await page.waitForFunction((fields) => {
    const json = document.querySelector('[data-genshin-map]')?.getAttribute('data-map-state')
    if (!json) return false
    const state = JSON.parse(json)
    return Object.entries(fields).every(
      ([key, value]) => JSON.stringify(state[key]) === JSON.stringify(value),
    )
  }, expected)
}

export async function openMapPage(
  t: TestContext,
  {
    systemTiles,
    blockedAreas,
    waitForMarkerData = true,
  }: {
    systemTiles?: Record<string, ConfigTileset>
    blockedAreas?: string[]
    waitForMarkerData?: boolean
  } = {},
) {
  const png = readFileSync(new URL('../../src/assets/unknown.png', import.meta.url))
  const markerType = protobuf
    .loadSync(
      fileURLToPath(new URL('../../src/protobuf/schema/MarkerVoList.proto', import.meta.url)),
    )
    .lookupType('kongying.MarkerVoList')
  const encoded = markerType
    .encode(
      markerType.fromObject({
        users: { 1: { nickname: 'Fixture' } },
        markers: [
          {
            id: markerId,
            markerTitle: 'Windrise',
            position: '100,120',
            content: '从大树的背面进入。\n沿石阶向下。',
            picture: '/__map-test/assets/icon.png',
            videoPath: 'https://example.org/guide',
            refreshTime: -3,
            extra: { underground: { isUnderground: true } },
            itemList: [{ itemId: 7, iconId: 3, count: 3 }],
          },
          {
            id: '20',
            markerTitle: 'Harbor',
            position: '40.0001234567,60',
            refreshTime: 165600000,
            content: '沿码头向北。',
            picture: 'data:image/svg+xml,<svg onload="alert(1)"/>',
            videoPath: 'javascript:alert(1)',
            itemList: [{ itemId: 8, iconId: 3, count: 1 }],
          },
        ],
      }),
    )
    .finish()
  const markers = gzipSync(encoded)
  const icons = gzipSync(JSON.stringify([{ id: 3, url: '/__map-test/assets/icon.png' }]))
  const requests = new Set<string>()
  const unexpected: string[] = []
  const { page, origin, viteClient } = await openMapBrowser(t, (req, res) => {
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
      case '/config/system.json':
        return json({
          ...(path === '/config/system.json' && {
            editor: { refreshTimeSpecial: [{ value: -3, label: '次日0点' }] },
          }),
          ...(path === '/config/webapp.json' &&
            blockedAreas && { webMap: { blockArea: blockedAreas } }),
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
            ...(path === '/config/system.json' && systemTiles),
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
            { code: mondstadt, id: 11, parentId: 1, name: 'City', isFinal: true },
            { code: 'C:LY', id: 2, name: 'Liyue' },
            { code: liyue, id: 22, parentId: 2, name: 'Port', isFinal: true },
          ],
        })
      case '/main/api/item_type/get/list_all':
        return json({
          data: [
            { id: 1, name: 'Items', iconId: 3, isFinal: true },
            { id: 2, name: 'Flowers', isFinal: true },
          ],
        })
      case '/main/api/item/get/list':
        return json({
          data: {
            record: [
              { id: 7, name: 'Mint', iconId: 3, typeIdList: [1] },
              { id: 8, name: 'Lotus', iconId: 3, typeIdList: [1, 2] },
              { id: 9, name: 'Mushroom', iconId: 3, typeIdList: [1] },
              { id: 10, name: 'Berry', iconId: 3, typeIdList: [1] },
              { id: 11, name: 'Apple', iconId: 3, typeIdList: [1] },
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
    await waitForState(page, {
      areaId: mondstadt,
      ready: true,
      ...(waitForMarkerData && { atlasReady: true, markerCount: 0 }),
    })
  } catch (error) {
    const message = (await page.locator('body').innerText()).slice(0, 800)
    throw new Error(`Map startup failed: ${[...errors, message].join('\n')}`, { cause: error })
  }
  return { page, origin, viteClient, requests, unexpected, errors }
}
