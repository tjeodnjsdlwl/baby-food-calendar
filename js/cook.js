// 만들 큐브 계산과 잘 먹은 정도
import { SLOTS, countedBases, vegCounts } from './logic.js';
import { addDays, availableStock, buildPlan, dateRange, mealId, weekday } from './planner.js';
import { waitingIds } from './watch.js';

export const COOK_DAYS = [...'일월화수목금토'].map((label, i) => ({ id: String(i), label })).concat({ id: 'none', label: '안 정함' });
export const isCookDay = (settings, today) => settings.cookDay === String(weekday(today));

const memo = new WeakMap(); // 기록이 바뀌면 data 가 새로 오므로 같은 기록은 한 번만 계산한다
export function cookNeeds(data, today) {
  const hit = memo.get(data);
  if (hit?.today === today) return hit.value;
  const value = countNeeds(data, today);
  memo.set(data, { today, value });
  return value;
}
/** 내일부터 7일을 먹이려면 재료마다 몇 개를 더 만들어야 하는지 */
function countNeeds(data, today) {
  const { settings } = data;
  const from = addDays(today, 1);
  const to = addDays(today, 7);
  const wait = new Set(waitingIds(data));
  const left = availableStock(data, data.meals);
  const eating = data.ingredients.filter((i) => i.status === 'eating' && !wait.has(i.id));
  const byId = new Map(data.meals.map((m) => [m.id, m]));
  let meat = 0;
  let meals = 0;
  for (const date of dateRange(from, to)) {
    const open = SLOTS.filter((s) => !byId.has(mealId(date, s.id)));
    meals += open.length;
    if (open.some((s) => s.id === settings.meatSlot)) meat += 1;
  }
  const count = (grams) => vegCounts(settings, grams)[0]?.count;
  const none = count(0);
  const groups = { meat: eating.filter((i) => i.category === 'meat'), protein: eating.filter((i) => i.category === 'protein'), veg: eating.filter((i) => i.category !== 'meat' && i.category !== 'protein') };
  if (!groups.meat.length) meat = 0;
  const other = meals - meat;
  const protein = groups.protein.length ? other : 0;
  const veg = meat * (count(settings.meatGrams) ?? 0) + protein * (count(settings.proteinGrams) ?? none ?? 0) + (other - protein) * (none ?? 0);
  const make = new Map();
  const have = (i) => left.get(i.id) + (make.get(i.id) ?? 0);
  const add = (i, n) => make.set(i.id, (make.get(i.id) ?? 0) + n);
  const sum = (list) => list.reduce((n, i) => n + Math.max(0, have(i)), 0);
  for (const i of eating) if (left.get(i.id) < 0) add(i, -left.get(i.id)); // 짜 둔 식단에 이미 모자란 만큼
  const fill = (list, need) => {
    const gas = list.filter((i) => i.gasGroup);
    const plain = list.filter((i) => !i.gasGroup);
    const usable = () => sum(plain) + Math.min(meals, sum(gas)); // 가스 재료는 한 끼에 1개라 끼니 수까지만 쓸모 있다
    for (let guard = 0; usable() < need && guard < 999; guard++) {
      const pick = [...plain, ...(sum(gas) < meals ? gas : [])].sort((a, b) => have(a) - have(b))[0];
      if (!pick) return;
      add(pick, 1);
    }
  };
  fill(groups.meat, meat);
  fill(groups.protein, protein);
  fill(groups.veg, veg);
  // 개수는 맞아도 섞이지 않는 조합이 있어, 만든 셈 치고 실제로 짜 보며 모자란 채소를 더한다
  const fixed = data.meals.map((m) => (m.status === 'planned' ? { ...m, locked: true } : m));
  const plain = groups.veg.filter((i) => !i.gasGroup);
  let stop = null;
  for (let n = 0; meals && n < 25; n++) {
    const extra = [...make].map(([ingredientId, change]) => ({ id: `make-${ingredientId}`, at: Date.now(), ingredientId, change, reason: 'step' }));
    stop = buildPlan({ data: { ...data, meals: fixed, stockLogs: [...data.stockLogs, ...extra], settings: { ...settings, bases: settings.bases.map((b) => ({ ...b, count: false })) } }, from, to, today, allowNoMeat: !groups.meat.length }).stop;
    if (!stop || !plain.length) break;
    add([...plain].sort((a, b) => have(a) - have(b))[0], 1);
  }
  const rows = eating.filter((i) => make.get(i.id) > 0).map((i) => ({ id: i.id, name: i.name, category: i.category, make: make.get(i.id), left: Math.max(0, left.get(i.id)) }));
  for (const b of countedBases(settings)) { const n = meals - left.get(b.id); if (n > 0) rows.push({ id: b.id, name: b.name, category: 'base', make: n, left: Math.max(0, left.get(b.id)) }); }
  return { from, to, rows, stop: stop?.text ?? '', total: rows.reduce((n, r) => n + r.make, 0), missing: [!groups.meat.length && '고기', !groups.veg.length && '채소'].filter(Boolean) };
}

export const ATE = [{ id: 'all', label: '다 먹음', score: 1 }, { id: 'half', label: '반쯤', score: 0.5 }, { id: 'no', label: '거부', score: 0 }];
export const ateOf = (meal) => ATE.find((a) => a.id === (meal.ate ?? 'all')) ?? ATE[0];
/** 재료마다 잘 먹은 정도(%). 3끼 이상 먹은 재료만. 못 먹는 것부터 */
export function likes(data, month) {
  const map = new Map();
  for (const m of data.meals) if (m.status === 'done' && m.date.startsWith(month)) {
    for (const it of m.items) {
      const r = map.get(it.ingredientId) ?? { id: it.ingredientId, name: it.name, category: it.category, meals: 0, sum: 0, no: 0 };
      r.meals += 1; r.sum += ateOf(m).score; r.no += ateOf(m).id === 'no' ? 1 : 0;
      map.set(it.ingredientId, r);
    }
  }
  return [...map.values()].filter((r) => r.meals >= 3).map((r) => ({ ...r, rate: Math.round((r.sum / r.meals) * 100) })).sort((a, b) => a.rate - b.rate || b.meals - a.meals);
}
