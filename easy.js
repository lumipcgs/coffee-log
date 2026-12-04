'use strict';
/* 簡單版：首頁和表單只留常用的，其他收進「更多」。設定的「專業模式」打開就是完整版。資料欄位不變 */
const PRKEY = 'coffeelog.pro', proOn = () => read(PRKEY, false) === true;
if (!proOn()) shown = 8;
const logPro = logPage;
logPage = function () {
  if (proOn()) return logPro();
  const d = new Date(), t = db.brews.filter(b => b.at.startsWith(day(d))).length, any = db.brews.length, wait = draft?.kind === 'brew';
  return `<div class="top"><div><h1 class="num">${p2(d.getMonth() + 1)}<i>.</i>${p2(d.getDate())}</h1><p class="num">今天 <span data-n="${t}">${t}</span> 杯</p>${geoOn() ? hereLine() : ''}</div><div class="tr">${setBtn()}${globalThis.homeFace?.() || ''}</div></div>
  <button class="pri big1" data-a="${wait ? 'resume' : 'newBrew'}">${wait ? '有一筆還沒存的紀錄，繼續' : any ? '記一杯' : '記第一杯咖啡'}</button>
  ${any ? `<div class="find2"><input id="q" type="search" placeholder="搜尋豆子、店家、心得" aria-label="搜尋" value="${esc(query)}"></div><div id="list" class="${mode}">${listHtml()}</div>` : '<p class="mute hi1">喝了什麼、好不好喝，寫兩項就能存。</p>'}<div class="mini1">${clubBlock()}</div>`;
};
PAGES.log = () => { shot = undefined; return logPage(); };
const box = h => { const t = document.createElement('template'); t.innerHTML = h; return t.content; };
const more1 = (label, k, open) => { const e = document.createElement('details'); e.className = 'card more1'; e.dataset.mo = k; e.open = open || !!draft.more?.includes(k); e.innerHTML = `<summary>${label}</summary>`; return e; };
const html = f => { const e = document.createElement('div'); e.append(f); return e.innerHTML; };
const fieldOf = (f, k) => f.querySelector(`[data-k="${k}"]`)?.closest('label');
const move = (f, to, ks) => ks.forEach(k => { const e = fieldOf(f, k); if (!e) return; const l = f.querySelector(`#l-${k}`); to.append(e); if (l) to.append(l); });
const brewPro = brewForm;
brewForm = function () {
  if (proOn()) return brewPro();
  const b = draft.o, f = box(brewPro()), home = b.type === 'home', first = f.querySelector('.card'), rateC = f.querySelector('[data-a=rate]').closest('.card'), save1 = f.lastElementChild;
  const m = more1('更多', 'x', !!draft.start || (home && !draft.edit && (b.steps.length || clockOf(b) > 0)));
  if (home) { move(f, first, ['dose', isEsp(b) ? 'yield' : 'water']); m.append(f.querySelector('.desk')); }
  else { const g = document.createElement('div'); g.className = 'grid'; move(f, g, ['size', 'hot', 'shopBean', 'extra']); m.append(g); move(f, first, ['price']); }
  // 風味和杯測評分收起來，留評分和心得
  const fl = document.createElement('div'); fl.className = 'fl1'; for (const e of [...rateC.querySelectorAll(':scope>.lab,:scope>.chips,:scope>details')]) fl.append(e); m.append(fl);
  for (let e = rateC.nextElementSibling; e && e !== save1;) { const n = e.nextElementSibling; m.append(e); e = n; }
  for (const e of [...f.querySelectorAll(':scope>details.card')]) if (e !== m) m.append(e);
  rateC.after(m); return html(f);
};
const beanPro = beanForm;
beanForm = function () {
  if (proOn()) return beanPro();
  const f = box(beanPro()), [a, c] = f.querySelectorAll('.card.grid'), m = more1('更多', 'b'), g = document.createElement('div'), dec = f.querySelector('[data-k=decaf]').closest('label');
  g.className = 'grid'; move(f, g, ['roast', 'openDate']); g.append(...c.children); m.append(g, dec); c.replaceWith(m); f.querySelector('[data-k=done]').closest('label').style.marginTop = ''; dec.style.marginTop = '12px';
  return html(f);
};
// 上次在外面喝，這次就先開「外面喝」
const newBrew0 = A.newBrew;
A.newBrew = () => { const had = draft; newBrew0(); if (draft && draft !== had && sorted()[0]?.type === 'shop') { draft.o.type = 'shop'; saveDraft(); if (view.p === 'form') render(false); } };
const brewBean0 = A.brewBean;
A.brewBean = v => { const had = draft; brewBean0(v); if (draft && draft !== had && draft.o.type !== 'home') { draft.o.type = 'home'; saveDraft(); if (view.p === 'form') render(false); } };
// 團體杯測搬到朋友頁
const friendsE = PAGES.friends;
PAGES.friends = () => { const h = friendsE(), x = `<button class="browse" data-go="cups"><span><b>團體杯測</b><small>一起評分，不用帳號</small></span>${ico('<path d="M9 5l7 7-7 7"/>')}</button>`, i = h.indexOf('<div id="feed">'); return i < 0 ? h + x : h.slice(0, i) + x + h.slice(i); };
const cupsE = PAGES.cups;
PAGES.cups = () => proOn() ? cupsE() : cupsE().replace('data-go="log">‹ 紀錄', 'data-go="friends">‹ 朋友');
const setE = PAGES.set;
PAGES.set = () => setE().replace('<h2>地點與天氣', `<div class="sg">${tog('setpro', '專業模式', '沖煮台和所有欄位直接攤開', proOn())}</div><h2>地點與天氣`);
document.addEventListener('change', e => { if (e.target.id === 'setpro') { put(PRKEY, e.target.checked); shown = e.target.checked ? 30 : 8; } });
render();
