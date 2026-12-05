/**
 * adapters/model.js —— 店透视统一商品数据模型（1:1 搬过来）
 *
 * 反编译来源：other_platform_detail.deob.js
 *   _0x15773d  校验 + min_price/max_price
 *   _0x2600c0  SKU 归一（skuId / price / stock / imageUrl / specs）
 *   _0x280001  attributes 归一（同名合并、品牌补进属性）
 *   _0x4131    categoryNamePath 推导
 *   _0x58dd34  categoryId 推导
 *   _0x15c75d  递归去掉 undefined
 *
 * 店透视输出：
 *   { productId, productUrl, title, originPlatform, sellerName, categoryId,
 *     categoryNamePath, attributes:[{name,values}], skus:[{skuId,price,stock,imageUrl,specs}],
 *     mainImages, detailImages, min_price:{currency,price}, max_price:{currency,price}, sale_region }
 */

/** 递归去 undefined（_0x15c75d） */
export function stripUndefined(obj) {
  if (Array.isArray(obj)) return obj.map(stripUndefined);
  if (obj && typeof obj === 'object') {
    return Object.keys(obj).reduce((out, k) => {
      if (obj[k] !== undefined) out[k] = stripUndefined(obj[k]);
      return out;
    }, {});
  }
  return obj;
}

/** 数字归一，支持 "¥12.30" / "1,234.5" / 数字 */
export function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (v == null) return NaN;
  const s = String(v).replace(/[^\d.\-]/g, '');
  if (!s || s === '-') return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** attributes 归一（_0x280001）：同名属性合并 values、品牌补进属性 */
export function normalizeAttributes(rawAttrs = [], brandName = '') {
  const out = [];
  const map = new Map();
  for (const a of rawAttrs) {
    if (!a || !String(a.name || '').trim()) continue;
    const name = String(a.name).trim();
    const raw = Array.isArray(a.values) ? a.values : [a.values || a.value || ''];
    const values = [...new Set(raw.map((x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim()).filter(Boolean))];
    if (!values.length) continue;
    if (map.has(name)) {
      const hit = map.get(name);
      hit.values = [...new Set([...hit.values, ...values])];
    } else {
      const hit = { name, values };
      map.set(name, hit);
      out.push(hit);
    }
  }
  if (brandName && !out.some((x) => x.name === '品牌')) {
    out.push({ name: '品牌', values: [String(brandName)] });
  }
  return out;
}

/** categoryNamePath 推导（_0x4131）：显式值 → 「类型」属性 → categories 拼接 */
export function categoryPath(raw) {
  if (raw.categoryNamePath) return String(raw.categoryNamePath);
  const type = (raw.attributes || []).find((a) => a && String(a.name || '').trim() === '类型');
  const first = type && Array.isArray(type.values) ? type.values[0] : null;
  if (first) return String(first);
  return (raw.categories || [])
    .map((c) => c && c.category_name)
    .filter(Boolean)
    .join('>');
}

/** categoryId 推导（_0x58dd34） */
export function categoryId(raw) {
  const leaf = raw.leaf_category_id || raw.leafCategoryId;
  if (leaf != null && String(leaf).trim()) return String(leaf).trim();
  const ids = raw.category_ids;
  if (Array.isArray(ids) && ids.length) {
    const last = ids[ids.length - 1];
    if (last != null && String(last).trim()) return String(last).trim();
  }
  const cats = raw.categories || [];
  const last = cats[cats.length - 1];
  return last && last.category_id ? String(last.category_id) : undefined;
}

/** SKU 归一（_0x2600c0）：price 兼容 price_str / price / min_price */
export function normalizeSku(sku, product, picFn = (x) => x) {
  const priceRaw = sku && sku.price;
  let price = NaN;
  if (priceRaw && typeof priceRaw === 'object') {
    price = toNumber(priceRaw.price_str);
    if (!Number.isFinite(price)) price = toNumber(priceRaw.price);
  }
  if (!Number.isFinite(price)) price = toNumber(priceRaw);
  if (!Number.isFinite(price)) price = toNumber(product && product.min_price);

  const specs = [];
  const pairs = (sku && (sku.property_pairs || sku.propertyPairs)) || [];
  for (const p of pairs) {
    if (!p || !p.property_name) continue;
    const name = String(p.property_name).trim();
    const rawVal = Array.isArray(p.property_values) ? p.property_values : [p.property_value || p.value || ''];
    const values = rawVal.map((x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (values.length) specs.push({ name, values });
  }

  return stripUndefined({
    skuId: sku && sku.id ? String(sku.id) : undefined,
    price,
    stock: sku && sku.stock === undefined ? undefined : Math.max(0, Number(sku.stock) || 0),
    imageUrl: sku && sku.image ? picFn(sku.image) || undefined : undefined,
    specs
  });
}

/**
 * 校验 + 价格区间（_0x15773d）
 * 店透视在这里会抛错（标题/主图/规格/价格缺失）；我们返回 issues 让调用方决定。
 */
export function finalizeProduct(raw, platformLabel, currency = 'CNY', picFn = (x) => x) {
  const issues = [];
  if (!raw.name) issues.push(platformLabel + '商品标题缺失');
  if (!raw.mainImages || !raw.mainImages.length) issues.push(platformLabel + '商品主图缺失');
  if (!raw.skuInfo || !raw.skuInfo.length) issues.push(platformLabel + '商品规格缺失');

  const prices = (raw.skuInfo || []).map((s) => normalizeSku(s, raw, picFn).price);
  const finite = prices.filter((p) => Number.isFinite(p));
  if (finite.length !== prices.length && prices.length) issues.push('未找到' + platformLabel + '商品价格');

  const attrs = normalizeAttributes(raw.attributes || [], raw.brand && raw.brand.brand_name);
  const skus = (raw.skuInfo || []).map((s) => normalizeSku(s, raw, picFn));

  return stripUndefined({
    productId: String(raw.product_id || ''),
    productUrl: raw.productUrl || '',
    title: String(raw.name || ''),
    originPlatform: platformLabel || undefined,
    sellerName: raw.sellerName ? String(raw.sellerName) : undefined,
    categoryId: categoryId(raw),
    categoryNamePath: categoryPath(raw),
    attributes: attrs,
    skus,
    mainImages: (raw.mainImages || []).map(picFn).filter(Boolean),
    detailImages: (raw.detailImages || []).map(picFn).filter(Boolean),
    min_price: finite.length ? { currency, price: Math.min(...finite).toFixed(2) } : undefined,
    max_price: finite.length ? { currency, price: Math.max(...finite).toFixed(2) } : undefined,
    sale_region: raw.sale_region || 'CN',
    issues
  });
}

/* ------------------------------------------------------------------ */
/* 17zwd 系接口采集（老模板 #data-show）                                */
/* ------------------------------------------------------------------ */

/** 从DOM取 cookie（页面可见的非 HttpOnly），后台取全量 */
async function getCookie(name, url) {
  try {
    const r = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ action: 'GetCookie', data: { url, name } }, (res) => resolve(res));
    });
    if (r && r.value) return r.value;
  } catch (e) { /* 后台不可用则退回 document.cookie */ }
  const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

