// Money: the road is the page. The weekly check-in is the gas pump: drag its nozzle to the bike's tank, the tank
// fills, and you type each balance. Once a week (Mon–Sun), any day that week. The billboard is the balance graph.
// Everything else (this week, accounts, cash back, history) opens from Settings.
import * as L from '../money/logic.js';
import * as M from '../money/store.js';
import { recheckMoney } from '../money/autocheck.js';
import * as Stats from '../stats.js';
import { celebrate } from './today.js';
import { dayKey, fromDayKey, periodRange, addDays } from '../dates.js';
import { esc, icon, toast, sheet, pageTop } from '../ui.js';
import { roadScene, mountRoad, showRoad, bindBike } from '../scenes/road.js';

const KIND = { expense: 'Expense', income: 'Paycheck', saving: 'To savings', transfer: 'Move' };

// page: null = the road; 'week', 'accounts', 'history', 'settings' (from Settings)
const ui = { page: null, month: dayKey().slice(0, 7) };
let ctx;
const rerender = () => ctx.refresh();
const today = () => dayKey();
const shortDate = (k) => fromDayKey(k).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const timeOf = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();

// Any data change: re-check the Money habits, then show habit moments.
// `dates` are the entry dates touched, so a saving back-dated into an earlier week counts for that week.
function changed(fn, dates = []) {
  const before = Stats.compute();
  fn();
  const weekStart = periodRange('weekly')[0];
  let added = [];
  for (const k of new Set(dates)) {
    if (!k || k >= weekStart) continue;
    const d = fromDayKey(k);
    d.setHours(12);
    added = added.concat(recheckMoney(d));
  }
  added = added.concat(recheckMoney());
  rerender();
  celebrate(before, Stats.compute(), added);
}

const box = (title, body, meta = '') =>
  `<section class="imp-panel"><header class="imp-panel__head"><h2 class="imp-panel__title">${title}</h2><span class="imp-panel__meta">${meta}</span></header><div class="imp-panel__body">${body}</div></section>`;
const nav = (title) => `<div class="food-nav mon-pagenav"><button class="food-back" data-m="back" aria-label="Back">${icon('prev')}</button><h2>${esc(title)}</h2><span></span></div>`;

export function render(root, refresh) {
  ctx = { root, refresh };
  const s = M.getState();
  const PAGES = {
    settings: () => nav('Cash back & currency') + settings(s),
    week: () => nav('This week') + (s.accounts?.length ? `${weekPanel(s)}${checkinPanel(s)}` : accountsPanel(s)),
    accounts: () => nav('Accounts') + accountsPanel(s),
    history: () => nav('History') + history(s),
  };
  if (ui.page && !PAGES[ui.page]) ui.page = null;
  root.innerHTML = ui.page ? `<div class="screen money money-sub roadside"><div class="pg-details">${PAGES[ui.page]()}</div></div>`
    : `<div class="screen money">${scene(s)}</div>`;
  if (!ui.page) {
    mountRoad(root, !!root.closest('.pg')?.classList.contains('is-active'));
    bindBike(root, { onFuel: () => openCheckin(), onLocked: () => toast(`Checked in this week · next opens ${nextOpen()}`) });
  }
  // Settings: put back anything typed before switching pay schedule or saving mode
  if (ui.page === 'settings' && ui.typed) {
    for (const [id, v] of Object.entries(ui.typed)) { const el = root.querySelector('#' + id); if (el) el.value = v; }
  }
}
function keepTyped() {
  ui.typed = { ...(ui.typed || {}) };
  for (const el of ctx.root.querySelectorAll('.money input[id]')) ui.typed[el.id] = el.value;
}
/** A page opened from Settings is open: the shell hides the dots and stops page swipes. */
export const inPage = () => !!ui.page;
/** The Money page came into view: the bike rides if the balance changed. */
export const onShow = () => showRoad();

// The road: the savings goal as a trip. The gas pump is the weekly check-in (drag the nozzle to the tank).
// The billboard shows each balance over time (tap it for the full graph).
function scene(s) {
  const g = s.settings.goal;
  const have = L.balances(s)[g.account] ?? 0;
  const setup = !!s.accounts?.length;
  const acts = setup ? '' : '<button class="sc-btn sc-btn--main" data-m="acct-setup">Set up accounts</button>';
  const done = L.checkedInWeek(s);
  const pump = { done, title: done ? 'DONE' : 'READY', sub: done ? nextOpen(true) : 'This week' };
  return roadScene({ name: g.name, have, target: g.target, fmt: (c) => money(s, c), acts, controls: setup, pump, board: setup ? billboard(s) : '' });
}

