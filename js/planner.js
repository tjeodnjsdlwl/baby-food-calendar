// 식단 짜기 · 규칙 검사 · 밀기 · 소진일 · 추천 · 통계. 화면과 저장소를 모르는 순수한 계산이다.
import { isHoney, josa, normalizeName } from './foods.js';
import { SLOTS, ageInMonths, baseGramsOf, countedBases, isBaseId, stockOf, usedBases, todayInSeoul, vegCounts } from './logic.js';
import { waitingIds } from './watch.js';

/* ---------- 날짜 ---------- */
const DAY = 86400000;
const toMs = (date) => { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const pad = (n) => String(n).padStart(2, '0');
const fromMs = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const addDays = (date, n) => fromMs(toMs(date) + n * DAY);
export const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
export const weekday = (date) => new Date(toMs(date)).getUTCDay();
export const monthEnd = (date) => { const [y, m] = date.split('-').map(Number); return fromMs(Date.UTC(y, m, 0)); };
export const addMonths = (month, n) => { const [y, m] = month.split('-').map(Number); return fromMs(Date.UTC(y, m - 1 + n, 1)).slice(0, 7); };
export const dateRange = (from, to) => Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));
export const koDate = (date) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;

export const mealId = (date, slot) => `${date}_${slot}`;
const slotOrder = (slot) => SLOTS.findIndex((s) => s.id === slot);
const byTime = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : slotOrder(a.slot) - slotOrder(b.slot));
const indexBy = (list) => new Map(list.map((x) => [x.id, x]));

/* ---------- 재료 이름 맞추기 ---------- */
const BEEF = '소고기 쇠고기 한우 한우안심 소안심 우둔살 홍두깨살'.split(' ');
const BEANS = '콩 콩류 완두콩 완두 강낭콩 검은콩 검정콩 병아리콩 렌틸콩 흰콩 서리태'.split(' ');
const inGroup = (name, group) => group.some((g) => name === g || (g.length > 1 && name.endsWith(g)));
export function matchesTerm(name, term) {
  const n = normalizeName(name);
  const t = normalizeName(term);
  if (!n || !t) return false;
  if (BEEF.includes(t)) return inGroup(n, BEEF);
  if (t === '콩' || t === '콩류') return inGroup(n, BEANS);
  if (t === '닭고기' || t === '닭') return n.includes('닭');
  return n === t || (t.length > 1 && n.endsWith(t));
}
export const findPair = (a, b, rules) => rules.find((r) => (matchesTerm(a, r.a) && matchesTerm(b, r.b)) || (matchesTerm(a, r.b) && matchesTerm(b, r.a)));
/** 통계와 "두 끼 단백질을 다르게" 에 쓰는 종류 */
export function kindOf(name, category) {
  const n = normalizeName(name);
  if (category === 'meat') return inGroup(n, BEEF) ? '소고기' : n;
  if (category === 'protein') return n.includes('닭') ? '닭고기' : n.endsWith('두부') ? '두부' : n;
  return '';
}
const isProtein = (category) => category === 'meat' || category === 'protein';

/* ---------- 끼니 만들기 ---------- */
// 이름 · 무게 · 분류를 끼니에 복사해 둔다. 나중에 재료를 고치거나 지워도 기록은 그대로다
export const makeItem = (ing, cubes = 1) => ({ ingredientId: ing.id, name: ing.name, category: ing.category, cubes, grams: Math.round(ing.gramsPerCube * cubes * 10) / 10 });
export function makeMeal({ date, slot, items, settings, locked = false }) {
  const baseGrams = baseGramsOf(settings);
  return {
    id: mealId(date, slot), date, slot, items, baseGrams,
    totalGrams: Math.round((baseGrams + items.reduce((n, i) => n + i.grams, 0)) * 10) / 10,
    status: 'planned', locked, baseIds: countedBases(settings).map((b) => b.id),
  };
}
export const signature = (items) => items.map((i) => i.ingredientId).sort().join('|');
const hasMeat = (meal) => Boolean(meal?.items.some((i) => i.category === 'meat'));
const proteinOf = (meal) => meal?.items.find((i) => isProtein(i.category));

