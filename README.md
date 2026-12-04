# dsh-sidebar-notes

在 DeepSeek Harness 右侧边栏里记便签：纯文本，一条一个文件，按创建时间从早到晚排在页面上，每条还可以带图片。便签属于**对话**——每个会话一组，侧边栏在会话行行首点一个圆点表示「这个对话还有便签」，鼠标停在行上时卡片里写明条数，便签页的标签也显示条数，工作区行显示其下所有会话的合计。

## 它做了什么

| 一半 | 内容 |
|---|---|
| **Host** | 在共享 `/api` 通道上注册一条已认证的路由 `POST /api/plugins/dsh-notes`（动作放在请求体里：`list` / `create` / `save` / `delete` / `attach` / `detach` / `counts`）。便签目录固定为 `.dsh-notes/<sessionId>/`，会话由 Host 从 session 推导、再落到该会话的工作区目录，路径绝不来自请求。图片以 base64 随 `attach` 到达，落地成 `assets/` 下的普通文件；页面用 Host 既有的 `/api/file` 路由按绝对路径读回，本插件自己不出图片字节。`counts` 按 id 批量回答：`sessionIds` 逐个会话数，`workspaceIds` 把该工作区名下各会话的条数相加。 |
| **Client** | 向 `sidebarRightTabs` 注册一个 `notes` **页面类型**（不声明地址，永远不会抢走文件预览），并向 guide 页贡献一张「便签」入口卡片。页头显示便签所属的工作区；便签按创建顺序往下排，末尾是输入框和「添加」，新便签接在最后一条之后并自动滚到可见处。会话页头的右侧工具区有一个便签按钮（`conversation.session.header.utilities`），点一下就把这个会话的便签页打开在侧边栏里。对话输入框的工具行里多一个便签图标（`conversation.input.left`），点开一个小面板：浏览这个会话的便签、点一条插进输入框、把正在写的内容暂存成便签。侧边栏里：会话行在行首显示一个圆点（`sidebar.session.row.leading`，仅在会话空闲时渲染，运行中让位给状态点），该行的悬停卡片里多一行「便签 3 条」（`sidebar.session.row.hover`），工作区行在名字后显示合计数，便签页的标签显示成「便签 3」。 |

- 便签块是 `textarea`：停止输入 500ms 自动保存，失焦立即保存。
- 会话页头的便签按钮只做导航：调 `sidebarRight.openTab('notes')`，页面在侧边栏里展开并去重，和从 guide 入口打开是同一条路。侧边栏收着也一步到位。
- 末尾的输入框先写内容，再点「添加」：文字随创建一起写入，不会先生成空便签再回头填；回车等同「添加」，Shift+回车换行，输入法确认候选词不会误提交。输入为空时按钮不可用。
- 「添加」是主按钮（深色填充），禁用时保留形状、整体降到 40% 不透明，和 DSH 里其它按钮一致。
- 输入框工具行左边的便签图标点开一个面板：列出这个会话的便签（时间 + 首行摘要），点一条就插到光标处；面板底部的「暂存当前输入」把正在写的文字和图片存成一条便签，输入框里只有别的附件时这个按钮不可用。点面板外面或按 Esc 关闭；面板每次打开都重读列表。
- 「插入」同时带上这条便签的图片：文字进草稿，图片按 `/api/file` 读回成浏览器文件，再交给对话服务铸成附件 id 挂到输入框上，和手动粘贴走同一条附件路径。只有图片的便签也能插入。
- 每条便签可一键复制，或点「插入」把内容插到光标处（光标前既不是行首也不是换行时，先补一个换行，让便签从新的一行开始；便签的图片一并挂到输入框）；删除要点两次——第一次按钮变成「确认删除」，再点才真删，鼠标移开该行即撤销。
- 图片属于**整条便签**，不是插在文字中间的：粘贴（截图后 Ctrl+V）或点行内的图片按钮选文件，都会在便签下方排出一行缩略图；点缩略图看大图，Esc 或点背景关闭；缩略图右上角的 × 只移除那一张。往便签页的输入框粘贴时，输入框里的文字会先成为一条便签，图片挂在这条便签上；图片全被拒收时，这条只含文字的便签留下。
- 会话行只标「有 / 无」，条数在悬停卡片里：那一行留给装饰的位置塞不下数字，而且 3 条和 30 条对你的下一步没有区别——点是什么意思，停在行上就说得清。卡片里那行在时间和状态之间，状态行不动：「空闲」是会话的状态，「有便签」是它的内容，换掉就会把「运行中 / 等待批准」藏起来。行首那格只在会话空闲时归装饰，运行中显示的是状态点。
- 读取、保存、存图片失败都有可见的提示；读取失败可点重试，保存失败时文字留在便签里，下一次失焦或输入会再写一次。

