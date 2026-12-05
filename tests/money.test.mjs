// Run: node tests/money.test.mjs  (paydays, save check, budgets, Money auto-checks)
const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => delete mem[k],
  key: (i) => Object.keys(mem)[i], get length() { return Object.keys(mem).length; },
};
const J = (p) => new URL('../js/' + p, import.meta.url).href;
const L = await import(J('money/logic.js'));
const H = await import(J('habits.js'));
let fails = 0;
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log('FAIL', m, '\n  got ', JSON.stringify(a), '\n  want', JSON.stringify(b)); } else console.log('ok', m); };

// ---- amounts ----
eq(L.toCents('40'), 4000, '"40" → 4000 cents');
eq(L.toCents('$1,234.56'), 123456, '"$1,234.56" → cents');
eq(L.toCents('0.1') + L.toCents('0.2'), 30, 'no float drift');
eq(Number.isNaN(L.toCents('abc')), true, 'junk → NaN');
eq(L.fmtMoney(4000), '$40', '$40');
eq(L.fmtMoney(123456), '$1,234.56', '$1,234.56');
eq(L.fmtMoney(-550), '−$5.50', 'negative');

// ---- paydays ----
const bi = { freq: 'biweekly', anchor: '2026-10-23' }; // Fri
eq(L.paydaysBetween(bi, '2026-10-01', '2026-11-30'), ['2026-10-09', '2026-10-23', '2026-11-06', '2026-11-20'], 'every 2 weeks, before and after the anchor');
eq(L.paydaysBetween({ freq: 'weekly', anchor: '2026-10-23' }, '2026-10-19', '2026-11-01'), ['2026-10-23', '2026-10-30'], 'weekly');
eq(L.paydaysBetween({ freq: 'semimonthly', days: [15, 31] }, '2026-02-01', '2026-03-31'), ['2026-02-15', '2026-02-28', '2026-03-15', '2026-03-31'], 'twice a month, 31st clamps to Feb 28');
eq(L.paydaysBetween({ freq: 'monthly', day: 31 }, '2026-11-01', '2027-01-31'), ['2026-11-30', '2026-12-31', '2027-01-31'], 'monthly on the 31st clamps');
eq(L.paydaysBetween({ freq: 'semimonthly', days: [1, 15] }, '2026-12-10', '2027-01-05'), ['2026-12-15', '2027-01-01'], 'twice a month across the new year');
eq(L.paydaysBetween({ freq: 'irregular' }, '2026-10-01', '2026-12-31'), [], 'irregular: none expected');
eq(L.paydaysBetween({ freq: 'biweekly', anchor: null }, '2026-10-01', '2026-12-31'), [], 'no anchor yet: none');
eq(L.nextPayday(bi, '2026-10-24'), '2026-11-06', 'next payday');

// ---- paycheck split ----
const sp85 = { rest: 'checking', parts: [{ account: 'savings', mode: 'percent', value: 85 }] };
eq(L.splitPaycheck(sp85, 12198), [{ account: 'savings', amount: 10368 }, { account: 'checking', amount: 1830 }], '85% of $121.98 → Savings $103.68, rest $18.30');
const sp3 = { rest: 'checking', parts: [{ account: 'savings', mode: 'percent', value: 50 }, { account: 'car', mode: 'amount', value: 2000 }] };
eq(L.splitPaycheck(sp3, 100000), [{ account: 'savings', amount: 50000 }, { account: 'car', amount: 2000 }, { account: 'checking', amount: 48000 }], 'mix % and fixed $');
eq(L.splitPaycheck(sp3, 3000), [{ account: 'savings', amount: 1500 }, { account: 'car', amount: 1500 }], 'fixed $ never takes more than what is left');
eq(L.splitPaycheck({ rest: 'checking', parts: [] }, 5000), [{ account: 'checking', amount: 5000 }], 'no parts: all to the rest account');
eq(L.splitPaycheck({ rest: 'savings', parts: [{ account: 'savings', mode: 'percent', value: 50 }] }, 1000), [{ account: 'savings', amount: 1000 }], 'a part on the rest account is ignored');
eq(L.setAside(sp3, L.splitPaycheck(sp3, 100000)), 52000, 'set aside = everything not going to the rest account');
eq(L.entryMoves({ kind: 'income', amount: 12198, splits: [{ account: 'savings', amount: 10368 }, { account: 'checking', amount: 1830 }] }), [['savings', 10368], ['checking', 1830]], 'a split paycheck deposits into each account');
eq(L.entryMoves({ kind: 'income', amount: 500 }), [['checking', 500]], 'old paychecks without a split go to checking');

