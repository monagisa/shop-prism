/**
 * verify-hover.mjs —— 只验证图表 hover 与提示（先切到评价分析，减少截图负担）
 * 用法：CDP_PORT=9334 node tools/verify-hover.mjs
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

for (let i = 0; i < 10; i++) {
  await sleep(1500);
  if ((await ev('Number((document.querySelector("#loaded")||{}).textContent)||0')) > 0) break;
}
await ev(`document.querySelector('.tab[data-tab="analysis"]').click()`);
await sleep(1200);
console.log('analysis tab:', await ev(`JSON.stringify({
  arcs: document.querySelectorAll('#donut .hv-arc').length,
  cols: document.querySelectorAll('#trend .hv-col').length,
  segs: document.querySelectorAll('#skupie .hv-seg').length
})`));

const centerOf = async (sel, mode = 'center') =>
  ev(`(() => {
    const els = document.querySelectorAll('${sel}');
    if (!els.length) return null;
    const r = els[Math.min(1, els.length - 1)].getBoundingClientRect();
    const cy = '${mode}' === 'ring' ? r.top + r.height * 0.1 : r.top + r.height / 2;
    return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(cy) });
  })()`);

const hover = async (sel, tipSel, shotName, mode = 'center', override = null) => {
  const c = override ? JSON.stringify(override) : await centerOf(sel, mode);
  if (!c) {
    console.log(`${sel}: 没找到元素`);
    return;
  }
  const { x, y } = JSON.parse(c);
  /* 先把鼠标甩到空白处，强制产生一次 mouseleave，再移到目标 */
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none' });
  await sleep(120);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await sleep(400);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 1, y: y + 1, button: 'none' });
  await sleep(400);
  console.log(
    `${sel} 命中@(${x},${y}):`,
    await ev(`(() => {
      const el = document.elementFromPoint(${x}, ${y});
      const box = document.querySelector('${tipSel.replace(/ .chart-tip$/, '')}');
      const r = box ? box.getBoundingClientRect() : null;
      return (el ? el.tagName + '.' + (el.getAttribute('class') || '') : 'none') +
        ' | box=' + (r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)].join(',') : 'null');
    })()`)
  );
  console.log(
    `${sel} tip:`,
    await ev(`(() => {
      const tip = document.querySelector('${tipSel}');
      return tip ? (tip.className.includes('on') ? 'ON | ' : 'OFF | ') + tip.textContent.replace(/\\n/g, ' / ').slice(0, 70) : 'no tip';
    })()`)
  );
  const s = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`tools/${shotName}.png`, Buffer.from(s.result.data, 'base64'));
  console.log(`shot: tools/${shotName}.png`);
};

/* 环形图：圆环半径 74px，取圆环正上方一点（不能取 bbox 中心，那是中空） */
const donutPt = JSON.parse(
  await ev(`(() => {
    const box = document.querySelector('#donut');
    const r = box.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2 - 74) });
  })()`)
);
await hover('#donut .hv-arc', '#donut .chart-tip', 'shot-hover', 'ring', donutPt);
await hover('#trend .hv-col', '#trend .chart-tip', 'shot-hover-trend');

await ev(`document.querySelector('.tab[data-tab="sku"]').click()`);
await sleep(1200);
await hover('#skupie .hv-seg', '#skupie .chart-tip', 'shot-hover-pie');

p.ws.close();
