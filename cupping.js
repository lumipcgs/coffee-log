'use strict';
/* 團體杯測。沒有伺服器：邀請內容放在網址 # 後面，評分用文字碼交回。 */
const CA = [['aroma', '香氣'], ['acid', '酸質'], ['sweet', '甜感'], ['body', '口感'], ['after', '餘韻']];
const GKEY = 'coffeelog.guest', L = i => String.fromCharCode(65 + i);
let guests = read(GKEY, {}), cupDraft = null, scoreAt = 0;
const cups = () => db.cups ??= [];
const cupOf = id => cups().find(c => c.id === id);
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const clamp = (v, a, b, q) => typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v / q) * q)) : null;
const enc = o => { const b = new TextEncoder().encode(JSON.stringify(o)); let t = ''; for (const x of b) t += String.fromCharCode(x); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const dec = t => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
// 一個「喜歡程度」0–10 決定名次；五項感受 1–5 只做描述、可不填
const cupDone = x => !!x && typeof x.sc === 'number';
const cupTotal = x => cupDone(x) ? x.sc : null;
function cleanScore(x) {
  const o = {}; if (!x || typeof x !== 'object') x = {};
  if (x.sc == null && typeof x.flavor === 'number') { // 舊版（100 分制）換算，感受項目不沿用
    const k = ['aroma', 'flavor', 'after', 'acid', 'body', 'bal', 'all'], q = ['uni', 'clean', 'sweet'];
    x = { sc: k.every(i => typeof x[i] === 'number') ? (k.reduce((t, i) => t + x[i], 0) + q.reduce((t, i) => t + (x[i] ?? 10), 0)) / 10 : null, fl: x.fl, n: x.n };
  }
  const sc = clamp(x.sc, 0, 10, .5); if (sc != null) o.sc = sc;
  for (const [k] of CA) { const v = clamp(x[k], 1, 5, 1); if (v != null) o[k] = v; }
  o.fl = (Array.isArray(x.fl) ? x.fl : []).filter(f => typeof f === 'string').slice(0, 12).map(f => f.slice(0, 20)); o.n = str(x.n, 400); return o;
}
const cleanTaster = (t, n) => ({ id: str(t.id, 24) || uid(), name: str(t.name, 20) || '匿名', ...(Number.isFinite(t.ts) ? { ts: t.ts } : {}), s: Array.from({ length: n }, (_, i) => cleanScore(t.s?.[i])), ...(Array.isArray(t.g) && t.g.some(x => typeof x === 'string' && x) ? { g: Array.from({ length: n }, (_, i) => str(t.g[i], 60)) } : {}) });
// 連連看：盲測時列出豆名（照名字排，看不出對應），猜哪杯是哪支
const poolOf = c => [...new Set(c.samples.map(x => x.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
const hits = (t, c) => t.g ? c.samples.filter((x, i) => x.name && t.g[i] === x.name).length : 0;
function cleanCup(c) {
  if (!c || typeof c.id !== 'string' || typeof c.at !== 'string' || !Array.isArray(c.samples)) return null;
  const samples = c.samples.slice(0, 12).map(x => ({ name: str(x?.name, 60), beanId: str(x?.beanId, 24) })); if (!samples.length) return null;
  return { id: c.id.slice(0, 24), title: str(c.title, 40), at: c.at.slice(0, 16), blind: !!c.blind, ...(c.mix ? { mix: true } : {}), ...(c.self ? { self: true } : {}), open: !!c.open, ...(okKey(c.key) ? { key: c.key } : {}), ...(Array.isArray(c.gone) ? { gone: c.gone.filter(x => typeof x === 'string').slice(0, 200) } : {}), samples, tasters: (Array.isArray(c.tasters) ? c.tasters : []).filter(Boolean).slice(0, 40).map(t => cleanTaster(t, samples.length)) };
}
const sampleName = (c, i) => (!c.blind || c.open) && c.samples[i].name || `樣品 ${L(i)}`;
const doneCount = t => t.s.filter(cupDone).length;

/* ---------- QR（byte 模式、容錯 L、版本 1–20） ---------- */
function qrSvg(text) {
  const EC = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28], NB = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8];
  const raw = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r >> 3; };
  const data = new TextEncoder().encode(text); let v = 1; while (v <= 20 && raw(v) - EC[v - 1] * NB[v - 1] < data.length + (v < 10 ? 2 : 3)) v++; if (v > 20) return '';
  const cap = raw(v) - EC[v - 1] * NB[v - 1], bits = [], push = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >>> i & 1); };
  push(4, 4); push(data.length, v < 10 ? 8 : 16); data.forEach(b => push(b, 8)); push(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 0xec; cw.length < cap; p ^= 0xec ^ 0x11) cw.push(p);
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = z << 1 ^ (z >>> 7) * 0x11d; z ^= (y >>> i & 1) * x; } return z; };
  const ec = EC[v - 1], nb = NB[v - 1], div = new Array(ec).fill(0); div[ec - 1] = 1; let root = 1;
  for (let i = 0; i < ec; i++) { for (let j = 0; j < ec; j++) { div[j] = mul(div[j], root); if (j + 1 < ec) div[j] ^= div[j + 1]; } root = mul(root, 2); }
  const rem = d => { const r = new Array(ec).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => r[i] ^= mul(c, f)); } return r; };
  const tot = raw(v), short = nb - tot % nb, sl = Math.floor(tot / nb), blocks = []; let k = 0;
  for (let i = 0; i < nb; i++) { const d = cw.slice(k, k + sl - ec + (i < short ? 0 : 1)); k += d.length; blocks.push([d, rem(d)]); }
  const out = []; for (let i = 0; i <= sl - ec; i++) for (const [d] of blocks) if (i < d.length) out.push(d[i]); for (let i = 0; i < ec; i++) for (const [, e] of blocks) out.push(e[i]);
  const n = v * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(0)), f = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (x, y, b) => { if (x < 0 || y < 0 || x >= n || y >= n) return; m[y][x] = b ? 1 : 0; f[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const r = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, r !== 2 && r !== 4); }
  if (v > 1) { const c = Math.floor(v / 7) + 2, st = Math.ceil((n - 13) / (c * 2 - 2)) * 2, ps = [6]; for (let p = n - 7; ps.length < c; p -= st) ps.splice(1, 0, p); ps.forEach((x, i) => ps.forEach((y, j) => { if ((i === 0 && j === 0) || (i === 0 && j === c - 1) || (i === c - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); })); }
  { let d = 1 << 3, r = d; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >>> 9) * 0x537; const b = (d << 10 | r) ^ 0x5412, g = i => b >>> i & 1; for (let i = 0; i <= 5; i++) set(8, i, g(i)); set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, g(i)); for (let i = 0; i < 8; i++) set(n - 1 - i, 8, g(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, g(i)); set(8, n - 8, 1); }
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >>> 11) * 0x1f25; const b = v << 12 | r; for (let i = 0; i < 18; i++) { const x = n - 11 + i % 3, y = Math.floor(i / 3); set(x, y, b >>> i & 1); set(y, x, b >>> i & 1); } }
  let i = 0; for (let r = n - 1; r >= 1; r -= 2) { if (r === 6) r = 5; for (let q = 0; q < n; q++) for (let j = 0; j < 2; j++) { const x = r - j, y = (r + 1 & 2) === 0 ? n - 1 - q : q; if (f[y][x]) continue; let b = i < out.length * 8 ? out[i >>> 3] >>> (7 - (i & 7)) & 1 : 0; i++; if ((x + y) % 2 === 0) b ^= 1; m[y][x] = b; } }
  let p = ''; m.forEach((row, y) => row.forEach((b, x) => { if (b) p += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="杯測邀請 QR 碼"><rect width="100%" height="100%" fill="#fff"/><path d="${p}" fill="#000"/></svg>`;
}

/* ---------- 頁面 ---------- */
const cupArt = c => art([], c.id);
function cupsPage() {
  return `<button class="link" data-go="log">‹ 紀錄</button><div class="row between"><h1>團體杯測</h1><button class="pri" data-a="cupNew">開一場</button></div>
  ${[...cups()].sort((a, b) => b.at.localeCompare(a.at)).map(c => `<button class="shop" style="${cupArt(c)};width:100%;margin-bottom:14px" data-go="cup" data-id="${esc(c.id)}"><span><b>${esc(c.title)}</b><small class="num">${esc(c.at.slice(0, 10))}　${c.samples.length} 支豆子　${c.tasters.length} 人${c.open ? '　已公布' : ''}</small></span></button>`).join('') || '<p class="mute empty">約朋友一起盲測幾支豆子，各自評分，最後一起看名次。</p>'}`;
}
const selfOn = d => !!d.blind && d.self !== false;
function cupNewPage() {
  const d = cupDraft ??= { title: '', blind: true, self: true, samples: ['', '', ''], people: '' };
  return `<div class="row between bar"><button class="link" data-go="cups">取消</button><button class="pri" data-a="cupCreate">建立</button></div><h1>開一場杯測</h1>
  <div class="card grid">${`<label class="f"><span>名稱</span><input data-q="title" maxlength="40" placeholder="週末杯測" value="${esc(d.title)}"></label>`}<label class="f"><span>盲測（公布前不顯示豆名）</span><input type="checkbox" data-q="blind" ${d.blind ? 'checked' : ''} style="margin-left:auto;flex:none"></label>${d.blind ? `<label class="f"><span style="min-width:0;flex:1">大家都杯測<small class="mute" style="display:block">${selfOn(d) ? '豆子照 1、2、3 編號，杯底寫編號再打亂，誰都不知道，公布時翻杯底對答案。' : '倒的人知道哪杯是哪支，A 是第一支。'}</small></span><input type="checkbox" data-q="self" ${selfOn(d) ? 'checked' : ''} style="margin-left:auto;flex:none"></label>` : ''}</div>
  <div class="card grid"><h2>樣品</h2>${d.samples.map((x, i) => `<label class="f"><span><b class="lt">${selfOn(d) ? i + 1 : L(i)}</b></span><input data-qs="${i}" maxlength="60" list="cup-beans" placeholder="豆子名稱" value="${esc(x)}">${d.samples.length > 1 ? `<button data-a="cupRm" data-v="${i}" class="mini" aria-label="移除樣品 ${selfOn(d) ? i + 1 : L(i)}">✕</button>` : ''}</label>`).join('')}<datalist id="cup-beans">${db.beans.map(b => `<option value="${esc(b.name)}">`).join('')}</datalist>${d.samples.length < 12 ? '<button data-a="cupAdd" style="width:100%;margin-top:14px">＋ 加一支</button>' : ''}</div>
  <div class="card"><h2>用這支手機評分的人</h2><p class="mute">用頓號或逗號分開。用自己手機的人不用填，建立後再邀請。</p><input class="pill" data-q="people" placeholder="小昕、小瑋、小姜" value="${esc(d.people)}"></div>`;
}
const peopleHtml = c => `${c.tasters.map(t => `<div class="row between person"><button data-a="cupScore" data-v="${esc(t.id)}"><b>${esc(t.name)}</b><small class="num">${doneCount(t)} / ${c.samples.length}</small><i class="meter"><i style="width:${doneCount(t) / c.samples.length * 100}%"></i></i></button><button class="mini" data-a="cupRmTaster" data-v="${esc(t.id)}" aria-label="移除 ${esc(t.name)}">✕</button></div>`).join('') || '<p class="mute">還沒有人。邀請大家掃 QR 碼，或在下面加人輪流用這支手機。</p>'}`;
function cupPage() {
  const c = cupOf(view.id); if (!c) return cupsPage();
  return `<header class="hero cuphero" style="${cupArt(c)}"><div class="heads"><button data-go="cups" aria-label="返回">${ico('<path d="M14.500 5l-7 7 7 7"/>')}</button></div><div class="ht"><p class="num">${esc(c.at.replace('T', '　'))}　${c.blind ? '盲測' : '不盲測'}</p><h1>${esc(c.title)}</h1><div class="big num"><div><b data-n="${c.samples.length}">${c.samples.length}</b><span>支</span></div><div><b data-n="${c.tasters.length}">${c.tasters.length}</b><span>人</span></div></div></div></header>
  <div class="card" style="border:0"><h2>評分的人</h2><div id="people">${peopleHtml(c)}</div>
  <div class="row" style="margin-top:14px"><input id="tname" class="pill" maxlength="20" placeholder="名字" aria-label="名字"><button data-a="cupAddTaster" style="flex:none">加人</button></div></div>
  <div class="card"><h2>邀請朋友</h2><p class="mute">朋友掃 QR 碼就能評分，送出後自動出現在這裡。</p><button class="pri" style="width:100%" data-a="cupInvite">顯示 QR 碼</button>${okKey(c.key) ? `<p class="mute" id="live" role="status" style="text-align:center;margin-top:10px">${liveText()}</p>` : ''}<button class="link" style="width:100%" data-a="cupPaste">沒有網路？貼上評分碼</button></div>
  ${c.open ? '' : `<div class="card"><h2>豆子</h2>${c.self ? '<p class="mute" style="margin:0">大家都杯測：杯底寫編號再打亂，公布時翻杯底對答案。</p>' : `<label class="f"><span>盲測（公布前不顯示豆名）</span><input type="checkbox" id="cupblind" ${c.blind ? 'checked' : ''} style="margin-left:auto;flex:none"></label>`}<div class="row" style="margin-top:14px">${c.blind ? `<button style="flex:1" data-a="cupPour">${c.self ? '倒杯步驟' : '倒杯對照'}</button>` : ''}${c.samples.length < 12 ? '<button style="flex:1" data-a="cupMore">＋ 補加豆子</button>' : ''}</div></div>`}
  ${c.open ? `<div id="results">${results(c)}</div>` : `<div class="card"><button class="pri" style="width:100%" data-a="cupOpen">公布結果</button><p class="mute" style="text-align:center;margin-top:10px">公布前不會顯示任何人的分數${c.blind ? '和豆名' : ''}。</p></div>`}
  <button class="bad" style="width:100%;margin-top:8px" data-a="cupDel">刪除這場杯測</button>`;
}
function stats(c) {
  return c.samples.map((_, i) => { const xs = c.tasters.map(t => [t, t.s[i]]).filter(x => cupDone(x[1])), v = xs.map(x => cupTotal(x[1])), avg = v.length ? sum(v, x => x) / v.length : null, fl = {}; c.tasters.forEach(t => t.s[i]?.fl?.forEach(f => fl[f] = (fl[f] || 0) + 1)); return { i, xs, v, avg, spread: v.length > 1 ? Math.max(...v) - Math.min(...v) : null, fl: Object.entries(fl).sort((a, b) => b[1] - a[1]), attr: CA.map(([k]) => { const y = xs.filter(x => x[1][k]); return y.length ? sum(y, x => x[1][k]) / y.length : null; }) }; }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
}
function cupRadar(a) {
  const N = a.length, pt = (i, r) => { const t = i / N * 2 * Math.PI - Math.PI / 2; return [rd(140 + Math.cos(t) * r), rd(112 + Math.sin(t) * r)]; }, poly = f => a.map((x, i) => pt(i, f(x)).join(',')).join(' ');
  return `<svg class="chart" style="max-width:320px" viewBox="0 0 280 226" aria-hidden="true">${[27, 54, 80].map(n => `<polygon points="${poly(() => n)}" fill="none" stroke="var(--line)"/>`).join('')}<polygon class="bloom" points="${poly(x => Math.max(6, (x || 0) / 5 * 80))}" fill="var(--acc)" fill-opacity=".22" stroke="var(--acc)" stroke-width="2.5" stroke-linejoin="round"/>${a.map((x, i) => { const [X, Y] = pt(i, 98); return `<text x="${X}" y="${Y + 4}" text-anchor="middle" font-size="12" fill="var(--ink)">${CA[i][1]}</text>`; }).join('')}</svg>`;
}
function results(c) {
  const mt = c.blind ? c.tasters.filter(t => t.g?.some(Boolean)).map(t => [t, hits(t, c)]).sort((a, b) => b[1] - a[1]) : [], nn = c.samples.filter(x => x.name).length;
  const mh = mt.length ? `<div class="card"><h2>連連看</h2>${mt.map(([t, k]) => `<details class="mrow"><summary><b>${esc(t.name)}</b><b class="num">${k} / ${nn}${k === nn ? '　全對' : ''}</b></summary><dl class="ans1">${c.samples.map((x, i) => x.name ? `<dt>${L(i)}</dt><dd>${t.g[i] ? `${t.g[i] === x.name ? '✓' : '✗'} 猜 ${esc(t.g[i])}` : '－ 沒猜'}${t.g[i] && t.g[i] !== x.name ? `<small>正解 ${esc(x.name)}</small>` : ''}</dd>` : '').join('')}</dl></details>`).join('')}</div>` : '';
  const st = stats(c), ok = st.filter(x => x.avg != null); if (!ok.length) return '<div class="card"><h2>結果</h2><p class="mute">還沒有完整評完的樣品。給了喜歡程度才會列入。</p></div>' + mh;
  const lo = 0, hi = 10;
  return `<div class="card"><h2>名次</h2>${st.map(x => `<div class="rank"><div class="row between"><span><b class="lt">${L(x.i)}</b> ${esc(sampleName(c, x.i))}</span><b class="num sc">${x.avg == null ? '—' : x.avg.toFixed(1)}</b></div>${x.avg == null ? '' : `<div class="hb" style="width:${Math.max(6, (x.avg - lo) / (hi - lo || 1) * 100)}%"></div>`}</div>`).join('')}<button style="width:100%" data-a="cupShare">分享結果</button></div>${mh}
  ${ok.map(x => `<details class="card"><summary><b>${L(x.i)}　${esc(sampleName(c, x.i))}</b></summary>${x.attr.filter(v => v != null).length > 2 ? cupRadar(x.attr) : ''}<dl class="num">${x.xs.map(([t, s]) => `<dt>${esc(t.name)}</dt><dd>${cupTotal(s).toFixed(1)}</dd>`).join('')}${x.spread != null ? `<dt>最高與最低差</dt><dd>${x.spread.toFixed(1)}</dd>` : ''}</dl>${x.fl.length ? `<div class="tags" style="padding:8px 0 12px">${x.fl.map(([f, n]) => `<span><i style="background:${fc(f)}"></i>${esc(f)}${n > 1 ? ` ×${n}` : ''}</span>`).join('')}</div>` : ''}${x.xs.filter(y => y[1].n).map(([t, s]) => `<p><b>${esc(t.name)}</b>　${esc(s.n)}</p>`).join('')}</details>`).join('')}`;
}
// 目前在評分的對象：主辦手機上的人，或受邀的訪客
function scoring() {
  if (view.p === 'join') { const g = guests[view.id]; return g && { g, n: g.n, t: g.t, pool: !g.names && !g.r && Array.isArray(g.pool) ? g.pool : null, name: i => g.names?.[i] || `樣品 ${L(i)}`, save: () => { g.ts = Date.now(); put(GKEY, guests); } }; }
  const [cid, tid] = (view.id || '').split('/'), c = cupOf(cid), t = c?.tasters.find(x => x.id === tid); return t && { c, n: c.samples.length, t, pool: c.blind && !c.open ? poolOf(c) : null, name: i => sampleName(c, i), save };
}
const scoreText = x => cupDone(x) ? x.sc.toFixed(1) : '—';
function scorePage() {
  const z = scoring(); if (!z) return cupsPage(); const M = z.pool?.length > 1, i = scoreAt = Math.min(scoreAt, z.n - (M ? 0 : 1)), x = z.t.s[i];
  const guest = view.p === 'join', last = i === z.n - 1 && !M; if (i === z.n) return matchPage(z);
  return `<div class="row between bar">${guest ? `<b>${esc(z.g.title)}</b>` : `<button class="link" data-go="cup" data-id="${esc(z.c.id)}">‹ 返回</button>`}<span class="mute">${esc(z.t.name)}</span></div>
  <div class="chips scroll tabs">${Array.from({ length: z.n }, (_, j) => `<button data-a="cupTab" data-v="${j}" class="${j === i ? 'on' : ''}">${cupDone(z.t.s[j]) ? '✓ ' : ''}${L(j)}</button>`).join('')}${M ? `<button data-a="cupTab" data-v="${z.n}">連連看</button>` : ''}</div>
  <div class="dial" style="${art([i % 8], i)}"><div><h1>${esc(z.name(i))}</h1><b class="num" id="ctot">${scoreText(x)}</b><span>喜歡程度</span><input type="range" min="0" max="10" step="0.5" data-ca="sc" value="${x.sc ?? 5}" aria-label="喜歡程度"></div></div>
  ${!M && z.t.g?.[i] && (z.c ? z.c.open && z.c.blind : z.g.r) ? (tr1 => `<div class="card"><h2>你猜這杯是</h2><p><b>${esc(z.t.g[i])}</b>　${!tr1 ? '' : z.t.g[i] === tr1 ? '✓ 猜對了' : `✗ 正解 ${esc(tr1)}`}</p></div>`)(z.c ? z.c.samples[i].name : truthOf(z.g, i)) : ''}${M ? `<div class="card"><h2>這杯是哪支？</h2><p class="mute">猜猜看，最後翻杯底對答案。</p>${guessSel(z, i)}</div>` : ''}<div class="card"><h2>喝起來</h2><p class="mute">選填，點圓點表示強弱。</p>${CA.map(([k, l]) => `<div class="feel" role="group" aria-label="${l}"><span>${l}</span><div>${[1, 2, 3, 4, 5].map(v => `<button data-a="cupFeel" data-v="${k}:${v}" class="${x[k] >= v ? 'on' : ''}" aria-label="${l} ${v}"><i></i></button>`).join('')}</div></div>`).join('')}</div>
  <div class="card"><h2>風味</h2><div class="chips">${[...new Set([...FLAVORS, ...x.fl])].map(f => `<button data-a="cupFl" data-v="${esc(f)}" class="${x.fl.includes(f) ? 'on' : ''}" style="--fc:${fc(f)}"><i></i>${esc(f)}</button>`).join('')}</div><label class="f"><span>筆記</span><textarea data-cn maxlength="400" placeholder="喝到什麼？">${esc(x.n)}</textarea></label></div>
  <button class="pri" style="width:100%" data-a="${last ? (guest ? 'cupSend' : 'cupBack') : 'cupNext'}">${last ? (guest ? '交出評分' : '完成') : i + 1 === z.n ? '下一步：連連看' : `下一支 ${L(i + 1)}`}</button>`;
}
const guessSel = (z, j) => { const g = z.t.g || []; return `<select data-mg="${j}" class="pill" aria-label="杯子 ${L(j)}"><option value="">還沒猜</option>${z.pool.map(p => `<option value="${esc(p)}" ${g[j] === p ? 'selected' : ''}>${esc(p)}${g[j] !== p && g.includes(p) ? `（已猜給 ${L(g.indexOf(p))}）` : ''}</option>`).join('')}</select>`; };
function matchPage(z) {
  const guest = view.p === 'join', g = z.t.g ??= [], all = Array.from({ length: z.n }, (_, j) => j).every(j => g[j]);
  return `<div class="row between bar">${guest ? `<b>${esc(z.g.title)}</b>` : `<button class="link" data-go="cup" data-id="${esc(z.c.id)}">‹ 返回</button>`}<span class="mute">${esc(z.t.name)}</span></div>
  <div class="chips scroll tabs">${Array.from({ length: z.n }, (_, j) => `<button data-a="cupTab" data-v="${j}">${cupDone(z.t.s[j]) ? '✓ ' : ''}${L(j)}</button>`).join('')}<button class="on" data-a="cupTab" data-v="${z.n}">${all ? '✓ ' : ''}連連看</button></div>
  <h1>連連看</h1><p class="mute">猜猜每杯是哪支豆子，每支只能選一次。也可以在每杯評分時選。最後翻杯底對答案。</p>
  <div class="pick1">${Array.from({ length: z.n }, (_, j) => `<label class="f"><span><b class="lt">${L(j)}</b></span>${guessSel(z, j)}</label>`).join('')}</div>
  <button class="pri" style="width:100%;margin-top:20px" data-a="${guest ? 'cupSend' : 'cupBack'}">${guest ? '交出評分' : '完成'}</button>`;
}

function joinPage() {
  const g = guests[view.id]; if (g?.kicked) return kickedPage(g); if (!g) return '<h1>邀請連結無效</h1><p class="mute">請主辦人重新分享一次。</p><button data-go="log">回首頁</button>';
  if (g.t.name) return scorePage();
  return `<header class="hero" style="${art([], view.id)}"><div class="ht"><p>受邀杯測</p><h1>${esc(g.title)}</h1><div class="big num"><div><b>${g.n}</b><span>支豆子</span></div></div></div></header><div class="card" style="border:0"><h2>你的名字</h2><input id="gname" class="pill" maxlength="20" autocomplete="nickname" aria-label="你的名字"><button class="pri" style="width:100%;margin-top:14px" data-a="cupJoin">開始評分</button><p class="mute" style="margin-top:12px">評分會加密後傳給主辦人。</p></div>`;
}
Object.assign(PAGES, { cups: cupsPage, cupnew: cupNewPage, cup: cupPage, score: scorePage, join: joinPage });

/* ---------- 動作 ---------- */
const inviteUrl = c => `${location.origin}${location.pathname}#cup=${enc([2, c.id, c.title, c.samples.length, c.blind ? { p: poolOf(c) } : c.samples.map(x => x.name), c.key])}`;
async function shareText(text) { if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(text); toast('已複製'); } catch { prompt('請複製這段文字', text); } }
const sheetBox = h => openSheet(`<div class="sb" style="padding-top:64px">${h}</div>`);
const myCode = g => 'CUP1.' + enc([g.id, g.t.id, g.t.name, g.t.s, g.t.g || 0]);
function takeCodes(text, c) {
  let n = 0, other = 0, bad = 0;
  for (const m of text.match(/CUP1\.[\w-]+/g) || []) {
    try {
      const [cid, tid, name, s, gg] = dec(m.slice(5)); if (cid !== c.id) { other++; continue; }
      const t = cleanTaster({ id: str(tid, 24), name, s, g: gg }, c.samples.length), i = c.tasters.findIndex(x => x.id === t.id);
      if (i >= 0) c.tasters[i] = t; else if (c.tasters.length < 40) c.tasters.push(t); n++;
    } catch { bad++; }
  }
  return { n, other, bad };
}
Object.assign(A, {
  cupNew() { cupDraft = null; go('cupnew'); },
  cupAdd() { cupDraft.samples.push(''); render(false); },
  cupRm(v) { cupDraft.samples.splice(+v, 1); render(false); },
  cupCreate() {
    const d = cupDraft, self = selfOn(d), ss = d.samples.map(n => ({ name: n.trim(), beanId: db.beans.find(b => b.name === n.trim())?.id || '' }));
    if (self && (ss.some(x => !x.name) || new Set(ss.map(x => x.name)).size < ss.length)) return toast('大家都杯測時，每支都要填名字，而且不能重複'); 
    const c = cleanCup({ id: uid(), title: d.title.trim() || '週末杯測', at: now(), blind: d.blind, self, samples: ss, tasters: [...new Set(d.people.split(/[、,，\s]+/).filter(Boolean))].map(name => ({ id: uid(), name })) });
    cups().push(c); if (!save()) { cups().pop(); return; } cupDraft = null; go('cup', c.id); if (c.self && c.blind) setTimeout(() => A.cupPour(), 400);
  },
  cupAddTaster() { const c = cupOf(view.id), name = $('#tname').value.trim(); if (!name) return toast('請填名字'); c.tasters.push(cleanTaster({ id: uid(), name }, c.samples.length)); save(); render(false); },
  cupRmTaster(v) { const c = cupOf(view.id), t = c.tasters.find(x => x.id === v); if (!confirm(`移除 ${t.name} 和所有評分？`)) return; c.tasters = c.tasters.filter(x => x !== t); (c.gone ??= []).push(v); save(); render(false); if (okKey(c.key)) { publish(c.key, { k: 'kick', id: v, ts: Date.now() }).catch(() => toast('還沒通知對方，請確認網路')); if (c.open) sendResults(c); } },
  cupScore(v) { scoreAt = 0; go('score', view.id + '/' + v); },
  cupTab(v) { scoreAt = +v; document.documentElement.dataset.nav = 'push'; morph(() => { render(); }); },
  cupNext() { if (view.p === 'join') sendScore(guests[view.id]); A.cupTab(scoreAt + 1); },
  cupBack() { const z = scoring(), m = z.n - doneCount(z.t); go('cup', z.c.id); toast(m ? `還有 ${m} 支沒評完` : '評分完成'); },
  cupFeel(v) { const z = scoring(), [k, n] = v.split(':'), x = z.t.s[scoreAt]; if (x[k] === +n) delete x[k]; else x[k] = +n; z.save(); render(false); },
  cupFl(v) { const z = scoring(), f = z.t.s[scoreAt].fl, i = f.indexOf(v); i < 0 ? f.push(v) : f.splice(i, 1); z.save(); render(false); },
  cupInvite() { const c = cupOf(view.id); if (!okKey(c.key)) { c.key = newKey(); save(); watch(); render(false); } const u = inviteUrl(c); sheetBox(`<h1>邀請評分</h1><p class="mute">用手機相機掃描，或分享連結。</p>${qrSvg(u) || '<p>內容太長，請改用分享連結。</p>'}<button class="pri" style="width:100%;margin-top:16px" data-a="cupLink">分享連結</button>`); },
  cupLink() { return shareText(inviteUrl(cupOf(view.id))); },
  cupPaste() { sheetBox('<h1>貼上評分碼</h1><p class="mute">可以一次貼好幾個人的，整段訊息貼上也可以。</p><textarea id="codes" placeholder="CUP1.…" aria-label="評分碼"></textarea><button class="pri" style="width:100%;margin-top:14px" data-a="cupTake">加入評分</button>'); },
  cupTake() { const c = cupOf(view.id), q = takeCodes($('#codes').value, c); if (!q.n) return toast(q.other ? '這是別場杯測的評分碼' : '找不到有效的評分碼'); save(); closeSheet(); render(false); toast(`已加入 ${q.n} 人${q.other + q.bad ? `，${q.other + q.bad} 筆無法加入` : ''}`); },
  cupOpen() {
    const c = cupOf(view.id), m = c.tasters.filter(t => doneCount(t) < c.samples.length).length, P = poolOf(c);
    if (c.blind && P.length > 1 && !c.ans) { if (m && !confirm(`還有 ${m} 人沒評完，仍要公布嗎？`)) return; return sheetBox(`<h1>翻杯底對答案</h1><p class="mute">${c.self ? '翻開每個杯子看杯底編號，選對應的豆子。' : '翻開每個杯子，選它真正是哪支豆子。'}對完才會公布。</p><div class="pick1">${c.samples.map((x, i) => `<label class="f"><span><b class="lt">${L(i)}</b></span><select data-ans="${i}" class="pill"><option value="">${c.self ? '杯底編號' : '選豆子'}</option>${(c.self ? c.samples.map((y, k) => [y.name, `${k + 1}　${y.name}`]) : P.map(p => [p, p])).map(([p, t]) => `<option value="${esc(p)}" ${c.mix && p === x.name ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`).join('')}</div><button class="pri" style="width:100%;margin-top:16px" data-a="cupAns">對好了，公布</button>`); }
    if (!c.ans && !confirm(m ? `還有 ${m} 人沒評完，仍要公布嗎？` : '公布結果？')) return; delete c.ans; c.open = true; save(); sendResults(c); document.documentElement.dataset.nav = 'tab'; morph(() => { render(false); enter($('#app')); }); },
  cupShare() { const c = cupOf(view.id); return shareText(`${c.title}　${c.at.slice(0, 10)}\n` + stats(c).filter(x => x.avg != null).map((x, i) => `${i + 1}. ${L(x.i)} ${sampleName(c, x.i)}　${x.avg.toFixed(1)}${x.fl.length ? '　' + x.fl.slice(0, 3).map(f => f[0]).join('、') : ''}`).join('\n') + (c.blind && c.tasters.some(t => t.g?.some(Boolean)) ? '\n連連看　' + c.tasters.filter(t => t.g?.some(Boolean)).map(t => `${t.name} ${hits(t, c)}/${c.samples.filter(x => x.name).length}`).join('、') : '')); },

  cupAns() {
    const c = cupOf(view.id), a = [...document.querySelectorAll('[data-ans]')].map(e => e.value), named = a.filter(Boolean);
    if (named.length < c.samples.filter(x => x.name).length) return toast('還有杯子沒選'); if (new Set(named).size < named.length) return toast('有兩杯選了同一支');
    a.forEach((n, i) => { if (n) c.samples[i] = { name: n, beanId: db.beans.find(b => b.name === n)?.id || '' }; }); c.ans = true; closeSheet(); A.cupOpen();
  },
  cupPour() { const c = cupOf(view.id); if (c.self) return sheetBox(`<h1>倒杯步驟</h1><p class="mute">倒的人也要杯測，所以誰都不先知道哪杯是哪支。</p><ol class="steps1"><li>每支豆子倒一杯，在杯底寫上編號：<dl class="num pour1">${c.samples.map((x, i) => `<dt>${i + 1}</dt><dd>${esc(x.name)}</dd>`).join('')}</dl></li><li>把杯子打亂：請旁邊的人換位置，或自己閉上眼睛推一推。</li><li>在杯子前面依序放上 ${c.samples.map((_, i) => L(i)).join('、')} 字卡，大家照字母評分。</li><li>評完按「公布結果」，翻杯底，把每個字母對到編號。</li></ol><button class="pri" style="width:100%;margin-top:16px" data-a="closeSheet">知道了</button>`); sheetBox(`<h1>倒杯對照</h1><p class="mute">給倒咖啡的人看。照這張表在杯子貼上字母，要盲測的人先別看。</p><dl class="num pour1">${c.samples.map((x, i) => `<dt>${L(i)}</dt><dd>${esc(x.name || '（沒填名字）')}</dd>`).join('')}</dl><button class="pri" style="width:100%;margin-top:16px" data-a="closeSheet">倒好了，收起來</button>`); },
  cupMore() { const c = cupOf(view.id); sheetBox(`<h1>補加豆子</h1>${c.self ? `<p class="mute">會是 ${c.samples.length + 1} 號豆，杯子放 ${L(c.samples.length)} 字卡，杯底寫 ${c.samples.length + 1}（倒的人會知道這杯）。</p>` : ''}<p class="mute">會成為樣品 ${L(c.samples.length)}。已經評過的分數不受影響，用 QR 碼加入的朋友會自動多一支可以評。</p><input id="more1" class="pill" maxlength="60" list="cup-beans2" placeholder="豆子名稱" aria-label="豆子名稱"><datalist id="cup-beans2">${db.beans.map(b => `<option value="${esc(b.name)}">`).join('')}</datalist><button class="pri" style="width:100%;margin-top:14px" data-a="cupMoreAdd">加入</button>`); $('#more1').focus(); },
  cupMoreAdd() {
    const c = cupOf(view.id), n = $('#more1').value.trim(); if (c.samples.length >= 12) return toast('最多 12 支'); if (c.self && (!n || c.samples.some(x => x.name === n))) return toast(n ? '已經有這支了' : '請填名字'); if (!n && !confirm('沒填名字，仍要加入嗎？')) return;
    c.samples.push({ name: n.slice(0, 60), beanId: db.beans.find(b => b.name === n)?.id || '' }); c.tasters.forEach(t => t.s.push(cleanScore({}))); if (!save()) { c.samples.pop(); c.tasters.forEach(t => t.s.pop()); return; }
    closeSheet(); sendSetup(c); render(false); toast(`已加入樣品 ${L(c.samples.length - 1)}`);
  },
  cupDel() { if (!confirm('確定刪除這場杯測和所有評分？無法復原。')) return; db.cups = cups().filter(c => c.id !== view.id); save(); go('cups'); },
  cupJoin() { const n = $('#gname').value.trim(), g = guests[view.id]; if (!n) return toast('請填名字'); g.t.name = n.slice(0, 20); g.ts = Date.now(); put(GKEY, guests); sendScore(g, true); scoreAt = 0; document.documentElement.dataset.nav = 'push'; morph(() => render()); },
  cupSend() { const g = guests[view.id], m = g.n - doneCount(g.t); if (m && !confirm(`還有 ${m} 支沒評完，仍要交出嗎？`)) return; sendScore(g, true); go('wait', view.id); },
  cupShareCode() { return shareText(myCode(guests[view.id])); },
});
document.addEventListener('change', e => {
  if (e.target.dataset?.ans != null) { const v = [...document.querySelectorAll('[data-ans]')].map(x => x.value); document.querySelectorAll('[data-ans]').forEach((x, i) => x.classList.toggle('dup', !!v[i] && v.indexOf(v[i]) !== i)); return; }
  const j = e.target.dataset?.mg; if (j == null) return; const z = scoring(); if (!z?.pool) return; const g = z.t.g ??= [], v = e.target.value;
  for (let k = 0; k < z.n; k++) { if (g[k] === v && v) { g[k] = ''; if (k !== +j) toast(`${L(k)} 改回未選`); } g[k] ??= ''; } g[+j] = v; z.save(); if (view.p === 'join') sendScore(z.g); render(false);
});
document.addEventListener('change', e => { if (cupDraft && view.p === 'cupnew' && ['blind', 'self'].includes(e.target.dataset?.q)) render(false); });
document.addEventListener('change', e => { if (e.target.id !== 'cupblind') return; const c = cupOf(view.id); if (!c || c.open) return; c.blind = e.target.checked; save(); sendSetup(c); render(false); toast(c.blind ? '已改成盲測' : '已改成不盲測'); });
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (cupDraft && d.q) cupDraft[d.q] = t.type === 'checkbox' ? t.checked : t.value;
  else if (cupDraft && d.qs) cupDraft.samples[+d.qs] = t.value;
  else if (d.ca || 'cn' in d) { const z = scoring(); if (!z) return; const x = z.t.s[scoreAt]; if (d.ca) { x.sc = +t.value; $('#ctot').textContent = scoreText(x); } else x.n = t.value; z.save(); }
});
function openInvite() {
  const m = /^#cup=([\w-]+)$/.exec(location.hash); if (!m) return false; history.replaceState(null, '', location.pathname);
  try {
    const [v, id, title, n, names, key] = dec(m[1]); if (v !== 2 || !okKey(key) || typeof id !== 'string' || !/^[a-z0-9]{6,24}$/.test(id) || !Number.isInteger(n) || n < 1 || n > 12) throw 0;
    const g = Object.hasOwn(guests, id) ? guests[id] : guests[id] = { id, n, t: { ...cleanTaster({ id: uid(), name: 'x' }, n), name: '' } };
    g.key = key; g.title = str(title, 40); g.names = Array.isArray(names) ? names.slice(0, n).map(x => str(x, 60)) : null; g.pool = Array.isArray(names?.p) ? names.p.slice(0, 12).map(x => str(x, 60)).filter(Boolean) : null; put(GKEY, guests); scoreAt = 0; view = { p: g.r ? 'wait' : 'join', id };
  } catch { view = { p: 'join', id: '' }; }
  render(); if (typeof watch === 'function') watch(); return true;
}

for (const c of cups()) for (const t of c.tasters) t.s = t.s.map(cleanScore);
for (const g of Object.values(guests)) g.t.s = g.t.s.map(cleanScore);
// 滑桿預設停在 5：點一下不移動也算給了 5 分
$('#app').addEventListener('click', e => { if (e.target.dataset.ca && !cupDone(scoring()?.t.s[scoreAt])) e.target.dispatchEvent(new Event('input', { bubbles: true })); });
for (const g of Object.values(guests)) if (Array.isArray(g.r)) g.r = g.r.map(x => x[2] > 10 ? [x[0], x[1], x[2] / 10, x[3]] : x);
