/** Circular paid-percentage ring. Decorative; the figures beside it carry the information. */
export function FeeRing({ percent }: { percent: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-28 shrink-0" role="img" aria-label={`${percent}% paid`}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} strokeWidth="8" fill="none" className="stroke-subtle" />
        <circle
          cx="50"
          cy="50"
          r={r}
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - percent / 100)}
          className={percent === 100 ? "stroke-emerald-text" : "stroke-accent"}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="num text-lg font-semibold">{percent}%</span>
        <span className="text-[11px] text-muted">Paid</span>
      </div>
    </div>
  );
}
