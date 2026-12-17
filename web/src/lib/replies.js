// The user's choice on a conflict from an answer merge (task P3): pure, no DOM. A conflict is a confirmed item that a
// client reply contradicts; the server keeps the original until the user picks (lib/merge.js, rule d).

export const REPLY_CHOSEN_REASON = "You chose the value from the client's reply.";

/**
 * @param {object[]} items  merged items
 * @param {string} id
 * @param {'keep'|'reply'} choice  keep: the original stays and this reply value is not raised again;
 *        reply: the reply quote replaces the original (the next merge re-verifies it against that reply)
 */
export function resolveConflict(items, id, choice) {
  return items.map((it) => {
    if (it.id !== id || !it.conflict) return it;
    const { conflict } = it;
    if (choice === 'reply') {
      return {
        ...it, quote: conflict.quote, span: conflict.span, source: 'reply', replyIndex: conflict.replyIndex,
        conflict: null, reason: REPLY_CHOSEN_REASON, vagueTerms: [], ladder: [],
      };
    }
    return { ...it, conflict: null, dismissedConflicts: [...(it.dismissedConflicts ?? []), conflict.quote] };
  });
}
