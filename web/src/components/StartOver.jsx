import { useEffect, useRef, useState } from 'react';

export const CONFIRM_TEXT = 'Clear the request and brief? This cannot be undone.';
const BUTTON = 'min-h-11 rounded-lg border px-4 py-2 font-semibold';

/**
 * "Start over" with an inline confirm step (not window.confirm, so it works the same with a keyboard, a screen
 * reader and in tests). Focus goes to Cancel, the safe choice; Cancel puts it back on "Start over".
 * @param {{onClear: () => void}} props
 */
export default function StartOver({ onClear }) {
  const [asking, setAsking] = useState(false);
  const startButton = useRef(null);
  const cancelButton = useRef(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (asking) cancelButton.current?.focus();
    else if (returnFocus.current) {
      returnFocus.current = false;
      startButton.current?.focus();
    }
  }, [asking]);

  function cancel() {
    returnFocus.current = true;
    setAsking(false);
  }

  if (!asking) {
    return (
      <button
        type="button"
        ref={startButton}
        onClick={() => setAsking(true)}
        className={`${BUTTON} border-slate-300 bg-white text-slate-900 hover:bg-slate-100`}
      >
        Start over
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-labelledby="start-over-question"
      onKeyDown={(e) => { if (e.key === 'Escape') cancel(); }}
      className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-300 bg-rose-50 p-3"
    >
      <p id="start-over-question" className="font-medium text-rose-900">{CONFIRM_TEXT}</p>
      <div className="flex gap-2">
        <button type="button" ref={cancelButton} onClick={cancel} className={`${BUTTON} border-slate-300 bg-white text-slate-900 hover:bg-slate-100`}>
          Cancel
        </button>
        <button type="button" onClick={onClear} className={`${BUTTON} border-rose-800 bg-rose-800 text-white hover:bg-rose-900`}>
          Clear
        </button>
      </div>
    </div>
  );
}
