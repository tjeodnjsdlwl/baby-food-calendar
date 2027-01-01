import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookupFood } from '../js/foods.js';
import { DEFAULT_SETTINGS as S, SLOTS, stockOf } from '../js/logic.js';
import { addDays, addMonths, buildPlan, checkMeal, findPair, kindOf, lowStock, matchesTerm, monthEnd, monthStats, otherMeal, planMark, pushMeals, recommend, runOutDate, shortMeals, signature, weekday } from '../js/planner.js';

const T = '2027-01-04';
const ing = (name, extra = {}) => { const f = lookupFood(name); return { id: name, name, status: 'eating', gramsPerCube: f.category === 'veg' || f.category === 'etc' ? 15 : 20, madeOn: '', ...f, ...extra }; };
const setup = (stock, settings = {}) => ({
  ingredients: Object.keys(stock).map((n) => ing(n)),
  stockLogs: Object.entries(stock).map(([n, c]) => ({ id: n, ingredientId: n, change: c })),
  meals: [], settings: { ...S, ...settings },
});
const RICH = { 소고기: 20, 두부: 20, 닭가슴살: 20, 애호박: 30, 당근: 30, 무: 30, 단호박: 30, 브로콜리: 30, 양배추: 30, 시금치: 20, 오이: 20 };
const withPlan = (data, to, more = {}) => { const r = buildPlan({ data, from: T, to, today: T, ...more }); return { ...data, meals: [...data.meals.filter((m) => !r.removed.includes(m)), ...r.meals], r }; };

function assertRules(data, meals, { meat = true } = {}) {
  const gas = (id) => data.ingredients.find((i) => i.id === id).gasGroup;
  const days = {};
  for (const m of meals) {
    assert.ok(m.totalGrams >= data.settings.minTotal && m.totalGrams <= data.settings.maxTotal, `총량 ${m.totalGrams}`);
    assert.equal(m.totalGrams, m.baseGrams + m.items.reduce((n, i) => n + i.grams, 0));
    assert.ok(m.items.filter((i) => ['meat', 'protein'].includes(i.category)).reduce((n, i) => n + i.cubes, 0) <= 1, '단백질 2종류');
    assert.ok(m.items.filter((i) => gas(i.ingredientId)).reduce((n, i) => n + i.cubes, 0) <= 1, '가스 2개');
    assert.ok(m.items.every((i) => i.cubes <= 2));
    m.items.forEach((a, n) => m.items.slice(n + 1).forEach((b) => assert.ok(!findPair(a.name, b.name, data.settings.pairRules), `${a.name}+${b.name}`)));
    assert.ok(m.items.every((i) => data.ingredients.find((x) => x.id === i.ingredientId).status === 'eating'));
    (days[m.date] ??= []).push(m);
  }
  for (const list of Object.values(days)) {
    assert.equal(list.length, 3);
    if (meat) assert.deepEqual(list.filter((m) => m.items.some((i) => i.category === 'meat')).map((m) => m.slot), [data.settings.meatSlot]);
  }
  for (const i of data.ingredients) assert.ok(stockOf(i.id, data.stockLogs, meals).left >= 0, `${i.name} 재고 넘김`);
}

test('넉넉하면 1주일을 규칙대로 짜고 두 끼 단백질이 다르다', () => {
  const d = withPlan(setup(RICH), addDays(T, 6));
  assert.equal(d.r.stop, null);
  assert.equal(d.meals.length, 21);
  assertRules(d, d.meals);
  for (let n = 0; n < 7; n++) assert.equal(new Set(d.meals.filter((m) => m.date === addDays(T, n)).map((m) => m.items[0].name)).size, 3);
  for (const a of d.meals) for (const b of d.meals) if (a !== b && Math.abs(Number(a.date.slice(8)) - Number(b.date.slice(8))) <= 3) assert.notEqual(signature(a.items), signature(b.items));
});

