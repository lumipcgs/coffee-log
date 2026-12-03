'use strict';
/* 私訊、群組、找朋友、朋友主頁、通知、本週排行 */
let chats = null, msgs = [], chatMore = false, polling = false, chatDraft = {}, room = null, found = null, findQ = '', news = null, blocked = null, whoPosts = null;
const NKEY = 'coffeelog.news';
const friends = () => (people || []).filter(x => x.ok), peerOf = id => people?.find(x => x.id === id), isG = k => k?.startsWith('g:'), rid = k => k.slice(2);
const target = k => isG(k) ? { g: rid(k) } : { u: rid(k) };
const unread = () => (chats || []).reduce((n, c) => n + (isG(c.key) || peerOf(rid(c.key))?.ok ? Number(c.unread) || 0 : 0), 0);
const newsCount = () => { const t = read(NKEY, null)?.[auth?.id] || ''; return (news || []).filter(x => x.created_at > t).length; };
const cnt = n => n ? `<em class="cnt" aria-label="${n} 則新的">${n > 99 ? '99+' : n}</em>` : '';
const clock = s => { const d = new Date(s), t = `${p2(d.getHours())}:${p2(d.getMinutes())}`; return day(d) === day(new Date()) ? t : `${d.getMonth() + 1}/${d.getDate()} ${t}`; };
globalThis.navDot = p => p === 'friends' && auth && (unread() || newsCount() || (people || []).some(x => !x.ok && !x.mine)) ? '<em class="dot"></em>' : '';
const gface = (id, name, cls = '') => `<i class="ava gr ${cls}" style="${art(PAL[hash(id) % 8], id)}">${esc([...(name || '群')][0])}</i>`;
const backTo = (p, t) => `<button data-go="${p}" class="plain">‹ ${t}</button>`;
const loading = '<p class="mute">讀取中…</p>';

/* 朋友首頁：入口與本週排行 */
function hub() { return `<div class="hub">${[['chats', '聊天', cnt(unread())], ['news', '通知', cnt(newsCount())], ['find', '找朋友', ''], ['people', '名單', people ? `<small class="num">${friends().length}</small>` : '']].map(([p, t, n]) => `<button data-go="${p}"><b>${t}</b><span id="h-${p}">${n}</span></button>`).join('')}</div>`; }
function weekly() {
  if (!feed) return ''; const t0 = day(new Date(Date.now() - 6 * 864e5)), ps = feed.list.filter(p => p.at.slice(0, 10) >= t0); if (ps.length < 2) return '';
  const by = {}, fl = {}; for (const p of ps) { (by[p.uid] ??= { p, n: 0 }).n++; for (const f of p.flavors) fl[f] = (fl[f] || 0) + 1; }
  const top = Object.values(by).sort((a, b) => b.n - a.n).slice(0, 5), f3 = Object.entries(fl).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return `<div class="card week7"><h2>本週一起喝</h2>${top.map(({ p, n }) => `<div class="wr">${face(whole(p))}<div><div class="row between"><b>${esc(whole(p).name)}</b><span class="num">${n} 杯</span></div><div class="hb" style="width:${n / top[0].n * 100}%"></div></div></div>`).join('')}${f3.length ? `<p class="mute">大家最常喝到　${f3.map(x => esc(x[0])).join('、')}</p>` : ''}</div>`;
}
const friends0 = PAGES.friends;
PAGES.friends = () => { const h = friends0(); if (!me()) return h; const i = h.indexOf('<div class="row"><button class="pri" data-a="invite">'), j = h.indexOf('</div>', i); return h.slice(0, i) + hub() + h.slice(j + 6).replace('<div id="feed">', weekly() + '<div id="feed">'); };
function paintDot() {
  const b = document.querySelector('#nav [data-go=friends]'); if (b) { b.querySelector('.dot')?.remove(); b.insertAdjacentHTML('beforeend', navDot('friends')); navShown = ''; }
  const c = $('#h-chats'), n = $('#h-news'); if (c) c.innerHTML = cnt(unread()); if (n) n.innerHTML = cnt(newsCount());
}

