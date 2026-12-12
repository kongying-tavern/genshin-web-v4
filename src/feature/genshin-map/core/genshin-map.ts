import { Deck, OrthographicView } from '@deck.gl/core'
import { createGenshinScene } from '../layers'
import type { MarkerThin, TileSource } from '../types'
import { MapCamera, type CameraSnapshot } from './camera'
import { attachMapControl, getMapControl, type MapControlState } from './map-control'
import type { MapScene } from './scene'

export interface MarkerHit {
  marker: MarkerThin
  /** CSS pixels relative to the canvas. */
  screen: [number, number]
  /** Position under the pointer in the map's coordinate system. */
  coordinate: number[] | null
}

export interface GenshinMapOptions extends TileSource {
  canvas: HTMLCanvasElement
  /** Element that publishes map state. Defaults to the canvas itself. */
  root?: HTMLElement
  /** Defaults to free movement for scenes with debug options. */
  allowCameraOutsideTileset?: boolean
  onMarkerHover?: (hit: MarkerHit | null) => void
  onMarkerClick?: (hit: MarkerHit) => void
  /** Also fires when a scene replaces the selected marker with an updated snapshot. */
  onMarkerSelectionChange?: (marker: MarkerThin | null) => void
  /** Marker center in canvas CSS pixels, published before selection and as the view moves. */
  onMarkerPositionChange?: (screen: [number, number]) => void
  onMarkerDragStart?: (hit: MarkerHit) => void
  onMarkerDrag?: (hit: MarkerHit) => void
  onMarkerDragEnd?: (hit: MarkerHit) => void
}

