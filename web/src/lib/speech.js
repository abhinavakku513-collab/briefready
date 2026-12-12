// Helpers for dictation (components/VoiceInput.jsx). The browser does the speech recognition; BriefReady only
// receives text.

/** The browser's SpeechRecognition constructor, or null when it has none. */
export function getSpeechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

/**
 * Add a spoken piece to the end of the text, with one space between them. Nothing inside the existing text
 * changes: only spaces at its very end are replaced. A line break at the end stays and needs no space.
 */
export function appendTranscript(existingText, chunk) {
  const existing = String(existingText ?? '');
  const piece = String(chunk ?? '').replace(/\s+/g, ' ').trim();
  if (!piece) return existing;
  const base = existing.replace(/[ \t]+$/, '');
  return base === '' || base.endsWith('\n') ? base + piece : `${base} ${piece}`;
}

const SERVICE_ERROR = "Could not reach the browser's speech service. Check your connection and try again, or type the request.";
const ERROR_MESSAGES = {
  'not-allowed': "Microphone is blocked. Allow it in the browser's address bar and try again.",
  'no-speech': 'No speech heard. Try again.',
  network: SERVICE_ERROR,
  'service-not-allowed': SERVICE_ERROR,
};

/** A message for a SpeechRecognition error code. */
export function speechErrorMessage(code) {
  return ERROR_MESSAGES[code] ?? 'Voice input stopped working. Try again, or type the request.';
}