/** 조건에 맞는 채소 조합 중 점수가 가장 높은 것. 없으면 null */
function pickVeg({ vegs, protein, room, rules, score, avoid, maxSame }) {
  const list = vegs.filter((v) => !protein || !findPair(v.name, protein.name, rules))
    .map((ing) => ({ ing, score: score(ing) })).sort((a, b) => b.score - a.score);
  const clash = list.map((a) => list.map((b) => a !== b && Boolean(findPair(a.ing.name, b.ing.name, rules))));
  let best = null;
  let steps = 0;
  const chosen = [];
  (function walk(from, grams, gas, sum) {
    if (chosen.length && grams >= room.min - 1e-9) {
      const items = chosen.map(([i, n]) => makeItem(list[i].ing, n));
      const sig = signature(protein ? [...items, { ingredientId: protein.id }] : items);
      const total = sum - (avoid.soft.has(sig) ? 100 : 0);
      if (!avoid.hard.has(sig) && (!best || total > best.score)) best = { items, score: total };
    }
    for (let i = from; i < list.length; i++) {
      if (++steps > 40000) return;
      const { ing } = list[i];
      if (ing.gasGroup && gas) continue;
      if (chosen.some(([j]) => clash[i][j])) continue;
      const most = ing.gasGroup ? 1 : Math.min(maxSame, ing.avail);
      for (let n = 1; n <= most; n++) {
        const next = grams + ing.gramsPerCube * n;
        if (next > room.max + 1e-9) break;
        chosen.push([i, n]);
        walk(i + 1, next, gas || ing.gasGroup, sum + list[i].score - (n - 1) * 40);
        chosen.pop();
      }
    }
  }(0, 0, Boolean(protein?.gasGroup), 0));
  return best;
}

/** 한 끼를 만든다. want: 'meat' | 'other' */
function composeMeal({ want, avail, ingredients, settings, today, day, soft, hard = new Set() }) {
  const base = baseGramsOf(settings);
  const pool = ingredients.filter((i) => i.status === 'eating' && avail.get(i.id) > 0 && !(isHoney(i.name) && !(ageInMonths(settings.birthDate, today) >= 12)))
    .map((i) => ({ ...i, avail: avail.get(i.id) }));
  const age = (i) => (i.madeOn ? Math.min(25, Math.max(0, daysBetween(i.madeOn, today))) * 1.5 : 0);
  const usedIds = new Map();
  const usedKinds = new Set();
  for (const m of day) for (const it of m.items) {
    usedIds.set(it.ingredientId, (usedIds.get(it.ingredientId) ?? 0) + it.cubes);
    if (isProtein(it.category)) usedKinds.add(kindOf(it.name, it.category));
  }
  const vegs = pool.filter((i) => !isProtein(i.category));
  const proteins = pool.filter((i) => i.category === (want === 'meat' ? 'meat' : 'protein'));
  let best = null;
  for (const maxSame of [1, 2]) { // 같은 채소 2개는 서로 다른 채소로 안 될 때만
    for (const protein of want === 'meat' ? proteins : [...proteins, null]) {
      const start = base + (protein?.gramsPerCube ?? 0);
      const beef = protein && kindOf(protein.name, protein.category) === '소고기';
      const found = pickVeg({
        vegs, protein, maxSame, rules: settings.pairRules,
        room: { min: settings.minTotal - start, max: settings.maxTotal - start },
        avoid: { soft, hard },
        score: (v) => Math.min(30, v.avail) + age(v) + (beef && v.vitaminC ? 15 : 0) - (usedIds.get(v.id) ?? 0) * 30,
      });
      if (!found) continue;
      const bonus = protein ? 120 + Math.min(20, protein.avail) * 0.5 + age(protein) - (usedKinds.has(kindOf(protein.name, protein.category)) ? 60 : 0) : 0;
      const average = found.score / found.items.length; // 채소 개수가 많다고 유리하지 않게
      if (!best || average + bonus > best.score) best = { score: average + bonus, items: protein ? [makeItem(protein), ...found.items] : found.items };
    }
    if (best) return best.items;
  }
  return null;
}

