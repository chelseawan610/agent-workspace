# Agent Control Plane

## 在手机接着聊 Mac 上的 Codex 会话

- 在网页打开文件夹作为项目后，Mac 会自动把它注册为 Codex 桌面项目。网页项目里的 Codex 会话发送后也会归到对应项目。已打开的桌面客户端可能需要重新打开才能刷新项目列表。网页里未发送的草稿、Claude 消息和 Mac 已归档的会话保留在各自的原位置。
- 在侧栏点 `Browse Mac chats`，按会话标题或项目搜索。点标题预览文字，点 `Add` 或 `Add & continue` 加入并打开，点 `Select` 批量加入。网页连接的 Mac 必须在线。默认不批量导入历史。
- 网页中的置顶、别名和隐藏会同步到连接同一服务的浏览器，与 Codex 桌面端分别管理。`Hide from web` 可在 `Hidden → Restore` 恢复。删除网页记录会保留 Mac 历史。它不会因自动同步再次出现，但仍可从 Mac 手动加入符合条件的桌面会话。
- 在 `Projects → ⋯ → Project sync` 选择 `Manual`（默认）、`Auto-sync`（只加入开启后在该目录新建的交互会话）或 `Mac only`（在网页隐藏这个目录的会话，保留项目入口以便改回）。每个目录单独设置，子目录不继承。持有网页访问权限的人也能调整设置，隐藏用于列表管理。
- 在网页给已打开的 Codex 会话发消息时，如果电脑端正在运行或占用写入权，消息会进入同一 thread 的原生队列。排队期间可点 `Cancel`，电脑开始执行后可在电脑端停止。原生队列沿用该会话的模型和权限，网页按消息 ID 同步结果。无法核实会话状态时仅查看。项目尚未开放时可点 `Open project`。
- 列表按需刷新，Mac 目录缓存约 15 秒。预览只展示文字，历史图片标记为在 Mac 上，工具日志不会从桌面导入。归档、子代理、独立 exec 任务和可识别的自动化会话不出现在待加入列表。未读点和完成提示在浏览器内生效，页面关闭时不发送系统推送。

## 网页使用

