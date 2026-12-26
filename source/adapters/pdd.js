/**
 * adapters/pdd.js —— 拼多多商品详情
 *   · pifa.pinduoduo.com          批发详情（接口最干净，2 个）
 *   · mobile.yangkeduo.com        H5 详情（caterham 接口）
 *   · mobile.pinduoduo.com
 *
 * 接口来自拼多多页面前端（真机抓包确认）：
 *   POST pifa.pinduoduo.com/pifa/goods/queryGoodsDetail
 *   POST pifa.pinduoduo.com/pifa/goods/queryGoodsPropertyInfo
 *   GET  mobile.yangkeduo.com/proxy/api/api/caterham/query/goods_detail_with_tags
 *
 * 返回结构没有公开文档，所以统一用「深搜图床 + 深搜字段名」的方式取，
 * 取不到就退回 DOM（原来的选择器全保留）。
 */
import { makeAdapter, deepFind, uniq } from './_generic.js';
import { callBackground, callPage } from '../core/util.js';

function pddPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 拼多多图床缩略参数：仅剥离跟在扩展名后的重复尺寸后缀与七牛裁剪 query，保留原扩展名 */
  return t.replace(/(\.(?:jpe?g|png|webp|gif))_\d+x\d+(?:q\d+)?\.(?:jpe?g|png|webp)$/i, '$1')
    .replace(/\?(imageView2|imageMogr2)[^#]*$/i, '');
}

const PDD_IMG = /pddpic\.com|yangkeduo\.com|pinduoduo\.com/i;

/** 把整包里所有拼多多图床地址捞出来（按出现顺序，去重） */
function imagesFromAny(data, limit = 120) {
  const out = [];
  const walk = (v, d = 0) => {
    if (!v || d > 9 || out.length > limit * 3) return;
    if (typeof v === 'string') {
      if (/^https?:\/\/[^\s"'<>]+\.(jpe?g|png|webp|gif)/i.test(v) && PDD_IMG.test(v)) out.push(pddPic(v));
      else if (v.startsWith('//') && /\.(jpe?g|png|webp)/i.test(v) && PDD_IMG.test(v)) out.push(pddPic(v));
      return;
    }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, d + 1)); return; }
    if (typeof v === 'object') Object.values(v).forEach((x) => walk(x, d + 1));
  };
  walk(data);
  return uniq(out).slice(0, limit);
}

/** 深搜第一个满足条件的对象 */
const findObj = (data, pred) => {
  try { return deepFind(data, pred); } catch (e) { return null; }
};

async function postJson(url, body, referer) {
  const res = await callBackground('FetchRequest', {
    url,
    responseType: 'text',
    timeout: 20000,
    referer,
    options: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }
  }, 26000);
  if (!res || !res.success) throw new Error((res && res.error) || 'fetch-fail');
  try { return JSON.parse(res.data); } catch (e) { return null; }
}

async function getJson(url, referer) {
  const res = await callBackground('FetchRequest', {
    url, responseType: 'text', timeout: 20000, referer
  }, 26000);
  if (!res || !res.success) throw new Error((res && res.error) || 'fetch-fail');
  try { return JSON.parse(res.data); } catch (e) { return null; }
}

/* ---------------- 批发详情 ---------------- */

async function pifaDetail(goodsId) {
  const referer = location.href;
  const d = await postJson('https://pifa.pinduoduo.com/pifa/goods/queryGoodsDetail', { goodsId }, referer);
  if (!d) return null;
  let prop = null;
  try {
    prop = await postJson('https://pifa.pinduoduo.com/pifa/goods/queryGoodsPropertyInfo', { goodsId }, referer);
  } catch (e) { /* 规格接口失败不影响主流程 */ }
  return { detail: d, prop };
}

/* ---------------- H5 详情 ---------------- */

async function h5Detail(goodsId) {
  const referer = location.href;
  const url = 'https://mobile.yangkeduo.com/proxy/api/api/caterham/query/goods_detail_with_tags'
    + `?goods_id=${encodeURIComponent(goodsId)}&pdduid=0&platform=1&version=1`;
  return await getJson(url, referer);
}

