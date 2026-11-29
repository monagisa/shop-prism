/**
 * tools/drive.js —— 单 target 驱动的场景执行器
 * 用法: node tools/drive.js "<url>" "<stepsJson>"
 * steps: [{wait:1000} | {eval:"js 表达式"} | {shot:"name"} | {nav:"url"}]
 * 复用同一个页面 target，避免多标签导致 probe/inspect 抓错页。
 */
const fs = require('fs');
const path = require('path');

const HOST = '127.0.0.1:' + (process.env.CDP_PORT || 9333);
const OUT = __dirname;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

async function main() {
  const url = process.argv[2];
  const raw = process.argv[3] || '[]';
  const stepsFile = raw.endsWith('.json') ? path.resolve(raw) : null;
  const steps = JSON.parse(stepsFile && fs.existsSync(stepsFile) ? fs.readFileSync(stepsFile, 'utf8') : raw);

  const ver = await (await fetch(`http://${HOST}/json/version`)).json();
  log('browser:', ver.Browser);

  const list = await (await fetch(`http://${HOST}/json/list`)).json();
  const pages = list.filter((t) => t.type === 'page');

  /* 默认新建一个自己的工作标签，不动用户已开的页面；DTS_REUSE=1 时复用第一个 http(s) 页 */
  let target = null;
  if (process.env.DTS_PICK) {
    const hits = pages.filter((t) => t.url.includes(process.env.DTS_PICK));
    target = hits.length ? hits[hits.length - 1] : null;
  }
  if (!target && process.env.DTS_REUSE) {
    target = pages.find((t) => /^https?:/.test(t.url)) || pages[0];
  } else {
    try {
      target = await (await fetch(`http://${HOST}/json/new?about:blank`, { method: 'PUT' })).json();
    } catch (e) {
      target = pages.find((t) => /^https?:/.test(t.url)) || pages[0];
    }
  }
  if (!target) {
    target = await (await fetch(`http://${HOST}/json/new?about:blank`, { method: 'PUT' })).json();
  }
  log('target:', target.id, target.url);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const events = [];

  const send = (method, params = {}, timeout = 60000) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, timeout);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled') {
      const txt = (msg.params.args || []).map((a) => a.value != null ? a.value : a.description).join(' ');
      events.push('[console] ' + txt);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      events.push('[exception] ' + (d.exception && d.exception.description || d.text));
    }
  });

  await send('Runtime.enable');
  await send('Page.enable');

  if (url && url !== '-') {
    await send('Page.navigate', { url });
    await sleep(1500);
  }

  for (const st of steps) {
    if (st.wait) { await sleep(st.wait); continue; }
    if (st.nav) { await send('Page.navigate', { url: st.nav }); await sleep(1500); continue; }
    if (st.eval != null) {
      try {
        const r = await send('Runtime.evaluate', {
          expression: st.eval, returnByValue: true, awaitPromise: true, userGesture: true
        }, 30000);
        if (r.exceptionDetails) {
          log('EVAL ERROR:', r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text);
        } else {
          log('EVAL →', JSON.stringify(r.result && r.result.value));
        }
      } catch (e) {
        log('EVAL FAIL:', e.message);
      }
      continue;
    }
    if (st.shot) {
      try {
        const params = { format: 'png', captureBeyondViewport: false };
        if (st.clip) params.clip = Object.assign({ scale: 1 }, st.clip);
        const { data } = await send('Page.captureScreenshot', params, 45000);
        const f = path.join(OUT, `${st.shot}.png`);
        fs.writeFileSync(f, Buffer.from(data, 'base64'));
        log('shot:', f);
      } catch (e) {
        log('SHOT FAIL:', e.message);
      }
      continue;
    }
  }

  if (events.length) {
    log('--- events ---');
    events.slice(-30).forEach((e) => log(e));
  }
  ws.close();
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