- 侧边栏的 `Open project…` 可以添加项目。选择文件夹后只添加到项目列表，再在该项目下点 `New chat` 开始工作。聊天标题下面的项目名仅显示当前归属。
- 项目右侧 `⋯` 提供 `New chat`、`Rename display name`、`Rename folder`、`Pin to top / Unpin` 和 `Remove project`。`Rename display name` 立即更新网页别名，后台保存失败时恢复；不移动 Mac 文件夹。`Rename folder` 修改实际目录名，同时更新此网页的项目、子项目和历史会话路径，保留文件与置顶状态。同名目标、运行中或排队中的任务、服务依赖目录和关联 Git worktree 会阻止改名。其他软件和脚本里写死的路径需要另外更新。名称与置顶状态保存在 Mac，其他设备也能同步。
- `Delete chat` 从 Projects 和 Recent 同时删除该会话；确认后立即移出列表，后台失败会恢复并提示。`Remove project & chats` 移除项目及其所有网页会话。两者都不会删除 Mac 文件、Git 提交或 CLI 历史。
- 会话菜单中的 `Pin chat` 将会话放到 Recent 顶部的 Pinned 分区，并显示图钉标记；`Unpin chat` 恢复按时间排列。置顶状态保存在 Mac 服务端，刷新和换设备后仍有效。
- 普通问题用 `General` 或侧边栏顶部的 `New chat`，无需选择项目。每个 General 对话有独立运行目录；默认先回答问题，不主动读取文件。需要写项目代码时，进入相应项目新建对话。
- Codex 项目任务遵循 `mac/codex_project_policy.md`：完成有意义的改动后检查 diff、进行相关验证，只把本次任务的改动提交为本地 commit；测试失败、无法区分原有改动、非 Git 目录等情况保留文件并说明原因。网页服务直接执行的新任务与续聊都通过会话级 `developer_instructions` 配置接收规则，不修改全局设置。这是代理执行规范，不是检测到文件变化就盲目运行 `git add -A` 的后台脚本。
- 项目 `⋯ → Git & GitHub → Review push` 只推送已提交内容：先查询真实仓库根目录、当前分支、upstream（未设置时仅接受唯一 remote 的同名分支）、push URL、远程分支和待推送 commit。确认面板明确显示目标与提交列表，新分支和 main/master 有提示。确认后重新核对同一份状态；预览五分钟有效且只能使用一次。未提交改动、detached HEAD、合并中、远程领先/分叉、多个不明确远程或多个 push URL 都会阻止推送。不会自动 commit、pull、merge、rebase、force push 或推送标签，也不会自动更改 upstream。运行中的项目任务需完成后再推送。认证使用 Mac 上已有的 Git 凭据。
- 输入区附件与模型靠左，发送与运行控制靠右；隐藏的按钮不保留位置。Git 操作统一在项目菜单，General 无需设置仓库。
- `Open project…` 直接浏览 Mac：Home／Desktop／Documents／Downloads／Drives 快捷位置，逐级进入文件夹、返回上级、筛选和新建文件夹，最后点 `Open this folder`。不需要输入路径；已打开项目统一在侧边栏管理。
- 手机从页面左边缘向右滑可打开侧边栏，打开后向左滑或点空白处关闭。短距离滑动取消；竖向滚动、输入框操作和弹窗不会触发侧栏。
- 输入框的模型选择用于下一条消息，后台刷新不会用历史消息覆盖它。每次发送会固定该次的模型和 reasoning 设置；运行过程中改选仅影响下一条。模型列表来自 Mac，服务端仍可能限流或拒绝访问，此时显示错误，不自动换模型。
- 运行中仍可输入：`Queue` 把消息存到 Mac，在同一对话中按顺序执行，接续上一条完成后的上下文；刷新或关掉手机页面不影响队列。网页执行的排队消息保留发送时选择的模型和图片，最多等待 20 条。Mac 控制服务重启会重新查询已移交的消息，其他未完成消息会保留内容并标为中断。不会自动重发。
- `Steer` 给正在运行的 Codex 立即补充要求，走官方 App Server 的 `turn/steer`，使用当前任务的模型，不创建新一轮；可能要等正在执行的工具结束后才能体现新要求。Codex 就绪后才显示此按钮，Claude 暂只支持排队。引导内容保存在对应轮次，任务结束后继续提问用 `Send`。
- 由网页服务直接执行的 Codex 任务默认 Full access：新聊天和续聊都使用 `danger-full-access` 与 `approval_policy="never"`，包括 General。可以读写当前 Mac 用户能访问的文件并运行命令，不再限制于所选项目，不弹 CLI 审批；不会获得管理员权限，也不绕过 macOS 隐私授权。输入框下显示 `Full access · Mac`。全局 Codex 配置不受影响。
- 每条 AI 回复把过程与答案放在一起：运行时展开进度说明和工具，工具详情按需展开；成功后过程自动折叠，最终回答留在下方。展开 `Completed` 可查看之前的过程，内容不会被删除；失败保留展开的诊断。进度来自 CLI 输出事件，耗时不代表剩余时间。
- 回复支持 Markdown 标题、加粗、斜体、列表、引用、链接、表格、代码高亮和复制代码；窄屏表格与代码可横向滚动。渲染使用本地打包的 markdown-it 和 highlight.js，不执行回复中的 HTML，也不自动下载回复中的远程图片。
- 回复里的 Mac 文件路径、`file:///`、相对项目路径和带 `#L行号`／`:行号` 的代码引用，会在已打开的项目内直接打开文件预览并定位行号；PDF 和常见 Office 文件链接也可点击。项目菜单中的 `Files` 可逐级浏览文件。隐藏目录、密钥文件和超过大小限制的文件不会在网页中预览。
- `Files` 放在聊天标题右侧。PDF 使用本地打包的 PDF.js 在手机浏览器内逐页显示，不依赖 Mac 上的 `pdftotext`；也可点 `Open PDF` 或 `Save to Files` 在手机中打开、保存。`Show hidden` 可查看隐藏/生成目录（密钥与凭据仍不会展示）。DOCX、XLSX、PPTX 会提取正文/表格/幻灯片文本，其他格式仍提供 `Open in Mac app`。
- 消息中的 DOCX、XLSX、PPTX、PDF 附件现在同时提供 `Preview` 和下载；预览面板里的 `Open in Mac app` 会调用 Mac 默认关联软件（Word、Excel、PowerPoint、Preview 等）。
- 消息文本支持双击整段选择；后台刷新会尽量保留当前选区。链接、按钮、工具详情和代码复制按钮保留各自的原生交互。
- 输入框下面选择模型和 `Reasoning`。模型列表来自本机 Codex；选择传入网页服务的运行命令，交给桌面端排队时沿用桌面设置。模型服务的限流、额度和访问权限仍由当前账号决定。
- 点击回形针直接打开系统文件选择器，图片和文档使用同一个入口。每条消息最多 4 个附件，支持图片、PDF、DOCX/XLSX/PPTX、文本、数据和常见代码文件。文档单个最大 8 MB；原图最大 25 MB，浏览器适度压缩后须小于 8 MB，最长边 2560 像素，PNG 保留无损格式。最多同时上传两个，显示准备、百分比、处理和重试状态。图片作为模型图片输入；文档保存到 Mac 后由代理按实际路径读取，读取能力取决于文件格式和 Mac 工具。发送后的文件卡片可下载原文件，图片可全屏查看与缩放；GIF 只保留静态画面。
- 刷新时先从当前浏览器的缓存恢复会话列表和上次会话最近 4 条记录。轮询只传当前对话的完整正文，其他对话传摘要；工作区列表最多每 15 秒刷新一次。完整聊天记录保存在 Mac。
- 未发送的文字和已上传的附件引用按会话保存在当前浏览器，新对话的草稿按项目分开。刷新或关页重开后可继续写。清除网站数据会删除草稿，上传中的附件需要重新选择。
- 点 **Stop** 后，在停止提示旁点 **Edit** 可以修改原消息。**Send** 会在原会话中追加一条消息，保留原记录和已执行的操作。点 **Cancel** 或发送成功后，会恢复编辑前输入框里的草稿。
- 多图预览：发送前的附件、同一条消息中的图片都可以左右滑动或点箭头翻页，顶部显示页码；电脑也可拖动或用方向键。图片跟随手指移动，松手后平滑翻页；短拖和首尾越界会回弹。放大后拖动查看图片，点 `Fit` 恢复滑动翻页。系统启用减少动态效果时关闭翻页过渡动画。
- 状态颜色：Queued 蓝色、Running 琥珀色、Completed 绿色、Failed 红色。Sending 是请求发送中的临时提示；Preparing / Uploading / Processing 是图片状态。
- 点 Send 后消息先在手机本地浮入对话并显示发送动效，再等待 Mac 确认；确认不重复播放气泡动画，旧轮询也不会覆盖刚发送的消息。网络失败会明确提示未确认，不能把本地气泡当成任务已经执行。
- 文件和程序运行在选定的 Mac 文件夹中。附件保存在运行目录的 `attachments/`，读取需要控制令牌。聊天和附件不会因刷新而消失。
- 当前工作台默认用 Codex 执行任务，同时保留 Claude provider 按钮和图标。Claude 尚未接入时，点击会显示本机配置提示；接入并通过可用性检查后，可在同一工作台切换到 Claude。

