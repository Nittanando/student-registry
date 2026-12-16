"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { cn } from "@/shared/lib/utils";
import { saveGradeAction, type GradeFormState } from "../actions";
import { CLASSIFICATION_LABEL, CLASSIFICATION_RANGE, WITHHOLD_REASON_MAX, classify, parseScore, type Classification } from "../domain";

const initial: GradeFormState = {};
const TONE: Record<Classification, "indigo" | "emerald" | "amber" | "rose"> = { DISTINCTION: "indigo", MERIT: "emerald", PASS: "amber", FAIL: "rose" };

/** Remounts the fields from the echoed values after a server response, so local state matches what was saved/rejected. */
const formKey = (s: GradeFormState) => JSON.stringify(s.values ?? null);

export function GradeForm({
  assessment_id,
  student_ref_id,
  returnTo,
  nextId,
  feeHoldLabel,
  defaults,
  cancelHref,
}: {
  assessment_id: string;
  student_ref_id: string;
  returnTo: string;
  /** Next student in the list on screen, if any (for "Save & Next Student"). */
  nextId?: string;
  /** e.g. "£7,250.00" when the student has a fee hold. */
  feeHoldLabel?: string;
  defaults: { score: string; visibility: "published" | "withheld"; withhold_reason: string };
  cancelHref: string;
}) {
  const [state, action, pending] = React.useActionState(saveGradeAction, initial);
  const v = { ...defaults, ...(state.values ?? {}) };
  return (
    <form action={action} noValidate aria-label="Grade and result control" className="flex flex-col gap-4">
      <input type="hidden" name="assessment_id" value={assessment_id} />
      <input type="hidden" name="student_ref_id" value={student_ref_id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <input type="hidden" name="next_id" value={nextId ?? ""} />
      <GradeFields
        key={formKey(state)}
        defaults={{ score: v.score, visibility: v.visibility === "published" ? "published" : "withheld", withhold_reason: v.withhold_reason, confirm: state.values?.confirm_fee_hold === "on" }}
        feeHoldLabel={feeHoldLabel}
        fields={state.fields ?? {}}
      />
      {state.error ? (
        <Alert tone="danger">
          <span>{state.error}</span>
        </Alert>
      ) : null}
      <div className="flex flex-col gap-2">
        <div className="flex gap-2">
          <Button asChild variant="secondary" className="flex-1">
            <Link href={cancelHref}>Close</Link>
          </Button>
          <Button type="submit" name="intent" value="save" className="flex-1" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
        {nextId ? (
          <Button type="submit" name="intent" value="next" variant="secondary" disabled={pending}>
            Save &amp; Next Student →
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function GradeFields({
  defaults,
  feeHoldLabel,
  fields,
}: {
  defaults: { score: string; visibility: "published" | "withheld"; withhold_reason: string; confirm: boolean };
  feeHoldLabel?: string;
  fields: Record<string, string>;
}) {
  const [score, setScore] = React.useState(defaults.score);
  const [visibility, setVisibility] = React.useState(defaults.visibility);
  const parsed = parseScore(score);
  const cls = parsed.ok ? classify(parsed.score) : null;
  const publishing = visibility === "published";

  return (
    <>
      {feeHoldLabel ? (
        <div role="alert" className="flex gap-2.5 rounded-md border border-rose-border bg-rose-bg px-3.5 py-3 text-[13px] text-rose-text">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            <strong className="font-medium">Fee Hold Warning:</strong> student has an overdue balance of{" "}
            <span className="num">{feeHoldLabel}</span>. Publishing results is discouraged until cleared.
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="score" className="text-xs font-medium">
          Numeric Score (0–100)
        </label>
        <div className="flex items-center gap-3">
          <Input
            id="score"
            name="score"
            inputMode="numeric"
            autoComplete="off"
            value={score}
            onChange={(e) => setScore(e.target.value)}
            className="num w-28"
            aria-invalid={fields.score ? true : undefined}
            aria-describedby={fields.score ? "score-error" : undefined}
          />
          <span role="status" aria-live="polite" data-testid="live-classification">
            {cls ? (
              <Badge tone={TONE[cls]}>
                {CLASSIFICATION_LABEL[cls]} · {CLASSIFICATION_RANGE[cls]}
              </Badge>
            ) : (
              <span className="text-xs text-muted">Enter a score</span>
            )}
          </span>
        </div>
        {fields.score ? (
          <p id="score-error" className="text-xs text-rose-text">
            {fields.score}
          </p>
        ) : null}
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-xs font-medium">Result Visibility</legend>
        <div className="grid grid-cols-2 gap-1 rounded-md border border-hairline bg-surface p-1" role="radiogroup" aria-label="Result visibility">
          {(["withheld", "published"] as const).map((opt) => (
            <label
              key={opt}
              className={cn(
                "cursor-pointer rounded-sm px-3 py-1.5 text-center text-[13px] transition-colors focus-within:ring-2 focus-within:ring-focus",
                visibility === opt
                  ? opt === "published"
                    ? "bg-emerald-bg text-emerald-text"
                    : "bg-amber-bg text-amber-text"
                  : "text-muted hover:text-foreground",
              )}
            >
              <input type="radio" name="visibility" value={opt} checked={visibility === opt} onChange={() => setVisibility(opt)} className="sr-only" />
              {opt === "published" ? "Published" : "Withheld"}
            </label>
          ))}
        </div>
      </fieldset>

      {publishing ? (
        feeHoldLabel || fields.confirm_fee_hold ? (
          <label className="flex items-start gap-2 text-[13px]">
            <input type="checkbox" name="confirm_fee_hold" defaultChecked={defaults.confirm} className="mt-0.5 size-4 accent-[var(--color-accent)]" aria-describedby={fields.confirm_fee_hold ? "confirm-error" : undefined} />
            <span>I understand there is a fee hold and want to publish anyway.</span>
          </label>
        ) : null
      ) : (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="withhold_reason" className="text-xs font-medium">
            Withhold Reason <span className="font-normal text-muted">(optional)</span>
          </label>
          <Input id="withhold_reason" name="withhold_reason" maxLength={WITHHOLD_REASON_MAX} defaultValue={defaults.withhold_reason} placeholder="e.g. Withheld due to overdue tuition balance" />
          {fields.withhold_reason ? <p className="text-xs text-rose-text">{fields.withhold_reason}</p> : null}
        </div>
      )}
      {fields.confirm_fee_hold ? (
        <p id="confirm-error" role="alert" className="text-xs text-rose-text">
          {fields.confirm_fee_hold}
        </p>
      ) : null}
    </>
  );
}
