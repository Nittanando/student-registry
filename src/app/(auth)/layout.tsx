import { Grid2x2Plus } from "lucide-react";

/** Shell only: centred 420px column with the brand header. Not an auth boundary. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-x-hidden px-4 py-8">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(ellipse_at_top,rgb(99_102_241/0.14),transparent_65%)]"
      />
      <main className="relative z-10 flex w-full max-w-[420px] flex-col gap-6">
        <header className="flex flex-col items-center gap-3 text-center">
          <div className="flex size-10 items-center justify-center rounded-md border border-hairline bg-card text-accent">
            <Grid2x2Plus className="size-[22px]" aria-hidden />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-[22px] font-semibold leading-7 tracking-tight">SMS Registry</h1>
            <p className="text-[13px] text-muted">Academic Registry &amp; Student Portal</p>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
