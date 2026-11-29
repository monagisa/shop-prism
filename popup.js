/* popup.js —— 导航 + 当前页状态检测 */
const LINKS = [
  { name: '淘宝', url: 'https://www.taobao.com' },
  { name: '天猫', url: 'https://www.tmall.com' },
  { name: '京东', url: 'https://www.jd.com' },
  { name: '1688', url: 'https://www.1688.com' },
  { name: '抖店', url: 'https://fxg.jinritemai.com' },
  { name: '拼多多', url: 'https://mms.pinduoduo.com' },
  { name: '生意参谋', url: 'https://sycm.taobao.com' },
  { name: '电商罗盘', url: 'https://compass.jinritemai.com' },
  { name: '灰豚数据', url: 'https://www.huitun.com' }
];

const DETAIL_RULES = [
  { key: '淘宝/天猫', test: (h) => /detail\.tmall|item\.taobao|new-item|traveldetail|detail\.tmall\.hk/.test(h) },
  { key: '京东', test: (h) => /item\.jd\.com/.test(h) },
  { key: '1688', test: (h) => /detail\.1688\.com/.test(h) },
  { key: '抖音', test: (h) => /jinritemai|douyin\.com/.test(h) },
  { key: '拼多多', test: (h) => /pinduoduo|yangkeduo/.test(h) }
];

document.getElementById('ver').textContent = 'v' + chrome.runtime.getManifest().version;

const box = document.getElementById('links');
LINKS.forEach((l) => {
  const n = document.createElement('div');
  n.className = 'card';
  n.textContent = l.name;
  n.addEventListener('click', () => {
    chrome.tabs.create({ url: l.url });
    window.close();
  });
  box.appendChild(n);
});

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  let host = '';
  try { host = new URL(tab.url).hostname; } catch (e) { /* ignore */ }
  document.getElementById('curUrl').textContent = host || tab.url || '—';

  const hit = DETAIL_RULES.find((r) => host && r.test(host));
  const stateEl = document.getElementById('curState');
  if (hit) {
    stateEl.textContent = `已识别为 ${hit.key} 页面，右侧面板可直接下载`;
    stateEl.classList.remove('warn');
  } else {
    stateEl.textContent = '当前页面不支持采集，请打开商品详情页';
    stateEl.classList.add('warn');
  }
})();
