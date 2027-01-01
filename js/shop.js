// 떨어진 것(재고에서 계산, 만들 큐브)과 살 것(직접 적은 것)은 따로 센다
import { lowStock } from './planner.js';

export function shopList(data, today) {
  const mine = (data.shopping ?? []).filter((r) => !r.ingredientId); // 예전 판이 떨어진 재료에 남긴 기록은 건너뛴다
  return {
    low: lowStock(data, today),
    open: mine.filter((r) => !r.done).sort((a, b) => a.at - b.at),
    bought: mine.filter((r) => r.done).sort((a, b) => b.at - a.at),
  };
}
