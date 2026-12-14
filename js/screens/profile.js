// Settings (the gear): your name, then each page's settings and lists (Food, Water, Money, Journal), then backup.
// A row marked `tab:view` opens that page's view; `:sheet` ones open over Settings, the rest open on their page
// and Back comes back here. (Ranks editor kept but not shown while levels are hidden.)
import * as H from '../habits.js';
import * as R from '../rewards.js';
import * as Stats from '../stats.js';
import * as Backup from '../backup.js';
import { dayKey, appNow } from '../dates.js';
import { getRanks, saveRanks, DEFAULT_RANKS } from '../levels.js';
import { esc, icon, panel, streakBadge, sheet, toast } from '../ui.js';
import * as F from '../food/store.js';
import * as M from '../money/store.js';
import * as ML from '../money/logic.js';
import * as J from '../journal/store.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? '' : 's'}`;

function weightSub() {
  const all = F.weighIns(), goal = F.getWeightGoal();
  if (!all.length) return goal ? `Goal ${goal} lb · no weigh-ins yet` : 'Weigh-ins, goal and graph';
  return `${all[all.length - 1].lb.toFixed(1)} lb${goal ? ` · goal ${goal} lb` : ''} · ${plural(all.length, 'weigh-in')}`;
}

function habitsSub() {
  const hs = H.getHabits();
  return hs.length ? hs.map((h) => h.name).join(' · ') : 'None yet';
}

// One settings group per page
function pageGroups() {
  const open = (to, ic, title, sub) => `<button class="g-row" data-open="${to}"><span class="g-icon">${icon(ic)}</span><span class="g-main"><span class="g-title">${title}</span>${sub ? `<span class="g-sub">${esc(sub)}</span>` : ''}</span>${icon('next', 'prof-go')}</button>`;
  const group = (title, rows) => `<section class="set-sec"><h2 class="set-h">${title}</h2><div class="group prof-group">${rows}</div></section>`;
  const fs = F.getState(), g = F.getGoals();
  const ms = M.getState();
  const goal = ms.settings.goal;
  const cur = (c) => ML.fmtMoney(c, ms.settings.currency);
  const setup = !!ms.accounts?.length;
  const days = Object.keys(J.getJournal().days).filter((k) => k < dayKey()).length;
  const jw = J.getJournal().settings;
  return group('Food', open('food:foods', 'food', 'Saved foods', plural(fs.foods.length, 'food'))
      + open('food:meals', 'bag', 'Saved meals', plural(fs.savedMeals.length, 'meal'))
      + open('food:goals', 'star', 'Goals', `${fmt(g.calGoal)} cal · ${fmt(g.proteinGoal)} g protein`)
      + open('food:weight', 'scale', 'Weight', weightSub()))
    + group('Water', open('water:goals:sheet', 'star', 'Goal', `${fmt(g.waterGoal)} oz a day`)
      + open('water:week:sheet', 'calendar', 'This week', 'Every day\'s glass'))
    + group('Money', open('money:goal:sheet', 'star', 'Savings goal', `${goal.name} · ${cur(goal.target)}`)
      + (setup ? open('money:week', 'calendar', 'This week', 'Check-in, paychecks and totals')
        + open('money:accounts', 'bank', 'Accounts', ms.accounts.map((a) => a.name).join(' · '))
        + open('money:payday', 'cash', 'Paycheck split', 'How each paycheck divides, every payday')
        + open('money:history', 'scroll', 'History', 'Everything logged, month by month')
        + open('money:graph:sheet', 'trophy', 'Balances over time', 'The billboard, full size')
        + open('money:settings', 'piggy', 'Cash back & currency', ms.settings.cashback?.rate ? `${ms.settings.cashback.rate}% cash back` : 'Card cash back, currency')
        : open('money:accounts', 'bank', 'Set up accounts', 'Your checking and savings balances')))
    + group('Journal', open('journal:pages', 'book', 'All pages', days ? plural(days, 'page') : 'Nothing yet')
      + open('journal:goal:sheet', 'quill', 'Word goal', `${fmt(jw.minWords)} words a day`))
    + group('Habits', open('habits:list', 'check', 'Your habits', habitsSub())
      + open('habits:new:sheet', 'plus', 'Add a habit', 'Daily · tap for Full, hold for 2-min'));
}

