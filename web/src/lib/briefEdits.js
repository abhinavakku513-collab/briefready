// The editable part of the draft brief (PRD §3 steps 6–7) as one plain object held by App, the functions that
// change it, and toEdits(), which turns it into the `edits` argument of buildBriefMarkdown. Pure, no DOM.
//
// draft = {
//   rows:      [{key, label, original, text}]          original = the client's quote; null for an added point
//   questions: [{id, rank, sendFirst, original, text, include}]
//   added:     number of points added so far (for unique keys)
// }

export const ADDED_POINT_LABEL = 'Added point';

/**
 * @param {object[]} shownItems items from displayItems(), so a confirmed item's quote is the request text
 * @param {object[]} questions  from buildQuestions()
 */
export function createDraft(shownItems, questions) {
  return {
    rows: (shownItems ?? [])
      .filter((it) => it.status === 'confirmed' && it.quote)
      .map((it) => ({ key: `item-${it.id}`, label: it.label || it.id, original: it.quote, text: it.quote })),
    questions: (questions ?? []).map((q) => ({
      id: q.id, rank: q.rank, sendFirst: q.sendFirst, original: q.text, text: q.text, include: q.sendFirst,
    })),
    added: 0,
  };
}

/** Rows and questions: anything that is not exactly the original text was typed by the user. */
export const isAddedByYou = (entry) => entry.original === null || entry.text !== entry.original;

const mapRow = (draft, key, fn) => ({ ...draft, rows: draft.rows.map((r) => (r.key === key ? fn(r) : r)) });
const mapQuestion = (draft, id, fn) => ({ ...draft, questions: draft.questions.map((q) => (q.id === id ? fn(q) : q)) });

export const changeRow = (draft, key, text) => mapRow(draft, key, (r) => ({ ...r, text }));
export const resetRow = (draft, key) => mapRow(draft, key, (r) => ({ ...r, text: r.original ?? '' }));
export const removeRow = (draft, key) => ({ ...draft, rows: draft.rows.filter((r) => r.key !== key) });

export function addPoint(draft) {
  const added = draft.added + 1;
  return { ...draft, added, rows: [...draft.rows, { key: `added-${added}`, label: ADDED_POINT_LABEL, original: null, text: '' }] };
}

export const changeQuestion = (draft, id, text) => mapQuestion(draft, id, (q) => ({ ...q, text }));
export const toggleQuestion = (draft, id) => mapQuestion(draft, id, (q) => ({ ...q, include: !q.include }));

/** Ticked questions with some text, in rank order. */
export const includedQuestions = (draft) => draft.questions.filter((q) => q.include && q.text.trim());

/** The `edits` argument of buildBriefMarkdown. An added point has no checklist label (DESIGN §5). */
export function toEdits(draft) {
  return {
    rows: draft.rows.map((r) => ({ label: r.original === null ? '' : r.label, text: r.text, addedByYou: isAddedByYou(r) })),
    questions: includedQuestions(draft).map((q) => ({ text: q.text, include: true, addedByYou: isAddedByYou(q) })),
  };
}