const names = '소고기 돼지고기 두부 닭가슴살 닭안심 애호박 당근 무 브로콜리 양배추 콜리플라워 양파 고구마 시금치 근대 오이 단호박 감자 청경채 완두콩 치즈 멸치 비트 배추'.split(' ');
test('무작위 재고 1,000가지에서도 규칙이 깨지지 않는다', () => {
  let seed = 20270101;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  let meals = 0; let stops = 0;
  for (let n = 0; n < 1000; n++) {
    const stock = {};
    const rate = 0.2 + rnd() * 0.7;
    for (const name of names) if (rnd() < rate) stock[name] = Math.floor(rnd() * (rnd() < 0.5 ? 4 : 25));
    const d = setup(stock, { meatSlot: SLOTS[Math.floor(rnd() * 3)].id });
    for (const i of d.ingredients) {
      const r = rnd();
      if (r < 0.05) i.status = 'excluded'; else if (r < 0.1) i.status = 'wish';
      if (rnd() < 0.15) i.gramsPerCube = [10, 12, 18, 25][Math.floor(rnd() * 4)];
      if (rnd() < 0.3) i.madeOn = addDays(T, -Math.floor(rnd() * 40));
    }
    const p = withPlan(d, addDays(T, 2 + Math.floor(rnd() * 5)));
    assertRules(p, p.meals);
    meals += p.meals.length; if (p.r.stop) { stops++; assert.ok(p.r.stop.text); }
  }
  assert.ok(meals > 2000 && stops > 50, `${meals}끼, 부족 ${stops}번`);
});

test('모자라면 되는 날까지만 짜고 부족한 개수를 알려준다', () => {
  const a = withPlan(setup({ ...RICH, 소고기: 2 }), addDays(T, 6));
  assert.equal(a.meals.length, 6);
  assert.equal(a.r.stop.text, '1월 6일부터 고기 큐브 5개가 부족해요.');
  assert.ok(a.r.stop.meatOnly);
  const b = withPlan(setup({ ...RICH, 소고기: 2 }), addDays(T, 6), { allowNoMeat: true });
  assert.equal(b.meals.length, 21); assertRules(b, b.meals, { meat: false });
  const c = withPlan(setup({ 소고기: 9, 두부: 9, 닭가슴살: 9, 애호박: 6, 당근: 6, 무: 6 }), addDays(T, 6));
  assert.equal(c.meals.length, 6);
  assert.match(c.r.stop.text, /1월 6일부터 채소 큐브 45개가 부족해요/);
  const g = withPlan(setup({ 소고기: 9, 브로콜리: 50, 양배추: 50, 양파: 50 }), T);
  assert.equal(g.meals.length, 0); assert.match(g.r.stop.text, /가스 재료가 아닌/);
  const w = withPlan(setup(RICH, { minTotal: 146, maxTotal: 147 }), T);
  assert.equal(w.meals.length, 0); assert.match(w.r.stop.text, /총량/);
});
test('종류가 부족할 때만 같은 채소 2개', () => {
  const d = withPlan(setup({ 소고기: 3, 두부: 3, 닭가슴살: 3, 애호박: 20, 당근: 20 }), T);
  assertRules(d, d.meals);
  assert.ok(d.meals.every((m) => m.items.some((i) => i.cubes === 2)));
});
test('쌀죽·잡곡을 세면 그만큼만 짠다', () => {
  const d = setup(RICH, { bases: S.bases.map((b) => ({ ...b, count: true })) });
  d.stockLogs.push({ id: 'r', ingredientId: 'base-rice', change: 4 }, { id: 'g', ingredientId: 'base-grain', change: 30 });
  const p = withPlan(d, addDays(T, 1));
  assert.equal(p.meals.length, 3); assert.equal(p.r.stop.text, '1월 5일부터 쌀죽 2개가 부족해요.');
});
test('다시 짜도 고정·완료·못 먹음은 그대로', () => {
  const d = withPlan(setup(RICH), addDays(T, 3));
  const mark = (id, patch) => Object.assign(d.meals.find((m) => m.id === id), patch);
  mark(`${T}_lunch`, { status: 'done' }); mark(`${T}_dinner`, { status: 'missed' }); mark('2027-01-05_breakfast', { locked: true });
  const before = structuredClone(d.meals);
  const again = withPlan(d, addDays(T, 3));
  for (const id of [`${T}_lunch`, `${T}_dinner`, '2027-01-05_breakfast']) assert.deepEqual(again.meals.find((m) => m.id === id), before.find((m) => m.id === id));
  assert.equal(again.meals.length, 12);
  assert.equal(new Set(again.meals.map((m) => m.id)).size, 12);
});

