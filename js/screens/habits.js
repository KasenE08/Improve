// Habits tab: a paper stamp card. One row per habit with the last six days as circles and today's circle
// at the end. Tap a habit: today gets a gold stamp (Full). Hold it: a half-filled gold stamp (the 2-min version).
// Tap a done one to clear it (with Undo). Calories, Protein, Water and Journal tick themselves from their tabs.
// Each habit runs every day or on the days of the week you pick; on an off day its row is greyed ("Off today"),
// doesn't count in the header and never breaks the streak (tick it anyway and it counts).
// Each habit has one streak: its days in a row done, Full or 2-min (but two 2-min days in a row break it).
// Your habits (add, rename, reorder, remove, 2-min versions) are in Settings → Habits.
import * as H from '../habits.js';
import * as R from '../rewards.js';
import * as Stats from '../stats.js';
import * as F from '../food/store.js';
import * as FL from '../food/logic.js';
import * as J from '../journal/store.js';
import * as Auto from '../food/autocheck.js';
import { recheckJournal } from '../journal/autocheck.js';
import { dayKey, appNow, addDays, fromDayKey } from '../dates.js';
import { celebrate } from './today.js';
import { esc, icon, toast, sheet, confirmBox, pageTop, flame } from '../ui.js';

const fmt = (n) => Math.round(n).toLocaleString('en-US');
// Streak flame by phase: 0–1 days unlit (grey, still), 2+ orange, 7+ red-orange with sparks, 30+ blue, 100+ violet
const tierOf = (n) => R.tier(n, 'daily');
const flameFor = (n) => flame(Math.max(1, tierOf(n)));
const HOLD_MS = 420;
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DOW3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const everyDay = (h) => !Array.isArray(h.weekdays) || !h.weekdays.length || h.weekdays.length === 7;
/** "Mon Wed Fri", "Weekdays", "Weekends" or "Every day" */
export function daysText(h) {
  if (everyDay(h)) return 'Every day';
  const w = [...h.weekdays].sort();
  if (w.join() === '1,2,3,4,5') return 'Weekdays';
  if (w.join() === '0,6') return 'Weekends';
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => w.includes(d)).map((d) => DOW3[d]).join(' ');
}

const ui = { page: null, fresh: null };
let ctx; // { root, refresh }
const rerender = () => ctx.refresh();

export const inPage = () => !!ui.page;
/** From Settings: the habit list as a page on this tab */
export function openView(view) {
  if (view === 'new') return openForm(null);
  ui.page = view;
  rerender();
  pageTop(ctx.root);
}

// Where an auto habit stands today, and its Full / 2-min numbers
function autoInfo(h, day) {
  const g = F.getGoals();
  if (h.auto === 'food:calories') {
    const eaten = FL.totals(F.entriesFor(day)).cal;
    const lo = g.calGoal - (g.calGoal * g.calRange) / 100, hi = g.calGoal + (g.calGoal * g.calRange) / 100;
    return { now: `${fmt(eaten)} of ${fmt(g.calGoal)} cal`, full: `${fmt(lo)}–${fmt(hi)} cal`, two: g.calMax ? `${fmt(lo)}–${fmt(g.calMax)} cal` : '' };
  }
  if (h.auto === 'food:protein') return { now: `${fmt(FL.totals(F.entriesFor(day)).protein)} of ${fmt(g.proteinGoal)} g`, full: `${fmt(g.proteinGoal)} g`, two: g.proteinMin ? `${fmt(g.proteinMin)} g` : '' };
  if (h.auto === 'food:water') return { now: `${fmt(F.waterFor(day))} of ${fmt(g.waterGoal)} oz`, full: `${fmt(g.waterGoal)} oz`, two: g.waterMin ? `${fmt(g.waterMin)} oz` : '' };
  if (h.auto === 'journal:words') {
    const s = J.getJournal().settings;
    return { now: `${fmt(J.wordCount(J.getDay(day)))} of ${fmt(s.minWords)} words`, full: `${fmt(s.minWords)} words`, two: s.shortWords ? `${fmt(s.shortWords)} words` : '' };
  }
  return null;
}
const twoText = (h, day) => (h.auto ? autoInfo(h, day)?.two : h.twoMin) || '';

