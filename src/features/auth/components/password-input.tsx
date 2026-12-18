"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";

export function PasswordInput({
  className,
  label = "password",
  ...props
}: React.ComponentProps<"input"> & { label?: string }) {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="relative flex items-center">
      <Input {...props} type={visible ? "text" : "password"} className={cn("pr-10", className)} />
      <button
        type="button"
        aria-label={`${visible ? "Hide" : "Show"} ${label}`}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
        className="absolute right-1.5 inline-flex size-7 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-foreground"
      >
        {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
