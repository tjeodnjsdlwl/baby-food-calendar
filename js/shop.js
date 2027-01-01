// 살 것 목록. 직접 적은 것(shopping 기록) + 곧 떨어지는 재료(재고에서 계산)
import { normalizeName } from './foods.js';
import { lowStock } from './planner.js';

export const autoId = (ingredientId) => `stock_${ingredientId}`;
// 샀다고 누른 뒤 아직 큐브를 재고에 더하지 않았으면 산 것으로 둔다. 더한 뒤 다시 떨어지면 또 알려 준다
const stillBought = (rec, logs) => !rec.ingredientId || !logs.some((l) => l.ingredientId === rec.ingredientId && l.change > 0 && l.at > rec.at);

export function shopList(data, today) {
  const records = data.shopping ?? [];
  const bought = records.filter((r) => r.done && stillBought(r, data.stockLogs)).sort((a, b) => b.at - a.at);
  const mine = records.filter((r) => !r.done).sort((a, b) => a.at - b.at);
  const hide = new Set([...bought.filter((r) => r.ingredientId).map((r) => r.id), ...mine.map((r) => normalizeName(r.name))]);
  const auto = lowStock(data, today)
    .filter((r) => !hide.has(autoId(r.id)) && !hide.has(normalizeName(r.name)))
    .map((r) => ({ id: autoId(r.id), name: r.name, ingredientId: r.id, done: false, owned: r.owned, runOut: r.runOut }));
  return { open: [...auto, ...mine], bought };
}
