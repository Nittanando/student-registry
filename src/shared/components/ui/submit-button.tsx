"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { Button, type ButtonProps } from "@/shared/components/ui/button";

/** A submit button that disables itself while its parent form's action is running. */
export function SubmitButton({
  children,
  pendingText,
  ...props
}: Omit<ButtonProps, "type"> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}
