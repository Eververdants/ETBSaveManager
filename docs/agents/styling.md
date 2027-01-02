# 样式与视觉规范

> 只改样式时读本文 + `../design/radius.md`。完整圆角规则以 `docs/design/radius.md` 为准。

## Tailwind 语义 token

组件里只用 `src/styles/tailwind.css` 暴露的语义 utility，不写死颜色：

- 背景：`bg-canvas`、`bg-surface`、`bg-surface-2`、`bg-card`、`bg-elevated`
- 文字：`text-fg`、`text-fg-secondary`、`text-fg-tertiary`、`text-fg-disabled`
- 边框/分割：`border-line`、`border-line-strong`
- 主色/状态：`bg-primary` / `text-primary`、`bg-accent`、`bg-ok-soft` / `text-ok`、`bg-danger-soft` / `text-danger`、`bg-warn-soft` / `text-warn`、`bg-info-soft` / `text-info`

颜色变量在 `src/styles/themes/*.css` 定义，`tailwind.css` 的 `@theme inline` 把它们映射成 Tailwind 颜色。不要另起一套脱离 Tailwind 的 CSS 变量主题系统。

## 圆角

4px 基准，只允许六档 token：

`rounded-mark`(4) / `rounded-control`(8) / `rounded-group`(12) / `rounded-surface`(16) / `rounded-sheet`(24) / `rounded-pill`

- 按钮、输入框默认 `control`；`pill` 仅用于真正的胶囊/正圆
- 禁止 `rounded-[Npx]`、Tailwind 默认 `rounded-sm/md/lg/xl...`、旧 token（`tag/tile/panel/card/modal`）
- 嵌套表面满足 `外层半径 = 内层半径 + 内边距`（三项都取自阶梯）
- JS 几何读 `src/styles/radius.ts` 的 `RADIUS`
- 守卫：`pnpm test:unit` 会运行 `scripts/check-radius.mjs`

## 间距

- 全仓 4px 网格，不允许 6/10/14 这类半档
- 语义层级集中在 `src/components/layout/chromeLayout.ts` 的 `SPACE`：页面边距 24、表面内衬 16、组间距 12、控件内衬 8、图标↔文字 4–8
- 同级元素共用一档；嵌套表面逐层递减；以可见边缘为准审计

## 图标

- `lucide-react`，经 `src/components/ui/Icon.tsx` 渲染；传组件本身：`<Icon icon={Search} />`，不要传名字字符串
- `Icon` 设置 `size="1em"`，用 `text-*` 控大小；默认 `strokeWidth` 1.8
- 不要重新引入 Font Awesome 或全局图标注册表

## 主题

- 内置 10 个主题（light/dark + 8 个彩色）；额外主题 CSS 在 `src/styles/themes/*.css`
- 切换 `document.documentElement[data-theme]` 即生效；懒加载逻辑在 `src/styles/themes/loadTheme.ts`
- 主题状态与持久化在 `src/stores/themeStore.ts`（zustand）

## 动效与布局辅助

- 弹簧配置 token：`src/utils/ui/motion.ts`（`MOTION_SPRING` / `MOTION_EASE`），积分器：`src/utils/ui/spring.ts`
- 通用 hooks：`useCardSpringMotion`（卡片倾斜/抬升）、`useGridFlow` + `utils/ui/gridFlowLayout.ts`（卡片网格连续几何）、`useModalPresence`（弹层可打断进出场）
- 卡片退场参数在 `utils/ui/motion.ts`（`cardExitVisual`），Home / Trash / Dock 共用同一套时长
- Toast 堆叠布局：`utils/ui/toastLayout.ts`
- 动效需可打断、尊重 `prefers-reduced-motion`；性能敏感改动在真实 Tauri 窗口验证
