import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Deck, OrthographicController, OrthographicView, OrthographicViewport } from '@deck.gl/core'
import type { OrthographicViewState } from '@deck.gl/core'
import { Timeline } from '@luma.gl/engine'
import { MapCamera } from '../../src/feature/genshin-map/core/camera'
import type { CameraProps } from '../../src/feature/genshin-map/core/camera'
import type { ResolvedTileset } from '../../src/feature/genshin-map/types/tile-layer'

const tileset: ResolvedTileset = {
  id: 'A',
  pathId: 'shared',
  extension: 'png',
  center: [100, 200],
  size: [8192, 8192],
  tilesOffset: [-4096, -4096],
  settings: { center: [25, -40], zoom: -1 },
}

class Canvas extends EventTarget {
  clientWidth = 800
  clientHeight = 600
  getBoundingClientRect() {
    return { left: 40, top: 70, width: 800, height: 600 }
  }
  wheel(deltaY: number) {
    const event = Object.assign(new Event('wheel', { cancelable: true }), {
      clientX: 640,
      clientY: 270,
      deltaY,
      deltaMode: 0,
    })
    return this.dispatchEvent(event)
  }
}

function setup(apply?: (props: CameraProps) => void) {
  const canvas = new Canvas()
  const commands: CameraProps[] = []
  const camera = new MapCamera(canvas as unknown as HTMLCanvasElement, (props) => {
    commands.push(props)
    apply?.(props)
  })
  return { canvas, camera, commands }
}

test('a scene sets bounds and its offset center, same area updates preserve the camera', () => {
  const { camera, commands } = setup()
  const scene = camera.setScene(tileset)
  assert.ok(scene?.controller && typeof scene.controller === 'object')
  assert.deepEqual(scene.controller.maxBounds, [
    [-4096, -4096],
    [4096, 4096],
  ])
  assert.equal(scene.controller.scrollZoom, false)
  assert.equal(scene.controller.doubleClickZoom, false)
  assert.equal(scene.controller.doubleClickDragZoom, false)
  assert.deepEqual(camera.getSnapshot(), { target: [125, 160], zoom: -1 })
  assert.equal(commands.length, 0)

  camera.acceptViewState({ target: [300, 400], zoomX: 0.5, zoomY: 0.5 })
  assert.equal(camera.setScene({ ...tileset }), undefined)
  assert.equal(camera.setScene(tileset, true)?.initialViewState, undefined)
  assert.deepEqual(camera.getSnapshot(), { target: [300, 400], zoom: 0.5 })
  assert.equal(camera.setScene(tileset, true), undefined)
  camera.setScene({ ...tileset, id: 'B', settings: undefined }, true)
  assert.deepEqual(camera.getSnapshot(), { target: [0, 0], zoom: -1 })
})

test('instant commands obey bounds and exported snapshots do not expose internal arrays', () => {
  const { camera, commands } = setup()
  camera.setScene(tileset)
  camera.flyTo({ target: [-10000, 20000], zoom: 9 }, 0)
  assert.deepEqual(camera.getSnapshot(), { target: [-3996, 4021], zoom: 2 })
  assert.equal(commands[0].initialViewState?.transitionDuration, 0)
  Reflect.set(camera.getSnapshot().target, 0, 12)
  assert.equal(camera.getSnapshot().target[0], -3996)
  camera.reset(0)
  assert.deepEqual(camera.getSnapshot(), { target: [125, 160], zoom: -1 })
})

test('reset reapplies the same destination after dragging with the installed Deck.setProps', () => {
  // Exercise Deck's actual initialViewState comparison without allocating a GPU device.
  const deck = Object.assign(Object.create(Deck.prototype), {
    props: { views: new OrthographicView() },
    stats: { get: () => ({ timeStart() {}, timeEnd() {} }) },
  })
  const { camera } = setup((props) => deck.setProps(props))
  deck.setProps(camera.setScene(tileset, true))
  camera.reset(0)
  const drag = { target: [-250, 10], zoom: 1 } satisfies OrthographicViewState
  deck.viewState = { OrthographicView: drag }
  camera.acceptViewState(drag)
  camera.reset(0)
  assert.deepEqual(deck.viewState.target, [125, 160])
  assert.deepEqual(camera.getSnapshot().target, deck.viewState.target)
})

