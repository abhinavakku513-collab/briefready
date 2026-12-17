// Project type detection by weighted keywords (Round 3 spec, improvement 2). Pure and deterministic; browser-safe.
//
// How a type is chosen:
// 1. Each type has keywords with a weight: STRONG (3), MEDIUM (2) or WEAK (1). A keyword counts once per request,
//    however often it appears. Longer keywords are matched first and claim their words ("mobile app" before "app",
//    "online shop" before "shop"), so one piece of text never scores twice.
// 2. A keyword that is the thing asked for ("need a logo", "build an app", "want a tiny 1 page site") gets
//    OBJECT_BONUS. This is what separates "logo for our cafe" (branding) from "website for our cafe" (restaurant),
//    and "landing page for our app launch" (website) from "app for our shop" (mobile app).
// 3. Restaurant is a website for a small local business. So it only counts when the request names a site or a
//    restaurant feature (menu, table booking, ...), and once it has a strong hit, it also gets the website points.
//    "Please make something for our cafe" stays generic; "need a website for my nail salon" becomes restaurant.
//    "repair" and "workshop" are strong only next to a business word ("bike repair", "repair shop").
// 4. Generic has its own keywords (CRM, DNS, Wi-Fi, ...) so an IT job that mentions "website" in passing goes there.
// 5. The best type wins only with at least MIN_SCORE points and MARGIN points ahead of the next type. Otherwise the
//    generic checklist is used and no reasons are shown.
//
// Reasons are the client's own words: slices of the request at the match, re-checked with verifyQuote.

import { verifyQuote } from './verifier.js';

export const STRONG = 3;
export const MEDIUM = 2;
export const WEAK = 1;
export const OBJECT_BONUS = 2;
export const MIN_SCORE = 2;
export const MARGIN = 2;
export const MAX_REASONS = 3;

const kw = (weight, words, extra = {}) => words.map((word) => ({ word, weight, ...extra }));

// "construction site", "job site", ... are not websites (kept from the Round 2 rule).
const NON_WEB_BEFORE_SITE = 'construction|building|job|work|camp|camping|dig|excavation|crash|scene|historic|archaeological';

export const TYPE_KEYWORDS = {
  website: [
    ...kw(STRONG, ['landing page', 'online store', 'online shop', 'e-commerce', 'ecommerce', 'web app']),
    ...kw(MEDIUM, ['website', 'websites', 'web site', 'web page', 'webpage', 'homepage', 'home page', 'site',
      'wordpress', 'shopify', 'wix', 'squarespace', 'webflow']),
  ],
  mobile_app: [
    ...kw(STRONG, ['mobile app', 'app', 'apps', 'android', 'ios', 'play store', 'google play', 'app store', 'apk']),
    ...kw(MEDIUM, ['from their phones', 'from their phone', 'on their phones', 'on their phone', 'on phones']),
    ...kw(WEAK, ['mobile', 'iphone', 'push notification', 'push notifications', 'push reminders']),
  ],
  branding: [
    ...kw(STRONG, ['logo', 'logos', 'branding', 'rebrand', 'rebranding', 'brand kit', 'brand identity', 'brand book',
      'visual identity']),
    ...kw(WEAK, ['brand', 'tagline', 'colour palette', 'color palette', 'fonts', 'visiting card', 'business card',
      'packaging', 'labels', 'signboard', 'letterhead']),
  ],
  restaurant: [
    // `feature: true` = a thing the site should have, enough on its own to make it a site request.
    ...kw(STRONG, ['menu', 'table booking', 'opening hours', 'timings', 'enquiry form', 'inquiry form'], { feature: true }),
    ...kw(STRONG, ['restaurant', 'cafe', 'café', 'bakery', 'salon', 'clinic']),
    // Strong only next to a business word ("bike repair", "repair shop", "repair services", "car workshop"),
    // weak otherwise, so "please repair our website" stays a website.
    ...kw(STRONG, ['repair', 'workshop'], { needsBusinessWord: true }),
    ...kw(WEAK, ['shop', 'catering', 'takeaway', 'parlour', 'food']),
  ],
  generic: [
    ...kw(STRONG, ['crm', 'erp', 'dns', 'mx', 'mx records', 'email hosting', 'outlook', 'cloudflare', 'subdomain',
      'wi-fi', 'wifi', 'printer', 'router', 'cctv', 'laptop', 'laptops', 'desktop', 'desktops', 'pc', 'pcs']),
    ...kw(WEAK, ['email', 'emails', 'network', 'server']),
  ],
};

export const DETECTABLE_TYPES = Object.keys(TYPE_KEYWORDS);

// Words that make "repair" or "workshop" name a business, when they are the word right before or after it.
const BUSINESS_WORD_RE = /^(?:shop|shops|services?|centre|center|store|garage|bikes?|cycles?|cars?|auto|scooters?|mobiles?|phones?|laptops?|computers?|watch(?:es)?|shoes?|appliances?|tv|ac|furniture|repairs?|workshop)$/i;

