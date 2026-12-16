# Student Management System — Registry Module

A focused web application designed to manage the core daily operations of a university Registry department. It streamlines student enrolment, programme-based fee tracking, assessment submissions, and marksheet publication with role-based access control for **Staff (Registry)** and **Students**.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Framework** | Next.js 16+ (App Router, Server Actions, Route Handlers) |
| **Language** | TypeScript |
| **Database** | PostgreSQL 18+ |
| **ORM** | Prisma ORM v7 (`@prisma/adapter-pg`) |
| **Authentication** | `bcryptjs` (password hashing) + `jose` (signed HTTP-only JWT cookies) |
| **Validation** | Zod |
| **Styling & UI** | Tailwind CSS v4, shadcn/ui |
| **Testing** | Vitest (Unit & Integration), Playwright (E2E) |
| **Runtime** | Node.js 22+ (tested on Node.js 26 LTS) |

---

## Core Modules & Features

### 1. Authentication & Registration Approval

* **Role-Based Access Control (RBAC):** Supports two roles—`STAFF` (Registry Administrator) and `STUDENT`.
* **Staff-Initiated Enrolment:** Registry staff can register students directly. Staff-created accounts are immediately `ACTIVE`, receive an auto-generated Student ID, and are assigned their programme fee upon creation.
  * Staff set the student's **initial password** in the Enrol drawer (same password policy as self-registration) and share it securely; password reset is out of scope. The whole enrolment (user, student, Student ID, fee account) is one transaction.
  * **Edit Record** changes name, date of birth and email only. **Programme and academic year are fixed after enrolment**, because they determine the Student ID and the fee.
  * Enrolment status is changed from the student's drawer (`ENROLLED`, `DEFERRED`, `WITHDRAWN`, `COMPLETED`).
  * The directory lists approved students only; pending and rejected applicants stay in the approval queue. **Fee Holds** counts accounts whose balance is above zero after the due date.
* **Student Self-Registration:** Prospective students can submit a registration request. Self-registered accounts are created in a `PENDING` state and cannot log in until reviewed and approved by Registry staff.
  * Student IDs and fee accounts are generated **only upon Staff approval**, preventing unverified signups from consuming sequential IDs or cluttering the fee ledger.
* **Rejection:** Staff can reject a pending registration from `/staff/approvals` with an optional `rejection_reason` (stored on `User`, **internal to Staff only**, never shown to the student). A `REJECTED` user can be re-approved from the Rejected tab.
  * Login verifies the password **first**, then checks `account_status`, so account state is never revealed to someone who does not know the password.
  * `REJECTED` logins, and re-registration attempts with a rejected email, both show: *"Your registration was not approved. Please contact the Registry Office."*
* **Sign-in identifier:** users sign in with their **email or Student ID** (`SMS-YYYY-NNNN`, case-insensitive). The login screen has no "Forgot password?" link, since password reset is out of scope.
* **Registration inputs:** password 10–72 bytes with at least one letter and one number (bcrypt cost 12); date of birth must make the applicant 14–100 years old. `academic_year` stores the **start year** (`2026` = "2026/2027"), which is also the year in the generated Student ID. Self-registration offers the current and next academic year (years begin in September).
* **Demo accounts:** `prisma/seed.ts` creates them (idempotent; refuses to run in production). The "Quick Demo Access" panel on `/login` only appears when `DEMO_MODE="true"`, so the publicly documented demo passwords are never sent to the browser otherwise.
* **Out of scope for V1:** password reset.
* **Approval:** approving runs in **one database transaction**: the status flips to `ACTIVE` (a conditional update, so two staff approving the same applicant at once yields exactly one winner), the Student ID is taken from the atomic per-year counter (unique and contiguous; a rollback also rolls the counter back), and the programme fee account is created. The review drawer previews the next ID (`SMS-YYYY-NNNN`) and the fee without reserving anything.
* **Fee due date:** the spec does not define one, so a new fee account is due **30 days after approval/enrolment** (`FEE_DUE_DAYS` in `src/features/fees/domain.ts`).
* **Quick Demo Login:** The `/login` page includes a convenient demo account selector for testing Staff and Student scenarios (including active, overdue, withheld-result, and pending-approval states).

