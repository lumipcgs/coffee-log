'use strict';
/* 訂閱管理：記下訂了哪些豆子，統計每個月收到什麼。豆子多存 got（收到日）和 sub（訂閱 id） */
const EVERY = [['month', '每月'], ['2w', '每兩週'], ['week', '每週']], PER = { month: 1, '2w': 26 / 12, week: 52 / 12 };
const cleanSub = s => s && typeof s === 'object' && typeof s.id === 'string' && /^[\w-]{1,40}$/.test(s.id) ? { id: s.id, name: text(s.name, 40).trim() || '訂閱', every: PER[s.every] ? s.every : 'month', price: text(s.price, 12), bags: text(s.bags, 4), weight: text(s.weight, 8), note: text(s.note, 200), off: s.off === true } : null;
const subs = () => db.subs ??= [];
const subBy = id => id && subs().find(s => s.id === id);
const subName = id => subBy(id)?.name || '';
const nowMon = () => day(new Date()).slice(0, 7);
// 舊豆子沒有收到日：用建檔時間（id 前段是時間戳），再不行用烘焙日
const gotOf = n => { if (/^\d{4}-\d{2}-\d{2}$/.test(n.got || '')) return n.got; const t = parseInt(String(n.id).slice(0, 8), 36); return t > 1.5e12 && t < Date.now() + 864e5 ? day(new Date(t)) : n.roastDate || ''; };
const gotIn = m => db.beans.filter(n => gotOf(n).startsWith(m)).sort((a, b) => gotOf(b).localeCompare(gotOf(a)));
const monName = m => `${m.slice(0, 4)} 年 ${+m.slice(5)} 月`;
const shiftMon = (m, k) => { const d = new Date(+m.slice(0, 4), +m.slice(5) - 1 + k, 1); return day(d).slice(0, 7); };
const perBag = s => { const p = num(s.price), b = num(s.bags) || 1; return p ? rd(p / b, 0) : ''; };
const monthly = () => sum(subs().filter(s => !s.off), s => (num(s.price) || 0) * PER[s.every]);
const chev = ico('<path d="M9 5l7 7-7 7"/>');

function subsPage() {
  const m = /^\d{4}-\d{2}$/.test(view.id || '') ? view.id : nowMon(), l = gotIn(m), g = sum(l, n => num(n.weight) || 0), $$ = sum(l, n => num(n.price) || 0);
  const groups = {}; for (const n of l) (groups[subName(n.sub) || n.roaster || '其他'] ??= []).push(n);
  const row = n => `<button class="srow" data-a="openBean" data-v="${esc(n.id)}"><span><b>${esc(n.name)}</b><small class="num">${[n.roaster, num(n.weight) && rd(num(n.weight)) + ' g', num(n.price) && '$' + rd(num(n.price), 0)].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join(' ')}</small></span><small class="num">${gotOf(n).slice(5).replace('-', '/')}</small></button>`;
  const k = (t, v) => `<div><div class="mute">${t}</div><div class="kpi num">${v}</div></div>`;
  const sl = s => { const c = l.filter(n => n.sub === s.id).length; return `<div class="subr${s.off ? ' off' : ''}"><button class="srow" data-a="subEdit" data-v="${esc(s.id)}"><span><b>${esc(s.name)}</b><small class="num">${[EVERY.find(x => x[0] === s.every)[1], num(s.price) && '$' + rd(num(s.price), 0), (num(s.bags) || 1) + ' 包', s.off && '暫停中'].filter(Boolean).map(x => `<span>${x}</span>`).join(' ')}</small></span><small class="num">${c ? `本月 ${c} 包` : ''}</small></button>${s.off ? '' : `<button class="got1" data-a="subGot" data-v="${esc(s.id)}">收到了</button>`}</div>`; };
  return `<button class="link" data-go="beans">‹ 豆子</button><h1>訂閱</h1>
  <div class="mon1"><button class="link" data-a="subMon" data-v="-1" aria-label="上個月">‹</button><b class="num">${monName(m)}</b><button class="link" data-a="subMon" data-v="1" aria-label="下個月" ${m >= nowMon() ? 'disabled' : ''}>›</button></div>
  <div class="card grid">${k('收到', l.length + ' 包')}${k('總重', rd(g) + ' g')}${k('花費', '$' + rd($$, 0))}${k('平均每包', l.length ? '$' + rd($$ / l.length, 0) : '—')}</div>
  <h2>這個月收到的豆子</h2>${l.length ? Object.entries(groups).map(([t, a]) => `<div class="day">${esc(t)}<small class="num">${a.length} 包</small></div>${a.map(row).join('')}`).join('') : '<p class="mute empty">這個月還沒收到豆子。豆子建檔時填「收到日」，就會算在那個月。</p>'}
  <div class="row between" style="margin-top:32px"><h2 style="margin:0">我的訂閱</h2><button data-a="subNew">新增</button></div>
  ${subs().length ? `${subs().map(sl).join('')}<p class="mute num" style="margin-top:12px">訂閱每月約 $${rd(monthly(), 0)}</p>` : '<p class="mute empty">訂了豆子就加進來。收到時按「收到了」，會幫你建好一包豆子。</p>'}`;
}
PAGES.subs = subsPage;

