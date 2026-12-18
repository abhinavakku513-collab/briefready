import { useRef } from 'react';
import { countWords } from '../../../lib/input.js';
import { EXAMPLES } from '../examples.js';
import Icon from './Icon.jsx';
import VoiceInput from './VoiceInput.jsx';

export const MAX_WORDS = 3000;
export const LOADING_TEXT = 'Reading the request and checking every quote…';
const fmt = (n) => n.toLocaleString('en-US');

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none"
    />
  );
}

/**
 * @param {{text: string, onTextChange: (t: string) => void, onSubmit: () => void, loading: boolean}} props
 */
export default function PasteStep({ text, onTextChange, onSubmit, loading }) {
  const textareaRef = useRef(null);
  const words = countWords(text);
  const over = words > MAX_WORDS;
  const canSubmit = !loading && !over && text.trim().length > 0;

  function submit(e) {
    e?.preventDefault();
    if (canSubmit) onSubmit();
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
  }

  function pickExample(ex) {
    onTextChange(ex.text);
    textareaRef.current?.focus();
  }

  return (
    <section aria-labelledby="paste-heading" className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 id="paste-heading" className="text-lg font-semibold text-slate-900">
        Step 1 · Paste the client request
      </h2>
      <p className="mt-1 text-slate-800">
        <span className="font-medium">How it works:</span> 1 Paste the request → 2 Review what is confirmed, unclear or
        missing → 3 Edit the brief → 4 Copy the brief and the questions.
      </p>

      <form onSubmit={submit} className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby="examples-label">
          <span id="examples-label" className="text-sm font-medium text-slate-800">
            Try an example:
          </span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => pickExample(ex)}
              disabled={loading}
              className="min-h-11 rounded-full border border-slate-300 bg-white px-3 py-1 text-sm text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {ex.label}
            </button>
          ))}
        </div>

        <div>
          <label htmlFor="request-text" className="block font-medium text-slate-900">
            Client request
          </label>
          <textarea
            id="request-text"
            ref={textareaRef}
            rows={6}
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            onKeyDown={onKeyDown}
            aria-invalid={over || undefined}
            aria-describedby="word-count privacy-hint"
            placeholder="Paste the client's message here, for example an email or a chat message."
            className={`mt-1 block w-full resize-y rounded-lg border bg-white p-3 text-base leading-relaxed text-slate-900 placeholder:text-slate-500 ${
              over ? 'border-red-600' : 'border-slate-300'
            }`}
          />
          <p id="word-count" className={`mt-1 text-sm ${over ? 'font-semibold text-red-700' : 'text-slate-600'}`}>
            {fmt(words)} / {fmt(MAX_WORDS)} words
            {over && ' · over the limit. Paste the request only, without quoted replies.'}
          </p>
          <VoiceInput text={text} onTextChange={onTextChange} loading={loading} overLimit={over} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p id="privacy-hint" className="text-sm text-slate-800">
            <Icon name="lock" /> Remove names, emails, phone and account numbers before pasting. BriefReady stores nothing after the session.
          </p>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-600 sm:inline">Ctrl/Cmd + Enter</span>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-500"
            >
              {loading && <Spinner />}
              {loading ? LOADING_TEXT : 'Analyse request'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