const meatDays = (meals) => { const c = {}; for (const m of meals) if (m.status !== 'missed') { c[m.date] ??= 0; if (m.items.some((i) => i.category === 'meat')) c[m.date]++; } return c; };
const apply = (meals, changed) => [...new Map([...meals, ...changed].map((m) => [m.id, m])).values()];
test('점심만 밀어도, 하루를 밀어도 고기는 하루 1끼', () => {
  const d = withPlan(setup(RICH), addDays(T, 4));
  const combo = (list, id) => signature(list.find((m) => m.id === id).items);
  const lunch = apply(d.meals, pushMeals(d.meals, [`${T}_lunch`], T));
  assert.equal(lunch.find((m) => m.id === `${T}_lunch`).status, 'missed');
  for (let n = 1; n <= 5; n++) assert.equal(combo(lunch, `${addDays(T, n)}_lunch`), combo(d.meals, `${addDays(T, n - 1)}_lunch`));
  assert.equal(combo(lunch, '2027-01-05_dinner'), combo(d.meals, '2027-01-05_dinner'));
  const c = meatDays(lunch); delete c[T]; assert.ok(Object.values(c).every((n) => n === 1));
  const all = apply(d.meals, pushMeals(d.meals, SLOTS.map((s) => `${T}_${s.id}`), T));
  assert.equal(all.length, 18); assert.ok(Object.values(meatDays(all)).every((n) => n === 1));
  for (const i of d.ingredients) assert.deepEqual(stockOf(i.id, d.stockLogs, all), stockOf(i.id, d.stockLogs, d.meals));
});
test('월말에 밀면 다음 달 1일로, 지난 날짜는 오늘 이후 첫 미완료 날짜로', () => {
  const meal = (date, tag, status = 'planned') => ({ id: `${date}_lunch`, date, slot: 'lunch', status, items: [{ ingredientId: tag, cubes: 1, grams: 1, category: 'veg' }] });
  assert.deepEqual(pushMeals([meal('2027-01-31', 'a')], ['2027-01-31_lunch'], '2027-01-31').map((m) => [m.date, m.status]), [['2027-01-31', 'missed'], ['2027-02-01', 'planned']]);
  const r = pushMeals([meal('2027-01-01', 'a'), meal(T, 'x', 'done'), meal('2027-01-05', 'b'), meal('2027-01-07', 'c')], ['2027-01-01_lunch'], T);
  assert.deepEqual(r.map((m) => [m.date, m.status, m.items[0].ingredientId]), [['2027-01-01', 'missed', 'a'], ['2027-01-05', 'planned', 'a'], ['2027-01-06', 'planned', 'b']]);
  assert.deepEqual(pushMeals([meal(T, 'x', 'done')], [`${T}_lunch`], T), []);
});

test('직접 바꿀 때 규칙에 걸리면 이유를 알려준다', () => {
  const data = setup({ ...RICH, 고구마: 5 });
  const it = (n, cubes = 1) => { const i = data.ingredients.find((x) => x.id === n); return { ingredientId: n, name: n, category: i.category, cubes, grams: i.gramsPerCube * cubes }; };
  const check = (...items) => checkMeal({ items, data, date: T, slot: 'lunch', today: T }).problems.join('\n');
  assert.equal(check(it('소고기'), it('애호박'), it('브로콜리'), it('무')), '');
  assert.match(check(it('소고기'), it('두부'), it('무'), it('애호박')), /단백질/);
  assert.match(check(it('소고기'), it('브로콜리'), it('양배추'), it('무')), /가스/);
  assert.match(check(it('소고기'), it('고구마'), it('무'), it('애호박')), /같이 안 넣는/);
  assert.match(check(it('두부'), it('무'), it('애호박'), it('당근')), /고기 먹는 끼니가 없어요/);
  assert.match(check(it('소고기'), it('무')), /115g/);
});
test('다른 조합으로 바꾸면 지금과 다르고 규칙도 지킨다', () => {
  const d = withPlan(setup(RICH), T);
  const seen = new Set(d.meals.filter((m) => m.slot === 'lunch').map((m) => signature(m.items)));
  for (let n = 0; n < 5; n++) {
    const items = otherMeal({ data: d, date: T, slot: 'lunch', today: T, avoid: seen });
    assert.ok(!seen.has(signature(items))); seen.add(signature(items));
    assert.deepEqual(checkMeal({ items, data: d, date: T, slot: 'lunch', today: T }).problems, []);
  }
});

