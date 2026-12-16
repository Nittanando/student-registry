"use client";

import Link from "next/link";
import { Search, ShieldAlert } from "lucide-react";
import { Input, Select } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";
import { CLASSIFICATIONS, CLASSIFICATION_LABEL } from "../domain";
import type { AssessmentOption } from "../queries";

/** GET form: filters live in the URL; selects and the toggle submit on change and return to page 1. */
export function MarksheetFilters({
  action,
  assessments,
  assessment_id,
  search,
  classification,
  is_published,
  fee_hold,
}: {
  action: string;
  assessments: AssessmentOption[];
  assessment_id: string;
  search?: string;
  classification?: string;
  is_published?: string;
  fee_hold: boolean;
}) {
  const submit = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => e.currentTarget.form?.requestSubmit();
  const active = Boolean(search || classification || is_published || fee_hold);
  return (
    <form action={action} method="get" role="search" aria-label="Marksheet filters" className="flex flex-wrap items-center gap-3">
      <Select name="assessment_id" aria-label="Select assessment" defaultValue={assessment_id} onChange={submit} className="w-64">
        {assessments.map((a) => (
          <option key={a.id} value={a.id}>
            {a.module.split(" - ")[0]} — {a.title}
          </option>
        ))}
      </Select>
      <label className="relative min-w-48 flex-1">
        <span className="sr-only">Search student name or ID</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <Input type="search" name="search" defaultValue={search} placeholder="Search student name or ID" className="pl-9" />
      </label>
      <Select name="classification" aria-label="Filter by classification" defaultValue={classification ?? ""} onChange={submit} className="w-44">
        <option value="">All classifications</option>
        {CLASSIFICATIONS.map((c) => (
          <option key={c} value={c}>
            {CLASSIFICATION_LABEL[c]}
          </option>
        ))}
      </Select>
      <Select name="is_published" aria-label="Filter by publication" defaultValue={is_published ?? ""} onChange={submit} className="w-36">
        <option value="">All</option>
        <option value="true">Published</option>
        <option value="false">Withheld</option>
      </Select>
      <label
        className={cn(
          "inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-[13px] transition-colors focus-within:ring-2 focus-within:ring-focus",
          fee_hold ? "border-rose-border bg-rose-bg text-rose-text" : "border-hairline text-muted hover:text-foreground",
        )}
      >
        <input type="checkbox" name="fee_hold" value="1" defaultChecked={fee_hold} onChange={submit} className="sr-only" />
        <ShieldAlert className="size-4" aria-hidden />
        Fee Hold Only
      </label>
      {active ? (
        <Link href={`${action}?assessment_id=${assessment_id}`} className="text-[13px] text-muted underline-offset-4 hover:text-foreground hover:underline">
          Reset filters
        </Link>
      ) : null}
      <noscript>
        <button type="submit">Apply</button>
      </noscript>
    </form>
  );
}
