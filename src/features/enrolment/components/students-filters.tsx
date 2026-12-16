"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { Input, Select } from "@/shared/components/ui/input";
import { academicYearLabel } from "@/features/auth/domain";
import type { ProgrammeOption } from "@/features/auth/queries";
import { ENROLMENT_STATUSES } from "../schema";

const STATUS_LABEL: Record<(typeof ENROLMENT_STATUSES)[number], string> = {
  ENROLLED: "Enrolled",
  DEFERRED: "Deferred",
  WITHDRAWN: "Withdrawn",
  COMPLETED: "Completed",
};

/** GET form: filters live in the URL. Selects submit on change; any change returns to page 1. */
export function StudentsFilters({
  action,
  search,
  programme_id,
  academic_year,
  enrolment_status,
  programmes,
  years,
}: {
  action: string;
  search?: string;
  programme_id?: string;
  academic_year?: number;
  enrolment_status?: string;
  programmes: ProgrammeOption[];
  years: number[];
}) {
  const submit = (e: React.ChangeEvent<HTMLSelectElement>) => e.currentTarget.form?.requestSubmit();
  const active = Boolean(search || programme_id || academic_year || enrolment_status);
  return (
    <form action={action} method="get" role="search" aria-label="Student directory filters" className="flex flex-wrap items-center gap-3">
      <label className="relative min-w-56 flex-1">
        <span className="sr-only">Search name, email or Student ID</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <Input type="search" name="search" defaultValue={search} placeholder="Search name, email, or SMS-2026-..." className="pl-9" />
      </label>
      <Select name="programme_id" aria-label="Filter by programme" defaultValue={programme_id ?? ""} onChange={submit} className="w-40">
        <option value="">All programmes</option>
        {programmes.map((p) => (
          <option key={p.id} value={p.id}>
            {p.code}
          </option>
        ))}
      </Select>
      <Select name="academic_year" aria-label="Filter by academic year" defaultValue={academic_year ? String(academic_year) : ""} onChange={submit} className="w-36">
        <option value="">All years</option>
        {years.map((y) => (
          <option key={y} value={y}>
            {academicYearLabel(y)}
          </option>
        ))}
      </Select>
      <Select name="enrolment_status" aria-label="Filter by status" defaultValue={enrolment_status ?? ""} onChange={submit} className="w-36">
        <option value="">All statuses</option>
        {ENROLMENT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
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
