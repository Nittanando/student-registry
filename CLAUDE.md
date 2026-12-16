@AGENTS.md

# Claude Code specifics
- Hooks in `.claude/hooks/guard.mjs` block unsafe commands and `.env` edits. They enforce the rules in AGENTS.md; do not try to bypass them.
- Path-scoped rules live in `.claude/rules/`. Skills live in `.claude/skills/` (`/port-mockup-screen`, `/open-pr-to-dev`).
