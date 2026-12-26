/**
 * adapters/taobao.js —— 淘宝 / 天猫 / 天猫国际 / 飞猪旅行详情页
 *
 * 数据来源优先级：
 *   1) 页面内嵌 JSON（__INIT_DATA__ / apiStack / g_config / __PAGE_DATA__）
 *   2) DOM 解析（新版 Vue SSR class* 选择器 + 旧版 DOM id）
 *   3) 详情图 descUrl 远程抓取 + 正则提取
 */
import { pickText, formatPicUrl, safeName, callMtop, callPage, callBackground } from '../core/util.js';
import { resolveCategoryName } from '../core/categories.js';

/* 好评率：可能是 "98.6%"、98.6、0.986，或 {rateText:"近3个月好评率高达100.0%"} */
function pickFavRate(v) {
  if (v == null) return '';
  if (typeof v === 'number') {
    if (!isFinite(v) || v <= 0) return '';
    return `${v <= 1 ? (v * 100).toFixed(1) : v.toFixed(1)}%`;
  }
  if (typeof v === 'string') {
    const m = v.match(/(\d+(?:\.\d+)?)\s*%/);
    if (m) return `${m[1]}%`;
    const n = Number(v);
    if (isFinite(n) && n > 0) return `${n <= 1 ? (n * 100).toFixed(1) : n.toFixed(1)}%`;
    return '';
  }
  if (typeof v === 'object') {
    for (const key of ['rateText', 'text', 'value', 'rate', 'desc']) {
      const got = pickFavRate(v[key]);
      if (got) return got;
    }
  }
  return '';
}

/* ---------------- 商品附加字段 ----------------
 * 原来只取标题/店铺/价格/类目/ID。原版的信息条还有旺旺号、SKU 数、评价数、收藏、
 * 付款人数、店铺 ID 等。这些在页面内嵌 JSON（__ICE_APP_CONTEXT__.loaderData）里，
 * 但 content script 是隔离世界，读不到页面的 window 变量 —— 得让主世界的桥代取。
 * 拿不到的再从 DOM 文本里正则抠。
 */
