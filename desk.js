'use strict';
/* 標籤紀錄、沖煮台、杯印月曆、清單。最後載入，接手 app.js 的幾個頁面 */
const VKEY = 'coffeelog.view'; let mode = read(VKEY, 'label'), shown = 30, quick = false, flying = false;
const EASE = 'cubic-bezier(.22,.8,.2,1)', OUT = 'cubic-bezier(.2,.9,.2,1)';
const subOf = b => (b.type === 'shop' ? [b.shop, b.size] : [bean(b.beanId)?.roaster, b.method]).filter(Boolean).join('，');
const keyNums = b => (b.type === 'shop' ? [['杯量', b.size], ['價錢', cost(b) != null && '$' + rd(cost(b), 0)], ['冷熱', b.hot], ['評分', b.rating || '']] : [['粉量', b.dose], ['水量', b.water || b.yield], ['水溫', b.temp], ['時間', b.tbt && mmss(b.tbt)]]).map(([k, v]) => `<div>${k}<strong>${esc(v || '—')}</strong></div>`).join('');

/* ---------- 紀錄 ---------- */
function logPage() {
  const t = db.brews.filter(b => b.at.startsWith(day(new Date())));
  return `<div class="top"><div><h1 class="num">${p2(new Date().getMonth() + 1)}<i>.</i>${p2(new Date().getDate())}</h1><p class="num">今天 <span data-n="${t.length}">${t.length}</span> 杯</p>${hereLine()}</div><div class="tr">${setBtn()}${globalThis.homeFace?.() || ''}</div></div>
  <div class="go2"><button data-go="cups">團體杯測</button><button data-go="shops">逛烘豆商</button><button data-a="drawOpen">抽豆子</button><button data-a="looks">外觀</button></div>${clubBlock()}
  ${draft?.kind === 'brew' ? '<button class="resume" data-a="resume">有一筆還沒存的紀錄，繼續</button>' : ''}
  <div class="find2"><input id="q" type="search" placeholder="搜尋豆子、店家、心得" aria-label="搜尋" value="${esc(query)}"><div class="sw2" role="group" aria-label="顯示方式">${[['label', '標籤'], ['rows', '清單']].map(([v, n]) => `<button data-a="mode" data-v="${v}" class="${mode === v ? 'on' : ''}" aria-pressed="${mode === v}">${n}</button>`).join('')}</div></div><div id="list" class="${mode}">${listHtml()}</div>`;
};
function listHtml() {
  const q = query.trim().toLowerCase(), all = sorted().filter(b => !q || [title(b), b.method, b.shop, b.place, b.wx, b.notes, b.grinder, ...(b.flavors || [])].join(' ').toLowerCase().includes(q)); let d = '';
  if (!all.length) return `<p class="mute empty">${q ? '找不到符合的紀錄。' : '還沒有紀錄。點右下角的＋開始。自己沖的話，先到「豆子」建檔會更方便。'}</p>`;
  const dn = b => { const k = b.at.slice(0, 10), a = age(k); return a === 0 ? '今天' : a === 1 ? '昨天' : `${+k.slice(5, 7)}/${+k.slice(8)}`; };
  return all.slice(0, shown).map(b => {
    const id = esc(b.id), act = '<span class="act" aria-hidden="true">再喝一次</span><span class="act del" aria-hidden="true">刪除</span>';
    if (mode === 'label') return `<div class="lbw" data-sw="${id}">${act}<button class="lb" data-go="brew" data-id="${id}" style="${skinS(b)}"><span class="t"><b>${esc(title(b))}</b><em class="num">${dn(b)}</em></span><span class="s"><span>${esc(subOf(b))}</span>${b.rating ? `<span class="num">${b.rating}/5</span>` : ''}</span></button></div>`;
    const k = b.at.slice(0, 10), h = k !== d ? `<div class="dy num">${dn(b)}</div>` : ''; d = k;
    return `${h}<div class="it" data-sw="${id}">${act}<div class="fr"><button class="rw" data-a="unfold" data-v="${id}" aria-expanded="false"><b>${esc(title(b))}</b><span class="num">${b.rating ? b.rating + '/5' : ''}</span><small>${esc(subOf(b))}</small></button><div class="more2"><div inert><div class="k4 num">${keyNums(b)}</div><div class="row"><button data-a="sheetAgain" data-v="${id}">再喝一次</button><button data-go="brew" data-id="${id}">看全部</button></div></div></div></div></div>`;
  }).join('') + (all.length > shown ? '<button class="older" data-a="older">更早的紀錄</button>' : '');
};
function brewPage() {
  const b = db.brews.find(x => x.id === view.id); if (!b) return logPage();
  const r = ratioOf(b), e = eyOf(b), q = cost(b), u = (v, s) => v !== '' && v != null ? v + s : '', t = v => v ? mmss(v) : '';
  const dl = a => `<dl class="num">${a.filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  const main = b.type === 'shop' ? [['店家', b.shop], ['杯量', b.size], ['冷熱', b.hot], ['豆子／產地', b.shopBean], ['加料', b.extra]] : [['沖煮方式', b.method], ['粉量', u(b.dose, ' g')], ['注水量', u(b.water, ' g')], ['粉水比', r && '1:' + rd(r, 2)], ['水溫', u(b.temp, ' °C')], ['TBT', t(b.tbt)], ['磨豆機', b.grinder], ['研磨刻度', b.grind], ['粗細', b.coarse], ['顆粒度', u(b.micron, ' µm')], ['濾紙／濾網', b.filter], ['用水', b.waterType], ['水質', u(b.ppm, ' ppm')], ['悶蒸水量', u(b.bloomW, ' g')], ['悶蒸時間', t(b.bloomT)], ['壓力', u(b.bar, ' bar')], ['冰塊', u(b.ice, ' g')], ['第一滴', t(b.first)], ['滴濾完成', t(b.draw)], ['咖啡液重', u(b.yield, ' g')], ['TDS', u(b.tds, ' %')], ['萃取率', e && rd(e, 2) + ' %']];
  return `<article class="lp" style="${skin(b)}"><div class="heads"><button data-go="log" aria-label="返回">${ico('<path d="M14.500 5l-7 7 7 7"/>')}</button><button data-a="editBrew">編輯</button></div>
  <h1>${esc(title(b))}</h1><p class="num">${esc(subOf(b))}</p><p class="num">${esc(b.at.replace('T', '　'))}</p>
  <div class="lpb">${b.rating ? `<div class="huge num" aria-label="評分 ${b.rating}，滿分 5">${b.rating}/5</div>` : '<div class="gap"></div>'}
  ${dl([['風味', (b.flavors || []).join('、')], ...main, ['價錢', q != null && (num(b.price) == null ? '約 ' : '') + '$' + rd(q)], ['地點', b.place], ['天氣', b.wx]])}
  ${b.steps?.length ? `<h2>注水</h2>${pourChart(b)}${dl(b.steps.map(s => [mmss(s.t || 0), [u(s.w, ' g'), s.note].filter(Boolean).join('　') || '—']))}` : ''}
  ${b.notes || Object.keys(b.sense || {}).length ? `<h2>心得</h2>${radar(b)}${dl(SENSE.map(([k, l]) => [l, b.sense?.[k] != null ? String(b.sense[k]) : '']))}${b.notes ? `<p class="nt">${esc(b.notes)}</p>` : ''}` : ''}
  <button class="pri wide" data-a="again">用同樣參數再記一杯</button><button class="wide del" data-a="delBrew">刪除這筆</button></div></article>`;
};

/* 抽出、放回 */
const morph0 = morph; morph = p => quick ? (p(), Promise.resolve()) : morph0(p);
const enter0 = enter; enter = el => { if (!quick) enter0(el); };
const go1 = go, lbOf = id => [...document.querySelectorAll('.lbw')].find(e => e.dataset.sw === id);
const part = (el, from, to) => { const a = [...document.querySelectorAll('.lbw')], i = a.indexOf(el), h = innerHeight; a.forEach((x, j) => { if (j === i) return; x.style.zIndex = j > i ? 2 : 0; const y = v => `translateY(${j < i ? -v : v}px)`; x.animate([{ transform: y(from * h) }, { transform: y(to * h) }], { duration: 430, easing: OUT, fill: 'both' }).onfinish = e => { if (!to) { e.target.cancel(); x.style.zIndex = ''; } }; }); };
function ghost(el, y0, y1, done) {
  const r = el.getBoundingClientRect(), f = document.createElement('div'); f.className = 'fly'; f.style.cssText = el.querySelector('.lb').style.cssText + `;left:${r.left}px;width:${r.width}px`; f.innerHTML = el.querySelector('.lb').innerHTML; f.setAttribute('aria-hidden', 'true'); document.body.append(f); flying = true; el.style.visibility = 'hidden';
  let ok; const end = () => { if (ok) return; ok = 1; flying = false; el.style.visibility = ''; done(); f.remove(); };
  f.animate([{ transform: `translateY(${y0}px)` }, { transform: `translateY(${y1}px)` }], { duration: 430, easing: EASE, fill: 'both' }).onfinish = end; setTimeout(end, 520);
}
const plain = (p, id) => { quick = true; try { go1(p, id); } finally { quick = false; } };
function putBack(dy = 0) {
  const id = view.id; plain('log'); const el = lbOf(id); if (!el) return; let r = el.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) { el.scrollIntoView({ block: 'center' }); r = el.getBoundingClientRect(); }
  part(el, 1, 0); ghost(el, dy, r.top, () => el.querySelector('.lb').focus({ preventScroll: true }));
}
go = function (p, id) {
  if (flying) return; const ok = !still.matches && !document.hidden;
  if (ok && p === 'brew' && view.p === 'log') { const el = lbOf(id); if (el) { const y = el.getBoundingClientRect().top; part(el, 0, 1); return ghost(el, y, 0, () => { plain('brew', id); $('.lp')?.classList.add('arrive'); }); } }
  if (ok && p === 'log' && view.p === 'brew' && mode === 'label' && db.brews.some(b => b.id === view.id)) return putBack();
  go1(p, id);
};
{ // 單杯頁：在頂端往下拉，放回去
  let y0 = null, dy = 0; const lp = () => view.p === 'brew' && $('.lp');
  document.addEventListener('touchstart', e => { y0 = lp() && scrollY <= 0 && e.touches.length === 1 && e.target.closest('.lp') ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  document.addEventListener('touchmove', e => { if (y0 == null) return; const d = e.touches[0].clientY - y0; if (d <= 0 && !dy) { if (d < -6) y0 = null; return; } if (d < 6 && !dy) return; dy = Math.max(0, d); e.preventDefault(); const l = lp(); if (l) { l.style.transition = 'none'; l.style.transform = `translateY(${dy}px)`; } }, { passive: false });
  const end = () => { if (y0 == null) return; y0 = null; const l = lp(); if (!l || !dy) return; l.style.transition = ''; if (dy > 110) { if (mode === 'label' && !still.matches) putBack(dy); else go('log'); } else l.style.transform = ''; };
  document.addEventListener('touchend', end); document.addEventListener('touchcancel', end);
}
{ // 左滑再喝一次、右滑刪除
  let s = null, skip = false;
  document.addEventListener('pointerdown', e => { const w = e.target.closest('[data-sw]'); s = w && e.isPrimary ? { w, el: w.lastElementChild, x: e.clientX, y: e.clientY, d: 0, on: false } : null; skip = false; });
  document.addEventListener('pointermove', e => { if (!s) return; const dx = e.clientX - s.x, dy = e.clientY - s.y; if (!s.on) { if (Math.abs(dy) > 10) { s = null; return; } if (Math.abs(dx) < 10) return; s.on = true; s.r = dx > 0; s.w.classList.add('swiping'); s.w.classList.toggle('swr', s.r); s.el.style.transition = 'none'; } const m = s.r ? dx : -dx, k = Math.max(0, m > 150 ? 150 + (m - 150) / 4 : m); s.d = s.r ? k : -k; s.el.style.transform = `translateX(${s.d}px)`; s.w.classList.toggle('armed', k > 100); });
  const end = ok => { if (!s) return; const { w, el, on, d } = s; s = null; if (!on) return; skip = true; setTimeout(() => skip = false, 60); el.style.transition = ''; el.style.transform = ''; w.classList.remove('armed'); setTimeout(() => w.classList.remove('swiping', 'swr'), 420); if (ok && d < -100) A.sheetAgain(w.dataset.sw); if (ok && d > 100) drop('brew', w.dataset.sw); };
  document.addEventListener('pointerup', () => end(true)); document.addEventListener('pointercancel', () => end(false));
  document.addEventListener('click', e => { if (skip) { skip = false; e.stopPropagation(); e.preventDefault(); } }, true);
}

{ // 長按刪除（豆子、杯測、烘豆商、訂閱）
  let h = null, skip = false; const stop = () => { if (!h) return; clearTimeout(h.t); clearTimeout(h.p); h.el.classList.remove('press'); h = null; };
  document.addEventListener('pointerdown', e => { const el = e.isPrimary && e.target.closest?.('[data-hold]'); stop(); if (!el) return; h = { el, x: e.clientX, y: e.clientY, p: setTimeout(() => el.classList.add('press'), 150), t: setTimeout(() => { const [k, ...r] = el.dataset.hold.split('|'); stop(); skip = true; setTimeout(() => skip = false, 700); drop(k, r.join('|')); }, 750) }; });
  document.addEventListener('pointermove', e => { if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) stop(); });
  document.addEventListener('pointerup', stop); document.addEventListener('pointercancel', stop); addEventListener('scroll', stop, true);
  document.addEventListener('click', e => { if (skip && e.target.closest?.('[data-hold]')) { skip = false; e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('contextmenu', e => { if (e.target.closest?.('[data-hold]')) e.preventDefault(); });
}

/* ---------- 再喝一次（底部面板） ---------- */
let re = null; const QK = { dose: ['粉量 g', .5], water: ['水量 g', 5], yield: ['液重 g', 1], temp: ['水溫 °C', 1], price: ['價錢', 5] };
const reKeys = () => (re.type === 'shop' ? ['price'] : ['dose', isEsp(re) ? 'yield' : 'water', 'temp']).filter(k => num(re[k]) != null);
const reRatio = () => ratioOf(re) ? '1:' + rd(ratioOf(re)) : '—';
function reHtml() {
  return `<div class="sb rs"><h1>${esc(title(re))}</h1><p class="mute">照上次，改不一樣的就好</p>${reKeys().map(k => `<div class="ln"><span>${QK[k][0]}</span><span class="st"><button data-a="reStep" data-v="${k}:-1" aria-label="減少${QK[k][0]}">−</button><output class="num" id="re-${k}">${rd(num(re[k]), 2)}</output><button data-a="reStep" data-v="${k}:1" aria-label="增加${QK[k][0]}">＋</button></span></div>`).join('')}${re.type === 'home' ? `<div class="ln"><span>粉水比</span><output class="num" id="re-r">${reRatio()}</output></div>` : ''}<div class="ln"><span>評分</span><span class="st r5">${[1, 2, 3, 4, 5].map(i => `<button data-a="reRate" data-v="${i}" aria-label="${i} 分" aria-pressed="${re.rating === i}" class="${re.rating >= i ? 'on' : ''}">${i}</button>`).join('')}</span></div>${globalThis.cloudReady?.() && me() ? `<label class="ln"><span>分享給朋友</span><input type="checkbox" id="re-s" ${re.share ? 'checked' : ''}></label>` : ''}<button class="pri wide" data-a="reSave">儲存</button><button class="wide" data-a="reFull">${re.type === 'home' ? '到沖煮台計時' : '填更多'}</button></div>`;
}
function fresh(b) { const o = { ...structuredClone(b), id: uid(), at: now(), rating: 0, notes: '', flavors: [], sense: {}, steps: [], share: !!globalThis.defaultShare?.() }; for (const k of ['tbt', 'first', 'draw', 'tds', 'caffeine', 'place', 'wx']) delete o[k]; if (!isEsp(o)) delete o.yield; if (o.type === 'home') delete o.price; return o; }
Object.assign(A, {
  mode(v) { mode = v; put(VKEY, v); morph(() => { render(false); }); },
  older() { shown += 60; $('#list').innerHTML = listHtml(); },
  unfold(v) { const w = [...document.querySelectorAll('.it')].find(e => e.dataset.sw === v), on = w.classList.toggle('op'); w.querySelector('.rw').setAttribute('aria-expanded', on); w.querySelector('.more2>div').inert = !on; },
  sheetAgain(v) { const b = db.brews.find(x => x.id === v); if (!b) return; re = fresh(b); re.from = v; openSheet(reHtml()); },
  reStep(v) { const [k, s] = v.split(':'), o = $('#re-' + k); re[k] = String(Math.max(0, rd(num(re[k]) + s * QK[k][1], 2))); o.textContent = re[k]; o.classList.remove('bump'); void o.offsetWidth; o.classList.add('bump'); if ($('#re-r')) $('#re-r').textContent = reRatio(); },
  reRate(v) { re.rating = re.rating === +v ? 0 : +v; document.querySelectorAll('[data-a=reRate]').forEach(e => { e.classList.toggle('on', re.rating >= +e.dataset.v); e.setAttribute('aria-pressed', re.rating === +e.dataset.v); }); },
  reSave() { const { from, ...o } = re, prev = db.brews; if ($('#re-s')) o.share = $('#re-s').checked; db.brews = [...prev, o]; if (!save()) { db.brews = prev; return; } stamp(o.id); closeSheet(); scrollTo(0, 0); render(); toast('已儲存'); const f = document.querySelector('[data-sw]'); if (f && !still.matches) f.animate([{ transform: 'translateY(-70px)', marginBottom: `-${f.offsetHeight}px`, opacity: 0 }, { transform: 'none', marginBottom: 0, opacity: 1 }], { duration: 520, delay: 200, fill: 'backwards', easing: EASE }); },
  reFull() { const { from, ...o } = re; closeSheet(); if (draft?.kind === 'brew') return toast('請先存好或取消目前的咖啡紀錄'); o.share = !!globalThis.defaultShare?.(); start('brew', o); },
});

/* ---------- 沖煮台 ---------- */
let tab = 'dose', printed = false;
const PM = { dose: ['粉量', 'g', .5, 5, 60, 15], water: ['水量', 'g', 5, 20, 1000, 240], yield: ['液重', 'g', 1, 10, 120, 36], temp: ['水溫', '°C', 1, 60, 100, 92] }, TW = 14;
const tabs = b => ['dose', isEsp(b) ? 'yield' : 'water', 'temp'];
const tabHtml = b => tabs(b).map(k => `<button type="button" data-a="tab" data-v="${k}" class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}">${PM[k][0]}<b class="num">${num(b[k]) != null ? rd(num(b[k]), 2) + PM[k][1] : '—'}</b></button>`).join('');
const ticks = () => { const p = PM[tab]; let h = ''; for (let i = 0; i <= (p[4] - p[3]) / p[2]; i++) h += `<i class="${i % 5 ? '' : 'm'}" style="left:${i * TW}px"></i>${i % 5 ? '' : `<span style="left:${i * TW}px">${rd(p[3] + i * p[2])}</span>`}`; return h; };
const tickX = b => { const p = PM[tab], v = Math.min(p[4], Math.max(p[3], num(b[tab]) ?? p[5])); return `translateX(${-(v - p[3]) / p[2] * TW}px)`; };
const clockOf = b => draft.start || draft.base ? elapsed() : num(b.tbt) || 0;
const goal = b => { const l = sorted().find(x => x.id !== b.id && x.type === 'home' && num(x.tbt) && x.method === b.method && (!b.beanId || x.beanId === b.beanId)) || sorted().find(x => x.id !== b.id && num(x.tbt) && x.method === b.method); return l ? num(l.tbt) : isEsp(b) ? 30 : 150; };
function curve(b) {
  const now = clockOf(b), T = Math.max(goal(b), now, 1), W = Math.max(num(b[isEsp(b) ? 'yield' : 'water']) || 0, ...(b.steps || []).map(s => num(s.w) || 0), 1), X = t => rd(t / T * 300), Y = w => rd(108 - w / W * 98);
  const p = (b.steps || []).filter(s => num(s.w) != null).map(s => [num(s.t) || 0, num(s.w)]).sort((x, y) => x[0] - y[0]);
  let d = 'M0 108'; for (const [t, w] of p) d += `L${X(t)} ${Y(w)}`; if (p.length) d += `L${X(Math.max(now, p.at(-1)[0]))} ${Y(p.at(-1)[1])}`;
  return `<path d="M0 108L${X(goal(b))} 10" stroke-dasharray="4 5"/>${p.length ? `<path d="${d}" stroke-width="3"/>` : ''}<path d="M${X(now)} 0V108" stroke="#d9480f" stroke-width="2"/>`;
}
const tapeText = b => `<b>${esc(title(b))}</b><span>${esc([b.method, num(b.dose) && `${b.dose}g`, num(b[isEsp(b) ? 'yield' : 'water']) && `${b[isEsp(b) ? 'yield' : 'water']}g`, num(b.temp) && `${b.temp}°C`, clockOf(b) && mmss(clockOf(b))].filter(Boolean).join('　'))}</span><em>往下撕，存起來</em>`;
function paintDesk() {
  const b = draft?.o; if (!b || !$('.lcd')) return;
  $('#dra').textContent = ratioOf(b) ? '1:' + rd(ratioOf(b)) : '1:—'; $('.tabs3').innerHTML = tabHtml(b); $('.ticks').style.transform = tickX(b); $('#cv').innerHTML = curve(b); const w = $('.wheel'); w.setAttribute('aria-valuenow', num(b[tab]) ?? ''); w.setAttribute('aria-valuetext', PM[tab][0] + ' ' + (b[tab] ?? '未填')); const t = $('.tape'); if (t) t.innerHTML = tapeText(b);
  const l = b.steps.at(-1); $('#dw').textContent = num(l?.w) ? l.w + ' g' : '';
}
setInterval(() => { if (draft?.start && view.p === 'form' && $('#cv')) $('#cv').innerHTML = curve(draft.o); }, 250);
const brewForm0 = brewForm;
const rateCard = b => `<div class="card"><h2>評分與心得</h2><div class="r5 bigr">${[1, 2, 3, 4, 5].map(i => `<button data-a="rate" data-v="${i}" aria-label="${i} 分" class="${b.rating >= i ? 'on' : ''}">${i}</button>`).join('')}</div>`;
brewForm = function () {
  const b = draft.o; let h = brewForm0().replace(/<div class="card"><h2>評分與心得<\/h2><div class="stars">.*?<\/div>/s, () => rateCard(b)); if (b.type !== 'home') return h;
  if (!tabs(b).includes(tab)) tab = 'dose';
  const cut = (a, z) => { const i = h.indexOf(a), j = h.indexOf(z, i); const r = h.slice(i, j); h = h.slice(0, i) + h.slice(j); return r; };
  const gear = cut('<div class="card grid"><h2 class="full" style="margin:0">豆子與器具', '<div class="card grid"><h2 class="full" style="margin:0">配方');
  const recipe = cut('<div class="card grid"><h2 class="full" style="margin:0">配方', '<div class="card dark">');
  const time = cut('<div class="card dark">', '<div class="card grid"><h2 class="full" style="margin:0">萃取結果');
  const res = cut('<div class="card grid"><h2 class="full" style="margin:0">萃取結果', '<div class="card"><h2>評分與心得');
  const steps = time.slice(time.indexOf('</div>', time.indexOf('data-a="reset"')) + 6, time.lastIndexOf('<div class="grid">')), tms = time.slice(time.lastIndexOf('<div class="grid">'), time.lastIndexOf('</div>'));
  const gi = gear.indexOf('<label class="f ', gear.indexOf('data-k="beanId"')), g1 = gear.slice(0, gi), g2 = gear.slice(gi), run = !!draft.start, some = !run && clockOf(b) > 0, fresh = printed; printed = false;
  const desk = `<section class="desk" aria-label="沖煮台"><div class="lcd"><div class="row between num"><span id="dra"></span><span id="dw"></span></div><div class="time num" id="clock"${run ? '' : ' role="button" tabindex="0" data-a="setTime" aria-label="點一下直接輸入沖煮時間"'}>${mmss(clockOf(b))}</div><svg id="cv" viewBox="0 0 300 112" preserveAspectRatio="none" fill="none" stroke="#1c1d1a" stroke-width="1.500" aria-hidden="true">${curve(b)}</svg></div>
  <div class="tabs3">${tabHtml(b)}</div><div class="wheel" role="slider" tabindex="0" aria-label="調整${PM[tab][0]}" aria-valuemin="${PM[tab][3]}" aria-valuemax="${PM[tab][4]}"><div class="ticks num" style="transform:${tickX(b)}">${ticks()}</div></div>
  <button class="key ${run ? 'run' : ''}" data-a="timer">${run ? '沖好了' : draft.base ? '繼續計時' : '開始沖'}</button><div class="key2"><button data-a="step">記錄注水</button><button data-a="reset">歸零</button></div>${steps.trim() ? `<div class="steps">${steps}</div>` : ''}
  ${some ? `<div class="slot"><div class="tape ${fresh ? 'print' : ''}" role="button" tabindex="0" aria-label="儲存這杯">${tapeText(b)}</div></div>` : ''}</section>`;
  const at = h.indexOf('<div class="card"><h2>評分與心得'), open = k => draft.more?.includes(k) ? 'open' : '';
  return h.slice(0, at) + `${g1}</div>${desk}` + h.slice(at).replace('<div class="card grid"><label class="f full"><span>時間', m => `<details class="card" data-mo="g" ${open('g')}><summary>器具與研磨</summary><div class="grid">${g2}</details><details class="card" data-mo="r" ${open('r')}><summary>直接輸入數字</summary>${recipe.replace('<h2 class="full" style="margin:0">配方</h2>', '').replace('class="card grid"', 'class="grid"')}</details><details class="card" data-mo="t" ${open('t')}><summary>時間與萃取</summary>${tms}${res.replace('<h2 class="full" style="margin:0">萃取結果</h2>', '').replace('class="card grid"', 'class="grid"')}</details>` + m);
};
document.addEventListener('toggle', e => { const k = e.target.dataset?.mo; if (!k || !draft) return; draft.more = e.target.open ? [...new Set([...(draft.more || []), k])] : (draft.more || []).filter(x => x !== k); }, true);
const timer0 = A.timer; A.timer = () => { printed = !!draft.start; timer0(); if (printed) printed = false; };
// 沒用計時器也能記時間：沒在計時的時候點時間就能直接輸入，例如 2:30；只打數字的話，20 以下當分鐘，以上當秒
A.setTime = () => {
  if (!draft || draft.start) return;
  const cur = clockOf(draft.o), v = prompt('沖煮時間，例如 2:30', cur ? mmss(cur) : ''); if (v == null) return;
  const t = v.trim().replace(/[：'’分]/g, ':').replace(/秒|:$/g, ''), m = /^(\d+):(\d{1,2})$/.exec(t);
  const s = !t ? null : m ? +m[1] * 60 + +m[2] : /^\d+(\.\d+)?$/.test(t) ? Math.round(+t < 20 ? +t * 60 : +t) : NaN;
  if (Number.isNaN(s) || s > 5999) return toast('看不懂這個時間，請輸入像 2:30 這樣');
  draft.base = 0; if (s == null) delete draft.o.tbt; else draft.o.tbt = s; saveDraft(); render(false);
};
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.a === 'setTime') { e.preventDefault(); A.setTime(); } });
const reset0 = A.reset; A.reset = () => { delete draft.o.tbt; reset0(); };
A.tab = v => { tab = v; saveDraft(); $('.ticks').innerHTML = ticks(); const w = $('.wheel'), p = PM[v]; w.setAttribute('aria-label', '調整' + p[0]); w.setAttribute('aria-valuemin', p[3]); w.setAttribute('aria-valuemax', p[4]); paintDesk(); $(`[data-a=tab][data-v=${v}]`)?.focus({ preventScroll: true }); };
function setTab(v) {
  const p = PM[tab], b = draft.o; b[tab] = String(rd(Math.min(p[4], Math.max(p[3], Math.round(v / p[2]) * p[2])), 2));
  const i = $(`[data-k=${tab}]`); if (i) i.value = b[tab]; if ($('#ratio')) $('#ratio').value = ratioOf(b) ? rd(ratioOf(b), 2) : ''; if ($('#calc')) $('#calc').textContent = computed(b);
  const q = cost({ ...b, price: '' }); $('[data-k=price]').placeholder = q != null ? '約 ' + rd(q) : ''; paintDesk(); saveDraft();
}
const render0 = render; render = (...a) => { render0(...a); paintDesk(); };
document.addEventListener('input', () => paintDesk());
document.addEventListener('change', e => { if (e.target.dataset?.k === 'method') { saveDraft(); render(false); } });
{ // 刻度與紙條
  let g = null;
  document.addEventListener('pointerdown', e => { if (!e.isPrimary) return; const w = e.target.closest('.wheel'), t = e.target.closest('.tape'); if (w) g = { w, x: e.clientX, v: num(draft.o[tab]) ?? PM[tab][5] }; else if (t) { g = { t, y: e.clientY, d: 0 }; t.classList.remove('print'); } });
  document.addEventListener('pointermove', e => { if (!g) return; if (g.w) setTab(g.v - (e.clientX - g.x) / TW * PM[tab][2]); else { g.d = Math.max(0, e.clientY - g.y); g.t.style.transition = 'none'; g.t.style.transform = `translateY(${g.d}px) rotate(${g.d / 14}deg)`; } });
  const tear = t => { t.style.transition = ''; if (still.matches) return A.saveBrew(); t.classList.add('tear'); setTimeout(() => { A.saveBrew(); if (view.p === 'form') { t.classList.remove('tear'); t.style.transform = ''; } }, 320); };
  const end = e => { if (!g) return; const { t, d, w, x } = g; g = null; if (t) { t.style.transition = ''; t.style.transform = ''; if (e.type === 'pointerup' && d > 24) tear(t); } };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  document.addEventListener('keydown', e => {
    if (e.target.classList?.contains('wheel')) { const s = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (s) { e.preventDefault(); setTab((num(draft.o[tab]) ?? PM[tab][5]) + s * PM[tab][2]); } }
    if (e.target.classList?.contains('tape') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tear(e.target); }
  });
}

