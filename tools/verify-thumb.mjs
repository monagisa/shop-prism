/**
 * verify-thumb.mjs —— 验证晒图/视频缩略图的悬浮大图预览
 */
import fs from 'node:fs';
const HOST = '127.0.0.1:' + (process.env.CDP_PORT || '9333');
const EXT_ID = process.env.DTS_EXT_ID || 'lghnfacfoolilffpohapkclchecdagfo';
const PAGE_URL = `chrome-extension://${EXT_ID}/page/rates.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (p, o) => (await fetch(`http://${HOST}${p}`, o)).json();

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

for (const t of (await j('/json/list')).filter((x) => x.type === 'page' && x.url.includes('page/rates.html'))) {
  await j('/json/close/' + t.id).catch(() => {});
}
const t = await j('/json/new?' + encodeURIComponent(PAGE_URL), { method: 'PUT' });
const p = await connect(t.webSocketDebuggerUrl);
await p.send('Runtime.enable');
const ev = async (e) =>
  (await p.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;

for (let i = 0; i < 12; i++) {
  await sleep(1500);
  if ((await ev('Number((document.querySelector("#loaded")||{}).textContent)||0')) > 0) break;
}
console.log('加载条数:', await ev('document.querySelector("#loaded").textContent + " / " + document.querySelector("#total").textContent'));
console.log('页范围/条数提示:', await ev(`(() => {
  const f = document.querySelector('#auto-from'), t = document.querySelector('#auto-to');
  return f.value + '~' + t.value + ' | ' + document.querySelector('#auto-hint').textContent + ' | 每页 ' + document.querySelectorAll('#rows tr').length + ' 行';
})()`));

const pt = JSON.parse(await ev(`(() => {
  const el = document.querySelector('.pics img');
  if (!el) return 'null';
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) });
})()`));
if (pt) {
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y, button: 'none' });
  await sleep(300);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x + 2, y: pt.y + 1, button: 'none' });
  await sleep(500);
  console.log('pv-float:', await ev(`(() => {
    const f = document.querySelector('.pv-float');
    if (!f) return 'no-float';
    const img = f.querySelector('img');
    return f.className + ' | ' + (img ? img.src.slice(0, 60) + ' natural=' + img.naturalWidth : 'no-img') + ' | ' + f.querySelector('.pv-float-note').textContent;
  })()`));
  const s = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('tools/shot-thumb-hover.png', Buffer.from(s.result.data, 'base64'));
  console.log('shot: tools/shot-thumb-hover.png');

  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 60, y: 200, button: 'none' });
  await sleep(400);
  console.log('离开后:', await ev(`(() => { const f = document.querySelector('.pv-float'); return f ? f.className : 'none'; })()`));
} else {
  console.log('没有晒图');
}
p.ws.close();
