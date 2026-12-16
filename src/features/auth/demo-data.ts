/**
 * Demo accounts: shared by `prisma/seed.ts` (which creates them) and the login
 * page (which shows them when DEMO_MODE=true). They are fake, local-only
 * credentials. Never enable DEMO_MODE where real data lives.
 */
export const DEMO_PASSWORDS = {
  staff: "RegistryAdmin!2026",
  student: "StudentPortal!2026",
  pending: "PendingReview!2026",
} as const;

export const DEMO_ACCOUNTS = [
  {
    label: "Registry Staff (Admin)",
    identifier: "staff@registry.edu",
    password: DEMO_PASSWORDS.staff,
    badge: "Admin",
    tone: "indigo",
  },
  {
    label: "Student — Active & Paid",
    identifier: "SMS-2026-0001",
    password: DEMO_PASSWORDS.student,
    badge: "Enrolled",
    tone: "emerald",
  },
  {
    label: "Student — Overdue Fee Hold",
    identifier: "SMS-2026-0002",
    password: DEMO_PASSWORDS.student,
    badge: "Overdue",
    tone: "rose",
  },
  {
    label: "Student — Pending Approval",
    identifier: "unapproved@student.edu",
    password: DEMO_PASSWORDS.pending,
    badge: "Pending",
    tone: "amber",
  },
] as const;
