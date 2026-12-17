# AGENTS.md

本文件是空荧酒馆原神地图 V4 的编码代理指南，适用于仓库根目录和全部子目录。子目录有独立的 `AGENTS.md` 时，遵循更具体的约定。项目启动方式见 [README.md](./README.md)。

开始改动前，用 `git status --short --branch` 核对当前分支和工作区，并阅读目标目录的实现及相关文档。涉及合并、变基或同步分支时，按任务指定的目标核对 Git 基线。

## 1. 项目速览

- `genshin-web-v4` 是原神互动地图前台。首页 `/` 重定向到 `/map`，地区选择通过 `/map` 的 `area` 查询参数同步。
- 应用使用 Vue 3.5、Vue Router 5、Pinia 3、TypeScript 5.9 和 Vite 8。地图由 deck.gl 9 渲染，UI 使用 Reka UI 和 UnoCSS，数据请求与本地存储分别使用 Alova 3 和 Dexie 4。
- 使用 Node.js 22.12 或更高版本。包管理器为 `pnpm@10.11.0`，以 [package.json](./package.json) 和 `pnpm-lock.yaml` 为准。

## 2. 开发和验证

| 命令 | 用途 |
| --- | --- |
| `pnpm install --frozen-lockfile` | 按锁文件安装依赖 |
| `pnpm dev` | 启动 Vite 开发服务器，默认端口为 `20928` |
| `pnpm build` | 构建生产产物到 `dist/` |
| `pnpm lint` / `pnpm check:type` | 分别运行 oxlint 和 Vue TypeScript 检查 |
| `pnpm precommit` | 依次运行 `lint` 和 `check:type` |
| `pnpm test:unit` | 运行地图、SVG 和浏览器启动配置单测，不启动浏览器 |
| `pnpm test:browser` | 在同一 Node 进程里串行运行 `tests/genshin-map/*.browser.test.ts`，会启动 Chromium |
| `pnpm test` | 依次运行单元测试和浏览器测试，会启动 Chromium |
| `pnpm svg:generate` | 从 `src/assets/` 下的 SVG 生成对应的 PNG |

### 环境变量

- Vite 从 `envs/` 加载配置。以 [envs/.env](./envs/.env) 为模板，在 `envs/.env.local` 或 `envs/.env.<mode>.local` 填写本地配置，校验规则见 [envs/schema.ts](./envs/schema.ts)。
- 主服务提供 API，配置服务提供应用及系统配置，资源服务提供地图瓦片。开发代理通过对应的 `VITE_SERVICE_*_PROXY` 配置。本地配置使用 Git 已忽略的 `.local` 文件，日志、测试夹具和文档使用占位凭证。

### 按改动范围选择检查

- 改动应用代码后运行 `pnpm precommit` 及相关测试。路由、构建或资源入口改动用 `pnpm build` 验证。文档改动检查链接、路径及命令。
- 单元测试脚本显式列出文件。新增测试文件时，确认相应脚本可以收集到它。

### Windows 上的 Playwright 启动约束（含 AI 临时脚本）

