/**
 * adapters/_intl.js —— 跨境与其他平台的配置化适配器
 *
 * 这些平台的详情页结构各不相同，但采集逻辑是同一套：主图容器 / 详情容器 / 标题 / 价格 / 规格图。
 * 与其一个平台写一个文件，不如用一张配置表 + makeAdapter 生成。
 *
 * 覆盖：Temu / eBay / Shopee / Lazada / Ozon / 速卖通 / 国际站 / TikTok Shop /
 *       纺织宝 / 3e3e / 微商赢 / 慧聪 / 其他杂项
 *
 * 全部纯 DOM 解析，无任何自有后端依赖（逆向确认：这些模块的自有数据接口为 0）。
 */
import { makeAdapter } from './_generic.js';
import { formatPicUrl, callPage } from '../core/util.js';

/** 通用图床归一化：去掉常见的尺寸后缀 */
function intlPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  return formatPicUrl(t)
    .replace(/_(?:\d+x\d+|\d+x|SX\d+|SY\d+|AC_UL\d+)[^/.]*\.(jpg|jpeg|png|webp)$/i, '.$1')
    .replace(/\?.*$/, '');
}

const commonId = (patterns) => () => {
  const u = location.href;
  for (const re of patterns) {
    const m = u.match(re);
    if (m && m[1]) return m[1];
  }
  return (location.pathname.match(/\/(\d{5,})/) || [, ''])[1];
};

