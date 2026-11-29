/**
 * adapters/jd.js —— 京东商品详情页（item.jd.com）
 */
import { makeAdapter } from './_generic.js';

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
  const tab = pick();
  if (tab) {
    tab.click();
    await new Promise((r) => setTimeout(r, 2500));
  }
  window.scrollTo(0, document.body.scrollHeight);
  await new Promise((r) => setTimeout(r, 1500));
  window.scrollTo(0, Math.floor(document.body.scrollHeight * 0.75));
  await new Promise((r) => setTimeout(r, 1200));
  window.scrollTo(0, 0);
  await new Promise((r) => setTimeout(r, 400));
  return true;
}

const base = makeAdapter({
  key: 'jd',
  label: '京东',
  hosts: ['item.jd.com', 'item.m.jd.com', 'npcitem.jd.hk'],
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

const origExtract = base.extract.bind(base);
base.extract = async function () {
  const r = await origExtract();
  /* 京东详情图是懒加载，从 data-lazyload-org-src 补 */
  if (!r.descImages.length) {
    const urls = new Set();
    document.querySelectorAll('.desc img, [data-lazyload-org-src], img.shop-editor-zone-insert')
      .forEach((n) => {
        const src = n.getAttribute('data-lazyload-org-src') || n.getAttribute('src')
          || n.getAttribute('data-lazy-img') || n.getAttribute('data-lazyload');
        const v = jdPic(src);
        if (v && /^https?:\/\//.test(v)) urls.add(v);
      });
    /* 弹层/推荐位的图不要，只留详情编辑区 */
    const onlyDesc = Array.from(urls).filter((u) => /imgzone|shop-editor|pop\/jfs/.test(u));
    r.descImages = onlyDesc.length ? onlyDesc : Array.from(urls);
  }
  r.extra = collectExtra(r);
  return r;
};

export default base;
