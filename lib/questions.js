// Client questions (ARCHITECTURE §5, CLAUDE.md rule 4). Deterministic: built only from the
// checklist and the vague-word ladder, never written by the model. The model's quote appears only
// for unclear items, which have passed the verifier by the time questions are built.

import { ladderFor } from './vagueTerms.js';

export const SEND_FIRST = 5;

function itemVagueTerms(item) {
  const terms = item.vagueTerms ?? item.vague_terms ?? [];
  return terms.map((t) => (typeof t === 'string' ? t : t?.term)).filter(Boolean);
}

function questionText(item, entry) {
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
    .filter((it) => it.status !== 'confirmed' && order.has(it.id))
    .map((it) => ({ item: it, entry: checklist[order.get(it.id)] }))
    .sort((a, b) => a.entry.priority - b.entry.priority || order.get(a.item.id) - order.get(b.item.id))
    .map(({ item, entry }, i) => ({
      id: `q${i + 1}`,
      itemId: item.id,
      rank: i + 1,
      sendFirst: i < SEND_FIRST,
      text: questionText(item, entry),
    }));
}
