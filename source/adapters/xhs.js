/**
 * adapters/xhs.js —— 小红书商品页
 *
 * 数据来源有三层，按可靠性排序：
 *
 *   1. 商城接口（首选）—— 走 page/xhs.js 桥，签名和跨域都在页面主世界完成
 *      /api/store/jpd/edith/detail/h5/toc?version=0.0.5&item_id=<id>
 *      /api/store/jpd/edith/detail/h5/toc/variant?item_id=<id>&…
 *      实测接口不要求登录，只校验 X-t/X-s 签名（假 ID 返回 602 item not found）
 *
 *   2. 页面内嵌数据（__INITIAL_STATE__ / RSC payload）
 *   3. DOM 选择器（最脆，class 是哈希，只作兜底）
 *
 * 商品 ID 从 URL 取：/goods-detail/<id> 或 /goods/<id>，也支持 ?goodsId= 参数。
 */
import { makeAdapter, pageDataList, deepFind, uniq } from './_generic.js';
import { formatPicUrl, callPage } from '../core/util.js';

function xhsPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 小红书图床：sns-img-*.xhscdn.com/…!nd_dft_wlteh_webp_3 这种后缀要去掉 */
  return formatPicUrl(t).replace(/![^!?]*$/, '');
}

const picList = (v) => (Array.isArray(v) ? v : [])
  .map((x) => xhsPic(typeof x === 'string' ? x : ((x && (x.url || x.imageUrl || x.src)) || '')))
  .filter(Boolean);

/** URL 里的商品 ID。接口要求纯 ID，传整条 URL 会被判 602。 */
function goodsIdOf(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/goods-detail\/([a-zA-Z0-9]+)/) || s.match(/\/goods\/([a-zA-Z0-9]+)/);
  if (m) return m[1];
  return /^[a-zA-Z0-9]{8,}$/.test(s) ? s : '';
}

/* ---------------- 商城接口 ---------------- */

const xhsApi = async (path, timeout = 15000) => {
  const r = await callPage('xhsApi', { path }, timeout);
  if (!r || !r.ok) throw new Error((r && r.error) || 'xhs-api-fail');
  return r.data;
};

const fetchGoods = (id) => xhsApi(
  '/api/store/jpd/edith/detail/h5/toc?' + new URLSearchParams({ version: '0.0.5', item_id: id }).toString()
);

const fetchSkus = (id) => xhsApi(
  '/api/store/jpd/edith/detail/h5/toc/variant?' + new URLSearchParams({
    item_id: id, variant_click_type: '1', source: 'h5', version: '0.0.5'
  }).toString()
);

/**
 * 商品对象：接口的 data.template_data 是数组，第一项就是全部字段的合集。
 * 实测字段（2026-12 真机）：
 *   descriptionH5.name      标题
 *   priceH5.highlightPrice  价格；priceH5.itemAnalysisDataText 形如「已售879」
 *   sellerH5.name / .link   店铺名 / 店铺链接（/shop/<id>）
 *   carouselH5.images[]     主图
 *   graphicDetailsV4.images[]  详情图
 *   variantsParams.list[]   规格参数（商品名称/材质/风格…）
 * 注意 data.template 只是区块树（51 个 block，无数据），别拿错。
 */
function goodsOf(data) {
  const arr = data && data.data && data.data.template_data;
  return Array.isArray(arr) && arr[0] && typeof arr[0] === 'object' ? arr[0] : null;
}

const imgList = (v) => picList((v && v.images) || []);

/** 价格：highlightPrice 是主价，dealPrice 有时是对象 */
function priceOf(p) {
  if (!p) return null;
  const d = p.dealPrice;
  const v = d && typeof d === 'object' ? d.price : d;
  if (v != null && v !== '') return v;
  if (p.highlightPrice != null) return p.highlightPrice;
  if (p.priceIntegerPart != null) return p.priceIntegerPart;
  if (p.price != null) return p.price;
  return null;
}

/** 把接口的商品对象写进结果；一个关键字段都没拿到就返回 false。 */
function applyGoods(r, o, data) {
  if (!o) return false;
  const d = o.descriptionH5 || {};
  const p = o.priceH5 || {};
  const s = o.sellerH5 || {};

  if (d.name) r.title = d.name;

  const price = priceOf(p);
  if (price != null) r.price = String(price);

  if (s.name) r.shopName = s.name;
  const shopId = (String(s.link || '').match(/\/shop\/([a-z0-9]+)/i) || [])[1];
  if (shopId) r.extra = Object.assign({}, r.extra || {}, { shopId });

  /* 「已售879」这种文案，抽数字 */
  const sold = String(p.itemAnalysisDataText || '').match(/([\d.,]+\s*[万千]?\+?)/);
  if (sold) r.sales = sold[1].trim() + '件';

  const main = imgList(o.carouselH5);
  if (main.length) r.images = uniq(main);

  const desc = imgList(o.graphicDetailsV4);
  if (desc.length) r.descImages = uniq(desc);

  const params = (o.variantsParams && Array.isArray(o.variantsParams.list)) ? o.variantsParams.list : [];
  if (params.length) {
    r.extra = Object.assign({}, r.extra || {}, {
      /* 面板「规格」一栏读 skuProps，是纯文本 */
      skuProps: params.map((x) => `${x.name}：${x.value}`).join(' / ').slice(0, 200)
    });
    const brand = params.find((x) => x && x.name === '品牌');
    if (brand && brand.value) r.extra.brand = brand.value;
  }

  /* common_data 是 JSON 字符串（不是对象），要 parse 才能拿到 skuNum */
  let cd = data && data.data && data.data.common_data;
  if (typeof cd === 'string') {
    try { cd = JSON.parse(cd); } catch (e) { cd = null; }
  }
  const skuNum = cd && cd.statisticInfo && cd.statisticInfo.skuNum;
  if (skuNum != null) r.extra = Object.assign({}, r.extra || {}, { skuCount: skuNum });

  return !!(d.name || main.length || price != null);
}