async function collectExtra(itemId) {
  const out = {};
  let pd = null;
  try {
    const r = await callPage('pageData', null, 8000);
    pd = r && r.ok ? r.data : null;
  } catch (e) {
    pd = null;
  }
  if (pd) {
    const s = pd.seller || {};
    const rate = pd.rate || {};
    const card = pd.card || {};
    const del = pd.delivery || {};
    const sku = pd.sku || {};
    out.sellerNick = s.sellerNick || '';
    const shopUrl = s.pcShopUrl || card.shopUrl || '';
    out.shopUrl = shopUrl ? (/^\/\//.test(shopUrl) ? `https:${shopUrl}` : shopUrl) : '';
    out.shopId = s.sellerId || '';
    out.sellerType = card.sellerType || s.sellerType || '';
    out.rateCount = rate.totalCount || '';
    /* favorableRate 有两种形态：字符串（"98.6%"）或对象（{rateText:"近3个月好评率高达100.0%"}） */
    out.favRate = pickFavRate(rate.favorableRate);
    out.starNum = card.starNum || '';
    out.storeCard = {
      shopName: card.shopName || s.shopName || '',
      shopIcon: card.shopIcon || '',
      shopUrl: card.shopUrl || out.shopUrl || '',
      sellerType: card.sellerType || s.sellerType || '',
      creditLevel: card.creditLevel || '',
      overallScore: card.overallScore || '',
      starNum: card.starNum || '',
      evaluates: card.evaluates || [],
      labels: card.labels || []
    };
    out.skuCount = sku.count || 0;
    out.skuProps = (sku.propNames || []).join(' / ');
    out.skuDetails = Array.isArray(sku.details)
      ? sku.details.map((d) => ({
          skuId: d.skuId || '',
          specs: d.specs || '',
          price: d.price || '',
          promoPrice: d.promoPrice || '',
          stock: d.stock || '',
          imageUrl: d.imageUrl ? tbPic(d.imageUrl) : ''
        }))
      : [];
    out.deliverFrom = del.deliveryFromAddr || '';
    out.freight = del.freight || '';
    const pr = pd.price || {};
    out.price = pr.priceText || '';
    out.pdSold = (pd.item && pd.item.sold) || '';
    if (pd.item && pd.item.categoryId) out.categoryId = String(pd.item.categoryId);
    if (pd.item && pd.item.rootCategoryId) out.rootCategoryId = String(pd.item.rootCategoryId);
    const itemCatName = [pd.item && pd.item.rootCategoryName, pd.item && pd.item.categoryName].filter(Boolean).join(' > ');
    out.category = (pd.crumbs || []).filter(Boolean).join(' > ') || itemCatName;
    if (Array.isArray(pd.props) && pd.props.length) out.attrs = pd.props;
  }

  /* 收藏人数 / 类目 ID / 商品参数：走 mtop 详情接口（页面主世界代发，自带签名）。 */
  if (itemId) {
    try {
      const r = await callMtop('mtop.taobao.detail.getdetail', '6.0', { itemNumId: String(itemId) }, 12000);
      const dataNode = (r && r.ok && r.data && r.data.data) || null;
      const it = (dataNode && dataNode.item) || null;
      if (it) {
        if (it.favcount != null && it.favcount !== '') out.favCount = String(it.favcount);
        if (it.categoryId) out.categoryId = String(it.categoryId);
        if (it.rootCategoryId) out.rootCategoryId = String(it.rootCategoryId);
        if (!out.category && (it.categoryName || it.rootCategoryName)) {
          out.category = [it.rootCategoryName, it.categoryName].filter(Boolean).join(' > ');
        }
        if (it.skuText && !out.skuProps) out.skuProps = String(it.skuText).trim();
      }
      const gp = dataNode && dataNode.props && dataNode.props.groupProps;
      if (Array.isArray(gp) && gp.length) {
        const attrs = Array.isArray(out.attrs) ? [...out.attrs] : [];
        const seenAttr = new Set(attrs.map((a) => a.name));
        gp.forEach((grp) => {
          if (!grp || typeof grp !== 'object') return;
          Object.values(grp).forEach((arr) => {
            if (!Array.isArray(arr)) return;
            arr.forEach((pair) => {
              if (!pair || typeof pair !== 'object') return;
              Object.entries(pair).forEach(([k, v]) => {
                const kk = String(k || '').trim();
                const vv = String(v == null ? '' : v).trim();
                if (kk && vv && !seenAttr.has(kk)) {
                  seenAttr.add(kk);
                  attrs.push({ name: kk, value: vv });
                }
              });
            });
          });
        });
        out.attrs = attrs.slice(0, 60);
      }
    } catch (e) {
      /* 接口不可用就退回到 DOM / 页面数据 */
    }
  }

  /* 从商品参数回填品牌 / 货号，便于发品素材包自动带出 */
  if (Array.isArray(out.attrs)) {
    for (const a of out.attrs) {
      if (!out.brand && /^品牌$/.test(a.name) && a.value && !/^(other|其他|无品牌)$/i.test(a.value)) out.brand = a.value;
      if (!out.itemNo && /^(货号|款号|商品编号)$/.test(a.name) && a.value) out.itemNo = a.value;
    }
  }

  /* DOM 文本兜底：已售 / 付款人数 / 收藏 / 问大家 只在页面上有 */
  const t = (document.body && document.body.innerText) || '';
  const g = (re) => {
    const m = t.match(re);
    return m ? String(m[1]).trim() : '';
  };
  out.sold = out.pdSold || g(/已售\s*([\d.]+\s*万?\+?)/) || g(/月销\s*([\d.]+\s*万?\+?)/);
  out.monthSold = g(/月销\s*([\d.]+\s*万?\+?)/) || g(/([\d.]+\s*万?\+?)\s*人收货/);
  out.payCnt = g(/([\d.]+\s*万?\+?)\s*人付款/) || g(/([\d.]+\s*万?\+?)\s*人已买/) || g(/付款人数[^\d]{0,4}([\d.]+\s*万?\+?)/);
  out.collect = out.collect || g(/([\d.]+\s*万?\+?)\s*人收藏/) || g(/收藏[^\d]{0,4}([\d.]+\s*万?\+?)/);
  out.askCnt = g(/([\d.]+\s*万?\+?)\s*个问题/) || g(/问大家[^\d]{0,6}([\d.]+\s*万?\+?)/) || g(/([\d.]+\s*万?\+?)\s*人问/);
  out.repeatBuyer = g(/回头客\s*([\d.]+\s*万?\+?)\s*人/);
  out.addCart = g(/([\d.]+\s*万?\+?)\s*人加购/);
  /* 类目兜底：面包屑/接口中文名优先，否则将淘宝类目 ID 精确映射为中文 */
  out.category = resolveCategoryName({
    platform: '淘宝',
    category: out.category,
    categoryId: out.categoryId,
    rootCategoryId: out.rootCategoryId,
    title: (pd && pd.item && pd.item.title) || document.title || '',
    attrs: out.attrs
  });
  return out;
}

/* ---------------- 详情图异步缓存 ----------------
 * 详情图走 mtop 接口，一次 1~3 秒；不能阻塞面板首屏，所以做成「后台先跑、跑完通知」：
 * extract() 首次调用就启动请求，未就绪时先返回空数组，就绪后派发 dts-desc-ready 让面板重渲染。
 */
let descPromise = null;
let descCache = null;
let descKey = '';

function startDescFetch(itemId) {
  if (descPromise && descKey === String(itemId)) return descPromise;
  descKey = String(itemId);
  descCache = null;
  descPromise = (async () => {
    try {
      const r = await callMtop('mtop.taobao.detail.getdesc', '6.0', { id: String(itemId) }, 25000);
      if (!r.ok || !r.data) return [];
      const d = r.data.data || r.data;
      const html = d.pcDescContent || d.descContent || d.wdescContent || (typeof d === 'string' ? d : '');
      let imgs = [];
      if (html && String(html).length > 40) imgs = imgsFromHtml(String(html));
      if (!imgs.length) {
        const mods = d.modules || d.components;
        if (mods) imgs = dedupe(imgsFromHtml(JSON.stringify(mods)));
      }
      return imgs;
    } catch (e) {
      return [];
    }
  })().then((imgs) => {
    descCache = imgs;
    try { window.dispatchEvent(new CustomEvent('dts-desc-ready', { detail: { count: imgs.length } })); } catch (e) { /* ignore */ }
    return imgs;
  });
  return descPromise;
}

/* ---------------- 字段选择器表（对齐原版） ---------------- */
const SEL = {
  title: ['[class*="mainTitle--"]', '[class*="MainTitle--"]', '#tbpc-detail-item-title', '#J_Title h1', 'h1[class*="ItemTitle"]', '.tb-main-title'],
  shopName: ['[class*="shopName--"]', '[class*="ShopHeader--shopName"]', '.tb-shop-name', '#J_ShopInfo .shop-name', '.slogo-shopname', '[class*="ShopInfo--shopName"]'],
  price: ['[class*="priceText--"]', '[class*="Price--priceText"]', '#J_StrPriceModBox .tb-rmb-num', '#J_PromoPriceNum', '.tm-price', '.tb-rmb-num'],
  sales: ['[class*="soldCount--"]', '[class*="SoldCount"]', '#J_SellCounter', '.tm-ind-sellCount .tm-count', '[class*="saleCount"]'],
  category: ['[class*="crumbs--"]', '#J_CrumbSlideCon', '.tb-breadcrumb', '[class*="Breadcrumb"]'],
  thumbs: ['[class*="thumbnailItem--"]', '[class*="thumbnailsWrap--"] [class*="thumbnailItem"]', '#J_UlThumb li', '.tb-thumb li', '[class*="PicGallery"] [class*="thumb"]'],
  skuImg: [
    '#choose-attrs .item',
    '[class*="skuItemWrapper--"] [class*="valueItem--"]',
    '[class*="skuItem--"] [class*="valueItem--"]',
    '[class*="SkuContent--"] [class*="skuItem"]',
    '[class*="skuItem--"] img',
    '[class*="SkuContent--"] img',
    '#J_isku .tb-sku li a',
    '.tb-sku li a',
    '[class*="valueItem--"]'
  ],
  descBox: ['#description', '#J_DivItemDesc', '#desc-lazyload-container', '[class*="descV8"]', '[class*="DetailDesc--"]', '#J_Desc']
};

/* ---------------- 页面内嵌数据 ---------------- */
function getPageData() {
  const cands = [];
  const push = (v) => { if (v && typeof v === 'object') cands.push(v); };
  /* 2025 版详情页（pc-detail-ssr）的数据全在 __ICE_APP_CONTEXT__ 里，别漏了它 */
  push(window.__ICE_APP_CONTEXT__);
  push(window.__INIT_DATA__);
  push(window.__PAGE_DATA__);
  push(window.__NEXT_DATA__);
  push(window.g_config);
  push(window.__globalData);
  push(window.__DETAIL_DATA__);
  push(window._DATA_);
  return cands;
}

/** 深度查找第一个满足 predicate 的对象 */
function deepFind(root, predicate, depth = 0, seen = new Set()) {
  if (!root || typeof root !== 'object' || depth > 8 || seen.has(root)) return null;
  seen.add(root);
  try {
    if (predicate(root)) return root;
  } catch (e) { /* ignore */ }
  const keys = Array.isArray(root) ? root.keys() : Object.keys(root);
  for (const k of keys) {
    const v = root[k];
    if (v && typeof v === 'object') {
      const got = deepFind(v, predicate, depth + 1, seen);
      if (got) return got;
    }
  }
  return null;
}

/** 从 apiStack 里挖出 data（原版同款逻辑） */
function fromApiStack(pageData) {
  const apiStack = deepFind(pageData, (o) => Array.isArray(o.apiStack) && o.apiStack.length);
  if (!apiStack) return null;
  try {
    let v = JSON.parse(apiStack.apiStack[0].value);
    v = (v && v.global && v.global.data) || v;
    return v;
  } catch (e) {
    return null;
  }
}

/** 2025 版详情页 SSR 数据：__ICE_APP_CONTEXT__.loaderData.home.data.res
 *  里面是 { item, skuBase, skuCore, seller, componentsVO, ... } —— 商品附加字段全在这 */
function fromIce() {
  try {
    const c = window.__ICE_APP_CONTEXT__;
    const res = c && c.loaderData && c.loaderData.home && c.loaderData.home.data && c.loaderData.home.data.res;
    return res || null;
  } catch (e) {
    return null;
  }
}

function itemIdFromUrl() {
  try {
    const u = new URL(location.href);
    const id = u.searchParams.get('id') || u.searchParams.get('itemId');
    if (id) return String(id);
    const m = u.pathname.match(/\/item\/(\d+)/);
    return m ? m[1] : '';
  } catch (e) {
    return '';
  }
}

/**
 * 淘宝图床补扩展名。
 * SKU 图常给 `...-0-scmitem176000` 这种没有后缀的地址，直接请求是 404，
 * 补上 `.jpg` 才能拿到原图（实测 201786B）。
 */
function tbPic(url) {
  const n = formatPicUrl(url);
  if (!n) return '';
  try {
    const u = new URL(n);
    const last = u.pathname.split('/').pop() || '';
    if (!/\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(last)) {
      u.pathname = u.pathname + '.jpg';
      return u.toString();
    }
    return n;
  } catch (e) {
    return n;
  }
}

/** 主图：优先缩略图容器（去掉尺寸后缀得原图） */
function collectImages(pageItem) {
  const out = [];
  /* 1) 页面数据里的 item.images */
  if (pageItem && Array.isArray(pageItem.images) && pageItem.images.length) {
    pageItem.images.forEach((u) => { const n = tbPic(u); if (n) out.push(n); });
  }
  if (out.length) return dedupe(out);

  /* 2) DOM 缩略图 */
  for (const sel of SEL.thumbs) {
    const boxes = Array.from(document.querySelectorAll(sel));
    if (!boxes.length) continue;
    boxes.forEach((box) => {
      const img = box.querySelector('img') || (box.tagName === 'IMG' ? box : null);
      if (!img) return;
      const raw = img.getAttribute('src') || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-ks-lazyload');
      const n = tbPic(raw);
      if (n) out.push(n);
    });
    if (out.length) return dedupe(out);
  }

  /* 3) 兜底：大图预览区 */
  document.querySelectorAll('[class*="PicGallery"] img, [class*="preview--"] img, [class*="mainPic--"] img').forEach((img) => {
    const n = tbPic(img.getAttribute('src') || img.getAttribute('data-src'));
    if (n) out.push(n);
  });
  return dedupe(out);
}

function dedupe(arr) {
  return Array.from(new Set(arr.filter(Boolean)));
}

/* ---------------- 主图视频 ---------------- */
function collectVideos(pageItem) {
  const out = [];
  if (pageItem && Array.isArray(pageItem.videos)) {
    pageItem.videos.forEach((v) => {
      const url = typeof v === 'string' ? v : (v && (v.url || v.videoUrl || v.src));
      if (url) out.push(url.startsWith('//') ? 'https:' + url : url);
    });
  }
  if (!out.length) {
    document.querySelectorAll('video').forEach((v) => {
      const src = v.getAttribute('src') || (v.querySelector('source') && v.querySelector('source').src);
      if (src && /\.(mp4|m3u8)/i.test(src)) out.push(src.startsWith('//') ? 'https:' + src : src);
    });
  }
  return dedupe(out);
}

/* ---------------- SKU 图 ---------------- */
function collectSkus(pageData, pageItem) {
  const out = [];
  const skuBase = (pageItem && pageItem.skuBase) || deepFind(pageData, (o) => o && o.skuBase && Array.isArray(o.skuBase.props));
  if (skuBase && Array.isArray(skuBase.props)) {
    skuBase.props.forEach((p) => {
      (p.values || []).forEach((v) => {
        const img = v.image || v.imageUrl;
        if (img) out.push({ name: String(v.name || ''), url: tbPic(img) });
      });
    });
  }
  if (!out.length) {
    /* DOM：img 形式或背景图形式的 SKU 图（容器优先，便于取名称） */
    const seen = new Set();
    for (const sel of SEL.skuImg) {
      let boxes = [];
      try { boxes = Array.from(document.querySelectorAll(sel)); } catch (e) { continue; }
      for (const box of boxes) {
        const img = box.tagName === 'IMG' ? box : box.querySelector('img');
        let url = '';
        if (img) url = img.getAttribute('src') || img.getAttribute('data-src') || img.getAttribute('data-ks-lazyload') || '';
        if (!url) {
          const bg = getComputedStyle(box).backgroundImage || '';
          const m = bg.match(/url\(["']?(.+?)["']?\)/);
          if (m) url = m[1];
        }
        if (!url) continue;
        const n = tbPic(url);
        if (!n || seen.has(n)) continue;
        seen.add(n);
        let name = (img && (img.getAttribute('title') || img.getAttribute('alt'))) || box.getAttribute('title') || '';
        if (!name && box.innerText) name = box.innerText.trim().split('\n')[0];
        out.push({ name: safeName(String(name || ''), 20), url: n });
      }
      if (out.length) break;
    }
  }
  return out.filter((s) => s.url);
}

/* ---------------- 详情图 ---------------- */
/** 找详情描述地址 */
function findDescUrl(pageData, pageItem) {
  const direct = (pageItem && (pageItem.pcADescUrl || pageItem.taobaoDescUrl)) || '';
  if (direct) return direct;
  const gc = window.g_config || {};
  if (gc.descUrl) return gc.descUrl;
  const hit = deepFind(pageData, (o) => typeof o === 'object' && (o.pcADescUrl || o.taobaoDescUrl || o.descUrl));
  if (hit) return hit.pcADescUrl || hit.taobaoDescUrl || hit.descUrl;
  /* DOM 里挂着的懒加载地址 */
  const lazy = document.querySelector('#J_Desc, #description, [data-desc-url]');
  if (lazy) {
    const a = lazy.getAttribute && (lazy.getAttribute('data-desc-url') || lazy.getAttribute('data-url'));
    if (a) return a;
  }
  return '';
}

/** 从 HTML 里抠图片 */
function imgsFromHtml(html) {
  const out = [];
  const re = /<img[^>]+(?:src|data-src|data-ks-lazyload)\s*=\s*["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(html))) {
    const n = tbPic(m[1]);
    if (n && /alicdn|taobao|tmall|img\./.test(n)) out.push(n);
  }
  /* 有些详情是纯 URL 串 */
  const re2 = /(?:https?:)?\/\/[\w.-]*(?:alicdn|tbcdn)\.com\/[^\s"'<>\\]+?\.(?:jpg|png|webp|jpeg)/gi;
  while ((m = re2.exec(html))) {
    const n = tbPic(m[0]);
    if (n) out.push(n);
  }
  return dedupe(out);
}

async function collectDescImages(pageData, pageItem) {
  /* 1) 已渲染的 DOM */
  let out = [];
  for (const sel of SEL.descBox) {
    const box = document.querySelector(sel);
    if (!box) continue;
    const imgs = Array.from(box.querySelectorAll('img'))
      .map((i) => tbPic(i.getAttribute('src') || i.getAttribute('data-src') || i.getAttribute('data-ks-lazyload')))
      .filter(Boolean);
    if (imgs.length) { out = imgs; break; }
  }
  if (out.length) return dedupe(out);

  /* 2) mtop 接口直取（关键：不用滚动页面就能拿全详情图）
        mtop.taobao.detail.getdesc v6.0 → data.pcDescContent 是一段 HTML，里面就是全部详情图 */
  const itemId = (pageItem && (pageItem.itemId || pageItem.id)) ||
    new URL(location.href).searchParams.get('id') ||
    (location.pathname.match(/\/item\/(\d+)/) || [])[1];
  if (itemId) {
    startDescFetch(itemId);
    if (descCache && descCache.length) return descCache.slice();
  }

  /* 3) 远程 descUrl */
  const descUrl = findDescUrl(pageData, pageItem);
  if (descUrl) {
    try {
      const res = await callBackground('FetchRequest', {
        url: descUrl.startsWith('//') ? 'https:' + descUrl : descUrl,
        responseType: 'text',
        timeout: 20000,
        referer: location.href
      }, 26000);
      if (res && res.success && res.data) {
        out = imgsFromHtml(res.data);
        if (out.length) return out;
      }
    } catch (e) { /* ignore */ }
  }

  /* 4) 兜底：descVersion 7.0 接口走页面数据 */
  const comps = deepFind(pageData, (o) => o && o.components && Array.isArray(o.components.layout));
  if (comps) {
    const { layout = [], componentData = {} } = comps.components;
    const urls = [];
    layout.forEach((l) => {
      const c = componentData[l.ID] || {};
      if (l.key === 'desc_richtext' && c.model && c.model.text) {
        urls.push(...imgsFromHtml(c.model.text));
      }
      if (l.key === 'desc_single_image' && c.model && c.model.picUrl) {
        urls.push(tbPic(c.model.picUrl));
      }
    });
    if (urls.length) return dedupe(urls);
  }
  return [];
}

/* ---------------- 主流程 ---------------- */
export default {
  key: 'taobao',
  platformKey: 'taobao',
  label: '淘宝/天猫',
  hosts: ['detail.tmall.com', 'new-detail.tmall.com', 'chaoshi.detail.tmall.com', 'item.taobao.com', 'new-item.taobao.com', 'detail.tmall.hk', 'detail.liangxinyao.com', 'detail.yao.95095.com', 'traveldetail.fliggy.com'],

  match(loc) {
    return this.hosts.includes(loc.hostname);
  },

  platformName() {
    if (/tmall|yao|liangxinyao/i.test(location.host)) return '天猫';
    if (/fliggy/.test(location.host)) return '飞猪';
    return '淘宝';
  },

  /** 等详情图接口回来（下载全部时用，用户不用滚动） */
  async waitDesc() {
    const itemId = new URL(location.href).searchParams.get('id') ||
      (location.pathname.match(/\/item\/(\d+)/) || [])[1];
    if (!itemId) return [];
    const p = startDescFetch(itemId);
    const timeout = new Promise((r) => setTimeout(() => r(descCache || []), 26000));
    return Promise.race([p, timeout]);
  },

  /** 不再滚屏逼懒加载。淘宝详情图走 mtop 的 descV8 接口拿（startDescFetch），
      DOM 只作兜底——滚屏会让用户看到页面自己动，体验很差。 */
  async prepareDesc() {
    return true;
  },

  async extract() {
    const pageData = getPageData();
    let pageItem = fromIce() || fromApiStack(pageData);

    /* DOM 兜底字段 */
    const title = pickText(SEL.title, 120);
    const shopName = pickText(SEL.shopName, 60);
    const price = pickText(SEL.price, 30);
    const sales = pickText(SEL.sales, 30);
    const category = pickText(SEL.category, 120);
    const itemId = itemIdFromUrl();

    /* 页面数据里的 item */
    const realItem = (pageItem && pageItem.item) || deepFind(pageData, (o) => o && Array.isArray(o.images) && o.images.length) || null;

    const images = collectImages(realItem);
    const videos = collectVideos(realItem);
    const skus = collectSkus(pageData, pageItem);
    const descImages = await collectDescImages(pageData, pageItem);
    const extra = await collectExtra(itemId);

    return {
      platform: this.platformName(),
      itemId,
      title: title || (realItem && (realItem.title || realItem.itemTitle)) || '',
      shopName: shopName || (pageItem && pageItem.seller && pageItem.seller.shopName) || '',
      price: price || extra.price || (realItem && realItem.price && String(realItem.price.priceText || realItem.price)) || '',
      sales: sales || extra.sold || '',
      category: category || extra.category || '',
      url: location.href.split('?')[0] + (itemId ? `?id=${itemId}` : ''),
      images,
      videos,
      skus,
      descImages,
      extra
    };
  }
};