/* ---------------- H5 内嵌数据 ----------------
   PDD 的 H5 接口已经全面改成「混淆路径 + 加密 body」（/proxy/api/rghnw/qdqf/brgw 这种），
   旧的 caterham 接口已经失效（返回 {}）。但首屏数据 SSR 在 window.rawData 里，
   通过 page/probe.js 从主世界取出来，比 DOM 稳得多（H5 的 class 全是哈希值）。 */
async function readPddSkuPages(path, goodsId, fallback) {
  const rows = [];
  let limit = 80;
  while (true) {
    const page = await callPage('probe', { path, skuOffset: rows.length, limit }, 2000);
    if (page && page.error && String(page.error).startsWith('too-large:') && limit > 1) {
      limit = Math.floor(limit / 2);
      continue;
    }
    const data = page && page.data;
    if (!page || !page.ok || !data || !Array.isArray(data.rows) || !data.rows.length || (data.id && goodsId && data.id !== goodsId)) {
      return fallback;
    }
    rows.push(...data.rows);
    if (rows.length >= data.total || rows.length >= 1000) return rows;
  }
}

async function h5Embedded(goodsId) {
  const path = 'rawData.store.initDataObj.goods';
  let r = await callPage('probe', { path }, 5000);
  let g = r && r.ok ? r.data : null;
  if (!g && r && r.error && String(r.error).startsWith('too-large:')) {
    const keys = ['goodsID', 'goodsId', 'goods_id', 'goodsName', 'goods_name', 'topGallery', 'detailGallery', 'videoGallery', 'minOnSaleGroupPrice', 'minGroupPrice'];
    const entries = await Promise.all(keys.map(async (key) => {
      const part = await callPage('probe', { path: `${path}.${key}` }, 2500);
      return [key, part && part.ok ? part.data : undefined];
    }));
    g = Object.fromEntries(entries);
  }
  if (!g) {
    const legacy = await callPage('probe', { path: 'rawData.store.initDataObj' }, 5000);
    g = legacy && legacy.ok && legacy.data ? legacy.data.goods : null;
  }
  if (!g || !(g.goodsName || g.goods_name || g.goodsID || g.goodsId)) return null;

  const urls = (arr) => (Array.isArray(arr) ? arr.map((x) => (typeof x === 'string' ? x : (x && x.url) || '')).filter(Boolean) : []);
  const fallbackSkus = (Array.isArray(g.skus) && g.skus.length) ? g.skus : (g.skuList || g.sku_list || []);
  const rawSkus = await readPddSkuPages(path, String(goodsId || g.goodsID || ''), fallbackSkus);

  const skuDetails = Array.isArray(rawSkus) ? rawSkus.slice(0, 600).map((s) => {
    const dimensions = [];
    const parts = s.specs || s.specList || s.spec_list;
    const specs = Array.isArray(parts)
      ? parts.map((sp) => {
        if (typeof sp === 'string') return sp;
        const k = sp && (sp.spec_key || sp.specKey);
        const v = sp && (sp.spec_value != null ? sp.spec_value : sp.specValue);
        if (k && v != null) dimensions.push([String(k).trim(), String(v).trim()]);
        return k && v != null ? `${k}:${v}` : (v != null ? String(v) : '');
      }).filter(Boolean).join(' / ')
      : String(s.specName || s.spec_name || '');
    const rawGp = s.groupPrice ?? s.group_price ?? s.normalPrice ?? s.normal_price;
    const gp = Number(rawGp || 0);
    const isYuanStr = typeof rawGp === 'string' && rawGp.includes('.');
    const priceStr = gp > 0
      ? (isYuanStr ? gp.toFixed(2) : (gp / 100).toFixed(2))
      : '';
    return {
      skuId: String(s.skuID || s.skuId || s.sku_id || ''),
      specs: specs || String(s.skuID || ''),
      dimensions,
      price: priceStr,
      promoPrice: '',
      stock: s.quantity != null ? String(s.quantity) : '',
      imageUrl: s.thumbUrl ? pddPic(s.thumbUrl) : ''
    };
  }) : [];

  return {
    title: g.goodsName || g.goods_name || '',
    itemId: String(g.goodsID || g.goodsId || g.goods_id || ''),
    images: uniq(urls(g.topGallery || g.top_gallery).map(pddPic)),
    descImages: uniq(urls(g.detailGallery || g.detail_gallery).map(pddPic)),
    videos: uniq(urls(g.videoGallery || g.video_gallery)),
    skuCount: skuDetails.length,
    skuDetails,
    price: (() => {
      const n = Number(g.minOnSaleGroupPrice || g.minGroupPrice || 0);
      return n > 0 ? String(n / 100) : '';
    })()
  };
}

