import { useState } from 'react';
import Icon from './Icon.jsx';
import ItemCard from './ItemCard.jsx';
import { STATUS, STATUS_ORDER } from '../lib/status.js';
import { countByStatus } from '../lib/items.js';

const FILTERS = ['all', ...STATUS_ORDER];

/**
 * @param {{items: object[], provider: string, locatableIds: Set<string>, onShow: (itemId: string) => void}} props
 */
export default function ItemList({ items, provider, locatableIds, onShow }) {
  const [filter, setFilter] = useState('all');
  const counts = countByStatus(items);
  const shown = filter === 'all' ? items : items.filter((it) => it.status === filter);

  return (
    <section aria-labelledby="items-heading" className="rounded-xl border border-slate-200 bg-slate-50 p-5">
      <h3 id="items-heading" className="text-base font-semibold text-slate-900">
        Checklist
      </h3>

      <div role="group" aria-label="Filter items by status" className="mt-3 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const pressed = filter === f;
          const s = STATUS[f];
          return (
            <button
              key={f}
              type="button"
              aria-pressed={pressed}
              onClick={() => setFilter(f)}
              className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${
                pressed ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-800 ring-slate-300 hover:bg-slate-100'
              }`}
            >
              {s && <Icon name={s.icon} className="mr-1" />}
              {s ? s.word : 'All'} ({counts[f]})
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-slate-800">No items with this status.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {shown.map((it) => (
            <li key={it.id}>
              <ItemCard item={it} provider={provider} canShow={locatableIds.has(it.id)} onShow={onShow} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
