// 화면 · 저장소와 상관없는 계산만 모은 파일. node --test 로 따로 시험한다.
import { CATEGORIES, isHoney, josa, normalizeName } from './foods.js';

export const STATUSES = [
  { id: 'eating', label: '먹는 재료', help: '식단에 쓰고 추천도 해요' },
  { id: 'wish', label: '추천받고 싶은 재료', help: '추천만 하고 식단에는 안 써요' },
  { id: 'excluded', label: '제외', help: '식단에도 추천에도 안 나와요' },
];
export const SLOTS = [
  { id: 'breakfast', label: '아침' },
  { id: 'lunch', label: '점심' },
  { id: 'dinner', label: '저녁' },
];
/* 매끼 기본으로 넣는 것. 설정의 bases 에 { id, name, grams, count } 로 두고 넣고 뺄 수 있다. count 는 냉동 큐브 개수도 센다는 뜻 */
export const isBaseId = (id) => String(id).startsWith('base-');
export const baseGramsOf = (settings) => Math.round(settings.bases.reduce((n, b) => n + b.grams, 0) * 10) / 10;
export const countedBases = (settings) => settings.bases.filter((b) => b.count);
/** 이 끼니에서 1개씩 쓰는 기본 항목. 예전 기록은 baseTracked 만 있다 */
export const usedBases = (meal) => meal.baseIds ?? (meal.baseTracked ? ['base-rice', 'base-grain'] : []);

export const DEFAULT_SETTINGS = {
  birthDate: '',
  bases: [{ id: 'base-rice', name: '쌀죽', grams: 50, count: false }, { id: 'base-grain', name: '잡곡', grams: 30, count: false }],
  meatGrams: 20, proteinGrams: 20, vegGrams: 15,
  minTotal: 140, maxTotal: 150,
  meatSlot: 'lunch', lowStockAt: 2, oldAfter: 14, watchDays: 3, cookDay: '6',
  planMark: '', // 식단을 짤 때의 재고·설정 표시. 지금과 다르면 다시 짜기를 권한다
  pairRules: [
    { a: '시금치', b: '두부', reason: '시금치의 수산이 칼슘 흡수를 방해' },
    { a: '시금치', b: '멸치', reason: '시금치의 수산이 칼슘 흡수를 방해' },
    { a: '시금치', b: '근대', reason: '둘 다 수산이 많음' },
    { a: '당근', b: '오이', reason: '비타민C 파괴' },
    { a: '소고기', b: '고구마', reason: '소화가 더딤' },
    { a: '치즈', b: '콩', reason: '칼슘 흡수 방해' },
    { a: '치즈', b: '두부', reason: '칼슘 흡수 방해' },
  ],
};
export function withDefaults(s) {
  const old = s ?? {};
  // 예전 판은 쌀죽·잡곡 두 가지가 고정이었다
  const bases = old.bases ?? DEFAULT_SETTINGS.bases.map((b, i) => ({ ...b, grams: [old.riceGrams, old.grainGrams][i] ?? b.grams, count: Boolean(old.trackBase) })).filter((b) => b.grams > 0);
  return { ...DEFAULT_SETTINGS, ...old, bases };
}

export const defaultGrams = (category, settings) =>
  ({ meat: settings.meatGrams, protein: settings.proteinGrams })[category] ?? settings.vegGrams;

/* ---------- 날짜 (YYYY-MM-DD 문자열, 한국 시간) ---------- */
const seoul = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
export function todayInSeoul(now = new Date()) {
  const p = Object.fromEntries(seoul.formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function isDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '');
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  return y > 1900 && mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}
/** 만 개월수. 생일이 없거나 미래면 null */
export function ageInMonths(birthDate, today) {
  if (!isDate(birthDate) || birthDate > today) return null;
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [y, m, d] = today.split('-').map(Number);
  return (y - by) * 12 + (m - bm) - (d < bd ? 1 : 0);
}

/* ---------- 재고: 입고·수정 기록의 합 - 완료한 끼니에서 쓴 개수 ---------- */
export function stockOf(id, stockLogs, meals) {
  const isBase = isBaseId(id);
  let owned = 0;
  let planned = 0;
  for (const log of stockLogs) if (log.ingredientId === id) owned += log.change;
  for (const meal of meals) {
    if (meal.status !== 'done' && meal.status !== 'planned') continue;
    const used = isBase
      ? (usedBases(meal).includes(id) ? 1 : 0)
      : (meal.items ?? []).reduce((n, it) => n + (it.ingredientId === id ? it.cubes : 0), 0);
    if (meal.status === 'done') owned -= used;
    else planned += used;
  }
  return { owned, planned, left: owned - planned };
}

/** 0 이상의 정수만. 아니면 null */
export function parseCount(text) {
  const t = String(text ?? '').trim();
  return /^\d{1,3}$/.test(t) ? Number(t) : null;
}

