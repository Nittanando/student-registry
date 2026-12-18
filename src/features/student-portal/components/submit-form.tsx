"use client";

import * as React from "react";
import Link from "next/link";
import { CloudUpload, FileText } from "lucide-react";
import { Alert } from "@/shared/components/ui/alert";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";
import { submitWorkAction, type SubmitFormState } from "../actions";

const initial: SubmitFormState = {};
const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1);

export function SubmitForm({
  assessment_id,
  returnTo,
  cancelHref,
  maxBytes,
  isReplace,
  isLate,
}: {
  assessment_id: string;
  returnTo: string;
  cancelHref: string;
  maxBytes: number;
  isReplace: boolean;
  isLate: boolean;
}) {
  const [state, action, pending] = React.useActionState(submitWorkAction, initial);
  return (
    <form action={action} aria-label="Submit assessment work" className="flex flex-col gap-4">
      <input type="hidden" name="assessment_id" value={assessment_id} />
      <input type="hidden" name="return_to" value={returnTo} />
      {isLate ? (
        <Alert tone="warning">
          <span>The deadline has passed. Your work will be accepted but marked as late.</span>
        </Alert>
      ) : null}
      {/* Remounted after every refusal: React resets the real file input, so the chosen-file state must reset with it. */}
      <Fields key={state.attempt ?? "initial"} serverError={state.error} pending={pending} maxBytes={maxBytes} cancelHref={cancelHref} isReplace={isReplace} />
    </form>
  );
}

/**
 * Drag-and-drop zone: the real <input type=file> covers the zone, so clicking, keyboard use and
 * dropping all go through the browser's own file handling. The size/extension checks here are a
 * convenience only; the server re-validates everything from the file's real bytes.
 */
function Fields({
  serverError,
  pending,
  maxBytes,
  cancelHref,
  isReplace,
}: {
  serverError?: string;
  pending: boolean;
  maxBytes: number;
  cancelHref: string;
  isReplace: boolean;
}) {
  const [file, setFile] = React.useState<File | null>(null);
  const [local, setLocal] = React.useState<string | null>(null);

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setFile(f);
    if (!f) return setLocal(null);
    if (!/\.(pdf|docx)$/i.test(f.name)) setLocal("Only PDF and DOCX files are accepted.");
    else if (f.size === 0) setLocal("The file is empty.");
    else if (f.size > maxBytes) setLocal(`The file is too large. The limit is ${Math.floor(maxBytes / 1024 / 1024)} MB.`);
    else setLocal(null);
  };
  // The server's message stays until a new file is picked; after that only the browser's own check speaks.
  const error = file ? local : (serverError ?? null);

  return (
    <>
      <label
        className={cn(
          "relative flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed px-4 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-focus",
          error ? "border-rose-border bg-rose-bg/40" : "border-hairline bg-surface hover:border-accent",
        )}
      >
        <CloudUpload className="size-6 text-muted" aria-hidden />
        <span className="text-[13px] font-medium">Drag and drop your file here, or click to browse</span>
        <span className="text-xs text-muted">Accepted formats: .PDF or .DOCX only · Max size {Math.floor(maxBytes / 1024 / 1024)} MB</span>
        <input
          type="file"
          name="file"
          accept=".pdf,.docx"
          onChange={onPick}
          aria-label="Submission file"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "upload-error" : undefined}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>

      {file ? (
        <p className="flex items-center gap-2 text-[13px]" data-testid="chosen-file">
          <FileText className="size-4 shrink-0 text-muted" aria-hidden />
          <span className="truncate">{file.name}</span>
          <span className="num shrink-0 text-xs text-muted">({mb(file.size)} MB)</span>
        </p>
      ) : null}

      {error ? (
        <p id="upload-error" role="alert" className="text-xs text-rose-text">
          {error}
        </p>
      ) : null}

      <div className="flex gap-2">
        <Button asChild variant="secondary" className="flex-1">
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        <Button type="submit" className="flex-1" disabled={pending || !file || local !== null}>
          {pending ? "Uploading…" : isReplace ? "Replace Work" : "Submit Work"}
        </Button>
      </div>
    </>
  );
}
