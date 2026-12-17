// Money scene: the savings goal is a road trip. The V4 rides along a highway at dawn toward the goal sign;
// mile signs mark the way. When the balance changes, the bike rides from where you last saw it (wheels spin,
// exhaust smokes). Positions are in "world" px: $0 sits at START, the goal at START + LEN.
import * as store from '../store.js';
import { esc } from '../ui.js';

const START = 200, LEN = 1000, BIKE_X = 0.47;
const SEEN = 'road_seen'; // imp_road_seen: the balance (cents) the road last showed

const svgUrl = (w, h, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}' preserveAspectRatio='none'>${body}</svg>`)}")`;
const FAR = svgUrl(520, 120, "<path d='M0 120 L0 70 Q60 20 130 55 T260 40 T390 60 T520 70 L520 120Z' fill='#4f7a5f' opacity='.75'/>");
const NEAR = svgUrl(380, 110, "<path d='M0 110 L0 60 Q50 30 110 58 Q170 86 230 50 Q300 15 380 60 L380 110Z' fill='#24493a'/>");
const TREES = svgUrl(240, 60, [20, 70, 95, 160, 200].map((x, i) => `<path d='M${x} 60 L${x - 9} 60 L${x} ${18 + (i % 3) * 8} L${x + 9} 60Z' fill='#163126'/><rect x='${x - 1.5}' y='54' width='3' height='6' fill='#0f231b'/>`).join(''));

// The bike, traced from a side-on photo of the V4. Paths are in the photo's pixel space (wheels at 205,490 and
// 838,495, ground at 625), scaled into the SVG where ground is y=0.
const wheel = (cx, cy, front) => `<g transform="translate(${cx} ${cy})">
  <circle r="131" fill="#0a0a0b"/><circle r="104" fill="#151619"/>
  <g class="rd-spin">
    <circle r="118" fill="none" stroke="#2c2c31" stroke-width="5" stroke-dasharray="40 70"/>
    <circle r="100" fill="none" stroke="#3d4047" stroke-width="3"/>
    ${[0, 72, 144, 216, 288].map((a) => `<path transform="rotate(${a})" d="M-6 -24 L-24 -97 L-13 -98 L0 -44 L13 -98 L24 -97 L6 -24Z" fill="#1e2024" stroke="#50555d" stroke-width="2"/>`).join('')}
    ${front ? '<circle r="76" fill="none" stroke="#b9bec5" stroke-width="22"/><circle r="76" fill="none" stroke="#5f646c" stroke-width="5" stroke-dasharray="4 11"/><circle r="56" fill="none" stroke="#8a9099" stroke-width="3"/>'
    : '<circle r="54" fill="none" stroke="#a9aeb5" stroke-width="14"/><circle r="54" fill="none" stroke="#5f646c" stroke-width="4" stroke-dasharray="4 10"/>'}
    <circle r="28" fill="#1e2024"/><circle r="${front ? 12 : 21}" fill="#c9ced4"/>${front ? '' : '<circle r="9" fill="#4a4e55"/>'}
    <circle cy="-90" r="6" fill="#fff"/></g>
  ${front ? '<path d="M-62 -66 L-22 -86 L-12 -60 L-46 -36Z" fill="#b08d3c" stroke="#5a4716" stroke-width="2"/>' : '<rect x="-24" y="26" width="46" height="24" rx="8" fill="#a9aeb5"/>'}</g>`;

