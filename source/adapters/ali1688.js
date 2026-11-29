/**
 * adapters/ali1688.js —— 1688 商品详情页（detail.1688.com/offer/xxx.html）
 */
import { makeAdapter } from './_generic.js';
import { formatPicUrl } from '../core/util.js';

function aliPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 1688 / cbu01 缩略图后缀 */
  return formatPicUrl(t)
    .replace(/_\d+x\d+(xz)?\.(jpg|png|webp)$/i, '')
    .replace(/\.(jpg|png|webp)_\d+x\d+\.(jpg|png|webp)$/i, '');
}

const base = makeAdapter({
  key: 'ali1688',
  label: '1688',
  hosts: ['detail.1688.com', 'm.1688.com'],
  platformName: () => '1688',
  picFn: aliPic,
  picHost: /alicdn\.com|cbu01|alibaba\.com|1688\.com\/.*\.(jpg|png|webp)/i,

  title: ['.title-text', 'h1.d-title', '[class*="title-first-column"]', '.detail-title', '[class*="offer-title"]'],
  shopName: ['.company-name', '[class*="company-name"]', '.shop-name', '[class*="shop-name"]'],
  price: ['.price-original', '[class*="price"] .value', '.price em', '[class*="price-text"]'],
  sales: ['[class*="sale-count"]', '.sale-count', '[class*="sold"]'],
  category: ['.breadcrumb', '[class*="crumb"]'],

  thumbs: ['#dt-tab .tab-trigger img', '.detail-gallery-turn-wrapper img', '[class*="detail-gallery"] img', '.img-list img', '[class*="od-gallery"] img'],
  skuImgs: ['[class*="sku-prop"] img', '.sku-prop-item img', '[class*="sku-item"] img'],
  descBoxes: ['#desc-lazyload-container', '[class*="detail-desc"]', '.desc-lazyload-container', '#J_DETAIL_CONTENT'],

  idFromUrl() {
    const m = location.pathname.match(/\/offer\/(\d+)\.html/);
    return m ? m[1] : (new URL(location.href).searchParams.get('offerId') || '');
  },

  pageItem: (o) => Array.isArray(o.images) && o.images.length > 2 && (o.offerId || o.subject)
});

/* 1688 详情图在懒加载 iframe / desc 文本里 */
const orig = base.extract.bind(base);
base.extract = async function () {
  const r = await orig();
  /* 主图兜底：1688 主图常挂 data-lazy-load-src */
  if (!r.images.length) {
    const urls = new Set();
    document.querySelectorAll('[data-lazy-load-src], [class*="gallery"] img').forEach((n) => {
      const v = aliPic(n.getAttribute('data-lazy-load-src') || n.getAttribute('src'));
      if (v && /alicdn/.test(v)) urls.add(v);
    });
    r.images = Array.from(urls);
  }
  return r;
};

export default base;
