import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { appendTranscript, getSpeechRecognition, speechErrorMessage } from '../lib/speech.js';

const LANGUAGES = [
  ['en-IN', 'English (India)'],
  ['en-US', 'English (US)'],
  ['en-GB', 'English (UK)'],
];
const LIMIT_MESSAGE = 'Stopped listening: the request is over the word limit.';
export const UNSUPPORTED_MESSAGE = "Voice input isn't supported in this browser. Try Chrome or Safari.";

/**
 * "Dictate" button for the request box. It only adds text to the box; the analysis works on that text as usual.
 * @param {{text: string, onTextChange: (t: string) => void, loading: boolean, overLimit: boolean}} props
 */
export default function VoiceInput({ text, onTextChange, loading, overLimit }) {
  const Recognition = getSpeechRecognition();
  const [lang, setLang] = useState(LANGUAGES[0][0]);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [message, setMessage] = useState('');
  const session = useRef(null); // the running recognition; after Stop it stays until its last words arrive
  const latest = useRef({ text, onTextChange }); // recognition events arrive between renders

  useLayoutEffect(() => {
    latest.current = { text, onTextChange };
  });

  /** End the session now and ignore anything it still sends. Returns false if there was none. */
  function discard() {
    const rec = session.current;
    if (!rec) return false;
    session.current = null;
    rec.onresult = rec.onerror = rec.onend = null;
    rec.abort();
    setListening(false);
    setInterim('');
    return true;
  }

  // Analyse, Ctrl+Enter and "Try again" all set `loading`. Late words must not change text already submitted.
  useEffect(() => {
    if (!loading && !overLimit) return;
    if (discard() && overLimit) setMessage(LIMIT_MESSAGE);
  }, [loading, overLimit]);

  useEffect(() => () => { discard(); }, []);

  function start() {
    discard();
    setMessage('');
    let finished = 0; // results before this index are already in the box
    try {
      const rec = new Recognition();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = lang;
      rec.onresult = (e) => {
        const finals = [];
        const pending = [];
        for (let i = finished; i < e.results.length; i += 1) {
          const { transcript } = e.results[i][0];
          if (e.results[i].isFinal) {
            finals.push(transcript);
            finished = i + 1;
          } else pending.push(transcript);
        }
        setInterim(pending.join(' ').trim());
        if (!finals.length) return;
        const next = appendTranscript(latest.current.text, finals.join(' '));
        latest.current.text = next;
        latest.current.onTextChange(next);
      };
      rec.onerror = (e) => setMessage(speechErrorMessage(e.error));
      // Also runs when the browser stops by itself, for example after a long silence.
      rec.onend = () => {
        session.current = null;
        setListening(false);
        setInterim('');
      };
      session.current = rec;
      rec.start();
      setListening(true);
    } catch {
      discard();
      setMessage(speechErrorMessage());
    }
  }

  /** Stop the microphone, but let the browser send the final version of the last words. */
  function stop() {
    session.current?.stop();
    setListening(false);
  }

  // No Web Speech API (for example Firefox): show the button disabled with a reason, never a button that does nothing.
  if (!Recognition) {
    return (
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          disabled
          aria-describedby="voice-unsupported"
          className="min-h-11 cursor-not-allowed rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 opacity-60"
        >
          Dictate
        </button>
        <p id="voice-unsupported" className="text-sm text-slate-700">
          {UNSUPPORTED_MESSAGE}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-1">
      {interim && <p className="text-sm italic text-slate-600">{interim}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          aria-pressed={listening}
          aria-describedby="voice-hint"
          onClick={listening ? stop : start}
          disabled={loading || overLimit}
          className={`min-h-11 rounded-lg border px-3 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${
            listening ? 'border-red-700 bg-red-700 text-white hover:bg-red-800' : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-100'
          }`}
        >
          {listening ? 'Stop' : 'Dictate'}
        </button>
        <label htmlFor="voice-language" className="sr-only">
          Dictation language
        </label>
        <select
          id="voice-language"
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          disabled={listening || loading}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 disabled:opacity-60"
        >
          {LANGUAGES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
        {/* Always in the page, so screen readers announce changes. */}
        <p aria-live="polite" className={`text-sm font-medium ${listening ? 'text-red-800' : 'text-slate-800'}`}>
          {listening && (
            <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 animate-pulse rounded-full bg-red-700 motion-reduce:animate-none" />
          )}
          {listening ? 'Listening… speak now.' : message}
        </p>
      </div>
      <p id="voice-hint" className="mt-1 text-sm text-slate-600">
        Check the text before analysing: speech recognition can mishear words.
      </p>
    </div>
  );
}
