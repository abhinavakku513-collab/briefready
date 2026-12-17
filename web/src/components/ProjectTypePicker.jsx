import { PROJECT_TYPES, PROJECT_TYPE_LABELS } from '../../../lib/checklists.js';

const label = (type) => PROJECT_TYPE_LABELS[type] ?? PROJECT_TYPE_LABELS.generic;

/** 'because of “Play Store” and “Android”'. The quotes are the client's words, verified on the server. */
export function reasonText(reasons) {
  const quoted = (reasons ?? []).map((r) => `“${r.quote}”`);
  if (!quoted.length) return '';
  const list = quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(', ')} and ${quoted.at(-1)}`;
  return `because of ${list}`;
}

/**
 * "Detected: <type>" with the reasons, and a dropdown to choose another checklist. Changing it re-runs the analysis.
 * @param {{
 *   projectType: string,                        // the checklist used for this result
 *   detection: {detected: string, overridden: boolean, reasons: {quote: string}[]} | undefined,
 *   onChange: (type: string) => void,
 *   disabled?: boolean,
 * }} props
 */
export default function ProjectTypePicker({ projectType, detection, onChange, disabled = false }) {
  const detected = detection?.detected ?? projectType;
  const why = reasonText(detection?.reasons);
  return (
    <section aria-labelledby="project-type-heading" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 id="project-type-heading" className="text-base font-semibold text-slate-900">
        Project type
      </h3>
      <p className="mt-1 text-slate-800">
        <span className="font-semibold">Detected: {label(detected)}</span>
        {why ? `, ${why}.` : '.'}
        {!why && detected === 'generic' && ' No project type stood out, so the general checklist is used.'}
        {detection?.overridden && ` You changed it to ${label(projectType)}.`}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="project-type" className="text-sm font-medium text-slate-900">
          Checklist to use
        </label>
        <select
          id="project-type"
          value={projectType}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:opacity-60"
        >
          {PROJECT_TYPES.map((t) => (
            <option key={t} value={t}>
              {label(t)}
            </option>
          ))}
        </select>
      </div>
      <p className="mt-2 text-sm text-slate-800">Changing it runs the analysis again with that checklist.</p>
    </section>
  );
}
