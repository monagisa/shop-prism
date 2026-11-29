/**
 * verify-paging.mjs —— 验证「加载下一页 / 自动加载 / 页范围 / 加载速度」
 * 用法：CDP_PORT=9334 node tools/verify-paging.mjs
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
    const logs = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        pending.get(m.id)(m);
        pending.delete(m.id);
      } else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
      else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    });
    const send = (method, params = {}, timeout = 120000) =>
      new Promise((res, rej) => {
        const id = ++seq;
        const t = setTimeout(() => rej(new Error('cdp timeout: ' + method)), timeout);
        pending.set(id, (m) => {
          clearTimeout(t);
          res(m);
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    ws.addEventListener('open', () => resolve({ ws, send, logs }));
  });
}

for (const t of (await j('/json/list')).filter((x) => x.type === 'page' && x.url.includes('page/rates.html'))) {
  await j('/json/close/' + t.id).catch(() => {});
}
const t = await j('/json/new?' + encodeURIComponent(PAGE_URL), { method: 'PUT' });
const p = await connect(t.webSocketDebuggerUrl);
await p.send('Runtime.enable');
await p.send('Page.enable');
const ev = async (e) =>
  (await p.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;

const snap = () =>
  ev(`(() => {
    const q = (s) => document.querySelector(s);
    return JSON.stringify({
      loaded: Number((q('#loaded')||{}).textContent)||0,
      total: Number((q('#total')||{}).textContent)||0,
      nextBtn: (q('[data-act="load-next"]')||{}).textContent,
      autoBtn: (q('[data-act="auto-toggle"]')||{}).textContent,
      from: (q('#auto-from')||{}).value,
      to: (q('#auto-to')||{}).value,
      speed: (q('#load-speed')||{}).value,
      pgOf: (q('#pg-of')||{}).textContent
    });
  })()`);

for (let i = 0; i < 10; i++) {
  await sleep(1500);
  const loaded = await ev('Number((document.querySelector("#loaded")||{}).textContent)||0');
  if (loaded > 0) break;
}
console.log('初始：', await snap());

/* 加载下一页 ×2 */
for (let i = 0; i < 2; i++) {
  await ev(`document.querySelector('[data-act="load-next"]').click()`);
  await sleep(4500);
  console.log(`点第 ${i + 1} 次「加载下一页」：`, await snap());
}

/* 自动加载：从下一页连续拉到最后一页 */
await ev(`(() => {
  const from = document.querySelector('#auto-from');
  const to = document.querySelector('#auto-to');
  from.__touched = true; to.__touched = true;
  const loaded = Number(document.querySelector('#loaded').textContent)||0;
  const total = Number(document.querySelector('#total').textContent)||0;
  const cur = Math.ceil(loaded / 20) + 1;
  from.value = cur;
  to.value = Math.max(cur, Math.min(6, Math.ceil(total/20) || cur));
  document.querySelector('#load-speed').value = 'fast';
})()`);
await ev(`document.querySelector('[data-act="auto-toggle"]').click()`);
for (let i = 0; i < 12; i++) {
  await sleep(2500);
  const s = await ev(`(() => { const b=document.querySelector('[data-act="auto-toggle"]'); return (b.textContent||'').trim(); })()`);
  console.log(`[自动加载 ${(i + 1) * 2.5}s] ${s}  已加载 ${await ev('Number(document.querySelector("#loaded").textContent)||0')}`);
  if (!/停止/.test(s)) break;
}

const shot = await p.send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('tools/shot-paging.png', Buffer.from(shot.result.data, 'base64'));
console.log('shot: tools/shot-paging.png');

/* 图表 hover：先切到评价分析，再把鼠标移到环形图扇区 */
await ev(`document.querySelector('.tab[data-tab="analysis"]').click()`);
await sleep(900);
const box = await ev(`(() => {
  const el = document.querySelector('#donut .hv-arc');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) });
})()`);
if (box) {
  const { x, y } = JSON.parse(box);
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' });
  await sleep(600);
  console.log('tooltip:', await ev(`(() => {
    const tip = document.querySelector('#donut .chart-tip');
    return tip ? (tip.className + ' | ' + tip.textContent.slice(0, 60)) : 'no tip';
  })()`));
  const shot2 = await p.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('tools/shot-hover.png', Buffer.from(shot2.result.data, 'base64'));
  console.log('shot: tools/shot-hover.png');

  /* 趋势图 hover */
  const tb = await ev(`(() => {
    const cols = document.querySelectorAll('#trend .hv-col');
    if (!cols.length) return null;
    const r = cols[Math.min(6, cols.length - 1)].getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) });
  })()`);
  if (tb) {
    const c = JSON.parse(tb);
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none' });
    await sleep(500);
    console.log('trend tip:', await ev(`(() => {
      const tip = document.querySelector('#trend .chart-tip');
      return tip ? tip.textContent.replace(/\\n/g, ' / ').slice(0, 80) : 'no tip';
    })()`));
    const shot3 = await p.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('tools/shot-hover-trend.png', Buffer.from(shot3.result.data, 'base64'));
    console.log('shot: tools/shot-hover-trend.png');
  }
} else {
  console.log('没找到环形图扇区');
}

if (p.logs.length) console.log('console:\n  ' + p.logs.slice(0, 10).join('\n  '));
p.ws.close();
