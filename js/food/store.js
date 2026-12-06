// Food data, adapted from KasenE08/calorie-tracker js/store.js.
// Same shape as the original app, saved as one blob under Improve's own key: imp_food.
import * as store from '../store.js';
import { scale, entryFieldsFromItem, fromISODate } from './logic.js';
import { periodRange } from '../dates.js';

const KEY = 'food';

// Goals: calorie + protein goal, plus the rules for auto-checking habits.
//   calRange   "Hit calories" = within ±calRange % of calGoal
//   proteinMin protein Minimum (2-min version): at least this many grams; proteinGoal = Full
//   calMax     calories Minimum: at most this many (Full = within ±calRange % of calGoal)
//   waterMin   water Minimum (oz); waterGoal = Full
//   waterGoal  "Hit water" = at least this many oz
export const DEFAULT_GOALS = { calGoal: 2200, proteinGoal: 130, proteinMin: 105, calRange: 10, calMax: 2700, waterGoal: 100, waterMin: 80, fastFoodMax: 2 };

const empty = () => ({
  version: 1,
  settings: { ...DEFAULT_GOALS },
  foods: [],      // { id, name, servingGrams, cal, protein }
  entries: [],    // { id, kind: 'food'|'quick', name, date, meal, cal, protein, … }
  savedMeals: [], // { id, name, category, items }
  water: {},      // { 'YYYY-MM-DD': oz } per food day
  fastFood: {},   // { 'YYYY-MM-DD': meals } fast food meals per food day (fastFoodMax a Mon–Sun week)
});

let state = load();

function load() {
  const s = store.get(KEY, null);
  return s ? { ...empty(), ...s, settings: { ...DEFAULT_GOALS, ...(s.settings || {}) } } : empty();
}
export const reload = () => { state = load(); };
const save = () => store.set(KEY, state);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const getState = () => state;
export const isEmpty = () => !state.entries.length && !state.foods.length && !state.savedMeals.length;

// ---------- Goals ----------
export const getGoals = () => ({ ...DEFAULT_GOALS, ...state.settings });
export function saveGoals(g) {
  state.settings = { ...state.settings, ...g };
  save();
}

// ---------- Saved foods ----------
export const getFood = (id) => state.foods.find((f) => f.id === id);

export function saveFood({ id, name, servingGrams, cal, protein, emoji }) {
  const food = { id: id || uid(), name: name.trim(), servingGrams, cal, protein };
  if (emoji) food.emoji = emoji; // what shows on the plate
  const i = state.foods.findIndex((f) => f.id === food.id);
  if (i >= 0) state.foods[i] = food; else state.foods.push(food);
  save();
  return food;
}

export function deleteFood(id) {
  state.foods = state.foods.filter((f) => f.id !== id);
  save();
}

// ---------- Entries ----------
// Each entry keeps a snapshot of the food's values, so editing a saved food never changes the past.
export function logFood(food, { date, meal, unit, amount }) {
  const snapshot = { servingGrams: food.servingGrams, cal: food.cal, protein: food.protein };
  const entry = { id: uid(), kind: 'food', foodId: food.id, name: food.name, date, meal, unit, amount, snapshot,
    ...scale(snapshot, unit, amount), loggedAt: new Date().toISOString() };
  if (food.emoji) entry.emoji = food.emoji;
  state.entries.push(entry);
  save();
  return entry;
}

export function quickAdd({ date, meal, label, cal, protein, emoji }) {
  const entry = { id: uid(), kind: 'quick', name: label.trim() || 'Quick add', date, meal, cal, protein, loggedAt: new Date().toISOString() };
  if (emoji) entry.emoji = emoji;
  state.entries.push(entry);
  save();
  return entry;
}

export const getEntry = (id) => state.entries.find((e) => e.id === id);

export function updateEntry(id, changes) {
  const e = getEntry(id);
  if (!e) return;
  Object.assign(e, changes);
  if (e.kind === 'food') Object.assign(e, scale(e.snapshot, e.unit, e.amount));
  save();
}

