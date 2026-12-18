import Icon from './Icon.jsx';
import StatusBadge from './StatusBadge.jsx';
import { STATUS } from '../lib/status.js';
import { REPLY_HINT } from '../lib/hints.js';

export const MERGING_TEXT = 'Merging the reply and checking every quote…';
const BUTTON = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 hover:bg-slate-100';

const word = (status) => STATUS[status]?.word ?? status;
const where = (part) => (part.source === 'reply' ? `from reply ${part.replyIndex + 1}` : 'from the request');

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none"
    />
  );
}

function Quote({ part }) {
  return (
    <span className="break-words">
      <q className="font-medium text-slate-900 before:content-none after:content-none">{`“${part.quote}”`}</q>{' '}
      <span className="text-xs text-slate-600">{`(${where(part)})`}</span>
    </span>
  );
}

/**
 * The "What changed" panel after a merge; nothing at all when there is nothing to list. Client text is rendered as React text only.
 * @param {{changes: object[], conflicts: object[], message: string|null, onResolve: (id: string, choice: 'keep'|'reply') => void,
 *          headingRef?: object}} props
 */
export function WhatChanged({ changes, conflicts, message, onResolve, headingRef }) {
  if (!message && changes.length === 0 && conflicts.length === 0) return null;
  return (
    <section aria-labelledby="changes-heading" className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <h3 id="changes-heading" ref={headingRef} tabIndex={-1} className="font-semibold text-slate-900">
        What changed
      </h3>
      {message && changes.length === 0 && <p className="mt-2 text-slate-800">{message}</p>}

      {changes.length > 0 && (
        <ul className="mt-2 space-y-2">
          {changes.map((c) => (
            <li key={c.id} className="text-slate-900">
              <span className="font-medium">
                {`${c.label}: ${word(c.from)} → ${word(c.to)}`}
              </span>{' '}
              <StatusBadge status={c.to} />
              <div className="mt-0.5">
                <Quote part={c} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {conflicts.length > 0 && (
        <div className="mt-4">
          <h4 className="flex items-center gap-2 font-medium text-slate-900">
            <Icon name="warning" /> Conflicts to settle
          </h4>
          <p className="mt-1 text-sm text-slate-800">
            The reply says something different from what was already confirmed. The original stays until you pick.
          </p>
          <ul className="mt-2 space-y-3">
            {conflicts.map((c) => (
              <li key={c.id} className="rounded-md border border-amber-300 bg-white p-3">
                <p className="font-medium text-slate-900">{c.label}</p>
                <p className="mt-1 text-sm text-slate-800">
                  Earlier: <Quote part={c.original} />
                </p>
                <p className="mt-1 text-sm text-slate-800">
                  Now: <Quote part={c.reply} />
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className={BUTTON} onClick={() => onResolve(c.id, 'keep')}>
                    Keep original<span className="sr-only"> for {c.label}</span>
                  </button>
                  <button type="button" className={BUTTON} onClick={() => onResolve(c.id, 'reply')}>
                    Use reply<span className="sr-only"> for {c.label}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * Step 3b: paste the client's reply and merge it into the brief.
 * @param {{reply: string, onReplyChange: (t: string) => void, onMerge: () => void, loading: boolean, replyCount: number,
 *          maxReplies?: number, error?: string, onRetry?: () => void, headingRef?: object, children?: any}} props
 *        onRetry: shown as a Retry button with the error (timeouts and connection problems); children: What changed
 */
export default function MergeStep({ reply, onReplyChange, onMerge, loading, replyCount, maxReplies = 10, error, onRetry, headingRef, children }) {
  const full = replyCount >= maxReplies;
  const empty = reply.trim().length === 0;
  const canMerge = !loading && !full && !empty;

  function submit(e) {
    e.preventDefault();
    if (canMerge) onMerge();
  }

  return (
    <section aria-labelledby="merge-heading" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
      <h2 id="merge-heading" ref={headingRef} tabIndex={-1} className="text-lg font-semibold text-slate-900">
        Client replied? Update the brief
      </h2>
      <p className="mt-1 text-slate-800">
        Answers are added only when the reply's exact words back them up. Confirmed points are never overwritten.
      </p>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <div>
          <label htmlFor="reply-text" className="block font-medium text-slate-900">
            Paste the client's reply
          </label>
          <textarea
            id="reply-text"
            rows={4}
            value={reply}
            onChange={(e) => onReplyChange(e.target.value)}
            aria-describedby={empty && !full ? 'reply-hint' : undefined}
            placeholder="Paste the client's answer here, without the quoted earlier messages."
            className="mt-1 block w-full resize-y rounded-lg border border-slate-300 bg-white p-3 text-base leading-relaxed text-slate-900 placeholder:text-slate-500"
          />
          {replyCount > 0 && (
            <p className="mt-1 text-sm text-slate-600">
              {replyCount} {replyCount === 1 ? 'reply' : 'replies'} merged so far.
              {full && ` That is the limit of ${maxReplies}. Start a new request to add more.`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={!canMerge}
            aria-describedby={empty && !full ? 'reply-hint' : undefined}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-500"
          >
            {loading && <Spinner />}
            {loading ? MERGING_TEXT : 'Merge reply'}
          </button>
          {empty && !full && !loading && (
            <p id="reply-hint" className="text-sm text-slate-700">{REPLY_HINT}</p>
          )}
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
