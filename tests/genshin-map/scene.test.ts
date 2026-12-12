import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { OrthographicViewport, type LayerContext, type UpdateParameters } from '@deck.gl/core'
import type { TileLayer } from '@deck.gl/geo-layers'
import { createServer } from 'vite'
import { createMapScene, type MapScene } from '../../src/feature/genshin-map/core/scene'
import {
  getScopeTileLevels,
  getTileLevels,
  groupTileScopes,
  isScopeTileFile,
  iterateScopeTileQueries,
  iterateTileIndices,
} from '../../src/feature/genshin-map/core/tile-grid'
import { GenshinTileLayer } from '../../src/feature/genshin-map/layers/genshin-tile-layer'
import type { MarkerThin, ResolvedTileset, TileLoader } from '../../src/feature/genshin-map/types'
import { deferred } from './deferred'

const tileset: ResolvedTileset = {
  id: 'a',
  pathId: 'test',
  center: [0, 0],
  extension: 'webp',
  size: [1024, 512],
  tilesOffset: [-256, 0],
}

function marker(id: string, y: number): MarkerThin {
  return { id, name: id, icon: 'test', pos: [0, y], isOverlay: false, itemIds: [] }
}

const buildScene = () =>
  createMapScene<{ data?: MarkerThin[] }>({
    tiles: () => ({}),
    markers: (data) => ({ data }),
  })

test('sorts once per marker input, preserves ties and reuses unchanged layers', () => {
  const markers = [marker('above', 2), marker('first', 1), marker('second', 1)]
  const scene: MapScene = { tileset, markers, atlas: null, debug: { showTile: true } }
  const build = buildScene()
  const first = build(scene)
  assert.deepEqual(first[1].data, [markers[1], markers[2], markers[0]])
  assert.equal(markers[0].id, 'above')
  assert.equal(build({ ...scene, debug: { showTile: true } }), first)

  const atlas = { url: 'blob:test', mapping: {}, maxStateBits: 2 }
  const loaded = build({ ...scene, atlas })
  assert.equal(loaded[0], first[0])
  assert.notEqual(loaded[1], first[1])
  assert.equal(loaded[1].data, first[1].data)
  assert.equal(build({ ...scene, atlas: { ...atlas } }), loaded)

  const filtered = build({ ...scene, atlas, markers: [markers[0]] })
  assert.equal(filtered[0], first[0])
  assert.deepEqual(filtered[1].data, [markers[0]])
})

test('debug flags and tile sources only invalidate point positions when the origin changes', () => {
  const scene: MapScene = { tileset, markers: [], atlas: null }
  const build = buildScene()
  const first = build(scene)
  const debug = build({ ...scene, debug: { showLayout: true } })
  assert.notEqual(debug[0], first[0])
  assert.equal(debug[1], first[1])
  const sameOrigin = build({ ...scene, tileset: { ...tileset, pathId: 'other', center: [0, 0] } })
  assert.notEqual(sameOrigin[0], debug[0])
  assert.equal(sameOrigin[1], first[1])
  const otherOrigin = build({ ...scene, tileset: { ...tileset, center: [10, 20] } })
  assert.notEqual(otherOrigin[1], sameOrigin[1])
  assert.equal(otherOrigin[1].data, sameOrigin[1].data)
})

test('marker interaction reuses sorted data and tiles and remaps selection after filtering', () => {
  const build = createMapScene<{ data?: MarkerThin[]; hoverIndex?: number; activeIndex?: number }>({
    tiles: () => ({}),
    markers: (data, _offset, _atlas, hoverIndex, activeIndex) => ({
      data,
      hoverIndex,
      activeIndex,
    }),
  })
  const gem = marker('gem', 10)
  const other = marker('other', -5)
  const scene = { tileset, markers: [gem, other], atlas: null }
  const initial = build(scene)
  const hovered = build(scene, 1)
  const selected = build(scene, 1, gem.id)
  const both = build(scene, 0, gem.id)
  assert.notEqual(hovered[1], initial[1])
  assert.notEqual(selected[1], hovered[1])
  assert.equal(both[0], initial[0])
  assert.equal(both[1].data, initial[1].data)
  assert.equal(both[1].hoverIndex, 0)
  assert.equal(both[1].activeIndex, 1)
  assert.equal(build(scene, 0, gem.id), both)
  const filtered = build({ ...scene, markers: [{ ...gem }] }, -1, gem.id)
  assert.equal(filtered[1].activeIndex, 0)
  assert.equal(filtered[1].hoverIndex, -1)
  assert.equal(build({ ...scene, markers: [] })[1].activeIndex, -1)
})

