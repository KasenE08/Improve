// Food emoji: every saved food (and quick add) can carry one, picked by hand. It's what sits on the plate.
import { esc, sheet } from './ui.js';

export const DEFAULT_EMOJI = '🍽️';

export const EMOJI = {
  Meals: '🍗 🍖 🥩 🥓 🍔 🍟 🌭 🍕 🥪 🌮 🌯 🫔 🥙 🧆 🥗 🍝 🍜 🍲 🍛 🍚 🍙 🍘 🍣 🍱 🥟 🍤 🍥 🥘 🫕 🥡 🍢 🍳 🥚 🥞 🧇 🥯 🥐 🍞 🥖 🫓 🧀 🐟 🦐 🦀 🦞 🦑',
  'Fruit & veg': '🍎 🍏 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🫒 🥑 🍆 🥔 🍠 🥕 🌽 🌶️ 🫑 🥒 🥬 🥦 🧄 🧅 🍄 🫘 🥜 🌰 🫚 🫛',
  'Snacks & sweets': '🍿 🥨 🧈 🥫 🍪 🍩 🍫 🍬 🍭 🍮 🍯 🧁 🍰 🎂 🥧 🍦 🍧 🍨 🥮 🍡 🥠 🥣',
  Drinks: '🥤 🧋 🧃 🥛 ☕ 🍵 🧉 🍼 🫖 💧 🧊 🍺 🍻 🍷 🥂 🍸 🍹 🥃 🫗 🍾',
  Other: '🍽️ 🥄 🍴 🔥 💪 ⭐ ❤️ 🏋️ 🌱 🧂 🫙 🥢',
};
const ALL = Object.values(EMOJI).join(' ').split(' ');
export const isFoodEmoji = (e) => ALL.includes(e);

/** Opens the picker sheet. Resolves the chosen emoji, or null if closed. */
export function pickEmoji(current = '') {
  return new Promise((resolve) => {
    let tab = (current && current !== DEFAULT_EMOJI && Object.keys(EMOJI).find((k) => EMOJI[k].split(' ').includes(current))) || 'Meals';
    let done = false;
    const grid = () => EMOJI[tab].split(' ').map((e) => `<button class="emo-cell${e === current ? ' is-on' : ''}" data-emo="${esc(e)}" aria-label="${esc(e)}">${e}</button>`).join('');
    const tabs = () => Object.keys(EMOJI).map((k) => `<button class="emo-tab${k === tab ? ' is-on' : ''}" data-tab="${esc(k)}">${esc(k)}</button>`).join('');
    sheet.open({
      title: 'Pick an emoji',
      body: `<div class="emo"><div class="emo-tabs">${tabs()}</div><div class="emo-grid">${grid()}</div></div>`,
      onMount(b) {
        b.onclick = (e) => {
          const t = e.target.closest('[data-tab]');
          if (t) { tab = t.dataset.tab; b.querySelector('.emo-tabs').innerHTML = tabs(); b.querySelector('.emo-grid').innerHTML = grid(); return; }
          const c = e.target.closest('[data-emo]');
          if (!c) return;
          done = true;
          sheet.close();
          resolve(c.dataset.emo);
        };
        // Closed without picking
        const panel = b.closest('.imp-sheet');
        const onClose = (e) => { if (!e.target.closest('[data-close]')) return; panel.removeEventListener('click', onClose); if (!done) resolve(null); };
        panel.addEventListener('click', onClose);
      },
    });
  });
}
