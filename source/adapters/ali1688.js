/**
 * adapters/ali1688.js —— 1688 商品详情页（detail.1688.com/offer/xxx.html）
 *
 * 数据来源（1688 详情页）：
 *   · 详情图：页面变量 context.result.data.description.fields.detailUrl → 远程 HTML 里抽 <img>
 *   · 主图 / SKU：DOM
 *
 * 1688 页面有 window.lib.mtop，和淘宝是同一套，所以 callMtop 直接可用（评价见 core/rate.js）。
 */
import { makeAdapter } from './_generic.js';
import { formatPicUrl, callPage, callMtop } from '../core/util.js';
import { resolveCategoryName } from '../core/categories.js';

function aliPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 1688 / cbu01 缩略图后缀（保留真实扩展名 $1，避免 404） */
  return formatPicUrl(t)
    .replace(/(\.(?:jpe?g|png|webp|gif))_\d+x\d+(?:xz|q\d+)?\.(?:jpe?g|png|webp)$/i, '$1');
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

/** 页面数据里的主图列表（各版本字段名不同，逐个试；只收图片 URL 字符串） */
async function galleryFromData() {
  const paths = [
    'context.result.data.gallery.fields',
    'context.result.data.mainPicture.fields',
    'context.result.global.globalData.images',
    '__INIT_DATA__.globalData.images'
  ];
  for (const p of paths) {
    const v = await pageVal(p);
    if (!v || typeof v !== 'object') continue;
    const lists = Array.isArray(v) ? [v]
      : ['offerImgList', 'mainImage', 'images', 'imageList', 'mainImgs'].map((k) => v[k]).filter(Array.isArray);
    for (const list of lists) {
      const urls = list.map((x) => (typeof x === 'string' ? x
        : x && (x.fullPathImageURI || x.originalImageURI || x.imageURI || x.url || x.src))).filter(Boolean);
      const out = Array.from(new Set(urls.map(aliPic).filter((u) => /alicdn\.com/i.test(u))));
      if (out.length) return out;
    }
  }
  return [];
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

  /* 主图：2026 版 SKU 小图（.item-image-icon）同样是 .ant-image-img，通用选择器会把几十张 SKU 图
     混进主图。先用页面数据里的主图列表，取不到再从 DOM 结果里剔除 SKU 区域的图 */
  const dataImgs = await galleryFromData();
  if (dataImgs.length) {
    r.images = dataImgs;
  } else if (r.images.length) {
    const skuSet = new Set();
    document.querySelectorAll('.item-image-icon img, [class*="sku"] img').forEach((n) => {
      const raw = n.getAttribute('data-lazy-load-src') || n.getAttribute('data-src') || n.getAttribute('src');
      const v = aliPic(raw);
      if (v) skuSet.add(v);
    });
    const kept = r.images.filter((u) => !skuSet.has(u));
    if (kept.length) r.images = kept;
  }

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

  /* 1688 主世界 SKU 矩阵 + 供应商 / 店铺档案（probe 桥读取 dataJson，零网络开销） */
  try {
    const [skuModel, baseInfo] = await Promise.all([
      pageVal('context.result.data.Root.fields.dataJson.skuModel'),
      pageVal('context.result.data.Root.fields.dataJson.offerBaseInfo')
    ]);

    if (skuModel && typeof skuModel === 'object') {
      const imgByVal = {};
      (skuModel.skuProps || []).forEach((p) => {
        (p.value || []).forEach((v) => {
          if (v && v.name && v.imageUrl) imgByVal[String(v.name).trim()] = aliPic(v.imageUrl);
        });
      });
      const infoMap = skuModel.skuInfoMap || skuModel.skuInfoMapOriginal || {};
      const entries = Object.entries(infoMap).slice(0, 300);
      if (entries.length) {
        r.extra.skuDetails = entries.map(([specKey, info]) => {
          const cleanSpecs = String(specKey).replace(/&gt;/g, ' / ');
          const firstPart = cleanSpecs.split(' / ')[0].trim();
          return {
            skuId: String((info && (info.skuId || info.specId)) || ''),
            specs: cleanSpecs,
            price: String((info && (info.discountPrice || info.price)) || r.price || ''),
            promoPrice: String((info && info.discountPrice) || ''),
            stock: info && info.canBookCount != null ? String(info.canBookCount) : '',
            imageUrl: imgByVal[firstPart] || ''
          };
        });
        r.extra.skuCount = r.extra.skuDetails.length;
      }
    }

    if (baseInfo && typeof baseInfo === 'object') {
      const shopUrl = baseInfo.sellerWinportUrl || baseInfo.companyUrl || '';
      if (shopUrl) r.extra.shopUrl = shopUrl.startsWith('//') ? 'https:' + shopUrl : shopUrl;
      if (baseInfo.sellerLoginId) r.extra.sellerNick = baseInfo.sellerLoginId;
      if (baseInfo.sellerMemberId) r.extra.shopId = String(baseInfo.sellerMemberId);
      if (!r.category) {
        const catPath = [baseInfo.rootCategoryName, baseInfo.categoryName || baseInfo.leafCatName || baseInfo.catName]
          .filter(Boolean).join(' > ');
        r.category = resolveCategoryName({
          category: catPath,
          categoryId: baseInfo.categoryId || baseInfo.leafCatId,
          rootCategoryId: baseInfo.rootCategoryId,
          title: r.title
        });
      }

      const card = {
        platform: '1688',
        shopName: baseInfo.companyName || r.shopName || '',
        shopUrl: r.extra.shopUrl || '',
        sellerType: '1688',
        creditLevel: baseInfo.tpYear ? `诚信通 ${baseInfo.tpYear} 年` : '',
        overallScore: '',
        evaluates: [],
        labels: []
      };
      if (baseInfo.city || baseInfo.province) {
        r.extra.deliverFrom = [baseInfo.province, baseInfo.city].filter(Boolean).join(' ');
        card.labels.push({ contentDesc: r.extra.deliverFrom });
      }

      /* 尝试拉取 1688 店铺 DSR 评分 */
      if (baseInfo.sellerLoginId) {
        try {
          const dsr = await callMtop('mtop.1688.trade.service.MtopRateService.queryDsrRateDataV2', '1.0', {
            loginId: String(baseInfo.sellerLoginId)
          }, 6000);
          const d = dsr && dsr.ok && dsr.data && dsr.data.data;
          if (d && typeof d === 'object') {
            const evals = [];
            if (d.descScore || d.goodsScore) evals.push({ title: '货描相符', score: String(d.descScore || d.goodsScore) });
            if (d.responseScore || d.serviceScore) evals.push({ title: '响应速度', score: String(d.responseScore || d.serviceScore) });
            if (d.deliveryScore || d.logisticsScore) evals.push({ title: '发货速度', score: String(d.deliveryScore || d.logisticsScore) });
            if (evals.length) card.evaluates = evals;
            if (d.totalScore || d.overallScore) card.overallScore = String(d.totalScore || d.overallScore);
          }
        } catch (e) { /* 静默 */ }
      }
      r.extra.storeCard = card;
    }
  } catch (e) { /* 静默 */ }

  if (!r.extra.skuDetails && r.skus && r.skus.length) {
    r.extra.skuDetails = r.skus.map((s, idx) => ({
      skuId: '',
      specs: s.name || `规格 ${idx + 1}`,
      price: r.price || '',
      promoPrice: '',
      stock: '',
      imageUrl: s.url || ''
    }));
  }

  return r;
};

export default base;
