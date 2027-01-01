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

## 第 4 批（Bug 31–40）

| # | 位置 | 问题 | 修复方向 |
| - | ---- | ---- | -------- |
| 31 | `src-tauri/src/save_loader.rs:95-101` | `convert_filename` 用 `original.replace("SINGLEPLAYER_", "MULTIPLAYER_")` 替换字符串中所有出现，存档名本身含 `SINGLEPLAYER_` 时被误改并导致 MAINSAVE 注册表不匹配。 | 仅用 `strip_prefix("SINGLEPLAYER_")` 替换前缀。 |
| 32 | `src-tauri/src/save_editor.rs:447-473` | 第二次重复检查命中时将 `AppError::DuplicateName` 用 `format!("Failed to rename temp file: {}", e)` 转成普通字符串再包成 `General`，丢失 `duplicate_name` 类型，前端的一键改名建议失效且报错带重复前缀。 | 直接返回原 `AppError`（`return Err(e)`）。 |
| 33 | `src-tauri/src/save_editor.rs:1133-1161` | `create_player_data_field` 在存档原本没有 `PlayerData` 字段时直接用裸 Steam ID 作 Map key，未走 `resolve_player_full_keys` 解析 EOS 后缀；游戏忽略裸 key，玩家背包/理智丢失。 | 复用 `resolved_key_for` 生成完整 key。 |
| 34 | `src-tauri/src/save_editor.rs:433-437,466-470` | 回滚 `removed_old_entry` 时调用 `add_save_to_mainsave(old_name)` 重新注册为可见；原存档本就隐藏（仅 display-name 被清理），失败回滚后会被错误地设为可见。 | 仅恢复被删除的 display-name 映射，不重新注册可见性。 |
| 35 | `src-tauri/src/mods.rs:652-660` | `find_ue4ss_base` 文档声明查找 loader DLL 或核心 DLL `UE4SS.dll`，实现只查 `KNOWN_LOADER_DLLS`；不含 proxy DLL 的发行包会误报 `ue4ss-layout-unrecognized`。 | 在找不到 loader DLL 时回退查找 `UE4SS.dll`。 |
| 36 | `src-tauri/src/nexus_download.rs:1275-1280` | `filename*=` 按 RFC 5987 为百分号编码文本，代码直接返回 `UTF-8''` 后的原始串，含空格/中文的文件名被保存为 `%20` 等字面量。 | 对 `filename*` 做 percent-decoding 后再作为文件名。 |
| 37 | `src-tauri/src/nexus_download.rs:521-526` | 每次首次创建 embed 窗口都调用 `window.on_window_event` 注册新回调，反复打开/关闭后监听器不断累积，主窗口移动/缩放时重复执行 `sync_embed_position`。 | 用一次性标志保证事件监听只注册一次。 |
| 38 | `src-tauri/src/save_editor.rs:255-268` + `src-tauri/src/save_batch.rs:362-367` | 编辑保存用「首字母大写」生成难度后缀，而 `check_archive_name` 与 `new_save.rs` 用 alphanumeric 过滤；含非字母数字难度时两者预测文件名不一致，冲突预检失效且写出文件不匹配 `save_utils::parse_save_filename` 正则。 | 与创建流程统一 alphanumeric 过滤并校验非空。 |
| 39 | `src-tauri/src/mod_install.rs:2075-2078` | 重装切换目标目录后 `created_dirs` 无条件继承旧 manifest；卸载时会在新目标目录下尝试删除旧目标创建的空目录，误删无关目录。 | 仅在 `same_target` 时继承旧 `created_dirs`。 |
| 40 | `src-tauri/src/common.rs:177-196` | `write_mainsave` 写临时文件失败时未删除 `MAINSAVE_temp.sav`，而 `delete_file` 明确禁止删除该名称，失败残留会长期滞留。 | 写入/重命名失败时清理临时文件。 |

## 第 5 批（Bug 41–50）

