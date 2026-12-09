/**
 * core/sycm.js —— 生意参谋本地 AES 解密与衍生指标计算（纯前端 Web Crypto）
 *
 * 能力：
 *   1. decryptSycmHex(hexStr)：AES-128-CBC / PKCS7 本地解密生意参谋加密响应
 *   2. scanSycmCache()：读取当前页 localStorage（__q__ / __vv__）中的参谋缓存数据并自动解密为表格
 *   3. enrichDerivedMetrics(rows)：基于基础指标自动计算 18 项常用衍生指标
 *      （支付转化率、UV价值、客单价、搜索占比、收藏率、加购率、收藏加购率、店均成交等）
 */

const SYCM_KEY_STR = 'w28Cz694s63kBYk4';
const SYCM_IV_STR = '4kYBk36s496zC82w';

const enc = new TextEncoder();
const dec = new TextDecoder();

function hexToBytes(hex) {
  const clean = String(hex || '').replace(/\s+/g, '');
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error('不是有效的十六进制密文');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

let cachedCryptoKey = null;
async function getAesKey() {
  if (cachedCryptoKey) return cachedCryptoKey;
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error('当前环境不支持 Web Crypto');
  }
  cachedCryptoKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(SYCM_KEY_STR),
    { name: 'AES-CBC' },
    false,
    ['decrypt']
  );
  return cachedCryptoKey;
}

/** 解密生意参谋 hex 编码的 AES-128-CBC 响应体 */
export async function decryptSycmHex(hexStr) {
  const bytes = hexToBytes(hexStr);
  const key = await getAesKey();
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: enc.encode(SYCM_IV_STR) },
    key,
    bytes
  );
  const text = dec.decode(plainBuf).trim();
  try {
    return JSON.parse(text);
  } catch (e) {
    return text;
  }
}

/** 提取数值（兼容 { value: 123 }、"1,234.5"、"12.5%"） */
function numVal(v) {
  if (v == null) return NaN;
  if (typeof v === 'object' && 'value' in v) return numVal(v.value);
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = String(v).replace(/[,，%\s¥￥]/g, '');
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b > 0 ? `${((a / b) * 100).toFixed(2)}%` : '');
const ratio = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b > 0 ? (a / b).toFixed(2) : '');

/**
 * 为单条参谋数据对象补充衍生指标（纯前端 18 项常用运算）
 */
export function computeDerivedRow(row) {
  if (!row || typeof row !== 'object') return {};
  const uv = numVal(row.uvIndex ?? row.uv ?? row.uvHits);
  const payByr = numVal(row.payByrCntIndex ?? row.payByrCnt ?? row.payBuyerCnt);
  const trade = numVal(row.tradeIndex ?? row.payAmt ?? row.tradeAmt);
  const seUv = numVal(row.seIpvUvHits ?? row.seUv ?? row.searchUv);
  const clt = numVal(row.cltHits ?? row.cltByrCnt ?? row.collectCnt);
  const cart = numVal(row.cartHits ?? row.cartByrCnt ?? row.addCartCnt);
  const slr = numVal(row.tradeSlrCnt ?? row.slrCnt);
  const itemCnt = numVal(row.tradeItmCnt ?? row.itmCnt);
  const pv = numVal(row.pv ?? row.pageViews);
  const parentRate = numVal(row.payAmtParentCateRate);
  const click = numVal(row.clickHits ?? row.clickCnt);
  const imp = numVal(row.seImp ?? row.impCnt ?? row.exposeCnt);

  const out = {};
  const set = (k, v) => { if (v !== '' && v != null) out[k] = v; };

  set('支付转化率', pct(payByr, uv));
  set('UV价值', ratio(trade, uv));
  set('客单价', ratio(trade, payByr));
  set('搜索访客占比', pct(seUv, uv));
  set('收藏率', pct(clt, uv));
  set('加购率', pct(cart, uv));
  set('收藏加购率', Number.isFinite(clt) && Number.isFinite(cart) ? pct(clt + cart, uv) : '');
  set('收藏加购人数', Number.isFinite(clt) && Number.isFinite(cart) ? Math.round(clt + cart) : '');
  set('点击率', pct(click, imp));
  set('人均浏览量', ratio(pv, uv));
  set('店均成交额', ratio(trade, slr));
  set('品均成交额', ratio(trade, itemCnt));
  set('店均访客', ratio(uv, slr));
  set('店均买家', ratio(payByr, slr));
  set('动销品效比', ratio(itemCnt, slr));
  set('父行业规模估算', Number.isFinite(trade) && Number.isFinite(parentRate) && parentRate > 0
    ? (trade / (parentRate > 1 ? parentRate / 100 : parentRate)).toFixed(0) : '');
  set('收藏转化率', pct(payByr, clt));
  set('加购转化率', pct(payByr, cart));
  return out;
}