/* ---------- 만든 날짜별 재고 ---------- */
/** 남은 큐브를 더한 기록별로. 오래된 것부터 쓴 것으로 본다. 날짜를 안 적었으면 재고에 넣은 날이 만든 날이다 */
export function batchesOf(id, data) {
  const ing = data.ingredients.find((i) => i.id === id);
  const dateOf = (l) => l.madeOn || (l.reason === 'first' && ing?.madeOn) || (l.at ? todayInSeoul(new Date(l.at)) : ing?.madeOn || '');
  const list = data.stockLogs.filter((l) => l.ingredientId === id && l.change > 0)
    .map((l) => ({ logId: l.id, at: l.at ?? 0, date: dateOf(l), count: l.change }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at));
  let used = list.reduce((n, b) => n + b.count, 0) - Math.max(0, stockOf(id, data.stockLogs, data.meals).owned);
  for (const b of list) { const n = Math.min(used, b.count); b.count -= n; used -= n; }
  return list.filter((b) => b.count > 0);
}
/** 정한 날수보다 오래된 큐브 */
export function oldStock(data, today) {
  return [...data.ingredients.filter((i) => i.status === 'eating'), ...countedBases(data.settings)].flatMap((i) => {
    const old = batchesOf(i.id, data).filter((b) => b.date && daysBetween(b.date, today) >= data.settings.oldAfter);
    return old.length ? [{ id: i.id, name: i.name, category: i.category, count: old.reduce((n, b) => n + b.count, 0), days: daysBetween(old[0].date, today) }] : [];
  }).sort((a, b) => b.days - a.days);
}
// 지켜보기 순서를 기다리는 재료는 빼고, 가장 오래된 날짜를 붙인다
const withOldest = (data) => { const wait = waitingIds(data); return data.ingredients.filter((i) => !wait.includes(i.id)).map((i) => ({ ...i, madeOn: batchesOf(i.id, data)[0]?.date ?? '' })); };

/* ---------- 식단 짜기 ---------- */
export const availableStock = (data, counted) => {
  const map = new Map();
  for (const i of [...data.ingredients, ...data.settings.bases]) map.set(i.id, stockOf(i.id, data.stockLogs, counted).left);
  return map;
};
const take = (avail, meal, sign = -1) => {
  for (const it of meal.items) avail.set(it.ingredientId, (avail.get(it.ingredientId) ?? 0) + sign * it.cubes);
  for (const id of usedBases(meal)) avail.set(id, (avail.get(id) ?? 0) + sign);
};
const baseOk = (avail, settings) => countedBases(settings).every((b) => avail.get(b.id) > 0);
const recentSignatures = (meals, date) => new Set(meals.filter((m) => m.date !== date && m.items.length && Math.abs(daysBetween(m.date, date)) <= 3).map((m) => signature(m.items)));
const ORDERS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

/**
 * from~to 기간의 식단. 완료·못 먹음·고정 끼니는 그대로 두고 나머지만 새로 짠다.
 * 재고가 모자라면 되는 날까지만 만들고 stop 에 이유를 담는다.
 */
