"use client";

import * as React from "react";
import { Search } from "lucide-react";
import { Input, Select } from "@/shared/components/ui/input";
import type { ProgrammeOption } from "../queries";

/**
 * Search + programme filter. A plain GET form, so it works as a URL (no client state);
 * the select just submits itself on change. Submitting omits `page`, `drawer` and `id`,
 * so changing a filter always returns to page 1 with the drawer closed.
 */
export function ApprovalsFilters({
  action,
  account_status,
  search,
  programme_id,
  programmes,
}: {
  action: string;
  account_status: string;
  search?: string;
  programme_id?: string;
  programmes: ProgrammeOption[];
}) {
  return (
    <form action={action} method="get" role="search" aria-label="Approval queue filters" className="flex flex-1 flex-wrap items-center gap-3">
      <input type="hidden" name="account_status" value={account_status} />
      <label className="relative min-w-56 flex-1">
        <span className="sr-only">Search applicant name or email</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <Input type="search" name="search" defaultValue={search} placeholder="Search applicant name or email" className="pl-9" />
      </label>
      <Select
        name="programme_id"
        aria-label="Filter by programme"
        defaultValue={programme_id ?? ""}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="w-48"
      >
        <option value="">All programmes</option>
        {programmes.map((p) => (
          <option key={p.id} value={p.id}>
            {p.code}
          </option>
        ))}
      </Select>
      <noscript>
        <button type="submit">Apply</button>
      </noscript>
    </form>
  );
}
