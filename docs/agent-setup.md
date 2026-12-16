# Agent setup (owner checklist)

Local files in this repo are only half the safety story. The authoritative lock is on GitHub.

## 1. GitHub rulesets (repo is public, so these are available on a free personal account)
Settings → Rules → Rulesets → New branch ruleset.

**`main`**: restrict deletions, block force pushes, require a pull request, require 1 approval, **require review from Code Owners**, require status check `checks`. Add **only yourself** (Repository admin role) as a bypass actor with "For pull requests only". Agents have Write, not Admin, so they cannot merge into `main`; you merge the `dev` → `main` PR yourself (GitHub does not let an author approve their own PR, so the bypass is how a solo owner merges).
**`dev`**: restrict deletions, block force pushes, require a pull request (0 approvals), require status check `checks`, require branches up to date, allow squash merge only. Add **Require review from Code Owners** so protected paths cannot auto-merge.
Also: Settings → General → enable "Allow auto-merge" and "Automatically delete head branches".

## 2. Agent credentials
Prefer a separate bot GitHub account added as a collaborator with **Write** (not Admin), or a fine-grained PAT limited to this repo with Contents + Pull requests: read/write only. Never give agents your admin credentials.
Run `gh auth login` in each agent's own environment.

## 3. Worktrees and databases
```bash
git worktree add ../sms-claude -b claude/<task> origin/dev
git worktree add ../sms-agy    -b agy/<task>    origin/dev
```
Each worktree: its own `.env` (copy `.env.example`), its own `npm ci`, its own dev port (`next dev -p 3001`/`3002`), and its own database (`sms_registry_claude`, `sms_registry_agy`) on the Postgres 18 container (port 5434).

## 4. Antigravity (`agy`) config (lives in your home directory, not this repo)
Edit `~/.gemini/antigravity-cli/settings.json` and add deny/ask rules in the `action(target)` format, for example:
- deny: `command(sudo *)`, `command(rm -rf *)`, `command(git push --force*)`
- ask: `command(git push *)`
Run `agy --sandbox`. Never use `--dangerously-skip-permissions`. Verify exact key names against the current Antigravity docs, as presets differ between doc versions. Put the shared rules in `AGENTS.md`; `agy` reads it.

## 5. CODEOWNERS
`.github/CODEOWNERS` lists `@Nittanando` for the sensitive paths only (no catch-all `*` line, so ordinary agent PRs can auto-merge).