export function buildPlan({ data, from, to, today, allowNoMeat = false }) {
  const { settings } = data;
  const ingredients = withOldest(data);
  const inRange = (m) => m.date >= from && m.date <= to;
  const removed = data.meals.filter((m) => inRange(m) && m.status === 'planned' && !m.locked);
  const kept = data.meals.filter((m) => !removed.includes(m));
  const avail = availableStock(data, kept);
  const made = [];
  const dates = dateRange(from, to);
  const needsOf = (date) => {
    const day = kept.filter((m) => m.date === date);
    const open = SLOTS.map((s) => s.id).filter((s) => !day.some((m) => m.slot === s));
    const meatSlot = open.includes(settings.meatSlot) && !day.some(hasMeat) ? settings.meatSlot : null;
    return { day: day.filter((m) => m.status !== 'missed'), open, meatSlot };
  };

  for (const [n, date] of dates.entries()) {
    const { day, open, meatSlot } = needsOf(date);
    const soft = recentSignatures([...kept, ...made], date);
    const slots = [...open].sort((a, b) => (b === meatSlot) - (a === meatSlot)); // 고기 끼니부터 정한다
    const anyMeat = ingredients.some((i) => i.category === 'meat' && i.status === 'eating' && avail.get(i.id) > 0);
    let done = null;
    for (const order of ORDERS) {
      const trial = [];
      let ok = true;
      for (const slot of order.map((i) => slots[i]).filter(Boolean)) {
        const want = slot === meatSlot && !(allowNoMeat && !anyMeat) ? 'meat' : 'other';
        const items = baseOk(avail, settings) ? composeMeal({ want, avail, ingredients, settings, today, day: [...day, ...trial], soft }) : null;
        if (!items) { ok = false; break; }
        const meal = makeMeal({ date, slot, items, settings });
        trial.push(meal);
        take(avail, meal);
      }
      if (ok) { done = trial; break; }
      trial.forEach((m) => take(avail, m, 1));
    }
    if (!done) return { meals: made, removed, stop: explainStop({ dates: dates.slice(n), needsOf, avail, ingredients, settings, allowNoMeat }) };
    made.push(...done);
  }
  return { meals: made, removed, stop: null };
}

function explainStop({ dates, needsOf, avail, ingredients, settings, allowNoMeat }) {
  const sum = (test) => ingredients.filter((i) => i.status === 'eating' && test(i.category)).reduce((n, i) => n + Math.max(0, avail.get(i.id)), 0);
  const haveMeat = sum((c) => c === 'meat');
  const fewest = (grams) => vegCounts(settings, grams)[0]?.count;
  const counts = { meat: fewest(settings.meatGrams), protein: fewest(settings.proteinGrams), none: fewest(0) };
  let meat = 0;
  let meals = 0;
  for (const date of dates) { const { open, meatSlot } = needsOf(date); meals += open.length; if (meatSlot) meat += 1; }
  const meatMeals = allowNoMeat ? Math.min(meat, haveMeat) : meat;
  const proteinMeals = Math.min(meals - meatMeals, sum((c) => c === 'protein'));
  const lacks = [];
  if (meat > haveMeat && !allowNoMeat) lacks.push(`고기 큐브 ${meat - haveMeat}개`);
  const needVeg = meatMeals * (counts.meat ?? 0) + proteinMeals * (counts.protein ?? counts.none ?? 0) + (meals - meatMeals - proteinMeals) * (counts.none ?? counts.protein ?? 0);
  const haveVeg = sum((c) => !isProtein(c));
  if (needVeg > haveVeg) lacks.push(`채소 큐브 ${needVeg - haveVeg}개`);
  for (const b of countedBases(settings)) { const have = Math.max(0, avail.get(b.id)); if (meals > have) lacks.push(`${b.name} ${meals - have}개`); }
  const date = dates[0];
  let text;
  if (lacks.length) text = `${koDate(date)}부터 ${lacks.join(', ')}가 부족해요.`;
  else if (!counts.meat && !counts.protein && !counts.none) text = `한 끼 총량 ${settings.minTotal}~${settings.maxTotal}g에 맞는 채소 개수가 없어요. 설정에서 무게를 확인해 주세요.`;
  else text = `${koDate(date)}부터는 규칙에 맞게 섞을 수 없어요. 가스 재료가 아닌 채소를 다른 종류로 더 만들어 주세요.`;
  return { date, text, meatOnly: haveMeat === 0 && meat > 0 && !allowNoMeat };
}

