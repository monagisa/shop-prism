/**
 * jd-rates.mjs —— 用一个绑定京东商品的 rates 页验证京东评价/视频
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const EXT = process.env.DTS_EXT_ID || 'lghnfacfoolilffpohapkclchecdagfo';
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

/** 通过扩展页 / service worker 拿京东商品页的 tabId */
async function findJdTab() {
  const list = await (await fetch(HOST + '/json/list')).json();
  const extPage = list.find((x) => x.type === 'page' && x.url.startsWith('chrome-extension://'));
  if (extPage) {
    const p = await attach(extPage.webSocketDebuggerUrl);
    const id = await p.ev(`new Promise(r => chrome.tabs.query({url:'*://item.jd.com/*'}, t => r(t && t[0] ? t[0].id : 0)))`);
    p.ws.close();
    if (id) return id;
  }
  const nt = await (await fetch(HOST + '/json/new?' + encodeURIComponent(`chrome-extension://${EXT}/popup.html`), { method: 'PUT' })).json();
  const p = await attach(nt.webSocketDebuggerUrl);
  const id = await p.ev(`new Promise(r => chrome.tabs.query({url:'*://item.jd.com/*'}, t => r(t && t[0] ? t[0].id : 0)))`);
  p.ws.close();
  return id;
}

(async () => {
  const jdTab = await findJdTab();
  console.log('jd tabId:', jdTab);
  if (!jdTab) return console.log('jd tab not found');

  let list = await (await fetch(HOST + '/json/list')).json();
  for (const t of list.filter((x) => x.type === 'page' && x.url.includes('page/rates.html'))) {
    await fetch(HOST + '/json/close/' + t.id).catch(() => {});
  }
  const nt = await (
    await fetch(HOST + '/json/new?' + encodeURIComponent(`chrome-extension://${EXT}/page/rates.html?tabId=${jdTab}`), { method: 'PUT' })
  ).json();
  const np = await attach(nt.webSocketDebuggerUrl);
  for (let i = 0; i < 14; i++) {
    await sleep(1500);
    if ((await np.ev(`Number((document.querySelector('#loaded')||{}).textContent)||0`)) > 0) break;
  }
  console.log('京东加载:', await np.ev(`(document.querySelector('#loaded')||{}).textContent + ' / ' + (document.querySelector('#total')||{}).textContent`));
  console.log(
    '京东视频块:',
    await np.ev(`JSON.stringify([...document.querySelectorAll('.pics .pv')].slice(0,3).map(p => ({ hasImg: !!p.querySelector('img'), natural: p.querySelector('img') ? p.querySelector('img').naturalWidth : 0, src: (p.dataset.video||'').slice(0,80) })))`)
  );
  console.log(
    '行高/晒图:',
    await np.ev(`JSON.stringify({
      heights: [...new Set([...document.querySelectorAll('#rows tr')].slice(0,10).map(t => Math.round(t.getBoundingClientRect().height)))],
      more: [...document.querySelectorAll('#rows .pics .more')].slice(0,5).map(m => m.textContent),
      tan: getComputedStyle(document.querySelector('#rows .pics')).flexWrap,
      txt: [...document.querySelectorAll('#rows .cell-txt')].slice(0,2).map(t => getComputedStyle(t).whiteSpace)
    })`)
  );
  const pv = JSON.parse(
    await np.ev(`(() => {
      const p = document.querySelector('.pics .pv');
      if (!p) return 'null';
      const r = p.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) });
    })()`)
  );
  if (pv) {
    await np.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pv.x, y: pv.y, button: 'left', clickCount: 1 });
    await np.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pv.x, y: pv.y, button: 'left', clickCount: 1 });
    await sleep(2500);
    const jd = (await (await fetch(HOST + '/json/list')).json()).find((x) => x.type === 'page' && x.url.includes('item.jd.com'));
    const jp = await attach(jd.webSocketDebuggerUrl);
    for (let i = 0; i < 3; i++) {
      await sleep(1500);
      console.log(
        '京东遮罩:',
        await jp.ev(`(() => {
          const m = document.getElementById('dts_play_mask');
          if (!m) return 'no-mask';
          const v = m.querySelector('video');
          return 'mask rs=' + v.readyState + ' paused=' + v.paused + ' dur=' + (isFinite(v.duration) ? v.duration.toFixed(1) : '-') + ' err=' + (v.error ? v.error.code : '-');
        })()`)
      );
    }
    jp.ws.close();
  } else {
    console.log('京东这批评价没有视频');
  }
  np.ws.close();
})();
