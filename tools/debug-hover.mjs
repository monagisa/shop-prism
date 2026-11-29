/**
 * debug-hover.mjs —— 排查 #donut / #trend 的 mousemove 是否到达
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

const tabs = (await j('/json/list')).filter((x) => x.type === 'page' && x.url.includes('page/rates.html'));
let t = tabs[0];
let own = false;
if (!t) {
  t = await j('/json/new?' + encodeURIComponent(PAGE_URL), { method: 'PUT' });
  own = true;
}
const p = await connect(t.webSocketDebuggerUrl);
await p.send('Runtime.enable');
const ev = async (e) =>
  (await p.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;

if (own) {
  for (let i = 0; i < 10; i++) {
    await sleep(1500);
    if ((await ev('Number((document.querySelector("#loaded")||{}).textContent)||0')) > 0) break;
  }
}
await ev(`document.querySelector('.tab[data-tab="analysis"]').click()`);
await sleep(1000);

console.log(
  await ev(`(() => {
    const out = {};
    ['donut','trend','skupie'].forEach((id) => {
      const box = document.getElementById(id);
      if (!box) { out[id] = 'missing'; return; }
      const tip = box.querySelector('.chart-tip');
      out[id] = {
        bound: !!box.__tipBound,
        hasTip: !!tip,
        children: box.children.length,
        firstChild: box.firstElementChild ? box.firstElementChild.tagName : null
      };
    });
    return JSON.stringify(out);
  })()`)
);

/* 装计数探针 */
await ev(`(() => {
  window.__mm = { donut: 0, trend: 0, target: [] };
  document.getElementById('donut').addEventListener('mousemove', (e) => { window.__mm.donut++; window.__mm.target.push((e.target.tagName||'') + ':' + (e.target.getAttribute && (e.target.getAttribute('class')||''))); });
  document.getElementById('trend').addEventListener('mousemove', (e) => { window.__mm.trend++; });
})()`);

const c = JSON.parse(await ev(`(() => {
  const el = document.querySelector('#trend .hv-col');
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) });
})()`));
await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none' });
await sleep(150);
await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none' });
await sleep(500);
console.log('trend at', c, '->', await ev(`JSON.stringify({
  mm: window.__mm.trend,
  hit: (() => { const el = document.elementFromPoint(${c.x}, ${c.y}); return el ? el.tagName + '|' + (el.getAttribute('class')||'') : 'none'; })(),
  tip: (() => { const t = document.querySelector('#trend .chart-tip'); return t ? t.className + '|' + t.textContent.slice(0,40) : 'no-tip'; })(),
  tipRect: (() => { const t = document.querySelector('#trend .chart-tip'); if (!t) return null; const r = t.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), getComputedStyle(t).pointerEvents]; })()
})`));

const d = JSON.parse(await ev(`(() => {
  const el = document.querySelector('#donut .hv-arc');
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height * 0.12) });
})()`));
await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: d.x, y: d.y, button: 'none' });
await sleep(500);
console.log('donut at', d, '->', await ev(`JSON.stringify({
  mm: window.__mm.donut,
  targets: window.__mm.target.slice(0, 6),
  hit: (() => { const el = document.elementFromPoint(${d.x}, ${d.y}); return el ? el.tagName + '|' + (el.getAttribute('class')||'') : 'none'; })(),
  tip: (() => { const t = document.querySelector('#donut .chart-tip'); return t ? t.className + '|' + t.textContent.slice(0,40) : 'no-tip'; })()
})`));

p.ws.close();