function subSheet(s) {
  const o = (v, t) => `<option value="${v}" ${s.every === v ? 'selected' : ''}>${t}</option>`, f = (id, l, v, x = '') => `<label class="f"><span>${l}</span><input id="${id}" value="${esc(v || '')}" placeholder="—" autocomplete="off" ${x}></label>`;
  sheetBox(`<h1>${subBy(s.id) ? '編輯訂閱' : '新增訂閱'}</h1><div class="grid">${f('su-name', '烘豆商或方案', s.name, 'maxlength="40" list="su-list" class="full"')}<datalist id="su-list">${[...new Set([...SHOPS.map(x => x[1]), ...db.beans.map(n => n.roaster).filter(Boolean)])].map(x => `<option value="${esc(x)}">`).join('')}</datalist>
  <label class="f"><span>多久一次</span><select id="su-every">${EVERY.map(([v, t]) => o(v, t)).join('')}</select></label>${f('su-price', '每次價錢', s.price, 'inputmode="decimal"')}${f('su-bags', '每次幾包', s.bags || '1', 'inputmode="numeric"')}${f('su-weight', '每包幾克', s.weight, 'inputmode="decimal"')}</div>
  <label class="f"><span>備註</span><input id="su-note" value="${esc(s.note || '')}" placeholder="—" maxlength="200"></label>
  ${subBy(s.id) ? `<label class="row" style="margin:16px 0"><input type="checkbox" id="su-off" ${s.off ? 'checked' : ''}>暫停中</label>` : ''}
  <button class="pri" style="width:100%;margin-top:16px" data-a="subSave" data-v="${esc(s.id)}">儲存</button>${subBy(s.id) ? `<button class="bad" style="width:100%;margin-top:10px" data-a="subDel" data-v="${esc(s.id)}">刪除這個訂閱</button>` : ''}`);
}
Object.assign(A, {
  subMon(v) { const m = /^\d{4}-\d{2}$/.test(view.id || '') ? view.id : nowMon(), n = shiftMon(m, +v); if (n > nowMon()) return; view = { p: 'subs', id: n }; render(); },
  subNew() { subSheet({ id: uid(), every: 'month', bags: '1' }); setTimeout(() => $('#su-name')?.focus(), 300); },
  subEdit(v) { const s = subBy(v); if (s) subSheet(s); },
  subSave(v) {
    const g = id => $('#' + id)?.value.trim() || '', s = cleanSub({ id: v, name: g('su-name'), every: g('su-every'), price: g('su-price'), bags: g('su-bags'), weight: g('su-weight'), note: g('su-note'), off: !!$('#su-off')?.checked });
    if (!g('su-name')) return toast('請填烘豆商或方案'); const prev = db.subs; db.subs = subBy(v) ? subs().map(x => x.id === v ? s : x) : [...subs(), s];
    if (!save()) { db.subs = prev; return; } closeSheet(); render(); toast('已儲存');
  },
  subDel(v) { if (!confirm('刪除這個訂閱？已收到的豆子會保留。')) return; db.subs = subs().filter(s => s.id !== v); save(); closeSheet(); render(); },
  subGot(v) { const s = subBy(v); if (!s) return; start('bean', { id: uid(), roaster: s.name, sub: s.id, got: day(new Date()), price: perBag(s) === '' ? '' : String(perBag(s)), weight: s.weight || '' }); }
});

// 豆子表單：收到日、來自哪個訂閱
const beanFormS = beanForm;
beanForm = function () {
  const n = draft.o, f = box(beanFormS()), c = f.querySelector('.card.grid');
  if (c) c.insertAdjacentHTML('beforeend', fld(n, 'got', '收到日', 'type="date"') + (subs().length || n.sub ? sel(n, 'sub', '來自訂閱', [['', '不是訂閱'], ...subs().map(s => [s.id, s.name])]) : ''));
  return html(f);
};
const newBeanS = A.newBean;
A.newBean = () => { const had = draft; newBeanS(); if (draft && draft !== had && draft.kind === 'bean' && !draft.o.got) { draft.o.got = day(new Date()); saveDraft(); if (view.p === 'form') render(false); } };

// 豆子頁、統計頁的入口
const beansS = PAGES.beans;
PAGES.beans = () => { const h = beansS(), c = gotIn(nowMon()).length, x = `<button class="browse" data-go="subs"><span><b>訂閱</b><small class="num">${c ? `這個月收到 ${c} 包` : subs().length ? `${subs().filter(s => !s.off).length} 個訂閱中` : '統計每個月收到的豆子'}</small></span>${chev}</button>`, i = h.indexOf('<div class="shelf') >= 0 ? h.indexOf('<div class="shelf') : h.indexOf('<p class="mute empty">'); return i < 0 ? h + x : h.slice(0, i) + x + h.slice(i); };
const statsS = PAGES.stats;
PAGES.stats = () => {
  const h = statsS(), l = gotIn(nowMon()); if (!l.length && !subs().length) return h;
  const x = `<button class="browse got2" data-go="subs"><span><b>本月收到 ${l.length} 包豆子</b><small class="num">${[rd(sum(l, n => num(n.weight) || 0)) + ' g', '$' + rd(sum(l, n => num(n.price) || 0), 0)].map(x => `<span>${x}</span>`).join(' ')}</small></span>${chev}</button>`, i = h.indexOf('<div class="card"><h2>備份');
  return i < 0 ? h + x : h.slice(0, i) + x + h.slice(i);
};
render();
