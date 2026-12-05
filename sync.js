'use strict';
/* 杯測自動同步：內容用邀請連結裡的金鑰做 AES-GCM 加密，再經 ntfy.sh 轉送。
   金鑰放在網址 # 後面，不會送到任何伺服器；中繼站只看得到密文。 */
const RELAY = 'https://ntfy.sh/';
const b64 = b => { let t = ''; for (const x of b) t += String.fromCharCode(x); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const okKey = k => typeof k === 'string' && /^[\w-]{22}$/.test(k);
const newKey = () => b64(crypto.getRandomValues(new Uint8Array(16)));
const aes = k => crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function topicOf(k) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('coffeelog-cup:' + k))); return 'cl' + [...h.slice(0, 14)].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function pipe(bytes, stream, max = Infinity) {
  const r = new Blob([bytes]).stream().pipeThrough(stream).getReader(), out = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) { r.cancel(); throw Error('too big'); } out.push(value); }
  return new Uint8Array(await new Blob(out).arrayBuffer());
}
async function seal(k, o) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), z = await pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('deflate-raw'));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(k), z)), b = new Uint8Array(12 + c.length); b.set(iv); b.set(c, 12); return b64(b);
}
async function unseal(k, t) {
  const b = unb64(t), z = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await aes(k), b.slice(12)));
  return JSON.parse(new TextDecoder().decode(await pipe(z, new DecompressionStream('deflate-raw'), 200000)));
}
async function publish(k, o) {
  const t = await seal(k, o), u = RELAY + await topicOf(k), id = uid(), n = Math.ceil(t.length / 3600);
  for (let i = 0; i < n; i++) { const q = await fetch(u, { method: 'POST', body: `${id}.${i}.${n}.${t.slice(i * 3600, (i + 1) * 3600)}`, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!q.ok) throw Error(q.status); }
}
let sub = null;
function unlisten() { sub?.es?.close(); if (sub) sub.dead = true; sub = null; }
async function listen(k, on, state) {
  if (sub?.k === k) return; unlisten(); const s = sub = { k, parts: {} }, u = RELAY + await topicOf(k); if (s.dead) return;
  const es = s.es = new EventSource(u + '/sse?since=all'); es.onopen = () => state?.(true); es.onerror = () => { state?.(false); if (es.readyState === 2) { if (sub === s) sub = null; setTimeout(() => { if (!s.dead && !sub) watch(); }, 8000); } };
  es.onmessage = async e => {
    if (s.dead) return;
    try {
      const m = /^([a-z0-9]{6,24})\.(\d{1,2})\.(\d{1,2})\.([\w-]+)$/.exec(JSON.parse(e.data).message || ''); if (!m) return; const [, id, i, n, t] = m; if (+n < 1 || +n > 20 || +i >= +n) return;
      const p = s.parts[id] ??= []; p[+i] = t; for (let j = 0; j < +n; j++) if (!p[j]) return; delete s.parts[id];
      const o = await unseal(k, p.join('')); if (!s.dead) on(o);
    } catch { }
  };
}
/* 主辦人 */
let live = false, repost = 0;
const setLive = v => { live = v; const e = $('#live'); if (e) e.textContent = liveText(); };
const liveText = () => live ? '同步中，送出的評分會自動出現' : '連線中…';
function takeScore(c, o) {
  if (o?.k !== 'score' || typeof o.id !== 'string' || !Number.isFinite(o.ts) || (c.gone || []).includes(o.id)) return;
  const i = c.tasters.findIndex(t => t.id === o.id), old = c.tasters[i]; if (old ? (old.ts || 0) >= o.ts : c.tasters.length >= 40) return;
  const t = { ...cleanTaster({ id: o.id, name: o.name, s: o.s, g: o.g }, c.samples.length), ts: o.ts }; if (old) c.tasters[i] = t; else c.tasters.push(t); save();
  if (view.p !== 'cup' || view.id !== c.id) return;
  const p = $('#people'); if (p) p.innerHTML = peopleHtml(c); const q = $('#results'); if (q) { q.innerHTML = results(c); clearTimeout(repost); repost = setTimeout(() => sendResults(c), 4000); }
  if (!old) toast(`${t.name} 加入了`);
}
// 改了樣品數或盲測，告訴已加入的朋友；之後才掃 QR 碼的人也會收到
const sendSetup = c => okKey(c.key) && publish(c.key, { k: 'setup', ts: Date.now(), n: c.samples.length, names: c.blind ? 0 : c.samples.map(x => x.name), pool: c.blind ? poolOf(c) : 0 }).catch(() => toast('還沒通知朋友，請確認網路'));
const sendResults = c => okKey(c.key) && publish(c.key, { k: 'open', ts: Date.now(), r: stats(c).filter(x => x.avg != null).map(x => [x.i, sampleName(c, x.i), rd(x.avg, 2), x.fl.slice(0, 3).map(f => f[0])]), ...(c.blind ? { a: c.samples.map(x => x.name), m: c.tasters.filter(t => t.g?.some(Boolean)).map(t => [t.name, hits(t, c), c.samples.filter(x => x.name).length]).sort((a, b) => b[1] - a[1]) } : {}) }).catch(() => toast('結果還沒傳給大家，請確認網路'));
/* 受邀者 */
const sendState = g => g.sentTs && g.sentTs >= (g.ts || 0) ? '✓ 已送出' : g.err ? '還沒送出，恢復網路後會自動重試' : '送出中…';
const showSent = g => { const e = $('#sent'); if (e) e.textContent = sendState(g); };
async function sendScore(g, force) {
  if (!okKey(g.key) || !g.t.name || g.kicked) return; const ts = g.ts || (g.ts = Date.now()); if (g.sentTs >= ts || (!force && Date.now() - (g.lastTry || 0) < 15000)) return showSent(g);
  g.lastTry = Date.now(); g.err = false; showSent(g);
  try { await publish(g.key, { k: 'score', id: g.t.id, name: g.t.name, ts, s: g.t.s, ...(g.t.g ? { g: g.t.g } : {}) }); g.sentTs = Math.max(g.sentTs || 0, ts); } catch { g.err = true; }
  put(GKEY, guests); showSent(g);
}
function takeSetup(g, o) {
  if (o?.k !== 'setup' || !Number.isFinite(o.ts) || o.ts <= (g.setupTs || 0) || !Number.isInteger(o.n) || o.n < g.n || o.n > 12) return;
  g.setupTs = o.ts; while (g.t.s.length < o.n) g.t.s.push(cleanScore({})); const more = o.n > g.n; g.n = o.n; g.names = Array.isArray(o.names) ? o.names.slice(0, o.n).map(x => str(x, 60)) : null; g.pool = Array.isArray(o.pool) ? o.pool.slice(0, 12).map(x => str(x, 60)).filter(Boolean) : null; if (g.t.g) while (g.t.g.length < o.n) g.t.g.push(''); put(GKEY, guests);
  if (view.id === g.id && ['join', 'wait'].includes(view.p) && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) render(false); if (more && view.id === g.id) toast(`主辦人加了樣品 ${L(o.n - 1)}`);
}
// 被移出：清掉這場收到的結果，之後也不再收、不再送
function takeKick(g, o) {
  if (o?.k !== 'kick' || o.id !== g.t.id || g.kicked) return; g.kicked = true; for (const k of ['r', 'm', 'ans', 'names', 'pool']) delete g[k]; put(GKEY, guests);
  if (['wait', 'join'].includes(view.p) && view.id === g.id) render();
}
const kickedPage = g => `<header class="hero cuphero" style="${art([], g.id)}"><div class="ht"><p>${esc(g.title)}</p><h1>你已被移出這場杯測</h1></div></header><div class="card" style="border:0"><p class="mute">你的評分不會列入，也看不到這場的結果。</p><button style="width:100%" data-go="log">回首頁</button></div>`;
function takeOpen(g, o) {
  if (g.kicked) return;
  if (o?.k !== 'open' || !Array.isArray(o.r) || !Number.isFinite(o.ts) || o.ts <= (g.openTs || 0)) return;
  g.openTs = o.ts; g.r = o.r.slice(0, 12).filter(x => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= 0 && x[0] < g.n && typeof x[2] === 'number' && x[2] >= 0 && x[2] <= 10).map(x => [x[0], str(x[1], 60), x[2], (Array.isArray(x[3]) ? x[3] : []).slice(0, 3).map(f => str(f, 20))]);
  g.m = Array.isArray(o.m) ? o.m.slice(0, 40).filter(x => Array.isArray(x) && Number.isInteger(x[1]) && Number.isInteger(x[2])).map(x => [str(x[0], 20), x[1], x[2]]) : null;
  g.ans = Array.isArray(o.a) ? o.a.slice(0, g.n).map(x => str(x, 60)) : null;
  put(GKEY, guests); if (['wait', 'join'].includes(view.p) && view.id === g.id && g.t.name) { view = { p: 'wait', id: g.id }; morph(() => { render(); enter($('#app')); }); }
}
const truthOf = (g, i) => g.ans?.[i] || g.r?.find(x => x[0] === i)?.[1] || '';
function myAns(g) {
  const G = g.t.g || []; if (!G.some(Boolean)) return ''; const rows = Array.from({ length: g.n }, (_, i) => [i, G[i], truthOf(g, i)]), k = rows.filter(([, a, t]) => a && t && a === t).length, n = rows.filter(([, , t]) => t).length;
  return `<div class="card"><div class="row between"><h2>你的答案</h2><b class="num">${k} / ${n}${n && k === n ? '　全對' : ''}</b></div><dl class="ans1">${rows.map(([i, a, t]) => `<dt>${L(i)}</dt><dd>${a ? `${a === t ? '✓' : t ? '✗' : ''} 猜 ${esc(a)}` : '－ 沒猜'}${a && t && a !== t ? `<small>正解 ${esc(t)}</small>` : !a && t ? `<small>正解 ${esc(t)}</small>` : ''}</dd>`).join('')}</dl></div>`;
}
function waitPage() {
  const g = guests[view.id]; if (!g) return joinPage(); if (g.kicked) return kickedPage(g);
  const hd = t => `<header class="hero cuphero" style="${art([], g.id)}"><div class="ht"><p>${esc(g.title)}</p><h1>${t}</h1></div></header>`;
  if (g.r) { const hi = 10, lo = 0; return hd('結果公布') + `<div class="card" style="border:0"><h2>名次</h2>${g.r.map(([i, n, a, f]) => `<div class="rank"><div class="row between"><span><b class="lt">${L(i)}</b> ${esc(n)}</span><b class="num sc">${a.toFixed(1)}</b></div><div class="hb" style="width:${Math.max(6, (a - lo) / (hi - lo || 1) * 100)}%"></div><p class="mute">${esc([cupTotal(g.t.s[i]) != null && '你給 ' + cupTotal(g.t.s[i]).toFixed(1), g.t.g?.[i] && (g.t.g[i] === n ? '你連對了' : '你連成 ' + g.t.g[i]), ...f].filter(Boolean).join('　'))}</p></div>`).join('')}</div>${myAns(g)}${g.m?.length ? `<div class="card"><h2>連連看</h2>${g.m.map(([n, k, t]) => `<div class="row between mrow"><b>${esc(n)}</b><b class="num">${k} / ${t}${k === t ? '　全對' : ''}</b></div>`).join('')}</div>` : ''}`; }
  return hd('評分完成') + `<div class="card" style="border:0"><p id="sent" style="font-weight:600" role="status">${sendState(g)}</p><p class="mute">主辦人公布後，結果會自動出現在這裡。</p>${doneCount(g.t) < g.n ? `<button class="pri" style="width:100%;margin-bottom:10px" data-a="cupGoOn">還有 ${g.n - doneCount(g.t)} 支沒評，繼續</button>` : ''}<button style="width:100%" data-a="cupEdit">修改評分</button>${g.err ? '<button style="width:100%;margin-top:10px" data-a="cupResend">再送一次</button>' : ''}<button class="link" style="width:100%" data-a="cupCode">沒有網路？改用評分碼</button></div>`;
}
PAGES.wait = waitPage;
function watch() {
  if (document.hidden) return unlisten();
  const c = view.p === 'cup' ? cupOf(view.id) : view.p === 'score' ? cupOf((view.id || '').split('/')[0]) : null, g = ['join', 'wait'].includes(view.p) ? guests[view.id] : null;
  if (c && okKey(c.key)) listen(c.key, o => takeScore(c, o), setLive); else if (g && okKey(g.key)) listen(g.key, o => { takeKick(g, o); if (g.kicked) return; takeSetup(g, o); takeOpen(g, o); }); else unlisten();
}
Object.assign(A, {
  cupEdit() { scoreAt = 0; go('join', view.id); },
  cupGoOn() { const g = guests[view.id]; scoreAt = Math.max(0, g.t.s.findIndex(x => !cupDone(x))); go('join', view.id); },
  cupResend() { sendScore(guests[view.id], true); },
  cupCode() { const g = guests[view.id]; sheetBox(`<h1>評分碼</h1><p class="mute">傳給主辦人，請對方貼上。</p><textarea readonly aria-label="評分碼">${esc(myCode(g))}</textarea><button class="pri" style="width:100%;margin-top:14px" data-a="cupShareCode">傳送評分碼</button>`); },
});
document.addEventListener('visibilitychange', () => { watch(); if (document.hidden && view.p === 'join' && guests[view.id]) sendScore(guests[view.id], true); });
addEventListener('online', () => { watch(); Object.values(guests).forEach(g => { if (g.err) sendScore(g, true); }); });
addEventListener('hashchange', openInvite); openInvite(); watch(); if (guests[view.id]?.err) sendScore(guests[view.id], true);
