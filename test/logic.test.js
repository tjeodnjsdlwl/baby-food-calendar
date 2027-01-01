import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupFood, isHoney } from '../js/foods.js';
import { DEFAULT_SETTINGS as S, ageInMonths, checkIngredient, isDate, makeBackup, parseCount, readBackup, stockOf, todayInSeoul, vegCounts, withDefaults } from '../js/logic.js';

const meal = (status, cubes = 1, extra = {}) => ({ id: '2027-01-05_lunch', date: '2027-01-05', slot: 'lunch', status, items: [{ ingredientId: 'a', cubes, grams: 15 }], ...extra });
const logs = [{ id: '1', ingredientId: 'a', change: 10 }, { id: '2', ingredientId: 'a', change: -2 }, { id: '3', ingredientId: 'b', change: 5 }];

test('재고 = 기록의 합 - 완료한 끼니', () => {
  assert.deepEqual(stockOf('a', logs, []), { owned: 8, planned: 0, left: 8 });
  assert.deepEqual(stockOf('a', logs, [meal('planned', 2)]), { owned: 8, planned: 2, left: 6 });
  assert.deepEqual(stockOf('a', logs, [meal('done', 2)]), { owned: 6, planned: 0, left: 6 });
  assert.equal(stockOf('a', logs, [meal('missed', 2)]).owned, 8);
});
test('완료와 취소를 반복해도 재고가 정확하다', () => {
  for (let i = 0; i < 100; i++) assert.equal(stockOf('a', logs, [meal(i % 2 ? 'done' : 'planned')]).owned, i % 2 ? 7 : 8);
});
test('쌀죽·잡곡은 켜져 있을 때 만든 끼니만 센다', () => {
  const l = [{ id: '1', ingredientId: 'base-rice', change: 5 }];
  assert.equal(stockOf('base-rice', l, [meal('done'), meal('done', 1, { baseTracked: true })]).owned, 4);
});
test('한국 시간 오전 9시 전에도 날짜가 어긋나지 않는다', () => {
  assert.equal(todayInSeoul(new Date('2027-01-01T15:00:00Z')), '2027-01-02');
  assert.equal(todayInSeoul(new Date('2027-01-01T14:59:59Z')), '2027-01-01');
});
test('날짜와 개월수', () => {
  assert.ok(isDate('2028-02-29')); assert.ok(!isDate('2027-02-29')); assert.ok(!isDate('2027-13-01'));
  assert.equal(ageInMonths('2020-04-10', '2021-01-09'), 8);
  assert.equal(ageInMonths('2020-04-10', '2021-01-10'), 9);
  assert.equal(ageInMonths('2020-04-10', '2021-04-10'), 12);
  assert.equal(ageInMonths('2021-04-10', '2021-01-10'), null);
});
test('한 끼 구성은 기획서와 같다', () => {
  assert.deepEqual(vegCounts(S, 20), [{ count: 3, total: 145 }]);
  assert.deepEqual(vegCounts(S, 0), [{ count: 4, total: 140 }]);
  assert.deepEqual(vegCounts({ ...S, minTotal: 146, maxTotal: 150 }, 20), []);
  assert.deepEqual(vegCounts({ ...S, vegGrams: 0 }, 20), []);
});
test('재료 이름으로 분류와 가스 여부를 채운다', () => {
  assert.equal(lookupFood('다진 소고기').category, 'meat');
  assert.equal(lookupFood('닭가슴살 큐브').category, 'protein');
  assert.equal(lookupFood('브로콜리').gasGroup, true);
  assert.equal(lookupFood('두부').gasGroup, false);
  assert.equal(lookupFood('콩나물').gasGroup, false);
  assert.equal(lookupFood('무화과'), null);
});
test('돌 전에는 꿀을 막고 꿀고구마는 막지 않는다', () => {
  assert.ok(isHoney('아카시아 꿀')); assert.ok(!isHoney('꿀고구마'));
  const c = (birthDate, name = '꿀') => checkIngredient({ name, category: 'etc', gramsPerCube: 15 }, { ingredients: [], settings: { ...S, birthDate }, today: '2021-01-10' });
  assert.match(c('2020-04-10'), /돌 전/); assert.match(c(''), /돌 전/);
  assert.equal(c('2020-01-10'), ''); assert.equal(c('2020-04-10', '꿀고구마'), '');
});
test('재료 입력 검사', () => {
  const ctx = { ingredients: [{ id: 'x', name: '당근' }], settings: S, today: '2027-01-01' };
  const d = { name: '무', category: 'veg', gramsPerCube: 15 };
  assert.equal(checkIngredient(d, ctx), '');
  assert.match(checkIngredient({ ...d, name: '당 근' }, ctx), /이미/);
  assert.equal(checkIngredient({ ...d, id: 'x', name: '당근' }, ctx), '');
  assert.match(checkIngredient({ ...d, category: '' }, ctx), /분류/);
  assert.match(checkIngredient({ ...d, gramsPerCube: NaN }, ctx), /무게/);
  assert.match(checkIngredient({ ...d, madeOn: '2027-01-02' }, ctx), /뒤/);
});
test('개수 입력', () => {
  assert.equal(parseCount(' 12 '), 12); assert.equal(parseCount('0'), 0);
  for (const bad of ['', '-1', '1.5', '가', '1000']) assert.equal(parseCount(bad), null);
});
test('백업을 불러오면 똑같이 돌아온다', () => {
  const data = { ingredients: [{ id: 'a', name: '당근', category: 'veg', status: 'eating', gramsPerCube: 15 }], stockLogs: logs, meals: [meal('done')], shopping: [], watch: [], settings: { ...S, lowStockAt: 3 } };
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(data, '2027-01-01'))), data);
  for (const bad of ['x', '{}', 'null', JSON.stringify({ app: 'baby-food-calendar', version: 1, data: {} })]) assert.throws(() => readBackup(bad));
  const broken = makeBackup({ ...data, settings: { ...S, pairRules: [null] } }, '2027-01-01');
  assert.throws(() => readBackup(JSON.stringify(broken)));
  assert.equal(withDefaults({ lowStockAt: 5 }).lowStockAt, 5);
});
