import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/lib/utils";

const alertVariants = cva("flex gap-3 rounded-md border px-4 py-3 text-sm", {
  variants: {
    tone: {
      info: "border-indigo-border bg-indigo-bg text-indigo-text",
      success: "border-emerald-border bg-emerald-bg text-emerald-text",
      warning: "border-amber-border bg-amber-bg text-amber-text",
      danger: "border-rose-border bg-rose-bg text-rose-text",
    },
  },
  defaultVariants: { tone: "info" },
});

export interface AlertProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof alertVariants> {}

export function Alert({ className, tone, ...props }: AlertProps) {
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={cn(alertVariants({ tone }), className)}
      {...props}
    />
  );
}
