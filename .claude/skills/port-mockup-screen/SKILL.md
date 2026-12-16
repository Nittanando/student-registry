---
name: port-mockup-screen
description: Port one screen from stitch_sms_registry_portal_ui/ into the Next.js app using the design tokens, shadcn primitives and the drawer convention. Use when asked to port, build or implement a mockup screen.
---

# Port a mockup screen

1. Find the screen in the checklist in `project-documentation.md` ("Mockup Port Checklist"); note its target route.
2. Read the mockup's `code.html` and `sms_registry_design_system.md`. Treat the mockup as a visual reference only; never import from it.
3. Build with shadcn/ui primitives in `src/shared/components/ui/` and Tailwind v4 tokens. Reuse existing components before adding new ones.
4. Navigation uses real Next.js routes (no `.html` or `#anchor` links). Shells live in `src/app/staff/layout.tsx` and `src/app/student/layout.tsx`.
5. View/Create/Edit open a right-hand drawer driven by `?drawer=`; keep filters and 1-indexed pagination intact.
6. The page, and every action behind it, checks session, role and ownership itself.
7. Run `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.
8. Tick the screen in the port checklist in the same PR. Do not delete the mockup folder; the owner does that after all 12 are ported.
