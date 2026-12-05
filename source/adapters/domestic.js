/**
 * adapters/domestic.js —— 国内批发 / 垂类电商适配器
 *
 * 这批站点的商品详情页结构高度同源：17zwd（新款网）系的产品线（17zwd / 聚衣网 /
 * 新款网 / 找家纺）共用同一套模板，主图容器是 `#data-show`，规格在参数表里。
 * 苏宁、当当、童商网、59ds、vip.com 则是各自的独立模板。
 *
 * 规则来源：对照店透视 other_platform_detail 模块的 8 个采集器逐站核对选择器，
 * 再用我们的配置表格式重写（它每个采集器是一个 async 函数，我们是一张表）。
 *
 * 与店透视的差别：
 *   - 它走 `#data-show[data-product_id]` + `/default/product/show_info` 接口拿结构化数据，
 *     我们纯 DOM 解析（不依赖登录态与 cookie，代价是字段略少）
 *   - 它的 skus 是按颜色/尺码的笛卡尔组合，我们只取参数表（`pairs`）
 */
import { makeAdapter } from './_generic.js';
import { finalizeProduct, collectLegacy17 } from './model.js';
import { collectByApi } from './collectors.js';
import { formatPicUrl } from '../core/util.js';

/** 批发站图床归一化：`_100x100.jpg`、`!q50.jpg` 这类后缀去掉才是原图 */
function wslPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  return formatPicUrl(t)
    .replace(/_\d+x\d+(?:q\d+)?\.(jpg|jpeg|png|webp)$/i, '.$1')
    .replace(/!\w+\.(jpg|jpeg|png|webp)$/i, '.$1')
    .replace(/\?.*$/, '');
}

const idBy = (patterns) => () => {
  const u = location.href;
  for (const re of patterns) {
    const m = u.match(re);
    if (m && m[1]) return m[1];
  }
  return (location.pathname.match(/\/(\d{5,})/) || [, ''])[1];
};