/** 한 끼만 다른 조합으로. avoid 에 든 조합은 빼고 찾는다 */
export function otherMeal({ data, date, slot, today, avoid }) {
  const rest = data.meals.filter((m) => m.id !== mealId(date, slot));
  const day = rest.filter((m) => m.date === date && m.status !== 'missed');
  const meat = slot === data.settings.meatSlot && !day.some(hasMeat);
  const args = { avail: availableStock(data, rest), ingredients: withOldest(data), settings: data.settings, today, day, soft: recentSignatures(rest, date), hard: avoid };
  return composeMeal({ ...args, want: meat ? 'meat' : 'other' });
}

/* ---------- 직접 바꿀 때 규칙 검사 ---------- */
export function checkMeal({ items, data, date, slot, today }) {
  const { settings } = data;
  const byId = indexBy(data.ingredients);
  const list = items.map((it) => ({ ...it, ing: byId.get(it.ingredientId) ?? it }));
  const problems = [];
  const total = baseGramsOf(settings) + list.reduce((n, i) => n + i.grams, 0);
  if (total < settings.minTotal || total > settings.maxTotal) problems.push(`한 끼가 ${Math.round(total * 10) / 10}g이에요. ${settings.minTotal}~${settings.maxTotal}g에 맞춰 주세요.`);
  const proteins = list.filter((i) => isProtein(i.category));
  if (proteins.reduce((n, i) => n + i.cubes, 0) > 1) problems.push(`단백질은 한 끼에 1개만 넣어요. (${proteins.map((i) => i.name).join(', ')})`);
  const gas = list.filter((i) => i.ing.gasGroup);
  if (gas.reduce((n, i) => n + i.cubes, 0) > 1) problems.push(`가스가 차기 쉬운 재료는 한 끼에 1개까지예요. (${gas.map((i) => i.name).join(', ')})`);
  list.forEach((a, n) => list.slice(n + 1).forEach((b) => {
    const rule = findPair(a.name, b.name, settings.pairRules);
    if (rule) problems.push(`${josa(a.name, '과', '와')} ${josa(b.name, '은', '는')} 같이 안 넣는 조합이에요.${rule.reason ? ` (${rule.reason})` : ''}`);
  }));
  for (const i of list) {
    if (!isProtein(i.category) && i.cubes > 2) problems.push(`${josa(i.name, '이', '가')} ${i.cubes}개예요. 같은 채소는 2개까지만 넣어요.`);
    if (i.ing.status && i.ing.status !== 'eating') problems.push(`${josa(i.name, '은', '는')} 지금 "먹는 재료"가 아니에요.`);
  }
  const wait = waitingIds(data);
  for (const i of list) if (wait.includes(i.ingredientId)) problems.push(`${josa(i.name, '은', '는')} 지켜보기가 끝나지 않았어요. 새 재료는 한 번에 1가지만 먹여 주세요.`);
  const rest = data.meals.filter((m) => m.id !== mealId(date, slot));
  const day = rest.filter((m) => m.date === date && m.status !== 'missed');
  const meatHere = list.some((i) => i.category === 'meat');
  if (meatHere && day.some(hasMeat)) problems.push('이날은 다른 끼니에 이미 고기가 있어요. 고기는 하루 1끼예요.');
  if (!meatHere && slot === settings.meatSlot && !day.some(hasMeat)) problems.push('이 끼니에서 고기를 빼면 이날 고기 먹는 끼니가 없어요.');
  const avail = availableStock(data, rest);
  for (const i of list) if (i.cubes > (avail.get(i.ingredientId) ?? 0)) problems.push(`${josa(i.name, '은', '는')} 쓸 수 있는 큐브가 ${Math.max(0, avail.get(i.ingredientId) ?? 0)}개뿐이에요.`);
  return { total: Math.round(total * 10) / 10, problems };
}

