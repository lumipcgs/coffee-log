// 畫面出現前先套主題，避免閃一下
try { const t = JSON.parse(localStorage.getItem('coffeelog.theme')) || 'graphite', d = matchMedia('(prefers-color-scheme:dark)').matches; document.documentElement.dataset.theme = t === 'auto' ? d ? 'graphite' : 'snow' : t; if (t === 'block') document.getElementById('shell').disabled = true; } catch { document.documentElement.dataset.theme = 'graphite'; }
