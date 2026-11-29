/**
 * probe-video.mjs —— 打开视频缩略并连续观察 video 元素加载/播放状态
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const t = list.find((x) => x.type === 'page' && x.url.includes('page/rates.html'));
  if (!t) return console.log('no rates page');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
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

  const pv = JSON.parse(
    await ev(`(() => {
      const p = document.querySelector('.pics .pv');
      const r = p.getBoundingClientRect();
      return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) });
    })()`)
  );
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pv.x, y: pv.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pv.x, y: pv.y, button: 'left', clickCount: 1 });

  for (let i = 0; i < 6; i++) {
    await sleep(1500);
    console.log(
      await ev(`(() => {
        const m = document.getElementById('dts-video-mask');
        if (!m) return 'no-mask';
        const v = m.querySelector('video');
        return m.className + ' | rs=' + v.readyState + ' paused=' + v.paused + ' t=' + v.currentTime.toFixed(2) +
          ' err=' + (v.error ? v.error.code + ':' + v.error.message : '-') +
          ' dur=' + (isFinite(v.duration) ? v.duration.toFixed(1) : '-') +
          ' net=' + v.networkState;
      })()`)
    );
  }
  ws.close();
})();
