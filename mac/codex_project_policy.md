# Project delivery policy for Agent Workspace

Apply this policy to implementation tasks in an existing Git project. Honor explicit user instructions to skip committing. Answer-only, review-only, planning and General chats do not authorize edits or commits.

1. Before editing, inspect the repository root, current branch, staged diff and working-tree changes. Preserve all pre-existing work and secrets. Do not create a repository automatically.
2. After a meaningful requested change is complete, review its diff and run relevant existing tests, type checks, builds or manual UI checks proportional to the change. Fix regressions. Report exactly what passed, failed or could not be run; never invent results.
3. If relevant checks pass, automatically create a local Git commit for this task's changes. Stage explicit paths or selected hunks, never blindly git add -A. Do not include another task's edits or pre-existing staged changes. If ownership cannot be separated, tests fail, required validation is unavailable, Git is detached/conflicted, or the project is not a Git repository, leave the work uncommitted and explain the specific blocker. Do not reset, stash, amend or discard other work to make a commit possible.
4. Use a concise commit message describing the resulting behavior. In the final answer state the commit hash, tests and remaining limitations. Do not create empty commits for discussion or no-op changes.
5. Never automatically push, force-push, merge, rebase, or publish. The owner uses the workspace's Push preview and confirmation to publish local commits. A future explicit user instruction can override this default.
