// Text normalisation for quote matching (Round 1 plan, section 8.3).
//
// Both the request and a proposed quote are normalised the same way before matching:
//   - lower case
//   - smart quotes -> plain quotes, en/em dashes and minus -> "-", ellipsis char -> "..."
//   - non-breaking and other unicode spaces -> space
//   - any run of whitespace collapsed to one space
//
// normalizeWithMap() also returns `map`, where map[i] is the index in the ORIGINAL text of
// normalised character i. The verifier uses it to turn a match back into original character
// positions so the UI can highlight the exact words the client typed.

const CHAR_MAP = {
  '‘': "'", '’': "'", '‚': "'", '‛': "'", '′': "'", '`': "'", '´': "'",
  '“': '"', '”': '"', '„': '"', '‟': '"', '″': '"', '«': '"', '»': '"',
  '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '―': '-', '−': '-',
};

const SPACE_RE = /[\s   -​  　﻿]/;

export function normalizeWithMap(text) {
  const src = String(text ?? '');
  let norm = '';
  const map = [];
  let lastWasSpace = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (SPACE_RE.test(ch)) {
      if (!lastWasSpace) {
        norm += ' ';
        map.push(i);
        lastWasSpace = true;
      }
      continue;
    }
    lastWasSpace = false;
    if (ch === '…') {
      norm += '...';
      map.push(i, i, i);
      continue;
    }
    const mapped = CHAR_MAP[ch] ?? ch.toLowerCase();
    // toLowerCase can change length for a few characters (e.g. "İ"); keep the map aligned.
    for (let k = 0; k < mapped.length; k++) map.push(i);
    norm += mapped;
  }
  return { norm, map };
}

export function normalize(text) {
  return normalizeWithMap(text).norm;
}
