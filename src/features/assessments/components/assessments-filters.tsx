"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import type { ProgrammeOption } from "@/features/auth/queries";
import { Input, Select } from "@/shared/components/ui/input";

/** GET form: filters live in the URL; selects submit on change and return to page 1. */
export function AssessmentsFilters({
  action,
  search,
  programme_id,
  status,
  programmes,
}: {
  action: string;
  search?: string;
  programme_id?: string;
  status?: string;
  programmes: ProgrammeOption[];
}) {
  const submit = (e: React.ChangeEvent<HTMLSelectElement>) => e.currentTarget.form?.requestSubmit();
  const active = Boolean(search || programme_id || status);
  return (
    <form action={action} method="get" role="search" aria-label="Assessment filters" className="flex flex-wrap items-center gap-3">
      <label className="relative min-w-56 flex-1">
        <span className="sr-only">Search title or module code</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <Input type="search" name="search" defaultValue={search} placeholder="Search title or module code" className="pl-9" />
      </label>
      <Select name="programme_id" aria-label="Filter by programme" defaultValue={programme_id ?? ""} onChange={submit} className="w-48">
        <option value="">All programmes</option>
        {programmes.map((p) => (
          <option key={p.id} value={p.id}>
            {p.code}
          </option>
        ))}
      </Select>
      <Select name="status" aria-label="Filter by assessment status" defaultValue={status ?? ""} onChange={submit} className="w-40">
        <option value="">All</option>
        <option value="OPEN">Open</option>
        <option value="PAST_DEADLINE">Past deadline</option>
      </Select>
      {active ? (
        <Link href={action} className="text-[13px] text-muted underline-offset-4 hover:text-foreground hover:underline">
          Reset filters
        </Link>
      ) : null}
      <noscript>
        <button type="submit">Apply</button>
      </noscript>
    </form>
  );
}
