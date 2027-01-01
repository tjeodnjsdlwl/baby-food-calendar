// 떨어진 재료와 오래된 큐브를 알림용 짧은 목록으로. 앱이 저장소에 적어 두면 push/send.mjs 가 보고 새로 생긴 것만 보낸다
import { countedBases, stockOf } from './logic.js';
import { addDays, batchesOf, runOutDate } from './planner.js';

/** [열쇠, 이름, 남은 개수, 이 날짜부터 알림(비었으면 지금부터)] */
export function alertRows(data, today) {
  const rows = [];
  for (const i of [...data.ingredients.filter((x) => x.status === 'eating'), ...countedBases(data.settings)]) {
    const { owned } = stockOf(i.id, data.stockLogs, data.meals);
    const out = runOutDate(i.id, data, today);
    if (owned <= data.settings.lowStockAt) rows.push([`low_${i.id}`, i.name, Math.max(0, owned), '']);
    else if (out?.exact) rows.push([`low_${i.id}`, i.name, owned, addDays(out.date, -2)]);
    const [oldest] = batchesOf(i.id, data);
    if (oldest?.date) rows.push([`old_${i.id}_${oldest.date}`, i.name, oldest.count, addDays(oldest.date, data.settings.oldAfter)]);
  }
  return rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
/** 이미 보낸 열쇠를 빼고 보낼 글을 만든다. 채워져서 빠진 열쇠는 잊으므로 다시 떨어지면 또 알린다 */
export function pickAlerts(rows, sent, today) {
  const due = rows.filter((r) => !r[3] || r[3] <= today);
  const fresh = due.filter((r) => !sent.includes(r[0]));
  return { keys: due.map((r) => r[0]), text: alertText(fresh), now: alertText(due) };
}
function alertText(rows) {
  const low = rows.filter((r) => r[0].startsWith('low_')).map((r) => (r[2] ? `${r[1]} ${r[2]}개 남음` : `${r[1]} 다 떨어짐`));
  const old = rows.filter((r) => r[0].startsWith('old_')).map((r) => `${r[1]} ${r[2]}개`);
  return [low.length && low.join(', '), old.length && `오래된 큐브: ${old.join(', ')}`].filter(Boolean).join('\n');
}
