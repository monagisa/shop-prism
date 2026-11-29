/**
 * video-url.mjs —— 从 rates 页读取首个视频完整地址
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const t = list.find((x) => x.type === 'page' && x.url.includes('page/rates.html'));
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
    (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
  console.log(await ev(`([...document.querySelectorAll('.pics .pv')].map(p => p.dataset.video).join('\\n'))`));
  ws.close();
})();
