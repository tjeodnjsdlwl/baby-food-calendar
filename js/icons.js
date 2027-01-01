// 재료 이름 앞에 붙는 작은 그림 (24칸 SVG)
import { normalizeName } from './foods.js';

const G = '#5f9a3c';
const D = '#3c7434';
const p = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const line = (d, color, w = 1.5) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const o = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const e = (x, y, rx, ry, fill, turn = 0) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" transform="rotate(${turn} ${x} ${y})"/>`;
const bowl = (food, dish) => e(12, 11.5, 9, 4.5, food) + p('M2 11.5h20c0 5-3.5 9-7 9.500H9c-3.500-.5-7-4.500-7-9.500Z', dish);
const root = (body, mark) => p('M13 8C10 3 8 3 7 4c2 1 3 3 4 5Zm0 0c-1-5 1-6 2-6 0 2 1 4 0 6Zm0 0c2-4 5-4 6-3-2 1-3 3-5 4Z', D) + p('M8 9c3-3 9-1 8 4-1 4-6 8-10 9-1-4-1-10 2-13Z', body) + mark;
const ball = (fill, mark = '') => o(12, 13, 8.5, fill) + mark;
const leafy = (leaf, stem) => p('M12 20C5 18 3 11 6 5c4 1 6 6 6 15Z', leaf) + p('M12 20c7-2 9-9 6-15-4 1-6 6-6 15Z', leaf) + p('M12 20C7 14 8 6 12 2c4 4 5 12 0 18Z', G) + line('M12 8v14', stem, 2);
const meat = (body, fat) => p('M4 10c1-6 9-8 14-5 5 3 4 9 0 10-3 1-4 1-6 4-3 3-9 0-8-9Z', fat) + p('M6 10.500c1-4 7-6 11-3.500 3 2 2 5-.5 6-3 1-4 1.500-6 4-2 2-5-1-4.500-6.500Z', body) + o(10, 10.500, 1.800, '#fff4ea');
const drumstick = (body) => line('M8 16l-4 4', '#f3e6d2', 3.500) + o(3.800, 18.500, 1.700, '#f3e6d2') + o(5.500, 20.200, 1.700, '#f3e6d2') + p('M7 17c-2-4 0-11 6-13 5-2 9 2 8 6-2 6-9 9-14 7Z', body) + line('M12 7c2-1 4-1 5 0', '#fff', 1.300);
const floret = (head, stem) => p('M9.500 13h5l1 8h-7Z', stem) + o(7, 11, 4.500, head) + o(17, 11, 4.500, head) + o(12, 7.500, 5.500, head) + o(12, 12, 3.500, head);
const long = (body, mark = '') => `<g transform="rotate(-40 12 12)">${p('M20 10h3v4h-3Z', D)}<rect x="1" y="7.500" width="20" height="9" rx="4.500" fill="${body}"/>${mark}</g>`;
const cabbage = (a, b) => ball(a) + line('M12 21V10M12 16l-5-4M12 16l5-4M12 11L9 7M12 11l3-4', b);
const beans = (fill) => e(8, 9, 5.500, 4, fill, -25) + e(16, 12, 5.500, 4, fill, 30) + e(9, 17, 5.500, 4, fill, 10) + line('M6 8.500l2-1M15 10l2 1M7 16h2', '#ffffff99', 1.200);
const fruitTop = line('M12 7V3', '#7a5433', 1.600) + p('M12.500 5c1-3 4-3 5-2.500-.5 2-2.500 3.500-5 2.500Z', G);
const fruit = (fill) => p('M12 7c3-2 9-1 9 5 0 5-4 9-6 9-1 0-2-.5-3-.5s-2 .5-3 .5c-2 0-6-4-6-9 0-6 6-7 9-5Z', fill) + fruitTop;