const CFG = [
  /* ---------- 17zwd 系：新款网 / 聚衣网 / 找家纺 / 童商网共用模板 ---------- */
  {
    key: 'xinfukuan',
    label: '17货源',
    match: /(^|\.)17zwd\.com$|(^|\.)xingfujie\.cn$|(^|\.)juyi5\.cn$/i,
    picHost: /17zwd\.com|xingfujie\.cn|juyi5\.cn|aliyuncs\.com|ximgs\.net|aims\./i,
    picFn: wslPic,
    /*
     * 新版（2024 后）是 React 构建，class 是 `index-titleWrapper-3sYMpJDeydP`
     * 这种「前缀 + 哈希」，所以一律用 [class*=] 前缀匹配，不写死哈希。
     * 旧版模板（#data-show）仍保留在列表里，两条路都能走。
     */
    title: [
      '[class*="titleWrapper"]', '[class*="goodsTitle"]', '[class*="productTitle"]',
      '#data-show [class*="title"]', '.proinfo-title h1', 'h1', '.goods_name'
    ],
    shopName: [
      '[class*="shopName"]', '[class*="shopInfoLeft"]', '[class*="supplier_name"]',
      '#shopName', '.store-name', '.shop-name a', '.business .name'
    ],
    price: [
      '[class*="pricePanel"]', '[class*="priceBox"]', '[class*="price-num"]',
      '#price-box .sku-price', '.goods-list-item-prize'
    ],
    sales: ['[class*="sold"]', '[class*="sale"]', '[class*="sales"]'],
    thumbs: [
      '[class*="introSwiper"] img', '[class*="topWrapper"] img',
      '[class*="thumbList"] img', '[class*="thumbnail"] img', '[class*="imgList"] img',
      '[class*="gallery"] img', '#data-show img', '#imgZoom img', '#bigImg img',
      '#main-img-slider a[data-imghref] img'
    ],
    skuImgs: ['[class*="sku"] img', '[class*="color"] img', '[class*="size"] img'],
    descBoxes: [
      '[class*="detail"] img', '[class*="desc"] img', '#productDetail img',
      '.good-desc-img img', 'img.good-desc-img', '.item_pc_desc img'
    ],
    skuPairs: ['#itemParameter tr', '[class*="param"] tr', '[class*="attr"] li', '#detail_describe .key > li'],
    /* React 模板的「图标标签 + 值」字段：发货 / 货号 / 规格 */
    fieldRoot: '[class*="introSkuWrapper"], [class*="introSkuPanel"]',
    fields: {
      deliverFrom: { label: '发货' },
      freight: { label: '运费' },
      itemNo: { label: '货号' },
      spec: { label: '规格' }
    },
    idFromUrl: idBy([/\/item\/(\d+)/, /\/p\/([^/]+)\.html/, /\/product\/(\d+)/, /[?&](?:id|goods_id|product_id)=(\d+)/, /\/(\d{5,})\.html/])
  },

  /* ---------- 苏宁易购 ---------- */
  {
    key: 'suning',
    label: '苏宁易购',
    match: /(^|\.)suning\.com$/i,
    picHost: /suning\.com|slsimg|res\.suning/i,
    picFn: wslPic,
    title: ['.proinfo-title h1', '.main-title h1', 'h1'],
    shopName: ['#shopName', '.store-name', '.shop-name', '[class*="shopName"]'],
    price: ['#price-box .sku-price', '.mainprice .price', '[class*="price"] em'],
    sales: ['[class*="sale"]', '[class*="sold"]'],
    thumbs: ['#imgZoom .imgzoom-thumb img', '#bigImg img', '.imgzoom-thumb img', '#spec-list img'],
    skuImgs: ['.sub-radio img', '[class*="sku"] img', 'li[cid] img'],
    descBoxes: ['#productDetail img', '#detail img', '[class*="desc"] img'],
    skuPairs: ['#itemParameter tr', '.product-parameters tr', '.parameter tr'],
    idFromUrl: idBy([/\/(\d{6,})\.html/, /[?&]productCode=(\d+)/])
  },

  /* ---------- 当当网 ---------- */
  {
    key: 'dangdang',
    label: '当当网',
    match: /(^|\.)dangdang\.com$/i,
    picHost: /dangdang\.com|ddimg\.cn/i,
    picFn: wslPic,
    title: ['#product_info h1', '.name_info h1', 'h1[title]', 'h1'],
    shopName: ['.shop-name a', '#shopName', '.store_info .name'],
    price: ['#dd-price', '.price_n', '[class*="price"] .price'],
    sales: ['[class*="sale"]', '#commentCount'],
    thumbs: ['#main-img-slider a[data-imghref] img', '#preview img', '.img_list img', '#largePic img'],
    skuImgs: ['.color_span img', '[class*="sku"] img'],
    descBoxes: ['#detail_describe img', '.descrip img', '#productDetail img'],
    skuPairs: ['#detail_describe .key > li', '#detail_describe .key li', '.parameter_info tr'],
    idFromUrl: idBy([/product\.dangdang\.com\/(\d+)\.html/, /\/(\d{6,})\.html/])
  },

  /* ---------- 59ds（微商货源站，含 vvic 模板） ---------- */
  {
    key: 'ds59',
    label: '59货源',
    match: /(^|\.)59ds\.com$/i,
    picHost: /59ds\.com|vvic\.com/i,
    picFn: wslPic,
    title: ['.goods-item h1', '.goods_name', '.goods-title', 'h1'],
    shopName: ['.supplier_name', '.shop-name a', '.store_info>p'],
    price: ['.goods_price b', '.goods_price strong', '.price-num .price', '[class*="price"]'],
    sales: ['[class*="sold"]', '[class*="sale"]'],
    thumbs: ['.img-cover img', '.goods-item img', '.thumbnail_box img', '.swiper img'],
    skuImgs: ['[class*="sku"] img', '.sku-color img'],
    descBoxes: ['.descrip img', '.goods-desc img', '[class*="detail"] img'],
    skuPairs: ['#itemParameter tr', '.goods-attr tr', '.param-list li'],
    idFromUrl: idBy([/\/(?:goods|product|item)\/(\d+)/, /[?&](?:id|goods_id)=(\d+)/, /\/(\d{5,})/])
  },

  /* ---------- 5ts 童商网 ---------- */
  {
    key: '5ts',
    label: '童商网',
    match: /(^|\.)5ts\.com$/i,
    picHost: /5ts\.com/i,
    picFn: wslPic,
    title: ['.proinfo-title h1', '.topContentBox h1', '.goods_name', 'h1'],
    shopName: ['#shopName', '.store-name', '.shop-name a'],
    price: ['.price-num .price', '.goodsInfoBox .price', '[class*="price"] b'],
    sales: ['[class*="sale"]', '[class*="sold"]'],
    thumbs: ['#imgZoom img', '#bigImg img', '.topContentBox img', '.goodsInfoBox img'],
    skuImgs: ['.sub-radio img', 'li[cid] img'],
    descBoxes: ['.goods-detail img', '#productDetail img', '[class*="desc"] img'],
    skuPairs: ['#itemParameter tr', '.goodsInfoBox tr'],
    idFromUrl: idBy([/\/(\d{5,})\.html/, /[?&](?:id|goods_id)=(\d+)/])
  },

  /* ---------- 找家纺（叠石桥家纺货源） ----------
   * 店透视走 `/v1/goods/goodsdetailnew/` 接口 + `/api/goods_detail/get_spec` 取规格。
   * 我们纯 DOM；本机被雷池 WAF 拦（「客户端异常」），未能真机验证。
   */
  {
    key: 'zhaojiafang',
    label: '找家纺',
    match: /(^|\.)zhaojiafang\.com$/i,
    picHost: /zhaojiafang\.com|zjfimg|aliyuncs/i,
    picFn: wslPic,
    title: ['.goods-title', '.product-title', '[class*="goodsName"]', 'h1'],
    shopName: ['.shop-name', '[class*="shopName"]', '[class*="supplier"]', '.store-name'],
    price: ['.goods-price', '[class*="price"]', '.price-num'],
    sales: ['[class*="sold"]', '[class*="sale"]'],
    thumbs: ['[class*="gallery"] img', '[class*="swiper"] img', '[class*="goodsImg"] img', '[class*="bigImg"] img'],
    skuImgs: ['[class*="sku"] img', '[class*="spec"] img'],
    descBoxes: ['[class*="detail"] img', '[class*="desc"] img', '#detail img'],
    skuPairs: ['[class*="spec"] li', '[class*="param"] tr', '.goods-attr tr'],
    idFromUrl: idBy([/\/goods\/(\d+)/, /\/(\d{6,})/])
  },

  /* ---------- 唯品会 ---------- */
  {
    key: 'vip',
    label: '唯品会',
    match: /(^|\.)vip\.com$/i,
    picHost: /vip\.com|vipstatic|vimg/i,
    picFn: wslPic,
    title: ['.goods-name', '.p-name', 'h1[class*="name"]', 'h1'],
    shopName: ['.brand-name', '.store-name', '[class*="brand"] a'],
    price: ['.price-current', '.p-price', '[class*="price"] .num'],
    sales: ['[class*="sale"]', '[class*="sold"]'],
    thumbs: ['.goods-image img', '.thumb-list img', '[class*="gallery"] img', '#J_main_img'],
    skuImgs: ['[class*="sku"] img', '.size-list img'],
    descBoxes: ['#goods-detail img', '.detail-img img', '[class*="detail"] img'],
    skuPairs: ['.goods-params tr', '.attr-list li', '#itemParameter tr'],
    idFromUrl: idBy([/\/(\d{6,})\.html/, /[?&](?:goodsId|productId)=(\d+)/])
  },

  /* ---------- 义乌购 ---------- */
  {
    key: 'yiwugo',
    label: '义乌购',
    match: /(^|\.)yiwugo\.com$/i,
    picHost: /yiwugo\.com|yiwugou/i,
    picFn: wslPic,
    title: ['.proinfo-title h1', '.goods-title', '.product-title', 'h1'],
    shopName: ['.shop-name', '.supplier_name', '.store-name'],
    price: ['.price-num .price', '.goods-price', '[class*="price"]'],
    sales: ['[class*="sale"]', '[class*="sold"]'],
    thumbs: ['#imgZoom img', '.thumbnail_box img', '.img-box img', '.goods-img img'],
    skuImgs: ['[class*="sku"] img'],
    descBoxes: ['.goods-detail img', '#productDetail img', '[class*="desc"] img'],
    skuPairs: ['#itemParameter tr', '.goods-attr tr'],
    idFromUrl: idBy([/\/(\d{5,})\.html/, /[?&](?:id|productId)=(\d+)/])
  },

  /* ---------- 中国好货源 / 1688 系外站（chinagoods） ---------- */
  {
    key: 'chinagoods',
    label: '义乌小商品城',
    match: /(^|\.)chinagoods\.com$/i,
    picHost: /chinagoods\.com|ccc\./i,
    picFn: wslPic,
    title: ['.goods-name', '.detail-title', 'h1'],
    shopName: ['.shop-name', '.store-name', '[class*="shop"] a'],
    price: ['.price', '[class*="price"] span'],
    sales: ['[class*="sale"]', '[class*="sold"]'],
    thumbs: ['.gallery img', '.swiper img', '.detail-img img'],
    skuImgs: ['[class*="sku"] img'],
    descBoxes: ['.detail-desc img', '[class*="desc"] img'],
    skuPairs: ['.attr-list li', '.goods-attr tr', '#itemParameter tr'],
    idFromUrl: idBy([/\/(\d{6,})\.html/, /[?&](?:id|goodsId)=(\d+)/])
  }
];

