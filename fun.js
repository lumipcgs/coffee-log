'use strict';
/* 地震特效與小彩蛋 */
const QKEY = 'coffeelog.noquake';
const calmDown = () => still.matches || read(QKEY, false) === true;
const buzz = p => { try { navigator.vibrate?.(p); } catch { } };
// 震度 1–7：越大晃得越兇越久，最後慢慢停
function quake(n) {
  if (calmDown()) return; const ms = 180 + n * 170, steps = Math.round(ms / 45), r = k => (Math.random() * 2 - 1) * k, els = [$('#app'), $('#nav'), document.querySelector('#sheet.show .body')].filter(Boolean);
  for (const e of els) {
    const f = [...Array(steps + 1)].map((_, i) => { const k = i && i < steps ? n * 2.2 * (1 - i / steps) ** .8 : 0; return { transform: `translate(${r(k)}px,${r(k)}px) rotate(${r(k * .01)}deg)` }; });
    e.animate(f, { duration: ms, easing: 'linear', composite: 'add' });
  }
  buzz(n > 4 ? [60, 30, 90, 30, 140] : 20 + n * 10);
}
// 咖啡噴出去，濺在畫面上再流下來
function splash(x, y, n = 46) {
  if (calmDown()) return; const box = document.createElement('div'); box.className = 'splash'; box.setAttribute('aria-hidden', 'true'); const C = ['#3a2015', '#6b3a22', '#a86d3f', '#241209'];
  for (let i = 0; i < n; i++) {
    const d = document.createElement('i'), a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 300, z = 5 + Math.random() * 20, dx = Math.cos(a) * v, dy = Math.sin(a) * v - 80; d.style.cssText = `left:${x}px;top:${y}px;width:${z}px;height:${z}px;background:${C[i % 4]}`; box.append(d);
    d.animate([{ transform: 'translate(-50%,-50%) scale(.3)' }, { transform: `translate(${dx}px,${dy}px) scale(1)`, offset: .25, easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: `translate(${dx * 1.15}px,${dy + 40}px) scale(1,1.6)`, opacity: 1, offset: .55 }, { transform: `translate(${dx * 1.15}px,${dy + innerHeight}px) scale(.8,2.4)`, opacity: .6 }], { duration: 1300 + Math.random() * 600, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'both' });
  }
  document.body.append(box); setTimeout(() => box.remove(), 2000);
}
// 統計：倒到滿還不放手，杯子就爆了
const BOOM = ['爆了。這杯不算', '說過倒到差不多就好', '杯子：我盡力了', '滿出來了，誰要擦'];
function cupBoom(c) {
  const r = c.getBoundingClientRect(); splash(r.left + r.width / 2, r.top + r.height / 2); quake(7); toast(BOOM[Math.floor(Math.random() * BOOM.length)]);
  if (!calmDown()) c.animate([{ transform: 'scale(1.3)', opacity: 1 }, { transform: 'scale(1.9)', opacity: 0, offset: .18 }, { transform: 'scale(0)', opacity: 0, offset: .75 }, { transform: 'scale(1)', opacity: 1 }], { duration: 1600, easing: 'ease-out' });
}
const LV = ['', '咖啡震度 1', '咖啡震度 2', '咖啡震度 3', '咖啡震度 4，豆子在跳', '咖啡震度 5，杯子在晃', '咖啡震度 6，快扶好手沖壺', '咖啡震度 7，全部重沖'];
let taps = 0, tapAt = 0, tapOn = '';
const tapped = k => { const t = Date.now(); taps = tapOn === k && t - tapAt < 900 ? taps + 1 : 1; tapOn = k; tapAt = t; return taps; };
// 紀錄頁：標籤被震落，再彈回來
function tumble() {
  quake(6); toast('震落了，自己會回去'); if (calmDown()) return;
  [...document.querySelectorAll('#list>*')].filter(e => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }).forEach((e, i) => e.animate([{ transform: 'none' }, { transform: `translate(${(Math.random() - .5) * 120}px,${innerHeight}px) rotate(${(Math.random() - .5) * 70}deg)`, offset: .45, easing: 'cubic-bezier(.2,1.3,.4,1)' }, { transform: 'none' }], { duration: 1900, delay: i * 55, easing: 'cubic-bezier(.6,0,.9,.5)' }));
}
document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('.pd')) return quake(3);
  if (t.closest('[data-a=rate]')?.dataset.v === '5') { quake(2); return; }
  if (t.closest('.vnum')) { const n = Math.min(7, tapped('v')); quake(n); toast(LV[n] + (calmDown() ? '（特效已關）' : '')); if (n === 7) { splash(innerWidth / 2, innerHeight / 2, 60); taps = 0; } return; }
  if (view.p === 'log' && t.closest('.top h1') && tapped('d') === 5) { taps = 0; tumble(); }
});
document.addEventListener('change', e => { if (e.target.id === 'setquake') { put(QKEY, !e.target.checked); if (e.target.checked) quake(4); } });
// 換語言會重新載入，回到設定頁
try { if (sessionStorage.getItem('coffeelog.goset')) { sessionStorage.removeItem('coffeelog.goset'); view = { p: 'set' }; render(); } } catch { }
