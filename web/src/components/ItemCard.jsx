import Icon from './Icon.jsx';
import StatusBadge from './StatusBadge.jsx';
import { STATUS } from '../lib/status.js';

/**
 * @param {{item: object, provider: string, canShow: boolean, onShow: (itemId: string) => void}} props
 *        provider = who labelled this result: 'fake' is the offline rules, anything else is a model
 */
export default function ItemCard({ item, provider, canShow, onShow }) {
  const { id, label, status, quote, reason, ladder = [], warning, source, replyIndex, conflict } = item;
  const fromReply = source === 'reply' && Number.isInteger(replyIndex);
  const quoted = (status === 'confirmed' || status === 'unclear') && typeof quote === 'string' && quote.length > 0;
  const headingId = `item-${id}-label`;

  return (
    <article aria-labelledby={headingId} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={status} />
        <h4 id={headingId} className="font-semibold text-slate-900">
          {label || id}
        </h4>
      </div>

      {quoted && (
        <figure className="mt-3">
          <figcaption className="text-xs font-medium uppercase tracking-wide text-slate-600">
            {fromReply ? `Client's words, from reply ${replyIndex + 1}` : "Client's words"}
          </figcaption>
          <blockquote className={`mt-1 border-l-4 pl-3 text-slate-900 ${STATUS[status].quote}`}>“{quote}”</blockquote>
        </figure>
      )}

      {quoted && conflict?.quote && (
        <p className="mt-3 flex gap-2 rounded-md bg-amber-50 p-2 text-sm text-amber-900">
          <Icon name="warning" className="mt-0.75" />
          <span>
            <span className="font-medium">Conflict:</span> {`reply ${conflict.replyIndex + 1} says “${conflict.quote}”. Pick one under What changed.`}
          </span>
        </p>
      )}

      {status === 'unverified' && warning && (
        <p className="mt-3 flex gap-2 rounded-md bg-rose-50 p-2 text-sm text-rose-800">
          <Icon name="warning" className="mt-0.75" />
          <span>
            <span className="sr-only">Warning: </span>
            {warning}
          </span>
        </p>
      )}

      {reason && (
        <p className="mt-3 text-sm text-slate-800">
          <span className="font-medium">Why this label:</span> {reason}{' '}
          <span className="text-xs text-slate-600">({provider === 'fake' ? 'rule-based reason' : 'model reasoning'}, not verified)</span>
        </p>
      )}

      {ladder.length > 0 && (
        <div className="mt-3">
          <h5 className="text-sm font-medium text-slate-900">Sharper questions</h5>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-800">
            {ladder.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      )}

      {canShow && (
        <button
          type="button"
          onClick={() => onShow(id)}
          className="mt-3 text-sm font-medium text-sky-800 underline underline-offset-2 hover:text-sky-950"
        >
          Show in request<span className="sr-only">: {label || id}</span>
        </button>
      )}
    </article>
  );
}
