'use strict';
/* 帳號、備份同步、朋友圈 */
const CL = window.CLOUD || {}, cloudOn = !!(CL.url && CL.key);
const SKEY = 'coffeelog.auth', MKEY = 'coffeelog.sync', IKEY = 'coffeelog.invite';
let auth = read(SKEY, null), sy = read(MKEY, null), feed = null, people = null, authMode = 'in', cloudMsg = '', busy = false;
const me = () => sy && auth && sy.owner === auth.id ? sy.me : null;
const PAL = LAB.map((_, i) => [i]); // 個人頁顏色
const okPhoto = u => typeof u === 'string' && u.length <= 40000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(u);
const face = (p, cls = '') => `<i class="ava ${cls}" style="${art(PAL[p?.color] || PAL[0], p?.id || 'x')}">${okPhoto(p?.photo) ? `<img src="${p.photo}" alt="">` : esc([...(p?.name || '?')][0])}</i>`;
const whole = p => p.uid === auth?.id ? me() : people?.find(x => x.id === p.uid) || p.who; // 動態只帶名字，照片從名單拿，省流量
globalThis.homeFace = () => !cloudOn ? '' : me() ? `<button class="homeface" data-go="me" aria-label="個人檔案">${face(me(), 'lg')}</button>` : `<button class="homeface txt" data-go="friends">${auth ? '個人檔案' : '建立個人檔案'}</button>`;
const text = (x, n) => typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, n) : '';

globalThis.cloudReady = () => cloudOn;

/* ---------- 連線 ---------- */
class ApiError extends Error { constructor(s, j) { super(j?.msg || j?.message || j?.error_description || String(s)); this.status = s; this.code = j?.error_code || j?.code; } }
async function http(path, o = {}, token) {
  const r = await fetch(CL.url + path, { method: o.method || 'GET', headers: { apikey: CL.key, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...o.headers }, body: o.body && JSON.stringify(o.body), referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch { }
  if (!r.ok) throw new ApiError(r.status, j); return j;
}
const setAuth = j => { auth = { id: j.user.id, email: j.user.email, at: j.access_token, rt: j.refresh_token, exp: Date.now() + j.expires_in * 1000 }; put(SKEY, auth); };
let refreshing = null;
function token() {
  if (!auth) return Promise.reject(new ApiError(401));
  if (auth.exp > Date.now() + 60000) return Promise.resolve(auth.at);
  // 多個分頁共用同一個登入：排隊更新，別的分頁更新過就直接用
  const run = async () => { const s = read(SKEY, null); if (!s) { auth = null; throw new ApiError(401); } if (s.exp > Date.now() + 60000) { auth = s; return s.at; } try { setAuth(await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.rt } })); return auth.at; } catch (e) { if (e.status === 400 || e.status === 401 || e.status === 403) signedOut('登入已過期，請重新登入'); throw e; } };
  return refreshing ??= (navigator.locks ? navigator.locks.request('coffeelog-auth', run) : run()).finally(() => refreshing = null);
}
const api = async (p, o) => http('/rest/v1/' + p, o, await token());
const rpc = (f, body = {}) => api('rpc/' + f, { method: 'POST', body });
const signedOut = m => { shot = undefined; auth = null; feed = people = null; if (typeof msgs !== 'undefined') { chats = news = blocked = whoPosts = room = found = null; msgs = []; chatDraft = {}; } localStorage.removeItem(SKEY); if (m) toast(m); if (['friends', 'me', 'people', 'chat', 'chats', 'news', 'find', 'who', 'group', 'newgroup'].includes(view.p)) { view = { p: 'friends' }; render(); } };
const why = e => e instanceof ApiError ? ({ invalid_credentials: 'email 或密碼不對', user_already_exists: '這個 email 已註冊，請直接登入', weak_password: '密碼太弱，請換長一點的', email_address_invalid: '這個 email 不能用', over_request_rate_limit: '試太多次，請稍後再試', email_not_confirmed: '帳號還沒確認 email', signup_disabled: '目前不開放註冊' }[e.code] || (e.status === 429 ? '試太多次，請稍後再試' : '沒有成功，請再試一次')) : '連不上，請確認網路';