export function deleteEntry(id) {
  state.entries = state.entries.filter((e) => e.id !== id);
  save();
}

/** Put back an entry that was just deleted (Undo) */
export function restoreEntry(entry) {
  if (!getEntry(entry.id)) state.entries.push(entry);
  save();
}

export const entriesFor = (date) => state.entries.filter((e) => e.date === date);

/** The emoji on an entry's plate: its own, else its saved food's, else a plain plate */
export const emojiOf = (e) => e.emoji || (e.foodId && getFood(e.foodId)?.emoji) || '';

export function addEntries(items, { date, meal }) {
  const loggedAt = new Date().toISOString();
  for (const item of items) state.entries.push({ id: uid(), ...entryFieldsFromItem(item), date, meal, loggedAt });
  save();
}

// ---------- Water (oz per food day) ----------
export const waterFor = (date) => state.water?.[date] || 0;
export function addWater(date, oz) {
  state.water ||= {};
  const v = Math.max(0, Math.round((waterFor(date) + oz) * 10) / 10);
  if (v) state.water[date] = v; else delete state.water[date];
  save();
  return v;
}

// ---------- Fast food (meals per food day; the week runs Mon–Sun) ----------
export const fastFoodOn = (date) => state.fastFood?.[date] || 0;
export function addFastFood(date, delta) {
  state.fastFood ||= {};
  const v = Math.max(0, fastFoodOn(date) + delta);
  if (v) state.fastFood[date] = v; else delete state.fastFood[date];
  save();
  return v;
}
/** Meals in the Mon–Sun week containing `date` */
export function fastFoodWeek(date) {
  const [s, e] = periodRange('weekly', fromISODate(date));
  return Object.entries(state.fastFood || {}).reduce((t, [k, n]) => (k >= s && k <= e ? t + n : t), 0);
}
/** Take back one meal: the given day if it has one, else the latest earlier day that week */
export function removeFastFood(date) {
  const [s] = periodRange('weekly', fromISODate(date));
  const days = Object.keys(state.fastFood || {}).filter((k) => k >= s && k <= date && state.fastFood[k] > 0).sort();
  const day = days.includes(date) ? date : days[days.length - 1];
  if (day) addFastFood(day, -1);
  return !!day;
}

// ---------- Saved meals ----------
export const getMeal = (id) => state.savedMeals.find((m) => m.id === id);

export function saveMeal({ id, name, category, items }) {
  const meal = { id: id || uid(), name: name.trim(), category, items: structuredClone(items) };
  const i = state.savedMeals.findIndex((m) => m.id === meal.id);
  if (i >= 0) state.savedMeals[i] = meal; else state.savedMeals.push(meal);
  save();
  return meal;
}

export function deleteMeal(id) {
  state.savedMeals = state.savedMeals.filter((m) => m.id !== id);
  save();
}

export function mealItemsForAdding(meal) {
  return meal.items.map((it) => {
    const food = it.kind === 'food' && getFood(it.foodId);
    if (!food) return it;
    return { ...it, name: food.name, snapshot: { servingGrams: food.servingGrams, cal: food.cal, protein: food.protein } };
  });
}

// ---------- Import from the old Calorie Tracker ----------
// `data` comes from logic.validateBackup. Copies foods, entries and meals; takes the
// old calorie goal; keeps Improve's protein goal + hit rules. Replaces Improve's food data.
export function importFromCalorieTracker(data) {
  const keep = getGoals();
  state = {
    ...empty(),
    foods: structuredClone(data.foods),
    entries: structuredClone(data.entries),
    savedMeals: structuredClone(data.savedMeals),
    water: state.water || {}, // the old app didn't track water: keep Improve's
    settings: { ...keep, calGoal: data.settings.calGoal || keep.calGoal },
  };
  save();
}
