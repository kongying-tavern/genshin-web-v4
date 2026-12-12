# GenshinMap

`createGenshinMap({ canvas, root, loadTile })` 将地图挂载到已有 canvas。`root` 是状态反射元素，省略时使用 canvas 本身。Vue 宿主通过 `map.setScene({ tileset, markers, atlas })` 同步不可变快照。筛选结果改变时传入新数组，图集尚未生成时传 `null`。离开页面时调用 `map.dispose()`。

地区由 `tileset.id` 标识。切区时同时更新底图、点位偏移和相机。筛选或图集变化会保留当前视角。程序化动画使用 `map.camera.flyTo({ target, zoom }, duration)`，时长单位为毫秒。

## 点位交互

地图关闭了 Deck 的双击缩放和双击拖动缩放，让鼠标单击和触摸轻点无需等待双击判定。可用滚轮或双指捏合缩放地图。

悬停时容器的白环和尖角变为青色，点击后变为金色。每张地图可选中一个点位。再次点击该点或点击地图空白处取消选中。选中时移到其他点位，两个状态可以同时显示。同一点位优先显示选中色。拖动、缩放、筛选时清除悬停。筛选后按点位 ID 保留仍可见的选中项，移除该点或切区时取消选中。

图集就绪后，`MixtureIconLayer` 用两个 uniform 传入按 Y 排序后的实例索引，`-1` 表示无对应点位。仅在底层容器采样后按灰阶着色，保留透明度，再叠加物品图标和分层角标。交互变化复用原图集和点位数组。调整颜色可修改 [mixture 模块](./layers/genshin-marker-layer/mixture-icon-layer.uniforms.ts) 的 `hoverColor` 和 `activeColor`。

## 读取地图状态

通过 `[data-genshin-map="1"]` 查找使用第一版控制协议的地图根元素。每个实例有独立的根和句柄。

| 属性 | 含义 |
| --- | --- |
| `data-map-ready` | `true` 表示 Deck 已初始化并已接收场景，此时可以发送相机命令 |
| `data-map-area` | 当前地区 ID，加载场景前省略 |
| `data-map-state` | JSON 快照，含 `ready`、`areaId`、`camera`、`markerCount`、`atlasReady`、`hoveredMarkerId`、`interacting` |

`markerCount` 是当前筛选结果的点位数，含视口外点位。`atlasReady` 表示场景已提供图集 URL 和映射。相机移动、悬停等高频变化按动画帧反射到 DOM。消费者也可以直接执行 `getState` 读取当前值。

## AI 控制句柄

同页面的适配器通过模块入口取得句柄。命令及返回值都可以 JSON 序列化。

```ts
import { getMapControl } from '@/feature/genshin-map'

const root = document.querySelector<HTMLElement>('[data-genshin-map="1"][data-map-ready="true"]')
if (root) {
  const handle = getMapControl(root)
  const result = handle?.execute({ type: 'listMarkers', offset: 0, limit: 20 })
  // 将 result 交给上层工具调用方。
}
```

独立打包的浏览器适配器也可以在页面上下文中使用 `root[Symbol.for('kongying.genshin-map.control.v1')]` 取得同一个句柄，适用于桥接外部 MCP 工具。

| 命令 | 输入和效果 |
| --- | --- |
| `getState` | 读取上述快照 |
| `listMarkers` | 可选 `offset` 和 `limit`，默认 50 条，最多 100 条。返回 `markers`、`total`、`nextOffset` |
| `focusMarker` | 用字符串 `id` 定位当前筛选结果中的点位，保留当前缩放 |
| `setCamera` | 接收 `camera: { target: [x, y], zoom }`，立即移动相机，并应用地图边界和缩放约束 |
| `resetCamera` | 立即回到当前地区的默认视角 |

`listMarkers` 的 `pos` 使用点位原始坐标。`setCamera` 的 `target` 使用地图坐标，即 `pos + tileset.center`。成功返回 `{ ok: true, result }`，失败返回 `{ ok: false, error: { code, message } }`。卸载后根属性会被移除，保留的旧句柄会返回 `disposed`。

## 测试

首次运行浏览器测试前执行 `pnpm exec playwright install chromium`，也可以通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定本机 Chrome。执行 `pnpm test` 运行单元测试和浏览器测试，后者使用本地测试数据。
