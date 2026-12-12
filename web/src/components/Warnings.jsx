import Icon from './Icon.jsx';

/** Warnings from the server about this analysis (language, injected instructions, offline fallback). */
export default function Warnings({ warnings }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {warnings.map((w) => (
        <li key={w} className="flex gap-2">
          <Icon name="warning" className="mt-0.75" />
          <span>
            <span className="sr-only">Warning: </span>
            {w}
          </span>
        </li>
      ))}
    </ul>
  );
}
