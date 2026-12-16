// Dec 16, 2026: a fresh start for habits, calories and water (once).
// Gone: the old archived habits and all their history (ticks, Perfect Days, streak popups, overrides,
// days off), every meal logged, the daily water log and the fast-food counter.
// Kept: the Habits-tab habits and their ticks, food and water goals, saved foods and meals, weight history,
// and everything in Journal, Money and Planner.
// The wiped data is kept as a hidden copy for 30 days (imp_reset_dec2026_backup) so it can be put back.
import * as store from './store.js';

const DONE = 'reset_dec2026';
const BACKUP = 'reset_dec2026_backup';
const KEEP_MS = 30 * 864e5;

/** Keep only the rows for habits in `ids`, per day; drop days left empty */
function onlyFor(byDay, ids) {
  const out = {};
  for (const [day, row] of Object.entries(byDay || {})) {
    const kept = Object.fromEntries(Object.entries(row || {}).filter(([id]) => ids.has(id)));
    if (Object.keys(kept).length) out[day] = kept;
  }
  return out;
}

export function resetDec2026(now = new Date()) {
  const bk = store.get(BACKUP, null);
  if (bk?.at && now - new Date(bk.at) > KEEP_MS) store.remove(BACKUP);
  if (store.get(DONE)) return false;

  const habits = store.get('habits', []);
  const keep = habits.filter((h) => h.simple && !h.archived);
  const ids = new Set(keep.map((h) => h.id));
  const start = keep.map((h) => h.since).filter(Boolean).sort()[0] || '9999-12-31';
  const log = store.get('log', {}), bonus = store.get('bonus', {});
  const override = store.get('override', {}), excused = store.get('excused', {});
  const food = store.get('food', null);

  // Copy first; if the copy can't be saved (phone storage full), change nothing
  const saved = store.set(BACKUP, {
    at: now.toISOString(),
    habits: habits.filter((h) => !ids.has(h.id)),
    log, bonus, override, excused,
    limit_settled: store.get('limit_settled', null),
    food: food && { entries: food.entries || [], water: food.water || {}, fastFood: food.fastFood || {} },
  });
  if (!saved) return false;

  store.set('habits', keep);
  store.set('log', onlyFor(log, ids));
  store.set('override', onlyFor(override, ids));
  store.set('excused', onlyFor(excused, ids));
  store.remove('limit_settled');
  // Bonuses from the Habits tab's start on, minus streak popups of habits that are gone
  const b = {};
  for (const [day, row] of Object.entries(bonus)) {
    if (day < start) continue;
    const kept = Object.fromEntries(Object.entries(row || {}).filter(([k]) => !k.startsWith('streak:') || ids.has(k.slice(7))));
    if (Object.keys(kept).length) b[day] = kept;
  }
  store.set('bonus', b);
  if (food) store.set('food', { ...food, entries: [], water: {}, fastFood: {} });
  store.set(DONE, now.toISOString());
  return true;
}
