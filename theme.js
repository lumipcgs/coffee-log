// 畫面出現前先套主題，避免閃一下（清單要和 app.js 的 THEMES 一致）
{ let t = 'graphite'; try { t = JSON.parse(localStorage.getItem('coffeelog.theme')) || t; } catch { }
  if (t === 'auto') t = matchMedia('(prefers-color-scheme:dark)').matches ? 'graphite' : 'snow';
  document.documentElement.dataset.theme = t; document.getElementById('y2k').disabled = t !== 'y2k'; document.getElementById('shell').disabled = ['block', 'machine', 'print', 'quiet', 'riso', 'mag', 'y2k'].includes(t); }
