// Rule-based vague-word list and the "vagueness ladder" (Round 1 plan, section 6.3).
// Each vague term maps to sharper follow-up questions. Matching is whole-word, case-insensitive,
// on the ORIGINAL text, so positions can be highlighted directly.

export const VAGUE_TERMS = [
  { term: 'modern', ladder: ['Which two or three sites do you like the look of?', 'Light or dark? Animated or static?'] },
  { term: 'quickly', ladder: ['What date does it need to be live?', 'Is that a hard deadline tied to an event?', 'What could be dropped to meet it?'] },
  { term: 'asap', ladder: ['What date does it need to be live?', 'Is that a hard deadline tied to an event?'] },
  { term: 'as soon as possible', ladder: ['What date does it need to be live?', 'Is that a hard deadline tied to an event?'] },
  { term: 'soon', ladder: ['What exact date do you have in mind?'] },
  { term: 'urgent', ladder: ['What is the date, and what happens if it slips?'] },
  { term: 'fast', ladder: ['Fast to build, or fast to load? If a date, which date?'] },
  { term: 'simple', ladder: ['What is the minimum list of pages and features?', 'What should definitely NOT be included?'] },
  { term: 'basic', ladder: ['What is the minimum list of pages and features?'] },
  { term: 'clean', ladder: ['Can you point to a site that feels "clean" to you?'] },
  { term: 'minimal', ladder: ['Can you point to a site that feels minimal to you?'] },
  { term: 'sleek', ladder: ['Can you share one or two sites that feel sleek to you?'] },
  { term: 'professional', ladder: ['Which competitor or brand site looks professional to you?'] },
  { term: 'nice', ladder: ['What would make it "nice" for you: colours, photos, layout?'] },
  { term: 'beautiful', ladder: ['Which sites do you find beautiful, and why?'] },
  { term: 'premium', ladder: ['Which brands feel premium to you?'] },
  { term: 'elegant', ladder: ['Which sites feel elegant to you?'] },
  { term: 'user-friendly', ladder: ['Who are the users, and what is the one thing they must do easily?'] },
  { term: 'user friendly', ladder: ['Who are the users, and what is the one thing they must do easily?'] },
  { term: 'intuitive', ladder: ['What should a first-time visitor be able to do without help?'] },
  { term: 'engaging', ladder: ['What should visitors do on the site: book, buy, contact, read?'] },
  { term: 'good', ladder: ['How will you judge whether it is good: sales, enquiries, looks?'] },
  { term: 'best', ladder: ['Best by which measure?'] },
  { term: 'high quality', ladder: ['What does quality mean here: design, speed, content, code?'] },
  { term: 'some', ladder: ['How many, roughly?'] },
  { term: 'a few', ladder: ['How many exactly?'] },
  { term: 'several', ladder: ['How many exactly?'] },
  { term: 'etc', ladder: ['What else is on the list? Please list every item.'] },
  { term: 'and so on', ladder: ['What else is on the list? Please list every item.'] },
  { term: 'cheap', ladder: ['What budget range do you have in mind?'] },
  { term: 'affordable', ladder: ['What budget range do you have in mind?'] },
  { term: 'reasonable', ladder: ['What budget range do you have in mind?'] },
  { term: 'flexible', ladder: ['Flexible within what range or dates?'] },
  { term: 'scalable', ladder: ['How many visitors, products or users do you expect in a year?'] },
  { term: 'responsive', ladder: ['Which devices matter most: phones, tablets, desktop?'] },
  { term: 'like other sites', ladder: ['Which sites exactly?'] },
  // Round 3: words that come up in app, logo and small business requests.
  { term: 'cute', ladder: ['Can you show one or two logos or designs that feel cute to you?'] },
  { term: 'calm', ladder: ['Which colours or brands feel calm to you?'] },
  { term: 'fancy', ladder: ['What would be too fancy for you? Can you show an example you do not like?'] },
  { term: 'cosy', ladder: ['Can you share a cafe or site that feels cosy to you?'] },
  { term: 'cozy', ladder: ['Can you share a cafe or site that feels cozy to you?'] },
  { term: 'unlimited', ladder: ['How many rounds of changes should the price include?'] },
  { term: 'tight', ladder: ['What is the most you can spend?'] },
  { term: 'stuff', ladder: ['What exactly is included?'] },
  { term: 'things', ladder: ['What exactly is included?'] },
];

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Longest terms first so "as soon as possible" wins over "soon".
const SORTED = [...VAGUE_TERMS].sort((a, b) => b.term.length - a.term.length);

/**
 * Find vague terms in the original text.
 * @returns {{term: string, start: number, end: number, text: string, ladder: string[]}[]} sorted by start,
 *          non-overlapping (longer match wins).
 */
export function findVagueTerms(text) {
  const src = String(text ?? '');
  const found = [];
  for (const entry of SORTED) {
    const pattern = escapeRe(entry.term).replace(/[ -]/g, '[\\s-]+');
    const re = new RegExp(`(?<![\\w-])${pattern}(?![\\w-])`, 'gi');
    let m;
    while ((m = re.exec(src)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      if (found.some((f) => start < f.end && end > f.start)) continue;
      found.push({ term: entry.term, start, end, text: m[0], ladder: entry.ladder });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

/** Vague terms that fall inside a span of the original text (e.g. inside a quote). */
export function vagueTermsInSpan(text, span) {
  if (!span) return [];
  return findVagueTerms(text).filter((v) => v.start >= span.start && v.end <= span.end);
}

export function ladderFor(term) {
  const t = String(term ?? '').toLowerCase().trim();
  return VAGUE_TERMS.find((v) => v.term === t)?.ladder ?? [];
}
