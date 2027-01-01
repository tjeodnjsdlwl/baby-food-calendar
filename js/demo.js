// 저장소를 연결하기 전에 화면을 눌러 볼 수 있는 예시 기록. 기획서의 예시 재료만 쓴다.
import { lookupFood } from './foods.js';
import { withDefaults } from './logic.js';
import { addDays, buildPlan, planMark } from './planner.js';

export function demoData(today) {
  const stock = { 소고기: 8, 두부: 7, 닭가슴살: 8, 애호박: 14, 당근: 14, 무: 15, 브로콜리: 9, 양배추: 9, 단호박: 12 };
  const from = addDays(today, -3);
  const data = {
    ingredients: Object.keys(stock).map((name, i) => ({
      id: `demo-${i}`, name, ...lookupFood(name), status: 'eating', madeOn: addDays(today, -4 - i * 2),
      gramsPerCube: lookupFood(name).category === 'veg' ? 15 : 20,
    })),
    stockLogs: Object.values(stock).map((change, i) => ({ id: `demo-log-${i}`, at: 0, ingredientId: `demo-${i}`, change, reason: 'first' })),
    meals: [], shopping: [{ id: 'demo-shop', name: '오트밀', done: false, at: 0 }], watch: [], push: [], settings: withDefaults(),
  };
  data.meals = buildPlan({ data, from, to: addDays(today, 3), today }).meals
    .map((m) => (m.date < today ? { ...m, status: 'done' } : m));
  data.settings.planMark = planMark(data);
  return data;
}