/* 聊天列表 */
const chatRow = (k, f, name, c) => `<button class="cr" data-go="chat" data-id="${esc(k)}">${f}<span><b>${esc(name)}${c?.size ? ` <small class="num in">${Number(c.size)}</small>` : ''}</b><small>${c?.body ? (c.mine ? '你：' : c.who ? esc(c.who) + '：' : '') + esc(c.body) : '開始聊天'}</small></span><span class="ce num"><small>${c?.created_at ? clock(c.created_at) : ''}</small>${cnt(Number(c?.unread) || 0)}</span></button>`;
function chatsPage() {
  if (!me()) return friendsPage();
  const rows = !people || !chats ? null : [...friends().map(x => { const c = chats.find(c => c.key === 'u:' + x.id); return [c?.id || 0, chatRow('u:' + x.id, face(x), x.name, c)]; }), ...chats.filter(c => isG(c.key)).map(c => [c.id || Infinity, chatRow(c.key, gface(rid(c.key), c.name), c.name, c)])].sort((a, b) => b[0] - a[0]);
  return `${backTo('friends', '朋友')}<div class="fh"><h1>聊天</h1><button data-go="newgroup">建立群組</button></div>${!rows ? loading + '<button data-a="chatReload">重新整理</button>' : rows.length ? `<div class="card crs">${rows.map(r => r[1]).join('')}</div>` : '<p class="mute">加了朋友就能在這裡聊天。</p><button class="pri" data-go="find">找朋友</button>'}<p class="mute">訊息沒有端對端加密，服務管理者可接觸資料庫內容。</p>`;
}
/* 對話 */
const msgCard = d => { if (!d || typeof d !== 'object') return ''; const p = cleanPost({ user_id: '', id: text(d.id, 40), data: d }); return `<div class="mc" style="${postArt(p)}"><div><small>${esc(p.type === 'shop' ? p.shop : p.roaster)}</small><b>${esc(p.title)}</b><small class="num">${esc([p.method, p.dose && p.dose + ' g', p.ratio && '1:' + rd(p.ratio), ...p.flavors.slice(0, 3)].filter(Boolean).join('　'))}</small>${p.rating ? rate(p.rating) : ''}</div></div>`; };
const sender = id => room?.members?.find(x => x.id === id);
function bubble(m) { const mine = m.from_user === auth.id, s = isG(view.id) && !mine ? sender(m.from_user) || { id: m.from_user, name: '已離開' } : null; return `<div class="bb ${mine ? 'mine' : ''}" data-m="${Number(m.id)}">${s ? `<span class="sn">${face(s)}<b>${esc(s.name)}</b></span>` : ''}${m.data ? msgCard(m.data) : `<p>${esc(m.body)}</p>`}<small class="num">${clock(m.created_at)}${mine ? `<button data-a="unsend" data-v="${Number(m.id)}" aria-label="收回訊息">收回</button>` : ''}</small></div>`; }
const bubbles = () => (chatMore ? '<button class="more" data-a="olderMsg">看更早的</button>' : '') + (msgs.map(bubble).join('') || '<p class="mute">還沒有訊息。</p>');
function chatPage() {
  if (!me()) return friendsPage(); const g = isG(view.id), x = g ? room?.id === rid(view.id) && room : peerOf(rid(view.id)); if (!x) return backTo('chats', '聊天') + `<div id="msgs">${loading}</div>`;
  const ok = g || x.ok;
  return `<div class="bar cbar"><button data-go="chats" class="plain" aria-label="回聊天列表">‹</button><button class="who" data-go="${g ? 'group' : 'who'}" data-id="${esc(g ? x.id : x.id)}">${g ? gface(x.id, x.name) : face(x)}<b>${esc(x.name)}</b>${g ? `<small class="num">${x.members.length} 人</small>` : ''}</button></div><div id="msgs" role="log" aria-live="polite">${bubbles()}</div>${ok ? `<form class="send" data-cf="msg"><button type="button" data-a="pickBrew" aria-label="傳一杯咖啡">${ICON.log}</button><textarea id="msg" rows="1" maxlength="1000" placeholder="訊息" aria-label="訊息">${esc(chatDraft[view.id] || '')}</textarea><button class="pri" aria-label="送出"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19.500V5M5.500 11.500 12 5l6.500 6.500"/></svg></button></form>` : '<p class="mute">你們目前不是朋友，不能傳訊息。</p>'}`;
}
const atEnd = () => innerHeight + scrollY > document.documentElement.scrollHeight - 140, toEnd = () => scrollTo(0, document.documentElement.scrollHeight);
function addMsgs(a, force) { const stick = force || atEnd(), has = new Set(msgs.map(m => m.id)), n = a.filter(m => !has.has(m.id)); if (!n.length) return; const first = !msgs.length; msgs = [...msgs, ...n].sort((x, y) => x.id - y.id); const e = $('#msgs'); if (!e) return; if (first) e.innerHTML = bubbles(); else e.insertAdjacentHTML('beforeend', n.map(bubble).join('')); if (stick) toEnd(); }
async function seen(k) { const last = msgs.filter(m => m.from_user !== auth.id).at(-1), c = chats?.find(c => c.key === k); if (!last || document.hidden || seen[k] >= last.id) return; seen[k] = last.id; try { await rpc('mark_seen', { upto: last.id, ...target(k) }); if (c) c.unread = 0; paintDot(); } catch { delete seen[k]; } }
async function openChat(k) {
  msgs = []; chatMore = false; const here = () => view.p === 'chat' && view.id === k;
  try {
    if (!people) await loadFeed(); const [r, g] = await Promise.all([rpc('chat_msgs', target(k)), isG(k) ? rpc('group_info', { g: rid(k) }) : null]); if (!here()) return;
    if (isG(k) && !g) { toast('你已經不在這個群組'); return go('chats'); } room = g; msgs = r; chatMore = r.length === 50; render(false); toEnd(); seen(k);
  } catch (e) { if (here() && $('#msgs')) $('#msgs').innerHTML = `<p class="mute">${esc(why(e))}</p><button data-a="chatReload">重新整理</button>`; }
}
async function loadChats() { if (!cloudOn || !me()) return; const id = auth.id, [c, n] = await Promise.all([rpc('chat_list'), rpc('activity')]); if (auth?.id !== id) return; chats = c; news = n; if (!people) await loadFeed(); if (['chats', 'news'].includes(view.p)) render(false); else paintDot(); }
// 開著對話時每 4 秒看新訊息；其他時候每分鐘更新未讀
async function pollChat() {
  if (polling || !cloudOn || !me() || document.hidden) return; polling = true;
  try {
    const k = view.id; if (view.p === 'chat' && $('#msg')) { const r = await rpc('chat_msgs', { ...target(k), after: msgs.at(-1)?.id || 0 }); if (view.p === 'chat' && view.id === k) { if (r.some(m => isG(k) && m.from_user !== auth.id && !sender(m.from_user))) room = await rpc('group_info', { g: rid(k) }) || room; if (view.id === k) { addMsgs(r); seen(k); } } }
    else if (Date.now() - (pollChat.at || 0) > (view.p === 'chats' ? 8000 : 60000)) { pollChat.at = Date.now(); await loadChats(); }
  } catch { } finally { polling = false; }
}
setInterval(pollChat, 4000); document.addEventListener('visibilitychange', () => { if (!document.hidden) { pollChat.at = 0; pollChat(); } });

