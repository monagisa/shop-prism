/**
 * tools/console.js —— 监听页面控制台/异常（CDP），用于排查 content script 错误
 * 用法: node tools/console.js [urlSubstring] [waitMs]
 */
const PORT = Number(process.env.CDP_PORT || 9333);
const sub = process.argv[2] || 'localhost:8899';
const waitMs = Number(process.argv[3] || 6000);

async function httpJson(p) { return (await fetch(`http://127.0.0.1:${PORT}${p}`)).json(); }

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = [];
    ws.addEventListener('message', (ev) => {
      let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method) {
        this.handlers.forEach((h) => h(msg));
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(fn) { this.handlers.push(fn); }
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
  const list = await httpJson('/json/list');
  const page = list.find((t) => t.type === 'page' && t.url.includes(sub));
  if (!page) { console.log('no page matching ' + sub); process.exit(1); }
  console.log('watching:', page.url);
  const c = await connect(page.webSocketDebuggerUrl);
  c.on((msg) => {
    if (msg.method === 'Runtime.consoleAPICalled') {
      const a = (msg.params.args || []).map((x) => x.value !== undefined ? x.value : (x.description || x.type)).join(' ');
      console.log(`[console.${msg.params.type}] ${a}`);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      console.log('[exception]', d.text, d.exception ? d.exception.description : '', d.url || '', d.lineNumber);
    } else if (msg.method === 'Log.entryAdded') {
      const e = msg.params.entry;
      console.log(`[log.${e.level}] ${e.text} ${e.url || ''} ${e.lineNumber || ''}`);
    }
  });
  await c.send('Runtime.enable');
  await c.send('Log.enable');
  await c.send('Page.enable');
  await c.send('Page.reload', { ignoreCache: true });
  await new Promise((r) => setTimeout(r, waitMs));
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
