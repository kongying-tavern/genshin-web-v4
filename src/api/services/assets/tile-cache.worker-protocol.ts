interface TileFile {
  id: number
  path: string
  filename: string
}

export type TileCacheRequest =
  | (TileFile & { type: 'read' })
  | (TileFile & { type: 'write'; data: Blob })
  | (TileFile & { type: 'invalidate'; data: Blob })
  | { type: 'list'; id: number; path: string }
  | { type: 'cancel'; id: number }
  | { type: 'close'; id: number }

export interface TileCacheReply {
  id: number
  data?: ArrayBuffer | Map<string, number> | boolean | null
}