/* 群組 */
const tick1 = (x, ids) => `<label class="pr tk">${face(x)}<b>${esc(x.name)}</b><input type="checkbox" name="gm" value="${esc(x.id)}" ${ids?.includes(x.id) ? 'checked' : ''}></label>`;
const picked = () => [...document.querySelectorAll('[name=gm]:checked')].map(e => e.value);
function newGroupPage() { if (!me()) return friendsPage(); return `${backTo('chats', '聊天')}<h1>建立群組</h1>${!people ? loading : friends().length ? `<form class="card" data-cf="group"><label class="af"><span>群組名稱</span><input id="gn" maxlength="30" required></label><div class="lab">加入朋友</div>${friends().map(x => tick1(x)).join('')}<button class="pri" style="width:100%;margin-top:14px">建立</button></form><p class="mute">群組裡的人看得到彼此的名字、大頭貼和介紹，不會因此看到彼此的動態。</p>` : '<p class="mute">先加朋友才能建立群組。</p><button class="pri" data-go="find">找朋友</button>'}`; }
function groupPage() {
  if (!me()) return friendsPage(); const r = room?.id === view.id ? room : null; if (!r) return backTo('chats', '聊天') + loading; const rest = friends().filter(x => !r.members.some(m => m.id === x.id));
  return `<button data-go="chat" data-id="g:${esc(r.id)}" class="plain">‹ 對話</button><div class="center">${gface(r.id, r.name, 'xl')}<h1>${esc(r.name)}</h1>${r.host ? '<button data-a="gRename">改名稱</button>' : ''}</div><div class="card"><h2>成員</h2>${r.members.map((x, i) => `<div class="pr">${face(x)}<div><b>${esc(x.name)}</b>${i ? '' : '<small>群主</small>'}</div>${x.id === auth.id ? '<small>你</small>' : r.host ? `<button data-a="gKick" data-v="${esc(x.id)}">移除</button>` : ''}</div>`).join('')}</div>${rest.length && r.members.length < 30 ? `<form class="card" data-cf="gadd"><h2>加入朋友</h2>${rest.map(x => tick1(x)).join('')}<button class="pri" style="width:100%;margin-top:14px">加入</button><p class="mute">新成員看不到加入前的訊息。</p></form>` : ''}<button class="danger" style="width:100%" data-a="gLeave">退出群組</button>`;
}
async function openGroup(g) { try { if (!people) await loadFeed(); const r = await rpc('group_info', { g }); if (view.p !== 'group' || view.id !== g) return; if (!r) return go('chats'); room = r; render(false); } catch (e) { toast(why(e)); } }