/* ---------- 재료 검사 ---------- */
export function checkIngredient(draft, { ingredients, settings, today }) {
  const name = normalizeName(draft.name);
  if (!name) return '재료 이름을 적어 주세요.';
  if (isHoney(name)) {
    const age = ageInMonths(settings.birthDate, today);
    if (age === null) return '꿀은 돌 전 아기에게 먹이면 안 돼서 등록할 수 없어요. 돌이 지났다면 설정에서 생년월일을 먼저 넣어 주세요.';
    if (age < 12) return '꿀은 돌 전 아기에게 먹이면 안 돼요. 보툴리누스균 때문에 아플 수 있어서 등록을 막았어요.';
  }
  const same = ingredients.find((i) => i.id !== draft.id && normalizeName(i.name) === name);
  if (same) return `${josa(same.name, '은', '는')} 이미 목록에 있어요.`;
  if (!CATEGORIES.some((c) => c.id === draft.category)) return '어떤 재료인지 분류를 골라 주세요.';
  if (!(draft.gramsPerCube > 0 && draft.gramsPerCube <= 200)) return '1개 무게는 1~200g 사이로 적어 주세요.';
  if (draft.madeOn && !isDate(draft.madeOn)) return '만든 날짜를 다시 확인해 주세요.';
  if (draft.madeOn && draft.madeOn > today) return '만든 날짜가 오늘보다 뒤예요.';
  return '';
}

/* ---------- 한 끼 구성: 총량 범위에 맞는 채소 개수 ---------- */
export function vegCounts(settings, proteinGrams) {
  const { vegGrams, minTotal, maxTotal } = settings;
  const start = baseGramsOf(settings) + proteinGrams;
  const found = [];
  if (!(vegGrams > 0)) return found;
  for (let n = 1; start + n * vegGrams <= maxTotal; n++) {
    if (start + n * vegGrams >= minTotal) found.push({ count: n, total: start + n * vegGrams });
  }
  return found;
}

/* ---------- 백업 ---------- */
export const BACKUP_APP = 'baby-food-calendar';
export function makeBackup(data, today) {
  const { ingredients, stockLogs, meals, shopping = [], watch = [], settings } = data;
  return { app: BACKUP_APP, version: 1, savedOn: today, data: { ingredients, stockLogs, meals, shopping, watch, settings } };
}
/** 읽은 글자를 검사해 data 를 돌려준다. 잘못된 파일이면 Error */
export function readBackup(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error('백업 파일이 아니에요.'); }
  if (file?.app !== BACKUP_APP || !file.data) throw new Error('이유식 달력 백업 파일이 아니에요.');
  if (file.version !== 1) throw new Error('더 새로운 앱에서 만든 백업이에요. 앱을 새로고침해 주세요.');
  const { ingredients, stockLogs, meals, shopping, watch, settings } = file.data;
  const okId = (x) => x && typeof x.id === 'string' && /^[\w-]{1,100}$/.test(x.id);
  const unique = (list) => new Set(list.map((x) => x.id)).size === list.length;
  const ok = [ingredients, stockLogs, meals, shopping ?? [], watch ?? []].every((l) => Array.isArray(l) && l.every(okId) && unique(l))
    && ingredients.every((i) => typeof i.name === 'string' && i.gramsPerCube > 0
      && CATEGORIES.some((c) => c.id === i.category) && STATUSES.some((s) => s.id === i.status))
    && stockLogs.every((l) => typeof l.ingredientId === 'string' && Number.isInteger(l.change) && (!l.madeOn || isDate(l.madeOn)))
    && meals.every((m) => isDate(m.date) && SLOTS.some((s) => s.id === m.slot) && Array.isArray(m.items)
      && m.items.every((it) => typeof it.ingredientId === 'string' && Number.isInteger(it.cubes)))
    && (shopping ?? []).every((x) => typeof x.name === 'string' && typeof x.done === 'boolean' && Number.isFinite(x.at))
    && (watch ?? []).every((x) => ['trial', 'note'].includes(x.kind) && typeof x.ingredientId === 'string' && typeof x.name === 'string' && Number.isFinite(x.at) && isDate(x.kind === 'note' ? x.date : x.from))
    && settings && typeof settings === 'object' && !Array.isArray(settings);
  if (!ok) throw new Error('백업 파일 내용이 깨져 있어요. 지금 기록은 그대로예요.');
  const s = {};
  const list = withDefaults(settings).bases;
  if (!Array.isArray(list) || !list.every((b) => isBaseId(b?.id) && okId(b) && typeof b.name === 'string' && b.grams >= 0) || !unique(list)) throw new Error('백업 파일의 설정이 깨져 있어요. 지금 기록은 그대로예요.');
  for (const [key, normal] of Object.entries(DEFAULT_SETTINGS)) {
    if (key === 'bases') { s.bases = list; continue; }
    const v = settings[key];
    if (v === undefined) continue;
    const good = Array.isArray(normal)
      ? Array.isArray(v) && v.every((r) => typeof r?.a === 'string' && typeof r?.b === 'string')
      : typeof v === typeof normal;
    if (!good) throw new Error('백업 파일의 설정이 깨져 있어요. 지금 기록은 그대로예요.');
    s[key] = v;
  }
  // 살 것이 생기기 전의 백업에는 shopping 이 없다
  return { ingredients, stockLogs, meals, ...(shopping && { shopping }), ...(watch && { watch }), settings: s };
}
