# SMS Registry

A Student Management System, Registry module. It covers the daily work of a university Registry office: enrolling students, tracking programme fees and payments, collecting assessment submissions, and grading and publishing results. Registry **staff** and **students** each get their own portal with role-based access.

The full specification is in [`project-documentation.md`](./project-documentation.md). If this README and the spec disagree, the spec wins.

## Features

**Staff (Registry) portal**
- **Dashboard** with headline counts: students, pending approvals, fee holds, upcoming deadlines.
- **Approvals:** review self-registrations, then approve or reject them. Approval issues the Student ID and creates the fee account in one transaction.
- **Students:** searchable, paginated directory. Enrol, edit and change enrolment status (`ENROLLED`, `DEFERRED`, `WITHDRAWN`, `COMPLETED`).
- **Fees:** per-student balances and an append-only payment ledger. Corrections are made by voiding a payment with a reason, never by editing or deleting it.
- **Assessments:** create assessments per programme, view submissions and download files.
- **Marksheet:** grade students, then publish or withhold each result. Bulk-publish eligible results.

**Student portal**
- **Overview**, **Fees**, **Assessments** (upload and resubmit before the deadline) and **Marksheet**.
- Students see only their own data. Withheld results are hidden from them.

**Rules worth knowing**
- Student IDs look like `SMS-2026-0001` and are issued only on approval or staff enrolment.
- Classification is derived on the server: Distinction ≥ 70, Merit 60–69, Pass 40–59, Fail ≤ 39.
- A student is on **fee hold** when they have an overdue balance. Publishing a result for them needs an explicit confirmation.
- A first submission after the deadline is accepted and flagged late. An existing submission is final once the deadline passes.
- Money is stored in integer pence. Only active (non-voided) payments count towards balances.

## Tech stack

| Layer | Technology |
| :--- | :--- |
| Framework | Next.js 16 (App Router, Server Actions, Route Handlers), React 19 |
| Language | TypeScript |
| Database | PostgreSQL 18 |
| ORM | Prisma 7 with `@prisma/adapter-pg` |
| Auth | `bcryptjs` password hashing, `jose` signed HTTP-only JWT cookies |
| Validation | Zod 4 |
| Styling | Tailwind CSS v4, Radix primitives |
| Testing | Vitest (unit and integration), Playwright (end to end) |

## Prerequisites

- **Node.js 22 or newer**
- **PostgreSQL 18** running locally or in Docker
- **npm**

## Setup

### 1. Clone and install

```bash
git clone https://github.com/Nittanando/student-registry.git
cd student-registry
git switch dev        # active development branch
npm install           # also runs `prisma generate`
```

### 2. Start PostgreSQL

Use any Postgres 18 instance. For example, with Docker:

```bash
docker run -d --name sms_registry_pg \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=sms_registry \
  -p 5432:5432 \
  postgres:18-alpine
```

If port 5432 is taken, map another one (for example `-p 5434:5432`) and use that port in `DATABASE_URL`.

### 3. Configure the environment

```bash
cp .env.example .env
```

Then edit `.env`:

| Variable | Purpose |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string, for example `postgresql://postgres:postgres@localhost:5432/sms_registry?schema=public` |
| `SESSION_SECRET` | Key that signs session cookies. Use at least 32 random characters, for example the output of `openssl rand -base64 48`. |
| `UPLOAD_DIR` | Where uploaded submissions are stored, outside `public/`. Default `./uploads`. |
| `MAX_FILE_SIZE_MB` | Maximum upload size in MB. Default `10`. |
| `DEMO_MODE` | Optional. Set to `"true"` to show the Quick Demo Access panel on the login page. **Local use only.** |

`.env` is git-ignored. Never commit it.

### 4. Create the schema and seed demo data

```bash
npm run db:migrate
npm run db:seed
```

The seed is idempotent, so you can run it again safely. It refuses to run when `NODE_ENV=production`. It creates:

- 4 programmes
- 1 staff account, 2 active students, 1 pending and 1 rejected registration
- 9 assessments with sample submissions, grades and fees (some overdue or withheld), including 6 real PDFs written to `UPLOAD_DIR`

### 5. Run the app

```bash
npm run dev
```