/* 找朋友 */
function foundHtml() { return found === null ? '' : found === 'wait' ? loading : found.length ? `<div class="card">${found.map(x => { const p = peerOf(x.id); return `<div class="pr">${face(x)}<div><b>${esc(x.name)}</b><small>@${esc(x.handle)}</small></div>${p?.ok ? '<small>已是朋友</small>' : p?.mine ? '<small>等待接受</small>' : `<button class="pri" data-a="${p ? 'okFriend' : 'askFriend'}" data-v="${esc(x.id)}">${p ? '接受' : '加朋友'}</button>`}</div>`; }).join('')}</div>` : '<p class="mute">找不到。對方要先設定 ID 才搜尋得到。</p>'; }
function findPage() { if (!me()) return friendsPage(); return `${backTo('friends', '朋友')}<h1>找朋友</h1><form class="findbar" data-cf="find"><input id="fq" type="search" maxlength="20" autocapitalize="none" autocomplete="off" placeholder="輸入 ID 或名字" aria-label="搜尋用戶" value="${esc(findQ)}"><button class="pri">搜尋</button></form><div id="found">${foundHtml()}</div>${me().handle ? `<div class="card"><h2>你的 ID</h2><p>@${esc(me().handle)}</p><p class="mute">別人可以用它搜尋到你的名字、大頭貼和介紹。</p></div>` : '<div class="card"><h2>讓別人找到你</h2><p class="mute">到個人檔案設定 ID，別人才搜尋得到你。</p><button data-go="me">設定 ID</button></div>'}<button style="width:100%" data-a="invite">用連結或 QR Code 邀請</button>`; }

