# AGENTS.md

Escape The Backrooms 存档管理器：React 19 + TypeScript + Tailwind CSS v4 + Tauri 2（Rust），Windows 专用。

**本文件只是路由，不要一次读完所有文档。** 按当前任务只读对应的一篇：

| 你要做的事                      | 只读这些                                           |
| ------------------------------- | -------------------------------------------------- |
| 找文件、改路由 / 数据流 / 分层  | `docs/agents/architecture.md`                      |
| 改样式、主题、圆角、间距、动效  | `docs/agents/styling.md` + `docs/design/radius.md` |
| 改文案、加 i18n key、更新公告   | `docs/agents/i18n.md`                              |
| 跑命令、验证、提交与代码约定    | `docs/agents/workflow.md`                          |
| Nexus 数据 / 额度 / 密钥 / 下载 | `docs/features/nexus-api.md`                       |
| Nexus 列表 / 详情 / 下载页界面  | `docs/features/nexus-ui.md`                        |
| 应用更新、签名与发布流程        | `docs/features/updater.md`                         |

## 不可违反的硬约束

- 提交前 `pnpm typecheck`、`pnpm lint`、`pnpm test:unit`（含圆角守卫 `scripts/check-radius.mjs`）必须通过；改 `src-tauri/` 时再跑 `cargo test`。
- 样式只用 `docs/design/radius.md` 的六档圆角 token 与 4px 网格；禁止 `rounded-[Npx]`、Tailwind 默认圆角与旧 token。
- 图标用 `lucide-react`，经 `src/components/ui/Icon.tsx` 传组件渲染；不要引入 Font Awesome 或全局图标注册表。
- 文案三个 locale（zh-CN / zh-TW / en-US）同步修改；组件不要直接 import locale JSON。
- 密钥绝不入库：Nexus API key 在应用数据目录（`nexus-api.json`），更新签名私钥只在本地与 GitHub Secrets。
- 改文件前先读当前磁盘内容；提交小步拆分、只暂存本次相关文件。
- UI 动效 / 性能改动需在真实 Tauri 窗口验证，不要用普通浏览器数据代替；修问题找根因，不逐帧补参数。
