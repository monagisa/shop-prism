/* popup.js —— 当前页状态 + 精简快捷入口
   设计原则：状态优先。当前页能干什么一眼看出来，跳转入口收起来不抢视线。 */

/* 常用 6 个：覆盖绝大多数使用场景，直接铺开 */
const BUYER_TOP = [
  { name: '淘宝', url: 'https://www.taobao.com' },
  { name: '天猫', url: 'https://www.tmall.com' },
  { name: '京东', url: 'https://www.jd.com' },
  { name: '1688', url: 'https://www.1688.com' },
  { name: '拼多多', url: 'https://mobile.yangkeduo.com' },
  { name: '抖音', url: 'https://www.douyin.com' }
];

/* 其余买家端，折叠 */
const BUYER_MORE = [
  { name: '小红书', url: 'https://www.xiaohongshu.com' },
  { name: 'Amazon', url: 'https://www.amazon.com' },
  { name: 'Temu', url: 'https://www.temu.com' },
  { name: 'eBay', url: 'https://www.ebay.com' },
  { name: 'Shopee', url: 'https://shopee.sg' },
  { name: '速卖通', url: 'https://www.aliexpress.com' },
  { name: 'Ozon', url: 'https://www.ozon.ru' }
];

/* 商家端：一律折叠。URL 取真正的工作台路由，不是官网首页：
   · 抖店根域 fxg.jinritemai.com 是入驻介绍页，工作台在 /ffa/mshop/homepage/index
   · 拼多多商家根域 302 到 /login/?redirectUrl=/，直接给 /home/ */
const SELLER = [
  { name: '抖店', url: 'https://fxg.jinritemai.com/ffa/mshop/homepage/index' },
  { name: '拼多多商家', url: 'https://mms.pinduoduo.com/home/' },
  { name: '生意参谋', url: 'https://sycm.taobao.com/portal/home.htm' },
  { name: '电商罗盘', url: 'https://compass.jinritemai.com/shop' },
  { name: '千牛', url: 'https://qn.taobao.com/home.htm' },
  { name: '京麦', url: 'https://shop.jd.com/' },
  { name: '1688工作台', url: 'https://work.1688.com/' },
  { name: '拼多多推广', url: 'https://yingxiao.pinduoduo.com/' },
  { name: '万相台', url: 'https://one.alimama.com/' },
  { name: '千川', url: 'https://qianchuan.jinritemai.com' }
];

/* 兜底判断（拿不到 content script 回包时用） */
const MERCHANT = /^(fxg|buyin|qianchuan|compass|compassbrand)\.jinritemai\.com$|^mms\.pinduoduo\.com$|^mms\.yangkeduo\.com$|^live\.pinduoduo\.com$|^yingxiao\.pinduoduo\.com$|^sycm\.taobao\.com$|^qn\.(taobao|tmall)\.com$|^myseller\.(taobao|tmall)\.com$|^trade\.taobao\.com$|^one\.alimama\.com$|^shop\.jd\.com$|^passport\.shop\.jd\.com$|^sz\.jd\.com$|^work\.1688\.com$|^sycm\.1688\.com$|^(ark|pgy|ad)\.xiaohongshu\.com$|^login\.taobao\.com$|^loginmyseller\.taobao\.com$/;

document.getElementById('ver').textContent = 'v' + chrome.runtime.getManifest().version;

/* ---------------- 快捷入口 ---------------- */
function renderLinks(boxId, list, merchant) {
  const box = document.getElementById(boxId);
  if (!box) return;
  list.forEach((l) => {
    const n = document.createElement('div');
    n.className = 'card' + (merchant ? ' is-merchant' : '');
    n.appendChild(document.createTextNode(l.name));
    n.title = l.url;
    n.addEventListener('click', () => {
      chrome.tabs.create({ url: l.url });
      window.close();
    });
    box.appendChild(n);
  });
}
renderLinks('linksTop', BUYER_TOP, false);
renderLinks('linksMore', BUYER_MORE, false);
renderLinks('linksSeller', SELLER, true);

/* ---------------- 折叠 ---------------- */
function bindFold(btnId, foldId) {
  const btn = document.getElementById(btnId);
  const fold = document.getElementById(foldId);
  if (!btn || !fold) return;
  btn.addEventListener('click', () => {
    const on = fold.classList.toggle('on');
    btn.classList.toggle('on', on);
  });
}
bindFold('btnMore', 'foldBuyer');
bindFold('btnSeller', 'foldSeller');