## 可选：Claude 官方 API

后端保留 Claude Code API 适配器，网页也已保留 provider 选择入口，但尚未配置密钥，也没有验证真实 API 回复。以后启用内嵌 Claude agent 时，仍需完成本机配置和实际调用验收。

Mac 安装 Claude Code 后，双击本目录的 `Configure Claude.command`，在终端输入 Anthropic API Key。脚本先调用官方 Models API 校验，再将密钥以仅当前用户可读写的权限保存到 `~/.config/agent-control-plane/anthropic.json`，不会写入项目、网页或聊天记录。校验通过不代表生成额度一定充足，首次仍需发送一条消息验证。

适配器默认模型为 Sonnet，支持 Sonnet／Haiku／Opus 别名、原生会话续聊和结构化工具事件。每次调用配置 `--max-budget-usd 1` 和最多 20 个 agent 轮次；预算由 Claude Code 执行，不等同于平台账户的硬性消费上限。模型权限与实际费用由官方 API 账户决定。

General 对话关闭工具。项目对话允许读取、搜索和编辑文件；CLI 使用 restricted 模式约束文件工具范围，不读取项目 hooks 或个人 MCP 配置。Bash 需要授权的调用不会自动执行，网页会标出未执行；当前没有手机端授权确认流程。API 请求直接从 Mac 发往 `https://api.anthropic.com`。

