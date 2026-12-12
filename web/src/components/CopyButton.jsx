import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { copyText } from '../lib/exportBrief.js';

const SHOW_MS = 2000;
const MESSAGE = { copied: 'Copied', failed: 'Copy did not work in this browser. Select the text and copy it by hand.' };

/**
 * A button that copies getText() and says so for 2 seconds. The live region is always in the page, so screen
 * readers announce the change.
 * @param {{getText: () => string, disabled?: boolean, className: string, children: React.ReactNode}} props
 */
export default function CopyButton({ getText, disabled = false, className, children }) {
  const [outcome, setOutcome] = useState(null); // null | 'copied' | 'failed'
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function onClick() {
    const ok = await copyText(getText());
    setOutcome(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    // A failure stays until the next try: it asks the user to do something.
    if (ok) timer.current = setTimeout(() => setOutcome(null), SHOW_MS);
  }

  return (
    <>
      <span aria-live="polite" className={`text-sm font-medium ${outcome === 'failed' ? 'text-rose-800' : 'text-emerald-800'}`}>
        {outcome && MESSAGE[outcome]}
        {outcome === 'copied' && <Icon name="check" className="ml-1" />}
      </span>
      <button type="button" onClick={onClick} disabled={disabled} className={className}>
        {children}
      </button>
    </>
  );
}
