'use strict';
/* 語言切換：畫面一律先產生中文，其他語言在顯示前換掉。資料本身不變。字典在 lang-*.js，只載入選的那個。 */
const LKEY = 'coffeelog.lang', LANGS = [['zh', '中文'], ['en', 'English'], ['ja', '日本語'], ['hi', 'हिन्दी']];
const lang = (() => { try { const v = JSON.parse(localStorage.getItem('coffeelog.lang')); return LANGS.some(l => l[0] === v) ? v : 'zh'; } catch { return 'zh'; } })();
let tr = s => s;
if (lang !== 'zh') document.write(`<script src="lang-${lang}.js"><\/script>`);
// 一行一條：中文|譯文。# 是數字，{} 是任意文字，依序填入
function startLang(title, sep, WX, DICT) {
  const CJK = /[\u3400-\u9fff，]/, SP = s => s.replace(/[\s\u3000]+/g, ' ').trim(), exact = new Map(), pats = [], own = k => Object.prototype.hasOwnProperty.call(WX, k);
  for (const l of DICT.trim().split('\n')) { const i = l.indexOf('|'), z = l.slice(0, i), e = l.slice(i + 1); if (/#|\{\}/.test(z)) pats.push([new RegExp('^' + z.replace(/[.*+?^$()|[\]\\\/]/g, '\\$&').replace(/ /g, ' ?').replace(/#/g, '([\\d.,:–-]+)').replace(/\{\}/g, '(.*?)') + '$'), e, z.length]); else exact.set(z, e); }
  pats.sort((a, b) => b[2] - a[2]);
  const part = g => exact.get(g) ?? (/[、，]|前$|^戰/.test(g) ? tr(g) : g);
  const one = t => {
    const x = exact.get(t); if (x !== undefined) return x;
    for (const [re, e] of pats) { const m = re.exec(t); if (!m) continue; let i = 1; const r = e.replace(/#|\{\}/g, () => { const g = m[i++] ?? ''; return CJK.test(g) && g !== t ? part(g) : g; }); return lang !== 'en' ? r : /^1 [a-z]+s\b/.test(r) ? r.replace(/^1 ([a-z]+)s\b/, '1 $1').replace('1 people', '1 person') : r.replace(/^1 people/, '1 person'); }
  };
  const memo = new Map();
  const calc = s => {
    if (!/[\u3400-\u9fff]/.test(s)) return s.replace(/，/g, sep[0]);
    let t = SP(s); const x = one(t); if (x !== undefined) return x;
    // 「臺北市　晴 22°C」這種有溫度的天氣
    const w = s.replace(/([\u3400-\u9fff]+)(?= ?-?\d+ ?°)/g, (m, k) => own(k) ? WX[k] : m).replace(/濕度 ?\d+%/g, m => one(SP(m)) ?? m); if (w !== s) return w.replace(/\u3000/g, sep[2]);
    // 幾段接在一起的短句，逐段換
    if (/[，、　：]/.test(t = s.trim()) && s.length < 80 && !/[。！？]/.test(s)) { let hit = 0; const r = t.split(/([，、\u3000：])/).map((p, i) => { if (i % 2) return p === '，' || p === '、' ? sep[0] : p === '：' ? sep[1] : sep[2]; const q = one(SP(p)); if (q !== undefined) hit++; return q ?? p; }).join(''); if (hit) return r; }
    return s;
  };
  tr = s => { if (!CJK.test(s)) return s; let r = memo.get(s); if (r === undefined) { r = calc(s); if (r !== s) r = s.match(/^\s*/)[0] + r + s.match(/\s*$/)[0]; if (memo.size > 3000) memo.clear(); memo.set(s, r); } return r; };
  // 別人或自己寫的字不翻
  const RAW = '.pn,.say,.nt,.bb>p,.cm p,.cm b,.sn,textarea,script,style', ATTR = ['aria-label', 'placeholder', 'title', 'alt'];
  const done = new WeakMap(); // 日文也有漢字，翻過的不要再翻
  const text = n => { const s = n.data; if (!CJK.test(s) || done.get(n) === s || n.parentElement?.closest(RAW)) return; const p = n.parentElement; if (p?.tagName === 'OPTION' && !p.hasAttribute('value')) p.value = s; const r = tr(s); if (r !== s) { done.set(n, r); n.data = r; } };
  const attrs = e => { for (const a of ATTR) { const v = e.getAttribute(a); const d = done.get(e) || done.set(e, {}).get(e); if (v && CJK.test(v) && d[a] !== v) { const r = tr(v); if (r !== v) { d[a] = r; e.setAttribute(a, r); } } } };
  const walk = n => { if (n.nodeType === 3) return text(n); if (n.nodeType !== 1) return; attrs(n); n.querySelectorAll('[aria-label],[placeholder],[title],[alt]').forEach(attrs); const w = document.createTreeWalker(n, 4); for (let x; x = w.nextNode();) text(x); };
  new MutationObserver(l => { for (const m of l) { if (m.type === 'characterData') text(m.target); else if (m.type === 'attributes') attrs(m.target); else m.addedNodes.forEach(walk); } }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
  document.documentElement.lang = lang; document.title = title; walk(document.body);
  for (const k of ['confirm', 'prompt', 'alert']) { const f = window[k].bind(window); window[k] = (s, ...a) => f(tr(String(s ?? '')), ...a); }
}
