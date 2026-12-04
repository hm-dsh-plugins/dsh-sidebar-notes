# dsh-sidebar-notes 交叉评审记录

| 项 | 值 |
|---|---|
| 被评审提交 | `5be5129c1b55c6e53bdf0f8e58d2923225308c87`（`fix: 插入便签时把图片也放进输入框`） |
| 分支 | `main`（`git branch --show-current`） |
| 评审时间 | 2026-12-04T22:29:35+08:00（Asia/Shanghai） |
| 轮次 | 第 1 轮——`code-reviews/` 此前不存在，因此没有上一轮记录 |
| 评审范围 | `git log` 全部 38 个提交（重点 `5962b00`…`5be5129` 的便签页、输入框、图片、面板相关提交）；全仓 `src/`、`lib/`（核对构建产物与源码一致）、`scripts/`、`README.md`、`package.json` |
| 评审开始时工作区 | `git status --porcelain` **无输出**（干净），`HEAD` = `5be5129c1b55c6e53bdf0f8e58d2923225308c87` |
| 评审期间新增 | 仅本目录 `code-reviews/2026-12-04T22-29-35+0800_5be512/`（本文件与 `scripts/` 下的探针）；未修改、未 `git add`、未提交任何生产代码或测试代码 |

评审结束后的工作区里，`git status --porcelain --untracked-files=all` 只有本目录的记录与探针文件（原文见第四节），这些不在评审对象内。

以下所有文件链接均相对仓库根目录。

## 一、历史变更（首次评审）

38 个提交的整体演进是清楚的：最初是「一个会话一组纯文本便签 + 侧边栏计数」，随后加入图片附件（`0b2b54b`）、把输入框移入便签页并改成「先写文字再添加」（`5962b00`）、把暂存入口挪到对话工具行（`62ba456`）、把入口改成一个面板（`4b3e562`），最后让「插入」把图片也放进输入框（`5be5129`）。逐个核对了功能性/修复性提交：