test('a new area can stop a running flight at its current position', () => {
  const timeline = new Timeline()
  const { camera } = setup(({ initialViewState }) => {
    if (initialViewState) setView(initialViewState)
  })
  const controller = new OrthographicController({
    timeline,
    eventManager: null!,
    makeViewport: (props) => new OrthographicViewport(props),
    onViewStateChange: ({ viewState }) => camera.acceptViewState(viewState),
    onStateChange() {},
  })
  function setView(view: OrthographicViewState) {
    controller.setProps({ id: 'map', x: 0, y: 0, width: 800, height: 600, ...view })
  }
  setView(camera.setScene(tileset, true)!.initialViewState!)
  camera.flyTo({ target: [400, 500], zoom: 1 })
  const start = camera.getSnapshot()
  assert.deepEqual(start, { target: [125, 160], zoom: -1 })
  setView(camera.setScene({ ...tileset, id: 'B' }, true)!.initialViewState!)
  timeline.setTime(500)
  controller.updateTransition()
  assert.deepEqual(camera.getSnapshot(), start)
  controller.finalize()
})

test('the snapshot follows the controller when bounds are enabled and the canvas grows', () => {
  const { camera, canvas, commands } = setup()
  const controller = new OrthographicController({
    timeline: new Timeline(),
    eventManager: null!,
    makeViewport: (props) => new OrthographicViewport(props),
    onViewStateChange: ({ viewState }) => camera.acceptViewState(viewState),
    onStateChange() {},
  })
  const smallTileset = {
    ...tileset,
    size: [1000, 1000],
    tilesOffset: [0, 0],
  } satisfies ResolvedTileset
  const initial = camera.setScene(smallTileset, true)!.initialViewState!
  const size = { x: 0, y: 0, width: canvas.clientWidth, height: canvas.clientHeight }
  controller.setProps({ id: 'map', ...size, ...initial })
  camera.flyTo({ target: [990, 500], zoom: 0 }, 0)
  const view = commands[0].initialViewState!
  const constrained = camera.setScene(smallTileset)!.controller
  assert.ok(constrained && typeof constrained === 'object')
  const props = { id: 'map', ...size, ...view, ...constrained }
  controller.setProps(props)
  assert.deepEqual(camera.getSnapshot(), { target: [600, 500], zoom: 0 })

  canvas.clientWidth = 1000
  const { target, zoom } = camera.getSnapshot()
  controller.setProps({ ...props, target: [...target], zoom, width: canvas.clientWidth })
  assert.deepEqual(camera.getSnapshot(), { target: [500, 500], zoom: 0 })
  controller.finalize()
})

test('wheel zoom keeps the point under the pointer throughout the transition and disposes its listener', () => {
  const { camera, canvas, commands } = setup()
  const initial = camera.setScene(tileset, true)!.initialViewState!
  assert.equal(canvas.wheel(-200), false)
  const command = commands[0].initialViewState!
  assert.equal(command.zoom, 0)
  assert.equal(command.transitionDuration, 500)
  const size = { width: canvas.clientWidth, height: canvas.clientHeight }
  const pointer = [600, 200]
  const original = new OrthographicViewport({ ...size, ...initial }).unproject(pointer)
  const interpolator = command.transitionInterpolator!
  const { start, end } = interpolator.initializeProps(
    { ...size, ...initial },
    { ...size, ...command },
  )
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const view = interpolator.interpolateProps(start, end, t)
    const position = new OrthographicViewport({ ...size, ...view }).project(original)
    assert.ok(Math.abs(position[0] - pointer[0]) < 1e-6)
    assert.ok(Math.abs(position[1] - pointer[1]) < 1e-6)
    camera.acceptViewState(view)
    assert.equal(camera.getSnapshot().zoom, view.zoomX)
  }
  canvas.wheel(-200)
  assert.equal(commands[1].initialViewState?.zoom, 1)
  camera.dispose()
  assert.equal(canvas.wheel(-200), true)
  assert.equal(commands.length, 2)
})