// ---- save check (every 2 weeks, anchor Fri Oct 23; split 85% to Savings) ----
const st = (entries, split = sp85, setup = true) => ({
  settings: { pay: bi, split, setup }, entries, categories: [], reviews: {},
});
const payWeek = new Date(2026, 9, 21, 12); // Wed in the week of Oct 19–25 (payday Fri 23)
const offWeek = new Date(2026, 9, 28, 12); // week of Oct 26–Nov 1 (no payday)
const paid = (splits) => ({ kind: 'income', amount: splits.reduce((t, x) => t + x.amount, 0), date: '2026-10-23', splits });
eq(L.saveStatus(st([]), offWeek).offWeek, true, 'no payday: week off');
eq(L.saveStatus(st([]), payWeek).pending, true, 'payday, paycheck not logged yet → pending');
eq(L.saveStatus(st([paid([{ account: 'savings', amount: 42500 }, { account: 'checking', amount: 7500 }])]), payWeek).hit, true, '$500 paycheck split 85% → done');
eq(L.saveStatus(st([paid([{ account: 'savings', amount: 40000 }, { account: 'checking', amount: 10000 }])]), payWeek).hit, false, 'split changed to less than 85% → not done');
eq(L.saveStatus(st([paid([{ account: 'savings', amount: 40000 }, { account: 'checking', amount: 10000 }]), { kind: 'transfer', amount: 2500, from: 'checking', to: 'savings', date: '2026-10-24' }]), payWeek).hit, true, 'make it up with a move from checking that week');
eq(L.saveStatus(st([{ kind: 'income', amount: 50000, date: '2026-10-23' }, { kind: 'saving', amount: 42500, date: '2026-10-23' }]), payWeek).hit, true, 'older "To savings" entries still count');
eq(L.saveStatus(st([{ kind: 'income', amount: 50000, date: '2026-10-16' }]), payWeek).pending, true, 'last week\'s paycheck does not count');
eq(L.saveStatus(st([], undefined, false), payWeek).judge, false, 'not set up: not judged');
const noSplit = { rest: 'checking', parts: [] };
eq(L.saveStatus(st([paid([{ account: 'checking', amount: 50000 }])], noSplit), payWeek).hit, true, 'nothing to set aside: logging the paycheck is enough');
// irregular: a logged paycheck creates the obligation
const irr = { settings: { pay: { freq: 'irregular' }, split: sp85, setup: true }, entries: [{ kind: 'income', amount: 30000, date: '2026-10-28', splits: [{ account: 'checking', amount: 30000 }] }] };
eq(L.saveStatus(irr, offWeek).hit, false, 'irregular: paycheck logged all to checking → not saved');

// ---- month summary ----
const m = L.monthSummary({ categories: [{ id: 'food', budget: 20000 }, { id: 'fun', budget: 5000 }], entries: [
  { kind: 'expense', cat: 'food', amount: 1250, date: '2026-10-02' },
  { kind: 'expense', cat: 'food', amount: 750, date: '2026-10-30' },
  { kind: 'expense', cat: 'fun', amount: 6000, date: '2026-10-15' },
  { kind: 'expense', cat: 'fun', amount: 999, date: '2026-11-01' },
  { kind: 'income', amount: 50000, date: '2026-10-23' },
  { kind: 'saving', amount: 4000, date: '2026-10-23' },
] }, '2026-10');
eq(m, { spent: 8000, income: 50000, saved: 4000, byCat: { food: 2000, fun: 6000 }, budget: 25000 }, 'October summary (November excluded)');
eq(L.shiftMonth('2026-12', 1), '2027-01', 'next month across the year');
eq(L.monthRange('2027-02'), ['2027-02-01', '2027-02-28'], 'month range');