/* ---------- 杯印月曆 ---------- */
let calM = 0, poured = 0;
const CN12 = '一二三四五六七八九十'.split('').concat('十一', '十二');
function calHtml() {
  const n = new Date(), f = new Date(n.getFullYear(), n.getMonth() + calM, 1), y = f.getFullYear(), m = f.getMonth(), len = new Date(y, m + 1, 0).getDate(), td = day(n); let h = '<u></u>'.repeat(f.getDay()), total = 0;
  for (let i = 1; i <= len; i++) { const k = day(new Date(y, m, i)), bs = sorted().filter(b => b.at.startsWith(k)); total += bs.length; const z = Math.min(44, 22 + bs.length * 6); h += bs.length ? `<button data-a="dayOpen" data-v="${k}" class="${k === td ? 'td' : ''}" aria-label="${m + 1} 月 ${i} 日，${bs.length} 杯"><em style="--i:${i};width:${z}px;height:${z}px;${skin(bs[0])}">${bs.length > 1 ? bs.length : ''}</em>${i}</button>` : `<u class="${k === td ? 'td' : ''}"><em class="none" style="--i:${i}"></em>${i}</u>`; }
  return `<div id="cal"><div class="row between"><div><h1>${CN12[m]}月</h1><p class="num">${y === n.getFullYear() ? '' : y + '，'}${total} 杯</p></div><div class="row"><button data-a="calGo" data-v="-1" aria-label="上個月" class="sq">${ico('<path d="M14.500 5l-7 7 7 7"/>')}</button><button data-a="calGo" data-v="1" aria-label="下個月" class="sq" ${calM >= 0 ? 'disabled' : ''}>${ico('<path d="M9.500 5l7 7-7 7"/>')}</button></div></div><div class="cal num">${h}</div></div>`;
}
const stats1 = PAGES.stats;
PAGES.stats = () => calHtml() + `<div class="pour"><button class="cupb" aria-label="按住倒咖啡，放開記一杯"><i></i><span class="num">按住</span></button><p>在外面喝？按住杯子，<br>倒到差不多的量再放開</p></div>` + stats1().replace('<h1>統計</h1>', '');
function dayOpen(k, el) {
  closeDay(true); const bs = sorted().filter(b => b.at.startsWith(k)).reverse(), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 24, f = document.createElement('div'); f.id = 'dayv'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', k);
  f.style.cssText = skin(bs.at(-1)); f.back = el; f.dataset.o = `${x}px ${y}px`; f.innerHTML = `<button class="sq cl" data-a="dayClose" aria-label="關閉">✕</button><h1>${+k.slice(5, 7)} 月 ${+k.slice(8)} 日</h1><p class="num">${bs.length} 杯</p>${bs.map(b => `<button class="dr" data-a="dayGo" data-v="${esc(b.id)}"><b>${esc(title(b))}</b><span class="num">${b.rating ? b.rating + '/5' : ''}</span><small class="num">${esc([b.at.slice(11), subOf(b)].filter(Boolean).join('　'))}</small></button>`).join('')}`;
  document.body.append(f); $('#app').inert = $('#nav').inert = true; document.documentElement.classList.add('lock'); if (!still.matches) f.animate([{ clipPath: `circle(14px at ${x}px ${y}px)` }, { clipPath: `circle(150% at ${x}px ${y}px)` }], { duration: 620, easing: OUT }); f.querySelector('.cl').focus({ preventScroll: true });
}
function closeDay(now) { const f = $('#dayv'); if (!f) return; f.id = ''; f.className = 'dayv'; $('#app').inert = $('#nav').inert = false; document.documentElement.classList.remove('lock'); if (now || still.matches) return f.remove(); f.back?.focus?.({ preventScroll: true }); f.animate([{ clipPath: `circle(150% at ${f.dataset.o})` }, { clipPath: `circle(0px at ${f.dataset.o})` }], { duration: 420, easing: 'ease-in', fill: 'both' }); setTimeout(() => f.remove(), 420); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDay(); });
function repaintCal() { const c = $('#cal'); if (c) c.outerHTML = calHtml(); }
Object.assign(A, {
  calGo(v) { calM = Math.min(0, calM + +v); repaintCal(); $(`[data-a=calGo][data-v="${v}"]`)?.focus({ preventScroll: true }); },
  dayOpen(v) { dayOpen(v, $(`[data-a=dayOpen][data-v="${v}"]`)); }, dayClose: () => closeDay(),
  dayGo(v) { closeDay(true); go('brew', v); },
  pourSave(v) { const b = { ...blank('shop'), drink: v, size: poured + ' ml', share: false }, prev = db.brews; db.brews = [...prev, b]; if (!save()) { db.brews = prev; return; } stamp(b.id); closeSheet(); calM = 0; render(false); pourMore(b.id); const e = $(`[data-v="${day(new Date())}"] em`); if (e && !still.matches) e.animate([{ transform: 'translate(-50%,-50%) scale(2.6)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }], { duration: 480, easing: EASE }); },
});
// 快速記完，補上店家、冷熱、評分、價錢、心得；不填也已經存好了
let pm = null;
function pourMore(id) {
  const b = db.brews.find(x => x.id === id); if (!b) return; pm = { id, rating: 0, hot: '' };
  openSheet(`<div class="sb rs"><h1>${esc(b.drink)}　<span class="num">${esc(b.size)}</span></h1><p class="mute">已經記下了。想補充的再填，不填也可以。</p>
  <label class="f"><span>店家</span><input id="pm-shop" list="pm-shops" maxlength="60" autocomplete="off" placeholder="—"><datalist id="pm-shops">${past('shop').map(x => `<option value="${esc(x)}">`).join('')}</datalist></label>
  <div class="lab" style="margin-top:14px">冷熱</div><div class="chips">${['熱', '冰', '去冰', '溫'].map(x => `<button data-a="pmHot" data-v="${x}">${x}</button>`).join('')}</div>
  <div class="lab" style="margin-top:14px">評分</div><div class="r5 bigr">${[1, 2, 3, 4, 5].map(i => `<button data-a="pmRate" data-v="${i}" aria-label="${i} 分">${i}</button>`).join('')}</div>
  <label class="f"><span>價錢</span><input id="pm-price" inputmode="decimal" placeholder="—"></label>
  <label class="f full"><span>心得</span><textarea id="pm-notes" placeholder="喝起來如何？"></textarea></label>
  <button class="pri" style="width:100%;margin-top:16px" data-a="pmSave">存好了</button><div class="row" style="margin-top:8px"><button class="link" style="flex:1" data-a="closeSheet">不用了</button><button class="link" style="flex:1" data-a="pmFull">打開完整表單</button></div></div>`);
}
Object.assign(A, {
  pmHot(v) { pm.hot = pm.hot === v ? '' : v; document.querySelectorAll('[data-a=pmHot]').forEach(e => e.classList.toggle('on', e.dataset.v === pm.hot)); },
  pmRate(v) { pm.rating = pm.rating === +v ? 0 : +v; document.querySelectorAll('[data-a=pmRate]').forEach(e => e.classList.toggle('on', +e.dataset.v <= pm.rating)); if (pm.rating === 5 && typeof quake === "function") quake(2); },
  pmSave() {
    const b = db.brews.find(x => x.id === pm?.id); if (!b) return closeSheet(); const o = { ...b }, s = $('#pm-shop').value.trim().slice(0, 60), p = $('#pm-price').value.trim(), n = $('#pm-notes').value.trim();
    if (s) b.shop = s; if (pm.hot) b.hot = pm.hot; if (pm.rating) b.rating = pm.rating; if (p) b.price = p; if (n) b.notes = n;
    if (!save()) { Object.assign(b, o); return; } closeSheet(); render(false); toast('已儲存');
  },
  pmFull() { const id = pm?.id; closeSheet(); if (!id) return; go('brew', id); setTimeout(() => A.editBrew(), 50); },
});
{ // 按住倒咖啡
  let t0 = 0, raf; const el = () => $('.cupb'); const set = ml => { const c = el(); if (!c) return; c.firstChild.style.transform = `scale(${Math.sqrt(ml / 500)})`; c.lastChild.textContent = ml ? ml + ' ml' : '按住'; c.classList.toggle('dark2', ml > 110); };
  const ask = ml => { poured = ml; openSheet(`<div class="sb rs"><h1>${ml} ml</h1><p class="mute">喝了什麼？</p><div class="opts">${[...new Set([...past('drink').slice(0, 3), ...DRINKS])].map(x => `<button data-a="pourSave" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`); };
  const now = () => Math.min(500, Math.round((performance.now() - t0) / 70) * 10), loop = () => { const ml = now(), c = el(); if (!c) { t0 = 0; return; } set(ml); if (ml > 360 && !calmDown()) { const k = (ml - 360) / 35, r = () => (Math.random() * 2 - 1) * k; c.style.translate = `${r()}px ${r()}px`; }
    if (performance.now() - t0 > 4400) { t0 = 0; c.classList.remove('hold'); c.style.translate = ''; set(0); return cupBoom(c); } raf = requestAnimationFrame(loop); };
  document.addEventListener('pointerdown', e => { const c = e.target.closest?.('.cupb'); if (!c) return; t0 = performance.now(); c.classList.add('hold'); try { c.setPointerCapture(e.pointerId); } catch { } loop(); });
  const end = ok => { if (!t0) return; const ml = now(); t0 = 0; cancelAnimationFrame(raf); el()?.classList.remove('hold'); if (el()) el().style.translate = ''; set(0); if (ok && ml >= 40) ask(ml); else if (ok) toast('按久一點'); };
  document.addEventListener('pointerup', () => end(true)); document.addEventListener('pointercancel', () => end(false));
  document.addEventListener('keydown', e => { if (e.target.classList?.contains('cupb') && e.key === 'Enter') { e.preventDefault(); ask(240); } });
  document.addEventListener('contextmenu', e => { if (e.target.closest?.('.cupb,.lb,.wheel')) e.preventDefault(); });
}

/* ---------- 外觀 ---------- */
const tile = ([id, n, d, l, bg, ink, hi]) => { const c = LABS[l] || LABS.gear, a = id === 'auto'; return `<button class="look t-${id}" role="radio" aria-checked="${theme === id}" data-a="look" data-v="${id}"><span class="pv" aria-hidden="true" style="background:${a ? 'linear-gradient(100deg,#131516 50%,#e4e5e2 50%)' : bg};color:${a ? '#ece9e2' : ink}"><em>12<u style="color:${hi || '#e8622c'}">.</u>03</em>${[0, 1, 2].map(i => `<i style="background:${c[i][0]}"></i>`).join('')}</span><b>${n}</b><small>${d}</small></button>`; };
const looksHtml = () => `<div class="sb rs"><h1>外觀</h1><div role="radiogroup" aria-label="主題"><div class="lgrid">${tile(THEMES[0])}</div>${GROUPS.map(([n, ids]) => `<h2>${n}</h2><div class="lgrid">${ids.map(i => tile(THEMES.find(x => x[0] === i))).join('')}</div>`).join('')}</div></div>`;
A.looks = () => openSheet(looksHtml());
A.look = v => {
  theme = v; put(TKEY, v); const paint = () => { applyTheme(); render(false); document.querySelectorAll('.look').forEach(e => e.setAttribute('aria-checked', e.dataset.v === v)); };
  document.documentElement.dataset.nav = 'tab'; morph(paint);
};
render();
autoHere();
