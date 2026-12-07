'use strict';
const KEY = 'coffeelog.data', DKEY = 'coffeelog.draft';
const MTKEY = 'coffeelog.methods', myMethods = () => { const l = read(MTKEY, []); return Array.isArray(l) ? l.filter(x => typeof x === 'string').slice(0, 30) : []; };
const METHODS = ['Orea', 'SworksDesign'];
const DRINKS = ['美式', '拿鐵', '卡布奇諾', '濃縮', '澳白', '摩卡', '手沖', '冰滴', '冷萃', '低因'];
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
const save = () => { const ok = put(KEY, db); if (ok) globalThis.onSave?.(); return ok; };
const saveDraft = () => draft ? put(DKEY, draft) : localStorage.removeItem(DKEY);
// undo：選錯時可以按「復原」退回剛剛的動作，提示會多留幾秒
function toast(m, undo) {
  const t = $('#toast'); t.textContent = m; t.classList.toggle('undo', !!undo);
  if (undo) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '復原'; b.onclick = () => { t.classList.remove('show', 'undo'); clearTimeout(toast.t); undo(); }; t.append(b); }
  t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show', 'undo'), undo ? 6000 : 2400);
}
// 把剛加進來的豆子拿掉（給「復原」用）
const UNDO = { // 可以刪除並復原的清單：db 欄位、怎麼認、刪掉後的提示
  bean: ['beans', x => x.id, x => `已刪除 ${x.name}`], brew: ['brews', x => x.id, () => '已刪除這筆紀錄'], cup: ['cups', x => x.id, x => `已刪除 ${x.title}`],
  shop: ['shops', x => x, x => `已移除 ${shopInfo(x)[1]}`], sub: ['subs', x => x.id, x => `已刪除 ${x.name}`]
};
const drop = (kind, id) => { // 刪一筆，6 秒內可復原
  const [k, key, msg] = UNDO[kind], prev = db[k] || [], n = prev.find(x => key(x) === id); if (n == null) return false; db[k] = prev.filter(x => x !== n);
  if (!save()) { db[k] = prev; return false; } render(false);
  toast(msg(n), () => { const cur = db[k] || []; if (cur.some(x => key(x) === id)) return; const l = [...cur]; l.splice(Math.min(prev.indexOf(n), l.length), 0, n); db[k] = l; if (!save()) { db[k] = cur; return; } render(false); toast('已復原'); });
  return true;
};
const unAdd = (ids, after) => () => { const prev = db.beans; db.beans = prev.filter(n => !ids.includes(n.id)); if (!save()) { db.beans = prev; return; } after?.(); toast('已復原'); };
const bean = id => db.beans.find(b => b.id === id);
const beanName = b => bean(b.beanId)?.name || b.beanName || '';
const title = b => b.type === 'shop' ? (b.drink || '咖啡') : (beanName(b) || b.method || '咖啡');
const sorted = () => [...db.brews].sort((a, b) => b.at.localeCompare(a.at));
const isEsp = b => /義式|濃縮|espresso/i.test(b.method || '');
const ratioOf = b => { const d = num(b.dose), w = num(isEsp(b) ? b.yield : b.water); return d && w ? w / d : null; };
const eyOf = b => { const d = num(b.dose), y = num(b.yield), t = num(b.tds); return d && y && t ? t * y / d : null; };
function cost(b) { const p = num(b.price); if (p != null) return p; if (b.type === 'shop') return null; const n = bean(b.beanId), w = num(n?.weight), q = num(n?.price), d = num(b.dose); return w && q != null && d ? q / w * d : null; }
const left = n => num(n.weight) == null ? null : num(n.weight) - db.brews.filter(b => b.type === 'home' && b.beanId === n.id).reduce((s, b) => s + (num(b.dose) || 0), 0);
const age = d => Math.round((new Date(day(new Date())) - new Date(d)) / 864e5);
const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
const past = k => [...new Set(sorted().map(b => b[k]).filter(Boolean))];

