/**
 * core/util.js —— 公共工具
 */

/** 与运行环境通讯（background） */
export function callBackground(action, data, timeout = 30000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Request timeout: ' + action)), timeout);
    try {
      chrome.runtime.sendMessage({ action, data }, (res) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(res);
        }
      });
    } catch (e) {
      clearTimeout(timer);
      reject(e);
    }
  });
}

/** 取首个命中元素（返回 {el, selector}） */
export function pickOne(selectors, root = document) {
  for (const sel of selectors) {
    try {
      const el = root.querySelector(sel);
      if (el) return { el, selector: sel };
    } catch (e) { /* 非法选择器忽略 */ }
  }
  return { el: null, selector: '' };
}

/** 取文本：折叠空白、去首尾引号、截断 */
export function textOf(el, maxLen = 500) {
  if (!el) return '';
  const t = String(el.textContent || '').replace(/\s+/g, ' ').trim().replace(/^["']|["']$/g, '').trim();
  return t.slice(0, maxLen);
}

/**
 * 价格文本清洗。
 *
 * 价格容器的 textContent 常把标签一起带出来：
 *   17货源  → 「批发 ¥7.80~9.20」
 *   1688   → 「¥ 0 .83」
 *   淘宝   → 「¥ 36 1000+人付款」
 * 这里只保留「货币符号 + 数字 + 区间符」，其余标签/销量一律丢掉。
 * 没有货币符号且原文本本身不是纯数字时不动它，避免把自定义文案改坏。
 */
export function cleanPrice(raw) {
  const t = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';

  /* 先把被空白拆开的数字拼回去：「¥ 0 .83」→「¥ 0.83」 */
  const glued = t.replace(/(\d)\s+(?=[.\d])/g, '$1');

  /* 带货币符号：抓第一个金额（支持 7.80~9.20 / 7.80-9.20 区间） */
  const m = glued.match(/[¥￥$€£]\s*(\d+(?:\.\d+)?(?:\s*[~\-—]\s*\d+(?:\.\d+)?)?)/);
  if (m) return m[1].replace(/\s+/g, '');

  /* 已经是纯数字（可能带区间）就直接用 */
  if (/^\d+(?:\.\d+)?(?:\s*[~\-—]\s*\d+(?:\.\d+)?)?$/.test(glued)) {
    return glued.replace(/\s+/g, '');
  }
  return t.slice(0, 40);
}

/** 依次尝试选择器，返回第一个非空文本 */
export function pickText(selectors, maxLen = 500, root = document) {
  for (const sel of selectors) {
    try {
      const el = root.querySelectorAll(sel);
      for (const node of el) {
        const t = textOf(node, maxLen);
        if (t) return t;
      }
    } catch (e) { /* ignore */ }
  }
  return '';
}

/**
 * 图片 URL 归一化 —— 去掉缩略图后缀还原原图
 * 与平台原图命名一致：_q50.jpg_.webp / _q90.jpg / _1200x1200.jpg / _430x430q90.jpg / _sum.jpg / _b.jpg 等
 */
export function formatPicUrl(url) {
  let t = String(url || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 阿里图床（淘宝/天猫/1688）：原图是「…!!卖家ID-0-xxx.jpg」，后面追加的
     _.webp / _sum.jpg / _b.jpg / _460x460q90.jpg_.webp 都是派生图后缀。
     截到第一个图片扩展名为止（保留原扩展名，去掉会 404） */
  if (/\.alicdn\.com\//i.test(t)) {
    const m = t.match(/^(.*?\.(?:jpe?g|png|webp|gif))_[^/?#]*(?:[?#].*)?$/i);
    if (m) return m[1];
  }
  /* 非阿里图床：仅剥离跟在真实图片扩展名之后的派生后缀，绝不误删唯一扩展名 */
  t = t.replace(/(\.(?:jpe?g|png|webp|gif))_(?:q\d+|b|sum|\d+x\d+(?:xz|q\d+)?)\.(?:jpe?g|png|webp)(?:_\.webp)?$/i, '$1')
    .replace(/(\.(?:jpe?g|png|webp|gif))_\.webp$/i, '$1');
  return t;
}

/** 补零：addPreZero(3, 2) => "03" */
export function addPreZero(num, len) {
  return String(num).padStart(Math.max(len || 2, 1), '0');
}

/** 从 URL 推断扩展名（去掉 query） */
export function suffix(url) {
  try {
    const path = String(url).split('?')[0].split('#')[0];
    const m = path.match(/\.([a-z0-9]{2,5})$/i);
    if (!m) return 'jpg';
    const ext = m[1].toLowerCase();
    if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'].includes(ext)) return ext === 'jpeg' ? 'jpg' : ext;
    if (['mp4', 'm3u8', 'mov', 'm4a', 'mp3'].includes(ext)) return ext;
    return 'jpg';
  } catch (e) {
    return 'jpg';
  }
}

/** 解析 URL 查询参数 */
export function parseUrl(url) {
  const out = {};
  try {
    const u = new URL(url, location.href);
    u.searchParams.forEach((v, k) => (out[k] = v));
  } catch (e) { /* ignore */ }
  return out;
}

/** 洗掉文件名非法字符（% 也去掉：chrome.downloads 会把 % 当 URL 转义起始符） */
export function safeName(s, maxLen = 80) {
  let t = String(s || '')
    .replace(/[\\/:*?"<>|%\r\n\t]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length > maxLen) t = t.slice(0, maxLen).replace(/[\s\-_（(【[]+$/, '');
  return t || '未命名';
}

/** 延时 */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------- 原生零依赖 GBK URL 编码 -------------------------
 * 1688 等历史使用 GBK 字符集的搜索页，若直接传 UTF-8 的 encodeURIComponent 会出现中文乱码。
 * 利用浏览器内置 TextDecoder('gbk') 惰性反查全部 23,939 个双字节 GBK 码位（首次约 10ms，之后走缓存）。
 */
let _gbkMap = null;
function getGbkMap() {
  if (_gbkMap) return _gbkMap;
  const map = new Map();
  try {
    const dec = new TextDecoder('gbk');
    const pairs = [];
    const buf = [];
    for (let hi = 0x81; hi <= 0xfe; hi++) {
      for (let lo = 0x40; lo <= 0xfe; lo++) {
        if (lo === 0x7f) continue;
        buf.push(hi, lo, 0x0a);
        pairs.push((hi << 8) | lo);
      }
    }
    const parts = dec.decode(new Uint8Array(buf)).split('\n');
    for (let i = 0; i < pairs.length; i++) {
      const ch = parts[i];
      if (ch && ch.length === 1 && ch !== '\uFFFD' && !map.has(ch)) {
        map.set(ch, pairs[i]);
      }
    }
  } catch (e) { /* 极老环境不支持 gbk 时回退 UTF-8 */ }
  _gbkMap = map;
  return map;
}

/** 将字符串编码为 GBK 百分号格式（适用于 1688 搜索 keywords 等 GBK 接口） */
export function encodeGbkUri(str) {
  const s = String(str == null ? '' : str);
  const map = getGbkMap();
  if (!map.size) return encodeURIComponent(s);
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (cp < 0x80) {
      out += encodeURIComponent(ch);
    } else {
      const code = map.get(ch);
      if (code != null) {
        const hi = (code >> 8).toString(16).toUpperCase().padStart(2, '0');
        const lo = (code & 0xff).toString(16).toUpperCase().padStart(2, '0');
        out += `%${hi}%${lo}`;
      } else {
        out += '%20';
      }
    }
  }
  return out;
}

/* ------------------------- 页面主世界桥（mtop） ------------------------- */

let bridgePromise = null;

/** 把主世界桥注入页面（只注一次，等它真正执行完再返回）
 *  mtop.js：淘宝/1688 借 window.lib.mtop 代发（自带签名）
 *  jd.js  ：京东借 window.PSign 算 h5st 签名
 *  两个桥共用同一套 postMessage 协议，所以一起注入。 */
const PAGE_BRIDGES = ['source/page/mtop.js', 'source/page/jd.js', 'source/page/probe.js', 'source/page/xhs.js'];

function ensurePageBridge() {
  if (bridgePromise) return bridgePromise;
  bridgePromise = new Promise((resolve) => {
    let left = PAGE_BRIDGES.length;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve(true);
    };
    const one = () => {
      left -= 1;
      if (left <= 0) finish();
    };
    PAGE_BRIDGES.forEach((file) => {
      try {
        const s = document.createElement('script');
        s.src = chrome.runtime.getURL(file);
        s.async = false;
        s.addEventListener('load', () => { s.remove(); one(); });
        s.addEventListener('error', one);
        (document.head || document.documentElement).appendChild(s);
      } catch (e) {
        one();
      }
    });
    setTimeout(finish, 3000);
  });
  return bridgePromise;
}

/** 向页面主世界发一条请求并等回包 */
export async function callPage(type, payload = {}, timeout = 12000) {
  await ensurePageBridge();
  return new Promise((resolve) => {
    const id = 'dts_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    let settled = false;

    const onMsg = (ev) => {
      // 跨世界消息里 ev.source 不可靠，用 from + id 双重校验
      const m = ev.data;
      if (!m || m.from !== 'dts_pro_page' || m.id !== id) return;
      settled = true;
      window.removeEventListener('message', onMsg);
      resolve({ ok: !!m.ok, data: m.data, error: m.error });
    };

    window.addEventListener('message', onMsg);
    try {
      window.postMessage({ from: 'dts_pro_cs', id, type, payload }, '*');
    } catch (e) {
      window.removeEventListener('message', onMsg);
      return resolve({ ok: false, error: 'postMessage-failed' });
    }

    setTimeout(() => {
      if (settled) return;
      window.removeEventListener('message', onMsg);
      resolve({ ok: false, error: 'timeout' });
    }, timeout);
  });
}

/** 通过页面主世界的 window.lib.mtop 代发一次接口请求（自动带签名） */
export async function callMtop(api, v = '1.0', data = {}, timeout = 12000) {
  const r = await callPage('mtop', { api, v, data }, timeout);
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, data: r.data };
}

/** 轻提示 */
export function toast(text, type = 'info', duration = 2200) {
  const ev = new CustomEvent('dts-toast', { detail: { text, type, duration } });
  window.dispatchEvent(ev);
}
