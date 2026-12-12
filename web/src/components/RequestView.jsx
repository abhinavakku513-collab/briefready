import { Fragment } from 'react';
import Icon from './Icon.jsx';
import { MARK_CLASS, STATUS } from '../lib/status.js';

const FLASH = 'outline-3 outline-offset-2 outline-sky-600';

function describe(seg) {
  const parts = [];
  if (seg.item) parts.push(`${STATUS[seg.item.kind].word}: ${seg.item.label}`);
  if (seg.vague) parts.push(`vague word "${seg.vague.label}"`);
  return parts.join('; ');
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-800" aria-label="Highlight legend">
      <li>
        <span className={MARK_CLASS.confirmed}><Icon name={STATUS.confirmed.icon} className="mr-1" />{STATUS.confirmed.word}</span> solid underline
      </li>
      <li>
        <span className={MARK_CLASS.unclear}><Icon name={STATUS.unclear.icon} className="mr-1" />{STATUS.unclear.word}</span> dashed underline
      </li>
      <li>
        <span className={MARK_CLASS.vague}>Vague word</span> dotted underline
      </li>
    </ul>
  );
}

/**
 * @param {{segments: import('../lib/segments.js').Segment[], flashItemId: string|null}} props
 */
export default function RequestView({ segments, flashItemId }) {
  const seen = new Set();

  return (
    <section
      aria-labelledby="request-heading"
      tabIndex={0}
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto"
    >
      <h3 id="request-heading" className="text-base font-semibold text-slate-900">
        Original request
      </h3>
      <div className="mt-2">
        <Legend />
      </div>
      <div className="mt-4 whitespace-pre-wrap break-words text-base leading-8 text-slate-900">
        {segments.map((seg) => {
          if (seg.marks.length === 0) return <Fragment key={seg.start}>{seg.text}</Fragment>;

          const itemId = seg.item?.itemId ?? null;
          const first = itemId !== null && !seen.has(itemId);
          if (itemId !== null) seen.add(itemId);

          const classes = [];
          if (seg.item) {
            classes.push(MARK_CLASS[seg.item.kind]);
            if (seg.vague) classes.push(MARK_CLASS.vagueInItem);
          } else {
            classes.push(MARK_CLASS.vague);
          }
          if (itemId !== null && itemId === flashItemId) classes.push(FLASH);

          const description = describe(seg);
          return (
            <mark
              key={seg.start}
              id={first ? `span-${itemId}` : undefined}
              tabIndex={first ? -1 : undefined}
              title={description}
              aria-label={`"${seg.text}", ${description}`}
              className={classes.join(' ')}
            >
              {seg.text}
            </mark>
          );
        })}
      </div>
    </section>
  );
}
