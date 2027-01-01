// 재료 이름으로 분류 · 가스 여부 · 비타민C 를 찾는 사전. 화면에서 재료를 먼저 권하는 데 쓰지 않는다.
export const CATEGORIES = [
  { id: 'meat', label: '고기' },
  { id: 'protein', label: '두부·닭' },
  { id: 'veg', label: '채소' },
  { id: 'etc', label: '기타' },
];

const table = {
  meat: '소고기 쇠고기 한우 돼지고기 소안심 한우안심 돼지안심 우둔살 홍두깨살 오리고기',
  protein: '두부 연두부 순두부 닭고기 닭가슴살 닭안심 닭다리살',
  veg: '애호박 주키니 당근 무 브로콜리 양배추 적양배추 적채 방울양배추 콜리플라워 양파 고구마 감자 단호박 시금치 근대 아욱 오이 청경채 배추 알배추 비트 파프리카 피망 케일 비타민채 다채 콩나물 숙주 가지 연근 우엉 토마토 방울토마토 아스파라거스 콜라비 버섯 새송이버섯 양송이버섯 표고버섯 팽이버섯 느타리버섯 부추 상추 옥수수',
  etc: '콩 완두콩 완두 강낭콩 검은콩 검정콩 병아리콩 렌틸콩 흰콩 서리태 치즈 멸치 사과 배 바나나 아보카도',
};
const gas = new Set('브로콜리 양배추 적양배추 적채 방울양배추 콜리플라워 양파 고구마 콩 완두콩 완두 강낭콩 검은콩 검정콩 병아리콩 렌틸콩 흰콩 서리태'.split(' '));
const vitaminC = new Set('브로콜리 양배추 적양배추 적채 방울양배추 콜리플라워 청경채 파프리카 피망 케일 비타민채 토마토 방울토마토 콜라비 감자'.split(' '));

const foods = new Map();
for (const [category, names] of Object.entries(table)) {
  for (const name of names.split(' ')) foods.set(name, { category, gasGroup: gas.has(name), vitaminC: vitaminC.has(name) });
}
const byLength = [...foods.keys()].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);

export const normalizeName = (name) => String(name ?? '').normalize('NFC').replace(/\s+/g, '').replace(/큐브$/, '');

/** 아는 재료면 { category, gasGroup, vitaminC }, 모르면 null */
export function lookupFood(name) {
  const n = normalizeName(name);
  if (foods.has(n)) return foods.get(n);
  const key = byLength.find((k) => n.endsWith(k)); // "다진 소고기", "유기농 당근"
  return key ? foods.get(key) : null;
}

/** 꿀고구마처럼 이름에만 '꿀'이 들어간 재료는 꿀이 아니다 */
export function isHoney(name) {
  const n = normalizeName(name).replace(/꿀(고구마|단호박|호박|사과|배|참외|수박|자몽|밤|감자|토마토)/g, '$1');
  return /꿀|허니/.test(n);
}

/** 받침에 맞는 조사. josa('당근', '이', '가') → '당근이' */
export function josa(word, withFinal, without) {
  const c = String(word).charCodeAt(String(word).length - 1) - 0xac00;
  return word + (c >= 0 && c < 11172 && c % 28 ? withFinal : without);
}
