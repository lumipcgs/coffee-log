'use strict';
const KEY = 'coffeelog.data', DKEY = 'coffeelog.draft';
const METHODS = ['V60', 'Kalita 蛋糕濾杯', 'Origami', 'Chemex', '聰明濾杯', '愛樂壓', '法式濾壓', '義式濃縮', '摩卡壺', '虹吸', '冰滴', '冷萃', '美式咖啡機'];
// 店家飲品的咖啡因概估 (mg)，實際因店家與杯量而異
const DRINKS = { '美式': 150, '拿鐵': 130, '卡布奇諾': 130, '濃縮': 65, '澳白': 130, '摩卡': 135, '手沖': 160, '冰滴': 180, '冷萃': 190, '低因': 10 };
const FLAVORS = ['花香', '柑橘', '莓果', '核果', '熱帶水果', '紅茶', '蜂蜜', '焦糖', '巧克力', '堅果', '香料', '酒香', '煙燻', '草本'];
const SENSE = [['aroma', '香氣'], ['acidity', '酸質'], ['sweet', '甜感'], ['bitter', '苦味'], ['body', '醇厚度'], ['after', '餘韻'], ['balance', '平衡']];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const num = v => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const rd = (n, d = 1) => +n.toFixed(d);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const p2 = n => String(n).padStart(2, '0');
const day = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const now = () => { const d = new Date(); return `${day(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const mmss = s => `${Math.floor(s / 60)}:${p2(Math.floor(s % 60))}`;
const read = (k, f) => { try { return JSON.parse(localStorage.getItem(k)) ?? f; } catch { return f; } };
let db = read(KEY, { brews: [], beans: [] }), draft = read(DKEY, null);
let view = { p: 'log' }, query = '', tick = null, lock = null;

function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('儲存失敗，手機空間可能不足，請先匯出備份'); return false; } }
const save = () => put(KEY, db);
const saveDraft = () => draft ? put(DKEY, draft) : localStorage.removeItem(DKEY);
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400); }
const bean = id => db.beans.find(b => b.id === id);
const beanName = b => bean(b.beanId)?.name || b.beanName || '';
const title = b => b.type === 'shop' ? (b.drink || '咖啡') : (beanName(b) || b.method || '咖啡');
const sorted = () => [...db.brews].sort((a, b) => b.at.localeCompare(a.at));
const isEsp = b => /義式|濃縮|espresso/i.test(b.method || '');
const ratioOf = b => { const d = num(b.dose), w = num(isEsp(b) ? b.yield : b.water); return d && w ? w / d : null; };
const eyOf = b => { const d = num(b.dose), y = num(b.yield), t = num(b.tds); return d && y && t ? t * y / d : null; };
function cafEst(b) {
  if (b.type === 'shop') { if (/低因|decaf/i.test(b.drink || '')) return 10; const k = Object.keys(DRINKS).find(k => (b.drink || '').includes(k)); return k ? DRINKS[k] : null; }
  const d = num(b.dose), n = bean(b.beanId); if (!d) return null;
  if (n?.decaf) return Math.round(d * .3);
  const rob = Math.min(100, Math.max(0, num(n?.robusta) || 0)) / 100; // 每克粉：阿拉比卡約 10mg、羅布斯塔約 20mg
  return Math.round(d * (10 + 10 * rob));
}
const caf = b => num(b.caffeine) ?? cafEst(b);
function cost(b) { const p = num(b.price); if (p != null) return p; if (b.type === 'shop') return null; const n = bean(b.beanId), w = num(n?.weight), q = num(n?.price), d = num(b.dose); return w && q != null && d ? q / w * d : null; }
const left = n => num(n.weight) == null ? null : num(n.weight) - db.brews.filter(b => b.type === 'home' && b.beanId === n.id).reduce((s, b) => s + (num(b.dose) || 0), 0);
const age = d => Math.round((new Date(day(new Date())) - new Date(d)) / 864e5);
const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
const past = k => [...new Set(sorted().map(b => b[k]).filter(Boolean))];

/* ---------- 插圖 ---------- */
const FC = { '花香': '#c792c9', '柑橘': '#f2a33a', '莓果': '#c8395f', '核果': '#f08a6b', '熱帶水果': '#f4c430', '紅茶': '#b5562f', '蜂蜜': '#e3a52b', '焦糖': '#b9732f', '巧克力': '#6f4330', '堅果': '#a98258', '香料': '#a8452f', '酒香': '#8a3158', '煙燻': '#6d6d73', '草本': '#6f9a5b' };
const RC = { '極淺焙': '#b57a45', '淺焙': '#9c6234', '中淺焙': '#864f2a', '中焙': '#6c3c21', '中深焙': '#532c1a', '深焙': '#3b2015' };
const fc = f => FC[f] || '#8f9a94';
function cup(b, size = 60) {
  const name = b.drink || '', milk = b.type === 'shop' && /拿鐵|卡布|澳白|摩卡|奶/.test(name), iced = /冰/.test(b.hot || '') || num(b.ice) > 0;
  const liq = milk ? '#b98655' : RC[bean(b.beanId)?.roast] || '#5b321d', f = (b.flavors || []).slice(0, 5), L = 2 * Math.PI * 45;
  const ring = f.length ? f.map((x, i) => `<circle cx="50" cy="50" r="45" fill="none" stroke="${fc(x)}" stroke-width="7" stroke-dasharray="${L / f.length} ${L}" transform="rotate(${i * 360 / f.length - 90} 50 50)"/>`).join('') : '<circle cx="50" cy="50" r="45" fill="none" stroke="var(--line)" stroke-width="7"/>';
  const art = milk ? '<path d="M50 69C35 58 31 49 36 42c4-5 11-4 14 2 3-6 10-7 14-2 5 7 1 16-14 27Z" fill="#fbf1e0"/>' : iced ? '<g fill="#fff" opacity=".32"><rect x="33" y="36" width="17" height="17" rx="4" transform="rotate(-14 41 44)"/><rect x="51" y="47" width="16" height="16" rx="4" transform="rotate(18 59 55)"/></g>' : `<circle cx="50" cy="50" r="27" fill="none" stroke="#d99a55" stroke-width="3" opacity=".55"/><path d="M34 42a19 19 0 0 1 14-11" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".4"/>`;
  return `<svg class="cup" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true">${ring}<circle cx="50" cy="50" r="37" fill="#fffdf8"/><circle cx="50" cy="50" r="31" fill="${liq}"/>${art}</svg>`;
}
function server(v) {
  const p = Math.min(1, v / 400), y = 112 - 76 * p;
  return `<svg width="112" height="124" viewBox="0 0 112 124" role="img" aria-label="今日咖啡因約 ${v} 毫克"><defs><clipPath id="gl"><path d="M28 20h48l-3 18 17 58c3 11-3 18-13 18H27c-10 0-16-7-13-18l17-58Z"/></clipPath></defs><g clip-path="url(#gl)"><rect width="112" height="124" fill="#fff" opacity=".13"/>${v ? `<path d="M0 ${y}q14-6 28 0t28 0 28 0 28 0V124H0Z" fill="#d9904a"/><path d="M0 ${y + 6}q14 6 28 0t28 0 28 0 28 0V124H0Z" fill="#9c5526"/>` : ''}</g><path d="M28 20h48l-3 18 17 58c3 11-3 18-13 18H27c-10 0-16-7-13-18l17-58Z" fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"/><path d="M79 52c22-4 30 12 19 32" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M31 38h42" stroke="#fff" stroke-width="3" opacity=".7"/></svg>`;
}
function pourChart(b) {
  const a = (b.steps || []).filter(s => num(s.w) != null).map(s => [num(s.t) || 0, num(s.w)]).sort((x, y) => x[0] - y[0]); if (a.length < 2) return '';
  const X = Math.max(num(b.tbt) || 0, a.at(-1)[0], 1), Y = Math.max(...a.map(x => x[1]), 1), pts = (a[0][0] > 0 ? [[0, 0], ...a] : a).concat(X > a.at(-1)[0] ? [[X, a.at(-1)[1]]] : []);
  const q = pts.map(([x, y]) => [10 + x / X * 300, 112 - y / Y * 96]), d = q.map(p => p.map(n => rd(n)).join(' ')).join('L');
  return `<svg class="chart" viewBox="0 0 320 136" role="img" aria-label="注水曲線，共 ${Y} 克"><path d="M${rd(q[0][0])} 112L${d}L${rd(q.at(-1)[0])} 112Z" fill="var(--soft)"/><path d="M${d}" fill="none" stroke="var(--acc)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${a.map(([x, y]) => `<circle cx="${10 + x / X * 300}" cy="${112 - y / Y * 96}" r="4.5" fill="var(--card)" stroke="var(--acc)" stroke-width="3"/>`).join('')}<path d="M10 112h300" stroke="var(--line)"/><g fill="var(--mute)" font-size="12"><text x="10" y="131">0:00</text><text x="310" y="131" text-anchor="end">${mmss(X)}</text><text x="10" y="13">${Y} g</text></g></svg>`;
}
function radar(b) {
  const a = SENSE.filter(([k]) => b.sense?.[k] != null); if (a.length < 3) return '';
  const pt = (i, r) => { const t = i / a.length * 2 * Math.PI - Math.PI / 2; return [rd(140 + Math.cos(t) * r), rd(112 + Math.sin(t) * r)]; }, poly = f => a.map((x, i) => pt(i, f(x)).join(',')).join(' ');
  return `<svg class="chart" style="max-width:320px" viewBox="0 0 280 226" aria-hidden="true">${[27, 54, 80].map(n => `<polygon points="${poly(() => n)}" fill="none" stroke="var(--line)"/>`).join('')}<polygon points="${poly(([k]) => b.sense[k] * 8)}" fill="var(--acc)" fill-opacity=".22" stroke="var(--acc)" stroke-width="2.5" stroke-linejoin="round"/>${a.map(([, l], i) => { const [x, y] = pt(i, 97); return `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12" fill="var(--ink)">${l}</text>`; }).join('')}</svg>`;
}
const bag = n => `<svg width="58" height="74" viewBox="0 0 58 74" aria-hidden="true"><path d="M9 4h40l-2 9 5 51c0 4-2 6-6 6H12c-4 0-6-2-6-6l5-51Z" fill="${RC[n.roast] || '#864f2a'}"/><path d="M9 4h40l-2 9H11Z" fill="#000" opacity=".2"/><circle cx="29" cy="20" r="2.5" fill="#fff" opacity=".6"/><rect x="14" y="30" width="30" height="28" rx="3" fill="#fffdf8"/><g transform="rotate(30 29 44)"><ellipse cx="29" cy="44" rx="6" ry="9" fill="var(--bean)"/><path d="M29 36c-4 5 4 10 0 16" fill="none" stroke="#fffdf8" stroke-width="1.8"/></g></svg>`;
const ico = d => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = { log: ico('<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5ZM16 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v2M12 3v2"/>'), beans: ico('<ellipse cx="12" cy="12" rx="6" ry="9" transform="rotate(35 12 12)"/><path d="M16.5 5C13 9 14 14 7.500 19"/>'), '+': ico('<path d="M12 5v14M5 12h14"/>'), stats: ico('<path d="M5 20v-6M12 20V5M19 20v-9"/>') };
const dots = f => f?.length ? `<div class="tags">${f.map(x => `<span><i style="background:${fc(x)}"></i>${esc(x)}</span>`).join('')}</div>` : '';