/* ---------- 備份同步：逐筆比對，兩邊都改過以這支手機為準 ---------- */
const canon = x => Array.isArray(x) ? '[' + x.map(v => canon(v === undefined ? null : v)).join() + ']' : x && typeof x === 'object' ? '{' + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(x[k])).join() + '}' : JSON.stringify(x ?? null);
const sig = x => { const s = canon(x); let a = 5381, b = 2166136261; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b ^ c, 16777619); } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36); };
const LISTS = { brew: 'brews', bean: 'beans', cup: 'cups' };
function locals() { const m = new Map(); for (const k in LISTS) for (const x of db[LISTS[k]] || []) m.set(k + '/' + x.id, x); if (db.shops?.length) m.set('shops/all', { list: db.shops }); if (db.subs?.length) m.set('shops/subs', { subs: db.subs }); return m; }
function tidy(kind, id, d) {
  if (!d || typeof d !== 'object') return null;
  if (kind === 'shops' && id === 'subs') return Array.isArray(d.subs) && typeof cleanSub === 'function' ? { subs: d.subs.map(cleanSub).filter(Boolean) } : null; // 舊版 app 看不懂這列會跳過
  if (kind === 'shops') return Array.isArray(d.list) ? { list: d.list.filter(h => typeof h === 'string' && okHost(h)) } : null;
  if (d.id !== id) return null; if (kind === 'cup') return cleanCup(d); if (kind === 'bean') return d; if (typeof d.at !== 'string') return null;
  d.steps = Array.isArray(d.steps) ? d.steps : []; d.flavors = Array.isArray(d.flavors) ? d.flavors.filter(f => typeof f === 'string') : []; d.sense = d.sense && typeof d.sense === 'object' ? d.sense : {}; return d;
}
function applyRow(kind, id, d) {
  if (kind === 'shops' && id === 'subs') { db.subs = d ? d.subs : []; return; }
  if (kind === 'shops') { db.shops = d ? d.list : []; return; }
  const l = db[LISTS[kind]] ??= [], i = l.findIndex(x => x.id === id);
  if (!d) { if (i >= 0) l.splice(i, 1); } else if (i < 0) l.push(d); else { for (const k of Object.keys(l[i])) delete l[i][k]; Object.assign(l[i], d); } // 就地更新，杯測畫面手上的參照才不會過期
}
let syncing = null, again2 = false, timer = 0;
function syncSoon(ms = 1500) { if (!cloudOn || !me()) return; clearTimeout(timer); timer = setTimeout(() => sync(), ms); }
function sync() { if (!cloudOn || !me()) return Promise.resolve(false); if (syncing) { again2 = true; return syncing; } const run = () => doSync(auth.id); return syncing = (navigator.locks ? navigator.locks.request('coffeelog-sync', run) : run()).then(() => { cloudMsg = ''; return true; }, e => { cloudMsg = why(e); return false; }).finally(() => { syncing = null; const s = $('#cloud'); if (s) s.textContent = cloudText(); if (again2) { again2 = false; syncSoon(300); } }); }
async function doSync(id) {
  const disk = read(MKEY, null); if (disk?.owner === id) sy = { ...sy, base: disk.base, posts: disk.posts, cur: disk.cur };
  if (localStorage.getItem(KEY) == null) { sy.base = {}; sy.cur = null; } // 本機資料不見時絕不能當成「全部刪除」
  const mine = () => auth?.id === id && sy?.owner === id, stop = () => { if (!mine()) throw new ApiError(401); };
  const from = sy.cur ? new Date(Date.parse(sy.cur) - 120000).toISOString() : null; let off = 0, changed = false, cur = sy.cur;
  for (; ;) {
    const rows = await api(`records?select=kind,id,data,deleted,updated_at&order=updated_at,kind,id&limit=500&offset=${off}${from ? '&updated_at=gte.' + encodeURIComponent(from) : ''}`); stop();
    const m = locals();
    for (const r of rows) {
      if (r.kind !== 'shops' && !LISTS[r.kind]) continue;
      const k = r.kind + '/' + r.id, here = m.has(k) ? sig(m.get(k)) : undefined, d = r.deleted ? null : tidy(r.kind, r.id, r.data); if (!r.deleted && !d) continue;
      const there = d ? sig(d) : undefined; if (here !== there) { if (here !== sy.base[k] && !(sy.base[k] === undefined && sy.cur === null)) continue; applyRow(r.kind, r.id, d); changed = true; }
      if (there) sy.base[k] = there; else delete sy.base[k]; if (!cur || r.updated_at > cur) cur = r.updated_at;
    }
    if (rows.length < 500) break; off += rows.length;
  }
  if (changed && !put(KEY, db)) throw new Error('space');
  sy.cur = cur || new Date(0).toISOString(); put(MKEY, sy);
  const m = locals(), out = [];
  for (const [k, x] of m) if (sig(x) !== sy.base[k]) { const i = k.indexOf('/'); out.push([k, sig(x), { kind: k.slice(0, i), id: k.slice(i + 1), data: structuredClone(x), deleted: false }]); }
  for (const k of Object.keys(sy.base)) if (!m.has(k)) { const i = k.indexOf('/'); out.push([k, undefined, { kind: k.slice(0, i), id: k.slice(i + 1), data: null, deleted: true }]); }
  for (let i = 0; i < out.length; i += 100) {
    const part = out.slice(i, i + 100); await api('records?on_conflict=user_id,kind,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: part.map(x => ({ user_id: id, ...x[2] })) }); stop();
    for (const [k, s] of part) if (s) sy.base[k] = s; else delete sy.base[k]; put(MKEY, sy);
  }
  if (!sy.posts) { sy.posts = {}; for (const p of await api(`posts?select=id&user_id=eq.${id}`)) sy.posts[p.id] = '?'; stop(); }
  const want = new Map(db.brews.filter(b => b.share === true).map(b => [b.id, toPost(b)]));
  for (const [pid, d] of want) { const s = sig(d); if (sy.posts[pid] === s) continue; await api('posts?on_conflict=user_id,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { user_id: id, id: pid, data: d } }); stop(); sy.posts[pid] = s; }
  for (const pid of Object.keys(sy.posts)) if (!want.has(pid)) { await api(`posts?user_id=eq.${id}&id=eq.${encodeURIComponent(pid)}`, { method: 'DELETE' }); stop(); delete sy.posts[pid]; }
  sy.last = Date.now(); put(MKEY, sy);
  if (changed && ['log', 'beans', 'stats', 'cups'].includes(view.p) && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) softRender();
}
globalThis.onSave = () => syncSoon();
const cloudText = () => cloudMsg ? `還沒備份：${cloudMsg}` : sy?.last ? `已備份　${mmTime(sy.last)}` : '準備備份…';
const mmTime = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
addEventListener('storage', e => { // 別的分頁改了資料
  if (e.key === KEY && e.newValue) { db = read(KEY, db); if (view.p !== 'form') render(false); }
  if (e.key === SKEY) { const n = read(SKEY, null); if (n?.id !== auth?.id) location.reload(); else auth = n; }
});

/* ---------- 分享內容：不含價錢 ---------- */
function toPost(b) {
  const n = bean(b.beanId), r = ratioOf(b), o = { type: b.type === 'shop' ? 'shop' : 'home', at: text(b.at, 16), title: text(title(b), 60), rating: b.rating || 0, flavors: (b.flavors || []).slice(0, 8).map(f => text(f, 20)), notes: text(b.notes, 500) };
  if (o.type === 'shop') { o.shop = text(b.shop, 40); o.drink = text(b.drink, 30); }
  else { o.roaster = text(n?.roaster, 40); o.roast = text(n?.roast, 10); o.method = text(b.method, 30); for (const k of ['dose', 'water', 'temp', 'grind', 'grinder']) o[k] = text(b[k], 30); if (r) o.ratio = rd(r); if (num(b.tbt)) o.tbt = num(b.tbt); }
  return o;
}
function cleanPost(p) {
  const d = p.data && typeof p.data === 'object' ? p.data : {}, o = { uid: p.user_id, id: p.id, type: d.type === 'shop' ? 'shop' : 'home', rating: Math.min(5, Math.max(0, Math.round(num(d.rating) || 0))), flavors: (Array.isArray(d.flavors) ? d.flavors : []).filter(f => typeof f === 'string').slice(0, 8).map(f => f.slice(0, 20)), ratio: num(d.ratio), tbt: num(d.tbt) };
  for (const [k, n] of [['at', 16], ['title', 60], ['notes', 500], ['shop', 40], ['drink', 30], ['roaster', 40], ['roast', 10], ['method', 30], ['dose', 30], ['water', 30], ['temp', 30], ['grind', 30], ['grinder', 30]]) o[k] = text(d[k], n);
  o.likes = (p.likes || []).map(l => l.user_id); o.comments = (p.comments || []).sort((a, b) => a.created_at < b.created_at ? -1 : 1); o.who = p.author || { name: '朋友' }; return o;
}
const postArt = p => art([], p.title, p.id);
const ago = s => { const m = (Date.now() - new Date(s)) / 60000; return !(m >= 1) ? '剛剛' : m < 60 ? `${Math.floor(m)} 分鐘前` : m < 1440 ? `${Math.floor(m / 60)} 小時前` : m < 10080 ? `${Math.floor(m / 1440)} 天前` : s.slice(0, 10); };
const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.500S3.500 15.500 3.500 9.300A4.600 4.600 0 0 1 12 6.800a4.600 4.600 0 0 1 8.500 2.500c0 6.200-8.500 11.200-8.500 11.200Z"/></svg>', TALK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.500 11.500a8 8 0 0 1-11.600 7.100L4 20l1.400-4.500A8 8 0 1 1 20.500 11.500Z"/></svg>';
const pkey = p => p.uid + '/' + p.id; let findPost = v => feed?.list.find(p => pkey(p) === v);
function postCard(p) {
  const spec = (p.type === 'shop' ? [p.shop] : [p.method, p.dose && p.dose + ' g', p.ratio && '1:' + rd(p.ratio), p.temp && p.temp + '°C', p.tbt && mmss(p.tbt)]).filter(Boolean), on = p.likes.includes(auth.id), k = esc(pkey(p));
  return `<article class="post"><header data-go="who" data-id="${esc(p.uid)}" role="button" tabindex="0">${face(whole(p))}<div><b>${esc(p.who.name)}</b><small class="num">${ago(p.at)}</small></div></header><div class="pc" style="${postArt(p)}"><div><small>${esc(p.type === 'shop' ? '外面喝' : p.roaster)}</small><h2>${esc(p.title)}</h2><small class="num">${esc(spec.join('　'))}</small>${p.rating ? rate(p.rating) : ''}</div></div>${p.flavors.length ? `<div class="tags">${p.flavors.map(f => `<span><i style="background:${fc(f)}"></i>${esc(f)}</span>`).join('')}</div>` : ''}${p.notes ? `<p class="pn">${esc(p.notes)}</p>` : ''}<footer><button data-a="like" data-v="${k}" class="${on ? 'on' : ''}" aria-pressed="${on}" aria-label="喜歡">${HEART}<span class="num">${p.likes.length || ''}</span></button><button data-a="talk" data-v="${k}" aria-label="留言">${TALK}<span class="num">${p.comments.length || ''}</span></button></footer></article>`;
}

/* ---------- 頁面 ---------- */
function authPage() {
  const up = authMode === 'up';
  return `<section class="hero authhero" style="${art([0], 'friends')}"><div class="ht"><h1>和朋友一起<br>喝咖啡</h1></div></section><form class="card" data-f="auth"><button type="button" class="gbtn" data-a="google"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>用 Google 登入</button><p class="mute">第一次用 Google 登入會自動建立帳號，咖啡紀錄會備份到雲端。</p><p class="or">或用 email</p><div class="seg"><button type="button" data-a="authMode" data-v="in" class="${up ? '' : 'on'}">登入</button><button type="button" data-a="authMode" data-v="up" class="${up ? 'on' : ''}">註冊</button></div><label class="af"><span>email</span><input id="email" type="email" autocomplete="username" autocapitalize="none" required></label><label class="af"><span>密碼</span><input id="pass" type="password" minlength="8" maxlength="72" autocomplete="${up ? 'new-password' : 'current-password'}" required></label>${up ? '<label class="agree"><input id="agree" type="checkbox" required><span>我知道咖啡紀錄、豆子和杯測會備份到雲端；只有我勾選分享的咖啡，朋友才看得到。服務管理者可接觸資料庫內容。</span></label>' : ''}<button class="pri" style="width:100%">${up ? '建立帳號' : '登入'}</button><p class="mute">${up ? '密碼至少 8 個字，請存進手機的密碼管理。目前沒有忘記密碼信。' : '不登入也能照常記錄，資料只留在這支手機。'}</p>${up ? '' : '<p class="bye">還不是會員嗎？<button type="button" data-go="log">請你離開</button></p>'}</form>`;
}
/* ---------- Google 登入（PKCE）：跳去 Google，回來時網址帶 ?code=，用 code 換登入憑證 ---------- */
const PKEY = 'coffeelog.pkce';
const b64u = a => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function googleGo() {
  if (!(await http('/auth/v1/settings'))?.external?.google) return toast('Google 登入還沒開通');
  const v = b64u(crypto.getRandomValues(new Uint8Array(32))), c = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  const app = window.KAKA_APP && window.webkit?.messageHandlers?.login; // iOS App：Google 不准在 App 內嵌網頁登入，交給系統登入視窗
  localStorage.setItem(PKEY, v);
  const u = `${CL.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(app ? 'kakamap://auth' : location.origin + location.pathname)}&code_challenge=${c}&code_challenge_method=s256`;
  if (app) app.postMessage(u); else location.href = u;
}
async function googleBack() {
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1)), code = q.get('code'), err = q.get('error') || h.get('error');
  if ((!code && !err) || !cloudOn) return;
  history.replaceState(null, '', location.pathname); view = { p: 'friends' }; render();
  const v = localStorage.getItem(PKEY); localStorage.removeItem(PKEY);
  if (err || !v) return toast(err === 'access_denied' ? '已取消登入' : 'Google 登入沒有成功，請再試一次');
  try { setAuth(await http('/auth/v1/token?grant_type=pkce', { method: 'POST', body: { auth_code: code, code_verifier: v } })); render(); await loadMe(); render(); } catch (e) { toast(why(e)); }
}
let shot; // 還沒儲存的新照片：undefined＝沒改，null＝移除
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode(); const s = Math.min(im.naturalWidth, im.naturalHeight), c = document.createElement('canvas'); if (!s) throw 0;
    for (const [n, q] of [[256, .85], [256, .7], [192, .7], [128, .6]]) { c.width = c.height = n; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, n, n); x.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, n, n); const u = c.toDataURL('image/jpeg', q); if (okPhoto(u)) return u; }
    throw 0;
  } finally { URL.revokeObjectURL(url); }
}
function paintFace() { const p = { id: auth.id, name: $('#pname').value.trim(), color: +($('[name=pcol]:checked')?.value || 0), photo: shot === undefined ? me()?.photo : shot }; $('#pface').innerHTML = face(p, 'xl'); $('[data-a=noPhoto]').hidden = !p.photo; }
document.addEventListener('change', async e => {
  if (e.target.name === 'pcol') return paintFace(); if (e.target.id !== 'pfile' || !e.target.files[0]) return; const f = e.target.files[0]; e.target.value = '';
  try { const u = await shrink(f); if (!$('#pface')) return; shot = u; paintFace(); } catch { toast('這張照片讀不到，請換一張'); }
});
function profileForm(p, first) {
  return `<h1>${first ? '你的個人檔案' : '個人檔案'}</h1><form class="card" data-f="profile"><div class="pick"><label><span id="pface">${face({ ...p, id: auth.id, photo: shot === undefined ? p.photo : shot }, 'xl')}</span><input id="pfile" type="file" accept="image/*" aria-label="選擇大頭貼"><b>選擇大頭貼</b></label><button type="button" data-a="noPhoto" ${(shot === undefined ? p.photo : shot) ? '' : 'hidden'}>移除照片</button></div><label class="af"><span>名字</span><input id="pname" maxlength="20" autocomplete="nickname" required value="${esc(p.name || '')}"></label><label class="af"><span>ID（選填，設定後別人可以搜尋到你）</span><input id="phandle" maxlength="20" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="小寫英文、數字、_ 或 .，3 個字以上" value="${esc(p.handle || '')}"></label><label class="af"><span>介紹（選填）</span><input id="pbio" maxlength="80" value="${esc(p.bio || '')}"></label><div class="lab">顏色</div><div class="pal">${PAL.map((c, i) => `<label><input type="radio" name="pcol" value="${i}" ${(p.color || 0) === i ? 'checked' : ''} aria-label="顏色 ${i + 1}"><i style="${art(c, 'p' + i)}"></i></label>`).join('')}</div><label class="agree"><input id="pauto" type="checkbox" ${p.auto_share ? 'checked' : ''}><span><b>自動分享新紀錄</b><br>朋友會看到豆子或飲品、店名、沖煮參數、風味、評分和心得。價錢不會分享，舊紀錄不會公開，每杯都能單獨關掉。</span></label><button class="pri" style="width:100%">${first ? '完成' : '儲存'}</button></form>`;
}
function friendsPage() {
  if (!auth) return authPage();
  if (!me()) return sy?.owner === auth.id && sy.fresh ? profileForm({}, true) : '<h1>朋友</h1><p class="mute">連線中…</p><button data-a="retryMe">重新連線</button>';
  if (!feed && !busy) loadFeed();
  const asks = (people || []).filter(x => !x.ok && !x.mine);
  return `<div class="fh"><h1>朋友</h1><button class="plain" data-go="me" aria-label="個人檔案">${face(me(), 'lg')}</button></div><div class="row"><button class="pri" data-a="invite">邀請朋友</button><button data-go="people">朋友名單${people ? ` <span class="num">${people.filter(x => x.ok).length}</span>` : ''}</button></div>${asks.length ? `<div class="card asks"><h2>好友邀請</h2>${asks.map(askRow).join('')}</div>` : ''}<div id="feed">${feedHtml()}</div>`;
}
const askRow = x => `<div class="pr">${face(x)}<b>${esc(x.name)}</b><button class="pri" data-a="okFriend" data-v="${x.id}">接受</button><button data-a="noFriend" data-v="${x.id}" aria-label="拒絕">✕</button></div>`;
const feedHtml = () => !feed ? `<p class="mute">${busy ? '讀取中…' : '連不上，請確認網路。'}</p>` : feed.list.length ? feed.list.map(postCard).join('') + (feed.more ? '<button style="width:100%" data-a="moreFeed">看更早的</button>' : '') : '<div class="card"><h2>還沒有動態</h2><p class="mute">邀請朋友，或在記一杯時打開「分享給朋友」。</p></div>';
function peoplePage() {
  if (!me()) return friendsPage(); if (!people) loadFeed();
  const sec = (t, l, f) => l.length ? `<div class="card"><h2>${t}</h2>${l.map(f).join('')}</div>` : '', a = people || [];
  return `<button data-go="friends" class="plain">‹ 朋友</button><h1>朋友名單</h1>${sec('好友邀請', a.filter(x => !x.ok && !x.mine), askRow)}${sec('朋友', a.filter(x => x.ok), x => `<div class="pr">${face(x)}<div><b>${esc(x.name)}</b><small>${esc(x.bio)}</small></div><button data-go="who" data-id="${x.id}">主頁</button><button data-go="chat" data-id="u:${x.id}">聊天</button></div>`)}${sec('等待對方接受', a.filter(x => !x.ok && x.mine), x => `<div class="pr">${face(x)}<b>${esc(x.name)}</b><button data-a="noFriend" data-v="${x.id}">取消</button></div>`)}${people && !a.length ? '<p class="mute">還沒有朋友。</p>' : ''}<button class="pri" style="width:100%" data-a="invite">邀請朋友</button>`;
}
function mePage() {
  if (!me()) return friendsPage();
  return `<button data-go="friends" class="plain">‹ 朋友</button>${profileForm(me())}<div class="card"><h2>雲端備份</h2><p class="mute" id="cloud">${cloudText()}</p><button data-a="syncNow">立即備份</button></div><div class="card"><h2>帳號</h2><p class="mute">${esc(auth.email)}</p><div class="row wrap"><button data-a="newCode">重設邀請連結</button><button data-a="logout">登出</button><button data-a="delMe" style="color:var(--bad,#b3261e)">刪除帳號</button></div></div>`;
}
async function loadMe() {
  const id = auth.id, r = await api('profiles?select=*&id=eq.' + id); if (auth?.id !== id) return;
  if (sy?.owner !== id) {
    const other = sy?.owner && locals().size; if (other && !confirm('這支手機的紀錄屬於另一個帳號。要合併到現在這個帳號嗎？')) { await logout(); return; }
    sy = { owner: id, base: {}, cur: null, posts: null };
  }
  sy.fresh = !r[0]; sy.me = r[0] || null; put(MKEY, sy); if (r[0]) { sync(); useInvite(); }
  if ((view.p === 'friends' && !$('#pface')) || view.p === 'log') softRender();
}
async function loadFeed(more) {
  if (busy) return; busy = true; const id = auth.id;
  try {
    const q = `posts?select=user_id,id,data,created_at,author:profiles!posts_user_id_fkey(id,name,color),likes(user_id),comments(id,user_id,name,body,created_at)&order=created_at.desc&limit=30${more && feed ? '&offset=' + feed.list.length : ''}`;
    const [ps, fr] = await Promise.all([api(q), api('friends?select=a,b,asker,ok')]); const ids = fr.map(f => f.a === id ? f.b : f.a), pr = ids.length ? await api(`profiles?select=id,name,color,bio,photo,handle&id=in.(${ids.join()})`) : []; if (auth?.id !== id) return;
    const list = ps.map(cleanPost); feed = { list: more && feed ? [...feed.list, ...list.filter(p => !feed.list.some(x => pkey(x) === pkey(p)))] : list, more: ps.length === 30, at: Date.now() };
    people = fr.map(f => ({ ...(pr.find(p => p.id === (f.a === id ? f.b : f.a)) || { id: f.a === id ? f.b : f.a, name: '（已離開）', bio: '' }), ok: f.ok, mine: f.asker === id }));
  } catch (e) { if (feed) toast(why(e)); } finally { busy = false; }
  if (view.p === 'friends' || view.p === 'people') { if (view.p === 'people' && !people) { $('#app').insertAdjacentHTML('beforeend', '<p class="mute">連不上，請確認網路。</p>'); return; } if (view.p === 'friends' && !feed) { $('#feed').innerHTML = feedHtml() + '<button data-a="reload">重新整理</button>'; return; } softRender(); }
}
async function logout() { try { await http('/auth/v1/logout?scope=local', { method: 'POST' }, await token()); } catch { } signedOut(); }
async function useInvite() {
  const c = localStorage.getItem(IKEY); if (!c || !me()) return;
  try { const r = await rpc('add_friend', { c }); localStorage.removeItem(IKEY); toast({ none: '邀請連結已失效', self: '這是你自己的邀請連結', sent: '已送出好友邀請', friend: '你們已經是朋友' }[r] || ''); loadFeed(); } catch (e) { toast(why(e)); }
}
function openFriendLink() {
  const m = /^#friend=([0-9a-f]{32})$/.exec(location.hash); if (!m || !cloudOn) return; history.replaceState(null, '', location.pathname);
  if (draft) toast('已記住好友邀請'); put2(IKEY, m[1]); if (view.p !== 'form') { view = { p: 'friends' }; render(); } if (me()) useInvite();
}
const put2 = (k, v) => { try { localStorage.setItem(k, v); } catch { } };
function talkHtml(p) { return `<div class="sb talk"><h1>留言</h1>${p.comments.map(c => `<div class="cm"><div><b>${esc(c.name)}</b><small class="num">${ago(c.created_at)}</small><p>${esc(c.body)}</p></div>${[c.user_id, p.uid].includes(auth.id) ? `<button data-a="delTalk" data-v="${esc(pkey(p))}|${esc(c.id)}" aria-label="刪除留言">✕</button>` : ''}</div>`).join('') || '<p class="mute">還沒有留言。</p>'}<form data-f="talk" data-v="${esc(pkey(p))}"><input id="tbody" maxlength="300" placeholder="寫點什麼" aria-label="留言內容" required><button class="pri">送出</button></form></div>`; }
let repaint = p => { const f = $('#feed'); if (f) f.innerHTML = feedHtml(); if ($('#sheet').classList.contains('show') && $('#sheet .talk')) $('#sheet .body').innerHTML = talkHtml(p); };
const guard = f => async v => { if (!auth) return; try { await f(v); } catch (e) { toast(why(e)); } };