手机网页 → VPS HTTPS 入口 → Mac 反向连接 → 本地 agent/训练 worker。

本目录不保存 API key、SSH 私钥或服务器密码。VPS 不直接访问 Mac 文件系统；Mac 主动建立加密反向连接，网页只调用允许的任务接口。

先在 Mac 本地运行确认网页，再配置 VPS。域名和 SSH 密钥完成后，手机才能从公网访问。反向 SSH 客户端必须运行在 Mac 上，VPS 只接受来自 Mac 的连接；不要在网页里提交 API key 或密码。

## Mac 一次性初始化

确认 SSH 密钥可以登录 VPS 后，在 Mac 执行：

```bash
cd /Users/chelsea/Desktop/agent-control-plane/mac
./install_local.sh
```

它会生成私有 `.env`、安装两个 `launchd` 服务，并让控制服务和反向隧道自动重启。控制服务日志在 `mac/logs/`；隧道在 SSH 密钥配置完成前会失败并自动重试。

验收命令：

```bash
./diagnose.sh
```

## VPS 一次性初始化

在火山引擎 ECS 网页终端中保持 root 身份，执行本目录里的 `vps/bootstrap_vps.sh`。如果不能直接上传文件，可把脚本内容复制到终端创建文件；它会询问 Mac 公钥和域名。不要把 SSH 私钥粘贴进去。

另外在火山引擎实例的安全组中放行 TCP `80` 和 `443`；云安全组与 Ubuntu 内的 UFW 是两层独立防火墙，必须同时放行。

更方便的方式是在 Mac 生成一条粘贴命令：

```bash
cd /Users/chelsea/Desktop/agent-control-plane/vps
./make_paste_command.sh | pbcopy
```

然后到 ECS 网页终端粘贴并回车。终端会自动还原并运行初始化脚本。

更推荐直接从 Mac 通过已验证的 SSH 密钥执行，完全不需要复制长命令：

```bash
cd /Users/chelsea/Desktop/agent-control-plane/vps
./run_remote_from_mac.sh
```

它会在 VPS 上执行初始化；没有域名时自动使用 IP-only HTTP 模式，不再交互询问域名。

没有域名时，手机直接打开：

```text
http://118.196.45.209
```

控制令牌只保存在 Mac 的 `mac/.env`（运行副本在 `~/agent-control-plane-runtime/.env`）。在 Mac 查看它：

```bash
grep '^CONTROL_TOKEN=' ~/agent-control-plane-runtime/.env
```

IP-only 模式没有 HTTPS，不要在网页里提交 API key、密码或私密项目内容；正式长期使用应绑定域名并启用 HTTPS。

如果 `chelsea` 的 sudo 密码不确定，直接用 root 网页登录密码运行：

```bash
cd /Users/chelsea/Desktop/agent-control-plane/vps
./run_remote_as_root.sh
```

# Git project setup

