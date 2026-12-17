// Client questions (ARCHITECTURE §5, CLAUDE.md rule 4). Deterministic: built only from the
// checklist and the vague-word ladder, never written by the model. The model's quote appears only
// for unclear items, which have passed the verifier by the time questions are built. After an answer merge, a
// confirmed item with a conflict gets one question built from its two verified quotes (request and reply).

import { ladderFor } from './vagueTerms.js';

export const SEND_FIRST = 5;

function itemVagueTerms(item) {
  const terms = item.vagueTerms ?? item.vague_terms ?? [];
  return terms.map((t) => (typeof t === 'string' ? t : t?.term)).filter(Boolean);
}

/** A confirmed item that a client reply contradicts, still waiting for the user to pick (lib/merge.js). */
export const hasConflict = (item) => item.status === 'confirmed' && typeof item.conflict?.quote === 'string' && Boolean(item.quote);

function questionText(item, entry) {
  if (hasConflict(item)) return `Earlier you said "${item.quote}", now "${item.conflict.quote}". Which is correct?`;
  if (item.status === 'unclear' && item.quote) {
    const lines = [...new Set(itemVagueTerms(item).flatMap((t) => ladderFor(t)))];
    const ask = lines.length ? lines.join(' ') : entry.question;
    return `You wrote "${item.quote}". ${ask}`;
  }
  return entry.question;
}

/**
 * @param {{id: string, status: string, quote?: string|null, vagueTerms?: string[], vague_terms?: string[]}[]} items
 * @param {{id: string, priority: number, question: string}[]} checklist
 * @returns {{id: string, itemId: string, rank: number, sendFirst: boolean, text: string}[]}
 */
export function buildQuestions(items, checklist) {
  const order = new Map(checklist.map((c, i) => [c.id, i]));
  return items
    .filter((it) => (it.status !== 'confirmed' || hasConflict(it)) && order.has(it.id))
    .map((it) => ({ item: it, entry: checklist[order.get(it.id)] }))
    // Conflicts first: the brief states something the client has since contradicted.
    .sort((a, b) => hasConflict(b.item) - hasConflict(a.item) || a.entry.priority - b.entry.priority || order.get(a.item.id) - order.get(b.item.id))
    .map(({ item, entry }, i) => ({
      id: `q${i + 1}`,
      itemId: item.id,
      rank: i + 1,
      sendFirst: i < SEND_FIRST,
      text: questionText(item, entry),
    }));
}
