/**
 * adapters/ali1688.js —— 1688 商品详情页（detail.1688.com/offer/xxx.html）
 *
 * 数据来源（对齐店透视 ali_detail 模块）：
 *   · 详情图：页面变量 context.result.data.description.fields.detailUrl → 远程 HTML 里抽 <img>
 *   · 主图 / SKU：DOM
 *
 * 1688 页面有 window.lib.mtop，和淘宝是同一套，所以 callMtop 直接可用（评价见 core/rate.js）。
 */
import { makeAdapter } from './_generic.js';
import { formatPicUrl, callPage } from '../core/util.js';

function aliPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 1688 / cbu01 缩略图后缀 */
  return formatPicUrl(t)
    .replace(/_\d+x\d+(xz)?\.(jpg|png|webp)$/i, '')
    .replace(/\.(jpg|png|webp)_\d+x\d+\.(jpg|png|webp)$/i, '');
}

/** 页面变量在主世界，得通过 probe 桥取 */
async function pageVal(path) {
  try {
    const r = await callPage('probe', { path }, 4000);
    return r && r.ok ? r.data : '';
  } catch (e) {
    return '';
  }
}

const base = makeAdapter({
  key: 'ali1688',
  label: '1688',
  hosts: ['detail.1688.com', 'm.1688.com'],
  platformName: () => '1688',
  picFn: aliPic,
  picHost: /alicdn\.com|cbu01|alibaba\.com|1688\.com\/.*\.(jpg|png|webp)/i,

  /* 2026 版标题是 .od-title-component 里的 h1（注意别抓到 .company-name 那种「标题」类名） */
  title: ['.od-title-component h1', '.title-content h1', '.title-content', '.title-text', 'h1.d-title', '[class*="offer-title"] h1', '[class*="offer-title"]'],
  shopName: ['.company-name', '[class*="company-name"]', '.shop-name', '[class*="shop-name"]', '[class*="company"] a'],
  price: ['.price-original', '[class*="price"] .value', '.price em', '[class*="price-text"]', '[class*="price"]'],
  sales: ['[class*="sale-count"]', '.sale-count', '[class*="sold"]', '[class*="sale"]'],
  category: ['.breadcrumb', '[class*="crumb"]'],

  thumbs: [
    '#dt-tab .tab-trigger img', '.detail-gallery-turn-wrapper img',
    '[class*="detail-gallery"] img', '.img-list img', '[class*="od-gallery"] img',
    /* 2026 版：主图是 ant-image-img preview-img */
    'img.preview-img', '.ant-image-img', '[class*="preview"] img'
  ],
  skuImgs: ['[class*="sku-prop"] img', '.sku-prop-item img', '[class*="sku-item"] img', '[class*="sku"] img'],
  descBoxes: ['#desc-lazyload-container', '[class*="detail-desc"]', '.desc-lazyload-container', '#J_DETAIL_CONTENT'],

  /* 详情图：1688 把描述页地址放在页面变量里，远程取 HTML 再抽图 */
  async descUrl() {
    const u = await pageVal('context.result.data.description.fields.detailUrl');
    if (!u) return '';
    const s = String(u);
    return s.startsWith('//') ? 'https:' + s : s;
  },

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

  /* 销量文案是「全网销量10万+件已售8800+件…」这种拼接，只留第一个数字 */
  if (r.sales) {
    const m = String(r.sales).match(/([\d.]+\s*万?\+?)\s*(件|个|笔)/);
    r.sales = m ? m[1].trim() : String(r.sales).replace(/^已售\s*/, '').trim();
  }

  /* 评价数：页面上的「评价 N」文案 */
  if (!r.extra) r.extra = {};
  const bodyText = document.body ? document.body.innerText : '';
  const rm = bodyText.match(/(?:累计评价|成交评价|评价)\s*[（(]?\s*([\d.]+\s*万?\+?)/);
  if (rm) r.extra.rate = rm[1].trim();

  return r;
};

export default base;
