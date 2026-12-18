import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Header from './components/Header.jsx';
import Notice from './components/Notice.jsx';
import PasteStep, { LOADING_TEXT } from './components/PasteStep.jsx';
import Warnings from './components/Warnings.jsx';
import ErrorPanel from './components/ErrorPanel.jsx';
import RequestView from './components/RequestView.jsx';
import Readiness from './components/Readiness.jsx';
import ProjectTypePicker from './components/ProjectTypePicker.jsx';
import ItemList from './components/ItemList.jsx';
import BriefEditor from './components/BriefEditor.jsx';
import QuestionsPanel from './components/QuestionsPanel.jsx';
import MergeStep, { MERGING_TEXT, WhatChanged } from './components/MergeStep.jsx';
import DriftStep, { CHECKING_TEXT, DriftResults } from './components/DriftStep.jsx';
import Footer from './components/Footer.jsx';
import Icon from './components/Icon.jsx';
import StartOver from './components/StartOver.jsx';
import EmptySteps from './components/EmptySteps.jsx';
import { ApiError, analyzeRequest, driftCheckRequest, fetchHealth, mergeReplyRequest } from './api.js';
import { clearSession, loadSession, saveSession } from './lib/session.js';
import { createDraft, mergeDraft, toEdits } from './lib/briefEdits.js';
import { openConflicts, resolveConflict } from './lib/replies.js';
import { buildSegments } from './lib/segments.js';
import { buildMarks, countByStatus, displayItems } from './lib/items.js';
import { readiness as computeReadiness } from '../../lib/readiness.js';
import { COVERAGE_NOTE, buildBriefMarkdown } from '../../lib/brief.js';
import { buildQuestions } from '../../lib/questions.js';
import { getChecklist } from '../../lib/checklists.js';
import { NOT_A_REQUEST_ERROR } from '../../lib/clientRequest.js';
import { NO_DRIFT_MESSAGE, checkFlags, groupFlags } from '../../lib/driftReport.js';

const FLASH_MS = 1600;
const ANALYSE_FAILED = 'Could not analyse the request. Please try again.';
const MERGE_FAILED = 'Could not merge the reply. Please try again.';
const NO_OUTCOME = { changes: [], message: null, warnings: [] }; // after a refresh: the last merge's changes are not saved
const DRIFT_FAILED = 'Could not check the message. Please try again.';

/** Only an ApiError carries a message written for people; anything else (a bug) gets the plain fallback. */
const plainError = (err, fallback) => (err instanceof ApiError ? err.message : fallback);
/** Sending the same request again can help unless the server said the input itself is wrong. */
const canRetry = (err) => !(err instanceof ApiError) || err.kind !== 'input';

function announce(counts, warnings) {
  const base = `Analysis ready: ${counts.confirmed} confirmed, ${counts.unclear} unclear, ${counts.missing} missing`;
  const summary = counts.unverified ? `${base}, ${counts.unverified} unverified` : base;
  return [summary, ...warnings.map((w) => `Warning: ${w}`)].join('. ');
}

function announceDrift(flags) {
  const { newRequests, changedValues } = groupFlags(flags);
  if (!newRequests.length && !changedValues.length) return NO_DRIFT_MESSAGE;
  return `${newRequests.length} new ${newRequests.length === 1 ? 'request' : 'requests'}, `
    + `${changedValues.length} changed ${changedValues.length === 1 ? 'value' : 'values'}`;
}

/**
 * The last drift check as shown: every quote re-checked against the texts in this tab (a result restored from
 * sessionStorage is not trusted), and the "nothing new" message worked out from what is left.
 */
function useDriftView(drift, result, replies) {
  return useMemo(() => {
    if (!drift || !result) return null;
    const flags = checkFlags(drift.result.flags, { laterMessage: drift.laterMessage, requestText: result.requestText, replies });
    const { newRequests, changedValues } = groupFlags(flags);
    const message = newRequests.length || changedValues.length ? null : NO_DRIFT_MESSAGE;
    return { flags, message, warnings: drift.result.warnings ?? [] };
  }, [drift, result, replies]);
}

function announceMerge(out) {
  if (out.message) return out.message;
  const parts = [`${out.changes.length} ${out.changes.length === 1 ? 'point' : 'points'} updated from the reply`];
  if (out.conflicts.length) parts.push(`${out.conflicts.length} ${out.conflicts.length === 1 ? 'conflict' : 'conflicts'} to settle`);
  return parts.join(', ');
}

