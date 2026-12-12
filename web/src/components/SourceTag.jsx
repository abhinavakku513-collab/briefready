import Icon from './Icon.jsx';

/** Who wrote this text: the client (exact quote) or the user. Icon + words, never colour alone. */
export default function SourceTag({ addedByYou, id }) {
  return (
    <span
      id={id}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${
        addedByYou ? 'bg-amber-50 text-amber-900 ring-amber-300' : 'bg-emerald-50 text-emerald-800 ring-emerald-300'
      }`}
    >
      <Icon name={addedByYou ? 'pencil' : 'quote'} />
      {addedByYou ? 'added by you' : "client's words"}
    </span>
  );
}