| # | 位置 | 问题 | 修复方向 |
| - | ---- | ---- | -------- |
| 41 | `src/utils/nameParser.ts:192-238` | `expandRange` 只展开模板中第一个 `{a-b}` 范围，后续范围标记原样残留为字面量。 | 递归/循环展开所有范围标记并组合笛卡尔积。 |
| 42 | `src/utils/nameParser.ts:314-328` | `DIFFICULTY_KEYWORDS` 同时收录 `Hard`/`hard` 却遗漏 `HARD`/`NIGHTMARE` 等大写形式，关键词匹配大小写敏感导致识别失败。 | 统一转小写后匹配关键词。 |
| 43 | `src/services/resourceScheduler.ts:229-253` | `PriorityTaskQueue.tick` 在 rAF 回调里 `this.tasks.shift()` 移除队首；若等待期间插入更高优先级任务并排序到头部，会移除错误任务并重复执行已跑过的任务。 | 按任务唯一 id 移除已执行任务。 |
| 44 | `src/services/resourceScheduler.ts:437-440` | `predict()` 在目标操作已激活时无条件 `clearPrediction()`，会误清另一个类型的预测及其占位操作。 | 仅当预测属于该已激活类型时才清理。 |
| 45 | `src/services/storageService.ts:304` | `cache = JSON.parse(content)` 未校验解析结果是普通对象；若 `settings.json` 为 `null`/标量，后续 `cache[key]` 抛 TypeError 且再也无法加载。 | 校验为非空对象，否则回退空缓存。 |
| 46 | `src/components/create/CreateStudio.tsx:113-122` | 单模式防抖 `checkArchiveName` 的 await 没有 catch，IPC 拒绝时 `setCheckingName(false)` 不执行，校验图标永久旋转。 | 添加 `.catch()` 或 `try/finally` 复位 `checkingName`。 |
| 47 | `src/utils/nexusBbcode.ts:200-204` | 裸 URL 自动链接时无条件剥离去尾 `)`，把 `https://.../Foo_(bar)` 这类合法 URL 截断。 | 仅在右括号多于左括号时视为句尾标点。 |
| 48 | `src/utils/floatingButtonProtection.ts:55,70` | `expectedPosition` 在初始化时计算一次并被 MutationObserver 闭包捕获，窗口跨断点 resize 后仍用旧期望值比对。 | 每次回调内重新计算 `getExpectedPosition()`。 |
| 49 | `src/utils/floatingButtonProtection.ts:108-147` | `safeModifyBodyStyles` 在 rAF 中才记录 `original`；调用方若立即执行 cleanup，空 `original` 先应用、样式后应用，导致 body 样式永久残留。 | 同步记录原始值/应用标记，或取消待执行的 rAF。 |
| 50 | `src/services/updateService.ts:316` | `parseVersion` 对非数字版本段直接 `map(Number)` 得 `NaN`，所有 `NaN > x` 为 false，导致含非数字段的版本比较静默失效。 | 过滤/归零非法数字段并校验主版本格式。 |

## 第 6 批（Bug 51–60）

| # | 位置 | 问题 | 修复方向 |
| - | ---- | ---- | -------- |
| 51 | `src/stores/downloadStore.ts:47-65` | `initDownloadEvents` 缓存的 `listening` Promise 在 resolve 前若发生 `disposeDownloadEvents`，旧 listener 无法被取消（`stop` 为 undefined），下一次 mount 又注册新 listener，造成监听器泄漏与重复完成/失败提示。 | 记录已解析的 unlisten；dispose 时若仍在 pending，待其 resolve 后立即卸载。 |
| 52 | `src/views/ModDownload.tsx:177-227` | 嵌入页 `useEffect` 依赖异步获取的 `modName` 与 `t`，拿到详情或切换语言会先 `nexus_embed_close` 再重新 `open`，无谓重建 WebView 并丢失页面滚动/表单状态。 | 用 ref 保存最新 `modName`/`t`，effect 仅在 `url`/`id`/`fileId` 变化时重建。 |
| 53 | `src/utils/disableInteractions.ts:13-37` | `app-global-find` / `app-global-find-next` 事件无任何监听者；且 `App.tsx` 捕获阶段先拦截 Ctrl+F/F3 并 `stopPropagation`，F3 的「下一项/上一项」转发彻底失效。 | 统一由 App 的搜索快捷键处理，移除死事件分支或让事件真正驱动结果导航。 |
| 54 | `src/views/Settings.tsx:85-100` | 语言切换成功后立即用切换前的闭包 `t("app.name")` 调 `set_window_title`，窗口标题先闪旧语言，再由 main.tsx 的订阅纠正。 | 直接使用 `switchLanguage` 已确定的新 locale 对应应用名（或交给订阅统一设置）。 |
| 55 | `src/components/ui/BaseModal.tsx:91-99` | `dismissable={false}` 时关闭按钮仍渲染且 `onClick` 无条件调用 `onClose`，与不可关闭语义矛盾。 | 关闭按钮仅在 `dismissable` 为真时渲染/生效。 |
| 56 | `src/components/ui/SpringSegmentedControl.tsx:119-122` | `options.findIndex(...)` 返回 -1 时被 `Math.max(0, ...)` 钳到 0，传入不在选项中的 value 时滑块高亮第一项。 | 未找到时隐藏滑块或退化为不更新目标。 |
| 57 | `src/services/resourceScheduler.ts:789-791,960-977` | `applyProfile` 删除 `data-performance-mode` 后 `protectRenderQuality` 立即设回 `"auto"`；切到非渲染优先操作时又只清缓存不删 DOM 属性，导致 `"auto"` 永久残留。 | 统一由 `protectRenderQuality` 负责属性读写，不与 `applyProfile` 互相覆盖。 |
| 58 | `src/utils/nameParser.ts:156-160` | `isHeaderRow` 只要有 1 个字段命中别名就判定为表头；名为 `name`/`名称` 的数据行会被整行跳过。 | 要求至少 2 个字段命中（或 name + 其他字段）才认定为表头。 |
| 59 | `src/utils/performance.ts:198` | 长任务监控用 `"PerformanceLongTaskTiming" in window` 判断支持性，该接口并非 window 属性，条件恒为 false，长任务监控永不启用。 | 改用 `PerformanceObserver.supportedEntryTypes.includes("longtask")`。 |
| 60 | `src/utils/performance.ts:334-347` | `debounce` 内部 `func(...args)` 丢失调用方 `this` 上下文（与同文件 `throttle` 的 `func.apply(this, args)` 不一致）。 | 改为 `func.apply(this, args)`。 |

