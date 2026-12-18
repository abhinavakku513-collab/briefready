/** Privacy and over-trust copy (docs/engineering/SECURITY.md). Screen only: the printed page goes to the client. */
export default function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white print:hidden">
      <div className="mx-auto max-w-7xl space-y-1 px-4 py-4 text-sm text-slate-800">
        <p>
          No account. BriefReady stores nothing after you close the page. In model mode the text is sent to Anthropic's API
          to be labelled; Anthropic handles it under its{' '}
          {/* A new tab, because leaving the page would lose the brief: nothing is stored. */}
          <a
            href="https://www.anthropic.com/legal/commercial-terms"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-sky-800 underline underline-offset-2 hover:text-sky-950"
          >
            Commercial Terms<span className="sr-only"> (opens in a new tab)</span>
          </a>
          , not its consumer privacy policy.
        </p>
        <p>
          Voice input uses your browser's speech service, which may send audio to its provider. BriefReady itself never
          receives or stores audio.
        </p>
        <p>Labels can be wrong. Check Unclear and Unverified points before relying on them.</p>
      </div>
    </footer>
  );
}
