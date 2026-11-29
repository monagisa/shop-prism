/**
 * reopen.mjs —— 关掉旧商品页标签并重开（扩展重载后 content script 会变孤儿）
 * 用法: node tools/reopen.mjs "<url>" [port]
 */
const HOST = 'http://127.0.0.1:' + (process.argv[3] || process.env.CDP_PORT || '9333');
const url = process.argv[2];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const list = await (await fetch(HOST + '/json/list')).json();
  const host = new URL(url).host;
  for (const t of list.filter((x) => x.type === 'page' && x.url.includes(host))) {
    await fetch(HOST + '/json/close/' + t.id).catch(() => {});
    console.log('closed', t.url.slice(0, 90));
  }
  await sleep(800);
  const nt = await (await fetch(HOST + '/json/new?' + encodeURIComponent(url), { method: 'PUT' })).json();
  console.log('opened', nt.url.slice(0, 90));
  await sleep(9000);
  const l2 = await (await fetch(HOST + '/json/list')).json();
  console.log(
    'targets:',
    l2
      .filter((t) => t.type === 'page')
      .map((t) => t.url.slice(0, 80))
      .join(' | ')
  );
})();
