# Agent Workspace

**中文** · [English](README.md)　｜　[功能一览](#功能一览) · [快速开始](#快速开始) · [手机连接](#手机连接) · [使用手册](#使用手册)

**在 Mac 上开工，在手机上接着做。**

出门时，Codex 还在跑测试。你打开手机，回到同一个会话，补一句「再测一下隐私浏览模式」。等测试跑完，点进回复里的代码行，看看改了什么，再核对分支和提交，确认推送到 GitHub。

Agent Workspace 是一个自托管的移动开发工作台。手机只需要浏览器，项目文件、命令执行和 Git 操作都在你的 Mac 上。关掉网页，已交给 Mac 的任务仍可继续。

## 为什么做这个项目

我主要通过 API 使用 Codex，所以做了 Agent Workspace，方便自己继续沿用 Mac 上的 Codex 工作流，并在手机上接着处理项目、查看文件和使用 Git。

这是一个面向相似使用场景、希望自行管理部署方式的独立自托管项目。如果官方 Codex Remote Control 已经满足你的需求，你可能用不上它。本项目与 OpenAI 无关，也未获得 OpenAI 的认可或背书。

![手机上的三步工作流，选择 Mac 会话、查看工具执行并补充要求、核对 Git 推送](docs/images/workflow.png)

*同一个示例项目的三个操作界面。截图使用演示数据。*

## 功能一览

| 你遇到的场景 | 在手机上可以做什么 |
| --- | --- |
| 电脑上的对话还没聊完 | 搜索 Mac 上的 Codex 会话，预览上下文，单个或批量加入，沿用原会话继续聊。 |
| 出门才想到一个新项目 | 在 Mac 上新建文件夹、打开已有项目，或从 GitHub 克隆仓库。网页项目及项目内的 Codex 对话会同步到桌面。 |
| 电脑上有几百条历史，只想在手机看几条 | 按项目选择手动添加、自动加入新会话或仅在 Mac 显示。支持搜索、置顶、重命名、隐藏与恢复。 |
| 任务跑到一半，发现漏了一条要求 | 用 `Steer` 补充当前 Codex 任务，或用 `Queue` 把下一步排好。桌面正在占用会话时，可交给原会话的队列。 |
| 刚发出去就想改，输入框里又写了下一句 | `Stop → Edit` 找回原文和附件。重发或取消编辑后，下一句草稿还在。 |
| 切去回消息，回来发现浏览器刷新了 | 恢复会话、未发文字、模型选择和已上传附件。新对话的草稿按项目分开。 |
| 想知道代理到底在做什么 | 查看执行时间、终端命令、文件改动和工具结果。完成后过程折叠，保留最终回答和可展开的记录。 |
| 手机上发现了一个界面问题 | 把截图和复现步骤一起发给 Codex。也能上传 PDF、Office 文档、CSV、日志和源代码。 |
| 想直接看结果，不想等回到工位 | 点代码引用跳到对应行，逐页看 PDF，查看表格和幻灯片文字，下载附件或让 Mac 打开文件。 |
| 想换个模型复核方案 | 在普通网页会话中切换 Codex 和可选的 Claude Code，为下一条消息单独选模型。 |
| 项目还没建仓库，或者已经准备发布 | 初始化 Git、设置提交作者、创建或关联 GitHub 仓库。推送前核对目标、分支和提交清单。 |

**使用边界**　适合一个人连接自己的 Mac。Mac 需要保持唤醒、联网。工作台直接启动的 Codex 默认拥有当前用户的文件和命令执行权限，包括 `General`。请把控制令牌当作这台 Mac 的访问凭据，勿共享、勿公开演示实例、勿通过公网 HTTP 输入令牌。

## 快速开始

准备一台 Mac、Python 3.11 或更高版本，以及已在本机登录的 Codex CLI。服务使用 Python 标准库，[网页依赖](mac/static/vendor/README.md)已随仓库提供。只在本机使用时无需 VPS、Node.js 或前端构建。

```bash
git clone https://github.com/chelseawan610/agent-workspace.git
cd agent-workspace/mac
./install_local.sh
./diagnose.sh
```

1. 在 **Mac** 上打开 `http://127.0.0.1:8000/`。从安装生成的 `mac/.env` 复制 `CONTROL_TOKEN=` 后面的值，填进连接框。
2. 点 `Open project…` 选择目录，再点项目旁的 `⋯ → New chat`。想接着以前的工作，直接点 `Browse Mac chats`。
3. 第一次可以试试「读一下这个项目的 README，告诉我怎么运行测试，先别改文件」。只想提问时，用 `General` 即可。

安装器默认只监听本机，使用当前用户的 `launchd` 启动服务。首次启动可能需要几秒。如果诊断失败，查看 `mac/logs/` 和[配置示例](mac/.env.example)。

## 手机连接

手机可以通过你自己的私有网络 HTTPS 入口连接 Mac。也可用一台受信任的 VPS，Mac 主动建立反向 SSH 隧道。**手机上不能直接使用 Mac 的 `127.0.0.1` 地址。**

```text
手机浏览器 ── HTTPS ──▶ VPS 上的 Caddy ◀── 反向 SSH 隧道 ── Mac 工作台
                         127.0.0.1:18000                    127.0.0.1:8000
```

<details>
<summary><strong>用 VPS 和自己的域名连接</strong></summary>

1. 准备指向 VPS 的域名、支持 SSH 远程端口转发的普通用户及 SSH 密钥。先从 Mac 登录一次，确认主机指纹。检查防火墙和证书验证所需端口。HTTPS 在 VPS 上终止，请选用自己信任的主机。
2. 参考 [Caddyfile](vps/Caddyfile.example) 配置 HTTPS。专用 Ubuntu 主机也可在仓库根目录执行 `sudo bash vps/bootstrap_vps.sh workspace.example.com`，换成自己的域名。已有不同的 Caddyfile 时，脚本会保留原文件，需手动合并站点。
3. 在 **Mac** 的 `mac/.env` 设置 `VPS_HOST`、`VPS_USER`、`SSH_KEY`。`VPS_FORWARD_PORT` 默认是 `18000`，应与 Caddy 目标端口一致。不要对公网开放 `8000` 或 `18000`。
4. 等任务结束，在 `mac/` 重新执行 `./install_local.sh` 和 `./diagnose.sh`。手机打开自己的 HTTPS 域名，确认证书正常后输入控制令牌。移除 `VPS_HOST` 并重新安装即可停用隧道。

</details>

## 使用手册

### 哪些内容会同步

| 方向 | 默认行为 |
| --- | --- |
| 网页 → Mac | 打开的项目目录会注册到 Codex 桌面端，项目内发送的 Codex 会话会归到对应目录。桌面列表有时需要重新打开客户端才能刷新。 |
| Mac → 网页 | 默认按需选择。`Browse Mac chats` 可按标题或项目搜索，点标题预览，点 `Add & continue` 继续，或用 `Select` 批量添加。 |
| 网页 ↔ 网页 | 连接同一服务的浏览器共享网页会话、项目别名、置顶和隐藏状态。它们与桌面端的列表偏好分别管理。 |
| 当前浏览器 | 草稿、已上传附件的引用、未读标记和模型偏好留在本浏览器。清除站点数据会清除这些本地记录。Claude 消息不会成为 Codex 桌面会话。 |

在 `Projects → ⋯ → Project sync` 设置每个目录的规则。**Manual** 手动挑选，**Auto-sync** 只加入开启后在该目录新建的交互会话，**Mac only** 隐藏该项目的网页会话并保留设置入口。子目录独立设置。隐藏用于整理列表，持有令牌的人仍可改回。

<details>
<summary><strong>侧栏、历史、项目改名与删除</strong></summary>

- 从屏幕左缘右滑打开侧栏，左滑或点空白关闭。`Recent` 按时间查看，`Projects` 按目录查看。置顶聊天在 `Recent` 顶部。蓝点表示排队，琥珀色表示运行，绿色表示完成，红色表示失败。未读标题加粗。
- `Hide from web` 后可从 `Hidden → Restore` 恢复。删除网页会话会保留 Mac 历史，并阻止自动重新导入。符合条件的会话仍可手动添加。`Remove project & chats` 不删除磁盘文件或 Git 历史。
- `Rename display name` 只改别名。`Rename folder` 移动实际目录并更新网页中的子目录和历史路径。遇到重名、活动任务、服务依赖目录或关联 worktree 时会阻止操作。外部脚本里的旧路径需另行更新。
- Mac 会话目录有约 15 秒缓存。预览以文字为主，历史图片保留在 Mac，桌面工具日志不导入。归档、子代理、独立执行任务和可识别的自动化会话默认不列出。

</details>

### 运行中的任务怎么控制

| 操作 | 效果 |
| --- | --- |
| `Send` 或 `⌘/Ctrl + Enter` | 发送当前内容。普通回车换行。网页直接执行的消息使用发送时选定的模型和推理档位。 |
| `Steer` | 给网页正在执行的 Codex 补充要求，沿用当前模型。可能要等正在执行的工具结束。 |
| `Queue` | 在同一对话中依次执行。网页队列最多等待 20 条，关闭页面不影响 Mac 已接收的任务。 |
| `Stop` | 中断网页当前任务，并取消点击时可见的排队消息。保留部分输出、草稿和已发生的文件改动。 |
| `Edit` | 找回已停止、已取消、失败或最近成功消息的内容。修改后作为新消息发送，原记录保留。 |

**电脑也在使用同一条 Codex 会话时**，工作台可把消息送进桌面原生队列，沿用桌面的模型与权限。排队时可在网页点 `Cancel`，桌面接手执行后需在电脑上停止。无法核实状态时会进入只读模式。

<details>
<summary><strong>草稿恢复、断线和失败提示</strong></summary>

- 草稿按会话保存，新聊天按项目保存。上传完成的附件可恢复，上传中的文件需重选。重试或取消编辑后会回到等待期间写的下一条草稿。
- `Sending` 表示浏览器正在提交。`Not sent` 表示请求被拒绝。`Send unconfirmed` 表示没有收到确认，请先查会话再决定是否重试，避免重复执行。
- 网页根据服务和代理返回的事件显示简短状态，例如 `Rate limited`、`Sign-in required` 和 `Interrupted`。展开执行记录可查看可用的诊断信息。点顶部连接状态可检查 Mac 或更换令牌。
- 服务重启会重新查询已交给桌面的消息。其余未完成任务保留内容并标为中断，工作台不会自动重发。

</details>

### Codex 与 Claude Code

| 功能 | Codex | Claude Code（可选） |
| --- | --- | --- |
| 模型 | 读取 Mac 模型列表和推理档位 | Sonnet（默认）、Haiku、Opus |
| 网页新对话、排队、停止、编辑重发 | 支持 | 支持 |
| 续聊从 Mac 导入的 Codex 会话 | 支持 | 不支持 |
| 运行中补充 `Steer` | 网页直接执行时支持 | 不支持 |
| 附件 | 图片和文档 | 仅项目对话中的文档 |

**启用 Claude**　在 Mac 安装 Claude Code，双击仓库根目录的 [Configure Claude.command](Configure%20Claude.command)，在本机终端输入自己的 Anthropic API Key。回到网页点 `Claude → Check again`。切换代理时，历史对话会传给新代理。处理敏感项目时请先确认可以分享这些内容。

<details>
<summary><strong>Claude 的凭据、预算与工具权限</strong></summary>

- 配置脚本调用 Models API 校验密钥，将其保存到 `~/.config/agent-control-plane/anthropic.json`。工作台使用自己的 API Key 配置，不读取个人订阅登录。网页只显示安装与配置状态，实际调用取决于账户权限和额度。
- 每次调用默认向 CLI 传递 1 美元预算和最多 20 个代理轮次。可用 `CLAUDE_MAX_BUDGET_USD` 调整预算参数。实际费用由使用者的 API 账户承担。
- `General` 关闭工具。项目对话允许搜索、读取和编辑文件。需要额外审批的命令不会自动获批，手机端没有审批入口。当前轮文档复制到单独的临时目录，进程结束后清理。

</details>

### 文件、附件与阅读

- **找文件**　`Open project…` 支持从主目录、桌面、文稿、下载目录和磁盘浏览、筛选及新建文件夹。`Files` 可查看项目文件。代码链接支持相对路径、Mac 绝对路径、`file:///`、`#L42` 和 `:42` 行号。
- **看结果**　PDF 可逐页阅读和保存。DOCX、XLSX、PPTX 可预览提取的内容。支持下载和 `Open in Mac app`。`Show hidden` 可显示部分隐藏和生成目录，预览仍过滤已知敏感文件及过大文件。
- **传材料**　使用回形针、粘贴图片或拖放。每条最多 4 个附件，同时上传 2 个，支持进度和重试。文档单个上限 8 MB。原图上限 25 MB，处理后上限 8 MB，最长边 2560 像素。GIF 只保留静态画面。
- **读回复**　支持 Markdown、表格、代码高亮和复制，双击可选整段文字。多图可滑动、缩放及复位。回复中的原始 HTML 禁用，远程图片以链接显示。

### 从文件夹到 GitHub

打开项目菜单 `⋯ → Git & GitHub`，先看当前分支、本地改动和远端地址。

| 从哪里开始 | 下一步 |
| --- | --- |
| 本地文件夹 | `Initialize Git` 在 `main` 初始化，按需用 `Save author` 设置仓库级身份。打开目录本身不会建仓。 |
| 只有本地历史 | `Create repository` 新建个人仓库，默认私有。也可以 `Link existing repository` 关联空远端。两者均不会自动上传代码。 |
| GitHub 上已有代码 | `Open project… → From GitHub`，粘贴地址或浏览账户仓库，在 Mac 上选择新的目标文件夹。 |
| 准备提交或推送 | `Review & commit with Codex` 先生成可编辑的请求。`Review push` 展示目标和待推送提交，核对后点 `Confirm push`。 |

<details>
<summary><strong>GitHub 登录、提交规则与推送保护</strong></summary>

- Git 推送使用 Mac 的 Git 凭据。浏览账户仓库、创建仓库或更改设置需要 GitHub CLI 和设备授权。`GitHub settings` 支持权限允许时修改描述和可见性。网页 GitHub 登录与 Mac Git 认证相互独立。
- 工作台直接运行的 Codex 项目任务遵循[项目交付规则](mac/codex_project_policy.md)。验证通过且能区分本次修改时，代理可创建本地提交。`General` 和纯问答不触发这项规则。首次发布前请自行检查密钥、忽略规则和历史提交。
- 推送预览一次有效，5 分钟过期。确认时再次核对仓库、分支、提交和远端。工作区未清理、分支游离、远端不明确、远端领先或历史分叉时会阻止推送。面板不会强推、合并、推送标签或替你暂存文件。

</details>

## 部署与开发

- **权限**　工作台直接启动的 Codex 使用 `danger-full-access` 和 `approval_policy="never"`，可访问所选项目之外的文件。`General` 的独立工作目录不提供安全隔离。macOS 系统权限仍然生效。模型请求会发送给对应服务商。
- **存储**　默认数据库和附件位于 `~/agent-control-plane-runtime/`。请备份该目录和私有配置。`mac/.env` 可覆盖 CLI 路径与端口，已有配置会保留。任务结束后重新运行安装脚本即可重载。使用独立运行目录的旧安装可参考[部署脚本](mac/deploy_conversations.py)。
- **测试**　在 `mac/` 执行以下命令。浏览器测试还需 Node.js、Playwright、Chromium、uv 和 Python 3.12。可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定 Chrome 路径。

```bash
python3.12 -m unittest discover
for t in test_*.cjs; do node "$t" || exit 1; done
```

重点用例包括[侧栏与跨模型草稿](mac/test_product_flow.cjs)、[停止和重发](mac/test_draft_recovery.cjs)、[桌面会话](mac/test_mac_chats.cjs)和[GitHub 操作](mac/test_git_ui.cjs)。模拟测试不验证真实账户额度或公网部署。

[MIT 许可证](LICENSE) · [第三方依赖与许可](mac/static/vendor/README.md)
