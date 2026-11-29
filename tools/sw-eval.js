/**
 * tools/sw-eval.js —— 在扩展 service worker 里执行任意表达式（调试用）
 * 用法: node tools/sw-eval.js "表达式"
 */
const PORT = Number(process.env.CDP_PORT || 9333);

async function httpJson(p) { return (await fetch(`http://127.0.0.1:${PORT}${p}`)).json(); }

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout: ' + method)); } }, 30000);
    });
  }
}

async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  return new CDP(ws);
}

(async () => {
  const expr = process.argv[2];
  if (!expr) { console.log('usage: node tools/sw-eval.js "<expr>"'); process.exit(1); }
  let list = await httpJson('/json/list');
  let sw = list.find((t) => t.type === 'service_worker');
  if (!sw) {
    console.log('no service_worker target; targets:');
    list.forEach((t) => console.log('  ' + t.type + ' ' + t.url));
    process.exit(1);
  }
  console.log('sw:', sw.url);
  const c = await connect(sw.webSocketDebuggerUrl);
  await c.send('Runtime.enable');
  const r = await c.send('Runtime.evaluate', {
    expression: expr,
    returnByValue: true,
    awaitPromise: true
  });
  if (r.exceptionDetails) {
    console.log('EXCEPTION:', JSON.stringify(r.exceptionDetails, null, 2));
  } else {
    console.log(JSON.stringify(r.result.value, null, 2));
  }
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