### 2. Student Enrolment

* Manage university student records: full name, email, date of birth, **Programme**, **Academic Year**, and enrolment status.
* **Auto-Generated Student IDs:** Collision-safe, sequential IDs formatted as `SMS-{YEAR}-{SEQ}` (e.g., `SMS-2026-0001`).
* **Enrolment Lifecycle:** Supports `ENROLLED`, `DEFERRED`, `WITHDRAWN`, and `COMPLETED` statuses.
* **Search & Filtering:** Server-side paginated directory filterable by name, email, Student ID, programme, academic year, and enrolment status.

### 3. Fees & Payments

* **Programme-Based Fees:** Automatically assigns tuition fees based on the student's enrolled `Programme`.
* **Payment Ledger:** Record payment transactions with amount, payment date, and unique reference number.
* **Real-Time Balances:** Dynamically calculates total billed, total paid, and outstanding balance. **Only payments with `is_active = true` are counted** for balances, overpayment checks and overdue flags.
* **Append-Only Ledger:** Payments cannot be edited or hard-deleted in the UI. Corrections use a staff-only **Void Payment** action in the payment drawer that requires a reason and sets `is_active = false`, `void_reason`, `voided_at` and `updated_by`. `reference_number` stays unique even for voided payments, so a reference can never be reused. Voiding can flip an account back to overdue.
* **Programmes:** Seed-only via `prisma/seed.ts`; there is no programme CRUD UI.
* **Recording a payment:** amount (positive, at most 2 decimals), payment date (not in the future) and a unique reference. The fee account row is locked while the balance is checked, so simultaneous payments can never overpay. The mockup's free-text *Notes* field is not implemented: the spec's `Payment` model has no such column.
* **Ledger filters:** one status select (`All`, `Overdue only`, `Unpaid`, `Partial`, `Paid`). `Overdue only` is sent as `payment_status=OVERDUE` and is equivalent to `overdue_only=true`. Money is calculated in integer pence, so totals never drift.
* **Registry dashboard (`/staff`):** four KPIs (Total Enrolled, Pending Approvals, Overdue Fee Balance, Active Assessments), a priority triage of overdue accounts (oldest due date first, then largest balance; top 5), the oldest pending self-registrations (top 5) and recent/upcoming assessments. *Active assessment* = active with a deadline that has not passed. An assessment's *expected* submissions = approved students currently `ENROLLED` on its programme; a row shows `N Late` when any active submission is late, otherwise `On track`. Every action deep-links into the matching drawer.
* **Overdue Flagging:** Highlights accounts on the Registry dashboard when `outstanding_balance > 0` and the fee `due_date` has passed.

### 4. Assessment Submission

* **Assessment Management:** Staff create assessments with a title, **Module** (e.g., `CS101 - Database Systems`), associated **Programme**, and submission deadline.
* **File Uploads:** Students upload work in `PDF` or `DOCX` format directly against open assessments for their programme.
* **Resubmission & Late Policy:**
  * Enforces one active submission per student per assessment.
  * Allows resubmission (replacing the previous file) at any time before the deadline.
  * Accepts late submissions after the deadline with a prominent visual **Late** flag for staff review.
  * `is_late` is **frozen at submission time** and is never recomputed if the deadline is edited later.