/* ---------------- 选品池快捷入口与计数 ---------------- */
const poolBtn = document.getElementById('btnPool');
if (poolBtn) {
  poolBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('page/pool.html') });
    window.close();
  });
}
try {
  chrome.storage.local.get(['sp_pool_items', 'sp_pool_shops', 'sp_pool_history'], (o) => {
    const el = document.getElementById('poolStat');
    if (!el || !o) return;
    const n1 = Array.isArray(o.sp_pool_items) ? o.sp_pool_items.length : 0;
    const n2 = Array.isArray(o.sp_pool_shops) ? o.sp_pool_shops.length : 0;
    const n3 = Array.isArray(o.sp_pool_history) ? o.sp_pool_history.length : 0;
    el.textContent = `商品库 ${n1} · 重点店铺 ${n2} · 监控历史 ${n3}`;
  });
} catch (e) { /* ignore */ }

/* ---------------- 当前页状态 ---------------- */
let TAB_ID = null;

function setState(kind, title, sub, { icon, refresh, open } = {}) {
  const box = document.getElementById('st');
  box.className = 'st' + (kind ? ' ' + kind : '');
  document.getElementById('stIco').textContent = icon || (kind === 'ok' ? '✓' : kind === 'warn' ? '!' : '–');
  document.getElementById('stTitle').textContent = title;
  document.getElementById('stSub').innerHTML = sub || '';
  const act = document.getElementById('stAct');
  act.hidden = !refresh;
  if (refresh) {
    act.onclick = () => { chrome.tabs.reload(); window.close(); };
  }
  const op = document.getElementById('stOpen');
  op.hidden = !open;
  if (open) {
    op.onclick = () => {
      if (!TAB_ID) return;
      chrome.tabs.sendMessage(TAB_ID, { action: 'DTS_OPEN_LIST' }, () => {
        void chrome.runtime.lastError;
        window.close();
      });
    };
  }
}

const pingTab = (tabId) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(null), 700);
  try {
    chrome.tabs.sendMessage(tabId, { action: 'DTS_PING' }, (r) => {
      clearTimeout(timer);
      resolve(chrome.runtime.lastError ? null : r || null);
    });
  } catch (e) {
    clearTimeout(timer);
    resolve(null);
  }
});

const MODE_LABEL = { detail: '素材面板', data: '数据页面板', list: '商品列表面板' };

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  TAB_ID = tab.id || null;
  let host = '';
  try { host = new URL(tab.url).hostname; } catch (e) { /* ignore */ }

  const ping = tab.id ? await pingTab(tab.id) : null;

  if (ping && ping.ok && ping.mode) {
    const modeText = MODE_LABEL[ping.mode] || ping.mode;
    const where = host ? `<b>${host}</b> · ` : '';

    /* 列表页：不管现在开着还是收起了，都给一个「打开面板」的按钮 */
    if (ping.mode === 'list') {
      if (ping.mounted) {
        setState('ok', `${modeText}已就绪`, `${where}在页面右侧，点 × 会收成小胶囊`, { open: true });
      } else if (ping.collapsed) {
        setState('warn', `${modeText}已收起`, `${where}点下面的按钮展开`, { open: true });
      } else {
        setState('warn', `${modeText}未打开`, `${where}点下面的按钮打开`, { open: true });
      }
      return;
    }

    if (ping.mounted) {
      setState('ok', `${modeText}已就绪`, `${where}在页面右侧，可拖动调整位置`);
    } else if (ping.detail) {
      setState('warn', `${modeText}正在加载`, `${where}若一直没出现，点刷新重试一次`, { refresh: true });
    } else {
      setState('warn', `${modeText}正在加载`, where || '稍等片刻', { refresh: true });
    }
    return;
  }

  if (host && MERCHANT.test(host)) {
    setState('ok', '数据页面板', `<b>${host}</b> · 可把当前页表格导出成 CSV`);
    return;
  }

  setState('off', '当前页不支持采集', host ? `<b>${host}</b> · 打开商品详情页或商家后台即可` : '打开商品详情页或商家后台即可');
})();
