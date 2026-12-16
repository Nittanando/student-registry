<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:project-rules -->

# SMS Registry — shared agent rules (Claude Code and Antigravity)

Read `project-documentation.md` first. It is the spec. Do not contradict it; if it is wrong or unclear, say so in the PR instead of silently deviating.

## Commands
- `npm run verify` runs everything CI runs (`prisma validate`, typecheck, lint, test, build). It must pass before opening a PR, and the `pre-push` hook runs it automatically. (Also available individually: `npm run typecheck` · `lint` · `test` · `build`.)
- `npm run db:migrate` (dev DB only) · `npm run db:seed`
- `npm run test:e2e` (Playwright)

## Conventions
- 1:1 `snake_case` for DB columns, Prisma fields, Zod keys and payloads.
- `Student.student_id` is the human SMS ID (nullable until approval). Relations to a student use `student_ref_id` → `Student.id`.
- Feature verticals live in `src/features/<feature>/` (`actions.ts`, `queries.ts`, `domain.ts`, `schema.ts`, `domain.test.ts`, `components/`). `src/app/` stays thin.
- Every Server Action, Route Handler and page checks session, role and ownership itself. Layouts are shells, never auth boundaries.
- Validate all input with Zod on the server. Never use `$queryRawUnsafe`; tagged `$queryRaw` only.
- Payments are append-only: void with a reason, never edit or hard-delete. Balances use `is_active = true` payments only.
- `stitch_sms_registry_portal_ui/` is a visual reference only. Never import from it. It is git-ignored.

## Git workflow (non-negotiable)
- `main` is restricted. Never commit, push, merge or force-push to `main`. Only the human owner merges `dev` → `main`.
- Never push directly to `dev` and never force-push anywhere shared.
- Work only in your own git worktree on your own branch: `claude/<task>` or `agy/<task>`, created from the latest `dev`.
- Open a pull request into `dev`. When required CI checks pass, enable auto-merge with squash: `gh pr merge --auto --squash`.
- Pull requests that touch protected paths (see `.github/CODEOWNERS`) need the owner's review. Do not try to get around that.
- Never edit CI, hooks, agent config, or `CODEOWNERS` to make a failing check pass.
- Each worktree uses its own database (`sms_registry_<agent>`) and its own dev-server port. Never share a database between agents.
- Never run with permission checks disabled (`--dangerously-skip-permissions`, "yolo", etc.).
- Never read, print or commit secrets. `.env` is local only.

## Ownership (to avoid merge conflicts)
- **Claude Code:** auth, RBAC, session, rate limiter, fees/payments, `prisma/` schema and migrations, tests.
- **Antigravity (`agy`):** UI ports of the mockups, shadcn components, layouts, Tailwind tokens.
- Need a change in the other agent's area? Describe it in your PR description; do not edit it.
- Only Claude Code creates Prisma migrations.

<!-- END:project-rules -->