const BIKE = `<svg class="rd-bike" viewBox="8 -120 216 124" aria-hidden="true"><defs>
    <linearGradient id="rd-paint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff2a2a"/><stop offset=".45" stop-color="#e00d12"/><stop offset="1" stop-color="#9c0009"/></linearGradient>
    <linearGradient id="rd-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff6c8" stop-opacity=".55"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></linearGradient>
    <radialGradient id="rd-cover" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#9a9078"/><stop offset="1" stop-color="#4f4a3c"/></radialGradient></defs>
  <g class="rd-body"><g transform="matrix(.2308 0 0 .2308 -7.31 -144.25)">
    <ellipse cx="520" cy="628" rx="480" ry="20" fill="rgba(0,0,0,.35)"/>
    <path d="M888 296 L1110 246 L1110 366Z" fill="url(#rd-beam)"/>
    ${wheel(205, 490, false)}${wheel(838, 495, true)}
    <path d="M262 352 Q310 340 350 372 L340 390 Q305 362 266 372Z" fill="#141518"/>
    <path d="M190 468 L322 408 L398 424 L408 470 L334 484 L232 526 Z" fill="#3a3d43"/>
    <path d="M200 470 L322 416 L392 430" stroke="#9aa0a8" stroke-width="6" fill="none"/>
    <circle cx="205" cy="490" r="24" fill="#c9ced4"/><circle cx="205" cy="490" r="10" fill="#4a4e55"/>
    <path d="M838 495 L796 372" stroke="#26282c" stroke-width="26" stroke-linecap="round"/>
    <path d="M796 372 L784 334" stroke="#9aa0a8" stroke-width="20"/>
    <path d="M326 300 L560 296 L560 420 L456 484 L446 524 L352 522 L318 430Z" fill="#191a1d"/>
    <path d="M440 470 L566 464 L600 566 L440 560Z" fill="#191a1d"/>
    <path d="M372 318 Q440 380 404 432 M470 312 L540 410" stroke="#2c2e33" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M340 420 Q380 470 430 480" stroke="#3a3d43" stroke-width="10" fill="none"/>
    <path d="M400 430 L460 446 L440 470 L398 458Z" fill="#9aa0a8"/><circle cx="428" cy="450" r="9" fill="#2c2e33"/>
    <path d="M350 520 L452 504 L522 544 L566 560 L540 574 L418 572 L348 548Z" fill="#141518"/>
    <ellipse cx="354" cy="536" rx="9" ry="13" fill="#050505" stroke="#7a8088" stroke-width="3"/>
    <path d="M183 184 L288 192 L302 212 L302 246 Q362 272 456 300 L440 320 L380 320 Q300 292 240 248 L196 224Z" fill="url(#rd-paint)"/>
    <path d="M186 188 L206 190 L208 200 L188 198Z" fill="#3a0a0a"/>
    <path d="M240 228 L140 232 L112 252" stroke="#141518" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M95 254 L122 242 L138 302 L110 314Z" fill="#141518"/>
    <path d="M302 246 Q372 268 452 264 L456 300 Q360 286 302 262Z" fill="#202125"/>
    <path d="M448 262 Q470 228 560 215 Q652 213 694 238 L702 266 L560 300 L455 302Z" fill="url(#rd-paint)"/>
    <path d="M498 234 Q560 220 640 224" stroke="#ff6b6b" stroke-width="9" fill="none" stroke-linecap="round" opacity=".55"/>
    <path d="M455 306 L700 270" stroke="#141518" stroke-width="12"/>
    <path d="M720 150 L770 128 Q822 172 852 240 L800 200 L760 216Z" fill="#1a1f27" opacity=".92"/>
    <path d="M560 318 L700 270 L760 226 L800 202 L850 240 Q880 268 890 302 L872 332 L832 352 L790 362 L760 372 L728 430 L706 505 L688 568 L600 562 L520 545 L452 508 L448 486 L520 494 L548 470 L556 420Z" fill="url(#rd-paint)"/>
    <path d="M700 282 Q790 262 870 300" stroke="#ff6b6b" stroke-width="8" fill="none" opacity=".45" stroke-linecap="round"/>
    <path d="M590 400 Q650 372 712 346" stroke="#8a000a" stroke-width="5" fill="none" opacity=".8"/>
    <path d="M652 444 L664 442 L670 556 L660 558Z" fill="#141518"/>
    <path d="M800 340 L900 336 L892 352 L806 356Z" fill="#141518"/>
    <path d="M830 280 L884 290 L888 306 L838 302Z" fill="#0c0c0e"/><path d="M836 283 L882 292" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
    <path d="M760 384 Q834 352 908 380 L930 396 L902 402 Q842 380 792 404Z" fill="url(#rd-paint)"/>
    <circle cx="505" cy="455" r="38" fill="url(#rd-cover)"/><circle cx="505" cy="455" r="25" fill="none" stroke="#3f3b30" stroke-width="3"/>
    <path d="M690 250 L742 262" stroke="#141518" stroke-width="10" stroke-linecap="round"/><path d="M736 256 L760 252" stroke="#9aa0a8" stroke-width="4"/>
    <path d="M756 166 L790 160 L802 190 L768 196Z" fill="#141518"/><path d="M786 194 L780 214" stroke="#141518" stroke-width="5"/>
    <text x="676" y="318" font-family="Nunito Sans, sans-serif" font-weight="900" font-size="20" fill="#7a0008" transform="rotate(-8 676 318)">IMPROVE</text>
    <ellipse cx="604" cy="214" rx="28" ry="8" fill="#9aa0a8" stroke="#5f656b" stroke-width="4"/>
    %%CONTROLS%%
  </g></g></svg>`;