test('이름 맞추기', () => {
  assert.ok(matchesTerm('한우', '소고기')); assert.ok(matchesTerm('유기농시금치', '시금치')); assert.ok(matchesTerm('완두콩', '콩'));
  assert.ok(!matchesTerm('열무', '무')); assert.ok(!matchesTerm('콩나물', '콩')); assert.equal(kindOf('닭가슴살', 'protein'), '닭고기');
});
test('부족, 떨어지는 날, 다시 짜기 표시', () => {
  const d = withPlan(setup({ ...RICH, 소고기: 3 }), addDays(T, 2));
  assert.deepEqual(runOutDate('소고기', d, T), { date: '2027-01-06', exact: true });
  assert.ok(lowStock(d, T).some((r) => r.id === '소고기'));
  assert.equal(shortMeals(d).size, 0);
  const mark = planMark(d);
  d.meals[0].status = 'done'; assert.equal(planMark(d), mark);
  d.stockLogs.push({ id: 'z', ingredientId: '소고기', change: -1 });
  assert.notEqual(planMark(d), mark);
  assert.deepEqual([...shortMeals(d)], ['2027-01-06_lunch']);
});
test('추천에는 목록에 있는 재료만 나온다', () => {
  const d = setup({ 소고기: 10, 애호박: 1, 오이: 0, 감자: 0 });
  d.ingredients[2].status = 'excluded'; d.ingredients[3].status = 'wish';
  const r = recommend(d, T);
  assert.deepEqual(r.map((x) => x.name), ['애호박', '감자']);
  const text = JSON.stringify(r);
  assert.match(text, /소고기/); assert.match(text, /3~7일/);
  for (const n of [...names, '새우', '빵'].filter((x) => !['소고기', '애호박', '감자', '무'].includes(x))) assert.ok(!text.includes(n), n);
});
test('통계는 완료한 기록만, 재료를 지워도 그대로', () => {
  const d = withPlan(setup(RICH), addDays(T, 1));
  d.meals.forEach((m, n) => { m.status = n < 3 ? 'done' : n === 3 ? 'missed' : 'planned'; });
  const a = monthStats(d, '2027-01');
  assert.deepEqual([a.done, a.missed, a.rate], [3, 1, 75]);
  assert.equal(a.proteins.reduce((n, p) => n + p.count, 0), 3);
  assert.equal(a.ingredients.reduce((n, i) => n + i.cubes, 0), 12);
  assert.deepEqual(monthStats({ ...d, ingredients: [] }, '2027-01').ingredients, a.ingredients);
  assert.equal(monthStats(d, '2026-12').rate, null);
});
test('날짜 계산과 공휴일 자료', () => {
  assert.equal(addDays('2027-12-31', 1), '2028-01-01'); assert.equal(monthEnd('2028-02-10'), '2028-02-29');
  assert.equal(addMonths('2027-01', -1), '2026-12'); assert.equal(weekday('2027-01-01'), 5);
  const { days } = JSON.parse(readFileSync(new URL('../js/holidays.json', import.meta.url)));
  assert.equal(Object.keys(days).length, 24); // 보도자료: 일요일 외 24일
  assert.equal(Object.keys(days).filter((d) => weekday(d) === 6).length, 5);
  assert.equal(Object.keys(days).filter((d) => weekday(d) === 0).length, 4);
  assert.ok(Object.entries(days).filter(([, n]) => n === '대체공휴일').every(([d]) => weekday(d) % 6));
});
