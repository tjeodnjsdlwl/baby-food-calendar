import { firebaseConfig } from './firebase-config.js';
import { CATEGORIES, josa, lookupFood, normalizeName } from './foods.js';
import {
  SLOTS, STATUSES, ageInMonths, baseGramsOf, countedBases, checkIngredient, defaultGrams, isDate, makeBackup,
  parseCount, readBackup, stockOf, todayInSeoul, vegCounts,
} from './logic.js';
import {
  addDays, addMonths, availableStock, buildPlan, checkMeal, kindOf, koDate, lowStock, makeItem, makeMeal, mealId,
  monthEnd, monthStats, batchesOf, daysBetween, oldStock, otherMeal, planMark, pushMeals, recommend, runOutDate, shortMeals, signature, weekday,
} from './planner.js';
import { foodIcon } from './icons.js';
import { shopList } from './shop.js';
import { ATE, COOK_DAYS, ateOf, cookNeeds, isCookDay, likes } from './cook.js';
import { REACTIONS, activeTrials, isBad, notesOf, trialId } from './watch.js';
import { openChat } from './chat.js';
import { alertRows } from './alerts.js';
import { canPush, pushOn, repair, turnOff, turnOn } from './push.js';
import { demoData } from './demo.js';
import { currentCode, openCloudStore, openMemoryStore, parseCode, rememberCode } from './store.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const label = (list, id) => list.find((x) => x.id === id)?.label ?? '';
const newId = () => crypto.randomUUID();
const view = $('#view');

let store = null;
let code = '';
let data = null;
let holidays = { years: [], days: {} };
let sync = { pending: false, fromServer: true };
let tab = 'calendar';
let today = todayInSeoul();
let month = today.slice(0, 7);
let statMonth = month;
let openDate = ''; // 날짜 상세 창에 열어 둔 날
let drawn = ''; // 지금 그려 둔 화면의 구조. 개수만 바뀌면 다시 그리지 않는다

const ICONS = {
  calendar: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  stock: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  shop: '<path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V7a3 3 0 0 1 6 0v1"/>',
  stats: '<path d="M6 20v-7M12 20V5M18 20v-10"/>',
  settings: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="3"/><circle cx="8" cy="16" r="3"/>',
};
const TABS = [['calendar', '달력'], ['stock', '재고'], ['shop', '살 것'], ['stats', '통계'], ['settings', '설정']];