// The fuel cap (photo coordinates): drop the pump nozzle on it to check in. The ring pulses while the week's
// check-in is open; the inner ring fills while the tank fills.
const CAP_X = 604, CAP_Y = 206;
const CONTROLS = `<g class="rd-cap"><circle class="rd-ring" cx="${CAP_X}" cy="${CAP_Y}" r="62"/>
    <circle class="rd-prog" cx="${CAP_X}" cy="${CAP_Y}" r="62" transform="rotate(-90 ${CAP_X} ${CAP_Y})" pathLength="100" stroke-dasharray="0 100"/>
    <circle class="rd-capdot" cx="${CAP_X}" cy="${CAP_Y}" r="20" fill="transparent"/></g>`;

// The gas pump by the road (its own SVG, 80×168) and the nozzle on its hose (60×40, facing right: the spout tip is
// at 57,31 and the hose joins at 3,19)
const PUMP = `<svg class="rd-pump__svg" viewBox="0 0 80 168" aria-hidden="true">
    <rect x="4" y="156" width="66" height="12" rx="3" fill="#14261f"/>
    <rect x="8" y="16" width="56" height="144" rx="9" fill="#1f6b45" stroke="#0f3a25" stroke-width="2"/>
    <rect x="8" y="16" width="14" height="144" rx="7" fill="#2a8457" opacity=".6"/>
    <rect x="4" y="4" width="64" height="20" rx="7" fill="#e8b04a" stroke="#8a6416" stroke-width="2"/>
    <rect x="15" y="32" width="42" height="34" rx="5" fill="#0d1813" stroke="#0a120e" stroke-width="2"/>
    <rect x="8" y="104" width="56" height="10" fill="#f2ecdc"/>
    <rect x="62" y="56" width="14" height="40" rx="4" fill="#14261f"/>
    <circle cx="66" cy="124" r="6" fill="#14261f"/></svg>`;
const NOZZLE = `<svg viewBox="0 0 60 40" aria-hidden="true">
    <path d="M41 13 L49 16 Q54 18 56 30" stroke="#9aa1a9" stroke-width="5" fill="none" stroke-linecap="round"/>
    <path d="M42 12.5 L49 15 Q53 17 54.5 26" stroke="#fff" stroke-width="1.3" fill="none" opacity=".55" stroke-linecap="round"/>
    <path d="M15 22 Q14 34 25 34 H33 Q39 34 39 22" stroke="#1a1d20" stroke-width="3" fill="none"/>
    <path d="M19 22 Q24 30 34 27" stroke="#8a9099" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M11 11 Q11 6 16 6 H37 Q44 6 44 12 V17 Q44 22 39 22 H16 Q11 22 11 17Z" fill="#e8b04a" stroke="#8a6416" stroke-width="1.6"/>
    <path d="M16 9.5 H37" stroke="#fff" stroke-width="1.6" opacity=".45" stroke-linecap="round"/>
    <rect x="1" y="12" width="12" height="14" rx="4" fill="#1a1d20"/>
    <circle class="rd-nozzle__drop" cx="56" cy="35" r="2.6" fill="#e8b04a"/></svg>`;
const NOZ = { w: 60, h: 40, tip: [56, 31], hose: [3, 19] };
const bikeSvg = (controls) => BIKE.replace('%%CONTROLS%%', controls ? CONTROLS : '');

const xOf = (v, target) => START + Math.max(0, Math.min(1, target > 0 ? v / target : 0)) * LEN;

// Round a sign amount to something you'd print on a sign
function nice(c) {
  const d = c / 100;
  const step = d >= 2000 ? 500 : d >= 1000 ? 250 : d >= 400 ? 100 : d >= 40 ? 10 : 1;
  return Math.round(d / step) * step * 100;
}

/**
 * The scene. `fmt(cents)` formats money. `acts` is the action buttons' HTML; `board` the billboard's face.
 * Balance and goal come from Money; the road only draws them.
 */