/* ---------- 밀기 ---------- */
/** targets 끼니를 못 먹음으로 남기고 조합을 뒤로 민다. 바뀐 끼니만 돌려준다 */
export function pushMeals(meals, targets, today) {
  const map = indexBy(meals);
  const changed = new Map();
  const put = (meal) => { map.set(meal.id, meal); changed.set(meal.id, meal); };
  for (const id of targets) {
    const meal = map.get(id);
    if (meal?.status !== 'planned') continue;
    put({ ...meal, status: 'missed', locked: false });
    let carry = meal;
    let date = meal.date >= today ? addDays(meal.date, 1) : today;
    while (carry) {
      const here = map.get(mealId(date, meal.slot));
      if (!here || here.status === 'planned') {
        put({ ...carry, id: mealId(date, meal.slot), date });
        carry = here;
      }
      date = addDays(date, 1);
    }
  }
  return [...changed.values()];
}

/* ---------- 부족 · 소진일 ---------- */
/** 재고보다 많이 잡힌 끼니 (앞 날짜부터 재고를 나눠 준다) */
export function shortMeals(data) {
  const left = new Map();
  for (const i of [...data.ingredients, ...data.settings.bases]) left.set(i.id, stockOf(i.id, data.stockLogs, data.meals).owned);
  const short = new Set();
  for (const meal of data.meals.filter((m) => m.status === 'planned').sort(byTime)) {
    take(left, meal);
    if (meal.items.some((it) => left.get(it.ingredientId) < 0) || usedBases(meal).some((id) => data.settings.bases.some((b) => b.id === id) && left.get(id) < 0)) short.add(meal.id);
  }
  return short;
}
/** 떨어지는 날 { date, exact }. 식단 안에서 다 쓰면 정확한 날, 아니면 쓰는 속도로 어림한 날 */
export function runOutDate(id, data, today) {
  const { owned, planned, left } = stockOf(id, data.stockLogs, data.meals);
  if (owned <= 0) return null;
  const isBase = isBaseId(id);
  const used = (m) => (isBase ? (usedBases(m).includes(id) ? 1 : 0) : m.items.reduce((n, it) => n + (it.ingredientId === id ? it.cubes : 0), 0));
  const plan = data.meals.filter((m) => m.status === 'planned').sort(byTime);
  let rest = owned;
  for (const m of plan) { rest -= used(m); if (used(m) && rest <= 0) return { date: m.date < today ? today : m.date, exact: true }; }
  const since = addDays(today, -13);
  const past = data.meals.filter((m) => m.status === 'done' && m.date >= since);
  const last = plan.at(-1)?.date ?? today;
  const first = [...past, ...plan].sort(byTime)[0]?.date ?? today;
  const amount = planned + past.reduce((n, m) => n + used(m), 0);
  if (!amount) return null;
  const perDay = amount / (daysBetween(first, last) + 1);
  return { date: addDays(last < today ? today : last, Math.max(1, Math.ceil(left / perDay))), exact: false };
}
export function lowStock(data, today) {
  const rows = data.ingredients.filter((i) => i.status === 'eating');
  rows.push(...countedBases(data.settings));
  return rows.map((i) => ({ id: i.id, name: i.name, category: i.category ?? 'base', owned: stockOf(i.id, data.stockLogs, data.meals).owned, runOut: runOutDate(i.id, data, today) }))
    .filter((r) => r.owned <= data.settings.lowStockAt || (r.runOut?.exact && daysBetween(today, r.runOut.date) <= 2))
    .sort((a, b) => a.owned - b.owned);
}

