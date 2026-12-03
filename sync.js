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
  const t = { ...cleanTaster({ id: o.id, name: o.name, s: o.s }, c.samples.length), ts: o.ts }; if (old) c.tasters[i] = t; else c.tasters.push(t); save();
  if (view.p !== 'cup' || view.id !== c.id) return;
  const p = $('#people'); if (p) p.innerHTML = peopleHtml(c); const q = $('#results'); if (q) { q.innerHTML = results(c); clearTimeout(repost); repost = setTimeout(() => sendResults(c), 4000); }
  if (!old) toast(`${t.name} 加入了`);
}
const sendResults = c => okKey(c.key) && publish(c.key, { k: 'open', ts: Date.now(), r: stats(c).filter(x => x.avg != null).map(x => [x.i, sampleName(c, x.i), rd(x.avg, 2), x.fl.slice(0, 3).map(f => f[0])]) }).catch(() => toast('結果還沒傳給大家，請確認網路'));
/* 受邀者 */
const sendState = g => g.sentTs && g.sentTs >= (g.ts || 0) ? '✓ 已送出' : g.err ? '還沒送出，恢復網路後會自動重試' : '送出中…';
const showSent = g => { const e = $('#sent'); if (e) e.textContent = sendState(g); };
async function sendScore(g, force) {
  if (!okKey(g.key) || !g.t.name) return; const ts = g.ts || (g.ts = Date.now()); if (g.sentTs >= ts || (!force && Date.now() - (g.lastTry || 0) < 15000)) return showSent(g);
  g.lastTry = Date.now(); g.err = false; showSent(g);
  try { await publish(g.key, { k: 'score', id: g.t.id, name: g.t.name, ts, s: g.t.s }); g.sentTs = Math.max(g.sentTs || 0, ts); } catch { g.err = true; }
  put(GKEY, guests); showSent(g);
}
function takeOpen(g, o) {
  if (o?.k !== 'open' || !Array.isArray(o.r) || !Number.isFinite(o.ts) || o.ts <= (g.openTs || 0)) return;
  g.openTs = o.ts; g.r = o.r.slice(0, 12).filter(x => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= 0 && x[0] < g.n && typeof x[2] === 'number').map(x => [x[0], str(x[1], 60), x[2], (Array.isArray(x[3]) ? x[3] : []).slice(0, 3).map(f => str(f, 20))]);
  put(GKEY, guests); if (view.p === 'wait' && view.id === g.id) morph(() => { render(); enter($('#app')); });
}
function waitPage() {
  const g = guests[view.id]; if (!g) return joinPage();
  const hd = t => `<header class="hero cuphero"><i class="drift" style="${art(['#f0a04b', '#c0395f', '#5a3a8c', '#d98a5a', '#2a1510'], g.id)}"></i><div class="ht"><p>${esc(g.title)}</p><h1>${t}</h1></div></header>`;
  if (g.r) { const hi = Math.max(...g.r.map(x => x[2])), lo = Math.min(...g.r.map(x => x[2])) - 3; return hd('結果公布') + `<div class="card" style="border:0"><h2>名次</h2>${g.r.map(([i, n, a, f]) => `<div class="rank"><div class="row between"><span><b class="lt">${L(i)}</b> ${esc(n)}</span><b class="num sc">${a.toFixed(2)}</b></div><div class="hb" style="width:${Math.max(6, (a - lo) / (hi - lo || 1) * 100)}%"></div><p class="mute">${esc([cupTotal(g.t.s[i]) != null && '你給 ' + cupTotal(g.t.s[i]).toFixed(2), ...f].filter(Boolean).join('　'))}</p></div>`).join('')}</div>`; }
  return hd('評分完成') + `<div class="card" style="border:0"><p id="sent" style="font-weight:600" role="status">${sendState(g)}</p><p class="mute">主辦人公布後，結果會自動出現在這裡。</p><button style="width:100%" data-a="cupEdit">修改評分</button>${g.err ? '<button style="width:100%;margin-top:10px" data-a="cupResend">再送一次</button>' : ''}<button class="link" style="width:100%" data-a="cupCode">沒有網路？改用評分碼</button></div>`;
}
PAGES.wait = waitPage;
function watch() {
  if (document.hidden) return unlisten();
  const c = view.p === 'cup' ? cupOf(view.id) : view.p === 'score' ? cupOf((view.id || '').split('/')[0]) : null, g = ['join', 'wait'].includes(view.p) ? guests[view.id] : null;
  if (c && okKey(c.key)) listen(c.key, o => takeScore(c, o), setLive); else if (g && okKey(g.key)) listen(g.key, o => takeOpen(g, o)); else unlisten();
}
Object.assign(A, {
  cupEdit() { scoreAt = 0; go('join', view.id); },
  cupResend() { sendScore(guests[view.id], true); },
  cupCode() { const g = guests[view.id]; sheetBox(`<h1>評分碼</h1><p class="mute">傳給主辦人，請對方貼上。</p><textarea readonly aria-label="評分碼">${esc(myCode(g))}</textarea><button class="pri" style="width:100%;margin-top:14px" data-a="cupShareCode">傳送評分碼</button>`); },
});
document.addEventListener('visibilitychange', () => { watch(); if (document.hidden && view.p === 'join' && guests[view.id]) sendScore(guests[view.id], true); });
addEventListener('online', () => { watch(); Object.values(guests).forEach(g => { if (g.err) sendScore(g, true); }); });
addEventListener('hashchange', openInvite); openInvite(); watch(); if (guests[view.id]?.err) sendScore(guests[view.id], true);
