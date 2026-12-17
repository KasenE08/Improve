// Dec 16, 2026: a fresh start for habits, calories and water (once).
// Gone: every habit completion (ticks, Perfect Days, streak popups, overrides, days off), the old archived
// habits, every meal logged, the daily water log and the fast-food counter.
// Kept: the Habits-tab habits themselves (they start over from today), food and water goals, saved foods and
// meals, weight history, and everything in Journal, Money and Planner.
// The wiped data is kept as a hidden copy for 30 days (imp_reset_dec2026_backup) so it can be put back.
// v1 of this reset (live for a few minutes) kept the current habits' ticks; v2 also clears those. If v1
// already ran, v2 keeps its copy and anything logged since it ran.
import * as store from './store.js';
import { dayKey, appNow } from './dates.js';

const DONE = 'reset_dec2026_v2';
const DONE_V1 = 'reset_dec2026';
const BACKUP = 'reset_dec2026_backup';
const KEEP_MS = 30 * 864e5;

const fromDay = (byDay, day) => Object.fromEntries(Object.entries(byDay || {}).filter(([k]) => k >= day));

export function resetDec2026(now = new Date()) {
  const bk = store.get(BACKUP, null);
  if (bk?.at && now - new Date(bk.at) > KEEP_MS) store.remove(BACKUP);
  if (store.get(DONE)) return false;

  const today = dayKey(appNow(now));
  const v1 = store.get(DONE_V1, null); // when v1 ran: it already wiped food and old habits
  const since = v1 ? dayKey(appNow(new Date(v1))) : today;
  const habits = store.get('habits', []);
  const keep = habits.filter((h) => h.simple && !h.archived);
  const log = store.get('log', {}), bonus = store.get('bonus', {});
  const override = store.get('override', {}), excused = store.get('excused', {});
  const food = store.get('food', null);

  // Copy first; if the copy can't be saved (phone storage full), change nothing
  const copy = {
    habits: habits.filter((h) => !keep.includes(h)), keptHabits: keep,
    log, bonus, override, excused,
    limit_settled: store.get('limit_settled', null),
    food: food && { entries: food.entries || [], water: food.water || {}, fastFood: food.fastFood || {} },
  };
  const saved = store.set(BACKUP, v1 && bk ? { ...bk, v2: copy } : { at: now.toISOString(), ...copy });
  if (!saved) return false;

  store.set('habits', keep.map((h) => ({ ...h, since })));
  // After v1, keep what was logged since it ran; otherwise every completion goes
  store.set('log', v1 ? fromDay(log, since) : {});
  store.set('bonus', v1 ? fromDay(bonus, since) : {});
  store.set('override', v1 ? fromDay(override, since) : {});
  store.set('excused', v1 ? fromDay(excused, since) : {});
  store.remove('limit_settled');
  if (food && !v1) store.set('food', { ...food, entries: [], water: {}, fastFood: {} });
  store.set(DONE, now.toISOString());
  return true;
}

// Dec 17, 2026: Money starts over (once). History goes; the accounts start from the bank's balances today
// (Checking $113.85, Savings $1,221.83, Apple Cash $5.86). This week counts as checked in (the paycheck was
// already split by hand), so the first gas-pump check-in opens Monday, Dec 21. Goal, cash back and currency stay.
const MONEY_DONE = 'reset_money_dec2026';
const MONEY_BACKUP = 'reset_money_dec2026_backup';
export const MONEY_START = { checking: 11385, savings: 122183, applecash: 586 };
export const MONEY_CLOSED_WEEK = '2026-12-14';

export function resetMoneyDec2026(now = new Date()) {
  const bk = store.get(MONEY_BACKUP, null);
  if (bk?.at && now - new Date(bk.at) > KEEP_MS) store.remove(MONEY_BACKUP);
  if (store.get(MONEY_DONE)) return false;
  const money = store.get('money', null);
  if (!money?.accounts?.length) { store.set(MONEY_DONE, now.toISOString()); return false; }
  if (!store.set(MONEY_BACKUP, { at: now.toISOString(), money })) return false;
  const since = now.toISOString();
  const accounts = money.accounts.map((a) => (a.id in MONEY_START ? { ...a, start: MONEY_START[a.id], since } : { ...a, since }));
  store.set('money', { ...money, entries: [], reviews: {}, accounts, settings: { ...money.settings, closedWeek: MONEY_CLOSED_WEEK } });
  store.set(MONEY_DONE, now.toISOString());
  return true;
}
