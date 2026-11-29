/**
 * tools/probe.js —— 连上已在运行的 Chrome（CDP 9333），探测当前页面里店透视 Pro 面板状态
 * 用法: node tools/probe.js [urlSubstring] [--shot]
 */
const PORT = Number(process.env.CDP_PORT || 9333);
const fs = require('fs');

async function httpJson(path) {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`);
  return res.json();
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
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
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); }
      }, 60000);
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

const PROBE = `(() => {
  const panel = document.getElementById('dts_item');
  const q = (s) => Array.from(document.querySelectorAll(s));
  return {
    href: location.href,
    title: document.title,
    panel: !!panel,
    panelClass: panel ? panel.className : '',
    panelW: panel ? Math.round(panel.getBoundingClientRect().width) : 0,
    brand: panel && panel.querySelector('.brand') ? panel.querySelector('.brand').textContent.trim() : '',
    rows: panel ? q('#dts_item .item-wrapper').map(el => ({
      label: ((el.querySelector('.item-label')||{}).textContent||'').trim(),
      value: ((el.querySelector('.item-value')||{}).textContent||'').trim().slice(0,70)
    })) : [],
    stats: panel ? q('#dts_item .stat').map(el => el.textContent.replace(/\\\\s+/g,' ').trim()) : [],
    buttons: panel ? q('#dts_item .btn').map(el => el.textContent.trim()) : [],
    gridImgs: panel ? q('#dts_item .grid img').length : 0,
    firstImg: panel && panel.querySelector('.grid img') ? panel.querySelector('.grid img').src : '',
    toast: !!document.getElementById('dts_toast_wrap'),
    booted: !!window.__DTS_PRO_BOOTED__
  };
})()`;

(async () => {
  const target = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'localhost:8899';
  const wantShot = process.argv.includes('--shot');
  const version = await httpJson('/json/version');
  console.log('browser:', version.Browser);
  const list = await httpJson('/json/list');
  const page = list.find((t) => t.type === 'page' && t.url.includes(target));
  if (!page) {
    console.log('no matching page; pages:');
    list.filter((t) => t.type === 'page').forEach((t) => console.log('  ' + t.url));
    process.exit(1);
  }
  console.log('target:', page.url);
  const conn = await connect(page.webSocketDebuggerUrl);
  if (process.argv.includes('--reload')) {
    await conn.send('Page.enable');
    await conn.send('Page.reload', { ignoreCache: true });
    console.log('reloaded, waiting 4000ms...');
    await new Promise((r) => setTimeout(r, 4000));
  }
  const r = await conn.send('Runtime.evaluate', { expression: PROBE, returnByValue: true });
  console.log('=== PROBE ===');
  console.log(JSON.stringify(r.result.value, null, 2));
  if (wantShot) {
    const shot = await conn.send('Page.captureScreenshot', { format: 'png' });
    const out = `probe-shot-${Date.now()}.png`;
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    console.log('screenshot:', out);
  }
  process.exit(0);
})().catch((e) => { console.error('PROBE FAILED:', e.message); process.exit(1); });
