/**
 * adapters/jd.js —— 京东商品详情页（item.jd.com / item.jd.hk / i-item / 大药房 / 京东健康）
 *
 * 数据来源优先级：
 *   1) api.m.jd.com 接口（h5st 由页面主世界的 window.PSign 代签，见 source/page/jd.js）
 *   2) 页面内嵌数据
 *   3) DOM 解析
 *
 * 接口来自京东详情页前端（真机抓包确认）：
 *   · description/channel        → 详情图（传 mainSkuId / skuId，不用点「商品详情」tab）
 *   · ware/image/getPlayUrl      → 主图视频
 *   · mshop/BatchGetShopInfoByVenderId → 店铺名 / venderId
 *   · ware/comment/getCommentList      → 评价（不需要 h5st，走固定 body）
 */
import { makeAdapter, uniq } from './_generic.js';
import { callPage, callBackground } from '../core/util.js';

/** 京东图床归一化（实测结论，2026-11）：
 *  - `pcpubliccms/s1440x1440_jfs/xxx.jpg.avif` → `/jfs/xxx.jpg`（原图 ~200KB）
 *    注意：换成 `/n1/jfs/` 会 HTTP 400，必须直接 `/jfs/`
 *  - `/s\d+x\d+_jfs/` 只是尺寸前缀，去掉即原图
 *  - `imgzone/`、`pop/` 段**不能**改成 n1（n1 是缩略图，10KB vs 原图 41KB），原样保留
 *  - 老图床 `n0|n2|n3|n12` → `n1`
 *  - 去掉 `.avif` / `.webp` 尾缀
 */
function jdPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  t = t.replace(/\/s\d+x\d+_jfs\//i, '/jfs/')
    .replace(/\/(n0|n2|n3|n12)\/jfs\//i, '/n1/jfs/')
    .replace(/(\.(?:jpg|jpeg|png|gif))\.(?:avif|webp)$/i, '$1')
    .replace(/(\.(?:jpg|jpeg|png|gif))\.(?:avif|webp)(\?.*)?$/i, '$1$2');
  return t;
}

/* 京东 2026 版把详情区做成 tab，默认不渲染；点开才注入 img.shop-editor-zone-insert */
const DESC_TEXTS = ['商品详情', '商品介绍', '详情'];

async function prepareDesc() {
  const pick = () => {
    for (const txt of DESC_TEXTS) {
      const el = [...document.querySelectorAll('a,div,li,span,button')]
        .find((e) => (e.innerText || '').trim() === txt && e.getBoundingClientRect().width > 0);
      if (el) return el;
    }
    return null;
  };
  /* 不再动页面：不滚屏、不点 tab。
     京东详情图走 api.m.jd.com 的 description/channel 接口拿，
     DOM 只是兜底。以前那套「滚到底 + 点商品详情 tab」会让页面自己动，用户会以为卡了。 */
  return true;
}

/* ---------------- 京东接口层 ---------------- */

const skuIdOf = () => (location.pathname.match(/\/(\d{6,})\.html/) || [, ''])[1];

/** 走主世界 PSign 拿 h5st + 设备指纹 */
async function jdSign(payload) {
  /* callPage 的第二个参数会原样成为桥的 m.payload，不要再包一层 {payload}——
     包了之后桥收到的是 {payload:{...}}，取 o.body 永远是空，签名必失败。
     桥内部最多等 8s 拿 PSign + 6 次重试，这里超时要比它长。 */
  const r = await callPage('jdSign', payload, 30000);
  if (!r || !r.ok || !r.data || !r.data.h5st) throw new Error((r && r.error) || 'no-h5st');
  return r.data;
}

/** JD 的接口有时回纯 JSON、有时回 cb({…})，统一剥一层 */
function stripJsonp(text) {
  const t = String(text || '').trim();
  const m = t.match(/^[\w$.]+\s*\(([\s\S]*)\)\s*;?$/);
  return m ? m[1] : t;
}

/** 用 background 发请求：带 referer + cookie，绕开 CORS */
async function jdFetch(url, params, referer) {
  const qs = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  });
  const full = url + (url.includes('?') ? '&' : '?') + qs.toString();
  const res = await callBackground('FetchRequest', {
    url: full,
    responseType: 'text',
    timeout: 20000,
    referer,
    options: { headers: { 'x-referer-page': referer, 'x-rp-client': 'h5_1.0.0' } }
  }, 26000);
  if (!res || !res.success) throw new Error((res && res.error) || 'fetch-fail');
  const raw = stripJsonp(res.data);
  try { return JSON.parse(raw); } catch (e) { return raw; }
}

