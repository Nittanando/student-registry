---
name: open-pr-to-dev
description: Finish work on an agent branch by running checks, pushing the branch and opening a pull request into dev with auto-merge. Use when work on a branch is complete.
disable-model-invocation: true
---

# Open a PR into dev

1. Confirm you are on your own branch (`claude/<task>`), never `main` or `dev`.
2. Run `npm run typecheck && npm run lint && npm run test && npm run build`. Fix failures; do not weaken checks.
3. Sync with `dev` by rebasing: `git fetch origin && git rebase origin/dev`. Do not use `git merge`.
4. Push only your branch: `git push -u origin HEAD`.
5. `gh pr create --base dev --fill` and complete the PR template, including which files fall under protected paths.
6. If no protected path is touched: `gh pr merge --auto --squash`. If one is touched, leave the PR for the owner and say so.
7. Never edit CI, hooks, agent config or CODEOWNERS to get a check passing.