// The billboard: one row per account (Apple Cash rides with Spend), its line across every check-in and where it is now
function billboard(s) {
  const series = L.balanceSeries(s, undefined, { withNow: false, combine: true }).filter((x) => x.points.length);
  if (!series.length || L.checkins(s).length < 1) return '<span class="bb-title">Balances</span><span class="bb-empty">Your first check-in starts the graph</span>';
  const pts = series.flatMap((x) => x.points);
  const t = (p) => new Date(p.at).getTime();
  const t0 = Math.min(...pts.map(t)), t1 = Math.max(...pts.map(t), t0 + 86400000);
  let o = 0;
  const rows = series.slice(0, 3).map((sr) => {
    const c = LINE[sr.id] || OTHER[o++ % OTHER.length];
    const vs = sr.points.map((p) => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi - lo < 100) { const mid = (hi + lo) / 2; lo = mid - 50; hi = mid + 50; }
    const x = (p) => 3 + ((t(p) - t0) / (t1 - t0)) * 94, y = (v) => 3 + (1 - (v - lo) / (hi - lo)) * 18;
    const line = sr.points.map((p) => `${x(p).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    const last = sr.points[sr.points.length - 1], prev = sr.points[sr.points.length - 2];
    const d = prev ? last.v - prev.v : 0;
    return `<span class="bb-row"><span class="bb-name"><i style="background:${c}"></i>${esc(sr.name)}</span>
      <svg class="bb-line" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points="${line}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
      <span class="bb-val"><b>${esc(money(s, last.v))}</b>${d ? `<small class="${d > 0 ? 'is-up' : 'is-down'}">${d > 0 ? '▲' : '▼'} ${esc(money(s, Math.abs(d)))}</small>` : ''}</span></span>`;
  }).join('');
  const since = new Date(t0).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `<span class="bb-title">Balances<small>since ${since} · tap for more</small></span>${rows}`;
}

function openGraph() {
  sheet.open({ title: 'Over time', body: graphBody(M.getState()) });
}

/** Leaving Money: start on the main page next time. */
export const reset = () => { ui.page = null; ui.month = today().slice(0, 7); };

function openPage(page) {
  ui.page = page; ui.cbAcct = null; ui.typed = null;
  rerender();
  pageTop(ctx.root);
}

/** From Settings: the savings goal (a sheet) or one of the Money pages */
export function openView(view) {
  if (view === 'goal') return openGoal();
  if (view === 'graph') return openGraph();
  openPage(view);
}

const money = (s, c) => L.fmtMoney(c, s.settings.currency);
const monthNav = () => `<div class="mon-nav"><button class="food-back" data-m="month" data-dir="-1" aria-label="Previous month">${icon('prev')}</button>
  <span class="mon-nav__title">${esc(L.monthLabel(ui.month))}</span>
  <button class="food-back" data-m="month" data-dir="1" aria-label="Next month" ${ui.month >= today().slice(0, 7) ? 'disabled' : ''}>${icon('next')}</button></div>`;

// The Monday the next week's check-in opens ("Mon, Dec 21"; short: "Mon 12/21")
function nextOpen(short = false) {
  const d = addDays(fromDayKey(periodRange('weekly')[1]), 1);
  return short ? `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getMonth() + 1}/${d.getDate()}` : shortDate(dayKey(d));
}
// "Checking −$62.10 · Savings +$40.00": how each account moved since the check-in before
const changeText = (s, r) => Object.entries(r.change).map(([id, v]) => `${acctName(s, id)} ${v >= 0 ? '+' : '−'}${money(s, Math.abs(v))}`).join(' · ');

// This week: the check-in as a tick box (tap it to check in, any day of the week, once)
function weekPanel(s) {
  const [ws, we] = periodRange('weekly');
  const ci = L.checkins(s).filter((e) => !e.source && e.date >= ws && e.date <= we).pop();
  const done = L.checkedInWeek(s);
  const sub = ci ? `Done ${shortDate(ci.date)} · next opens ${nextOpen()}` : done ? `Done for this week · next opens ${nextOpen()}` : `Open any day until ${shortDate(we)}`;
  return box('This week', `<button class="mon-week__row${done ? ' is-done' : ''}" data-m="checkin">
      <span class="imp-check${done ? ' is-on' : ''}">${icon('check')}</span>
      <span class="mon-row__mid"><span class="mon-week__title">Weekly check-in</span><span class="mon-row__sub">${esc(sub)}</span></span>${icon('next', 'mon-row__go')}</button>`, `${done ? 1 : 0}/1`);
}

// The last check-in: how each account moved since the one before (or since the starting balances)
function checkinPanel(s) {
  const last = L.lastCheckin(s);
  if (!last) return '';
  const r = L.checkinResult(s, last);
  const ids = Object.keys(r.change);
  const total = ids.reduce((t, id) => t + r.change[id], 0);
  const cell = (label, v) => `<div><span>${esc(label)}</span><b class="${v >= 0 ? 'mon-in' : 'mon-over'}">${v >= 0 ? '+' : '−'}${money(s, Math.abs(v))}</b></div>`;
  return box('Last check-in', `<div class="mon-stack">
      <div class="mon-ci__stats">${ids.map((id) => cell(acctName(s, id), r.change[id])).join('')}${ids.length > 1 ? cell('Total', total) : ''}</div>
      <p class="mon-note">Change since the check-in before.</p></div>`, shortDate(last.date));
}

// Graph: one line per account, every check-in, all time
const LINE = { checking: '#3b82f6', savings: '#22c55e' };
const OTHER = ['#a855f7', '#f97316', '#eab308', '#ef4444'];
function graphBody(s) {
  // Real numbers only: each account's starting balance and what the bank showed at each check-in
  const series = L.balanceSeries(s, undefined, { withNow: false, combine: true }).filter((x) => x.points.length);
  const pts = series.flatMap((x) => x.points);
  if (!series.length || L.checkins(s).length < 1) return '<p class="mon-empty">Your first check-in starts the graph.</p>';
  const t = (p) => new Date(p.at).getTime();
  const t0 = Math.min(...pts.map(t)), t1 = Math.max(...pts.map(t), t0 + 86400000);
  let o = 0;
  const color = (id) => LINE[id] || OTHER[o++ % OTHER.length];
  // One small graph per account, each on its own scale, so a drop always shows as a drop (below $0 too)
  const W = 320, H = 112, L0 = 34, R0 = 34, T0 = 30, B0 = 30;
  const x = (p) => L0 + ((t(p) - t0) / (t1 - t0)) * (W - L0 - R0);
  const chart = (sr) => {
    const c = color(sr.id);
    const vs = sr.points.map((p) => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi - lo < 100) { const mid = (hi + lo) / 2; lo = mid - 50; hi = mid + 50; } // a steady balance draws a flat line in the middle
    const y = (v) => T0 + (1 - (v - lo) / (hi - lo)) * (H - T0 - B0);
    // Value labels: each one tries spots around its dot (above, below, right, left, then further out) and takes the
    // first that stays inside the graph without touching another label or dot. Newest first, so it always gets the best spot.
    const pos = sr.points.map((p) => ({ px: x(p), py: y(p.v), txt: money(s, p.v) }));
    const boxes = pos.map((q) => ({ x1: q.px - 4.5, x2: q.px + 4.5, y1: q.py - 4.5, y2: q.py + 4.5 })); // the dots
    const hit = (r) => boxes.some((o) => r.x1 < o.x2 && r.x2 > o.x1 && r.y1 < o.y2 && r.y2 > o.y1);
    const placed = [];
    for (let i = pos.length - 1; i >= 0; i--) {
      const q = pos[i];
      const w = q.txt.length * 5.6 + 2;
      const spots = [];
      for (const dy of [0, -11, 11, -22, 22]) {
        spots.push(['middle', q.px, q.py - 8 + Math.min(0, dy)], ['middle', q.px, q.py + 15 + Math.max(0, dy)]);
        spots.push(['start', q.px + 7, q.py + 3.5 + dy], ['end', q.px - 7, q.py + 3.5 + dy]);
      }
      for (const [anchor, tx, ty] of spots) {
        const x1 = anchor === 'start' ? tx : anchor === 'end' ? tx - w : tx - w / 2;
        const r = { x1, x2: x1 + w, y1: ty - 8, y2: ty + 2 };
        if (r.x1 < 0 || r.x2 > W || r.y1 < 0 || r.y2 > H || hit(r)) continue;
        boxes.push(r);
        placed.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" fill="${c}" class="mon-graph__val">${esc(q.txt)}</text>`);
        break;
      }
    }
    const labels = placed.join('');
    const zero = lo < 0 && hi > 0 ? `<line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" class="mon-graph__zero"/>` : '';
    return `<div class="mon-graph__row"><span class="mon-graph__name"><i style="background:${c}"></i>${esc(sr.name)}</span>
      <svg class="mon-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(sr.name)} at each check-in">
        <line x1="0" x2="${W}" y1="${H - 1}" y2="${H - 1}" class="mon-graph__grid"/>${zero}
        <polyline fill="none" stroke="${c}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${sr.points.map((p) => `${x(p).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}"/>
        ${sr.points.map((p) => `<circle cx="${x(p).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.5" fill="${c}" class="mon-graph__dot"/>`).join('')}
        ${labels}</svg></div>`;
  };
  const fmtD = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${series.map(chart).join('')}
    <div class="mon-graph__axis"><span>${fmtD(t0)}</span><span>${fmtD(t1)}</span></div>`;
}

