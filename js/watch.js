// 새 재료 지켜보기와 반응 기록. watch 목록에 trial(지켜보기) 과 note(반응) 를 따로 적어 두 기기가 동시에 적어도 지워지지 않는다
import { daysBetween } from './planner.js';

export const trialId = (ingredientId) => `trial_${ingredientId}`;
export const REACTIONS = [
  { id: 'good', label: '괜찮음' }, { id: 'rash', label: '발진' }, { id: 'vomit', label: '구토' },
  { id: 'loose', label: '설사' }, { id: 'other', label: '그 밖' },
];
export const isBad = (note) => note.what !== 'good';
export const notesOf = (data, ingredientId) => (data.watch ?? [])
  .filter((w) => w.kind === 'note' && (!ingredientId || w.ingredientId === ingredientId))
  .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at));

/** 지켜보는 중인 재료. 처음 먹은 날은 직접 적은 날, 없으면 완료한 첫 끼니 날이다 */
export function activeTrials(data, today) {
  return (data.watch ?? []).filter((w) => w.kind === 'trial' && !w.ok).flatMap((w) => {
    const ing = data.ingredients.find((i) => i.id === w.ingredientId && i.status === 'eating');
    if (!ing) return [];
    const start = w.start || data.meals.filter((m) => m.status === 'done' && m.date >= w.from && m.items.some((it) => it.ingredientId === ing.id)).map((m) => m.date).sort()[0] || '';
    const day = start && today ? Math.max(1, daysBetween(start, today) + 1) : 0;
    return [{ id: w.id, ingredientId: ing.id, name: ing.name, category: ing.category, start, at: w.at, day, over: day > data.settings.watchDays, bad: notesOf(data, ing.id).some((n) => isBad(n) && n.date >= (start || w.from)) }];
  }).sort((a, b) => (a.start || '9') < (b.start || '9') ? -1 : (a.start || '9') > (b.start || '9') ? 1 : a.at - b.at);
}
/** 자동 식단에서 뺄 재료: 반응이 있었던 것, 그리고 먼저 지켜보는 재료가 끝나기를 기다리는 것 */
export const waitingIds = (data) => activeTrials(data).filter((t, n) => n > 0 || t.bad).map((t) => t.ingredientId);