// ---- Accounts: balances start fresh from what you enter, then entries move money ----
{
  const since = '2026-10-27T05:00:00.000Z';
  const after = '2026-10-27T06:00:00.000Z', before = '2026-10-26T20:00:00.000Z';
  const st = {
    accounts: [{ id: 'checking', start: 50000, since }, { id: 'savings', start: 109646, since }],
    entries: [
      { kind: 'expense', amount: 1250, at: before },                       // before setup: ignored (start fresh)
      { kind: 'income', amount: 80000, at: after },                        // paycheck → checking
      { kind: 'expense', amount: 2000, at: after },                        // out of checking
      { kind: 'expense', amount: 500, account: 'savings', at: after },     // paid from savings
      { kind: 'saving', amount: 4000, at: after },                         // checking → savings
      { kind: 'transfer', amount: 10000, from: 'savings', to: 'checking', at: after },
      { kind: 'adjust', account: 'checking', amount: -300, at: after },    // bank fee found via Match
    ],
  };
  eq(L.balances(st), { checking: 50000 + 80000 - 2000 - 4000 + 10000 - 300, savings: 109646 - 500 + 4000 - 10000 }, 'balances: start + every entry after setup');
  eq(L.monthSummary({ ...st, categories: [] , entries: st.entries.map((e) => ({ ...e, date: '2026-10-27' })) }, '2026-10').spent, 1250 + 2000 + 500, 'moves and balance fixes are not spending');
  eq(L.monthSummary({ ...st, categories: [], entries: st.entries.map((e) => ({ ...e, date: '2026-10-27' })) }, '2026-10').saved, 4000, 'moving money out of savings is not negative saving');
  eq(L.balances({ accounts: [], entries: st.entries }), {}, 'no accounts until set up');
  eq(L.balances({ ...st, accounts: [st.accounts[0]] }).checking, 50000 + 80000 - 2000 - 4000 + 10000 - 300, 'entries for a deleted account are skipped');
}

// ---- Savings = the Savings account (one number) ----
{
  const since = '2026-10-27T05:00:00.000Z';
  const st = {
    settings: { setup: true, pay: { freq: 'biweekly', anchor: '2026-10-30' }, split: { rest: 'checking', parts: [{ account: 'savings', mode: 'amount', value: 4000 }] } },
    accounts: [{ id: 'checking', start: 30, since }, { id: 'savings', start: 109646, since }],
    entries: [
      { kind: 'saving', amount: 109546, date: '2026-10-26', at: '2026-10-26T20:00:00.000Z' }, // logged old balance before setup
      { kind: 'income', amount: 50000, date: '2026-10-30', at: '2026-10-30T17:00:00.000Z' },
      { kind: 'saving', amount: 4000, date: '2026-10-30', at: '2026-10-30T18:00:00.000Z' },
      { kind: 'transfer', amount: 1000, from: 'savings', to: 'checking', date: '2026-10-31', at: '2026-10-31T18:00:00.000Z' },
    ],
  };
  eq(L.beforeTracking(st, st.entries[0]), true, 'a saving logged before setup is "before tracking"');
  eq(L.beforeTracking(st, st.entries[1]), false, 'savings after setup count');
  eq(L.balances(st).savings, 109646 + 4000 - 1000, 'Savings balance');
  eq(L.accountChange(st, 'savings', '2026-10'), 4000 - 1000, 'this month: +$40 in, −$10 out = +$30');
  eq(L.accountChange(st, 'savings', '2026-11'), 0, 'nothing in November yet');
  const wk = L.saveStatus(st, new Date(2026, 9, 28, 12));
  eq([wk.saved, wk.hit], [4000, true], 'paycheck habit: only the real $40 counts, not the old balance');
  const noSave = { ...st, entries: [st.entries[0], st.entries[1]] };
  eq(L.saveStatus(noSave, new Date(2026, 9, 28, 12)).hit, false, 'old balance logged as a saving no longer ticks the habit');
}

