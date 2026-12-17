import Icon from './Icon.jsx';

/**
 * @param {{message: string, health: {offline: boolean}|null, onRetry?: () => void, headingRef?: React.Ref<HTMLHeadingElement>}} props
 */
export default function ErrorPanel({ message, health, onRetry, headingRef }) {
  return (
    <section role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-5 text-rose-900">
      <h2 ref={headingRef} tabIndex={-1} className="flex scroll-mt-4 gap-2 font-semibold">
        <Icon name="warning" className="mt-1" /> The request could not be analysed
      </h2>
      <p className="mt-1">{message}</p>
      {health && !health.offline && (
        <p className="mt-1">
          If this keeps happening, BriefReady also has an offline mode: rule-based labelling, no AI model. Whoever runs the
          server can switch it on with LLM_PROVIDER=fake.
        </p>
      )}
      {/* Left out when the input itself is wrong: sending it again would fail the same way. */}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 min-h-11 rounded-lg bg-rose-800 px-4 py-2 font-semibold text-white hover:bg-rose-900"
        >
          Retry
        </button>
      )}
    </section>
  );
}
