/**
 * tools/test-download.js —— 端到端验证下载链路（点按钮 → 抓图 → 打包 → 落盘）
 * 用法: node tools/test-download.js [buttonText] [urlSubstring] [waitMs]
 */
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.CDP_PORT || 9333);
const btnText = process.argv[2] || '一键下载主图';
const sub = process.argv[3] || 'localhost:8899';
const waitMs = Number(process.argv[4] || 20000);
/* 真实下载目录：扩展走 chrome.downloads API，文件名才会生效；这里只观察新增文件 */
const DL = process.env.DTS_DL_DIR || path.join(process.env.USERPROFILE || 'C:\\Users\\mo', 'Downloads');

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
      } else if (msg.method && this.handlers.length) this.handlers.forEach((h) => h(msg));
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('timeout: ' + method)); } }, 90000);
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
  const before = new Set(fs.existsSync(DL) ? fs.readdirSync(DL) : []);

  const version = await httpJson('/json/version');
  const list = await httpJson('/json/list');
  const page = list.find((t) => t.type === 'page' && t.url.includes(sub));
  if (!page) { console.log('no page matching ' + sub); process.exit(1); }

  const c = await connect(page.webSocketDebuggerUrl);
  c.on((m) => {
    if (m.method === 'Runtime.consoleAPICalled') {
      const a = (m.params.args || []).map((x) => (x.value !== undefined ? x.value : x.description || x.type)).join(' ');
      console.log('[console]', a);
    }
    if (m.method === 'Runtime.exceptionThrown') {
      console.log('[exception]', m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description);
    }
    if (m.method === 'Browser.downloadWillBegin') console.log('[download begin]', m.params.suggestedFilename);
    if (m.method === 'Browser.downloadProgress' && m.params.state !== 'inProgress') console.log('[download]', m.params.state, Math.round((m.params.receivedBytes || 0) / 1024) + 'KB');
  });
  await c.send('Runtime.enable');
  await c.send('Page.enable');
  /* 只开事件，不改 downloadPath（否则 downloads API 的 filename 会被忽略） */
  try {
    await c.send('Browser.setDownloadBehavior', { behavior: 'allow', eventsEnabled: true });
  } catch (e) { console.log('setDownloadBehavior failed:', e.message); }

  const r = await c.send('Runtime.evaluate', {
    expression: `(() => {
      const btns = Array.from(document.querySelectorAll('#dts_item .btn'));
      const b = btns.find(x => x.textContent.trim() === ${JSON.stringify(btnText)});
      if (!b) return 'button not found: ' + btns.map(x=>x.textContent.trim()).join(',');
      b.click();
      return 'clicked';
    })()`,
    returnByValue: true
  });
  console.log('click ->', r.result.value);

  /* 每秒读一次面板进度/提示，便于定位卡在哪一步 */
  const probeState = `(() => {
    const p = document.getElementById('dts_item');
    const prog = p && p.querySelector('.progress');
    const t = document.getElementById('dts_toast_wrap');
    return JSON.stringify({
      progress: prog ? prog.textContent.replace(/\\s+/g,' ').trim() : '',
      toast: t ? t.textContent.replace(/\\s+/g,' ').trim() : ''
    });
  })()`;
  const t0 = Date.now();
  let newFiles = [];
  while (Date.now() - t0 < waitMs) {
    await new Promise((res) => setTimeout(res, 1500));
    const s = await c.send('Runtime.evaluate', { expression: probeState, returnByValue: true });
    const v = JSON.parse(s.result.value || '{}');
    if (v.progress || v.toast) console.log(`  [+${Math.round((Date.now() - t0) / 1000)}s]`, v.progress, '|', v.toast);
    newFiles = (fs.existsSync(DL) ? fs.readdirSync(DL) : []).filter((f) => !before.has(f));
    /* 等下载完成（不再出现 .crdownload） */
    if (newFiles.length && !newFiles.some((f) => f.endsWith('.crdownload'))) break;
  }
  await new Promise((res) => setTimeout(res, 1200));
  newFiles = (fs.existsSync(DL) ? fs.readdirSync(DL) : []).filter((f) => !before.has(f));

  /* 面板进度文案 */
  const st = await c.send('Runtime.evaluate', {
    expression: `(() => {
      const p = document.getElementById('dts_item');
      const prog = p && p.querySelector('.progress');
      const toast = document.getElementById('dts_toast_wrap');
      return JSON.stringify({
        progress: prog ? prog.textContent.trim() : '',
        toast: toast ? toast.textContent.trim() : ''
      });
    })()`,
    returnByValue: true
  });
  console.log('panel state:', st.result.value);

  const files = newFiles.map((f) => ({ name: f, size: fs.statSync(path.join(DL, f)).size }));
  console.log('\n=== DOWNLOADED (new in ' + DL + ') ===');
  if (!files.length) console.log('(empty)');
  files.forEach((f) => console.log(`  ${f.name}  ${(f.size / 1024).toFixed(1)} KB`));
  process.exit(0);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