// ---- auto-checks through storage ----
H.init();
const habits = Object.fromEntries(H.getHabits().map((h) => [h.id, h.auto]));
eq([habits['log-spending'], habits['save-paycheck'], habits['budget-review']], ['money:checkin', 'money:save', undefined], 'fresh install: save auto, weekly check-in auto, no budget review');
const M = await import(J('money/store.js'));
const A = await import(J('money/autocheck.js'));
const done = (id, key) => !!H.getLog()[key]?.[id];
const fri = new Date(2026, 9, 24, 12); // the day after payday Fri Oct 23
A.recheckMoney(payWeek, fri);
eq(done('save-paycheck', '2026-10-23'), false, 'not set up: save habit untouched');
M.saveSettings({ pay: bi, setup: true });
const R = await import(J('rewards.js'));
const save = { ...H.getHabits().find((h) => h.id === 'save-paycheck'), since: null };
eq([R.isScheduled(save, '2026-10-23'), R.isScheduled(save, '2026-10-22'), R.isScheduled(save, '2026-10-30')], [true, false, false], 'Save % shows on paydays only (every 2 weeks)');
A.recheckMoney(offWeek, new Date(2026, 10, 1, 12));
eq(Object.keys(H.getLog()).some((k) => H.getLog()[k]['save-paycheck']), false, 'week with no payday: nothing to tick');
A.recheckMoney(payWeek, fri);
eq(done('save-paycheck', '2026-10-23'), false, 'payday: not yet');
M.upsertEntry({ kind: 'saving', amount: 4000, date: '2026-10-23', note: '' });
A.recheckMoney(payWeek, fri);
eq(done('save-paycheck', '2026-10-23'), false, 'saved $40 but paycheck not logged yet: pending');
eq(M.getState().settings.split, { rest: 'checking', parts: [{ account: 'savings', mode: 'amount', value: 4000 }] }, 'old "save $40 per paycheck" becomes the split');
M.upsertEntry({ kind: 'income', amount: 50000, date: '2026-10-23', note: '' });
A.recheckMoney(payWeek, fri);
eq(done('save-paycheck', '2026-10-23'), true, 'paycheck logged + $40 saved: payday ticked');
A.recheckMoney(fri, fri);
eq(Object.keys(H.getLog()).filter((k) => H.getLog()[k]['save-paycheck']).length, 1, 'rechecking later in the week adds no second tick');
const id = M.getState().entries[0].id;
M.deleteEntry(id);
A.recheckMoney(fri, fri);
eq(done('save-paycheck', '2026-10-23'), false, 'deleting the saving unticks the payday');
// Streak counts paydays only (the days in between don't count)
{
  mem.imp_log = '{}';
  H.setDone(save, '2026-11-06', true, new Date(2026, 10, 6, 20));
  H.setDone(save, '2026-11-20', true, new Date(2026, 10, 20, 20));
  const s0 = { ...save, since: '2026-11-01' };
  eq(R.streak(s0, new Date(2026, 10, 25, 12)).count, 2, 'saving streak: 2 paydays (Nov 6, Nov 20)');
  eq(R.streak(s0, new Date(2026, 11, 4, 12)).count, 2, 'next payday Dec 4 not done yet today: streak alive');
  eq(R.streak(s0, new Date(2026, 11, 5, 12)).count, 0, 'Dec 4 passed without saving: broken');
}
// Sunday check-in: Sundays only; a check-in any day that week ticks Sunday
{
  const ci = { ...H.getHabits().find((h) => h.id === 'log-spending'), since: null };
  eq([R.isScheduled(ci, '2026-11-22'), R.isScheduled(ci, '2026-11-21')], [true, false], 'Sunday check-in shows on Sundays only');
  M.upsertEntry({ kind: 'checkin', balances: {}, amount: 0, date: '2026-11-19', note: '' });
  A.recheckMoney(new Date(2026, 10, 19, 12), new Date(2026, 10, 22, 12));
  eq(done('log-spending', '2026-11-22'), true, 'checked in Thursday → Sunday ticked');
}
eq(Object.keys(mem).every((k) => k.startsWith('imp_')), true, 'only imp_ keys');

// ---- upgrade from schema 2 keeps habits, sets the Money autos ----
for (const k of Object.keys(mem)) delete mem[k];
mem.imp_schema = '2';
mem.imp_habits = JSON.stringify([{ id: 'log-spending', auto: 'money:log', xp: 5 }, { id: 'save-paycheck', auto: null, xp: 25, name: 'My save' }, { id: 'budget-review', auto: null }, { id: 'kept-word', auto: null }]);
H.init();
eq(JSON.parse(mem.imp_habits).filter((h) => h.id !== 'proactive').map((h) => [h.id, h.auto]), [['log-spending', 'money:checkin'], ['save-paycheck', 'money:save'], ['budget-review', 'money:review'], ['kept-word', null]], 'upgrade sets autos (log spending → weekly check-in), keeps the rest');
eq(JSON.parse(mem.imp_habits).find((h) => h.id === 'budget-review').archived, true, 'schema 14: Budget review put away (kept, hidden)');
eq(JSON.parse(mem.imp_habits)[1].name, 'My save', 'upgrade keeps edits');

console.log(fails ? `${fails} FAILED` : 'all passed');