// ---- Accounts ----
const acctName = (s, id) => s.accounts.find((a) => a.id === id)?.name || 'Deleted account';
function accountsPanel(s) {
  if (!s.accounts?.length) {
    return box('Accounts', `<button class="mon-row" data-m="acct-setup">${icon('bank', 'mon-row__icon')}
      <span class="mon-row__mid"><span class="mon-row__name">Set up accounts</span><span class="mon-row__sub">Track your checking and savings balances</span></span>${icon('next', 'mon-row__go')}</button>`);
  }
  const bal = L.balances(s);
  const rows = s.accounts.map((a) => `<button class="mon-row" data-m="acct" data-id="${esc(a.id)}">${icon(a.icon || 'cash', 'mon-row__icon')}
      <span class="mon-row__mid"><span class="mon-row__name">${esc(a.name)}</span>${a.joins ? `<span class="mon-row__sub">${L.known(s, a.id) ? `Counts with ${esc(acctName(s, a.joins))}` : 'Type it at your next check-in'}</span>` : ''}</span>
      <span class="mon-row__amt${bal[a.id] < 0 ? ' mon-over' : ''}">${L.known(s, a.id) ? money(s, bal[a.id]) : '—'}</span></button>`).join('');
  const total = s.accounts.reduce((t, a) => t + (bal[a.id] || 0), 0);
  const totalRow = `<div class="mon-row mon-total"><span class="mon-row__mid"><span class="mon-row__name">Total</span></span><span class="mon-row__amt">${money(s, total)}</span></div>`;
  return box('Accounts', `${rows}${totalRow}
    <p class="mon-note">Balances change at your weekly check-in (the gas pump).</p>
    ${cashbackRow(s)}`, `<button class="mon-link" data-m="acct-add" aria-label="Add account">${icon('plus')}Add</button>`);
}

