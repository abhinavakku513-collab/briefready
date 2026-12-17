import { Component } from 'react';
import { clearSession } from '../lib/session.js';

export const CRASH_TEXT = 'Something went wrong on this page. Start over to try again.';

/**
 * Last line of defence (Round 3 P5): if rendering throws, show a plain message instead of a blank page. The error
 * itself is never shown. Start over clears the saved session before reloading, so a refresh cannot restore the
 * state that broke the page.
 */
export default class CrashScreen extends Component {
  constructor(props) {
    super(props);
    this.state = { crashed: false };
  }

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  startOver = () => {
    clearSession();
    window.location?.reload();
  };

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-slate-900">
        <h1 className="text-2xl font-bold">BriefReady</h1>
        <p role="alert" className="mt-4">{CRASH_TEXT}</p>
        <button
          type="button"
          onClick={this.startOver}
          className="mt-4 min-h-11 rounded-lg bg-slate-900 px-5 py-2.5 font-semibold text-white hover:bg-slate-700"
        >
          Start over
        </button>
      </main>
    );
  }
}
