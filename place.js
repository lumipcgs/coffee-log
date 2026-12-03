'use strict';
/* 地點、天氣、抽豆子。定位只在使用者打開後才用；送出去查詢的座標先取到小數兩位（約 1 公里），app 不保存座標。 */
const GEO = 'coffeelog.geo', WXK = 'coffeelog.here', HALF = 18e5;
let here = null, locating = null, geoGen = 0;
const geoOn = () => read(GEO, false) === true;
const WMO = [[0, '晴'], [1, '晴時多雲'], [2, '多雲'], [3, '陰'], [48, '霧'], [57, '毛毛雨'], [61, '小雨'], [63, '雨'], [65, '大雨'], [67, '凍雨'], [77, '雪'], [80, '小陣雨'], [81, '陣雨'], [82, '大陣雨'], [86, '陣雪'], [99, '雷雨']];
const sky = c => WMO.find(x => c <= x[0])?.[1] || '';
{ const h = read(WXK, null); if (h && typeof h.t === 'number' && typeof h.place === 'string' && typeof h.wx === 'string') here = h; }
const recent = () => here && Math.abs(Date.now() - here.t) < HALF ? here : null;
async function ask(url) { const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); try { const r = await fetch(url, { signal: c.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw 0; return await r.json(); } finally { clearTimeout(t); } }
function locate(force) {
  if (!force && recent()) return Promise.resolve(here); if (locating) return locating; const gen = geoGen;
  return locating = (async () => {
    if (!navigator.geolocation) throw new Error('這個瀏覽器不支援定位');
    const p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, e => no(new Error(e.code === 1 ? '沒有定位權限，請到手機設定允許' : '現在抓不到位置')), { timeout: 15000, maximumAge: 3e5 }));
    const q = `latitude=${p.coords.latitude.toFixed(2)}&longitude=${p.coords.longitude.toFixed(2)}`;
    const [a, w] = await Promise.all([ask(`https://api.bigdatacloud.net/data/reverse-geocode-client?${q}&localityLanguage=zh-Hant`).catch(() => null), ask(`https://api.open-meteo.com/v1/forecast?${q}&current=temperature_2m,relative_humidity_2m,weather_code`).catch(() => null)]);
    if (gen !== geoGen) throw new Error('定位已關閉');
    const s = v => typeof v === 'string' ? v.slice(0, 30) : '', c = w?.current, ok = typeof c?.temperature_2m === 'number';
    const place = [...new Set([s(a?.city) || s(a?.principalSubdivision), s(a?.locality)].filter(Boolean))].join(' '), wx = ok ? [sky(c.weather_code), Math.round(c.temperature_2m) + '°C', typeof c.relative_humidity_2m === 'number' && `濕度 ${Math.round(c.relative_humidity_2m)}%`].filter(Boolean).join('　') : '';
    if (!place && !wx) throw new Error('連不上地點和天氣服務');
    here = { t: Date.now(), place, wx }; put(WXK, here); return here;
  })().finally(() => { locating = null; });
}
const isNow = b => Math.abs(new Date(b.at) - Date.now()) < 72e5;
// 只填空白欄位；補記以前的咖啡不填現在的地點和天氣
function fillHere(b, h) { if (!isNow(b)) return false; let ch = false; for (const k of ['place', 'wx']) if (!b[k] && h[k]) { b[k] = h[k]; ch = true; } return ch; }
async function stampDraft() {
  const o = draft?.kind === 'brew' && !draft.edit && draft.o; if (!o || !geoOn()) return;
  try { const h = await locate(); if (draft?.o !== o || !geoOn() || !fillHere(o, h)) return; saveDraft(); for (const k of ['place', 'wx']) { const i = document.querySelector(`[data-k=${k}]`); if (i && view.p === 'form') i.value = o[k] || ''; } } catch { }
}
async function stamp(id) { // 快速記錄存好之後補上
  if (!geoOn()) return; try { const h = await locate(); const b = db.brews.find(x => x.id === id); if (b && geoOn() && fillHere(b, h)) save(); } catch { }
}
const start0 = start; start = function (kind, o, edit) {
  if (kind === 'brew' && !edit) { o = structuredClone(o); delete o.place; delete o.wx; }
  const was = draft; start0(kind, o, edit); if (draft !== was && kind === 'brew' && !edit) stampDraft();
};
const formP = brewForm; brewForm = function () {
  const b = draft.o, i = formP().lastIndexOf('<div class="card grid">'), h = formP();
  return h.slice(0, i) + `<div class="card grid"><h2 class="full" style="margin:0">地點與天氣</h2>${fld(b, 'place', '地點', 'maxlength="60"', 'full')}${fld(b, 'wx', '天氣', 'maxlength="60"', 'full')}<button type="button" class="full" data-a="locate">用 GPS 填入現在的地點和天氣</button><label class="f full"><span>每次記錄自動填入</span><input type="checkbox" id="geo" ${geoOn() ? 'checked' : ''} style="margin-left:auto;flex:none"></label><p class="mute full" style="margin:0">地點不會分享給朋友。</p></div>` + h.slice(i);
};
function hereLine() { const h = recent(); return geoOn() ? `<button class="here num" data-a="hereNow" aria-label="更新地點和天氣">${h ? esc([h.place, h.wx.split('　').slice(0, 2).join(' ')].filter(Boolean).join('　')) : '更新地點和天氣'}</button>` : `<button class="here" data-a="hereNow">顯示這裡的天氣</button>`; }
const paintHere = t => { const e = document.querySelector('.here'); if (!e) return; if (t) e.textContent = t; else e.outerHTML = hereLine(); };
async function autoHere() { if (!geoOn() || recent() || document.hidden) return; try { await locate(); } catch { } if (view.p === 'log') paintHere(); }
document.addEventListener('visibilitychange', () => autoHere());
document.addEventListener('change', async e => {
  if (e.target.id !== 'geo') return; e.stopPropagation(); const on = e.target.checked; put(GEO, on);
  if (!on) { geoGen++; here = null; localStorage.removeItem(WXK); return; }
  try { await locate(true); stampDraft(); } catch (x) { put(GEO, false); const c = $('#geo'); if (c) c.checked = false; toast(x.message); }
});
Object.assign(A, {
  async locate() {
    const o = draft?.o; if (!o) return; const b = document.querySelector('[data-a=locate]'); b.disabled = true; b.textContent = '定位中…';
    try { const h = await locate(true); if (draft?.o === o) { if (h.place) o.place = h.place; if (h.wx && isNow(o)) o.wx = h.wx; saveDraft(); if (view.p === 'form') for (const k of ['place', 'wx']) { const i = document.querySelector(`[data-k=${k}]`); if (i) i.value = o[k] || ''; } if (!isNow(o)) toast('這杯不是現在喝的，沒有填天氣'); } } catch (x) { toast(x.message); }
    b.disabled = false; b.textContent = '用 GPS 填入現在的地點和天氣';
  },
  async hereNow() { paintHere('定位中…'); try { await locate(true); put(GEO, true); } catch (x) { toast(x.message); } paintHere(); },
});

