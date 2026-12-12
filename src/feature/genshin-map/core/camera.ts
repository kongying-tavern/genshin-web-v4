import { LinearInterpolator, OrthographicViewport } from '@deck.gl/core'
import type { DeckProps, OrthographicView, OrthographicViewState } from '@deck.gl/core'
import type { ResolvedTileset } from '../types/tile-layer'
import { easeOutQuart } from '../utils/transition-easing'

export interface CameraSnapshot {
  target: readonly [number, number]
  zoom: number
}

export type CameraProps = Pick<DeckProps<OrthographicView>, 'initialViewState' | 'controller'>
type Bounds = [[number, number], [number, number]]

const MIN_ZOOM = -4
const MAX_ZOOM = 2
const TRANSITION_MS = 500
const WHEEL_SPEED = 0.005
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function sameBounds(previous?: Bounds, next?: Bounds) {
  if (!previous || !next) return previous === next
  return previous.every(([x, y], index) => x === next[index][0] && y === next[index][1])
}

class CameraInterpolator extends LinearInterpolator {
  override arePropsEqual(a: OrthographicViewState, b: OrthographicViewState) {
    // Explicit commands carry an onTransitionStart callback. Deck's animation
    // frames carry only coordinates. A jump to the current frame must interrupt
    // an existing flight even when the two positions are numerically identical.
    return a.onTransitionStart === b.onTransitionStart && super.arePropsEqual(a, b)
  }
}

