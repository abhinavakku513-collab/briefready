import Icon from './Icon.jsx';
import { NOTICE } from '../../../lib/brief.js';

export default function Notice() {
  return (
    <div role="note" className="border-b border-sky-200 bg-sky-50">
      <p className="mx-auto flex max-w-7xl gap-2 px-4 py-2 text-sm text-sky-950">
        <Icon name="info" className="mt-0.75" />
        <span>{NOTICE}</span>
      </p>
    </div>
  );
}