/** Everything the results screen shows, derived once from the API response and the merged replies. */
function useResultView(result, replies) {
  return useMemo(() => {
    if (!result) return null;
    const requestText = String(result.requestText ?? '');
    const items = displayItems(requestText, result.items, replies);
    const segments = buildSegments(requestText, buildMarks(items, result.vagueTerms));
    const locatableIds = new Set(segments.map((s) => s.item?.itemId).filter(Boolean));
    // Recomputed from the displayed items with the shared lib function, so the score always matches the
    // cards (it equals the server's figure unless the browser downgraded a quote).
    const readiness = computeReadiness(items);
    return { requestText, items, segments, locatableIds, readiness, counts: countByStatus(items), conflicts: openConflicts(items) };
  }, [result, replies]);
}

function LoadingPanel() {
  return (
    <section aria-busy="true" className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <span
        aria-hidden="true"
        className="inline-block size-5 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900 motion-reduce:animate-none"
      />
      <p className="text-slate-800">{LOADING_TEXT}</p>
    </section>
  );
}

const prefersReducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const scrollBehavior = () => (prefersReducedMotion() ? 'auto' : 'smooth');

function focusAndScrollTo(heading) {
  heading?.focus({ preventScroll: true });
  heading?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
}

export default function App() {
  // Round 3 P5: what this tab saved before a refresh (lib/session.js). Read once; null when there is none.
  const [saved] = useState(() => loadSession());
  const [text, setText] = useState(saved?.text ?? '');
  const [status, setStatus] = useState(saved?.analysis ? 'results' : 'empty'); // empty | loading | results | error | hint (not a client request)
  const [result, setResult] = useState(saved?.analysis?.result ?? null);
  const [draft, setDraft] = useState(saved?.analysis?.draft ?? null); // the user's edits (lib/briefEdits.js)
  const [error, setError] = useState('');
  const [errorRetryable, setErrorRetryable] = useState(true);
  const [flashItemId, setFlashItemId] = useState(null);
  const [liveMessage, setLiveMessage] = useState('');
  const [health, setHealth] = useState(null); // null until /api/health answers
  // Answer merge (task P3): the client replies merged so far, the reply being typed, and the last merge outcome.
  const [replies, setReplies] = useState(saved?.analysis?.replies ?? []);
  const [replyText, setReplyText] = useState(saved?.replyText ?? '');
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState(null); // {message, retryable} | null
  const [mergeOutcome, setMergeOutcome] = useState(null); // {changes, message, warnings}; open conflicts are on the items
  // Scope drift check (task P4): the later message being typed, and the last check ({laterMessage, result}).
  const [laterText, setLaterText] = useState(saved?.laterText ?? '');
  const [drift, setDrift] = useState(saved?.analysis?.drift ?? null);
  const [checking, setChecking] = useState(false);
  const [driftError, setDriftError] = useState(null); // {message, retryable} | null
  const [driftFocus, setDriftFocus] = useState(0); // bumped after a check, so focus moves to the result (not on restore)

  // The text and dropdown choice of the last run, so Retry and the project-type picker repeat them. After a refresh
  // they come from the restored result: its own request text, and its type only if the user had chosen it.
  const lastSubmitted = useRef(saved?.analysis?.result.requestText ?? '');
  const lastType = useRef(saved?.analysis?.result.detection?.overridden ? saved.analysis.result.projectType : null);
  const lastMergeReply = useRef(''); // the reply text of the last merge, so Retry re-sends exactly that
  const lastLater = useRef(''); // the message of the last drift check, so Retry re-sends exactly that
  const driftAbort = useRef(null);
  const driftHeading = useRef(null);
  const abortRef = useRef(null); // set while a request is running
  const flashTimer = useRef(null);
  const reviewHeading = useRef(null);
  const errorHeading = useRef(null);
  const mergeAbort = useRef(null);
  const mergeHeading = useRef(null);
  const changesHeading = useRef(null);
  const restored = useRef(Boolean(saved?.analysis)); // a restored page must not grab focus or scroll on load

  const view = useResultView(result, replies);
  const driftView = useDriftView(drift, result, replies);
  const shownOutcome = mergeOutcome ?? (view?.conflicts.length ? NO_OUTCOME : null);

  // Save on every change. Failures are ignored inside saveSession: without storage the app works, it just forgets.
  useEffect(() => {
    saveSession({ text, replyText, laterText, analysis: result && draft ? { result, draft, replies, drift } : null });
  }, [text, replyText, laterText, result, draft, replies, drift]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      mergeAbort.current?.abort();
      driftAbort.current?.abort();
      clearTimeout(flashTimer.current);
    },
    [],
  );

  useEffect(() => {
    const ac = new AbortController();
    fetchHealth({ signal: ac.signal }).then((h) => {
      if (!ac.signal.aborted) setHealth(h);
    });
    return () => ac.abort();
  }, []);

  // Every analysis goes through 'loading', so this runs once per outcome. The submit button loses focus when it
  // is disabled, so without this keyboard users would start again from the top of the page.
  useEffect(() => {
    if (restored.current) {
      restored.current = false;
      return;
    }
    if (status === 'results') focusAndScrollTo(reviewHeading.current);
    if (status === 'error') focusAndScrollTo(errorHeading.current);
    if (status === 'hint') {
      // Selected, so pasting the client's message replaces the old text.
      const box = document.getElementById('request-text');
      box?.focus();
      box?.select?.();
    }
  }, [status]);

  useEffect(() => {
    // The "What changed" panel is gone once nothing is left in it; the section heading takes the focus then.
    if (mergeOutcome) (changesHeading.current ?? mergeHeading.current)?.focus({ preventScroll: true });
  }, [mergeOutcome]);

  useEffect(() => {
    if (driftFocus) driftHeading.current?.focus({ preventScroll: true });
  }, [driftFocus]);

  /** The brief changed (new analysis, merge, settled conflict): an old drift result no longer matches it. */
  const forgetDrift = useCallback(() => {
    driftAbort.current?.abort();
    driftAbort.current = null;
    setChecking(false);
    setDrift(null);
    setDriftError(null);
  }, []);

  // projectType: null = let the server detect it (a new paste); a type = the user's choice in the dropdown.
  const run = useCallback(async (input, projectType = null) => {
    // The disabled button stops most double submits; this also stops two that arrive before React re-renders.
    if (abortRef.current) return;
    const ac = new AbortController();
    abortRef.current = ac;
    lastSubmitted.current = input;
    lastType.current = projectType;
    mergeAbort.current?.abort();
    forgetDrift();
    setReplies([]);
    setMergeOutcome(null);
    setMergeError(null);
    setStatus('loading');
    setError('');
    setLiveMessage(LOADING_TEXT);
    try {
      const body = await analyzeRequest(input, { signal: ac.signal, projectType });
      if (ac.signal.aborted) return;
      const items = displayItems(body.requestText, body.items);
      setResult(body);
      // A new analysis always starts a new draft. The questions are rebuilt from the displayed items (same lib
      // code as the server), so a quote the browser rejected can never appear as 'You wrote "..."'.
      setDraft(createDraft(items, buildQuestions(items, getChecklist(body.projectType))));
      setStatus('results');
      setLiveMessage(announce(countByStatus(items), body.warnings ?? []));
    } catch (err) {
      if (err?.name === 'AbortError' || ac.signal.aborted) return;
      setResult(null);
      setDraft(null);
      if (err instanceof ApiError && err.message === NOT_A_REQUEST_ERROR) {
        setStatus('hint');
        setLiveMessage(NOT_A_REQUEST_ERROR);
        return;
      }
      setError(plainError(err, ANALYSE_FAILED));
      setErrorRetryable(canRetry(err));
      setStatus('error');
      setLiveMessage('');
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
    }
  }, [forgetDrift]);

  const showInRequest = useCallback((itemId) => {
    const el = document.getElementById(`span-${itemId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    el.focus({ preventScroll: true });
    setFlashItemId(itemId);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashItemId(null), FLASH_MS);
  }, []);

  const getMarkdown = () =>
    buildBriefMarkdown({ requestText: view.requestText, replies, items: view.items, readiness: view.readiness, edits: toEdits(draft) });

  /** New items in place of the old ones: rebuild the shown items, the draft (keeping edits) and the questions. */
  function applyItems(items, nextReplies, changedIds) {
    const shown = displayItems(result.requestText, items, nextReplies);
    setResult((r) => ({ ...r, items }));
    setDraft((d) => mergeDraft(d, shown, buildQuestions(shown, getChecklist(result.projectType)), changedIds));
  }

  /** @param {string} reply  the text to merge: the box, or for Retry the reply that failed */
  async function mergeReply(reply = replyText) {
    if (mergeAbort.current || !result) return;
    const ac = new AbortController();
    mergeAbort.current = ac;
    lastMergeReply.current = reply;
    setMerging(true);
    setMergeError(null);
    setLiveMessage(MERGING_TEXT);
    try {
      const out = await mergeReplyRequest({
        requestText: result.requestText, projectType: result.projectType, items: result.items, reply, earlierReplies: replies,
      }, { signal: ac.signal });
      if (ac.signal.aborted) return;
      const nextReplies = [...replies, reply];
      forgetDrift();
      setReplies(nextReplies);
      applyItems(out.items, nextReplies, [...out.changes.map((c) => c.id), ...out.conflicts.map((c) => c.id)]);
      setReplyText('');
      setMergeOutcome({ changes: out.changes, message: out.message, warnings: out.warnings ?? [] });
      setLiveMessage(announceMerge(out));
    } catch (err) {
      if (err?.name === 'AbortError' || ac.signal.aborted) return;
      setMergeError({ message: plainError(err, MERGE_FAILED), retryable: canRetry(err) });
      setLiveMessage('');
    } finally {
      // A newer merge (or Start over) may own the ref by now; only clear our own.
      if (mergeAbort.current === ac) {
        mergeAbort.current = null;
        setMerging(false);
      }
    }
  }

  /** @param {string} message  the text to check: the box, or for Retry the message that failed */
  async function checkLaterMessage(message = laterText) {
    if (driftAbort.current || !result) return;
    const ac = new AbortController();
    driftAbort.current = ac;
    lastLater.current = message;
    setChecking(true);
    setDriftError(null);
    setLiveMessage(CHECKING_TEXT);
    try {
      const out = await driftCheckRequest({
        requestText: result.requestText, projectType: result.projectType, items: result.items, replies, laterMessage: message,
      }, { signal: ac.signal });
      if (ac.signal.aborted) return;
      setDrift({ laterMessage: message, result: { flags: out.flags, warnings: out.warnings ?? [], message: out.message ?? null } });
      setDriftFocus((n) => n + 1);
      setLiveMessage(announceDrift(checkFlags(out.flags, { laterMessage: message, requestText: result.requestText, replies })));
    } catch (err) {
      if (err?.name === 'AbortError' || ac.signal.aborted) return;
      setDriftError({ message: plainError(err, DRIFT_FAILED), retryable: canRetry(err) });
      setLiveMessage('');
    } finally {
      if (driftAbort.current === ac) {
        driftAbort.current = null;
        setChecking(false);
      }
    }
  }

  /** Start over (after the confirm step): stop anything running, forget everything, and go back to an empty Step 1. */
  function startOver() {
    abortRef.current?.abort();
    abortRef.current = null;
    mergeAbort.current?.abort();
    mergeAbort.current = null;
    forgetDrift();
    lastLater.current = '';
    setLaterText('');
    lastSubmitted.current = '';
    lastType.current = null;
    lastMergeReply.current = '';
    setText('');
    setStatus('empty');
    setResult(null);
    setDraft(null);
    setError('');
    setReplies([]);
    setReplyText('');
    setMerging(false);
    setMergeError(null);
    setMergeOutcome(null);
    clearSession();
    setLiveMessage('Cleared. Paste a new request to start again.');
    document.getElementById('request-text')?.focus({ preventScroll: true });
    window.scrollTo?.({ top: 0, behavior: scrollBehavior() });
  }

  function settleConflict(id, choice) {
    forgetDrift();
    applyItems(resolveConflict(result.items, id, choice), replies, [id]);
    setMergeOutcome((o) => ({ ...(o ?? NO_OUTCOME) })); // a new object, so focus moves to the panel as the buttons go
    setLiveMessage(choice === 'reply' ? 'Updated to the value in the reply.' : 'Kept the original value.');
  }

  function changeText(next) {
    setText(next);
    if (status === 'hint') setStatus('empty'); // the hint was about the old text
  }

  // Back to Step 1. The text and the current results stay until the next analysis.
  function newRequest() {
    document.getElementById('request-text')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Header health={health}>
        <Notice />
      </Header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        <div className={status === 'results' ? 'print:hidden' : undefined}>
          <PasteStep
            text={text}
            onTextChange={changeText}
            onSubmit={() => run(text)}
            loading={status === 'loading'}
          />
          {status === 'hint' && (
            <p id="not-a-request-hint" className="mt-3 flex gap-2 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sky-950">
              <Icon name="info" className="mt-1" />
              <span>{NOT_A_REQUEST_ERROR}</span>
            </p>
          )}
          {(text.trim() || result) && (
            <div className="mt-3 flex justify-end print:hidden">
              <StartOver onClear={startOver} />
            </div>
          )}
        </div>

        {status === 'loading' && <LoadingPanel />}
        {status === 'error' && (
          <ErrorPanel
            message={error}
            health={health}
            onRetry={errorRetryable ? () => run(lastSubmitted.current, lastType.current) : undefined}
            headingRef={errorHeading}
          />
        )}
        {['empty', 'error', 'hint'].includes(status) && <EmptySteps />}

        {status === 'results' && view && draft && (
          <>
            <section aria-labelledby="review-heading" className="space-y-4 print:hidden">
              <h2 id="review-heading" ref={reviewHeading} tabIndex={-1} className="scroll-mt-4 text-lg font-semibold text-slate-900">
                Step 2 · Review
              </h2>
              <Warnings warnings={result.warnings ?? []} />
              <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
                <RequestView segments={view.segments} flashItemId={flashItemId} />
                <div className="space-y-6">
                  <ProjectTypePicker
                    projectType={result.projectType}
                    detection={result.detection}
                    // Re-runs the text that produced these results, not whatever is in the box now.
                    onChange={(type) => run(lastSubmitted.current, type)}
                    disabled={status === 'loading'}
                  />
                  <Readiness readiness={view.readiness} />
                  {/* From this result, not from /api/health: a failed model call falls back to the offline rules. */}
                  <ItemList
                    items={view.items}
                    provider={result.meta?.provider}
                    locatableIds={view.locatableIds}
                    onShow={showInRequest}
                  />
                </div>
              </div>
            </section>

            <BriefEditor
              requestText={view.requestText}
              items={view.items}
              rows={draft.rows}
              onEdit={setDraft}
              getMarkdown={getMarkdown}
            />
            <MergeStep
              reply={replyText}
              onReplyChange={setReplyText}
              onMerge={mergeReply}
              loading={merging}
              replyCount={replies.length}
              headingRef={mergeHeading}
              error={mergeError?.message}
              onRetry={mergeError?.retryable ? () => mergeReply(lastMergeReply.current) : undefined}
            >
              {shownOutcome && (
                <>
                  {shownOutcome.warnings.length > 0 && (
                    <div className="mt-4">
                      <Warnings warnings={shownOutcome.warnings} />
                    </div>
                  )}
                  <WhatChanged
                    changes={shownOutcome.changes}
                    conflicts={view.conflicts}
                    message={shownOutcome.message}
                    onResolve={settleConflict}
                    headingRef={changesHeading}
                  />
                </>
              )}
            </MergeStep>
            <QuestionsPanel draft={draft} onEdit={setDraft} />
            <DriftStep
              message={laterText}
              onMessageChange={setLaterText}
              onCheck={checkLaterMessage}
              loading={checking}
              error={driftError?.message}
              onRetry={driftError?.retryable ? () => checkLaterMessage(lastLater.current) : undefined}
            >
              {driftView && (
                <DriftResults
                  flags={driftView.flags}
                  message={driftView.message}
                  warnings={driftView.warnings}
                  headingRef={driftHeading}
                />
              )}
            </DriftStep>

            <p className="hidden print:block">
              Readiness: {view.readiness.percent}% ({view.readiness.arithmetic}). {COVERAGE_NOTE}
            </p>

            <div className="print:hidden">
              <button
                type="button"
                onClick={newRequest}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-900 hover:bg-slate-100"
              >
                <Icon name="up" /> New request
              </button>
            </div>
          </>
        )}
      </main>

      <Footer />

      <div aria-live="polite" role="status" className="sr-only">
        {liveMessage}
      </div>
    </div>
  );
}