const CFG = [
  {
    key: 'temu',
    label: 'Temu',
    match: /(^|\.)temu\.com$/i,
    picHost: /kwcdn\.com|temu\.com/i,
    title: ['[data-testid="product-title"]', 'h1', '[class*="title"]'],
    shopName: ['[data-testid="store-name"]', '[class*="store"] a', '[class*="shop"] a'],
    price: ['[data-testid="price"]', '[class*="price"]'],
    thumbs: ['[class*="carousel"] img', '[class*="gallery"] img', '[data-testid*="image"] img', '[class*="swiper"] img'],
    skuImgs: ['[class*="sku"] img', '[class*="spec"] img', '[class*="variant"] img'],
    descBoxes: ['[class*="detail"] img', '[class*="description"] img'],
    idFromUrl: commonId([/[?&]goods_id=(\d+)/, /-g-(\d+)/, /\/(\d{6,})/])
  },
  {
    key: 'ebay',
    label: 'eBay',
    match: /(^|\.)ebay\./i,
    picHost: /ebayimg\.com|ebaystatic/i,
    title: ['.x-item-title__mainTitle', 'h1.x-item-title__mainTitle', 'h1'],
    shopName: ['.x-sellercard-atf__info__about-seller a', '[class*="seller"] a'],
    price: ['.x-price-primary', '[class*="price"]'],
    /* 逆向 ebay_detail 的 Itm chunk 用 .ux-image-carousel-item.image-treatment.active.image img
       定位主图（发布同款按钮挂在同一张图上），这个选择器比通配更准，放最前。 */
    thumbs: ['.ux-image-carousel-item.image-treatment.active.image img', '.ux-image-carousel-item img', '.ux-image-moshpit img', '#vi_main_img_fs img'],
    skuImgs: ['.x-msku__option-box img', '[class*="msku"] img'],
    descBoxes: ['#desc_ifr', '.d-item-description img', '[data-testid="ux-layout-section"] img'],
    idFromUrl: commonId([/\/itm\/(\d{9,})/, /item\/(\d{9,})/])
  },
  {
    key: 'shopee',
    label: 'Shopee',
    /* 逆向 shopee_detail 注入 23 个 host：除 shopee.* 外还有 8 个 xiapibuy.com
       二级域、shopeehk.com、co.la / com.ar 等小语种站。原正则只认 shopee.，
       这些站全掉进 other 兜底，标签和选择器都不对。 */
    match: /(^|\.)shopee\.|(^|\.)xiapibuy\.com$|(^|\.)shopeehk\.com$/i,
    picHost: /susercontent\.com|shopee/i,
    title: ['[class*="product-briefing"] h1', '[class*="_44qnta"]', 'h1'],
    shopName: ['[class*="shop-name"]', '[class*="_3Lybjn"] a'],
    price: ['[class*="pqTWkA"]', '[class*="price"]'],
    thumbs: ['[class*="product-image"] img', '[class*="carousel"] img', '[class*="flex"] img'],
    skuImgs: ['[class*="sku"] img', '[class*="option"] img'],
    descBoxes: ['[class*="product-detail"] img', '[class*="description"] img'],
    idFromUrl: commonId([/i\.(\d+)\.(\d+)/, /-i\.(\d+)/, /\/(\d{6,})/])
  },
  {
    key: 'lazada',
    label: 'Lazada',
    /* 逆向只列 www.lazada.sg 一个，但实际 Lazada 有 .com.my/.co.id/.co.th/.vn
       等多个站点，放宽到所有 lazada.* 避免漏站。 */
    match: /(^|\.)lazada\./i,
    picHost: /lazcdn\.com|slatic\.net|lazada/i,
    title: ['[class*="pdp-mod-product-badge-title"]', 'h1', '[class*="title"]'],
    shopName: ['[class*="seller-name"]', '[class*="shop-name"]'],
    price: ['[class*="pdp-price"]', '[class*="price"]'],
    thumbs: ['[class*="gallery"] img', '[class*="item-gallery"] img', '[class*="carousel"] img'],
    skuImgs: ['[class*="sku"] img', '[class*="sku-variant"] img'],
    descBoxes: ['[class*="detail"] img', '[class*="description"] img'],
    idFromUrl: commonId([/-i(\d{5,})/, /\/(\d{6,})\.html/])
  },
  {
    key: 'ozon',
    label: 'Ozon',
    match: /(^|\.)ozon\.ru$/i,
    picHost: /ozon\.ru|ozonusercontent/i,
    title: ['h1', '[class*="pdp_title"]'],
    shopName: ['[class*="seller"] a', '[data-widget="webCurrentSeller"] a'],
    price: ['[class*="tsHeadline"]', '[class*="price"]'],
    thumbs: ['[class*="gallery"] img', '[data-widget="webGallery"] img'],
    skuImgs: ['[class*="sku"] img', '[data-widget*="sku"] img'],
    descBoxes: ['[data-widget="webDescription"] img', '[class*="description"] img'],
    idFromUrl: commonId([/\/product\/[^/]*?-(\d{6,})/, /\/(\d{6,})/])
  },
  {
    key: 'aliexpress',
    label: '速卖通',
    match: /(^|\.)aliexpress\./i,
    picHost: /alicdn\.com/i,
    title: ['h1', '[class*="product-title"]'],
    shopName: ['[class*="store-name"]', '[class*="shop-name"]'],
    price: ['[class*="product-price"]', '[class*="price"]'],
    /* 逆向 smt_detail 的 getMainImageList() 原文选择器，哈希 class 是从真实 bundle 抄的：
       .slider--img--kD4mIg7 / .image-view--previewBox--FyWaIlU /
       .magnifier--image--RM17RL2 / .pdp-info-left img / img[src*='alicdn.com'] */
    thumbs: ['.slider--img--kD4mIg7 img', '.image-view--previewBox--FyWaIlU img', '.magnifier--image--RM17RL2', '.pdp-info-left img', 'img[src*="alicdn.com"]', '[class*="gallery"] img', '[class*="carousel"] img'],
    skuImgs: ['[class*="sku"] img', '[class*="sku-item"] img'],
    descBoxes: ['[class*="detail"] img', '[class*="description"] img'],
    idFromUrl: commonId([/\/item\/(\d{6,})/, /\/(\d{6,})\.html/])
  },
  {
    key: 'alibaba',
    label: '阿里巴巴国际站',
    match: /(^|\.)alibaba\.com$/i,
    picHost: /alicdn\.com/i,
    title: ['h1', '[class*="title"]'],
    shopName: ['[class*="company-name"]', '[class*="supplier"] a'],
    price: ['[class*="price"]'],
    thumbs: ['[class*="gallery"] img', '[class*="detail"] img', '[class*="main"] img'],
    skuImgs: ['[class*="sku"] img'],
    descBoxes: ['[class*="description"] img', '[class*="detail"] img'],
    idFromUrl: commonId([/_(\d{6,})\.html/, /\/(\d{6,})/])
  },
  {
    key: 'tiktok',
    label: 'TikTok Shop',
    /* 逆向 tiktok_detail 注入 shop.tiktok.com / shop-id.tokopedia.com 等，
       原正则漏了 tokopedia（印尼站），补上。 */
    match: /(^|\.)tiktok\.com$|(^|\.)tiktokshop|(^|\.)tokopedia\.com$/i,
    picHost: /tiktokcdn|ibyteimg|byteimg/i,
    title: ['h1', '[class*="title"]', '[data-e2e="product-title"]'],
    shopName: ['[data-e2e="shop-name"]', '[class*="shop-name"]'],
    price: ['[data-e2e="product-price"]', '[class*="price"]'],
    thumbs: ['[class*="swiper"] img', '[class*="gallery"] img', '[class*="carousel"] img'],
    skuImgs: ['[class*="sku"] img', '[class*="spec"] img'],
    descBoxes: ['[class*="desc"] img', '[class*="detail"] img'],
    idFromUrl: commonId([/\/product\/(\d{6,})/, /\/(\d{8,})/])
  },
  {
    key: 'fzb',
    label: '纺织宝',
    match: /(^|\.)fangzhibao\.com$/i,
    picHost: /fangzhibao|alicdn/i,
    title: ['h1', '[class*="title"]'],
    shopName: ['[class*="shop"] a', '[class*="company"]', '#store_name'],
    price: ['.goods-info > .price', '[class*="price"]'],
    /* 逆向 fzb_detail Item chunk 的发布同款按钮从 _imageContainer/_footerSwiper 取主图 */
    thumbs: ['div[class*="_imageContainer"] div[class*="_footerSwiper"] img', '[class*="gallery"] img', '[class*="thumb"] img'],
    skuImgs: ['[class*="sku"] img'],
    descBoxes: ['[class*="desc"] img', '[class*="detail"] img'],
    idFromUrl: commonId([/\/(\d{5,})/])
  },
  {
    key: 'syw',
    label: '3e3e',
    match: /3e3e\.cn$/i,
    picHost: /3e3e|alicdn/i,
    title: ['h1', '[class*="title"]'],
    shopName: ['.top-shop-info .name', '.p-shop .curr-shop', '[class*="shop"]', '[class*="company"]'],
    price: ['.cont>.price-num>.num', '[class*="price"]'],
    /* 逆向 syw_detail Item chunk 从 small-img-list / product-info-box 取规格与主图 */
    thumbs: ['ul.small-img-list > li.small-img-item > a > img', 'div.product-info-box li.small-img-item img', '[class*="gallery"] img', '[class*="thumb"] img'],
    skuImgs: ['.sku-wrap > li.sku-warp-li img', '[class*="sku"] img'],
    descBoxes: ['div.product-details-box div.details-item img.lazy', '[class*="desc"] img'],
    idFromUrl: commonId([/\/(\d{5,})/])
  },
  {
    key: 'wsy',
    label: '微商赢',
    match: /(^|\.)wsy\.com$/i,
    picHost: /wsy\.com|alicdn/i,
    title: ['h1', '[class*="title"]'],
    shopName: ['[class*="shop"]'],
    price: ['[class*="price"]'],
    thumbs: ['[class*="gallery"] img', '[class*="thumb"] img'],
    skuImgs: ['[class*="sku"] img'],
    descBoxes: ['[class*="desc"] img'],
    idFromUrl: commonId([/\/(\d{5,})/])
  },
  {
    key: 'hbt',
    label: '慧聪',
    match: /hznzcn\.com$/i,
    picHost: /hznzcn|hc360/i,
    title: ['h1', '[class*="title"]'],
    shopName: ['[class*="company"]', '[class*="shop"]', '.top-shop-info .name', '.p-shop .curr-shop'],
    price: ['[class*="price"]'],
    /* 逆向 hbt_detail Item chunk：smallImg/#imageMenu 主图，#detail_img 详情图，
       #spec_color_list_div .coloritem / .sizeT 是规格项 */
    thumbs: ['div.smallImg > div#imageMenu > ul > li > a > img', 'div#em0 > span > img', '[class*="gallery"] img', '[class*="thumb"] img'],
    skuImgs: ['#spec_color_list_div .coloritem img', '.sizeT img', '[class*="sku"] img'],
    descBoxes: ['div#detail_img img', '[class*="desc"] img', '[class*="detail"] img'],
    idFromUrl: commonId([/\/(\d{5,})/])
  },
  {
    key: 'other',
    label: '其他平台',
    match: /./,
    picHost: null,
    title: ['h1', '[class*="product-title"]', '[class*="goods-title"]', '[class*="detail-title"]', '[class*="item-title"]'],
    shopName: ['[class*="shop-name"]', '[class*="store-name"]', '[class*="seller"] a', '[class*="company"]'],
    price: ['[class*="price"]', '[itemprop="price"]'],
    thumbs: ['[class*="gallery"] img', '[class*="carousel"] img', '[class*="swiper"] img', '[class*="thumb"] img', '[class*="main-img"] img'],
    skuImgs: ['[class*="sku"] img', '[class*="spec"] img', '[class*="variant"] img'],
    descBoxes: ['[class*="description"] img', '[class*="detail"] img', '[class*="desc"] img'],
    idFromUrl: commonId([/\/(\d{6,})/, /[?&](?:id|goods_id|product_id|item_id)=(\d+)/i])
  }
];

