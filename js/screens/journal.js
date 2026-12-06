// Journal page. The scene is a leather notebook: each day you wrote is a page, today's page is the one you
// write on, and you flip back through the others (swipe the book or use the buttons). Stamps land at the
// 2-min and Full word counts. Every page (newest first, hold one to edit it) and the word goal are in Settings.
import * as J from '../journal/store.js';
import { recheckJournal } from '../journal/autocheck.js';
import * as Stats from '../stats.js';
import { celebrate } from './today.js';
import { dayKey, fromDayKey, periodRange } from '../dates.js';
import { esc, icon, pct, sheet, toast } from '../ui.js';

const SHOW = 30; // past days in the list before "Show older"
const BOOK = 14; // pages in the book: the latest written days, then today
const ui = { showAll: false, leaf: null, page: null }; // leaf: the open page (null = today); page: 'pages' from Settings
let ctx; // { root, refresh, hud }
const timers = new Map(); // pending saves per day

function label(key) {
  const d = fromDayKey(key);
  const base = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return d.getFullYear() === new Date().getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}
const dayName = (key) => (key === dayKey() ? 'Today' : fromDayKey(key).toLocaleDateString('en-US', { weekday: 'long' }));

// Save now (and re-check the habit when today's text changed).
function save(key, text) {
  clearTimeout(timers.get(key));
  timers.delete(key);
  J.setDay(key, text);
  if (key === dayKey()) {
    const before = Stats.compute();
    const added = recheckJournal();
    ctx.hud();
    celebrate(before, Stats.compute(), added);
  }
}
function saveSoon(key, text) {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => save(key, text), 400));
}
// Write anything still waiting (before a re-render or leaving the page).
export function flush() {
  if (!ctx) return;
  for (const ta of ctx.root.querySelectorAll('textarea[data-day]')) if (timers.has(ta.dataset.day)) save(ta.dataset.day, ta.value);
}

