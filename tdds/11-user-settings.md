# 用户设置

`TDD-11`

每个设置项有一个稳定的键，例如 `app.theme`。每个账号可以单独覆盖某个键，设备也可以保存一份偏好。读取时按 **账号覆盖 → 设备覆盖 → 注册表默认值** 取值。这样，共用浏览器的两个账号可以使用不同主题，也可以共同沿用设备语言。

## 存储结构

Dexie 的 `userSettings` 表以 `[ownerId+settingKey]` 为复合主键。一行对应一个归属下的一项偏好。

```ts
type OwnerId = number | 'device'

type SettingRow = {
  ownerId: OwnerId
  settingKey: string
  schemaVersion: number
  revision: number
  updatedAt: number
} & (
  | { mode: 'override'; settingValue: unknown }
  | { mode: 'inherit' }
)
```

例如，账号 42 主动选择跟随系统时写入以下记录。即使设备偏好为 `dark`，这个账号也按操作系统的配色显示。用户选择「使用设备设置」才将账号记录改为 `inherit`。

```json
{
  "ownerId": 42,
  "settingKey": "app.theme",
  "schemaVersion": 1,
  "revision": 3,
  "updatedAt": 1795824000000,
  "mode": "override",
  "settingValue": "auto"
}
```

| 字段 | 约定 |
| --- | --- |
| `ownerId` | 数字为已确认的账号 ID。`'device'` 表示此浏览器的设置，访客直接使用这一层。 |
| `settingKey` | 使用稳定的 `域.名称` 键。界面文案或菜单位置调整时沿用原键。 |
| `schemaVersion` | 此键的值格式版本，从 1 开始。由开发者随格式变更递增。 |
| `revision` | 此行的本地修订号，从 1 开始。修改值、恢复继承或迁移写回成功时递增。 |
| `updatedAt` | 最后一次写入的 Unix 毫秒时间戳，供展示和诊断。并发判断使用 `revision`。 |
| `mode` | `override` 保存显式选择，包括恰好等于默认值的选择。`inherit` 沿用下一层。新用户缺行时也沿用下一层。 |

## 设置项注册表

沿用 `src/database/schemas/settings.ts` 的 Zod 定义，在同一处登记每个键的当前版本、值校验器、默认值和逐版迁移函数。持久化边界读取 `unknown`，业务代码通过键推导值类型。注册表提供默认值，首次读取无需为用户创建记录。

| 首批键 | v1 允许的值 | 默认值 |
| --- | --- | --- |
| `app.theme` | `'auto' \| 'light' \| 'dark'` | `'auto'` |
| `app.locale` | 项目语言资源键，目前为 `'zh-CN' \| 'en' \| 'en-US'` | `'zh-CN'` |
| `app.brandColor` | OKLCH 对象 `{ l, c, h }`，三个数均有限，`0 ≤ l ≤ 1`、`0 ≤ c ≤ 0.4`、`0 ≤ h < 360` | `{ l: 0.6, c: 0.1, h: 48 }` |

注册表的键推导出 `SettingKey`，校验器的输出推导出对应的 `SettingValue<K>`。例如，增加地图点位透明度时，在 `src/database/schemas/settings.ts` 的 `settingRegistry` 中加入一行即可。

```ts
// settingRegistry 对象内
'map.markerOpacity': defineSetting(z.number().min(0).max(1), 1),
```

这样业务代码可以调用 `settings.set('map.markerOpacity', 0.8)`。现有用户缺少该键时自然得到默认值 1，数据库也无需升级。

界面读取解析后的值，编辑时指明目标归属。主题控件绑定三态选择，渲染层根据 `auto` 和系统配色计算实际亮暗。品牌色只保存三个输入通道，CSS 色阶由渲染层派生。

## 版本与迁移

| 发生的变化 | 处理方式 |
| --- | --- |
| 用户把主题从 `auto` 改为 `dark` | 保持主题的 `schemaVersion`，该行的 `revision` 加 1。 |
| 新增独立设置键，或调整某键的默认值 | 更新注册表。新默认值只影响沿用默认值的用户。 |
| 改变值的类型、单位、含义，或开始写入旧校验器无法识别的值 | 递增该键的 `schemaVersion`，保留旧校验器并登记从旧版到新版的转换。 |
| 调整表、主键或索引 | 递增 Dexie 数据库版本，通过数据库升级事务处理。 |

假设未来 `app.theme` v2 需要对象结构，v1 的 `"dark"` 迁为 `{ "mode": "dark" }`，`"auto"` 迁为 `{ "mode": "auto" }`。若再发布 v3，v1 记录依序执行 v1 → v2 → v3。只有主题记录需要转换。

1. **读取**时先检查归属、键和版本。旧版覆盖值在内存中依序校验、转换，每一步的结果必须符合下一版的校验器。继承记录直接向下一层取值。读取保持只读，便于多标签页订阅。下次实际修改时，在同一事务中写入当前格式并递增一次修订号。
2. **兼容故障**按键处理。未知键原样保留。遇到较新的版本、非法值或迁移失败时，界面可暂用下一层的值，并得到该项不可编辑的状态。保留原始记录，拦截对此行的自动写回、编辑和重置，其他设置仍可使用。
3. **写入与重置**在同一事务内重读目标行，检查格式可写及编辑时取得的修订号，缺行按修订号 0 处理。修订号不符时返回冲突和最新记录，供界面重新加载。显式值须通过当前校验器。重置已有覆盖时保留一行 `inherit` 并递增修订号，避免旧标签页把已重置的值写回来。缺行或已继承时重置为空操作。

`revision` 用于检测本地写入冲突。若产品需要让用户撤销历史修改，可按 `[ownerId, settingKey, revision]` 另存每次提交的快照，恢复时将选中的值作为新的修订提交。

## 首版接入

首版以空库为起点，`app-database` 的数据库版本为 1，包含 `kv` 和 `userSettings`。曾运行旧开发版本时，可在浏览器 DevTools 中清除旧数据库后刷新。三个控件的持久化都由 `useSettingStore()` 负责。

应用当前通过访客授权访问地图服务，默认使用 `'device'`。接入账号登录后，在取得已认证的数字账号 ID 时调用 `settings.setOwner(id)`，退出时调用 `settings.setOwner('device')`。切换归属后，等 `canEdit(key)` 为真再提交编辑。

```ts
const settings = useSettingStore()
await settings.set('app.theme', 'auto') // 显式跟随系统
await settings.reset('app.theme') // 账号恢复设备值，设备恢复注册表默认值
```

对于拖动选色等持续编辑，开始时通过 `revisionFor(key)` 捕获修订号，在提交时原样作为 `set` 的第三个参数传入。写入和重置均返回是否成功，界面可通过 `errorFor(key)` 展示原因。根组件负责应用主题、品牌色及语言，菜单只负责编辑。
