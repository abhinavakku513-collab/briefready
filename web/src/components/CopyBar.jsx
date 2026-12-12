import CopyButton from './CopyButton.jsx';
import { briefFilename, downloadMarkdown } from '../lib/exportBrief.js';

const SECONDARY = 'rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-900 hover:bg-slate-100';

/**
 * @param {{getMarkdown: () => string}} props  builds the brief with the user's edits at the moment of the click
 */
export default function CopyBar({ getMarkdown }) {
  return (
    <div role="group" aria-label="Copy, download or print the brief" className="flex flex-wrap items-center gap-2 print:hidden">
      <CopyButton getText={getMarkdown} className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-700">
        Copy brief
      </CopyButton>
      <button type="button" onClick={() => downloadMarkdown(briefFilename(), getMarkdown())} className={SECONDARY}>
        Download .md
      </button>
      <button type="button" onClick={() => window.print()} className={SECONDARY}>
        Print
      </button>
    </div>
  );
}