// ---------- The card ----------
export function render(root, refresh) {
  ctx = { root, refresh };
  if (ui.page === 'list') { root.innerHTML = `<div class="screen habits-sub paper-desk"><div class="pg-details paper">${listPage()}</div></div>`; return; }
  const day = dayKey(appNow());
  const habits = H.getHabits();
  const rc = R.makeCtx();
  const rows = habits.map((h) => ({ h, lv: H.levelOn(h, day, rc.log), st: R.streak(h, appNow(), null, rc), off: R.isOffDay(h, day) }));
  // An off day doesn't count, unless you did it anyway
  const counted = rows.filter((r) => !r.off || r.lv);
  const full = counted.filter((r) => r.lv === H.FULL).length, min = counted.filter((r) => r.lv === H.MIN).length, n = counted.length;
  const offN = rows.length - n;
  const best = Math.max(0, ...rows.map((r) => r.st.count));
  const days = Array.from({ length: 7 }, (_, i) => dayKey(addDays(fromDayKey(day), i - 6)));
  const dow = (k) => fromDayKey(k).toLocaleDateString('en-US', { weekday: 'narrow' });
  const d = fromDayKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  const row = ({ h, lv, st, off }) => {
    const info = h.auto ? autoInfo(h, day) : null;
    const sub = off && !lv ? `<span class="hb-off">Off today</span> · ${esc(daysText(h))}`
      : info ? `<span class="hb-auto">auto</span> · ${esc(info.now)}` : h.twoMin ? `2-min: ${esc(h.twoMin)}` : 'Full only';
    const dots = days.slice(0, 6).map((k) => {
      const v = k < (h.since || '') ? -1 : H.levelOn(h, k, rc.log);
      return `<span class="hb-dot${v < 0 ? ' is-before' : !v && R.isOffDay(h, k) ? ' is-off' : ` v${v}`}"></span>`;
    }).join('');
    const label = `${h.name}: ${lv === H.FULL ? 'Full' : lv === H.MIN ? '2-min' : off ? 'off today' : 'not done'} today, ${st.count}-day streak${h.auto ? ', ticks itself' : ''}`;
    return `<div class="hb-row${ui.fresh === h.id ? ' is-fresh' : ''}${lv ? ' is-done' : ''}${off && !lv ? ' is-off' : ''}" data-h="${esc(h.id)}" role="button" tabindex="0" aria-label="${esc(label)}">
      <div class="hb-name"><b>${esc(h.name)}</b><small>${sub}</small></div>
      ${dots}<span class="hb-dot hb-today v${lv}"></span>
      <span class="hb-streak t${tierOf(st.count)}${st.count ? '' : ' is-zero'}">${flameFor(st.count)}<b>${st.count}</b></span></div>`;
  };
  ui.fresh = null;

  root.innerHTML = `<div class="screen habits">
    <div class="scene sc-habits">
      <div class="sc-head">
        <span class="sc-kicker">Habits · ${esc(d)}</span>
        <div class="sc-row">
          <div><div class="sc-big hb-big" data-testid="habits-done">${full + min}<small> of ${n}</small></div>
            <div class="sc-sub">${n ? `done today${min ? ` · ${min} at 2-min` : ''}${offN ? ` · ${offN} off` : ''}` : rows.length ? 'all off today' : 'no habits yet'}</div></div>
          <div class="hb-best t${tierOf(best)}${best ? '' : ' is-zero'}" aria-label="Best streak now: ${best} days">${flameFor(best)}<b>${best}</b><small>best now</small></div>
        </div>
        <div class="sc-bar hb-bar"><i class="is-full" style="width:${n ? (full / n) * 100 : 0}%"></i><i class="is-min" style="width:${n ? (min / n) * 100 : 0}%"></i></div>
      </div>
      <div class="hb-card">
        <div class="hb-days"><span>Habit</span>${days.map((k, i) => `<span${i === 6 ? ' class="is-today"' : ''}>${dow(k)}</span>`).join('')}<span>streak</span></div>
        <div class="hb-rows">${rows.map(row).join('')}
          <button class="hb-add" data-hb="new">${icon('plus')}Add a habit</button></div>
      </div>
      <p class="hb-cap">Tap: Full · Hold: 2-min · Tap a done one to clear it</p>
    </div></div>`;
}

