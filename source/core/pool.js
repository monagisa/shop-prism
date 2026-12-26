/**
 * core/pool.js —— 跨平台选品池、重点店铺关注与浏览历史变化监控
 *
 * 数据存在 chrome.storage.local（跨域名共享：淘宝 / 京东 / 1688 / 拼多多 / 亚马逊 / Popup / 选品池页面互通）。
 * 无外网传输，纯本地持久化。
 */
import { callBackground } from './util.js';

const KEY_ITEMS = 'sp_pool_items';
const KEY_SHOPS = 'sp_pool_shops';
const KEY_HISTORY = 'sp_pool_history';

const MAX_ITEMS = 500;
const MAX_SHOPS = 200;
const MAX_HISTORY = 250;
const MAX_SNAPSHOTS = 30;
const SNAPSHOT_MIN_GAP_MS = 10 * 60 * 1000; // 同商品 10 分钟内无数值变化则合并快照

/* ---------------- 存储抽象（兼容扩展页 / 内容脚本 / Node 测试） ---------------- */
const memStore = new Map();

async function getStore(key, fallback) {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const o = await chrome.storage.local.get(key);
      return o && o[key] !== undefined ? o[key] : fallback;
    }
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      const r = await callBackground('GetLocalData', { key }, 6000);
      return r && r.success && r.data !== undefined ? r.data : fallback;
    }
  } catch (e) { /* 降级到内存 */ }
  return memStore.has(key) ? memStore.get(key) : fallback;
}

async function setStore(key, value) {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      await chrome.storage.local.set({ [key]: value });
      return true;
    }
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      const r = await callBackground('SetLocalData', { key, value }, 6000);
      return !!(r && r.success);
    }
  } catch (e) { /* 降级 */ }
  memStore.set(key, value);
  return true;
}

/* ---------------- 数值解析与快照对比 ---------------- */
export function parseMetricNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = String(v == null ? '' : v).replace(/[,，\s¥￥$€£]/g, '');
  if (!s) return NaN;
  const m = s.match(/([\d.]+)\s*(万|w|W|千|k|K)?/);
  if (!m) return NaN;
  let n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return NaN;
  const u = m[2] || '';
  if (u === '万' || u === 'w' || u === 'W') n *= 10000;
  else if (u === '千' || u === 'k' || u === 'K') n *= 1000;
  return n;
}

/**
 * 对比两次商品快照（价格 / 销量 / 评价数）
 * @param {{ts:number, price?:string, sales?:string, rateCount?:string}} prev
 * @param {{ts:number, price?:string, sales?:string, rateCount?:string}} curr
 */
export function diffSnapshots(prev, curr) {
  if (!prev || !curr) return null;
  const p1 = parseMetricNum(prev.price);
  const p2 = parseMetricNum(curr.price);
  const s1 = parseMetricNum(prev.sales);
  const s2 = parseMetricNum(curr.sales);
  const r1 = parseMetricNum(prev.rateCount);
  const r2 = parseMetricNum(curr.rateCount);

  const priceDiff = Number.isFinite(p1) && Number.isFinite(p2) ? Number((p2 - p1).toFixed(2)) : 0;
  const salesDiff = Number.isFinite(s1) && Number.isFinite(s2) ? Math.round(s2 - s1) : 0;
  const rateDiff = Number.isFinite(r1) && Number.isFinite(r2) ? Math.round(r2 - r1) : 0;

  const summary = [];
  if (Math.abs(priceDiff) >= 0.01) {
    summary.push(`价格 ${priceDiff > 0 ? '+' : '-'}¥${Math.abs(priceDiff).toFixed(priceDiff % 1 ? 2 : 0)}`);
  }
  if (salesDiff !== 0) {
    summary.push(`销量 ${salesDiff > 0 ? '+' : ''}${salesDiff}`);
  }
  if (rateDiff !== 0) {
    summary.push(`评价 ${rateDiff > 0 ? '+' : ''}${rateDiff}`);
  }

  const elapsedMs = Math.max(0, (curr.ts || Date.now()) - (prev.ts || 0));
  return {
    changed: summary.length > 0,
    priceDiff,
    salesDiff,
    rateDiff,
    elapsedHours: Math.round((elapsedMs / 3600000) * 10) / 10,
    prevTs: prev.ts || 0,
    summary
  };
}

export function itemKeyOf(platform, itemId, url) {
  const p = String(platform || 'web').trim().toLowerCase();
  const id = String(itemId || '').trim();
  if (id) return `${p}:${id}`;
  return `${p}:${String(url || '').split('#')[0].slice(0, 120)}`;
}

export function shopKeyOf(platform, shopName, shopUrl, shopId) {
  const p = String(platform || 'web').trim().toLowerCase();
  const nm = String(shopName || '').trim();
  const u = String(shopUrl || '').trim().replace(/\/+$/, '');
  const id = String(shopId || '').trim();
  const ident = nm || u || (id ? `id:${id}` : '');
  return ident ? `${p}:${ident}` : '';
}