const ICONS = {
  rice: line('M9 5c-1-1 1-2 0-3M14 5c-1-1 1-2 0-3', '#9fb0b8', 1.300) + bowl('#fffdf5', '#5b86a8') + line('M7.500 10.500h3M13 11.500h3', '#ddd5bd', 1.200),
  grain: bowl('#d3a765', '#8a5a3a') + o(7, 11, 1.100, '#8b5e34') + o(10.500, 9.500, 1.100, '#f2dcae') + o(13.500, 11, 1.100, '#6f4a2b') + o(17, 10.500, 1.100, '#f2dcae') + o(10, 12.500, 1, '#8b5e34'),
  beef: meat('#c4473a', '#f4d3c4'),
  pork: meat('#e88f92', '#fbe3dc'),
  chicken: drumstick('#d98a3a'),
  duck: drumstick('#a8603a'),
  tofu: p('M3 9l9-4 9 4-9 4Z', '#fffaf0') + p('M3 9l9 4v8l-9-4Z', '#efe3c8') + p('M21 9l-9 4v8l9-4Z', '#dfcfae'),
  egg: p('M12 2c4 0 8 7 8 12a8 8 0 0 1-16 0C4 9 8 2 12 2Z', '#f6e3c5') + o(12, 14, 4, '#f2b632'),
  fish: p('M2 12c4-7 12-7 16-1l4-4v10l-4-4c-4 6-12 6-16-1Z', '#7fa3b8') + o(7, 11, 1.200, '#1c2f27') + line('M11 9c1 2 1 4 0 6', '#dbe8ee'),
  shrimp: line('M18 6c-8-3-14 2-13 8 1 5 7 6 9 3', '#ee8a66', 5) + line('M8 8l2 3M6 13l4-1M11 6l1 4', '#fbd3c2', 1.200) + o(17, 5.500, 1, '#1c2f27'),
  cheese: p('M2 12L17 4c3 1 5 4 5 8Z', '#f7d672') + p('M2 12h20v8H2Z', '#efb935') + o(8, 16, 1.800, '#d99a1e') + o(16, 15.500, 1.500, '#d99a1e'),
  zucchini: long('#9cc765', line('M5 10.500h11M6 13.500h9', '#c9e29f', 1.200)),
  cucumber: long('#3f8a3f', o(6, 10.500, .8, '#a9d69a') + o(10, 13, .8, '#a9d69a') + o(14, 10.500, .8, '#a9d69a') + o(17, 13, .8, '#a9d69a')),
  eggplant: long('#5f3a78', line('M5 10.500c3-1 7-1 9-1', '#a98bc0', 1.300)),
  burdock: long('#9a7350', line('M4 11h5M11 13h6', '#6f4f34', 1.100)),
  carrot: root('#ef8a2e', line('M8 13l3 1M7 17l2 .5M12 10l2 1', '#c8661a', 1.300)),
  radish: root('#fffef8', line('M9 10c-2 3-2 7-2 10 3-1 7-4 8-7 1-5-4-6-6-3Z', '#c9d6c2', 1.200) + p('M9 9.500c3-2 7-1 6.500 2.500-2 0-5-1-6.500-2.500Z', '#a8cf83')),
  kohlrabi: line('M8 8L6 3M12 7V2M16 8l2-5', D, 2) + ball('#b7d78c', line('M7 12c1-2 3-3 4-3', '#e6f3d0')),
  beet: line('M10 8L8 2M12 8V2M14 8l3-5', D, 2) + p('M12 6c6 0 9 4 8 8s-6 5-8 9c-2-4-7-5-8-9s2-8 8-8Z', '#9c2c55') + line('M7 13c1-2 2-3 4-3', '#d57a9b'),
  broccoli: floret('#4d8f3a', '#a5cc78'),
  cauliflower: p('M3 14c0 5 5 8 9 8s9-3 9-8Z', G) + floret('#fbf5e3', '#dbe5b9') + line('M8 9c1-1 2-1 3 0M13 11c1-1 2-1 3 0', '#d9cfae', 1.200),
  cabbage: cabbage('#a9d17a', '#eaf6d6'),
  redcabbage: cabbage('#8a4a86', '#dbb6d8'),
  napa: p('M12 2c7 0 8 7 6 13-1 4-3 7-6 7s-5-3-6-7C4 9 5 2 12 2Z', '#8dc05c') + p('M12 8c3 0 3 5 3 8s-1 6-3 6-3-3-3-6 0-8 3-8Z', '#fbf9e6') + line('M12 11v9', '#d6e3b0'),
  leafy: leafy('#3f8a3f', '#cfe6ad'),
  chives: line('M7 21C7 14 6 8 4 3M10 21c0-8 0-13-1-19M14 21c0-8 0-13 1-19M17 21c0-7 1-13 3-18', G, 2) + line('M6 16h12', '#e6c766', 2),
  sprout: line('M7 21c0-6 4-7 3-13M13 21c0-5 4-7 4-12', '#e9e2c0', 2.500) + e(9, 6, 3.500, 2.500, '#e8c23c', -30) + e(17, 7, 3.500, 2.500, '#e8c23c', 30),
  onion: p('M12 2c0 4 9 5 9 12 0 5-4 7-9 7s-9-2-9-7c0-7 9-8 9-12Z', '#d99a4a') + line('M12 6c-4 4-5 9-3 14M12 6c4 4 5 9 3 14', '#f3cf98', 1.300),
  sweetpotato: e(12, 12, 10.500, 5.500, '#a8446a', -30) + line('M7 13l2-1M12 9l2-1M14 14l2-1', '#d98aa5', 1.300),
  potato: e(12, 12.500, 9.500, 7.500, '#d2a566', -15) + o(8, 11, .9, '#99703b') + o(13, 9, .9, '#99703b') + o(15, 15, .9, '#99703b') + o(10, 16, .9, '#99703b'),
  pumpkin: p('M10.500 6c0-2 0-3 1-4h2v4Z', '#8a6a3a') + e(6.500, 13.500, 4.500, 7, '#2f6b3a') + e(17.500, 13.500, 4.500, 7, '#2f6b3a') + e(12, 13.500, 5, 7.800, '#3f8047') + line('M12 8v11', '#8fc07f', 1.200),
  paprika: line('M12 7V3h2', D, 2) + p('M12 7c3-2 9-1 8 5-1 5-3 9-5 9-1 0-2-1-3-1s-2 1-3 1c-2 0-4-4-5-9-1-6 5-7 8-5Z', '#e0492f') + line('M7 11c0-1 1-2 2-2', '#ffc2b2'),
  pepper: line('M12 7V3h2', D, 2) + p('M12 7c3-2 9-1 8 5-1 5-3 9-5 9-1 0-2-1-3-1s-2 1-3 1c-2 0-4-4-5-9-1-6 5-7 8-5Z', G) + line('M7 11c0-1 1-2 2-2', '#cfe8b6'),
  lotus: o(12, 12, 9.500, '#ead9bd') + [[12, 6.500], [17, 10], [15, 15.800], [9, 15.800], [7, 10]].map(([x, y]) => o(x, y, 1.900, '#9c7d55')).join('') + o(12, 11.700, 1.300, '#9c7d55'),
  tomato: ball('#df3f33', p('M12 8l-5-2 4-.5L12 2l1 3.500 4 .5Z', D) + line('M6.500 12c.5-1 1-2 2-2.500', '#ffb3a8')),
  asparagus: line('M8 22V8M15 22V8', '#7db352', 4) + p('M8 1c3 3 3 6 2 8H6C5 7 5 4 8 1ZM15 1c3 3 3 6 2 8h-4c-1-2-1-5 2-8Z', D) + line('M7 14l2-1M14 14l2-1M7 18l2-1M14 18l2-1', '#d3e8b4', 1.100),
  mushroom: p('M9 12h6l1 8c0 2-8 2-8 0Z', '#f4e8d3') + p('M2 13C2 6 7 3 12 3s10 3 10 10c-4 1-16 1-20 0Z', '#a8764a') + o(8, 8, 1.400, '#dcb88e') + o(14, 7, 1.600, '#dcb88e'),
  corn: p('M12 2c5 3 5 13 0 18C7 15 7 5 12 2Z', '#f2c230') + line('M9.500 7h5M9 10h6M9 13h6M12 4v14', '#cf9a17', 1) + p('M12 22C5 21 4 14 5 10c4 2 6 6 7 12Zm0 0c7-1 8-8 7-12-4 2-6 6-7 12Z', G),
  peas: p('M2 8c5 10 14 12 20 8-3 7-17 7-20-8Z', D) + p('M2 8c6 0 15 2 20 8-7 3-16 1-20-8Z', '#86bd55') + o(8, 11.500, 2.200, '#c2e48f') + o(12.500, 13.500, 2.200, '#c2e48f') + o(17, 15, 1.900, '#c2e48f'),
  beans: beans('#c99a5b'),
  blackbeans: beans('#3a3540'),
  redbeans: beans('#9b3d35'),
  apple: fruit('#d8392f') + line('M6.500 12c0-1.500 1-2.500 2-2.800', '#ffb9b0'),
  pear: p('M12 5c3 0 4 2 4 5 1 2 4 3 4 7 0 3-4 5-8 5s-8-2-8-5c0-4 3-5 4-7 0-3 1-5 4-5Z', '#dcb85a') + fruitTop + o(9, 16, .7, '#a98432') + o(14, 14, .7, '#a98432') + o(14, 18, .7, '#a98432'),
  banana: p('M5 3l3-1c0 9 5 13 14 13 0 3-3 6-8 6C7 21 3 13 5 3Z', '#f3cb3e') + line('M7 6c0 8 5 12 12 12', '#cf9f1c', 1.200) + p('M5 3l3-1v2.500H5Z', '#7a5433'),
  avocado: p('M12 1.500c4 0 5 4 6 7s3 4 3 7c0 4-4 7-9 7s-9-3-9-7c0-3 2-4 3-7s2-7 6-7Z', '#3f6b35') + p('M12 4c2.500 0 3.500 3 4.300 5.500S19 13 19 15.500c0 3-3 5-7 5s-7-2-7-5C5 13 7 12 7.700 9.500S9.500 4 12 4Z', '#dfe79a') + o(12, 15, 3.600, '#8a5a34') + o(11, 14, .9, '#c89a6d'),
  strawberry: p('M12 22C6 19 3 13 4 9c2-3 14-3 16 0 1 4-2 10-8 13Z', '#dd3a45') + p('M12 9L6 6l4-.5L12 2l2 3.500 4 .5Z', G) + o(9, 12, .7, '#ffd9a0') + o(15, 12, .7, '#ffd9a0') + o(12, 15, .7, '#ffd9a0') + o(10, 17.500, .7, '#ffd9a0') + o(14, 17.500, .7, '#ffd9a0'),
  blueberry: o(8, 9, 5.500, '#4a62a8') + o(16.500, 11, 5, '#5b76c0') + o(11, 17, 5, '#3f5596') + o(8, 8, 1.600, '#26366b') + o(16.500, 10, 1.500, '#26366b') + o(11, 16, 1.500, '#26366b'),
  citrus: ball('#f19a2b', p('M12 5c1-3 4-3 6-2-1 2-3 3-6 2Z', G) + o(8, 12, .7, '#c9741a') + o(13, 15, .7, '#c9741a') + o(15, 11, .7, '#c9741a')),
  peach: ball('#f5a58e', line('M12 5c-2 5-2 9 1 14', '#dd7a66') + p('M12 5c1-3 5-3 7-1-2 2-4 3-7 1Z', G)),
  veg: leafy('#3f8a3f', '#cfe6ad'),
  etc: bowl('#b9b6dd', '#7a78b8'),
};