* **Create & Edit:** Staff create and edit assessments in a drawer. `programme_id` cannot be changed once any submission exists.
  * **Replacement rule:** a student may replace their file any time before the deadline. After the deadline a *first* (late) submission is still accepted, but an existing submission is final, so a late re-upload can never turn an on-time submission into a late one. Replacing locks the submission row, so overlapping replacements never orphan a file, and the replaced file is deleted from disk.
  * **Deadlines are UTC** (the drawer's date-time input is read as UTC). A submission exactly at the deadline is on time.
  * **Concurrency:** editing an assessment locks its row and submitting takes a shared lock on it, so a programme change can never slip in beside a new submission, and a deadline edit is always seen by the submit that follows it.
  * **Inspector URL params:** `filter` (`all|ontime|late|missing`), `sq` (student search) and `spage`. `sq` is used because `search` already filters the assessments table. The spec's `is_late=true|false` is accepted as an alias for `filter=late|ontime`.
  * **Staff inspector:** the submissions drawer filters All / On Time / Late Only / Missing. *Missing* = students currently `ENROLLED` on the programme with no active submission. Late rows show how late (`LATE · 9h 16m`).

### 5. Marksheet & Results

* **Numeric Grading:** Staff enter numeric grades (`0–100`) per student per assessment.
* **Automated Classification:**
  * **Distinction:** `70–100`
  * **Merit:** `60–69`
  * **Pass:** `40–59`
  * **Fail:** `0–39`
* **Publish / Withhold Controls:** Staff can publish or withhold results per student (with an optional `withhold_reason`, such as an overdue fee hold).
* **Controlled Visibility:** Students can only view grades and classifications once their results have been explicitly published.
* **Upsert & Edit:** Grades are upserted on `[student_ref_id, assessment_id]`. Staff can edit score, publish/withhold status and `withhold_reason`, **including after publication**; `updated_by` records who changed it.

* **Implementation notes (marksheet screen):**
  * Classification is always derived on the server from the score; any client value is ignored. Scores must be whole numbers `0–100`.
  * **Fee hold** = outstanding balance above zero after the due date (active payments only). Publishing for such a student needs an explicit confirmation tick; withholding never does. A published result clears its `withhold_reason`.
  * **Bulk Publish Eligible** publishes only graded, withheld results that have **no withhold reason** (a reason means staff withheld it on purpose) for students **without a fee hold** who are still on the marksheet. The button count uses the same rule. It is safe to repeat.
  * The marksheet lists students of the assessment's programme who are `ENROLLED`/`COMPLETED`, plus anyone (e.g. deferred or withdrawn) who already submitted or was graded, so existing work never disappears.
  * URL params: `assessment_id`, `programme_id`, `classification`, `is_published=true|false`, `search`, `fee_hold=1`, `page`, `limit`, `drawer=grade&id=<student>`.


### Student portal (implementation notes)

* **Ownership comes from the session, never from the URL.** Every student query takes the signed-in student's primary key; there is no `student_id` parameter anywhere, and tampered params are ignored.
* **Fees:** students see only **active** payments ("Verified"). Voided payments and their staff-only reasons are never sent to the student. The mockup's term filter is replaced by a reference-number search (the data model has no terms).
* **Marksheet:** only `is_published` grades are selected; a withheld grade's score, title and reason are never read. The student only sees how many results are withheld. The mockup's academic-year filter is omitted (assessments have no academic year). The date column is labelled "Last Updated" because `Grade` has no `published_at`.
* **Upload (`/student/assessments?drawer=submit&id=<assessment>`):** the student is always the signed-in one; the only identifier taken from the form is the assessment, which the service checks belongs to the student's programme. `File.size` is checked before the file is read, then the real bytes are validated (PDF / DOCX). Replace until the deadline; a first submission after the deadline is accepted and marked late; an existing submission is final after the deadline.
* **Body size limit:** Server Actions default to a 1 MB request body, so `next.config.ts` sets `experimental.serverActions.bodySizeLimit` to `MAX_FILE_SIZE_MB + 1` MB (default 11 MB; the extra MB covers multipart overhead). **Trade-off:** the limit is global, so it also applies to the anonymous `loginAction` and `registerAction`: anyone can make the server parse a request body up to that size before the rate limiter runs. The alternative is a Route Handler for uploads under `src/app/api/` with its own size check, keeping Server Actions at 1 MB; this implementation chose the simpler global limit and flags the choice for the owner.
* **Seed:** adds 9 demo assessments, 6 real sample PDFs written to `UPLOAD_DIR`, and 6 grades (David: three published, one withheld; Priya: two withheld for the fee hold). Re-running the seed creates nothing twice.
* **Overview:** "Action Required" lists open assessments of the student's own programme that they have not yet submitted for.

---

## Domain Rules & Edge-Case Handling

* **Atomic ID Generation:** Uses a database-backed counter per academic year (`student_id_counters`) rather than `COUNT(*) + 1`, preventing duplicate IDs during concurrent enrolments or after record deletions.
* **Overdue Definition:** An account is flagged as overdue only when `outstanding_balance > 0` **and** `current_date > due_date`.
* **Payment Integrity:** Rejects negative or zero-value payments, duplicate transaction reference numbers, and overpayments exceeding the remaining balance.
* **Enrolment Status Guards:** Blocks new assessment submissions for students whose status is `WITHDRAWN` or `DEFERRED` (while allowing read-only access to past records).
* **API-Level Result Privacy:** Withheld results are filtered out at the database/query layer for Student requests so unpublished grades are never exposed in network payloads.
* **Fee-Hold Warning:** Alerts Registry staff when attempting to publish results for a student with an overdue fee balance.
* **Student Reference Convention:** `Student.student_id` is the human-facing SMS ID and is `NULL` until approval. All relations to a student (`FeeAccount`, `Submission`, `Grade`) use `student_ref_id`, which references the primary key `Student.id`.
* **Score Range:** `Grade.score` is an integer 0–100, enforced by Zod, the domain layer and a SQL `CHECK` constraint added to the first migration (Prisma cannot express it).

---

## UI Conventions

* **Design tokens:** `sms_registry_design_system.md` (dark obsidian: `#09090B` canvas, `#111114` surfaces, `#141418` drawers, 1px `rgba(255,255,255,0.08)` borders, `#6366F1` accent, Inter + JetBrains Mono with `tabular-nums`) is mapped to Tailwind CSS v4 tokens. Primitives are rebuilt with shadcn/ui in `src/shared/components/ui/`.
* **Shared shells:** `src/app/staff/layout.tsx` and `src/app/student/layout.tsx` use real Next.js routes for all navigation (no `.html` or `#anchor` placeholders).
* **Drawers, not inline editing:** View, Create and Edit workflows on every table open a right-hand drawer or split-pane. Tables are never edited inline. Drawer state lives in the URL (`?drawer=view|create|edit&id=…`) so filters and 1-indexed pagination stay intact and the drawer is deep-linkable and back-button safe. `/login` and `/register` remain full pages.
* **Mockups:** `stitch_sms_registry_portal_ui/` is a visual reference only. It lives outside `src/`, is git-ignored, and is deleted (with explicit confirmation) once all 12 screens are ported.

### Mockup Port Checklist

| # | Mockup screen | Target route | Status |
| :-- | :--- | :--- | :--- |
| 1 | `sms_registry_login` | `/login` | ☑ |
| 2 | `sms_registry_register` | `/register` | ☑ |
| 3 | `sms_registry_staff_command_dashboard` | `/staff` | ☑ |
| 4 | `sms_registry_pending_approvals` | `/staff/approvals` | ☑ |
| 5 | `sms_registry_student_directory` | `/staff/students` | ☑ |
| 6 | `sms_registry_fees_payments` | `/staff/fees` | ☑ |
| 7 | `sms_registry_assessments_submissions` | `/staff/assessments` | ☑ |
| 8 | `sms_registry_marksheet_grades` | `/staff/marksheet` | ☑ |
| 9 | `sms_student_portal_overview` | `/student` | ☑ |
| 10 | `sms_student_portal_fees_payments` | `/student/fees` | ☑ |
| 11 | `sms_student_portal_assessments` | `/student/assessments` | ☑ |
| 12 | `sms_student_portal_my_marksheet` | `/student/marksheet` | ☑ |

---

## Pagination & List Filtering Standards

All tabular views and list endpoints use URL-synced, server-side pagination and typed filter parameters validated via Zod.

### Pagination Contract (1-Indexed)

Every list response follows a standardized envelope with 1-indexed `page` numbering:

```json
{
  "data": [],
  "meta": {
    "total_count": 1000,
    "page": 1,
    "limit": 10,
    "count": 10
  }
}
```

* `total_count` — Total number of records matching the active filters.
* `page` — Current 1-indexed page number (`page >= 1`, defaults to `1`).
* `limit` — Maximum records per page (`1 <= limit <= 100`, defaults to `10`).
* `count` — Actual number of records returned in the current `data` slice.
* **Prisma Mapping:** Calculated on the server via `skip: (page - 1) * limit` and `take: limit`.

### Required & Domain Filter Parameters

All list queries accept base parameters (`page`, `limit`, `search`, `sort_by`, `sort_order`) alongside module-specific filters:

| Module / Table | Filter Parameters |
| :--- | :--- |
| **Students** | `search` (name, email, `student_id`), `programme_id`, `academic_year`, `enrolment_status`, `is_active` |
| **Pending Approvals** | `search` (name, email), `account_status` (`PENDING`, `REJECTED`), `programme_id` |
| **Fees & Payments** | `search` (student name, `student_id`), `programme_id`, `overdue_only` (boolean), `payment_status` (`PAID`, `PARTIAL`, `UNPAID`) |
| **Assessments** | `search` (title, module), `programme_id`, `status` (`OPEN`, `PAST_DEADLINE`) |
| **Submissions** | `assessment_id`, `programme_id`, `is_late` (boolean), `search` (student name, `student_id`) |
| **Marksheet / Grades** | `assessment_id`, `programme_id`, `classification` (`DISTINCTION`, `MERIT`, `PASS`, `FAIL`), `is_published` (boolean), `search` |

---

## Architecture

The project uses a **feature-based architecture** with a thin Next.js App Router layer (`src/app/`) and cohesive domain verticals (`src/features/`).

```text
├── prisma/
│   ├── schema.prisma                # Relational models, enums, indexes, and audit columns
│   ├── migrations/                  # Version-controlled SQL migrations
│   └── seed.ts                      # Demo data seeder
├── src/
│   ├── app/                         # Thin routing layer (layouts, pages, API routes)
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   └── register/page.tsx
│   │   ├── api/
│   │   │   └── submissions/
│   │   │       └── [id]/download/route.ts   # Authenticated file download handler
│   │   ├── staff/                   # Staff portal routes
│   │   │   ├── layout.tsx           # Shell only (sidebar/header); NOT an auth boundary
│   │   │   ├── page.tsx             # Registry dashboard
│   │   │   ├── approvals/page.tsx   # Pending self-registration queue
│   │   │   ├── students/page.tsx
│   │   │   ├── fees/page.tsx
│   │   │   ├── assessments/page.tsx
│   │   │   └── marksheet/page.tsx
│   │   ├── student/                 # Student portal routes
│   │   │   ├── layout.tsx           # Shell only; NOT an auth boundary
│   │   │   ├── page.tsx             # Overview
│   │   │   ├── fees/page.tsx        # Fees & Payments
│   │   │   ├── assessments/page.tsx # Assessments & Submissions
│   │   │   └── marksheet/page.tsx   # Official Marksheet
│   │   └── layout.tsx
│   ├── features/                    # Self-contained domain verticals
│   │   ├── auth/                    # Login, self-registration, approval queue, sessions
│   │   ├── enrolment/               # Student CRUD, ID generation, search/filter
│   │   ├── fees/                    # Programme fees, payment ledger, overdue logic
│   │   ├── assessments/             # Assessment CRUD, file uploads, late flagging
│   │   └── marksheet/               # Grading, classification, publish/withhold
│   └── shared/                      # Cross-cutting UI & utilities
│       ├── components/
│       │   ├── ui/                  # shadcn/ui primitives
│       │   └── PaginationControls.tsx
│       └── lib/
│           ├── prisma.ts            # Prisma v7 client singleton
│           ├── session.ts           # JWT session & RBAC helpers
│           ├── rate-limit.ts        # Postgres-backed limiter (atomic $queryRaw)
│           ├── pagination.ts        # Zod pagination parser & meta builder
│           └── utils.ts             # cn(), date/currency formatters
├── tests/
│   └── e2e/                         # Playwright end-to-end specs
├── .env.example                     # Environment variable template
└── next.config.ts                   # Security headers & Next.js config
```

### Feature Folder Convention

Each vertical inside `src/features/<feature>/` follows a consistent internal layout:

* `actions.ts` — Next.js Server Actions (auth-checked, Zod-validated mutations).
* `queries.ts` — Paginated, filtered Prisma read queries (scoped to `is_active: true`).
* `domain.ts` — Pure, framework-free TypeScript business logic.
* `schema.ts` — Zod validation schemas using `snake_case` keys.
* `service.ts` — (when a mutation needs it) database logic kept free of Next.js APIs so it can be integration-tested; `actions.ts` stays a thin wrapper (cookies, headers, redirects).
* `domain.test.ts` — Colocated Vitest unit tests.
* `components/` — Feature-specific React components.

---

## Database Schema & Indexing Strategy

* **1:1 `snake_case` Naming:** All database columns, Prisma fields, Zod schemas, and API/Server Action payloads use `snake_case` consistently (e.g., `student_id`, `due_date`, `is_published`). Table names use plural `snake_case` via `@@map(...)`.

* **Explicit Relational Modeling:** Core entities (`Programme`, `Student`, `FeeAccount`, `Payment`, `Assessment`, `Submission`, `Grade`) are modeled as dedicated, strongly typed tables with PostgreSQL foreign keys and Prisma enums (`UserRole`, `AccountStatus`, `EnrolmentStatus`, `GradeClassification`).

* **Shared Audit Columns:** Every model includes standardized top-level lifecycle and audit fields:

  ```prisma
  is_active   Boolean   @default(true)
  created_at  DateTime  @default(now())
  created_by  String?
  updated_at  DateTime  @updatedAt
  updated_by  String?
  ```

  * `created_by` and `updated_by` store the acting `user_id` (nullable for self-registrations and seed/system operations).
  * `is_active` supports soft-deletes/archiving without breaking financial or academic audit trails.
  * Account approval state is tracked explicitly on `User` via `account_status` (`PENDING`, `ACTIVE`, `REJECTED`).

### Database Indexing Plan

To ensure low-latency filtering, sorting, and pagination across growing datasets, explicit PostgreSQL indexes (`@@index`) are defined in `prisma/schema.prisma`:

* **Foreign Keys:** Indexed on all relation columns (`user_id`, `programme_id`, `student_id`, `fee_account_id`, `assessment_id`) since PostgreSQL does not auto-create indexes on foreign keys.
* **Status & Lifecycle Flags:** Indexed on frequently filtered fields (`account_status`, `enrolment_status`, `is_active`, `is_late`, `is_published`, `due_date`).
* **Composite Indexes for Primary Queries:**
  * `users`: `@@index([role, account_status, is_active])`
  * `students`: `@@index([programme_id, enrolment_status, is_active])` and `@@index([academic_year, is_active])`
  * `fee_accounts`: `@@index([due_date, is_active])`
  * `assessments`: `@@index([programme_id, deadline, is_active])`
  * `submissions`: `@@index([assessment_id, is_late, is_active])`
  * `grades`: `@@index([assessment_id, is_published, classification, is_active])`

### Core Models Overview

Money fields are `Decimal(10,2)`. Primary keys are UUID strings.

* `User` — `email`, `password_hash`, `role` (`STAFF` | `STUDENT`), `account_status` (`PENDING` | `ACTIVE` | `REJECTED`), `rejection_reason` (nullable, Staff-internal), and 1-to-1 link to `Student`.
* `Programme` — `code`, `name`, `tuition_fee` (seed-only).
* `Student` — `student_id` (SMS ID, unique, nullable until approved), `user_id`, `full_name`, `date_of_birth`, `academic_year`, `enrolment_status`, `programme_id`.
* `StudentIdCounter` — `academic_year` (unique), `last_sequence`.
* `FeeAccount` — `student_ref_id` (unique), `total_amount`, `due_date`.
* `Payment` — `fee_account_id`, `amount`, `payment_date`, `reference_number` (unique, also when voided), `void_reason`, `voided_at`.
* `Assessment` — `programme_id`, `title`, `module`, `deadline`.
* `Submission` — `student_ref_id`, `assessment_id`, `file_name`, `stored_path`, `submitted_at`, `is_late` (unique on `[student_ref_id, assessment_id]`).
* `Grade` — `student_ref_id`, `assessment_id`, `score`, `classification`, `is_published`, `withhold_reason` (unique on `[student_ref_id, assessment_id]`).
* `RateLimit` (`rate_limits`) — `key` (PK), `attempts`, `window_start`. **Exempt from the shared audit columns** (ephemeral counters).

---

## Security Measures

### Frontend & HTTP Headers

* **Content-Security-Policy (CSP):** Configured in `next.config.ts` / Middleware to restrict scripts, styles, and frames (`frame-ancestors 'none'`).
* **Hardened Headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security` (in production).
* **XSS Protection:** Relies on React's default escaping; `dangerouslySetInnerHTML` is never used on user-supplied data.

### Authentication, Authorization & API

* **Session Cookies:** Signed with `jose` using a 32+ byte `SESSION_SECRET` and set with `HttpOnly`, `SameSite=Lax`, `Path=/`, and `Secure` (in production).
* **Password Security:** Hashed with `bcryptjs` (cost factor `10–12`); `password_hash` is excluded from all standard queries.
* **Defense-in-Depth RBAC (Anti-IDOR):** Every Server Action and Route Handler independently verifies the session, user role, and resource ownership (not just route middleware). `staff/layout.tsx` and `student/layout.tsx` render the shell only; layouts do not re-render on client navigation, so every page, action and route handler carries its own guard.
* **Server-Side Validation:** All inputs, filter parameters, and pagination bounds are validated with Zod on the server.
* **Rate Limiting:** Applied to `/login` and `/register`: max **10 attempts per 15 minutes**, tracked separately per IP and per email.
  * Backed by the Postgres `rate_limits` table so it is correct across multiple instances. Counters are updated with a single atomic `INSERT ... ON CONFLICT DO UPDATE` through tagged `$queryRaw` (never `$queryRawUnsafe`); Prisma `upsert` is not used because it is not atomic enough.
  * Keys are namespaced: `login:ip:<ip>`, `login:email:<email>`, `register:ip:<ip>`, `register:email:<email>`. Expired windows are deleted opportunistically on each check.
  * The client IP comes from `x-forwarded-for`, which can be spoofed unless a trusted proxy sets it. Deploy behind a proxy that overwrites the header. A per-email limit can lock a victim out, so the email lockout stays short.
  * A test-only reset hook clears `rate_limits` between Playwright runs so seeded demo logins are never blocked.

### File Upload Security

* **Magic-Byte Inspection:** Validates actual file headers (`%PDF-` for PDF, `PK\x03\x04` for DOCX) on the server rather than trusting file extensions or client MIME types. A DOCX must also contain `[Content_Types].xml` and a `word/` entry, so a plain ZIP, XLSX or PPTX renamed to `.docx` is rejected, and the extension must agree with the detected content. Client file names are sanitised and only used for display and `Content-Disposition`.
* **Size Enforcement:** Enforces `MAX_FILE_SIZE_MB` before persisting files.
* **Non-Public Storage:** Uploaded files are stored outside `public/` (e.g., `./uploads/`) with randomized UUID filenames to prevent path traversal and direct URL guessing.
* **Authenticated Downloads:** Files are served exclusively through `/api/submissions/[id]/download` after verifying the requester is `STAFF` or the owning `STUDENT`, with `Content-Disposition: attachment`.

### Database & Environment

* **SQL Injection Protection:** Parameterized Prisma queries throughout (no `$queryRawUnsafe`).
* **Secrets Hygiene:** Credentials are never committed; `.env.example` provides safe templates only, and server secrets are never prefixed with `NEXT_PUBLIC_`.
* **Safe Error Handling:** Internal database/server errors are logged server-side while returning sanitized error messages to the client.

---

## Getting Started

### Prerequisites

* **Node.js** `22+` (tested on `v26 LTS`)
* **PostgreSQL** `18+` (local installation or Docker)

### 1. Clone & Install

```bash
git clone <repository-url>
cd <project-directory>
npm install
```

### 2. Environment Variables

Copy the example environment file and configure your local values:

```bash
cp .env.example .env
```

**`.env.example`**

```env
# PostgreSQL connection string
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/sms_registry?schema=public"

# Session signing secret (minimum 32 random characters)
SESSION_SECRET="replace-with-a-secure-32-character-random-secret"

# File upload configuration
UPLOAD_DIR="./uploads"
MAX_FILE_SIZE_MB="10"
```

### 3. Database Setup & Seed

Run migrations and seed demo data (programmes, staff & student accounts, pending registrations, payments, overdue accounts, assessments, late submissions, and published/withheld grades):

```bash
npx prisma migrate dev
npx prisma db seed
```

### 4. Run the Development Server

```bash
npm run dev
```

Open <http://localhost:3000> in your browser.

---

## Testing

### Unit & Integration Tests (Vitest)

Tests pure domain rules in `src/features/*/domain.test.ts` and server-level constraints:

* Grading classification boundaries (`0`, `39`, `40`, `59`, `60`, `69`, `70`, `100`) and invalid ranges.
* Real-time fee balances, `is_overdue` logic, and payment guards.
* Student ID formatting (`SMS-{YEAR}-{SEQ}`).
* 1-indexed pagination offset/meta calculations and filter parameter validation.
* Late-submission detection and magic-byte file validation.
* API-level enforcement of withheld results and RBAC boundaries.
* Payment voiding (balances, overpayment and overdue use active payments only), frozen `is_late`, rejected-login messaging, and the Postgres rate limiter (including its test reset hook).

```bash
npm run test
```

### End-to-End Tests (Playwright)

Verifies critical full-stack workflows across Staff and Student sessions:

1. **Auth & Approval Flow:** Student self-registers → blocked from login while `PENDING` → Staff approves → Student ID & fee assigned → Student logs in successfully.
2. **Enrolment & Fees Flow:** Staff enrols a student → records a partial payment → verifies updated balance and overdue flag.
3. **Assessment Submission Flow:** Student uploads a `.pdf` → resubmits before deadline → verifies late flag on past-deadline submission.
4. **Withhold vs. Publish Flow:** Staff saves a withheld grade → Student cannot see it → Staff publishes → Student views grade and classification.

```bash
npm run test:e2e
```

### Static & Quality Checks

```bash
npx tsc --noEmit
npm run lint
npm run build
```