/** 不关心返回结构，把整包里的京东图床地址全捞出来 */
function imagesFromAny(data) {
  const out = [];
  const walk = (v, d = 0) => {
    if (!v || d > 8) return;
    if (typeof v === 'string') {
      if (/^https?:\/\/[^\s"'<>]+\.(jpe?g|png|webp|avif)/i.test(v) && /360buyimg/.test(v)) out.push(jdPic(v));
      else if (/<img/i.test(v)) {
        for (const m of v.matchAll(/<img[^>]+(?:src|data-lazyload|data-src|data-lazyload-org-src)=["']([^"']+)["']/gi)) {
          if (/360buyimg/.test(m[1])) out.push(jdPic(m[1]));
        }
      }
      return;
    }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, d + 1)); return; }
    if (typeof v === 'object') Object.values(v).forEach((x) => walk(x, d + 1));
  };
  walk(data);
  return uniq(out);
}

/** 详情图：description/channel */
async function apiDescImages() {
  const skuId = skuIdOf();
  if (!skuId) return [];
  const referer = `https://item.jd.com/${skuId}.html`;
  const body = { mainSkuId: skuId, skuId };
  const sign = { appid: 'item-v3', functionId: 'pc_description_channel', client: 'pc', clientVersion: '1.0.0', t: Date.now(), body: JSON.stringify(body) };
  const { h5st, eidToken } = await jdSign(sign);
  const data = await jdFetch('https://api.m.jd.com/description/channel', {
    ...sign, h5st, 'x-api-eid-token': eidToken, loginType: 3,
    mainSkuId: skuId, skuId, charset: 'utf-8', cdn: 2
  }, referer);
  return imagesFromAny(data);
}

/** 主图视频：ware/image/getPlayUrl */
async function apiVideo() {
  const skuId = skuIdOf();
  if (!skuId) return [];
  const referer = `https://item.jd.com/${skuId}.html`;
  const sign = { appid: 'item-v3', functionId: 'pc_video_play', client: 'pc', clientVersion: '1.0.0', t: Date.now(), body: JSON.stringify({ skuId }) };
  const { h5st } = await jdSign(sign);
  const data = await jdFetch('https://api.m.jd.com/ware/image/getPlayUrl', { ...sign, h5st, skuId }, referer);
  const out = [];
  const walk = (v, d = 0) => {
    if (!v || d > 6) return;
    if (typeof v === 'string') { if (/\.(mp4|m3u8)(\?|$)/i.test(v)) out.push(v.startsWith('//') ? 'https:' + v : v); return; }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, d + 1)); return; }
    if (typeof v === 'object') Object.values(v).forEach((x) => walk(x, d + 1));
  };
  walk(data);
  return uniq(out);
}

/** 商品业务接口：pc_detailpage_wareBusiness（拿 SKU 规格矩阵 / 店铺 / 价格 / 库存） */
async function apiWareBusiness() {
  const skuId = skuIdOf();
  if (!skuId) return null;
  const referer = `https://item.jd.com/${skuId}.html`;
  const body = { skuId, cat: '', area: '', shopId: '', venderId: '', paramJson: '{}', num: 1 };
  const sign = {
    appid: 'pc-item-soa',
    functionId: 'pc_detailpage_wareBusiness',
    client: 'pc',
    clientVersion: '1.0.0',
    t: Date.now(),
    body: JSON.stringify(body)
  };
  const { h5st, eidToken } = await jdSign(sign);
  const data = await jdFetch('https://api.m.jd.com/api', {
    ...sign, h5st, 'x-api-eid-token': eidToken, loginType: 3
  }, referer);
  if (!data || typeof data !== 'object') return null;

  const shopInfo = (data.shopInfo && data.shopInfo.shop) || data.shop || {};
  const priceInfo = data.price || {};
  const stockInfo = data.stockInfo || {};
  const colorSize = (data.skuColorSize && data.skuColorSize.colorSize) || [];
  const skuDetails = Array.isArray(colorSize) ? colorSize.slice(0, 200).map((s) => {
    const specs = Object.entries(s)
      .filter(([k]) => !/^(skuId|imagePath|imgUrl)$/i.test(k))
      .map(([, v]) => String(v || '').trim())
      .filter(Boolean)
      .join(' / ');
    return {
      skuId: String(s.skuId || ''),
      specs: specs || String(s.skuId || ''),
      price: String(s.skuId) === String(skuId) ? String(priceInfo.p || '') : '',
      promoPrice: String(s.skuId) === String(skuId) ? String(priceInfo.tpp || priceInfo.op || '') : '',
      stock: String(s.skuId) === String(skuId) ? String(stockInfo.stockDesc || '') : '',
      imageUrl: s.imagePath ? jdPic(`https://img14.360buyimg.com/n1/${s.imagePath}`) : ''
    };
  }) : [];

  return {
    venderId: String(shopInfo.venderId || data.venderId || ''),
    shopId: String(shopInfo.shopId || data.shopId || ''),
    shopName: String(shopInfo.name || ''),
    shopIcon: shopInfo.logo ? jdPic(shopInfo.logo) : '',
    shopUrl: shopInfo.url ? (shopInfo.url.startsWith('//') ? 'https:' + shopInfo.url : shopInfo.url) : '',
    isSelf: Boolean(shopInfo.isSelf || data.isSelf || /自营/.test(shopInfo.name || '')),
    overallScore: shopInfo.scoreRankRateGrade || shopInfo.brief || '',
    price: String(priceInfo.p || ''),
    skuDetails
  };
}

