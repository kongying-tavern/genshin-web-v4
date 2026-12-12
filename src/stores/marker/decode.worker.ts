import protobuf from 'protobufjs/minimal.js'
import { kongying } from '@/protobuf'
import { handleRequest } from '@/utils/worker'
import type { MarkerDetail, MarkerThin } from './index'

// 只保留原始二进制和每个点位长度前缀的位置。点选时复用生成的解码器读取单条记录。
let snapshot: { reader: protobuf.Reader; offsets: Map<string, number> } | undefined

function getDetail(id: string): MarkerDetail | null {
  const offset = snapshot?.offsets.get(id)
  if (!snapshot || offset === undefined) return null
  snapshot.reader.pos = offset
  const marker = kongying.MarkerVo.decodeDelimited(snapshot.reader)
  return {
    content: marker.content,
    picture: marker.picture,
    videoPath: marker.videoPath,
    refreshTime: Number(marker.refreshTime),
    items: marker.itemList.map((item) => ({
      itemId: Number(item.itemId ?? 0),
      iconId: Number(item.iconId ?? 0),
      count: item.count ?? 0,
    })),
  }
}

function decodeIndex(data: ArrayBuffer): MarkerThin[] {
  snapshot = undefined
  const reader = new protobuf.Reader(new Uint8Array(data))
  const offsets = new Map<string, number>()
  const markers: MarkerThin[] = []
  while (reader.pos < reader.len) {
    const tag = reader.tag()
    // MarkerVoList.markers 是字段 1，编码类型为长度分隔（2）。跳过 users 等字段。
    if (tag !== 10) {
      reader.skipType(tag & 7, 0, tag >>> 3)
      continue
    }
    const offset = reader.pos
    const marker = kongying.MarkerVo.decodeDelimited(reader)
    const id = marker.id.toString()
    offsets.set(id, offset)
    const [sx, sy] = marker.position.split(',')
    markers.push({
      id,
      name: marker.markerTitle,
      pos: [Number(sx), Number(sy)],
      icon: marker.itemList[0]?.iconId?.toString() ?? '-1',
      isOverlay: marker.extra?.underground?.isUnderground ?? false,
      itemIds: marker.itemList.map(({ itemId }) =>
        typeof itemId === 'number' ? itemId : (itemId?.toNumber() ?? 0),
      ),
    })
  }
  snapshot = { reader, offsets }
  return markers
}

handleRequest<ArrayBuffer | string, MarkerThin[] | MarkerDetail | null>(({ data, send }) => {
  send(typeof data === 'string' ? getDetail(data) : decodeIndex(data))
})