/** Owns the camera commands and tracks the actual orthographic view during Deck transitions. */
export class MapCamera {
  #sceneId?: string
  #bounds?: Bounds
  #home: CameraSnapshot = { target: [0, 0], zoom: -1 }
  #current: CameraSnapshot = this.#home
  #wheelGoal?: CameraSnapshot
  #disposed = false

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly apply: (props: CameraProps) => void,
  ) {
    canvas.addEventListener('wheel', this.#onWheel, { passive: false })
  }

  /** Return props to submit together with the tiles and markers for the new scene. */
  setScene(tileset: ResolvedTileset, allowCameraOutsideTileset = false): CameraProps | undefined {
    if (this.#disposed) return
    const [left, top] = tileset.tilesOffset
    const [width, height] = tileset.size
    const bounds: Bounds | undefined = allowCameraOutsideTileset
      ? undefined
      : [
          [left, top],
          [left + width, top + height],
        ]
    const areaChanged = this.#sceneId !== tileset.id
    const boundsChanged = !sameBounds(this.#bounds, bounds)
    this.#sceneId = tileset.id
    this.#bounds = bounds
    const center = tileset.settings?.center
    this.#home = {
      target: center ? [center[0] + tileset.center[0], center[1] + tileset.center[1]] : [0, 0],
      zoom: tileset.settings?.zoom ?? -1,
    }
    if (!areaChanged && !boundsChanged) return

    const props: CameraProps = {
      controller: {
        dragMode: 'pan',
        dragRotate: false,
        touchRotate: false,
        inertia: 500,
        scrollZoom: false,
        // 两种双击手势都会让 Deck 等待约 300 ms 才派发单击。
        doubleClickZoom: false,
        doubleClickDragZoom: false,
        maxBounds: bounds,
      },
    }
    if (areaChanged) {
      this.#wheelGoal = undefined
      props.initialViewState = this.#viewCommand(this.#constrain(this.#home), 0)
    }
    return props
  }

  acceptViewState(view: OrthographicViewState) {
    if (this.#disposed) return
    const zoom = view.zoomX ?? (Array.isArray(view.zoom) ? view.zoom[0] : view.zoom)
    if (!view.target || zoom === undefined) return
    this.#current = { target: [view.target[0], view.target[1]], zoom }
  }

  getSnapshot(): CameraSnapshot {
    return { target: [...this.#current.target], zoom: this.#current.zoom }
  }

  flyTo(view: CameraSnapshot, duration = TRANSITION_MS) {
    if (this.#disposed) return
    if (![...view.target, view.zoom, duration].every(Number.isFinite) || duration < 0) {
      throw new RangeError(
        'Camera coordinates, zoom and duration must be finite; duration must be non-negative.',
      )
    }
    this.#wheelGoal = undefined
    this.apply({ initialViewState: this.#viewCommand(this.#constrain(view), duration) })
  }

  reset(duration = TRANSITION_MS) {
    this.flyTo(this.#home, duration)
  }

  dispose() {
    this.#disposed = true
    this.#wheelGoal = undefined
    this.canvas.removeEventListener('wheel', this.#onWheel)
  }

  #minimumZoom() {
    if (!this.#bounds) return MIN_ZOOM
    const [[left, top], [right, bottom]] = this.#bounds
    const fitX = right > left ? Math.log2(this.canvas.clientWidth / (right - left)) : MIN_ZOOM
    const fitY = bottom > top ? Math.log2(this.canvas.clientHeight / (bottom - top)) : MIN_ZOOM
    return clamp(Math.max(fitX, fitY), MIN_ZOOM, MAX_ZOOM)
  }

  #constrain(view: CameraSnapshot): CameraSnapshot {
    const zoom = clamp(view.zoom, this.#minimumZoom(), MAX_ZOOM)
    if (!this.#bounds) return { target: [...view.target], zoom }
    const [[left, top], [right, bottom]] = this.#bounds
    const halfWidth = Math.min(this.canvas.clientWidth / (2 * 2 ** zoom), (right - left) / 2)
    const halfHeight = Math.min(this.canvas.clientHeight / (2 * 2 ** zoom), (bottom - top) / 2)
    return {
      target: [
        clamp(view.target[0], left + halfWidth, right - halfWidth),
        clamp(view.target[1], top + halfHeight, bottom - halfHeight),
      ],
      zoom,
    }
  }

  #viewCommand(
    goal: CameraSnapshot,
    duration: number,
    around?: [number, number],
  ): OrthographicViewState {
    const start = this.#current
    // Deck can accept a command before its device is ready. In that case it applies
    // the destination directly. Once an animation starts, its frames own the snapshot.
    this.#current = goal
    const settleWheel = () => {
      if (this.#wheelGoal === goal) this.#wheelGoal = undefined
    }
    return {
      target: [...goal.target],
      zoom: goal.zoom,
      zoomX: goal.zoom,
      zoomY: goal.zoom,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      transitionDuration: duration,
      transitionEasing: easeOutQuart,
      transitionInterpolator: new CameraInterpolator({
        transitionProps: ['target', 'zoomX', 'zoomY'],
        around,
        makeViewport: (props) => new OrthographicViewport(props),
      }),
      onTransitionStart: () => {
        this.#current = start
      },
      onTransitionInterrupt: settleWheel,
      onTransitionEnd: settleWheel,
    }
  }

  #onWheel = (event: WheelEvent) => {
    if (this.#sceneId === undefined) return
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    event.preventDefault()
    const width = this.canvas.clientWidth
    const height = this.canvas.clientHeight
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1
    const current = this.#current
    const fromZoom = this.#wheelGoal?.zoom ?? current.zoom
    const zoom = clamp(fromZoom - event.deltaY * unit * WHEEL_SPEED, this.#minimumZoom(), MAX_ZOOM)
    if (zoom === fromZoom) return
    const pointer: [number, number] = [
      ((event.clientX - rect.left) * width) / rect.width,
      ((event.clientY - rect.top) * height) / rect.height,
    ]
    const scaleChange = 2 ** -current.zoom - 2 ** -zoom
    const goal = this.#constrain({
      target: [
        current.target[0] + (pointer[0] - width / 2) * scaleChange,
        current.target[1] + (pointer[1] - height / 2) * scaleChange,
      ],
      zoom,
    })
    this.#wheelGoal = goal
    this.apply({ initialViewState: this.#viewCommand(goal, TRANSITION_MS, pointer) })
  }
}