/* ---------- 表單元件 ---------- */
const getP = (o, k) => k.split('.').reduce((x, y) => x?.[y], o);
function setP(o, k, v) { const a = k.split('.'), l = a.pop(); a.reduce((x, y) => x[y] ??= {}, o)[l] = v; }
const fld = (o, k, l, x = '', c = '') => `<label class="f ${c}"><span>${l}</span><input data-k="${k}" value="${esc(getP(o, k))}" autocomplete="off" ${x}></label>`;
const nf = (o, k, l, x = '', c = '') => fld(o, k, l, 'inputmode="decimal" ' + x, c);
const lf = (o, k, l, opts, c = '') => fld(o, k, l, `list="l-${k}"`, c) + `<datalist id="l-${k}">${opts.map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
const sel = (o, k, l, opts, c = '') => `<label class="f ${c}"><span>${l}</span><select data-k="${k}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${(getP(o, k) ?? '') === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const area = (o, k, l, ph = '') => `<label class="f full"><span>${l}</span><textarea data-k="${k}" placeholder="${ph}">${esc(getP(o, k))}</textarea></label>`;
function ms(o, k, l) { const v = getP(o, k), has = v != null && v !== ''; const i = (u, n) => `<input inputmode="numeric" data-ms="${k}" data-u="${u}" aria-label="${l} ${u === 'm' ? '分' : '秒'}" value="${has ? n : ''}">`; return `<div class="ms num">${i('m', Math.floor(v / 60))}:${i('s', p2(Math.floor(v % 60)))}</div>`; }
const msf = (o, k, l, c = '') => `<div class="${c}"><span class="lab">${l}</span>${ms(o, k, l)}</div>`;
const strs = v => [...new Set(v)].map(x => [x, x]);

