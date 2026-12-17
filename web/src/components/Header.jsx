import Icon from './Icon.jsx';

export const NO_LOGIN_TEXT = 'No login needed. Nothing is saved on our server.';

function ProviderBadge({ health }) {
  if (!health) return null;
  if (health.offline) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900 ring-1 ring-inset ring-amber-300 print:hidden"
        title="Rule-based analysis on the server. No AI model is used."
      >
        <Icon name="dot" />
        Offline mode
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-300 print:hidden"
      title="AI model used for analysis"
    >
      <span className="sr-only">Model: </span>
      {health.model}
    </span>
  );
}

function OfflineBanner() {
  return (
    <div className="border-b border-amber-300 bg-amber-50 print:hidden">
      <p className="mx-auto max-w-7xl px-4 py-2 text-sm text-amber-900">
        Offline mode: rule-based labelling, no AI model.
      </p>
    </div>
  );
}

/**
 * @param {{health: {offline: boolean, model: string}|null, children?: React.ReactNode}} props
 *        health is null until /api/health answers; children = the fixed notice
 */
export default function Header({ health, children }) {
  return (
    <header>
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">BriefReady</h1>
            <p className="text-slate-800">Every line traces back to what the client said</p>
            <p className="mt-1 text-sm font-medium text-slate-800">{NO_LOGIN_TEXT}</p>
          </div>
          <ProviderBadge health={health} />
        </div>
      </div>
      {children}
      {health?.offline && <OfflineBanner />}
    </header>
  );
}