export function roadScene({ name, have, target, fmt, acts, sub, controls = false, board = '', pump = null }) {
  const marks = [0.25, 0.5, 0.75].map((f) => nice(target * f)).filter((c, i, a) => c > 0 && c < target && a.indexOf(c) === i);
  const signs = marks.map((c) => `<div class="rd-sign" style="left:${xOf(c, target)}px"><b>${esc(fmt(c))}</b><i></i></div>`).join('')
    + `<div class="rd-sign rd-sign--goal" style="left:${xOf(target, target) + 60}px"><b>${esc(fmt(target))} · ${esc(name)}</b><i></i></div>`;
  const pct = target > 0 ? Math.max(0, Math.min(100, Math.round((have / target) * 100))) : 0;
  return `<div class="scene sc-money" data-have="${have}" data-target="${target}">
    <div class="rd-sky"></div><div class="rd-sun"></div>
    ${board ? `<button class="rd-board" data-m="graph" aria-label="Balances over time. Tap for the full graph."><span class="rd-board__legs"><i></i><i></i></span><span class="rd-board__face">${board}</span><span class="rd-board__lamps"><i></i><i></i><i></i></span></button>` : ''}
    <div class="rd-world">
      <div class="rd-layer rd-far" style="background-image:${FAR}"></div>
      <div class="rd-layer rd-near" style="background-image:${NEAR}"></div>
      <div class="rd-layer rd-trees" style="background-image:${TREES}"></div>
      <div class="rd-road"><i class="rd-edge rd-edge--top"></i><i class="rd-lane"></i><i class="rd-edge rd-edge--bot"></i></div>
      <div class="rd-gravel"></div><div class="rd-ground"></div>
      ${signs}
    </div>
    ${controls && pump ? `<div class="rd-pump${pump.done ? ' is-done' : ''}">${PUMP}<span class="rd-pump__screen"><b>${esc(pump.title)}</b><small>${esc(pump.sub)}</small></span></div>` : ''}
    <div class="rd-bikewrap${controls && pump ? ' has-pump' : ''}${controls && pump && !pump.done ? ' is-open' : ''}">${bikeSvg(controls)}</div>
    ${controls && pump ? `<svg class="rd-hose" aria-hidden="true"><path d=""/></svg>
    <button class="rd-nozzle${pump.done ? ' is-done' : ''}" aria-label="${esc(pump.done ? `Checked in this week. Next opens ${pump.sub}` : 'Weekly check-in: drag the nozzle to the tank')}">${NOZZLE}</button>` : ''}
    <div class="sc-head">
      <div class="sc-kicker">Money · ${esc(name)}</div>
      <div class="sc-big rd-big" data-testid="road-have">${esc(fmt(have))}</div>
      <div class="sc-sub rd-sub">${sub ?? (have >= target ? 'You made it. Go get it.' : `${pct}% there · ${esc(fmt(target - have))} to go`)}</div>
      ${controls && pump ? `<div class="rd-howto"><span>${pump.done ? `<b>Checked in</b> next opens ${esc(pump.sub)}` : '<b>Drag the nozzle</b> to the tank to check in'}</span><div class="rd-meter"><b></b><i><u></u></i></div></div>` : ''}
    </div>
    <div class="rd-trip"><div class="rd-trip__bar"><i class="rd-trip__done" style="width:${pct}%"></i>${marks.map((c) => `<b class="rd-trip__tick" style="left:${(c / target) * 100}%"></b>`).join('')}</div>
      <div class="rd-trip__lb"><span>${esc(fmt(0))}</span>${marks.length ? `<span>${esc(fmt(marks[Math.floor(marks.length / 2)]))}</span>` : ''}<span>${esc(fmt(target))}</span></div></div>
    <div class="sc-acts rd-acts">${acts}</div>
  </div>`;
}

// ---- Motion ----
let timers = [];
let pending = null; // a ride waiting for the page to be shown

function place(scene, v, ride) {
  const target = Number(scene.dataset.target);
  const w = scene.clientWidth || 390;
  const cam = Math.max(0, xOf(v, target) - w * BIKE_X);
  const world = scene.querySelector('.rd-world');
  world.style.transition = ride ? '' : 'none';
  world.style.transform = `translateX(${-cam}px)`;
  scene.querySelector('.rd-far').style.backgroundPositionX = `${cam * 0.75}px`;
  scene.querySelector('.rd-near').style.backgroundPositionX = `${cam * 0.5}px`;
  scene.querySelector('.rd-trees').style.backgroundPositionX = `${cam * 0.25}px`;
}

