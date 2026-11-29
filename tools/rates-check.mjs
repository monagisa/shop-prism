/**
 * rates-check.mjs —— 通用商品页评价弹窗检查
 * 用法: PAGE_MATCH=detail.tmall.com node tools/rates-check.mjs
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const EXT = process.env.DTS_EXT_ID || 'lghnfacfoolilffpohapkclchecdagfo';
const MATCH = process.env.PAGE_MATCH || 'detail.tmall.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function attach(url) {
  const ws = new WebSocket(url);
  let seq = 0;
  const pend = new Map();
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) {
      pend.get(m.id)(m);
      pend.delete(m.id);
    }
  });
  await new Promise((r) => ws.addEventListener('open', r));
  const send = (method, params = {}) =>
    new Promise((res) => {
      const id = ++seq;
      pend.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send('Runtime.enable');
  const ev = async (e) =>
    (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;
  return { ws, send, ev };
}

(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const extPage = list.find((x) => x.type === 'page' && x.url.startsWith('chrome-extension://'));
  let tabId = 0;
  const ask = async (t) => {
    const p = await attach(t.webSocketDebuggerUrl);
    const id = await p.ev(`new Promise(r => chrome.tabs.query({url:'*://${MATCH}/*'}, t => r(t && t[0] ? t[0].id : 0)))`);
    p.ws.close();
    return id;
  };
  if (extPage) tabId = await ask(extPage);
  if (!tabId) {
    const nt0 = await (await fetch(HOST + '/json/new?' + encodeURIComponent(`chrome-extension://${EXT}/popup.html`), { method: 'PUT' })).json();
    tabId = await ask(nt0);
  }
  console.log('tabId:', tabId);
  if (!tabId) return console.log('product tab not found');

  for (const t of list.filter((x) => x.type === 'page' && x.url.includes('page/rates.html'))) {
    await fetch(HOST + '/json/close/' + t.id).catch(() => {});
  }
  const nt = await (
    await fetch(HOST + '/json/new?' + encodeURIComponent(`chrome-extension://${EXT}/page/rates.html?tabId=${tabId}`), { method: 'PUT' })
  ).json();
  const np = await attach(nt.webSocketDebuggerUrl);
  for (let i = 0; i < 14; i++) {
    await sleep(1500);
    if ((await np.ev(`Number((document.querySelector('#loaded')||{}).textContent)||0`)) > 0) break;
  }
  console.log('加载:', await np.ev(`(document.querySelector('#loaded')||{}).textContent + ' / ' + (document.querySelector('#total')||{}).textContent`));
  console.log(
    '单元格:',
    await np.ev(`JSON.stringify({
      heights: [...new Set([...document.querySelectorAll('#rows tr')].slice(0,10).map(t => Math.round(t.getBoundingClientRect().height)))],
      tan: getComputedStyle(document.querySelector('#rows .pics')).flexWrap,
      more: [...document.querySelectorAll('#rows .pics .more')].slice(0,5).map(m => m.textContent),
      pv: [...document.querySelectorAll('.pics .pv')].slice(0,3).map(p => ({ img: !!p.querySelector('img'), play: !!p.querySelector('.pv-play'), src: (p.querySelector('img')||{}).src ? p.querySelector('img').src.slice(0,60) : '(none)' })),
      txt: [...document.querySelectorAll('#rows .cell-txt')].slice(0,2).map(t => getComputedStyle(t).whiteSpace)
    })`)
  );
  np.ws.close();
})();