/* ---------------- 商品选品池 ---------------- */
export async function listPoolItems() {
  const arr = await getStore(KEY_ITEMS, []);
  return Array.isArray(arr) ? arr : [];
}

export async function isInPool(platform, itemId, url) {
  const key = itemKeyOf(platform, itemId, url);
  const arr = await listPoolItems();
  return arr.some((x) => x.key === key);
}

export async function savePoolItem(raw) {
  const ex = (raw && raw.extra) || {};
  const key = raw.key || itemKeyOf(raw.platform, raw.itemId, raw.url);
  const arr = await listPoolItems();
  const now = Date.now();
  const idx = arr.findIndex((x) => x.key === key);
  const existing = idx >= 0 ? arr[idx] : null;

  const entry = {
    key,
    platform: String(raw.platform || (existing && existing.platform) || ''),
    itemId: String(raw.itemId || (existing && existing.itemId) || ''),
    title: String(raw.title || (existing && existing.title) || ''),
    price: String(raw.price || (existing && existing.price) || ''),
    sales: String(raw.sales || ex.sold || (existing && existing.sales) || ''),
    rateCount: String(raw.rateCount || ex.rateCount || ex.rate || (existing && existing.rateCount) || ''),
    favRate: String(raw.favRate || ex.favRate || ex.goodRate || (existing && existing.favRate) || ''),
    skuCount: Number(raw.skuCount || ex.skuCount || (raw.skus && raw.skus.length) || (existing && existing.skuCount) || 0),
    shopName: String(raw.shopName || (existing && existing.shopName) || ''),
    shopUrl: String(raw.shopUrl || ex.shopUrl || (existing && existing.shopUrl) || ''),
    image: String(raw.image || raw.img || (raw.images && raw.images[0]) || (existing && existing.image) || ''),
    url: String(raw.url || (existing && existing.url) || ''),
    tags: Array.isArray(raw.tags) ? raw.tags : (existing && existing.tags) || [],
    note: raw.note !== undefined ? String(raw.note) : ((existing && existing.note) || ''),
    addedAt: (existing && existing.addedAt) || now,
    updatedAt: now
  };

  if (idx >= 0) arr[idx] = entry;
  else arr.unshift(entry);

  await setStore(KEY_ITEMS, arr.slice(0, MAX_ITEMS));
  return { added: idx < 0, entry, total: Math.min(arr.length, MAX_ITEMS) };
}

export async function updatePoolItemMeta(key, patch = {}) {
  const arr = await listPoolItems();
  const hit = arr.find((x) => x.key === key);
  if (!hit) return false;
  if (Array.isArray(patch.tags)) hit.tags = patch.tags;
  if (patch.note !== undefined) hit.note = String(patch.note);
  hit.updatedAt = Date.now();
  await setStore(KEY_ITEMS, arr);
  return true;
}

export async function removePoolItem(key) {
  const arr = (await listPoolItems()).filter((x) => x.key !== key);
  await setStore(KEY_ITEMS, arr);
  return arr.length;
}

/* ---------------- 重点店铺关注 ---------------- */
export async function listWatchShops() {
  const arr = await getStore(KEY_SHOPS, []);
  return Array.isArray(arr) ? arr : [];
}

function matchShopEntry(x, { key, platform, shopName, shopUrl, shopId }) {
  if (!x) return false;
  if (key && x.key === key) return true;
  const p = String(platform || '').trim().toLowerCase();
  const xp = String(x.platform || '').trim().toLowerCase();
  if (p && xp && p !== xp) return false;
  const id = String(shopId || '').trim();
  if (id && x.shopId && String(x.shopId).trim() === id) return true;
  const nm = String(shopName || '').trim();
  if (nm && x.shopName && String(x.shopName).trim() === nm) return true;
  const u = String(shopUrl || '').trim().replace(/\/+$/, '');
  if (u && x.shopUrl && String(x.shopUrl).trim().replace(/\/+$/, '') === u) return true;
  return false;
}

export async function isShopWatched(platform, shopName, shopUrl, shopId) {
  const key = shopKeyOf(platform, shopName, shopUrl, shopId);
  if (!key) return false;
  const arr = await listWatchShops();
  return arr.some((x) => matchShopEntry(x, { key, platform, shopName, shopUrl, shopId }));
}

