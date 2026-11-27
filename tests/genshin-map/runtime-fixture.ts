import { createGenshinMap, type MapScene, type MarkerHit } from '../../src/feature/genshin-map'

declare global {
  interface Window {
    fixture: {
      map: ReturnType<typeof createGenshinMap>
      scene: MapScene
      click: MarkerHit | null
    }
  }
}

export function mount() {
  const canvas = document.querySelector('canvas')!
  const tile = new OffscreenCanvas(256, 256)
  const ctx = tile.getContext('2d')!
  ctx.fillStyle = '#203060'
  ctx.fillRect(0, 0, 256, 256)
  const map = createGenshinMap({
    root: canvas.parentElement!,
    canvas,
    loadTile: () => createImageBitmap(tile),
    onMarkerClick: (hit) => {
      window.fixture.click = hit
    },
  })
  const scene: MapScene = {
    tileset: {
      id: 'A',
      pathId: 'shared',
      extension: 'png',
      center: [100, 200],
      size: [4096, 4096],
      tilesOffset: [-2048, -2048],
      settings: { center: [0, 0], zoom: 0 },
    },
    markers: [{ id: 'gem', name: 'Gem', pos: [0, 0], icon: 'gem', itemIds: [], isOverlay: false }],
    atlas: null,
  }
  window.fixture = { map, scene, click: null }
  // Both updates arrive before the device is initialized.
  map.setScene({ ...scene, tileset: { ...scene.tileset, id: 'old' } })
  map.camera.flyTo({ target: [500, 600], zoom: 2 }, 0)
  map.setScene(scene)
}