/** 京东店铺档案：BatchGetShopInfoByVenderId */
async function apiShopProfile(venderId, shopId, fallbackName) {
  if (!venderId && !shopId) return null;
  const referer = location.href;
  let card = {
    platform: '京东',
    shopName: fallbackName || '',
    shopUrl: shopId ? `https://mall.jd.com/index-${shopId}.html` : '',
    sellerType: 'JD',
    creditLevel: '',
    overallScore: '',
    evaluates: [],
    labels: []
  };

  if (venderId) {
    try {
      const d = await jdFetch('https://api.m.jd.com/mshop/BatchGetShopInfoByVenderId', {
        callback: 'spshop',
        venderIds: venderId
      }, referer);
      const item = (d && Array.isArray(d.data) && d.data[0]) || (d && d.shopInfo) || null;
      const si = (item && item.shopInfo) || item;
      if (si) {
        if (si.shopName) card.shopName = si.shopName;
        if (si.logoUrl) card.shopIcon = jdPic(si.logoUrl);
        if (si.shopId) card.shopUrl = `https://mall.jd.com/index-${si.shopId}.html`;
        if (si.shopScore != null) card.overallScore = String(si.shopScore);
        if (si.followCount) card.labels.push({ contentDesc: `关注 ${si.followCount}` });
        if (si.venderType === 0 || /自营/.test(card.shopName)) {
          card.sellerType = 'JD_SELF';
          card.labels.push({ contentDesc: '京东自营' });
        }
        const evals = [];
        if (si.wareScore) evals.push({ title: '商品评价', score: String(si.wareScore) });
        if (si.expressScore) evals.push({ title: '物流履约', score: String(si.expressScore) });
        if (si.serviceScore) evals.push({ title: '售后服务', score: String(si.serviceScore) });
        if (evals.length) card.evaluates = evals;
      }
    } catch (e) { /* 静默 */ }
  }
  return card;
}

