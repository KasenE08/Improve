// Weigh-ins: the hanging scale on the Food table. Pure helpers (no storage) so they can be tested.
// A weigh-in is { date: 'YYYY-MM-DD' (food day), lb }.

export const MIN_LB = 50, MAX_LB = 600;
export const round1 = (n) => Math.round(n * 10) / 10;
export const clampLb = (n) => round1(Math.max(MIN_LB, Math.min(MAX_LB, n)));
export const fmtLb = (n) => round1(n).toFixed(1);

// Pulling the pan: start at `base`. Down is heavier, up is lighter.
// The first 100 px move 0.2 lb per 5 px (fine, for the usual day-to-day change); past that, 1 lb per 5 px.
export const FINE_PX = 100;
export function pullToLb(base, dy) {
  const a = Math.abs(dy);
  const steps = Math.floor(Math.min(a, FINE_PX) / 5) * 0.2 + Math.floor(Math.max(0, a - FINE_PX) / 5);
  return clampLb(base + Math.sign(dy) * steps);
}

/** The newest weigh-in on or before `date` (undefined if none) */
export const latestOnOrBefore = (list, date) => [...list].reverse().find((w) => w.date <= date);

/** Change from the weigh-in about `days` back (the newest one at or before then) to the newest on or before `date`.
 *  null when there is nothing that old to compare with. */
export function changeOver(list, date, days, addDays) {
  const now = latestOnOrBefore(list, date);
  const then = latestOnOrBefore(list, addDays(date, -days));
  if (!now || !then || then.date === now.date) return null;
  return round1(now.lb - then.lb);
}