/* 跨平台兜底选择器：店透视 other_platform_detail 模块（79 个 host）就是靠这套通用规则吃下来的，
   所以每个平台配置后面都挂上，避免站点改版后完全抓不到。 */
const FALLBACK_THUMBS = [
  '[class*="gallery"] img', '[class*="carousel"] img', '[class*="swiper"] img',
  '[class*="thumb"] img', '[class*="product-card"] img', '[class*="item-card"] img',
  '[class*="productContainer"] img', '[class*="ProductCard"] img',
  '.goods-item img', '.product_wp img', '.goods-list img'
];
const FALLBACK_DESC = [
  '[class*="description"] img', '[class*="detail"] img', '[class*="desc"] img',
  '[class*="product-detail"] img', '.DTS_content img'
];

/* 每个配置生成一个 adapter，按 hostname 命中后转发 */
const built = CFG.map((c) => ({
  cfg: c,
  adapter: makeAdapter({
    key: c.key,
    label: c.label,
    hosts: [],
    platformName: () => c.label,
    picFn: intlPic,
    picHost: c.picHost,
    title: c.title,
    shopName: c.shopName,
    price: c.price,
    sales: ['[class*="sold"]', '[class*="sales"]'],
    category: ['[class*="breadcrumb"]', '[class*="crumb"]'],
    thumbs: c.thumbs.concat(FALLBACK_THUMBS),
    skuImgs: c.skuImgs.concat(['[class*="variant"] img', '[class*="option"] img']),
    descBoxes: c.descBoxes.concat(FALLBACK_DESC),
    idFromUrl: c.idFromUrl
  })
}));

