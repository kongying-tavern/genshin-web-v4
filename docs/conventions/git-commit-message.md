# Git 提交与自动提交规范

本项目采用扩展 Gitmoji 格式。标题沿用 Angular 风格的类型与可选范围，用 Gitmoji 表达变更意图。类型覆盖 `chore`、`style` 等常见类别，并保留本项目使用的 `deps` 和 `init`。[Gitmoji 规范](https://gitmoji.dev/specification) · [Angular 提交指南](https://github.com/angular/angular/blob/main/contributing-docs/commit-message-guidelines.md#commit-message-header) · [AngularJS 提交指南](https://github.com/angular/angular.js/blob/master/DEVELOPERS.md#git-commit-guidelines)

## 提交标题

```text
<type>(<scope>): <gitmoji> <中文摘要>
<type>: <gitmoji> <中文摘要>
```

- 类型使用下表中的小写名称。范围可省略，填写时使用小写模块名或主题，例如 `map`、`vite`、`deps`。
- 在冒号后放一个 Gitmoji，建议直接写 Unicode 表情，也接受对应的 `:shortcode:`。表情前后各留一个半角空格。
- 用简短中文描述实际改动，保留专有名词的原写法。中文与英文、阿拉伯数字之间留一个半角空格。标题最多 72 个字符，末尾省略句号。
- 需要解释动机或影响时，可在空行后写正文。破坏性变更在页脚用 `BREAKING CHANGE: <说明>` 记录影响和迁移方式，也可在标题的冒号前加 `!`。回退提交在正文注明被回退的提交 SHA。[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/#specification)

## 类型与默认 Gitmoji

| 类型 | 默认 Gitmoji | 短码 | 用途 |
| --- | --- | --- | --- |
| `feat` | ✨ | `:sparkles:` | 新增功能 |
| `fix` | 🐛 | `:bug:` | 修复缺陷 |
| `docs` | 📝 | `:memo:` | 更新文档 |
| `style` | 🎨 | `:art:` | 调整代码排版、空格等格式 |
| `refactor` | ♻️ | `:recycle:` | 整理实现、保持行为一致 |
| `perf` | ⚡️ | `:zap:` | 改善性能 |
| `test` | ✅ | `:white_check_mark:` | 新增或维护测试 |
| `build` | 🔨 | `:hammer:` | 调整构建工具、打包配置或脚本 |
| `ci` | 👷 | `:construction_worker:` | 修改 CI 配置或工作流 |
| `revert` | ⏪️ | `:rewind:` | 撤销已有提交 |
| `chore` | 🔧 | `:wrench:` | 维护仓库工具、开发配置或生成文件 |
| `deps` | 📦️ | `:package:` | 管理依赖与锁文件 |
| `init` | 🎉 | `:tada:` | 初始化项目 |

`pnpm cz` 按类型填入默认短码。手写提交时，可以选用更贴合实际变更的 Gitmoji，例如安全修复用 🔒️，依赖升降级用 ⬆️ 或 ⬇️，CI 构建修复用 💚。[Gitmoji 列表](https://gitmoji.dev/)

```text
fix(map): 🐛 修复切换地区后的瓦片错位
chore(lint): 🔧 更新格式化配置
deps: ⬆️ 升级 deck.gl
ci: 💚 修复 CI 构建
```

## AI 自动提交

1. 完成本次仓库修改并通过相关检查后，AI 在回复前创建本地 Git 提交。用户指定提交时机、范围或分支时，按用户要求执行。
2. 提交前核对 `git status --short` 和暂存区差异。仅把本次任务的改动纳入提交，保留其他改动及其暂存状态。
3. 默认在当前工作分支追加提交，提交后核对提交号和文件范围。远端推送按用户指示执行。新规范适用于后续提交。