const base = makeAdapter({
  key: 'jd',
  label: '京东',
  hosts: [
    'item.jd.com', 'item.m.jd.com', 'item.jd.hk', 'npcitem.jd.hk',
    /* 这几个域名是同一套详情页 DOM，只是站点不同 */
    'i-item.jd.com', 'ic-item.jd.com', 'item.yiyaojd.com', 'item.jkcsjd.com', 'item.jingdonghealth.cn'
  ],
  platformName: () => '京东',
  picFn: jdPic,
  picHost: /360buyimg\.com|jd\.com\/.*\.(jpg|png|webp)/i,
  prepareDesc,

  title: [
    '.sku-name', '#name .sku-name', '.itemInfo-wrap .sku-name', '[class*="sku-name"]',
    'div.product-intro h1', '.page-right-sku-title', '[class*="sku-title-name"]',
    '[class*="skuName"]', 'h1'
  ],
  /* 2026 版：店铺名在 div.base.shop-plugin > .top-shop-info，首行是店名，第二行是「进店逛逛...」 */
  shopName: [
    '.top-shop-info', '.J-hove-wrap .name a', '.popbox-inner .mt a', '#popbox .mt h3 a',
    '.shopName', '[class*="shopName"]', '.top-shop-info .name', '[class*="shop-name"]', '.shop-name'
  ],
  price: [
    '.product-price--main', '.page-right-price', '[class*="product-price--main"]',
    '#jd-price', '.p-price .price', '.summary-price .price', '[class*="p-price"] .price',
    '.price .price', '[class*="price-"] .price', '[class*="price"]'
  ],
  sales: ['#comment-count .count', '.J-p-3 .count', '[class*="sales"] .count', '[class*="comment-count"]'],
  category: ['.crumb-wrap .item', '#crumb-wrap', '.breadcrumb', '[class*="crumb"]'],

  /* 2026 版京东：主图缩略图在 .preview-wrap .image-carousel-track，大图在 #spec-n1；
     旧版为 #spec-list ul li img。两种都保留，最终按 n1 路径去重。 */
  thumbs: [
    '#spec-n1 img',
    '.preview-wrap .image-carousel-track img',
    '.preview-wrap .image-carousel-content img',
    '[class*="gallery"] img',
    '#spec-img',
    '#spec-list ul li img',
    '.spec-list li img',
    '.preview-wrap .main-img img'
  ],
  /* 2026 版京东：规格项带图的在 .specification-item-sku 里（内部 img.specification-item-sku-image + 文字名） */
  skuImgs: [
    '.specification-item-sku',
    '[class*="specification-item-sku"]',
    '#choose-attrs .item',
    '.sku-attr .item',
    '[class*="sku-attr"] .item',
    '#spec-skus li',
    '[class*="sku-list"] li'
  ],
  videoSel: [
    '.preview-wrap video', '#spec-n1 video', '.image-carousel video',
    '#J_Video video', '.video-player video', '#spec-video video',
    '[class*="video-"] video', 'video'
  ],
  descBoxes: [
    'img.shop-editor-zone-insert',
    '.desc img', '.desc-ske img', '.product-evaluate img',
    '#J-detail-content img', '.detail-content img', '[class*="detail-content"] img',
    '[class*="desc"] img'
  ],

  idFromUrl() {
    const m = location.pathname.match(/\/(\d+)\.html/);
    return m ? m[1] : (new URL(location.href).searchParams.get('sku') || '');
  },

  pageItem: (o) => Array.isArray(o.images) && o.images.length > 2 && (o.skuId || o.wareId || o.skuName)
});

const num = (s) => {
  if (!s) return 0;
  const m = String(s).replace(/,/g, '').match(/([\d.]+)\s*(万)?/);
  if (!m) return 0;
  return parseFloat(m[1]) * (m[2] ? 10000 : 1);
};

function grab(re) {
  const t = document.body ? document.body.innerText || '' : '';
  const m = t.match(re);
  return m ? (m[1] || '').trim() : '';
}

function collectExtra(r) {
  r = r || {};
  const crumbs = Array.from(
    document.querySelectorAll('#crumb-wrap .item, .crumb-wrap a, [class*="crumb"] a, [class*="breadcrumb"] a')
  ).map((e) => (e.innerText || '').trim()).filter(Boolean);
  const skuGroups = document.querySelectorAll(
    '.specification-group, [class*="specification-group"], #choose-attrs .item, .sku-attr'
  );
  const priceBox = document.querySelector('.page-right-price, .product-price-panel');
  const priceText = priceBox ? priceBox.innerText : '';
  const price = ((r.price || '').match(/[\d.]+/) || [''])[0]
    || (priceText.match(/¥\s*([\d.,]+)/) || [])[1] || '';
  const rateCnt = (priceText.match(/累计评价\s*([\d.]+\s*万?\+?)/) || [])[1]
    || grab(/累计评价\s*([\d.]+\s*万?\+?)/) || grab(/([\d.]+\s*万?\+?)\s*条评价/)
    || grab(/买家评价\s*\(([\d.]+万?\+?)\)/);
  const goodRate = grab(/(\d{2,3}%)\s*好评/);
  const sold = grab(/已售\s*([\d.]+\s*万?\+?)/) || grab(/([\d.]+\s*万?\+?)\s*人已买/)
    || grab(/([\d.]+\s*万?\+?)\s*人付款/);
  const coll = grab(/([\d.]+\s*万?\+?)\s*人收藏/) || grab(/收藏\s*([\d.]+\s*万?\+?)/);
  const shopA = Array.from(document.querySelectorAll('.top-shop-info a, [class*="shop"] a'))
    .find((a) => /index-\d+|mall\.jd/.test(a.href || ''));
  const shopId = shopA ? (shopA.href.match(/index-(\d+)/) || [])[1] || '' : '';
  return {
    sellerNick: '',
    shopId,
    category: crumbs.slice(1).join(' > '),
    skuCount: skuGroups.length || '',
    sold,
    payCount: sold,
    salesAmount: price && sold ? (num(price) * num(sold)).toFixed(0) : '',
    rate: rateCnt,
    goodRate,
    favCount: coll,
    askCount: '',
  };
}

