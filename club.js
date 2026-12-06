'use strict';
/* 台大咖啡社：批鬥鍵發起咖啡對戰，其他社員投票 */
let fights = null, fightsFor = '', fightsAt = 0, fightBusy = false, noClub = false, triedFor = '', fightErr = false, duel = null;
const UUID = /^[0-9a-f-]{36}$/;
const cleanFight = f => ({ id: UUID.test(f.id) ? f.id : '', by: text(f.by_user, 36), vs: text(f.vs_user, 36), byN: text(f.by_name, 20) || '社員', vsN: text(f.vs_name, 20), byC: f.by_color, vsC: f.vs_color, say: text(f.say, 60), a: cleanPost({ user_id: '', id: '', data: f.a }), b: f.b ? cleanPost({ user_id: '', id: '', data: f.b }) : null, at: text(f.created_at, 40), ends: text(f.ends_at, 40), done: f.done === true || !!f.ends_at && Date.now() >= new Date(f.ends_at), mine: f.mine, na: num(f.na), nb: num(f.nb) });
const whoAmI = () => me() ? auth.id : 'guest';
const ready = () => fightsFor === whoAmI() && fights || [];
const forMe = () => ready().filter(f => !f.b && f.by !== auth?.id), toVote = () => ready().filter(f => f.b && !f.done && !f.mine && ![f.by, f.vs].includes(auth?.id));
async function loadFights(force) {
  if (!cloudOn || document.hidden || fightBusy || (!force && triedFor === whoAmI() && Date.now() - fightsAt < 30000)) return;
  fightBusy = true; const id = triedFor = whoAmI(); fightsAt = Date.now(); let moved = false;
  try { const r = me() ? await rpc('battle_list') : await http('/rest/v1/rpc/battle_list', { method: 'POST', body: {} }); if (whoAmI() !== id) { moved = true; return; } fights = r.map(cleanFight).filter(f => f.id); fightsFor = id; noClub = fightErr = false; }
  catch (e) { fightErr = true; if (e instanceof ApiError && e.status === 404) { noClub = true; fightsFor = id; } } finally { fightBusy = false; if (moved) loadFights(true); }
  paintClub();
}
const paintClub = () => { const b = $('#club'); if (b) { const t = document.createElement('template'); t.innerHTML = clubBlock(); if (t.innerHTML !== b.outerHTML) b.replaceWith(t.content); } const l = $('#fights'); if (l) l.innerHTML = fightsHtml(); };
const logo = '<img class="clogo" src="club.png" width="447" height="447" alt="webrewcoffee NTUCOFFEE" decoding="sync">';
function clubBlock() {
  if (!cloudOn) return ''; loadFights(); if (noClub && fightsFor === whoAmI()) return '<div id="club" hidden></div>';
  const n = forMe().length, v = toVote().length, live = ready().filter(f => f.b && !f.done).length;
  return `<section id="club" class="club" aria-label="台大咖啡社"><button class="cin" data-go="club">${logo}<span><b>台大咖啡社</b><small class="num${n || v ? ' hot' : ''}">${n ? `${n} 張戰帖等人應戰` : v ? `${v} 場等你投票` : live ? `${live} 場對戰中` : '目前沒有對戰'}</small></span></button><button class="pd" data-a="duel">批鬥</button></section>`;
}
const who2 = (id, n, c) => `${face({ ...(people?.find(x => x.id === id) || (id === auth?.id ? me() : {})), id, name: n, color: c })}<b>${esc(n)}</b>`;
const leftTime = s => { const m = Math.max(0, (new Date(s) - Date.now()) / 60000); return m >= 60 ? `剩 ${Math.floor(m / 60)} 小時` : `剩 ${Math.max(1, Math.ceil(m))} 分鐘`; };
const cup1 = p => { const s = (p.type === 'shop' ? [p.shop] : [p.roaster, p.method, p.ratio && '1:' + rd(p.ratio)]).filter(Boolean).join('，'); return `<div class="vc" style="${postArt(p)}"><b>${esc(p.title)}</b><small class="num">${esc(s)}</small>${p.flavors.length ? `<small>${esc(p.flavors.slice(0, 3).join('、'))}</small>` : ''}</div>`; };
function fightCard(f) {
  const seen = f.na != null && f.nb != null, t = seen ? f.na + f.nb : 0, me1 = !!auth && [f.by, f.vs].includes(auth.id), w = f.done && seen ? f.na > f.nb ? 'a' : f.nb > f.na ? 'b' : '' : '';
  const pct = k => t ? Math.round((k === 'a' ? f.na : f.nb) / t * 100) : 0, side = k => { const p = k === 'a' ? f.a : f.b, id = k === 'a' ? f.by : f.vs, n = k === 'a' ? f.byN : f.vsN, c = k === 'a' ? f.byC : f.vsC; return `<div class="vs1 ${w === k ? 'win' : w ? 'lose' : ''}"><div class="vw">${p ? who2(id, n, c) : `<b class="mute">${f.vs ? '等 ' + esc(n) + ' 應戰' : '等社員應戰'}</b>`}</div>${p ? cup1(p) : '<div class="vc wait"><b>?</b></div>'}${f.b && !f.done && !f.mine && !me1 ? `<button class="vb" data-a="fightVote" data-v="${f.id}|${k}">投這杯</button>` : seen && f.b ? `<div class="vt num"><b>${k === 'a' ? f.na : f.nb} 票</b>${f.mine === k ? '<small>你投的</small>' : ''}<i style="width:${pct(k)}%"></i></div>` : ''}</div>`; };
  const mine = !!auth && f.by === auth.id;
  return `<article class="vs" data-f="${f.id}">${f.say ? `<p class="say">「${esc(f.say)}」</p>` : ''}<div class="vs2">${side('a')}<span class="vx" aria-hidden="true">VS</span>${side('b')}</div><p class="vf num">${f.done ? (w ? `${esc(w === 'a' ? f.byN : f.vsN)} 獲勝` : t ? '平手' : '沒有人投票') : f.b ? leftTime(f.ends) : '戰帖，' + ago(f.at)}</p>${!f.b ? mine ? `<button class="wide" data-a="fightDrop" data-v="${f.id}">收回戰帖</button>` : `<div class="row"><button class="pri" style="flex:1" data-a="fightTake" data-v="${f.id}">應戰</button>${auth && f.vs === auth.id ? `<button data-a="fightNo" data-v="${f.id}">不接</button>` : ''}</div>` : ''}</article>`;
}
function ranks() {
  const m = {}; for (const f of ready()) if (f.done && f.b && f.na != null && f.na !== f.nb) for (const [id, n, c, won1] of [[f.by, f.byN, f.byC, f.na > f.nb], [f.vs, f.vsN, f.vsC, f.nb > f.na]]) { const x = m[id] ??= { id, n, c, w: 0, l: 0 }; won1 ? x.w++ : x.l++; }
  return Object.values(m).sort((a, b) => b.w - a.w || a.l - b.l).slice(0, 10);
}
function fightsHtml() {
  if (noClub) return '<p class="mute">對戰還沒開放。</p>'; if (fightsFor !== whoAmI() || !fights) return fightErr ? '<p class="mute">連不上，請確認網路。</p><button data-a="fightReload">重新整理</button>' : '<p class="mute">讀取中…</p>';
  const s = (t, l) => l.length ? `<h2>${t}</h2>${l.map(fightCard).join('')}` : '', pend = fights.filter(f => !f.b), r = ranks();
  return fights.length ? s('等人應戰', pend) + s('投票中', fights.filter(f => f.b && !f.done)) + (r.length ? `<h2>戰績</h2>${r.map((x, i) => `<div class="pr"><span class="num">${i + 1}</span>${who2(x.id, x.n, x.c)}<small class="num">${x.w} 勝 ${x.l} 敗</small></div>`).join('')}` : '') + s('打完的', fights.filter(f => f.done)) : '<p class="mute empty">還沒有人開戰。按批鬥，拿一杯咖啡出來。</p>';
}
function clubPage() {
  loadFights();
  return `<button class="link" data-go="log">‹ 紀錄</button><div class="chead">${logo}<div><h1>台大咖啡社</h1><p class="mute">鬥咖啡，不鬥人</p></div></div><button class="pd big" data-a="duel">批鬥</button><div id="fights">${fightsHtml()}</div>`;
}
PAGES.club = () => { shot = undefined; return clubPage(); };
const pickHtml = (h, p, act) => { const l = sorted().slice(0, 20); return `<div class="sb rs"><h1>${h}</h1><p class="mute">${p}</p>${l.map(b => `<button class="cr" data-a="${act}" data-v="${esc(b.id)}">${cover(b)}<span><b>${esc(title(b))}</b><small class="num">${esc(b.at.replace('T', ' '))}</small></span></button>`).join('') || '<p class="mute">先記一杯咖啡，才能上場。</p>'}</div>`; };
const needMe = () => { if (me()) return false; toast('先登入或註冊才能參加'); go('friends'); return true; };
const PRIV = '打開 app 的人都看得到你的名字和這杯的豆子、參數、風味和評分。心得和價錢不會公開。';
const fighter = id => { const b = db.brews.find(x => x.id === id); if (!b) return null; const d = toPost(b); delete d.notes; return d; };
const whyFight = e => e instanceof ApiError ? ({ quota: '你的戰帖太多了，先等人應戰', closed: '這場已經不能操作了', 'not friend': '要先成為朋友才能指名' }[e.message] || why(e)) : why(e);
const fdo = async (f, ok) => { try { await f(); if (ok) toast(ok); fightBusy = false; await loadFights(true); return true; } catch (e) { toast(whyFight(e)); fightBusy = false; loadFights(true); return false; } };
Object.assign(A, {
  duel() {
    if (needMe()) return; const b = document.querySelector('.pd'); if (b && !still.matches) { b.classList.remove('slam'); void b.offsetWidth; b.classList.add('slam'); navigator.vibrate?.([25, 30, 45]); }
    if (!people) loadFeed(); duel = { d: null, vs: '' }; openSheet(pickHtml('派哪杯上場？', PRIV, 'duelPick'));
  },
  duelPick(v) {
    const d = fighter(v); if (!d || !duel) return; duel.d = d; const fr = (people || []).filter(x => x.ok);
    $('#sheet .body').innerHTML = `<div class="sb rs"><h1>下戰帖</h1>${cup1(cleanPost({ user_id: '', id: '', data: d }))}<div class="lab" style="margin-top:18px">對手</div><div class="chips" style="flex-wrap:wrap" role="group" aria-label="對手"><button data-a="duelVs" data-v="" class="on" aria-pressed="true">全社，誰都可以</button>${fr.map(x => `<button data-a="duelVs" data-v="${esc(x.id)}" aria-pressed="false">${esc(x.name)}</button>`).join('')}</div><div class="lab" style="margin-top:18px">嗆一句（選填）</div><input id="dsay" class="pill" maxlength="60" placeholder="你那杯也敢叫耶加？" aria-label="嗆一句"><button class="pd big" data-a="duelGo" style="margin-top:20px">開戰</button></div>`; $('#sheet .panel').scrollTop = 0;
  },
  duelVs(v) { duel.vs = v; document.querySelectorAll('[data-a=duelVs]').forEach(e => { const on = e.dataset.v === v; e.classList.toggle('on', on); e.setAttribute('aria-pressed', on); }); },
  async duelGo() { if (!duel?.d) return; const b = document.querySelector('[data-a=duelGo]'); b.disabled = true; const x = duel; if (await fdo(() => rpc('battle_new', { vs: x.vs || null, data: x.d, say: $('#dsay').value.trim() }), '戰帖已送出')) { duel = null; closeSheet(); if (view.p !== 'club') go('club'); } else if (b.isConnected) b.disabled = false; },
  fightTake(v) { if (needMe()) return; duel = { take: v }; openSheet(pickHtml('用哪杯應戰？', PRIV, 'fightPick')); },
  async fightPick(v) { const d = fighter(v), id = duel?.take; if (!d || !id) return; duel = null; closeSheet(); if (await fdo(() => rpc('battle_answer', { bid: id, data: d }), '開打，投票 24 小時')) { const e = document.querySelector(`[data-f="${id}"]`); if (e && !still.matches) e.classList.add('clash'); } },
  fightReload() { loadFights(true); },
  fightNo(v) { if (confirm('不接這張戰帖？')) fdo(() => rpc('battle_answer', { bid: v, data: null }), '已婉拒'); },
  fightDrop(v) { if (confirm('收回這張戰帖？')) fdo(() => rpc('battle_drop', { bid: v }), '已收回'); },
  fightVote(v) { if (needMe()) return; const [id, s] = v.split('|'); fdo(() => rpc('battle_vote', { bid: id, side: s }), '已投票'); },
});
document.addEventListener('visibilitychange', () => { if (view.p === 'club' || view.p === 'log') loadFights(); });