// 이름 → 그림. 한 글자 이름(무 · 배 · 콩 …)은 꼭 같을 때만, 나머지는 끝이 같으면 찾는다 ("다진 소고기")
const NAMES = {
  rice: '쌀죽 쌀 쌀미음 미음 찹쌀 백미 쌀밥 진밥 흰죽 쌀가루', grain: '잡곡 잡곡죽 오트밀 귀리 보리 현미 퀴노아 수수 차조 기장 흑미 메밀',
  beef: '소고기 쇠고기 한우 소안심 한우안심 우둔살 홍두깨살 안심', pork: '돼지고기 돼지안심', duck: '오리고기',
  chicken: '닭고기 닭가슴살 닭안심 닭다리살 닭', tofu: '두부', egg: '달걀 계란 노른자 흰자', fish: '멸치 생선 대구 대구살 연어 가자미 조기 갈치 광어 흰살생선 명태 동태 참치', shrimp: '새우 새우살', cheese: '치즈',
  zucchini: '애호박 주키니', cucumber: '오이', eggplant: '가지', burdock: '우엉', carrot: '당근', radish: '무 무우', kohlrabi: '콜라비', beet: '비트',
  broccoli: '브로콜리', cauliflower: '콜리플라워', cabbage: '양배추', redcabbage: '적양배추 적채', napa: '배추 알배추',
  leafy: '시금치 근대 아욱 청경채 케일 비타민채 다채 상추 깻잎 미역', chives: '부추 대파 쪽파', sprout: '콩나물 숙주 숙주나물', onion: '양파', sweetpotato: '고구마', potato: '감자', pumpkin: '단호박 호박', paprika: '파프리카', pepper: '피망',
  lotus: '연근', tomato: '토마토', asparagus: '아스파라거스', mushroom: '버섯', corn: '옥수수', peas: '완두콩 완두', beans: '콩 병아리콩 렌틸콩 흰콩', blackbeans: '검은콩 검정콩 서리태', redbeans: '강낭콩 팥',
  apple: '사과', pear: '배', banana: '바나나', avocado: '아보카도', strawberry: '딸기', blueberry: '블루베리', citrus: '귤 오렌지 감귤', peach: '복숭아',
};
const byName = new Map(Object.entries(NAMES).flatMap(([id, names]) => names.split(' ').map((n) => [n, id])));
const byLength = [...byName.keys()].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
const byCategory = { meat: 'beef', protein: 'tofu', veg: 'veg', etc: 'etc', base: 'rice' };

export function iconId(name, category) {
  const n = normalizeName(name);
  return byName.get(n) ?? byName.get(byLength.find((k) => n.endsWith(k))) ?? byCategory[category] ?? '';
}
/** 모르는 이름은 분류 그림, 분류도 없으면(기저귀 등) 빈 글자 */
export function foodIcon(name, category) {
  const id = iconId(name, category);
  return id && `<svg class="food" viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>`;
}