// ---- Payday split: 40/40/20, Spend (checking) capped at $200 ----
{
  const cfg = { pct: { checking: 40, savings: 40, investing: 20 }, cap: 20000 };
  eq(L.paydaySplit(22200, 0, cfg), { checking: 8880, savings: 8880, investing: 4440 }, '$222, checking at $0 -> 88.80 / 88.80 / 44.40');
  eq(L.paydaySplit(22200, 15000, cfg), { checking: 5000, savings: 11467, investing: 5733 }, '$222, checking at $150 -> 50.00 / 114.67 / 57.33');
  eq(L.paydaySplit(22200, 20000, cfg), { checking: 0, savings: 14800, investing: 7400 }, '$222, checking at $200 -> 0 / 148.00 / 74.00');
  eq(L.paydaySplit(22200, 7611, cfg), { checking: 8880, savings: 8880, investing: 4440 }, '$222, checking at $76.11 -> 88.80 / 88.80 / 44.40');
  eq(L.paydaySplit(22200, 25000, cfg).checking, 0, 'over the cap already: checking never goes below 0');
  for (const [amt, bal] of [[22201, 0], [33333, 12345], [1, 0], [99999, 19999]]) {
    const r = L.paydaySplit(amt, bal, cfg);
    eq(r.checking + r.savings + r.investing, amt, 'adds up exactly: ' + amt + ' cents, checking ' + bal);
  }
  // Marking a payday done: balances go up by each share; totals start from the Greenlight balances
  const st = {
    settings: { currency: '$', split: { rest: 'checking', parts: [] }, pay: { freq: 'weekly', anchor: '2026-11-20' }, setup: true,
      payday: { ...cfg, investing: 'inv', base: { savings: 108933, investing: 2397, at: '2026-11-20T10:00:00Z' } } },
    accounts: [{ id: 'checking', name: 'Spend', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'savings', name: 'Save', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'inv', name: 'Invest', start: 0, since: '2026-11-01T00:00:00Z' }],
    entries: [{ kind: 'checkin', source: 'setup', balances: { checking: 7611, savings: 108933, inv: 2397 }, date: '2026-11-20', at: '2026-11-20T10:00:00Z' }],
  };
  eq(L.paydayTotals(st).saved, 108933, 'totals start from the starting balances');
  const r = L.paydaySplit(22200, 7611, cfg);
  st.entries.push({ kind: 'income', amount: 22200, date: '2026-11-20', at: '2026-11-20T18:00:00Z', splits: L.paydaySplits(st, r), payday: { balance: 7611 } });
  eq(L.balances(st), { checking: 16491, savings: 117813, inv: 6837 }, 'Mark as done adds each share to its balance');
  const t = L.paydayTotals(st);
  eq([t.saved, t.invested], [117813, 6837], 'total saved / invested');
  eq([t.yearSavings, t.yearInvesting], [117813 + 8880 * 52, 6837 + 4440 * 52], 'a year from now: balance + average payday share x 52');
  eq(L.saveStatus(st, new Date(2026, 10, 20, 12)).hit, true, 'save habit ticks for the payday week');
  eq(L.checkedInWeek(st, new Date(2026, 10, 20, 12)), false, 'starting balances are not the Sunday check-in');
  eq(L.checkinResult(st, st.entries[0]).spent, 0, 'starting balances are not spending');
}
// ---- A blank account in a check-in follows its balance (fixing an earlier entry carries through) ----
{
  const st = { settings: { currency: '$' }, accounts: [{ id: 'savings', name: 'Save', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'checking', name: 'Spend', start: 0, since: '2026-11-01T00:00:00Z' }],
    entries: [{ kind: 'checkin', balances: { savings: 108933, checking: 7611 }, date: '2026-11-20', at: '2026-11-20T10:00:00Z' },
      { kind: 'checkin', balances: { checking: 4594 }, date: '2026-11-22', at: '2026-11-22T10:00:00Z' }] };
  st.entries[0].balances.savings = 108833; // fixed later
  eq(L.balanceSeries(st, undefined, { withNow: false })[0].points.map((p) => p.v), [0, 108833, 108833], 'graph: the blank Save follows the fixed amount');
  eq(L.balances(st).savings, 108833, 'balance follows too');
}
// ---- Totals after setting Money up fresh: start from each account's starting balance ----
{
  const st = { settings: { currency: '$', split: { rest: 'checking', parts: [] }, payday: { pct: { checking: 40, savings: 40, investing: 20 }, cap: 20000 } },
    accounts: [{ id: 'checking', start: 5000, since: '2026-12-01T00:00:00Z' }, { id: 'savings', start: 120000, since: '2026-12-01T00:00:00Z' }, { id: 'inv', start: 3000, since: '2026-12-01T01:00:00Z' }],
    entries: [{ kind: 'income', amount: 22200, date: '2026-12-02', at: '2026-12-02T18:00:00Z', splits: [{ account: 'checking', amount: 8880 }, { account: 'savings', amount: 8880 }, { account: 'inv', amount: 4440 }], payday: { balance: 5000 } }] };
  const t = L.paydayTotals(st);
  eq([t.saved, t.invested], [128880, 7440], 'fresh setup: totals = starting balances + paychecks since');
}
process.exitCode = fails ? 1 : 0;

// ---- Budget months are calendar months ----
eq(L.monthRange('2026-11'), ['2026-11-01', '2026-11-30'], 'budget month stays Nov 1–30');