export async function saveWatchShop(raw) {
  const key = raw.key || shopKeyOf(raw.platform, raw.shopName, raw.shopUrl, raw.shopId);
  if (!key) return { added: false, entry: null, total: (await listWatchShops()).length };
  const arr = await listWatchShops();
  const now = Date.now();
  const idx = arr.findIndex((x) => matchShopEntry(x, { key, platform: raw.platform, shopName: raw.shopName, shopUrl: raw.shopUrl, shopId: raw.shopId }));
  const existing = idx >= 0 ? arr[idx] : null;

  const entry = {
    key: (existing && existing.key) || key,
    platform: String(raw.platform || (existing && existing.platform) || ''),
    shopName: String(raw.shopName || (existing && existing.shopName) || (raw.shopId ? `店铺 ${raw.shopId}` : '未命名店铺')),
    shopId: String(raw.shopId || (existing && existing.shopId) || ''),
    shopUrl: String(raw.shopUrl || (existing && existing.shopUrl) || ''),
    overallScore: String(raw.overallScore || (existing && existing.overallScore) || ''),
    note: raw.note !== undefined ? String(raw.note) : ((existing && existing.note) || ''),
    addedAt: (existing && existing.addedAt) || now,
    updatedAt: now
  };

  if (idx >= 0) arr[idx] = entry;
  else arr.unshift(entry);

  await setStore(KEY_SHOPS, arr.slice(0, MAX_SHOPS));
  return { added: idx < 0, entry, total: Math.min(arr.length, MAX_SHOPS) };
}

export async function removeWatchShop(keyOrInfo) {
  const info = typeof keyOrInfo === 'string'
    ? { key: keyOrInfo }
    : {
      key: (keyOrInfo && keyOrInfo.key) || shopKeyOf(keyOrInfo && keyOrInfo.platform, keyOrInfo && keyOrInfo.shopName, keyOrInfo && keyOrInfo.shopUrl, keyOrInfo && keyOrInfo.shopId),
      platform: keyOrInfo && keyOrInfo.platform,
      shopName: keyOrInfo && keyOrInfo.shopName,
      shopUrl: keyOrInfo && keyOrInfo.shopUrl,
      shopId: keyOrInfo && keyOrInfo.shopId
    };
  const arr = (await listWatchShops()).filter((x) => !matchShopEntry(x, info));
  await setStore(KEY_SHOPS, arr);
  return arr.length;
}

/* ---------------- 浏览历史与数据变化监控 ---------------- */
export async function listHistory() {
  const arr = await getStore(KEY_HISTORY, []);
  return Array.isArray(arr) ? arr : [];
}

export async function recordVisit(raw) {
  if (!raw || (!raw.itemId && !raw.title)) return { entry: null, diff: null };
  const ex = raw.extra || {};
  const key = itemKeyOf(raw.platform, raw.itemId, raw.url);
  const arr = await listHistory();
  const now = Date.now();

  const snap = {
    ts: now,
    price: String(raw.price || ''),
    sales: String(ex.sold || raw.sales || ''),
    rateCount: String(ex.rateCount || ex.rate || ''),
    favRate: String(ex.favRate || ex.goodRate || '')
  };

  const idx = arr.findIndex((x) => x.key === key);
  let entry;
  let diff = null;

  if (idx >= 0) {
    entry = arr[idx];
    const snaps = Array.isArray(entry.snapshots) ? entry.snapshots : [];
    const last = snaps[snaps.length - 1] || null;
    if (last) {
      diff = diffSnapshots(last, snap);
      const sameVals = !diff || !diff.changed;
      if (sameVals && now - (last.ts || 0) < SNAPSHOT_MIN_GAP_MS) {
        last.ts = now;
      } else {
        snaps.push(snap);
      }
    } else {
      snaps.push(snap);
    }
    entry.snapshots = snaps.slice(-MAX_SNAPSHOTS);
    entry.title = raw.title || entry.title;
    entry.image = (raw.images && raw.images[0]) || entry.image;
    entry.shopName = raw.shopName || entry.shopName;
    entry.url = raw.url || entry.url;
    entry.lastVisit = now;
    if (diff && diff.changed) entry.lastDiff = diff;
    arr.splice(idx, 1);
    arr.unshift(entry);
  } else {
    entry = {
      key,
      platform: String(raw.platform || ''),
      itemId: String(raw.itemId || ''),
      title: String(raw.title || ''),
      image: String((raw.images && raw.images[0]) || ''),
      shopName: String(raw.shopName || ''),
      url: String(raw.url || ''),
      lastVisit: now,
      snapshots: [snap],
      lastDiff: null
    };
    arr.unshift(entry);
  }

  await setStore(KEY_HISTORY, arr.slice(0, MAX_HISTORY));
  return { entry, diff: diff && diff.changed ? diff : (entry.lastDiff || null) };
}

export async function clearHistory() {
  await setStore(KEY_HISTORY, []);
}

export async function getPoolCounts() {
  const [items, shops, history] = await Promise.all([
    listPoolItems(),
    listWatchShops(),
    listHistory()
  ]);
  return { items: items.length, shops: shops.length, history: history.length };
}
