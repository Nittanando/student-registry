import * as React from "react";
import { Label } from "@/shared/components/ui/label";

/** Label + control + inline error, wired together for screen readers. */
export function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-rose-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
