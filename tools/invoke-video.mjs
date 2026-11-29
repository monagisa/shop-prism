/**
 * invoke-video.mjs —— 直接在 rates 页调用 openVideo，观察返回与商品页遮罩
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function attach(url) {
  const ws = new WebSocket(url);
  let seq = 0;
  const pend = new Map();
  const logs = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.consoleAPICalled') {
      logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      logs.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    }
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
  return { ws, send, ev, logs };
}

(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const rates = list.find((x) => x.type === 'page' && x.url.includes('page/rates.html'));
  const prod = list.find((x) => x.type === 'page' && x.url.includes('detail.tmall.com'));
  const rp = await attach(rates.webSocketDebuggerUrl);
  console.log('rates TAB_ID:', await rp.ev('typeof TAB_ID + " " + TAB_ID'));
  console.log(
    'openVideo:',
    await rp.ev(`(() => {
      try {
        const pv = document.querySelector('.pics .pv');
        openVideo(pv.dataset.video);
        return 'called ' + pv.dataset.video.slice(-24);
      } catch (e) { return 'ERR ' + e.message; }
    })()`)
  );
  await sleep(2500);
  console.log('rates 异常:', rp.logs.slice(-6).join(' | ') || '(none)');
  rp.ws.close();

  const pp = await attach(prod.webSocketDebuggerUrl);
  for (let i = 0; i < 4; i++) {
    await sleep(1500);
    console.log(
      await pp.ev(`(() => {
        const m = document.getElementById('dts_play_mask');
        if (!m) return 'no-mask';
        const v = m.querySelector('video');
        return 'mask rs=' + v.readyState + ' paused=' + v.paused + ' t=' + v.currentTime.toFixed(1) +
          ' dur=' + (isFinite(v.duration) ? v.duration.toFixed(1) : '-');
      })()`)
    );
  }
  console.log('product 异常:', pp.logs.slice(-6).join(' | ') || '(none)');
  pp.ws.close();
})();
