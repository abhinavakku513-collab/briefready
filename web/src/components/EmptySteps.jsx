import { REQUEST_HINT } from '../lib/hints.js';

const STEPS = [
  { id: 'review', title: 'Step 2 · Review', what: 'What the client confirmed, left unclear or did not mention, with their words highlighted.' },
  { id: 'brief', title: 'Step 3 · Draft brief', what: 'A brief you can edit, copy, download or print.' },
  { id: 'questions', title: 'Step 4 · Questions for the client', what: 'Questions to send back, most important first.' },
  {
    id: 'drift',
    title: 'Step 5 · Later message from the client? Check for new requests',
    what: 'Paste a later message to see what goes beyond the agreed brief: new requests, changed or removed points.',
  },
];

/** Steps 2 to 5 before any analysis: what each one will hold, and how to get there. No empty boxes. */
export default function EmptySteps() {
  return (
    <div className="space-y-3">
      {STEPS.map((s) => (
        <section
          key={s.id}
          aria-labelledby={`empty-${s.id}-heading`}
          className="rounded-xl border border-dashed border-slate-300 bg-white/60 p-4"
        >
          <h2 id={`empty-${s.id}-heading`} className="text-lg font-semibold text-slate-700">{s.title}</h2>
          <p className="mt-1 text-slate-700">{s.what}</p>
          <p className="mt-1 text-sm text-slate-700">{REQUEST_HINT}</p>
        </section>
      ))}
    </div>
  );
}