/* ---------- 插圖 ---------- */
const FC = { '花香': '#d9a3e6', '柑橘': '#ff9d2e', '莓果': '#e0315f', '核果': '#ff8f73', '熱帶水果': '#ffc931', '紅茶': '#c4532a', '蜂蜜': '#f2b134', '焦糖': '#d27a2c', '巧克力': '#6b3a2a', '堅果': '#b98a5a', '香料': '#b5402c', '酒香': '#8f2560', '煙燻': '#5d6270', '草本': '#6fae6a' };
const RC = { '極淺焙': ['#f3b75e', '#d9793a', '#8a4a2a'], '淺焙': ['#f0a04b', '#c9622f', '#743822'], '中淺焙': ['#e08a45', '#a94f2a', '#5c2c1c'], '中焙': ['#c8743b', '#8a4126', '#452016'], '中深焙': ['#a85a32', '#69301f', '#331712'], '深焙': ['#8a4730', '#4b2218', '#20100d'] };
const DC = [[/拿鐵|卡布|澳白|奶/, ['#f7dcb5', '#d8a06a', '#9a5f38']], [/摩卡/, ['#c98a63', '#6b3a2a', '#e8c4a0']], [/冷萃|冰滴/, ['#3f6f8c', '#7a3f2a', '#1d2430']], [/濃縮/, ['#d9812f', '#5a2a18', '#1f0f0b']], [/美式|黑/, ['#a3582f', '#4a2216', '#c9853f']]];
const hash = t => { let h = 2166136261; for (const c of String(t)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const fc = f => FC[f] || `hsl(${hash(f) % 360} 60% 58%)`;
function colors(b) {
  const base = b.type === 'shop' ? DC.find(([x]) => x.test(b.drink || ''))?.[1] || RC['中焙'] : RC[bean(b.beanId)?.roast] || RC['中淺焙'];
  return [...(b.flavors || []).slice(0, 4).map(fc), ...base].slice(0, 5);
}
// 官網英文風味 → 配色分類
const FMAP = [['花香', /flor|jasmin|rose|lilac|hibisc|blossom|honeysuckle|lavender|violet/i], ['柑橘', /lemon|lime|orange|citr|tanger|clement|bergamot|grapefruit|mandarin|yuzu/i], ['莓果', /berr|currant|cherry|pomegran|grape\b/i], ['核果', /peach|nectar|apricot|plum|stone ?fruit/i], ['熱帶水果', /tropic|mango|pineapple|lychee|passion|papaya|guava|kiwi|melon/i], ['紅茶', /\btea|silver needle|earl/i], ['蜂蜜', /honey\b/i], ['焦糖', /caramel|panela|sugar|toffee|molasses|syrup/i], ['巧克力', /choc|cacao|cocoa/i], ['堅果', /nut\b|nuts|almond|pecan|hazel/i], ['香料', /spice|cinnamon|clove|cardamom|ginger/i], ['酒香', /wine|\brum\b|brandy/i], ['草本', /herb|mint|basil|lemongrass/i]];
const noteColor = x => fc(Object.keys(FC).find(k => x.includes(k)) || FMAP.find(([, e]) => e.test(x))?.[0] || x);
const beanColors = n => [...Object.keys(FC).filter(k => (n.flavor || '').includes(k) || FMAP.some(([f, e]) => f === k && e.test(n.flavor || ''))).slice(0, 3).map(fc), ...(RC[n.roast] || RC['中淺焙'])].slice(0, 5);
// 一支豆子一個顏色：自己的豆子照建檔順序輪流，其他用名字挑；每色配好對比的文字色
const LABS = {
  gear: [['#2b3d4f', '#f1efe9'], ['#8c4a32', '#f1efe9'], ['#545d44', '#f1efe9'], ['#c3bdae', '#15181a'], ['#5d2b35', '#f1efe9'], ['#9aa7ab', '#15181a'], ['#b08a45', '#15181a'], ['#3b4043', '#f1efe9']],
  pine: [['#3f5a48', '#f1efe9'], ['#8a5a34', '#f1efe9'], ['#6d7148', '#f1efe9'], ['#c9c3a6', '#151b17'], ['#5a3a30', '#f1efe9'], ['#93a794', '#151b17'], ['#b8913f', '#151b17'], ['#2d4a4c', '#f1efe9']],
  night: [['#22466b', '#f0f4f6'], ['#3f6f86', '#f0f4f6'], ['#54507e', '#f0f4f6'], ['#b9c7cf', '#0e1620'], ['#6a3b52', '#f0f4f6'], ['#84a9b5', '#0e1620'], ['#c2a878', '#0e1620'], ['#35414f', '#f0f4f6']],
  block: [['#1747d1', '#fff'], ['#ffd400', '#111'], ['#d9261f', '#fff'], ['#0d7a46', '#fff'], ['#f5b9d2', '#111'], ['#ff7a1a', '#111'], ['#9fd3ea', '#111'], ['#b9a5f0', '#111']],
  machine: [['#b9c4ae', '#1c1d1a'], ['#f2703f', '#1c1d1a'], ['#1c1d1a', '#d7d8d3'], ['#a9aaa4', '#1c1d1a'], ['#e7b93c', '#1c1d1a'], ['#8fa1a7', '#1c1d1a'], ['#f3f3ef', '#1c1d1a'], ['#93a384', '#1c1d1a']],
  print: [['#2f62c4', '#fff'], ['#b3244f', '#fff'], ['#0d7a5c', '#fff'], ['#d9a45a', '#12303a'], ['#e8937b', '#12303a'], ['#6b3524', '#fff'], ['#5b5fa8', '#fff'], ['#12303a', '#fff']],
  quiet: ['#f2f2f4', '#eaf1ec', '#f4eeea', '#ebeef4', '#f4f1e6', '#f1ebf2', '#e8f0f2', '#efefec'].map(c => [c, '#000']),
  y2k: ['#5fb4ff', '#ffd83d', '#ff8a9a', '#9be564', '#ff9ad5', '#ffab4a', '#56dfe8', '#c3a6ff'].map(c => [c, '#10143a']),
  mag: [['#a8481f', '#fff'], ['#b0345f', '#fff'], ['#5a3a8c', '#fff'], ['#2b7178', '#fff'], ['#7a3520', '#fff'], ['#4a7043', '#fff'], ['#8f2560', '#fff'], ['#4a2c22', '#fff']],
  blue: [['#174f95', '#eaf2fb'], ['#0b3163', '#eaf2fb'], ['#2661a8', '#fff'], ['#dfe9f5', '#0f3a73'], ['#12456f', '#eaf2fb'], ['#9fc1e6', '#0b2c57'], ['#0a2850', '#eaf2fb'], ['#1d5b86', '#eaf2fb']],
  dark: [['#3a0b0b', '#ffa995'], ['#5a1010', '#ffc2b3'], ['#240606', '#ff9c86'], ['#7a1612', '#ffd9cf'], ['#481a12', '#ffb8a5'], ['#8c2a1a', '#ffe0d6'], ['#2f0d14', '#ffa995'], ['#631c10', '#ffc9ba']],
  term: [['#07170b', '#7dff9b'], ['#1c1503', '#ffc44d'], ['#0d2513', '#8dffa8'], ['#061a1c', '#6cf0ff'], ['#10200a', '#b8ff6c'], ['#231006', '#ff9d5c'], ['#0a0f1f', '#8fb0ff'], ['#1c0a18', '#ff8fd8']],
  news: [['#141414', '#f4f4f0'], ['#f1f1ec', '#141414'], ['#c9c9c2', '#141414'], ['#8c1c13', '#fff'], ['#3a3a38', '#f4f4f0'], ['#fafaf6', '#141414'], ['#adada6', '#141414'], ['#565652', '#fff']],
  riso: [['#ff6b7f', '#1d2340'], ['#0071b5', '#fff'], ['#ffe800', '#1d2340'], ['#3cc98a', '#1d2340'], ['#ff8a57', '#1d2340'], ['#6d52a0', '#fff'], ['#6fd0ea', '#1d2340'], ['#ffb3c7', '#1d2340']],
  glaze: [['#1f4e9e', '#fff'], ['#e3ebf5', '#12306b'], ['#2c63b5', '#fff'], ['#c9d9ee', '#12306b'], ['#12306b', '#fff'], ['#9dbbe2', '#0a1f47'], ['#fbfdff', '#12306b'], ['#345a94', '#fff']],
  rain: [['#1b2440', '#e6e9f5'], ['#3a1136', '#ffd0ea'], ['#0c3a44', '#c9fbff'], ['#2a1f52', '#e2d8ff'], ['#141a24', '#e6e9f5'], ['#4a1530', '#ffd3de'], ['#12324f', '#d6ecff'], ['#22242c', '#e6e9f5']],
  desert: [['#a4482a', '#fff3e2'], ['#d9a15c', '#2a1712'], ['#6b2c20', '#f4dfc8'], ['#e8c9a0', '#2a1712'], ['#4a5a50', '#f4ead8'], ['#c4713f', '#1f0f0a'], ['#8a3a4a', '#fbe3d8'], ['#3d4f5e', '#f4ead8']],
  lab: [['#ffffff', '#0b0b0b'], ['#00c264', '#04210f'], ['#e9ecec', '#0b0b0b'], ['#0b0b0b', '#fafafa'], ['#d6f5e3', '#04210f'], ['#f2f24b', '#0b0b0b'], ['#c9d0d2', '#0b0b0b'], ['#b8e3ff', '#0b0b0b']],
};
/* 主題：id、名稱、說明、標籤配色、底色、文字色、重點色、外殼（shell＝機能、flat＝素面、y2k）、字體 */
const THEMES = [['auto', '自動', '跟著手機切換石墨和雪線'],
  ['graphite', '石墨', '霧面黑、布紋', 'gear', '#131516', '#ece9e2', '#e8622c', 'shell'], ['snow', '雪線', '冷灰白、布紋', 'gear', '#e4e5e2', '#16191b', '#c8430f', 'shell'], ['pine', '松林', '深綠、黃銅', 'pine', '#151b17', '#e9e8dc', '#d9a93f', 'shell'], ['night', '夜航', '深藍、冰藍', 'night', '#0e1620', '#e4eaee', '#62bcd1', 'shell'],
  ['block', '色塊', '大字、鮮豔標籤', 'block', '#ffffff', '#111111', '#d9261f', 'flat'], ['machine', '機台', '整個 app 都是沖煮台', 'machine', '#d7d8d3', '#1c1d1a', '#f04e16', 'flat'], ['print', '杯印', '淺藍灰、圓形', 'print', '#e9eef0', '#12303a', '#b3244f', 'flat'], ['quiet', '安靜', '只有文字和細線', 'quiet', '#ffffff', '#000000', '#1f7a4d', 'flat'], ['y2k', 'Y2K', '果凍、鍍鉻、CD', 'y2k', '#dbe8fb', '#141a4d', '#f04e16', 'y2k', 'Chiron+GoRound+TC:wght@400..900&family=Michroma'], ['mag', '雜誌', '最早的漸層和明體', 'mag', '#fbf8f5', '#1b1411', '#b04a20', 'flat', 'Noto+Serif+TC:wght@400;600'],
  ['blue', '藍圖', '工程圖紙', 'blue', '#0f3f7d', '#eaf2fb', '#ffd75e', 'shell'], ['dark', '暗房', '只開一盞紅燈', 'dark', '#140303', '#ff9c86', '#ff4a2e', 'shell'], ['term', '終端機', '黑底綠字', 'term', '#050a06', '#7dff9b', '#ffc44d', 'shell'], ['news', '報紙', '黑白、鉛字', 'news', '#e3e3de', '#141414', '#9a1c12', 'shell', 'Noto+Serif+TC:wght@400;600;900'], ['riso', '孔版', '疊色、網點', 'riso', '#f2f3ef', '#1d2340', '#ff4c65', 'flat'], ['glaze', '青花', '白瓷、鈷藍', 'glaze', '#f3f6fa', '#12306b', '#1f4e9e', 'shell', 'Noto+Serif+TC:wght@400;600;900'], ['rain', '雨夜', '濕路面、霓虹', 'rain', '#0b0d14', '#e6e9f5', '#ff3d81', 'shell'], ['desert', '沙漠', '赤土、正午影子', 'desert', '#2a1712', '#f4dfc8', '#f2a33a', 'shell'], ['lab', '實驗室', '純白、標籤紙、亮綠', 'lab', '#fafafa', '#0b0b0b', '#00a651', 'shell']];
const GROUPS = [['機能', ['graphite', 'snow', 'pine', 'night']], ['試過的', ['block', 'machine', 'print', 'quiet', 'y2k', 'mag']], ['新的', ['blue', 'dark', 'term', 'news', 'riso', 'glaze', 'rain', 'desert', 'lab']]];
const TKEY = 'coffeelog.theme'; let theme = read(TKEY, 'graphite'), LAB = LABS.gear;
const sysDark = matchMedia('(prefers-color-scheme:dark)'), themeNow = () => { const t = theme === 'auto' ? (sysDark.matches ? 'graphite' : 'snow') : theme; return THEMES.find(x => x[0] === t && x[3]) || THEMES[1]; };
function applyTheme() {
  const t = themeNow(), y = t[0] === 'y2k'; LAB = LABS[t[3]]; document.documentElement.dataset.theme = t[0]; $('#shell').disabled = t[7] !== 'shell'; $('#y2k').disabled = !y;
  if (t[8] && !document.getElementById('f-' + t[0])) { const l = document.createElement('link'); l.id = 'f-' + t[0]; l.rel = 'stylesheet'; l.crossOrigin = 'anonymous'; l.referrerPolicy = 'no-referrer'; l.href = `https://fonts.googleapis.com/css2?family=${t[8]}&display=swap`; document.head.append(l); }
  $('meta[name=theme-color]').content = sysDark.matches && y ? '#0a0d2b' : sysDark.matches && t[0] === 'block' ? '#000000' : t[4];
}
applyTheme(); sysDark.addEventListener('change', () => { applyTheme(); render(false); });
// 等高線：同一杯永遠是同一座山。TOPOV 是線條樣式：a 原本、b 細網格、c 曲線、d 柔和、e 疏朗
let TOPOV = /^[abcde]$/.test(read('coffeelog.topo', '')) ? read('coffeelog.topo', '') : 'd';
const f1 = v => +v.toFixed(1);
// Catmull-Rom 轉成三次貝茲：穿過每個點，轉角變圓
const crPath = (P, closed) => { const n = P.length; if (n < 3) return 'M' + P.map(p => p.map(f1).join(' ')).join('L'); const at = i => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]; let d = 'M' + P[0].map(f1).join(' '); for (let i = 0; i < (closed ? n : n - 1); i++) { const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2); d += 'C' + [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]].map(f1).join(' '); } return d + (closed ? 'Z' : ''); };
const topos = {};
function topo(seed, k) {
  const key = seed + k; if (topos[key]) return topos[key];
  let h = hash(seed); const rnd = () => (h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 >>> 0, (h >>> 8) % 1000 / 1000);
  const hs = [2, 3, 5].map(n => [n, (.1 + rnd() * .16) / Math.sqrt(n - 1), rnd() * 6.28]), dx = (rnd() - .5) * 7, dy = (rnd() - .5) * 7; let d = '';
  const v = TOPOV, N = v === 'a' ? 48 : 72, soft = { d: .7, e: .55 }[v] || 1, L = { d: 10, e: 8 }[v] || 13, gap = { d: 13.5, e: 17 }[v] || 10.5;
  for (let i = 1; i <= L; i++) { const r = i * gap, P = []; for (let j = 0; j < N; j++) { const t = j / N * 6.283, w = r * (1 + soft * hs.reduce((a, [n, m, p]) => a + m * Math.sin(n * t + p + i * .09), 0)); P.push([200 + dx * i + Math.cos(t) * w, 200 + dy * i + Math.sin(t) * w]); } d += v === 'a' ? 'M' + P.map(p => p.map(Math.round).join(' ')).join('L') + 'Z' : crPath(P, true); }
  return topos[key] = `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><path d="${d}" fill="none" stroke="${k}" stroke-opacity="${'de'.includes(v) ? .24 : .3}" stroke-linejoin="round" stroke-linecap="round"/></svg>`)}')`;
}
// 標籤用的長條等高線：每杯地形不同，但上下緣的線位置都一樣，怎麼疊都接得起來
const strips = {};
function strip(seed, k) {
  const key = seed + k; if (strips[key]) return strips[key];
  let h = hash('s' + seed); const rnd = () => (h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 >>> 0, (h >>> 8) % 1000 / 1000);
  const v = TOPOV, W = 400, H = 100, NX = { a: 80, b: 160, c: 120, d: 120, e: 120 }[v], NY = NX / 4, wide = { d: 1.5, e: 1.9 }[v] || 1, sm = t => t * t * (3 - 2 * t), hills = [...Array(3 + Math.floor(rnd() * 2))].map((_, i) => [.46 + rnd() * .5, .2 + rnd() * .6, (.07 + rnd() * .11) * wide, (.22 + rnd() * .2) * wide, (i === 1 ? -1 : 1) * (.2 + rnd() * .34)]), tilt = (rnd() - .5) * .34;
  const f = (x, y) => { const b = sm(Math.max(0, Math.min(1, (x - .34) / .72))) * .9, e = Math.sin(Math.PI * y) ** 2, r = sm(Math.max(0, Math.min(1, (x - .3) / .25))); return b + e * r * (tilt * Math.sin(y * 6.283) + hills.reduce((a, [cx, cy, sx, sy, m]) => a + m * Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2), 0)); };
  const g = [...Array(NY + 1)].map((_, j) => [...Array(NX + 1)].map((_, i) => f(i / NX, j / NY))), next = new Map(), put = (a, b) => { (next.get(a) || next.set(a, []).get(a)).push(b); }; let d = '';
  for (let lv = .06; lv < 1.5; lv += { d: .1, e: .14 }[v] || .075) {
    next.clear();
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const c = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]], q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], p = [];
      for (let n = 0; n < 4; n++) { const a = c[n], b = c[(n + 1) % 4]; if ((a > lv) === (b > lv)) continue; const t = (lv - a) / (b - a), [x0, y0] = q[n], [x1, y1] = q[(n + 1) % 4]; p.push(((x0 + (x1 - x0) * t) * W / NX).toFixed(1) + ' ' + ((y0 + (y1 - y0) * t) * H / NY).toFixed(1)); }
      for (let n = 0; n + 1 < p.length; n += 2) if (p[n] !== p[n + 1]) { put(p[n], p[n + 1]); put(p[n + 1], p[n]); }
    }
    const walk = s => {
      const P = [s]; let a = s; for (;;) { const b = next.get(a)?.pop(); if (!b) break; const m = next.get(b), z = m.indexOf(a); if (z >= 0) m.splice(z, 1); P.push(b); a = b; }
      const mid = (p, q) => { const [x, y] = p.split(' '), [u, v] = q.split(' '); return ((+x + +u) / 2).toFixed(1) + ' ' + ((+y + +v) / 2).toFixed(1); }, n = P.length - 1;
      if ('cde'.includes(v)) { const Q = P.map(p => p.split(' ').map(Number)), ring = n > 2 && P[0] === P[n]; if (ring && n < 8) return; d += crPath(ring ? Q.slice(0, n) : Q, ring); return; }
      if (n > 2 && P[0] === P[n]) { d += 'M' + mid(P[0], P[1]); for (let i = 1; i <= n; i++) d += 'Q' + P[i] + ' ' + mid(P[i], P[i % n + 1]); } // 山頂：繞一圈
      else { d += 'M' + P[0]; for (let i = 1; i < n; i++) d += 'Q' + P[i] + ' ' + mid(P[i], P[i + 1]); d += 'L' + P[n]; }
    };
    for (const [s, l] of next) if (l.length === 1) walk(s);
    for (const [s, l] of next) while (l.length) walk(s);
  }
  return strips[key] = `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="${k}" stroke-opacity="${'de'.includes(v) ? .24 : .3}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`)}')`;
}
function art(cs, seed, id = seed) {
  const i = cs.length ? -1 : db.beans.findIndex(n => n.name === seed);
  const [l, k] = cs.length === 1 ? LAB[cs[0]] : LAB[(i >= 0 ? db.beans.length - 1 - i : DRINKS.includes(seed) ? 5 + hash(seed) % 3 : hash(seed)) % LAB.length];
  return `background:${l};color:${k};--l:${l};--k:${k};--t:${topo(id || seed, k)}`;
}
const skin = b => art([], title(b), b.id);
const skinS = b => { const s = skin(b); return themeNow()[7] !== 'shell' ? s : s + `;--s:${strip(b.id, s.match(/;color:(.+?);/)[1])}`; };
const cover = b => `<i class="cover" style="${skin(b)}"></i>`;
function pourChart(b) {
  const a = (b.steps || []).filter(s => num(s.w) != null).map(s => [num(s.t) || 0, num(s.w)]).sort((x, y) => x[0] - y[0]); if (a.length < 2) return '';
  const X = Math.max(num(b.tbt) || 0, a.at(-1)[0], 1), Y = Math.max(...a.map(x => x[1]), 1), pts = (a[0][0] > 0 ? [[0, 0], ...a] : a).concat(X > a.at(-1)[0] ? [[X, a.at(-1)[1]]] : []);
  const q = pts.map(([x, y]) => [10 + x / X * 300, 112 - y / Y * 96]), d = q.map(p => p.map(n => rd(n)).join(' ')).join('L');
  return `<svg class="chart" viewBox="0 0 320 136" role="img" aria-label="注水曲線，共 ${Y} 克"><path d="M${rd(q[0][0])} 112L${d}L${rd(q.at(-1)[0])} 112Z" fill="var(--soft)"/><path class="draw" pathLength="1" d="M${d}" fill="none" stroke="var(--acc)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${a.map(([x, y]) => `<circle cx="${10 + x / X * 300}" cy="${112 - y / Y * 96}" r="4.5" fill="var(--card)" stroke="var(--acc)" stroke-width="3"/>`).join('')}<path d="M10 112h300" stroke="var(--line)"/><g fill="var(--mute)" font-size="12"><text x="10" y="131">0:00</text><text x="310" y="131" text-anchor="end">${mmss(X)}</text><text x="10" y="13">${Y} g</text></g></svg>`;
}
function radar(b) {
  const a = SENSE.filter(([k]) => b.sense?.[k] != null); if (a.length < 3) return '';
  const pt = (i, r) => { const t = i / a.length * 2 * Math.PI - Math.PI / 2; return [rd(140 + Math.cos(t) * r), rd(112 + Math.sin(t) * r)]; }, poly = f => a.map((x, i) => pt(i, f(x)).join(',')).join(' ');
  return `<svg class="chart" style="max-width:320px" viewBox="0 0 280 226" aria-hidden="true">${[27, 54, 80].map(n => `<polygon points="${poly(() => n)}" fill="none" stroke="var(--line)"/>`).join('')}<polygon class="bloom" points="${poly(([k]) => b.sense[k] * 8)}" fill="var(--acc)" fill-opacity=".22" stroke="var(--acc)" stroke-width="2.5" stroke-linejoin="round"/>${a.map(([, l], i) => { const [x, y] = pt(i, 97); return `<text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12" fill="var(--ink)">${l}</text>`; }).join('')}</svg>`;
}
const BN = '<ellipse cx="12" cy="12" rx="6.500" ry="9.500" transform="rotate(32 12 12)"/><path d="M16.500 4.500C12.500 8.500 14.500 14 7.500 19.500" class="cut"/>';
const beanIcon = on => `<svg class="bn ${on ? 'on' : ''}" viewBox="0 0 24 24" aria-hidden="true">${BN}</svg>`;
const rate = n => `<span class="beans" role="img" aria-label="${n} 分，滿分 5">${[1, 2, 3, 4, 5].map(i => beanIcon(i <= n)).join('')}</span>`;
const ico = d => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = { log: ico('<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5ZM16 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v2M12 3v2"/>'), beans: ico('<ellipse cx="12" cy="12" rx="6" ry="9" transform="rotate(35 12 12)"/><path d="M16.5 5C13 9 14 14 7.500 19"/>'), '+': ico('<path d="M12 5v14M5 12h14"/>'), stats: ico('<path d="M5 20v-6M12 20V5M19 20v-9"/>'), friends: ico('<circle cx="9" cy="8.500" r="3.500"/><path d="M3 19.500c.5-3.500 3-5.500 6-5.500s5.500 2 6 5.500M15.500 5.300a3.500 3.500 0 0 1 0 6.400M17.500 14.500c2 .8 3.200 2.500 3.500 5"/>') };
const dots = f => f?.length ? `<div class="tags">${f.map(x => `<span><i style="background:${fc(x)}"></i>${esc(x)}</span>`).join('')}</div>` : '';

