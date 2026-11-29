/**
 * tools/inspect.js —— 在页面里执行一段诊断表达式 / 选择器统计
 * 用法:
 *   node tools/inspect.js <urlSubstring> --sel "sel1,sel2"
 *   node tools/inspect.js <urlSubstring> --js "任意表达式"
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
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout: ' + method)); } }, 40000);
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

const SEL_PROBE = (sels) => `(() => {
  const sels = ${JSON.stringify(sels)};
  const out = {};
  for (const s of sels) {
    let els = [];
    try { els = Array.from(document.querySelectorAll(s)); } catch (e) { out[s] = 'BAD SELECTOR'; continue; }
    out[s] = {
      count: els.length,
      sample: els.slice(0, 3).map(el => (el.outerHTML || '').replace(/\\s+/g, ' ').slice(0, 240))
    };
  }
  return out;
})()`;

(async () => {
  const sub = process.argv[2];
  const selIdx = process.argv.indexOf('--sel');
  const jsIdx = process.argv.indexOf('--js');
  if (!sub) { console.log('usage: node tools/inspect.js <urlSubstring> --sel "a,b" | --js "expr"'); process.exit(1); }
  const list = await httpJson('/json/list');
  const page = list.find((t) => t.type === 'page' && t.url.includes(sub));
  if (!page) {
    console.log('no page; pages:');
    list.filter((t) => t.type === 'page').forEach((t) => console.log('  ' + t.url));
    process.exit(1);
  }
  const c = await connect(page.webSocketDebuggerUrl);
  let expr;
  if (selIdx > 0) {
    const sels = process.argv[selIdx + 1].split(',').map((s) => s.trim()).filter(Boolean);
    expr = SEL_PROBE(sels);
  } else if (jsIdx > 0) {
    expr = process.argv[jsIdx + 1];
  } else {
    console.log('need --sel or --js'); process.exit(1);
  }
  const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) console.log('EXCEPTION:', JSON.stringify(r.exceptionDetails).slice(0, 800));
  else console.log(JSON.stringify(r.result.value, null, 2));
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