// ---------- Ticking ----------
function tick(h, lv, { undo = true } = {}) {
  const day = dayKey(appNow());
  const was = H.levelOn(h, day);
  if (!H.hasMin(h) && lv === H.MIN) lv = H.FULL;
  if (was === lv) return;
  const before = Stats.compute();
  H.setLevel(h, day, lv);
  const added = R.sync();
  ui.fresh = lv ? h.id : null;
  rerender();
  const st = R.streak(h);
  if (lv) {
    navigator.vibrate?.(lv === H.FULL ? 14 : 8);
    const broke = lv === H.MIN && st.count === 0 && R.streak(h, addDays(appNow(), -1)).count > 0;
    toast(broke ? `${h.name} · 2-min two days in a row · streak reset` : `${h.name} · ${lv === H.FULL ? 'Full' : '2-min'} · ${st.count}-day streak`);
  } else if (undo) toast(`${h.name} cleared`, { label: 'Undo', fn: () => tick(h, was, { undo: false }) });
  celebrate(before, Stats.compute(), added);
}

function tellAuto(h) {
  const info = autoInfo(h, dayKey(appNow()));
  const lv = H.levelOn(h, dayKey(appNow()));
  toast(`${h.name} ticks itself · ${info.now}${lv === H.FULL ? ' · Full' : lv === H.MIN ? ' · 2-min' : ''}`);
}

// Tap = Full (or clear a done one). Hold = 2-min. Moving the finger (scrolling) cancels.
let press = null;
function down(ev, el) {
  const h = H.getHabits().find((x) => x.id === el.dataset.h);
  if (!h) return;
  el.classList.add('is-pressing');
  press = { el, h, x: ev.clientX, y: ev.clientY, pid: ev.pointerId, held: false };
  press.timer = setTimeout(() => {
    if (!press) return;
    press.held = true;
    el.classList.remove('is-pressing');
    if (h.auto) return tellAuto(h);
    if (!H.hasMin(h)) { toast(`${h.name} has no 2-min version · add one in Settings → Habits`); return; }
    tick(h, H.MIN);
  }, HOLD_MS);
}
function cancel() {
  if (!press) return;
  clearTimeout(press.timer);
  press.el.classList.remove('is-pressing');
  press = null;
}
function up(ev) {
  if (!press || ev.pointerId !== press.pid) return;
  const p = press;
  cancel();
  if (p.held) return;
  if (p.h.auto) return tellAuto(p.h);
  tick(p.h, H.levelOn(p.h, dayKey(appNow())) ? 0 : H.FULL);
}

// ---------- Settings → Habits: the list ----------
function listPage() {
  const habits = H.getHabits();
  const day = dayKey(appNow());
  const rows = habits.map((h, i) => `<div class="hl-row">
      <button class="hl-main" data-hb="edit" data-id="${esc(h.id)}"><b>${esc(h.name)}</b><small>${esc(daysText(h))} · ${h.auto ? `ticks itself · 2-min ${esc(twoText(h, day) || 'off')}` : h.twoMin ? `2-min: ${esc(h.twoMin)}` : 'Full only'}</small></button>
      <button class="hl-move" data-hb="up" data-id="${esc(h.id)}" aria-label="Move ${esc(h.name)} up"${i ? '' : ' disabled'}>${icon('prev')}</button>
      <button class="hl-move" data-hb="down" data-id="${esc(h.id)}" aria-label="Move ${esc(h.name)} down"${i < habits.length - 1 ? '' : ' disabled'}>${icon('next')}</button></div>`).join('');
  return `<div class="food-nav"><button class="food-back" data-hb="back" aria-label="Back">${icon('prev')}</button><h2>Habits</h2><span></span></div>
    <section class="imp-panel"><header class="imp-panel__head"><h2 class="imp-panel__title">Your habits</h2><span class="imp-panel__meta">${habits.length}</span></header>
      <div class="imp-panel__body"><div class="hl">${rows || '<p class="food-note">No habits yet.</p>'}</div>
        <button class="imp-btn imp-btn--primary imp-btn--block" data-hb="new">Add a habit</button>
        <p class="food-note">Tap one to rename it, change its 2-min version or remove it. A streak counts the days it's set for, in a row, done Full or 2-min. Two 2-min days in a row break it. Off days never break it.</p></div></section>`;
}

