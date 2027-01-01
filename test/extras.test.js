import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS as S, makeBackup, readBackup, stockOf, withDefaults } from '../js/logic.js';
import { addDays, buildPlan, planMark } from '../js/planner.js';
import { activeTrials, waitingIds } from '../js/watch.js';
import { cookNeeds, isCookDay, likes } from '../js/cook.js';
import { recordText } from '../js/ask.js';
import { lookupFood } from '../js/foods.js';

const T = '2027-01-09'; // 토요일
const ing = (n) => { const f = lookupFood(n); return { id: n, name: n, status: 'eating', gramsPerCube: f.category === 'veg' ? 15 : 20, ...f }; };
const setup = (stock, more = {}) => ({ ingredients: Object.keys(stock).map(ing), stockLogs: Object.entries(stock).map(([n, c]) => ({ id: n, at: 1, ingredientId: n, change: c, reason: 'step' })), meals: [], shopping: [], watch: [], settings: { ...S }, ...more });
const RICH = { 소고기: 20, 두부: 20, 닭가슴살: 20, 애호박: 30, 당근: 30, 무: 30, 단호박: 30, 브로콜리: 30, 오이: 20 };
const trial = (n, at, more) => ({ id: `trial_${n}`, kind: 'trial', ingredientId: n, name: n, at, from: '2027-01-05', ok: false, ...more });
const done = (date, items, ate) => ({ id: `${date}_lunch`, date, slot: 'lunch', status: 'done', baseGrams: 80, totalGrams: 145, items: items.map((n) => ({ ingredientId: n, name: n, category: lookupFood(n).category, cubes: 1, grams: 15 })), ...(ate && { ate }) });
const uses = (r, n) => r.meals.some((m) => m.items.some((i) => i.name === n));

test('처음 먹은 날부터 날을 센다', () => {
  const d = setup(RICH, { watch: [trial('오이', 1)], meals: [done('2027-01-08', ['오이'])] });
  const [t] = activeTrials(d, T);
  assert.deepEqual([t.start, t.day, t.over], ['2027-01-08', 2, false]);
  assert.equal(activeTrials(d, '2027-01-11')[0].over, true);
  assert.equal(activeTrials({ ...d, meals: [] }, T)[0].day, 0);
});
test('새 재료는 한 번에 1가지만 식단에 넣고, 반응이 있으면 뺀다', () => {
  const plan = (d) => buildPlan({ data: d, from: T, to: addDays(T, 4), today: T });
  const d = setup(RICH, { watch: [trial('오이', 1), trial('무', 2)] });
  assert.deepEqual(waitingIds(d), ['무']);
  assert.ok(uses(plan(d), '오이') && !uses(plan(d), '무'));
  const sick = { ...d, watch: [...d.watch, { id: 'n', kind: 'note', ingredientId: '오이', name: '오이', date: T, what: 'rash', text: '', at: 3 }] };
  assert.ok(!uses(plan(sick), '오이') && !uses(plan(sick), '무'));
  assert.notEqual(planMark(d), planMark(sick));
  assert.ok(uses(plan({ ...d, watch: [trial('오이', 1, { ok: true }), trial('무', 2)] }), '무'));
});
test('계산한 만큼 만들면 다음 7일 식단이 다 짜진다', () => {
  for (const stock of [RICH, { 소고기: 0, 두부: 1, 닭가슴살: 2, 애호박: 3, 당근: 0, 무: 5, 단호박: 0, 오이: 1, 브로콜리: 2 }, Object.fromEntries(Object.keys(RICH).map((n) => [n, 0]))]) {
    const d = setup(stock);
    const need = cookNeeds(d, T);
    const full = { ...d, stockLogs: [...d.stockLogs, ...need.rows.map((r) => ({ id: `+${r.id}`, at: 2, ingredientId: r.id, change: r.make, reason: 'step' }))] };
    const r = buildPlan({ data: full, from: need.from, to: need.to, today: T });
    assert.equal(r.stop, null, JSON.stringify(r.stop));
    assert.equal(r.meals.length, 21);
    assert.equal(cookNeeds(full, T).total, 0);
    assert.equal(cookNeeds({ ...full, meals: r.meals }, T).total, 0);
  }
  assert.ok(isCookDay(S, T) && !isCookDay(S, addDays(T, 1)) && !isCookDay({ ...S, cookDay: 'none' }, T));
});
test('잘 먹은 정도', () => {
  const d = setup(RICH, { meals: [done('2027-01-05', ['소고기', '무']), done('2027-01-06', ['소고기', '무'], 'half'), done('2027-01-07', ['소고기', '무'], 'no'), done('2027-01-08', ['소고기'])] });
  assert.deepEqual(likes(d, '2027-01').map((r) => [r.name, r.rate]), [['무', 50], ['소고기', 63]]);
});
test('AI 에게 보낼 글에 생년월일은 안 들어간다', () => {
  const d = setup(RICH, { meals: [done('2027-01-08', ['오이'], 'no')] });
  d.settings.birthDate = '2026-06-01';
  const text = recordText(d, T);
  assert.match(text, /7개월/); assert.match(text, /오이 \(거부\)/); assert.doesNotMatch(text, /2026-06/);
});
test('백업에 지켜보기 기록이 들어간다', () => {
  const d = setup({}, { watch: [{ ...trial('당근', 1), id: 'trial_a' }] });
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(d, T))).watch, d.watch);
  assert.throws(() => readBackup(JSON.stringify(makeBackup({ ...d, watch: [{ id: 'x' }] }, T))));
});
test('매끼 기본 항목을 넣고 뺀다', () => {
  const old = withDefaults({ riceGrams: 60, grainGrams: 20, trackBase: true });
  assert.deepEqual(old.bases.map((b) => [b.name, b.grams, b.count]), [['쌀죽', 60, true], ['잡곡', 20, true]]);
  assert.deepEqual(withDefaults({ bases: [] }).bases, []);
  const d = setup(RICH);
  d.settings = { ...S, minTotal: 160, maxTotal: 170, bases: [{ id: 'base-rice', name: '쌀죽', grams: 80, count: false }, { id: 'base-oat', name: '오트밀', grams: 20, count: true }] };
  d.stockLogs.push({ id: 'o', at: 1, ingredientId: 'base-oat', change: 4, reason: 'step' });
  const r = buildPlan({ data: d, from: T, to: addDays(T, 1), today: T });
  assert.equal(r.meals.length, 3);
  assert.ok(r.meals.every((m) => m.baseGrams === 100 && m.totalGrams >= 160 && m.totalGrams <= 170));
  const meals = r.meals.map((m) => ({ ...m, status: 'done' }));
  assert.equal(stockOf('base-oat', d.stockLogs, meals).owned, 1);
  assert.equal(stockOf('base-rice', [], [{ status: 'done', items: [], baseTracked: true }]).owned, -1);
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(setup({}, { settings: d.settings }), T))).settings.bases, d.settings.bases);
  assert.throws(() => readBackup(JSON.stringify(makeBackup(setup({}, { settings: { ...S, bases: [null] } }), T))));
});