/** The word just before and just after [start, end), skipping a possessive "'s" ("Bala's Bike Repair"). */
function nextToBusinessWord(text, start, end) {
  const before = /([\p{L}]+)(?:'s)?[\s-]+$/u.exec(text.slice(Math.max(0, start - 40), start))?.[1];
  const after = /^[\s-]+([\p{L}]+)/u.exec(text.slice(end, end + 40))?.[1];
  return [before, after].some((w) => w && BUSINESS_WORD_RE.test(w));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole words, case-insensitive. A hyphen after the word is allowed ("Android-only"), a letter is not. */
function keywordRe(word) {
  const body = escapeRe(word).replace(/ /g, '\\s+');
  if (word === 'site') return new RegExp(`(?<![\\p{L}\\p{N}_-])(?<!(?<![\\p{L}\\p{N}_-])(?:${NON_WEB_BEFORE_SITE})[\\s-]+)site(?![\\p{L}\\p{N}_])`, 'giu');
  return new RegExp(`(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])`, 'giu');
}

// "need a", "want a tiny 1 page", "build an iOS and Android", "looking for a" ... right before the keyword.
const VERBS = 'need|needs|want|wants|build|make|create|design|develop|redo|redesign|repair|fix|update|set\\s+up|get|looking\\s+for|require|start';
const STOP = 'for|to|with|of|in|on|by|at|from|that|which|so|but|because';
const FILLER = `(?:(?!(?:${STOP})\\b)[\\p{L}\\p{N}'&-]+\\s+){0,4}`;
const OBJECT_RE = new RegExp(`(?<![\\p{L}])(?:${VERBS})\\s+${FILLER}$`, 'iu');

function isObject(text, start) {
  const before = text.slice(Math.max(0, start - 80), start);
  return OBJECT_RE.test(before);
}

const ALL = DETECTABLE_TYPES
  .flatMap((type) => TYPE_KEYWORDS[type].map((k) => ({ ...k, type, re: keywordRe(k.word) })))
  .sort((a, b) => b.word.length - a.word.length);

/** Every keyword hit, longest keywords first, never two hits on the same characters. */
function findHits(text) {
  const taken = [];
  const hits = [];
  for (const k of ALL) {
    k.re.lastIndex = 0;
    for (const m of text.matchAll(k.re)) {
      const start = m.index;
      const end = start + m[0].length;
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      taken.push([start, end]);
      const weight = k.needsBusinessWord && !nextToBusinessWord(text, start, end) ? WEAK : k.weight;
      hits.push({ type: k.type, word: k.word, weight, feature: Boolean(k.feature), start, end, object: isObject(text, start) });
    }
  }
  return hits;
}

/** One entry per keyword: the first occurrence, or the first one that is the object of a request verb. */
function bestPerKeyword(hits) {
  const byWord = new Map();
  for (const h of [...hits].sort((a, b) => a.start - b.start)) {
    const seen = byWord.get(h.word);
    // Prefer the occurrence that scores more: a strong "repair" (next to a business word), then an object of a verb.
    if (!seen || h.weight > seen.weight || (h.weight === seen.weight && !seen.object && h.object)) byWord.set(h.word, h);
  }
  return [...byWord.values()].map((h) => ({ ...h, points: h.weight + (h.object ? OBJECT_BONUS : 0) }));
}

const sum = (list) => list.reduce((n, h) => n + h.points, 0);

/**
 * @param {string} text
 * @returns {{
 *   type: 'website'|'mobile_app'|'branding'|'restaurant'|'generic',
 *   fallback: boolean,                       // true when no type was clearly ahead
 *   scores: Record<string, number>,
 *   reasons: {keyword: string, quote: string, span: {start: number, end: number}}[],
 * }}
 */
export function detectType(text) {
  const src = String(text ?? '');
  const hits = bestPerKeyword(findHits(src));
  const of = (type) => hits.filter((h) => h.type === type);

  const scores = Object.fromEntries(DETECTABLE_TYPES.map((t) => [t, sum(of(t))]));
  const rest = of('restaurant');
  const hasSite = of('website').length > 0 || rest.some((h) => h.feature);
  if (!hasSite) scores.restaurant = 0;
  else if (rest.some((h) => h.weight === STRONG)) scores.restaurant += scores.website;

  const ranked = [...DETECTABLE_TYPES].sort((a, b) => scores[b] - scores[a] || DETECTABLE_TYPES.indexOf(a) - DETECTABLE_TYPES.indexOf(b));
  const [top, second] = ranked;
  const clear = scores[top] >= MIN_SCORE && scores[top] - scores[second] >= MARGIN;
  if (!clear) return { type: 'generic', fallback: true, scores, reasons: [] };

  const reasons = of(top)
    .sort((a, b) => b.points - a.points || a.start - b.start)
    .slice(0, MAX_REASONS)
    .map((h) => ({ keyword: h.word, quote: src.slice(h.start, h.end), span: { start: h.start, end: h.end } }))
    // Same check as every other quote: the reason must be found in the request, at its own span.
    .filter((r) => {
      const v = verifyQuote(src, r.quote);
      return v.ok && src.slice(r.span.start, r.span.end) === r.quote;
    });
  return { type: top, fallback: false, scores, reasons };
}