const pick = () => {
  const host = location.hostname;
  return built.find((b) => b.cfg.match.test(host)) || built[built.length - 1];
};

/* Temu 的 class 全是哈希（_18lG-4NT / _22_BWn2A 这种），选择器一改版就废。
   实测更稳的办法：图片真实地址在 data-src 里，主图挤在页面顶部轮播区，
   详情图在下方，按垂直位置分组 + 按 URL 去重，比认 class 可靠。
   广告位（upload_aimg/rec、upload_commimg/frontpage）要排掉，否则会混进素材。 */
/* 店透视 temu_detail 的核心做法：getRawData() { return window.rawData?.store || {} }
   商品数据在页面主世界，content script 读不到，要走 probe 桥。
   注意这些是 mobx store，初始大多为空，要等页面自己加载后才填值，
   所以它只能当「优先源」，拿不到还得靠 DOM 兜底。 */
async function temuRawGoods() {
  try {
    const r = await callPage('probe', { path: 'rawData.store.goods' }, 3000);
    if (r && r.ok && r.data && typeof r.data === 'object') return r.data;
  } catch (e) { /* 桥不可用就直接走 DOM */ }
  return null;
}

const temuPicList = (v) => (Array.isArray(v) ? v : [])
  .map((x) => intlPic(typeof x === 'string' ? x : ((x && (x.url || x.imageUrl || x.src)) || '')))
  .filter(Boolean);

