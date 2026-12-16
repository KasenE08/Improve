// Run: node tests/reset.test.mjs  (Dec 16, 2026 one-time reset: every habit completion, old habits, meals, water log go;
// the current habits, goals, foods and weight stay)
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => delete mem[k],
  key: (i) => Object.keys(mem)[i], get length() { return Object.keys(mem).length; },
};
const J = (p) => new URL('../js/' + p, import.meta.url).href;
const store = await import(J('store.js'));
const { resetDec2026 } = await import(J('reset.js'));
let fails = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log('FAIL', m, a, b); } else console.log('ok', m); };

store.set('habits', [
  { id: 'old1', name: 'Read', archived: true }, { id: 'old2', name: 'Lift', archived: true, retired: true },
  { id: 'hb_a', name: 'Calories', simple: true, since: '2026-12-14', auto: 'food:calories' }, { id: 'hb_b', name: 'Stretch', simple: true, since: '2026-12-15' },
]);
store.set('log', { '2026-11-02': { old1: { n: 1 } }, '2026-12-14': { hb_a: { n: 1 }, old2: { n: 1 } }, '2026-12-15': { hb_b: { n: 1, min: true } } });
store.set('bonus', { '2026-11-02': { perfect: { xp: 100 } }, '2026-12-14': { 'streak:old2': { n: 30 }, perfect: { xp: 100 } }, '2026-12-16': { 'streak:hb_a': { n: 3 } } });
store.set('override', { '2026-11-21': { old1: true }, '2026-12-15': { hb_b: true } });
store.set('excused', { '2026-10-19': { old1: true } });
store.set('limit_settled', { old2: 1 });
const settings = { calGoal: 2400, proteinGoal: 160, proteinMin: 120, calRange: 10, calMax: 2800, waterGoal: 120, waterMin: 90, bottle: 32 };
store.set('food', { version: 1, settings, foods: [{ id: 'f1' }], savedMeals: [{ id: 'm1' }], entries: [{ id: 'e1', date: '2026-12-15', cal: 500 }], water: { '2026-12-15': 64 }, weights: { '2026-12-10': 182.4 }, weightGoal: 175, fastFood: { '2026-11-03': 1 } });
store.set('journal', { settings: { minWords: 75 }, days: { '2026-12-15': 'kept words' } });
store.set('money', { entries: [{ id: 'x' }] });

const now = new Date('2026-12-16T09:00:00');
eq(resetDec2026(now), true, 'runs');
eq(store.get('habits').map((h) => [h.id, h.since]), [['hb_a', '2026-12-16'], ['hb_b', '2026-12-16']], 'the Habits-tab habits stay, starting over today');
eq(store.get('log'), {}, 'every completion goes, current habits too');
eq(store.get('bonus'), {}, 'Perfect Days and streak popups go');
eq(store.get('override'), {}, 'overrides go');
eq(store.get('excused'), {}, 'days off go');
eq(store.get('limit_settled'), null, 'limit payouts go');
const f = store.get('food');
eq([f.entries, f.water, f.fastFood], [[], {}, {}], 'meals, water log, fast food wiped');
eq([f.settings, f.foods, f.savedMeals, f.weights, f.weightGoal], [settings, [{ id: 'f1' }], [{ id: 'm1' }], { '2026-12-10': 182.4 }, 175], 'goals, saved foods and meals, weight kept');
eq(store.get('journal').days, { '2026-12-15': 'kept words' }, 'journal untouched');
eq(store.get('money').entries.length, 1, 'money untouched');
const bk = store.get('reset_dec2026_backup');
eq([bk.habits.map((h) => h.id), bk.keptHabits.length, bk.food.entries.length, bk.food.water, Object.keys(bk.log).length], [['old1', 'old2'], 2, 1, { '2026-12-15': 64 }, 3], 'a full copy of what went is kept');

// Only once
store.set('food', { ...store.get('food'), entries: [{ id: 'new' }] });
eq(resetDec2026(new Date('2026-12-17T09:00:00')), false, 'only once');
eq(store.get('food').entries.length, 1, 'new meals are safe after');
// The copy is dropped after 30 days
resetDec2026(new Date('2027-01-14T09:00:00'));
eq(!!store.get('reset_dec2026_backup'), true, 'copy kept at 29 days');
resetDec2026(new Date('2027-01-16T09:00:00'));
eq(store.get('reset_dec2026_backup'), null, 'copy gone after 30 days');

// Storage full: change nothing
for (const k of Object.keys(mem)) delete mem[k];
store.set('habits', [{ id: 'old1', archived: true }]);
store.set('food', { entries: [{ id: 'e' }] });
const real = localStorage.setItem;
localStorage.setItem = (k, v) => { if (k.includes('backup')) throw new Error('QuotaExceeded'); real(k, v); };
const warn = console.warn; console.warn = () => {};
eq(resetDec2026(now), false, 'no room for the copy: no reset');
console.warn = warn; localStorage.setItem = real;
eq([store.get('habits').length, store.get('food').entries.length, store.get('reset_dec2026_v2')], [1, 1, null], '...and nothing changed, so it tries again next open');

// v1 already ran this morning (food and old habits gone, ticks kept), then a tick was made today: v2 clears
// the older ticks, keeps today's and v1's copy, and leaves meals logged since alone
for (const k of Object.keys(mem)) delete mem[k];
store.set('reset_dec2026', '2026-12-16T15:00:00.000Z');
store.set('reset_dec2026_backup', { at: '2026-12-16T15:00:00.000Z', habits: [{ id: 'old1' }], food: { entries: [{ id: 'e0' }] } });
store.set('habits', [{ id: 'hb_a', simple: true, since: '2026-12-13' }]);
store.set('log', { '2026-12-14': { hb_a: { n: 1 } }, '2026-12-16': { hb_a: { n: 1 } } });
store.set('bonus', { '2026-12-15': { perfect: {} } });
store.set('food', { entries: [{ id: 'after', date: '2026-12-16' }], water: { '2026-12-16': 20 }, settings });
eq(resetDec2026(new Date('2026-12-16T18:00:00')), true, 'v2 runs after v1');
eq([store.get('log'), store.get('bonus'), store.get('habits')[0].since], [{ '2026-12-16': { hb_a: { n: 1 } } }, {}, '2026-12-16'], 'old ticks go, today\'s stay');
eq([store.get('food').entries.length, store.get('food').water], [1, { '2026-12-16': 20 }], 'meals logged after v1 are safe');
const b2 = store.get('reset_dec2026_backup');
eq([b2.habits[0].id, b2.food.entries[0].id, Object.keys(b2.v2.log)], ['old1', 'e0', ['2026-12-14', '2026-12-16']], 'v1\'s copy kept, v2 adds its own');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exitCode = fails ? 1 : 0;
