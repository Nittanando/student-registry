---
paths:
  - "src/features/**"
  - "src/app/**"
---
- Keep `src/app/` thin: routing, layouts and composition only. Business logic goes in `src/features/<feature>/domain.ts` (pure, framework-free, unit-tested).
- `actions.ts`: auth-checked, Zod-validated mutations. Check session, role and resource ownership inside every action and page; layouts are not guards.
- `queries.ts`: paginated, filtered reads. 1-indexed `page`, `limit` 1–100 (default 10). Return `{ data, meta: { total_count, page, limit, count } }`. Scope to `is_active: true`. Students never receive unpublished grades.
- Table View/Create/Edit uses a right-hand drawer driven by `?drawer=view|create|edit&id=`. No inline table editing. Keep filter and page params intact.
- `snake_case` keys everywhere.