test('pan reuses debug geometry, crossing a tile zoom boundary rebuilds it', () => {
  const layer = new GenshinTileLayer({
    id: 'tiles',
    data: tileset,
    debug: { showLayout: true, showTileIndex: true },
    loadTile: async () => {
      throw new Error('unexpected tile request')
    },
  })
  layer.context = { viewport: { zoom: -1.7 } } as LayerContext
  layer.state = {}
  const layers = layer.renderLayers()
  assert.deepEqual(
    layers.map((item) => item.id),
    ['tiles-layout', 'tiles-labels'],
  )
  const needsUpdate = (zoom: number) =>
    layer.shouldUpdateState({
      context: { viewport: { zoom } },
      changeFlags: { viewportChanged: true },
    } as UpdateParameters<typeof layer>)
  assert.equal(needsUpdate(-1.5), false)
  assert.equal(needsUpdate(-0.9), true)
})

test('placeholder and atlas share marker picks, including hover leave', async (t) => {
  // Vite resolves the actual shader's ?raw import without opening an HTTP server.
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  })
  t.after(() => vite.close())
  const { createGenshinScene } = await vite.ssrLoadModule(
    '/src/feature/genshin-map/layers/index.ts',
  )
  const receive = t.mock.fn(() => true)
  const build = createGenshinScene({ loadTile: () => {}, onMarkerEvent: receive })
  const point = marker('test', 3)
  const scene = { tileset: { ...tileset, center: [5, -1] }, markers: [point], atlas: null }
  const [, markers] = build(scene)
  const placeholder = markers.renderLayers().find(Boolean)
  assert.equal(placeholder.props.pickable, true)
  assert.deepEqual(placeholder.props.getPosition(point), [5, 2])
  const atlas = { url: 'blob:test', mapping: {}, maxStateBits: 2 }
  const [, loaded] = build({ ...scene, atlas })
  const icons = loaded.renderLayers().find(Boolean)
  assert.notEqual(icons.id, placeholder.id)
  assert.equal(loaded.props.iconAtlas, atlas.url)
  assert.equal(icons.props.maxStateBits, atlas.maxStateBits)
  assert.deepEqual(icons.props.getPosition(point), [5, 2])
  assert.equal(icons.props.getBottomMask, 1)
  assert.equal(icons.props.getTopMask({ ...point, isOverlay: true }), 2)

  const picked = { object: point, x: 15, y: 25, coordinate: [5, 2] }
  const leave = { picked: false, x: 3, y: 4 }
  const event = {}
  assert.equal(markers.props.onClick(picked, event), true)
  loaded.props.onHover(leave, event)
  loaded.props.onDragStart(picked, event)
  loaded.props.onDrag(picked, event)
  loaded.props.onDragEnd(picked, event)
  assert.deepEqual(
    receive.mock.calls.map((call) => call.arguments),
    [
      ['click', picked, event],
      ['hover', leave, event],
      ['dragStart', picked, event],
      ['drag', picked, event],
      ['dragEnd', picked, event],
    ],
  )
})

test('tile loading preserves addressing, cancellation and the byte cache budget', async () => {
  const controller = new AbortController()
  const index = { x: 3, y: 4, z: -2 }
  let closes = 0
  let cancelDuringLoad = false
  const image = { width: 32, height: 32, close: () => closes++ } as ImageBitmap
  const layer = new GenshinTileLayer({
    id: 'tiles',
    data: tileset,
    loadTile: async (query, signal) => {
      assert.deepEqual(query, { ...index, pathId: 'test', extension: 'webp', zMapping: 13 })
      assert.equal(signal, controller.signal)
      if (cancelDuringLoad) controller.abort()
      return image
    },
  })
  const native = layer.renderLayers()[0] as TileLayer<{ image: ImageBitmap; byteLength: number }>
  const request = { index, signal: controller.signal } as Parameters<TileLayer['getTileData']>[0]
  const loaded = await native.getTileData(request)
  assert.equal(native.props.maxCacheByteSize, 512 * 2 ** 20)
  assert.equal(loaded?.byteLength, 4096)
  assert.equal(loaded?.image, image)
  native.props.onTileUnload({ content: loaded } as Parameters<typeof native.props.onTileUnload>[0])
  assert.equal(closes, 1)
  cancelDuringLoad = true
  await assert.rejects(async () => native.getTileData(request), { name: 'AbortError' })
  assert.equal(closes, 2)
})

