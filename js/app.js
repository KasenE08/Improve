// App shell: five pages you swipe between (Habits, Food, Water, Money, Journal), each one scene that fills the screen.
// The gear opens Settings: each page's lists and goals, your name and backups. A page opened from Settings
// (Saved foods, Accounts, All pages…) comes back to Settings when you tap Back. Also: midnight rollover and the
// service worker.
import * as H from './habits.js';
import * as R from './rewards.js';
import * as Stats from './stats.js';
import { dayKey } from './dates.js';
import { icon } from './ui.js';
import * as Food from './screens/food.js';
import * as Water from './screens/water.js';
import * as Money from './screens/money.js';
import * as Journal from './screens/journal.js';
import * as Habits from './screens/habits.js';
import * as Profile from './screens/profile.js';
import { recheckJournal } from './journal/autocheck.js';
import { resetDec2026, resetMoneyDec2026 } from './reset.js';
import { recheckMoney } from './money/autocheck.js';
import { migrate22 } from './migrate.js';
import { retireHabits } from './retire.js';
import { celebrate } from './screens/today.js';
import { isLocked, showCountdown, wipeTestData } from './launch.js';
import { reload as reloadFood } from './food/store.js';
import * as store from './store.js';

const ORDER = ['habits', 'food', 'water', 'money', 'journal'];
const NAMES = { food: 'Food', water: 'Water', money: 'Money', journal: 'Journal', habits: 'Habits' };
const SCREENS = { food: Food, water: Water, money: Money, journal: Journal, habits: Habits };

const pager = document.getElementById('pager');
const dots = document.getElementById('dots');
const gear = document.getElementById('gear');
const ov = document.getElementById('ov');
const ovRoot = document.getElementById('ov-root');
const pg = (id) => pager.querySelector(`[data-pg="${id}"]`);
const rootOf = (id) => pg(id).querySelector('.pg-root');
let shownDay = dayKey();

// Locked behind a countdown until launch day; on launch day, test data is wiped once.
if (isLocked()) showCountdown();
else boot();