function temuGroupInto(r) {
  const rows = [];
  document.querySelectorAll('img[data-src]').forEach((i) => {
    const src = i.getAttribute('data-src') || '';
    if (!/kwcdn\.com/.test(src)) return;
    if (src.indexOf('/product/fancy/') < 0) return;
    rows.push({ top: i.getBoundingClientRect().top + window.scrollY, src: src.split('?')[0] });
  });
  if (!rows.length) return;
  rows.sort((a, b) => a.top - b.top);

  const seen = new Set();
  const main = [];
  const desc = [];
  rows.forEach((x) => {
    if (seen.has(x.src)) return;
    seen.add(x.src);
    const u = intlPic(x.src);
    if (!u) return;
    if (x.top < 900) main.push(u);
    else desc.push(u);
  });

  /* 兜底：图片还没加载时 top 全是 0，位置判断会失效（主图 0 / 详情图 0）。
     Temu 的 DOM 顺序是「主图在前、详情图在后」，所以按顺序切一刀更稳。 */
  if (!main.length) {
    const all = [...seen].map(intlPic).filter(Boolean);
    if (all.length) {
      const cut = all.length > 12 ? 9 : Math.max(1, Math.round(all.length * 0.5));
      main.push(...all.slice(0, cut));
      desc.push(...all.slice(cut));
    }
  }

  /* rawData 和 DOM 各拿一份，谁多信谁 */
  if (main.length > (r.images || []).length) r.images = main.slice(0, 20);
  if (desc.length > (r.descImages || []).length) r.descImages = desc;
  if (main.length || desc.length) {
    r.extra = Object.assign({}, r.extra || {}, { imgFrom: 'temu-position' });
  }
}

/* Temu 的字段也是哈希 class，选择器靠不住。商品页上的「已售 367件」「107条评价」
   都在正文里，用文本正则比认 class 稳。取不到就保持原样，不硬编假值。 */
/* Temu 会按地区/账号渲染不同语言（实测同一 URL 可能出中文也可能出英文），
   所以每个字段都要中英两套正则，只写中文的话英文页会全变「—」。 */