/* H5 的 rawData 是异步挂到 window 上的，面板首次采集（~2s）时往往还没有，
   所以做成「先返回 DOM + 后台轮询，拿到后 dispatch 刷新」。 */
const h5Cache = { id: '', data: null, task: null };

function saveH5(d) {
  const prev = h5Cache.data;
  /* 切换单个规格选项时页面可能只保留当前 SKU，避免覆盖已读到的完整 SKU 列表 */
  if (prev && prev.skuCount > d.skuCount) {
    d.skuDetails = prev.skuDetails;
    d.skuCount = prev.skuCount;
  }
  h5Cache.data = d;
}

function kickH5(goodsId) {
  if (h5Cache.id !== goodsId) Object.assign(h5Cache, { id: goodsId, data: null, task: null });
  if (h5Cache.id === goodsId && h5Cache.data && h5Cache.data.skuCount) return Promise.resolve(h5Cache.data);
  if (h5Cache.task) return h5Cache.task;
  h5Cache.id = goodsId;
  h5Cache.task = (async () => {
    for (let i = 0; i < 12; i++) {
      try {
        const d = await h5Embedded(goodsId);
        if (d) {
          saveH5(d);
          try { window.dispatchEvent(new CustomEvent('dts-desc-ready')); } catch (e) {}
          return h5Cache.data;
        }
      } catch (e) { /* 继续等 */ }
      await new Promise((r) => setTimeout(r, 800));
    }
    return h5Cache.data;
  })();
  return h5Cache.task;
}

const base = makeAdapter({
  key: 'pdd',
  label: '拼多多',
  hosts: ['pifa.pinduoduo.com', 'mobile.pinduoduo.com', 'm.pinduoduo.com', 'mobile.yangkeduo.com'],
  platformName: () => '拼多多',
  picFn: pddPic,
  picHost: PDD_IMG,

  title: ['[class*="goods-name"]', '[class*="goodsName"]', '[class*="title"] h1', '[class*="detail-title"]'],
  /* 批发站店铺名在 a.goods-link / .store-name 里 */
  shopName: ['a.goods-link', '.store-name', '.mallLeft a', '.brief a', '[class*="mall-name"]', '[class*="shop-name"]', '[class*="mallName"]'],
  price: ['[class*="price"] [class*="num"]', '[class*="priceText"]', '[class*="group-price"]', '[class*="price"]'],
  sales: ['[class*="sales"]', '[class*="sold"]'],
  category: ['[class*="breadcrumb"]', '[class*="crumbs"]'],

  /* 批发站（pifa）实测结构：主图是 <img class="goods-img">，详情图在 .detailContent 里
     的 <img class="goodsIntroImg">；H5 站结构不同，两套选择器都留着。 */
  thumbs: [
    'img.goods-img',
    '[class*="goods-gallery"] img', '[class*="gallery"] img', '[class*="swiper"] img',
    '[class*="banner"] img', '[class*="Car_slide"] img'
  ],
  skuImgs: ['[class*="sku"] img', '[class*="spec"] img'],
  descBoxes: [
    '.detailContent', 'img.goodsIntroImg', '.DCImg',
    '[class*="goods-detail"]', '[class*="detail-content"]', '[class*="desc"] img'
  ],

  idFromUrl() {
    const u = new URL(location.href);
    return u.searchParams.get('goods_id') || u.searchParams.get('goodsId')
      /* 批发站是 /goods/detail/?gid=123 */
      || u.searchParams.get('gid') || u.searchParams.get('goodsID')
      || (location.pathname.match(/\/(\d{6,})/) || [, ''])[1]
      || (location.href.match(/[?&]gid=(\d+)/) || [, ''])[1]
      || '';
  },

  pageItem: (o) => Array.isArray(o.images) && o.images.length > 1 && (o.goodsId || o.goods_id)
});