/**
 * 把 DOM 采集结果转成店透视统一模型（model.js）。
 *
 * 纯 DOM 拿不到接口里的 skuInfo 价格/库存，所以：
 *   - skuInfo 用规格图 + 参数表拼一份最小结构
 *   - 顶层卖价/价格区间从 domItem.price 解析
 * 这样 product 对象的字段名和结构与店透视一致，调用方无需分支。
 */
function toModel(domItem) {
  /* 老模板接口拿到的是完整模型，直接返回 */
  if (domItem.__model) return domItem.__model;

  const raw = {
    product_id: domItem.itemId,
    name: domItem.title,
    productUrl: location.href.split('#')[0],
    sellerName: domItem.shopName,
    categoryNamePath: domItem.category,
    mainImages: domItem.images || [],
    detailImages: domItem.descImages || [],
    skuInfo: (domItem.skus || []).map((s) => ({
      id: s.name,
      price: { price_str: '' },
      image: s.url
    })),
    attributes: (domItem.pairs || []).map((p) => ({ name: p.name, values: [p.value] })),
    sale_region: 'CN'
  };
  const model = finalizeProduct(raw, '', 'CNY', wslPic);

  /* DOM 层能拿到价格：覆盖接口拿不到的 min/max */
  const priceNums = String(domItem.price || '').match(/\d+(?:\.\d+)?/g);
  if (priceNums && priceNums.length) {
    const nums = priceNums.map(Number);
    model.min_price = { currency: 'CNY', price: Math.min(...nums).toFixed(2) };
    model.max_price = { currency: 'CNY', price: Math.max(...nums).toFixed(2) };
  }
  return model;
}

