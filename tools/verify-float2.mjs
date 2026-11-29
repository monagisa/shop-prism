/**
 * verify-float2.mjs —— 验证「悬停自动播放 + 播放器在下方 + 鼠标可移入调节」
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
  let ext = list.find((x) => x.type === 'page' && x.url.startsWith('chrome-extension://'));
  let p;
  if (ext) p = await attach(ext.webSocketDebuggerUrl);
  else {
    const nt = await (await fetch(HOST + '/json/new?' + encodeURIComponent(`chrome-extension://${EXT}/popup.html`), { method: 'PUT' })).json();
    p = await attach(nt.webSocketDebuggerUrl);
  }
  const id = await p.ev(`new Promise(r => chrome.tabs.query({url:'*://${match}/*'}, t => r(t && t[0] ? t[0].id : 0)))`);
  p.ws.close();
  return id;
}

const state = (p) =>
  p.ev(`(() => {
    const f = document.querySelector('.pv-float');
    if (!f) return 'no-float';
    const v = f.querySelector('video');
    const r = f.getBoundingClientRect();
    const a = document.querySelector('#rows .pics .pv');
    const ar = a ? a.getBoundingClientRect() : { bottom: 0, top: 0, left: 0, width: 0 };
    return JSON.stringify({
      on: f.classList.contains('on'),
      video: v.classList.contains('on'),
      rs: v.readyState, paused: v.paused,
      t: isFinite(v.currentTime) ? +v.currentTime.toFixed(1) : -1,
      dur: isFinite(v.duration) ? +v.duration.toFixed(1) : -1,
      box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      anchor: [Math.round(ar.left), Math.round(ar.top), Math.round(ar.width), Math.round(ar.height)],
      below: Math.round(r.top) >= Math.round(ar.bottom),
      controls: v.controls
    });
  })()`);

(async () => {
  const tabId = await ask(MATCH);
  console.log('tabId:', tabId);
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
      pv.scrollIntoView({ block: 'center' });
      const r = pv.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) });
    })()`)
  );
  console.log('格子中心:', JSON.stringify(pt));
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y, button: 'none' });
  await sleep(150);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x + 1, y: pt.y + 1, button: 'none' });
  await sleep(2600);
  console.log('悬停 2.6s:', await state(p));

  /* 鼠标移进播放器（取其中心） */
  const box = JSON.parse(await state(p)).box;
  const cx = box[0] + box[2] / 2;
  const cy = box[1] + box[3] / 2;
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(cx), y: Math.round(cy), button: 'none' });
  await sleep(700);
  console.log('移入播放器 0.7s:', await state(p));
  await sleep(1500);
  console.log('移入播放器 2.2s:', await state(p));

  /* 点播放器里的暂停按钮（原生 controls 底部左中） */
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(cx), y: Math.round(box[1] + box[3] - 12), button: 'left', clickCount: 1 });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(cx), y: Math.round(box[1] + box[3] - 12), button: 'left', clickCount: 1 });
  await sleep(600);
  console.log('点击控制条后:', await state(p));

  const shot = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('tools/shot-video-float2.png', Buffer.from(shot.result.data, 'base64'));
  console.log('saved tools/shot-video-float2.png');

  /* 移到空白处应收起 */
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 820, button: 'none' });
  await sleep(700);
  console.log('移到空白:', await state(p));
  p.ws.close();
})();
