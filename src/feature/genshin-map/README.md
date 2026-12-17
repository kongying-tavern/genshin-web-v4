# GenshinMap

`createGenshinMap({ canvas, root, loadTile })` 将地图挂载到已有 canvas。`root` 是状态反射元素，省略时使用 canvas 本身。Vue 宿主通过 `map.setScene({ tileset, markers, atlas })` 同步不可变快照。筛选结果改变时传入新数组，图集尚未生成时传 `null`。离开页面时调用 `map.dispose()`。

地区由 `tileset.id` 标识。切区时同时更新底图、点位偏移和相机。筛选或图集变化会保留当前视角。程序化动画使用 `map.camera.flyTo({ target, zoom }, duration)`，时长单位为毫秒。

## 点位交互

地图关闭了 Deck 的双击缩放和双击拖动缩放，让鼠标单击和触摸轻点无需等待双击判定。可用滚轮或双指捏合缩放地图。

悬停时容器的白环和尖角变为青色，点击后变为金色。每张地图可选中一个点位。再次点击该点或点击地图空白处取消选中。选中时移到其他点位，两个状态可以同时显示。同一点位优先显示选中色。拖动、缩放、筛选时清除悬停。筛选后按点位 ID 保留仍可见的选中项，移除该点或切区时取消选中。

图集就绪后，`MixtureIconLayer` 用两个 uniform 传入按 Y 排序后的实例索引，`-1` 表示无对应点位。仅在底层容器采样后按灰阶着色，保留透明度，再叠加物品图标和分层角标。交互变化复用原图集和点位数组。调整颜色可修改 [mixture 模块](./layers/genshin-marker-layer/mixture-icon-layer.uniforms.ts) 的 `hoverColor` 和 `activeColor`。

## 点位详情

点击或轻触点位会打开[详情弹窗](./components/marker-popup/index.vue)。在桌面和窄横屏上，卡片跟随点位，自动选择左右位置。竖屏手机使用底部面板，必要时平移地图让出点位。可点击关闭按钮、按 Esc 或下拉面板顶部的手柄收起。查看大图时，Esc 先关闭图片。打开地图菜单会暂时隐藏详情，关闭菜单后恢复仍被选中的点位。

- `onMarkerSelectionChange(marker)` 同步当前点位、同 ID 的新快照或取消选中的 `null`。`onMarkerPositionChange([x, y])` 在选中时先报告点位中心相对画布的 CSS 像素坐标，随后在投影变化时更新。主动关闭调用 `map.clearSelection()`，同时清除高亮。
- [解码 Worker](../../stores/marker/decode.worker.ts) 保留原始二进制和字符串 ID 对应的记录偏移。地图仍只接收 `MarkerThin`，详情通过 `useMarkerStore().getDetail(id)` 按需读取单条记录。关联物品名复用筛选器的地区目录，特殊刷新规则按需读取系统配置。
- 坐标显示最多保留两位小数，复制使用原始 `pos` 数值，不叠加底图中心偏移。物品计数遵循[点位模型](../../../tdds/2-data-models.md)的统计口径。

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

`pnpm test:unit` 不启动浏览器。`pnpm test` 和 `pnpm test:browser` 会启动 Chromium，使用本地测试数据。Windows 上反复用新用户目录启动 Chrome 可能触发账户锁定。正式用例与临时截图脚本都要遵守 [Playwright 启动约束](../../../AGENTS.md)，通过[共享入口](../../../tests/infrastructure/chromium.ts)批量验证。

首次运行浏览器测试前执行 `pnpm exec playwright install chromium`，也可以通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定本机 Chrome。
