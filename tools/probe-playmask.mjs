/**
 * probe-playmask.mjs —— 检查商品页里的 #dts_play_mask 视频播放状态
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const prod = list.find((x) => x.type === 'page' && (x.url.includes('detail.tmall.com') || x.url.includes('item.jd.com')));
  if (!prod) return console.log('no product page');
  console.log('product:', prod.url.slice(0, 70));
  const ws = new WebSocket(prod.webSocketDebuggerUrl);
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
  const ev = async (e) =>
    (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true })).result?.result?.value;

  for (let i = 0; i < 5; i++) {
    await sleep(1200);
    console.log(
      await ev(`(() => {
        const m = document.getElementById('dts_play_mask');
        if (!m) return 'no-mask';
        const v = m.querySelector('video');
        return 'mask | rs=' + v.readyState + ' paused=' + v.paused + ' t=' + v.currentTime.toFixed(2) +
          ' err=' + (v.error ? v.error.code : '-') + ' dur=' + (isFinite(v.duration) ? v.duration.toFixed(1) : '-') +
          ' src=' + (v.currentSrc || v.src).slice(-30);
      })()`)
    );
  }
  const s = await send('Page.captureScreenshot', { format: 'png' });
  const fs = await import('node:fs');
  fs.writeFileSync('tools/shot-playmask.png', Buffer.from(s.result.data, 'base64'));
  console.log('shot: tools/shot-playmask.png');
  ws.close();
})();
