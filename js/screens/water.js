// Water page. The scene is the glass you're filling: hold the tap to pour (slow at first, then faster) and hold
// the drain to let some out; the water moves while you hold and is saved when you let go. Lines mark the 2-min
// amount and the goal. Below: this week's glasses and the goals.
// Water lives in the food data (oz per food day), so "Hit water" still ticks the same way.
import * as L from '../food/logic.js';
import * as F from '../food/store.js';
import * as Auto from '../food/autocheck.js';
import * as Stats from '../stats.js';
import { celebrate } from './today.js';
import { icon, toast, sheet, waterWin } from '../ui.js';

const today = () => L.appDateFor(new Date());
const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString('en-US');
let ctx; // { root, refresh }
let shown = null; // the oz drawn last time, so the water rises from there
let shownDay = null;
const undo = []; // amounts added this visit (for Undo)
let geo = null; // { lvl } for the scene on screen, so a pour can move the water while you hold
// oz poured after holding for s seconds: about 4 oz in the first second, 30 oz by about 2.6 s
const flow = (s) => 4 * s + 3 * s * s;
const TAP = `<svg viewBox="0 0 120 110" aria-hidden="true"><rect x="96" y="10" width="22" height="80" rx="5" fill="#2c4337"/>
  <path d="M98 40 H40 Q14 40 14 66 V78 H34 V66 Q34 60 40 60 H98Z" fill="#c9ced4"/><path d="M98 44 H40 Q20 44 18 62" stroke="#fff" stroke-width="3" fill="none" opacity=".6"/>
  <rect x="12" y="76" width="24" height="8" rx="2" fill="#8a9099"/><g class="wt-tap__handle"><rect x="76" y="20" width="16" height="14" rx="3" fill="#8a9099"/><rect x="50" y="10" width="44" height="12" rx="6" fill="#e8b04a"/></g></svg>`;
const DRAIN = `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#8a9099"/><circle cx="32" cy="32" r="26" fill="#c9ced4"/>
  <g class="wt-drain__grate">${[0, 45, 90, 135].map((a) => `<rect x="29" y="10" width="6" height="44" rx="3" fill="#2c3238" transform="rotate(${a} 32 32)"/>`).join('')}</g><circle cx="32" cy="32" r="6" fill="#c9ced4"/></svg>`;

export const inPage = () => false;
export const bottleOf = (g) => g.waterBottle || 40;

function status(oz, g) {
  const min = g.waterMin || 0;
  if (oz >= g.waterGoal) return { lv: 2, text: 'Goal done' };
  if (min && oz >= min) return { lv: 1, text: `2-min done · ${fmt(g.waterGoal - oz)} oz to Full` };
  return { lv: 0, text: `${fmt(g.waterGoal - oz)} oz to go` };
}

export function render(root, refresh) {
  ctx = { root, refresh };
  const date = today();
  if (shownDay !== date) { shown = null; undo.length = 0; shownDay = date; }
  const g = F.getGoals();
  const oz = F.waterFor(date);
  const min = g.waterMin || 0;
  const top = Math.max(g.waterGoal * 1.12, oz * 1.04); // the glass, in oz: a little headroom above the goal
  const lvl = (v) => Math.min(100, (v / top) * 100) * 0.7; // the glass is the lower 70% of the screen; the numbers sit above it
  const st = status(oz, g);
  const d = L.fromISODate(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  // Bubbles: fixed spots so a re-render doesn't jump
  const bubbles = Array.from({ length: 16 }, (_, i) => {
    const r = (n) => ((Math.sin((i + 1) * 12.9898 * n) * 43758.5453) % 1 + 1) % 1;
    return `<i class="wt-bub" style="--x:${(r(1) * 92 + 3).toFixed(1)}%;--s:${(6 + r(2) * 10).toFixed(0)}px;--t:${(4 + r(3) * 5).toFixed(1)}s;--d:${(-r(4) * 8).toFixed(1)}s"></i>`;
  }).join('');
  const mark = (v, label, cls) => `<div class="wt-mark ${cls}" style="bottom:${lvl(v)}%"><span>${label}</span></div>`;

  root.innerHTML = `<div class="screen water">
    <div class="scene sc-water${st.lv === 2 ? ' is-full' : ''}">
      <div class="wt-fill" style="height:${lvl(shown ?? oz)}%">
        <svg class="wt-wave wt-wave--back" viewBox="0 0 800 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20 Q100 0 200 20 T400 20 T600 20 T800 20 V40 H0Z"/></svg>
        <svg class="wt-wave" viewBox="0 0 800 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20 Q100 40 200 20 T400 20 T600 20 T800 20 V40 H0Z"/></svg>
        <div class="wt-bubs">${bubbles}</div>
      </div>
      ${min ? mark(min, `2-min · ${fmt(min)}`, 'wt-mark--min') : ''}${mark(g.waterGoal, `Goal · ${fmt(g.waterGoal)}`, 'wt-mark--goal')}
      <div class="sc-head">
        <div class="sc-kicker">Water · ${d}</div>
        <div class="sc-big wt-big"><span data-testid="water-oz">${fmt(oz)}</span><span class="wt-delta"></span></div>
        <div class="sc-sub">of ${fmt(g.waterGoal)} oz · ${st.text}</div>
      </div>
      <button class="wt-tap" data-hold="1" aria-label="Hold to pour water">${TAP}<span class="wt-hint">Hold to pour</span></button><i class="wt-stream"></i>
      <button class="wt-drain" data-hold="-1" aria-label="Hold to drain water"${oz > 0 ? '' : ' disabled'}>${DRAIN}<span class="wt-hint">Hold to drain</span></button>
      <div class="wt-acts">
        <div class="wt-row wt-row--sm"><button class="sc-btn sc-btn--ghost" data-w="custom">Other amount</button><button class="sc-btn sc-btn--ghost" data-w="undo"${undo.length ? '' : ' disabled'}>Undo</button>
          <button class="sc-btn sc-btn--ghost" data-menu="water" aria-label="Water goals">${icon('more')}</button></div>
      </div>
      <div class="sc-more">${icon('next', 'sc-more__chev')}<span>This week</span></div>
    </div>
    <div class="pg-details">${weekPanel(date, g)}${goalsPanel(g)}</div>
  </div>`;
  // Rise (or fall) from what was showing before
  const fill = root.querySelector('.wt-fill');
  geo = { lvl };
  if (shown != null && shown !== oz) requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.height = `${lvl(oz)}%`; }));
  shown = oz;
}

