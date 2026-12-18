// Highlight segments for the original request (docs/product/DESIGN.md §3). Pure, no DOM.
//
// Offsets are JavaScript string indices (UTF-16 code units), exactly what the API returns, so the text is
// only ever cut with String#slice. Never convert with Array.from / [...text]: that counts code points and
// would shift every mark after an emoji.
//
// Two layers:
//   item marks  (kind confirmed | unclear): clipped against each other. Sorted by start, longer first on the
//               same start; a later mark that overlaps keeps only the part after the earlier one ends, and a
//               fully covered mark is dropped.
//   vague marks (kind vague): clipped against each other the same way, but NOT against item marks. A vague
//               word inside a quoted phrase stays as an extra flag (`segment.vague`) on that segment.
// Then a single sweep over both sorted, non-overlapping layers cuts the text into segments.

const ITEM_KINDS = new Set(['confirmed', 'unclear']);

/**
 * @typedef {{start: number, end: number, kind: 'confirmed'|'unclear'|'vague', itemId: string|null, label: string}} Mark
 * @typedef {{text: string, start: number, end: number, marks: Mark[], item: Mark|null, vague: Mark|null}} Segment
 */

function sanitize(mark, length) {
  if (!mark || typeof mark !== 'object') return null;
  if (!ITEM_KINDS.has(mark.kind) && mark.kind !== 'vague') return null;
  const { start, end } = mark;
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
  const s = Math.max(0, start);
  const e = Math.min(length, end);
  return s < e ? { mark, start: s, end: e } : null;
}

/** Sort one layer and clip overlaps. Returns [{mark, start, end}] sorted and non-overlapping. */
function clipLayer(entries) {
  const sorted = [...entries].sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const out = [];
  let cursor = 0;
  for (const e of sorted) {
    const start = Math.max(e.start, cursor);
    if (start >= e.end) continue; // fully covered by an earlier/longer mark
    out.push({ mark: e.mark, start, end: e.end });
    cursor = e.end;
  }
  return out;
}

/**
 * @param {string} text
 * @param {Mark[]} marks
 * @returns {Segment[]} ordered, non-overlapping, covering the whole text
 */
export function buildSegments(text, marks) {
  const src = String(text ?? '');
  const length = src.length;
  if (!length) return [];

  const items = [];
  const vagues = [];
  for (const m of marks ?? []) {
    const e = sanitize(m, length);
    if (e) (e.mark.kind === 'vague' ? vagues : items).push(e);
  }
  const itemLayer = clipLayer(items);
  const vagueLayer = clipLayer(vagues);

  const segments = [];
  let i = 0;
  let v = 0;
  let pos = 0;
  while (pos < length) {
    while (i < itemLayer.length && itemLayer[i].end <= pos) i += 1;
    while (v < vagueLayer.length && vagueLayer[v].end <= pos) v += 1;
    const it = itemLayer[i];
    const vg = vagueLayer[v];
    const item = it && it.start <= pos ? it : null;
    const vague = vg && vg.start <= pos ? vg : null;

    // The segment ends at the next place where either layer starts or stops a mark.
    let next = length;
    if (it) next = Math.min(next, item ? it.end : it.start);
    if (vg) next = Math.min(next, vague ? vg.end : vg.start);

    const active = [item?.mark, vague?.mark].filter(Boolean);
    segments.push({
      text: src.slice(pos, next),
      start: pos,
      end: next,
      marks: active,
      item: item ? item.mark : null,
      vague: vague ? vague.mark : null,
    });
    pos = next;
  }
  return segments;
}