export function render(root) {
  const p = H.getProfile();
  const st = Stats.compute();
  const habitsOn = false; // the old totals and streak list; the Habits tab (Dec 2026) shows its own streaks
  const streaks = R.allStreaks();
  const pc = R.perfectCounts();
  const last = Backup.lastBackup();
  const daysSince = last ? Math.floor((Date.now() - new Date(last)) / 86400000) : null;

  const streakList = streaks.length
    ? streaks.slice(0, 10).map((s) => `<div class="prof-streak${R.tier(s.count, s.h.frequency) >= 4 ? (s.atRisk ? ' is-silver' : ' is-gold') : ''}${s.atRisk ? ' is-risk' : ''}"><span>${esc(s.h.name)}</span>${streakBadge({ count: s.count, atRisk: s.atRisk, lv: Math.max(1, R.tier(s.count, s.h.frequency)), unit: R.unitOf(s.h)[s.count === 1 ? 0 : 1], warn: H.isFastFood(s.h) ? 'no passes left' : 'go Full today' })}</div>`).join('')
    : `<p class="imp-muted prof-note">Complete a habit in back-to-back periods to start a streak.</p>`;

  const lastTxt = last ? (daysSince ? `${daysSince} day${daysSince === 1 ? '' : 's'} ago` : 'today') : 'never';
  const row = (act, ic, title, sub) => `<button class="g-row" data-act="${act}"><span class="g-icon">${icon(ic)}</span><span class="g-main"><span class="g-title">${title}</span>${sub ? `<span class="g-sub">${sub}</span>` : ''}</span>${icon('next', 'prof-go')}</button>`;
  root.innerHTML = `<div class="screen">
    <section class="imp-panel"><div class="imp-panel__body">
      <button class="prof-me" data-act="edit-name" aria-label="Rename"><span class="prof-avatar">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</span>
        <span class="prof-me__name">${esc(p.name)}</span>${icon('edit', 'prof-go')}</button>
      ${habitsOn ? `<div class="prof-totals">
        <div><b>${fmt(pc.days)}</b><span>Perfect Days</span></div>
        <div${pc.weeks ? ' class="is-gold"' : ''}><b>${fmt(pc.weeks)}</b><span>Perfect Weeks</span></div>
        <div${pc.months ? ' class="is-gold"' : ''}><b>${fmt(pc.months)}</b><span>Perfect Months</span></div>
        <div><b>${fmt(st.checkins)}</b><span>Check-ins</span></div>
        <div><b>${fmt(streaks.length)}</b><span>Streaks</span></div>
      </div>` : ''}
    </div></section>
    ${pageGroups()}
    ${habitsOn && streaks.length ? panel({ title: 'Streaks', body: streakList }) : ''}
    <section class="imp-panel"><header class="imp-panel__head"><h2 class="imp-panel__title">Backup</h2><span class="imp-panel__meta ${daysSince == null || daysSince > 7 ? 'prof-warn' : ''}">Last: ${lastTxt}</span></header>
      <div class="imp-panel__body"><div class="group prof-group">
        ${row('export', 'scroll', 'Export backup', 'Save a file to Files or iCloud')}
        ${row('import', 'bank', 'Import', 'Replaces everything with a backup')}
      </div><input type="file" id="importFile" accept="application/json,.json" hidden></div></section>
    <p class="prof-foot">Everything stays on this phone (keys start with imp_). Nothing is sent anywhere.<br>
      Icons by <a href="https://lucide.dev" target="_blank" rel="noopener">Lucide</a> (ISC). Fonts: Fraunces, Nunito Sans and Nunito (SIL OFL).</p>
  </div>`;
}