function openAccountSetup() {
  sheet.open({
    title: 'Set up accounts',
    body: `<p class="mon-note">Enter what each account has right now (check your bank). From here on, paychecks go into Checking, expenses come out of it, and savings move Checking → Savings.</p>
      <label class="imp-field"><span class="imp-label">Checking balance</span><span class="food-unit"><input class="imp-input" id="a-chk" inputmode="decimal" placeholder="0.00"><span>$</span></span></label>
      <label class="imp-field"><span class="imp-label">Savings balance</span><span class="food-unit"><input class="imp-input" id="a-sav" inputmode="decimal" placeholder="0.00"><span>$</span></span></label>
      <p class="food-err" id="a-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" id="a-save">Start tracking</button>`,
    onMount(b) {
      b.onclick = (ev) => {
        if (!ev.target.closest('#a-save')) return;
        const chk = L.toCents(b.querySelector('#a-chk').value || '0'), sav = L.toCents(b.querySelector('#a-sav').value || '0');
        if (Number.isNaN(chk) || Number.isNaN(sav)) { b.querySelector('#a-err').textContent = 'Enter the balances as numbers.'; return; }
        const since = new Date().toISOString();
        const start = { checking: chk, savings: sav };
        M.saveAccounts(L.DEFAULT_ACCOUNTS.map((a) => ({ ...a, start: start[a.id], since })));
        sheet.close();
        rerender();
        toast('Accounts set up');
      };
    },
  });
}

function openAccount(id) {
  const s = M.getState();
  const a = s.accounts.find((x) => x.id === id);
  if (!a) return;
  const bal = L.balances(s)[id];
  const builtIn = L.DEFAULT_ACCOUNTS.some((d) => d.id === id);
  sheet.open({
    title: a.name,
    body: `<div class="mon-pay"><span class="imp-label">Balance in Improve</span><b>${money(s, bal)}</b></div>
      <label class="imp-field"><span class="imp-label">Name</span><input class="imp-input" id="a-name" maxlength="24" value="${esc(a.name)}"></label>
      <button class="imp-btn imp-btn--secondary imp-btn--block" id="a-rename">Save name</button>
      ${builtIn ? '' : `<button class="imp-btn imp-btn--danger imp-btn--block" id="a-del">${icon('trash')}Delete account</button>`}`,
    onMount(b) {
      b.onclick = (ev) => {
        const t = ev.target.closest('button');
        if (!t) return;
        if (t.id === 'a-rename') {
          const name = b.querySelector('#a-name').value.trim() || a.name;
          M.saveAccounts(M.getState().accounts.map((x) => (x.id === id ? { ...x, name } : x)));
          sheet.close(); rerender(); toast('Saved');
        }
        if (t.id === 'a-del' && confirm(`Delete "${a.name}"? Entries that used it stay in History.`)) {
          M.saveAccounts(M.getState().accounts.filter((x) => x.id !== id));
          sheet.close(); rerender(); toast('Account deleted');
        }
      };
    },
  });
}

