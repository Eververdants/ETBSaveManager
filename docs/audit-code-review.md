# 代码审查 Bug 记录

> 审查范围：`src/`（React/TS 前端）与 `src-tauri/src/`（Rust 后端）。
> 记录规则：每发现 10 个 bug 追加一批，全部审查完成后逐项修复并小步提交。

## 第 1 批（Bug 1–10）

| # | 位置 | 问题 | 修复方向 |
| - | ---- | ---- | -------- |
| 1 | `src/adapters/tauri/playerAdapter.ts` | Tauri 拒绝值为 `{type,message}` 普通对象，适配器用 `String(error)` 得到 `[object Object]`；`getPlayerUniqueIds` 还忽略后端 `success:false`/缺失 `map`。 | 复用统一错误归一化函数，并检查响应字段。 |
| 2 | `src/stores/archiveStore.ts` | 非 silent 的 `load()` 启动 `loading-archives` 调度操作，但被更新的 `load()` 抢占后提前 return，永远不调用 `endOperation`，操作泄漏。 | 在 `finally` 中按活跃非 silent 请求计数结束操作。 |
| 3 | `src/stores/archiveStore.ts` + `src/views/Home.tsx` | `load()` 内部吞掉异常并始终 resolve，Home 的 `refreshList` 无论成败都提示“已刷新”。 | `load()` 返回布尔成功状态，Home 仅在成功时提示。 |
| 4 | `src/views/EditArchive.tsx` | 直接 `invoke` 后按 `err.message`/`String(err)` 取错误，后端对象错误显示为 `[object Object]`，且“拒绝访问/文件被占用”判断失效。 | 使用统一错误归一化读取 `message`。 |
| 5 | `src/views/CreateStudio.tsx` | 单建/批量创建异常同样把后端对象错误转成 `[object Object]`。 | 使用统一错误归一化。 |
| 6 | `src/views/EditArchive.tsx` | 存档名校验仅检查 `_`，未按创建流程校验字符集与 64 字符上限，允许输入保存时才失败的名字。 | 复用 `validateArchiveNameInput` 与对应提示。 |
| 7 | `src/views/EditArchive.tsx` | `Ctrl+1/2/3` 切换标签页的快捷键在输入框内也生效并 `preventDefault`，打断正常输入。 | 可编辑元素聚焦时忽略数字快捷键。 |
| 8 | `src/domain/archive/creation.ts` + `src-tauri/src/new_save.rs` | 创建存档时 `inventory.filter(Boolean)`（以及 Rust 端的 `.filter(!is_empty())`）会丢弃空槽位，道具从后面的槽位整体前移，主手/副手位置错位。 | 保留 12 槽位，空槽写 `"None"`，Rust 端也保留位置。 |
| 9 | `src/domain/archive/creation.ts` | 批量创建未填前缀时直接用关卡 key 当存档名，`L_AfterParty` 等含 `_` 的名字违反映前端命名规则，创建后在编辑页被判非法。 | 清理关卡 key 生成合法存档名（`_` 替换为空格等）。 |
| 10 | `src/components/mods/NexusLibrary.tsx` | `clearKey()` 后 `catalog=null, failed=false`，`showLoading = !catalog && !failed` 恒真，界面永远停在骨架屏，无法重新填 key。 | `needsKey` 时不进入 loading 分支。 |

## 第 2 批（Bug 11–20）

