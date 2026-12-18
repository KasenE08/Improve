// Run: node tests/habits-tab.test.mjs  (the Habits tab: fresh start, auto habits, simple streaks, 2-min)
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => delete mem[k],
  key: (i) => Object.keys(mem)[i], get length() { return Object.keys(mem).length; },
};
const J = (p) => new URL('../js/' + p, import.meta.url).href;
const H = await import(J('habits.js'));
const R = await import(J('rewards.js'));
const { retireHabits } = await import(J('retire.js'));
const F = await import(J('food/store.js'));
const A = await import(J('food/autocheck.js'));
const { fromDayKey } = await import(J('dates.js'));
let fails = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log('FAIL', m, a, b); } else console.log('ok', m); };
const at = (k) => new Date(fromDayKey(k).getTime() + 12 * 3600e3); // noon that day

H.init();
retireHabits();
eq(H.getHabits().length, 0, 'retired: no habits');
const d0 = '2026-12-10';
eq(H.seedHabitsTab(d0), true, 'seeds once');
eq(H.seedHabitsTab(d0), false, '...and only once');
eq(H.getHabits().map((h) => [h.name, h.auto, h.simple]), [['Calories', 'food:calories', true], ['Protein', 'food:protein', true], ['Water', 'food:water', true], ['Journal', 'journal:words', true]], 'fresh start: the four auto habits');
eq(H.getAllHabits().filter((h) => h.archived).length > 0, true, 'old habits stay archived');

const read = H.addSimpleHabit({ name: ' Read 10 pages ', twoMin: '2 pages' }, d0);
eq([read.name, read.twoMin, H.hasMin(read)], ['Read 10 pages', '2 pages', true], 'add a habit with a 2-min version');
const bed = H.addSimpleHabit({ name: 'Make bed' }, d0);
eq(H.hasMin(bed), false, 'blank 2-min = Full only');

// Simple streak: Full and 2-min both count; a miss breaks it; today counts once done
H.setLevel(read, '2026-12-10', H.FULL);
H.setLevel(read, '2026-12-11', H.MIN);
H.setLevel(read, '2026-12-12', H.FULL);
eq(R.streak(read, at('2026-12-13')).count, 3, '2-min days count like Full (3, today not done yet)');
H.setLevel(read, '2026-12-13', H.FULL);
eq(R.streak(read, at('2026-12-13')), { count: 4, current: true, level: 2, atRisk: false, min: false }, 'today done: 4');

// Two 2-min days in a row break it
const yo = H.addSimpleHabit({ name: 'Yoga', twoMin: '1 pose' }, '2026-12-01');
H.setLevel(yo, '2026-12-01', H.FULL); H.setLevel(yo, '2026-12-02', H.FULL); H.setLevel(yo, '2026-12-03', H.MIN);
eq(R.streak(yo, at('2026-12-03')).count, 3, 'one 2-min day counts');
eq(R.streak(yo, at('2026-12-04')).atRisk, true, 'the day after a 2-min day: at risk');
H.setLevel(yo, '2026-12-04', H.MIN);
eq(R.streak(yo, at('2026-12-04')).count, 0, 'a second 2-min day in a row: back to 0');
H.setLevel(yo, '2026-12-05', H.MIN);
eq(R.streak(yo, at('2026-12-05')).count, 0, 'a third: still 0');
H.setLevel(yo, '2026-12-06', H.FULL);
eq(R.streak(yo, at('2026-12-06')).count, 1, 'Full after it: 1');
H.setLevel(yo, '2026-12-07', H.MIN);
eq(R.streak(yo, at('2026-12-07')).count, 2, '2-min after a Full: counts');
H.setLevel(yo, '2026-12-07', H.FULL);
eq(R.streak(yo, at('2026-12-07')).count, 2, 'redo today as Full: still 2');
H.archiveHabit(yo.id);
eq(R.streak(read, at('2026-12-15')).count, 0, 'a missed day breaks it');
H.setLevel(bed, '2026-12-13', H.MIN);
eq(H.levelOn(bed, '2026-12-13'), H.FULL, 'no 2-min version: a hold counts Full');
eq(R.streak(bed, at('2026-12-09')).count, 0, 'nothing before the habit existed');

// Auto: water ticks itself, 2-min at waterMin
const water = H.getHabits().find((h) => h.auto === 'food:water');
F.saveGoals({ waterGoal: 100, waterMin: 80 });
F.addWater('2026-12-13', 85);
A.recheck('2026-12-13');
eq(H.levelOn(water, '2026-12-13'), H.MIN, 'water 85 oz: 2-min');
F.addWater('2026-12-13', 20);
A.recheck('2026-12-13');
eq(H.levelOn(water, '2026-12-13'), H.FULL, 'water 105 oz: Full');

// Order
H.moveHabit(bed.id, -1);
eq(H.getHabits().slice(-2).map((h) => h.name), ['Make bed', 'Read 10 pages'], 'move up');
H.archiveHabit(bed.id);
eq(H.getHabits().some((h) => h.id === bed.id), false, 'removed');

// Streak milestone popup at 3 days counts 2-min days
const s = H.addSimpleHabit({ name: 'Stretch', twoMin: '10 sec' }, '2026-12-01');
H.setLevel(s, '2026-12-01', H.MIN); H.setLevel(s, '2026-12-02', H.FULL); H.setLevel(s, '2026-12-03', H.MIN);
const added = R.sync(at('2026-12-03'));
eq(added.some((b) => b.type === 'streak' && b.habit === s.id && b.n === 3), true, '3-day streak popup with 2-min days');

// Days of the week: Lift on Mon / Wed / Fri (Dec 14, 2026 is a Monday)
const lift = H.addSimpleHabit({ name: 'Lift', weekdays: [1, 3, 5] }, '2026-12-14');
eq([R.isOffDay(lift, '2026-12-14'), R.isOffDay(lift, '2026-12-15')], [false, true], 'Mon on, Tue off');
H.setLevel(lift, '2026-12-14', H.FULL);
H.setLevel(lift, '2026-12-16', H.MIN);
eq(R.streak(lift, at('2026-12-17')).count, 2, 'off days (Tue, Thu) never break it');
H.setLevel(lift, '2026-12-17', H.FULL);
eq(R.streak(lift, at('2026-12-17')).count, 3, 'done on an off day anyway: counts');
eq(R.streak(lift, at('2026-12-18')).count, 3, 'Friday not done yet: still alive');
eq(R.streak(lift, at('2026-12-19')).count, 0, 'Friday missed: broken the next day');
eq(R.isScheduled(lift, '2026-12-15'), false, 'off days are not scheduled (Perfect Day skips them)');
eq(H.addSimpleHabit({ name: 'All', weekdays: [0, 1, 2, 3, 4, 5, 6] }).weekdays, null, 'all seven = every day');

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
