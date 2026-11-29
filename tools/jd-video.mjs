/**
 * jd-video.mjs —— 打开京东商品的评价页，取一条带视频的评价并播放验证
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

(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const jd = list.find((x) => x.type === 'page' && x.url.includes('item.jd.com'));
  if (!jd) return console.log('no jd page');
  console.log('jd page:', jd.url.slice(0, 60));

  const jp = await attach(jd.webSocketDebuggerUrl);
  console.log(
    'DTS_RATES(jd):',
    await jp.ev(`new Promise((res) => chrome.runtime.sendMessage({action:'x'}, () => res('skip')))`)
  );
  /* 直接问 content script：京东页自己发一页评价 */
  const r = await jp.ev(`(async () => {
    try {
      const mod = await import(chrome.runtime.getURL('source/core/rate.js'));
      const pg = await import(chrome.runtime.getURL('source/adapters/jd.js'));
      const fetcher = mod.makeRateFetcher(pg.default || pg.adapter || {});
      const page = await fetcher({ itemId: '100254674410', pageNo: 1, pageSize: 30 });
      const withV = page.list.filter((x) => x.video).slice(0, 3).map((x) => ({ v: x.video, cover: (x.videoCover || '').slice(0, 90) }));
      return JSON.stringify({ total: page.stat && page.stat.total, n: page.list.length, videos: page.list.filter((x) => x.video).length, withV });
    } catch (e) { return 'ERR ' + e.message; }
  })()`);
  console.log('京东评价视频:', r);
  jp.ws.close();
})();
