/**
 * verify-video.mjs —— 验证视频缩略块点击后弹出可播放的播放器
 */
import fs from 'node:fs';
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (p, o) => (await fetch(`${HOST}${p}`, o)).json();

function connect(wsUrl) {
  return new Promise((resolve) => {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m);
        pending.delete(m.id);
      }
    });
    const send = (method, params = {}, timeout = 40000) =>
      new Promise((res, rej) => {
        const id = ++seq;
        const t = setTimeout(() => rej(new Error('cdp timeout: ' + method)), timeout);
        pending.set(id, (m) => {
          clearTimeout(t);
          res(m);
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    ws.addEventListener('open', () => resolve({ ws, send }));
  });
}

const list = await j('/json/list');
const t = list.find((x) => x.type === 'page' && x.url.includes('page/rates.html'));
if (!t) {
  console.log('没有 rates 页');
  process.exit(1);
}
const p = await connect(t.webSocketDebuggerUrl);
await p.send('Runtime.enable');
const ev = async (e) =>
  (await p.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;

console.log(
  '视频块:',
  await ev(`(() => {
    const pv = document.querySelector('.pics .pv');
    if (!pv) return 'none';
    const r = pv.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2), video: pv.dataset.video.slice(0, 80) });
  })()`)
);

const pt = JSON.parse(await ev(`(() => {
  const pv = document.querySelector('.pics .pv');
  if (!pv) return 'null';
  const r = pv.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) });
})()`));
if (pt) {
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await sleep(1200);
  console.log(
    '遮罩:',
    await ev(`(() => {
      const m = document.getElementById('dts-video-mask');
      if (!m) return 'no-mask';
      const v = m.querySelector('video');
      return m.className + ' | src=' + (v.src || '').slice(0, 80) + ' | readyState=' + v.readyState + ' | paused=' + v.paused;
    })()`)
  );
  const s = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('tools/shot-video.png', Buffer.from(s.result.data, 'base64'));
  console.log('shot: tools/shot-video.png');
  await sleep(300);
  await ev(`document.querySelector('#dts-video-mask .dv-close').click()`);
  await sleep(400);
  console.log('关闭后:', await ev(`(() => { const m = document.getElementById('dts-video-mask'); return m ? m.className : 'none'; })()`));
}
p.ws.close();