/* 接口结果缓存：extract 先返回 DOM，接口回来了再触发面板刷新，
   避免面板卡在「正在解析当前页面…」等网络。 */
const cache = { images: null, desc: null, skus: null, fields: null };
let apiTask = null;
let apiGoodsId = '';

function kickApi(goodsId) {
  if (apiTask && apiGoodsId === goodsId) return apiTask;
  apiGoodsId = goodsId;
  const isPifa = /^pifa\./.test(location.hostname);
  apiTask = (async () => {
    let pack = null;
    let src = '';
    try {
      if (isPifa) {
        const p = await pifaDetail(goodsId);
        if (p) { pack = p; src = 'pifa-api'; }
      } else {
        pack = await h5Detail(goodsId);
        if (pack) src = 'h5-api';
      }
    } catch (e) { return false; }
    if (!pack) return false;

    const detail = pack.detail || pack;
    const imgs = imagesFromAny(detail);
    if (!imgs.length) return false;

    const gallery = findObj(detail, (o) => Array.isArray(o.gallery) && o.gallery.length)
      || findObj(detail, (o) => Array.isArray(o.topGallery) && o.topGallery.length)
      || findObj(detail, (o) => Array.isArray(o.goodsGallery) && o.goodsGallery.length);

    if (gallery) {
      const g = gallery.gallery || gallery.topGallery || gallery.goodsGallery;
      const main = uniq(g.map((x) => pddPic(typeof x === 'string' ? x : (x.url || x.imgUrl || ''))).filter(Boolean));
      if (main.length) {
        cache.images = main;
        const rest = imgs.filter((u) => !main.includes(u));
        if (rest.length) cache.desc = rest;
      } else {
        cache.images = imgs;
      }
    } else {
      cache.images = imgs.slice(0, 20);
      if (imgs.length > 20) cache.desc = imgs.slice(20);
    }

    const g = findObj(detail, (o) => (o.goodsName || o.goods_name) && (o.goodsId || o.goods_id)) || {};
    const mall = findObj(detail, (o) => o.mallName || o.mall_name || o.shopName) || {};
    const pv = findObj(detail, (o) => o.minGroupPrice || o.minOnSaleGroupPrice || o.price);
    cache.fields = {
      title: g.goodsName || g.goods_name || '',
      shopName: mall.mallName || mall.mall_name || mall.shopName || '',
      price: pv && typeof (pv.minGroupPrice || pv.minOnSaleGroupPrice || pv.price) === 'number'
        ? String((pv.minGroupPrice || pv.minOnSaleGroupPrice || pv.price) / 100) : ''
    };

    const prop = pack.prop && (pack.prop.result || pack.prop);
    const skus = [];
    const walkSku = (v, d = 0) => {
      if (!v || d > 6) return;
      if (Array.isArray(v)) { v.forEach((x) => walkSku(x, d + 1)); return; }
      if (typeof v === 'object') {
        const u = v.imageUrl || v.imgUrl || v.thumbUrl || v.image || '';
        const n = v.specName || v.name || v.value || '';
        if (typeof u === 'string' && PDD_IMG.test(u) && n) skus.push({ name: String(n).slice(0, 40), url: pddPic(u) });
        Object.values(v).forEach((x) => walkSku(x, d + 1));
      }
    };
    walkSku(prop);
    if (skus.length) cache.skus = skus.slice(0, 60);

    try { window.dispatchEvent(new CustomEvent('dts-desc-ready')); } catch (e) {}
    return true;
  })();
  return apiTask;
}

const origExtract = base.extract.bind(base);