// ---- Card cash back ----
{
  const st = { settings: { cashback: { rate: 1, account: 'savings' } }, categories: [], accounts: [{ id: 'savings', start: 1000, since: '' }, { id: 'checking', start: 0, since: '' }],
    entries: [{ kind: 'expense', amount: 33079, date: '2026-10-15', account: 'checking' }, { kind: 'expense', amount: 500, date: '2026-11-01', account: 'checking' }] };
  eq(L.cashbackFor(st, '2026-10'), 331, 'cash back: 1% of $330.79 = $3.31');
  eq(L.cashbackFor({ ...st, settings: { cashback: { rate: 0 } } }, '2026-10'), 0, 'cash back off = 0');
  st.entries.push({ kind: 'cashback', amount: 331, account: 'savings', date: '2026-11-02', at: '2026-11-02T12:00:00Z' });
  eq(L.balances(st).savings, 1331, 'cash back deposit goes into Savings');
  eq([L.monthSummary(st, '2026-11').spent, L.monthSummary(st, '2026-11').income], [500, 0], 'not spending, not a paycheck');
}

// ---- Payday split: 40/40/20, Spend (checking) capped at $200 ----
{
  const cfg = { pct: { checking: 40, savings: 40, investing: 20 }, cap: 20000 };
  eq(L.paydaySplit(22200, 0, cfg), { checking: 8880, savings: 8880, investing: 4440 }, '$222, checking at $0 -> 88.80 / 88.80 / 44.40');
  eq(L.paydaySplit(22200, 15000, cfg), { checking: 5000, savings: 11467, investing: 5733 }, '$222, checking at $150 -> 50.00 / 114.67 / 57.33');
  eq(L.paydaySplit(22200, 20000, cfg), { checking: 0, savings: 14800, investing: 7400 }, '$222, checking at $200 -> 0 / 148.00 / 74.00');
  eq(L.paydaySplit(22200, 7611, cfg), { checking: 8880, savings: 8880, investing: 4440 }, '$222, checking at $76.11 -> 88.80 / 88.80 / 44.40');
  eq(L.paydaySplit(22200, 25000, cfg).checking, 0, 'over the cap already: checking never goes below 0');
  for (const [amt, bal] of [[22201, 0], [33333, 12345], [1, 0], [99999, 19999]]) {
    const r = L.paydaySplit(amt, bal, cfg);
    eq(r.checking + r.savings + r.investing, amt, 'adds up exactly: ' + amt + ' cents, checking ' + bal);
  }
  // Marking a payday done: balances go up by each share; totals start from the Greenlight balances
  const st = {
    settings: { currency: '$', split: { rest: 'checking', parts: [] }, pay: { freq: 'weekly', anchor: '2026-11-20' }, setup: true,
      payday: { ...cfg, investing: 'inv', base: { savings: 108933, investing: 2397, at: '2026-11-20T10:00:00Z' } } },
    accounts: [{ id: 'checking', name: 'Spend', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'savings', name: 'Save', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'inv', name: 'Invest', start: 0, since: '2026-11-01T00:00:00Z' }],
    entries: [{ kind: 'checkin', source: 'setup', balances: { checking: 7611, savings: 108933, inv: 2397 }, date: '2026-11-20', at: '2026-11-20T10:00:00Z' }],
  };
  eq(L.paydayTotals(st).saved, 108933, 'totals start from the starting balances');
  const r = L.paydaySplit(22200, 7611, cfg);
  st.entries.push({ kind: 'income', amount: 22200, date: '2026-11-20', at: '2026-11-20T18:00:00Z', splits: L.paydaySplits(st, r), payday: { balance: 7611 } });
  eq(L.balances(st), { checking: 16491, savings: 117813, inv: 6837 }, 'Mark as done adds each share to its balance');
  const t = L.paydayTotals(st);
  eq([t.saved, t.invested], [117813, 6837], 'total saved / invested');
  eq([t.yearSavings, t.yearInvesting], [117813 + 8880 * 52, 6837 + 4440 * 52], 'a year from now: balance + average payday share x 52');
  eq(L.saveStatus(st, new Date(2026, 10, 20, 12)).hit, true, 'save habit ticks for the payday week');
  eq(L.checkedInWeek(st, new Date(2026, 10, 20, 12)), false, 'starting balances are not the Sunday check-in');
  eq(L.checkinResult(st, st.entries[0]).spent, 0, 'starting balances are not spending');
}
// ---- A blank account in a check-in follows its balance (fixing an earlier entry carries through) ----
{
  const st = { settings: { currency: '$' }, accounts: [{ id: 'savings', name: 'Save', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'checking', name: 'Spend', start: 0, since: '2026-11-01T00:00:00Z' }],
    entries: [{ kind: 'checkin', balances: { savings: 108933, checking: 7611 }, date: '2026-11-20', at: '2026-11-20T10:00:00Z' },
      { kind: 'checkin', balances: { checking: 4594 }, date: '2026-11-22', at: '2026-11-22T10:00:00Z' }] };
  st.entries[0].balances.savings = 108833; // fixed later
  eq(L.balanceSeries(st, undefined, { withNow: false })[0].points.map((p) => p.v), [0, 108833, 108833], 'graph: the blank Save follows the fixed amount');
  eq(L.balances(st).savings, 108833, 'balance follows too');
}
process.exitCode = fails ? 1 : 0;