function createTestTileset(t: TestContext, loadTile: TileLoader) {
  const layer = new GenshinTileLayer({ id: 'tiles', data: tileset, loadTile })
  const native = layer.renderLayers()[0] as TileLayer
  const tiles = new native.props.TilesetClass(native._getTilesetOptions())
  t.after(() => tiles.finalize())
  return (x: number, zoom = 0) => {
    tiles.update(new OrthographicViewport({ target: [x, 128], width: 64, height: 64, zoom }))
    assert.equal(tiles.selectedTiles?.length, 1)
    return tiles.selectedTiles![0]
  }
}

test('the preload pyramid matches Deck indices at aligned, fractional and negative bounds', (t) => {
  const sources: ResolvedTileset[] = [
    tileset,
    { ...tileset, tilesOffset: [-4096, -2048], size: [2048, 2048] },
    { ...tileset, tilesOffset: [-300.5, -127.25], size: [813, 255.5] },
  ]
  for (const data of sources) {
    const layer = new GenshinTileLayer({ id: 'tiles', data, loadTile: () => assert.fail() })
    const native = layer.renderLayers()[0] as TileLayer
    const tiles = new native.props.TilesetClass(native._getTilesetOptions())
    t.after(() => tiles.finalize())

    const levels = getTileLevels(data)
    assert.deepEqual(
      levels.map(({ z }) => z),
      [-3, -2, -1, 0],
    )
    for (const level of levels) {
      const viewport = new OrthographicViewport({
        // Deliberately wider than each extent so Deck clips all four edges.
        width: data.size[0] + 100,
        height: data.size[1] + 100,
        target: [data.tilesOffset[0] + data.size[0] / 2, data.tilesOffset[1] + data.size[1] / 2],
        zoom: level.z,
      })
      const expected = tiles.getTileIndices({ viewport, zRange: null })
      assert.deepEqual([...iterateTileIndices(level)], expected)
      assert.equal(level.total, expected.length)
    }
  }
})

test('tile codes cover the union of member extents independently for each file extension', () => {
  const sources: ResolvedTileset[] = [
    { ...tileset, id: 'area-1', tilesOffset: [-768, -512], size: [768, 1024] },
    { ...tileset, id: 'area-2', tilesOffset: [-256, -128], size: [768, 512] },
    { ...tileset, id: 'area-3', tilesOffset: [2048, 2048], size: [256, 256] },
  ]
  sources.push({ ...sources[0], id: 'alias' }, { ...sources[1], id: 'area-4', extension: 'png' })
  const scopes = groupTileScopes([
    ...sources,
    { ...tileset, pathId: '' },
    { ...tileset, pathId: '  ' },
    { ...tileset, pathId: ' other ' },
  ])
  assert.deepEqual([...scopes.keys()], ['test', ' other '])
  const scope = scopes.get('test')!
  const levels = getScopeTileLevels(scope)
  for (const level of levels) {
    const filename = ({ x, y }: { x: number; y: number }, extension: string) =>
      `${x}_${y}.${extension}`
    const expected = new Set(
      sources.flatMap((source) =>
        [...iterateTileIndices(getTileLevels(source).find(({ z }) => z === level.z)!)].map(
          (index) => filename(index, source.extension),
        ),
      ),
    )
    const actual = [...iterateScopeTileQueries(scope, level)]
    assert.equal(level.total, expected.size)
    assert.equal(actual.length, expected.size)
    assert.ok(
      actual.every(
        ({ pathId, z, zMapping }) => pathId === 'test' && z === level.z && zMapping === 13,
      ),
    )
    assert.deepEqual(new Set(actual.map((query) => filename(query, query.extension))), expected)
    assert.ok([...expected].every((file) => isScopeTileFile(level, file)))
  }
  const finest = levels.at(-1)!
  assert.equal(isScopeTileFile(finest, '5_5.webp'), false)
  assert.equal(isScopeTileFile(finest, '8_8.png'), false)
  assert.equal(isScopeTileFile(finest, '08_8.webp'), false)
})

