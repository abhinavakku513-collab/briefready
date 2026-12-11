import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Header from './components/Header.jsx';
import Notice from './components/Notice.jsx';
import PasteStep from './components/PasteStep.jsx';
import RequestView from './components/RequestView.jsx';
import Readiness from './components/Readiness.jsx';
import ItemList from './components/ItemList.jsx';
import { analyzeRequest } from './api.js';
import { buildSegments } from './lib/segments.js';
import { buildMarks, countByStatus, displayItems } from './lib/items.js';
import { readiness as computeReadiness } from '../../lib/readiness.js';

const FLASH_MS = 1600;

function announce(counts) {
  const base = `Analysis ready: ${counts.confirmed} confirmed, ${counts.unclear} unclear, ${counts.missing} missing`;
  return counts.unverified ? `${base}, ${counts.unverified} unverified` : base;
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
      <p className="text-slate-800">Reading the request…</p>
    </section>
  );
}

function ErrorPanel({ message, onRetry }) {
  return (
    <section role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-5 text-rose-900">
      <h2 className="flex gap-2 font-semibold">
        <span aria-hidden="true">⚠</span> The request could not be analysed
      </h2>
      <p className="mt-1">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 rounded-lg bg-rose-800 px-4 py-2 font-semibold text-white hover:bg-rose-900"
      >
        Retry
      </button>
    </section>
  );
}

function Placeholder({ id, title, children }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-dashed border-slate-300 bg-white p-5">
      <h2 id={id} className="text-lg font-semibold text-slate-900">
        {title}
      </h2>
      <p className="mt-1 text-slate-700">{children}</p>
    </section>
  );
}

export default function App() {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('empty'); // empty | loading | results | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [flashItemId, setFlashItemId] = useState(null);
  const [liveMessage, setLiveMessage] = useState('');

  const lastSubmitted = useRef('');
  const abortRef = useRef(null);
  const flashTimer = useRef(null);

  const view = useResultView(result);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      clearTimeout(flashTimer.current);
    },
    [],
  );

  const run = useCallback(async (input) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    lastSubmitted.current = input;
    setStatus('loading');
    setError('');
    setLiveMessage('Reading the request…');
    try {
      const body = await analyzeRequest(input, { signal: ac.signal });
      if (ac.signal.aborted) return;
      setResult(body);
      setStatus('results');
      setLiveMessage(announce(countByStatus(displayItems(body.requestText, body.items))));
    } catch (err) {
      if (err?.name === 'AbortError' || ac.signal.aborted) return;
      setResult(null);
      setError(err?.message || 'Could not analyse the request. Please try again.');
      setStatus('error');
      setLiveMessage('');
    }
  }, []);

  const showInRequest = useCallback((itemId) => {
    const el = document.getElementById(`span-${itemId}`);
    if (!el) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
    setFlashItemId(itemId);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashItemId(null), FLASH_MS);
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Header />
      <Notice />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        <PasteStep
          text={text}
          onTextChange={setText}
          onSubmit={() => run(text)}
          loading={status === 'loading'}
          warnings={status === 'results' ? (result?.warnings ?? []) : []}
        />

        {status === 'loading' && <LoadingPanel />}
        {status === 'error' && <ErrorPanel message={error} onRetry={() => run(lastSubmitted.current)} />}

        {status === 'results' && view && (
          <>
            <section aria-labelledby="review-heading" className="space-y-4">
              <h2 id="review-heading" className="text-lg font-semibold text-slate-900">
                Step 2 · Review
              </h2>
              <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
                <RequestView segments={view.segments} flashItemId={flashItemId} />
                <div className="space-y-6">
                  <Readiness readiness={view.readiness} />
                  <ItemList items={view.items} locatableIds={view.locatableIds} onShow={showInRequest} />
                </div>
              </div>
            </section>

            <Placeholder id="brief-heading" title="Step 3 · Draft brief">
              The editable draft brief with Copy and Download comes in the next build.
            </Placeholder>
            <Placeholder id="questions-heading" title="Step 4 · Questions for the client">
              {(result.questions?.length ?? 0)} ranked questions are ready. Editing and copying come in the next build.
            </Placeholder>
          </>
        )}
      </main>

      <div aria-live="polite" role="status" className="sr-only">
        {liveMessage}
      </div>
    </div>
  );
}