/**
 * SKU：variant 接口的 data.template_data[]，每项 contentE1 是 JSON 字符串。
 * 里面有两个东西，别混：
 *   c.skuList[]  组合 SKU（有 id/price/image），多数商品是空数组
 *   c.variants[] 规格维度（「颜色分类：半身裙」），imageUrl 常常是空串
 * 实测三个商品 skuList 全为空、variants 的 imageUrl 也全为空——
 * 小红书商城的规格图本身就不提供，所以 SKU 图为 0 是正常结果，不是抓漏。
 * 这里只做两件事：收集有图的 SKU；不覆盖接口给的 skuNum。
 */
function applySkus(r, data) {
  const rows = (data && data.data && Array.isArray(data.data.template_data)) ? data.data.template_data : [];
  const skus = [];
  rows.forEach((row) => {
    let c = row && row.contentE1;
    if (typeof c === 'string') {
      try { c = JSON.parse(c); } catch (e) { return; }
    }
    if (!c || typeof c !== 'object') return;

    (Array.isArray(c.skuList) ? c.skuList : []).forEach((x) => {
      const img = xhsPic(x.image || x.imageUrl || '');
      const name = x.skuName || x.name || x.skuId || '';
      if (!name && !img) return;
      skus.push({ name: String(name), image: img, price: x.price != null ? String(x.price) : '' });
    });

    (Array.isArray(c.variants) ? c.variants : []).forEach((x) => {
      const img = xhsPic(x.imageUrl || x.thumbnailUrl || '');
      if (!img) return; /* 没图的规格项对下载没意义，丢掉 */
      skus.push({
        name: String([x.name, x.value].filter(Boolean).join('：')),
        image: img,
        price: ''
      });
    });
  });

  const imgs = uniq(skus.map((x) => x.image).filter(Boolean));
  if (imgs.length) {
    r.skuImages = imgs;
    r.extra = Object.assign({}, r.extra || {}, { skuList: skus });
  }
}

/* ---------------- 适配器 ---------------- */

const base = makeAdapter({
  key: 'xhs',
  label: '小红书',
  hosts: ['www.xiaohongshu.com'],
  platformName: () => '小红书',
  picFn: xhsPic,
  picHost: /xhscdn\.com|xiaohongshu/i,

  title: ['#detail-title', '[class*="title"]', 'h1'],
  shopName: ['[class*="seller"] [class*="name"]', '[class*="shop-name"]', '[class*="store"] [class*="name"]'],
  price: ['[class*="price"]', '[class*="price-current"]'],
  sales: ['[class*="sold"]', '[class*="sales"]'],
  category: ['[class*="breadcrumb"]', '[class*="crumb"]'],

  thumbs: ['[class*="carousel"] img', '[class*="slider"] img', '[class*="gallery"] img', '[class*="swiper"] img'],
  skuImgs: ['[class*="sku"] img', '[class*="spec"] img'],
  descBoxes: ['[class*="detail"] img', '[class*="desc"] img', '[class*="note"] img'],

  idFromUrl() {
    return goodsIdOf(location.href);
  },

  pageItem: (o) => Array.isArray(o.images) && o.images.length > 1 && (o.goodsId || o.itemId)
});

const orig = base.extract.bind(base);

base.extract = async function () {
  const r = await orig();

  const id = goodsIdOf(location.href) || r.itemId || '';
  if (id) {
    r.itemId = r.itemId || id;
    let got = false;
    try {
      const data = await fetchGoods(id);
      got = applyGoods(r, goodsOf(data), data);
      r.extra = Object.assign({}, r.extra || {}, { xhsFrom: got ? 'api' : 'api-empty' });
    } catch (e) {
      /* 接口失败不致命：DOM 和页面内嵌数据还在 */
      r.extra = Object.assign({}, r.extra || {}, { xhsApiError: String((e && e.message) || e).slice(0, 80) });
    }
    if (got) {
      try {
        applySkus(r, await fetchSkus(id));
      } catch (e) { /* SKU 拿不到就留空，不影响主流程 */ }
    }
  }

  /* 接口没拿到图，再用页面内嵌数据兜一次 */
  if (!r.images.length) {
    const data = pageDataList();
    for (const d of data) {
      const hit = deepFind(d, (o) => (o.goodsId || o.itemId) && (Array.isArray(o.imageList) || Array.isArray(o.images)));
      if (hit) {
        const list = hit.imageList || hit.images || [];
        r.images = uniq(picList(list));
        r.title = r.title || hit.title || hit.goodsName || '';
        r.itemId = r.itemId || String(hit.goodsId || hit.itemId || '');
        break;
      }
    }
  }

  /* 最后一层：脚本里的图床链接 */
  if (!r.images.length) {
    const urls = new Set();
    document.querySelectorAll('script').forEach((s) => {
      const t = s.textContent || '';
      if (!/xhscdn/.test(t)) return;
      for (const m of t.matchAll(/https?:\\?\/\\?\/[^"'\\\s]*xhscdn\.com[^"'\\\s]+\.(?:jpg|jpeg|png|webp)/gi)) {
        urls.add(xhsPic(m[0].replace(/\\\//g, '/')));
      }
    });
    r.images = Array.from(urls).slice(0, 40);
  }

  return r;
};

export default base;
