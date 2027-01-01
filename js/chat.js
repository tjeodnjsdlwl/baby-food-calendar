// 오른쪽 아래 AI 단추. Claude API 키는 이 기기에만 두고, 공유 기록이나 백업에는 넣지 않는다
import { GUIDE, recordText } from './ask.js';

const KEY = 'baby-food-calendar-ai-key';
const MODEL = 'claude-opus-5-6';
const el = document.querySelector('#ai');
const $ = (sel) => el.querySelector(sel);
let Sdk = null;
let source = null; // 지금 기록을 읽는 함수
let messages = []; // API 로 보내는 대화. 앞부분은 고치지 않고 뒤에만 붙인다
let sent = ''; // 이 대화에서 마지막으로 알려 준 기록
let system = '';
let running = null;

async function client(apiKey) {
  Sdk ??= (await import('./vendor/anthropic.js')).default;
  return new Sdk({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 }); // 키는 페이지 코드가 아니라 주인이 자기 기기에 직접 넣은 것
}
function why(e) {
  if (Sdk) {
    if (e instanceof Sdk.APIUserAbortError) return '답을 멈췄어요.';
    if (e instanceof Sdk.AuthenticationError) return '키가 맞지 않아요. 아래 "키 바꾸기"에서 다시 넣어 주세요.';
    if (e instanceof Sdk.PermissionDeniedError) return '이 키로는 쓸 수 없어요. Claude Console에서 키를 확인해 주세요.';
    if (e instanceof Sdk.RateLimitError) return '지금은 너무 많이 물어봤어요. 잠시 뒤 다시 물어봐 주세요.';
    if (e instanceof Sdk.BadRequestError) return `Claude가 요청을 받지 않았어요. 크레딧이 남았는지 확인해 주세요. (${e.error?.error?.message ?? e.message})`;
    if (e instanceof Sdk.APIConnectionError) return '연결하지 못했어요. 인터넷을 확인해 주세요.';
    if (e instanceof Sdk.APIError) return 'Claude가 잠시 답하지 못해요. 조금 뒤 다시 물어봐 주세요.';
  }
  console.error(e);
  return '연결하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.';
}

function drawSetup() {
  el.innerHTML = `<form novalidate><h2 id="ai-title">AI 연결하기</h2><p>Claude API 키를 한 번만 넣으면 여기서 바로 물어볼 수 있어요.</p>
    <ol class="steps"><li><a href="https://claude.ai/settings/billing" target="_blank" rel="noopener">claude.ai 결제 설정</a>에서 API 크레딧을 연결해요. Max 요금제에 들어 있어요.</li><li><a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Claude Console</a>에서 API 키를 만들어 복사해요.</li><li>아래에 붙여 넣어요.</li></ol>
    <label class="field">API 키<input name="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <p class="hint">키는 이 기기에만 저장돼요. 다른 기기에서도 쓰려면 그 기기에서 한 번 더 넣어 주세요.</p><p class="error" role="alert"></p>
    <div class="actions"><button type="button" class="btn" data-close>닫기</button><button class="btn primary">연결</button></div></form>`;
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = e.target.elements.key.value.trim();
    const error = $('.error');
    if (!/^sk-ant-[\w-]{10,}$/.test(key) || key.startsWith('sk-ant-admin')) { error.textContent = 'sk-ant- 로 시작하는 API 키를 끝까지 붙여 넣어 주세요.'; return; }
    const b = $('.btn.primary');
    b.disabled = true;
    error.textContent = '확인하는 중이에요';
    try { await (await client(key)).models.retrieve(MODEL); localStorage.setItem(KEY, key); reset(); drawChat(); } catch (x) { error.textContent = x instanceof (Sdk?.AuthenticationError ?? Error) ? '키가 맞지 않아요. 다시 복사해 주세요.' : why(x); b.disabled = false; }
  });
}
function reset() { running?.abort(); running = null; messages = []; sent = ''; system = ''; }

