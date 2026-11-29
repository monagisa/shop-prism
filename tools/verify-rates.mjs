/**
 * verify-rates.mjs —— 验证「商品评价」全屏页（直接开页，最可控）
 * 用法：CDP_PORT=9334 node tools/verify-rates.mjs
 */
import fs from 'node:fs';

const HOST = '127.0.0.1:' + (process.env.CDP_PORT || '9333');
const EXT_ID = process.env.DTS_EXT_ID || 'lghnfacfoolilffpohapkclchecdagfo';
const PAGE_URL = `chrome-extension://${EXT_ID}/page/rates.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (path, opts) => (await fetch(`http://${HOST}${path}`, opts)).json();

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
      } else if (m.method === 'Runtime.consoleAPICalled') {
        logs.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (m.method === 'Runtime.exceptionThrown') {
        logs.push('EXCEPTION: ' + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
      }
    });
    const send = (method, params = {}, timeout = 90000) =>
      new Promise((res, rej) => {
        const id = ++seq;
        const t = setTimeout(() => rej(new Error('cdp timeout: ' + method)), timeout);
        pending.set(id, (m) => { clearTimeout(t); res(m); });
        ws.send(JSON.stringify({ id, method, params }));
      });
    ws.addEventListener('open', () => resolve({ ws, send, logs }));
  });
}

for (const t of (await j('/json/list')).filter((x) => x.type === 'page' && x.url.includes('page/rates.html'))) {
  await j('/json/close/' + t.id).catch(() => {});
}
console.log('closed old rates tabs');

const t = await j('/json/new?' + encodeURIComponent(PAGE_URL), { method: 'PUT' });
console.log('opened:', t.id);
const p = await connect(t.webSocketDebuggerUrl);
await p.send('Runtime.enable');
await p.send('Page.enable');

const ev = async (expr) =>
  (await p.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;

await sleep(2500);
console.log('location:', await ev('location.href'));
console.log('title:', await ev('document.title'));
console.log('hasTab bar:', await ev('document.querySelectorAll(".tab").length'));
console.log('toasts:', await ev('[...document.querySelectorAll(".toast")].map(t=>t.textContent).join(" | ")'));

for (let i = 0; i < 32; i++) {
  await sleep(5000);
  const loaded = await ev('Number((document.querySelector("#loaded")||{}).textContent)||0');
  const toast = await ev('[...document.querySelectorAll(".toast")].map(t=>t.textContent).join(" | ")');
  console.log(`  [${(i + 1) * 5}s] loaded=${loaded} toast=${toast || '-'}`);
  if (loaded > 0) break;
}

console.log('--- 结果 ---');
console.log('rows:', await ev('document.querySelectorAll("#rows tr").length'));
console.log('rowCount:', await ev('(document.querySelector("#row-count")||{}).textContent'));
console.log('total:', await ev('(document.querySelector("#total")||{}).textContent'));
console.log('types:', await ev('["ts-good","ts-mid","ts-bad","ts-badrate"].map(id=>(document.getElementById(id)||{}).textContent).join(" / ")'));

const shot = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
fs.writeFileSync('tools/shot-rates-page.png', Buffer.from(shot.result.data, 'base64'));
console.log('screenshot: tools/shot-rates-page.png');
if (p.logs.length) console.log('console:', p.logs.slice(0, 12).join('\n  '));
p.ws.close();