// This week as seven glasses
function weekPanel(date, g) {
  const days = L.weekDates(L.weekStartOf(date));
  const total = days.reduce((t, k) => t + F.waterFor(k), 0);
  const glasses = days.map((k) => {
    const oz = F.waterFor(k);
    const p = Math.min(100, (oz / g.waterGoal) * 100);
    const lv = oz >= g.waterGoal ? ' is-full' : g.waterMin && oz >= g.waterMin ? ' is-min' : '';
    const dd = L.fromISODate(k);
    return `<div class="wt-glass${k === date ? ' is-today' : ''}${k > date ? ' is-future' : ''}${lv}">
      <span class="wt-glass__cup"><i style="height:${p}%"></i></span>
      <b>${k > date ? '–' : fmt(oz)}</b><span>${dd.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2)}</span></div>`;
  }).join('');
  const hit = days.filter((k) => k <= date && F.waterFor(k) >= g.waterGoal).length;
  return `<section class="imp-panel glass"><header class="imp-panel__head"><h2 class="imp-panel__title">This week</h2><span class="imp-panel__meta">${fmt(total)} oz · goal ${hit}×</span></header>
    <div class="imp-panel__body"><div class="wt-week">${glasses}</div></div></section>`;
}

function goalsPanel(g) {
  const row = (label, v) => `<div class="wt-goal"><span>${label}</span><b>${fmt(v)} oz</b></div>`;
  return `<section class="imp-panel glass"><header class="imp-panel__head"><h2 class="imp-panel__title">Goals</h2>
      <button class="imp-btn imp-btn--sm imp-btn--secondary" data-w="goals">Change</button></header>
    <div class="imp-panel__body"><div class="wt-goals">${row('Full', g.waterGoal)}${row('2-min', g.waterMin || 0)}${row('Bottle', bottleOf(g))}</div>
      <p class="wt-note">"Hit water" ticks Full at the goal and 2-min at the smaller amount. You get a "bottle down" note each time you pass another bottle's worth.</p></div></section>`;
}

function add(oz, fromUndo = false) {
  const date = today();
  const before = Stats.compute();
  const g = F.getGoals();
  const oz0 = F.waterFor(date);
  F.addWater(date, oz);
  const added = Auto.recheck(date);
  if (!fromUndo) undo.push(oz);
  ctx.refresh();
  if (oz > 0 && !waterWin(oz0, F.waterFor(date), g.waterGoal, bottleOf(g))) toast(`+${fmt(oz)} oz water`);
  if (oz < 0) toast(`${fmt(oz)} oz`);
  celebrate(before, Stats.compute(), added);
}

