import Link from "next/link";
import { Search } from "lucide-react";
import { Input, Select } from "@/shared/components/ui/input";

/** Plain GET form (works without JS): search plus optional select filters, always back to page 1. */
export function SearchForm({
  action,
  label,
  placeholder,
  search,
  selects = [],
}: {
  action: string;
  label: string;
  placeholder: string;
  search?: string;
  selects?: { name: string; label: string; value?: string; options: { value: string; label: string }[] }[];
}) {
  const active = Boolean(search || selects.some((s) => s.value));
  return (
    <form action={action} method="get" role="search" aria-label={label} className="flex flex-wrap items-center gap-3">
      <label className="relative min-w-48 flex-1">
        <span className="sr-only">{placeholder}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <Input type="search" name="search" defaultValue={search} placeholder={placeholder} className="pl-9" />
      </label>
      {selects.map((s) => (
        <Select key={s.name} name={s.name} aria-label={s.label} defaultValue={s.value ?? ""} className="w-44">
          {s.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ))}
      <button type="submit" className="h-9 rounded-md border border-hairline px-3 text-[13px] text-muted transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus">
        Apply
      </button>
      {active ? (
        <Link href={action} className="text-[13px] text-muted underline-offset-4 hover:text-foreground hover:underline">
          Reset filters
        </Link>
      ) : null}
    </form>
  );
}