base.extract = async function () {
  const r = await origExtract();

  /* 页面上的销量文案是「已售83.3万+件」「已售 1万+」，去掉前后缀只留数字，
     否则面板会显示成「已售 已售83.3万+件件」 */
  if (r.sales) {
    r.sales = String(r.sales).replace(/^已售\s*/, '').replace(/\s*(件|人|笔|单)?\s*$/, '').trim();
  }

  const goodsId = r.itemId || base.idFromUrl();
  if (!goodsId) { r.extra = r.extra || {}; return r; }

  /* H5 站：优先用内嵌数据（DOM 的 class 全是哈希，选择器靠不住） */
  if (!/^pifa\./.test(location.hostname)) {
    const em = (h5Cache.id === goodsId && h5Cache.data) || null;
    if (em) {
      if (em.title) r.title = em.title;
      if (em.itemId) r.itemId = em.itemId;
      if (em.price && !r.price) r.price = em.price;
      if (em.descImages.length) r.descImages = em.descImages;
      if (em.videos.length) {
        /* 内嵌和 DOM 会给同一个视频的不同地址（带不带参数），按去参后去重 */
        const key = (u) => String(u).split('?')[0];
        const m = new Map();
        [...r.videos, ...em.videos].forEach((u) => { if (u && !m.has(key(u))) m.set(key(u), u); });
        r.videos = [...m.values()];
      }
      if (em.images.length) r.images = uniq([...em.images, ...r.images]);
      r.extra = Object.assign({}, r.extra || {}, { dataFrom: 'h5-embed' });
      if (em.skuCount) r.extra.skuCount = em.skuCount;
      if (em.skuDetails && em.skuDetails.length) r.extra.skuDetails = em.skuDetails;
    } else {
      kickH5(goodsId); /* 后台等 rawData，拿到后会触发刷新 */
    }

    /* 主图补全：内嵌只有 1 张，其余靠 DOM 里的大图（排除详情图重复）。
       H5 的图是懒加载，src 可能还是占位图，要读 data-src 之类。

       实测上限就是 1~2 张：轮播只渲染当前帧，其余 7 张在加密接口
       （/proxy/api/<随机串> + 加密 body）里，纯前端拿不到。
       别指望这段能把主图补到 8 张——它只能兜住「SSR 那张 + 当前帧」。 */
    if (r.images.length < 3) {
      const seen = new Set([...r.images, ...r.descImages]);
      const extra = [];
      document.querySelectorAll('img').forEach((img) => {
        const w = img.getBoundingClientRect().width;
        if (w < 120) return;
        const cand = img.getAttribute('data-src') || img.getAttribute('data-original')
          || img.getAttribute('data-lazy-src') || img.currentSrc || img.src || '';
        const src = pddPic(cand);
        if (!src || seen.has(src) || !PDD_IMG.test(src)) return;
        seen.add(src);
        extra.push(src);
      });
      if (extra.length) r.images = uniq([...r.images, ...extra.slice(0, 12)]);
    }
    return r;
  }

  kickApi(goodsId);

  if (cache.images && cache.images.length > r.images.length) r.images = cache.images;
  if (cache.desc && cache.desc.length > r.descImages.length) r.descImages = cache.desc;
  if (cache.skus && cache.skus.length > r.skus.length) r.skus = cache.skus;
  if (cache.fields) {
    if (!r.title && cache.fields.title) r.title = cache.fields.title;
    if (!r.shopName && cache.fields.shopName) r.shopName = cache.fields.shopName;
    if (!r.price && cache.fields.price) r.price = cache.fields.price;
  }
  return r;
};

/** 面板点「下载详情图」时会先等这个；平时靠 dts-desc-ready 事件自动刷新 */
base.waitDesc = async () => {
  const id = base.idFromUrl();
  if (!id) return;
  if (/^pifa\./.test(location.hostname)) await kickApi(id);
  else await kickH5(id);
};

/** 主动补刷完整 SKU（如发品素材包 / SKU 明细打开前） */
base.refreshSkus = async () => {
  const id = base.idFromUrl();
  if (!id) return;
  if (/^pifa\./.test(location.hostname)) {
    await kickApi(id);
    return;
  }
  if (h5Cache.id !== id) Object.assign(h5Cache, { id, data: null, task: null });
  const d = await h5Embedded(id);
  if (d) saveH5(d);
};

export default base;
