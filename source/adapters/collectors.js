/**
 * adapters/collectors.js —— 4 个国内平台的接口采集器（照反编译 1:1 实现）
 *
 * 来源：other_platform_detail.deob.js 里的 collectProduct 工厂调用。
 *   - 59ds      : POST api.59ds.com/api/ware/info/  + Admin-Token
 *   - zhaojiafang: GET api.zhaojiafang.com/v1/goods/goodsdetailnew/<id> + 签名
 *   - suning    : 页面内嵌 config + JSONP 价格接口
 *   - dangdang  : 页面内嵌 prodSpuInfo + JSONP product-info/detail
 *
 * 统一输出 finalizeProduct() 的店透视模型。
 */
import { finalizeProduct } from './model.js';

/* ------------------------------------------------------------------ */
/* 后台请求封装                                                         */
/* ------------------------------------------------------------------ */

/** 后台请求统一入口：GET / POST / text，带登录态 */
function bg(action, data, timeout = 26000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeout);
    try {
      chrome.runtime.sendMessage({ action, data }, (res) => {
        clearTimeout(timer);
        resolve(res || null);
      });
    } catch (e) {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

async function getText(url, referer, headers) {
  const r = await bg('FetchRequest', { url, responseType: 'text', timeout: 20000, referer, headers, credentials: 'include' });
  return r && r.success && typeof r.data === 'string' ? r.data : '';
}

async function getJson(url, referer, headers) {
  const r = await bg('FetchRequest', { url, responseType: 'json', timeout: 20000, referer, headers, credentials: 'include' });
  return r && r.success ? r.data : null;
}

async function postJson(url, body, headers, referer) {
  const r = await bg('FetchRequest', {
    url,
    options: {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(headers || {}) },
      body: JSON.stringify(body)
    },
    responseType: 'json',
    timeout: 20000,
    referer,
    credentials: 'include'
  });
  return r && r.success ? r.data : null;
}

/* ------------------------------------------------------------------ */
/* MD5（找家纺签名用；无依赖纯 JS 实现）                                 */
/* ------------------------------------------------------------------ */

export function md5(str) {
  const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
  const bytes = new TextEncoder().encode(str);
  const len = bytes.length;
  const withPad = new Uint8Array(((len + 8) >> 6) * 64 + 64);
  withPad.set(bytes);
  withPad[len] = 0x80;
  const bitLen = len * 8;
  const dv = new DataView(withPad.buffer);
  dv.setUint32(withPad.length - 8, bitLen >>> 0, true);
  dv.setUint32(withPad.length - 4, Math.floor(bitLen / 0x100000000), true);

  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

  for (let off = 0; off < withPad.length; off += 64) {
    const M = new Uint32Array(16);
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D; D = C; C = B;
      B = (B + rotl(F, S[(i >> 4) * 4 + (i % 4)])) >>> 0;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  const hex = (x) => [x & 255, (x >>> 8) & 255, (x >>> 16) & 255, (x >>> 24) & 255]
    .map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}

/* ------------------------------------------------------------------ */
/* 工具                                                                 */
/* ------------------------------------------------------------------ */

const normPic = (x) => {
  const t = String(x || '').trim();
  if (!t) return '';
  const s = t.startsWith('//') ? 'https:' + t : t;
  return s.replace(/_\d+x\d+(?:q\d+)?\.(jpg|jpeg|png|webp)$/i, '.$1');
};

/** 从任意层级取图片数组 */
function pics(...cands) {
  const out = [];
  for (const c of cands) {
    if (Array.isArray(c)) c.forEach((x) => { const n = normPic(x); if (n) out.push(n); });
    else if (c) { const n = normPic(c); if (n) out.push(n); }
  }
  return [...new Set(out)];
}

/** 价格从多个候选里取第一个有限的 */
function priceOf(...cands) {
  for (const c of cands) {
    if (c == null) continue;
    if (typeof c === 'object') {
      const n = Number(String(c.price_str ?? c.price ?? '').replace(/[^\d.]/g, ''));
      if (Number.isFinite(n)) return n;
    } else {
      const n = Number(String(c).replace(/[^\d.]/g, ''));
      if (Number.isFinite(n)) return n;
    }
  }
  return NaN;
}

/** 颜色 × 尺码笛卡尔组合（59ds 反编译里的核心） */
function cartesian(colors, sizes) {
  const out = [];
  for (const c of colors) for (const s of sizes) out.push({ color: c, size: s });
  return out;
}

/* ------------------------------------------------------------------ */
/* 59ds                                                                 */
/* ------------------------------------------------------------------ */

/** Admin-Token：页面 cookie 优先，后台取 HttpOnly 兜底 */
async function adminToken() {
  const m = document.cookie.match(/(?:^|;\s*)Admin-Token=([^;]*)/);
  if (m) { try { return decodeURIComponent(m[1]).trim(); } catch (e) { return m[1].trim(); } }
  const r = await bg('GetCookie', { url: 'https://59ds.com/', name: 'Admin-Token' });
  return r && r.value ? r.value : '';
}

/** 解析颜色/尺码（反编译 _0x25c471：字符串 / 对象 / 数组都兼容） */
function parseVariants(raw) {
  if (raw == null) return [];
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return []; } }
  if (!Array.isArray(v)) {
    if (v && typeof v === 'object') {
      return Object.entries(v).map(([id, x]) => ({ id, name: String((x && (x.name || x.value)) || id).trim() }));
    }
    return [];
  }
  return v.map((x) => ({
    id: x && x.id,
    name: String((x && (x.color || x.name || x.value)) || '').trim(),
    image: normPic(x && (x.imageUrl || x.image || x.imgUrl || x.url))
  })).filter((x) => x.name);
}

