import { z } from 'zod'
import type { CameraSnapshot } from './camera'

export interface MapControlState {
  ready: boolean
  areaId: string | null
  camera: CameraSnapshot | null
  markerCount: number
  atlasReady: boolean
  hoveredMarkerId: string | null
  interacting: boolean
}

interface ControlMarker {
  id: string
  name: string
  /** 区域内坐标，与原始点位数据一致。 */
  pos: readonly [number, number]
}

export interface MapControlSource {
  getState(): MapControlState
  getMarkers(): readonly ControlMarker[]
  focusMarker(id: string): boolean
  setCamera(camera: CameraSnapshot): void
  resetCamera(): void
}

const commandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('getState') }),
  z.strictObject({
    type: z.literal('listMarkers'),
    offset: z.int().nonnegative().optional(),
    limit: z.int().min(1).max(100).optional(),
  }),
  z.strictObject({ type: z.literal('focusMarker'), id: z.string().min(1) }),
  z.strictObject({
    type: z.literal('setCamera'),
    camera: z.strictObject({ target: z.tuple([z.number(), z.number()]), zoom: z.number() }),
  }),
  z.strictObject({ type: z.literal('resetCamera') }),
])

export type MapCommand = z.infer<typeof commandSchema>

export interface MapMarkerPage {
  total: number
  nextOffset: number | null
  markers: ControlMarker[]
}

type MapControlError =
  | 'invalid-command'
  | 'not-ready'
  | 'marker-not-found'
  | 'disposed'
  | 'unavailable'

export type MapControlResponse =
  | { ok: true; result: MapControlState | MapMarkerPage | null }
  | { ok: false; error: { code: MapControlError; message: string } }

/** 同进程消费者和未来的 MCP 适配器共用此 JSON 边界。 */
export interface MapControlHandle {
  execute(input: unknown): MapControlResponse
}

export interface MapControlBinding {
  handle: MapControlHandle
  refresh(): void
  dispose(): void
}

// A page-context adapter can resolve this key even when bundled separately from the map.
const controlKey = Symbol.for('kongying.genshin-map.control.v1')
type MapRoot = HTMLElement & { [controlKey]?: MapControlHandle }

/** root 为带有 data-genshin-map 属性的地图根元素。 */
export const getMapControl = (root: HTMLElement) => (root as MapRoot)[controlKey]

function snapshot(source: MapControlSource): MapControlState {
  const { ready, areaId, camera, markerCount, atlasReady, hoveredMarkerId, interacting } =
    source.getState()
  return {
    ready,
    areaId,
    camera: camera && { target: [...camera.target], zoom: camera.zoom },
    markerCount,
    atlasReady,
    hoveredMarkerId,
    interacting,
  }
}

function failure(code: MapControlError, message: string): MapControlResponse {
  return { ok: false, error: { code, message } }
}

function execute(source: MapControlSource, input: unknown): MapControlResponse {
  const parsed = commandSchema.safeParse(input)
  if (!parsed.success) return failure('invalid-command', parsed.error.issues[0].message)
  const command = parsed.data
  if (command.type === 'getState') return { ok: true, result: snapshot(source) }
  if (command.type === 'listMarkers') {
    const { offset = 0, limit = 50 } = command
    const all = source.getMarkers()
    const markers = all.slice(offset, offset + limit).map(
      ({ id, name, pos }): ControlMarker => ({
        id,
        name,
        pos: [...pos],
      }),
    )
    const end = offset + markers.length
    return {
      ok: true,
      result: { markers, total: all.length, nextOffset: end < all.length ? end : null },
    }
  }
  if (!source.getState().ready) return failure('not-ready', 'The map is not ready.')
  switch (command.type) {
    case 'focusMarker':
      if (!source.focusMarker(command.id)) {
        return failure('marker-not-found', 'The marker is outside the current result set.')
      }
      break
    case 'setCamera':
      source.setCamera(command.camera)
      break
    case 'resetCamera':
      source.resetCamera()
      break
  }
  return { ok: true, result: null }
}

/** 调用方在状态变更后刷新。相机动画等高频刷新可由调用方合并。 */
export function attachMapControl(root: HTMLElement, source: MapControlSource): MapControlBinding {
  if (getMapControl(root)) throw new Error('This map root already has a control handle.')

  let active: MapControlSource | null = source
  const handle: MapControlHandle = {
    execute(input) {
      if (!active) return failure('disposed', 'The map has been disposed.')
      try {
        return execute(active, input)
      } catch (error) {
        return failure(
          'unavailable',
          error instanceof Error ? error.message : 'Map command failed.',
        )
      }
    },
  }

  function updateAttribute(name: string, value: string | null) {
    if (root.getAttribute(name) === value) return
    if (value === null) root.removeAttribute(name)
    else root.setAttribute(name, value)
  }

  function refresh() {
    if (!active) return
    const state = snapshot(active)
    updateAttribute('data-map-state', JSON.stringify(state))
    updateAttribute('data-map-ready', String(state.ready))
    updateAttribute('data-map-area', state.areaId)
  }

  refresh()
  root.setAttribute('data-genshin-map', '1')
  Object.defineProperty(root, controlKey, { value: handle, configurable: true })
  return {
    handle,
    refresh,
    dispose() {
      if (!active) return
      active = null
      delete (root as MapRoot)[controlKey]
      for (const key of ['data-genshin-map', 'data-map-state', 'data-map-ready', 'data-map-area']) {
        root.removeAttribute(key)
      }
    },
  }
}
