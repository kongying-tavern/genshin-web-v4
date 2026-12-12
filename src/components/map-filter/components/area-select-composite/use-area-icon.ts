import type { AreaVo } from '@/api/services/main/globals'
import { useIconStore } from '@/stores'

// 大部分地区没有分配 iconId，优先使用服务端图标，其次使用子地区或所属区域的本地徽记。
const emblems: Record<string, string> = {
  'MD': 'Mondstadt',
  'LY': 'LiYue',
  'APPLE': 'GoldenAppleArchipelago',
  'DQ': 'Inazuma',
  'XM': 'Sumeru',
  'VELURIYAM': 'Bottleland',
  'FD': 'Fontaine',
  'SIMULANKA': 'Simulanka',
  'NT': 'Natlan',
  'NDKL': 'NodKrai',
  'ZD': 'Snezhnaya',
  'A:MD:XUESHAN': 'Dragonspine',
  'A:LY:CENGYAN': 'TheChasm',
  'A:LY:CENGYAN_UG': 'TheChasm',
  'A:LY:CHENYUGU': 'ChenyuVale',
  'A:DQ:YUANXIAGONG': 'Enkanomiya',
  'A:DQ:SANJIE': 'ThreeRealmsGatewayOffering',
  'A:XM:DESERT': 'SumeruDesert',
  'A:XM:DESERT2': 'SumeruDesert',
  'A:XM:DESERT3': 'SumeruDesert',
  'A:NT:NATA4': 'Volcano',
}

const icons = import.meta.glob<string>('/src/assets/area/*.png', {
  query: '?url',
  import: 'default',
  eager: true,
})

export function useAreaIcon() {
  const store = useIconStore()
  return (area?: AreaVo) => {
    if (area?.iconId && store.idMap.has(area.iconId)) return store.idMap.get(area.iconId)?.url
    if (!area?.code) return
    const name = emblems[area.code] ?? emblems[area.code.split(':')[1]]
    return icons[`/src/assets/area/${name}.png`]
  }
}
