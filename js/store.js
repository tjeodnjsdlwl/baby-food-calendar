// 저장소. 공유 링크 안의 비밀 코드가 곧 기록이 있는 자리(rooms/코드)다.
//   write(ops)     바로 저장. 오프라인이면 연결될 때 보낸다 (재고, 완료)
//   transact(ops)  여러 끼니를 한꺼번에. 그사이 다른 기기에서 바꿨으면 아무것도 바꾸지 않고 conflict (식단 짜기, 밀기)
//   replaceAll(d)  백업 불러오기
// op = { list, id, data } 저장 · data 가 없으면 삭제 · list 가 'settings' 면 적은 항목만 고친다
import { withDefaults } from './logic.js';

const LISTS = ['ingredients', 'stockLogs', 'meals', 'shopping', 'watch', 'push'];
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const CODE_KEY = 'baby-food-calendar-code';
const fail = (code) => Object.assign(new Error(code), { code });

/* ---------- 공유 코드 ---------- */
export const parseCode = (text) => /(?:^|[#&]k=)([\w-]{32,100})$/.exec(String(text ?? '').trim())?.[1] ?? '';
export function rememberCode(code) {
  if (code) localStorage.setItem(CODE_KEY, code); else localStorage.removeItem(CODE_KEY);
  // 주소에 코드를 남겨 둬야 아이폰에서 홈 화면에 추가했을 때도 그대로 열린다
  history.replaceState(null, '', code ? `#k=${code}` : location.pathname + location.search);
}
export const currentCode = () => parseCode(location.hash) || parseCode(localStorage.getItem(CODE_KEY));

/* ---------- 둘러보기: 화면을 닫으면 사라진다 ---------- */
export function openMemoryStore(first, { onData, onSync }) {
  let data = first;
  const write = async (ops) => {
    data = { ...data };
    for (const op of ops) {
      if (op.list === 'settings') { data.settings = { ...data.settings, ...op.data }; continue; }
      data[op.list] = data[op.list].filter((x) => x.id !== op.id);
      if (op.data) data[op.list].push({ ...op.data, id: op.id });
    }
    onData(data);
  };
  onSync({ pending: false, fromServer: true });
  onData(data);
  return { write, transact: write, async replaceAll(next) { data = { ...next, settings: withDefaults(next.settings) }; onData(data); } };
}

/* ---------- Firestore ---------- */
const plain = (v) => (Array.isArray(v) ? v.map(plain) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().filter((k) => k !== 'id').map((k) => [k, plain(v[k])])) : v);
const same = (a, b) => JSON.stringify(plain(a) ?? null) === JSON.stringify(plain(b) ?? null);

export async function openCloudStore(config, code, { onData, onSync, onError }) {
  const [app, fs] = await Promise.all([import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-firestore.js`)]);
  const db = fs.initializeFirestore(app.initializeApp(config), { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  if (config.emulator) fs.connectFirestoreEmulator(db, '127.0.0.1', config.emulator);
  const ref = (list, id) => fs.doc(db, 'rooms', code, list, id);
  const data = { settings: withDefaults() };
  const meta = {};
  const names = [...LISTS, 'settings'];
  const ready = () => names.every((n) => meta[n]);
  const sync = () => ({ pending: names.some((n) => meta[n].hasPendingWrites), fromServer: names.every((n) => !meta[n].fromCache) });

  names.forEach((name) => fs.onSnapshot(fs.collection(db, 'rooms', code, name), { includeMetadataChanges: true }, (snap) => {
    const first = !meta[name];
    meta[name] = snap.metadata;
    if (first || snap.docChanges().length) {
      data[name] = name === 'settings'
        ? withDefaults(snap.docs.find((d) => d.id === 'main')?.data())
        : snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      if (ready()) onData({ ...data });
    }
    // 처음 여는 기기가 오프라인이면 빈 화면을 진짜 기록으로 착각하지 않게 서버 확인 여부도 알린다
    if (ready()) onSync(sync());
  }, onError));

  const put = (target, op) => {
    if (op.list === 'settings') return target.set(ref('settings', 'main'), op.data, op.whole ? {} : { merge: true });
    if (!op.data) return target.delete(ref(op.list, op.id));
    const { id, ...fields } = op.data;
    return target.set(ref(op.list, op.id), fields);
  };
  const commit = (ops) => {
    const all = [];
    for (let i = 0; i < ops.length; i += 400) {
      const batch = fs.writeBatch(db);
      ops.slice(i, i + 400).forEach((op) => put(batch, op));
      all.push(batch.commit());
    }
    return Promise.all(all);
  };
  const needOnline = () => {
    if (!navigator.onLine || !sync().fromServer) throw fail('offline');
    if (sync().pending) throw fail('pending');
  };
  return {
    // 오프라인이면 commit 이 연결될 때까지 끝나지 않으므로 기다리지 않는다. 화면은 바로 바뀐다
    async write(ops) { commit(ops).catch(onError); },
    async transact(ops) {
      needOnline();
      const targets = ops.filter((op) => op.list !== 'settings');
      const seen = targets.map((op) => data[op.list].find((x) => x.id === op.id));
      await fs.runTransaction(db, async (tx) => {
        const now = await Promise.all(targets.map((op) => tx.get(ref(op.list, op.id))));
        if (now.some((snap, i) => !same(snap.exists() ? snap.data() : undefined, seen[i]))) throw fail('conflict');
        ops.forEach((op) => put(tx, op));
      });
    },
    async replaceAll(next) {
      needOnline();
      const ops = [{ list: 'settings', data: next.settings, whole: true }];
      for (const list of LISTS) {
        const keep = new Set(next[list].map((x) => x.id));
        next[list].forEach((x) => ops.push({ list, id: x.id, data: x }));
        data[list].filter((x) => !keep.has(x.id)).forEach((x) => ops.push({ list, id: x.id }));
      }
      await commit(ops);
    },
  };
}