// ---- Weekly check-in ----
{
  const st = { settings: { cashback: { rate: 1 } }, categories: [], accounts: [{ id: 'checking', start: 10000, since: '2026-11-01T00:00:00Z' }, { id: 'savings', start: 100000, since: '2026-11-01T00:00:00Z' }],
    entries: [
      { kind: 'income', amount: 40000, date: '2026-11-06', at: '2026-11-06T18:00:00Z', splits: [{ account: 'savings', amount: 34000 }, { account: 'checking', amount: 6000 }] },
      { kind: 'checkin', date: '2026-11-08', at: '2026-11-08T18:00:00Z', balances: { checking: 7500, savings: 134000 } },
    ] };
  const ci = st.entries[1];
  eq(L.checkinResult(st, ci), { spent: 8500, extra: 0, change: { checking: -2500, savings: 34000 } }, 'check-in: expected $160 checking, bank says $75 → spent $85; savings +$340');
  eq(L.balances(st), { checking: 7500, savings: 134000 }, 'balances follow the check-in');
  eq(L.monthSummary(st, '2026-11').spent, 8500, 'check-in spending counts for the month (cash back estimate)');
  eq([L.checkedInWeek(st, new Date(2026, 10, 8, 12)), L.checkedInWeek(st, new Date(2026, 10, 10, 12))], [true, false], 'checked in this week, not next');
  st.entries.push({ kind: 'income', amount: 40000, date: '2026-11-13', at: '2026-11-13T18:00:00Z', splits: [{ account: 'savings', amount: 34000 }, { account: 'checking', amount: 6000 }] });
  eq(L.balances(st).savings, 168000, 'paychecks after a check-in add on top of it');
  eq(L.balanceSeries(st, '2026-11-14T00:00:00Z')[1].points.map((p) => p.v), [100000, 134000, 168000], 'graph: start, each check-in, now');
}

