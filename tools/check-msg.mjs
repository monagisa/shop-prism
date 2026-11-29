/**
 * check-msg.mjs —— 从 rates 页测试向商品页 content script 发消息（DTS_PING / DTS_PLAY_VIDEO）
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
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
  console.log('pages:', list.filter((x) => x.type === 'page').map((x) => x.url.slice(0, 60)).join(' | '));
  const rates = list.find((x) => x.type === 'page' && x.url.includes('page/rates.html'));
  const rp = await attach(rates.webSocketDebuggerUrl);

  console.log(
    'tabs.query:',
    await rp.ev(`new Promise((res) => chrome.tabs.query({}, (list) => res(list.map(t => t.id + ':' + t.url.slice(0, 46)).join('\\n'))))`)
  );
  const tabId = await rp.ev(`new Promise((res) => chrome.tabs.query({url: '*://*detail.tmall.com/*'}, (list) => res(list[0] ? list[0].id : 0)))`);
  console.log('tmall tabId:', tabId);
  console.log(
    'PING:',
    await rp.ev(
      `new Promise((res) => chrome.tabs.sendMessage(${tabId}, {action:'DTS_PING'}, (r) => res(JSON.stringify(r) + ' err=' + (chrome.runtime.lastError ? chrome.runtime.lastError.message : '-'))))`
    )
  );
  const vurl = await rp.ev(`document.querySelector('.pics .pv').dataset.video`);
  console.log(
    'PLAY:',
    await rp.ev(
      `new Promise((res) => chrome.tabs.sendMessage(${tabId}, {action:'DTS_PLAY_VIDEO', url:${JSON.stringify(vurl)}}, (r) => res(JSON.stringify(r) + ' err=' + (chrome.runtime.lastError ? chrome.runtime.lastError.message : '-'))))`
    )
  );
  await sleep(1200);
  rp.ws.close();

  const prod = list.find((x) => x.type === 'page' && x.url.includes('detail.tmall.com'));
  const pp = await attach(prod.webSocketDebuggerUrl);
  await sleep(2500);
  console.log(
    'product mask:',
    await pp.ev(`(() => {
      const m = document.getElementById('dts_play_mask');
      if (!m) return 'no-mask';
      const v = m.querySelector('video');
      return 'mask rs=' + v.readyState + ' paused=' + v.paused + ' dur=' + (isFinite(v.duration) ? v.duration.toFixed(1) : '-');
    })()`)
  );
  pp.ws.close();
})();
