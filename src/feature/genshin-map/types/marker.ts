import type { LayerProps, PickingInfo } from '@deck.gl/core'

export interface MarkerThin {
  id: string
  name: string
  icon: string
  pos: readonly [x: number, y: number]
  isOverlay: boolean
  /** 该点位关联的物品 ID，用于物品筛选。 */
  itemIds: readonly number[]
}

export type MapMarkerEventName = 'click' | 'hover' | 'dragStart' | 'drag' | 'dragEnd'
export type MapMarkerEventHandler = (
  type: MapMarkerEventName,
  info: PickingInfo<MarkerThin>,
  event: Parameters<NonNullable<LayerProps['onClick']>>[1],
) => boolean | void
