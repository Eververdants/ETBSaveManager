# 开发流程与约定

## 常用命令

| 动作            | 命令                              |
| --------------- | --------------------------------- |
| 安装依赖        | `pnpm install`                    |
| 仅前端开发      | `pnpm dev`                        |
| 完整 Tauri 开发 | `pnpm tauri dev`                  |
| Lint / 自动修复 | `pnpm lint` / `pnpm lint:fix`     |
| 格式检查 / 修复 | `pnpm format` / `pnpm format:fix` |
| 类型检查        | `pnpm typecheck`                  |
| 单测（一次性）  | `pnpm test:unit`                  |
| 单测（watch）   | `pnpm test:watch`                 |
| 前端构建        | `pnpm build`                      |
| 完整 Tauri 构建 | `pnpm tauri build`                |
| 版本号同步      | `pnpm sync-version`               |
| 图片压缩        | `pnpm optimize-images`            |

- Node 要求：`^20.19.0 || >=22.12.0`；包管理器 pnpm 10
- `pnpm test:unit` = `vitest run` + `node scripts/check-radius.mjs`（圆角守卫）

## 提交前检查

1. `pnpm typecheck` 通过（不引入无理由的 `any`）
2. `pnpm lint` 通过
3. `pnpm test:unit` 全绿（含圆角守卫）
4. 改了 `src-tauri/` 时再跑 `cargo test`（与 `cargo fmt --check`）
5. 改了前端构建配置/路由/大块组件后跑 `pnpm build`

## 代码约定

- 组件 `PascalCase.tsx`；hooks `useCamelCase.ts`；统一用 `@/` 别名
- 分层：
  - `domain/` 与 `utils/` 的纯逻辑不要 import React/Tauri（需要 Tauri 的放 `adapters/` 或 `services/`）
  - 全局状态放 `stores/`（zustand）；服务/Tauri 桥接放 `services/`
  - 共享类型集中在 `src/types/index.ts`；领域模型在 `src/domain/archive/models.ts`
- 样式：只用语义 token 与六档圆角，详见 `styling.md` / `../design/radius.md`
- 文案：三个 locale 同步，详见 `i18n.md`

## 提交与协作

- 提交小步、按层次拆分（如 i18n / types / components / docs 各一提交）；只暂存本次相关文件
- 改动前先读当前磁盘文件，避免覆盖其他人的未提交修改
- 不要提交任何密钥：Nexus API key 存在应用数据目录（`nexus-api.json` 已在 `.gitignore`），更新签名私钥只在本地与 GitHub Secrets
- 架构或目录变动时同步：`docs/agents/*`、三份 README（README.md / README-CN.md / README-HANT.md）的结构说明
- UI 动效/性能改动需在真实 Tauri 窗口验证，不要用普通浏览器数据代替；修复问题应解决根因而非逐帧补参数
