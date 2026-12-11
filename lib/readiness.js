// Readiness score (Round 1 plan, section 6.3): Confirmed = 1, Unclear = 0.5, Missing = 0,
// Unverified = 0. It measures checklist coverage, not the quality of the request.

export function readiness(items) {
  const counts = { confirmed: 0, unclear: 0, missing: 0, unverified: 0 };
  for (const it of items) if (it.status in counts) counts[it.status] += 1;
  const total = items.length;
  const score = counts.confirmed + 0.5 * counts.unclear;
  const percent = total ? Math.round((score / total) * 100) : 0;
  const arithmetic = `${counts.confirmed} confirmed × 1 + ${counts.unclear} unclear × 0.5 = ${score} of ${total}`;
  return { ...counts, total, score, percent, arithmetic };
}