/**
 * 老模板接口采集：只在 #data-show 存在时生效。
 * 把店透视的 product 对象转成 _generic 期望的 pageItem 结构。
 */
async function collectApi() {
  const label = (CFG.find((c) => { try { return c.match.test(location.hostname); } catch (e) { return false; } }) || {}).label || '';
  /* 四家 REST 采集器优先（59ds / 找家纺 / 苏宁 / 当当）；
     没有或失败再退回 17zwd 老模板的 #data-show 接口 */
  let m = await collectByApi(location.href);
  if (!m) m = await collectLegacy17(location.href, label);
  if (!m) return null;
  return {
    title: m.title,
    shopName: m.sellerName,
    images: m.mainImages,
    imageList: m.mainImages,
    descImages: m.detailImages,
    skuInfo: m.skus,
    attributes: m.attributes,
    categoryNamePath: m.categoryNamePath,
    productId: m.productId,
    /* 让 toModel 直接用接口结果，不再从 DOM 拼 */
    __model: m
  };
}

/** 一次性生成全部适配器（统一注入 toModel / collectApi） */
export const DOMESTIC_ADAPTERS = CFG.map((c) => makeAdapter({ ...c, toModel, collectApi }));

/**
 * 按当前 host 选一个。
 *
 * content_scripts 是按文件名动态 import 并取 `.default` 的，
 * 所以这里导出「按 host 选中的那一个」而不是数组。
 */
function pick() {
  const host = location.hostname;
  const hit = CFG.find((c) => {
    try { return c.match.test(host); } catch (e) { return false; }
  });
  if (!hit) return DOMESTIC_ADAPTERS[0];
  return DOMESTIC_ADAPTERS[CFG.indexOf(hit)];
}

export default pick();