### 存储格式

```
<session workspace>/.dsh-notes/
├─ session-3f2a9c1b-.../            # 一个会话一组
│  ├─ 1762750000000-3f2a9c1b.txt
│  ├─ 1762750123456-aa77bb02.txt
│  └─ assets/
│     ├─ 1762750000000-3f2a9c1b-01.png
│     └─ 1762750123456-aa77bb02-01.jpg
└─ session-aa77bb02-.../
   └─ 1762759999999-1c9f0e42.txt
```

- 会话是目录层，不是文件里的一个字段：删掉一个会话的便签就是删一个目录，也没有文件会飘到别的会话里。
- 文件名是 **创建时间（epoch 毫秒）+ 8 位随机十六进制**；内容就是这个文件本身，纯 UTF-8 文本。
- 按文件名里的时间从早到晚排，不按 mtime——编辑一条旧便签不会把它挪位置。
- 保存走同目录临时文件 + rename，失败不会留下半个便签。
- 图片在 `assets/` 里，文件名是 `<便签 id>-<序号>.<扩展名>`：归谁只看名字前缀，删便签就是删它的 `.txt` 加上这个前缀下的文件。便签的文本文件本身不受影响，所以旧版本的插件读到带图的便签只会看不到图，不会看不到便签。
- 扩展名按文件头判定，不信浏览器声明的类型；只收 PNG / JPEG / WebP / GIF，不收 SVG——它可能带脚本，而这个文件是按扩展名供出的。
- 单条上限 64 KiB；单张图片上限 8 MiB，每条便签最多 20 张，超出的直接拒绝，不做压缩。`.dsh-notes/` 里不匹配命名的文件、以及直接放在 `.dsh-notes/` 根下的旧文件都会被忽略。

## 安装（本机）

profile 用的是 pnpm 的 `link:` 协议——**改完 `lib/` 刷新页面就生效**，不用重装：

```json
"dsh-sidebar-notes": "link:S:/local/repos/dsh-plugins/dsh-sidebar-notes"
```

首次接线：

```powershell
cd S:\local\app\deepseek-harness\content
node --import tsx/esm apps/cli/src/bin.ts plugin --profile web add S:\local\repos\dsh-plugins\dsh-sidebar-notes
```

`dsh plugin` 是 pnpm 的透传，装完会把包加进 profile 的 `dsh.profile.bundles`（这一步是 DSH 的 bundle reconcile 做的，
不是手改）。**重启 DSH** 后生效，浏览器再刷新一次。

卸载：

```powershell
node --import tsx/esm apps/cli/src/bin.ts plugin --profile web remove dsh-sidebar-notes
```

## 安装（别人）

包可以直接从仓库装，不需要先发 npm：

```powershell
dsh plugin --profile web add github:hm-dsh-plugins/dsh-sidebar-notes
```

`lib/` 是提交进仓库的，所以安装时不构建。装完重启 DSH；卸载时用包名 `dsh-sidebar-notes`。

