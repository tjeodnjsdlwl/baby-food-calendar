import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS as S } from '../js/logic.js';
import { alertRows, pickAlerts } from '../js/alerts.js';

const T = '2027-01-10';
const ing = (id) => ({ id, name: id, category: 'veg', status: 'eating', gramsPerCube: 15 });
const data = (counts, meals = []) => ({ ingredients: Object.keys(counts).map(ing), stockLogs: Object.entries(counts).map(([id, change]) => ({ id, at: 1, ingredientId: id, change, madeOn: '2027-01-09', reason: 'step' })), meals, settings: { ...S } });

test('새로 떨어진 것만 한 번 알리고, 채운 뒤 다시 떨어지면 또 알린다', () => {
  let r = pickAlerts(alertRows(data({ 당근: 9, 무: 0 }), T), [], T);
  assert.equal(r.text, '무 다 떨어짐');
  r = pickAlerts(alertRows(data({ 당근: 2, 무: 0 }), T), r.keys, T);
  assert.equal(r.text, '당근 2개 남음');
  r = pickAlerts(alertRows(data({ 당근: 2, 무: 0 }), T), r.keys, T);
  assert.equal(r.text, '');
  r = pickAlerts(alertRows(data({ 당근: 9, 무: 0 }), T), r.keys, T);
  assert.equal(pickAlerts(alertRows(data({ 당근: 1, 무: 0 }), T), r.keys, T).text, '당근 1개 남음');
});
test('앱을 안 열어도 식단대로 떨어지기 2일 전과 오래된 날에 알린다', () => {
  const meals = [0, 1, 2, 3].map((n) => ({ id: `m${n}`, date: `2027-01-1${n + 1}`, slot: 'lunch', status: 'planned', items: [{ ingredientId: '당근', name: '당근', category: 'veg', cubes: 1, grams: 15 }] }));
  const rows = alertRows(data({ 당근: 4 }, meals), T);
  assert.equal(pickAlerts(rows, [], '2027-01-11').text, '');
  assert.equal(pickAlerts(rows, [], '2027-01-12').text, '당근 4개 남음');
  assert.match(pickAlerts(rows, ['low_당근'], '2027-01-23').text, /^오래된 큐브: 당근 4개$/);
});
test('앱이 닫혀 있어도 서비스 워커가 알림을 띄운다', async () => {
  const on = {};
  const shown = [];
  const self = { addEventListener: (k, f) => { on[k] = f; }, registration: { showNotification: async (...a) => shown.push(a) }, clients: { matchAll: async () => [], openWindow: async (u) => shown.push(u) } };
  const { readFile } = await import('node:fs/promises');
  new Function('self', 'caches', 'location', await readFile(new URL('../sw.js', import.meta.url), 'utf8'))(self, {}, { origin: '' });
  const wait = [];
  on.push({ data: { json: () => ({ title: '가', body: '나' }) }, waitUntil: (p) => wait.push(p) });
  on.push({ data: null, waitUntil: (p) => wait.push(p) });
  on.notificationclick({ notification: { close() {} }, waitUntil: (p) => wait.push(p) });
  await Promise.all(wait);
  assert.deepEqual([shown[0][0], shown[0][1].body, shown[1][0], shown[2]], ['가', '나', '이유식 달력', './']);
});
