/**
 * tools/test-ext.js —— 端到端验证：CDP 打开页面，检查扩展面板是否注入、采集结果是否正常
 * 用法: node tools/test-ext.js <url> [waitMs]
 */
const url = process.argv[2] || 'https://item.jd.com/100012043978.html';
const waitMs = Number(process.argv[3] || 12000);
const PORT = process.env.CDP_PORT || 9333;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

(async () => {
  const version = await httpJson('/json/version');
  console.log('browser:', version.Browser);

  /* 新建标签页 */
  const browser = await connect(version.webSocketDebuggerUrl);
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const list = await httpJson('/json/list');
  const target = list.find((t) => t.id === targetId);
  if (!target) throw new Error('target not found');

  const page = await connect(target.webSocketDebuggerUrl);
  await page.send('Page.enable');
  await page.send('Runtime.enable');

  console.log('navigate ->', url);
  await page.send('Page.navigate', { url });
  await sleep(waitMs);

  const probe = `(() => {
    const root = document.getElementById('dts_item');
    return {
      href: location.href,
      title: document.title,
      booted: !!window.__DTS_PRO_BOOTED__,
      panel: !!root,
      panelHTML: root ? root.outerHTML.length : 0,
      bottomText: root ? (root.querySelector('.bottom') || {}).innerText : '',
      stats: root ? Array.from(root.querySelectorAll('.stat')).map(s => s.innerText.replace(/\\n/g,'/')) : [],
      rows: root ? Array.from(root.querySelectorAll('.item-wrapper')).map(w => w.innerText.replace(/\\n/g,' | ')) : [],
      gridImgs: root ? root.querySelectorAll('.grid img').length : 0,
      firstImg: root ? (root.querySelector('.grid img')||{}).src : '',
      toastWrap: !!document.getElementById('dts_toast_wrap')
    };
  })()`;

  const r = await page.send('Runtime.evaluate', { expression: probe, returnByValue: true, awaitPromise: true });
  console.log('\n=== PROBE ===');
  console.log(JSON.stringify(r.result.value, null, 2));

  /* 截图 */
  try {
    const shot = await page.send('Page.captureScreenshot', { format: 'png' });
    const fs = require('fs');
    const out = `test-shot-${Date.now()}.png`;
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    console.log('\nscreenshot:', out);
  } catch (e) {
    console.log('screenshot failed:', e.message);
  }

  process.exit(0);
})().catch((e) => {
  console.error('TEST FAILED:', e.message);
  process.exit(1);
});