/* 朋友主頁 */
function whoPage() {
  if (!me()) return friendsPage(); const x = view.id === auth.id ? { ...me(), ok: true } : peerOf(view.id) || room?.members?.find(m => m.id === view.id); if (!x) return backTo('friends', '朋友') + loading;
  const l = whoPosts?.id === x.id ? whoPosts.list : null, rs = (l || []).filter(p => p.rating), fl = {}; for (const p of l || []) for (const f of p.flavors) fl[f] = (fl[f] || 0) + 1; const f3 = Object.entries(fl).sort((a, b) => b[1] - a[1]).slice(0, 4).map(e => e[0]);
  return `${backTo('friends', '朋友')}<div class="center">${face(x, 'xl')}<h1>${esc(x.name)}</h1>${x.handle ? `<p class="mute">@${esc(x.handle)}</p>` : ''}${x.bio ? `<p>${esc(x.bio)}</p>` : ''}${x.ok && x.id !== auth.id ? `<button class="pri" data-go="chat" data-id="u:${esc(x.id)}">聊天</button>` : ''}</div>${l ? `<div class="quad"><div><span>分享</span><b class="num">${l.length}${whoPosts.more ? '+' : ''}</b></div><div><span>平均評分</span><b class="num">${rs.length ? rd(sum(rs, p => p.rating) / rs.length) : '—'}</b></div></div>${f3.length ? `<div class="tags">${f3.map(f => `<span><i style="background:${fc(f)}"></i>${esc(f)}</span>`).join('')}</div>` : ''}<div id="wf">${l.map(postCard).join('') || '<p class="mute">還沒有分享。</p>'}</div>` : x.ok ? loading : '<p class="mute">成為朋友後才看得到動態。</p>'}${x.id === auth.id ? '' : `<div class="row safe">${peerOf(x.id)?.ok ? `<button data-a="noFriend" data-v="${esc(x.id)}">移除好友</button>` : ''}<button class="danger" data-a="block" data-v="${esc(x.id)}">封鎖</button></div>`}`;
}
async function openWho(id) {
  whoPosts = null; try { if (!people) await loadFeed(); if (id !== auth.id && !peerOf(id)?.ok) { if (view.p === 'who') render(false); return; } const r = await api(`posts?select=user_id,id,data,created_at,author:profiles!posts_user_id_fkey(id,name,color),likes(user_id),comments(id,user_id,name,body,created_at)&user_id=eq.${id}&order=created_at.desc&limit=50`); if (view.p !== 'who' || view.id !== id) return; whoPosts = { id, list: r.map(cleanPost), more: r.length === 50 }; render(false); } catch (e) { toast(why(e)); }
}
/* 通知 */
function newsPage() {
  if (!me()) return friendsPage(); const asks = (people || []).filter(x => !x.ok && !x.mine), t = newsPage.from || '';
  return `${backTo('friends', '朋友')}<h1>通知</h1>${asks.length ? `<div class="card"><h2>好友邀請</h2>${asks.map(askRow).join('')}</div>` : ''}${!news ? loading : news.length ? `<div class="card crs">${news.map(n => `<div class="cr ${n.created_at > t ? 'new' : ''}">${face(peerOf(n.user_id) || { id: n.user_id, name: n.name })}<span><b>${esc(n.name)}${n.kind === 'like' ? ' 喜歡' : ' 留言在'}「${esc(n.title || '咖啡')}」</b>${n.body ? `<small>${esc(n.body)}</small>` : ''}</span><span class="ce num"><small>${ago(n.created_at)}</small></span></div>`).join('')}</div>` : asks.length ? '' : '<p class="mute">還沒有通知。</p>'}`;
}
function readNews() { if (!news?.length) return; const r = read(NKEY, {}) || {}; r[auth.id] = news[0].created_at; put(NKEY, r); }

