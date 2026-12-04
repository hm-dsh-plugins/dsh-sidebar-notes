# 评审回应：2026-12-04T22-29-35+0800_5be512

| 项 | 值 |
|---|---|
| 评审记录 | [REVIEW.md](REVIEW.md)（被评审提交 `5be5129c1b55c6e53bdf0f8e58d2923225308c87`） |
| 回应时间 | 2026-12-04T23:11:45+08:00（Asia/Shanghai） |
| 修复版本 | `2026.12.4-2` |
| 结论 | 8 条 findings 全部修复；6 条待确认事项未在本次改动中处理，原因见第四节 |

下文路径相对仓库根目录。

## 一、逐条回应

### [P1][F1] 粘贴被拒的图片不再连带删掉便签里的文字

- 结论：已修复。
- 位置：[src/client/NotesBody.jsx:207](../../src/client/NotesBody.jsx#L207) 的 `onComposerPaste`。
- 做法：逐张记录图片是否落地；只有当「一张都没存下，且输入框本来就没有文字」时才撤掉那条便签。含文字的便签在任何拒绝下都保留——文字已经在便签里，输入框清空只是转移，不再构成丢失。撤掉空便签会让 `remove` 清掉拒收原因，因此在删除之后用 `image.rejected` 重新说明。
- 验证：代码路径可证，失败分支不再对含文字的便签调用 `remove`。无自动化回归测试：该逻辑嵌在组件事件里，仓库没有 DOM 测试环境，也没有为测试引入一套。

### [P2][F2] 同一条便签的写入按到达顺序串行

- 结论：已修复，客户端与 Host 两侧。
- 位置：[src/client/use-notes.js:109-144](../../src/client/use-notes.js#L109-L144)（`flush` 的写入循环）、[src/client/use-notes.js:212-238](../../src/client/use-notes.js#L212-L238)（`remove` 先等写入落地）、[src/host/notes.js:49-68](../../src/host/notes.js#L49-L68)（`inTurn` 队列）。
- 做法：客户端对每条便签只允许一个写循环，循环取「当前草稿」写到成功为止，因此后一次编辑必然是后一次写入；`remove` 先清定时器与草稿，再等该便签在途的写入结束，然后才发 `delete`。Host 端把 `save` / `delete` / `attach` / `detach` 按「目录 + 便签 id」排队，跨标签页同时到达的请求也按到达顺序执行，迟到的 `rename` 不会再让已删便签复活。
- 验证：
  - [scripts/host-smoke.mjs:100-110](../../scripts/host-smoke.mjs#L100-L110) 新增三条断言：两次并发 `save` 留下后到的那次文本、`save` 与 `delete` 并发后便签不在列表里、随后 `save` 得 `not-found`。
  - 重跑评审探针 `probe-save-concurrency.mjs`：`save/save: 0/20` 留下旧文本（修复前 13/20），`save/delete: 0/20` 复活已删便签（修复前 20/20）。

### [P2][F3] 插入时读不回的图片会被报告，而不是当作成功

- 结论：已修复。
- 位置：[src/client/insert.js:89-113](../../src/client/insert.js#L89-L113)。
- 做法：`failed > 0` 时一律返回 `error`：全部读不回时说明「N 张图片没能读取，一张都没挂上」，部分读不回时说明「只读回 x/y，其余被略过」。两个调用方原本就按 `error` 分支显示提示，无需改动。
- 验证：新增 [scripts/insert-smoke.mjs](../../scripts/insert-smoke.mjs) 并并入 `npm run smoke`，其中两个场景分别断言「只有图片且读不回」返回 `images: 0`、`failed: 1` 且有 `error`，「文字 + 部分图片失败」返回 `error` 且 `images` 为成功张数。

### [P3][F4] 计数失败与未被回答的 id 都会自动重试

- 结论：已修复。
- 位置：[src/client/note-counts.js:24-40](../../src/client/note-counts.js#L24-L40)、[L101-117](../../src/client/note-counts.js#L101-L117)、[L221-231](../../src/client/note-counts.js#L221-L231)。
- 做法：删除「永久不再询问」的 `unanswered` 集合与全局 cooldown，改为一个 `held` 集合加一个定时器：失败批次重新入队，等待从 5 s 起每次翻倍、上限 60 s，成功后归零；Host 省略的 id 在 30 s 后重新入队。`ensureSessionCounts` / `ensureWorkspaceCounts` 对已 `held` 的 id 不重复排队，因此不会因重渲染而堆积请求。
- 验证：
  - 重跑 `probe-counts-retry.mjs`：失败批次在 5.5 s 内多发出 1 次请求（修复前 0 次）。
  - 另用一次性脚本确认省略路径：首次回答省略 `session-a` 后 1 次请求、无计数；31 s 后共 2 次请求，计数变为 7。
  - 该探针在修复后会因常驻重试定时器而不自行退出，用超时终止；浏览器里定时器不阻塞页面。

### [P3][F5] 只有非图片附件时「暂存当前输入」不可用

- 结论：已修复。
- 位置：[src/client/PromptNotesButton.jsx:150-158](../../src/client/PromptNotesButton.jsx#L150-L158)。
- 做法：可暂存性改为「输入框有文字，或附件里至少有一张 `kind === 'image'`」，与 `stashPrompt` 的判据一致；只有非图片附件时按钮禁用，`title` 给出「只暂存文字与图片」（`panel.filesOnly`，中英各一条）。
- 验证：静态检查。`stashPrompt` 对空内容仍是 no-op，`probe-stash-file-attachment.mjs` 仍通过；改动的是按钮的可用性判断，组件行为未在浏览器验证。

### [P3][F6] 保存失败的文字留在便签里并会重试

- 结论：已修复。
- 位置：[src/client/use-notes.js:109-144](../../src/client/use-notes.js#L109-L144)、[L69-76](../../src/client/use-notes.js#L69-L76)。
- 做法：写入失败时把文本放回草稿并保留 `error` 状态，下一次失焦或输入会再写一次；静默 `load` 不再用 Host 上的旧文本覆盖仍有草稿的便签（保留本地文本与 `dirty` 状态）。
- 验证：代码路径可证；无自动化测试（hook 无独立测试环境）。

### [P3][F7] 注释、文档与类型联合对齐当前实现

- 结论：已修复。
- 位置：[src/client/NotesBody.jsx:1-5](../../src/client/NotesBody.jsx#L1-L5)、[src/client/insert.js:74-79](../../src/client/insert.js#L74-L79)、[README.md:18](../../README.md#L18)、[src/client/notes-api.js:47](../../src/client/notes-api.js#L47)。
- 做法：文件头注释改为「按创建顺序从上往下、输入框在列表末尾」；README 改为「插到光标处」；`callHost` 的动作联合补上 `attach` / `detach`。同时把分隔换行的判据从「整份草稿是否以换行结尾」改为「光标前是否行首或换行」——文档说光标处，实现就不该只按草稿末尾判断。
- 验证：`insert-smoke.mjs` 增加中段光标用例（草稿 `one\ntwo`、光标在 3，插入 `\nmid`）与行尾用例（`one\n` 后不再补换行）。

### [P3][F8] 写入失败不再留下临时文件

- 结论：已修复。
- 位置：[src/host/notes.js:278-300](../../src/host/notes.js#L278-L300)。
- 做法：`writeFile` 与 `rename` 放进同一个 `try`，任何失败都 `rm(temporary, { force: true })` 并返回 `io-error`。
- 验证：代码路径可证；未注入写失败（制造 ENOSPC/EACCES 需要改环境权限）。

## 二、构建与测试

| 命令 | 结果 |
|---|---|
| `npm run build` | `built lib/client.js (72 KiB) and lib/index.js`，`lib/` 与 `src/` 一致 |
| `npm run smoke` | `apply OK — dsh-sidebar-notes, 7 registrations, teardown OK`；`host OK — notes are per conversation, workspaces add them up`；`insert OK — text at the caret, images attached, every half-failure reported` |

测试变化：新增 `scripts/insert-smoke.mjs`（7 个场景），`scripts/host-smoke.mjs` 增加 3 条断言，`npm run smoke` 由两个脚本变为三个。

评审探针重跑结果：

| 探针 | 修复前 | 修复后 |
|---|---|---|
| `probe-save-concurrency.mjs` | 13/20 留下旧文本；20/20 复活已删便签 | 0/20；0/20 |
| `probe-insert-images.mjs` | 通过（断言的正是缺陷：`error` 为 `undefined`） | 断言失败，因为它把「没有 error」写死了；行为已按 F3 改为返回 `error` |
| `probe-counts-retry.mjs` | 5.5 s 后 0 次重试；省略的 id 之后 3 次挂载 0 请求 | 5.5 s 内多 1 次请求；省略的 id 30 s 后重新询问（探针本身会因此不退出） |
| `probe-stash-file-attachment.mjs` | 通过：`stashPrompt` 对空内容是 no-op | 仍通过：该行为未变，改的是按钮的可用性判断，探针不覆盖 |
| `probe-composer-paste-loss.mjs` | 重放「建便签 → attach 失败 → remove」 | 未重跑：它复刻的是评审时组件的调用顺序，而组件已不再这样调用；重跑它只会测到探针自己的 `remove` |

## 三、未自动验证项

- F1、F5、F6 的组件行为只有代码路径与静态检查：仓库没有 DOM 测试环境，`onComposerPaste`、按钮可用性、`useNotes` 的失败恢复都未在真实浏览器中观察。
- F8 未注入写失败；`addImage` 的半文件问题（待确认第 5 条）未处理。
- `createDrafts` / `addAttachments` / `/api/file` 认证读图仍只有 Node 级桩，未在 GUI 里联调。

## 四、待确认事项的处理

| 条目 | 处理 |
|---|---|
| 1. 子代理会话 `uploadImages` 硬编码 `true` | 未改动。没有真实 subagent 会话可依据，也不清楚 `ConversationController` 是否会按会话类型纠正该参数；凭猜测改会引入另一种静默错误。需要一次联调后再定。 |
| 2. `/api/file` 的重定向 | 未改动，仍是既有实现。 |
| 3. 工作区徽标的 DOM 契约 | 未改动。 |
| 4. 面板定位、层级与焦点 | 未改动。 |
| 5. `addImage` 写失败留下半文件 | 未改动。本次只处理了 `saveNote` 的临时文件（F8）；图片那次需要先确认 `writeFile` 在 ENOSPC 下的实际残留形态。 |
| 6. 大图片插入的瞬时内存 | 未改动。 |