本机曾在连续启动 Chrome for Testing 159 期间发生 Windows 账户锁定。已知 [Chromium 缺陷 541310282](https://issues.chromium.org/issues/541310282) 会让部分未加入域的 Windows 设备在新用户目录初始化时用空密码检查系统账户。即使只打开空白页、本地 HTML 或拦截所有 HTTP 请求，也可能累积登录失败。禁止通过重复启动来复现，禁止调整系统账户锁定策略来绕过问题。

- **用户暂停 Chromium 验证时**，只做静态检查、`pnpm precommit`、`pnpm test:unit` 等无浏览器验证。不要运行 `pnpm test`、`pnpm test:browser`、单个浏览器用例、截图命令或临时浏览器脚本。
- **正式用例**使用 [openMapBrowser](./tests/genshin-map/browser.ts)，每例独立创建并关闭 BrowserContext、Vite 服务和缓存，使用本地夹具并拦截外部 HTTP 请求。保留 `--experimental-test-isolation=none`，仅设置串行并发度仍会按文件启动进程。
- **临时脚本、截图和原型检查**也必须使用 [createTestBrowser](./tests/infrastructure/chromium.ts)。禁止直接调用 `chromium.launch()`、`launchPersistentContext()`、裸启动 Chrome 或用 CLI 截图绕开封装。每轮只创建一次，在同一脚本内批量检查尺寸和场景，按需新建上下文。不要复用个人浏览器配置目录。
- Windows 封装把 `AutofillAiWalletPrivatePasses` 和 `AutofillAmbientAutofill` 合并到 Playwright 原有的唯一 `--disable-features` 中。不得追加同名开关覆盖默认值，也不得用 `ignoreDefaultArgs: true`。升级 Playwright 时先跑[无浏览器单测](./tests/infrastructure/chromium.test.ts)。若默认参数读取失败、浏览器异常退出或再次出现相关的 4625 / 4740 事件，停止启动并报告，禁止退回裸启动或循环重试。

以下示例仅用于允许浏览器验证时从仓库根目录编写的临时 TypeScript 脚本。用 `pnpm exec tsx <脚本路径>` 执行。首次安装可用 `pnpm exec playwright install chromium`，指定本机浏览器使用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`，同样走上述封装。

```ts
import { createTestBrowser } from './tests/infrastructure/chromium'

const browser = createTestBrowser()
try {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    // 在这里打开目标页面，用同一个 page 检查多个视口。
  } finally {
    await context.close()
  }
} finally {
  await browser.close()
}
```

## 3. 架构入口

| 区域 | 入口 | 职责 |
| --- | --- | --- |
| 应用启动 | [src/main.ts](./src/main.ts)、[src/App.vue](./src/App.vue) | 安装 Pinia、路由和 i18n，处理全局错误、语言和外观设置 |
| 路由 | [src/router/index.ts](./src/router/index.ts)、[src/pages/](./src/pages/) | Vue Router 文件路由。`development` 页面在生产构建时排除，配置见 [vite.config.ts](./vite.config.ts) |
| 地图 | [src/pages/map/index.vue](./src/pages/map/index.vue)、[src/feature/genshin-map/](./src/feature/genshin-map/) | 页面解析地区和加载状态，地图宿主管理 Deck 实例，`core/` 管理相机、场景和控制，`layers/` 提供瓦片和点位图层 |
| 点位及图集 | [src/stores/marker/](./src/stores/marker/)、[src/stores/filter/](./src/stores/filter/)、[src/stores/icon/](./src/stores/icon/) | Worker 解码点位，筛选 Store 派生点位集合，图标 Worker 生成图集并支持 Canvas 2D 回退 |
| 配置及瓦片 | [src/stores/config/](./src/stores/config/)、[src/api/services/config/](./src/api/services/config/)、[src/api/services/assets/](./src/api/services/assets/) | 配置快照、地区瓦片配置、瓦片请求和 OPFS 缓存 |
| API | [src/api/](./src/api/) | Alova 入口和 `main`、`auth`、`config`、`assets` 服务，主服务实例负责访客认证及响应处理 |
| 本地设置 | [src/database/](./src/database/)、[src/stores/setting/](./src/stores/setting/) | IndexedDB KV 缓存、设置注册表、设备和账号偏好及修订冲突处理 |
| UI 和文案 | [src/ui/](./src/ui/)、[src/components/](./src/components/)、[src/locales/](./src/locales/) | UI 基础组件、可复用业务组件和 `zh-CN`、`en`、`en-US` 翻译 |

修改设置前可查阅 [用户设置设计](./tdds/11-user-settings.md)。[点位数据架构计划](./docs/plan/marker-data-architecture.md) 记录分片缓存和空间查询的设计，当前数据流以点位 Store 和解码 Worker 为准。

星球层级仍处于方案阶段，后续工作见[星球切换交接](./docs/handoff/planet-switcher.md)。

## 4. 代码和生成文件

- `@/` 指向 `src/`。Vite 自动导入 Vue API，Pinia 等其他依赖按现有模块显式导入。TypeScript 开启 `strict`，类型导入优先用 `import type`。
- 遵循 [.oxfmtrc.json](./.oxfmtrc.json) 和目标文件风格。需要格式化时，用 `pnpm exec oxfmt --write <文件...>` 指定本次改动的文件。
- 国际化界面文案沿用 Vue I18n。新增翻译键时同步维护 `zh-CN`、`en` 和 `en-US`，消息类型以 `zh-CN` 为基准。
- 修改设置时复用设置注册表和 `useSettingStore()`，保留账号覆盖、设备覆盖、默认值的优先级和修订冲突处理。
- 路由和自动导入声明 `types/router.d.ts`、`types/auto-import.d.ts` 由 Vite 开发服务生成。启动开发服务或运行浏览器测试后，核对生成声明的差异。
- `src/api/services/main/` 下的 `apiDefinitions.ts`、`createApis.ts`、`globals.d.ts` 由 Alova 生成。更新时设置 `VITE_SERVICE_MAIN_OPENAPI_URL`，用 `pnpm exec alova gen` 按 [alova.config.ts](./alova.config.ts) 重新生成。自定义请求行为放在服务入口。
- protobuf 协议源文件位于 `src/protobuf/schema/`，变更后用 `pnpm proto:build` 更新 `src/protobuf/index.mjs` 和 `index.d.ts`。

## 5. 地图运行时和控制句柄

- Vue 宿主通过 `setScene({ tileset, markers, atlas })` 同步场景快照。筛选变更传入新的点位数组，图集未就绪时传 `null`，卸载时调用 `dispose()`。
- 切区时协调瓦片、点位偏移和相机。筛选与图集更新保留视角。点位列表返回原始 `pos`，相机目标使用 `pos + tileset.center` 的地图坐标。
- 从 `[data-genshin-map="1"]` 找到地图根元素，通过 `data-map-state` 读取 JSON 快照，通过 `getMapControl(root)` 获取该实例的句柄。独立打包的适配器可在页面上下文中读取根元素的 `Symbol.for('kongying.genshin-map.control.v1')` 属性。
- `execute()` 支持 `getState`、`listMarkers`、`focusMarker`、`setCamera`、`resetCamera`。发送相机或定位命令前检查 `data-map-ready="true"`。句柄协议见 [地图文档](./src/feature/genshin-map/README.md)，实现见 [map-control.ts](./src/feature/genshin-map/core/map-control.ts)。
- 修改瓦片坐标、层级或预下载时复用 [tile-grid.ts](./src/feature/genshin-map/core/tile-grid.ts) 和 [tile-resource.ts](./src/api/services/assets/tile-resource.ts) 中的规则及缓存入口。

## 6. 提交约定

完成仓库修改并通过相关检查后，在回复前按规范创建本地提交。提交标题、类型、Gitmoji 和自动提交流程见 [Git 提交与自动提交规范](./docs/conventions/git-commit-message.md)。
