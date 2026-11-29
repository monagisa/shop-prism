/**
 * close-mask.mjs —— 关闭商品页遮罩，验证是否自动切回 rates 页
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
  return { ws, ev };
}

(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const prod = list.find((x) => x.type === 'page' && x.url.includes('detail.tmall.com'));
  const rates = list.find((x) => x.type === 'page' && x.url.includes('page/rates.html'));
  const pp = await attach(prod.webSocketDebuggerUrl);
  console.log('关闭前:', await pp.ev(`(document.getElementById('dts_play_mask') ? 'mask-on' : 'no-mask')`));
  await pp.ev(`document.querySelector('#dts_play_mask .dv-close')?.click()`);
  await sleep(800);
  console.log('关闭后:', await pp.ev(`(document.getElementById('dts_play_mask') ? 'still-on' : 'removed')`));
  pp.ws.close();

  const rp = await attach(rates.webSocketDebuggerUrl);
  console.log(
    'rates 是否回到前台:',
    await rp.ev(`new Promise((res) => chrome.tabs.query({active:true,currentWindow:true}, (t) => res(t[0] ? t[0].id + ':' + t[0].url.slice(0, 46) : 'none')))`)
  );
  rp.ws.close();
})();
