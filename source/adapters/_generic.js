/**
 * adapters/_generic.js —— 通用详情页采集器
 * 用「选择器配置 + 图片 URL 归一化函数」描述一个平台，减少重复代码。
 */
import { pickText, formatPicUrl, callBackground } from '../core/util.js';

/** 深度查找 */
export function deepFind(root, predicate, depth = 0, seen = new Set()) {
  if (!root || typeof root !== 'object' || depth > 8 || seen.has(root)) return null;
  seen.add(root);
  try { if (predicate(root)) return root; } catch (e) { /* ignore */ }
  const keys = Array.isArray(root) ? root.keys() : Object.keys(root);
  for (const k of keys) {
    const v = root[k];
    if (v && typeof v === 'object') {
      const got = deepFind(v, predicate, depth + 1, seen);
      if (got) return got;
    }
  }
  return null;
}

/** 收集页面内嵌数据对象 */
export function pageDataList() {
  return [window.__INIT_DATA__, window.__PAGE_DATA__, window.__NEXT_DATA__, window.g_config, window._ROUTER_DATA, window.__NUXT__, window.__APOLLO_STATE__]
    .filter((v) => v && typeof v === 'object');
}

export function uniq(arr) {
  return Array.from(new Set(arr.filter(Boolean)));
}

/** img 上可能挂原图的属性名（懒加载站点各平台不同）
 *  属性表参照店透视 other_platform_detail 模块的用法：data-src / data-original /
 *  data-lazy / data-original-src / data-srcset 是他们跨平台最常吃的五个。 */
const IMG_ATTRS = [
  'src', 'data-src', 'data-lazy-src', 'data-lazyload-org-src', 'data-lazy-img',
  'data-ks-lazyload', 'data-original', 'data-original-src', 'data-url', 'data-img',
  'data-image', 'data-lazy', 'data-actualsrc', 'data-pin-media', 'data-lazy-load-src',
  'data-lazyload', 'data-echo', 'data-srcset', 'srcset'
];

/** srcset / data-srcset 里取第一个 URL（形如 "a.jpg 1x, b.jpg 2x"） */
function firstFromSrcset(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const first = s.split(',')[0].trim().split(/\s+/)[0];
  return first || '';
}

/** 取 img 或 background-image 的原始 URL */
function rawImgUrl(img) {
  for (const a of IMG_ATTRS) {
    let v = img.getAttribute && img.getAttribute(a);
    if (!v) continue;
    if (/srcset$/i.test(a)) v = firstFromSrcset(v);
    if (v && !/^data:image\/(gif|svg)/i.test(v) && v.trim()) return v.trim();
  }
  /* 背景图兜底（淘宝/1688 部分 SKU 图用 background-image） */
  try {
    const bg = getComputedStyle(img).backgroundImage;
    const m = bg && bg.match(/url\(["']?([^"')]+)["']?\)/);
    if (m) return m[1];
  } catch (e) { /* ignore */ }
  return '';
}

/**
 * 从多个容器选择器抓 img 的 src
 * @param {string[]} selectors
 * @param {Function} picFn 归一化
 * @param {{merge?:boolean, limit?:number}} opts merge=true 时累加所有 selector 的结果（适合主图多容器），
 *        默认 false = 命中第一个非空选择器就返回（适合详情图，避免抓进无关图）
 */
export function imgsFromBoxes(selectors, picFn = formatPicUrl, opts = {}) {
  const merge = !!opts.merge;
  const limit = opts.limit || 60;
  const out = [];
  for (const sel of selectors) {
    let boxes = [];
    try { boxes = Array.from(document.querySelectorAll(sel)); } catch (e) { continue; }
    if (!boxes.length) continue;
    for (const box of boxes) {
      const imgs = box.tagName === 'IMG' ? [box] : Array.from(box.querySelectorAll('img'));
      /* 容器本身是带背景图的元素时也算一张 */
      if (!imgs.length && box.getBoundingClientRect) {
        const n = picFn(rawImgUrl(box));
        if (n) out.push(n);
      }
      for (const img of imgs) {
        const n = picFn(rawImgUrl(img));
        if (n) out.push(n);
      }
    }
    if (out.length && !merge) return uniq(out);
    if (out.length >= limit) break;
  }
  return uniq(out);
}

