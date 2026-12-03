'use strict';
/* 好友的位置：自己打開才分享，只給行政區，24 小時後朋友就看不到 */
const WKEY = 'coffeelog.where'; let spots = null, spotsAt = 0, spotsFor = '', spotBusy = false, noSpots = false;
const sharing = () => !!me() && read(WKEY, null) === auth.id;
const fresh24 = s => Date.now() - new Date(s.at) < 864e5;
const cleanSpot = s => ({ id: s.user_id, place: text(s.place, 60), wx: text(s.wx, 40), at: text(s.at, 40) });
const spotOf = id => spotsFor === auth?.id ? spots?.find(s => s.id === id && fresh24(s)) : null;
const spotText = s => [s.place, s.wx].filter(Boolean).join('　');
async function putSpot(force) {
  const id = auth.id, h = await locate(force); if (!h.place) throw new Error('現在查不到地點'); if (auth?.id !== id || !sharing()) return;
  await api('whereabouts?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: { user_id: id, place: h.place.slice(0, 60), wx: h.wx.split('　').slice(0, 2).join(' ').slice(0, 40) } });
  if (!sharing() && auth?.id === id) await dropSpot(id); // 送出途中關掉了
}
const dropSpot = id => api('whereabouts?user_id=eq.' + id, { method: 'DELETE' });
let lastPut = 0;
async function loadSpots(force) {
  if (!cloudOn || !me() || document.hidden || spotBusy || (!force && spotsFor === auth.id && Date.now() - spotsAt < 60000)) return;
  spotBusy = true; const id = auth.id;
  try {
    if (sharing() && Date.now() - lastPut > 9e5) { try { await putSpot(); lastPut = Date.now(); } catch { } }
    const r = await api('whereabouts?select=user_id,place,wx,at'); if (auth?.id !== id) return;
    spots = r.map(cleanSpot); spotsFor = id; spotsAt = Date.now(); noSpots = false;
  } catch (e) { if (e instanceof ApiError && (e.status === 404 || e.code === '42P01')) { noSpots = true; spotsAt = Date.now(); spotsFor = id; } } finally { spotBusy = false; }
  paintSpots();
}
function spotsHtml() {
  if (noSpots || spotsFor !== auth?.id || !spots || !people) return '';
  const l = people.filter(x => x.ok).map(x => [x, spotOf(x.id)]).filter(x => x[1]).sort((a, b) => b[1].at.localeCompare(a[1].at)), mine = spots.find(s => s.id === auth.id), on = sharing() || !!mine && fresh24(mine);
  return `<div class="card"><h2>朋友在哪裡</h2>${l.map(([x, s]) => `<div class="pr" data-go="who" data-id="${esc(x.id)}" role="button" tabindex="0">${face(x)}<div><b>${esc(x.name)}</b><small>${esc(spotText(s))}</small></div><small class="num">${ago(s.at)}</small></div>`).join('') || '<p class="mute">還沒有朋友分享位置。</p>'}${on ? `<p class="mute">你正在分享：${mine ? esc(mine.place) + '，' + ago(mine.at) : '更新中'}</p><div class="row"><button data-a="spotNow">更新我的位置</button><button data-a="spotOff">停止分享</button></div>` : '<button class="wide" style="width:100%" data-a="spotAsk">分享我的位置</button>'}</div>`;
}
const paintSpots = () => { const e = $('#spots'), h = spotsHtml(); if (e && e.dataset.h !== h) { e.innerHTML = h; e.dataset.h = h; } if (view.p === 'who') { const w = $('#wspot'), s = spotOf(view.id); if (w) w.textContent = s ? `${spotText(s)}　${ago(s.at)}` : ''; } };
const friendsS = PAGES.friends; PAGES.friends = () => { const h = friendsS(); if (!me()) return h; loadSpots(); return h.replace('<div id="feed">', `<div id="spots">${spotsHtml()}</div><div id="feed">`); };
const whoS = PAGES.who; PAGES.who = () => { const h = whoS(); if (!me()) return h; loadSpots(); const s = spotOf(view.id); return h.replace('</h1>', `</h1><p class="mute num" id="wspot">${s ? esc(spotText(s)) + '　' + ago(s.at) : ''}</p>`); };
const feedS = loadFeed; loadFeed = async more => { await feedS(more); paintSpots(); };
document.addEventListener('visibilitychange', () => { if (sharing() || view.p === 'friends') loadSpots(); });
Object.assign(A, {
  spotAsk() { openSheet('<div class="sb rs"><h1>分享我的位置</h1><p>所有好友會看到你所在的行政區和天氣，例如「臺北市 信義區　晴 22°C」。</p><p class="mute">不會分享精確位置。打開 app 時才更新，24 小時後朋友就看不到，隨時可以停止。</p><button class="pri wide" style="width:100%" data-a="spotOn">開始分享</button></div>'); },
  async spotOn() {
    if (!me()) return; const b = document.querySelector('[data-a=spotOn]'); if (b) { b.disabled = true; b.textContent = '定位中…'; }
    if (!put(WKEY, auth.id)) return; try { await putSpot(true); lastPut = Date.now(); closeSheet(); toast('已分享位置'); await loadSpots(true); } catch (e) { localStorage.removeItem(WKEY); if (b?.isConnected) { b.disabled = false; b.textContent = '開始分享'; } toast(e instanceof ApiError ? why(e) : e instanceof TypeError ? '連不上，請確認網路' : e.message); }
  },
  async spotNow() { if (!me()) return; put(WKEY, auth.id); try { await putSpot(true); lastPut = Date.now(); toast('已更新'); await loadSpots(true); } catch (e) { toast(e instanceof ApiError ? why(e) : e.message); } },
  spotOff: guard(async () => { const id = auth.id; localStorage.removeItem(WKEY); await dropSpot(id); spots = spots?.filter(s => s.id !== id); paintSpots(); toast('已停止分享'); }),
});
// 登出前先收回位置
const logoutS = logout; logout = async () => { if (sharing()) { try { await dropSpot(auth.id); } catch { } } localStorage.removeItem(WKEY); spots = null; spotsFor = ''; await logoutS(); };
autoSpots(); function autoSpots() { if (sharing()) loadSpots(); }