// ---- Payday split: 40/40/20, Spend (checking) capped at $200 ----
{
  const cfg = { pct: { checking: 40, savings: 40, investing: 20 }, cap: 20000 };
  eq(L.paydaySplit(22200, 0, cfg), { checking: 8880, savings: 8880, investing: 4440 }, '$222, checking at $0 -> 88.80 / 88.80 / 44.40');
  eq(L.paydaySplit(22200, 15000, cfg), { checking: 5000, savings: 11467, investing: 5733 }, '$222, checking at $150 -> 50.00 / 114.67 / 57.33');
  eq(L.paydaySplit(22200, 20000, cfg), { checking: 0, savings: 14800, investing: 7400 }, '$222, checking at $200 -> 0 / 148.00 / 74.00');
  eq(L.paydaySplit(22200, 7611, cfg), { checking: 8880, savings: 8880, investing: 4440 }, '$222, checking at $76.11 -> 88.80 / 88.80 / 44.40');
  eq(L.paydaySplit(22200, 25000, cfg).checking, 0, 'over the cap already: checking never goes below 0');
  for (const [amt, bal] of [[22201, 0], [33333, 12345], [1, 0], [99999, 19999]]) {
    const r = L.paydaySplit(amt, bal, cfg);
    eq(r.checking + r.savings + r.investing, amt, 'adds up exactly: ' + amt + ' cents, checking ' + bal);
  }
  // Marking a payday done: balances go up by each share; totals start from the Greenlight balances
  const st = {
    settings: { currency: '$', split: { rest: 'checking', parts: [] }, pay: { freq: 'weekly', anchor: '2026-11-20' }, setup: true,
      payday: { ...cfg, investing: 'inv', base: { savings: 108933, investing: 2397, at: '2026-11-20T10:00:00Z' } } },
    accounts: [{ id: 'checking', name: 'Spend', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'savings', name: 'Save', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'inv', name: 'Invest', start: 0, since: '2026-11-01T00:00:00Z' }],
    entries: [{ kind: 'checkin', source: 'setup', balances: { checking: 7611, savings: 108933, inv: 2397 }, date: '2026-11-20', at: '2026-11-20T10:00:00Z' }],
  };
  eq(L.paydayTotals(st).saved, 108933, 'totals start from the starting balances');
  const r = L.paydaySplit(22200, 7611, cfg);
  st.entries.push({ kind: 'income', amount: 22200, date: '2026-11-20', at: '2026-11-20T18:00:00Z', splits: L.paydaySplits(st, r), payday: { balance: 7611 } });
  eq(L.balances(st), { checking: 16491, savings: 117813, inv: 6837 }, 'Mark as done adds each share to its balance');
  const t = L.paydayTotals(st);
  eq([t.saved, t.invested], [117813, 6837], 'total saved / invested');
  eq([t.yearSavings, t.yearInvesting], [117813 + 8880 * 52, 6837 + 4440 * 52], 'a year from now: balance + average payday share x 52');
  eq(L.saveStatus(st, new Date(2026, 10, 20, 12)).hit, true, 'save habit ticks for the payday week');
  eq(L.checkedInWeek(st, new Date(2026, 10, 20, 12)), false, 'starting balances are not the Sunday check-in');
  eq(L.checkinResult(st, st.entries[0]).spent, 0, 'starting balances are not spending');
}
// ---- A blank account in a check-in follows its balance (fixing an earlier entry carries through) ----
{
  const st = { settings: { currency: '$' }, accounts: [{ id: 'savings', name: 'Save', start: 0, since: '2026-11-01T00:00:00Z' }, { id: 'checking', name: 'Spend', start: 0, since: '2026-11-01T00:00:00Z' }],
    entries: [{ kind: 'checkin', balances: { savings: 108933, checking: 7611 }, date: '2026-11-20', at: '2026-11-20T10:00:00Z' },
      { kind: 'checkin', balances: { checking: 4594 }, date: '2026-11-22', at: '2026-11-22T10:00:00Z' }] };
  st.entries[0].balances.savings = 108833; // fixed later
  eq(L.balanceSeries(st, undefined, { withNow: false })[0].points.map((p) => p.v), [0, 108833, 108833], 'graph: the blank Save follows the fixed amount');
  eq(L.balances(st).savings, 108833, 'balance follows too');
}
// ---- Apple Cash: counted with Spend; its first typed balance is where it starts ----
{
  const ci = (id, at, balances) => ({ id, kind: 'checkin', balances, amount: 0, note: '', date: at.slice(0, 10), at });
  const st = { settings: { payday: L.DEFAULT_PAYDAY }, accounts: [
    { id: 'checking', name: 'Spend', start: 10000, since: '2026-11-01T00:00:00Z' },
    { id: 'savings', name: 'Save', start: 50000, since: '2026-11-01T00:00:00Z' },
    { id: 'applecash', name: 'Apple Cash', joins: 'checking', start: null, since: '2026-12-05T00:00:00Z' }],
    entries: [ci('a', '2026-12-06T18:00:00Z', { checking: 8000, applecash: 3000 }), ci('b', '2026-12-13T18:00:00Z', { checking: 9000, applecash: 2000 })] };
  eq(L.known(st, 'applecash', st.entries[0]), false, 'Apple Cash unknown before its first check-in');
  eq(L.checkinResult(st, st.entries[0]).spent, 2000, 'first Apple Cash balance is not counted as extra money');
  eq(L.checkinResult(st, st.entries[1]).spent, 0, 'moving $10 from Apple Cash to Spend is not spending');
  eq(L.withJoined(st, 'checking'), 11000, 'Spend + Apple Cash');
  eq(L.investingId(st), null, 'Apple Cash is never the investing account');
  const sr = L.balanceSeries(st, undefined, { withNow: false, combine: true });
  eq(sr.map((x) => x.name), ['Spend + Apple Cash', 'Save'], 'graph: one combined line');
  eq(sr[0].points.map((p) => p.v), [10000, 11000, 11000], 'graph: combined values at each check-in');
  eq(L.paydaySplit(22200, 9000 + 2000, L.DEFAULT_PAYDAY).checking, 8880, 'payday: cap room counts Apple Cash');
  eq(L.paydaySplit(22200, 9000 + 9000, L.DEFAULT_PAYDAY).checking, 2000, 'payday: Apple Cash fills the cap');
}
process.exitCode = fails ? 1 : 0;
