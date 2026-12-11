import { STATUS } from '../lib/status.js';

export default function StatusBadge({ status }) {
  const s = STATUS[status] ?? STATUS.missing;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold ring-1 ring-inset ${s.badge}`}
    >
      <span aria-hidden="true">{s.icon}</span>
      {s.word}
    </span>
  );
}
