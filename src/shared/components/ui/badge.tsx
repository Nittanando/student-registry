import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/lib/utils";

/**
 * Status pills. Tone mapping (design system):
 *  emerald: Enrolled / Paid / Published   amber: Pending / Deferred / Merit
 *  rose: Overdue / Late / Withheld / Fail  indigo: Distinction
 */
const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium leading-4",
  {
    variants: {
      tone: {
        neutral: "border-hairline bg-subtle text-muted",
        emerald: "border-emerald-border bg-emerald-bg text-emerald-text",
        amber: "border-amber-border bg-amber-bg text-amber-text",
        rose: "border-rose-border bg-rose-bg text-rose-text",
        indigo: "border-indigo-border bg-indigo-bg text-indigo-text",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export interface BadgeProps
  extends React.ComponentProps<"span">,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

export function Badge({ className, tone, dot, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot ? <span aria-hidden className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}