/* ---------- 表單元件 ---------- */
const getP = (o, k) => k.split('.').reduce((x, y) => x?.[y], o);
function setP(o, k, v) { const a = k.split('.'), l = a.pop(); a.reduce((x, y) => x[y] ??= {}, o)[l] = v; }
const fld = (o, k, l, x = '', c = '') => `<label class="f ${c}"><span>${l}</span><input data-k="${k}" value="${esc(getP(o, k))}" autocomplete="off" ${/placeholder/.test(x) ? '' : 'placeholder="—"'} ${x}></label>`;
const nf = (o, k, l, x = '', c = '') => fld(o, k, l, 'inputmode="decimal" ' + x, c);
const lf = (o, k, l, opts, c = '') => fld(o, k, l, `list="l-${k}"`, c) + `<datalist id="l-${k}">${opts.map(v => `<option value="${esc(v)}">`).join('')}</datalist>`;
const sel = (o, k, l, opts, c = '') => `<label class="f ${c}"><span>${l}</span><select data-k="${k}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${(getP(o, k) ?? '') === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const area = (o, k, l, ph = '') => `<label class="f full"><span>${l}</span><textarea data-k="${k}" placeholder="${ph}">${esc(getP(o, k))}</textarea></label>`;
function ms(o, k, l) { const v = getP(o, k), has = v != null && v !== ''; const i = (u, n) => `<input inputmode="numeric" data-ms="${k}" data-u="${u}" aria-label="${l} ${u === 'm' ? '分' : '秒'}" value="${has ? n : ''}">`; return `<div class="ms num">${i('m', Math.floor(v / 60))}:${i('s', p2(Math.floor(v % 60)))}</div>`; }
const msf = (o, k, l, c = '') => `<div class="${c}"><span class="lab">${l}</span>${ms(o, k, l)}</div>`;
const strs = v => [...new Set(v)].map(x => [x, x]);

/* ---------- 頁面 ---------- */
function computed(b) { const r = ratioOf(b), e = eyOf(b); return [r && `粉水比 1:${rd(r, 2)}`, e && `萃取率 ${rd(e, 2)}%`].filter(Boolean).join('　') || '填入粉量與水量後會自動算出粉水比'; }
function brewForm() {
  const b = draft.o, home = b.type === 'home';
  const opts = [['', '未選擇'], ...db.beans.filter(x => !x.done || x.id === b.beanId).map(x => [x.id, x.name])];
  if (b.beanId && !bean(b.beanId)) opts.push([b.beanId, b.beanName || '已刪除的豆子']);
  return `<div class="row between bar"><button class="link" data-a="cancel">取消</button><button class="pri" data-a="saveBrew">儲存</button></div><h1>${draft.edit ? '編輯紀錄' : '記一杯'}</h1>
  <div class="seg"><button data-a="type" data-v="home" class="${home ? 'on' : ''}">自己沖</button><button data-a="type" data-v="shop" class="${home ? '' : 'on'}">外面喝</button></div>
  ${home ? `<div class="card grid"><h2 class="full" style="margin:0">豆子與器具</h2>
  ${sel(b, 'beanId', '豆子', opts, 'full')}<div class="chips scroll full">${[...new Set([...METHODS, ...myMethods()])].map(x => `<button data-a="method" data-v="${esc(x)}" class="${b.method === x ? 'on' : ''}">${esc(x)}</button>`).join('')}<button type="button" data-a="addMethod">＋ 自己加</button></div>${myMethods().includes(b.method) ? `<button type="button" class="link full" data-a="rmMethod">從清單移除「${esc(b.method)}」</button>` : ''}${lf(b, 'method', '沖煮方式', [...new Set([...METHODS, ...myMethods()])])}${lf(b, 'filter', '濾紙／濾網', past('filter'))}
  ${lf(b, 'grinder', '磨豆機', past('grinder'))}${fld(b, 'grind', '研磨刻度')}${sel(b, 'coarse', '粗細', [['', '未選擇'], ...strs(['極細', '細', '中細', '中', '中粗', '粗', '極粗'])])}${nf(b, 'micron', '顆粒度 µm')}</div>
  <div class="card grid"><h2 class="full" style="margin:0">配方</h2>${nf(b, 'dose', '粉量 g')}${nf(b, 'water', '注水量 g')}
  <label class="f"><span>粉水比 1 :</span><input id="ratio" inputmode="decimal" value="${ratioOf(b) ? rd(ratioOf(b), 2) : ''}"></label>${nf(b, 'temp', '水溫 °C')}
  ${lf(b, 'waterType', '用水', past('waterType'))}${nf(b, 'ppm', '水質 ppm')}${nf(b, 'bloomW', '悶蒸水量 g')}${msf(b, 'bloomT', '悶蒸時間')}${nf(b, 'bar', '壓力 bar')}${nf(b, 'ice', '冰塊 g')}</div>
  <div class="card dark"><h2>計時與注水</h2><div class="timer num ${draft.start ? 'run' : ''}" id="clock">${mmss(elapsed())}</div><div class="row" style="margin-bottom:12px"><button class="pri" style="flex:1" data-a="timer">${draft.start ? '停止' : elapsed() ? '繼續' : '開始'}</button><button style="flex:1" data-a="step">記錄注水</button><button data-a="reset">歸零</button></div>
  ${b.steps.map((s, i) => `<div class="step">${ms(s.t == null ? {} : b, `steps.${i}.t`, '注水時間')}<input inputmode="decimal" placeholder="累計 g" aria-label="累計水量" data-k="steps.${i}.w" value="${esc(s.w)}"><button data-a="delStep" data-v="${i}" aria-label="刪除這段">✕</button><input class="note" placeholder="備註，例如繞圈、中心注水" data-k="steps.${i}.note" value="${esc(s.note)}"></div>`).join('')}
  <div class="grid">${msf(b, 'tbt', 'TBT 總沖煮時間', 'full')}${msf(b, 'first', '第一滴時間')}${msf(b, 'draw', '滴濾完成時間')}</div></div>
  <div class="card grid"><h2 class="full" style="margin:0">萃取結果</h2>${nf(b, 'yield', '咖啡液重 g')}${nf(b, 'tds', 'TDS %')}<div class="full num" id="calc">${computed(b)}</div></div>`
  : `<div class="card grid">${lf(b, 'drink', '喝了什麼', [...new Set([...past('drink'), ...DRINKS])], 'full')}<div class="chips full">${DRINKS.map(x => `<button data-a="drink" data-v="${x}" class="${b.drink === x ? 'on' : ''}">${x}</button>`).join('')}</div>${lf(b, 'shop', '店家', past('shop'), 'full')}${fld(b, 'size', '杯量')}${sel(b, 'hot', '冷熱', [['', '未選擇'], ...strs(['熱', '冰', '去冰', '溫'])])}${fld(b, 'shopBean', '豆子／產地', '', 'full')}${fld(b, 'extra', '甜度、奶、加料', '', 'full')}</div>`}
  <div class="card"><h2>評分與心得</h2><div class="stars">${[1, 2, 3, 4, 5].map(i => `<button data-a="rate" data-v="${i}" aria-label="${i} 分">${beanIcon(b.rating >= i)}</button>`).join('')}</div>
  <div class="lab" style="margin-top:8px">風味</div><div class="chips" style="margin-bottom:12px">${[...new Set([...FLAVORS, ...b.flavors])].map(x => `<button data-a="flavor" data-v="${esc(x)}" class="${b.flavors.includes(x) ? 'on' : ''}" style="--fc:${fc(x)}"><i></i>${esc(x)}</button>`).join('')}<button data-a="addFlavor">＋ 自訂</button></div>
  <details ${Object.keys(b.sense).length ? 'open' : ''}><summary style="min-height:36px">杯測評分（0–10）</summary>${SENSE.map(([k, l]) => `<label class="f"><span>${l} <b class="num" id="s-${k}">${b.sense[k] ?? '未評'}</b></span><input type="range" min="0" max="10" step="0.5" data-s="${k}" value="${b.sense[k] ?? 5}"></label>`).join('')}</details>${area(b, 'notes', '心得', '喝起來如何？下次想調整什麼？')}</div>
  <div class="card grid">${fld(b, 'at', '時間', 'type="datetime-local"', 'full')}${nf(b, 'price', '價錢', `placeholder="${cost({ ...b, price: '' }) != null ? '約 ' + rd(cost({ ...b, price: '' })) : ''}"`)}<p class="mute full" style="margin:0">自己沖留空，會依豆價和粉量估算。</p></div>
  <button class="pri" style="width:100%" data-a="saveBrew">儲存</button>`;
}
function beansPage() {
  const card = n => { const l = left(n), w = num(n.weight); return `<button class="bag ${okImg(n.img) ? 'pic' : ''}" data-a="openBean" data-v="${esc(n.id)}" data-hold="bean|${esc(n.id)}" style="${art([], n.name)}">${okImg(n.img) ? pic(n.img) : ''}<span class="bt"><small>${esc([n.roaster, n.roast].filter(Boolean).join('　'))}</small><b>${esc(n.name)}</b><small class="num">${[n.process, n.roastDate && `第 ${age(n.roastDate)} 天`, l != null && `剩 ${rd(l)} g`].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join(' ')}</small>${l != null ? `<i class="meter"><i style="width:${Math.max(0, Math.min(100, l / w * 100 || 0))}%"></i></i>` : ''}</span></button>`; };
  const a = db.beans.filter(x => !x.done), z = db.beans.filter(x => x.done);
  return `<div class="row between"><h1>豆子</h1><button class="pri" data-a="newBean">新增</button></div><button class="browse" data-a="drawOpen"><span><b>抽豆子</b><small>不知道喝什麼就交給運氣</small></span>${ico('<path d="M9 5l7 7-7 7"/>')}</button><button class="browse" data-go="shops"><span><b>逛烘豆商</b><small>從 SEY 等官網把豆卡加進來</small></span>${ico('<path d="M9 5l7 7-7 7"/>')}</button>${a.length ? `<div class="shelf">${a.map(card).join('')}</div>` : '<p class="mute empty">把豆子建檔後，會自動扣庫存、算養豆天數和每杯成本。</p>'}${z.length ? `<div class="day">已喝完</div><div class="shelf old">${z.map(card).join('')}</div>` : ''}`;
}
function beanForm() {
  const n = draft.o;
  return `<div class="row between bar"><button class="link" data-a="cancel">取消</button><button class="pri" data-a="saveBean">儲存</button></div><h1>${draft.edit ? '編輯豆子' : '新增豆子'}</h1>
  <div class="card grid">${fld(n, 'name', '名稱（必填）', '', 'full')}${fld(n, 'roaster', '烘豆商')}${sel(n, 'roast', '烘焙度', [['', '未選擇'], ...strs(['極淺焙', '淺焙', '中淺焙', '中焙', '中深焙', '深焙'])])}${fld(n, 'roastDate', '烘焙日', 'type="date"')}${fld(n, 'openDate', '開封日', 'type="date"')}${nf(n, 'weight', '重量 g')}${nf(n, 'price', '價錢')}</div>
  <div class="card grid">${fld(n, 'origin', '產地')}${fld(n, 'region', '產區')}${fld(n, 'producer', '生產者')}${fld(n, 'farm', '莊園／處理廠')}${fld(n, 'harvest', '採收期')}${fld(n, 'variety', '品種')}${fld(n, 'altitude', '海拔 m')}${lf(n, 'process', '處理法', ['水洗', '日曬', '蜜處理', '厭氧', '濕剝', '二氧化碳浸漬'])}${nf(n, 'robusta', '羅布斯塔 %')}${nf(n, 'agtron', 'Agtron')}${fld(n, 'flavor', '包裝風味描述', '', 'full')}${area(n, 'notes', '備註')}</div>
  <div class="card"><label class="row"><input type="checkbox" data-k="decaf" ${n.decaf ? 'checked' : ''}>低因</label><label class="row" style="margin-top:12px"><input type="checkbox" data-k="done" ${n.done ? 'checked' : ''}>已喝完</label></div>${draft.edit ? '<button class="bad" style="width:100%" data-a="delBean">刪除這包豆子</button>' : ''}`;
}
/* ---------- 烘豆商 ---------- */
const SHOPS = [['www.seycoffee.com', 'SEY', '紐約布魯克林', 'USD', ['#c5dd7c', '#8fb7d9', '#f3c4a2', '#eceae4']], ['onyxcoffeelab.com', 'Onyx Coffee Lab', '美國阿肯色州', 'USD', ['#d9a441', '#3b3a3f', '#8c5a3a', '#1c1b1e']], ['sweetbloomcoffee.com', 'Sweet Bloom', '美國科羅拉多州', 'USD', ['#f2a7a0', '#e8c65a', '#7fae8f', '#c65a5a']]];
const okHost = h => typeof h === 'string' && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(h);
const okImg = u => typeof u === 'string' && /^https:\/\/cdn\.shopify\.com\/[\w\-./%]+(\?v=\d+)?$/.test(u);
const pic = u => `<img src="${esc(u)}${u.includes('?') ? '&' : '?'}width=600" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`;
const shopInfo = h => SHOPS.find(x => x[0] === h) || [h, h.replace(/^www\./, ''), '自訂', '', ['#c8743b', '#8a4126', '#d9a3e6', '#452016']];
const CN = { Colombia: '哥倫比亞', Ethiopia: '衣索比亞', Kenya: '肯亞', Panama: '巴拿馬', Peru: '秘魯', 'Costa Rica': '哥斯大黎加', Guatemala: '瓜地馬拉', Honduras: '宏都拉斯', Ecuador: '厄瓜多', Bolivia: '玻利維亞', Brazil: '巴西', Mexico: '墨西哥', Rwanda: '盧安達', Burundi: '蒲隆地', Indonesia: '印尼', 'El Salvador': '薩爾瓦多', Nicaragua: '尼加拉瓜', Yemen: '葉門', Taiwan: '台灣' };
const PROC = [[/anaerobic/i, '厭氧'], [/carbonic/i, '二氧化碳浸漬'], [/honey/i, '蜜處理'], [/natural/i, '日曬'], [/washed/i, '水洗']];
const proc = t => PROC.find(([e]) => e.test(t || ''))?.[1] || '';
const textOf = h => new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
function grams(t) { const m = /([\d.]+)\s*(kg|g|oz|lbs?)\b/i.exec(t || ''); return m ? Math.round(m[1] * { kg: 1000, g: 1, oz: 28.35, lb: 453.6, lbs: 453.6 }[m[2].toLowerCase()]) : null; }
function toCard(p, host) {
  const tags = Array.isArray(p.tags) ? p.tags : [], old = host === 'www.seycoffee.com' && /^\d{4} .+ - /.test(p.title || ''), vs0 = (p.variants || []).filter(v => grams(v.title) && num(v.price) > 0), vs = vs0.length || !old ? vs0 : (p.variants || []).filter(v => num(v.price) > 0), kind = `${p.product_type} ${tags.join(' ')}`;
  if (!vs.length || typeof p.handle !== 'string' || /white-label|utility-sku|archived|wholesale coffee/i.test(kind) || /cafes? only|^SNSC |cometeer|subscription|gift ?card|instant|sample set/i.test(p.title) || (p.product_type && !/coffee|kaffe|caf|咖啡|豆|bean/i.test(kind))) return null;
  const on = vs.filter(x => x.available), bagSize = a => a.find(x => grams(x.title) >= 90 && grams(x.title) <= 600), v = bagSize(on) || bagSize(vs) || on[0] || vs[0], m = /^(?:\d{4} )?(.+?)(?:; (.+?))? - ([^-]+)$/.exec(p.title), tg = k => tags.filter(t => t.startsWith(k + ':')).map(t => t.slice(k.length + 1).trim());
  const og = host === 'www.seycoffee.com' && m ? [m[3].trim()] : tg('origin').length ? tg('origin') : Object.keys(CN).filter(c => p.title.includes(c));
  const body = textOf(p.body_html), n = /in the cup,? we find ([^.]+)\./i.exec(body), sey = host === 'www.seycoffee.com' && m;
  return { name: sey ? [m[1], m[2]?.split(',')[0]].filter(Boolean).join(' ') : String(p.title), producer: sey ? m[1] : '', farm: sey ? m[2] || '' : '', roaster: shopInfo(host)[1], origin: og.map(c => CN[c] || c).join('、'), process: proc([...tg('process'), p.title].join(' ')), decaf: /decaf/i.test(p.title + ' ' + tg('caffeine').join()),
    flavor: n ? n[1].split(/,\s*(?:and\s+)?|\s+and\s+/).map(x => x.trim()).filter(x => x && x.length < 48).slice(0, 6).join('、') : '', weight: grams(v.title) ? String(grams(v.title)) : '', year: /^(\d{4}) /.exec(p.title || '')?.[1] || '', list: `${shopInfo(host)[3]} ${v.price}`.trim(), img: okImg(p.images?.[0]?.src) ? p.images[0].src : '', src: `https://${host}/products/${encodeURIComponent(p.handle)}`, live: vs.some(x => x.available) };
}
const catalog = {}; let shopQ = '', shopAll = false;
const getWeb = async u => { const c = new AbortController(), t = setTimeout(() => c.abort(), 15000); try { const q = await fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal }); if (!q.ok) throw Error(q.status); return await q.text(); } finally { clearTimeout(t); } };
async function loadShop(h) {
  const c = catalog[h] ??= { items: [], page: 0, more: true }; if (c.busy || !c.more) return; c.busy = true; c.err = '';
  try {
    const ps = JSON.parse(await getWeb(`https://${h}/products.json?limit=250&page=${c.page + 1}`)).products; if (!Array.isArray(ps)) throw 0;
    const seen = new Set(c.items.map(x => x.src)); c.items.push(...ps.map(p => toCard(p, h)).filter(x => x && !seen.has(x.src))); c.page++; c.more = ps.length === 250;
  } catch { c.err = navigator.onLine === false ? '目前沒有網路。' : '讀不到這家的豆單。可能不是 Shopify 商店，或網站不允許讀取。'; }
  c.busy = false; if (view.p === 'shop' && view.id === h) { const l = $('#cards'); if (l) { l.innerHTML = cardsHtml(); enter(l); } }
}
async function loadAll(h) { const c = catalog[h]; for (let i = 0; i < 12 && (!c || c.more) && !catalog[h]?.err; i++) { if (catalog[h]?.busy) return; await loadShop(h); if (!catalog[h].more) break; } }
const wantAll = () => (shopAll || shopQ.trim()) && view.p === 'shop' && catalog[view.id]?.more && loadAll(view.id);
function shopsPage() {
  const hs = [...SHOPS.map(x => x[0]), ...(db.shops || []).filter(okHost)];
  return `<button class="link" data-go="beans">‹ 豆子</button><h1>逛烘豆商</h1><div class="shops">${hs.map(h => { const x = shopInfo(h); return `<button class="shop" data-go="shop" data-id="${esc(h)}"${SHOPS.some(x => x[0] === h) ? '' : ` data-hold="shop|${esc(h)}"`} style="${art(x[4], h)}"><span><b>${esc(x[1])}</b><small>${esc(x[2])}</small></span></button>`; }).join('')}</div>
  <div class="card"><h2>加入其他烘豆商</h2><p class="mute">貼上官網網址。使用 Shopify 的網站通常都能讀取。</p><div class="row"><input id="host" class="pill" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="例如 example.com" aria-label="官網網址"><button class="pri" data-a="addShop" style="flex:none">加入</button></div></div>`;
}
function cardsHtml() {
  const c = catalog[view.id]; if (!c || (c.busy && !c.items.length)) return '<div class="shelf">' + '<i class="bag skel"></i>'.repeat(6) + '</div>';
  const q = shopQ.trim().toLowerCase(), all = c.items.map((x, i) => [x, i]).filter(([x]) => (shopAll || q || x.live) && (!q || [x.name, x.farm, x.origin, x.flavor, x.process, x.year].join(' ').toLowerCase().includes(q)));
  return `${all.length ? `<div class="shelf">${all.slice(0, 80).map(([x, i]) => `<button class="bag ${x.img ? 'pic' : ''}" data-a="openCard" data-v="${i}" style="${art([], x.name)}">${x.img ? pic(x.img) : ''}<span class="bt"><small>${esc([x.year, x.origin, x.process].filter(Boolean).join('　'))}</small><b>${esc(x.name)}</b><small>${db.beans.some(n => n.src === x.src && !n.done) ? '✓ 已加入' : x.live ? esc(x.list) : '已售完'}</small></span></button>`).join('')}</div>` : `<p class="mute empty">${c.err ? esc(c.err) : c.busy ? '' : '沒有符合的豆子。'}</p>`}${all.length > 80 ? `<p class="mute empty">找到 ${all.length} 支，先列出 80 支。輸入名字、產地或年份可以縮小範圍。</p>` : ''}${c.err && c.items.length ? `<p class="mute empty">${esc(c.err)}</p>` : ''}${c.busy ? `<p class="mute empty">${shopAll || shopQ.trim() ? `讀取歷年豆單中，已讀 ${c.items.length} 支…` : '讀取中…'}</p>` : c.more ? `<button style="width:100%;margin-top:18px" data-a="moreShop">${c.err ? '再試一次' : '載入更早的豆子'}</button>` : ''}`;
}
function shopPage() {
  const x = shopInfo(view.id); if (!catalog[view.id]) loadShop(view.id);
  return `<div class="row between"><button class="link" data-go="shops">‹ 烘豆商</button>${(db.shops || []).includes(view.id) ? '<button class="link bad" data-a="delShop">移除</button>' : ''}</div><h1>${esc(x[1])}</h1><input id="sq" class="pill" type="search" placeholder="搜尋生產者、產地、風味、年份" aria-label="搜尋豆子" value="${esc(shopQ)}"><div class="chips"><button data-a="shopAll" data-v="" class="${shopAll ? '' : 'on'}">販售中</button><button data-a="shopAll" data-v="1" class="${shopAll ? 'on' : ''}">歷年豆單</button></div><div id="cards">${cardsHtml()}</div>`;
}
// 從商品頁抓品種、產區、海拔、採收期等事實欄位（不複製介紹文字）
function readDetail(html, x) {
  const d = new DOMParser().parseFromString(html, 'text/html'), tx = e => (e?.textContent || '').replace(/\s+/g, ' ').trim(), o = {};
  const K = [[/^variet(y|al|ies)$/i, 'variety'], [/^region$/i, 'region'], [/^(altitude|elevation)$/i, 'altitude'], [/^harvest$/i, 'harvest']];
  d.querySelectorAll('.coffee_technicalDetails_detail').forEach(e => { const k = K.find(([q]) => q.test(tx(e.children[0])))?.[1], v = tx(e.children[1]); if (k && v && v.length < 80) o[k] = v; });
  const vp = tx(d.querySelector('.coffeeTitle_varietyProcess')), p = proc(vp); if (p) o.process = p;
  d.querySelectorAll('.a-stat-desc[data-stat-id]').forEach(e => { const id = e.dataset.statId, v = tx(e.querySelector('h4')); if (!v || v.length > 79) return; if (id === 'variety') o.variety = v; if (id === 'elevation') o.altitude = v; });
  const ns = [...d.querySelectorAll('.tasting-notes .note')].map(tx).filter(t => t && t.length < 48).slice(0, 6); if (ns.length) o.flavor = ns.join('、');
  return Object.assign(x, o, { full: true });
}
const notes = t => (t || '').split(/[、,，]\s*/).filter(Boolean);
function beanCard(n, foot, wait) {
  const l = n.id ? left(n) : null, rows = [['年份', n.year], ['產區', n.region], ['生產者', n.producer], ['莊園', n.farm], ['品種', n.variety], ['海拔', n.altitude], ['處理法', n.process], ['採收期', n.harvest], ['烘焙度', n.roast], ['烘焙日', n.roastDate && `${n.roastDate}（第 ${age(n.roastDate)} 天）`], ['收到日', n.got], ['訂閱', typeof subName === 'function' && subName(n.sub)], ['重量', n.weight && n.weight + ' g'], ['剩餘', l != null && rd(l) + ' g'], ['官網售價', n.list], ['備註', n.notes]].filter(x => x[1]);
  return `<div class="face" style="${art([], n.name)}">${okImg(n.img) ? pic(n.img) : ''}</div><div class="sb"><p class="mute">${esc([n.roaster, n.origin].filter(Boolean).join('　'))}</p><h1>${esc(n.name)}</h1>${notes(n.flavor).length ? `<div class="tags">${notes(n.flavor).map(x => `<span><i style="background:${noteColor(x)}"></i>${esc(x)}</span>`).join('')}</div>` : ''}<dl class="num">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${wait ? '<p class="mute">正在讀取品種、海拔…</p>' : ''}${foot}</div>`;
}
let back = null;
function openSheet(html) { const s = $('#sheet'), p = s.querySelector('.panel'); if (!s.classList.contains('show')) back = document.activeElement; p.style.transform = ''; p.querySelector('.body').innerHTML = html; s.classList.add('show'); s.inert = false; document.documentElement.classList.add('lock'); p.querySelector('.x').focus({ preventScroll: true }); }
function closeSheet() { const s = $('#sheet'); if (!s.classList.contains('show')) return; s.classList.remove('show'); s.inert = true; s.querySelector('.panel').style.transform = ''; document.documentElement.classList.remove('lock'); back?.focus?.({ preventScroll: true }); openSheet.card = null; }
function cardFoot(x) { const has = db.beans.some(n => n.src === x.src && !n.done); return `<button class="pri" style="width:100%" data-a="${has ? 'closeSheet' : 'addCard'}">${has ? '✓ 已在我的豆子' : '加進我的豆子'}</button><a class="out" href="${esc(x.src)}" target="_blank" rel="noopener noreferrer">到官網查看</a>`; }

