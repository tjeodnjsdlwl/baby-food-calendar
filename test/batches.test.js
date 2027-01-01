import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS as S } from '../js/logic.js';
import { batchesOf, buildPlan, oldStock } from '../js/planner.js';
import { lookupFood } from '../js/foods.js';

const T = '2027-01-20';
const at = (d) => Date.parse(`${d}T08:30:00+09:00`); // 한국 시간 아침. UTC 로는 전날이다
const ing = (name, extra = {}) => ({ id: name, name, status: 'eating', gramsPerCube: lookupFood(name).category === 'veg' ? 15 : 20, ...lookupFood(name), ...extra });
const view = (d) => batchesOf('당근', d).map((b) => [b.date, b.count]);
const data = (stockLogs, meals = [], extra) => ({ ingredients: [ing('당근', extra)], stockLogs, meals, settings: { ...S } });
const log = (id, d, change, more = {}) => ({ id, at: at(d), ingredientId: '당근', change, reason: 'step', ...more });

test('더한 날이 만든 날이고 오래된 것부터 쓴다', () => {
  const logs = [log('2', '2027-01-15', 5), log('1', '2027-01-01', 4)];
  assert.deepEqual(view(data(logs)), [['2027-01-01', 4], ['2027-01-15', 5]]);
  const meal = { id: 'm', date: T, slot: 'lunch', status: 'done', items: [{ ingredientId: '당근', cubes: 3 }] };
  assert.deepEqual(view(data([...logs, log('3', '2027-01-16', -2)], [meal])), [['2027-01-15', 4]]);
});
test('적어 둔 만든 날짜가 먼저다', () => {
  assert.deepEqual(view(data([log('1', '2027-01-15', 4, { madeOn: '2026-12-20' })])), [['2026-12-20', 4]]);
  assert.deepEqual(view(data([log('1', '2027-01-15', 4, { reason: 'first' }), log('2', '2027-01-15', 1)], [], { madeOn: '2026-12-25' })), [['2026-12-25', 4], ['2027-01-15', 1]]);
});
test('정한 날수가 되면 오래된 큐브로 알린다', () => {
  const d = data([log('1', '2027-01-06', 4), log('2', '2027-01-07', 9)]);
  assert.deepEqual(oldStock(d, T).map((r) => [r.count, r.days]), [[4, 14]]);
});
test('식단은 오래된 재료를 먼저 쓴다', () => {
  const names = ['소고기', '두부', '닭가슴살', '애호박', '당근', '무', '단호박', '오이', '비트', '감자'];
  for (const old of ['당근', '오이', '감자']) {
    const d = { ingredients: names.map((n) => ing(n)), meals: [], settings: { ...S }, stockLogs: names.map((n) => ({ id: n, ingredientId: n, change: 20, reason: 'step', at: at(n === old ? '2026-12-30' : '2027-01-19') })) };
    const { meals } = buildPlan({ data: d, from: T, to: T, today: T });
    assert.ok(meals.filter((m) => m.items.some((i) => i.name === old)).length >= 2, old);
  }
});
