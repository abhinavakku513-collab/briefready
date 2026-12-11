/**
 * @param {{readiness: {percent: number, arithmetic: string}}} props
 */
export default function Readiness({ readiness }) {
  const percent = Math.max(0, Math.min(100, Number(readiness?.percent) || 0));
  return (
    <section aria-labelledby="readiness-heading" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 id="readiness-heading" className="text-base font-semibold text-slate-900">
        Readiness
      </h3>
      <p className="mt-1 text-5xl font-bold tabular-nums text-slate-900">{percent}%</p>
      <div aria-hidden="true" className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-slate-800" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-3 text-slate-800">{readiness?.arithmetic}</p>
      <p className="mt-1 text-sm text-slate-600">Measures checklist coverage, not the quality of the request.</p>
    </section>
  );
}
