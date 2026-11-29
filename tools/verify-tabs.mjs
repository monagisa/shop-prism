/**
 * verify-tabs.mjs —— 打开 rates 页，依次切 4 个 tab 并截图
 * 用法：CDP_PORT=9334 node tools/verify-tabs.mjs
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
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text));
      else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    });
    const send = (method, params = {}, timeout = 120000) => new Promise((res, rej) => {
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

for (let i = 0; i < 30; i++) {
  await sleep(4000);
  const loaded = await ev('Number((document.querySelector("#loaded")||{}).textContent)||0');
  const toast = await ev('[...document.querySelectorAll(".toast")].map(x=>x.textContent).join(" | ")');
  console.log(`[${(i + 1) * 4}s] loaded=${loaded} ${toast ? 'toast=' + toast : ''}`);
  if (loaded > 0) break;
}

const shot = async (name) => {
  const s = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(`tools/${name}.png`, Buffer.from(s.result.data, 'base64'));
  console.log('shot: tools/' + name + '.png');
};

await shot('shot-tab-download');

for (const [tab, name, probe] of [
  ['analysis', 'shot-tab-analysis', '[document.getElementById("ts-good").textContent, document.querySelectorAll("#donut svg,#trend svg").length]'],
  ['sku', 'shot-tab-sku', '[document.querySelectorAll("#dim-list .dim-ck").length, document.querySelectorAll("#sku-rows tr").length]'],
  ['words', 'shot-tab-words', '[document.querySelectorAll("#cloud span").length, document.querySelectorAll("#wf-bars .wf-row").length]'],
]) {
  await ev(`document.querySelector('.tab[data-tab="${tab}"]').click()`);
  await sleep(2200);
  console.log(tab + ':', JSON.stringify(await ev(probe)));
  await shot(name);
}

if (p.logs.length) console.log('console:\n  ' + p.logs.slice(0, 10).join('\n  '));
p.ws.close();