/* 接口结果缓存：extract 永远先返回 DOM，接口回来了再触发面板刷新，
   避免面板卡在「正在解析当前页面…」等签名（签名最慢要十几秒）。 */
const cache = { desc: null, video: null, ware: null, storeCard: null };
let apiTask = null;

function kickApi(retry = 0) {
  if (apiTask) return apiTask;
  apiTask = (async () => {
    let changed = false;
    try {
      const imgs = await apiDescImages();
      if (imgs.length) { cache.desc = imgs; changed = true; }
    } catch (e) {
      /* 面板挂载时 PSign 可能还没就绪，签名会失败。以前这里缓存了失败结果导致永不重试，
         现在失败就清掉缓存、延迟重试（最多 4 次）。 */
      apiTask = null;
      if (retry < 4) setTimeout(() => kickApi(retry + 1), 1800);
    }
    try {
      const v = await apiVideo();
      if (v.length) { cache.video = v; changed = true; }
    } catch (e) { /* 静默 */ }
    try {
      const wb = await apiWareBusiness();
      if (wb) {
        cache.ware = wb;
        changed = true;
        if (wb.venderId || wb.shopId) {
          const sc = await apiShopProfile(wb.venderId, wb.shopId, wb.shopName);
          if (sc) cache.storeCard = sc;
        }
      }
    } catch (e) { /* 静默 */ }
    if (changed) {
      try { window.dispatchEvent(new CustomEvent('dts-desc-ready')); } catch (e) {}
    }
    return changed;
  })();
  return apiTask;
}

const origExtract = base.extract.bind(base);
base.extract = async function () {
  const r = await origExtract();

  /* 接口在后台跑，先把手上的 DOM 数据返回 */
  kickApi();
  if (cache.desc && cache.desc.length > r.descImages.length) r.descImages = cache.desc;
  if (cache.video && cache.video.length > r.videos.length) r.videos = cache.video;

  /* 接口还没回来 + DOM 也没有 → 用 data-lazyload 兜一次 */
  if (!r.descImages.length) {
    const urls = new Set();
    document.querySelectorAll('.desc img, [data-lazyload-org-src], img.shop-editor-zone-insert')
      .forEach((n) => {
        const src = n.getAttribute('data-lazyload-org-src') || n.getAttribute('src')
          || n.getAttribute('data-lazy-img') || n.getAttribute('data-lazyload');
        const v = jdPic(src);
        if (v && /^https?:\/\//.test(v)) urls.add(v);
      });
    const onlyDesc = Array.from(urls).filter((u) => /imgzone|shop-editor|pop\/jfs/.test(u));
    r.descImages = onlyDesc.length ? onlyDesc : Array.from(urls);
  }

  const extra = collectExtra(r);
  if (cache.ware) {
    if (cache.ware.shopId && !extra.shopId) extra.shopId = cache.ware.shopId;
    if (cache.ware.shopUrl) extra.shopUrl = cache.ware.shopUrl;
    if (cache.ware.skuDetails && cache.ware.skuDetails.length) {
      extra.skuDetails = cache.ware.skuDetails;
      extra.skuCount = cache.ware.skuDetails.length;
    }
    if (cache.ware.price && !r.price) r.price = cache.ware.price;
    if (cache.ware.shopName && !r.shopName) r.shopName = cache.ware.shopName;
  }
  if (!extra.shopUrl && extra.shopId) extra.shopUrl = `https://mall.jd.com/index-${extra.shopId}.html`;
  if (cache.storeCard) {
    extra.storeCard = cache.storeCard;
  } else if (r.shopName || extra.shopId) {
    extra.storeCard = {
      platform: '京东',
      shopName: r.shopName || '',
      shopUrl: extra.shopUrl || '',
      sellerType: /自营/.test(r.shopName || '') ? 'JD_SELF' : 'JD',
      evaluates: [],
      labels: /自营/.test(r.shopName || '') ? [{ contentDesc: '京东自营' }] : []
    };
  }
  /* DOM SKU 兜底矩阵 */
  if (!extra.skuDetails || !extra.skuDetails.length) {
    extra.skuDetails = (r.skus || []).map((s, idx) => ({
      skuId: idx === 0 ? (r.itemId || '') : '',
      specs: s.name || `规格 ${idx + 1}`,
      price: r.price || '',
      promoPrice: '',
      stock: '',
      imageUrl: s.url || ''
    }));
  }
  r.extra = Object.assign({}, extra, r.extra || {});
  return r;
};

/** 面板点「下载详情图」时会先等这个；平时靠 dts-desc-ready 事件自动刷新 */
base.waitDesc = async () => { await kickApi(); };

export default base;
