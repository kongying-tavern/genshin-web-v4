import assert from 'node:assert/strict'
import test from 'node:test'
import {
  attachMapControl,
  getMapControl,
  type MapControlSource,
  type MapControlState,
} from '../../src/feature/genshin-map/core/map-control'

function createRoot() {
  const attributes = new Map<string, string>()
  let writes = 0
  const root = {
    getAttribute(name: string) {
      return attributes.get(name) ?? null
    },
    setAttribute(name: string, value: string) {
      writes++
      attributes.set(name, value)
    },
    removeAttribute(name: string) {
      writes++
      attributes.delete(name)
    },
  } as HTMLElement
  return { root, attributes, writes: () => writes }
}

function createSource(areaId = 'A:MD:MENGDE') {
  const markers = Array.from({ length: 104 }, (_, i) => ({
    id: String(i),
    name: `Marker ${i}`,
    pos: [i, i + 1] as [number, number],
    privateField: 'unused',
  }))
  const state: MapControlState = {
    ready: false,
    areaId,
    markerCount: markers.length,
    camera: { target: [0, 0], zoom: 0 },
    atlasReady: false,
    interacting: false,
    hoveredMarkerId: null,
  }
  const calls: string[] = []
  const source: MapControlSource = {
    getState: () => state,
    getMarkers: () => markers,
    focusMarker(id) {
      calls.push('focus')
      return markers.some((marker) => marker.id === id)
    },
    setCamera(camera) {
      calls.push('set')
      state.camera = camera
    },
    resetCamera() {
      calls.push('reset')
    },
  }
  return { markers, state, source, calls }
}

test('each map root owns one revocable control handle and removes its DOM snapshot on disposal', () => {
  const a = createRoot()
  const b = createRoot()
  const first = attachMapControl(a.root, createSource('a').source)
  const second = attachMapControl(b.root, createSource('b').source)
  assert.equal(getMapControl(a.root), first.handle)
  const key = Symbol.for('kongying.genshin-map.control.v1')
  assert.equal(Reflect.get(a.root, key), first.handle)
  assert.equal(getMapControl(b.root), second.handle)
  assert.equal(a.root.getAttribute('data-genshin-map'), '1')
  assert.equal(a.root.getAttribute('data-map-area'), 'a')
  assert.equal(b.root.getAttribute('data-map-area'), 'b')
  assert.throws(() => attachMapControl(a.root, createSource().source), /already/)
  a.root.setAttribute('aria-label', 'map')
  first.dispose()
  assert.deepEqual([...a.attributes], [['aria-label', 'map']])
  assert.equal(getMapControl(a.root), undefined)
  assert.equal(Reflect.has(a.root, key), false)
  const stale = first.handle.execute({ type: 'getState' })
  assert.ok(!stale.ok && stale.error.code === 'disposed')
  assert.equal(second.handle.execute({ type: 'getState' }).ok, true)
  const replacement = attachMapControl(a.root, createSource('other').source)
  first.refresh()
  first.dispose()
  assert.equal(getMapControl(a.root), replacement.handle)
  assert.equal(a.root.getAttribute('data-map-area'), 'other')
})

test('DOM mirrors compact state and skips unchanged attributes without reading the point collection', () => {
  const { root, writes } = createRoot()
  const { state, source } = createSource()
  source.getMarkers = () => assert.fail('snapshot should only read summary state')
  const binding = attachMapControl(root, source)
  assert.equal(root.getAttribute('data-map-ready'), 'false')
  assert.deepEqual(JSON.parse(root.getAttribute('data-map-state')!), state)
  const afterMount = writes()
  binding.refresh()
  assert.equal(writes(), afterMount)
  Object.assign(state, { ready: true, areaId: null, interacting: true, hoveredMarkerId: '14' })
  binding.refresh()
  assert.equal(root.getAttribute('data-map-ready'), 'true')
  assert.equal(root.getAttribute('data-map-area'), null)
  assert.deepEqual(JSON.parse(root.getAttribute('data-map-state')!), state)
  const value = binding.handle.execute({ type: 'getState' })
  assert.ok(value.ok && value.result && 'camera' in value.result)
  assert.deepEqual(value.result, state)
  assert.notEqual(value.result.camera?.target, state.camera?.target)
})

test('listMarkers returns bounded slices in source order, detached from the current result set', () => {
  const { markers, source } = createSource()
  const { handle } = attachMapControl(createRoot().root, source)
  const first = handle.execute({ type: 'listMarkers' })
  assert.ok(first.ok && first.result && 'markers' in first.result)
  assert.equal(first.result.markers.length, 50)
  assert.equal(first.result.nextOffset, 50)
  assert.equal(first.result.total, 104)
  const tail = handle.execute({ type: 'listMarkers', offset: 103, limit: 100 })
  assert.ok(tail.ok && tail.result && 'markers' in tail.result)
  assert.deepEqual(tail.result, {
    markers: [{ id: '103', name: 'Marker 103', pos: [103, 104] }],
    total: 104,
    nextOffset: null,
  })
  assert.notEqual(tail.result.markers[0].pos, markers[103].pos)
  const beyond = handle.execute({ type: 'listMarkers', offset: 200 })
  assert.deepEqual(beyond, { ok: true, result: { markers: [], total: 104, nextOffset: null } })
})

test('camera commands reject malformed input and unready maps without moving the camera', () => {
  const { state, source, calls } = createSource()
  const { handle } = attachMapControl(createRoot().root, source)
  for (const input of [
    null,
    [],
    { type: 'unknown' },
    { type: 'resetCamera', source: 'unsupported' },
    { type: 'setCamera', camera: { target: [Number.NaN, 0], zoom: 1 } },
    { type: 'setCamera', camera: { target: [0], zoom: 1 } },
    { type: 'setCamera', camera: { target: [0, 1], zoom: Infinity } },
    { type: 'listMarkers', limit: 101 },
    { type: 'listMarkers', limit: 0 },
    { type: 'listMarkers', offset: -1 },
    { type: 'listMarkers', offset: 1.5 },
    { type: 'focusMarker', id: '' },
  ]) {
    const result = handle.execute(input)
    assert.ok(!result.ok && result.error.code === 'invalid-command')
  }
  const premature = handle.execute({ type: 'resetCamera' })
  assert.ok(!premature.ok && premature.error.code === 'not-ready')
  assert.deepEqual(calls, [])
  state.ready = true
  const camera = { target: [10, -20], zoom: 2 }
  assert.deepEqual(handle.execute({ type: 'setCamera', camera }), { ok: true, result: null })
  assert.deepEqual(state.camera, camera)
  assert.equal(handle.execute({ type: 'resetCamera' }).ok, true)
  assert.equal(handle.execute({ type: 'focusMarker', id: '0' }).ok, true)
  const missing = handle.execute({ type: 'focusMarker', id: 'missing' })
  assert.ok(!missing.ok && missing.error.code === 'marker-not-found')
  assert.deepEqual(calls, ['set', 'reset', 'focus', 'focus'])
  source.resetCamera = () => {
    throw new Error('camera unavailable')
  }
  const failed = handle.execute({ type: 'resetCamera' })
  assert.ok(!failed.ok && failed.error.code === 'unavailable')
})