/* ---------- 抽豆子 ---------- */
let pool = 'all', won = null, spin = 0;
const POOLS = [['all', '全部豆子'], ['rest', '好久沒喝'], ['low', '快喝完'], ['out', '外面喝']];
const lastOf = n => db.brews.filter(b => b.beanId === n.id).reduce((m, b) => b.at > m ? b.at : m, '');
const rnd = n => { const a = new Uint32Array(1), m = Math.floor(2 ** 32 / n) * n; do crypto.getRandomValues(a); while (a[0] >= m); return a[0] % n; };
function drawList() {
  if (pool === 'out') return [...new Set([...past('drink'), ...DRINKS])].slice(0, 12).map(d => ({ d, name: d }));
  const a = db.beans.filter(n => !n.done && (left(n) == null || left(n) > 0));
  if (pool === 'rest') return a.filter(n => !lastOf(n) || Date.now() - new Date(lastOf(n)) > 7 * 864e5);
  return pool === 'low' ? a.filter(n => left(n) != null && left(n) <= Math.max(60, num(n.weight) * .3)) : a;
}
const whyOf = n => { if (n.d) return ''; const l = left(n), t = lastOf(n), d = t ? Math.floor((Date.now() - new Date(t)) / 864e5) : null; return [n.roaster, l != null && `剩 ${rd(l)} g`, d == null ? '還沒喝過' : d < 1 ? '今天喝過' : `${d} 天沒喝`].filter(Boolean).join('，'); };
const slip = n => `<div class="slip" style="${art([], n.name)}"><b>${esc(n.name)}</b><span class="num">${esc(whyOf(n))}</span></div>`;
const EMPTY = { all: '還沒有可以喝的豆子，先去新增一包。', rest: '每包這週都喝過了。', low: '沒有快喝完的豆子。', out: '' };
function drawHtml() {
  const l = drawList();
  return `<div class="sb rs drawb"><h1>抽豆子</h1><div class="chips" role="group" aria-label="從哪裡抽">${POOLS.map(([k, n]) => `<button data-a="drawPool" data-v="${k}" class="${pool === k ? 'on' : ''}" aria-pressed="${pool === k}">${n}</button>`).join('')}</div><div class="slotm" aria-hidden="true"><div class="reel">${l.length ? slip(won || l[0]).replace('class="slip"', `class="slip${won ? '' : ' wait'}"`) : `<p class="mute">${EMPTY[pool]}</p>`}</div></div><p class="sr" role="status" id="drawn">${won ? '抽到 ' + esc(won.name) : ''}</p>${l.length ? `<div id="dact">${drawAct()}</div>` : ''}</div>`;
}
const drawAct = () => won ? `<button class="pri wide" data-a="drawUse">${won.d ? '記下這杯' : '用這包沖'}</button><button class="wide" data-a="draw">再抽一次</button>` : '<button class="pri wide" data-a="draw">抽</button>';
Object.assign(A, {
  drawOpen() { won = null; pool = 'all'; spin++; openSheet(drawHtml()); },
  drawPool(v) { pool = v; won = null; spin++; $('#sheet .body').innerHTML = drawHtml(); document.querySelector(`[data-a=drawPool][data-v=${v}]`)?.focus({ preventScroll: true }); },
  async draw() {
    const l = drawList(); if (!l.length) return; const id = ++spin, prev = won, c = l.length > 1 && prev ? l.filter(x => x.name !== prev.name) : l, win = (c.length ? c : l)[rnd((c.length ? c : l).length)], reel = $('.reel');
    $('#dact').innerHTML = '<button class="pri wide" disabled>抽選中…</button>';
    if (!still.matches && l.length > 1) {
      const N = 22, seq = Array.from({ length: N }, () => l[rnd(l.length)]); seq[0] = prev || l[0]; seq.push(win); reel.innerHTML = seq.map(slip).join('');
      const H = reel.firstChild.offsetHeight; await reel.animate([{ transform: 'none' }, { transform: `translateY(${-H * N - 14}px)`, offset: .9 }, { transform: `translateY(${-H * N}px)` }], { duration: 2400, easing: 'cubic-bezier(.12,.75,.15,1)', fill: 'forwards' }).finished.catch(() => { });
    }
    if (id !== spin || !reel.isConnected) return; won = win; reel.getAnimations().forEach(a => a.cancel()); reel.innerHTML = slip(win); navigator.vibrate?.(18); $('#drawn').textContent = '抽到 ' + win.name; $('#dact').innerHTML = drawAct();
  },
  drawUse() {
    const n = won; if (!n) return; if (draft?.kind === 'brew') { closeSheet(); return toast('請先存好或取消目前的咖啡紀錄'); } closeSheet();
    if (n.d) start('brew', { ...blank('shop'), drink: n.d }); else A.brewBean(n.id);
  },
});