test('scope totals and the first preload query do not require expanding a large tile grid', () => {
  const huge: ResolvedTileset = {
    ...tileset,
    tilesOffset: [0, 0],
    size: [256_000_000, 256_000_000],
  }
  const scope = groupTileScopes([huge, { ...huge, id: 'alias' }]).get(tileset.pathId)!
  const finest = getScopeTileLevels(scope).at(-1)!
  assert.equal(finest.total, 1_000_000_000_000)
  assert.deepEqual(iterateScopeTileQueries(scope, finest).next().value, {
    pathId: tileset.pathId,
    extension: tileset.extension,
    x: 0,
    y: 0,
    z: 0,
    zMapping: 13,
  })
})

test('revisiting a tile retries an interrupted load in the same deck.gl tileset', async (t) => {
  let attempts = 0
  const image = { width: 32, height: 32, close() {} } as ImageBitmap
  const panTo = createTestTileset(t, async ({ x }) => {
    if (x === 0 && ++attempts === 1) throw new DOMException('Aborted', 'AbortError')
    return image
  })
  await panTo(128).data
  await panTo(128).data
  assert.equal(attempts, 1)
  await panTo(384).data
  const reloaded = await panTo(128).data
  assert.equal(attempts, 2)
  assert.equal(reloaded?.image, image)
})

test('panning skips a confirmed hole at its own zoom and can rediscover it after expiry', async (t) => {
  let missing = false
  let requests = 0
  const image = { width: 32, height: 32, close() {} } as ImageBitmap
  const layer = new GenshinTileLayer({
    id: 'tiles',
    data: tileset,
    isTileMissing: ({ x, z }) => missing && x === 0 && z === 0,
    loadTile: async ({ x, z }) => {
      requests++
      if (x === 0 && z === 0 && requests === 1) {
        missing = true
        throw new Error('404')
      }
      return image
    },
  })
  const native = layer.renderLayers()[0] as TileLayer
  const tiles = new native.props.TilesetClass(native._getTilesetOptions())
  t.after(() => tiles.finalize())
  const pan = (x: number, zoom = 0) => {
    tiles.update(new OrthographicViewport({ target: [x, 128], width: 64, height: 64, zoom }))
    return tiles.selectedTiles!
  }
  assert.equal(await pan(128)[0].data, null)
  assert.equal((await pan(384)[0].data).image, image)
  assert.deepEqual(pan(128), [])
  assert.equal(requests, 2)
  assert.equal((await pan(128, -1)[0].data).image, image)
  missing = false
  assert.equal((await pan(128)[0].data).image, image)
  assert.equal(requests, 4)
})

for (const movement of ['pan', 'zoom']) {
  test(`a quick ${movement} away and back releases the old tile if its decode finishes last`, async (t) => {
    const started = deferred<AbortSignal>()
    const oldDecode = deferred<ImageBitmap>()
    const discarded = deferred<void>()
    const current = { width: 32, height: 32, close() {} } as ImageBitmap
    let attempts = 0
    const moveTo = createTestTileset(t, async ({ x, z }, signal) => {
      if (x === 0 && z === 0 && ++attempts === 1) {
        started.resolve(signal!)
        return oldDecode.promise
      }
      return current
    })
    moveTo(128)
    const signal = await started.promise
    if (movement === 'pan') moveTo(384)
    else moveTo(128, -1)
    assert.equal(signal.aborted, true)
    const selected = moveTo(128)
    assert.equal((await selected.data).image, current)
    oldDecode.resolve({ width: 32, height: 32, close: discarded.resolve } as ImageBitmap)
    await discarded.promise
    assert.equal(selected.content?.image, current)
    assert.equal(attempts, 2)
  })
}
