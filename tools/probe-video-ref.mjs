/**
 * probe-video-ref.mjs —— 在商品页里用 <video> 试播同一地址，判断是不是 Referer 防盗链
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const prod = list.find((x) => x.type === 'page' && x.url.includes('detail.tmall.com'));
  if (!prod) return console.log('no product page');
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
  const ev = async (e, awaitPromise = true) =>
    (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise, userGesture: true })).result?.result?.value;

  const url = await ev(`window.__dts_vurl || ''`);
  const target = url || process.env.VIDEO_URL;
  if (!target) {
    /* 从 rates 页复制一个地址：由外部传入 */
    console.log('需要在 rates 页取地址');
    return ws.close();
  }

  await ev(`(() => {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.src = ${JSON.stringify(target)};
      v.muted = true;
      v.style.cssText = 'position:fixed;left:8px;bottom:8px;width:220px;z-index:999999';
      document.body.appendChild(v);
      window.__dts_probe_video = v;
      v.load();
      v.play().catch(() => {});
      setTimeout(() => resolve(v.readyState + '|' + (isFinite(v.duration) ? v.duration.toFixed(1) : '-') + '|' + (v.error ? v.error.code : '-')), 4000);
    });
  })()`).then((r) => console.log('页面内直连:', r));
  ws.close();
})();
