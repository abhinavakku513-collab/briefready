import { useEffect, useState } from 'react';
import { fetchHealth } from '../api.js';

function ProviderBadge({ health }) {
  if (!health) return null;
  if (health.offline) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900 ring-1 ring-inset ring-amber-300"
        title="Rule-based analysis on the server. No AI model is used."
      >
        <span aria-hidden="true">●</span>
        Offline mode
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700 ring-1 ring-inset ring-slate-300"
      title="AI model used for analysis"
    >
      <span className="sr-only">Model: </span>
      {health.model}
    </span>
  );
}

export default function Header() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    const ac = new AbortController();
    fetchHealth({ signal: ac.signal }).then((h) => {
      if (!ac.signal.aborted) setHealth(h);
    });
    return () => ac.abort();
  }, []);

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">BriefReady</h1>
          <p className="text-slate-700">Every line traces back to what the client said</p>
        </div>
        <ProviderBadge health={health} />
      </div>
    </header>
  );
}