// The editor: name and 2-min version; for an auto habit, its Full / 2-min numbers
const numField = (id, label, v, unit) => `<label class="imp-field"><span class="imp-label">${label}</span><span class="food-unit"><input class="imp-input" id="${id}" type="number" inputmode="numeric" value="${v}"><span>${unit}</span></span></label>`;
function autoFields(auto) {
  const g = F.getGoals(), s = J.getJournal().settings;
  if (auto === 'food:calories') return `<div class="imp-field-row">${numField('hf-range', 'Full: within ±', g.calRange, '%')}${numField('hf-two', '2-min: up to', g.calMax || 0, 'cal')}</div>
    <p class="food-note">Full is within ±${g.calRange}% of your ${fmt(g.calGoal)} cal goal (set in Settings → Food → Goals). 2-min is from the bottom of that range up to this number.</p>`;
  if (auto === 'food:protein') return `${numField('hf-two', '2-min: at least', g.proteinMin || 0, 'g')}<p class="food-note">Full is your ${fmt(g.proteinGoal)} g protein goal (Settings → Food → Goals).</p>`;
  if (auto === 'food:water') return `${numField('hf-two', '2-min: at least', g.waterMin || 0, 'oz')}<p class="food-note">Full is your ${fmt(g.waterGoal)} oz water goal (Settings → Water → Goal).</p>`;
  if (auto === 'journal:words') return `${numField('hf-two', '2-min: at least', s.shortWords || 0, 'words')}<p class="food-note">Full is your ${fmt(s.minWords)}-word goal (Settings → Journal → Word goal).</p>`;
  return '';
}
function openForm(h) {
  const isNew = !h;
  const used = new Set(H.getHabits().map((x) => x.auto).filter(Boolean));
  const free = H.AUTO_HABITS.filter((a) => !used.has(a.auto));
  sheet.open({
    title: isNew ? 'New habit' : h.name,
    body: `<label class="imp-field"><span class="imp-label">Name</span><input class="imp-input" id="hf-name" maxlength="60" autocomplete="off" value="${esc(h?.name || '')}" placeholder="e.g. Read 10 pages"></label>
      ${isNew && free.length ? `<label class="imp-field"><span class="imp-label">Ticks itself</span><select class="imp-select" id="hf-auto"><option value="">No, I tick it</option>
        ${free.map((a) => `<option value="${a.auto}">${a.name} (from ${a.auto.startsWith('journal') ? 'Journal' : a.auto === 'food:water' ? 'Water' : 'Food'})</option>`).join('')}</select></label>` : ''}
      <div class="imp-field"><span class="imp-label">Days</span><div class="hf-days" role="group" aria-label="Days of the week">
        ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="hf-day" data-d="${d}" aria-pressed="${!h || everyDay(h) || h.weekdays.includes(d)}" aria-label="${DOW3[d]}">${DOW[d]}</button>`).join('')}</div></div>
      <div id="hf-more">${h?.auto ? autoFields(h.auto) : `<label class="imp-field"><span class="imp-label">2-min version (blank = Full only)</span><input class="imp-input" id="hf-twomin" maxlength="60" autocomplete="off" value="${esc(h?.twoMin || '')}" placeholder="e.g. 2 pages"></label>`}</div>
      <p class="food-err" id="hf-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" id="hf-save">${isNew ? 'Add habit' : 'Save'}</button>
      ${isNew ? '' : '<button class="imp-btn imp-btn--ghost imp-btn--block hf-del" id="hf-del">Remove habit</button>'}`,
    onMount(b) {
      const pick = b.querySelector('#hf-auto');
      if (pick) pick.onchange = () => {
        const a = H.AUTO_HABITS.find((x) => x.auto === pick.value);
        const name = b.querySelector('#hf-name');
        if (a && !name.value.trim()) name.value = a.name;
        b.querySelector('#hf-more').innerHTML = a ? autoFields(a.auto) : `<label class="imp-field"><span class="imp-label">2-min version (blank = Full only)</span><input class="imp-input" id="hf-twomin" maxlength="60" autocomplete="off" placeholder="e.g. 2 pages"></label>`;
      };
      b.onclick = async (e) => {
        const dayBtn = e.target.closest('.hf-day');
        if (dayBtn) { dayBtn.setAttribute('aria-pressed', String(dayBtn.getAttribute('aria-pressed') !== 'true')); return; }
        if (e.target.closest('#hf-del')) {
          if (!(await confirmBox({ title: `Remove ${h.name}?`, text: 'It leaves the card. Its history stays in your backup.', ok: 'Remove', icon: 'trash' }))) return;
          H.archiveHabit(h.id);
          R.sync();
          sheet.close();
          rerender();
          toast(`Removed ${h.name}`);
          return;
        }
        if (!e.target.closest('#hf-save')) return;
        const err = b.querySelector('#hf-err');
        const name = b.querySelector('#hf-name').value.trim();
        const auto = h ? h.auto : pick?.value || null;
        if (!name) { err.textContent = 'Give it a name.'; return; }
        const picked = [...b.querySelectorAll('.hf-day[aria-pressed="true"]')].map((x) => Number(x.dataset.d)).sort();
        if (!picked.length) { err.textContent = 'Pick at least one day.'; return; }
        const weekdays = picked.length === 7 ? null : picked;
        if (auto && !saveAutoNumbers(auto, b, err)) return;
        if (h) H.upsertHabit({ ...h, name, weekdays, ...(auto ? {} : { twoMin: b.querySelector('#hf-twomin').value.trim() || null }) });
        else H.addSimpleHabit({ name, auto, weekdays, twoMin: auto ? '' : b.querySelector('#hf-twomin').value, category: auto ? 'diet' : 'mind' });
        const before = Stats.compute();
        const added = recheckAll();
        sheet.close();
        rerender();
        toast(isNew ? `Added ${name}` : 'Saved');
        celebrate(before, Stats.compute(), added);
      };
    },
  });
}
// Saves an auto habit's Full / 2-min numbers where its auto-check reads them. false = invalid (error shown).
function saveAutoNumbers(auto, b, err) {
  const v = (id) => Number(b.querySelector(id)?.value);
  const g = F.getGoals();
  const two = v('#hf-two');
  if (!(two >= 0)) { err.textContent = 'The 2-min number must be 0 or more (0 = no 2-min).'; return false; }
  if (auto === 'food:calories') {
    const range = v('#hf-range');
    if (!(range >= 0 && range <= 50)) { err.textContent = 'The Full range must be 0–50 %.'; return false; }
    F.saveGoals({ calRange: range, calMax: Math.round(two) });
  } else if (auto === 'food:protein') {
    if (two > g.proteinGoal) { err.textContent = `2-min can't be more than your ${fmt(g.proteinGoal)} g goal.`; return false; }
    F.saveGoals({ proteinMin: Math.round(two) });
  } else if (auto === 'food:water') {
    if (two > g.waterGoal) { err.textContent = `2-min can't be more than your ${fmt(g.waterGoal)} oz goal.`; return false; }
    F.saveGoals({ waterMin: Math.round(two) });
  } else if (auto === 'journal:words') {
    const s = J.getJournal().settings;
    if (two > s.minWords) { err.textContent = `2-min can't be more than your ${fmt(s.minWords)}-word goal.`; return false; }
    J.setShortWords(Math.round(two));
  }
  return true;
}
// The 2-min numbers changed: re-check today's auto habits
function recheckAll() {
  return [...Auto.recheck(dayKey(appNow())), ...recheckJournal()];
}

