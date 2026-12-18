// The user's choice on a conflict from an answer merge (task P3): pure, no DOM. A conflict is a confirmed item that a
// client reply contradicts; the server keeps the original until the user picks (lib/merge.js, rule d).

export const REPLY_CHOSEN_REASON = "You chose the value from the client's reply.";

/**
 * Conflicts still open, read from the items themselves, so they survive a page refresh.
 * @param {object[]} shownItems  from displayItems(), which drops a conflict whose quote is not in its reply
 */
export function openConflicts(shownItems) {
  return (shownItems ?? []).filter((it) => it.conflict).map((it) => ({
    id: it.id,
    label: it.label || it.id,
    original: { quote: it.quote, source: it.source, replyIndex: it.replyIndex },
    reply: { quote: it.conflict.quote, source: 'reply', replyIndex: it.conflict.replyIndex },
  }));
}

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