function openAddAccount() {
  sheet.open({
    title: 'New account',
    body: `<label class="imp-field"><span class="imp-label">Name</span><input class="imp-input" id="n-name" maxlength="24" placeholder="e.g. Cash"></label>
      <label class="imp-field"><span class="imp-label">Balance right now</span><span class="food-unit"><input class="imp-input" id="n-bal" inputmode="decimal" placeholder="0.00"><span>$</span></span></label>
      <button class="imp-btn imp-btn--primary imp-btn--block" id="n-save">Add account</button>`,
    onMount(b) {
      b.onclick = (ev) => {
        if (!ev.target.closest('#n-save')) return;
        const name = b.querySelector('#n-name').value.trim();
        const start = L.toCents(b.querySelector('#n-bal').value || '0');
        if (!name) return toast('Name needed');
        if (Number.isNaN(start)) return toast('Enter the balance as a number');
        M.saveAccounts([...M.getState().accounts, { id: 'a_' + M.newCategoryId(), name, icon: 'cash', start, since: new Date().toISOString() }]);
        sheet.close(); rerender(); toast('Account added');
      };
    },
  });
}

// Card cash back: the estimate for this month so far, and a quick "Log" for the deposit when it lands
// (the bank pays last month's cash back early this month).
function cashbackRow(s) {
  const cb = s.settings.cashback || {};
  if (!(cb.rate > 0)) return '';
  const mk = today().slice(0, 7);
  const last = L.shiftMonth(mk, -1);
  const [a, b] = L.monthRange(mk);
  const got = s.entries.filter((e) => e.kind === 'cashback' && e.date >= a && e.date <= b);
  const sofar = `≈ ${money(s, L.cashbackFor(s, mk))} so far in ${L.monthLabel(mk).split(' ')[0]}`;
  const sub = got.length
    ? `Got ${money(s, got.reduce((t, e) => t + e.amount, 0))} on ${shortDate(got[got.length - 1].date).replace(/^\w+, /, '')} · ${sofar}`
    : `≈ ${money(s, L.cashbackFor(s, last))} for ${L.monthLabel(last).split(' ')[0]} · ${sofar}`;
  return `<div class="mon-row mon-payrow">${icon('star', 'mon-row__icon')}
    <span class="mon-row__mid"><span class="mon-row__name">Cash back · ${cb.rate}%</span><span class="mon-row__sub">${esc(sub)}</span></span>
    ${got.length ? '' : '<button class="imp-btn imp-btn--sm imp-btn--secondary" data-m="cashback">Log</button>'}</div>`;
}