// ---------- Events ----------
export function bind(root) {
  const mine = () => root.dataset.tab === 'habits';
  root.addEventListener('pointerdown', (ev) => {
    if (!mine() || ev.button > 0 || press) return;
    const el = ev.target.closest('.hb-row[data-h]');
    if (el) down(ev, el);
  });
  root.addEventListener('pointermove', (ev) => { if (press && ev.pointerId === press.pid && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 10) cancel(); }, { passive: true });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  root.addEventListener('scroll', cancel, { passive: true, capture: true });
  root.addEventListener('contextmenu', (ev) => { if (mine() && ev.target.closest('.hb-row')) ev.preventDefault(); });
  root.addEventListener('keydown', (ev) => {
    if (!mine() || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    const el = ev.target.closest?.('.hb-row[data-h]');
    if (!el) return;
    ev.preventDefault();
    const h = H.getHabits().find((x) => x.id === el.dataset.h);
    if (h.auto) tellAuto(h); else tick(h, H.levelOn(h, dayKey(appNow())) ? 0 : H.FULL);
  });
  root.addEventListener('click', (ev) => {
    if (!mine()) return;
    const el = ev.target.closest('[data-hb]');
    if (!el) return;
    const id = el.dataset.id;
    switch (el.dataset.hb) {
      case 'new': openForm(null); break;
      case 'back': ui.page = null; rerender(); break;
      case 'edit': openForm(H.getHabits().find((h) => h.id === id)); break;
      case 'up': H.moveHabit(id, -1); rerender(); break;
      case 'down': H.moveHabit(id, 1); rerender(); break;
    }
  });
}
