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
import Footer from './components/Footer.jsx';
import Icon from './components/Icon.jsx';
import { analyzeRequest, fetchHealth } from './api.js';
import { createDraft, toEdits } from './lib/briefEdits.js';
import { buildSegments } from './lib/segments.js';
import { buildMarks, countByStatus, displayItems } from './lib/items.js';
import { readiness as computeReadiness } from '../../lib/readiness.js';
import { COVERAGE_NOTE, buildBriefMarkdown } from '../../lib/brief.js';
import { buildQuestions } from '../../lib/questions.js';
import { getChecklist } from '../../lib/checklists.js';

const FLASH_MS = 1600;

function announce(counts, warnings) {
  const base = `Analysis ready: ${counts.confirmed} confirmed, ${counts.unclear} unclear, ${counts.missing} missing`;
  const summary = counts.unverified ? `${base}, ${counts.unverified} unverified` : base;
  return [summary, ...warnings.map((w) => `Warning: ${w}`)].join('. ');
}

/** Everything the results screen shows, derived once from the API response. */
function useResultView(result) {
  return useMemo(() => {
    if (!result) return null;
    const requestText = String(result.requestText ?? '');
    const items = displayItems(requestText, result.items);
    const segments = buildSegments(requestText, buildMarks(items, result.vagueTerms));
    const locatableIds = new Set(segments.map((s) => s.item?.itemId).filter(Boolean));
    // Recomputed from the displayed items with the shared lib function, so the score always matches the
    // cards (it equals the server's figure unless the browser downgraded a quote).
    const readiness = computeReadiness(items);
    return { requestText, items, segments, locatableIds, readiness, counts: countByStatus(items) };
  }, [result]);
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
  const [text, setText] = useState('');
  const [status, setStatus] = useState('empty'); // empty | loading | results | error
  const [result, setResult] = useState(null);
  const [draft, setDraft] = useState(null); // the user's edits to the brief and questions (lib/briefEdits.js)
  const [error, setError] = useState('');
  const [flashItemId, setFlashItemId] = useState(null);
  const [liveMessage, setLiveMessage] = useState('');
  const [health, setHealth] = useState(null); // null until /api/health answers

  const lastSubmitted = useRef('');
  const lastType = useRef(null); // the dropdown choice of the last run, so Retry repeats it
  const abortRef = useRef(null); // set while a request is running
  const flashTimer = useRef(null);
  const reviewHeading = useRef(null);
  const errorHeading = useRef(null);

  const view = useResultView(result);

  useEffect(
    () => () => {
      abortRef.current?.abort();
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
    if (status === 'results') focusAndScrollTo(reviewHeading.current);
    if (status === 'error') focusAndScrollTo(errorHeading.current);
  }, [status]);

  // projectType: null = let the server detect it (a new paste); a type = the user's choice in the dropdown.
  const run = useCallback(async (input, projectType = null) => {
    // The disabled button stops most double submits; this also stops two that arrive before React re-renders.
    if (abortRef.current) return;
    const ac = new AbortController();
    abortRef.current = ac;
    lastSubmitted.current = input;
    lastType.current = projectType;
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
      setError(err?.message || 'Could not analyse the request. Please try again.');
      setStatus('error');
      setLiveMessage('');
    } finally {
      abortRef.current = null;
    }
  }, []);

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
    buildBriefMarkdown({ requestText: view.requestText, items: view.items, readiness: view.readiness, edits: toEdits(draft) });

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
            onTextChange={setText}
            onSubmit={() => run(text)}
            loading={status === 'loading'}
          />
        </div>

        {status === 'loading' && <LoadingPanel />}
        {status === 'error' && (
          <ErrorPanel message={error} health={health} onRetry={() => run(lastSubmitted.current, lastType.current)} headingRef={errorHeading} />
        )}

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
            <QuestionsPanel draft={draft} onEdit={setDraft} />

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