function puff(scene, hard) {
  const bike = scene.querySelector('.rd-bike');
  if (!bike?.getScreenCTM()) return;
  const pt = bike.createSVGPoint(); pt.x = 74; pt.y = -20;
  const at = pt.matrixTransform(bike.getScreenCTM()), r = scene.getBoundingClientRect();
  const d = document.createElement('i');
  d.className = 'rd-puff';
  d.style.left = `${at.x - r.left}px`; d.style.top = `${at.y - r.top}px`;
  scene.appendChild(d);
  const dx = -(hard ? 80 + Math.random() * 70 : 18 + Math.random() * 18), dy = -(8 + Math.random() * (hard ? 30 : 18));
  d.animate([{ transform: 'scale(.35)', opacity: hard ? 0.95 : 0.6 }, { transform: `translate(${dx}px,${dy}px) scale(${hard ? 3 : 2})`, opacity: 0 }],
    { duration: hard ? 1100 : 1700, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => d.remove();
}

function ride(scene, from, to) {
  const wrap = scene.querySelector('.rd-bikewrap');
  place(scene, from, false);
  scene.getBoundingClientRect(); // commit the start position
  requestAnimationFrame(() => {
    wrap.classList.toggle('is-back', to < from);
    wrap.classList.add('is-riding');
    place(scene, to, true);
    const t = setTimeout(() => wrap.classList.remove('is-riding'), 1700);
    timers.push(t);
  });
  store.set(SEEN, to);
}

/** After the scene is in the page. `active`: the Money page is showing (else the ride waits for show()). */
export function mountRoad(root, active) {
  timers.forEach(clearTimeout); timers = [];
  const scene = root.querySelector('.sc-money');
  if (!scene) return;
  const have = Number(scene.dataset.have);
  const seen = store.get(SEEN, null);
  const from = seen == null ? 0 : Number(seen);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || from === have) { place(scene, have, false); store.set(SEEN, have); pending = null; }
  else if (active) { pending = null; ride(scene, from, have); }
  else { place(scene, from, false); pending = { scene, from, to: have }; }
  // Smoke: heavy while riding, a lazy puff now and then while parked (only while the page shows)
  if (!reduce) {
    let tick = 0;
    const iv = setInterval(() => {
      if (!scene.isConnected) { clearInterval(iv); return; }
      if (!scene.closest('.pg')?.classList.contains('is-active') || document.hidden) return;
      tick++;
      if (scene.querySelector('.rd-bikewrap.is-riding')) { puff(scene, true); puff(scene, true); } else if (tick % 14 === 0) puff(scene, false);
    }, 70);
    timers.push(iv);
  }
  const ro = new ResizeObserver(() => { fitBoard(scene); parkNozzle(scene); if (!scene.querySelector('.is-riding') && !pending) place(scene, have, false); });
  ro.observe(scene);
  ro.observe(scene.querySelector('.sc-head'));
  fitBoard(scene);
}

// The billboard fills the sky between the numbers at the top and the mile signs; on a short screen it shows fewer rows
function fitBoard(scene) {
  const board = scene.querySelector('.rd-board');
  const sign = scene.querySelector('.rd-sign b');
  if (!board || !sign || !scene.clientHeight) return;
  const top = scene.getBoundingClientRect().top;
  const from = scene.querySelector('.sc-head').getBoundingClientRect().bottom - top + 12;
  const to = sign.getBoundingClientRect().top - top - 14;
  const h = Math.min(176, to - from);
  board.style.top = `${from}px`;
  board.style.height = `${Math.max(0, h)}px`;
  board.hidden = h < 64;
  board.classList.toggle('is-short', h < 118);
}

/** The Money page just came into view: run a ride that was waiting. */
export function showRoad() {
  if (!pending || !pending.scene.isConnected) { pending = null; return; }
  const { scene, from, to } = pending;
  pending = null;
  setTimeout(() => ride(scene, from, to), 250);
}

// ---- The gas pump: drag the nozzle to the tank ----
const rel = (scene, r) => { const o = scene.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; };
// Where the nozzle hangs on the pump (top-left corner, scene px)
function homeOf(scene) {
  const p = rel(scene, scene.querySelector('.rd-pump').getBoundingClientRect());
  const k = p.w / 80;
  return { x: p.x + 24 * k, y: p.y + 62 * k };
}
function setNozzle(scene, x, y) {
  const n = scene.querySelector('.rd-nozzle');
  n.style.transform = `translate(${x}px, ${y}px)`;
  n._at = { x, y };
  // The hose: from the pump's outlet, sagging under its own weight, to the back of the handle
  const p = rel(scene, scene.querySelector('.rd-pump').getBoundingClientRect());
  const k = p.w / 80, sc = n.offsetWidth / NOZ.w;
  const x1 = p.x + 66 * k, y1 = p.y + 124 * k;
  const x2 = x + NOZ.hose[0] * sc, y2 = y + NOZ.hose[1] * sc;
  const sag = Math.max(y1, y2) + 30 + Math.hypot(x2 - x1, y2 - y1) * 0.18;
  scene.querySelector('.rd-hose path').setAttribute('d', `M${x1.toFixed(1)} ${y1.toFixed(1)} C${(x1 + 10).toFixed(1)} ${sag.toFixed(1)} ${(x2 - 18).toFixed(1)} ${(sag - 10).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`);
}
/** Hang the nozzle back on the pump (no animation), e.g. after a resize. */
function parkNozzle(scene) {
  const n = scene.querySelector('.rd-nozzle');
  if (!n || n._busy) return;
  const h = homeOf(scene);
  setNozzle(scene, h.x, h.y);
}
function tween(scene, to, ms, done) {
  const n = scene.querySelector('.rd-nozzle');
  const from = { ...(n._at || to) }, t0 = performance.now();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const step = (now) => {
    const p = reduce ? 1 : Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - p, 3);
    setNozzle(scene, from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
    if (p < 1 && scene.isConnected) requestAnimationFrame(step); else done?.();
  };
  requestAnimationFrame(step);
}

/** Drag the nozzle onto the fuel cap → the tank fills → onFuel(). While the week is done, a tap → onLocked(). */
export function bindBike(root, { onFuel, onLocked }) {
  const scene = root.querySelector('.sc-money');
  const n = scene?.querySelector('.rd-nozzle');
  if (!n) return;
  const wrap = scene.querySelector('.rd-bikewrap');
  const meter = scene.querySelector('.rd-meter');
  const prog = scene.querySelector('.rd-cap .rd-prog');
  const show = (k, label) => {
    meter.classList.toggle('is-on', k > 0);
    meter.querySelector('b').textContent = label;
    meter.querySelector('u').style.width = `${Math.min(100, k * 100)}%`;
    prog.setAttribute('stroke-dasharray', `${k * 100} 100`);
  };
  requestAnimationFrame(() => parkNozzle(scene));
  // iOS: keep the page (and the pager) from scrolling while a finger holds the nozzle
  n.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  n.addEventListener('click', (e) => e.preventDefault());
  n.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (n.classList.contains('is-done')) { onLocked?.(); return; }
    if (n._busy) return;
    if (!n._at) parkNozzle(scene);
    n._busy = true;
    const sc = n.offsetWidth / NOZ.w;
    const o = scene.getBoundingClientRect();
    const grab = { x: e.clientX - o.left - n._at.x, y: e.clientY - o.top - n._at.y };
    let docked = false;
    scene.classList.add('is-pumping');
    const capAt = () => { const r = rel(scene, scene.querySelector('.rd-capdot').getBoundingClientRect()); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
    const end = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    };
    const back = () => tween(scene, homeOf(scene), 380, () => { n._busy = false; scene.classList.remove('is-pumping', 'is-near'); });
    const move = (ev) => {
      if (docked) return;
      const x = ev.clientX - o.left - grab.x, y = ev.clientY - o.top - grab.y;
      setNozzle(scene, x, y);
      const cap = capAt(), d = Math.hypot(x + NOZ.tip[0] * sc - cap.x, y + NOZ.tip[1] * sc - cap.y);
      scene.classList.toggle('is-near', d < 70);
      if (d < 30) dock(cap);
    };
    const up = () => { end(); if (!docked) back(); };
    const dock = (cap) => {
      docked = true;
      end();
      navigator.vibrate?.(12);
      tween(scene, { x: cap.x - NOZ.tip[0] * sc, y: cap.y - NOZ.tip[1] * sc }, 120, () => {
        wrap.classList.add('is-fueling'); n.classList.add('is-fueling');
        const t0 = performance.now();
        const fill = (now) => {
          const k = Math.min(1, (now - t0) / 1500);
          show(k, k >= 1 ? 'FULL' : 'FUELING');
          if (k < 1 && scene.isConnected) return requestAnimationFrame(fill);
          navigator.vibrate?.(20);
          setTimeout(() => {
            wrap.classList.remove('is-fueling'); n.classList.remove('is-fueling'); show(0, '');
            back();
            onFuel?.();
          }, 250);
        };
        requestAnimationFrame(fill);
      });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
