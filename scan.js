'use strict';
/* 拍豆卡：照片在手機上辨識文字（照片不會上傳），辨識出的文字在這裡整理成豆子欄位，填進「新增豆子」讓使用者確認後再存。
   App 裡交給 iPhone 內建的文字辨識；瀏覽器沒有內建的，第一次用時從 jsDelivr 載入 Tesseract（之後瀏覽器會留著）。 */
const native = () => !!(globalThis.KAKA_APP && globalThis.webkit?.messageHandlers?.ocr);
const canScan = () => native() || !!(globalThis.WebAssembly && globalThis.Worker);
const LABELS = [
  ['variety', /^(variet(?:y|al|ies|als)|cultivars?|品種)(?![a-z])/i],
  ['process', /^(process(?:ing|ed)?|處理法?)(?![a-z])/i],
  ['region', /^(region|產區)(?![a-z])/i],
  ['origin', /^(origin|country|產地|國家)(?![a-z])/i],
  ['altitude', /^(altitude|elevation|m\.?a\.?s\.?l\.?|海拔)(?![a-z])/i],
  ['harvest', /^(harvest(?:ed)?|crop(?: year)?|採收期?)(?![a-z])/i],
  ['producer', /^(produc(?:er|ers|ed by)|growers?|farmers?|生產者)(?![a-z])/i],
  ['farm', /^(farm|estate|washing station|station|mill|莊園|處理廠)(?![a-z])/i],
  ['roastDate', /^(roast(?:ed)?(?: date| on)?|烘焙日期?)(?![a-z])/i],
  ['flavor', /^(tasting notes?|flavou?r notes?|notes?|flavou?rs?|風味)(?![a-z])/i],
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
// 豆卡上跟豆子無關的字（SEY 的價格透明表和固定說明），先丟掉才不會被當成欄位
const JUNK = /farm gate|\bF[O0D]B\b|\bDD?P\b|\/\s*KG\b|COP\/CARGA|pric[il]ng|transparen|sey[. ]coffee|cost of ge|place o[f ]|sustainab|inclusion of|specialty coffee/i;
const LOGO = /^[^\w]{0,2}\s?S?SEY[^\w]{0,2}$/i; // 網頁版的辨識常多讀一個引號或點
const lev = (a, b) => { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const q = [i]; for (let k = 1; k <= b.length; k++) q[k] = Math.min(p[k] + 1, q[k - 1] + 1, p[k - 1] + (a[i - 1] !== b[k - 1])); p = q; } return p[b.length]; };
const FUZZY = [['variety', 'VARIETAL'], ['variety', 'VARIETY'], ['process', 'PROCESSING'], ['region', 'REGION'], ['altitude', 'ALTITUDE'], ['harvest', 'HARVEST'], ['producer', 'PRODUCER']];
// 這一行是不是欄位標題；字太小時會認錯一兩個字母（VABIETAL），全大寫的單字差兩個字母以內也算
function labelOf(t) {
  t = String(t || '').trim(); if (JUNK.test(t)) return null;
  const hit = LABELS.find(([, re]) => re.test(t)); if (hit) return hit;
  if (/^[A-Z0-9]{5,11}$/.test(t)) { const f = FUZZY.find(([, w]) => Math.abs(w.length - t.length) <= 1 && lev(t, w) <= 2); if (f) return [f[0], /^.*$/]; }
  return null;
}
const nice = t => /[A-Z]{3}/.test(t) && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s\-/#(])([a-zà-ÿ])/g, (m, p, c) => p + c.toUpperCase()) : t; // 全大寫的英文改成一般寫法，比較好讀
function parseCard(lines) {
  const L = (lines || []).map(l => ({ ...l, t: String(l.t || '').replace(/\s+/g, ' ').trim() })).filter(l => l.t && !JUNK.test(l.t)).sort((a, b) => a.y - b.y || a.x - b.x);
  const o = {}, all = L.map(l => l.t).join('\n');
  L.forEach(l => { l.lab = labelOf(l.t); if (LOGO.test(l.t)) { l.used = true; o.roaster = 'SEY'; } });
  for (const l of L) {
    if (!l.lab) continue; const [k, re] = l.lab; l.used = true;
    let v = l.t.replace(re, '').replace(/^[\s:：\-–—.|/]+/, '').trim();
    if (!v) { // 值不在同一行：先找正下方對齊的（SEY 的標題排成一列、值在下面），再找同一列右邊的，最後找下方有重疊的
      const free = L.filter(x => !x.used && !x.lab), under = x => x.y > l.y && x.y - (l.y + l.h) < l.h * 2.5;
      const col = free.filter(x => under(x) && Math.abs(x.x - l.x) < l.w * .3).sort((a, b) => a.y - b.y)[0];
      const side = free.filter(x => Math.abs((x.y + x.h / 2) - (l.y + l.h / 2)) < Math.max(l.h, x.h) * .6 && x.x > l.x).sort((a, b) => a.x - b.x)[0];
      const below = free.filter(x => under(x) && x.x < l.x + l.w && x.x + x.w > l.x).sort((a, b) => a.y - b.y)[0];
      const hit = col || side || below; if (hit) { hit.used = true; v = hit.t; }
    }
    if (v && !o[k]) o[k] = v;
  }
  if (/\bSEY\b/.test((lines || []).map(l => l.t).join('\n')) && !o.roaster) o.roaster = 'SEY'; // 「SEY.COFFEE」那行雖然被當雜訊濾掉，也算數
  // 名稱：SEY 的名字在左上角第一行；其他豆卡取字明顯最大的一行，沒有就取最上面那行
  const cand = L.filter(l => !l.used && /[A-Za-z一-鿿]{2}/.test(l.t) && l.t.length <= 48 && !/coffee roasters?$/i.test(l.t) && !Object.keys(CN).some(c => c.toLowerCase() === l.t.toLowerCase()));
  const hs = cand.map(l => l.h).sort((a, b) => a - b), tall = cand.filter(l => /[一-鿿]{2}/.test(l.t) || (l.t.match(/[A-Za-z]/g) || []).length >= 4).sort((a, b) => b.h - a.h)[0]; // 圖案誤讀成的短字（像「& oor」）不算
  // SEY 的名字跟右上角的 logo 同一排，比 logo 還高的是照片邊緣誤讀出來的字
  // 裁切時可能帶到上一張卡的邊，所以取跟 logo 最對齊的那行，沒有才退回 logo 那排以下的第一行
  const mid = l => l.y + l.h / 2, logo = L.find(l => LOGO.test(l.t)), top = logo ? cand.filter(l => Math.abs(mid(l) - mid(logo)) < logo.h * 1.5).sort((a, b) => Math.abs(mid(a) - mid(logo)) - Math.abs(mid(b) - mid(logo)))[0] || cand.filter(l => l.y + l.h > logo.y - logo.h)[0] : null;
  // 名字前面黏到卡片邊緣誤讀的符號（像「E :* Harold」），從最後一個符號後面開始取
  if (top) top.t = top.t.replace(/^.*[^\w\s'’.,&#-]+\s+(?=\p{Lu})/u, '');
  const head = o.roaster !== 'SEY' && tall && tall.h > hs[hs.length >> 1] * 1.4 ? tall : o.roaster === 'SEY' && top ? top : cand[0];
  let lot = '', v0 = '';
  if (head) { // 名字下面靠左對齊的幾行：莊園或批次、「品種 - 處理法」、國家
    head.used = true; let last = head;
    for (const l of L.filter(x => !x.used && !x.lab && x.y > head.y)) {
      if (Math.abs(l.x - head.x) > Math.max(head.w, l.w) * .2 || l.y - (last.y + last.h) > last.h * 2.2) continue;
      last = l; const c = Object.keys(CN).find(c => c.toLowerCase() === l.t.toLowerCase());
      if (c) { o.origin ||= CN[c]; l.used = true; break; }
      if (l.t !== l.t.toUpperCase()) break; // 不是全大寫就是內文了
      l.used = true;
      if (proc(l.t)) { o.process ||= proc(l.t); v0 ||= l.t.replace(/\b(white |red |yellow |black )?(washed|natural|honey|anaerobic|carbonic)\b.*$/i, '').replace(/[\s\-–—]+$/, ''); }
      else if (/^(lot\b|#)|\bselection$/i.test(l.t)) lot ||= nice(l.t);
      else o.farm ||= l.t;
    }
  }
  const rest = L.filter(l => !l.used);
  const cs = Object.keys(CN).filter(c => new RegExp('\\b' + c + '\\b', 'i').test(all));
  if (o.origin) { const c = Object.keys(CN).find(c => new RegExp('\\b' + c + '\\b', 'i').test(o.origin)); if (c) o.origin = CN[c]; } else if (cs.length) o.origin = cs.map(c => CN[c]).join('、');
  if (o.process) o.process = proc(o.process) || o.process.slice(0, 40); else if (proc(all)) o.process = proc(all);
  if (!o.variety && v0 && !/\d/.test(v0)) o.variety = v0;
  if (o.altitude) o.altitude = o.altitude.replace(/(?<=\d)[oO]/g, '0').replace(/(?<=\d)[lI]/g, '1');
  const alt = /(\d[\d,.]{2,5})(?:\s*[-–~至]\s*(\d[\d,.]{2,5}))?\s*(?:m\.?a\.?s\.?l\.?|公尺|meters?|m\b)/i.exec(o.altitude || '') || /(\d[\d,.]{2,5})(?:\s*[-–~至]\s*(\d[\d,.]{2,5}))?\s*(?:m\.?a\.?s\.?l\.?|公尺|meters)/i.exec(all);
  if (alt) o.altitude = [alt[1], alt[2]].filter(Boolean).map(x => x.replace(/[,.]/g, '')).join('–'); else if (o.altitude) o.altitude = o.altitude.replace(/[,.](?=\d{3})/g, '').replace(/[^\d–\-~ ]/g, '').trim();
  const rd0 = cardDate(o.roastDate || '') || cardDate(rest.filter(l => /roast|烘/i.test(l.t)).map(l => l.t).join(' ')); if (rd0) o.roastDate = rd0; else delete o.roastDate;
  const g = grams(o.weight || '') || grams(rest.map(l => l.t).filter(t => /^\s*(?:net\b.*)?[\d.]+\s*(?:g|oz|kg)\b/i.test(t)).join(' ')); if (g) o.weight = String(g); else delete o.weight;
  if (!o.harvest) { const h = rest.find(l => /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,? ?20\d\d$/i.test(l.t)); if (h) { h.used = true; o.harvest = h.t; } } // 標題沒認到時，單獨一行的「月份 年」就是採收期
  // 內文：靠左對齊、行距連續的幾行接成一段，「In the cup we find …」那一段的最後就是風味
  const paras = []; for (const l of rest) { const p = paras.find(p => { const z = p[p.length - 1]; return Math.abs(l.x - z.x) < Math.max(l.w, z.w) * .08 && l.y > z.y && l.y - (z.y + z.h) < z.h * 1.6; }); if (p) p.push(l); else paras.push([l]); }
  const story = paras.map(p => p.map(l => l.t).join(' ')).find(t => /in the cup,? we\s+f\w{1,3}\b/i.test(t)) || '';
  if (!o.flavor && story) { const tail = story.replace(/^.*in the cup,? we\s+f\w{1,3}\s+/i, ''); o.flavor = (/^(.+?\band\s+[^.,;，]+)/i.exec(tail) || [0, tail.split(/\.(?:\s|$)/)[0]])[1].replace(/^.*\bprofile of\s+/i, ''); }
  if (o.flavor) o.flavor = o.flavor.replace(/^,?\s*we find\s+/i, '').replace(/\.\s*$/, '');
  if (o.flavor) o.flavor = o.flavor.split(/\s*[,.;、，·•|/]\s*|\s+and\s+/i).map(x => x.replace(/^and\s+/i, '').trim()).filter(Boolean).slice(0, 8).join('、');
  if (/\bdecaf|低因/i.test(all)) o.decaf = true;
  if (head) head.t = head.t.replace(/^[^\p{L}\p{N}]+/u, ''); // 名字前面誤讀出來的符號
  o.name = o.producer || head?.t || '';
  if (!o.producer && o.roaster === 'SEY' && head) o.producer = head.t; // SEY 的豆卡，名字就是生產者
  for (const k of ['name', 'producer', 'farm', 'region', 'variety']) if (o[k]) o[k] = nice(o[k]);
  if (lot && o.name) o.name += ' ' + lot;
  if (o.name && o.variety && o.name.length + o.variety.length < 44 && !o.name.includes(o.variety)) o.name += ' ' + o.variety.split(/[,、/]/)[0].trim();
  o.notes = story || '豆卡原文：\n' + all;
  for (const k in o) if (o[k] === '' || o[k] == null) delete o[k];
  return o;
}
// 一張照片裡有好幾張豆卡時，把文字依卡片分組。同一家的豆卡版面相同：每張都有的東西（SEY 標誌、REGION、HARVEST…）
// 出現幾次就是幾張；再用「這些東西之間的相對位置每張都一樣」把它們配成一張一張，得到每張卡的範圍，其他文字歸到最近的那張。
// 版面沒有重複的東西時（例如不同烘豆商的卡）分不出來，會當成一張。
// 排成格子的豆卡：用每張卡的 SEY 標誌排出行和列，某一格沒有標誌（太糊、第一段讀不到字）就照其他卡的位置和大小把那一格裁出來
function gridGaps(lines, groups, pad = 0) {
  const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  const logos = lines.filter(l => LOGO.test(String(l.t).trim())), boxes = [];
  for (const l of logos) { const g = groups.find(g => g.includes(l)); if (g) boxes.push({ l, x0: Math.min(...g.map(z => z.x)), y0: Math.min(...g.map(z => z.y)), x1: Math.max(...g.map(z => z.x + z.w)), y1: Math.max(...g.map(z => z.y + z.h)) }); }
  if (boxes.length < 3) return [];
  const W = med(boxes.map(b => b.x1 - b.x0)), H = med(boxes.map(b => b.y1 - b.y0)), dx = med(boxes.map(b => b.x0 - b.l.x)), dy = med(boxes.map(b => b.y0 - b.l.y));
  const clus = (vs, tol) => { const c = []; for (const v of [...vs].sort((a, b) => a - b)) { const k = c.find(k => Math.abs(med(k) - v) < tol); if (k) k.push(v); else c.push([v]); } return c.map(med); };
  const cols = clus(logos.map(l => l.x), W * .4), rows = clus(logos.map(l => l.y), H * .4), out = [];
  const apart = (a, d) => a.every((v, i) => !i || v - a[i - 1] > d * .75); // 真的排成格子時，相鄰兩列（行）至少隔一張卡；交錯擺的就不算
  if (cols.length < 2 || rows.length < 2 || cols.length * rows.length > 12 || logos.length >= cols.length * rows.length || !apart(cols, W) || !apart(rows, H)) return [];
  for (const y of rows) for (const x of cols) {
    if (logos.some(l => Math.abs(l.x - x) < W * .4 && Math.abs(l.y - y) < H * .4)) continue;
    const x0 = Math.max(0, x + dx - pad), y0 = Math.max(0, y + dy - pad), x1 = Math.min(1, x + dx + W + pad), y1 = Math.min(1, y + dy + H + pad);
    if (x1 - x0 > W * .5 && y1 - y0 > H * .5) out.push([x0, y0, x1 - x0, y1 - y0]); // 大半在照片外的就算了
  }
  return out;
}
// 豆卡排成格子時（logo 排成幾列幾行），直接找卡和卡之間的空隙來切：網頁版的 Tesseract 常漏掉很多標題，數標題分不出來，
// 但 logo 幾乎都認得到，就算少了幾個，同一行、同一列的其他 logo 也撐得起格子
function gridSplit(L) {
  const logos = L.filter(l => LOGO.test(String(l.t).trim())); if (logos.length < 2) return null;
  const clus = (vs, tol) => { const c = []; for (const v of [...vs].sort((a, b) => a - b)) { const k = c.find(k => v - k[k.length - 1] < tol); if (k) k.push(v); else c.push([v]); } return c; };
  // 整排的 logo 都沒認到時（手機照片常整排漏掉），用行距把格子補齊：行距從 logo 或每張卡都有的標題（REGION、HARVEST…）排出的行算，
  // 最後一排 logo 下面還有一大段字（超過一張卡高）就再加一排；logo 在卡的右上角，所以往下、往左會延伸將近一整張卡，往上、往右不會
  const kinds = [logos, ...Object.values(L.reduce((m, l) => { const k = labelOf(String(l.t).trim())?.[0]; if (k) (m[k] ||= []).push(l); return m; }, {}))];
  // 行距：每一種東西（logo、各個標題）自己排出的行之間最小的間隔，取各種的中位數；內文裡碰巧讀到的字會亂掉一兩種，中位數不受影響
  const step = f => { const d = kinds.map(a => { const m = clus(a.map(f), .08).map(k => k[k.length >> 1]); return Math.min(...m.slice(1).map((v, i) => v - m[i])); }).filter(v => v >= .1 && v < 1).sort((a, b) => a - b); return d.length ? d[d.length >> 1] : 0; };
  const grow = (cs, s, f, lo, hi) => {
    if (s < .1) return cs; const v = L.map(f), n = x => v.filter(x).length >= 3;
    for (let i = 1; i < cs.length; i++) if (cs[i] - cs[i - 1] > s * 1.6) cs.splice(i, 0, cs[i - 1] + s);
    while (cs.length < 6 && n(x => x > cs[cs.length - 1] + s * hi)) cs.push(cs[cs.length - 1] + s);
    while (cs.length < 6 && n(x => x < cs[0] - s * lo)) cs.unshift(cs[0] - s);
    return cs;
  };
  const cx = l => l.x + l.w / 2, cy = l => l.y + l.h / 2, m = k => k[k.length >> 1];
  const cols = grow(clus(logos.map(cx), .08).map(m), step(cx), cx, 1.05, .6), rows = grow(clus(logos.map(cy), .08).map(m), step(cy), cy, .6, 1.05);
  if (cols.length * rows.length < 2 || cols.length * rows.length > 12 || logos.length * 3 < cols.length * rows.length) return null;
  // 兩個 logo 中間：找被最少行字跨過、而且最寬的那段空隙，取它的中間
  const cut = (a, b, lo, hi) => { let best = null, run = null; for (let v = a + .005; v < b; v += .002) { const c = L.filter(l => lo(l) < v && v < hi(l)).length; if (!run || c !== run.c || v - run.e > .003) run = { c, s: v, e: v }; else run.e = v; if (!best || c < best.c || (c === best.c && run.e - run.s > best.e - best.s)) best = { ...run }; } return (best.s + best.e) / 2; };
  const edges = (cs, lo, hi) => [-1, ...cs.slice(1).map((c, i) => cut(cs[i], c, lo, hi)), 2];
  const X = edges(cols, l => l.x, l => l.x + l.w), Y = edges(rows, l => l.y, l => l.y + l.h), cell = Array.from({ length: cols.length * rows.length }, () => []);
  for (const l of L) { const cx = l.x + l.w / 2, cy = l.y + l.h / 2, i = X.findIndex((x, k) => cx >= x && cx < X[k + 1]), j = Y.findIndex((y, k) => cy >= y && cy < Y[k + 1]); cell[j * cols.length + i].push(l); }
  // 每格記下整格的範圍：第二段照整格裁，字讀得少的那張也不會只裁到一角
  cell.forEach((g, k) => { const i = k % cols.length, j = (k - i) / cols.length; g.box = [Math.max(0, X[i]), Math.max(0, Y[j]), Math.min(1, X[i + 1]), Math.min(1, Y[j + 1])]; });
  return cell.filter(g => g.length);
}
function splitCards(lines, ratio = 1) {
  const L = (lines || []).filter(l => String(l.t || '').trim()), at = l => [l.x * ratio, l.y + l.h / 2];
  const box = g => { const x0 = Math.min(...g.map(l => l.x)), y0 = Math.min(...g.map(l => l.y)); return { x0, y0, x1: Math.max(...g.map(l => l.x + l.w)), y1: Math.max(...g.map(l => l.y + l.h)) }; };
  const far = (l, b) => { const cx = l.x + l.w / 2, cy = l.y + l.h / 2; return Math.hypot(Math.max(b.x0 - cx, 0, cx - b.x1) * ratio, Math.max(b.y0 - cy, 0, cy - b.y1)); };
  const gr = gridSplit(L); if (gr?.length > 1) return gr;
  const sets = {}; L.forEach(l => { const k = LOGO.test(String(l.t).trim()) ? '@logo' : labelOf(l.t)?.[0]; if (k) (sets[k] ||= []).push(l); });
  // 幾張卡：取出現最多次的那種東西的次數，但要有另一種東西也出現差不多次（最多少一次）才算數。
  // 字被反光蓋掉時某些標題會少認到一個，所以不能要求每種都一樣多
  const cnt = Object.values(sets).map(a => a.length).sort((a, b) => b - a), n = cnt.find((c, i) => c >= 2 && cnt.some((d, k) => k !== i && d >= Math.max(2, c - 1))) || 0;
  if (n < 2) return [L];
  let gs;
  {
    const key = Object.keys(sets).find(k => sets[k].length === n), P = sets[key].map(at), tol = .06; gs = sets[key].map(l => [l]);
    for (const k in sets) {
      if (k === key || sets[k].length < 2 || sets[k].length > n + 1) continue;
      const Q = sets[k].map(at), ds = P.flatMap(p => Q.map(q => [q[0] - p[0], q[1] - p[1]]));
      const d = ds.map(d => [ds.filter(e => Math.hypot(e[0] - d[0], e[1] - d[1]) < tol).length, -Math.hypot(d[0], d[1]), d]).sort((a, b) => b[0] - a[0] || b[1] - a[1])[0][2]; // 出現最多次的相對位置
      Q.forEach((q, j) => { const [e, i] = P.map((p, i) => [Math.hypot(q[0] - p[0] - d[0], q[1] - p[1] - d[1]), i]).sort((a, b) => a[0] - b[0])[0]; if (e < tol * 1.5) gs[i].push(sets[k][j]); else { P.push([q[0] - d[0], q[1] - d[1]]); gs.push([sets[k][j]]); } }); // 對不到任何一張：那張卡的「基準」沒被認到，照相對位置補一張
    }
    gs = gs.filter((g, i) => i < n || g.length >= 2); // 補出來的卡至少要有兩樣東西對得上，免得認錯一個字就多出一張
  }
  const has = new Set(gs.flat()); let rest = L.filter(l => !has.has(l));
  while (rest.length) { const [, l, g] = rest.map(l => { const [d, g] = gs.map(g => [far(l, box(g)), g]).sort((a, b) => a[0] - b[0])[0]; return [d, l, g]; }).sort((a, b) => a[0] - b[0])[0]; g.push(l); rest = rest.filter(x => x !== l); } // 從最近的開始歸，卡片範圍會慢慢長大
  return gs.sort((a, b) => { const A = box(a), B = box(b); return Math.abs(A.y0 - B.y0) > (A.y1 - A.y0) * .5 ? A.y0 - B.y0 : A.x0 - B.x0; });
}
// 照片先縮到長邊 3600px 再辨識：一張照片拍好幾張豆卡時字很小，縮太多會認不出來（cloud.js 也有 shrink，名字不能重複）
async function scanShrink(file) {
  const u = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
    const k = Math.min(1, 3600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); ratio = img.naturalWidth / img.naturalHeight;
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(u); }
}
let scanId = 0, picker, ratio = 1, scanSub = '', full = null; // full：縮好的整張照片，網頁版第二段從這裡裁
/* ---------- 網頁版的文字辨識（Tesseract） ---------- */
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let tess = null, tessMsg = '';
const tessWorker = () => tess ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = TESS; s.onload = ok; s.onerror = no; document.head.append(s); })
  .then(() => Tesseract.createWorker('eng', 1, { logger: m => { if (m.status === 'recognizing text' && tessMsg) toast(`${tessMsg} ${Math.round(m.progress * 100)}%`); } }))
  .catch(e => { tess = null; throw e; });
const fit = (src, sx, sy, sw, sh, max, up = 1) => { const k = Math.min(up, max / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height); return c; };
// 淺色卡配白字（像淺藍底）Tesseract 常整張讀不出來：把夠亮、沒什麼顏色的點（白字）塗黑，其他塗白
const inkify = c => {
  const x = c.getContext('2d'), im = x.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.min(d[i], d[i + 1], d[i + 2]) > 170 ? 0 : 255;
  x.putImageData(im, 0, 0); return c;
};
const readLines = async (w, c, map) => { // 跟 App 回傳的格式一樣：{ t, x, y, w, h }，以左上角為原點、0–1 的比例
  const { data } = await w.recognize(c, {}, { blocks: true }), out = [];
  const put = ws => { // 一段字：太糊（信心低）或沒有字母數字的就丟掉
    const t = ws.map(x => x.text).join(' ').replace(/\s+/g, ' ').trim(), cf = ws.reduce((a, x) => a + x.confidence, 0) / ws.length; if (!t || cf < 40 || !/[\p{L}\p{N}]{2}/u.test(t)) return;
    const x0 = Math.min(...ws.map(x => x.bbox.x0)), y0 = Math.min(...ws.map(x => x.bbox.y0)), x1 = Math.max(...ws.map(x => x.bbox.x1)), y1 = Math.max(...ws.map(x => x.bbox.y1));
    out.push(map({ t, x: x0 / c.width, y: y0 / c.height, w: (x1 - x0) / c.width, h: (y1 - y0) / c.height }));
  };
  // Tesseract 會把並排兩張卡的同一行接成一長串；字和字之間空很大就切開，才跟 App 的一行一行一樣
  for (const b of data.blocks || []) for (const p of b.paragraphs) for (const l of p.lines) {
    const ws = (l.words || []).filter(x => x.text.trim()), hs = ws.map(x => x.bbox.y1 - x.bbox.y0).sort((a, b) => a - b), h = hs[hs.length >> 1] || 0; let seg = [];
    for (const x of ws) { const p = seg[seg.length - 1]; if (p && (x.bbox.x0 - p.bbox.x1 > h * 1.2 || Math.abs((x.bbox.y0 + x.bbox.y1) - (p.bbox.y0 + p.bbox.y1)) > h * 1.4)) { put(seg); seg = []; } seg.push(x); }
    if (seg.length) put(seg);
  }
  return out;
};
async function webOcr({ id, crops }) {
  try {
    if (!tess) toast('第一次使用要下載辨識工具，請稍等…');
    const w = await tessWorker();
    if (!crops) { tessMsg = '辨識中…'; return kakaOcr(id, await readLines(w, fit(full, 0, 0, full.width, full.height, 2400), l => l)); }
    const all = [];
    for (const [i, [x, y, cw, ch]] of crops.entries()) { // 每張卡各自裁下來放大（最多 3 倍）再讀一次，座標換回整張照片
      if (id !== scanId) return; tessMsg = `仔細辨識第 ${i + 1}/${crops.length} 張…`;
      const c = up => fit(full, x * full.width, y * full.height, cw * full.width, ch * full.height, 2200, up), map = l => ({ ...l, x: x + l.x * cw, y: y + l.y * ch, w: l.w * cw, h: l.h * ch, c: i });
      // 某一張讀到一半出錯（手機記憶體不夠之類）就跳過那張，其他張照樣用
      let got = await readLines(w, c(3), map).catch(() => []);
      // 整理不出一張卡（讀到的是一堆亂碼也算）：有的卡放大反而讀不到，先用原尺寸再讀一次，還是不行就只留白字再試；整理得出卡的優先，再比行數
      const score = z => (good([z]).length ? 1e4 : 0) + z.length;
      for (const f of [() => c(1), () => inkify(c(3))]) { if (score(got) >= 1e4 || id !== scanId) break; const alt = await readLines(w, f(), map).catch(() => []); if (score(alt) > score(got)) got = alt; }
      all.push(...got);
    }
    kakaOcr(id, all);
  } catch { tessMsg = ''; if (id !== scanId) return; if (crops) kakaOcr(id, []); else toast('辨識工具載入失敗，請確認網路後再試一次'); }
  finally { tessMsg = ''; }
}
const ocrPost = m => native() ? webkit.messageHandlers.ocr.postMessage(m.crops ? m : { id: m.id, data: full.toDataURL('image/jpeg', .85).split(',')[1] }) : webOcr(m);
// 從訂閱頁拍的：豆子記在那個訂閱底下，收到日填今天，價錢和重量沿用訂閱的設定（跟按「收到了」一樣）
const subExtra = o => { const s = scanSub && typeof subBy === 'function' && subBy(scanSub); return s ? { sub: s.id, got: day(new Date()), ...(perBag(s) === '' ? {} : { price: String(perBag(s)) }), ...(o.weight || !s.weight ? {} : { weight: s.weight }) } : {}; };
A.scanBean = v => {
  if (draft?.kind === 'brew') return toast('請先存好或取消目前的咖啡紀錄');
  scanSub = typeof v === 'string' ? v : '';
  picker?.remove(); // 不在頁面上的 input 在 App 裡收不到選好照片的通知，所以要真的放進頁面
  const f = picker = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;opacity:0';
  f.oncancel = () => f.remove();
  f.onchange = async () => {
    const file = f.files?.[0]; f.remove(); if (!file) return;
    toast('辨識中…'); clearTimeout(stage?.timer); stage = null;
    try { full = await scanShrink(file); ocrPost({ id: ++scanId }); } catch { toast('照片讀不到，請再試一次'); }
  };
  document.body.append(f); f.click();
};
let stage = null; // 好幾張卡時的第二段：{ groups: 第一段分好的每張卡, timer }
const addMany = many => { // 好幾張：列出來確認後一次加入，之後可以點進去各自修改。同名的舊豆子超過 30 天就當成新的一包
  const recent = b => typeof gotOf !== 'function' || !gotOf(b) || Date.now() - new Date(gotOf(b)) < 30 * 864e5, old = new Set(db.beans.filter(recent).map(b => b.name + '|' + (b.roastDate || ''))), add = many.filter(o => !old.has(o.name + '|' + (o.roastDate || ''))), dup = many.length - add.length;
  if (!add.length) return toast('這幾張豆卡都已經加過了');
  if (!confirm(`讀到 ${many.length} 張豆卡${dup ? `（${dup} 張已經加過，會略過）` : ''}：\n${add.map((o, i) => `${i + 1}. ${o.name}`).join('\n')}\n\n要全部加入豆子嗎？加入後可以點進去修改。`)) return;
  const prev = db.beans, made = add.map(o => ({ id: uid(), ...o, ...subExtra(o) })); db.beans = [...made, ...prev];
  if (!save()) { db.beans = prev; return; }
  if (scanSub && view.p === 'subs') render(false); else go('beans');
  toast(`已加入 ${add.length} 包豆子`, unAdd(made.map(n => n.id), () => render(false)));
};
const good = gs => gs.map(parseCard).filter(o => o.name && Object.keys(o).length > 3);
globalThis.kakaOcr = (id, lines) => {
  if (id !== scanId) return;
  if (stage) { // 第二段回來了：每行已經標好是第幾張（c）。某張放大後反而讀不到東西就用第一段的結果
    const { groups, timer } = stage; stage = null; clearTimeout(timer);
    // 一個框裡如果還夾著兩張卡就再分一次；框有重疊時同一張可能讀到兩次，同名的只留欄位多的
    // 照格子裁的一格就是一張，不再切；單獨重讀的那格能整理成一張卡就用它，第一段的格子常混到旁邊的字，行數多不代表比較準
    const fine = groups.flatMap((g, i) => { const z = (Array.isArray(lines) ? lines : []).filter(l => l.c === i), u = (g.box ? good([z]).length : z.length >= g.length * .6) ? z : g, s = g.box ? [u] : splitCards(u, ratio); return s.length > 1 ? s : [u]; });
    // 照格子裁的不會重疊，不同張剛好認成同名也要留著
    const best = new Map(); for (const [j, o] of good(fine).entries()) { if (groups[0].box) { best.set(j, o); continue; } const k = o.name.toLowerCase(), b = best.get(k); if (!b || Object.keys(o).length > Object.keys(b).length) best.set(k, o); }
    return addMany([...best.values()]);
  }
  if (!Array.isArray(lines) || !lines.length) return toast('看不出文字，靠近一點、亮一點再拍一次');
  const groups = splitCards(lines, ratio);
  if (groups.length > 1 && good(groups).length > 1) {
    // 好幾張同框時字很小：請 App 把每張卡各自裁下來放大再辨識一次，準很多。舊版 App 不會回應，等不到就用第一段的結果
    const pad = .012, crops = groups.map(g => { if (g.box) { const [a, b, c, d] = g.box; return [a, b, c - a, d - b]; } const x0 = Math.max(0, Math.min(...g.map(l => l.x)) - pad), y0 = Math.max(0, Math.min(...g.map(l => l.y)) - pad * ratio); return [x0, y0, Math.min(1, Math.max(...g.map(l => l.x + l.w)) + pad) - x0, Math.min(1, Math.max(...g.map(l => l.y + l.h)) + pad * ratio) - y0]; });
    const gaps = groups[0].box ? [] : gridGaps(lines, groups, pad); crops.push(...gaps); // 格子裡缺的那幾格也裁下來試試，第一段沒有它的字，所以後備是空的
    // 網頁版在手機上一張張慢慢讀可能要好幾分鐘，但一定會回來（讀失敗也會），所以不設時限；只有 App 要防舊版不回應
    const my = ++scanId; stage = { groups: [...groups, ...gaps.map(() => [])], timer: native() ? setTimeout(() => { if (scanId === my && stage) { stage = null; scanId++; addMany(good(groups)); } }, 20000) : 0 };
    toast(`找到 ${crops.length} 張豆卡，仔細辨識中…`);
    try { ocrPost({ id: my, crops }); } catch { clearTimeout(stage.timer); stage = null; addMany(good(groups)); }
    return;
  }
  const o = parseCard(lines); start('bean', { id: uid(), ...o, ...subExtra(o) }); draft.was = ''; saveDraft(); // 掃出來的內容算「改過」，取消時會先問
  toast(o.name ? '已填好，請檢查後儲存' : '只讀到部分文字，請補上名稱');
};
{ const beans0 = PAGES.beans; PAGES.beans = () => { const h = beans0(), b = '<button class="pri" data-a="newBean">'; return canScan() ? h.replace(b, '<span class="row" style="gap:8px"><button data-a="scanBean">拍豆卡</button>' + b).replace('新增</button></div>', '新增</button></span></div>') : h; }; }