/** Mount one map. Scene inputs are immutable snapshots owned by the caller. */
export function createGenshinMap(options: GenshinMapOptions) {
  const { canvas, root = canvas } = options
  if (getMapControl(root)) throw new Error('This map root is already mounted.')

  let scene: MapScene | undefined
  let ready = false
  let disposed = false
  let interacting = false
  let hoveredMarkerId: string | null = null
  let hoverIndex = -1
  let activeMarker: MarkerThin | null = null
  let activeScreen: [number, number] | undefined
  let pendingFrame: number | undefined
  let pendingCameraCommand: (() => void) | undefined

  function reflectNextFrame() {
    if (disposed || pendingFrame !== undefined) return
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = undefined
      binding.refresh()
    })
  }

  function clearHover(redraw = true) {
    if (hoveredMarkerId === null) return
    hoveredMarkerId = null
    hoverIndex = -1
    if (redraw) {
      refreshMarkerLayers()
      reflectNextFrame()
    }
    options.onMarkerHover?.(null)
  }

  function refreshMarkerLayers() {
    if (!ready || !scene || disposed) return
    const layers = buildLayers(scene, hoverIndex, activeMarker?.id)
    if (deck.props.layers !== layers) deck.setProps({ layers })
  }

  function projectSelection() {
    if (!activeMarker || !scene || !options.onMarkerPositionChange) return
    // 使用实际渲染的视口，覆盖拖动、相机动画和画布尺寸变化。
    const viewport = deck.getViewports()[0]
    if (!viewport) return
    const [ox, oy] = scene.tileset.center
    const [x, y] = viewport.project([activeMarker.pos[0] + ox, activeMarker.pos[1] + oy])
    if (activeScreen?.[0] === x && activeScreen[1] === y) return
    activeScreen = [x, y]
    options.onMarkerPositionChange(activeScreen)
  }

  function selectMarker(marker: MarkerThin | null, redraw = true) {
    if (disposed || activeMarker === marker) return
    activeMarker = marker
    activeScreen = undefined
    if (redraw) refreshMarkerLayers()
    projectSelection()
    options.onMarkerSelectionChange?.(marker)
  }

  const buildLayers = createGenshinScene({
    loadTile: options.loadTile,
    isTileMissing: options.isTileMissing,
    onMarkerEvent(type, info) {
      if (disposed) return
      const hit: MarkerHit | null = info.object
        ? { marker: info.object, screen: [info.x, info.y], coordinate: info.coordinate ?? null }
        : null
      if (type === 'hover') {
        const id = hit?.marker.id ?? null
        if (id !== hoveredMarkerId) {
          hoveredMarkerId = id
          hoverIndex = hit ? info.index : -1
          refreshMarkerLayers()
          reflectNextFrame()
        }
        options.onMarkerHover?.(hit)
      } else if (hit) {
        switch (type) {
          case 'click':
            // Deck 在按下时拾取，松开前可能已经换了一批点位。
            if (info.sourceLayer && info.sourceLayer.props.data !== info.layer?.props.data) return
            selectMarker(activeMarker?.id === hit.marker.id ? null : hit.marker)
            options.onMarkerClick?.(hit)
            break
          case 'dragStart':
            options.onMarkerDragStart?.(hit)
            break
          case 'drag':
            options.onMarkerDrag?.(hit)
            break
          case 'dragEnd':
            options.onMarkerDragEnd?.(hit)
            break
        }
      }
    },
  })

  const deck = new Deck<OrthographicView>({
    canvas,
    views: new OrthographicView(),
    onAfterRender: projectSelection,
    onHover(info) {
      // 占位层切换为图集后，旧子层收不到移出事件。
      if (!info.picked) clearHover()
    },
    onClick(info) {
      if (!info.picked) selectMarker(null)
    },
    onLoad() {
      if (disposed) return
      ready = true
      if (scene) renderScene(scene)
      binding.refresh()
    },
    onViewStateChange({ viewState }) {
      camera.acceptViewState(viewState)
      reflectNextFrame()
    },
    onInteractionStateChange(state) {
      if (disposed) return
      const changing = Boolean(
        state.inTransition ||
        state.isDragging ||
        state.isPanning ||
        state.isZooming ||
        state.isRotating,
      )
      if (interacting === changing) return
      interacting = changing
      if (changing) clearHover()
      deck.setProps({ _pickable: !changing })
      reflectNextFrame()
    },
    getCursor: ({ isDragging, isHovering }) =>
      isDragging ? 'grabbing' : isHovering ? 'pointer' : 'default',
  })
  const camera = new MapCamera(canvas, (props) => {
    clearHover()
    deck.setProps(props)
    reflectNextFrame()
  })

  function getState(): MapControlState {
    return {
      ready: ready && !!scene,
      areaId: scene?.tileset.id ?? null,
      camera: ready && scene ? camera.getSnapshot() : null,
      markerCount: scene?.markers.length ?? 0,
      atlasReady: !!scene?.atlas,
      hoveredMarkerId,
      interacting,
    }
  }

  const binding = attachMapControl(root, {
    getState,
    getMarkers: () => scene?.markers ?? [],
    setCamera: (view) => camera.flyTo(view, 0),
    resetCamera: () => camera.reset(0),
    focusMarker(id) {
      const marker = scene?.markers.find((item) => item.id === id)
      if (!scene || !marker) return false
      const [ox, oy] = scene.tileset.center
      camera.flyTo(
        {
          target: [marker.pos[0] + ox, marker.pos[1] + oy],
          zoom: camera.getSnapshot().zoom,
        },
        0,
      )
      return true
    },
  })

  function renderScene(next: MapScene) {
    const layers = buildLayers(next, hoverIndex, activeMarker?.id)
    const view = camera.setScene(next.tileset, options.allowCameraOutsideTileset ?? !!next.debug)
    if (view || deck.props.layers !== layers) deck.setProps({ ...view, layers })
    const command = pendingCameraCommand
    pendingCameraCommand = undefined
    command?.()
  }

  function moveCamera(command: () => void) {
    if (disposed) return
    if (ready && scene) command()
    else pendingCameraCommand = command
  }

  return {
    control: binding.handle,
    clearSelection: () => selectMarker(null),
    camera: {
      flyTo: (view: CameraSnapshot, duration?: number) =>
        moveCamera(() => camera.flyTo(view, duration)),
      reset: (duration?: number) => moveCamera(() => camera.reset(duration)),
      getSnapshot: () => camera.getSnapshot(),
    },
    setScene(next: MapScene) {
      if (disposed) return
      const previous = scene
      scene = next
      const areaChanged = previous?.tileset.id !== next.tileset.id
      if (previous && areaChanged) pendingCameraCommand = undefined
      if (areaChanged || previous?.markers !== next.markers) {
        if (activeMarker) {
          const id = activeMarker.id
          selectMarker(
            areaChanged ? null : (next.markers.find((marker) => marker.id === id) ?? null),
            false,
          )
        }
        clearHover(false)
      }
      if (ready) renderScene(next)
      binding.refresh()
    },
    dispose() {
      if (disposed) return
      disposed = true
      activeMarker = null
      pendingCameraCommand = undefined
      if (pendingFrame !== undefined) cancelAnimationFrame(pendingFrame)
      binding.dispose()
      camera.dispose()
      deck.finalize()
      scene = undefined
    },
  }
}