export async function collect59ds(url) {
  const id = new URL(url).searchParams.get('goodsId');
  if (!id) return null;
  const token = await adminToken();
  if (!token) return null;

  const data = await postJson(
    'https://api.59ds.com/api/ware/info/',
    { id: Number(id), sort: 'up' },
    { Authorization: token },
    url
  );
  if (!data || Number(data.code) !== 200 || !data.data) return null;

  const raw = data.data;
  const w = raw.ware || raw.wareInfo || raw.product || raw;
  const colors = parseVariants(w.colors || raw.colors);
  const sizes = parseVariants(w.sizes || raw.sizes);
  const colorImg = new Map(colors.filter((c) => c.image).map((c) => [c.name, c.image]));

  /* 反编译：有 skus 用它，没有就颜色 × 尺码展开 */
  let skuInfo = parseVariants(w.skus || raw.skus);
  if (!skuInfo.length) {
    skuInfo = cartesian(colors, sizes).map((x) => ({
      id: `${x.color.name}-${x.size.name}`,
      name: `${x.color.name};${x.size.name}`,
      price: { price_str: String(priceOf(w.price, w.minPrice, raw.price) || '') },
      image: colorImg.get(x.color.name) || '',
      property_pairs: [
        { property_name: '颜色', property_values: [x.color.name] },
        { property_name: '尺码', property_values: [x.size.name] }
      ]
    }));
  } else {
    skuInfo = skuInfo.map((s, i) => ({
      id: s.id || String(i),
      name: s.name || '',
      price: { price_str: String(priceOf(s.price, w.price, raw.price) || '') },
      image: normPic(s.image || colorImg.get(s.name) || ''),
      property_pairs: s.property_pairs || s.propertyPairs || []
    }));
  }

  return finalizeProduct({
    product_id: id,
    name: w.name || w.title || w.goodsName,
    mainImages: pics(w.mainImages, w.mainImage, w.imgUrl, w.imageUrl, w.image, raw.mainImages),
    detailImages: pics(w.detailImage, w.detailImages, w.detail_image, raw.detailImage),
    skuInfo,
    attributes: w.attributes || [],
    sellerName: w.sellerName || w.shopName,
    productUrl: url
  }, '59货源', 'CNY', normPic);
}

/* ------------------------------------------------------------------ */
/* 找家纺                                                               */
/* ------------------------------------------------------------------ */

/** 反编译原文：固定盐 + 按键排序拼接 */
function zjfParams(token) {
  const p = {
    AppVersion: '3.56',
    Format: 'json',
    SystemName: 'H5',
    key: token || '',
    storeid: '1',
    timestamp: Date.now(),
    nosign: 'nodejs.sign.no'
  };
  p.Sign = md5(Object.keys(p).sort().map((k) => p[k]).join('') + 'H5SIGNKEYZJFk3029ydhsuwei192bmch');
  return new URLSearchParams(p).toString();
}

