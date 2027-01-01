import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS as S, makeBackup, readBackup } from '../js/logic.js';
import { shopList } from '../js/shop.js';

const T = '2027-01-04';
const ing = (id, name, status = 'eating') => ({ id, name, category: 'veg', gramsPerCube: 15, status });
const base = (more = {}) => ({
  ingredients: [ing('a', '당근'), ing('b', '무'), ing('c', '오이', 'excluded')],
  stockLogs: [{ id: '1', at: 1, ingredientId: 'a', change: 1 }, { id: '2', at: 1, ingredientId: 'b', change: 9 }],
  meals: [], shopping: [], settings: { ...S }, ...more,
});
const names = (list) => list.map((r) => r.name);

test('적게 남은 재료는 저절로 들어오고 제외한 재료는 안 들어온다', () => {
  assert.deepEqual(names(shopList(base(), T).open), ['당근']);
});
test('직접 적은 것과 이름이 같으면 한 번만 보인다', () => {
  const shopping = [{ id: 'x', name: '당근', done: false, at: 5 }, { id: 'y', name: '기저귀', done: false, at: 4 }];
  assert.deepEqual(names(shopList(base({ shopping }), T).open), ['기저귀', '당근']);
});
test('샀다고 누르면 빠지고, 재고를 더한 뒤 다시 떨어지면 또 알린다', () => {
  const data = base({ shopping: [{ id: 'stock_a', ingredientId: 'a', name: '당근', done: true, at: 10 }] });
  assert.deepEqual(names(shopList(data, T).open), []);
  assert.deepEqual(names(shopList(data, T).bought), ['당근']);
  data.stockLogs.push({ id: '3', at: 11, ingredientId: 'a', change: 10 });
  assert.deepEqual(names(shopList(data, T).open), []);
  data.stockLogs.push({ id: '4', at: 12, ingredientId: 'a', change: -10 });
  assert.deepEqual(names(shopList(data, T).open), ['당근']);
  assert.deepEqual(names(shopList(data, T).bought), []);
});
test('백업에 살 것이 들어가고, 예전 백업도 열린다', () => {
  const data = base({ shopping: [{ id: 'y', name: '기저귀', done: false, at: 4 }] });
  const file = makeBackup(data, T);
  assert.deepEqual(readBackup(JSON.stringify(file)).shopping, data.shopping);
  delete file.data.shopping;
  assert.equal(readBackup(JSON.stringify(file)).shopping, undefined);
  file.data.shopping = [{ id: 'y' }];
  assert.throws(() => readBackup(JSON.stringify(file)));
});
