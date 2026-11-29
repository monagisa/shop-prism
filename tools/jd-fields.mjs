/**
 * jd-fields.mjs —— 在扩展 service worker 里抓京东评价接口，打印 videos 字段结构
 */
const HOST = 'http://127.0.0.1:' + (process.env.CDP_PORT || '9333');
const PID = process.env.JD_PID || '100254674410';

const list = await (await fetch(HOST + '/json/list')).json();
const sw = list.find((x) => x.type === 'service_worker' && x.url.includes('script/service_worker.js'));
if (!sw) {
  console.log('no service worker target');
  process.exit(0);
}
const ws = new WebSocket(sw.webSocketDebuggerUrl);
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

const expr = `(async () => {
  const url = 'https://club.jd.com/comment/productPageComments.action?callback=dtscb&productId=${PID}&score=0&sortType=5&page=0&pageSize=30&isShadowSku=0&fold=1';
  const r = await fetch(url, { headers: { referer: 'https://item.jd.com/${PID}.html' }, credentials: 'include' });
  const t = await r.text();
  const j = JSON.parse(t.slice(t.indexOf('(') + 1, t.lastIndexOf(')')));
  const c = j.comments.find((x) => x.videos && x.videos.length);
  return JSON.stringify({ n: j.comments.length, videos: c ? c.videos : 'none', videoUrlKeys: c && c.videos ? Object.keys(c.videos[0]) : [] });
})()`;

const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
console.log(res.result?.result?.value || JSON.stringify(res.result));
ws.close();