| # | 位置 | 问题 | 修复方向 |
| - | ---- | ---- | -------- |
| 11 | `src/services/resourceScheduler.ts` + `src/components/system/PerformanceMonitor.tsx` | `PerformanceMonitor` 派发 `scheduler-fps` / `scheduler-memory` 事件，但没有任何监听者，`feedFps`/`feedMemory` 从不被调用，过载检测与降级失效。 | 调度器 `start()` 订阅两个事件、`stop()` 取消订阅并转发数据。 |
| 12 | `src/App.tsx` | 路由切换时每次 `beginOperation(op)` 却从不结束上一个路由操作，操作集合不断累积且主导优先级可能长期错位。 | effect cleanup 中结束当前路由对应的操作。 |
| 13 | `src/stores/undoStore.ts` | `undoById` 在动作没有 `redo` 时把整个 `future` 清空，与 `undo()` 保留 redo 栈的行为不一致。 | 无 `redo` 时保留现有 `future`。 |
| 14 | `src/views/EditArchive.tsx` + `src/components/loadout/LoadoutBoard.tsx` | 编辑页把 `PlayerDraft` 映射为 `EditablePlayer` 时丢掉局部 `id`，新增玩家后 `LoadoutBoard` 找不到原选中 id，选中项跳回第一个玩家。 | `EditablePlayer` 保留可选 `id` 并在双向映射中传递。 |
| 15 | `src/components/archive/ArchiveCard.tsx` 等 | 封面 `onError` 把内联 `opacity` 置 0 后没有 `onLoad` 复位；`src` 变化（如关卡刷新/图片恢复）后图片永久不可见。 | `onLoad` 时清空内联 `opacity`。 |
| 16 | `src/hooks/useCardSpringMotion.ts` | 指针坐标按 `rect.width/height` 归一化，尺寸为 0 时产生 `NaN`/`Infinity` 并写入 transform。 | 宽高非正时跳过指针更新。 |
| 17 | `src/services/storageService.ts` | 关键键 `setItem` 立即落盘，但 `removeItem` 只走 500ms 防抖；崩溃会复活已删除的主题/语言。 | 删除关键键时同样立即 `saveToFile()`。 |
| 18 | `src/services/updateService.ts` | `canCheckUpdate` 对损坏/非数字的 `lastUpdateCheck` 计算得 `NaN`，`NaN >= 24` 恒 false，永久禁止检查更新。 | 非法时间戳视为从未检查。 |
| 19 | `src/services/updateService.ts` | `tag_name.replace("v","")` 会删除任意位置首个 `v` 且缺少 `tag_name` 的 API 载荷直接抛 TypeError，被误报为网络错误。 | 只剥离开头 `v`，过滤无 tag 的载荷并给出可分类错误。 |
| 20 | `src/utils/formatFileSize.ts` | 正数但小于 1 字节时 `Math.floor(log/...)` 为 -1，返回 `"0.5 undefined"`。 | 单位索引下限钳制为 0。 |

## 第 3 批（Bug 21–30）

| # | 位置 | 问题 | 修复方向 |
| - | ---- | ---- | -------- |
| 21 | `src-tauri/src/save_loader.rs` | `load_all_saves_sync` 注释有 Phase 0b/0c 却漏了 Phase 0，`SINGLEPLAYER_` 存档在主加载路径永不转换为 `MULTIPLAYER_`（仅未使用的 metadata 路径会转）。 | 在主加载路径补上 `convert_singleplayer_archives`。 |
| 22 | `src-tauri/src/save_editor.rs` | 编辑存档新增玩家时直接用裸 Steam ID 作为 `PlayerData` key，未像创建流程那样解析 EOS 后缀；游戏忽略裸 key，且保留逻辑可能删掉同一玩家的 EOS 条目。 | 在 `process_player_data` 中批量解析 full key，并用于匹配/保留/新建。 |
| 23 | `src-tauri/src/save_utils.rs` | `get_save_games_base_dir` 硬编码反斜杠拼接，与 `common.rs` 的正斜杠路径不一致；非 Windows/测试环境 `hidden` 判定恒为 true。 | 使用逐段 `join` 生成平台无关路径。 |
| 24 | `src/utils/nameParser.ts` | 输入带 UTF-8 BOM 时首行表头无法识别（BOM 粘在首个字段上），产生脏存档名/误把表头当数据。 | 解析前剥离开头 BOM。 |
| 25 | `src/views/Home.tsx` | 可见性切换的 undo/redo 在 `applyVerified` 中先写入未验证状态，且 catch 后吞掉错误，导致失败的 undo 被当成成功移入 redo 栈。 | 仅写入已验证状态并让错误向上抛出。 |
| 26 | `src/components/create/LevelGallery.tsx` 等 | 多处 `useMemo`/`useCallback` 依赖稳定的全局 `t` 引用而无 `locale`，切换语言后过滤/选项文案不刷新（LevelGallery、LevelPicker、LoadoutBoard、NexusLibrary）。 | 依赖列表加入 `locale`。 |
| 27 | `src/views/Settings.tsx` | GPU 切换失败提示用 `String(error)`，Tauri 对象错误显示为 `[object Object]`。 | 使用统一错误归一化。 |
| 28 | `src/stores/appStore.ts` + `src/views/Settings.tsx` | `setLanguage` 吞掉 `switchLanguage` 失败并 resolve，Settings 的成功路径照常执行，`languageSwitchFailed` 提示永不触发。 | `setLanguage` 返回布尔值，Settings 失败时提示。 |
| 29 | `src/utils/nexusCatalog.ts` | `formatNexusRelativeTime` 直接四舍五入且阈值按毫秒判断，59.6 分钟显示为“60 分钟后/前”，23.6 小时显示为“24 小时后/前”，单位边界错误。 | 按单位取整后再判断进位/切换单位。 |
| 30 | `src/styles/themeStore.ts` | 持久化的主题 id 若已不存在（旧版本/损坏配置），`init()` 调用 `setTheme` 失败后仍把 `initialized` 置 true，DOM 没有 `data-theme`，界面处于无主题回退状态。 | 应用失败时回退到默认主题并写入状态。 |

