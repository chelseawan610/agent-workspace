# Agent Workspace

[中文](README.zh.md) · **English**　｜　[Features](#features) · [Quick start](#quick-start) · [Phone access](#phone-access) · [User guide](#user-guide)

**Start on your Mac. Pick up on your phone.**

You leave with tests still running. On your phone, you open the same Codex conversation and add “Check private browsing too.” When the tests finish, tap a source link to inspect the change, review the branch and commits, then confirm the push to GitHub.

Agent Workspace is a self-hosted development workspace for your phone. All you need on the phone is a browser. Your Mac holds the working files, runs commands, and handles Git. Once the Mac accepts a task, you can close the tab and let it run.

## Why I built this

I built Agent Workspace for my own API-based Codex workflow. I wanted to keep using Codex on my Mac and pick up the same work from my phone, with a familiar chat interface and direct access to my projects, files, and Git workflow.

It is an independent, self-hosted project for people with a similar workflow or who want to manage their own setup. If the official Codex Remote Control already meets your needs, you may not need this. Agent Workspace is not affiliated with or endorsed by OpenAI.

![Three mobile screens showing Mac chat selection, a running task with Steer and Queue, and a Git push preview](docs/images/workflow.png)

*Three views of the same example project. Screenshots use demo data.*

## Features

| When you want to… | What you can do from your phone |
| --- | --- |
| Pick up a conversation from your Mac | Search Codex chats, preview the context, add one or several, and continue in the original thread. |
| Start a project while away | Create a folder, open a Mac directory, or clone a GitHub repository. Web projects and their Codex chats appear on the desktop. |
| Keep hundreds of desktop chats off your phone | Choose manual import, automatic import of new chats, or Mac-only visibility per folder. Search, pin, rename, hide, and restore chats. |
| Change direction mid-run | Use `Steer` to guide the current Codex turn or `Queue` to line up the next one. A busy desktop thread can accept messages through its native queue. |
| Revise a message without losing the next one | `Stop → Edit` brings back the original text and attachments. Resend or cancel to return to the draft you were writing. |
| Recover after a mobile browser reload | Reopen your chat with its unsent text, model selection, and uploaded attachments. New chats keep separate drafts per project. |
| See what the agent actually did | Inspect elapsed time, terminal commands, file changes, and tool results. Completed activity folds away behind the final answer. |
| Report a bug as you see it | Send Codex a screenshot and reproduction steps. Attach PDFs, Office documents, CSV files, logs, or source code. |
| Check the result before getting back to your desk | Jump to a line of code, page through a PDF, read text from spreadsheets or slides, download attachments, or open files on the Mac. |
| Get a second opinion | Switch between Codex and optional Claude Code in a regular web chat. Choose the model for the next message. |
| Take a folder all the way to GitHub | Initialize Git, set the commit author, create or link a repository, and check the destination, branch, and commits before pushing. |

**Designed for one person connecting to their own Mac.** Keep the Mac awake and online. Codex runs launched directly by the workspace have the current user’s file and command permissions by default, including in `General`. Treat the control token as access to that Mac. Keep it private, avoid public demo instances, and never enter it over public HTTP.

## Quick start

You need macOS, Python 3.11 or later, and a Codex CLI signed in on the Mac. The server uses the Python standard library and ships with its [browser dependencies](mac/static/vendor/README.md). Local use requires no VPS, Node.js, or frontend build.

```bash
git clone https://github.com/chelseawan610/agent-workspace.git
cd agent-workspace/mac
./install_local.sh
./diagnose.sh
```

1. On the **Mac**, open `http://127.0.0.1:8000/`. Copy the value after `CONTROL_TOKEN=` from the generated `mac/.env` into the connection form.
2. Choose `Open project…`, select a directory, then open `⋯ → New chat` next to the project. To resume an existing conversation, choose `Browse Mac chats` instead.
3. Try “Read the README and tell me how to run the tests. Leave the files unchanged.” For a standalone question, use `General`.

The installer binds to loopback by default and starts a per-user `launchd` service. Allow a few seconds for startup. If diagnostics fail, check `mac/logs/` and the [configuration example](mac/.env.example).

## Phone access

Use an HTTPS endpoint on your private network or a trusted VPS with a reverse SSH tunnel initiated by the Mac. **The Mac’s `127.0.0.1` address only works on the Mac itself.**

```text
Phone browser ── HTTPS ──▶ Caddy on VPS ◀── reverse SSH tunnel ── Mac workspace
                           127.0.0.1:18000                         127.0.0.1:8000
```

<details>
<summary><strong>Connect through a VPS and your own domain</strong></summary>

1. Point a domain at the VPS. Set up a regular SSH user with key authentication and remote port forwarding. Connect from the Mac once to verify the host fingerprint. Check firewall rules and certificate validation ports. HTTPS terminates on the VPS, so use a host you trust.
2. Configure HTTPS using the [example Caddyfile](vps/Caddyfile.example). On a dedicated Ubuntu host, you can run `sudo bash vps/bootstrap_vps.sh workspace.example.com` from the repository root with your own domain. The script preserves an existing, different Caddyfile so you can merge the site manually.
3. Set `VPS_HOST`, `VPS_USER`, and `SSH_KEY` in `mac/.env` on the **Mac**. `VPS_FORWARD_PORT` defaults to `18000` and must match Caddy’s upstream. Keep ports `8000` and `18000` off the public internet.
4. Wait for active tasks to finish, then rerun `./install_local.sh` and `./diagnose.sh` from `mac/`. Open the HTTPS domain on your phone and verify the certificate before entering the token. To disable the tunnel, remove `VPS_HOST` and run the installer again.

</details>

## User guide

### What syncs where

| Direction | Default behavior |
| --- | --- |
| Web → Mac | The workspace registers opened folders with Codex desktop. Codex chats sent from a web project appear under that folder. You may need to reopen the desktop client to refresh its list. |
| Mac → Web | You choose what to add. In `Browse Mac chats`, search by title or project, tap a title to preview, then use `Add & continue` or `Select` for a batch. |
| Browser ↔ Browser | Browsers connected to the same service share web chats, project aliases, pins, and hidden items. Desktop list preferences stay separate. |
| Current browser | Drafts, references to completed uploads, unread markers, and model preferences stay in this browser. Clearing site data removes these local records. Claude messages stay outside Codex desktop history. |

Set a policy for each folder under `Projects → ⋯ → Project sync`. **Manual** lets you pick chats. **Auto-sync** adds eligible interactive chats created in that folder after you enable it. **Mac only** hides the project’s web chats while leaving the settings accessible. Subfolders have their own rules. Anyone with the token can change visibility.

<details>
<summary><strong>Sidebar, history, renaming, and deletion</strong></summary>

- Swipe right from the left edge to open the sidebar. Swipe left or tap outside to close it. `Recent` groups chats by time, with pins at the top. `Projects` groups them by folder. Each chat has one dot. Blue means queued, amber means running, green means complete, and red means failed. Unread titles appear in bold.
- Undo `Hide from web` with `Hidden → Restore`. Deleting a web chat preserves its Mac history and prevents automatic reimport. You can still add eligible chats manually. `Remove project & chats` leaves disk files and Git history intact.
- `Rename display name` changes the alias. `Rename folder` moves the actual directory and updates nested paths and chat history in the workspace. Conflicting names, active tasks, service directories, and linked worktrees can block a rename. Update hardcoded paths in external scripts separately.
- The Mac chat catalog is cached for about 15 seconds. Previews focus on text. Historical images stay on the Mac and desktop tool logs are omitted. Archived chats, subagents, standalone executions, and identifiable automation runs are excluded by default.

</details>

### Control a running task

| Action | What happens |
| --- | --- |
| `Send` or `⌘/Ctrl + Enter` | Send the current message. Enter by itself adds a line break. Direct web runs use the model and reasoning level chosen at send time. |
| `Steer` | Guide the current web-run Codex turn using its existing model. A running tool may need to finish first. |
| `Queue` | Run follow-ups in order within the same chat. Up to 20 messages can wait in the web queue. Closing the page leaves accepted work on the Mac. |
| `Stop` | Interrupt the current web run and cancel queued messages visible when you clicked. Partial output, drafts, and file changes remain. |
| `Edit` | Restore a stopped, canceled, failed, or most recent successful message. Sending the revision adds a new turn and preserves the original. |

**When the desktop is using the same Codex thread**, the workspace can send the message to its native queue. Desktop model and permission settings apply. Use `Cancel` on the web while the message is queued. Once the desktop starts executing it, stop it on the Mac. If the workspace cannot verify the thread state, the chat opens read-only.

<details>
<summary><strong>Draft recovery, disconnects, and failure messages</strong></summary>

- Drafts are stored per conversation and per project for new chats. Completed uploads can be restored. Reselect any file that was still uploading. After a retry or canceled edit, the next draft you typed while waiting returns to the composer.
- `Sending` means the browser is submitting a request. `Not sent` indicates rejection. `Send unconfirmed` means the browser received no confirmation. Check the chat before retrying to avoid running the same request twice.
- The web UI translates service and agent events into short labels such as `Rate limited`, `Sign-in required`, and `Interrupted`. Expand the activity log for available diagnostics. Tap the connection indicator to check the Mac or change the token.
- After a service restart, the workspace rechecks messages handed to the desktop. Other unfinished runs retain their content and are marked interrupted. They are never automatically replayed.

</details>

### Codex and Claude Code

| Capability | Codex | Claude Code (optional) |
| --- | --- | --- |
| Models | Reads models and reasoning levels from the Mac | Sonnet (default), Haiku, Opus |
| Start, queue, stop, edit, and resend in web chats | Yes | Yes |
| Continue an imported Mac Codex thread | Yes | No |
| `Steer` a running turn | Direct web runs | No |
| Attachments | Images and documents | Documents in project chats only |

**Enable Claude** by installing Claude Code on the Mac and double-clicking [Configure Claude.command](Configure%20Claude.command) in the repository root. Enter your own Anthropic API key in the local terminal. Back in the browser, select `Claude → Check again`. Switching agents passes conversation history to the next provider. Check whether the project and its history can be shared before switching.

<details>
<summary><strong>Claude credentials, budget, and tool permissions</strong></summary>

- The setup script checks the key against the Models API and saves it to `~/.config/agent-control-plane/anthropic.json`. The adapter uses an API key and skips personal subscription login. The browser shows installation and configuration status. Actual requests still depend on account permissions and credit.
- Each invocation passes a default USD 1 budget and a 20-turn limit to the CLI. Set `CLAUDE_MAX_BUDGET_USD` to change the budget argument. Usage is billed to your API account.
- `General` disables tools. Project chats allow file search, reads, and edits. Commands requiring additional approval stay unapproved. The phone has no tool approval flow. Current-turn documents are copied into a separate temporary directory and cleaned up when the process exits.

</details>

### Files, attachments, and reading

- **Find files.** `Open project…` lets you browse, filter, and create folders from Home, Desktop, Documents, Downloads, and Drives. Use `Files` to explore a project. Source links support relative paths, absolute Mac paths, `file:///`, and line references such as `#L42` and `:42`.
- **Inspect results.** Read PDFs page by page or save them. Preview extracted content from DOCX, XLSX, and PPTX files. Download attachments or choose `Open in Mac app`. `Show hidden` reveals some hidden and generated directories. Preview filters still exclude known sensitive files and oversized items.
- **Send material.** Use the paperclip, paste an image, or drag and drop. Send up to four attachments per message with two simultaneous uploads, progress, and retry. Documents are limited to 8 MB each. Original images can be up to 25 MB, with an 8 MB limit after processing and a 2560-pixel maximum edge. GIFs retain a single frame.
- **Read replies.** Markdown, tables, syntax highlighting, and code copying are built in. Double-tap to select a block of text. Swipe through images, zoom, and reset the view. Raw HTML in replies is disabled and remote images appear as links.

### From a folder to GitHub

Open `⋯ → Git & GitHub` on a project to check the current branch, local changes, and remote destination.

| Starting point | Next step |
| --- | --- |
| A local folder | `Initialize Git` starts a repository on `main`. Use `Save author` for a repository-specific identity. Opening a folder alone leaves Git untouched. |
| Local commits only | `Create repository` creates a personal repository, private by default. `Link existing repository` connects an empty remote. Both leave your code local until you push. |
| Code already on GitHub | Choose `Open project… → From GitHub`, paste a URL or browse account repositories, and pick a new destination folder on the Mac. |
| Ready to commit or push | `Review & commit with Codex` prepares an editable request. `Review push` shows the destination and pending commits. Check them, then choose `Confirm push`. |

<details>
<summary><strong>GitHub login, commit policy, and push safeguards</strong></summary>

- Git pushes use the Mac’s Git credentials. Account browsing, repository creation, and settings changes use GitHub CLI and device authorization. `GitHub settings` can change the description and visibility when your account has permission. Browser sign-in and Mac Git authentication are separate.
- Direct Codex project runs follow the [project delivery policy](mac/codex_project_policy.md). The agent can commit locally after checks pass and it can isolate the task’s changes. `General` chats and questions alone do not trigger that policy. Check secrets, ignore rules, and commit history before your first publication.
- Push previews are single-use and expire in five minutes. Confirmation rechecks the repository, branch, commits, and remote. Uncommitted changes, detached HEAD, ambiguous destinations, and remote branches that are ahead or diverged block the push. The panel never force-pushes, merges, pushes tags, or stages files for you.

</details>

## Deployment and development

- **Permissions.** Direct Codex runs use `danger-full-access` and `approval_policy="never"` and can access files beyond the selected project. The separate working directory for `General` provides no security isolation. macOS permissions still apply. Model requests go to the selected provider.
- **Storage.** The database and attachments live in `~/agent-control-plane-runtime/` by default. Back up this directory and private configuration. Override CLI paths and ports in `mac/.env`. The installer preserves existing settings. Rerun it after tasks finish to reload configuration. Legacy installations with a separate runtime can use the [deployment script](mac/deploy_conversations.py).
- **Tests.** Run the following from `mac/`. Browser tests additionally require Node.js, Playwright, Chromium, uv, and Python 3.12. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use a local Chrome executable.

```bash
python3.12 -m unittest discover
for t in test_*.cjs; do node "$t" || exit 1; done
```

Focused tests cover [sidebar and model recovery](mac/test_product_flow.cjs), [stop and resend](mac/test_draft_recovery.cjs), [desktop conversations](mac/test_mac_chats.cjs), and [GitHub actions](mac/test_git_ui.cjs). Simulated tests do not validate live account credit or public networking.

[MIT license](LICENSE) · [Third-party dependencies and licenses](mac/static/vendor/README.md)