export function bind(root, refresh) {
  root.addEventListener('click', async (e) => {
    if (root.dataset.tab !== 'profile') return;
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'edit-name') openNameSheet(refresh);
    if (act === 'edit-ranks') openRanks(refresh);
    if (act === 'export') {
      try {
        if (await Backup.exportBackup()) { toast('Backup saved'); refresh(); }
      } catch (err) {
        console.warn(err);
        toast('Export failed');
      }
    }
    if (act === 'import') root.querySelector('#importFile')?.click();
  });
  root.addEventListener('change', async (e) => {
    if (root.dataset.tab !== 'profile' || e.target.id !== 'importFile' || !e.target.files[0]) return;
    const text = await e.target.files[0].text();
    e.target.value = '';
    const res = Backup.parseBackup(text);
    if (!res.ok) return alert(res.error);
    const when = new Date(res.backup.exportedAt).toLocaleString();
    if (!confirm(`Replace ALL current Improve data with the backup from ${when}? This can't be undone.`)) return;
    Backup.restoreBackup(res.backup);
    location.reload();
  });
}

export function openNameSheet(refresh) {
  const p = H.getProfile();
  sheet.open({
    title: 'Your name',
    body: `<label class="imp-field"><span class="imp-label">Name</span><input class="imp-input" id="n-name" maxlength="16" value="${esc(p.name)}" autocomplete="off"></label>
      <button class="imp-btn imp-btn--primary imp-btn--block" id="n-save">Save</button>`,
    onMount(b) {
      b.onclick = (e) => {
        if (!e.target.closest('#n-save')) return;
        const name = b.querySelector('#n-name').value.trim() || 'PLAYER';
        H.saveProfile({ ...p, name });
        sheet.close();
        refresh();
        toast('Saved');
      };
    },
  });
}

function openRanks(refresh) {
  let list = getRanks().map((r) => ({ ...r }));
  const body = () => `
    <div class="rank-list">${list.map((r, i) => `
      <div class="rank-row">
        <label class="imp-field"><span class="imp-label">From LV</span><input class="imp-input" type="number" inputmode="numeric" min="1" max="999" data-min="${i}" value="${r.min}" ${i === 0 ? 'disabled' : ''}></label>
        <label class="imp-field"><span class="imp-label">Name</span><input class="imp-input" maxlength="20" data-name="${i}" value="${esc(r.name)}"></label>
        <button class="imp-btn imp-btn--sm imp-btn--ghost rank-del" data-del="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Delete rank">${icon('trash')}</button>
      </div>`).join('')}</div>
    <p class="imp-label">The first rank always starts at LV 1.</p>
    <button class="imp-btn imp-btn--secondary imp-btn--block" id="r-add">${icon('plus')}Add rank</button>
    <button class="imp-btn imp-btn--primary imp-btn--block" id="r-save">Save</button>
    <button class="imp-btn imp-btn--ghost imp-btn--block" id="r-reset">Reset to defaults</button>`;
  sheet.open({
    title: 'Ranks',
    body: body(),
    onMount(b) {
      const redraw = () => { b.innerHTML = body(); };
      b.oninput = (e) => {
        const t = e.target;
        if (t.dataset.name != null) list[+t.dataset.name].name = t.value;
        if (t.dataset.min != null) list[+t.dataset.min].min = parseInt(t.value, 10) || 1;
      };
      b.onclick = (e) => {
        const t = e.target.closest('button');
        if (!t) return;
        if (t.dataset.del != null) { list.splice(+t.dataset.del, 1); return redraw(); }
        if (t.id === 'r-add') {
          const top = list.reduce((m, r) => Math.max(m, r.min), 1);
          list.push({ min: top + 10, name: 'New rank' });
          return redraw();
        }
        if (t.id === 'r-reset') { list = DEFAULT_RANKS.map((r) => ({ ...r })); return redraw(); }
        if (t.id === 'r-save') {
          const clean = list.map((r, i) => ({ min: i === 0 ? 1 : Math.max(2, Math.min(999, r.min)), name: r.name.trim() || 'Unnamed' }));
          const mins = clean.map((r) => r.min);
          if (new Set(mins).size !== mins.length) return toast('Two ranks share a level');
          saveRanks(clean);
          sheet.close();
          refresh();
          toast('Saved');
        }
      };
    },
  });
}