/** 식단에 영향을 주는 재고·설정을 짧은 글자로. 달라지면 다시 짜기를 권한다 */
export function planMark(data) {
  const { ingredients, stockLogs, settings: s } = data;
  const wait = waitingIds(data);
  const text = JSON.stringify([
    ingredients.filter((i) => i.status === 'eating').map((i) => [i.id, i.name, i.category, i.gramsPerCube, i.gasGroup, stockLogs.reduce((n, l) => n + (l.ingredientId === i.id ? l.change : 0), 0)]).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    s.bases.map((b) => [b.id, b.grams, b.count]), s.minTotal, s.maxTotal, s.meatSlot, s.pairRules.map((r) => [r.a, r.b]),
    ...(wait.length ? [wait.sort()] : []),
  ]);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/* ---------- 추천: 목록에 있는 "먹는 재료"와 "추천받고 싶은 재료"만 ---------- */
export function recommend(data, today) {
  const { ingredients, settings } = data;
  const eating = ingredients.filter((i) => i.status === 'eating');
  const friend = (x) => {
    const fits = eating.filter((i) => i.id !== x.id && isProtein(i.category) !== isProtein(x.category) && !findPair(i.name, x.name, settings.pairRules) && !(i.gasGroup && x.gasGroup));
    return fits.sort((a, b) => ((b.category === 'meat') && x.vitaminC) - ((a.category === 'meat') && x.vitaminC) || (b.vitaminC && x.category === 'meat') - (a.vitaminC && x.category === 'meat'))[0];
  };
  const low = new Map(lowStock(data, today).map((r) => [r.id, r]));
  const out = [];
  for (const i of eating.filter((x) => low.has(x.id))) {
    const f = friend(i);
    const state = low.get(i.id).owned > 0 ? '곧 떨어져요' : '다 떨어졌어요';
    out.push({ id: i.id, name: i.name, text: `${state}. ${f ? `${josa(f.name, '과', '와')} 같이 먹기 좋으니 ` : ''}다음에 만들어두면 어떨까요?` });
  }
  for (const i of ingredients.filter((x) => x.status === 'wish')) {
    const f = friend(i);
    out.push({ id: i.id, name: i.name, first: true, text: `${f ? `이미 먹는 ${josa(f.name, '과', '와')} 같이 먹여 볼 수 있어요. ` : ''}처음 먹일 때는 새 재료를 한 번에 1가지만 넣고 3~7일 지켜봐 주세요.` });
  }
  return out;
}

/* ---------- 월별 통계: 완료한 기록만 ---------- */
export function monthStats(data, month) {
  const meals = data.meals.filter((m) => m.date.startsWith(month));
  const done = meals.filter((m) => m.status === 'done');
  const missed = meals.filter((m) => m.status === 'missed').length;
  const used = new Map();
  const proteins = new Map();
  for (const m of done) {
    const p = proteinOf(m);
    const kind = p ? kindOf(p.name, p.category) : '채소만';
    proteins.set(kind, (proteins.get(kind) ?? 0) + 1);
    for (const it of m.items) {
      const row = used.get(it.ingredientId) ?? { id: it.ingredientId, name: it.name, category: it.category, cubes: 0, grams: 0 };
      row.cubes += it.cubes;
      row.grams = Math.round((row.grams + it.grams) * 10) / 10;
      used.set(it.ingredientId, row);
    }
  }
  return {
    done: done.length, missed,
    rate: done.length + missed ? Math.round((done.length / (done.length + missed)) * 100) : null,
    ingredients: [...used.values()].sort((a, b) => b.cubes - a.cubes || b.grams - a.grams),
    proteins: [...new Set(['소고기', '두부', '닭고기', '채소만', ...proteins.keys()])].map((name) => ({ name, count: proteins.get(name) ?? 0 })),
    unused: data.ingredients.filter((i) => i.status === 'eating' && !used.has(i.id)).map((i) => i.name),
  };
}
