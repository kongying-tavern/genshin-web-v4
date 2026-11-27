import type { Layer } from 'deck.gl'
import { createMapScene } from '../core/scene'
import type { MapMarkerEventHandler, TileLoader } from '../types'
import { GenshinMarkerLayer } from './genshin-marker-layer'
import { GenshinTileLayer } from './genshin-tile-layer'

export function createGenshinScene({
  loadTile,
  onMarkerEvent,
}: {
  loadTile: TileLoader
  onMarkerEvent?: MapMarkerEventHandler
}) {
  return createMapScene<Layer>({
    tiles: (data, debug) => new GenshinTileLayer({ id: 'tiles', data, debug, loadTile }),
    markers: (data, positionOffset, atlas) =>
      new GenshinMarkerLayer({
        id: 'markers',
        pickable: true,
        data,
        positionOffset,
        iconAtlas: atlas?.url,
        iconMapping: atlas?.mapping ?? {},
        maxStateBits: atlas?.maxStateBits,
        onClick: (info, event) => onMarkerEvent?.('click', info, event),
        onHover: (info, event) => onMarkerEvent?.('hover', info, event),
        onDragStart: (info, event) => onMarkerEvent?.('dragStart', info, event),
        onDrag: (info, event) => onMarkerEvent?.('drag', info, event),
        onDragEnd: (info, event) => onMarkerEvent?.('dragEnd', info, event),
      }),
  })
}
