// The editable part of the draft brief (PRD §3 steps 6–7) as one plain object held by App, the functions that
// change it, and toEdits(), which turns it into the `edits` argument of buildBriefMarkdown. Pure, no DOM.
//
// draft = {
//   rows:      [{key, label, original, text}]          original = the client's quote; null for an added point
//   questions: [{id, itemId, rank, sendFirst, original, text, include}]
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
      .map(rowFor),
    questions: (questions ?? []).map(newQuestion),
    added: 0,
  };
}

function newQuestion(q) {
  return { id: q.id, itemId: q.itemId, rank: q.rank, sendFirst: q.sendFirst, original: q.text, text: q.text, include: q.sendFirst };
}

const rowFor = (it) => ({ key: `item-${it.id}`, label: it.label || it.id, original: it.quote, text: it.quote });

/**
 * The draft after an answer merge or a conflict choice, keeping the user's edits.
 * - rows: existing rows stay (an untouched row follows its item's new quote); each item in `changedIds` that is now
 *   confirmed and has no row gets one. A row the user removed comes back only if its item changed.
 * - questions: rebuilt from `questions`; a question keeps the user's text and tick when the same item still asks
 *   the same original question.
 * @param {object} draft
 * @param {object[]} shownItems  from displayItems()
 * @param {object[]} questions   from buildQuestions()
 * @param {string[]} changedIds  items the merge or the choice changed
 */
export function mergeDraft(draft, shownItems, questions, changedIds) {
  const byId = new Map((shownItems ?? []).map((it) => [it.id, it]));
  const rows = draft.rows.map((r) => {
    const it = r.original === null ? null : byId.get(r.key.replace(/^item-/, ''));
    if (!it || it.status !== 'confirmed' || !it.quote || it.quote === r.original) return r;
    return { ...r, original: it.quote, text: r.text === r.original ? it.quote : r.text };
  });
  const keys = new Set(rows.map((r) => r.key));
  for (const id of changedIds ?? []) {
    const it = byId.get(id);
    if (it?.status === 'confirmed' && it.quote && !keys.has(`item-${id}`)) rows.push(rowFor(it));
  }
  const old = draft.questions;
  return {
    ...draft,
    rows,
    questions: (questions ?? []).map((q) => {
      const prev = old.find((p) => p.itemId === q.itemId && p.original === q.text);
      return prev ? { ...newQuestion(q), text: prev.text, include: prev.include } : newQuestion(q);
    }),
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