function openCustom() {
  sheet.open({
    title: 'Water',
    body: `<label class="imp-field"><span class="imp-label">Ounces</span><input class="imp-input" id="wt-oz" type="number" inputmode="decimal" min="0.1" max="400" placeholder="oz"></label>
      <div class="imp-btn-row"><button class="imp-btn imp-btn--secondary" data-v="-1">Take off</button><button class="imp-btn imp-btn--primary" data-v="1">Add</button></div>`,
    onMount(b) {
      setTimeout(() => b.querySelector('#wt-oz')?.focus(), 50);
      b.onclick = (e) => {
        const v = e.target.closest('[data-v]')?.dataset.v;
        if (!v) return;
        const oz = Number(b.querySelector('#wt-oz').value);
        if (!(oz > 0 && oz <= 400)) return toast('Type how many oz');
        sheet.close();
        add(Number(v) * oz);
      };
    },
  });
}

export function openMenu() {
  const g = F.getGoals();
  const field = (id, label, v) => `<label class="imp-field"><span class="imp-label">${label}</span><input class="imp-input" id="${id}" type="number" inputmode="numeric" value="${v}"></label>`;
  sheet.open({
    title: 'Water goals',
    body: `<div class="imp-field-row">${field('wg-full', 'Goal (Full), oz', g.waterGoal)}${field('wg-min', '2-min, oz', g.waterMin || 0)}</div>
      ${field('wg-bottle', 'Bottle size, oz', bottleOf(g))}
      <p class="food-err" id="wg-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" id="wg-save">Save</button>`,
    onMount(b) {
      b.onclick = (e) => {
        if (!e.target.closest('#wg-save')) return;
        const n = (id) => Number(b.querySelector(id).value);
        const full = n('#wg-full'), min = n('#wg-min'), bottle = n('#wg-bottle');
        const err = b.querySelector('#wg-err');
        if (!(full > 0 && full <= 400)) { err.textContent = 'Enter a goal from 1 to 400 oz.'; return; }
        if (!(min >= 0 && min <= full)) { err.textContent = 'The 2-min amount must be 0 up to the goal.'; return; }
        if (!(bottle > 0 && bottle <= 200)) { err.textContent = 'Enter a bottle size from 1 to 200 oz.'; return; }
        const before = Stats.compute();
        F.saveGoals({ waterGoal: Math.round(full), waterMin: Math.round(min), waterBottle: Math.round(bottle * 10) / 10 });
        const added = Auto.recheck(today());
        sheet.close();
        ctx.refresh();
        toast('Saved');
        celebrate(before, Stats.compute(), added);
      };
    },
  });
}

// Hold the tap (dir 1) or the drain (dir -1): the water moves while you hold; letting go saves it.
function hold(root, btn, e) {
  const dir = Number(btn.dataset.hold);
  const oz0 = F.waterFor(today());
  const scene = root.querySelector('.sc-water');
  const fill = scene.querySelector('.wt-fill'), big = scene.querySelector('[data-testid="water-oz"]'), chip = scene.querySelector('.wt-delta');
  const stream = scene.querySelector('.wt-stream');
  const max = dir > 0 ? 400 - oz0 : oz0;
  let d = 0, raf = 0, done = false;
  const t0 = performance.now();
  btn.setPointerCapture?.(e.pointerId);
  btn.classList.add('is-on');
  scene.classList.add(dir > 0 ? 'is-pouring' : 'is-draining');
  fill.style.transition = 'none';
  const frame = (now) => {
    d = Math.min(max, flow((now - t0) / 1000));
    const v = oz0 + dir * d;
    fill.style.height = `${geo.lvl(v)}%`;
    big.textContent = fmt(Math.round(v));
    chip.textContent = d >= 0.5 ? `${dir > 0 ? '+' : '−'}${Math.round(d)}` : '';
    if (dir > 0) {
      const top = stream.getBoundingClientRect().top - scene.getBoundingClientRect().top;
      stream.style.height = `${Math.max(0, scene.clientHeight * (1 - geo.lvl(v) / 100) - top)}px`;
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  const end = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    for (const [t, f] of offs) btn.removeEventListener(t, f);
    btn.classList.remove('is-on');
    scene.classList.remove('is-pouring', 'is-draining');
    const amt = dir * Math.round(d);
    if (!amt) { fill.style.transition = ''; fill.style.height = `${geo.lvl(oz0)}%`; big.textContent = fmt(oz0); chip.textContent = ''; return; }
    shown = oz0 + amt; // the water is already there: no second rise
    add(amt);
  };
  const offs = [['pointerup', end], ['pointercancel', end], ['lostpointercapture', end]];
  for (const [t, f] of offs) btn.addEventListener(t, f);
}

export function bind(root) {
  root.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('[data-hold]');
    if (!btn || btn.disabled || e.button > 0) return;
    e.preventDefault();
    hold(root, btn, e);
  });
  root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-w]');
    if (!el) return;
    switch (el.dataset.w) {
      case 'custom': openCustom(); break;
      case 'undo': if (undo.length) add(-undo.pop(), true); break;
      case 'goals': openMenu(); break;
    }
  });
}