function statsPage() {
  const ds = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return day(d); });
  const cs = ds.map(d => db.brews.filter(b => b.at.startsWith(d)).length), mx = Math.max(...cs, 1), mon = ds[13].slice(0, 7), m = db.brews.filter(b => b.at.startsWith(mon)), rated = m.filter(b => b.rating);
  const top = (f, t) => { const c = {}; db.brews.forEach(b => { const k = f(b); if (k) c[k] = (c[k] || 0) + 1; }); const a = Object.entries(c).sort((x, y) => y[1] - x[1]).slice(0, 5); return a.length ? `<div class="card"><h2>${t}</h2>${a.map(([k, n]) => `<div class="row between"><span>${esc(k)}</span><span class="num">${n} 杯</span></div><div class="hb" style="width:${n / a[0][1] * 100}%"></div>`).join('')}</div>` : ''; };
  const k = (l, v) => `<div><div class="mute">${l}</div><div class="kpi num">${v}</div></div>`;
  return `<h1>統計</h1><div class="card grid">${k('本月杯數', m.length)}${k('本月花費', '$' + rd(sum(m, cost), 0))}${k('平均評分', rated.length ? rd(sum(rated, b => b.rating) / rated.length) : '—')}${k('平均一天', rd(sum(cs, x => x) / 14) + ' 杯')}</div>
  <div class="card"><h2>近 14 日</h2><div class="bars" role="img" aria-label="近 14 日每日杯數，最高 ${Math.max(...cs)} 杯">${cs.map((c, i) => `<div class="${i === 13 ? 'today' : ''}${c ? '' : ' zero'}" style="--i:${i};height:${c / mx * 100}%"></div>`).join('')}</div><div class="row between mute num"><span>${ds[0].slice(5)}</span><span>最高 ${Math.max(...cs)} 杯</span><span>今天</span></div></div>
  ${top(b => b.type === 'home' && beanName(b), '最常喝的豆子')}${top(b => b.type === 'home' && b.method, '沖煮方式')}${top(b => b.type === 'shop' && b.shop, '最常去的店')}
  <div class="card"><h2>備份</h2><p class="mute">紀錄只存在這支手機裡。刪除 app 或換手機前，請先匯出備份。</p><div class="row wrap"><button data-a="export">匯出備份</button><button data-a="csv">匯出 CSV</button><button data-a="import">匯入備份</button></div><input id="file" type="file" accept=".json,application/json" hidden></div>`;
}
const PAGES = { log: () => logPage(), brew: () => brewPage(), beans: beansPage, shops: shopsPage, shop: shopPage, stats: statsPage, form: () => draft?.kind === 'bean' ? beanForm() : draft ? brewForm() : logPage() };
const fillRange = t => t.style.setProperty('--p', (t.value - t.min) / (t.max - t.min) * 100 + '%');
let pageHtml = '', navShown = '';
// 背景更新：內容沒變就不重畫，畫面才不會閃
const softRender = () => { if (PAGES[view.p]() !== pageHtml) render(false); };
function render(top = true) {
  const y = scrollY; $('#app').innerHTML = pageHtml = PAGES[view.p](); $('#nav').style.display = ['form', 'cupnew', 'score', 'join', 'wait', 'chat'].includes(view.p) ? 'none' : '';
  const navHtml = [['log', '紀錄'], ['beans', '豆子'], ['stats', '統計'], ...(globalThis.cloudReady?.() ? [['friends', '朋友']] : []), ['+', '記一杯']].map(([p, t]) => p === '+' ? `<button class="add" data-a="newBrew" aria-label="${t}">${ICON[p]}</button>` : `<button data-go="${p}">${ICON[p]}<span>${t}</span><i></i>${globalThis.navDot?.(p) || ''}</button>`).join('');
  if (navHtml !== navShown || !$('#nav').firstChild) $('#nav').innerHTML = navShown = navHtml;
  document.querySelectorAll('#nav [data-go]').forEach(e => { const p = e.dataset.go; e.className = view.p === p || (p === 'beans' && /^(shops?|subs)$/.test(view.p)) || (p === 'log' && view.p === 'brew') || (p === 'friends' && ['people', 'me', 'chats', 'news', 'find', 'who', 'group', 'newgroup'].includes(view.p)) ? 'cur' : ''; });
  document.querySelectorAll('input[type=range]').forEach(fillRange); scrollTo(0, top ? 0 : y); clearInterval(tick);
  if (draft?.start && view.p === 'form') tick = setInterval(() => { const c = $('#clock'); if (c) c.textContent = mmss(elapsed()); }, 200);
}
const still = matchMedia('(prefers-reduced-motion:reduce)'), scrolls = {};
function enter(el) { if (still.matches) return; el.classList.remove('enter'); [...el.children, ...el.querySelectorAll('.shelf>*,.shops>*,#list>*')].forEach((e, i) => e.style.setProperty('--i', Math.min(i, 9))); void el.offsetWidth; el.classList.add('enter'); clearTimeout(enter.t); enter.t = setTimeout(() => el.classList.remove('enter'), 1400); }
function countUp() { if (still.matches) return; document.querySelectorAll('[data-n]').forEach(e => { const n = +e.dataset.n; if (!n) return; let t0; const f = t => { if (!e.isConnected) return; t0 ??= t; const k = Math.min(1, (t - t0) / 800); e.textContent = Math.round(n * (1 - (1 - k) ** 4)); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }); }
// 有支援就用 View Transitions 做轉場；封面會放大成單杯頁的大圖
function morph(paint) { if (!document.startViewTransition || still.matches || document.hidden) { paint(); return Promise.resolve(); } const v = document.startViewTransition(paint); v.ready.catch(() => { }); return v.finished.catch(() => { }); }
let go = function (p, id) {
  const old = view, pos = v => v.p + (v.id || ''); closeSheet(); scrolls[pos(old)] = scrollY;
  const pop = (p === 'log' && old.p === 'brew') || (p === 'shops' && old.p === 'shop') || (p === 'beans' && ['shops', 'subs'].includes(old.p)) || (p === 'log' && old.p === 'cups') || (p === 'cups' && old.p === 'cup') || (p === 'cup' && old.p === 'score') || (p === 'friends' && ['people', 'me', 'chats', 'news', 'find', 'who'].includes(old.p)) || (p === 'chats' && old.p === 'chat');
  const nav = pop ? 'pop' : p === 'form' ? 'up' : old.p === 'form' ? 'down' : ['log', 'beans', 'stats', 'friends'].includes(p) ? 'tab' : 'push';
  if (p === 'shop' && old.id !== id) { shopQ = ''; shopAll = false; }
  document.documentElement.dataset.nav = nav; view = { p, id }; let c; watch();
  const tab = nav === 'tab', app = $('#app'), vt = document.startViewTransition && !still.matches; // 換分頁只淡入，不位移；有轉場時內容也不再各自滑動
  (tab ? f => (f(), Promise.resolve()) : morph)(() => {
    app.classList.toggle('calm', !!(tab || vt)); render(); if (pop) scrollTo(0, scrolls[p] || 0); else enter(app);
    if (tab && !still.matches) app.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    if (pop && old.p === 'brew') { c = [...document.querySelectorAll('[data-go=brew]')].find(e => e.dataset.id === old.id)?.querySelector('.cover'); if (c) c.style.viewTransitionName = 'hero'; }
    if (p === 'cup' && !pop) countUp();
  }).then(() => { if (c) c.style.viewTransitionName = ''; });
};
const elapsed = () => ((draft?.base || 0) + (draft?.start ? Date.now() - draft.start : 0)) / 1000;
async function wake(on) { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch { } }
const blank = t => ({ id: uid(), type: t, at: now(), steps: [], flavors: [], sense: {}, rating: 0 });
function start(kind, o, edit) { if (draft?.kind === 'brew' && kind === 'brew' && touched() && !confirm('有一筆還沒存的紀錄，要捨棄嗎？')) return go('form'); wake(false); draft = { kind, o: structuredClone(o), edit, base: 0 }; if (kind === 'brew' && !edit) draft.o.share = !!globalThis.defaultShare?.(); draft.was = JSON.stringify(draft.o); saveDraft(); go('form'); }
// 什麼都沒改就不用問「不儲存就離開嗎」
const touched = () => !!draft && (draft.was !== JSON.stringify(draft.o) || !!draft.base || !!draft.start);
function done(p, id) { draft = null; saveDraft(); wake(false); go(p, id); }

const A = {
  newBrew() { if (draft?.kind === 'brew') return go('form'); const l = sorted().find(b => b.type === 'home'), b = blank('home'); if (l) for (const k of ['method', 'grinder', 'filter', 'waterType', 'ppm', 'dose', 'water', 'temp']) if (l[k] && (k !== 'method' || [...METHODS, ...myMethods()].includes(l[k]))) b[k] = l[k]; start('brew', b); },
  resume: () => go('form'),
  cancel() { const p = draft.kind === 'bean' ? 'beans' : 'log'; if (!touched() || confirm('不儲存就離開嗎？')) done(p); },
  type(v) { draft.o.type = v; saveDraft(); document.documentElement.dataset.nav = 'tab'; morph(() => render(false)); },
  drink(v) { draft.o.drink = v; saveDraft(); render(false); },
  addMethod() { const v = prompt('濾杯或沖煮方式')?.trim().slice(0, 30); if (!v) return; if (!METHODS.includes(v) && !myMethods().includes(v) && !put(MTKEY, [...myMethods(), v])) return; A.method(v); },
  rmMethod() { const v = draft.o.method; if (!put(MTKEY, myMethods().filter(x => x !== v))) return; draft.o.method = METHODS[0]; saveDraft(); render(false); toast('已移除，以前的紀錄會保留'); },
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
  again(v) { const o = { ...structuredClone(db.brews.find(x => x.id === (v || view.id))), id: uid(), at: now(), rating: 0, notes: '', flavors: [], sense: {}, steps: [] }; for (const k of ['tbt', 'first', 'draw', 'tds', 'yield', 'caffeine']) if (!(k === 'yield' && isEsp(o))) delete o[k]; if (o.type === 'home') delete o.price; start('brew', o); },
  delBrew() { if (drop('brew', view.id)) go('log'); },
  newBean() { if (draft?.kind === 'brew') return toast('請先存好或取消目前的咖啡紀錄'); start('bean', { id: uid() }); },
  openBean(v) { const n = bean(v); openSheet(beanCard(n, `<button class="pri" style="width:100%" data-a="brewBean" data-v="${esc(n.id)}">用這包沖一杯</button><button style="width:100%;margin-top:10px" data-a="editBean" data-v="${esc(n.id)}">編輯</button>${/^https:\/\//.test(n.src || '') ? `<a class="out" href="${esc(n.src)}" target="_blank" rel="noopener noreferrer">到官網查看</a>` : ''}`)); },
  brewBean(v) { if (draft?.kind === 'brew') return toast('請先存好或取消目前的咖啡紀錄'); A.newBrew(); draft.o.beanId = v; saveDraft(); if (document.querySelector('[data-k=beanId]')) render(false); },
  closeSheet,
  async openCard(v) {
    const x = catalog[view.id].items[+v]; openSheet.card = x; openSheet(beanCard(x, cardFoot(x), !x.full)); if (x.full) return;
    try { readDetail(await getWeb(x.src), x); } catch { }
    if (openSheet.card === x) $('#sheet .body').innerHTML = beanCard(x, cardFoot(x));
  },
  addCard() {
    const x = openSheet.card; if (!x) return; const { live, full, ...n } = x, prev = db.beans, id = uid(); db.beans = [{ ...n, id }, ...prev];
    const paint = () => { const l = $('#cards'); if (l) l.innerHTML = cardsHtml(); };
    if (!save()) { db.beans = prev; return; } closeSheet(); paint(); toast('已加進我的豆子', unAdd([id], paint));
  },
  moreShop() { const c = catalog[view.id]; if (c) c.more = true; const t = loadShop(view.id); $('#cards').innerHTML = cardsHtml(); return t; },
  shopAll(v) { shopAll = !!v; render(false); enter($('#cards')); wantAll(); },
  addShop() {
    let h = $('#host').value.trim().toLowerCase(); try { h = new URL(/^https?:\/\//.test(h) ? h : 'https://' + h).hostname; } catch { h = ''; }
    if (!okHost(h)) return toast('請輸入正確的網址');
    if (!SHOPS.some(x => x[0] === h) && !(db.shops || []).includes(h)) { db.shops = [...(db.shops || []), h]; if (!save()) return; } go('shop', h);
  },
  delShop() { const h = view.id; go('shops'); drop('shop', h); },
  editBean(v) { if (draft?.kind === 'brew') return toast('請先存好或取消目前的咖啡紀錄'); start('bean', bean(v), true); },
  saveBean() { const n = draft.o; n.name = (n.name || '').trim(); if (!n.name) return toast('請填名稱'); const prev = db.beans; db.beans = prev.some(x => x.id === n.id) ? prev.map(x => x.id === n.id ? n : x) : [n, ...prev]; if (!save()) { db.beans = prev; return; } done('beans'); toast('已儲存'); },
  delBean() { const id = draft.o.id; done('beans'); drop('bean', id); },
  export: () => share(`咖咖地圖-${day(new Date())}.json`, JSON.stringify({ app: 'coffeelog', v: 1, ...db }), 'application/json'),
  csv() {
    const K = ['at', 'type', 'beanName', 'method', 'filter', 'grinder', 'grind', 'coarse', 'micron', 'dose', 'water', 'temp', 'waterType', 'ppm', 'bloomW', 'bloomT', 'bar', 'ice', 'tbt', 'first', 'draw', 'yield', 'tds', 'drink', 'shop', 'size', 'hot', 'shopBean', 'extra', 'rating', 'notes', 'place', 'wx'];
    const L = ['時間', '類型', '豆子', '沖煮方式', '濾紙', '磨豆機', '刻度', '粗細', '顆粒度µm', '粉量g', '水量g', '水溫', '用水', 'ppm', '悶蒸水量', '悶蒸秒', '壓力', '冰塊', 'TBT秒', '第一滴秒', '滴濾完成秒', '液重g', 'TDS', '飲品', '店家', '杯量', '冷熱', '店家豆', '加料', '評分', '心得', '地點', '天氣', '粉水比', '萃取率', '風味', '注水', '杯測', '價錢'];
    const c = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const rows = sorted().map(b => [...K.map(k => k === 'type' ? (b.type === 'home' ? '自己沖' : '外面喝') : k === 'beanName' ? beanName(b) : b[k]), ratioOf(b) && rd(ratioOf(b), 2), eyOf(b) && rd(eyOf(b), 2), (b.flavors || []).join('、'), (b.steps || []).map(s => `${mmss(s.t || 0)} ${s.w || ''}g ${s.note || ''}`.trim()).join('; '), SENSE.filter(([k]) => b.sense?.[k] != null).map(([k, l]) => l + b.sense[k]).join(' '), cost(b) != null ? rd(cost(b)) : '']);
    share(`咖咖地圖-${day(new Date())}.csv`, '﻿' + [L, ...rows].map(r => r.map(c).join(',')).join('\r\n'), 'text/csv');
  },
  import: () => $('#file').click(),
};
async function share(name, text, type) {
  const f = new File([text], name, { type });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
document.addEventListener('click', e => { const t = e.target.closest('[data-a],[data-go]'); if (!t) return; 
  if (t.dataset.go) { if (t.dataset.go === 'brew') { const c = t.querySelector('.cover'); if (c) c.style.viewTransitionName = 'hero'; } return go(t.dataset.go, t.dataset.id); }
  const { a, v } = t.dataset; A[a](v);
  if (['rate', 'flavor', 'drink', 'method', 'cupFl'].includes(a) && !still.matches) [...document.querySelectorAll(`[data-a=${a}]`)].find(e => e.dataset.v === v)?.classList.add('pop');
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
{ // 往下拖曳關閉豆卡
  const p = $('#sheet .panel'), g = $('#sheet .grip'); let y0 = null, dy = 0;
  g.addEventListener('pointerdown', e => { y0 = e.clientY; dy = 0; g.setPointerCapture(e.pointerId); p.style.transition = 'none'; });
  g.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); p.style.transform = `translateY(${dy}px)`; });
  const end = () => { if (y0 == null) return; y0 = null; p.style.transition = ''; if (dy > 110) closeSheet(); else p.style.transform = ''; };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
}
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset; if (t.type === 'range') fillRange(t);
  if (t.id === 'sq') { shopQ = t.value; $('#cards').innerHTML = cardsHtml(); wantAll(); return; }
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
  if (draft.kind === 'brew') { const p = cost({ ...o, price: '' }); $('[data-k=price]').placeholder = p != null ? '約 ' + rd(p) : ''; }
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
    db = { brews: merge(db.brews, j.brews), beans: merge(db.beans, j.beans), shops: [...new Set([...(db.shops || []), ...(Array.isArray(j.shops) ? j.shops : [])])].filter(okHost), subs: merge(db.subs || [], (Array.isArray(j.subs) ? j.subs : []).map(x => typeof cleanSub === 'function' ? cleanSub(x) : null).filter(Boolean)), cups: merge(db.cups || [], (Array.isArray(j.cups) ? j.cups : []).map(cleanCup).filter(Boolean)) }; if (!save()) { db = prev; return; } render(); toast('匯入完成');
  } catch { toast('這不是咖咖地圖的備份檔'); }
  e.target.value = '';
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && draft?.start) wake(true); });
navigator.storage?.persist?.().catch(() => { });
if ('serviceWorker' in navigator) { // 有新版就自己換上；正在填東西時先不動
  const sw = navigator.serviceWorker, had = !!sw.controller; let fresh = false, asked = 0;
  const swap = () => { if (fresh && !draft && ['log', 'beans', 'stats', 'brew'].includes(view.p) && !$('#sheet').classList.contains('show') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { fresh = false; try { sessionStorage.setItem('coffeelog.back', JSON.stringify(view)); } catch { } location.reload(); } };
  sw.addEventListener('controllerchange', () => { fresh = had; swap(); });
  sw.register('sw.js', { updateViaCache: 'none' }).then(r => document.addEventListener('visibilitychange', () => { if (document.hidden) return; swap(); if (Date.now() - asked > 6e4) { asked = Date.now(); r.update().catch(() => { }); } })).catch(() => { });
}
if (draft?.start) view = { p: 'form' };
// 自動換新版會重新載入：回到剛剛在看的那一頁，不要被拉回首頁
try { const v = JSON.parse(sessionStorage.getItem('coffeelog.back') || 'null'); sessionStorage.removeItem('coffeelog.back'); if (v && view.p === 'log' && (['beans', 'stats'].includes(v.p) || (v.p === 'brew' && db.brews.some(x => x.id === v.id)))) view = { p: v.p, id: v.id }; } catch { }