for (const [k, f] of Object.entries({ chats: chatsPage, chat: chatPage, newgroup: newGroupPage, group: groupPage, find: findPage, who: whoPage, news: newsPage })) PAGES[k] = () => { shot = undefined; return f(); };
const go0 = go;
go = function (p, id) {
  if (p === 'news') newsPage.from = read(NKEY, {})?.[auth?.id] || ''; if (p === 'find') { found = null; findQ = ''; }
  go0(p, id); if (!auth) return;
  if (p === 'chat') setTimeout(() => openChat(id), 60); if (p === 'group') openGroup(id); if (p === 'who') openWho(id); if (p === 'me') rpc('my_blocks').then(b => { blocked = b; const e = $('#blk'); if (e) e.innerHTML = blkHtml(); }).catch(() => { });
  if (p === 'chats' || p === 'news') loadChats().then(() => { if (view.p === 'news') readNews(); }).catch(() => { }); if ((p === 'find' || p === 'newgroup') && !people) loadFeed().then(() => { if (view.p === p) render(false); });
};
const blkHtml = () => blocked?.length ? `<div class="card"><h2>封鎖名單</h2>${blocked.map(x => `<div class="pr"><b>${esc(x.name)}</b><button data-a="unblock" data-v="${esc(x.id)}">解除</button></div>`).join('')}</div>` : '';
const me0 = PAGES.me; PAGES.me = () => { const h = me0(); return me() ? `${h.replace('<div class="card"><h2>雲端備份', `<button style="width:100%;margin-bottom:14px" data-go="who" data-id="${auth.id}">看我的主頁</button><div id="blk">${blkHtml()}</div><div class="card"><h2>雲端備份`)}` : h; };
const repaint0 = repaint; repaint = p => { repaint0(p); const e = $('#wf'); if (e && whoPosts) e.innerHTML = whoPosts.list.map(postCard).join(''); };
const findPost0 = findPost; findPost = v => view.p === 'who' ? whoPosts?.list.find(p => pkey(p) === v) : findPost0(v);
const sendMsg = async (k, body, data) => { const r = await api('messages', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { ...(isG(k) ? { group_id: rid(k) } : { to_user: rid(k) }), body, ...(data ? { data } : {}) } }); if (view.id === k) addMsgs(r.map(({ id, from_user, body, data, created_at }) => ({ id, from_user, body, data, created_at })), true); };
const whyMsg = x => x.message === 'slow' ? '傳太快了，請等一下' : x.status === 403 ? '目前不能傳訊息給對方' : why(x);
Object.assign(A, {
  chatReload() { busy = false; if (view.p === 'chat') openChat(view.id); else loadChats().catch(e => toast(why(e))); },
  olderMsg: guard(async () => { const k = view.id, r = await rpc('chat_msgs', { ...target(k), before: msgs[0].id }); if (view.id !== k) return; const h = document.documentElement.scrollHeight; msgs = [...r, ...msgs]; chatMore = r.length === 50; $('#msgs').innerHTML = bubbles(); scrollTo(0, scrollY + document.documentElement.scrollHeight - h); }),
  unsend: guard(async v => { if (!confirm('收回這則訊息？對方重新打開對話後就看不到。')) return; await api('messages?id=eq.' + v, { method: 'DELETE' }); msgs = msgs.filter(m => m.id !== +v); document.querySelector(`[data-m="${v}"]`)?.remove(); }),
  pickBrew() { const l = sorted().slice(0, 20); openSheet(`<div class="sb" style="padding-top:64px"><h1>傳一杯咖啡</h1><p class="mute">不含價錢。</p>${l.map(b => `<button class="cr" data-a="sendBrew" data-v="${esc(b.id)}">${cover(b)}<span><b>${esc(title(b))}</b><small class="num">${esc(b.at.replace('T', ' '))}</small></span></button>`).join('') || '<p class="mute">還沒有咖啡紀錄。</p>'}</div>`); },
  sendBrew: guard(async v => { const b = db.brews.find(x => x.id === v), k = view.id; if (!b || view.p !== 'chat') return; closeSheet(); const d = toPost(b); d.notes = d.notes.slice(0, 200); try { await sendMsg(k, '☕ ' + (d.title || '咖啡'), { ...d, id: b.id }); } catch (e) { toast(whyMsg(e)); } }),
  gRename: guard(async () => { const n = prompt('群組名稱', room.name)?.trim(); if (!n) return; await rpc('group_rename', { g: room.id, n: n.slice(0, 30) }); openGroup(room.id); }),
  gKick: guard(async v => { if (!confirm(`把 ${sender(v)?.name || '這位成員'} 移出群組？`)) return; await rpc('group_drop', { g: room.id, u: v }); openGroup(room.id); }),
  gLeave: guard(async () => { if (!confirm('退出群組？之後就看不到裡面的訊息。')) return; await rpc('group_drop', { g: room.id, u: auth.id }); chats = null; go('chats'); }),
  askFriend: guard(async v => { const r = await rpc('add_friend_id', { u: v }); toast({ none: '現在不能加這位用戶', sent: '已送出好友邀請', friend: '你們已經是朋友' }[r] || ''); await loadFeed(); const e = $('#found'); if (e) e.innerHTML = foundHtml(); }),
  block: guard(async v => { if (!confirm(`封鎖 ${peerOf(v)?.name || '這位用戶'}？會解除好友，對方搜尋不到你、不能加你或傳私訊。`)) return; await rpc('block_user', { u: v }); chats = null; if (view.p === 'who') go('people'); await loadFeed(); toast('已封鎖'); }),
  unblock: guard(async v => { await rpc('unblock_user', { u: v }); blocked = blocked.filter(x => x.id !== v); $('#blk').innerHTML = blkHtml(); toast('已解除封鎖'); }),
});
document.addEventListener('input', e => { if (e.target.id === 'fq') findQ = e.target.value; if (e.target.id !== 'msg') return; const t = e.target; chatDraft[view.id] = t.value; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 132) + 'px'; });
document.addEventListener('submit', async e => {
  const f = e.target.dataset.cf; if (!f) return; e.preventDefault(); const b = e.target.querySelector('.pri'); if (b.disabled) return; b.disabled = true;
  try {
    if (f === 'msg') { const t = $('#msg'), k = view.id, body = t.value.trim(); if (!body) return; await sendMsg(k, body); if ((chatDraft[k] || '').trim() === body) delete chatDraft[k]; if (view.id === k && t.value.trim() === body) { t.value = ''; t.style.height = ''; } t.focus(); }
    else if (f === 'group') { const n = $('#gn').value.trim(), ids = picked(); if (!n) return toast('請填群組名稱'); if (!ids.length) return toast('請至少選一位朋友'); const g = await rpc('group_new', { n, ids }); chats = null; go('chat', 'g:' + g); }
    else if (f === 'gadd') { const ids = picked(); if (!ids.length) return toast('請選朋友'); await rpc('group_add', { g: room.id, ids }); await openGroup(room.id); }
    else if (f === 'find') { const q = $('#fq').value.trim(); if (q.replace(/^@/, '').length < 2) return toast('請至少輸入 2 個字'); found = 'wait'; $('#found').innerHTML = foundHtml(); try { const r = await rpc('search_users', { q }); found = r; } catch (x) { found = null; throw x; } finally { const e = $('#found'); if (e) e.innerHTML = foundHtml(); } }
  } catch (x) { toast(f === 'msg' ? whyMsg(x) : x.message === 'full' ? '群組最多 30 人' : why(x)); } finally { b.disabled = false; }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role=button][data-go]')) { e.preventDefault(); e.target.click(); } });