/* ---------- 알림과 창 ---------- */
let toastTimer;
function toast(text, action) {
  const el = $('#toast');
  el.textContent = text;
  if (action) {
    const b = Object.assign(document.createElement('button'), { textContent: action.label });
    b.addEventListener('click', () => { el.classList.remove('on'); action.run(); });
    el.append(b);
  }
  ($('dialog[open]:last-of-type') ?? document.body).append(el); // 창이 열려 있으면 그 위에 보이게
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), action ? 15000 : 4000);
}
function ask({ title, body, ok, cancel = '그만두기', danger = false }) {
  const el = $('#confirm');
  el.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><p>${esc(body)}</p>
    <div class="actions"><button class="btn" value="no">${esc(cancel)}</button>
    <button class="btn ${danger ? 'danger' : 'primary'}" value="yes">${esc(ok)}</button></div></form>`;
  el.returnValue = '';
  el.showModal();
  return new Promise((done) => el.addEventListener('close', () => done(el.returnValue === 'yes'), { once: true }));
}
async function save(ops) {
  try { await store.write(ops); return true; } catch (e) { showError(e); return false; }
}
/** 여러 끼니를 한꺼번에 바꾼다. 되돌리기에 쓸 이전 모습도 만들어 준다 */
async function change(ops) {
  const back = ops.map((op) => (op.list === 'settings'
    ? { list: 'settings', data: Object.fromEntries(Object.keys(op.data).map((k) => [k, data.settings[k]])) }
    : { list: op.list, id: op.id, data: data[op.list].find((x) => x.id === op.id) ?? null }));
  try { await store.transact(ops); return back; } catch (e) { showError(e); return null; }
}
const undo = (back) => ({ label: '되돌리기', run: async () => { if (await change(back)) toast('되돌렸어요'); } });
function showError(e) {
  console.error(e);
  const text = {
    'permission-denied': '이 링크로는 저장할 수 없어요.',
    offline: '인터넷이 연결됐을 때만 할 수 있어요.',
    unavailable: '인터넷이 연결됐을 때만 할 수 있어요.',
    pending: '앞에서 누른 것을 저장하는 중이에요. 잠시 뒤 다시 눌러 주세요.',
    conflict: '다른 기기에서 먼저 바꿨어요. 최신 식단을 보고 다시 눌러 주세요.',
    'resource-exhausted': '오늘 무료 사용량을 다 썼어요. 내일 다시 저장돼요.',
  }[e?.code] ?? '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.';
  toast(text);
}

/* ---------- 전체 화면 ---------- */
function render(force = false) {
  if (!data) return;
  $('#tabs').hidden = false;
  const shop = shopList(data, today);
  $('#tabs').innerHTML = TABS.map(([id, name]) => `<button data-tab="${id}" ${id === tab ? 'aria-current="page"' : ''}>
    <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>${name}${id === 'shop' && shop.open.length ? `<b class="count-badge"><span class="sr">, 남은 것 </span>${shop.open.length}<span class="sr">개</span></b>` : ''}</button>`).join('');
  document.body.dataset.tab = tab;
  $('#title').textContent = tab === 'calendar' ? '이유식 달력' : tab === 'shop' ? '장보기' : TABS.find(([id]) => id === tab)[1];
  renderSync();
  renderNag(shop);
  $('#ai-open').hidden = false;
  if (force) drawn = '';
  ({ calendar: renderCalendar, stats: renderStats, stock: renderStock, shop: renderShop, settings: renderSettings })[tab]();
  if (openDate) drawDay();
}
function renderSync() {
  const el = $('#sync');
  const text = !data ? '' : !code ? '둘러보기' : sync.pending ? '저장 대기 중' : sync.fromServer ? '저장됨' : '인터넷 연결 안 됨';
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('wait', Boolean(data) && (sync.pending || !sync.fromServer));
}
const preview = () => (code ? '' : '<p class="notice">둘러보기 화면이에요. 예시 재료가 들어 있고, 누른 내용은 저장되지 않아요.</p>');

/* ---------- 살 것 ---------- */
// 다 살 때까지, 다 채울 때까지 모든 화면 위에 남는 알림. 살 것과 떨어진 것은 따로 보여 준다
function renderNag({ open, low }) {
  const el = $('#nag');
  const line = (name, goTo, rows, text, kind = '') => (rows.length ? `<button class="${kind}" data-tab="${goTo}"><b>${name} ${rows.length}개</b><span>${rows.slice(0, 4).map((r) => `${foodIcon(r.name, r.category)}${esc(r.name)}${text(r)}`).join(', ')}${rows.length > 4 ? ` 외 ${rows.length - 4}개` : ''}</span></button>` : '');
  const html = (tab === 'shop' ? '' : line('살 것', 'shop', open, () => ''))
    + (tab === 'shop' || tab === 'stock' ? '' : line('떨어진 것', 'stock', low, (r) => (r.owned > 0 ? ` ${r.owned}개 남음` : ''), 'low'));
  el.hidden = !html;
  el.innerHTML = html;
}
function renderShop() {
  if (drawn !== 'shop') { // 적는 중에 다른 기기에서 바꿔도 글자가 지워지지 않게 목록만 다시 그린다
    drawn = 'shop';
    view.innerHTML = `${preview()}<div class="shop-cols"><section><h2>살 것</h2><form id="shop-add" class="shop-add" novalidate><label class="field">사야 할 것<input name="name" maxlength="40" autocomplete="off" enterkeyhint="done"></label><button class="btn primary">추가</button><p class="error" role="alert"></p></form><div id="shop-list"></div></section>
      <section><h2>떨어진 것</h2><p class="hint">냉동실에 거의 없는 재료예요. 재고를 채우면 저절로 빠져요.</p><div id="low-list"></div></section></div>`;
  }
  const { low, open, bought } = shopList(data, today);
  const wanted = new Set(open.map((r) => normalizeName(r.name)));
  $('#shop-list').innerHTML = `${open.length ? `<ul class="shop">${open.map((r) => `<li>${foodIcon(r.name)}<div><b>${esc(r.name)}</b></div><button class="btn small" data-shop-del="${esc(r.id)}" aria-label="${esc(r.name)} 지우기">지우기</button><button class="btn small primary" data-buy="${esc(r.id)}" aria-label="${esc(r.name)} 샀어요">샀어요</button></li>`).join('')}</ul>`
    : '<section class="empty small"><p>지금은 살 것이 없어요.</p></section>'}
    ${bought.length ? `<section class="group"><h3>산 것 <small>${bought.length}개</small></h3><div class="shop bought">${bought.map((r) => `<div class="shop-row">${foodIcon(r.name)}<b>${esc(r.name)}</b><button class="btn small" data-unbuy="${esc(r.id)}" aria-label="${esc(r.name)} 다시 살 것으로">되돌리기</button></div>`).join('')}</div><button class="btn wide" data-shop-clear>산 것 비우기</button></section>` : ''}`;
  $('#low-list').innerHTML = low.length ? `<ul class="shop low">${low.map((r) => `<li>${foodIcon(r.name, r.category)}<div><b>${esc(r.name)}</b><small>${r.owned > 0 ? `${r.owned}개 남음` : '다 떨어졌어요'}${r.runOut ? `, ${outText(r.runOut)}` : ''}</small></div>${wanted.has(normalizeName(r.name)) ? '<span class="tag">살 것에 있음</span>' : `<button class="btn small" data-want="${esc(r.name)}" aria-label="${esc(r.name)} 살 것에 적기">살 것에 적기</button>`}</li>`).join('')}</ul>` : '<section class="empty small"><p>떨어진 재료가 없어요.</p></section>';
}
const newShop = (name) => { const id = newId(); return { list: 'shopping', id, data: { id, name, done: false, at: Date.now() } }; };
async function want(name) {
  if (shopList(data, today).open.some((r) => normalizeName(r.name) === normalizeName(name))) return;
  if (await save([newShop(name)])) toast(`${josa(name, '을', '를')} 살 것에 적었어요`);
}
async function addShop(form) {
  const name = form.elements.name.value.trim().replace(/\s+/g, ' ');
  const same = shopList(data, today).open.some((r) => normalizeName(r.name) === normalizeName(name));
  $('.error', form).textContent = !name ? '사야 할 것을 적어 주세요.' : same ? '이미 목록에 있어요.' : '';
  if (!name || same) return;
  if (await save([newShop(name)])) { form.elements.name.value = ''; form.elements.name.focus(); }
}
async function buy(id) {
  const old = data.shopping.find((r) => r.id === id);
  if (!old) return;
  if (await save([{ list: 'shopping', id, data: { ...old, done: true, at: Date.now() } }])) toast(`${old.name} 샀어요`, { label: '되돌리기', run: () => save([{ list: 'shopping', id, data: old }]) });
}
function unbuy(id) {
  const r = data.shopping.find((x) => x.id === id);
  if (r) save([{ list: 'shopping', id, data: { ...r, done: false } }]);
}
async function dropShop(list, text) {
  if (list.length && await save(list.map((r) => ({ list: 'shopping', id: r.id })))) toast(text, { label: '되돌리기', run: () => save(list.map((r) => ({ list: 'shopping', id: r.id, data: r }))) });
}

/* ---------- 부족 알림 ---------- */
const outText = (r) => (!r ? '' : r.date === today ? '오늘 떨어져요' : `${koDate(r.date)}${r.exact ? '에' : '쯤'} 떨어져요`);
function lowPanel() {
  const low = lowStock(data, today);
  if (!low.length) return '';
  return `<section class="alert"><h2>곧 떨어지는 재료</h2><ul>${low.map((r) => `<li>${foodIcon(r.name)}<b>${esc(r.name)}</b><span>${r.owned > 0 ? `${r.owned}개 남음` : '다 떨어졌어요'}${r.runOut ? `, ${outText(r.runOut)}` : ''}</span></li>`).join('')}</ul></section>`;
}
function oldPanel() {
  const old = oldStock(data, today);
  if (!old.length) return '';
  return `<section class="alert old-alert"><h2>오래된 큐브</h2><ul>${old.map((r) => `<li>${foodIcon(r.name, r.category)}<b>${esc(r.name)}</b><span>${r.count}개, ${r.days}일 됨</span></li>`).join('')}</ul></section>`;
}
/* ---------- 새 재료 지켜보기 ---------- */
function watchPanel() {
  const list = activeTrials(data, today);
  const t = list.find((x) => x.bad) ?? list[0];
  if (!t) return '';
  const wait = list.filter((x) => x !== t && !x.bad).map((x) => x.name);
  const state = t.bad ? '반응이 있어 식단에서 뺐어요' : !t.day ? '아직 안 먹였어요' : t.over ? `${data.settings.watchDays}일 지났어요. 괜찮았나요?` : `${t.day}일째 (${data.settings.watchDays}일 지켜보기)`;
  return `<section class="alert ask old-alert watching"><h2>지켜보는 재료</h2><p>${foodIcon(t.name, t.category)}<b>${esc(t.name)}</b> ${state}${wait.length ? ` <small>다음: ${esc(wait.join(', '))}</small>` : ''}</p><div class="row"><button class="btn small" data-watch="${esc(t.ingredientId)}">반응 적기</button>${t.over || t.bad ? `<button class="btn small primary" data-watch-ok="${esc(t.id)}">${t.bad ? '다시 먹이기' : '괜찮았어요'}</button>` : ''}</div></section>`;
}
async function endWatch(id) {
  const t = data.watch.find((w) => w.id === id);
  if (!t) return;
  const name = data.ingredients.find((i) => i.id === t.ingredientId)?.name ?? t.name;
  if (await save([{ list: 'watch', id, data: { ...t, ok: true } }])) toast(`${name} 지켜보기를 마쳤어요`, { label: '되돌리기', run: () => save([{ list: 'watch', id, data: t }]) });
}
const noteRow = (n) => `<li><div><b>${koDate(n.date)} ${esc(data.ingredients.find((i) => i.id === n.ingredientId)?.name ?? n.name)}</b><small class="${isBad(n) ? 'bad' : ''}">${label(REACTIONS, n.what)}${n.text ? `, ${esc(n.text)}` : ''}</small></div><button type="button" class="btn small" data-note-del="${esc(n.id)}" aria-label="${koDate(n.date)} 기록 지우기">지우기</button></li>`;
async function dropNote(id) {
  const n = data.watch.find((w) => w.id === id);
  if (n && await save([{ list: 'watch', id }])) { if ($('#sheet').open) $('#sheet').close(); toast('반응 기록을 지웠어요', { label: '되돌리기', run: () => save([{ list: 'watch', id, data: n }]) }); }
}
function openWatch(id) {
  const ing = data.ingredients.find((i) => i.id === id);
  if (!ing) return;
  const el = $('#sheet');
  const old = notesOf(data, id);
  el.innerHTML = `<form novalidate><h2>${foodIcon(ing.name, ing.category)}${esc(ing.name)} 먹고 어땠나요?</h2>
    <p class="notice">숨쉬기 힘들어하거나, 얼굴이나 입술이 붓거나, 축 처지거나, 계속 토하면 적지 말고 바로 119에 전화하세요.</p>
    <fieldset><legend>반응</legend><div class="picks three">${radios('what', REACTIONS, 'good')}</div></fieldset>
    <label class="field">날짜<input type="date" name="date" max="${today}" value="${today}"></label>
    <label class="field">메모 (안 적어도 돼요)<input name="text" maxlength="80" autocomplete="off"></label>
    <p class="error" role="alert"></p><div class="actions"><button type="button" class="btn" data-close>닫기</button><button class="btn primary">저장</button></div>
    ${old.length ? `<h3>적어 둔 반응</h3><ul class="pairs">${old.map(noteRow).join('')}</ul>` : ''}</form>`;
  $('form', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    if (!isDate(f.date.value) || f.date.value > today) { $('.error', el).textContent = '날짜를 다시 확인해 주세요. 오늘보다 뒤는 안 돼요.'; return; }
    const note = { id: newId(), kind: 'note', ingredientId: id, name: ing.name, date: f.date.value, what: f.what.value, text: f.text.value.trim(), at: Date.now() };
    if (!await save([{ list: 'watch', id: note.id, data: note }])) return;
    el.close();
    toast('반응을 적었어요');
    if (isBad(note) && ing.status === 'eating' && await ask({ title: `${josa(ing.name, '을', '를')} 식단에서 뺄까요?`, body: '상태를 "제외"로 바꿔요. 이미 짠 식단에 들어 있으면 다시 짜 주세요. 다시 먹여도 되는지는 소아과에 물어보세요.', ok: '빼기', cancel: '그대로 두기' })) {
      if (await save([{ list: 'ingredients', id, data: { ...data.ingredients.find((i) => i.id === id), status: 'excluded' } }])) toast(`${josa(ing.name, '을', '를')} 식단에서 뺐어요`);
    }
  });
  el.showModal();
}

/* ---------- 만들 큐브 ---------- */
function cookPanel() {
  if (!isCookDay(data.settings, today) || !data.ingredients.some((i) => i.status === 'eating')) return '';
  const { rows, total } = cookNeeds(data, today);
  if (!total) return '';
  return `<section class="alert ask old-alert cooking"><h2>큐브 만드는 날</h2><p>${rows.slice(0, 3).map((r) => `${foodIcon(r.name, r.category)}${esc(r.name)} ${r.make}개`).join(', ')}${rows.length > 3 ? ` 외 ${rows.length - 3}가지` : ''}</p><div class="row"><button class="btn small primary" data-cook>모두 보기</button></div></section>`;
}
function openCook() {
  const el = $('#sheet');
  const need = cookNeeds(data, today);
  el.innerHTML = `<form novalidate><h2>만들 큐브</h2><p class="hint">${koDate(need.from)}부터 ${koDate(need.to)}까지 7일을 먹이려면 이만큼 더 필요해요.</p>
    ${need.missing.length ? `<p class="notice">${need.missing.join(', ')}로 쓸 재료가 재고에 없어요. 재료를 먼저 추가해 주세요.</p>` : ''}
    ${need.rows.length ? `${need.rows.map((r) => `<label class="line"><span>${foodIcon(r.name, r.category)}<b>${esc(r.name)}</b> <small>지금 남는 것 ${r.left}개</small></span><span class="num"><input data-make="${esc(r.id)}" inputmode="numeric" maxlength="3" autocomplete="off" value="${r.make}">개</span></label>`).join('')}<p class="hint">만든 만큼 개수를 고치고 누르면 오늘 만든 큐브로 재고에 들어가요. 안 만든 것은 0으로 바꿔 주세요.</p>` : '<p>7일 동안 먹일 큐브가 넉넉해요.</p>'}
    <p class="error" role="alert"></p><div class="actions"><button type="button" class="btn" data-close>닫기</button>${need.rows.length ? '<button class="btn primary">만든 것 재고에 넣기</button>' : ''}</div></form>`;
  $('form', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const made = [...el.querySelectorAll('[data-make]')].map((x) => [x.dataset.make, parseCount(x.value)]);
    if (made.some(([, n]) => n === null)) { $('.error', el).textContent = '개수는 0~999 사이 숫자로 적어 주세요.'; return; }
    const ops = made.filter(([, n]) => n > 0).map(([id, n]) => logStock(id, n, 'cook'));
    if (!ops.length) { $('.error', el).textContent = '만든 개수를 하나라도 적어 주세요.'; return; }
    if (await save(ops)) { el.close(); toast(`${ops.length}가지를 재고에 넣었어요`, { label: '되돌리기', run: () => save(ops.map((o) => ({ list: o.list, id: o.id }))) }); }
  });
  el.showModal();
}
/** 더한 기록마다 만든 날짜를 고친다 */
function openDates(id) {
  const el = $('#sheet');
  const rows = batchesOf(id, data);
  const name = stockRows().find((i) => i.id === id)?.name ?? '';
  el.innerHTML = `<form novalidate><h2>${esc(name)} 만든 날짜</h2><p class="hint">더한 날이 만든 날로 들어가요. 미리 만들어 둔 큐브면 날짜를 바꿔 주세요. 오래된 것부터 쓴 걸로 세요.</p>
    ${rows.map((b) => `<label class="line"><span>남은 ${b.count}개</span><input type="date" max="${today}" data-log="${esc(b.logId)}" value="${b.date}"></label>`).join('')}
    <p class="error" role="alert"></p><div class="actions"><button type="button" class="btn" data-close>닫기</button><button class="btn primary">저장</button></div></form>`;
  $('form', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const inputs = [...el.querySelectorAll('[data-log]')];
    if (inputs.some((x) => !isDate(x.value) || x.value > today)) { $('.error', el).textContent = '날짜를 다시 확인해 주세요. 오늘보다 뒤는 안 돼요.'; return; }
    const ops = inputs.flatMap((x) => {
      const log = data.stockLogs.find((l) => l.id === x.dataset.log);
      return log && x.value !== rows.find((b) => b.logId === log.id).date ? [{ list: 'stockLogs', id: log.id, data: { ...log, madeOn: x.value } }] : [];
    });
    bursts.delete(id);
    if (!ops.length || await save(ops)) { el.close(); if (ops.length) toast('만든 날짜를 바꿨어요'); }
  });
  el.showModal();
}
function openRecommend() {
  const list = recommend(data, today);
  const el = $('#sheet');
  el.innerHTML = `<div class="stack"><h2>다음에 만들 재료</h2>${list.length
    ? `<ul class="advice">${list.map((r) => `<li>${foodIcon(r.name, data.ingredients.find((i) => i.id === r.id)?.category)}<b>${esc(r.name)}</b>${r.first ? ' <span class="tag">추천받고 싶은 재료</span>' : ''}<p>${esc(r.text)}</p></li>`).join('')}</ul>`
    : '<p>지금은 재료가 넉넉해요.</p>'}<button class="btn wide" data-close>닫기</button></div>`;
  el.showModal();
}

/* ---------- 달력과 하루 3끼 ---------- */
const STATES = {
  planned: ['○', '예정'], done: ['✓', '완료'], missed: ['✕', '못 먹음'], shortage: ['!', '재료 부족'],
};
const getMeal = (date, slot) => data.meals.find((m) => m.id === mealId(date, slot));
const stateOf = (meal, short) => (meal.status === 'planned' && short.has(meal.id) ? 'shortage' : meal.status);
const isFood = (c) => c === 'meat' || c === 'protein';
const mainItem = (meal) => meal.items.find((i) => isFood(i.category)) ?? meal.items[0];
const shortName = (it) => (it ? kindOf(it.name, it.category) || it.name : ''); // 달력 칸은 좁아서 닭가슴살을 닭고기로
const fullDate = (date) => `${koDate(date)} ${'일월화수목금토'[weekday(date)]}요일`;
const badge = (state) => `<span class="state ${state}"><i aria-hidden="true">${STATES[state][0]}</i>${STATES[state][1]}</span>`;

function mealBlock(date, slot, short) {
  const meal = getMeal(date, slot.id);
  const id = mealId(date, slot.id);
  if (!meal) return `<li class="meal none"><div class="meal-head"><h3>${slot.label}</h3></div><p>아직 식단이 없어요.</p><div class="meal-actions"><button class="btn" data-change="${id}">직접 넣기</button></div></li>`;
  const state = stateOf(meal, short);
  const main = meal.items.find((i) => isFood(i.category));
  const vegs = meal.items.filter((i) => i !== main);
  const can = date <= today;
  const actions = {
    planned: `${can ? `<button class="btn primary" data-done="${id}">먹었어요</button><button class="btn" data-missed="${id}">못 먹었어요</button>` : ''}<button class="btn" data-change="${id}">바꾸기</button>`,
    done: `${ATE.map((a) => `<button class="btn ate" data-ate="${a.id}" data-meal="${id}" aria-pressed="${ateOf(meal).id === a.id}">${a.label}</button>`).join('')}<button class="btn" data-undone="${id}">취소</button>`,
    missed: `<button class="btn" data-done="${id}">먹었어요로 바꾸기</button>`,
  }[meal.status];
  return `<li class="meal ${state}"><div class="meal-head"><h3>${slot.label} <small>${meal.baseGrams ? `기본 ${meal.baseGrams}g 포함 ` : ''}<b>${meal.totalGrams}g</b></small></h3>${meal.locked && meal.status === 'planned' ? '<span class="tag">고정</span>' : ''}${badge(state)}</div>
    <p class="main-food">${main ? foodIcon(main.name, main.category) : ''}${esc(main?.name ?? '채소만')}${main ? ` <small>${main.grams}g</small>` : ''}</p>
    <p class="veg-list">${vegs.map((i) => `<span>${foodIcon(i.name, i.category)}${esc(i.name)} <small>${i.cubes > 1 ? `${i.cubes}개 ` : ''}${i.grams}g</small></span>`).join('')}</p>
    ${vegs.some((i) => i.cubes > 1) && meal.status === 'planned' ? '<p class="hint">채소 종류가 부족해서 같은 채소를 2개 넣었어요.</p>' : ''}<div class="meal-actions">${actions}</div></li>`;
}
const dayBlocks = (date, short) => `<ul class="meals">${SLOTS.map((s) => mealBlock(date, s, short)).join('')}</ul>`;
const openMeals = (date) => data.meals.filter((m) => m.date === date && m.status === 'planned');

function renderCalendar() {
  const short = shortMeals(data);
  const first = `${month}-01`;
  const cells = [...Array(weekday(first)).fill(''), ...Array.from({ length: Number(monthEnd(first).slice(8)) }, (_, i) => addDays(first, i))];
  const waiting = openMeals(today).length;
  const late = data.meals.filter((m) => m.status === 'planned' && m.date < today).map((m) => m.date).sort().at(-1);
  const future = data.meals.some((m) => m.status === 'planned' && !m.locked && m.date >= today);
  const stale = future && data.settings.planMark && data.settings.planMark !== planMark(data);
  const hasFood = data.ingredients.some((i) => i.status === 'eating');
  const noteLines = (list) => (list.some(Boolean) ? `<div class="notes">${list.join('')}</div>` : '');
  view.innerHTML = `${preview()}
    ${late ? `<section class="alert ask"><h2>${late === addDays(today, -1) ? '어제' : koDate(late)} 이유식, 다 먹었나요?</h2><div class="row"><button class="btn primary" data-dayall="${late}">다 먹었어요</button><button class="btn" data-daymissed="${late}">다 못 먹었어요</button><button class="btn" data-date="${late}">끼니별로 고르기</button></div></section>` : ''}
    ${noteLines([oldPanel(), watchPanel(), cookPanel()])}
    ${stale ? '<section class="alert ask"><h2>재고나 설정이 바뀌었어요</h2><p>지금 식단은 그대로예요. 바뀐 재고로 다시 짤까요?</p><div class="row"><button class="btn primary" data-plan>다시 짜기</button><button class="btn" data-keep>그대로 두기</button></div></section>' : ''}
    <div class="home">
      <section class="today" aria-labelledby="today-title"><h2 id="today-title">오늘 <small>${fullDate(today)}</small></h2>
        ${waiting ? `<button class="btn primary big wide" data-dayall="${today}">오늘 전부 완료</button>` : ''}
        ${SLOTS.some((s) => getMeal(today, s.id)) ? dayBlocks(today, short) : `<div class="empty small"><p>${hasFood ? '오늘 식단이 아직 없어요.' : '냉동실에 있는 큐브를 적으면 식단을 짤 수 있어요.'}</p><button class="btn primary" ${hasFood ? 'data-plan' : 'data-tab="stock"'}>${hasFood ? '식단 짜기' : '재고 적기'}</button></div>`}
        ${waiting > 1 ? `<button class="btn wide" data-daymissed="${today}">오늘 ${waiting === 3 ? '하루 전체를' : '남은 끼니를'} 못 먹었어요</button>` : ''}</section>
      <section class="calendar" aria-label="달력"><div class="cal-head"><button class="btn small" data-month="-1" aria-label="지난달">‹</button><h2>${Number(month.slice(0, 4))}년 ${Number(month.slice(5))}월</h2><button class="btn small" data-month="1" aria-label="다음 달">›</button><button class="btn primary small plan" data-plan>식단 짜기</button></div>
        <div class="grid">${[...'일월화수목금토'].map((d, i) => `<b class="wd ${i ? '' : 'red'}">${d}</b>`).join('')}${cells.map((d) => (d ? dayCell(d, short) : '<span></span>')).join('')}</div>
        <p class="legend">${Object.keys(STATES).filter((k) => k !== 'planned').map(badge).join('')}</p>
        ${holidays.years.includes(Number(month.slice(0, 4))) ? '' : `<p class="hint">${month.slice(0, 4)}년 공휴일은 아직 들어 있지 않아요.</p>`}
        <button class="btn primary wide plan-wide" data-plan>식단 짜기</button></section>
    </div>`;
}
function dayCell(date, short) {
  const holiday = holidays.days[date];
  const meals = SLOTS.map((s) => [s, getMeal(date, s.id)]);
  const said = meals.filter(([, m]) => m).map(([s, m]) => `${s.label} ${mainItem(m)?.name ?? ''} ${STATES[stateOf(m, short)][1]}`).join(', ');
  return `<button class="day ${date === today ? 'now' : ''}" data-date="${date}" aria-label="${esc(`${fullDate(date)}${holiday ? ` ${holiday}` : ''}. ${said || '식단 없음'}`)}">
    <span class="num ${holiday || !weekday(date) ? 'red' : ''}">${Number(date.slice(8))}${holiday ? `<small>${esc(holiday)}</small>` : ''}</span>
    ${meals.map(([, m]) => { if (!m) return ''; const st = stateOf(m, short); return `<span class="dot ${st}">${st === 'planned' ? '' : `<i>${STATES[st][0]}</i>`}${mainItem(m) ? foodIcon(mainItem(m).name, mainItem(m).category) : ''}<em>${esc(shortName(mainItem(m)))}</em></span>`; }).join('')}</button>`;
}
function drawDay() {
  const el = $('#day');
  const holiday = holidays.days[openDate];
  const short = shortMeals(data);
  const toastEl = el.contains($('#toast')) ? $('#toast') : null;
  const top = el.scrollTop;
  el.innerHTML = `<div class="stack"><h2>${fullDate(openDate)}${holiday ? ` <small class="red">${esc(holiday)}</small>` : ''}</h2>${dayBlocks(openDate, short)}
    ${openDate <= today && openMeals(openDate).length > 1 ? `<button class="btn primary wide" data-dayall="${openDate}">전부 완료</button><button class="btn wide" data-daymissed="${openDate}">남은 끼니 모두 못 먹었어요</button>` : ''}
    <button class="btn wide" data-close>닫기</button></div>`;
  if (toastEl) el.append(toastEl);
  el.scrollTop = top;
}
$('#day').addEventListener('close', () => { openDate = ''; });

/* ---------- 완료 · 못 먹음 ---------- */
function completeOps(meals) {
  // 완료하는 순간의 이름을 기록에 복사한다
  return meals.map((m) => ({
    list: 'meals', id: m.id,
    data: { ...m, status: 'done', items: m.items.map((it) => ({ ...it, name: data.ingredients.find((i) => i.id === it.ingredientId)?.name ?? it.name })) },
  }));
}
async function complete(meals, text) {
  const before = meals.map((m) => ({ list: 'meals', id: m.id, data: m }));
  if (meals.length && await save(completeOps(meals))) toast(text, { label: '되돌리기', run: () => save(before) });
}
async function miss(ids) {
  const ops = pushMeals(data.meals, ids, today).map((m) => ({ list: 'meals', id: m.id, data: m }));
  const back = ops.length && await change(ops);
  if (back) toast(ids.length > 1 ? '못 먹은 끼니를 뒤로 옮겼어요' : '못 먹은 식단을 뒤로 옮겼어요', undo(back));
}

/* ---------- 식단 짜기 ---------- */
function openPlan() {
  const el = $('#sheet');
  const late = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hourCycle: 'h23' }).format(new Date())) >= 12;
  const hasToday = SLOTS.some((s) => getMeal(today, s.id));
  el.innerHTML = `<form><h2>식단 짜기</h2>
    <fieldset><legend>언제부터</legend><div class="picks two-up">${radios('from', [{ id: 0, label: `오늘 (${koDate(today)})` }, { id: 1, label: `내일 (${koDate(addDays(today, 1))})` }], late && !hasToday ? 1 : 0)}</div></fieldset>
    <fieldset><legend>얼마나</legend><div class="picks three">${radios('span', [{ id: '3', label: '3일' }, { id: '7', label: '1주일' }, { id: 'month', label: '이번 달 말까지' }], '7')}</div></fieldset>
    <p class="hint">완료했거나 직접 바꿔 고정한 끼니는 그대로 둬요. 나머지 예정 식단은 새로 짜요.</p>
    <p class="error" role="alert"></p><div class="actions"><button type="button" class="btn" data-close>닫기</button><button class="btn primary">짜기</button></div></form>`;
  const form = $('form', el);
  let noMeat = false;
  const run = async () => {
    const from = addDays(today, Number(form.elements.from.value));
    const span = form.elements.span.value;
    const to = span === 'month' ? monthEnd(from) : addDays(from, Number(span) - 1);
    const r = buildPlan({ data, from, to, today, allowNoMeat: noMeat });
    const days = new Set(r.meals.map((m) => m.date)).size;
    if (!r.meals.length && !r.stop) { $('.error', form).textContent = '이 기간은 모두 완료했거나 고정한 끼니예요.'; return; }
    const go = !r.stop || await askStop(r, days);
    if (go === 'nomeat') { noMeat = true; await run(); return; }
    if (!go || !r.meals.length) return;
    const made = new Set(r.meals.map((m) => m.id));
    // 재고가 모자라 새로 못 짠 날의 예전 식단은 비운다. 남겨 두면 같은 큐브를 두 번 잡는다
    const gone = r.removed.filter((m) => !made.has(m.id)).map((m) => ({ list: 'meals', id: m.id }));
    const back = await change([...gone, ...r.meals.map((m) => ({ list: 'meals', id: m.id, data: m })), { list: 'settings', data: { planMark: planMark(data) } }]);
    if (!back) return;
    el.close();
    month = from.slice(0, 7);
    render(true);
    toast(`${days}일치 ${made.size}끼를 짰어요`, undo(back));
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  el.showModal();
}
async function askStop(r, days) {
  const el = $('#confirm');
  el.innerHTML = `<form method="dialog"><h2>${days ? `${days}일치만 짤 수 있어요` : '식단을 짤 수 없어요'}</h2><p>${esc(r.stop.text)}</p>
    <div class="stack">${days ? '<button class="btn primary" value="yes">되는 날까지만 넣기</button>' : ''}${r.stop.meatOnly ? '<button class="btn" value="nomeat">고기 없이 이어서 짜기</button>' : ''}<button class="btn" value="no">닫기</button></div></form>`;
  el.returnValue = '';
  el.showModal();
  const v = await new Promise((done) => el.addEventListener('close', () => done(el.returnValue), { once: true }));
  return v === 'yes' || (v === 'nomeat' && v);
}

/* ---------- 한 끼 바꾸기 ---------- */
function openChange(id) {
  const [date, slot] = id.split('_');
  const old = data.meals.find((m) => m.id === id);
  const el = $('#sheet');
  let counts = new Map(old?.items.map((i) => [i.ingredientId, i.cubes]));
  let manual = !old;
  const seen = new Set(old ? [signature(old.items)] : []);
  const avail = availableStock(data, data.meals.filter((m) => m.id !== id));
  const rows = data.ingredients.filter((i) => (i.status === 'eating' && avail.get(i.id) > 0) || counts.has(i.id));
  const items = () => [...counts].filter(([, n]) => n > 0).map(([i, n]) => {
    const ing = data.ingredients.find((x) => x.id === i);
    return ing ? makeItem(ing, n) : old.items.find((x) => x.ingredientId === i);
  }).sort((a, b) => isFood(b.category) - isFood(a.category));
  el.innerHTML = `<div class="stack"><h2>${koDate(date)} ${label(SLOTS, slot)} 바꾸기</h2><button class="btn" data-shuffle>다른 조합으로</button>
    ${rows.length ? CATEGORIES.map((c) => { const list = rows.filter((i) => i.category === c.id); return list.length ? `<h3>${c.label}</h3><ul class="choose">${list.map((i) => `<li data-pick="${esc(i.id)}"><span><b>${foodIcon(i.name, i.category)}${esc(i.name)}</b><small>1개 ${i.gramsPerCube}g, 쓸 수 있는 수 ${Math.max(0, avail.get(i.id))}개</small></span><button data-by="-1" aria-label="${esc(i.name)} 빼기">−</button><output></output><button data-by="1" aria-label="${esc(i.name)} 넣기">+</button></li>`).join('')}</ul>` : ''; }).join('') : '<p>쓸 수 있는 큐브가 없어요. 재고를 먼저 적어 주세요.</p>'}
    <div class="result" role="status"></div><div class="actions"><button class="btn" data-close>닫기</button><button class="btn primary" data-save>이대로 넣기</button></div>
    ${old?.locked ? '<button class="btn wide" data-unlock>고정 풀기</button>' : ''}</div>`;
  const draw = () => {
    for (const li of el.querySelectorAll('[data-pick]')) {
      const n = counts.get(li.dataset.pick) ?? 0;
      $('output', li).textContent = n;
      li.classList.toggle('on', n > 0);
      $('[data-by="-1"]', li).disabled = !n;
    }
    const r = checkMeal({ items: items(), data, date, slot, today });
    $('.result', el).innerHTML = `<p><span>모두</span><b>${r.total}g</b></p>${r.problems.map((t) => `<p class="bad">${esc(t)}</p>`).join('')}`;
    $('[data-save]', el).disabled = !items().length;
    return r.problems;
  };
  el.firstElementChild.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.by) {
      const key = b.closest('[data-pick]').dataset.pick;
      counts.set(key, Math.min(9, Math.max(0, (counts.get(key) ?? 0) + Number(b.dataset.by))));
      manual = true;
      draw();
    } else if ('shuffle' in b.dataset) {
      const next = otherMeal({ data, date, slot, today, avoid: seen });
      if (!next) { toast('지금 재고로는 다른 조합이 없어요.'); return; }
      seen.add(signature(next));
      counts = new Map(next.map((i) => [i.ingredientId, i.cubes]));
      manual = false;
      draw();
    } else if ('unlock' in b.dataset) {
      if (await save([{ list: 'meals', id, data: { ...old, locked: false } }])) { el.close(); toast('고정을 풀었어요. 다시 짜면 바뀔 수 있어요.'); }
    } else if ('save' in b.dataset) {
      const problems = draw();
      if (problems.length && !await ask({ title: '그래도 넣을까요?', body: problems.join('\n'), ok: '그래도 넣기', cancel: '다시 고르기' })) return;
      const meal = makeMeal({ date, slot, items: items(), settings: data.settings, locked: manual || Boolean(old?.locked) });
      const now = data.meals.find((m) => m.id === id);
      if (now?.status !== old?.status) { el.close(); toast('다른 기기에서 먼저 바꿨어요. 최신 식단을 확인해 주세요.'); return; }
      if (await save([{ list: 'meals', id, data: meal }])) { el.close(); toast(manual ? '바꿨어요. 다시 짜도 이 끼니는 그대로예요.' : '다른 조합으로 바꿨어요'); }
    }
  });
  draw();
  el.showModal();
}

/* ---------- 통계 ---------- */
function renderStats() {
  const s = monthStats(data, statMonth);
  const liked = likes(data, statMonth);
  const notes = notesOf(data).filter((n) => n.date.startsWith(statMonth));
  const before = monthStats(data, addMonths(statMonth, -1));
  const diff = (now, then, unit) => (then === null || now === null ? '' : now === then ? '지난달과 같아요' : `지난달보다 ${Math.abs(now - then)}${unit} ${now > then ? '많아요' : '적어요'}`);
  const had = before.done + before.missed > 0;
  const bar = (n, max, kind) => `<span class="bar" aria-hidden="true"><i class="${kind}" style="width:${n ? Math.max(2, (n / max) * 100) : 0}%"></i></span>`;
  const top = s.ingredients[0]?.cubes ?? 0;
  const old = new Map(before.ingredients.map((i) => [i.id, i.cubes]));
  const color = { 소고기: 'meat', 두부: 'protein', 닭고기: 'chicken', 채소만: 'veg' };
  view.innerHTML = `${preview()}<div class="cal-head"><button class="btn small" data-stat="-1" aria-label="지난달">‹</button><h2>${Number(statMonth.slice(0, 4))}년 ${Number(statMonth.slice(5))}월</h2><button class="btn small" data-stat="1" aria-label="다음 달" ${statMonth >= today.slice(0, 7) ? 'disabled' : ''}>›</button></div>
    ${s.done + s.missed ? '' : '<section class="empty small"><p>이달에 완료한 끼니가 아직 없어요.</p></section>'}
    <div class="settings">
      <section class="panel"><h2>끼니</h2><dl class="facts"><div><dt>완료</dt><dd>${s.done}끼</dd></div><div><dt>못 먹음</dt><dd>${s.missed}끼</dd></div><div><dt>완료율</dt><dd>${s.rate === null ? '없음' : `${s.rate}%`}</dd></div></dl>
        <p class="hint">${had ? `완료한 끼니가 ${diff(s.done, before.done, '끼')}.` : '지난달 기록은 없어요.'} 완료율은 먹은 끼니와 못 먹은 끼니만 세요.</p></section>
      <section class="panel"><h2>단백질</h2><ul class="bars">${s.proteins.map((p) => `<li><span>${foodIcon(p.name)}${esc(p.name)}</span>${bar(p.count, s.done, color[p.name] ?? 'etc')}<b>${p.count}끼${s.done ? `, ${Math.round((p.count / s.done) * 100)}%` : ''}</b></li>`).join('')}</ul></section>
      <section class="panel"><h2>많이 쓴 재료</h2>${s.ingredients.length ? `<ul class="bars">${s.ingredients.map((i) => `<li><span>${foodIcon(i.name, i.category)}${esc(i.name)}</span>${bar(i.cubes, top, i.category)}<b>${i.cubes}개, ${i.grams}g</b>${had ? `<small>${diff(i.cubes, old.get(i.id) ?? 0, '개')}</small>` : ''}</li>`).join('')}</ul>` : '<p class="hint">완료한 끼니가 쌓이면 보여요.</p>'}</section>
      <section class="panel"><h2>잘 먹는 정도</h2>${liked.length ? `<ul class="bars">${liked.map((i) => `<li><span>${foodIcon(i.name, i.category)}${esc(i.name)}</span>${bar(i.rate, 100, i.category)}<b>${i.rate}%</b>${i.no ? `<small>${i.meals}끼 중 ${i.no}끼 거부</small>` : ''}</li>`).join('')}</ul><p class="hint">3끼 이상 먹은 재료만, 잘 안 먹는 것부터 보여요. 끼니 전체로 적은 기록이라 같이 들어간 재료 때문일 수도 있어요.</p>` : '<p class="hint">같은 재료를 3끼 먹으면 보여요. 먹은 끼니에서 다 먹음, 반쯤, 거부를 눌러 주세요.</p>'}</section>
      <section class="panel"><h2>먹고 난 반응</h2>${notes.length ? `<ul class="pairs">${notes.map(noteRow).join('')}</ul>` : '<p class="hint">이달에 적은 반응이 없어요. 재고에서 재료의 고치기를 누르면 적을 수 있어요.</p>'}</section>
      <section class="panel"><h2>한 번도 안 쓴 재료</h2><p>${s.unused.length ? esc(s.unused.join(', ')) : '모든 재료를 한 번 이상 썼어요.'}</p></section></div>`;
}

/* ---------- 재고 ---------- */
function stockRows() {
  const bases = countedBases(data.settings).map((b) => ({ id: b.id, name: b.name, category: 'base', status: 'eating', gramsPerCube: b.grams }));
  return [...bases, ...data.ingredients];
}
function tray(n) {
  return `${'<i></i>'.repeat(Math.min(Math.max(n, 0), 20))}${'<i class="off"></i>'.repeat(Math.max(0, 10 - Math.max(n, 0)))}${n > 20 ? `<b>+${n - 20}</b>` : ''}`;
}
function card(i) {
  const base = i.category === 'base';
  const notes = [`1개 ${i.gramsPerCube}g`];
  return `<li class="card ${i.category} ${i.status}" data-id="${esc(i.id)}">
    <div class="card-head"><div><h3>${foodIcon(i.name, i.category)}${esc(i.name)}</h3><p>${notes.join(' · ')}</p></div>
      ${base ? '' : `<button class="btn small" data-edit aria-label="${esc(i.name)} 고치기">고치기</button>`}</div>
    <button class="dates" data-dates hidden></button>
    <p class="chips"><span class="low old" hidden></span>${i.status === 'wish' ? '<span>추천받고 싶은 재료</span>' : ''}${i.gasGroup ? '<span>가스 재료</span>' : ''}<span class="low watch" hidden></span><span class="low few" hidden></span></p>
    <div class="tray" aria-hidden="true"></div>
    <div class="count"><button data-step="-1" aria-label="${esc(i.name)} 1개 빼기">−</button>
      <label><input inputmode="numeric" maxlength="3" autocomplete="off" aria-label="${esc(i.name)} 보유 개수"><span>개</span></label>
      <button data-step="1" aria-label="${esc(i.name)} 1개 더하기">+</button></div>
    <dl><div><dt>보유</dt><dd data-n="owned"></dd></div><div><dt>식단에 잡힌 수</dt><dd data-n="planned"></dd></div><div><dt>남는 수</dt><dd data-n="left"></dd></div></dl>
  </li>`;
}
function renderStock() {
  const rows = stockRows();
  const shape = `stock${JSON.stringify(rows)}`;
  if (shape !== drawn) {
    drawn = shape;
    const groups = [{ id: 'base', label: '매끼 기본' }, ...CATEGORIES]
      .map((c) => [c.label, rows.filter((i) => i.category === c.id && i.status !== 'excluded')]);
    groups.push(['제외한 재료', rows.filter((i) => i.status === 'excluded')]);
    view.innerHTML = rows.length
      ? `${preview()}<div id="low"></div><div class="row"><button class="btn primary" data-add>재료 추가</button><button class="btn" data-cook>만들 큐브</button><button class="btn" data-recommend>추천 보기</button></div>${groups.filter(([, list]) => list.length).map(([name, list]) => `
        <section class="group"><h2>${name} <small>${list.length}가지</small></h2><ul>${list.sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(card).join('')}</ul></section>`).join('')}`
      : `${preview()}<section class="empty"><div class="tray big" aria-hidden="true">${'<i class="off"></i>'.repeat(10)}</div><h2>아직 적어 둔 재료가 없어요</h2><p>냉동실에 있는 큐브를 하나씩 적어 주세요.</p><button class="btn primary" data-add>첫 재료 추가</button></section>`;
  }
  if ($('#low')) $('#low').innerHTML = oldPanel() + lowPanel();
  const trials = activeTrials(data, today);
  for (const el of view.querySelectorAll('.card')) {
    const t = trials.find((x) => x.ingredientId === el.dataset.id);
    $('.watch', el).hidden = !t;
    $('.watch', el).classList.toggle('calm', !t?.bad);
    $('.watch', el).textContent = !t ? '' : t.bad ? '반응 있었음' : t.day ? `지켜보기 ${t.day}일째` : t === trials[0] ? '처음 먹일 재료' : '지켜보기 차례 기다림';
    const s = stockOf(el.dataset.id, data.stockLogs, data.meals);
    const input = $('input', el);
    if (document.activeElement !== input) input.value = Math.max(0, s.owned);
    for (const dd of el.querySelectorAll('[data-n]')) dd.textContent = s[dd.dataset.n];
    $('.tray', el).innerHTML = tray(s.owned);
    const active = el.classList.contains('eating');
    const out = active ? runOutDate(el.dataset.id, data, today) : null;
    const few = active && s.owned <= data.settings.lowStockAt;
    const made = batchesOf(el.dataset.id, data);
    const byDate = [...made.reduce((m, b) => m.set(b.date, (m.get(b.date) ?? 0) + b.count), new Map())];
    $('.dates', el).hidden = !made.length;
    $('.dates', el).textContent = made.length ? `만든 날짜 ${byDate.slice(0, 2).map(([d, n]) => `${d ? koDate(d) : '모름'} ${n}개`).join(', ')}${byDate.length > 2 ? ` 외 ${byDate.length - 2}번` : ''}` : '';
    const days = made[0]?.date ? daysBetween(made[0].date, today) : 0;
    $('.old', el).hidden = days < data.settings.oldAfter;
    $('.old', el).textContent = `가장 오래된 것 ${days}일`;
    $('.few', el).textContent = s.owned < 0 ? '실제 개수를 다시 세어 주세요' : out ? outText(out) : few ? (s.owned ? '얼마 안 남았어요' : '다 떨어졌어요') : '';
    $('.few', el).hidden = !$('.few', el).textContent;
    $('.few', el).classList.toggle('calm', !few);
    $('[data-step="-1"]', el).disabled = s.owned <= 0;
  }
}

// 연달아 누른 + - 는 기록 한 줄로 모은다. 줄 번호는 이 기기만 쓰므로 다른 기기와 겹치지 않는다
const bursts = new Map();
function logStock(ingredientId, change, reason) {
  const now = Date.now();
  let b = bursts.get(ingredientId);
  if (reason !== 'step' || !b || now - b.at > 3000) b = { id: newId(), change: 0 };
  b.change += change;
  b.at = now;
  if (reason === 'step') bursts.set(ingredientId, b); else bursts.delete(ingredientId);
  return { list: 'stockLogs', id: b.id, data: b.change ? { id: b.id, at: now, ingredientId, change: b.change, reason } : null };
}

/* ---------- 재료 추가 · 고치기 ---------- */
const radios = (name, list, now) => list.map((x) => `<label class="pick"><input type="radio" name="${name}" value="${x.id}" ${x.id === now ? 'checked' : ''}><span>${x.label}${x.help ? `<small>${x.help}</small>` : ''}</span></label>`).join('');

function openIngredient(id) {
  const old = data.ingredients.find((i) => i.id === id);
  const trial = data.watch.find((w) => w.id === trialId(id));
  const el = $('#sheet');
  el.innerHTML = `<form novalidate><h2>${old ? '재료 고치기' : '재료 추가'}</h2>
    <label class="field">이름<input name="name" maxlength="20" autocomplete="off" value="${esc(old?.name)}"></label>
    <p class="hint" id="name-hint"></p>
    <fieldset><legend>분류</legend><div class="picks four">${radios('category', CATEGORIES, old?.category)}</div></fieldset>
    <div class="two"><label class="field">1개 무게 (g)<input name="grams" inputmode="decimal" maxlength="5" autocomplete="off" value="${old?.gramsPerCube ?? ''}"></label>
    ${old ? '' : '<label class="field">지금 있는 개수<input name="count" inputmode="numeric" maxlength="3" autocomplete="off" value="0"></label>'}</div>
    ${old ? '' : `<label class="field">만든 날짜<input name="madeOn" type="date" max="${today}" value="${today}"></label>`}
    <fieldset><legend>상태</legend><div class="picks">${radios('status', STATUSES, old?.status ?? 'eating')}</div></fieldset>
    <label class="check"><input type="checkbox" name="trial" ${trial && !trial.ok ? 'checked' : ''}><span>처음 먹이는 재료 (${data.settings.watchDays}일 지켜보기)</span></label>
    <label class="check"><input type="checkbox" name="gas" ${old?.gasGroup ? 'checked' : ''}><span>가스가 차기 쉬운 재료</span></label>
    <label class="check"><input type="checkbox" name="vitc" ${old?.vitaminC ? 'checked' : ''}><span>비타민C가 있는 재료</span></label>
    <p class="error" role="alert"></p>
    <div class="actions"><button type="button" class="btn" data-close>닫기</button><button class="btn primary">저장</button></div>
    ${old ? `<button type="button" class="btn wide" data-react>먹고 난 반응 적기</button>` : ''}
    ${old ? '<button type="button" class="btn danger wide" data-delete>이 재료 삭제</button>' : ''}</form>`;
  const form = $('form', el);
  const f = form.elements;
  const touched = new Set(old ? ['category', 'grams', 'gas', 'vitc'] : []);
  const fillGrams = () => { if (!touched.has('grams') && f.category.value) f.grams.value = defaultGrams(f.category.value, data.settings); };

  form.addEventListener('input', (e) => {
    $('.error', form).textContent = '';
    if (e.target.name !== 'name') {
      touched.add(e.target.name);
      if (e.target.name === 'category') fillGrams();
      return;
    }
    if (old) return;
    const food = lookupFood(f.name.value);
    if (!touched.has('category')) for (const r of f.category) r.checked = r.value === food?.category;
    if (!touched.has('gas')) f.gas.checked = Boolean(food?.gasGroup);
    if (!touched.has('vitc')) f.vitc.checked = Boolean(food?.vitaminC);
    fillGrams();
    $('#name-hint').textContent = !f.name.value.trim() ? '' : food ? '분류와 가스 여부를 채워 뒀어요. 다르면 바꿔 주세요.' : '처음 보는 재료예요. 분류를 골라 주세요.';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const draft = {
      id: old?.id ?? newId(), name: normalizeName(f.name.value), category: f.category.value,
      gramsPerCube: Number(f.grams.value), madeOn: old ? old.madeOn ?? '' : f.madeOn.value, status: f.status.value,
      gasGroup: f.gas.checked, vitaminC: f.vitc.checked,
    };
    const count = old ? 0 : parseCount(f.count.value);
    const problem = f.madeOn?.validity.badInput ? '만든 날짜를 다시 확인해 주세요.'
      : checkIngredient(draft, { ingredients: data.ingredients, settings: data.settings, today: today })
      || (count === null ? '개수는 0~999 사이 숫자로 적어 주세요.' : '');
    if (problem) { $('.error', form).textContent = problem; return; }
    const ops = [{ list: 'ingredients', id: draft.id, data: draft }];
    if (count) ops.push(logStock(draft.id, count, 'first'));
    const tid = trialId(draft.id);
    if (f.trial.checked && !(trial && !trial.ok)) ops.push({ list: 'watch', id: tid, data: { id: tid, kind: 'trial', ingredientId: draft.id, name: draft.name, at: Date.now(), from: today, start: '', ok: false } });
    else if (!f.trial.checked && trial && !trial.ok) ops.push({ list: 'watch', id: tid });
    if (await save(ops)) { el.close(); toast(old ? `${josa(draft.name, '을', '를')} 고쳤어요` : `${draft.name} ${count}개를 적었어요`); }
  });
  $('[data-react]', form)?.addEventListener('click', () => { el.close(); openWatch(id); });
  $('[data-delete]', form)?.addEventListener('click', async () => {
    if (!await ask({ title: `${josa(old.name, '을', '를')} 삭제할까요?`, body: '재고 기록도 함께 지워지고 되돌릴 수 없어요. 잠깐 안 쓰는 거라면 상태를 "제외"로 바꿔 주세요.', ok: '삭제', danger: true })) return;
    const ops = data.stockLogs.filter((l) => l.ingredientId === old.id).map((l) => ({ list: 'stockLogs', id: l.id }));
    for (const list of ['shopping', 'watch']) ops.push(...data[list].filter((r) => r.ingredientId === old.id).map((r) => ({ list, id: r.id })));
    bursts.delete(old.id);
    if (await save([...ops, { list: 'ingredients', id: old.id }])) { el.close(); toast(`${josa(old.name, '을', '를')} 삭제했어요`); }
  });
  el.showModal();
  if (!old) f.name.focus();
}

/* ---------- 설정 ---------- */
const NUMBERS = [
  ['meatGrams', '고기 큐브', 'g', 1, 200],
  ['proteinGrams', '두부·닭고기 큐브', 'g', 1, 200], ['vegGrams', '채소 등 나머지 큐브', 'g', 1, 200],
  ['minTotal', '가장 적게', 'g', 1, 999], ['maxTotal', '가장 많이', 'g', 1, 999],
  ['lowStockAt', '몇 개 남으면 알릴까요?', '개', 0, 99],
  ['oldAfter', '만든 지 며칠이면 알릴까요?', '일', 1, 180],
  ['watchDays', '새 재료는 며칠 지켜볼까요?', '일', 1, 14],
];
const ROW_FOOD = { meatGrams: '소고기', proteinGrams: '두부', vegGrams: '당근' };
const numberRow = (key) => {
  const [, name, unit] = NUMBERS.find((n) => n[0] === key);
  return `<label class="line"><span>${key.endsWith('Grams') ? foodIcon(ROW_FOOD[key]) : ''}${name}</span><span class="num"><input data-number="${key}" inputmode="numeric" maxlength="3" autocomplete="off">${unit}</span></label>`;
};
function renderSettings() {
  const s = data.settings;
  const shape = `settings${JSON.stringify([s.pairRules, s.bases.map((b) => b.id)])}`;
  if (shape !== drawn) {
    drawn = shape;
    view.innerHTML = `<div class="settings">
      <section class="panel"><h2>아기</h2><label class="line">생년월일<input type="date" data-birth max="${today}"></label><p class="hint" id="age"></p></section>
      <section class="panel"><h2>알림</h2><p id="push-text"></p><button class="btn primary wide" id="push-on">이 기기에서 알림 받기</button><button class="btn wide" id="push-off">이 기기 알림 끄기</button></section>
      <section class="panel"><h2>한 끼 무게</h2><h3>매끼 기본으로 넣는 것</h3>
        ${s.bases.map((b) => `<div class="base-row" data-base="${esc(b.id)}"><input data-base-name maxlength="20" autocomplete="off" aria-label="이름"><span class="num"><input data-base-grams inputmode="numeric" maxlength="3" autocomplete="off" aria-label="${esc(b.name)} 무게">g</span><button class="btn small" data-base-del aria-label="${esc(b.name)} 빼기">빼기</button><label class="check"><input type="checkbox" data-base-count><span>냉동 큐브 개수도 세기</span></label></div>`).join('') || '<p class="hint">넣어 둔 것이 없어요. 큐브만으로 총량을 맞춰요.</p>'}
        <form id="base-add" class="base-add" novalidate><label class="field">추가할 것<input name="name" maxlength="20" autocomplete="off"></label><label class="field">무게 (g)<input name="grams" inputmode="numeric" maxlength="3" autocomplete="off"></label><button class="btn">추가</button><p class="error" role="alert"></p></form>
        <h3>큐브 1개 무게</h3>${['meatGrams', 'proteinGrams', 'vegGrams'].map(numberRow).join('')}<h3>한 끼 총량</h3>${['minTotal', 'maxTotal'].map(numberRow).join('')}
        <div class="result" id="result" role="status"></div><p class="hint">큐브 무게를 바꿔도 이미 적어 둔 재료는 그대로예요. 재료마다 따로 고칠 수 있어요.</p></section>
      <section class="panel"><h2>고기 먹는 끼니</h2><div class="picks three">${radios('meatSlot', SLOTS)}</div></section>
      <section class="panel"><h2>재고</h2>${numberRow('lowStockAt')}${numberRow('oldAfter')}</section>
      <section class="panel"><h2>새 재료</h2>${numberRow('watchDays')}<p class="hint">지켜보는 동안에는 다른 새 재료를 식단에 넣지 않아요.</p></section>
      <section class="panel"><h2>큐브 만드는 날</h2><div class="picks four">${radios('cookDay', COOK_DAYS)}</div><p class="hint">그날 달력에 만들 큐브를 알려 줘요.</p></section>
      <section class="panel"><h2>같이 안 넣는 조합</h2><p class="hint">흔히 알려진 음식 궁합이에요. 먹으면 위험하다는 뜻은 아니에요.</p>
        <ul class="pairs">${s.pairRules.map((r, n) => `<li><div><b>${esc(r.a)} + ${esc(r.b)}</b><small>${esc(r.reason)}</small></div><button class="btn small" data-unpair="${n}" aria-label="${esc(r.a)}와 ${esc(r.b)} 조합 빼기">빼기</button></li>`).join('') || '<li>정해 둔 조합이 없어요.</li>'}</ul>
        <form id="pair" class="pair" novalidate><label class="field">재료 하나<input name="a" maxlength="20" autocomplete="off"></label><label class="field">같이 안 넣을 재료<input name="b" maxlength="20" autocomplete="off"></label><label class="field full">이유 (안 적어도 돼요)<input name="reason" maxlength="60" autocomplete="off"></label><p class="error full" role="alert"></p><button class="btn full">조합 추가</button></form></section>
      <section class="panel"><h2>백업</h2><p class="hint">재료, 재고, 식단, 살 것, 반응 기록, 설정을 파일 하나로 저장해요. 생년월일도 들어 있으니 다른 사람에게 보내지 마세요.</p>
        <div class="stack"><button class="btn primary" data-export>백업 파일 저장</button><label class="btn file">백업 파일 불러오기<input type="file" accept=".json,application/json" data-import></label></div></section>
      <section class="panel"><h2>함께 보기</h2>${code
    ? '<p>아래 링크를 폰과 태블릿에서 열면 같은 기록이 보여요. 링크를 받은 사람은 누구나 보고 고칠 수 있으니 가족에게만 보내 주세요.</p><button class="btn primary wide" data-share>공유 링크 보내기</button>'
    : '<p>지금은 둘러보기라 함께 볼 기록이 없어요.</p>'}</section>
      <p class="foot">식단 정리를 돕는 앱이에요. 알레르기나 성장이 걱정되면 소아과에 물어보세요.</p></div>`;
  }
  const put = (el, value) => { if (document.activeElement !== el) el.value = value; };
  for (const el of view.querySelectorAll('[data-number]')) put(el, s[el.dataset.number]);
  put($('[data-birth]'), s.birthDate);
  for (const row of view.querySelectorAll('[data-base]')) {
    const b = s.bases.find((x) => x.id === row.dataset.base);
    put($('[data-base-name]', row), b.name); put($('[data-base-grams]', row), b.grams); $('[data-base-count]', row).checked = Boolean(b.count);
  }
  for (const key of ['meatSlot', 'cookDay']) for (const r of view.querySelectorAll(`[name="${key}"]`)) r.checked = r.value === s[key];
  const [text, button] = pushText();
  $('#push-text').textContent = text;
  $('#push-on').hidden = button !== 'on';
  $('#push-off').hidden = button !== 'off';
  const age = ageInMonths(s.birthDate, today);
  $('#age').textContent = age === null ? '생년월일을 넣으면 개월수를 계산해요.' : `지금 ${age}개월이에요.`;
  $('#result').innerHTML = [['고기 끼니', s.meatGrams], ['두부·닭 끼니', s.proteinGrams], ['채소만 끼니', 0]].map(([name, grams]) => {
    const list = vegCounts(s, grams);
    return `<p class="${list.length ? '' : 'bad'}"><span>${name}</span><b>${list.length ? list.map((v) => `채소 ${v.count}개, ${v.total}g`).join(' 또는 ') : `${s.minTotal}~${s.maxTotal}g에 맞는 채소 개수가 없어요`}</b></p>`;
  }).join('');
}
const saveSettings = (patch) => save([{ list: 'settings', data: patch }]);
const vegText = (s) => { const n = vegCounts(s, s.proteinGrams).map((v) => v.count); return n.length ? `${n.join('~')}개` : ''; };
/** 기본 항목을 바꾼다. 그 바람에 채소 개수가 달라지면 총량도 바꿀지 묻는다 */
async function saveBases(bases, text) {
  const s = data.settings;
  const next = { ...s, bases };
  const diff = Math.round(baseGramsOf(next) - baseGramsOf(s));
  if (!await save([{ list: 'settings', data: { bases } }])) return false;
  const range = { minTotal: s.minTotal + diff, maxTotal: s.maxTotal + diff };
  const [was, now] = [vegText(s), vegText(next)];
  if (diff && was && was !== now && range.minTotal > 0 && range.maxTotal <= 999
    && await ask({ title: '한 끼 총량도 바꿀까요?', body: `지금 총량 ${s.minTotal}~${s.maxTotal}g을 그대로 두면 ${now ? `한 끼 채소가 ${was}에서 ${now}로 바뀌어요` : '맞는 채소 개수가 없어요'}. ${range.minTotal}~${range.maxTotal}g으로 바꾸면 채소 수는 그대로예요.`, ok: '총량 바꾸기', cancel: '그대로 두기' })) await saveSettings(range);
  else if (text) toast(text, { label: '되돌리기', run: () => saveSettings({ bases: s.bases }) });
  return true;
}
async function addBase(form) {
  const name = normalizeName(form.elements.name.value);
  const grams = parseCount(form.elements.grams.value);
  const list = data.settings.bases;
  const problem = !name ? '이름을 적어 주세요.' : list.some((b) => b.name === name) ? '이미 있어요.' : !grams || grams > 300 ? '무게는 1~300 사이 숫자로 적어 주세요.' : isHoneyBlocked(name);
  $('.error', form).textContent = problem;
  if (problem) return;
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  await saveBases([...list, { id: `base-${newId()}`, name, grams, count: false }], `${josa(name, '을', '를')} 넣었어요`);
}
// 꿀은 돌 전에 안 되므로 재료 추가와 같은 검사를 거친다
const isHoneyBlocked = (name) => checkIngredient({ name, category: 'etc', gramsPerCube: 1 }, { ingredients: [], settings: data.settings, today });

/* ---------- 백업 ---------- */
function exportBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(makeBackup(data, today), null, 1)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `이유식달력_백업_${today}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function importBackup(file) {
  let next;
  try { next = readBackup(await file.text()); } catch (e) { toast(e.message); return; }
  const ok = await ask({
    title: '이 백업으로 바꿀까요?', danger: true, ok: '백업으로 바꾸기',
    body: `백업에는 재료 ${next.ingredients.length}가지, 식단 ${next.meals.length}끼${next.shopping ? `, 살 것 ${next.shopping.length}개` : ''}가 있어요. 지금 있는 재료 ${data.ingredients.length}가지와 식단 ${data.meals.length}끼${next.shopping ? `, 살 것 ${data.shopping.length}개` : ''}는 사라져요.`,
  });
  if (!ok) return;
  next.shopping ??= data.shopping;
  next.watch ??= data.watch;
  next.push = data.push;
  bursts.clear();
  try { await store.replaceAll(next); toast('백업을 불러왔어요'); } catch (e) { showError(e); }
}

/* ---------- 누르기 ---------- */
document.addEventListener('dblclick', (e) => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; render(true); scrollTo(0, 0); }
  else if ('add' in d) openIngredient();
  else if ('dates' in d) openDates(b.closest('.card').dataset.id);
  else if ('edit' in d) openIngredient(b.closest('.card').dataset.id);
  else if ('close' in d) b.closest('dialog').close();
  else if (d.step) {
    const { id } = b.closest('.card').dataset;
    const { owned } = stockOf(id, data.stockLogs, data.meals);
    const next = owned + Number(d.step);
    if (next >= 0 && next <= 999) save([logStock(id, Number(d.step), 'step')]);
  } else if (d.unpair) saveSettings({ pairRules: data.settings.pairRules.filter((_, n) => n !== Number(d.unpair)) });
  else if ('export' in d) exportBackup();
  else if (d.buy) buy(d.buy);
  else if (d.want) want(d.want);
  else if ('cook' in d) openCook();
  else if (b.id === 'push-on' || b.id === 'push-off') togglePush(b.id === 'push-on');
  else if (d.watch) openWatch(d.watch);
  else if (d.watchOk) endWatch(d.watchOk);
  else if (d.ate) save([{ list: 'meals', id: d.meal, data: { ...data.meals.find((m) => m.id === d.meal), ate: d.ate } }]);
  else if ('baseDel' in d) { const { base } = b.closest('[data-base]').dataset; saveBases(data.settings.bases.filter((x) => x.id !== base), '뺐어요. 이미 짠 식단은 다시 짜야 바뀌어요.'); }
  else if (d.noteDel) dropNote(d.noteDel);
  else if (b.id === 'ai-open') openChat({ data: () => data, today: () => today });
  else if (d.unbuy) unbuy(d.unbuy);
  else if (d.shopDel) dropShop(data.shopping.filter((r) => r.id === d.shopDel), '목록에서 지웠어요');
  else if ('shopClear' in d) dropShop(data.shopping.filter((r) => r.done && !r.ingredientId), '산 것을 비웠어요');
  else if ('recommend' in d) openRecommend();
  else if ('plan' in d) openPlan();
  else if ('keep' in d) saveSettings({ planMark: planMark(data) });
  else if (d.month) { month = addMonths(month, Number(d.month)); render(); }
  else if (d.stat) { statMonth = addMonths(statMonth, Number(d.stat)); render(); }
  else if (d.date) { openDate = d.date; drawDay(); $('#day').showModal(); }
  else if (d.change) openChange(d.change);
  else if (d.done) complete([data.meals.find((m) => m.id === d.done)], '먹었어요로 적었어요');
  else if (d.undone) save([{ list: 'meals', id: d.undone, data: (({ ate, ...m }) => ({ ...m, status: 'planned' }))(data.meals.find((m) => m.id === d.undone)) }]);
  else if (d.missed) miss([d.missed]);
  else if (d.dayall) complete(openMeals(d.dayall), d.dayall === today ? '오늘 이유식을 모두 완료했어요' : `${koDate(d.dayall)} 이유식을 모두 완료했어요`);
  else if (d.daymissed) miss(openMeals(d.daymissed).map((m) => m.id));
  else if ('share' in d) shareLink();
});
async function shareLink() {
  const url = `${location.origin}${location.pathname}#k=${code}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: '이유식 달력', url });
    else { await navigator.clipboard.writeText(url); toast('공유 링크를 복사했어요'); }
  } catch (e) { if (e.name !== 'AbortError') toast('주소창의 주소를 그대로 복사해 보내 주세요.'); }
}
view.addEventListener('change', async (e) => {
  const el = e.target;
  const d = el.dataset;
  const row = el.closest('.card');
  if (row) {
    const { owned } = stockOf(row.dataset.id, data.stockLogs, data.meals);
    const n = parseCount(el.value);
    if (n === null) { toast('개수는 0~999 사이 숫자로 적어 주세요.'); el.value = Math.max(0, owned); } else if (n !== owned) save([logStock(row.dataset.id, n - owned, 'edit')]);
  } else if (d.number) {
    const [key, , unit, min, max] = NUMBERS.find((x) => x[0] === d.number);
    const n = parseCount(el.value);
    if (n === null || n < min || n > max) { toast(`${min}~${max}${unit} 사이 숫자로 적어 주세요.`); el.value = data.settings[key]; } else saveSettings({ [key]: n });
  } else if ('birth' in d) {
    if (el.value && (!isDate(el.value) || el.value > today)) { toast('생년월일을 다시 확인해 주세요.'); el.value = data.settings.birthDate; } else saveSettings({ birthDate: el.value });
  } else if (el.closest('[data-base]')) {
    const { base } = el.closest('[data-base]').dataset;
    const old = data.settings.bases.find((x) => x.id === base);
    const name = normalizeName(el.value);
    const n = parseCount(el.value);
    const patch = 'baseCount' in d ? { count: el.checked } : 'baseName' in d ? { name } : { grams: n };
    const problem = 'baseName' in d ? (!name ? '이름을 적어 주세요.' : data.settings.bases.some((x) => x !== old && x.name === name) ? '이미 있어요.' : isHoneyBlocked(name)) : 'baseGrams' in d && (!n || n > 300) ? '1~300g 사이 숫자로 적어 주세요.' : '';
    if (problem) { toast(problem); el.value = 'baseName' in d ? old.name : old.grams; } else saveBases(data.settings.bases.map((x) => (x === old ? { ...x, ...patch } : x)));
  } else if (el.name === 'meatSlot' || el.name === 'cookDay') saveSettings({ [el.name]: el.value });
  else if ('import' in d && el.files[0]) { const file = el.files[0]; await importBackup(file); el.value = ''; }
});
view.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.count input, [data-number], [data-base] input')) e.target.blur(); });
view.addEventListener('focusin', (e) => { if (e.target.matches('.count input, [data-number]')) e.target.select(); });
view.addEventListener('submit', (e) => {
  if (e.target.id === 'shop-add') { e.preventDefault(); addShop(e.target); return; }
  if (e.target.id === 'base-add') { e.preventDefault(); addBase(e.target); return; }
  if (e.target.id !== 'pair') return;
  e.preventDefault();
  const f = e.target.elements;
  const [a, b] = [normalizeName(f.a.value), normalizeName(f.b.value)];
  const same = data.settings.pairRules.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
  const problem = !a || !b ? '재료 이름을 둘 다 적어 주세요.' : a === b ? '서로 다른 재료를 적어 주세요.' : same ? '이미 있는 조합이에요.' : '';
  if (problem) { $('.error', e.target).textContent = problem; return; }
  saveSettings({ pairRules: [...data.settings.pairRules, { a, b, reason: f.reason.value.trim() }] });
});

/* ---------- 알림 ---------- */
const devices = () => (data.push ?? []).filter((d) => d.kind === 'sub');
let sharing;
/** 떨어진 재료 목록을 저장소에 적어 둔다. 켠 기기가 있을 때만, 바뀌었을 때만 */
function shareAlerts() {
  clearTimeout(sharing);
  if (!code || !data || sync.pending || !sync.fromServer || !devices().length) return;
  sharing = setTimeout(() => {
    const rows = JSON.stringify(alertRows(data, today));
    if (data.push.find((d) => d.id === 'now')?.rows !== rows) save([{ list: 'push', id: 'now', data: { id: 'now', kind: 'now', rows } }]);
  }, 1500);
}
function pushText() {
  if (!code) return ['둘러보기에서는 켤 수 없어요.', ''];
  if (!canPush()) return ['아이폰과 아이패드는 사파리의 공유 단추에서 "홈 화면에 추가"를 누르고, 그 앱에서 켜 주세요.', ''];
  if (Notification.permission === 'denied') return ['이 기기에서 알림이 막혀 있어요. 기기 설정의 알림에서 이유식 달력을 허용해 주세요.', ''];
  if (!pushOn()) return ['재료가 떨어지거나 큐브가 오래되면 앱을 닫아 둬도 알려 줘요. 기기마다 한 번씩 켜 주세요.', 'on'];
  const checked = data.push.find((d) => d.id === 'sent')?.checked;
  const stuck = checked && Date.now() - checked > 36 * 36e5;
  return [stuck ? '하루 넘게 알림 확인이 멈춰 있어요. 만든 사람에게 알려 주세요.' : '이 기기에서 켜져 있어요. 떨어진 뒤 20분에서 1시간쯤 안에 와요. 밤 10시부터 아침 7시까지는 모았다가 아침에 보내요.', 'off'];
}
async function togglePush(on) {
  try {
    const op = on ? await turnOn() : await turnOff();
    if (!op) toast('알림이 허용되지 않았어요.');
    else if (await save([op])) toast(on ? '알림을 켰어요. 잠시 뒤 확인 알림이 한 번 와요.' : '이 기기의 알림을 껐어요');
  } catch (e) { console.error(e); toast('알림을 바꾸지 못했어요. 앱을 껐다 켠 뒤 다시 눌러 주세요.'); }
  render();
}

/* ---------- 시작 ---------- */
let repaired = false;
function onData(next) {
  data = next;
  render();
  shareAlerts();
  if (!repaired && code) { repaired = true; repair(data.push).then((ops) => ops.length && save(ops)).catch(console.error); }
}
function showGate(title, text) {
  data = null;
  store = null;
  $('#tabs').hidden = true;
  $('#nag').hidden = true;
  $('#ai-open').hidden = true;
  renderSync();
  view.innerHTML = `<form class="gate panel" novalidate><h2>${title}</h2><p>${text}</p><label class="field">공유 링크 붙여 넣기<input name="link" autocomplete="off"></label><p class="error" role="alert"></p><button class="btn primary wide">열기</button></form>`;
  $('form', view).addEventListener('submit', (e) => {
    e.preventDefault();
    const next = parseCode(e.target.elements.link.value);
    if (!next) { $('.error', view).textContent = '링크 끝까지 모두 복사했는지 확인해 주세요.'; return; }
    rememberCode(next);
    location.reload();
  });
}
function addAppFiles() {
  // 아이폰은 시작 주소를 따로 주면 공유 코드가 빠지므로, 지금 주소 그대로 홈 화면에 추가되게 둔다
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!apple) document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: 'manifest.webmanifest' }));
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const hadOld = Boolean(sw.controller); // 처음 연 기기는 새 판이 아니라 첫 설치다
  sw.addEventListener('controllerchange', () => { if (hadOld) { newVersion = true; applyUpdate(); } });
  sw.register('sw.js').then((reg) => {
    const check = () => { applyUpdate(); if (!document.hidden && navigator.onLine) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', check);
    addEventListener('pageshow', check);
    setInterval(check, 600000);
  }).catch(console.error);
}
// 홈 화면 앱은 새로고침이 없어서 새 판이 나오면 스스로 다시 연다. 창을 열었거나 글자를 적는 중이면 기다린다
let newVersion = false;
function applyUpdate() {
  if (newVersion && !$('dialog[open]') && !document.activeElement?.matches('input')) location.reload();
}
document.addEventListener('close', () => setTimeout(applyUpdate, 300), true);
document.addEventListener('focusout', () => setTimeout(applyUpdate, 300));
$('#reload').addEventListener('click', () => location.reload());
async function start() {
  addAppFiles();
  holidays = await fetch('js/holidays.json').then((r) => r.json()).catch(() => holidays);
  const test = location.hostname === 'localhost' && new URLSearchParams(location.search).get('emulator');
  const config = test ? { projectId: 'demo-baby', apiKey: 'demo', emulator: Number(test) } : firebaseConfig;
  const handlers = { onData, onSync(next) { sync = next; renderSync(); shareAlerts(); } };
  if (!config) { store = openMemoryStore(demoData(today), handlers); return; }
  code = currentCode();
  if (!code) { showGate('공유 링크로 열어 주세요', '이 주소만으로는 기록이 보이지 않아요. 가족에게 받은 링크를 열거나 아래에 붙여 넣어 주세요.'); return; }
  rememberCode(code);
  store = await openCloudStore(config, code, {
    ...handlers,
    onError(e) {
      if (e?.code !== 'permission-denied') { showError(e); return; }
      rememberCode('');
      showGate('이 링크로는 열 수 없어요', '링크가 잘렸거나 바뀌었어요. 처음 받은 링크를 다시 확인해 주세요.');
    },
  });
}
function wake() { // 밤새 켜 둔 태블릿도 날짜가 바뀌면 오늘로 넘어간다
  const now = todayInSeoul();
  if (now === today) return;
  today = now;
  month = now.slice(0, 7);
  render(true);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
setInterval(wake, 60000);
addEventListener('hashchange', () => { const next = parseCode(location.hash); if (firebaseConfig && next && next !== code) location.reload(); });
start().catch((e) => {
  console.error(e);
  view.innerHTML = '<section class="empty"><h2>앱을 열지 못했어요</h2><p>인터넷 연결을 확인하고 새로고침해 주세요.</p></section>';
});
