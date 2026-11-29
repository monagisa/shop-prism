/**
 * adapters/douyin.js —— 抖音商城 / 抖店商品详情页
 * haohuo.jinritemai.com、fxg.jinritemai.com、www.douyin.com/goods
 */
import { makeAdapter, pageDataList, deepFind, imgsFromBoxes, videosFromDom } from './_generic.js';
import { formatPicUrl, pickText } from '../core/util.js';

function dyPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 抖音图床缩略：~tplv-xxx.webp 后缀 → 去掉取原图 */
  t = t.replace(/~(tplv|resize|watermark)[^?]*$/i, '');
  return formatPicUrl(t);
}

const base = makeAdapter({
  key: 'douyin',
  label: '抖音/抖店',
  hosts: ['haohuo.jinritemai.com', 'fxg.jinritemai.com', 'www.douyin.com', 'm.douyin.com', 'buyin.jinritemai.com'],
  platformName: () => '抖音',
  picFn: dyPic,
  picHost: /douyinpic|douyincdn|byteimg|jinritemai|zjcdn|snssdk|douyin\.com\/.*\.(jpg|png|webp)/i,

  title: ['[class*="title"] h1', '[class*="goods-title"]', '[class*="detailTitle"]', 'h1[class*="title"]', '[data-e2e="goods-title"]'],
  shopName: ['[class*="shop-name"]', '[class*="shopName"]', '[class*="store-name"]', '[data-e2e="shop-name"]'],
  price: ['[class*="price"] [class*="value"]', '[class*="priceText"]', '[data-e2e="goods-price"]'],
  sales: ['[class*="sales"]', '[class*="sold"]'],
  category: ['[class*="breadcrumb"]'],

  thumbs: ['[class*="carousel"] img', '[class*="gallery"] img', '[class*="swiper"] img', '[class*="detailImg"] img', '[class*="goods-img"] img'],
  skuImgs: ['[class*="sku"] img', '[class*="spec"] img'],
  descBoxes: ['[class*="detail-desc"]', '[class*="descImg"]', '[class*="goods-desc"]', '[class*="detailDesc"]'],

  idFromUrl() {
    const u = new URL(location.href);
    return u.searchParams.get('id') || u.searchParams.get('product_id') || (location.pathname.match(/\/(\d{8,})/) || [, ''])[1];
  },

  pageItem: (o) => Array.isArray(o.images) && o.images.length > 1 && (o.productId || o.product_id || o.goodsId)
});

/* 抖音是 RSC/SSR，尝试从 self.__next_f 流式 payload 里抠图片 */
const orig = base.extract.bind(base);
base.extract = async function () {
  const r = await orig();

  if (!r.images.length) {
    /* 从 next.js flight payload 里捞出 CDN 图片 */
    const urls = new Set();
    const chunks = [];
    document.querySelectorAll('script').forEach((s) => {
      const t = s.textContent || '';
      if (t.includes('__next_f') || t.includes('product') || t.includes('goods')) chunks.push(t);
    });
    const text = chunks.join('\n');
    const re = /(?:https?:)?\/\/[\w.-]*(?:douyinpic|douyincdn|jinritemai|byteimg)[\w.-]*\/[^\s"'<>\\)]+?\.(?:jpg|jpeg|png|webp)/gi;
    let m;
    while ((m = re.exec(text))) {
      const n = dyPic(m[0]);
      if (n) urls.add(n);
    }
    r.images = Array.from(urls).slice(0, 30);
  }

  if (!r.videos.length) {
    r.videos = videosFromDom(['video', '[class*="video"] video']);
  }
  return r;
};

export default base;
