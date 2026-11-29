/**
 * verify-auto.mjs —— 验证「悬停视频格自动播放」
 * PAGE_MATCH=detail.tmall.com node tools/verify-auto.mjs
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const EXT = process.env.DTS_EXT_ID || 'lghnfacfoolilffpohapkclchecdagfo';
const MATCH = process.env.PAGE_MATCH || 'detail.tmall.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fs = await import('node:fs');

async function attach(url) {
  const ws = new WebSocket(url);
  let seq = 0;
  const pend = new Map();
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) {
      pend.get(m.id)(m);
      pend.delete(m.id);
    }
  });
  await new Promise((r) => ws.addEventListener('open', r));
  const send = (method, params = {}) =>
    new Promise((res) => {
      const id = ++seq;
      pend.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send('Runtime.enable');
  await send('Page.enable');
  const ev = async (e) =>
    (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;
  return { ws, send, ev };
}

async function ask(match) {
  const list = await (await fetch(HOST + '/json/list')).json();
  const ext = list.find((x) => x.type === 'page' && x.url.startsWith('chrome-extension://'));
  let p = ext ? await attach(ext.webSocketDebuggerUrl) : null;
  if (!p) {
    const nt = await (await fetch(HOST + '/json/new?' + encodeURIComponent(`chrome-extension://${EXT}/popup.html`), { method: 'PUT' })).json();
    p = await attach(nt.webSocketDebuggerUrl);
  }
  const id = await p.ev(`new Promise(r => chrome.tabs.query({url:'*://${match}/*'}, t => r(t && t[0] ? t[0].id : 0)))`);
  p.ws.close();
  return id;
}

(async () => {
  const tabId = await ask(MATCH);
  console.log('tabId:', tabId);
  if (!tabId) return console.log('no product tab');
  const list = await (await fetch(HOST + '/json/list')).json();
  for (const t of list.filter((x) => x.type === 'page' && x.url.includes('page/rates.html'))) {
    await fetch(HOST + '/json/close/' + t.id).catch(() => {});
  }
  const nt = await (
    await fetch(HOST + '/json/new?' + encodeURIComponent(`chrome-extension://${EXT}/page/rates.html?tabId=${tabId}`), { method: 'PUT' })
  ).json();
  const p = await attach(nt.webSocketDebuggerUrl);
  for (let i = 0; i < 14; i++) {
    await sleep(1500);
    if ((await p.ev(`Number((document.querySelector('#loaded')||{}).textContent)||0`)) > 0) break;
  }
  console.log('加载:', await p.ev(`(document.querySelector('#loaded')||{}).textContent`));
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(600);

  const pt = JSON.parse(
    await p.ev(`(() => {
      const pv = document.querySelector('#rows .pics .pv');
      if (!pv) return 'null';
      pv.scrollIntoView({ block: 'center' });
      const r = pv.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) });
    })()`)
  );
  console.log('视频格坐标:', JSON.stringify(pt));
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y, button: 'none' });
  await sleep(400);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x + 1, y: pt.y + 1, button: 'none' });

  for (const t of [500, 1500, 3000, 6000, 10000]) {
    await sleep(t === 500 ? 500 : t - (t === 1500 ? 500 : t === 3000 ? 1500 : t === 6000 ? 3000 : 6000));
    console.log(
      't+' + t + 'ms:',
      await p.ev(`(() => {
        const f = document.querySelector('.pv-float');
        if (!f) return 'no-float';
        const on = f.classList.contains('on');
        const v = f.querySelector('video');
        const src = v.getAttribute('src') || '';
        return 'on=' + on + ' video=' + v.classList.contains('on') + ' rs=' + v.readyState + ' paused=' + v.paused + ' t=' + (isFinite(v.currentTime) ? v.currentTime.toFixed(1) : '-') + ' dur=' + (isFinite(v.duration) ? v.duration.toFixed(1) : '-') + ' badge=' + (f.querySelector('.pv-badge').textContent || '-') + ' src=' + (src ? src.slice(0, 20) : '(none)');
      })()`)
    );
  }
  const shot = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('tools/shot-video-autoplay.png', Buffer.from(shot.result.data, 'base64'));
  console.log('saved tools/shot-video-autoplay.png');

  /* 移开后应停止 */
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 10, y: 400, button: 'none' });
  await sleep(500);
  console.log('移开:', await p.ev(`(() => { const f = document.querySelector('.pv-float'); if (!f) return 'no-float'; const v = f.querySelector('video'); return 'on=' + f.classList.contains('on') + ' paused=' + v.paused + ' has-src=' + !!v.getAttribute('src'); })()`));
  p.ws.close();
})();
