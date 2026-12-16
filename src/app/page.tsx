// Placeholder. Replaced by role-based routing once auth lands:
// anonymous -> /login, STAFF -> /staff, STUDENT -> /student.
export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="rounded-md border border-hairline bg-card p-8 text-center">
        <h1 className="text-[22px] font-semibold leading-7 tracking-tight">
          SMS Registry
        </h1>
        <p className="mt-2 text-muted">Student Management System — Registry module</p>
      </div>
    </main>
  );
}
