/**
 * verify-skeleton.mjs —— 画骨架屏（四个 tab）并截图
 * 用法：CDP_PORT=9334 node tools/verify-skeleton.mjs
 */
import fs from 'node:fs';

const HOST = '127.0.0.1:' + (process.env.CDP_PORT || '9333');
const EXT_ID = process.env.DTS_EXT_ID || 'lghnfacfoolilffpohapkclchecdagfo';
const PAGE_URL = `chrome-extension://${EXT_ID}/page/rates.html?skeleton=1`;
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
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
    });
    const send = (method, params = {}, timeout = 60000) => new Promise((res, rej) => {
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
const t = await j('/json/new?' + encodeURIComponent(PAGE_URL), { method: 'PUT' });
const p = await connect(t.webSocketDebuggerUrl);
await p.send('Runtime.enable');
await p.send('Page.enable');
const ev = async (e) => (await p.send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;

await sleep(2200);
const shot = async (name) => {
  const s = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(`tools/${name}.png`, Buffer.from(s.result.data, 'base64'));
  console.log('shot: tools/' + name + '.png');
};

console.log('sk rows:', await ev('document.querySelectorAll("#rows tr.sk-row").length'));
console.log('sk blocks:', await ev('document.querySelectorAll(".sk-chart").length'));
console.log('prog on:', await ev('(document.getElementById("prog")||{}).className'));
console.log('prog txt:', await ev('(document.getElementById("prog-txt")||{}).textContent'));
await shot('shot-sk-download');

for (const [tab, name] of [
  ['analysis', 'shot-sk-analysis'],
  ['sku', 'shot-sk-sku'],
  ['words', 'shot-sk-words'],
]) {
  await ev(`document.querySelector('.tab[data-tab="${tab}"]').click()`);
  await sleep(700);
  await shot(name);
}

if (p.logs.length) console.log('console:\n  ' + p.logs.slice(0, 8).join('\n  '));
p.ws.close();
