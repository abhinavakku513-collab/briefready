import { useRef } from 'react';
import CopyBar from './CopyBar.jsx';
import Icon from './Icon.jsx';
import SourceTag from './SourceTag.jsx';
import StatusBadge from './StatusBadge.jsx';
import { addPoint, changeRow, isAddedByYou, removeRow, resetRow } from '../lib/briefEdits.js';
import { TO_BE_CONFIRMED } from '../../../lib/brief.js';

const LINK = 'text-sm font-medium text-sky-800 underline underline-offset-2 hover:text-sky-950';

function Block({ id, title, children }) {
  return (
    <section aria-labelledby={id} className="mt-6">
      <h3 id={id} className="break-after-avoid text-base font-semibold text-slate-900">
        {title}
      </h3>
      {children}
    </section>
  );
}

function checklistDetail({ status, quote }) {
  switch (status) {
    case 'confirmed': return `"${quote}"`;
    case 'unclear': return `${TO_BE_CONFIRMED}: client wrote "${quote}"`;
    case 'unverified': return `${TO_BE_CONFIRMED}: check manually`;
    default: return TO_BE_CONFIRMED;
  }
}

function Row({ row, onEdit, onRemove }) {
  const { key, label, original, text } = row;
  const addedByYou = isAddedByYou(row);
  const fieldId = `brief-row-${key}`;

  return (
    <li className={`break-inside-avoid rounded-lg border border-slate-200 p-3 ${text.trim() ? '' : 'print:hidden'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor={fieldId} className="text-sm font-medium text-slate-700">
          {label}
        </label>
        <SourceTag id={`${fieldId}-tag`} addedByYou={addedByYou} />
        <span className="ml-auto flex items-center gap-3 print:hidden">
          {original !== null && addedByYou && (
            <button
              type="button"
              onClick={() => {
                onEdit((d) => resetRow(d, key));
                // The button disappears on reset, so keep keyboard users in the row.
                document.getElementById(fieldId)?.focus();
              }}
              className={LINK}
            >
              Reset<span className="sr-only"> {label} to the client's words</span>
            </button>
          )}
          <button
            type="button"
            aria-label={`Remove ${label}${text.trim() ? `: ${text}` : ''}`}
            onClick={onRemove}
            className="rounded px-2 py-0.5 text-slate-700 hover:bg-slate-100 hover:text-slate-950"
          >
            <Icon name="close" />
          </button>
        </span>
      </div>
      <textarea
        id={fieldId}
        rows={2}
        value={text}
        // Only a point the user has just added mounts with focus.
        autoFocus={original === null}
        onChange={(e) => onEdit((d) => changeRow(d, key, e.target.value))}
        aria-describedby={`${fieldId}-tag`}
        className="mt-2 block field-sizing-content min-h-16 w-full resize-y rounded-lg border border-slate-300 bg-white p-2 text-slate-900 print:hidden"
      />
      {/* A printed textarea is cut off at its height, so print its text instead. */}
      <p className="mt-1 hidden whitespace-pre-wrap break-words print:block">{text}</p>
    </li>
  );
}

function ReadOnlyList({ lines }) {
  if (lines.length === 0) return <p className="mt-2 text-slate-800">None</p>;
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-900">
      {lines.map(({ id, text }) => (
        <li key={id} className="break-words">{text}</li>
      ))}
    </ul>
  );
}

/**
 * Step 3: the draft brief. `rows` live in App; `onEdit` takes a function from draft to draft.
 * @param {{requestText: string, items: object[], rows: object[], onEdit: (fn: (draft: object) => object) => void,
 *          getMarkdown: () => string}} props  items must come from displayItems()
 */
export default function BriefEditor({ requestText, items, rows, onEdit, getMarkdown }) {
  const addButton = useRef(null);
  const anyConfirmed = rows.some((r) => r.original !== null);

  const unclear = items.filter((it) => it.status === 'unclear').map((it) => ({ id: it.id, text: `${it.label}: "${it.quote}"` }));
  const missing = items
    .filter((it) => it.status === 'missing' || it.status === 'unverified')
    .map((it) => ({ id: it.id, text: it.status === 'unverified' ? `${it.label} (check manually)` : it.label }));

  return (
    <section
      aria-labelledby="brief-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:border-0 print:p-0 print:shadow-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="brief-heading" className="text-lg font-semibold text-slate-900">
          <span className="print:hidden">Step 3 · </span>Draft brief
        </h2>
        <CopyBar getMarkdown={getMarkdown} />
      </div>

      <Block id="brief-request-heading" title="Original request">
        <blockquote className="mt-2 whitespace-pre-wrap break-words border-l-4 border-slate-300 pl-3 text-slate-900">
          {requestText}
        </blockquote>
      </Block>

      <Block id="brief-checklist-heading" title="Deliverables checklist">
        <ul className="mt-2 space-y-2">
          {items.map((it) => (
            <li key={it.id} className="flex break-inside-avoid flex-wrap items-baseline gap-x-2 gap-y-1 text-slate-900">
              <StatusBadge status={it.status} />
              <span className="font-medium">{it.label}</span>
              <span className="min-w-0 break-words text-slate-800">{checklistDetail(it)}</span>
            </li>
          ))}
        </ul>
      </Block>

      <Block id="brief-confirmed-heading" title="Confirmed requirements">
        <p className="mt-1 text-sm text-slate-800 print:hidden">
          Anything you change or add is marked "added by you". Empty rows are left out of the copied brief.
        </p>
        {!anyConfirmed && <p className="mt-2 text-slate-900">{TO_BE_CONFIRMED}</p>}
        {rows.length > 0 && (
          <ul className="mt-2 space-y-3">
            {rows.map((row) => (
              <Row
                key={row.key}
                row={row}
                onEdit={onEdit}
                onRemove={() => {
                  onEdit((d) => removeRow(d, row.key));
                  addButton.current?.focus();
                }}
              />
            ))}
          </ul>
        )}
        <button
          ref={addButton}
          type="button"
          onClick={() => onEdit(addPoint)}
          className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 hover:bg-slate-100 print:hidden"
        >
          + Add a point
        </button>
      </Block>

      <Block id="brief-unclear-heading" title="Unclear wording">
        <ReadOnlyList lines={unclear} />
      </Block>

      <Block id="brief-missing-heading" title="Missing decisions">
        <ReadOnlyList lines={missing} />
      </Block>
    </section>
  );
}