const EXAMPLES = ['이번 주에 뭘 더 만들면 좋을까?', '새로 먹여 볼 재료 추천해 줘', '요즘 식단에 부족한 게 있을까?'];
function bubble(kind, text = '') {
  const p = Object.assign(document.createElement('p'), { className: `say ${kind}`, textContent: text });
  $('.talk').append(p);
  p.scrollIntoView({ block: 'end' });
  return p;
}
function drawChat() {
  el.innerHTML = `<div class="ai-head"><h2 id="ai-title">AI에게 묻기</h2><button class="btn small" data-new>새로 묻기</button><button class="btn small" data-close>닫기</button></div>
    <p class="hint">개월수, 재고, 식단, 반응 기록이 질문과 함께 Claude로 가요. 생년월일은 안 보내요. AI는 틀릴 수 있으니 아픈 증상은 소아과에 물어보세요. <button class="link" data-rekey>키 바꾸기</button></p>
    <div class="talk"></div><div class="examples">${EXAMPLES.map((t) => `<button class="btn small" data-example>${t}</button>`).join('')}</div>
    <form class="ai-ask" novalidate><label class="sr" for="ai-q">질문</label><textarea id="ai-q" rows="2" maxlength="1000"></textarea><button class="btn primary">보내기</button></form>`;
  const q = $('textarea');
  $('form').addEventListener('submit', (e) => { e.preventDefault(); if (running) running.abort(); else send(q.value.trim()); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); if (!running) send(q.value.trim()); } });
}
el.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('example' in b.dataset) send(b.textContent);
  else if ('new' in b.dataset) { reset(); drawChat(); }
  else if ('rekey' in b.dataset) { reset(); localStorage.removeItem(KEY); drawSetup(); }
});

async function send(text) {
  if (!text || running) return;
  const q = $('textarea');
  const button = $('.ai-ask .btn');
  const record = recordText(source.data(), source.today());
  const turn = [{ role: 'user', content: text }];
  const first = !messages.length;
  if (first) system = `${GUIDE}\n\n${record}`;
  else if (record !== sent) turn.push({ role: 'system', content: `기록이 바뀌었습니다. 이제 이 기록을 쓰세요.\n\n${record}` });
  $('.examples').hidden = true;
  q.value = '';
  bubble('me', text);
  const out = bubble('ai wait', '생각하는 중이에요');
  button.textContent = '멈추기';
  const mine = { abort() { this.stopped = true; this.stream?.abort(); } };
  running = mine;
  let got = '';
  try {
    const api = await client(localStorage.getItem(KEY));
    if (mine.stopped) throw new Sdk.APIUserAbortError();
    mine.stream = api.beta.messages.stream({
      model: MODEL, max_tokens: 16000, system, messages: [...messages, ...turn], output_config: { effort: 'low' },
      cache_control: { type: 'ephemeral' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    });
    mine.stream.on('text', (t) => { got += t; out.classList.remove('wait'); out.textContent = got; out.scrollIntoView({ block: 'end' }); });
    const done = await mine.stream.finalMessage();
    if (done.stop_reason === 'refusal') { out.className = 'say ai bad'; out.textContent = '이 질문에는 답할 수 없대요. 다르게 물어봐 주세요.'; return; }
    messages = [...messages, ...turn, { role: 'assistant', content: done.content }];
    sent = record;
    if (done.stop_reason === 'max_tokens') bubble('ai bad', '답이 길어서 중간에 끊겼어요.');
  } catch (e) {
    out.classList.remove('wait');
    if (got) bubble('ai bad', why(e)); else { out.classList.add('bad'); out.textContent = why(e); }
    if (el.contains(q) && !q.value) q.value = text; // 다시 보낼 수 있게 질문을 남긴다
  } finally {
    if (running === mine) running = null;
    button.textContent = '보내기';
  }
}

export function openChat(next) {
  source = next;
  if (!localStorage.getItem(KEY)) drawSetup(); else if (!$('.talk')) drawChat();
  el.showModal();
}
