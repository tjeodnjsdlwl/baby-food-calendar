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

test('떨어진 것과 살 것은 섞이지 않는다', () => {
  const shopping = [{ id: 'x', name: '당근', done: false, at: 5 }, { id: 'y', name: '기저귀', done: false, at: 4 }, { id: 'z', name: '물티슈', done: true, at: 3 }, { id: 'stock_a', ingredientId: 'a', name: '당근', done: true, at: 10 }];
  const r = shopList(base({ shopping }), T);
  assert.deepEqual([names(r.low), names(r.open), names(r.bought)], [['당근'], ['기저귀', '당근'], ['물티슈']]);
});
test('떨어진 것은 재고를 더하면 빠진다', () => {
  const data = base();
  data.stockLogs.push({ id: '3', at: 11, ingredientId: 'a', change: 10 });
  assert.deepEqual(names(shopList(data, T).low), []);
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
