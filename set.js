'use strict';
/* 設定、使用說明 */
const VER = '1.1.1.87'; // 對外版本號；sw.js 的 V 另外每次加一
const CREDITS = ['Ian Lin'];
const HKEY = 'coffeelog.noclub';
const GEAR_I = ico('<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>');
const setBtn = () => `<button class="gearb" data-go="set" aria-label="設定">${GEAR_I}</button>`;
const club0 = clubBlock; clubBlock = () => read(HKEY, false) === true ? '<div id="club" hidden></div>' : club0();
const line = (n, s, act, attr = '') => `<button class="sl" ${act}${attr}><span><b>${n}</b>${s ? `<small>${s}</small>` : ''}</span>${ico('<path d="M9 5l7 7-7 7"/>')}</button>`;
const tog = (id, n, s, on) => `<label class="sl"><span><b>${n}</b>${s ? `<small>${s}</small>` : ''}</span><input type="checkbox" id="${id}" ${on ? 'checked' : ''}></label>`;
function setPage() {
  const in1 = cloudOn && me(), l = theme === 'auto' ? '自動' : themeNow()[1];
  return `<button class="link" data-go="log">‹ 紀錄</button><h1>設定</h1>
  <div class="sg">${line('使用說明', '', 'data-go="help"')}</div>
  <h2>顯示</h2><div class="sg"><div class="sl"><span><b>語言</b></span><div class="sw2 lgs" role="group" aria-label="語言">${LANGS.map(([v, n]) => `<button data-a="lang" data-v="${v}" class="${lang === v ? 'on' : ''}" aria-pressed="${lang === v}" lang="${v}">${n}</button>`).join('')}</div></div>${line('外觀', esc(l), 'data-a="looks"')}<div class="sl"><span><b>紀錄顯示方式</b></span><div class="sw2" role="group" aria-label="紀錄顯示方式">${[['label', '標籤'], ['rows', '清單']].map(([v, n]) => `<button data-a="mode" data-v="${v}" class="${mode === v ? 'on' : ''}" aria-pressed="${mode === v}">${n}</button>`).join('')}</div></div>${cloudOn ? tog('setclub', '顯示台大咖啡社', '紀錄頁的批鬥區塊', read(HKEY, false) !== true) : ''}${tog('setquake', '地震特效', '晃動和小彩蛋', read('coffeelog.noquake', false) !== true)}</div>
  <h2>地點與天氣</h2><div class="sg">${tog('geo', '每次記錄自動填入', '用 GPS，只記行政區', geoOn())}${in1 ? line('好友位置分享', sharing() ? '分享中' : '沒有分享', 'data-go="friends"') : ''}</div>
  <h2>帳號</h2><div class="sg">${!cloudOn ? '' : in1 ? line('個人檔案', esc(me().name), 'data-go="me"') + line('立即備份到雲端', `<span id="cloud">${cloudText()}</span>`, 'data-a="syncNow"') : line('登入或註冊', '雲端備份、朋友、對戰', 'data-go="friends"')}</div>
  <h2>資料</h2><div class="sg">${line('匯出備份', `${db.brews.length} 筆紀錄，${db.beans.length} 包豆子`, 'data-a="export"')}${line('匯入備份', '', 'data-a="import"')}${line('匯出 CSV', '可用試算表打開', 'data-a="csv"')}<input id="file" type="file" accept=".json,application/json" hidden></div>
  <h2>關於</h2><div class="sg">${line('檢查更新', `<span id="ver">目前 v${VER}</span>`, 'data-a="upd"')}</div>
  <h2>贊助</h2><div class="sg">${line('贊助製作者', '可以用 LINE Pay', 'data-a="sponsor"')}</div>
  <h2>Contributors</h2><div class="sg">${CREDITS.map(n => `<div class="sl"><span><b>${n}</b></span></div>`).join('')}</div><p class="mute num vnum">咖咖地圖 v${VER}</p>`;
}
A.sponsor = () => openSheet('<div class="sb rs"><h1>贊助製作者</h1><p>咖咖地圖可以贊助，用 LINE Pay 就行。</p><p class="mute">想請 Ian Lin 喝杯咖啡，直接跟製作者說一聲。</p></div>');
const HELP = [
  ['裝到手機', ['用 iPhone 的 Safari 打開網址，按分享，選「加入主畫面」。', '看到舊畫面時，到設定按「檢查更新」。']],
  ['記一杯', ['按右下角的＋，選「自己沖」或「外面喝」。', '濾杯可以按「＋ 自己加」，選到自己加的就能從清單移除。', '計時、沖煮台和風味在「更多」。想全部攤開，到設定打開「專業模式」。', '沖煮台：點粉量、水量或水溫，左右滑刻度調整。', '按「開始沖」計時，每次注水按「記錄注水」，按「沖好了」停止。', '沒用計時也沒關係，點一下時間就能直接輸入。', '沖好後會印出紙條，按紙條就能儲存。']],
  ['找以前的紀錄', ['點標籤看整張，往下拉可以放回去。', '把標籤往左滑，放開就是「再喝一次」。', '搜尋可以找豆子、店家、地點、天氣和心得。']],
  ['豆子', ['在豆子頁新增，會自動扣庫存、算養豆天數和每杯成本。', '「逛烘豆商」可以把 SEY 等官網的豆卡加進來。', '「抽豆子」幫你決定喝哪一包。']],
  ['訂閱', ['在豆子頁進「訂閱」，加入你訂的方案：多久一次、價錢、每次幾包。', '收到豆子時按「收到了」，會幫你建好一包，價錢自動平分。訂閱名稱有店名（例如 SEY）時，訂閱頁會直接列出官網豆子，點一支可以選這次收到幾克，搜尋會連歷年豆單一起找。', '豆子的「收到日」決定算在哪個月，上方可以切換月份。']],
  ['統計', ['月曆上的色塊是那天喝的咖啡，點了看內容。', '在外面喝，按住杯子，倒到差不多的量再放開。']],
  ['團體杯測', ['從朋友頁進「團體杯測」，開一場，加入要比的豆子。', '朋友掃 QR 碼就能用自己的手機評分，不用帳號。', '按「公布結果」看名次。盲測在公布前不顯示豆名，公布前都能切換。', '盲測時預設「大家都杯測」，倒的人也一起盲測：豆子照 1、2、3 編號，杯底寫編號再打亂，放上 A、B、C 字卡。公布時翻杯底，把字母對到編號。', '豆子不夠可以按「＋ 補加豆子」，已加入的朋友會自動多一支。', '盲測連連看：杯底寫豆名後打亂，杯子貼 A、B…。每個人邊喝邊選「這杯是哪支？」，最後按「公布結果」翻杯底對答案。']],
  ['朋友', ['登入後可以邀請朋友、看動態、聊天和建群組。', '記一杯時勾「分享給朋友」才會公開，價錢不會分享。', '「朋友在哪裡」要自己打開才會分享，只到行政區，24 小時後消失。']],
  ['台大咖啡社與批鬥', ['按「批鬥」，選一杯咖啡，挑好友或向全社下戰帖，可以嗆一句。', '對方用一杯咖啡應戰後，開放投票 24 小時。', '對戰雙方不能投票，投了不能改。投票後才看得到票數。', '戰帖 3 天沒人應就失效。', '沒有帳號也能看對戰，下戰帖、應戰和投票要登入。']],
  ['隱私與備份', ['沒登入時，紀錄只在這支手機裡，換手機前要匯出備份。', '登入後會備份到雲端，用同一個帳號就能找回。', '查天氣時只送出約 1 公里範圍的座標，不會保存。', '雲端資料沒有端對端加密，服務管理者可接觸資料庫內容。']],
];
const helpPage = () => `<button class="link" data-go="set">‹ 設定</button><h1>使用說明</h1>${HELP.map(([t, l], i) => `<details class="card hp" ${i === 1 ? 'open' : ''}><summary>${t}</summary><ul>${l.map(x => `<li>${x}</li>`).join('')}</ul></details>`).join('')}`;
Object.assign(PAGES, { set: () => { shot = undefined; return setPage(); }, help: () => { shot = undefined; return helpPage(); } });
A.lang = v => { if (v === lang || !put(LKEY, v)) return; try { sessionStorage.setItem('coffeelog.goset', '1'); } catch { } location.reload(); };
A.upd = async () => {
  openSheet('<div class="sb rs"><h1>你以為我很閒嗎</h1><p class="mute" id="upst" role="status">好啦，檢查中…</p></div>');
  const say = t => { const e = $('#upst'); if (e) e.textContent = t; };
  try {
    const r = await navigator.serviceWorker.getRegistration(); if (!r) throw 0; await r.update(); const w = r.installing || r.waiting;
    if (!w) return say(`v${VER} 已經是最新版`); if (draft) return say('有新版。先存好沒存完的紀錄，再按一次。');
    say('有新版，更新中…'); const on = () => { if (w.state === 'activated') setTimeout(() => location.reload(), 1500); else if (w.state === 'redundant') say('更新失敗，請再試一次'); }; w.addEventListener('statechange', on); on();
  } catch { say('連不上，請確認網路'); }
};
document.addEventListener('change', e => { if (e.target.id === 'setclub') put(HKEY, !e.target.checked); });