Object.assign(PAGES, { friends: friendsPage, people: peoplePage, me: mePage });
for (const k of Object.keys(PAGES)) if (!['me', 'friends'].includes(k)) { const f = PAGES[k]; PAGES[k] = () => { shot = undefined; return f(); }; }
Object.assign(A, {
  noPhoto() { shot = null; paintFace(); },
  google() { googleGo().catch(() => toast('連不上，請確認網路')); },
  authMode(v) { const e = $('#email').value; authMode = v; render(false); $('#email').value = e; },
  retryMe: guard(loadMe), reload() { busy = false; loadFeed(); }, moreFeed() { loadFeed(true); },
  async syncNow() { $('#cloud').textContent = '備份中…'; await sync(); },
  invite: guard(async () => { const u = `${location.origin}${location.pathname}#friend=${await rpc('my_code')}`; openSheet(`<div class="sb"><h1>邀請朋友</h1><p class="mute">朋友打開連結並註冊後，你會收到好友邀請，按接受才會互相看到動態。</p>${qrSvg(u)}<textarea readonly aria-label="邀請連結">${esc(u)}</textarea><button class="pri" style="width:100%" data-a="shareInvite">傳送連結</button></div>`); }),
  shareInvite() { const u = $('#sheet textarea').value; if (navigator.share) navigator.share({ url: u, title: '咖咖地圖' }).catch(() => { }); else navigator.clipboard.writeText(u).then(() => toast('已複製連結'), () => toast('請長按連結複製')); },
  newCode: guard(async () => { if (!confirm('重設後，舊的邀請連結會失效。')) return; await rpc('my_code', { renew: true }); toast('已重設'); }),
  okFriend: guard(async v => { await rpc('accept_friend', { u: v }); toast('已成為朋友'); await loadFeed(); }),
  noFriend: guard(async v => { const x = people.find(p => p.id === v); if (!confirm(x?.ok ? `移除 ${x.name}？之後互相看不到動態。` : '確定嗎？')) return; const [a, b] = [auth.id, v].sort(); await api(`friends?a=eq.${a}&b=eq.${b}`, { method: 'DELETE' }); if (view.p === 'who') go('people'); await loadFeed(); }),
  like: guard(async v => { const p = findPost(v), on = p.likes.includes(auth.id), id = auth.id; p.likes = on ? p.likes.filter(x => x !== id) : [...p.likes, id]; repaint(p); if (!on) [...document.querySelectorAll('[data-a=like]')].find(e => e.dataset.v === v)?.classList.add('pop'); try { if (on) await api(`likes?post_user=eq.${p.uid}&post_id=eq.${encodeURIComponent(p.id)}&user_id=eq.${id}`, { method: 'DELETE' }); else await api('likes', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { post_user: p.uid, post_id: p.id, user_id: id } }); } catch (e) { if (e.status !== 409) { p.likes = on ? [...p.likes, id] : p.likes.filter(x => x !== id); repaint(p); throw e; } } }),
  talk(v) { openSheet(talkHtml(findPost(v))); },
  delTalk: guard(async v => { const [k, id] = v.split('|'), p = findPost(k); if (!confirm('刪除這則留言？')) return; await api('comments?id=eq.' + id, { method: 'DELETE' }); p.comments = p.comments.filter(c => c.id !== id); repaint(p); }),
  async logout() { if (!confirm('登出後，這支手機上的紀錄會保留。')) return; await sync(); await logout(); go('friends'); },
  delMe: guard(async () => { if (!confirm('永久刪除帳號、雲端備份、分享、留言、聊天訊息和朋友關係？無法復原。這支手機上的紀錄會保留。') || !confirm('再確認一次：真的要刪除帳號嗎？')) return; clearTimeout(timer); await rpc('delete_me'); sy = null; localStorage.removeItem(MKEY); signedOut('帳號已刪除'); }),
});
document.addEventListener('submit', async e => {
  const f = e.target.dataset.f; if (!f) return; e.preventDefault(); const btn = e.target.querySelector('.pri'); if (btn.disabled) return; btn.disabled = true;
  try {
    if (f === 'auth') {
      const body = { email: $('#email').value.trim(), password: $('#pass').value }, j = await http(authMode === 'up' ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', { method: 'POST', body });
      if (!j?.access_token) return toast('請先到信箱確認帳號，再回來登入'); setAuth(j); await loadMe(); render();
    } else if (f === 'profile') {
      const p = { id: auth.id, name: $('#pname').value.trim(), bio: $('#pbio').value.trim(), color: +($('[name=pcol]:checked')?.value || 0), photo: shot === undefined ? me()?.photo ?? null : shot, auto_share: $('#pauto').checked }; if (!p.name) return toast('請填名字');
      p.handle = $('#phandle').value.trim().replace(/^@/, '').toLowerCase() || null; if (p.handle && !/^[a-z0-9_.]{3,20}$/.test(p.handle)) return toast('ID 只能用 3–20 個小寫英文、數字、_ 或 .');
      await api('profiles?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: p }); const first = sy.fresh; shot = undefined; sy.me = p; sy.fresh = false; put(MKEY, sy); feed = null; toast('已儲存'); if (first) { sync(); useInvite(); } go('friends');
    } else if (f === 'talk') {
      const p = findPost(e.target.dataset.v), body = $('#tbody').value.trim(); if (!body) return; const r = await api('comments', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { post_user: p.uid, post_id: p.id, user_id: auth.id, body } }); p.comments.push(r[0]); repaint(p);
    }
  } catch (x) { toast(f === 'profile' && x.status === 409 ? '這個 ID 已經有人用了' : why(x)); } finally { btn.disabled = false; }
});
/* 記一杯：分享開關 */
const form0 = PAGES.form;
PAGES.form = () => form0() + (draft?.kind === 'brew' && cloudOn && me() ? `<label class="card agree sharebox"><input type="checkbox" data-k="share" ${draft.o.share === true ? 'checked' : ''}><span><b>分享給朋友</b><br>價錢不會分享</span></label>` : '');
globalThis.defaultShare = () => cloudOn && me()?.auto_share === true;
const stats0 = PAGES.stats;
PAGES.stats = () => { const h = stats0(); return me() && cloudOn ? h.replace('紀錄只存在這支手機裡。刪除 app 或換手機前，請先匯出備份。', '已開啟雲端備份，登入同一個帳號就能找回。') : h; };
let lastPull = 0;
function wakeCloud() { if (!cloudOn || !auth || document.hidden) return; if (!me()) { if ($('#pface')) return; loadMe().catch(() => { }); return; } if (Date.now() - lastPull < 30000) return; lastPull = Date.now(); sync(); if (view.p === 'friends' || !feed) loadFeed(); }
document.addEventListener('visibilitychange', wakeCloud); addEventListener('online', () => { lastPull = 0; wakeCloud(); });
addEventListener('hashchange', openFriendLink);
openFriendLink(); wakeCloud(); addEventListener('DOMContentLoaded', googleBack);
if (cloudOn && localStorage.getItem(IKEY)) useInvite();
