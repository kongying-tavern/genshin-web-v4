import { alovaInstance } from './alovaInstance'
import { appConfigSchema, systemTilesSchema, type AppConfig, type SystemTiles } from './schema'

/** 获取应用主配置 */
export const getAppConfig = () => {
  return alovaInstance.Get<AppConfig>('/webapp.json', {
    meta: {
      responseSchema: appConfigSchema,
    },
    headers: {
      'Content-Type': null, // 避免触发预检请求
    },
  })
}

export const getSystemTiles = () =>
  alovaInstance.Get<SystemTiles>('/system.json', {
    meta: { responseSchema: systemTilesSchema },
    headers: { 'Content-Type': null },
  })