/** 后台 GET JSON（带登录态） */
async function apiGet(url, referer) {
  try {
    const r = await new Promise((resolve) => {
      chrome.runtime.sendMessage({
        action: 'FetchRequest',
        data: { url, responseType: 'json', timeout: 20000, referer, credentials: 'include' }
      }, (res) => resolve(res));
    });
    if (r && r.success) return r.data;
  } catch (e) { /* 落到 null */ }
  return null;
}

/**
 * 老模板采集：#data-show → /default/product/show_info + get_description
 * 新版 React 页面没有 #data-show，返回 null 让调用方走 DOM 兜底。
 */
export async function collectLegacy17(url, label = '17货源') {
  const box = document.querySelector('#data-show');
  if (!box) return null;

  const pathMatch = location.pathname.match(/\/p\/([^/]+)\.html/);
  const pid = box.getAttribute('data-product_id') || (pathMatch && pathMatch[1]);
  if (!pid) return null;
  if (pathMatch && box.getAttribute('data-product_id') !== pathMatch[1]) return null;

  const origin = location.origin;
  const [uid, uh] = await Promise.all([
    getCookie('user_user_id', origin),
    getCookie('user_hash', origin)
  ]);
  const qs = new URLSearchParams({
    uid, uh, pid,
    ph: box.getAttribute('data-hash') || ''
  });

  const [detail, desc] = await Promise.all([
    apiGet(origin + '/default/product/show_info?' + qs, url),
    apiGet(origin + '/default/product/get_description?' + qs, url)
  ]);
  if (!detail || Number(detail.code) !== 0 || !detail.data) return null;

  const d = detail.data;
  const info = d.product || d;
  const descHtml = (desc && desc.data) || '';
  const descImages = [];
  if (descHtml) {
    const re = /<img[^>]+(?:src|data-src|data-original)\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = re.exec(descHtml))) descImages.push(m[1]);
  }

  return finalizeProduct({
    product_id: pid,
    name: info.title || info.name || info.itemDisplayName,
    mainImages: info.mainImages || info.images || [info.pic || info.image],
    detailImages: descImages,
    skuInfo: info.skuInfo || info.skus || [],
    attributes: info.attributes || [],
    brand: info.brand,
    sellerName: info.sellerName || info.shopName,
    categoryNamePath: info.categoryNamePath,
    productUrl: url
  }, label, 'CNY', (x) => (String(x || '').startsWith('//') ? 'https:' + x : String(x || '')));
}
