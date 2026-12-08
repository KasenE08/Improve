// Food tab. Ported from KasenE08/calorie-tracker js/app.js and restyled with the
// Improve design system. Same features: week strip, calories-remaining number,
// calorie + protein bars, meal tabs, saved foods (servings or grams), quick add,
// saved meals, Repeat, editable entries, goals. Plus: auto-checks habits.
import * as L from '../food/logic.js';
import * as F from '../food/store.js';
import * as Auto from '../food/autocheck.js';
import * as Imp from '../food/import.js';
import * as W from '../food/weight.js';
import * as Stats from '../stats.js';
import { celebrate } from './today.js';
import { esc, icon, toast, sheet, pageTop } from '../ui.js';
import { pickEmoji, DEFAULT_EMOJI } from '../emoji.js';

const now = () => new Date();
const today = () => L.appDateFor(now());
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const shortDate = (iso) => L.fromISODate(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

// UI state. `stack` holds pages opened on top of the current sub-tab.
const ui = { sub: 'today', date: today(), mealTab: L.mealForTime(now()), stack: [], foodsQuery: '', fresh: null };
const page = () => ui.stack[ui.stack.length - 1];
const draftPage = () => ui.stack.find((p) => p.view === 'meal-form');

let ctx; // { root, refresh }
const rerender = () => ctx.refresh();
function push(p) { ui.stack.push(p); rerender(); pageTop(ctx.root); }
function pop() { ui.stack.pop(); rerender(); }
function popAll() { ui.stack = []; rerender(); }
function backToDraft() { while (page() && page().view !== 'meal-form') ui.stack.pop(); rerender(); }

function selectDate(date) {
  ui.date = date;
  if (date === today()) ui.mealTab = L.mealForTime(now());
}

// Any change to food data: re-check habits for that date, then celebrate XP / levels.
function changed(date, fn) {
  const before = Stats.compute();
  fn();
  const added = Auto.recheck(date);
  return () => celebrate(before, Stats.compute(), added);
}

// ---------- Render ----------
export function render(root, refresh) {
  ctx = { root, refresh };
  // If the app stayed open past 4:01 AM, follow "today" forward.
  if (ui.shownToday && ui.shownToday !== today() && ui.date === ui.shownToday && !page()) selectDate(today());
  ui.shownToday = today();

  const p = page();
  if (p) {
    root.innerHTML = `<div class="screen food food-sub paper-desk"><div class="pg-details paper">${PAGES[p.view](p)}</div></div>`;
    if (p.view === 'pick') fillPickList(p);
    if (p.view === 'foods') fillFoodsList();
    return;
  }
  root.innerHTML = `<div class="screen food">${scene()}</div>`;
  const row = root.querySelector('.fd-row');
  row.scrollLeft = ui.shelfX || 0;
  row.addEventListener('scroll', () => { ui.shelfX = row.scrollLeft; }, { passive: true });
}

/** A page (Add food, a form, or one opened from Settings) is open: the shell hides the dots and stops page swipes. */
export const inPage = () => !!page();

// ---------- Scene: one big plate ----------
// Everything you ate on the shown day sits on one plate. Under it, a shelf of your saved foods and meals scrolls
// sideways: drag one up onto the plate to log it (1 serving; tap it on the plate to change it). Drag something off
// the plate to remove it.
const PLATE = `<svg class="fd-dish" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="96" fill="#f4f1ec"/><circle cx="100" cy="100" r="96" fill="none" stroke="#d8d2c8" stroke-width="1.5"/>
  <circle cx="100" cy="100" r="78" fill="#fbfaf7"/><circle cx="100" cy="100" r="78" fill="none" stroke="#e7e2d9" stroke-width="2.5"/>
  <path d="M30 62 A80 80 0 0 1 92 18" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/></svg>`;

// Spots on the plate: a sunflower spiral, so any number of foods spreads evenly; the more there are, the smaller
function spots(n) {
  const size = Math.min(0.34, Math.sqrt(0.27 / Math.max(1, n)));
  const R = 0.385 - size / 2; // stay inside the plate's well
  const c = n > 1 ? R / Math.sqrt(n - 0.5) : 0;
  return Array.from({ length: n }, (_, i) => {
    const r = c * Math.sqrt(i + 0.5), a = i * 2.39996 - Math.PI / 2;
    return { x: 50 + r * Math.cos(a) * 100, y: 50 + r * Math.sin(a) * 100, size: size * 100 };
  });
}

// The shelf: saved foods and meals, the ones you logged most recently first (a meal counts as its foods)
function shelfItems() {
  const st = F.getState();
  const last = {};
  for (const e of st.entries) if (e.foodId) last[e.foodId] = Math.max(last[e.foodId] || 0, e.loggedAt ? Date.parse(e.loggedAt) : 0);
  const meals = st.savedMeals.map((m) => {
    const t = L.totals(F.mealItemsForAdding(m).map(L.entryFieldsFromItem));
    const emo = m.items.map((it) => (it.foodId && F.getFood(it.foodId)?.emoji) || it.emoji).find(Boolean);
    return { kind: 'meal', id: m.id, name: m.name, emoji: emo || '🍱', cal: t.cal, at: Math.max(0, ...m.items.map((it) => last[it.foodId] || 0)) };
  });
  const foods = st.foods.map((f) => ({ kind: 'food', id: f.id, name: f.name, emoji: f.emoji || DEFAULT_EMOJI, cal: f.cal, at: last[f.id] || 0 }));
  return [...meals, ...foods].sort((a, b) => b.at - a.at || a.name.localeCompare(b.name));
}

function scene() {
  const g = F.getGoals();
  const entries = F.entriesFor(ui.date);
  const day = L.totals(entries);
  const left = Math.round(g.calGoal - day.cal);
  const order = (e) => (e.loggedAt ? new Date(e.loggedAt).getTime() : L.MEALS.indexOf(e.meal));
  const list = [...entries].sort((a, b) => order(a) - order(b));
  const pos = spots(list.length);
  const items = list.map((e, i) => {
    const p = pos[i];
    const style = `left:${p.x.toFixed(2)}%;top:${p.y.toFixed(2)}%;--s:${p.size.toFixed(2)}`;
    return `<button class="fd-item${ui.fresh === e.id ? ' is-new' : ''}" data-id="${e.id}" style="${style}" aria-label="${esc(e.name)}, ${fmt(e.cal)} calories"><span>${F.emojiOf(e) || DEFAULT_EMOJI}</span></button>`;
  }).join('');
  ui.fresh = null;
  const p = Math.max(0, Math.min(1, day.protein / g.proteinGoal));
  const d = L.fromISODate(ui.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const isToday = ui.date === today();
  const n = list.length;
  const cap = n ? 'Tap food to change it · drag it off to remove' : 'Drag food up from the shelf onto the plate';
  const shelf = shelfItems().map((f) => `<button class="fd-tile" data-${f.kind}="${f.id}"><span class="fd-tile__emo">${f.emoji}</span><span class="fd-tile__name">${esc(f.name)}</span><small>${f.kind === 'meal' ? 'Meal · ' : ''}${fmt(f.cal)} cal</small></button>`).join('');
  return `<div class="scene sc-food">
    <div class="sc-head">
      <div class="fd-date"><button class="fd-day" data-f="day" data-dir="-1" aria-label="Day before">${icon('prev')}</button>
        <span class="sc-kicker">Food · ${isToday ? d : `${dayTitle(ui.date)}, ${d.replace(/^\w+, /, '')}`}</span>
        ${isToday ? '' : `<button class="fd-day" data-f="day" data-dir="1" aria-label="Day after">${icon('next')}</button><button class="fd-today" data-f="go-today">Today</button>`}</div>
      <div class="sc-row">
        <div><div class="sc-big${left < 0 ? ' is-over' : ''}" data-testid="scene-left">${fmt(Math.abs(left))}</div>
          <div class="sc-sub">${left < 0 ? 'calories over' : 'calories left'} · ${fmt(day.cal)} eaten</div></div>
        <div class="sc-shaker" role="img" aria-label="Protein ${fmt(day.protein)} of ${fmt(g.proteinGoal)} grams">
          <svg viewBox="0 0 52 88" aria-hidden="true"><defs><clipPath id="sc-cup"><path d="M8 22 H44 L41 84 H11Z"/></clipPath></defs>
            <rect x="12" y="2" width="28" height="10" rx="3" fill="#2f5a3c"/><path d="M6 12 H46 V22 H6Z" fill="#22452d"/>
            <path d="M8 22 H44 L41 84 H11Z" fill="rgba(255,255,255,.14)" stroke="rgba(255,255,255,.55)" stroke-width="2"/>
            <rect x="0" y="${84 - p * 62}" width="52" height="${p * 62}" fill="#f5efe6" clip-path="url(#sc-cup)" class="sc-shaker__fill"/>
            <line x1="6" x2="46" y1="${84 - (g.proteinMin / g.proteinGoal) * 62}" y2="${84 - (g.proteinMin / g.proteinGoal) * 62}" stroke="#e8b04a" stroke-width="1.5" stroke-dasharray="3 3"/></svg>
          <span>${fmt(day.protein)}<small>/${fmt(g.proteinGoal)} g</small></span></div>
      </div>
      <div class="sc-bar${day.cal > g.calGoal * (1 + g.calRange / 100) ? ' is-over' : ''}"><i style="width:${Math.min(100, (day.cal / g.calGoal) * 100)}%"></i></div>
    </div>
    <div class="fd-stage">${hangScale()}<div class="fd-plate${n ? '' : ' is-empty'}" data-plate>${PLATE}<div class="fd-items">${items}</div>${n ? '' : '<span class="fd-hint">Drag food here</span>'}</div>
      <div class="fd-wread" aria-live="polite"><b></b><small></small></div></div>
    <p class="fd-cap">${cap}</p>
    <div class="fd-shelf"><div class="fd-row">
      <button class="fd-tile fd-tile--add" data-f="open-pick"><span class="fd-tile__emo">${icon('plus')}</span><span class="fd-tile__name">More</span><small>Search, new, quick</small></button>
      ${shelf}</div></div>
  </div>`;
}

// ---------- Dragging ----------
// A shelf tile: a sideways swipe scrolls the shelf (the browser does it); pulling up lifts the food off the shelf.
// Food on the plate lifts as soon as it moves. Let go over the plate to log it, off the plate to remove it.
let drag = null;
function startDrag(ev, el, from) {
  const r = el.getBoundingClientRect();
  const kind = from === 'shelf' ? (el.dataset.meal ? 'meal' : 'food') : 'entry';
  drag = { from, el, kind, id: el.dataset.id || el.dataset.food || el.dataset.meal, x0: ev.clientX, y0: ev.clientY,
    ox: ev.clientX - (r.left + r.width / 2), oy: ev.clientY - (r.top + r.height / 2), on: false, pid: ev.pointerId };
}
function lift() {
  const d = drag;
  d.on = true;
  const ghost = document.createElement('div');
  ghost.className = 'fd-ghost';
  ghost.innerHTML = (d.el.querySelector('.fd-tile__emo') || d.el.querySelector('span'))?.innerHTML || '';
  document.body.appendChild(ghost);
  d.ghost = ghost;
  d.el.classList.add('is-lifted');
  navigator.vibrate?.(8);
}
function plateHit(x, y) {
  const pl = ctx.root.querySelector('[data-plate]');
  if (!pl) return false;
  const r = pl.getBoundingClientRect();
  return Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) < r.width * 0.5;
}
function moveDrag(ev) {
  const d = drag;
  if (!d || ev.pointerId !== d.pid) return;
  const dx = ev.clientX - d.x0, dy = ev.clientY - d.y0;
  if (!d.on) {
    if (Math.hypot(dx, dy) < 8) return;
    if (d.from === 'shelf' && !(dy < 0 && Math.abs(dy) > Math.abs(dx))) { drag = null; return; } // sideways: the shelf scrolls
    lift();
  }
  ev.preventDefault();
  d.ghost.style.transform = `translate(${ev.clientX - d.ox}px, ${ev.clientY - d.oy}px) translate(-50%, -50%) scale(${d.from === 'shelf' ? 1.15 : 1})`;
  const over = plateHit(ev.clientX, ev.clientY);
  const plate = ctx.root.querySelector('[data-plate]');
  if (d.from === 'shelf') plate?.classList.toggle('is-target', over);
  else plate?.classList.toggle('is-leaving', !over);
}
function endDrag(ev, cancel = false) {
  const d = drag;
  if (!d || ev.pointerId !== d.pid) return;
  drag = null;
  const plate = ctx.root.querySelector('[data-plate]');
  plate?.classList.remove('is-target', 'is-leaving');
  d.el.classList.remove('is-lifted');
  if (!d.on) { if (!cancel) tapped(d); return; }
  const over = !cancel && plateHit(ev.clientX, ev.clientY);
  const g = d.ghost;
  if (d.from === 'shelf' && over) {
    const r = plate.getBoundingClientRect();
    g.style.transition = 'transform .28s cubic-bezier(.3,.7,.4,1), opacity .28s';
    g.style.transform = `translate(${r.left + r.width / 2}px, ${r.top + r.height / 2}px) translate(-50%, -50%) scale(.6)`;
  } else g.style.transition = 'opacity .2s';
  g.style.opacity = '0';
  setTimeout(() => g.remove(), 300);
  if (cancel) return;
  if (d.from === 'shelf' && over) dropOn(d);
  if (d.from === 'plate' && !over) takeOff(d);
}
function tapped(d) {
  if (d.from === 'plate') return openEditEntry(F.getEntry(d.id));
  if (d.kind === 'food') return openLogNew(F.getFood(d.id), false); // tap a food: pick how much
  toast('Drag it up onto the plate');
}

// Logging and removing, each with Undo
function dropOn(d) {
  const meal = L.mealForTime(now());
  if (d.kind === 'meal') {
    const m = F.getMeal(d.id);
    const had = new Set(F.getState().entries.map((e) => e.id));
    const after = changed(ui.date, () => F.addEntries(F.mealItemsForAdding(m), { date: ui.date, meal }));
    const ids = F.getState().entries.filter((e) => !had.has(e.id)).map((e) => e.id);
    ui.fresh = ids[ids.length - 1];
    rerender();
    toast(addedMsg(`Added ${m.name}`), { label: 'Undo', fn: () => { const a = changed(ui.date, () => ids.forEach((id) => F.deleteEntry(id))); rerender(); a(); } });
    return after();
  }
  const food = F.getFood(d.id);
  let entry;
  const after = changed(ui.date, () => { entry = F.logFood(food, { date: ui.date, meal, unit: 'servings', amount: 1 }); });
  ui.fresh = entry.id;
  rerender();
  toast(addedMsg(`Added ${food.name}`), { label: 'Undo', fn: () => { const a = changed(ui.date, () => F.deleteEntry(entry.id)); rerender(); a(); } });
  after();
}
function takeOff(d) {
  const e = structuredClone(F.getEntry(d.id));
  const after = changed(e.date, () => F.deleteEntry(e.id));
  rerender();
  toast(`Removed ${e.name}`, { label: 'Undo', fn: () => { const a = changed(e.date, () => F.restoreEntry(e)); rerender(); a(); } });
  after();
}
// ---------- The hanging scale: weigh-ins ----------
// An old spring scale hangs over the top-left of the table. Pull the pan down (heavier) or push it up (lighter)
// from your last weight, let go to log it for the shown day. Tap the scale for the graph.
const lb = W.fmtLb;
// What the scale starts on for the shown day: that day's weigh-in, else the last one before, else the goal
const scaleBase = () => F.weightOn(ui.date) ?? W.latestOnOrBefore(F.weighIns(), ui.date)?.lb ?? (F.getWeightGoal() || 170);
// The dial spans 80 lb around where it started, like a real spring scale's face
const dialLo = (base) => Math.round(base / 10) * 10 - 40;
const needle = (w, lo) => -150 + (Math.max(0, Math.min(80, w - lo)) / 80) * 300;

function sparkLine(list, w, h) {
  const pts = list.slice(-8);
  if (pts.length < 2) return '';
  const vs = pts.map((p) => p.lb), lo = Math.min(...vs), hi = Math.max(...vs, lo + 1);
  return pts.map((p, i) => `${((i / (pts.length - 1)) * w).toFixed(1)},${(h - ((p.lb - lo) / (hi - lo)) * h).toFixed(1)}`).join(' ');
}

function hangScale() {
  const base = scaleBase(), lo = dialLo(base);
  const logged = F.weightOn(ui.date) != null;
  const line = sparkLine(F.weighIns().filter((x) => x.date <= ui.date), 46, 16);
  const ticks = Array.from({ length: 11 }, (_, i) => { const r = (-150 + i * 30) * Math.PI / 180;
    return `<line x1="${(55 + Math.sin(r) * 23).toFixed(1)}" y1="${(56 - Math.cos(r) * 23).toFixed(1)}" x2="${(55 + Math.sin(r) * 28).toFixed(1)}" y2="${(56 - Math.cos(r) * 28).toFixed(1)}" stroke="#5f656b" stroke-width="${i % 5 ? 1.5 : 2.5}"/>`; }).join('');
  const fresh = ui.wFresh; ui.wFresh = false;
  return `<div class="fd-hang${fresh ? ' is-fresh' : ''}" role="button" tabindex="0" data-lo="${lo}" data-base="${base}"
      aria-label="Weight ${logged ? lb(base) + ' pounds logged' : 'not logged'}. Pull the pan down or up to weigh in. Tap for the graph.">
    <svg viewBox="0 0 110 160" aria-hidden="true">
      <line x1="55" y1="-80" x2="55" y2="14" stroke="#8a9099" stroke-width="3"/><circle cx="55" cy="16" r="5" fill="none" stroke="#8a9099" stroke-width="3"/>
      <circle cx="55" cy="56" r="36" fill="#d9b45a"/><circle cx="55" cy="56" r="36" fill="none" stroke="#a7832f" stroke-width="2"/><circle cx="55" cy="56" r="30" fill="#fbf8ef"/>
      ${ticks}
      <text class="fd-hang__val" x="55" y="78" text-anchor="middle">${lb(base)}</text>
      <g class="fd-hang__needle" style="transform:rotate(${needle(base, lo).toFixed(1)}deg)"><line x1="55" y1="56" x2="55" y2="31" stroke="#d72631" stroke-width="2.5" stroke-linecap="round"/></g><circle cx="55" cy="56" r="3" fill="#3a2408"/>
      <g class="fd-hang__pan"><line x1="55" y1="92" x2="55" y2="120" stroke="#8a9099" stroke-width="3"/><path d="M26 120 H84 L75 138 H35Z" fill="#c9ced4" stroke="#8a9099" stroke-width="2"/><path d="M30 122 H80" stroke="#eef1f4" stroke-width="2" stroke-linecap="round"/></g>
      <g transform="translate(66 92) rotate(8)"><path d="M0 0 H50 V26 H0Z" fill="#efe5cc" stroke="#b9a77a"/><circle cx="6" cy="6" r="2" fill="#b9a77a"/>
        ${line ? `<polyline points="${line}" transform="translate(2 6)" fill="none" stroke="#22305e" stroke-width="1.6" stroke-linejoin="round"/>` : '<text x="27" y="18" text-anchor="middle" class="fd-hang__tag">Graph</text>'}</g>
    </svg>
    ${logged ? '' : '<span class="fd-hang__hint">Pull to weigh in</span>'}</div>`;
}

let weigh = null;
function startWeigh(ev, el) {
  ev.preventDefault();
  el.setPointerCapture?.(ev.pointerId);
  const base = Number(el.dataset.base);
  weigh = { el, pid: ev.pointerId, y0: ev.clientY, x0: ev.clientX, base, lo: Number(el.dataset.lo), w: base, far: 0, t: performance.now() };
}
function moveWeigh(ev) {
  const g = weigh;
  if (!g || ev.pointerId !== g.pid) return;
  const dy = ev.clientY - g.y0;
  g.far = Math.max(g.far, Math.hypot(ev.clientX - g.x0, dy));
  if (g.far < 8) return;
  const w = W.pullToLb(g.base, dy);
  g.el.classList.add('is-pulling');
  g.el.querySelector('.fd-hang__pan').style.transform = `translateY(${Math.max(-10, Math.min(40, dy * 0.35)).toFixed(1)}px)`;
  g.el.querySelector('.fd-hang__needle').style.transform = `rotate(${needle(w, g.lo).toFixed(1)}deg)`;
  g.el.querySelector('.fd-hang__val').textContent = lb(w);
  const r = ctx.root.querySelector('.fd-wread');
  r.querySelector('b').textContent = `${lb(w)} lb`;
  r.querySelector('small').textContent = w === g.base ? 'down: heavier · up: lighter' : 'let go to log';
  r.classList.add('is-on');
  if (w !== g.w) navigator.vibrate?.(4);
  g.w = w;
}
function endWeigh(ev, cancel = false) {
  const g = weigh;
  if (!g || ev.pointerId !== g.pid) return;
  weigh = null;
  ctx.root.querySelector('.fd-wread')?.classList.remove('is-on');
  if (g.far < 8) { if (!cancel) { quiet(); openWeightGraph(); } return; }
  if (cancel) { rerender(); return; }
  logWeight(ui.date, g.w);
}
function logWeight(date, w) {
  const before = F.weightOn(date);
  F.setWeight(date, w);
  ui.wFresh = true;
  rerender();
  const ch = W.changeOver(F.weighIns(), date, 28, L.addDays);
  toast(`Weighed in ${lb(w)} lb${ch == null ? '' : ` · ${ch <= 0 ? '▼' : '▲'} ${lb(Math.abs(ch))} in 4 weeks`}`,
    { label: 'Undo', fn: () => { F.setWeight(date, before ?? null); rerender(); } });
}

// The graph: a sheet over the table (or over Settings)
const RANGES = [[28, '4 weeks'], [56, '8 weeks'], [0, 'All']];
function openWeightGraph(range = 56) {
  sheet.open({ title: 'Weight', body: weightGraphBody(range), onMount: (b) => {
    drawWeightGraph(b, range);
    b.onclick = (e) => { const r = e.target.closest('[data-wr]'); if (r) { const v = Number(r.dataset.wr); b.innerHTML = weightGraphBody(v); drawWeightGraph(b, v); } };
  } });
}
const inRange = (range) => { const all = F.weighIns(); return range ? all.filter((x) => x.date >= L.addDays(today(), -range)) : all; };
function weightGraphBody(range) {
  const all = F.weighIns();
  if (!all.length) return '<p class="wg-empty">No weigh-ins yet. Pull the pan on the hanging scale (top left of the Food table) to log your first.</p>';
  const last = all[all.length - 1], goal = F.getWeightGoal();
  const ch = W.changeOver(all, today(), 28, L.addDays);
  const pts = inRange(range);
  const bits = [ch == null ? '' : `${ch <= 0 ? '▼' : '▲'} ${lb(Math.abs(ch))} lb in 4 weeks`, goal ? (Math.abs(last.lb - goal) < 0.05 ? 'at your goal' : `${lb(Math.abs(last.lb - goal))} ${last.lb > goal ? 'above' : 'below'} your ${lb(goal)} goal`) : ''].filter(Boolean);
  return `<div class="wg-top"><div class="wg-num">${lb(last.lb)}<small>lb</small></div><span class="wg-when">${last.date === today() ? 'Today' : shortDate(last.date)}</span></div>
    ${bits.length ? `<p class="wg-delta${ch != null && ch > 0 ? ' is-up' : ''}">${bits.join(' · ')}</p>` : ''}
    <div class="wg-rng">${RANGES.map(([v, l]) => `<button data-wr="${v}" aria-pressed="${v === range}">${l}</button>`).join('')}</div>
    <div class="wg-fig">${pts.length ? '' : '<p class="wg-empty">No weigh-ins in this range.</p>'}</div>
    <p class="wg-foot">${plural(pts.length, 'weigh-in')}${goal ? ' · dashed line is your goal' : ''}. Edit them and set a goal in Settings → Food → Weight.</p>`;
}
function drawWeightGraph(b, range) {
  const fig = b.querySelector('.wg-fig'), pts = inRange(range);
  if (!fig || !pts.length) return;
  const goal = F.getWeightGoal();
  const Wd = fig.clientWidth || 320, Ht = fig.clientHeight || 190, L0 = 36, R0 = 12, T0 = 12, B0 = 22;
  const vs = pts.map((p) => p.lb), lo = Math.floor(Math.min(...vs, goal || Infinity) - 1), hi = Math.ceil(Math.max(...vs, goal || -Infinity) + 1);
  const day = (iso) => L.fromISODate(iso).getTime();
  const t0 = day(range ? L.addDays(today(), -range) : pts[0].date), t1 = Math.max(day(today()), t0 + 864e5);
  const x = (iso) => L0 + ((day(iso) - t0) / (t1 - t0)) * (Wd - L0 - R0), y = (v) => T0 + (1 - (v - lo) / (hi - lo)) * (Ht - T0 - B0);
  const span = hi - lo, step = span > 40 ? 10 : span > 16 ? 5 : span > 8 ? 2 : 1;
  let ticks = '';
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks += `<line x1="${L0}" x2="${Wd - R0}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="wg-grid"/><text x="${L0 - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`;
  const line = pts.map((p) => `${x(p.date).toFixed(1)},${y(p.lb).toFixed(1)}`).join(' ');
  const lastP = pts[pts.length - 1];
  const lab = (iso) => L.fromISODate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  fig.innerHTML = `<svg viewBox="0 0 ${Wd} ${Ht}" role="img" aria-label="Weight over time, ${plural(pts.length, 'weigh-in')}">${ticks}
    ${goal ? `<line x1="${L0}" x2="${Wd - R0}" y1="${y(goal).toFixed(1)}" y2="${y(goal).toFixed(1)}" class="wg-goal"/>` : ''}
    ${pts.length > 1 ? `<polygon points="${x(pts[0].date).toFixed(1)},${Ht - B0} ${line} ${x(lastP.date).toFixed(1)},${Ht - B0}" class="wg-area"/><polyline points="${line}" class="wg-line"/>` : ''}
    ${pts.map((p) => `<circle cx="${x(p.date).toFixed(1)}" cy="${y(p.lb).toFixed(1)}" r="${p === lastP ? 5 : 2.5}" class="${p === lastP ? 'wg-last' : 'wg-dot'}"/>`).join('')}
    <text x="${L0}" y="${Ht - 5}">${lab(range ? L.addDays(today(), -range) : pts[0].date)}</text><text x="${Wd - R0}" y="${Ht - 5}" text-anchor="end">Today</text></svg>`;
}

// Settings → Food → Weight: the goal, add or fix a weigh-in, and every weigh-in
function renderWeight(p) {
  const all = F.weighIns().reverse(), goal = F.getWeightGoal();
  const ed = p.wDate || today();
  return `${box('Weight', `<div class="food-stack">
      <button class="imp-btn imp-btn--secondary imp-btn--block" data-f="w-graph">${icon('scale')} See the graph</button>
      <div class="imp-field-row">${field('w-goal', 'Goal weight', goal || '', 'lb', 'decimal')}</div>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-f="w-goal-save">Save goal</button>
      <p class="food-note">Leave it empty for no goal. The goal shows as a dashed line on the graph.</p></div>`)}
    ${box(p.wDate ? 'Change a weigh-in' : 'Add a weigh-in', `<div class="food-stack">
      <div class="imp-field-row"><label class="imp-field"><span class="imp-label">Day</span><input class="imp-input" type="date" id="w-date" max="${today()}" value="${ed}"></label>
        ${field('w-lb', 'Weight', F.weightOn(ed) ?? '', 'lb', 'decimal')}</div>
      <p class="food-err" id="w-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-f="w-save">Save weigh-in</button></div>`)}
    ${box('Every weigh-in', all.length ? `<div class="wl">${all.map((w) => `<div class="wl-row"><button class="wl-main" data-f="w-edit" data-date="${w.date}"><span>${esc(longDate(w.date))}</span><b>${lb(w.lb)} lb</b></button>
        <button class="wl-del" data-f="w-del" data-date="${w.date}" aria-label="Delete ${esc(longDate(w.date))}">${icon('trash')}</button></div>`).join('')}</div>`
      : '<p class="food-note">None yet. Pull the hanging scale on the Food table, or add one above.</p>', plural(all.length, 'weigh-in'))}`;
}

const PAGES = {
  pick: renderPick, log: renderLog, quick: renderQuick, 'food-form': renderFoodForm, 'meal-form': renderMealForm, repeat: renderRepeat, 'import-confirm': renderImportConfirm,
  foods: () => nav('Saved foods') + renderFoods(), meals: () => nav('Saved meals') + renderMeals(), goals: () => nav('Goals') + renderGoals(),
  weight: (p) => nav('Weight') + renderWeight(p),
};

/** From Settings: Saved foods, Saved meals or Goals as a page on the Food tab (Back returns to Settings). */
export function openView(view) {
  if (view === 'weight-graph') return openWeightGraph();
  ui.stack = [{ view }];
  rerender();
  pageTop(ctx.root);
}

const box = (title, body, meta = '') => `<section class="imp-panel"><header class="imp-panel__head"><h2 class="imp-panel__title">${title}</h2><span class="imp-panel__meta">${meta}</span></header><div class="imp-panel__body">${body}</div></section>`;

function dayTitle(date) {
  const t = today();
  if (date === t) return 'Today';
  if (date === L.addDays(t, -1)) return 'Yesterday';
  if (date === L.addDays(t, 1)) return 'Tomorrow';
  return L.fromISODate(date).toLocaleDateString('en-US', { weekday: 'long' });
}

function entryDetail(e) {
  if (e.kind === 'quick') return 'Quick add';
  if (e.unit === 'grams') return `${fmt(e.amount)} g`;
  return `${plural(e.amount, 'serving')} · ${fmt(Math.round(e.amount * e.snapshot.servingGrams))} g`;
}

const calPro = (cal, pro) => `<span class="food-c">${fmt(cal)} cal</span> · <span class="food-p">${fmt(pro)} g</span>`;

const searchBox = (id, value = '', placeholder = 'Search saved foods') =>
  `<input class="imp-input" id="${id}" type="search" placeholder="${placeholder}" value="${esc(value)}" autocomplete="off" autocorrect="off" spellcheck="false">`;

function renderFoods() {
  return box('Saved foods', `<div class="food-stack">
    <button class="imp-btn imp-btn--primary imp-btn--block" data-f="new-food">${icon('plus')}New food</button>
    ${searchBox('foods-search', ui.foodsQuery)}
    <div id="foods-list"></div></div>`);
}

const foodRows = (foods, act) => foods.map((f) => `
  <button class="food-row" data-f="${act}" data-id="${f.id}">
    <span class="food-emo">${f.emoji || DEFAULT_EMOJI}</span><span class="food-row__mid"><span class="food-row__name">${esc(f.name)}</span><span class="food-row__sub">per ${fmt(f.servingGrams)} g serving</span></span>
    <span class="food-row__val"><span class="food-c">${fmt(f.cal)} cal</span><span class="food-p">${fmt(f.protein)} g</span></span>
  </button>`).join('');

const noFoods = (all) => `<p class="food-empty">${all.length ? 'No foods match your search.' : 'No saved foods yet. Tap New food to add one.'}</p>`;

function fillFoodsList() {
  const all = F.getState().foods;
  const foods = L.searchFoods(all, document.getElementById('foods-search').value);
  document.getElementById('foods-list').innerHTML = foods.length ? foodRows(foods, 'edit-food') : noFoods(all);
}

function fillPickList(p) {
  const q = document.getElementById('pick-search').value;
  const all = F.getState().foods;
  const foods = L.searchFoods(all, q);
  let html = '';
  if (!p.toDraft) {
    const meals = L.searchFoods(F.getState().savedMeals, q);
    if (meals.length) html += `<div class="imp-panel__sub">Saved meals</div>${meals.map((m) => savedMealRow(m)).join('')}<div class="imp-panel__sub">Foods</div>`;
  }
  html += foods.length ? foodRows(foods, 'pick-food') : noFoods(all);
  document.getElementById('pick-list').innerHTML = html;
}

function savedMealRow(m, { editable = false } = {}) {
  const t = L.totals(F.mealItemsForAdding(m).map(L.entryFieldsFromItem));
  return `<div class="food-mealrow">
    <button class="food-row" data-f="${editable ? 'edit-meal' : 'add-meal'}" data-id="${m.id}">
      <span class="food-row__mid"><span class="food-row__name">${esc(m.name)}</span><span class="food-row__sub">${plural(m.items.length, 'item')} · ${calPro(t.cal, t.protein)}</span></span>
    </button>
    <button class="imp-btn imp-btn--sm imp-btn--primary" data-f="add-meal" data-id="${m.id}">Add</button>
  </div>`;
}

function renderMeals() {
  const meals = F.getState().savedMeals;
  const groups = L.searchFoods(meals, '').map((m) => savedMealRow(m, { editable: true })).join('');
  return box('Saved meals', `<div class="food-stack">
    <button class="imp-btn imp-btn--primary imp-btn--block" data-f="new-meal">${icon('plus')}New meal</button>
    ${groups || '<p class="food-empty">No saved meals yet. Tap New meal to build one.</p>'}
    ${meals.length ? `<p class="food-note">Add puts the whole meal on ${ui.date === today() ? 'today' : shortDate(ui.date)}.</p>` : ''}</div>`);
}

const field = (id, label, value, unit, mode = 'numeric', cls = '') =>
  `<label class="imp-field"><span class="imp-label ${cls}">${label}</span><span class="food-unit"><input class="imp-input" id="${id}" inputmode="${mode}" value="${esc(value)}"><span>${unit}</span></span></label>`;

function renderGoals() {
  const g = F.getGoals();
  return `${box('Daily goals', `<div class="food-stack">
      <div class="imp-field-row">${field('g-cal', 'Calorie goal', g.calGoal, 'cal', 'numeric', 'food-c')}${field('g-range', 'Full range ±', g.calRange, '%')}</div>
      <div class="imp-field-row">${field('g-calmax', '2-min: up to', g.calMax || 0, 'cal', 'numeric', 'food-c')}</div>
      <div class="imp-field-row">${field('g-pro', 'Protein (Full)', g.proteinGoal, 'g', 'numeric', 'food-p')}${field('g-min', 'Protein (2-min)', g.proteinMin, 'g')}</div>
      <div class="imp-field-row">${field('g-water', 'Water (Full)', g.waterGoal, 'oz', 'numeric', 'food-w')}${field('g-wmin', 'Water (2-min)', g.waterMin || 0, 'oz')}</div>
      <p class="food-err" id="g-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-f="save-goals">Save goals</button>
      <p class="food-note">Your calories, protein and water habits tick themselves as you log: Full at the goal (calories within the range), 2-min at the smaller number (calories from the bottom of the range up to the 2-min number).</p></div>`)}
    ${box('Copy from Calorie Tracker', `<div class="food-stack">
      <p class="food-note">One-time copy of your old app's foods, meals and log. The old app is only read, never changed.</p>
      <p class="food-note">On iPhone: open Calorie Tracker → Settings → Export backup → Save to Files. Then pick that file here.</p>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-f="import-file">Choose backup file</button>
      <button class="imp-btn imp-btn--secondary imp-btn--block" data-f="import-direct">Copy directly (same browser only)</button>
      <p class="food-err" id="import-err"></p>
      <input type="file" id="food-import" accept="application/json,.json" hidden></div>`)}
    ${box('Backup', '<p class="food-note">Food data is included in Improve\'s backup on the You page.</p>')}`;
}

const longDate = (iso) => L.fromISODate(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

function renderImportConfirm(p) {
  const s = p.summary;
  const cur = F.getState();
  return `${nav('Copy from Calorie Tracker')}
    ${box('Replace food data?', `<div class="food-stack">
      <ul class="food-list">
        <li>${plural(s.entries, 'logged entry').replace('entrys', 'entries')}${s.days ? ` over ${plural(s.days, 'day')} (${longDate(s.first)} – ${longDate(s.last)})` : ''}</li>
        <li>${plural(s.foods, 'saved food')}</li>
        <li>${plural(s.savedMeals, 'saved meal')}</li>
        ${p.data.settings.calGoal ? `<li>Calorie goal ${fmt(p.data.settings.calGoal)} (your protein goal + hit rules stay as set here)</li>` : ''}
      </ul>
      <p class="food-warn">This replaces Improve's food data (now ${plural(cur.entries.length, 'entry').replace('entrys', 'entries')}, ${plural(cur.foods.length, 'food')}). Past days aren't re-checked for habits; today's food day is.</p>
      <button class="imp-btn imp-btn--danger imp-btn--block" data-f="import-confirm">Copy into Improve</button>
      <button class="imp-btn imp-btn--ghost imp-btn--block" data-f="back">Cancel</button></div>`)}`;
}

const nav = (title) => `<div class="food-nav"><button class="food-back" data-f="back" aria-label="Back">${icon('prev')}</button><h2>${esc(title)}</h2><span></span></div>`;

function renderPick(p) {
  return `${nav(p.toDraft ? 'Add to meal' : 'Add food')}
    ${box('Pick', `<div class="food-stack">
      <div class="imp-btn-row food-pick-btns"><button class="imp-btn imp-btn--secondary imp-btn--sm" data-f="new-food-then-log">${icon('plus')}New food</button>
        <button class="imp-btn imp-btn--secondary imp-btn--sm" data-f="open-quick">${p.toDraft ? 'Quick item' : 'Quick add'}</button>
        ${p.toDraft ? '' : '<button class="imp-btn imp-btn--secondary imp-btn--sm" data-f="open-repeat">Repeat a day</button>'}</div>
      ${searchBox('pick-search', '', p.toDraft ? 'Search saved foods' : 'Search foods and meals')}
      <div id="pick-list"></div></div>`)}`;
}

function renderLog(p) {
  const amount = parseFloat(p.amountStr) || 0;
  const r = L.scale(p.snap, p.unit, amount);
  const unitLabel = p.unit === 'grams' ? 'grams' : amount === 1 ? 'serving' : 'servings';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];
  const editing = p.entryId || p.itemIndex != null;
  const cta = editing ? 'Save changes' : p.toDraft ? 'Add to meal' : 'Add';
  const title = p.toDraft ? (editing ? 'Edit item' : 'Add item') : editing ? 'Edit entry' : 'Log food';
  return `${nav(title)}
    ${box(esc(p.name), `<div class="food-stack">
      <p class="food-note">Serving ${fmt(p.snap.servingGrams)} g · ${fmt(p.snap.cal)} cal · ${fmt(p.snap.protein)} g protein</p>
      <div class="imp-seg"><button class="${p.unit === 'servings' ? 'is-on' : ''}" data-f="unit" data-unit="servings">Servings</button>
        <button class="${p.unit === 'grams' ? 'is-on' : ''}" data-f="unit" data-unit="grams">Grams</button></div>
      <div class="food-amt"><span class="food-amt__n" data-testid="amount">${esc(p.amountStr)}</span><span class="imp-label">${unitLabel}</span></div>
      <div class="food-res"><div><b class="food-c">${fmt(r.cal)}</b><span class="imp-label">Calories</span></div><div><b class="food-p">${fmt(r.protein)} g</b><span class="imp-label">Protein</span></div></div>
      <div class="food-pad">${keys.map((k) => `<button data-f="key" data-key="${k}">${k}</button>`).join('')}</div>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-f="save-log" ${amount > 0 ? '' : 'disabled'}>${cta}</button>
      ${editing ? `<button class="imp-btn imp-btn--danger imp-btn--block" data-f="delete-entry">${icon('trash')}${p.toDraft ? 'Remove item' : 'Delete entry'}</button>` : ''}
    </div>`)}`;
}

// The emoji button on the food and quick add forms (what shows on the plate)
const emojiBtn = (e) => `<button class="emo-btn${e ? ' is-set' : ''}" type="button" data-f="emoji" aria-label="Pick an emoji"><span>${e || DEFAULT_EMOJI}</span><small>${e ? 'Change' : 'Emoji'}</small></button>`;

function renderQuick(p) {
  const src = p.entryId ? F.getEntry(p.entryId) : p.itemIndex != null ? draftPage().draft.items[p.itemIndex] : null;
  const val = (k) => (src ? (k === 'label' ? (src.name === 'Quick add' ? '' : src.name) : src[k]) : '');
  const title = p.toDraft ? (src ? 'Edit quick item' : 'Quick item') : src ? 'Edit quick add' : 'Quick add';
  const cta = src ? 'Save changes' : p.toDraft ? 'Add to meal' : 'Add';
  return `${nav(title)}
    ${box(title, `<div class="food-stack">
      <div class="emo-field">${emojiBtn(p.emoji ?? src?.emoji)}<label class="imp-field"><span class="imp-label">Label (optional)</span><input class="imp-input" id="q-label" placeholder="e.g. Coffee with milk" value="${esc(val('label'))}" autocomplete="off"></label></div>
      <div class="imp-field-row">${field('q-cal', 'Calories', val('cal'), 'cal', 'numeric', 'food-c')}${field('q-pro', 'Protein', val('protein'), 'g', 'numeric', 'food-p')}</div>
      <p class="food-err" id="q-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-f="save-quick">${cta}</button>
      ${src ? `<button class="imp-btn imp-btn--danger imp-btn--block" data-f="delete-entry">${icon('trash')}${p.toDraft ? 'Remove item' : 'Delete entry'}</button>` : ''}
    </div>`)}`;
}

function renderFoodForm(p) {
  const f = p.foodId ? F.getFood(p.foodId) : null;
  const v = (k) => (f ? f[k] : '');
  return `${nav(f ? 'Edit food' : 'New food')}
    ${box(f ? 'Edit food' : 'New food', `<div class="food-stack">
      <div class="emo-field">${emojiBtn(p.emoji ?? f?.emoji)}<label class="imp-field"><span class="imp-label">Name</span><input class="imp-input" id="f-name" placeholder="e.g. Chicken breast" value="${esc(v('name'))}" autocomplete="off"></label></div>
      ${field('f-grams', 'Serving size', v('servingGrams'), 'g', 'decimal')}
      <div class="imp-field-row">${field('f-cal', 'Cal / serving', v('cal'), 'cal', 'numeric', 'food-c')}${field('f-pro', 'Protein / serving', v('protein'), 'g', 'decimal', 'food-p')}</div>
      <p class="food-err" id="f-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-f="save-food">${f ? 'Save food' : 'Create food'}</button>
      ${f ? `<button class="imp-btn imp-btn--danger imp-btn--block" data-f="delete-food">${icon('trash')}Delete food</button><p class="food-note">Changes here won't affect anything you've already logged.</p>` : ''}
    </div>`)}`;
}

function renderMealForm(p) {
  const d = p.draft;
  const t = L.totals(d.items.map(L.entryFieldsFromItem));
  const items = d.items.length ? d.items.map((it, i) => {
    const e = L.entryFieldsFromItem(it);
    return `<div class="food-mealrow">
      <button class="food-row" data-f="edit-item" data-i="${i}">
        <span class="food-row__mid"><span class="food-row__name">${esc(it.name)}</span><span class="food-row__sub">${entryDetail({ ...it, ...e })}</span></span>
        <span class="food-row__val"><span class="food-c">${fmt(e.cal)}</span><span class="food-p">${fmt(e.protein)} g</span></span></button>
      <button class="imp-btn imp-btn--sm imp-btn--ghost food-x" data-f="remove-item" data-i="${i}" aria-label="Remove ${esc(it.name)}">${icon('close')}</button>
    </div>`;
  }).join('') : '<p class="food-empty">No items yet. Add foods or a quick item.</p>';
  return `${nav(d.id ? 'Edit meal' : 'New meal')}
    ${box(d.id ? 'Edit meal' : 'New meal', `<div class="food-stack">
      <label class="imp-field"><span class="imp-label">Meal name</span><input class="imp-input" id="m-name" placeholder="e.g. Usual breakfast" value="${esc(d.name)}" autocomplete="off"></label>
      <div class="imp-panel__sub">Items</div>
      <div>${items}</div>
      <div class="food-subtotal"><span class="imp-label">Total</span><span>${calPro(t.cal, t.protein)}</span></div>
      <div class="imp-btn-row"><button class="imp-btn imp-btn--secondary imp-btn--sm" data-f="draft-add-food">${icon('plus')}Add food</button>
        <button class="imp-btn imp-btn--secondary imp-btn--sm" data-f="draft-add-quick">${icon('plus')}Quick item</button></div>
      <p class="food-err" id="m-err"></p>
      <button class="imp-btn imp-btn--primary imp-btn--block" data-f="save-meal">Save meal</button>
      ${d.id ? `<button class="imp-btn imp-btn--danger imp-btn--block" data-f="delete-meal">${icon('trash')}Delete meal</button>` : ''}
    </div>`)}`;
}

function renderRepeat(p) {
  const rows = [];
  for (let i = 1; i <= p.days; i++) {
    const date = L.addDays(ui.date, -i);
    const entries = F.entriesFor(date);
    if (!entries.length) continue;
    const t = L.totals(entries);
    rows.push(`<button class="food-row" data-f="repeat-day" data-date="${date}">
      <span class="food-row__mid"><span class="food-row__name">${dayTitle(date) === 'Yesterday' ? 'Yesterday' : shortDate(date)}</span><span class="food-row__sub food-row__sub--wrap">${esc(entries.map((e) => e.name).join(', '))}</span></span>
      <span class="food-row__val"><span class="food-c">${fmt(t.cal)}</span><span class="food-p">${fmt(t.protein)} g</span></span></button>`);
  }
  return `${nav('Repeat a day')}
    ${box('Repeat', `<div class="food-stack">
      <p class="food-note">Copies everything from that day into ${ui.date === today() ? 'today' : shortDate(ui.date)}. You can edit or delete items afterward.</p>
      <div>${rows.join('') || `<p class="food-empty">Nothing logged in the ${p.days} days before ${shortDate(ui.date)}.</p>`}</div>
      <button class="imp-btn imp-btn--secondary imp-btn--block" data-f="repeat-more">Show older days</button></div>`)}`;
}

// ---------- Page openers ----------
function openLogNew(food, toDraft) {
  push({ view: 'log', toDraft, foodId: food.id, name: food.name, snap: { servingGrams: food.servingGrams, cal: food.cal, protein: food.protein },
    unit: 'servings', amountStr: '1', fresh: true, meal: L.mealForTime(now()) });
}
function openEditEntry(e) {
  if (e.kind === 'quick') return push({ view: 'quick', entryId: e.id, meal: e.meal });
  push({ view: 'log', entryId: e.id, name: e.name, snap: e.snapshot, unit: e.unit, amountStr: String(e.amount), fresh: true, meal: e.meal });
}
function openEditItem(i) {
  const it = draftPage().draft.items[i];
  if (it.kind === 'quick') return push({ view: 'quick', toDraft: true, itemIndex: i });
  push({ view: 'log', toDraft: true, itemIndex: i, foodId: it.foodId, name: it.name, snap: it.snapshot, unit: it.unit, amountStr: String(it.amount), fresh: true });
}
const itemFromEntry = (e) => (e.kind === 'quick'
  ? { kind: 'quick', name: e.name, cal: e.cal, protein: e.protein }
  : { kind: 'food', foodId: e.foodId, name: e.name, unit: e.unit, amount: e.amount, snapshot: { ...e.snapshot } });

function saveDraftItem(p, item) {
  const items = draftPage().draft.items;
  if (p.itemIndex != null) items[p.itemIndex] = item; else items.push(item);
  backToDraft();
}

function pressKey(p, k) {
  let s = p.fresh ? '' : p.amountStr;
  p.fresh = false;
  if (k === '⌫') s = s.slice(0, -1);
  else if (k === '.') { if (!s.includes('.')) s = (s || '0') + '.'; }
  else if (s === '0') s = k;
  else if (s.length < 6) s += k;
  p.amountStr = s || '0';
}

const num = (id) => {
  const raw = document.getElementById(id).value.trim();
  return raw === '' ? NaN : Number(raw);
};

// Back to the day view after adding, then show any XP / level moments.
function finish(_meal, msg, after) {
  popAll();
  toast(msg);
  after && after();
}
const addedMsg = (what) => `${what}${ui.date === today() ? '' : ` · ${shortDate(ui.date)}`}`;

// ---------- Events ----------
let suppressClick = false;

export function bind(root) {
  const mine = () => root.dataset.tab === 'food';

  root.addEventListener('click', (ev) => {
    if (!mine()) return;
    if (suppressClick) { suppressClick = false; return; }
    const el = ev.target.closest('[data-f]');
    if (!el) return;
    const p = page();
    const act = el.dataset.f;

    switch (act) {
      case 'back': pop(); break;
      case 'day': {
        const to = L.addDays(ui.date, Number(el.dataset.dir));
        if (to <= today()) { selectDate(to); rerender(); }
        break;
      }
      case 'go-today': selectDate(today()); rerender(); break;
      case 'w-graph': openWeightGraph(); break;
      case 'w-edit': p.wDate = el.dataset.date; rerender(); pageTop(ctx.root); break;
      case 'w-del': {
        const date = el.dataset.date, was = F.weightOn(date);
        F.setWeight(date, null);
        if (p.wDate === date) p.wDate = null;
        rerender();
        toast(`Removed ${longDate(date)}`, { label: 'Undo', fn: () => { F.setWeight(date, was); rerender(); } });
        break;
      }
      case 'w-save': {
        const date = document.getElementById('w-date').value, v = num('w-lb');
        const err = document.getElementById('w-err');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today()) { err.textContent = 'Pick a day, today or earlier.'; break; }
        if (!(v >= W.MIN_LB && v <= W.MAX_LB)) { err.textContent = `Enter a weight from ${W.MIN_LB} to ${W.MAX_LB} lb.`; break; }
        F.setWeight(date, W.clampLb(v));
        p.wDate = null;
        rerender();
        toast(`Saved ${lb(v)} lb · ${longDate(date)}`);
        break;
      }
      case 'w-goal-save': {
        const raw = document.getElementById('w-goal').value.trim(), v = raw ? num('w-goal') : 0;
        if (raw && !(v >= W.MIN_LB && v <= W.MAX_LB)) { toast(`Enter a goal from ${W.MIN_LB} to ${W.MAX_LB} lb`); break; }
        F.setWeightGoal(v);
        rerender();
        toast(v ? `Goal: ${lb(v)} lb` : 'No weight goal');
        break;
      }
      case 'emoji': {
        const pg = p;
        pickEmoji(pg.emoji ?? el.querySelector('span')?.textContent).then((e) => {
          if (!e || page() !== pg) return;
          pg.emoji = e;
          el.classList.add('is-set');
          el.querySelector('span').textContent = e;
          el.querySelector('small').textContent = 'Change';
        });
        break;
      }
      case 'open-pick': push({ view: 'pick' }); break;
      case 'open-quick': push({ view: 'quick', toDraft: p?.toDraft, meal: L.mealForTime(now()) }); break;
      case 'open-repeat': push({ view: 'repeat', days: 14 }); break;
      case 'repeat-more': p.days += 14; rerender(); break;
      case 'new-food': push({ view: 'food-form' }); break;
      case 'new-food-then-log': push({ view: 'food-form', thenLog: true, toDraft: p.toDraft }); break;
      case 'edit-food': push({ view: 'food-form', foodId: el.dataset.id }); break;
      case 'pick-food': openLogNew(F.getFood(el.dataset.id), p.toDraft); break;
      case 'edit-entry': openEditEntry(F.getEntry(el.dataset.id)); break;

      case 'pick-meal':
        p.meal = el.dataset.meal;
        if (p.view === 'quick') { // keep what's been typed
          el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b === el));
          const label = document.getElementById('q-meal');
          if (label) label.textContent = L.MEAL_LABELS[p.meal];
        } else rerender();
        break;

      case 'unit': {
        const to = el.dataset.unit;
        if (to === p.unit) break;
        p.amountStr = String(L.convertAmount(p.snap, p.unit, to, parseFloat(p.amountStr) || 0));
        p.unit = to;
        p.fresh = true;
        rerender();
        break;
      }
      case 'key': pressKey(p, el.dataset.key); rerender(); break;

      case 'save-log': {
        const amount = parseFloat(p.amountStr);
        if (!(amount > 0)) break;
        if (p.toDraft) {
          saveDraftItem(p, { kind: 'food', foodId: p.foodId, name: p.name, unit: p.unit, amount, snapshot: { ...p.snap } });
        } else if (p.entryId) {
          const date = F.getEntry(p.entryId).date;
          finish(p.meal, 'Saved', changed(date, () => F.updateEntry(p.entryId, { unit: p.unit, amount, meal: p.meal })));
        } else {
          finish(p.meal, addedMsg('Added'), changed(ui.date, () => F.logFood(F.getFood(p.foodId), { date: ui.date, meal: p.meal, unit: p.unit, amount })));
        }
        break;
      }
      case 'save-quick': {
        const cal = num('q-cal');
        const protein = num('q-pro');
        const err = document.getElementById('q-err');
        if (!(cal >= 0)) { err.textContent = 'Enter calories.'; break; }
        if (protein < 0) { err.textContent = 'Protein must be 0 or more.'; break; }
        const label = document.getElementById('q-label').value.trim();
        const data = { cal: Math.round(cal), protein: Math.round(protein || 0) };
        const emoji = p.emoji ?? (p.entryId ? F.getEntry(p.entryId)?.emoji : undefined);
        if (emoji) data.emoji = emoji;
        if (p.toDraft) {
          saveDraftItem(p, { kind: 'quick', name: label || 'Quick add', ...data });
        } else if (p.entryId) {
          const date = F.getEntry(p.entryId).date;
          finish(p.meal, 'Saved', changed(date, () => F.updateEntry(p.entryId, { name: label || 'Quick add', ...data, meal: p.meal })));
        } else {
          finish(p.meal, addedMsg('Added'), changed(ui.date, () => F.quickAdd({ label, ...data, meal: p.meal, date: ui.date })));
        }
        break;
      }
      case 'delete-entry':
        if (p.toDraft) { draftPage().draft.items.splice(p.itemIndex, 1); backToDraft(); break; }
        if (confirm('Delete this entry?')) {
          const date = F.getEntry(p.entryId).date;
          const after = changed(date, () => F.deleteEntry(p.entryId));
          popAll();
          toast('Deleted');
          after();
        }
        break;

      case 'save-food': {
        const name = document.getElementById('f-name').value.trim();
        const servingGrams = num('f-grams'), cal = num('f-cal'), protein = num('f-pro');
        const err = document.getElementById('f-err');
        if (!name) { err.textContent = 'Enter a name.'; break; }
        if (!(servingGrams > 0)) { err.textContent = 'Serving size must be more than 0 g.'; break; }
        if (!(cal >= 0)) { err.textContent = 'Enter calories per serving.'; break; }
        if (!(protein >= 0)) { err.textContent = 'Enter protein per serving (0 is fine).'; break; }
        const food = F.saveFood({ id: p.foodId, name, servingGrams, cal, protein, emoji: p.emoji ?? F.getFood(p.foodId)?.emoji });
        if (p.thenLog) { ui.stack.pop(); openLogNew(food, p.toDraft); } else { pop(); toast(p.foodId ? 'Food saved' : 'Food created'); }
        break;
      }
      case 'delete-food':
        if (confirm('Delete this saved food? Entries you already logged stay as they are.')) { F.deleteFood(p.foodId); pop(); toast('Food deleted'); }
        break;

      case 'save-goals': {
        const calGoal = num('g-cal'), calRange = num('g-range'), proteinGoal = num('g-pro'), proteinMin = num('g-min'), waterGoal = num('g-water'), calMax = num('g-calmax'), waterMin = num('g-wmin');
        const err = document.getElementById('g-err');
        if (!(calGoal > 0)) { err.textContent = 'Enter a calorie goal above 0.'; break; }
        if (!(calRange >= 0 && calRange <= 50)) { err.textContent = 'Hit range must be 0–50 %.'; break; }
        if (!(proteinGoal > 0)) { err.textContent = 'Enter a protein goal above 0.'; break; }
        if (!(proteinMin > 0)) { err.textContent = 'Enter a protein minimum above 0.'; break; }
        if (!(waterGoal > 0 && waterGoal <= 400)) { err.textContent = 'Enter a water goal from 1 to 400 oz.'; break; }
        if (!(calMax >= 0) || !(waterMin >= 0)) { err.textContent = 'The 2-min numbers must be 0 or more.'; break; }
        // New goals apply from today's food day on; past days keep their result.
        const after = changed(today(), () => F.saveGoals({ calGoal: Math.round(calGoal), calRange, proteinGoal: Math.round(proteinGoal), proteinMin: Math.round(proteinMin), waterGoal: Math.round(waterGoal), calMax: Math.round(calMax), waterMin: Math.round(waterMin) }));
        rerender();
        toast('Goals saved');
        after();
        break;
      }

      case 'import-file': {
        const input = document.getElementById('food-import');
        input.value = '';
        input.click();
        break;
      }
      case 'import-direct': {
        const r = Imp.readOldAppStorage();
        if (!r.ok) { document.getElementById('import-err').textContent = r.error; break; }
        push({ view: 'import-confirm', data: r.data, summary: r.summary });
        break;
      }
      case 'import-confirm': {
        const after = changed(today(), () => F.importFromCalorieTracker(p.data));
        ui.sub = 'today';
        selectDate(today());
        popAll();
        toast('Copied from Calorie Tracker');
        after();
        break;
      }

      case 'new-meal': push({ view: 'meal-form', draft: { name: '', category: L.mealForTime(now()), items: [] } }); break;
      case 'edit-meal': push({ view: 'meal-form', draft: structuredClone(F.getMeal(el.dataset.id)) }); break;
      case 'draft-add-food': push({ view: 'pick', toDraft: true }); break;
      case 'draft-add-quick': push({ view: 'quick', toDraft: true }); break;
      case 'edit-item': openEditItem(Number(el.dataset.i)); break;
      case 'remove-item': p.draft.items.splice(Number(el.dataset.i), 1); rerender(); break;
      case 'save-meal': {
        const d = p.draft;
        const err = document.getElementById('m-err');
        if (!d.name.trim()) { err.textContent = 'Give the meal a name.'; break; }
        if (!d.items.length) { err.textContent = 'Add at least one item.'; break; }
        F.saveMeal(d);
        while (page() && page().view !== 'meals') ui.stack.pop();
        rerender();
        toast(d.id ? 'Meal saved' : `Saved "${d.name.trim()}"`);
        break;
      }
      case 'delete-meal':
        if (confirm('Delete this saved meal? Anything already logged stays.')) { F.deleteMeal(p.draft.id); popAll(); toast('Meal deleted'); }
        break;
      case 'add-meal': {
        const m = F.getMeal(el.dataset.id);
        const meal = L.mealForTime(now());
        finish(meal, addedMsg(`Added ${m.name}`), changed(ui.date, () => F.addEntries(F.mealItemsForAdding(m), { date: ui.date, meal })));
        break;
      }
      case 'repeat-day': {
        const { date } = el.dataset;
        const meal = L.mealForTime(now());
        const items = F.entriesFor(date).map(itemFromEntry);
        finish(meal, addedMsg(`Copied ${shortDate(date)}`), changed(ui.date, () => F.addEntries(items, { date: ui.date, meal })));
        break;
      }
    }
  });

  root.addEventListener('input', (ev) => {
    if (!mine()) return;
    const p = page();
    if (ev.target.id === 'pick-search') fillPickList(p);
    if (ev.target.id === 'foods-search') { ui.foodsQuery = ev.target.value; fillFoodsList(); }
    if (ev.target.id === 'm-name') p.draft.name = ev.target.value;
  });

  root.addEventListener('change', async (ev) => {
    if (!mine() || ev.target.id !== 'food-import' || !ev.target.files[0]) return;
    const r = await Imp.readBackupFile(ev.target.files[0]);
    if (!r.ok) { document.getElementById('import-err').textContent = r.error; return; }
    push({ view: 'import-confirm', data: r.data, summary: r.summary });
  });

  // The plate and the shelf: drag food on and off
  root.addEventListener('pointerdown', (ev) => {
    if (!mine() || ev.button > 0 || drag || weigh) return;
    const hang = ev.target.closest('.fd-hang');
    if (hang) return startWeigh(ev, hang);
    const tile = ev.target.closest('.fd-tile[data-food], .fd-tile[data-meal]');
    const item = ev.target.closest('.fd-item');
    if (!tile && !item) return;
    if (item) ev.preventDefault();
    startDrag(ev, tile || item, tile ? 'shelf' : 'plate');
  });
  // iOS: once something is lifted, the finger moves it, not the page
  root.addEventListener('touchmove', (ev) => { if (drag?.on) ev.preventDefault(); }, { passive: false });
  root.addEventListener('contextmenu', (ev) => { if (ev.target.closest('.fd-tile, .fd-item, .fd-hang')) ev.preventDefault(); });
  window.addEventListener('pointermove', (ev) => { moveWeigh(ev); moveDrag(ev); }, { passive: false });
  window.addEventListener('pointerup', (ev) => { endWeigh(ev); if (drag && !drag.on) quiet(); endDrag(ev); });
  window.addEventListener('pointercancel', (ev) => { endWeigh(ev, true); endDrag(ev, true); });
  // Keyboard: Enter on the scale opens the graph
  root.addEventListener('keydown', (ev) => { if (mine() && (ev.key === 'Enter' || ev.key === ' ') && ev.target.closest?.('.fd-hang')) { ev.preventDefault(); openWeightGraph(); } });
}

// A tap that opens a page: the click that follows must not land on the new page
function quiet() {
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 400);
}

// Re-check today's food day (e.g. on app open or a new day).
export function recheckToday() {
  return Auto.recheck(today());
}
