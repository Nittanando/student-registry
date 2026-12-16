"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

/**
 * Right-hand inspector for View / Create / Edit workflows. Open state lives in the URL
 * (`?drawer=…&id=…`), so the table's filters and pagination are untouched and the panel is
 * deep-linkable and back-button safe. Close = navigate to `closeHref`.
 *
 * lg+: a 360px split pane beside the table. Below lg: a slide-over with a backdrop.
 */
export function Drawer({
  title,
  badge,
  closeHref,
  footer,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  closeHref: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const panel = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push(closeHref);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeHref, router]);

  return (
    <>
      <Link
        href={closeHref}
        aria-label="Close panel"
        tabIndex={-1}
        className="fixed inset-0 z-30 bg-black/60 lg:hidden"
      />
      <aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="false"
        aria-labelledby="drawer-title"
        className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[360px] lg:inset-y-auto lg:right-auto flex-col border-l border-hairline bg-elevated outline-none lg:sticky lg:top-[4.5rem] lg:z-auto lg:max-h-[calc(100vh-5.5rem)] lg:shrink-0 lg:rounded-md lg:border"
      >
        <header className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="flex flex-col items-start gap-2">
            <h2 id="drawer-title" className="text-[15px] font-medium leading-[22px] tracking-tight">
              {title}
            </h2>
            {badge}
          </div>
          <Link
            href={closeHref}
            aria-label="Close panel"
            className="inline-flex size-8 items-center justify-center rounded-sm text-muted transition-colors hover:bg-subtle hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </Link>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <footer className="border-t border-hairline px-5 py-4">{footer}</footer> : null}
      </aside>
    </>
  );
}
