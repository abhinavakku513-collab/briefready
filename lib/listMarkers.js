// List markers: the "8)", "8.", "8 -" or "(8)" that numbers a line. The number only orders the list, so it must
// never be read as a value (a page count, an amount, a date).

// At the start of the text or of a line, at most 2 digits, followed by a space and more text on the same line.
// "8 - 10 pages" and "5 - $9" are ranges, so a dash followed by a number or a currency sign is not a marker.
const MARKER_RE = /(^|\n)([^\S\n]*)(\(\d{1,2}\)|\d{1,2}[.)]|\d{1,2}[^\S\n]+[-–—](?![^\S\n]*[\d$₹€£]))(?=[^\S\n]+\S)/g;

/** The text with its list markers replaced by spaces. Same length, so offsets and slices of the rest stay exact. */
export function maskListMarkers(text) {
  return String(text ?? '').replace(MARKER_RE, (m, lineStart, indent, marker) => lineStart + indent + ' '.repeat(marker.length));
}