Use **project ⋯ → Git & GitHub** for local status, GitHub connection and push. The panel shows the current branch, uncommitted file count and remote destination. **Review & commit with Codex** prepares a message for review; it does not send it automatically. Project implementation tasks automatically commit their own verified changes when Git is initialized and the work can be separated safely. If the folder is not a Git repository, the agent reports that it could not commit. Service-owned folders cannot be physically renamed; **Rename display name** remains available.

Failed turns retain their original status and output. Connector errors, authentication failures, rate limits, service restarts and earlier execution timeouts are explained in the chat. A phone disconnect does not itself stop the Mac worker; the Mac must stay awake and connected. Agent runs have no fixed 15-minute execution limit; use Stop to end a run manually.

## Chat controls

An idle chat uses **Send**. During a run, an empty composer shows a square **Stop** button. With text or images in the composer, it shows **Stop**, **Steer**, and **Queue**. Queue starts the next turn after the current one, using the selected agent/model. Steer adds guidance to the running Codex turn with its existing model; the button stays visible but disabled during startup or when that agent cannot accept guidance. Uploading images blocks sending and steering, but does not block Stop.

Stop requests interruption of the active turn and cancels the queued messages visible when clicked. It preserves draft text, partial output, chat history and existing file changes. It is not process suspension or rollback. Stopped queued messages are not automatically replayed; send a new message to continue. Old stop requests are bound to specific turn IDs and cannot cancel a later unseen turn. **Review push** is inside **Git & GitHub**, outside the chat composer.

Opening a folder does not create a Git repository. General chats need neither a project folder nor Git.

1. **Initialize Git** creates a local repository on `main`, and adds a default `.gitignore` only if one does not exist. It does not stage, commit or upload files. Existing ignore rules still need review before a first commit.
2. If needed, **Save author** sets your name and email for this repository only. A GitHub no-reply email is supported.
3. **Create repository** and **Browse Mac account repositories** prompt for GitHub device authorization if the Mac account is not connected. Open GitHub once, enter the displayed code and authorize GitHub CLI. Tokens remain on the Mac. Subsequent operations use that account; revoked or expired authorization requires reconnection. GitHub CLI must be installed at `~/.local/bin/gh` or on the service PATH. The panel distinguishes missing login, expired authorization, API rate limits and network failures from the Mac connection itself.
4. **Create repository** creates an empty repository in the signed-in personal account after reviewing name and visibility (Private by default), then links `origin`. It does not upload files. **Link existing repository** accepts a URL directly, or offers authenticated account browsing. Only an empty remote can be linked to an independent local history. Public URL checks do not require GitHub CLI sign-in; private repositories need working Mac Git credentials. Existing remotes are never replaced.
5. For a GitHub repository that already contains code, choose **Open project → From GitHub**, paste its URL (public repositories need no Mac GitHub CLI login), choose a destination on the Mac and a new folder name. Sign in on the Mac only to browse account repositories or access private ones. Cloning never overwrites an existing folder. A partial clone is preserved on failure; choose another name or inspect it before retrying.
6. Ask Codex to review files, exclude secrets, run relevant tests and create local commits. **Review push** checks the root, branch, immutable commit and remote again before upload. Dirty worktrees, detached HEAD, ambiguous remotes and divergent histories are blocked rather than forced.
7. **GitHub settings** edits description and visibility after a review screen; administrator permission is required. Repository name, ownership, branch protection, collaborators, PRs and organization policy are not managed by this panel. New organization repositories should be created on GitHub and then linked or cloned here.

**Open GitHub** and **Create on website** are always available in the Git panel. Linked GitHub repositories also offer **Open repository** and **Repository settings**. These open the official website in the phone browser without requiring Mac GitHub CLI authorization. Website sign-in and Mac Git credentials are separate: website actions do not upload unpushed Mac files or grant the Mac permission to push. GitHub pages open as external pages, not an embedded login frame.

A folder inside a repository uses its parent repository; open that root to configure Git. Git initialization adds default exclusion rules only when absent; existing `.gitignore` files are preserved. Exclusion rules are not a secret scanner and do not remove secrets from existing history. The UI does not expose a separate ignore-file configuration step.