Open <http://localhost:3000>. Restart the dev server after changing `.env`.

### Demo accounts

These come from the seed and are for local development only.

| Role | Sign in with | Password |
| :--- | :--- | :--- |
| Staff | `staff@registry.edu` | `RegistryAdmin!2026` |
| Student (David, BSc Computer Science) | `SMS-2026-0001` or `david.chen@student.edu` | `StudentPortal!2026` |
| Student (Priya, BSc Software Engineering, fee hold) | `SMS-2026-0002` or `priya.nair@student.edu` | `StudentPortal!2026` |
| Pending registration | `unapproved@student.edu` | `PendingReview!2026` |
| Rejected registration | `rejected@student.edu` | `PendingReview!2026` |

Pending and rejected accounts cannot sign in. That is the intended behaviour.

## Scripts

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Start the dev server on port 3000 |
| `npm run build` / `npm start` | Production build and server |
| `npm run db:migrate` | Apply migrations to the dev database (`prisma migrate dev`) |
| `npm run db:seed` | Seed demo data |
| `npm run typecheck` | `next typegen` then `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit and integration tests |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run verify` | Everything CI runs: `prisma validate`, typecheck, lint, tests, build |

## Testing

```bash
npm test            # unit and integration
npm run test:e2e    # Playwright, starts its own dev server on port 3101
npx playwright install chromium   # first time only
```

> **Tests use the database in `DATABASE_URL`.** Integration tests create and clean up rows, and the e2e suite runs the seed first. Point `DATABASE_URL` at a throwaway database (for example `sms_registry_test`) rather than one holding data you care about. Create it, run `npm run db:migrate` against it, then run the tests.

Run `npm run verify` before opening a pull request. The `pre-push` hook runs it automatically.

## Project structure

```text
prisma/                    schema, migrations, seed
src/
  app/                     thin routing layer: pages, layouts, route handlers
    (auth)/                login, register
    staff/                 staff portal routes
    student/               student portal routes
    api/                   authenticated file download
  features/                one folder per domain vertical
    auth/  enrolment/  fees/  assessments/  marksheet/  dashboard/
    student-portal/        student-side queries and actions
    staff-shell/  student-shell/
  shared/
    components/            shared UI
    lib/                   prisma client, session, rate limiter, pagination, money
tests/
  integration/             Vitest tests against a real database
  e2e/                     Playwright specs
```

Each feature folder follows the same layout: `actions.ts` (Server Actions), `queries.ts`, `domain.ts` (pure rules), `schema.ts` (Zod), `service.ts`, colocated `*.test.ts`, and `components/`.

## Security

- Every page, Server Action and route handler checks the session, role and ownership itself. Layouts are shells, not auth boundaries.
- Passwords are hashed with bcrypt. Sessions are signed, HTTP-only, `SameSite=Lax` cookies.
- Login and registration are rate limited, backed by Postgres.
- Uploads are checked by content (magic bytes), size-limited, stored outside `public/` under random names, and served only through an authenticated download route.
- All input is validated with Zod on the server. There is no raw string SQL.

**Upload size limit:** `next.config.ts` raises the Server Action body limit to `MAX_FILE_SIZE_MB + 1` MB so uploads work. The limit is global, so it also applies to the login and register actions. This is a known trade-off, described in the spec.

## Contributing

Work happens on feature branches that are merged into `dev` by pull request. `main` is restricted, and only the repository owner merges `dev` into `main`.

- Branch names: `claude/<task>` or `agy/<task>`, created from the latest `dev`.
- Run `npm run verify` before pushing.
- Changes under protected paths (`prisma/`, `src/shared/lib/`, `src/features/auth/`, `src/app/api/`, `next.config.ts`, `package.json`, `.github/`, and similar) need the owner's review. See [`.github/CODEOWNERS`](./.github/CODEOWNERS).
- Agent rules are in [`AGENTS.md`](./AGENTS.md). The owner's GitHub setup checklist is in [`docs/agent-setup.md`](./docs/agent-setup.md).

## Known limitations

- Password reset is out of scope for version 1.
- Programmes are seed-only. There is no programme management screen.
- GitHub Actions is currently blocked by an account billing issue, so `npm run verify` and the `pre-push` hook are the checks in use.