function boot() {
  wipeTestData();
  // First launch seeds data; an upgrade from Phase 1 awards Perfect Days already earned.
  const foundSchema = H.init();
  if (foundSchema > 0 && foundSchema < 22) migrate22(); // Nov 2026: every habit daily, Minimum / Full, streaks kept
  retireHabits(); // Nov 27, 2026: no Habits section; fast food moves to Food (once)
  H.seedHabitsTab(); // Dec 2026: Habits is back as its own tab, starting fresh with the four auto habits (once)
  resetDec2026(); // Dec 16, 2026: old habits, meals and water log wiped (once); goals, saved foods, weight kept
  resetMoneyDec2026(); // Dec 17, 2026: Money starts over from today's balances; first check-in next week (once)
  reloadFood(); // Food keeps its data in memory: re-read it after the launch wipe and upgrades
  if (foundSchema === 1) R.awardPastPerfectDays();
  Food.recheckToday();
  recheckMoney();
  recheckJournal();
  const openedWith = R.sync();

  const fromHash = () => { const t = location.hash.replace('#', '').split('?')[0]; return ORDER.includes(t) ? t : null; };
  let active = fromHash() || 'habits';
  const dirty = new Set();

  const draw = (id) => {
    dirty.delete(id);
    if (id === 'journal') Journal.render(rootOf(id), refresh, othersChanged);
    else SCREENS[id].render(rootOf(id), refresh);
  };
  // A sub-page (a Food form, a Money page) holds the pager still and hides the dots.
  // Closing one that Settings opened goes back to Settings.
  let backTo = null;
  const lock = () => {
    const sub = !!SCREENS[active].inPage?.();
    document.body.classList.toggle('in-sub', sub);
    pager.classList.toggle('is-locked', sub);
    if (backTo && !sub) { backTo = null; openYou(); }
  };
  // Journal saves as you type without redrawing itself, so it only marks the other pages (the Habits card) to redraw
  const othersChanged = () => { for (const id of ORDER) if (id !== active) dirty.add(id); };
  // Data changed: redraw the page you're on now, the others when you reach them
  function refresh() {
    shownDay = dayKey();
    Journal.flush();
    for (const id of ORDER) if (id !== active) dirty.add(id);
    draw(active);
    lock();
    if (!ov.hidden) Profile.render(ovRoot);
  }

  dots.innerHTML = ORDER.map((id) => `<button class="dot" data-go="${id}" aria-label="${NAMES[id]}"><span>${NAMES[id]}</span></button>`).join('');
  gear.innerHTML = icon('cog');

  // The page in view changed
  const setActive = (id) => {
    if (id === active) return;
    const was = active;
    active = id;
    if (was === 'journal') Journal.flush();
    if (was === 'money') { Money.reset(); dirty.add('money'); }
    if (dirty.has(id)) draw(id);
    mark();
    if (id === 'money') Money.onShow();
  };
  const mark = () => {
    for (const id of ORDER) pg(id).classList.toggle('is-active', id === active);
    for (const d of dots.children) d.classList.toggle('is-on', d.dataset.go === active);
    history.replaceState(null, '', `#${active}`);
    lock();
  };
  const goTo = (id, smooth = true) => pager.scrollTo({ left: ORDER.indexOf(id) * pager.clientWidth, behavior: smooth ? 'smooth' : 'auto' });

  // Swiping: draw the neighbour you're heading to before it slides in; settle on the nearest page
  let settle;
  pager.addEventListener('scroll', () => {
    const x = pager.scrollLeft / pager.clientWidth;
    for (const id of [ORDER[Math.floor(x)], ORDER[Math.ceil(x)]]) if (id && dirty.has(id)) draw(id);
    clearTimeout(settle);
    settle = setTimeout(() => setActive(ORDER[Math.round(pager.scrollLeft / pager.clientWidth)] || 'habits'), 90);
  }, { passive: true });
  window.addEventListener('resize', () => goTo(active, false));

  dots.addEventListener('click', (e) => { const d = e.target.closest('[data-go]'); if (d) goTo(d.dataset.go); });
  window.addEventListener('hashchange', () => { const t = fromHash(); if (t && t !== active) goTo(t); });

  // Settings: a sheet over the pages
  let closing;
  function openYou() { clearTimeout(closing); Profile.render(ovRoot); ov.hidden = false; requestAnimationFrame(() => ov.classList.add('is-open')); }
  const closeYou = () => { ov.classList.remove('is-open'); closing = setTimeout(() => { ov.hidden = true; }, 260); };
  gear.addEventListener('click', openYou);
  ov.addEventListener('click', (e) => {
    if (e.target.closest('[data-ov="close"]')) return closeYou();
    // A row: "tab:view" opens that view on its page; "tab:view:sheet" opens a sheet over Settings
    const o = e.target.closest('[data-open]');
    if (!o) return;
    const [tab, view, kind] = o.dataset.open.split(':');
    if (kind === 'sheet') return SCREENS[tab].openView(view);
    closeYou();
    if (active !== tab) { setActive(tab); goTo(tab, false); }
    backTo = tab;
    SCREENS[tab].openView(view);
  });
  ov.querySelector('.ov__back').innerHTML = `${icon('prev')}Back`;

  for (const id of ORDER) SCREENS[id].bind(rootOf(id));
  Profile.bind(ovRoot, refresh);
  // Taps inside a page can open or close a sub-page: re-check the lock after they run
  pager.addEventListener('click', () => setTimeout(lock, 0));

  // New day (or week/month) → redraw. Checked often because phones pause timers in the background.
  const checkDay = () => {
    const before = Stats.compute();
    const added = [...Food.recheckToday(), ...recheckMoney(), ...recheckJournal()];
    if (dayKey() !== shownDay) { const fresh = R.sync(); refresh(); celebrate(before, Stats.compute(), [...added, ...fresh]); return; }
    if (added.length) celebrate(before, Stats.compute(), added);
  };
  setInterval(checkDay, 30000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) Journal.flush(); else checkDay(); });
  window.addEventListener('focus', checkDay);
  window.addEventListener('pageshow', checkDay);

  for (const id of ORDER) draw(id);
  mark();
  goTo(active, false);
  requestAnimationFrame(() => { goTo(active, false); if (active === 'money') Money.onShow(); });
  if (openedWith.length) { const st = Stats.compute(); celebrate(st, st, openedWith); }

  // The planner was removed (events moved to Google Calendar). Once: tell its notification server to
  // forget this phone so old reminders stop. The planner's data stays in storage (and backups), hidden.
  retirePlanner();
}

// ---- Offline support ----
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  const reg = navigator.serviceWorker.register('sw.js', { scope: './' }).catch((e) => console.warn('SW failed', e));
  // Look for a new version whenever the app comes back to the front
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.then((r) => r?.update()).catch(() => {}); });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // A new version was installed: show a pop-up; tapping it reloads into the new version.
    if (!hadController || document.querySelector('.upd-pop')) return;
    const pop = document.createElement('button');
    pop.className = 'upd-pop';
    pop.innerHTML = '<b>Update ready</b><span>Tap to load the new version</span>';
    pop.onclick = () => { try { sessionStorage.setItem('imp_updated', '1'); } catch (_) {} location.reload(); };
    document.body.appendChild(pop);
  });
}
// Just reloaded into a new version: say so
try {
  if (sessionStorage.getItem('imp_updated')) {
    sessionStorage.removeItem('imp_updated');
    const done = document.createElement('div');
    done.className = 'upd-pop is-done';
    done.innerHTML = '<b>Updated</b><span>You\'re on the newest version</span>';
    document.body.appendChild(done);
    setTimeout(() => done.remove(), 3500);
  }
} catch (_) {}

function retirePlanner() {
  const data = store.get('planner', null);
  const p = data?.push;
  if (!p) return;
  store.set('planner', { ...data, push: null });
  const url = String(p.url || '').trim().replace(/\/+$/, '');
  if (/^https:\/\//.test(url)) {
    fetch(`${url}/unregister`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ deviceId: p.deviceId, secret: p.secret }) }).catch(() => {});
  }
  navigator.serviceWorker?.ready.then((r) => r.pushManager?.getSubscription()).then((s) => s?.unsubscribe()).catch(() => {});
}