也可以在插件市场的「管理索引源」里加一条自建源，让它在「发现」页出现并可一键安装——条目在 [hm-dsh-plugins/index](https://github.com/hm-dsh-plugins/index) 的 `index.json` 里，用它的 raw 地址即可。

## 开发

```powershell
cd S:\local\repos\dsh-plugins\dsh-sidebar-notes
npm install        # 只为 esbuild
npm run build      # src/ → lib/，两半都重建
npm run build:client
npm run smoke      # 客户端 apply() + Host 存储与计数，都不带浏览器
```

`npm run smoke` 跑两件事：把构建出来的浏览器包载进 Node、用桩上下文跑一次 `apply()` 和拆除；
再用一个真实临时目录跑 Host 的便签读写、按会话隔离和按工作区求和。
`apply()` 里任何一处抛错都会让 cordis 回滚整个插件——tab 类型消失，已经打开的便签页变成
「这类内容还没有可用的查看方式」。这个检查就是为了在开浏览器之前拦住那一类错误。

`lib/` 是构建产物，每个文件第一行都写着来源。浏览器那一半必须是
`window.__ModuleLoader__.load({ id, factory })` 形式（见 `scripts/build.mjs`），React 走平台模块表，
其余全部打包进来。

## 结构

```
dsh-sidebar-notes/
├─ package.json            # dsh.bundle.patch + dsh.client（platform: web）
├─ cordis.patch.yml        # 把这一层插进 profile
├─ lib/                    # 构建产物（生成，勿手改）
├─ src/index.js            # Host 入口：注册路由
├─ src/host/
│  ├─ protocol.js          # 路由路径、尺寸上限、错误码 → HTTP 状态
│  ├─ route.js             # 动作分发
│  ├─ workspace.js         # session → 工作区目录（唯一信任边界）；按 id 批量计数
│  ├─ notes.js             # 便签文件：列表 / 新建 / 保存 / 删除 / 计数 / 挂图
│  └─ images.js            # 便签目录里的 assets/：按文件头定类型、写、列、删
├─ src/client/
│  ├─ index.js             # 注册类型、body、标签标题、字典、页头入口、行圆点、悬停卡片条数、侧边栏合计、输入框暂存按钮
│  ├─ definition.js        # 类型定义（含 guide 入口）
│  ├─ NotesBody.jsx        # 页面：头部 + 便签块 + 末尾输入框
│  ├─ NotesHeaderButton.jsx # 会话页头的便签入口
│  ├─ NotesTabTitle.jsx    # 便签页标签：类型名 + 这一会话的条数
│  ├─ SessionNoteDot.jsx   # 会话行行首的圆点
│  ├─ SessionNotesHover.jsx # 会话行悬停卡片里的条数行
│  ├─ PromptNotesButton.jsx # 输入框工具行的便签入口，以及它打开的面板
│  ├─ stash.js             # 把输入框的文字和图片写成一条便签
│  ├─ insert.js            # 把便签的文字和图片放回输入框
│  ├─ stamp.js             # 便签时间的统一格式
│  ├─ notes-events.js      # 「别处写了便签」的通知：让挂着的便签页重读列表
│  ├─ use-notes.js         # 列表、草稿与保存时机
│  ├─ note-counts.js       # 条数缓存：按 id 批量取、订阅、失效
│  ├─ sidebar-badges.js    # 工作区行合计（DOM 标记）+ 侧边栏各处样式
│  ├─ notes-api.js         # 浏览器端调用 Host 路由
│  ├─ notes-styles.js      # 插件样式（dsh-notes-* 前缀）：页面 + 输入框按钮
│  ├─ NotesIcon.jsx        # 便签、加号、复制、插入、删除图标
│  └─ locales.js           # 中英文案
└─ scripts/
   ├─ build.mjs           # src/ → lib/
   ├─ smoke.mjs           # 无浏览器跑一遍 apply()
   └─ host-smoke.mjs      # 真实临时目录跑一遍 Host 存储与计数
```

## 还没做

- 搜索、排序切换、置顶
- 富文本 / Markdown——现在刻意就是纯文本
- 图片拖拽进来、粘贴大图时自动压缩