/* ---------- 頁面 ---------- */
function brewCard(b) {
  const r = ratioOf(b), c = caf(b), q = cost(b);
  const s = b.type === 'shop' ? [b.shop, q != null && '$' + rd(q, 0)] : [b.method, b.dose && b.dose + 'g', r && '1:' + rd(r), b.grind && '刻度 ' + b.grind, b.temp && b.temp + '°C', b.tbt && mmss(b.tbt)];
  return `<button class="card" data-go="brew" data-id="${esc(b.id)}"><div class="brew">${cup(b)}<div><div class="row between"><span class="name">${esc(title(b))}</span><span class="mute num">${esc(b.at.slice(11))}</span></div>
  <div class="spec specs num">${[...s, c != null && `咖啡因約 ${c}mg`].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</div>${b.rating ? `<div style="color:var(--acc)" aria-label="${b.rating} 顆星">${'★'.repeat(b.rating)}</div>` : ''}</div></div></button>`;
}
function logPage() {
  const t = db.brews.filter(b => b.at.slice(0, 10) === day(new Date()));
  const mg = sum(t, caf), dt = new Date();
  return `<header class="hero"><div><p>${dt.getMonth() + 1} 月 ${dt.getDate()} 日　週${'日一二三四五六'[dt.getDay()]}</p><h1>${t.length ? `今天喝了<br><b class="num">${t.length}</b> 杯咖啡` : '今天想喝<br>什麼咖啡？'}</h1><p class="num">咖啡因約 ${mg} mg</p></div>${server(mg)}</header>
  ${draft?.kind === 'brew' ? `<button class="card on" data-a="resume">有一筆還沒存的紀錄，點此繼續</button>` : ''}
  <input id="q" type="search" placeholder="搜尋豆子、店家、心得" aria-label="搜尋" value="${esc(query)}"><div id="list">${listHtml()}</div>`;
}
function listHtml() {
  const q = query.trim().toLowerCase(); let d = '', h = '';
  for (const b of sorted()) {
    if (q && ![title(b), b.method, b.shop, b.notes, b.grinder, ...(b.flavors || [])].join(' ').toLowerCase().includes(q)) continue;
    if (b.at.slice(0, 10) !== d) { d = b.at.slice(0, 10); h += `<div class="day num">${d === day(new Date()) ? '今天' : esc(d)}</div>`; }
    h += brewCard(b);
  }
  return h || `<p class="mute empty">${q ? '找不到符合的紀錄。' : '還沒有紀錄。點右下角的＋開始；自己沖的話，先到「豆子」建檔會更方便。'}</p>`;
}
function computed(b) { const r = ratioOf(b), e = eyOf(b); return [r && `粉水比 1:${rd(r, 2)}`, e && `萃取率 ${rd(e, 2)}%`].filter(Boolean).join('　') || '填入粉量與水量後會自動算出粉水比'; }
function brewForm() {
  const b = draft.o, home = b.type === 'home';
  const opts = [['', '未選擇'], ...db.beans.filter(x => !x.done || x.id === b.beanId).map(x => [x.id, x.name])];
  if (b.beanId && !bean(b.beanId)) opts.push([b.beanId, b.beanName || '已刪除的豆子']);
  return `<div class="row between bar"><button class="link" data-a="cancel">取消</button><button class="pri" data-a="saveBrew">儲存</button></div><h1>${draft.edit ? '編輯紀錄' : '記一杯'}</h1>
  <div class="seg"><button data-a="type" data-v="home" class="${home ? 'on' : ''}">自己沖</button><button data-a="type" data-v="shop" class="${home ? '' : 'on'}">外面喝</button></div>
  ${home ? `<div class="card grid"><h2 class="full" style="margin:0">豆子與器具</h2>
  ${sel(b, 'beanId', '豆子', opts, 'full')}<div class="chips scroll full">${[...new Set([...past('method'), ...METHODS])].map(x => `<button data-a="method" data-v="${esc(x)}" class="${b.method === x ? 'on' : ''}">${esc(x)}</button>`).join('')}</div>${lf(b, 'method', '沖煮方式', [...new Set([...past('method'), ...METHODS])])}${lf(b, 'filter', '濾紙／濾網', past('filter'))}
  ${lf(b, 'grinder', '磨豆機', past('grinder'))}${fld(b, 'grind', '研磨刻度')}${sel(b, 'coarse', '粗細', [['', '未選擇'], ...strs(['極細', '細', '中細', '中', '中粗', '粗', '極粗'])])}${nf(b, 'micron', '顆粒度 µm')}</div>
  <div class="card grid"><h2 class="full" style="margin:0">配方</h2>${nf(b, 'dose', '粉量 g')}${nf(b, 'water', '注水量 g')}
  <label class="f"><span>粉水比 1 :</span><input id="ratio" inputmode="decimal" value="${ratioOf(b) ? rd(ratioOf(b), 2) : ''}"></label>${nf(b, 'temp', '水溫 °C')}
  ${lf(b, 'waterType', '用水', past('waterType'))}${nf(b, 'ppm', '水質 ppm')}${nf(b, 'bloomW', '悶蒸水量 g')}${msf(b, 'bloomT', '悶蒸時間')}${nf(b, 'bar', '壓力 bar')}${nf(b, 'ice', '冰塊 g')}</div>
  <div class="card dark"><h2>計時與注水</h2><div class="timer num" id="clock">${mmss(elapsed())}</div><div class="row" style="margin-bottom:12px"><button class="pri" style="flex:1" data-a="timer">${draft.start ? '停止' : elapsed() ? '繼續' : '開始'}</button><button style="flex:1" data-a="step">記錄注水</button><button data-a="reset">歸零</button></div>
  ${b.steps.map((s, i) => `<div class="step">${ms(s.t == null ? {} : b, `steps.${i}.t`, '注水時間')}<input inputmode="decimal" placeholder="累計 g" aria-label="累計水量" data-k="steps.${i}.w" value="${esc(s.w)}"><button data-a="delStep" data-v="${i}" aria-label="刪除這段">✕</button><input class="note" placeholder="備註，例如繞圈、中心注水" data-k="steps.${i}.note" value="${esc(s.note)}"></div>`).join('')}
  <div class="grid">${msf(b, 'tbt', 'TBT 總沖煮時間', 'full')}${msf(b, 'first', '第一滴時間')}${msf(b, 'draw', '滴濾完成時間')}</div></div>
  <div class="card grid"><h2 class="full" style="margin:0">萃取結果</h2>${nf(b, 'yield', '咖啡液重 g')}${nf(b, 'tds', 'TDS %')}<div class="full num" id="calc">${computed(b)}</div></div>`
  : `<div class="card grid">${lf(b, 'drink', '喝了什麼', [...new Set([...past('drink'), ...Object.keys(DRINKS)])], 'full')}<div class="chips full">${Object.keys(DRINKS).map(x => `<button data-a="drink" data-v="${x}" class="${b.drink === x ? 'on' : ''}">${x}</button>`).join('')}</div>${lf(b, 'shop', '店家', past('shop'), 'full')}${fld(b, 'size', '杯量')}${sel(b, 'hot', '冷熱', [['', '未選擇'], ...strs(['熱', '冰', '去冰', '溫'])])}${fld(b, 'shopBean', '豆子／產地', '', 'full')}${fld(b, 'extra', '甜度、奶、加料', '', 'full')}</div>`}
  <div class="card"><h2>評分與心得</h2><div class="stars">${[1, 2, 3, 4, 5].map(i => `<button data-a="rate" data-v="${i}" class="${b.rating >= i ? 'lit' : ''}" aria-label="${i} 顆星">★</button>`).join('')}</div>
  <div class="lab" style="margin-top:8px">風味</div><div class="chips" style="margin-bottom:12px">${[...new Set([...FLAVORS, ...b.flavors])].map(x => `<button data-a="flavor" data-v="${esc(x)}" class="${b.flavors.includes(x) ? 'on' : ''}" style="--fc:${fc(x)}"><i></i>${esc(x)}</button>`).join('')}<button data-a="addFlavor">＋ 自訂</button></div>
  <details ${Object.keys(b.sense).length ? 'open' : ''}><summary style="min-height:36px">杯測評分（0–10）</summary>${SENSE.map(([k, l]) => `<label class="f"><span>${l} <b class="num" id="s-${k}">${b.sense[k] ?? '未評'}</b></span><input type="range" min="0" max="10" step="0.5" data-s="${k}" value="${b.sense[k] ?? 5}"></label>`).join('')}</details>${area(b, 'notes', '心得', '喝起來如何？下次想調整什麼？')}</div>
  <div class="card grid">${fld(b, 'at', '時間', 'type="datetime-local"', 'full')}${nf(b, 'price', '價錢', `placeholder="${cost({ ...b, price: '' }) != null ? '約 ' + rd(cost({ ...b, price: '' })) : ''}"`)}${nf(b, 'caffeine', '咖啡因 mg', `placeholder="${cafEst(b) ? '估 ' + cafEst(b) : ''}"`)}<p class="mute full" style="margin:0">留空會自動估算：自己沖依粉量與豆種、豆價計算，外面喝依飲品種類概估。</p></div>
  <button class="pri" style="width:100%" data-a="saveBrew">儲存</button>`;
}
function brewPage() {
  const b = db.brews.find(x => x.id === view.id); if (!b) return logPage();
  const r = ratioOf(b), e = eyOf(b), c = caf(b), q = cost(b), u = (v, s) => v !== '' && v != null ? v + s : '', t = v => v ? mmss(v) : '';
  const dl = a => `<dl class="num">${a.filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  const main = b.type === 'shop' ? [['店家', b.shop], ['杯量', b.size], ['冷熱', b.hot], ['豆子／產地', b.shopBean], ['加料', b.extra]] : [['豆子', beanName(b)], ['沖煮方式', b.method], ['濾紙／濾網', b.filter], ['磨豆機', b.grinder], ['研磨刻度', b.grind], ['粗細', b.coarse], ['顆粒度', u(b.micron, ' µm')], ['粉量', u(b.dose, ' g')], ['注水量', u(b.water, ' g')], ['粉水比', r && '1:' + rd(r, 2)], ['水溫', u(b.temp, ' °C')], ['用水', b.waterType], ['水質', u(b.ppm, ' ppm')], ['悶蒸水量', u(b.bloomW, ' g')], ['悶蒸時間', t(b.bloomT)], ['壓力', u(b.bar, ' bar')], ['冰塊', u(b.ice, ' g')], ['TBT', t(b.tbt)], ['第一滴', t(b.first)], ['滴濾完成', t(b.draw)], ['咖啡液重', u(b.yield, ' g')], ['TDS', u(b.tds, ' %')], ['萃取率', e && rd(e, 2) + ' %']];
  return `<div class="row between"><button class="link" data-go="log">‹ 紀錄</button><button data-a="editBrew">編輯</button></div><header class="top">${cup(b, 148)}<h1>${esc(title(b))}</h1><p class="mute num">${esc(b.at.replace('T', ' '))}</p>${b.rating ? `<p class="rate" aria-label="${b.rating} 顆星">${'★'.repeat(b.rating)}<i>${'★'.repeat(5 - b.rating)}</i></p>` : ''}${dots(b.flavors)}</header>
  ${b.type === 'home' && (b.dose || r || b.tbt) ? `<div class="quad num">${[['粉量', b.dose && b.dose + 'g'], ['粉水比', r && '1:' + rd(r)], ['水溫', b.temp && b.temp + '°'], ['TBT', t(b.tbt)]].map(([k, v]) => `<div><span>${k}</span><b>${esc(v || '—')}</b></div>`).join('')}</div>` : ''}
  <div class="card">${dl([...main, ['價錢', q != null && (num(b.price) == null ? '約 ' : '') + '$' + rd(q)], ['咖啡因', c != null && (num(b.caffeine) == null ? '約 ' : '') + c + ' mg']])}</div>
  ${b.steps?.length ? `<div class="card"><h2>注水</h2>${pourChart(b)}${dl(b.steps.map(s => [mmss(s.t || 0), [u(s.w, ' g'), s.note].filter(Boolean).join('　') || '—']))}</div>` : ''}
  ${b.notes || Object.keys(b.sense || {}).length ? `<div class="card"><h2>心得</h2>${radar(b)}${dl(SENSE.map(([k, l]) => [l, b.sense?.[k] != null ? String(b.sense[k]) : '']))}${b.notes ? `<p style="white-space:pre-wrap;margin-top:10px">${esc(b.notes)}</p>` : ''}</div>` : ''}
  <button class="pri" style="width:100%;margin-bottom:10px" data-a="again">用同樣參數再記一杯</button><button class="bad" style="width:100%" data-a="delBrew">刪除這筆</button>`;
}
function beansPage() {
  const card = n => { const l = left(n); return `<button class="card" data-a="editBean" data-v="${esc(n.id)}"><div class="brew">${bag(n)}<div><div class="name">${esc(n.name)}</div><div class="spec num">${esc([n.roaster, n.origin, n.process, n.roast, n.roastDate && `烘焙後 ${age(n.roastDate)} 天`].filter(Boolean).join('　'))}</div>${l != null ? `<div class="spec num">剩 ${rd(l)} / ${esc(n.weight)} g</div><div class="meter"><i style="width:${Math.max(0, Math.min(100, l / num(n.weight) * 100 || 0))}%"></i></div>` : ''}</div></div></button>`; };
  const a = db.beans.filter(x => !x.done), z = db.beans.filter(x => x.done);
  return `<div class="row between"><h1>豆子</h1><button class="pri" data-a="newBean">新增</button></div>${a.map(card).join('') || '<p class="mute empty">把豆子建檔後，會自動扣庫存、算養豆天數和每杯成本。</p>'}${z.length ? `<div class="day">已喝完</div>${z.map(card).join('')}` : ''}`;
}
function beanForm() {
  const n = draft.o;
  return `<div class="row between bar"><button class="link" data-a="cancel">取消</button><button class="pri" data-a="saveBean">儲存</button></div><h1>${draft.edit ? '編輯豆子' : '新增豆子'}</h1>
  <div class="card grid">${fld(n, 'name', '名稱（必填）', '', 'full')}${fld(n, 'roaster', '烘豆商')}${sel(n, 'roast', '烘焙度', [['', '未選擇'], ...strs(['極淺焙', '淺焙', '中淺焙', '中焙', '中深焙', '深焙'])])}${fld(n, 'roastDate', '烘焙日', 'type="date"')}${fld(n, 'openDate', '開封日', 'type="date"')}${nf(n, 'weight', '重量 g')}${nf(n, 'price', '價錢')}</div>
  <div class="card grid">${fld(n, 'origin', '產地')}${fld(n, 'region', '產區')}${fld(n, 'farm', '莊園／處理廠')}${fld(n, 'variety', '品種')}${fld(n, 'altitude', '海拔 m')}${lf(n, 'process', '處理法', ['水洗', '日曬', '蜜處理', '厭氧', '濕剝', '二氧化碳浸漬'])}${nf(n, 'robusta', '羅布斯塔 %')}${nf(n, 'agtron', 'Agtron')}${fld(n, 'flavor', '包裝風味描述', '', 'full')}${area(n, 'notes', '備註')}</div>
  <div class="card"><label class="row"><input type="checkbox" data-k="decaf" ${n.decaf ? 'checked' : ''}>低因</label><label class="row" style="margin-top:12px"><input type="checkbox" data-k="done" ${n.done ? 'checked' : ''}>已喝完</label></div>${draft.edit ? '<button class="bad" style="width:100%" data-a="delBean">刪除這包豆子</button>' : ''}`;
}
function statsPage() {
  const ds = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return day(d); });
  const cs = ds.map(d => sum(db.brews.filter(b => b.at.startsWith(d)), caf)), mx = Math.max(...cs, 1), mon = ds[13].slice(0, 7), m = db.brews.filter(b => b.at.startsWith(mon)), rated = m.filter(b => b.rating);
  const top = (f, t) => { const c = {}; db.brews.forEach(b => { const k = f(b); if (k) c[k] = (c[k] || 0) + 1; }); const a = Object.entries(c).sort((x, y) => y[1] - x[1]).slice(0, 5); return a.length ? `<div class="card"><h2>${t}</h2>${a.map(([k, n]) => `<div class="row between"><span>${esc(k)}</span><span class="num">${n} 杯</span></div><div class="hb" style="width:${n / a[0][1] * 100}%"></div>`).join('')}</div>` : ''; };
  const k = (l, v) => `<div><div class="mute">${l}</div><div class="kpi num">${v}</div></div>`;
  return `<h1>統計</h1><div class="card grid">${k('本月杯數', m.length)}${k('本月花費', '$' + rd(sum(m, cost), 0))}${k('平均評分', rated.length ? rd(sum(rated, b => b.rating) / rated.length) : '—')}${k('近 14 日咖啡因／日', Math.round(sum(cs, x => x) / 14) + ' mg')}</div>
  <div class="card"><h2>近 14 日咖啡因</h2><div class="bars" role="img" aria-label="近 14 日每日咖啡因，最高 ${mx === 1 ? 0 : mx} mg">${cs.map((c, i) => `<div class="${i === 13 ? 'today' : ''}${c ? '' : ' zero'}" style="height:${c / mx * 100}%"></div>`).join('')}</div><div class="row between mute num"><span>${ds[0].slice(5)}</span><span>最高 ${Math.max(...cs)} mg</span><span>今天</span></div></div>
  ${top(b => b.type === 'home' && beanName(b), '最常喝的豆子')}${top(b => b.type === 'home' && b.method, '沖煮方式')}${top(b => b.type === 'shop' && b.shop, '最常去的店')}
  <div class="card"><h2>備份</h2><p class="mute">紀錄只存在這支手機裡。刪除 app 或換手機前，請先匯出備份。</p><div class="row wrap"><button data-a="export">匯出備份</button><button data-a="csv">匯出 CSV</button><button data-a="import">匯入備份</button></div><input id="file" type="file" accept=".json,application/json" hidden></div>`;
}
const PAGES = { log: logPage, brew: brewPage, beans: beansPage, stats: statsPage, form: () => draft?.kind === 'bean' ? beanForm() : draft ? brewForm() : logPage() };
function render(top = true) {
  const y = scrollY; $('#app').innerHTML = PAGES[view.p](); $('#nav').hidden = view.p === 'form'; $('#nav').style.display = view.p === 'form' ? 'none' : '';
  $('#nav').innerHTML = [['log', '紀錄'], ['beans', '豆子'], ['stats', '統計'], ['+', '記一杯']].map(([p, t]) => p === '+' ? `<button class="add" data-a="newBrew" aria-label="${t}">${ICON[p]}</button>` : `<button data-go="${p}" class="${view.p === p ? 'cur' : ''}">${ICON[p]}<span>${t}</span></button>`).join('');
  scrollTo(0, top ? 0 : y); clearInterval(tick);
  if (draft?.start && view.p === 'form') tick = setInterval(() => { const c = $('#clock'); if (c) c.textContent = mmss(elapsed()); }, 200);
}
const go = (p, id) => { view = { p, id }; render(); };
const elapsed = () => ((draft?.base || 0) + (draft?.start ? Date.now() - draft.start : 0)) / 1000;
async function wake(on) { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch { } }
const blank = t => ({ id: uid(), type: t, at: now(), steps: [], flavors: [], sense: {}, rating: 0 });
function start(kind, o, edit) { if (draft?.kind === 'brew' && kind === 'brew' && !confirm('有一筆還沒存的紀錄，要捨棄嗎？')) return go('form'); wake(false); draft = { kind, o: structuredClone(o), edit, base: 0 }; saveDraft(); go('form'); }
function done(p, id) { draft = null; saveDraft(); wake(false); go(p, id); }

const A = {
  newBrew() { if (draft?.kind === 'brew') return go('form'); const l = sorted().find(b => b.type === 'home'), b = blank('home'); if (l) for (const k of ['method', 'grinder', 'filter', 'waterType', 'ppm']) if (l[k]) b[k] = l[k]; start('brew', b); },
  resume: () => go('form'),
  cancel() { const p = draft.kind === 'bean' ? 'beans' : 'log'; if (confirm('不儲存就離開嗎？')) done(p); },
  type(v) { draft.o.type = v; saveDraft(); render(false); },
  drink(v) { draft.o.drink = v; saveDraft(); render(false); },
  method(v) { draft.o.method = v; saveDraft(); const l = $('.chips.scroll').scrollLeft; render(false); $('.chips.scroll').scrollLeft = l; },
  rate(v) { draft.o.rating = draft.o.rating === +v ? 0 : +v; saveDraft(); render(false); },
  flavor(v) { const f = draft.o.flavors, i = f.indexOf(v); i < 0 ? f.push(v) : f.splice(i, 1); saveDraft(); render(false); },
  addFlavor() { const v = prompt('風味名稱')?.trim(); if (v && !draft.o.flavors.includes(v)) A.flavor(v); },
  timer() {
    if (draft.start) { draft.base += Date.now() - draft.start; draft.start = 0; draft.o.tbt = Math.round(draft.base / 1000); wake(false); }
    else { draft.start = Date.now(); wake(true); }
    saveDraft(); render(false);
  },
  step() { draft.o.steps.push({ t: Math.floor(elapsed()), w: '', note: '' }); saveDraft(); render(false); },
  reset() { draft.base = 0; draft.start = 0; wake(false); saveDraft(); render(false); },
  delStep(v) { draft.o.steps.splice(+v, 1); saveDraft(); render(false); },
  saveBrew() {
    const b = draft.o; if (!b.at) return toast('請填時間');
    if (b.type === 'home' ? !b.beanId && !b.method : !b.drink && !b.shop) return toast(b.type === 'home' ? '請選豆子或填沖煮方式' : '請填喝了什麼或店家');
    if (draft.start) b.tbt = Math.round(elapsed());
    if (b.type === 'home' && bean(b.beanId)) b.beanName = bean(b.beanId).name;
    const prev = db.brews, i = prev.findIndex(x => x.id === b.id);
    db.brews = i < 0 ? [...prev, b] : prev.map(x => x.id === b.id ? b : x);
    if (!save()) { db.brews = prev; return; } done('brew', b.id); toast('已儲存');
  },
  editBrew() { start('brew', { ...blank('home'), ...db.brews.find(x => x.id === view.id) }, true); },
  again() { const o = { ...structuredClone(db.brews.find(x => x.id === view.id)), id: uid(), at: now(), rating: 0, notes: '', flavors: [], sense: {}, steps: [] }; for (const k of ['tbt', 'first', 'draw', 'tds', 'yield', 'caffeine']) if (!(k === 'yield' && isEsp(o))) delete o[k]; if (o.type === 'home') delete o.price; start('brew', o); },
  delBrew() { if (!confirm('確定刪除這筆紀錄？無法復原。')) return; db.brews = db.brews.filter(x => x.id !== view.id); save(); go('log'); },
  newBean() { if (draft?.kind === 'brew') return toast('請先存好或取消目前的咖啡紀錄'); start('bean', { id: uid() }); },
  editBean(v) { if (draft?.kind === 'brew') return toast('請先存好或取消目前的咖啡紀錄'); start('bean', bean(v), true); },
  saveBean() { const n = draft.o; n.name = (n.name || '').trim(); if (!n.name) return toast('請填名稱'); const prev = db.beans; db.beans = prev.some(x => x.id === n.id) ? prev.map(x => x.id === n.id ? n : x) : [n, ...prev]; if (!save()) { db.beans = prev; return; } done('beans'); toast('已儲存'); },
  delBean() { if (!confirm('確定刪除這包豆子？沖煮紀錄會保留。')) return; const id = draft.o.id; db.beans = db.beans.filter(x => x.id !== id); save(); done('beans'); },
  export: () => share(`咖啡手帳-${day(new Date())}.json`, JSON.stringify({ app: 'coffeelog', v: 1, ...db }), 'application/json'),
  csv() {
    const K = ['at', 'type', 'beanName', 'method', 'filter', 'grinder', 'grind', 'coarse', 'micron', 'dose', 'water', 'temp', 'waterType', 'ppm', 'bloomW', 'bloomT', 'bar', 'ice', 'tbt', 'first', 'draw', 'yield', 'tds', 'drink', 'shop', 'size', 'hot', 'shopBean', 'extra', 'rating', 'notes'];
    const L = ['時間', '類型', '豆子', '沖煮方式', '濾紙', '磨豆機', '刻度', '粗細', '顆粒度µm', '粉量g', '水量g', '水溫', '用水', 'ppm', '悶蒸水量', '悶蒸秒', '壓力', '冰塊', 'TBT秒', '第一滴秒', '滴濾完成秒', '液重g', 'TDS', '飲品', '店家', '杯量', '冷熱', '店家豆', '加料', '評分', '心得', '粉水比', '萃取率', '風味', '注水', '杯測', '價錢', '咖啡因'];
    const c = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const rows = sorted().map(b => [...K.map(k => k === 'type' ? (b.type === 'home' ? '自己沖' : '外面喝') : k === 'beanName' ? beanName(b) : b[k]), ratioOf(b) && rd(ratioOf(b), 2), eyOf(b) && rd(eyOf(b), 2), (b.flavors || []).join('、'), (b.steps || []).map(s => `${mmss(s.t || 0)} ${s.w || ''}g ${s.note || ''}`.trim()).join('; '), SENSE.filter(([k]) => b.sense?.[k] != null).map(([k, l]) => l + b.sense[k]).join(' '), cost(b) != null ? rd(cost(b)) : '', caf(b)]);
    share(`咖啡手帳-${day(new Date())}.csv`, '﻿' + [L, ...rows].map(r => r.map(c).join(',')).join('\r\n'), 'text/csv');
  },
  import: () => $('#file').click(),
};
async function share(name, text, type) {
  const f = new File([text], name, { type });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
document.addEventListener('click', e => { const t = e.target.closest('[data-a],[data-go]'); if (!t) return; if (t.dataset.go) go(t.dataset.go, t.dataset.id); else A[t.dataset.a](t.dataset.v); });
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (t.id === 'q') { query = t.value; $('#list').innerHTML = listHtml(); return; }
  if (!draft || view.p !== 'form') return; const o = draft.o;
  if (d.k) setP(o, d.k, t.type === 'checkbox' ? t.checked : t.value);
  else if (d.ms) { const g = u => num(t.parentNode.querySelector(`[data-u=${u}]`).value); const m = g('m'), s = g('s'); setP(o, d.ms, m == null && s == null ? null : (m || 0) * 60 + (s || 0)); }
  else if (d.s) { o.sense[d.s] = +t.value; $('#s-' + d.s).textContent = t.value; }
  else if (t.id === 'ratio') { const r = num(t.value), w = num(o.dose), k = isEsp(o) ? 'yield' : 'water'; if (r && w) { o[k] = String(rd(r * w)); $(`[data-k=${k}]`).value = o[k]; } }
  else return;
  if (draft.kind === 'brew' && o.type === 'home') {
    $('#calc').textContent = computed(o);
    if (['dose', 'water', 'yield', 'method'].includes(d.k)) $('#ratio').value = ratioOf(o) ? rd(ratioOf(o), 2) : '';
  }
  if (draft.kind === 'brew') { const c = cafEst(o), p = cost({ ...o, price: '' }); $('[data-k=caffeine]').placeholder = c ? '估 ' + c : ''; $('[data-k=price]').placeholder = p != null ? '約 ' + rd(p) : ''; }
  saveDraft();
});
document.addEventListener('change', async e => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  try {
    const j = JSON.parse(await e.target.files[0].text());
    if (j.app !== 'coffeelog' || !Array.isArray(j.brews) || !Array.isArray(j.beans) || j.brews.some(b => !b || typeof b.id !== 'string' || typeof b.at !== 'string') || j.beans.some(b => !b || typeof b.id !== 'string')) throw 0;
    if (!confirm(`匯入 ${j.brews.length} 筆紀錄、${j.beans.length} 包豆子？同一筆會以備份為準，其他紀錄保留。`)) return;
    j.brews.forEach(b => { b.rating = Math.min(5, Math.max(0, Math.round(num(b.rating) || 0))); b.steps = Array.isArray(b.steps) ? b.steps : []; b.flavors = Array.isArray(b.flavors) ? b.flavors : []; b.sense = Object.fromEntries(Object.entries(b.sense || {}).filter(x => typeof x[1] === 'number')); });
    const merge = (a, b) => [...new Map([...a, ...b].map(x => [x.id, x])).values()], prev = db;
    db = { brews: merge(db.brews, j.brews), beans: merge(db.beans, j.beans) }; if (!save()) { db = prev; return; } render(); toast('匯入完成');
  } catch { toast('這不是咖啡手帳的備份檔'); }
  e.target.value = '';
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && draft?.start) wake(true); });
navigator.storage?.persist?.().catch(() => { });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
if (draft?.start) view = { p: 'form' };
render();