export async function collectZhaojiafang(url) {
  const id = new URL(url).pathname.split('/').pop();
  if (!/^\d+$/.test(id)) return null;

  const tokenRes = await bg('GetCookie', { url: 'https://www.zhaojiafang.com/', name: 'zjf_token' });
  const token = tokenRes && tokenRes.value ? tokenRes.value : '';
  const api = 'https://api.zhaojiafang.com/v1/goods/goodsdetailnew/' + id + '?' + zjfParams(token);

  const raw = await getJson(api, url);
  if (!raw) return null;
  const g = raw.goods_body || raw.mobile_body || raw.data || raw;
  if (String(g.goods_id || g.goodsId || '') !== id) return null;

  const specUrl = 'https://api-pl-mobile.zhaojiafang.com/api/goods_detail/get_spec?' + new URLSearchParams({
    goods_id: id, SystemName: 'pc', storeid: '1', token
  });
  const spec = await getJson(specUrl, url, token ? { Authorization: token } : undefined);

  const skuRaw = (spec && (spec.data || spec)) || [];
  const skuInfo = (Array.isArray(skuRaw) ? skuRaw : (skuRaw.specs || skuRaw.list || [])).map((s, i) => ({
    id: s.id || s.spec_id || String(i),
    name: s.name || s.spec_name || '',
    price: { price_str: String(priceOf(s.price, g.price) || '') },
    image: normPic(s.image || s.img),
    property_pairs: s.property_pairs || []
  }));

  return finalizeProduct({
    product_id: id,
    name: g.goods_name || g.name || g.title,
    mainImages: pics(g.goods_img || g.mainImages || g.images || g.gallery),
    detailImages: pics(g.detail_images || g.detailImages || g.goods_detail),
    skuInfo,
    attributes: g.attributes || [],
    sellerName: g.shop_name || g.sellerName,
    productUrl: url
  }, '找家纺', 'CNY', normPic);
}

/* ------------------------------------------------------------------ */
/* 苏宁易购                                                             */
/* ------------------------------------------------------------------ */

/** 从页面 HTML 里抠出内嵌 config（反编译 _0x2c9ad9 的等价实现） */
function suningConfig(html, url) {
  const m = html.match(/(?:var\s+)?config\s*=\s*(\{[\s\S]{20,8000}?\});/);
  if (!m) return null;
  try {
    const cfg = JSON.parse(m[1]);
    return cfg && cfg.partNumber ? cfg : null;
  } catch (e) { return null; }
}

export async function collectSuning(url) {
  const html = await getText(url, url);
  if (!html) return null;
  const cfg = suningConfig(html, url);
  if (!cfg || !cfg.vendorCode) return null;

  /* 地区 ID：反编译用 window.sn.lesCityId，默认 025 / 0250101 */
  const sn = (typeof window !== 'undefined' && window.sn) || {};
  const city = /^\d+$/.test(String(sn.lesCityId || '')) ? String(sn.lesCityId) : '025';
  const street = /^\d+$/.test(String(sn.lesStreetId || ''))
    ? String(sn.lesStreetId) : city + '0101';

  const priceUrl = 'https://icps.suning.com/icps-web/getAllPriceFourPage/' +
    cfg.partNumber + '_' + cfg.vendorCode + '_' + city + '_' + street + '_1_pc_showSaleStatus.vhtm?callback=showSaleStatus';
  const txt = await getText(priceUrl, url);
  if (!txt) return null;
  const m = txt.match(/showSaleStatus\s*\(\s*(\{[\s\S]*\})\s*\)/);
  if (!m) return null;
  let sale;
  try { sale = JSON.parse(m[1]); } catch (e) { return null; }
  if (!Array.isArray(sale.saleInfo)) return null;

  const priceMap = new Map(sale.saleInfo.map((s) => [String(s.partNumber), s]));
  const skuInfo = (cfg.skus || [{ id: cfg.partNumber, name: '默认', pairs: [] }]).map((s) => {
    const p = priceMap.get(String(s.id));
    const price = priceOf(p && p.promotionPrice, p && p.netPrice);
    if (!Number.isFinite(price)) return null;
    return {
      id: String(s.id),
      name: s.name,
      price: { currency: 'CNY', price_str: price.toFixed(2) },
      image: normPic(s.image || (cfg.mainImages || [])[0]),
      property_pairs: s.pairs || [],
      stock: p && p.invStatus && p.invStatus !== '1' ? 0 : undefined
    };
  }).filter(Boolean);
  if (!skuInfo.length) return null;

  return finalizeProduct({
    product_id: cfg.partNumber,
    name: cfg.itemDisplayName || cfg.name || cfg.productName,
    mainImages: pics(cfg.mainImages, cfg.pic),
    detailImages: pics(cfg.detailImages),
    skuInfo,
    attributes: cfg.attributes || [],
    categoryNamePath: [cfg.categoryName1, cfg.categoryName2, cfg.categoryName3].filter(Boolean).join('>'),
    sellerName: cfg.shopName || cfg.vendorName,
    productUrl: url
  }, '苏宁易购', 'CNY', normPic);
}

