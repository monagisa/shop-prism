/**
 * tools/load-ext.js —— 通过 CDP Extensions 域加载未打包扩展（Chrome 130+，绕过 --load-extension 限制）
 * 用法: node tools/load-ext.js [扩展目录] [端口]
 */
const path = require('path');
const fs = require('fs');

const PORT = Number(process.argv[3] || process.env.CDP_PORT || 9333);
const extPath = path.resolve(process.argv[2] || path.join(__dirname, '..'));

async function httpJson(p) {
  const res = await fetch(`http://127.0.0.1:${PORT}${p}`);
  return res.json();
}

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
  if (!fs.existsSync(path.join(extPath, 'manifest.json'))) {
    throw new Error('manifest.json not found in ' + extPath);
  }
  const version = await httpJson('/json/version');
  const b = await connect(version.webSocketDebuggerUrl);
  console.log('browser:', version.Browser);

  /* 先卸载同 ID 的旧副本，确保读到磁盘上的最新代码 */
  const EXT_ID = process.env.EXT_ID || 'lghnfacfoolilffpohapkclchecdagfo';
  try {
    const u = await b.send('Extensions.uninstall', { id: EXT_ID });
    console.log('uninstalled old:', JSON.stringify(u));
  } catch (e) {
    console.log('uninstall skipped:', e.message);
  }

  try {
    const r = await b.send('Extensions.loadUnpacked', { path: extPath });
    console.log('loadUnpacked OK ->', JSON.stringify(r));
  } catch (e) {
    console.log('Extensions.loadUnpacked failed:', e.message);
  }
  process.exit();
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
