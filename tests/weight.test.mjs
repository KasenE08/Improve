// Run: node tests/weight.test.mjs  (weigh-ins: the hanging scale's pull, storage, change over 4 weeks)
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => delete mem[k],
  key: (i) => Object.keys(mem)[i], get length() { return Object.keys(mem).length; },
};
const J = (p) => new URL('../js/' + p, import.meta.url).href;
const W = await import(J('food/weight.js'));
const F = await import(J('food/store.js'));
const L = await import(J('food/logic.js'));
let fails = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log('FAIL', m, a, b); } else console.log('ok', m); };

eq(W.pullToLb(180, 0), 180, 'no pull: same weight');
eq(W.pullToLb(180, 4), 180, 'under 5 px: no change');
eq(W.pullToLb(180, 5), 180.2, '5 px down: +0.2 lb');
eq(W.pullToLb(180, -12), 179.6, '12 px up: −0.4 lb');
eq(W.pullToLb(180, 100), 184, '100 px: +4 lb (fine range)');
eq(W.pullToLb(180, 150), 194, 'past 100 px: 1 lb per 5 px');
eq(W.pullToLb(176.4, 5), 176.6, 'keeps the decimal clean');
eq(W.pullToLb(55, -2000), 50, 'never below 50 lb');

const addDays = L.addDays;
const list = [{ date: '2026-11-01', lb: 184 }, { date: '2026-11-10', lb: 182 }, { date: '2026-12-08', lb: 178.4 }];
eq(W.latestOnOrBefore(list, '2026-11-20'), { date: '2026-11-10', lb: 182 }, 'latest on or before a day');
eq(W.changeOver(list, '2026-12-08', 28, addDays), -3.6, '4-week change from the newest weigh-in that old');
eq(W.changeOver(list, '2026-11-01', 28, addDays), null, 'nothing that old: no change');

eq(F.weighIns(), [], 'no weigh-ins at first');
eq(F.getGoals().weightGoal, undefined, 'weight goal is not one of the habit goals');
F.setWeight('2026-12-08', 178.44);
F.setWeight('2026-12-01', 180);
eq(F.weighIns(), [{ date: '2026-12-01', lb: 180 }, { date: '2026-12-08', lb: 178.4 }], 'oldest first, rounded to 0.1');
F.setWeight('2026-12-08', 178);
eq(F.weightOn('2026-12-08'), 178, 'one per day: a second weigh-in replaces it');
F.setWeight('2026-12-01', null);
eq(F.weighIns().length, 1, 'remove one');
F.setWeightGoal(172);
eq(F.getWeightGoal(), 172, 'goal saved');
eq(JSON.parse(mem.imp_food).weights, { '2026-12-08': 178 }, 'saved under imp_food');
F.reload();
eq([F.weightOn('2026-12-08'), F.getWeightGoal()], [178, 172], 'survives a reload');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