function temuFillFields(r) {
  let t = '';
  try { t = (document.body.innerText || '').replace(/\s+/g, ' '); } catch (e) { return; }
  r.extra = r.extra || {};

  /* 标题前面常被塞进「最快5个工作日送达」这类物流提示，去掉 */
  if (r.title) r.title = String(r.title).replace(/^最快\d+个工作日送达\s*/, '').trim();

  if (!r.sales) {
    /* 中文：已售 367件 ／ 英文：367 sold、1.2k sold、Sold 367 */
    const m = t.match(/已售\s*([\d.,]+\s*[万千]?\+?)\s*件?/)
      || t.match(/([\d.,]+\s*[kKmM]?\+?)\s*sold/i)
      || t.match(/sold\s*([\d.,]+\s*[kKmM]?\+?)/i);
    if (m) r.sales = m[1].trim();
  }
  /* 面板读的是 extra.rateCount，别写成 reviewCount */
  if (!r.extra.rateCount) {
    const m = t.match(/([\d.,]+\s*[万千]?\+?)\s*条评价/)
      || t.match(/([\d.,]+\s*[kKmM]?\+?)\s*reviews?/i);
    if (m) r.extra.rateCount = m[1].trim();
  }
  if (!r.extra.rating) {
    const m = t.match(/([\d.]+)\s*星好评/) || t.match(/([\d.]+)\s*(?:out of 5|stars?)/i);
    if (m) r.extra.rating = m[1];
  }
  if (!r.shopName) {
    /* 中文「品牌：巧姨」；英文「Brand: Qiaoyi」；再兜底店铺卡片名 */
    const b = t.match(/品牌[：:]\s*([^\s·|]{1,20})/) || t.match(/Brand[：:]\s*([^\s·|]{1,20})/i);
    if (b) r.shopName = b[1];
    else {
      /* 兜底要排除 Temu 自己的营销文案（"Search on Temu" 之类），
         否则会把 "rch on Temu. dish washing gloves" 当成店名 */
      const s = t.match(/([A-Za-z][A-Za-z0-9&'.\- ]{2,24})\s+(gloves|store|shop|official)/i);
      const bad = !s || /temu|search|recommend|similar/i.test(s[0]);
      if (!bad) r.shopName = (s[1] + ' ' + s[2]).trim();
    }
  }
  /* SKU 数：型号区的选项按钮数（M/L/XL 这种），中英都要认 */
  if (!r.extra.skuCount) {
    const box = [...document.querySelectorAll('*')].find((e) => /^(型号|Size|Color|Style)/.test((e.textContent || '').trim().slice(0, 6)) && e.querySelectorAll('button,[role="button"]').length > 1);
    if (box) {
      const n = box.querySelectorAll('button,[role="button"]').length;
      if (n > 1) r.extra.skuCount = n;
    }
  }
}

export default {
  key: 'intl',
  platformKey: 'intl',
  get label() { return pick().cfg.label; },
  platformName() { return pick().cfg.label; },
  match() { return true; },
  async extract() {
    const b = pick();
    const r = await b.adapter.extract();
    if (b.cfg.key === 'temu') {
      /* 顺序照店透视：先读 rawData（主世界），再用 DOM 补。
         rawData 是 mobx store，页面没加载完时是空的，所以必须留 DOM 兜底。 */
      const raw = await temuRawGoods();
      if (raw) {
        const main = [...temuPicList(raw.gallery), ...temuPicList(raw.bannerList), ...temuPicList(raw.customImageList)];
        const desc = temuPicList(raw.detailList);
        const uniqMain = [...new Set(main)];
        if (uniqMain.length > 1) r.images = uniqMain.slice(0, 20);
        if (desc.length) r.descImages = [...new Set(desc)];
        if (raw.goodsId && !r.itemId) r.itemId = String(raw.goodsId);
        r.extra = Object.assign({}, r.extra || {}, { temuRaw: uniqMain.length + '/' + desc.length });
      }
      try { temuGroupInto(r); } catch (e) { /* 分组失败就用 rawData 的结果 */ }
      temuFillFields(r);
    }
    r.platform = b.cfg.label;
    r.extra = Object.assign({}, r.extra || {}, { intlKey: b.cfg.key });
    return r;
  }
};
