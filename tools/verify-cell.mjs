/**
 * verify-cell.mjs —— 验证「晒图/视频」列：统一行高、不换行、视频封面+播放键、+N、正文单行省略+悬浮全文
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
    const send = (method, params = {}, timeout = 60000) =>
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

for (let i = 0; i < 14; i++) {
  await sleep(1500);
  if ((await ev('Number((document.querySelector("#loaded")||{}).textContent)||0')) > 0) break;
}

console.log('加载:', await ev('document.querySelector("#loaded").textContent + " / " + document.querySelector("#total").textContent'));

console.log('行高统计:', await ev(`(() => {
  const hs = [...document.querySelectorAll('#rows tr')].slice(0, 12).map(tr => Math.round(tr.getBoundingClientRect().height));
  return JSON.stringify({ heights: [...new Set(hs)], rows: hs.length });
})()`));

console.log('晒图列:', await ev(`(() => {
  const cells = [...document.querySelectorAll('#rows .c-pic')];
  const inner = cells.map(c => c.querySelector('.pics'));
  const wraps = inner.filter(x => x && getComputedStyle(x).flexWrap);
  return JSON.stringify({
    cells: cells.length,
    withPics: inner.filter(Boolean).length,
    flexWrap: wraps.length ? getComputedStyle(wraps[0]).flexWrap : 'none',
    picsHeight: wraps.length ? Math.round(wraps[0].getBoundingClientRect().height) : 0,
    maxChildren: Math.max(...inner.filter(Boolean).map(x => x.children.length), 0),
    moreBadges: [...document.querySelectorAll('#rows .pics .more')].map(m => m.textContent),
    videoThumbs: [...document.querySelectorAll('#rows .pics .pv')].map(pv => ({
      hasImg: !!pv.querySelector('img'),
      src: (pv.querySelector('img') || {}).src ? pv.querySelector('img').src.slice(0, 70) : '',
      natural: pv.querySelector('img') ? pv.querySelector('img').naturalWidth : 0,
      playIcon: !!pv.querySelector('.pv-play')
    }))
  });
})()`));

console.log('正文列:', await ev(`(() => {
  const els = [...document.querySelectorAll('#rows .cell-txt')];
  return JSON.stringify({
    cells: els.length,
    overflowed: els.filter(el => el.scrollWidth > el.clientWidth + 1).length,
    whiteSpace: els.length ? getComputedStyle(els[0]).whiteSpace : '',
    lineClamp: els.length ? getComputedStyle(els[0]).webkitLineClamp : '',
    maxH: els.length ? Math.round(els[0].getBoundingClientRect().height) : 0
  });
})()`));

/* 悬停一条被截断的正文 */
const pt = JSON.parse(
  await ev(`(() => {
    const el = [...document.querySelectorAll('#rows .cell-txt')].find(x => x.scrollWidth > x.clientWidth + 1);
    if (!el) return 'null';
    const r = el.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.left + 80), y: Math.round(r.top + r.height / 2) });
  })()`)
);
if (pt) {
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y, button: 'none' });
  await sleep(250);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x + 2, y: pt.y + 1, button: 'none' });
  await sleep(500);
  console.log('全文提示:', await ev(`(() => {
    const f = document.querySelector('.txt-float');
    if (!f) return 'no-float';
    return f.className + ' | len=' + f.textContent.length + ' | ' + f.textContent.slice(0, 42) + ' | ' + Math.round(f.getBoundingClientRect().width) + 'x' + Math.round(f.getBoundingClientRect().height);
  })()`));
  const s = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('tools/shot-cell.png', Buffer.from(s.result.data, 'base64'));
  console.log('shot: tools/shot-cell.png');
} else {
  console.log('没有超长正文');
}
p.ws.close();
