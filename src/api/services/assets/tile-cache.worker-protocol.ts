interface TileFile {
  id: number
  path: string
  filename: string
}

export type TileCacheRequest =
  | (TileFile & { type: 'read' })
  | (TileFile & { type: 'write'; data: Blob })
  | { type: 'cancel'; id: number }
  | { type: 'close'; id: number }

export interface TileCacheReply {
  id: number
  data?: ArrayBuffer | null
}
