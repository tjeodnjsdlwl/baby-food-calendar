// GitHub Actions 가 낮 동안 20분마다 돌린다. 새로 떨어진 재료가 있을 때만 알림을 보낸다.
// 기록은 공개되므로 공유 코드 · 주소 · 재료 이름은 절대 찍지 않는다
import { pathToFileURL } from 'node:url';
import { pickAlerts } from '../js/alerts.js';
import { todayInSeoul } from '../js/logic.js';

const read = (v) => ('arrayValue' in v ? (v.arrayValue.values ?? []).map(read) : 'mapValue' in v ? fields(v.mapValue.fields) : 'integerValue' in v ? Number(v.integerValue) : 'nullValue' in v ? null : Object.values(v)[0]);
const fields = (f) => Object.fromEntries(Object.entries(f ?? {}).map(([k, v]) => [k, read(v)]));
const value = (v) => (Array.isArray(v) ? { arrayValue: { values: v.map(value) } } : typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v });

export async function run({ base, key, code, send, now = Date.now() }) {
  const call = async (path, init) => {
    const res = await fetch(`${base}/rooms/${code}/push${path}${path.includes('?') ? '&' : '?'}key=${key}`, init).catch(() => { throw new Error('저장소에 연결하지 못함'); });
    if (!res.ok && res.status !== 404) throw new Error(`저장소 응답 ${res.status}`);
    return res.status === 404 ? {} : res.json();
  };
  const patch = (id, data) => call(`/${id}?${Object.keys(data).map((k) => `updateMask.fieldPaths=${k}`).join('&')}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, value(v)])) }) });
  const docs = ((await call('?pageSize=100')).documents ?? []).map((d) => ({ ...fields(d.fields), id: d.name.split('/').at(-1) }));
  const subs = docs.filter((d) => d.kind === 'sub');
  const state = docs.find((d) => d.id === 'sent') ?? {};
  const result = { 기기: subs.length, 보냄: 0, 실패: 0 };
  if (!subs.length) return result;
  const rows = JSON.parse(docs.find((d) => d.id === 'now')?.rows ?? '[]');
  const sent = state.keys ?? [];
  const { keys, text, now: all } = pickAlerts(rows, sent, todayInSeoul(new Date(now)));
  for (const s of subs) {
    const message = s.hello ? { title: '알림이 연결됐어요', body: all || '재료가 떨어지면 여기로 알려 드려요.' } : text && { title: '이유식 재료를 확인해 주세요', body: text };
    if (!message) continue;
    try {
      await send({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message));
      result.보냄 += 1;
      if (s.hello) await patch(s.id, { hello: 0 });
    } catch (e) {
      result.실패 += 1;
      result.응답 = e?.statusCode ?? '연결 실패';
      if (e?.statusCode === 404 || e?.statusCode === 410) await call(`/${s.id}`, { method: 'DELETE' }); // 알림을 껐거나 앱을 지운 기기
    }
  }
  const delivered = !text || result.보냄 > 0; // 모두 실패했으면 다음에 다시 보낸다
  if (delivered && JSON.stringify(keys) !== JSON.stringify(sent)) await patch('sent', { kind: 'sent', keys });
  if (now - (state.checked ?? 0) > 3 * 36e5) await patch('sent', { kind: 'sent', checked: now }); // 앱에서 알림이 살아 있는지 보여 주는 데 쓴다
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { SHARE_CODE: code, VAPID_PRIVATE } = process.env;
    if (!code || !VAPID_PRIVATE) throw new Error('비밀 값이 없음');
    const [webpush, { firebaseConfig: f }, { VAPID_PUBLIC }] = await Promise.all([import('web-push'), import('../js/firebase-config.js'), import('../js/push.js')]);
    webpush.setVapidDetails('https://github.com/tjeodnjsdlwl/baby-food-calendar', VAPID_PUBLIC, VAPID_PRIVATE.trim());
    const result = await run({ base: `https://firestore.googleapis.com/v1/projects/${f.projectId}/databases/(default)/documents`, key: f.apiKey, code: code.trim(), send: (sub, text) => webpush.sendNotification(sub, text, { TTL: 86400, urgency: 'high' }) });
    console.log(JSON.stringify(result));
  } catch (e) {
    console.log('멈춤:', /^(저장소|비밀)/.test(e?.message) ? e.message : e?.name ?? '알 수 없음');
    process.exitCode = 1;
  }
}
