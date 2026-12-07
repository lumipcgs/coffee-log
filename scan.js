'use strict';
/* 拍豆卡：照片交給 App 用手機內建的文字辨識（照片不會上傳），辨識出的文字在這裡整理成豆子欄位，
   填進「新增豆子」讓使用者確認後再存。只有 App 裡有這顆按鈕，瀏覽器沒有內建的文字辨識。 */
const canScan = () => !!(globalThis.KAKA_APP && globalThis.webkit?.messageHandlers?.ocr);
const LABELS = [
  ['variety', /^(variet(?:y|al|ies|als)|cultivars?|品種)(?![a-z])/i],
  ['process', /^(process(?:ing|ed)?|處理法?)(?![a-z])/i],
  ['region', /^(region|產區)(?![a-z])/i],
  ['origin', /^(origin|country|產地|國家)(?![a-z])/i],
  ['altitude', /^(altitude|elevation|m\.?a\.?s\.?l\.?|海拔)(?![a-z])/i],
  ['harvest', /^(harvest(?:ed)?|crop(?: year)?|採收期?)(?![a-z])/i],
  ['producer', /^(produc(?:er|ers|ed by)|growers?|farmers?|生產者)(?![a-z])/i],
  ['farm', /^(farm|estate|finca|washing station|station|mill|莊園|處理廠)(?![a-z])/i],
  ['roastDate', /^(roast(?:ed)?(?: date| on)?|烘焙日期?)(?![a-z])/i],
  ['flavor', /^(tasting notes?|flavou?r notes?|notes?|flavou?rs?|in the cup|風味)(?![a-z])/i],
  ['roaster', /^(roasters?|roasted by|烘豆商)(?![a-z])/i],
  ['weight', /^(net ?(?:wt|weight)\.?|weight|重量)(?![a-z])/i],
];
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const iso = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; m = +m; d = +d; return y > 2000 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : ''; };
function cardDate(t) {
  let m = /(20\d\d)[./-](\d{1,2})[./-](\d{1,2})/.exec(t); if (m) return iso(m[1], m[2], m[3]);
  m = /([A-Za-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? (20\d\d)/.exec(t); if (m && MON[m[1].toLowerCase()]) return iso(m[3], MON[m[1].toLowerCase()], m[2]);
  m = /(\d{1,2}) ([A-Za-z]{3})[a-z]*\.?,? (20\d\d)/.exec(t); if (m && MON[m[2].toLowerCase()]) return iso(m[3], MON[m[2].toLowerCase()], m[1]);
  m = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/.exec(t); if (m) return +m[1] > 12 ? iso(m[3], m[2], m[1]) : iso(m[3], m[1], m[2]); // 預設美式：月/日/年
  return '';
}
function parseCard(lines) {
  const L = (lines || []).map(l => ({ ...l, t: String(l.t || '').replace(/\s+/g, ' ').trim() })).filter(l => l.t).sort((a, b) => a.y - b.y || a.x - b.x);
  const lab = l => LABELS.find(([, re]) => re.test(l.t)), o = {}, all = L.map(l => l.t).join('\n');
  L.forEach(l => { l.lab = lab(l); });
  for (const l of L) {
    if (!l.lab) continue; const [k, re] = l.lab; l.used = true;
    let v = l.t.replace(re, '').replace(/^[\s:：\-–—.|/]+/, '').trim();
    if (!v) { // 值不在同一行：先找同一列右邊的，再找正下方最近的
      const free = L.filter(x => !x.used && !x.lab);
      const side = free.filter(x => Math.abs((x.y + x.h / 2) - (l.y + l.h / 2)) < Math.max(l.h, x.h) * .6 && x.x > l.x).sort((a, b) => a.x - b.x)[0];
      const below = free.filter(x => x.y > l.y && x.y - (l.y + l.h) < l.h * 2.5 && x.x < l.x + l.w && x.x + x.w > l.x).sort((a, b) => a.y - b.y)[0];
      const hit = side || below; if (hit) { hit.used = true; v = hit.t; }
    }
    if (v && !o[k]) o[k] = v;
  }
  const rest = L.filter(l => !l.used);
  if (/\bSEY\b/.test(all) && !o.roaster) o.roaster = 'SEY';
  const cs = Object.keys(CN).filter(c => new RegExp('\\b' + c + '\\b', 'i').test(all));
  if (o.origin) { const c = Object.keys(CN).find(c => new RegExp('\\b' + c + '\\b', 'i').test(o.origin)); if (c) o.origin = CN[c]; } else if (cs.length) o.origin = cs.map(c => CN[c]).join('、');
  if (o.process) o.process = proc(o.process) || o.process.slice(0, 40); else if (proc(all)) o.process = proc(all);
  const alt = /(\d[\d,.]{2,5})(?:\s*[-–~至]\s*(\d[\d,.]{2,5}))?\s*(?:m\.?a\.?s\.?l\.?|公尺|meters?|m\b)/i.exec(o.altitude || '') || /(\d[\d,.]{2,5})(?:\s*[-–~至]\s*(\d[\d,.]{2,5}))?\s*(?:m\.?a\.?s\.?l\.?|公尺|meters)/i.exec(all);
  if (alt) o.altitude = [alt[1], alt[2]].filter(Boolean).map(x => x.replace(/[,.]/g, '')).join('–'); else if (o.altitude) o.altitude = o.altitude.replace(/[^\d–\-~ ]/g, '').trim();
  const rd0 = cardDate(o.roastDate || '') || cardDate(rest.filter(l => /roast|烘/i.test(l.t)).map(l => l.t).join(' ')); if (rd0) o.roastDate = rd0; else delete o.roastDate;
  const g = grams(o.weight || '') || grams(rest.map(l => l.t).filter(t => /^\s*(?:net\b.*)?[\d.]+\s*(?:g|oz|kg)\b/i.test(t)).join(' ')); if (g) o.weight = String(g); else delete o.weight;
  if (!o.flavor) { const m = /in the cup,? we find ([^.]+)\./i.exec(all.replace(/\n/g, ' ')); if (m) o.flavor = m[1].trim(); }
  if (o.flavor) o.flavor = o.flavor.replace(/^,?\s*we find\s+/i, '').replace(/\.\s*$/, '');
  if (o.flavor) o.flavor = o.flavor.split(/\s*[,;、，·•|/]\s*|\s+and\s+/i).map(x => x.replace(/^and\s+/i, '').trim()).filter(Boolean).slice(0, 8).join('、');
  if (/\bdecaf|低因/i.test(all)) o.decaf = true;
  // 名稱：有生產者就用生產者，否則取字最大的一行（通常是卡片上最顯眼的名字）
  const big = rest.filter(l => /[A-Za-z一-鿿]{2}/.test(l.t) && l.t.length <= 48 && !/^sey\b|coffee roasters?$/i.test(l.t) && !Object.keys(CN).some(c => c.toLowerCase() === l.t.toLowerCase())).sort((a, b) => b.h - a.h)[0];
  o.name = o.producer || big?.t || '';
  if (!o.producer && o.roaster === 'SEY' && big) o.producer = big.t; // SEY 的豆卡，最大的字就是生產者
  // 全大寫的英文改成一般寫法，比較好讀
  for (const k of ['name', 'producer', 'farm', 'region', 'variety']) if (o[k] && /[A-Z]{3}/.test(o[k]) && o[k] === o[k].toUpperCase()) o[k] = o[k].toLowerCase().replace(/(^|[\s\-/])([a-z\u00e0-\u00ff])/g, (m, p, c) => p + c.toUpperCase());
  if (o.name && o.variety && o.name.length + o.variety.length < 40 && !o.name.includes(o.variety)) o.name += ' ' + o.variety.split(/[,、/]/)[0].trim();
  o.notes = '豆卡原文：\n' + all;
  for (const k in o) if (o[k] === '' || o[k] == null) delete o[k];
  return o;
}
// 一張照片裡有好幾張豆卡時，把文字依卡片分組：看重複出現的欄位標題（例如 VARIETAL 出現 3 次就是 3 張），
// 其他文字歸到最近的那一張。標題沒重複時才用 App 找到的卡片外框（每行的 c），外框實測不如標題準。
function splitCards(lines, ratio = 1) {
  const L = (lines || []).filter(l => String(l.t || '').trim()), box = g => { const x0 = Math.min(...g.map(l => l.x)), y0 = Math.min(...g.map(l => l.y)); return { x0, y0, x1: Math.max(...g.map(l => l.x + l.w)), y1: Math.max(...g.map(l => l.y + l.h)) }; };
  const far = (l, b) => { const cx = l.x + l.w / 2, cy = l.y + l.h / 2; return Math.hypot(Math.max(b.x0 - cx, 0, cx - b.x1) * ratio, Math.max(b.y0 - cy, 0, cy - b.y1)); };
  const near = (gs, l) => gs.map(g => [far(l, box(g)), g]).sort((a, b) => a[0] - b[0])[0];
  let gs;
  {
    const labs = L.map(l => ({ l, k: LABELS.find(([, re]) => re.test(String(l.t).trim()))?.[0] })).filter(x => x.k), cnt = {}, freq = {};
    labs.forEach(x => { cnt[x.k] = (cnt[x.k] || 0) + 1; }); Object.values(cnt).forEach(c => { freq[c] = (freq[c] || 0) + 1; });
    const n = +Object.keys(freq).sort((a, b) => freq[b] - freq[a] || b - a)[0] || 0;
    if (n < 2) { // 標題沒有重複（例如不同烘豆商的卡），才用 App 找到的外框
      const byC = new Map(); L.forEach(l => { if (l.c >= 0) byC.set(l.c, [...(byC.get(l.c) || []), l]); });
      gs = [...byC.values()].filter(g => g.length >= 5); if (gs.length < 2) return [L];
    } else {
    const key = Object.keys(cnt).find(k => cnt[k] === n);
    gs = labs.filter(x => x.k === key).map(x => [x.l]);
    labs.filter(x => x.k !== key).forEach(x => near(gs, x.l)[1].push(x.l));
    const own = new Map(); gs.forEach(g => g.forEach(l => own.set(l, g)));
    for (const v of L) { // 標題右邊同一列的值，跟著左邊最近的標題走
      if (own.has(v)) continue;
      const left = labs.map(x => x.l).filter(l => l.x + l.w <= v.x + v.w * .2 && Math.abs((l.y + l.h / 2) - (v.y + v.h / 2)) < Math.max(l.h, v.h) * .6).sort((a, b) => b.x - a.x)[0];
      if (left) { own.get(left).push(v); own.set(v, own.get(left)); }
    }
  }
  }
  const has = new Set(gs.flat()); let rest = L.filter(l => !has.has(l));
  while (rest.length) { const [, l, g] = rest.map(l => { const [d, g] = near(gs, l); return [d, l, g]; }).sort((a, b) => a[0] - b[0])[0]; g.push(l); rest = rest.filter(x => x !== l); } // 從最近的開始歸，卡片範圍會慢慢長大
  return gs.sort((a, b) => { const A = box(a), B = box(b); return Math.abs(A.y0 - B.y0) > (A.y1 - A.y0) * .5 ? A.y0 - B.y0 : A.x0 - B.x0; });
}
// 照片先縮到長邊 3600px 再交給 App：一張照片拍好幾張豆卡時字很小，縮太多會認不出來
async function shrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
    const k = Math.min(1, 3600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); ratio = img.naturalWidth / img.naturalHeight;
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .85).split(',')[1];
  } finally { URL.revokeObjectURL(u); }
}
let scanId = 0, picker, ratio = 1;
A.scanBean = () => {
  if (draft?.kind === 'brew') return toast('請先存好或取消目前的咖啡紀錄');
  picker?.remove(); // 不在頁面上的 input 在 App 裡收不到選好照片的通知，所以要真的放進頁面
  const f = picker = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;opacity:0';
  f.oncancel = () => f.remove();
  f.onchange = async () => {
    const file = f.files?.[0]; f.remove(); if (!file) return;
    toast('辨識中…');
    try { webkit.messageHandlers.ocr.postMessage({ id: ++scanId, data: await shrink(file) }); } catch { toast('照片讀不到，請再試一次'); }
  };
  document.body.append(f); f.click();
};
globalThis.kakaOcr = (id, lines) => {
  if (id !== scanId) return;
  if (!Array.isArray(lines) || !lines.length) return toast('看不出文字，靠近一點、亮一點再拍一次');
  const many = splitCards(lines, ratio).map(parseCard).filter(o => o.name && Object.keys(o).length > 3);
  if (many.length > 1) { // 好幾張：列出來確認後一次加入，之後可以點進去各自修改
    const old = new Set(db.beans.map(b => b.name + '|' + (b.roastDate || ''))), add = many.filter(o => !old.has(o.name + '|' + (o.roastDate || ''))), dup = many.length - add.length;
    if (!add.length) return toast('這幾張豆卡都已經加過了');
    if (!confirm(`讀到 ${many.length} 張豆卡${dup ? `（${dup} 張已經加過，會略過）` : ''}：\n${add.map((o, i) => `${i + 1}. ${o.name}`).join('\n')}\n\n要全部加入豆子嗎？加入後可以點進去修改。`)) return;
    const prev = db.beans; db.beans = [...add.map(o => ({ id: uid(), ...o })), ...prev];
    if (!save()) { db.beans = prev; return; }
    go('beans'); return toast(`已加入 ${add.length} 包豆子`);
  }
  const o = parseCard(lines); start('bean', { id: uid(), ...o }); draft.was = ''; saveDraft(); // 掃出來的內容算「改過」，取消時會先問
  toast(o.name ? '已填好，請檢查後儲存' : '只讀到部分文字，請補上名稱');
};
{ const beans0 = PAGES.beans; PAGES.beans = () => { const h = beans0(), b = '<button class="pri" data-a="newBean">'; return canScan() ? h.replace(b, '<span class="row" style="gap:8px"><button data-a="scanBean">拍豆卡</button>' + b).replace('新增</button></div>', '新增</button></span></div>') : h; }; }