/** 抓「图 + 名称」对（SKU 规格图用），名称取 title/alt/祖先 title/容器首行文本 */
export function itemsFromBoxes(selectors, picFn = formatPicUrl) {
  for (const sel of selectors) {
    let boxes = [];
    try { boxes = Array.from(document.querySelectorAll(sel)); } catch (e) { continue; }
    if (!boxes.length) continue;
    const out = [];
    const seen = new Set();
    for (const box of boxes) {
      const imgs = box.tagName === 'IMG' ? [box] : Array.from(box.querySelectorAll('img'));
      const target = imgs[0] || box;
      const u = picFn(rawImgUrl(target));
      if (!u || seen.has(u)) continue;
      seen.add(u);
      let name = target.getAttribute && (target.getAttribute('title') || target.getAttribute('alt') || target.getAttribute('data-name'));
      if (!name) {
        let p = target.parentElement;
        for (let i = 0; i < 3 && p && !name; i++) { name = p.getAttribute && p.getAttribute('title'); p = p.parentElement; }
      }
      if (!name && box.innerText) name = box.innerText.trim().split('\n')[0];
      out.push({
        name: String(name || '').replace(/[/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40),
        url: u
      });
    }
    if (out.length) return out;
  }
  return [];
}

/** 抓页面里已有的 video */
export function videosFromDom(selectors = ['video']) {
  const out = [];
  for (const sel of selectors) {
    document.querySelectorAll(sel).forEach((v) => {
      const src = v.getAttribute('src') || v.getAttribute('data-src') ||
        (v.querySelector('source') && (v.querySelector('source').getAttribute('src') || v.querySelector('source').src)) || '';
      if (src && /\.(mp4|m3u8|mov)/i.test(src)) out.push(src.startsWith('//') ? 'https:' + src : src);
    });
  }
  return uniq(out);
}

/** 远程抓 HTML 里的图片 */
export async function imgsFromRemoteHtml(url, picFn = formatPicUrl) {
  if (!url) return [];
  try {
    const res = await callBackground('FetchRequest', {
      url: url.startsWith('//') ? 'https:' + url : url,
      responseType: 'text',
      timeout: 20000,
      referer: location.href
    }, 26000);
    if (!res || !res.success || !res.data) return [];
    const html = res.data;
    const out = [];
    const re = /<img[^>]+(?:src|data-src|data-lazyload-org-src|data-lazy-img)\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = re.exec(html))) { const n = picFn(m[1]); if (n) out.push(n); }
    const re2 = /(?:https?:)?\/\/[\w.-]+\/[^\s"'<>\\]+?\.(?:jpg|png|webp|jpeg)/gi;
    while ((m = re2.exec(html))) { const n = picFn(m[0]); if (n) out.push(n); }
    return uniq(out);
  } catch (e) {
    return [];
  }
}

/** 取元素 innerText 的第一行（店铺名/标题这类常在多行容器里） */
export function pickLine(selectors, maxLen = 60) {
  for (const sel of selectors) {
    let el = null;
    try { el = document.querySelector(sel); } catch (e) { continue; }
    if (!el) continue;
    const t = String(el.innerText || el.textContent || '').trim().split('\n')[0].trim();
    if (t) return t.slice(0, maxLen);
  }
  return '';
}

/**
 * 生成一个通用 adapter
 * @param {object} cfg
 *   key, label, hosts[], platformName()
 *   title/shopName/price/sales/category: 选择器数组
 *   thumbs: 主图容器选择器
 *   skuImgs: SKU 图选择器
 *   descBoxes: 详情图容器选择器
 *   descUrl(): 详情懒加载地址
 *   picFn(raw): 图片 URL 归一化
 *   idFromUrl()
 *   pageItem(obj): 判断页面数据里的商品对象
 */
export function makeAdapter(cfg) {
  const picFn = cfg.picFn || formatPicUrl;
  /* 图床过滤：只保留本平台图床的 URL（避免把广告位/推荐位图抓进来）。
     过滤后为空则回退原列表，防止图床域名变化导致漏图。 */
  const filterHost = (list) => {
    if (!cfg.picHost || !list.length) return list;
    const f = list.filter((u) => cfg.picHost.test(u));
    return f.length ? f : list;
  };
  return {
    key: cfg.key,
    platformKey: cfg.key,
    label: cfg.label,
    hosts: cfg.hosts,
    match(loc) { return this.hosts.includes(loc.hostname); },
    platformName: cfg.platformName || (() => cfg.label),

    /** 商品 ID 提取（适配器在 extract 之外也要用，比如构造接口参数） */
    idFromUrl() {
      try { return (cfg.idFromUrl && cfg.idFromUrl()) || ''; } catch (e) { return ''; }
    },

    /** 采集详情图/主图前的准备动作（展开详情 tab、滚动触发懒加载），由调用方在需要时 await */
    prepareDesc: cfg.prepareDesc || null,

    async extract() {
      const data = pageDataList();
      let pageItem = null;
      if (cfg.pageItem) {
        for (const d of data) {
          pageItem = deepFind(d, cfg.pageItem);
          if (pageItem) break;
        }
      }

      const itemId = cfg.idFromUrl ? cfg.idFromUrl() : '';
      const images = filterHost(pageItem && Array.isArray(pageItem.images) && pageItem.images.length
        ? uniq(pageItem.images.map(picFn))
        : imgsFromBoxes(cfg.thumbs || [], picFn, { merge: true, limit: 60 }));

      const videos = (pageItem && Array.isArray(pageItem.videos) ? pageItem.videos.map((v) => (typeof v === 'string' ? v : v.url)).filter(Boolean) : [])
        .map((u) => (u.startsWith('//') ? 'https:' + u : u));
      const allVideos = videos.length ? videos : videosFromDom(cfg.videoSel || ['video']);

      const skus = itemsFromBoxes(cfg.skuImgs || [], picFn);

      let descImages = imgsFromBoxes(cfg.descBoxes || [], picFn);
      if (!descImages.length && cfg.descUrl) {
        /* descUrl 允许返回 Promise（比如要先去主世界取页面变量） */
        let du = '';
        try { du = await cfg.descUrl(); } catch (e) { du = ''; }
        if (du) descImages = await imgsFromRemoteHtml(du, picFn);
      }
      descImages = filterHost(descImages);

      return {
        platform: this.platformName(),
        itemId,
        title: pickLine(cfg.title || [], 120) || (pageItem && (pageItem.title || pageItem.name)) || document.title.replace(/[-|].*$/, '').trim(),
        shopName: pickLine(cfg.shopName || [], 60) || (pageItem && pageItem.shopName) || '',
        price: pickText(cfg.price || [], 40) || '',
        sales: pickText(cfg.sales || [], 40) || '',
        category: pickText(cfg.category || [], 120) || '',
        url: location.href.split('#')[0],
        images,
        videos: uniq(allVideos),
        skus,
        descImages
      };
    }
  };
}
