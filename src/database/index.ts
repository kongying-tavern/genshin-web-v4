import { Dexie } from 'dexie'
import type { OwnerId, SettingRow } from './schemas/settings'

class AppDatabase extends Dexie {
  /** 设备及账号偏好，同一归属下每个键只有一行。 */
  declare userSettings: Dexie.Table<SettingRow, [OwnerId, string]>
  /** 通用 KV 缓存 */
  declare kv: Dexie.Table<Database.CacheEntry, string>

  constructor() {
    super('app-database')
    this.version(1).stores({
      kv: '&key, namespace',
      userSettings: '[ownerId+settingKey]',
    })
  }
}

export const db = new AppDatabase()