| 提交 | 声称 | 核对结果 |
|---|---|---|
| `fee3c86` | 重复点击不堆空便签 | 后续被 `5962b00` 的「文字随创建写入」取代；当前 UI 在输入为空时按钮不可用、回车不提交（[NotesBody.jsx:471-479](src/client/NotesBody.jsx#L471-L479)），空便签不会产生。成立 |
| `3ce2b17` | 单一分组面、工作区标题、顶部添加行 | 分组面与工作区标题仍在；添加行在 `d73872b` 移到末尾（[NotesBody.jsx:454](src/client/NotesBody.jsx#L454)），与 README 一致。成立 |
| `6d82fef` / `2e35ff4` | 删除要二次确认、可复制 | 二次确认（`confirming` 状态）、复制与成功态都在（[NotesBody.jsx:146-155](src/client/NotesBody.jsx#L146-L155)、[L357-401](src/client/NotesBody.jsx#L357-L401)）。成立 |
| `b00bc46` / `11ef42a` | 插入到草稿、绝不替换选区 | 现在的 `insert.js` 把插入点收敛为 `{start: caret.end, end: caret.end}`（[insert.js:62-63](src/client/insert.js#L62-L63)），不会覆盖选区。成立；图片一半当时缺失，正是 `5be5129` 修的对象 |
| `def8bdc` / `ec7999e` | 工作区合计、初始化列表缓存 | `sidebar-badges.js` 的 `list = null`、`document.body ?? documentElement` 都在；DOM 契约与 DSH `ui-workspace/src/client/rows/Rows.tsx:233-265` 当前结构（folder / chevron / projectText>span.title / rowActions）一致。成立（运行时未验证，见第三节） |
| `291976d` / `09ac35c` | 便签按会话隔离并在行上标记 | 存储按会话分目录；行标记后来换成圆点，数据来源仍是同一 `counts`。成立 |
| `5e68381` / `79a2e1b` | 圆点坐在行首、仅在空闲时渲染 | 由 `sidebar.session.row.leading` 座位渲染；DSH 在 `Rows.tsx:634-638` 只在该行非 archived/blank 且无状态点时渲染该座位，与会话行语义一致。成立 |
| `b81fe63` / `a32cd91` | 悬停卡片写条数、圆点与状态行对齐 | `SessionNotesHover` 占 `sidebar.session.row.hover`，样式给圆点 2px 外边距模拟状态点的 10px 占位。静态成立；视觉未验证 |
| `7fa937a` | 用 persistence 元数据解析未打开会话的 cwd | **该次修复本身是错的**：它读了 `stored.meta`，而当前 DSH 的 `SessionPersistenceSnapshot` 只有 `header`（`packages/session/session-persistence/src/index.ts:51-68`）。`5962b00` 改回 `stored.header`（[workspace.js:59-60](src/host/workspace.js#L59-L60)）并同步了 host-smoke。当前代码正确，历史结论是「先引入再修正」 |
| `9e1a312` | 会话页头加便签入口 | `openTab(NOTES_KIND)` 与 `sidebarRight.openTab(kind, options?)` 的服务契约一致。成立（GUI 未联调） |
| `b85b8e8` / `be59e70` | 页头不重复标签、类名不冲突 | 页面没有重复标题；`dsh-notes-page-header` 与 `dsh-notes-header-button` 已分开。成立 |
| `5962b00` | 便签页改成「输入框 + 添加」 | 创建时带文本、回车提交、IME 保护、空输入禁用都在（[NotesBody.jsx:291-303](src/client/NotesBody.jsx#L291-L303)、[L465-469](src/client/NotesBody.jsx#L465-L469)）。成立 |
| `df21343` | 第一次输入高度不跳 | `box-sizing: border-box` + `min-height` 在（[notes-styles.js:84-95](src/client/notes-styles.js#L84-L95)），`composer` 与 `textarea` 的 scrollHeight 驱动一致。静态成立；视觉未验证 |
| `0b2b54b` | 便签可以带图片 | Host 的 attach/detach、按文件头定类型、前缀归属、删便签连带删图都在，`host-smoke` 覆盖。成立；但便签页输入框的粘贴路径在图片被拒时会丢掉已输入文字（见 F1），这个缺口是本次新发现的 |
| `a68ef1f` / `d73872b` | 从上往下排、输入框移到末尾 | 列表按创建时间升序、新便签追加在后、输入框在列表末尾。成立；文件头注释没跟着改（见 F7） |
| `62ba456` | 暂存挪到工具行、便签页静默重读 | `stash.js`、`notes-events.js`、`useNotes` 的静默 `load(true)` 都在。成立；只带非图片附件时按钮可用但点了无事发生（见 F5） |
| `4b3e562` | 输入框按钮改面板 | 面板列表、点外/Esc 关闭、每次打开重读、`createPortal` 到 body。结构成立；定位/层级/焦点的浏览器表现未验证 |
| `79bd955` | 重新生成 lib | `npm run build` 后 `git status` 仍为空，`lib/` 与 `src/` 一致。成立 |
| `5be5129` | 插入便签时把图片也放进输入框 | 主链路成立：文字先插、拒绝时不发网络请求、`createDrafts` → `addAttachments`、被拒时 `releaseDrafts`（[insert.js:60-84](src/client/insert.js#L60-L84)）。**但读取图片失败的计数没人消费**（见 F3），只有图片的便签会「显示成功但什么都没插入」 |

其余 11 个提交未发现运行时问题：`acbff88`（初始提交，是后续提交的基线）、`a63e86f`（行内删除，后来被 `6d82fef` 的二次确认交互覆盖，当前删除路径已在 F2 中核对）、`3615db1` / `ee3fc5b` / `65ac63c`（市场索引与仓库改名）、`fc161f4`（包名改为 `dsh-sidebar-notes`）、`91ef63a`（安装文档）、`5a5149b`（安装路径）、`ed1e5a0` / `4826155`（GPL 许可证与全文，`license` 字段与 `package.json` 一致）、`f1ad31e`（版本号）。

## 二、发现

### [P1][F1] 便签页输入框粘贴被拒的图片时，已输入的文字会随临时便签一起被删掉

- 位置：[src/client/NotesBody.jsx:206-226](src/client/NotesBody.jsx#L206-L226) 的 `onComposerPaste`，与 [src/client/use-notes.js:179-199](src/client/use-notes.js#L179-L199) 的 `remove`。
- 触发条件：在便签页末尾的输入框里写了文字，然后粘贴一张 Host 会拒收的图片——例如超过 8 MiB 的截图（`too-large`）或复制来的 SVG（`bad-request`），或者这次 `attach` 因网络/IO 失败。
- 实际结果：`add(text)` 先把文字写进一条新便签，紧接着 `if (text !== '') setComposer('')` 清空输入框（第 213 行）；随后逐张 `attach`，任意一张返回 `undefined` 就 `await remove(note.id); return`（第 218-220 行）。`remove` 会删掉 Host 上这条便签的 `.txt` 与图片，且不会把文字放回输入框。于是文字只存在于已经删除的那条便签里，输入框又是空的——文本丢失。
- 证据：`scripts/probe-composer-paste-loss.mjs` 用真实 Host 存储重放这段顺序。SVG 得到 `bad-request`、9 MiB PNG 得到 `too-large`，两次 `listNotes` 都是空数组，脚本输出「the typed text exists nowhere」。
- 修复建议：先把图片全部落地、再清空输入框/创建便签；失败时 `setComposer(text)`，并且只在 `text === ''` 时才删除这条便签。至少不要在含文字的便签上执行「失败即整条删除」。

### [P2][F2] 同一条便签的写入没有串行化：并发 save 可能留下旧文本，save 与 delete 交叠会让已删便签复活

- 位置：[src/client/use-notes.js:92-110](src/client/use-notes.js#L92-L110)（`flush` 不记录/排队在途写入）、[src/client/use-notes.js:179-199](src/client/use-notes.js#L179-L199)（`remove` 不等待在途 save）；Host 侧 [src/host/notes.js:218-241](src/host/notes.js#L218-L241)（临时文件 + rename）与 [src/host/notes.js:194-207](src/host/notes.js#L194-L207)。
- 触发条件：第一次保存（失焦立即保存，或 500 ms 定时保存）仍在途时，同一便签产生第二次 `save`（再次编辑并失焦）；或者删除动作用户要点的第二下落在 `delete` 上——第一次点击已经让 textarea 失焦并触发了在途 `save`。慢盘、大笔记（上限 64 KiB）、繁忙的 Host 都会拉长这个窗口。
- 实际结果：两次 `save` 各自写临时文件再 `rename` 到同一个最终名，谁最后 `rename` 谁的内容留下，与发起顺序无关，因此可能持久化旧文本而丢掉最后一次编辑；`delete` 先删掉 `.txt` 与图片后，在途 `save` 的 `rename` 又会把 `.txt` 写回来，页面上已消失的便签在刷新后复活（图片已丢）。
- 证据：`scripts/probe-save-concurrency.mjs` 用 60 KiB 文本、20 轮并发调用 Host 函数：save/save 有 13/20 轮最终留下旧文本，save/delete 有 20/20 轮让已删便签回到磁盘。注意这是 Host 层的顺序证明；客户端要进入这个窗口，需要第一次请求仍未完成。
- 修复建议：按 note id 串行化写入（单飞：一个在途 save，完成后若有更新的草稿再发一次），删除时取消或等待该便签的在途 save；Host 侧也可以给便签加墓碑/版本号，让迟到的 save 无法复活已删文件。

### [P2][F3] 插入便签时读取图片失败会被静默吞掉，只有图片的便签会「显示插入成功但什么也没进输入框」

- 位置：[src/client/insert.js:74-83](src/client/insert.js#L74-L83)；两个调用方只看 `textInserted` 和 `error`：[src/client/NotesBody.jsx:131-144](src/client/NotesBody.jsx#L131-L144)、[src/client/PromptNotesButton.jsx:116-127](src/client/PromptNotesButton.jsx#L116-L127)。
- 触发条件：便签的某张图片无法通过 `/api/file` 读回（文件被删、权限、路由错误），或便签只有图片且这些图片都读不回来。
- 实际结果：`noteImagesAsFiles` 把失败计入 `failed`，`insertNote` 在 `files.length === 0` 时返回 `{ textInserted: true, images: 0, failed: N }`——没有 `error`。调用方据此走成功分支：便签页显示「已插入」的勾并保留 1.5 s，输入框面板直接关闭；但文字（如果有）之外什么都没有进输入框。`failed` 在整个 `src/` 中没有任何读取点（`grep failed` 只有 `insert.js` 自己）。
- 证据：`scripts/probe-insert-images.mjs` 用桩 `fetch` 驱动真实 `insert.js`：只有图片的便签返回 `{ textInserted: true, images: 0, failed: 1 }` 且 `error === undefined`；文字 + 图片的便签同样返回 `error === undefined`，只插入文字。
- 修复建议：`failed > 0` 时也返回 `error`（例如「N 张图片未能读取，未随这条便签插入」），或在两个调用方显示 `failed`；只有图片的便签应在失败时报告失败而不是显示插入成功。

### [P3][F4] 计数请求失败或 Host 省略某个会话之后，没有任何重试路径，圆点/条数可能一直缺失到刷新页面

- 位置：[src/client/note-counts.js:100-124](src/client/note-counts.js#L100-L124)（`ensureSessionCounts`/`ensureWorkspaceCounts`）、[src/client/note-counts.js:155-199](src/client/note-counts.js#L155-L199)（`flush` 在请求前就把 id 从 `queued` 移除，失败后不回填；第 197 行把未回答的 id 写进 `unanswered`）。消费方只在挂载 effect 里问一次：[SessionNoteDot.jsx:29](src/client/SessionNoteDot.jsx#L29)、[NotesTabTitle.jsx:25](src/client/NotesTabTitle.jsx#L25)、[SessionNotesHover.jsx:28](src/client/SessionNotesHover.jsx#L28)。
- 触发条件：(a) `counts` 请求临时失败一次（网络抖动、Host 重启）；(b) Host 的 `sessionRootOf` 当时还解析不出某个会话（persistence 未就绪、未知会话），答案里省略该 id。
- 实际结果：失败批次里的 id 已经从 `queued`/`onWire` 移除且不会自动重排；`unanswered` 里的 `s:` 条目没有任何清除点（`dropWorkspaces` 只清 `w:` 条目）。组件只在挂载时调用 `ensureSessionCounts`，订阅回调不会重新触发它，于是这次失败/省略之后，该会话行圆点、悬停卡片条数、标签数字会在本页面生命周期内一直缺失，直到该行卸载重挂或整页刷新。
- 证据：`scripts/probe-counts-retry.mjs`：失败后等待 5.5 s（cooldown 已过）仍是 0 次重试；模拟「重新挂载」才发出下一次请求；被省略的 id 在随后 3 次挂载中发出 0 次请求。
- 修复建议：失败后在 cooldown 到期时自动重排该批 id（保留 pending 集合并在失败分支重新入队）；把「观察」从一次性挂载 effect 改成订阅/定时触发；`unanswered` 设 TTL，或在新一轮订阅时清除对应会话条目。

### [P3][F5] 输入框只有非图片附件时，「暂存当前输入」按钮是可用的，但点击没有任何反应

- 位置：[src/client/stash.js:32-38](src/client/stash.js#L32-L38)（只保留 `kind === 'image'`，`body === '' && images.length === 0` 时返回 `undefined`）；[src/client/PromptNotesButton.jsx:150](src/client/PromptNotesButton.jsx#L150) 的 `ready` 用 `attachmentIds.length > 0` 判断可用性，[L129-147](src/client/PromptNotesButton.jsx#L129-L147) 在 `note === undefined` 时保持面板打开且无提示。
- 触发条件：输入框里没有文字，只挂了一个非图片附件（PDF、文本文件等）。
- 实际结果：按钮因 `attachmentIds` 非空而启用；`stashPrompt` 解析后图片列表为空，直接返回 `undefined`，不发任何请求。面板既不关闭也不显示任何信息，用户会以为按钮坏了；同时那个附件仍留在输入框里。
- 证据：`scripts/probe-stash-file-attachment.mjs` 用真实 `stashPrompt` 驱动 `kind: 'file'` 的附件：返回 `undefined`，`fetch` 调用 0 次。
- 修复建议：`ready` 改成「有文字，或有可暂存的图片」（先解析附件再判断）；或者在面板上明确提示「只暂存文字与图片，其它附件留在输入框」，非图片附件时不启用按钮。

### [P3][F6] 保存失败时草稿被丢弃且没有重试，这次编辑只留在页面状态里，切走/关闭页面即丢失

- 位置：[src/client/use-notes.js:92-111](src/client/use-notes.js#L92-L111)、[src/client/use-notes.js:134-141](src/client/use-notes.js#L134-L141)。
- 触发条件：某次自动保存或失焦保存失败（磁盘满、权限、Host 5xx）。
- 实际结果：`flush` 在发请求前就 `drafts.current.delete(id)`；`catch` 只把该便签标成 `error`，不把文本放回草稿。之后再失焦，`flushNow` 因 `drafts` 里没有该 id 直接返回，不会重试；静默 `load` 还会用 Host 上的旧文本覆盖显示。页面卸载（切会话、关标签页）后，这段编辑就只剩下一份从未落盘的 React 状态，彻底丢失。用户唯一能做的补救是再敲一个字触发一次新的保存。
- 证据：代码路径可证（`flush` 失败分支只有 `setNotes(... status: 'error')`，没有回填）；未做故障注入实测。
- 修复建议：失败时把文本放回 `drafts` 并保留 dirty 状态，让下一次失焦/定时器重试；或给这条便签一个显式的「重试保存」入口，并在卸载时至少保留未保存标记。

### [P3][F7] 文档与注释仍按旧实现描述插入位置和便签顺序，会误导后续修改

- 位置：[src/client/NotesBody.jsx:2-4](src/client/NotesBody.jsx#L2-L4) 仍写「composer 在顶部、便签 newest first」，实际输入框在列表末尾（[NotesBody.jsx:454](src/client/NotesBody.jsx#L454)）、列表按创建时间升序（[src/host/notes.js:114](src/host/notes.js#L114)）；[README.md:18](README.md#L18) 说「插入把内容追加到输入框末尾」，实际按 `captureInsertion()` 的光标位置插入（[insert.js:61-67](src/client/insert.js#L61-L67)），是否补换行只由整份草稿的末尾决定，光标在行中时会从中间断行；[src/client/notes-api.js:47](src/client/notes-api.js#L47) 的动作联合类型漏了 `attach` / `detach`。
- 触发条件：以这些注释/类型为依据阅读或修改代码时。
- 实际结果：读代码的人会以为 `composer` 在上、顺序是倒序、插入固定落在末尾；这与行为不符，容易在后续改动中引入回归。
- 修复建议：把文件头注释改成当前布局与顺序；统一 README 对「插入位置」的描述（要么改成「光标处」，要么把实现固定到文档末尾）；补全 `callHost` 的动作联合。

### [P3][F8] `saveNote` 在临时文件写入失败时不会清理它，临时文件会累积

- 位置：[src/host/notes.js:230-240](src/host/notes.js#L230-L240)。
- 触发条件：`writeFile(temporary, text, 'utf8')` 失败（磁盘满 ENOSPC、权限 EACCES、路径过长等）。
- 实际结果：只有 `rename` 失败的分支会 `rm(temporary, { force: true })`；`writeFile` 抛错时直接跳出，留下 `.txt.tmp-<pid>-<ts>-<seq>`。这些文件不匹配 `FILE_NAME`，不会出现在列表或计数里，但会在 `.dsh-notes/<session>/` 中持续累积，且没有任何清理入口。
- 证据：代码路径可证；未注入写失败实测。
- 修复建议：把 `writeFile` 与 `rename` 一起放进 `try`，任何失败都 `rm(temporary, { force: true })`；或在写之前先检查/记录临时文件并在启动时清理。

## 三、待确认事项

以下问题无法在本环境中确认，或依赖真实 DSH 进程/浏览器，未列为 findings：

1. **子代理会话插入图片**：`composerFace` 里 `createDrafts(sessionId, files, true)` 把 `uploadImages` 硬编码为 `true`（[src/client/index.js:62](src/client/index.js#L62)），而 DSH 自身 intake 只在普通会话开启图片上传（`ordinary = subagent === null`，`packages/client/ui-conversation/src/client/apply.ts:383-385`），continuable subagent 的图片按内联发送。如果在 subagent 会话里插入带图便签，可能让附件停在上传失败态并阻塞发送。需要真实 subagent 会话联调确认。
2. **`/api/file` 的重定向**：`imageUrl` 不带 `v` 参数（[notes-api.js:22-24](src/client/notes-api.js#L22-L24)），依赖 DSH 的 302 到版本化 URL（`packages/api/session-controller/src/media-references.ts:39-43`）。静态读通，但未在真实认证会话中验证缩略图与插入两条路径。
3. **工作区徽标的 DOM 契约**：`titleOf` 依赖 `row.children[2].firstElementChild` 是 `SPAN`（[sidebar-badges.js:140-144](src/client/sidebar-badges.js#L140-L144)）。已对照当前 DSH `ui-workspace` 的结构（`Rows.tsx:233-265`）成立，但这是跨包隐式契约，DSH 升级后可能静默失效；未在浏览器中确认徽标真实渲染。
4. **面板的定位与层级**：`position: fixed; z-index: 1000`、`bottom = innerHeight - button.top + 8`（[notes-styles.js:178-194](src/client/notes-styles.js#L178-L194)、[PromptNotesButton.jsx:65-76](src/client/PromptNotesButton.jsx#L65-L76)）在窄视口、侧边栏收合、DSH 弹出层同时存在时的表现未验证；面板也没有焦点管理（打开后焦点不进入面板）。
5. **图片写入失败留下截断文件**：`addImage` 用 `writeFile(..., { flag: 'wx' })` 直接写最终文件名（[images.js:171-181](src/host/images.js#L171-L181)）；按 Node `writeFile` 的语义，ENOSPC 等写失败可能留下半文件，而它的名字匹配 `IMAGE_NAME`，下次列表会把它当成这张便签的图片。未制造 ENOSPC 实测。
6. **大图片插入的瞬时内存**：一条便签最多 20 张、每张 8 MiB；`noteImagesAsFiles` 会先把所有失败/成功的结果都读成 `File` 再 `createDrafts`（[insert.js:27-44](src/client/insert.js#L27-L44)），最坏情况一次插入会同时持有约 160 MiB 的图片字节。是否会造成浏览器内存压力（尤其低端设备）未实测。

## 四、构建、测试与验证

环境：Windows 11、PowerShell 7、Node `v26.13.1`、npm `12.0.2`；`node_modules` 已存在（只装了 esbuild）。

| 命令 | 结果 |
|---|---|
| `npm run build`（仓库根） | `built lib/client.js (70 KiB) and lib/index.js`；执行后 `git status --porcelain` 仍为空，说明提交里的 `lib/` 与 `src/` 一致，构建不会改动工作区 |
| `npm run smoke` | `apply OK — dsh-sidebar-notes, 7 registrations, teardown OK`；`host OK — notes are per conversation, workspaces add them up`；执行后工作区仍干净 |

探针脚本（均放在 `code-reviews/2026-12-04T22-29-35+0800_5be512/scripts/`，用仓库内的 Node 直接运行）：

| 脚本 | 结论 |
|---|---|
| `probe-insert-images.mjs` | 真实 `insert.js` + 桩 `fetch`/`inputActions`：图片读失败时 `error` 为 `undefined`（F3）；成功路径把文件交给 `createDrafts` 并把 id 交给 `addAttachments`；`addAttachments` 被拒时 `releaseDrafts` 收到全部 draft；文字被拒时不发任何请求 |
| `probe-composer-paste-loss.mjs` | 真实 Host 存储重放 `onComposerPaste`：SVG → `bad-request`、9 MiB PNG → `too-large`，两种情况会话里都不剩便签，已输入文字无处可寻（F1） |
| `probe-save-concurrency.mjs` | 20 轮、60 KiB 文本：save/save 13/20 轮留下旧文本，save/delete 20/20 轮复活已删便签（F2） |
| `probe-counts-retry.mjs` | 失败批次 5.5 s 后 0 次重试；重新挂载才重发；被 Host 省略的 id 之后 3 次挂载 0 请求（F4） |
| `probe-stash-file-attachment.mjs` | 只有非图片附件时 `stashPrompt` 返回 `undefined` 且 0 请求（F5） |

**未验证项**：无法登录 DSH GUI，未做真实浏览器联调，因此以下都没有实际观察：面板与弹层的视觉/焦点、侧边栏圆点/悬停卡片/工作区徽标的真实渲染、`/api/file` 认证读图与插入后图片上传发送的完整链路、subagent 会话、Host 路由在真实 DSH 进程中的注册与认证。上面标注「静态成立」或「代码可证」的结论均只来自源码与 Node 级探针。未使用 Playwright：本轮没有需要像素级复刻才能定性的 CSS 问题。

评审结束后的工作区（`git status --porcelain --untracked-files=all` 原文）：

```
?? code-reviews/2026-12-04T22-29-35+0800_5be512/REVIEW.md
?? code-reviews/2026-12-04T22-29-35+0800_5be512/scripts/probe-composer-paste-loss.mjs
?? code-reviews/2026-12-04T22-29-35+0800_5be512/scripts/probe-counts-retry.mjs
?? code-reviews/2026-12-04T22-29-35+0800_5be512/scripts/probe-insert-images.mjs
?? code-reviews/2026-12-04T22-29-35+0800_5be512/scripts/probe-save-concurrency.mjs
?? code-reviews/2026-12-04T22-29-35+0800_5be512/scripts/probe-stash-file-attachment.mjs
```

除本目录外没有改动；未 commit、未 `git add`。