/* ------------------------------------------------------------------ */
/* 当当网                                                               */
/* ------------------------------------------------------------------ */

/** 反编译：product.dangdang.com/index.php?r=callback/<name>&<params> */
async function dangdangApi(name, params, referer) {
  const qs = new URLSearchParams({ r: 'callback/' + name, ...params });
  const txt = await getText('https://product.dangdang.com/index.php?' + qs, referer, { 'X-Requested-With': 'XMLHttpRequest' });
  if (!txt) return null;
  if (name === 'detail' && /^\s*</.test(txt) && /class="descrip"/.test(txt)) return { html: txt };
  try {
    const j = JSON.parse(txt);
    if (j.errMsg || !j.data) return null;
    return j.data;
  } catch (e) { return null; }
}

export async function collectDangdang(url) {
  /* 页面内嵌 prodSpuInfo / prodSkuInfo；新版是 script 里的 JSON */
  let html = '';
  if (typeof window !== 'undefined' && /dangdang\.com/.test(location.hostname)) {
    html = document.documentElement.innerHTML;
  } else {
    html = await getText(url, url);
  }
  const spuM = html.match(/prodSpuInfo\s*=\s*(\{[\s\S]*?\});/);
  if (!spuM) return null;
  let spu;
  try { spu = JSON.parse(spuM[1]); } catch (e) { return null; }
  const id = new URL(url).pathname.match(/\/(\d+)\.html$/);
  if (!id || ![String(spu.productId), String(spu.mainProductId)].includes(id[1])) return null;

  const [info, detail] = await Promise.all([
    dangdangApi('product-info', {
      productId: Number(spu.isCatalog) === 1 && spu.mainProductId !== '0' ? spu.mainProductId : spu.productId,
      isCatalog: spu.isCatalog, shopId: spu.shopId, productType: spu.productType
    }, url),
    dangdangApi('detail', {
      productId: spu.productId, templateType: spu.template,
      describeMap: spu.describeMap || '', shopId: spu.shopId, categoryPath: spu.categoryPath || ''
    }, url)
  ]);
  if (!info) return null;

  const p = info.product || info;
  const skuRaw = Array.isArray(info.skus) ? info.skus : (spu.skus || []);
  const skuInfo = skuRaw.map((s, i) => ({
    id: String(s.id || s.skuId || i),
    name: s.name || '',
    price: { currency: 'CNY', price_str: String(priceOf(s.price, p.price) || '') },
    image: normPic(s.image || p.mainImages),
    property_pairs: s.property_pairs || s.propertyPairs || []
  }));

  return finalizeProduct({
    product_id: id[1],
    name: spu.productName || p.name || p.title,
    mainImages: pics(p.mainImages, p.mainImage, spu.mainImages),
    detailImages: pics(p.detailImages, detail && detail.html
      ? (detail.html.match(/<img[^>]+src=["']([^"']+)/gi) || []).map((x) => (x.match(/src=["']([^"']+)/i) || [])[1]) : []),
    skuInfo,
    attributes: p.attributes || [],
    categoryNamePath: spu.categoryPath,
    sellerName: spu.shopName || p.shopName,
    productUrl: url
  }, '当当网', 'CNY', normPic);
}

/* ------------------------------------------------------------------ */
/* 统一入口                                                             */
/* ------------------------------------------------------------------ */

const MAP = [
  { key: 'ds59', host: /59ds\.com/i, fn: collect59ds },
  { key: 'zhaojiafang', host: /zhaojiafang\.com/i, fn: collectZhaojiafang },
  { key: 'suning', host: /suning\.com/i, fn: collectSuning },
  { key: 'dangdang', host: /dangdang\.com/i, fn: collectDangdang }
];

/** 按 host 选采集器；没有对应采集器返回 null */
export async function collectByApi(url) {
  const hit = MAP.find((x) => x.host.test(url));
  if (!hit) return null;
  try { return await hit.fn(url); } catch (e) { return null; }
}