const grow = (ta) => { if (ta.classList.contains('bk-input')) return; ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight}px`; };

function todayStatus(text, min) {
  const n = J.wordCount(text);
  const done = n >= min;
  return {
    n, done,
    html: `${done ? icon('check') : `<span class="jr-ring" style="--p:${pct(n, min)}%"></span>`}<span>${n} / ${min} words</span>`,
  };
}

/** All pages is open (from Settings): the shell hides the dots and stops page swipes. */
export const inPage = () => !!ui.page;
/** From Settings: every page you wrote, or the word goal */
export function openView(view) {
  if (view === 'goal') return openSettings();
  flush();
  ui.page = view;
  ui.showAll = false;
  ctx.refresh();
}

export function render(root, refresh, hud) {
  flush();
  ctx = { root, refresh: refresh || ctx?.refresh || (() => {}), hud: hud || (() => {}) };
  const j = J.getJournal();
  const today = dayKey();
  const { minWords: min, shortWords: short } = j.settings;
  const past = Object.keys(j.days).filter((k) => k < today).sort();
  const book = [...past.slice(-(BOOK - 1)), today];
  if (ui.leaf != null && ui.leaf >= book.length - 1) ui.leaf = null;
  const t = todayStatus(j.days[today] || '', min);

  const leaves = book.map((k, i) => {
    const text = j.days[k] || '';
    const n = J.wordCount(text);
    const isToday = k === today;
    return `<div class="bk-leaf${isToday ? ' is-today' : ''}" data-i="${i}">
      <div class="bk-face">
        <div class="bk-date">${esc(label(k))}</div>
        <div class="bk-lined">${isToday
          ? `<textarea class="jr-input bk-input" data-day="${k}" placeholder="Write about your day…" aria-label="Today's page">${esc(text)}</textarea>`
          : `<button class="jr-text bk-text" data-day="${k}" aria-label="${esc(label(k))}, hold to edit">${esc(text)}</button>`}</div>
        <div class="bk-foot">${isToday ? `<span class="jr-count${t.done ? ' is-on' : ''}">${t.html}</span>` : `<span class="jr-wc">${n} words</span>`}
          <span class="bk-ink"><i style="width:${Math.min(100, (n / min) * 100)}%"></i><b style="left:${Math.min(100, (short / min) * 100)}%"></b></span></div>
        <div class="bk-stamp bk-stamp--min${n >= short && n < min && n > 0 ? ' is-on' : ''}">2-MIN<small>${short} words</small></div>
        <div class="bk-stamp bk-stamp--full${n >= min ? ' is-on' : ''}">DONE<small>${min} words</small></div>
      </div>
      <div class="bk-face bk-back"></div>
    </div>`;
  }).join('');

  if (ui.page) { root.innerHTML = pagesPage(j, past, min, short); return; }
  root.innerHTML = `<div class="screen journal">
    <div class="scene sc-journal">
      <div class="sc-head bk-head"><div><div class="sc-kicker">Journal</div><div class="sc-big bk-day" id="bk-day"></div></div><div class="bk-pg" id="bk-pg"></div></div>
      <div class="bk-wrap" data-book>
        <div class="bk-cover"></div>
        <div class="bk-stack">${leaves}</div>
        <div class="bk-spine"></div><div class="bk-band" aria-hidden="true"></div><div class="bk-ribbon" aria-hidden="true"></div>
      </div>
      <div class="sc-acts bk-acts"><button class="sc-btn" data-j="flip" data-dir="-1">${icon('prev')}Earlier</button><button class="sc-btn" data-j="flip" data-dir="1">Later${icon('next')}</button></div>
    </div>
  </div>`;
  showLeaf(false);
  const ta = root.querySelector('.bk-input');
  if (ta) ta.scrollTop = ta.scrollHeight;
}

// All pages (from Settings): this week's numbers, then every page, newest first. Hold a page to edit it.
function pagesPage(j, past, min, short) {
  const [ws, we] = periodRange('weekly');
  const week = Object.entries(j.days).filter(([k]) => k >= ws && k <= we);
  const weekWords = week.reduce((s, [, v]) => s + J.wordCount(v), 0);
  const full = Object.values(j.days).filter((v) => J.wordCount(v) >= min).length;
  const shown = (ui.showAll ? past : past.slice(-SHOW)).reverse(); // newest first
  const days = shown.map((k) => `
    <div class="jr-day" data-day="${k}">
      <div class="jr-date"><span>${esc(label(k))}</span><span class="jr-wc">${J.wordCount(j.days[k])} words</span></div>
      <button class="jr-text" data-day="${k}" aria-label="${esc(label(k))}, hold to edit">${esc(j.days[k])}</button>
    </div>`).join('');
  return `<div class="screen journal journal-sub"><div class="pg-details paper">
    <div class="food-nav"><button class="food-back" data-j="back" aria-label="Back">${icon('prev')}</button><h2>All pages</h2><span></span></div>
    <section class="imp-panel"><header class="imp-panel__head"><h2 class="imp-panel__title">This week</h2></header>
      <div class="imp-panel__body"><div class="jr-stats">
        <div><b>${weekWords.toLocaleString('en-US')}</b><span>words</span></div>
        <div><b>${week.length}</b><span>day${week.length === 1 ? '' : 's'} written</span></div>
        <div><b>${full}</b><span>Full pages ever</span></div></div>
        <p class="jr-hint">Full at ${min} words · 2-min at ${short}.</p></div></section>
    <section class="imp-panel jr-note"><header class="imp-panel__head"><h2 class="imp-panel__title">Every page</h2><span class="imp-panel__meta">${past.length}</span></header>
      <div class="imp-panel__body">
        ${past.length ? `<p class="jr-hint jr-holdhint">Hold a page to edit it</p>${days}` : '<p class="jr-hint">Pages you write show up here from tomorrow.</p>'}
        ${past.length > shown.length ? `<button class="imp-btn imp-btn--secondary imp-btn--block jr-older" data-j="older">Show ${past.length - shown.length} older day${past.length - shown.length === 1 ? '' : 's'}</button>` : ''}
      </div></section>
  </div></div>`;
}

// Flip the book to ui.leaf: earlier pages are turned over to the left, the open page sits on top.
function showLeaf(animate = true) {
  const leaves = [...ctx.root.querySelectorAll('.bk-leaf')];
  if (!leaves.length) return;
  const n = leaves.length;
  const cur = ui.leaf == null ? n - 1 : ui.leaf;
  for (const [i, l] of leaves.entries()) {
    if (!animate) l.style.transition = 'none';
    l.classList.toggle('is-flipped', i < cur);
    l.style.zIndex = i < cur ? i : 40 + n - i;
    if (!animate) { l.getBoundingClientRect(); l.style.transition = ''; }
  }
  const key = ctx.root.querySelectorAll('.bk-leaf')[cur].querySelector('[data-day]')?.dataset.day || dayKey();
  ctx.root.querySelector('#bk-day').textContent = dayName(key);
  ctx.root.querySelector('#bk-pg').textContent = `Page ${cur + 1} of ${n}`;
  const [prev, next] = ctx.root.querySelectorAll('[data-j="flip"]');
  prev.disabled = cur === 0;
  next.disabled = cur === n - 1;
}
function flip(dir) {
  const n = ctx.root.querySelectorAll('.bk-leaf').length;
  const cur = ui.leaf == null ? n - 1 : ui.leaf;
  const to = Math.max(0, Math.min(n - 1, cur + dir));
  if (to === cur) return;
  flush();
  ui.leaf = to === n - 1 ? null : to;
  showLeaf(true);
}

function updateMeter(text) {
  const { minWords: min, shortWords: short } = J.getJournal().settings;
  const t = todayStatus(text, min);
  const c = ctx.root.querySelector('.jr-count');
  if (c) { c.innerHTML = t.html; c.classList.toggle('is-on', t.done); }
  const leaf = ctx.root.querySelector('.bk-leaf.is-today');
  if (!leaf) return;
  leaf.querySelector('.bk-ink i').style.width = `${Math.min(100, (t.n / min) * 100)}%`;
  leaf.querySelector('.bk-stamp--min').classList.toggle('is-on', t.n >= short && t.n < min && t.n > 0);
  leaf.querySelector('.bk-stamp--full').classList.toggle('is-on', t.done);
}

// Hold a past page to edit it (in the book or the list)
function editPast(btn) {
  navigator.vibrate?.(10);
  const key = btn.dataset.day;
  const ta = document.createElement('textarea');
  ta.className = `jr-input jr-input--past${btn.classList.contains('bk-text') ? ' bk-input' : ''}`;
  ta.dataset.day = key;
  ta.dataset.cls = btn.className;
  ta.value = J.getDay(key);
  btn.replaceWith(ta);
  grow(ta);
  ta.focus();
}

function openSettings() {
  const j = J.getJournal();
  sheet.open({
    title: 'Journal word goal',
    body: `<div class="imp-field-row"><label class="imp-field"><span class="imp-label">Full, words</span>
        <input class="imp-input" id="jr-min" type="number" inputmode="numeric" min="1" max="2000" value="${j.settings.minWords}"></label>
      <label class="imp-field"><span class="imp-label">2-min, words</span>
        <input class="imp-input" id="jr-short" type="number" inputmode="numeric" min="1" max="2000" value="${j.settings.shortWords}"></label></div>
      <p class="jr-hint">Only today's page counts.</p>
      <button class="imp-btn imp-btn--primary imp-btn--block" id="jr-save">Save</button>`,
    onMount(b) {
      b.onclick = (e) => {
        if (!e.target.closest('#jr-save')) return;
        const n = parseInt(b.querySelector('#jr-min').value, 10);
        const s = parseInt(b.querySelector('#jr-short').value, 10);
        if (!(n >= 1 && n <= 2000)) return toast('Pick 1–2000 words');
        if (!(s >= 1 && s <= n)) return toast('2-min must be 1 up to the Full number');
        J.setMinWords(n);
        J.setShortWords(s);
        sheet.close();
        const before = Stats.compute();
        const added = recheckJournal();
        ctx.hud();
        ctx.refresh();
        celebrate(before, Stats.compute(), added);
        toast('Saved');
      };
    },
  });
}


export function bind(root) {
  let hold = null;
  const endHold = () => { clearTimeout(hold); hold = null; };
  let swipe = null;
  root.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.jr-text[data-day]');
    swipe = e.target.closest('[data-book]') && !e.target.closest('textarea') ? { x: e.clientX, y: e.clientY } : null;
    endHold();
    if (el) hold = setTimeout(() => { hold = null; swipe = null; editPast(el); }, 450);
  });
  root.addEventListener('pointerup', (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) { endHold(); flip(dx > 0 ? -1 : 1); }
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'scroll']) root.addEventListener(ev, endHold, true);
  root.addEventListener('pointercancel', () => { swipe = null; });
  root.addEventListener('contextmenu', (e) => { if (e.target.closest('.jr-text')) e.preventDefault(); });

  root.addEventListener('input', (e) => {
    const ta = e.target.closest('textarea[data-day]');
    if (!ta) return;
    grow(ta);
    saveSoon(ta.dataset.day, ta.value);
    if (ta.dataset.day === dayKey()) updateMeter(ta.value);
    else {
      const wc = ta.closest('.jr-day, .bk-leaf')?.querySelector('.jr-wc');
      if (wc) wc.textContent = `${J.wordCount(ta.value)} words`;
    }
  });
  root.addEventListener('focusout', (e) => {
    const ta = e.target.closest('textarea[data-day]');
    if (!ta) return;
    save(ta.dataset.day, ta.value);
    // A past page goes back to read-only text when you leave it
    if (ta.dataset.day !== dayKey()) {
      const key = ta.dataset.day;
      const text = J.getDay(key);
      if (!text && ta.closest('.jr-day')) { ta.closest('.jr-day').remove(); return; }
      const btn = document.createElement('button');
      btn.className = ta.dataset.cls || 'jr-text';
      btn.dataset.day = key;
      btn.textContent = text;
      ta.replaceWith(btn);
      // Keep the book and the list showing the same words
      for (const other of root.querySelectorAll(`.jr-text[data-day="${key}"]`)) if (other !== btn) other.textContent = text;
    }
  });
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-j]');
    if (!el) return;
    if (el.dataset.j === 'older') { ui.showAll = true; render(ctx.root, null, ctx.hud); }
    if (el.dataset.j === 'back') { flush(); ui.page = null; ctx.refresh(); }
    if (el.dataset.j === 'settings') openSettings();
    if (el.dataset.j === 'flip') flip(Number(el.dataset.dir));
  });
  document.addEventListener('keydown', (e) => {
    if (ui.page || !root.closest('.pg')?.classList.contains('is-active') || e.target.closest('textarea, input')) return;
    if (e.key === 'ArrowLeft') flip(-1);
    if (e.key === 'ArrowRight') flip(1);
  });
}
