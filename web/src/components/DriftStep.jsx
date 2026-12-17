import Icon from './Icon.jsx';
import CopyButton from './CopyButton.jsx';
import Warnings from './Warnings.jsx';
import { driftSummary, groupFlags, whereAgreed } from '../../../lib/driftReport.js';

export const CHECKING_TEXT = 'Checking the message against the agreed brief…';
const HINT = "Paste the client's later message first.";

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none"
    />
  );
}

/** A quote from client text. Always React text, never HTML (CLAUDE.md rule 7). */
function Quote({ text }) {
  return <q className="break-words font-medium text-slate-900 before:content-none after:content-none">{`“${text}”`}</q>;
}

/** The heading of a changed point: the item for a new value, "Removed", or "Previously excluded". */
function changeTitle(f) {
  if (f.change === 'removed') return f.label ? `Removed: ${f.label}` : 'Removed';
  if (f.change === 'was_excluded') return 'Previously excluded, now asked for';
  return f.label ?? 'Agreed point';
}

function Group({ id, icon, title, note, children }) {
  return (
    <section aria-labelledby={id} className="mt-4">
      <h4 id={id} className="flex items-center gap-2 font-medium text-slate-900">
        <Icon name={icon} /> {title}
      </h4>
      {note && <p className="mt-1 text-sm text-slate-800">{note}</p>}
      <ul className="mt-2 space-y-2">{children}</ul>
    </section>
  );
}

/**
 * The result of a drift check, in three groups. Possible changes only: the user decides (Round 3 spec).
 * @param {{flags: object[], message: string|null, warnings: string[], headingRef?: object}} props
 */
export function DriftResults({ flags, message, warnings, headingRef }) {
  const { newRequests, changedValues, alreadyCovered } = groupFlags(flags);
  return (
    <section aria-labelledby="drift-results-heading" className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="drift-results-heading" ref={headingRef} tabIndex={-1} className="font-semibold text-slate-900">
          What this message asks for
        </h3>
        <div className="flex items-center gap-3">
          <CopyButton
            getText={() => driftSummary(flags)}
            className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-700"
          >
            Copy drift summary
          </CopyButton>
        </div>
      </div>
      {warnings.length > 0 && (
        <div className="mt-3">
          <Warnings warnings={warnings} />
        </div>
      )}
      {message && <p className="mt-2 text-slate-800">{message}</p>}

      {newRequests.length > 0 && (
        <Group id="drift-new" icon="warning" title="New requests not agreed" note="Possible change requests. You decide what to do with them.">
          {newRequests.map((f) => (
            <li key={`${f.span.start}-${f.type}`} className="rounded-md border border-amber-300 bg-white p-3 text-sm text-slate-800">
              <Quote text={f.quote} />
            </li>
          ))}
        </Group>
      )}

      {changedValues.length > 0 && (
        <Group id="drift-changed" icon="warning" title="Changed from what was agreed">
          {changedValues.map((f) => (
            <li key={`${f.span.start}-${f.id}-${f.change}`} className="rounded-md border border-amber-300 bg-white p-3 text-sm text-slate-800">
              <p className="font-medium text-slate-900">{changeTitle(f)}</p>
              <p className="mt-1">
                {f.change === 'was_excluded' ? 'Excluded: ' : 'Agreed: '}<Quote text={f.agreed.quote} />{' '}
                <span className="text-xs text-slate-600">{`(${whereAgreed(f.agreed)})`}</span>
              </p>
              <p className="mt-1">
                Now: <Quote text={f.quote} />{' '}
                <span className="text-xs text-slate-600">(from the later message)</span>
              </p>
            </li>
          ))}
        </Group>
      )}

      {alreadyCovered.length > 0 && (
        <Group id="drift-covered" icon="check" title="Already in the brief" note="Not drift: these points were already agreed.">
          {alreadyCovered.map((f) => (
            <li key={`${f.span.start}-${f.type}`} className="text-sm text-slate-700">
              <Quote text={f.quote} />
            </li>
          ))}
        </Group>
      )}
    </section>
  );
}

/**
 * Step 5: paste a later client message and compare it with the agreed brief. Read-only: nothing in the brief changes.
 * @param {{message: string, onMessageChange: (t: string) => void, onCheck: () => void, loading: boolean,
 *          error?: string, onRetry?: () => void, children?: any}} props   children: the results
 */
export default function DriftStep({ message, onMessageChange, onCheck, loading, error, onRetry, children }) {
  const empty = message.trim().length === 0;
  const canCheck = !loading && !empty;

  function submit(e) {
    e.preventDefault();
    if (canCheck) onCheck();
  }

  return (
    <section aria-labelledby="drift-heading" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
      <h2 id="drift-heading" className="text-lg font-semibold text-slate-900">
        Step 5 · Later message from the client? Check for new requests
      </h2>
      <p className="mt-1 text-slate-800">
        BriefReady lists what goes beyond the agreed brief, quoting the client's exact words. The brief itself does not change.
      </p>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <div>
          <label htmlFor="later-text" className="block font-medium text-slate-900">
            Paste the client's later message
          </label>
          <textarea
            id="later-text"
            rows={4}
            value={message}
            onChange={(e) => onMessageChange(e.target.value)}
            aria-describedby={empty ? 'later-hint' : undefined}
            placeholder="Paste the new message here, without the quoted earlier messages."
            className="mt-1 block w-full resize-y rounded-lg border border-slate-300 bg-white p-3 text-base leading-relaxed text-slate-900 placeholder:text-slate-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={!canCheck}
            aria-describedby={empty ? 'later-hint' : undefined}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-500"
          >
            {loading && <Spinner />}
            {loading ? CHECKING_TEXT : 'Check for scope drift'}
          </button>
          {empty && !loading && <p id="later-hint" className="text-sm text-slate-700">{HINT}</p>}
        </div>
        {error && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-rose-50 p-2 text-sm text-rose-800">
            <p className="flex gap-2">
              <Icon name="warning" className="mt-0.75" />
              <span>{error}</span>
            </p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                disabled={loading}
                className="min-h-11 rounded-lg bg-rose-800 px-4 py-2 font-semibold text-white hover:bg-rose-900 disabled:opacity-60"
              >
                Retry
              </button>
            )}
          </div>
        )}
      </form>
      {children}
    </section>
  );
}