/** 展平对象数组为二维表（同时自动附加衍生指标列） */
export function objectsToTable(arr, label = '参谋数据') {
  if (!Array.isArray(arr) || !arr.length) return null;
  const flatRows = arr.map((item) => {
    const base = {};
    if (item && typeof item === 'object') {
      Object.entries(item).forEach(([k, v]) => {
        if (v == null) return;
        if (typeof v === 'object' && !Array.isArray(v)) {
          if ('value' in v) base[k] = v.value;
          else if ('title' in v) base[k] = v.title;
          else if ('name' in v) base[k] = v.name;
        } else if (!Array.isArray(v)) {
          base[k] = v;
        }
      });
    }
    const derived = computeDerivedRow(item);
    return Object.assign(base, derived);
  });

  const keys = [];
  const seen = new Set();
  flatRows.forEach((r) => {
    Object.keys(r).forEach((k) => {
      if (!seen.has(k)) { seen.add(k); keys.push(k); }
    });
  });
  if (keys.length < 2) return null;

  const rows = [keys, ...flatRows.map((r) => keys.map((k) => (r[k] == null ? '' : r[k])))];
  return { label, rows, cols: keys.length, source: 'sycm-decrypted' };
}

/** 在对象里递归寻找第一个包含多条记录的数据数组 */
function findDataArray(obj, depth = 0) {
  if (!obj || depth > 5) return null;
  if (Array.isArray(obj) && obj.length >= 1 && typeof obj[0] === 'object') return obj;
  if (typeof obj === 'object') {
    for (const k of ['data', 'list', 'records', 'items', 'rows', 'rankList', 'result']) {
      if (obj[k]) {
        const hit = findDataArray(obj[k], depth + 1);
        if (hit) return hit;
      }
    }
    for (const v of Object.values(obj)) {
      const hit = findDataArray(v, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

/** 扫描当前页 localStorage 中的生意参谋缓存密文并尝试解密为表格 */
export async function scanSycmCache() {
  const tables = [];
  if (typeof localStorage === 'undefined') return tables;
  let keys = [];
  try {
    keys = Object.keys(localStorage).filter((k) => /__q__|__vv__|sycm|mc_|cc_/i.test(k));
  } catch (e) {
    return tables;
  }

  for (const k of keys.slice(0, 30)) {
    try {
      const raw = localStorage.getItem(k);
      if (!raw || raw.length < 32) continue;
      let parsed = null;
      if (/^[0-9a-fA-F]{32,}$/.test(raw.trim())) {
        parsed = await decryptSycmHex(raw.trim());
      } else {
        const j = JSON.parse(raw);
        if (j && typeof j.data === 'string' && /^[0-9a-fA-F]{32,}$/.test(j.data)) {
          parsed = await decryptSycmHex(j.data);
        } else {
          parsed = j;
        }
      }
      const arr = findDataArray(parsed);
      if (arr && arr.length) {
        const tbl = objectsToTable(arr, `参谋解密 · ${k.slice(0, 18)}`);
        if (tbl) tables.push(tbl);
      }
    } catch (e) {
      /* 非目标密文静默跳过 */
    }
  }
  return tables;
}

/** 为普通二维表格按表头关键词自动补衍生列（如 访客数/支付买家数/交易金额） */
export function enrichTableWithDerived(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return rows;
  const header = rows[0].map((c) => String(c || '').trim());
  const colIdx = (re) => header.findIndex((h) => re.test(h));
  const iUv = colIdx(/访客|UV/i);
  const iPay = colIdx(/支付买家|付款人数|买家数/);
  const iTrade = colIdx(/交易金额|支付金额|销售额|成交金额/);
  const iClt = colIdx(/收藏人数|收藏数/);
  const iCart = colIdx(/加购人数|加购件数/);

  if (iUv < 0 && iPay < 0) return rows;

  const extraCols = [];
  if (iPay >= 0 && iUv >= 0 && colIdx(/支付转化率/) < 0) {
    extraCols.push({ name: '支付转化率(算)', fn: (r) => pct(numVal(r[iPay]), numVal(r[iUv])) });
  }
  if (iTrade >= 0 && iUv >= 0 && colIdx(/UV价值/i) < 0) {
    extraCols.push({ name: 'UV价值(算)', fn: (r) => ratio(numVal(r[iTrade]), numVal(r[iUv])) });
  }
  if (iTrade >= 0 && iPay >= 0 && colIdx(/客单价/) < 0) {
    extraCols.push({ name: '客单价(算)', fn: (r) => ratio(numVal(r[iTrade]), numVal(r[iPay])) });
  }
  if (iClt >= 0 && iUv >= 0 && colIdx(/收藏率/) < 0) {
    extraCols.push({ name: '收藏率(算)', fn: (r) => pct(numVal(r[iClt]), numVal(r[iUv])) });
  }
  if (iCart >= 0 && iUv >= 0 && colIdx(/加购率/) < 0) {
    extraCols.push({ name: '加购率(算)', fn: (r) => pct(numVal(r[iCart]), numVal(r[iUv])) });
  }
  if (!extraCols.length) return rows;

  return [
    [...rows[0], ...extraCols.map((c) => c.name)],
    ...rows.slice(1).map((r) => [...r, ...extraCols.map((c) => c.fn(r))])
  ];
}
