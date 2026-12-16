import * as React from "react";
import { cn } from "@/shared/lib/utils";

const field =
  "w-full rounded-md border border-hairline bg-surface px-3 text-sm text-foreground placeholder:text-faint transition-colors hover:border-hairline-strong focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-rose-border";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(field, "h-9", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(field, "min-h-20 py-2", className)} {...props} />;
}

export function Select({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <select className={cn(field, "h-9 appearance-none pr-8", className)} {...props}>
      {children}
    </select>
  );
}