function openCashback(e = null) {
  const s = M.getState();
  const cb = s.settings.cashback || {};
  const last = L.shiftMonth(today().slice(0, 7), -1);
  let acct = e?.account || cb.account || 'savings';
  const accts = s.accounts || [];
  sheet.open({
    title: e ? 'Edit cash back' : 'Log cash back',
    body: `<label class="imp-field"><span class="imp-label">Amount</span><span class="food-unit"><input class="imp-input mon-amt" id="c-amt" inputmode="decimal" placeholder="0.00" value="${e ? e.amount / 100 : (L.cashbackFor(s, last) / 100 || '')}"><span>${esc(s.settings.currency)}</span></span></label>
      ${e ? '' : `<p class="mon-note">Filled in with ${cb.rate}% of ${L.monthLabel(last).split(' ')[0]}'s logged spending. Change it to what the bank actually paid.</p>`}
      ${accts.length ? `<div class="imp-field"><span class="imp-label">Into</span><div class="mon-chips">${accts.map((a) => `<button type="button" data-acct="${esc(a.id)}" class="mon-chip${acct === a.id ? ' is-on' : ''}">${icon(a.icon || 'cash')}${esc(a.name)}</button>`).join('')}</div></div>` : ''}
      <label class="imp-field"><span class="imp-label">Date</span><input class="imp-input" type="date" id="c-date" value="${e?.date || today()}" max="${today()}"></label>
      <p class="food-err" id="c-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" id="c-save">${e ? 'Save' : 'Add cash back'}</button>
      ${e ? `<button class="imp-btn imp-btn--danger imp-btn--block" id="c-del">${icon('trash')}Delete</button>` : ''}`,
    onMount(b) {
      b.onclick = (ev) => {
        const t = ev.target.closest('button');
        if (!t) return;
        if (t.dataset.acct) { acct = t.dataset.acct; b.querySelectorAll('.mon-chip').forEach((x) => x.classList.toggle('is-on', x === t)); return; }
        if (t.id === 'c-save') {
          const amount = L.toCents(b.querySelector('#c-amt').value);
          if (!(amount > 0)) { b.querySelector('#c-err').textContent = 'Enter an amount above 0.'; return; }
          const date = b.querySelector('#c-date').value || today();
          sheet.close();
          changed(() => M.upsertEntry({ ...(e || {}), kind: 'cashback', amount, account: acct, note: 'Cash back', date }), [date, e?.date]);
          toast(e ? 'Saved' : 'Cash back added');
        }
        if (t.id === 'c-del' && confirm('Delete this cash back?')) { sheet.close(); changed(() => M.deleteEntry(e.id), [e.date]); toast('Deleted'); }
      };
    },
  });
}

// Weekly check-in: type what the bank shows for each account (filled in with what Improve has). Once a week.
function openCheckin(e = null, source = e?.source || null) {
  if (!e && L.checkedInWeek(M.getState())) return toast(`Checked in this week · next opens ${nextOpen()}`);
  const s = M.getState();
  const exp = e ? e.balances : L.balances(s);
  const upd = source === 'update';
  sheet.open({
    title: e ? (source ? 'Edit balances' : 'Edit check-in') : upd ? 'Update balances' : 'Weekly check-in',
    body: `<p class="mon-note">${upd ? 'Open Greenlight and type each balance. This re-syncs Improve with your bank (it isn\'t your Sunday check-in).' : `Open your bank app${L.joinedTo(s, 'checking').length ? ' and Wallet' : ''} and type each balance. Improve shows how each one moved since your last check-in.`}</p>
      ${s.accounts.map((a) => `<label class="imp-field"><span class="imp-label">${icon(a.icon || 'cash')} ${esc(a.name)}${a.joins ? ` <small class="mon-joins">counts with ${esc(acctName(s, a.joins))}</small>` : ''}</span><span class="food-unit"><input class="imp-input" data-bal="${esc(a.id)}" inputmode="decimal" placeholder="${e || L.known(s, a.id) ? ((exp[a.id] ?? 0) / 100).toFixed(2) : 'Type it (Wallet app)'}" value="${e && a.id in e.balances ? e.balances[a.id] / 100 : ''}"><span>${esc(s.settings.currency)}</span></span></label>`).join('')}
      <p class="mon-note">Leave one blank if it hasn't changed.</p>
      <p class="food-err" id="ci-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" id="ci-save">${e ? 'Save' : 'Check in'}</button>
      ${e ? `<button class="imp-btn imp-btn--danger imp-btn--block" id="ci-del">${icon('trash')}Delete</button>` : ''}`,
    onMount(b) {
      b.onclick = (ev) => {
        const t = ev.target.closest('button');
        if (!t) return;
        if (t.id === 'ci-save') {
          // A blank account hasn't changed: it isn't stored, so it follows its balance (and any fix to an earlier entry)
          const balances = {};
          for (const inp of b.querySelectorAll('[data-bal]')) {
            const raw = inp.value.trim();
            if (!raw) continue;
            const v = L.toCents(raw);
            if (Number.isNaN(v)) { b.querySelector('#ci-err').textContent = 'Type the balances as numbers.'; return; }
            balances[inp.dataset.bal] = v;
          }
          const entry = { ...(e || {}), kind: 'checkin', balances, amount: 0, note: '', date: e?.date || today(), ...(source ? { source } : {}) };
          sheet.close();
          changed(() => M.upsertEntry(entry), [entry.date]);
          const saved = M.getState().entries.find((x) => x.kind === 'checkin' && x.date === entry.date && (!e || x.id === e.id));
          if (saved) toast(upd ? 'Balances updated' : `Checked in · ${changeText(M.getState(), L.checkinResult(M.getState(), saved)) || 'no change'}`);
        }
        if (t.id === 'ci-del' && confirm('Delete this check-in?')) { sheet.close(); changed(() => M.deleteEntry(e.id), [e.date]); toast('Deleted'); }
      };
    },
  });
}

// The savings goal (name, target, which account counts)
function openGoal() {
  const s = M.getState();
  const g = s.settings.goal;
  let acct = g.account;
  sheet.open({
    title: 'Savings goal',
    body: `<label class="imp-field"><span class="imp-label">Saving for</span><input class="imp-input" id="g-name" maxlength="30" value="${esc(g.name)}"></label>
      <label class="imp-field"><span class="imp-label">Target</span><span class="food-unit"><input class="imp-input" id="g-target" inputmode="decimal" value="${g.target / 100}"><span>${esc(s.settings.currency)}</span></span></label>
      ${s.accounts?.length ? `<div class="imp-field"><span class="imp-label">Counts the money in</span><div class="mon-chips">${s.accounts.map((a) => `<button type="button" data-acct="${esc(a.id)}" class="mon-chip${acct === a.id ? ' is-on' : ''}">${icon(a.icon || 'cash')}${esc(a.name)}</button>`).join('')}</div></div>` : ''}
      <button class="imp-btn imp-btn--primary imp-btn--block" id="g-save">Save</button>`,
    onMount(b) {
      b.onclick = (ev) => {
        const t = ev.target.closest('button');
        if (!t) return;
        if (t.dataset.acct) { acct = t.dataset.acct; b.querySelectorAll('.mon-chip').forEach((x) => x.classList.toggle('is-on', x === t)); return; }
        if (t.id !== 'g-save') return;
        const target = L.toCents(b.querySelector('#g-target').value);
        if (!(target > 0)) return toast('Enter a target above 0');
        M.saveSettings({ goal: { name: b.querySelector('#g-name').value.trim() || 'Goal', target, account: acct } });
        sheet.close(); rerender(); toast('Goal saved');
      };
    },
  });
}

// All accounts right after a check-in (an account left blank keeps what it had)
function checkinTotal(s, e) {
  const before = L.balances(s, e);
  return (s.accounts || []).reduce((t, a) => t + (a.id in (e.balances || {}) ? e.balances[a.id] : before[a.id] || 0), 0);
}

// History: everything logged this month, newest first, with the time it was logged
function history(s) {
  const [start, end] = L.monthRange(ui.month);
  const list = L.inRange(s.entries, start, end).sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
  const cat = (id) => (s.categories || []).find((c) => c.id === id);
  const days = [...new Set(list.map((e) => e.date))];
  const rows = days.map((d) => `<div class="mon-day">${d === today() ? 'Today' : shortDate(d)}</div>` + list.filter((e) => e.date === d).map((e) => {
    const c = e.kind === 'expense' ? cat(e.cat) : null;
    if (e.kind === 'checkin' && e.source) {
      const label = { setup: 'Starting balances', payday: 'Spend balance (payday)', update: 'Balances updated' }[e.source] || 'Balances';
      return `<button class="mon-row" data-m="edit" data-id="${e.id}">${icon('bank', 'mon-row__icon mon-k-checkin')}
        <span class="mon-row__mid"><span class="mon-row__name">${label}</span><span class="mon-row__sub">${esc(Object.entries(e.balances || {}).map(([id, v]) => `${acctName(s, id)} ${money(s, v)}`).join(' · '))}</span></span></button>`;
    }
    if (e.kind === 'checkin') {
      const r = L.checkinResult(s, e);
      return `<button class="mon-row" data-m="edit" data-id="${e.id}">${icon('check', 'mon-row__icon mon-k-checkin')}
        <span class="mon-row__mid"><span class="mon-row__name">Check-in</span><span class="mon-row__sub">${esc(changeText(s, r) || 'No change')}</span></span>
        <span class="mon-row__amt">${money(s, checkinTotal(s, e))}</span></button>`;
    }
    const ic = { income: 'bank', saving: 'piggy', transfer: 'bank', adjust: 'scroll', cashback: 'star' }[e.kind] || c?.icon || 'cash';
    const title = e.payday ? 'Payday' : e.kind === 'adjust' ? 'Balance fix' : e.kind === 'transfer' ? e.note || `${acctName(s, e.from)} → ${acctName(s, e.to)}` : e.note || (e.kind === 'expense' ? c?.name || 'Expense' : KIND[e.kind]);
    const what = e.kind === 'adjust' ? `Matched ${acctName(s, e.account)} to bank` : e.kind === 'transfer' ? 'Moved money' : e.kind === 'cashback' ? `Into ${acctName(s, e.account || 'savings')}`
      : L.beforeTracking(s, e) ? 'Before tracking' : e.kind === 'expense' ? (e.note ? c?.name || 'Other' : '')
      : e.kind === 'income' && e.splits?.length > 1 ? e.splits.map((x) => `${acctName(s, x.account)} ${money(s, x.amount)}`).join(' · ') : e.note ? KIND[e.kind] : '';
    const time = e.at && dayKey(new Date(e.at)) === e.date ? timeOf(e.at) : '';
    const sub = [time, what].filter(Boolean).join(' · ');
    return `<button class="mon-row" data-m="edit" data-id="${e.id}">${icon(ic, `mon-row__icon mon-k-${e.kind}`)}
      <span class="mon-row__mid"><span class="mon-row__name">${esc(title)}</span>${sub ? `<span class="mon-row__sub">${esc(sub)}</span>` : ''}</span>
      <span class="mon-row__amt mon-k-${e.kind}">${e.kind === 'expense' || e.kind === 'transfer' || e.amount < 0 ? '' : '+'}${money(s, e.amount)}</span></button>`;
  }).join('')).join('');
  return box('History', `${monthNav()}${rows || '<p class="mon-empty">Nothing logged this month.</p>'}`);
}


// Settings: cash back and currency
function settings(s) {
  return `${cashbackBox(s)}
    ${box('Other', `<div class="mon-stack">
      <label class="imp-field"><span class="imp-label">Currency symbol</span><input class="imp-input" id="s-cur" maxlength="3" value="${esc(s.settings.currency)}"></label>
      <p class="food-err" id="s-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-m="save-settings">Save settings</button>
      <p class="mon-note">Money is included in the backup in Settings.</p></div>`)}`;
}

// Card cash back: % of spending, and the account it's paid into
function cashbackBox(s) {
  const cb = s.settings.cashback || {};
  const acct = ui.cbAcct || cb.account || 'savings';
  const accts = s.accounts || [];
  return box('Cash back', `<div class="mon-stack">
    <p class="mon-note">If your card pays cash back, set the rate. Money shows about how much you've earned this month, and you log the deposit when the bank pays it.</p>
    <label class="imp-field"><span class="imp-label">Rate (blank = off)</span><span class="food-unit"><input class="imp-input" id="cb-rate" inputmode="decimal" placeholder="0" value="${cb.rate || ''}"><span>%</span></span></label>
    ${accts.length ? `<div class="imp-field"><span class="imp-label">Paid into</span><div class="mon-chips">${accts.map((a) => `<button type="button" data-m="cb-acct" data-id="${esc(a.id)}" class="mon-chip${acct === a.id ? ' is-on' : ''}">${icon(a.icon || 'cash')}${esc(a.name)}</button>`).join('')}</div></div>` : ''}
  </div>`);
}

// ---------- Events ----------
export function bind(root) {
  const mine = () => root.dataset.tab === 'money';

  root.addEventListener('click', (ev) => {
    if (!mine()) return;
    const el = ev.target.closest('[data-m]');
    if (!el) return;
    const s = M.getState();
    switch (el.dataset.m) {
      case 'page': openPage(el.dataset.page); break;
      case 'back': openPage(null); break;
      case 'month': ui.month = L.shiftMonth(ui.month, Number(el.dataset.dir)); rerender(); break;
      case 'edit': {
        const entry = s.entries.find((e) => e.id === el.dataset.id);
        if (entry?.kind === 'cashback') openCashback(entry);
        else if (entry?.kind === 'checkin') openCheckin(entry);
        else if (entry?.kind === 'adjust') {
          if (confirm(`Remove this ${money(s, entry.amount)} balance fix?`)) { M.deleteEntry(entry.id); rerender(); toast('Removed'); }
        }
        break;
      }
      case 'acct-setup': openAccountSetup(); break;
      case 'cashback': openCashback(); break;
      case 'checkin': openCheckin(); break;
      case 'goal': openGoal(); break;
      case 'graph': openGraph(); break;
      case 'acct': openAccount(el.dataset.id); break;
      case 'acct-add': openAddAccount(); break;

      case 'cb-acct': keepTyped(); ui.cbAcct = el.dataset.id; rerender(); break;
      case 'save-settings': saveSettings(s); break;
    }
  });
}

function saveSettings(s) {
  const err = ctx.root.querySelector('#s-err');
  const currency = ctx.root.querySelector('#s-cur').value.trim() || '$';
  const rateRaw = ctx.root.querySelector('#cb-rate')?.value.trim() || '';
  const rate = rateRaw ? Number(rateRaw) : 0;
  if (!(rate >= 0 && rate <= 20)) { err.textContent = 'Cash back rate must be 0–20%.'; return; }
  const cashback = { rate, account: ui.cbAcct || s.settings.cashback?.account || 'savings' };
  ui.cbAcct = null;
  ui.typed = null;
  ui.page = null;
  changed(() => M.saveSettings({ currency, cashback, setup: true }));
  pageTop(ctx.root);
  toast('Settings saved');
}

export const recheck = () => recheckMoney();
