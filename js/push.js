// 이 기기에서 알림 켜고 끄기. 보내는 일은 push/send.mjs 가 한다
export const VAPID_PUBLIC = 'BJ25ePqcC6b7dCnmruGkv7Xf_vIKq6P9lYJIRwKSK8N10HZocFczW4u1WhDao-f7hMkG46GWjV_lwnSCmgZobz4';
const KEY = 'baby-food-calendar-push';
export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const pushOn = () => canPush() && Notification.permission === 'granted' && Boolean(localStorage.getItem(KEY));
const bytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function docOf(sub, hello) {
  const { endpoint, keys } = sub.toJSON();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));
  const id = `sub_${[...hash.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  return { list: 'push', id, data: { id, kind: 'sub', endpoint, p256dh: keys.p256dh, auth: keys.auth, hello } };
}
async function subscribe() {
  const reg = await navigator.serviceWorker.ready;
  return await reg.pushManager.getSubscription() ?? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(VAPID_PUBLIC) });
}
/** 누른 자리에서 바로 불러야 기기가 허락 창을 띄운다. 저장할 기록을 돌려준다 */
export async function turnOn() {
  if (await Notification.requestPermission() !== 'granted') return null;
  const op = await docOf(await subscribe(), 1);
  localStorage.setItem(KEY, op.id);
  return op;
}
export async function turnOff() {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  await sub?.unsubscribe();
  const id = localStorage.getItem(KEY);
  localStorage.removeItem(KEY);
  return { list: 'push', id };
}
/** 기기가 알림 주소를 바꿨거나 기록이 지워졌으면 다시 적는다 */
export async function repair(docs) {
  if (!pushOn()) return [];
  const before = localStorage.getItem(KEY);
  const op = await docOf(await subscribe(), 0);
  if (op.id === before && docs.some((d) => d.id === op.id)) return [];
  localStorage.setItem(KEY, op.id);
  return [op, ...(before !== op.id && docs.some((d) => d.id === before) ? [{ list: 'push', id: before }] : [])];
}
