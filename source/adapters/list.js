/**
 * adapters/list.js —— 列表页商品卡片抽取（搜索页 / 店铺页 / 类目页）
 *
 * 这类页面和商品详情页完全不同：一屏几十个商品卡片，没有稳定的 id/class
 * （1688 是 `feedCard--XJlQPZPE`、`gridCell--PjMmdJiZ` 这种构建哈希）。
 *
 * 所以不用选择器配置，改用「链接反推卡片」：
 *   1. 找出所有指向商品详情的 <a>
 *   2. 从每个 <a> 往上走，找到「内部只含这一个商品链接」的最大容器，就是卡片
 *      （再往上会撞到整个列表容器，那里有几十个链接）
 *   3. 从卡片里按启发式抽图 / 价 / 标题 / 销量 / 店铺
 *
 * 这套逻辑对 1688 / 淘宝 / 京东 通用，平台差异只在「商品 ID 怎么从 URL 里取」。
 * 代价是依赖布局常识（图片是卡片里最大的那张、价格元素带 price 字样），
 * 站点大改版时要回来调。
 */

import { formatPicUrl } from '../core/util.js';

const PLATFORMS = [
  {
    key: 'ali1688',
    name: '1688',
    currency: '¥',
    idRe: /(?:detail\.1688\.com\/offer\/|1688\.com\/offer\/|[?&](?:offerId|offer_id)=|offerId%3D|object_id["':=]+)(\d{6,})/i,
    picHost: /alicdn|cbu01|1688\.com\/.*\.(?:jpe?g|png|webp)/i
  },
  {
    key: 'jd',
    name: '京东',
    currency: '¥',
    idRe: /(?:(?:item\.(?:m\.)?|npcitem\.|i-item\.)jd\.(?:com|hk)\/(?:product\/)?|re(?:\.m)?\.jd\.com\/cps\/item\/)(\d{6,})(?:\.html)?/i,
    picHost: /360buyimg|jd\.com/i
  },
  {
    key: 'taobao',
    name: '淘宝/天猫',
    currency: '¥',
    idRe: /(?:(?:taobao|tmall|jiyoujia)\.(?:com|hk)|95095\.com|liangxinyao\.com)\/[^\s"']*?(?:item(?:_o)?\.htm|detail\.htm)[^\s"']*?[?&](?:id|itemId|item_id|nid)=(\d{6,})/i,
    picHost: /alicdn|taobaocdn/i
  },
  {
    key: 'amazon',
    name: 'Amazon',
    currency: '$',
    idRe: /\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i,
    picHost: /media-amazon|ssl-images-amazon/i
  },
  {
    key: 'pdd',
    name: '拼多多批发',
    currency: '¥',
    idRe: /(?:pifa\.pinduoduo\.com|mobile\.yangkeduo\.com|mobile\.pinduoduo\.com)\/[^\s"']*?[?&](?:gid|goods_id|goodsId|id)=(\d+)/i,
    picHost: /pddpic|yangkeduo|pinduoduo/i
  },
  {
    key: 'yiwugo',
    name: '义乌购',
    currency: '¥',
    idRe: /yiwugo\.com\/(?:product|huo)\/detail\/(\d+)/i,
    picHost: /yiwugou|yiwugo/i
  }
];

function amazonCurrency(host) {
  if (/\.co\.uk$/i.test(host)) return '£';
  if (/\.(de|fr|es|it)$/i.test(host)) return '€';
  if (/\.co\.jp$/i.test(host)) return '¥';
  if (/\.in$/i.test(host)) return '₹';
  if (/\.ca$/i.test(host)) return 'CA$';
  if (/\.com\.au$/i.test(host)) return 'A$';
  if (/\.sg$/i.test(host)) return 'S$';
  return '$';
}

/** 按当前 host 选平台；选不到就返回 null（不认识的站不硬猜） */
export function listPlatform(host = location.hostname) {
  /* 订单页：链接结构和搜索页同源（淘宝订单指向 item.taobao.com?id=，
     1688 订单指向 detail.1688.com/offer/n），所以复用同一套平台配置。
     额外传 order: true 让面板标题显示「订单商品」。 */
  if (/1688\.com$/i.test(host)) return PLATFORMS[0];
  if (/jd\.(com|hk)$/i.test(host)) return PLATFORMS[1];
  if (/(taobao|tmall|jiyoujia)\.com$/i.test(host) || /(taobao|tmall)\.hk$/i.test(host) || /(?:95095|liangxinyao)\.com$/i.test(host)) return PLATFORMS[2];
  if (/amazon\.(com|co\.uk|de|fr|es|it|co\.jp|ca|com\.au|com\.mx|sg|in)$/i.test(host)) {
    return { ...PLATFORMS[3], currency: amazonCurrency(host) };
  }
  if (/(pinduoduo|yangkeduo)\.com$/i.test(host)) return PLATFORMS[4];
  if (/yiwugo\.com$/i.test(host)) return PLATFORMS[5];
  return null;
}

/** 是否订单页：用于面板标题与提示文案 */
export function isOrderPage() {
  return /(?:trade\.taobao\.com\/trade\/itemlist|order\.1688\.com\/order|trade\.1688\.com\/order|order\.jd\.com)/i.test(location.href);
}

const txt = (el) => (el ? (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() : '');

/** 懒加载的图：真实地址常在 data-* 里，过滤掉 data:image 占位图 */
function imgSrc(i) {
  const attrs = ['data-lazy-load-src', 'data-lazy-img', 'data-lazy-src', 'data-src', 'data-original', 'data-ks-lazyload', 'data-actualsrc'];
  for (const a of attrs) {
    const v = (i.getAttribute(a) || '').trim();
    if (v && !/^data:image\//i.test(v)) return v;
  }
  const ss = (i.getAttribute('srcset') || '').trim();
  if (ss) {
    const first = ss.split(',')[0].trim().split(/\s+/)[0];
    if (first && !/^data:image\//i.test(first)) return first;
  }
  const cur = (i.currentSrc || i.src || '').trim();
  return cur && !/^data:image\//i.test(cur) ? cur : '';
}

/**
 * 列表页拿到的是缩略图，例如 1688 / 淘宝 / 京东 / 拼多多 / Amazon：
 *   · alicdn：…/O1CN01xxx.jpg_460x460q100.jpg_.webp → 保留 .jpg 还原原图
 *   · 京东：/s480x480_jfs/…jpg.avif → /jfs/…jpg
 *   · 拼多多：?imageView2/... → 去掉裁剪参数
 *   · Amazon：._AC_UL320_.jpg → .jpg
 */
function normalizeImg(u) {
  let t = formatPicUrl(u);
  if (!t) return '';
  if (/360buyimg/i.test(t)) {
    t = t.replace(/\/s\d+x\d+_jfs\//i, '/jfs/')
      .replace(/(\.(?:jpe?g|png|gif))\.(?:avif|webp)(\?.*)?$/i, '$1$2');
  } else if (/pddpic|yangkeduo|pinduoduo/i.test(t)) {
    t = t.replace(/\?(imageView2|imageMogr2)[^#]*$/i, '');
  } else if (/media-amazon|ssl-images-amazon/i.test(t)) {
    t = t.replace(/\._[A-Z0-9_,]+_\.(jpe?g|png|webp)(\?.*)?$/i, '.$1');
  }
  return t;
}

/** 从元素提取 CSS background-image URL（淘宝首页猜你喜欢/热卖流常把主图写在 div 背景图里） */
function bgImgSrc(el) {
  if (!el || el.nodeType !== 1) return '';
  let bg = (el.style && el.style.backgroundImage) || '';
  if (!bg || bg === 'none') {
    try { bg = getComputedStyle(el).backgroundImage || ''; } catch (e) { bg = ''; }
  }
  if (!bg || bg === 'none' || !bg.includes('url(')) return '';
  const m = bg.match(/url\(\s*["']?([^"')]+)["']?\s*\)/i);
  const u = m ? m[1].trim() : '';
  return u && !/^data:image\//i.test(u) ? u : '';
}

const httpsUrl = (u) => {
  const s = String(u || '').trim();
  if (!s) return '';
  return s.startsWith('//') ? 'https:' + s : s;
};

/** 卡片里最大的那张图才是主图（同时兼容 <img>、<picture>、以及 CSS background-image） */
function pickImgPair(card, picHost) {
  const cands = [];
  const push = (raw, w, h) => {
    const src = httpsUrl(raw);
    if (!src || /^data:image\//i.test(src)) return;
    if (w < 40 || h < 40) return;
    cands.push({ src, w, h });
  };

  card.querySelectorAll('img').forEach((i) => {
    const r = i.getBoundingClientRect();
    let src = imgSrc(i);
    if (!src && i.parentElement && i.parentElement.tagName === 'PICTURE') {
      const so = i.parentElement.querySelector('source[srcset]');
      if (so) src = String(so.getAttribute('srcset') || '').split(',')[0].trim().split(/\s+/)[0];
    }
    const w = r.width || i.naturalWidth || Number(i.getAttribute('width')) || 0;
    const h = r.height || i.naturalHeight || Number(i.getAttribute('height')) || 0;
    push(src, w, h);
  });

  /* 扫描卡片自身及内部容器的 background-image（兼容淘宝首页/推荐流无 <img> 卡片） */
  const bgNodes = [card, ...card.querySelectorAll('div, a, span, figure, section, i')];
  for (let idx = 0; idx < bgNodes.length && idx < 40; idx++) {
    const el = bgNodes[idx];
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) continue;
    const bg = bgImgSrc(el);
    if (bg) push(bg, r.width, r.height);
  }

  if (!cands.length) return { img: '', rawImg: '' };
  /* 图床匹配的优先，再按面积排序——避免抓到 120×120 的店铺头像 */
  cands.sort((a, b) => {
    const pa = picHost && picHost.test(a.src) ? 1 : 0;
    const pb = picHost && picHost.test(b.src) ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return b.w * b.h - a.w * a.h;
  });
  const rawImg = cands[0].src;
  const img = normalizeImg(rawImg) || rawImg;
  return { img, rawImg };
}

function pickImg(card, picHost) {
  return pickImgPair(card, picHost).img;
}

/**
 * 价格。这块两家的排法完全不同，但都能靠「按行切分」解掉：
 *
 *   1688：`¥` / `0` / `.83` / `运费3元`   → 三段拼起来是 0.83
 *   淘宝：`¥` / `36` / `1000+人付款`      → 只取紧邻的那一段，后面是销量不能拼
 *
 * 所以规则是：找到 ¥ 所在行，把它后面**连续的纯数字行**拼起来，遇到非数字就停。
 * 直接对整段文本跑正则必错——淘宝会得到 361000。
 */
function priceFrom(el) {
  const parts = String(el.innerText || el.textContent || '')
    .split(/\n+/).map((s) => s.trim()).filter(Boolean);

  const curRe = /(?:US\$|CA\$|A\$|S\$|[¥￥$€£₹])/;
  const i = parts.findIndex((p) => curRe.test(p));
  if (i < 0) {
    /* 不含货币符号的容器：整段是纯数字才算价格，排除裸 "00" 等小数片段 */
    const t = parts.join('').replace(/,/g, '').replace(/\s*\.\s*/g, '.');
    if (!/^\d+(?:\.\d+)?$/.test(t)) return '';
    if (/^0\d+$/.test(t)) return '';
    return Number(t) > 0 ? t : '';
  }

  const same = parts[i].replace(/(?:US\$|CA\$|A\$|S\$|[¥￥$€£₹])/g, '').replace(/,/g, '').replace(/\s*\.\s*/g, '.').trim();
  const inlineM = same.match(/^(\d+(?:\.\d+)?)/);
  let out = inlineM ? inlineM[1] : '';

  if (!out || !out.includes('.')) {
    for (let k = i + 1; k < parts.length && k <= i + 4; k++) {
      const seg = parts[k].replace(/,/g, '').replace(/\s*\.\s*/g, '.');
      if (seg === '.' && out && !out.includes('.')) {
        out += '.';
        continue;
      }
      if (/^\.?\d[\d.]*$/.test(seg)) {
        if (out && !out.includes('.') && !seg.startsWith('.') && seg.length <= 2) {
          out += '.' + seg;
          break;
        }
        out += seg;
        if (out.includes('.')) break;
      } else break;
    }
  }

  out = out.replace(/\.$/, '');
  if (out.startsWith('.')) out = '0' + out;
  return /^\d+(?:\.\d+)?$/.test(out) && Number(out) > 0 ? out : '';
}

const PRICE_SUB_RE = /(?:dec|decimal|float|frac|cent|dot|symbol|unit|currency|icon|old|origin|del|strike|line-through|market|coupon|promo)/i;

function pickPrice(card, text) {
  /* Amazon 拆分为 .a-price-whole + .a-price-fraction */
  const amzWhole = card.querySelector('.a-price .a-price-whole');
  if (amzWhole) {
    const w = (amzWhole.textContent || '').replace(/[^\d]/g, '');
    const amzFrac = card.querySelector('.a-price .a-price-fraction');
    const f = amzFrac ? (amzFrac.textContent || '').replace(/[^\d]/g, '') : '';
    if (w && Number(w) > 0) return f ? `${w}.${f}` : w;
  }

  /* 淘宝/京东常把整数和小数拆成两个 span：priceInt/price-int + priceFloat/price-dec，先拼这一对 */
  const intEl = card.querySelector('[class*="priceInt" i], [class*="price-int" i], [class*="price_int" i]');
  if (intEl) {
    const i = (intEl.textContent || '').replace(/[^\d]/g, '');
    const floatEl = card.querySelector('[class*="priceFloat" i], [class*="price-dec" i], [class*="price_dec" i], [class*="price-decimal" i], [class*="price_decimal" i]');
    const f = floatEl ? (floatEl.textContent || '').replace(/[^\d.]/g, '') : '';
    if (/^\d+$/.test(i) && Number(i) > 0) {
      const frac = /^\.?\d+$/.test(f) ? (f.startsWith('.') ? f : '.' + f) : '';
      return i + frac;
    }
  }

  const curRe = /(?:US\$|CA\$|A\$|S\$|[¥￥$€£₹])/;
  const rawBoxes = [...card.querySelectorAll('[class*="price" i]')]
    .filter((e) => !PRICE_SUB_RE.test(String(e.className || '')))
    .map((e) => {
      const rawText = String(e.innerText || e.textContent || '').trim();
      return { e, v: priceFrom(e), len: rawText.length, hasCur: curRe.test(rawText) };
    })
    .filter((x) => x.v && Number(x.v) > 0);

  /* 去掉被外层更完整价格包裹的子片段（例如外层「¥2980.90」里的小数 span「90」） */
  const boxes = rawBoxes.filter((b) => {
    if (b.hasCur) return true;
    return !rawBoxes.some((outer) => outer !== b && outer.e.contains(b.e) && (outer.hasCur || outer.v.length > b.v.length));
  });

  /* 优先含货币符号的纯价格容器（越短越纯粹，避免混入销量/包邮文案） */
  boxes.sort((a, b) => (Number(b.hasCur) - Number(a.hasCur)) || (a.len - b.len));

  if (boxes.length) return boxes[0].v;

  /* 兜底：整张卡片按行再找一次 */
  return priceFrom(card);
}

/** 销量：1688 是「已售1.0万+件」，淘宝是「1000+人付款」，京东是「已售 2000+」 */
function pickSold(text) {
  const m = text.match(/(?:已售|成交|销量)\s*([\d.]+\s*[万千]?\+?)/)
    || text.match(/([\d.]+\s*[万千]?\+?)\s*(?:人付款|人收货|件|笔)/);
  return m ? m[1].replace(/\s+/g, '') : '';
}

/**
 * 店铺名。不能只认一个 class——1688 的卡片里同时有
 *   sellerInformationRow（整行：「回头率70% 惠州市兴创源科技有限公司」）
 *   sellerInformationText（纯店铺名）
 * 取整行会把「回头率」带出来，所以要筛掉含百分号/纯数字/带图标的，
 * 再从剩下的里挑最短的那个。
 */
function pickShop(card, text) {
  const BAD = /进店|关注|收藏|客服|联系|逛逛|店铺首页|店透视|商品排名|商品ID|全店.*起批|退货包运费|正品险|全场包邮|抖店铺货|TK铺货/;

  const cands = [...card.querySelectorAll('[class*="company" i], [class*="seller" i], [class*="shop" i], [class*="mall" i], [class*="store" i]')]
    .map((e) => ({ e, t: txt(e) }))
    .filter((x) => {
      if (!x.t || x.t.length < 2 || x.t.length > 40) return false;
      if (x.t.includes('%')) return false;
      if (/^[\d.\s]+$/.test(x.t)) return false;
      if (BAD.test(x.t)) return false;
      /* 淘宝卡片的「9年老店」「12年老店」是店铺标签，不是店名 */
      if (/^\d+年(老店|店)$/.test(x.t)) return false;
      if (x.e.querySelector('img')) return false;
      return true;
    });

  cands.sort((a, b) => a.t.length - b.t.length);
  if (cands.length) return cands[0].t;

  /* 京东新版卡片的店铺名挂在哈希类名上（`_limit_3z0zc_23`），class 里没有 shop 字样，
     只能按「以店结尾的叶子节点」兜底。这条对淘宝/1688 也成立，放最后不影响原结果。 */
  const leaf = [...card.querySelectorAll('*')]
    .filter((n) => !n.children.length)
    .map((n) => txt(n))
    .filter((t) => t.length >= 2 && t.length <= 30 && /(旗舰店|专营店|专卖店|企业店|官方店|店)$/.test(t));
  if (leaf.length) return leaf[0];

  /* 兜底：1688 老版卡片把店铺名排在「收藏」前面 */
  const m = text.match(/([\u4e00-\u9fa5A-Za-z0-9（）()·]{2,30})\s*(?:收藏|进店)/);
  return m ? m[1] : '';
}

/** 标题里常被塞进运营标签（「新品上市」「爆款推荐」「京东物流」），只剥末尾的整词 */
function cleanTitle(t) {
  return String(t || '')
    .replace(/^(广告|新品|自营|京东物流|抖店铺货|TK铺货)\s*/g, '')
    .replace(/\s*(新品上市|爆款推荐|京东物流|限时秒杀|预售中|广告)\s*$/g, '')
    .trim();
}

const BAD_TITLE_CLS = /shop|mall|seller|store|company|tag|badge|label|promo|rank/i;
const BAD_TITLE_TXT = /^(全店\d+件起批|退货包运费|正品险|全场包邮|店透视|商品排名|商品ID|已售[\d.万千+]+|抖店铺货|TK铺货)/;

/** 标题：优先商品 title/subject 元素（排除店铺名与标签），其次 title 属性，再次 img[alt]，最后取有效卡片文本行 */
function pickTitle(card, text) {
  const titleNodes = [...card.querySelectorAll('h2, h3, [class*="title" i], [class*="subject" i], [class*="goodsName" i], [class*="goods-name" i], [class*="productName" i]')];
  for (const el of titleNodes) {
    const cls = String(el.className || '');
    if (BAD_TITLE_CLS.test(cls)) continue;
    const t = cleanTitle(txt(el));
    if (t.length >= 6 && !BAD_TITLE_TXT.test(t)) return t.slice(0, 120);
  }

  /* 京东新版卡片没有 title 类名，商品名放在内层 div 的 title 属性上 */
  const titled = [...card.querySelectorAll('[title]')]
    .map((e) => cleanTitle(e.getAttribute('title') || ''))
    .find((v) => v.length >= 6 && v.length <= 160 && !BAD_TITLE_TXT.test(v));
  if (titled) return titled.slice(0, 120);

  const alt = [...card.querySelectorAll('img[alt]')]
    .map((i) => cleanTitle(i.alt || ''))
    .find((a) => a.length >= 6 && !BAD_TITLE_TXT.test(a));
  if (alt) return alt.slice(0, 120);

  const lines = String(card.innerText || text || '')
    .split(/\n+/)
    .map((s) => cleanTitle(s))
    .filter((s) => s.length >= 6 && !BAD_TITLE_TXT.test(s) && !/^[¥￥$€£₹\d.\s]+$/.test(s));
  if (lines.length) return lines[0].slice(0, 120);

  return cleanTitle(text).slice(0, 120);
}

/**
 * 从链接往上找卡片。
 *
 * 判越界的标准不是「内部链接数 > 1」——很多站点的卡片里有**两个**指向同一商品的链接
 * （图片一个、标题一个），按数量判会立刻 break，结果永远停在那个空 `<a>` 上，
 * 标题/价格全取不到（京东店铺页实测 235 条全是「(无标题)」就是这个原因）。
 *
 * 正确判据是「容器里的商品链接是否都指向同一个 id」：出现别的 id 才是越界。
 * 同时限制不能爬到 body/main 或整屏大容器，避免单商品页误把页头页脚包进来。
 */
function cardOf(link, idRe, id) {
  let cur = link;
  let best = link;
  for (let i = 0; i < 8 && cur; i++) {
    if (cur === document.body || cur === document.documentElement || cur.tagName === 'MAIN') break;
    const rect = cur.getBoundingClientRect ? cur.getBoundingClientRect() : null;
    if (rect && i > 0 && rect.width > window.innerWidth * 0.85 && rect.height > 520) break;
    const ids = new Set(
      [...cur.querySelectorAll('a[href]')]
        .map((a) => (a.href.match(idRe) || [])[1])
        .filter(Boolean)
    );
    if (ids.size > 1) break;          /* 容器里出现别的商品 → 越界 */
    if (ids.size === 1 && !ids.has(id)) break;
    best = cur;
    cur = cur.parentElement;
  }
  return best;
}

const inPlugin = (el) => !!(el && el.closest && el.closest('#dts_item, #dts_item_pill, #dts_dialog_mask, #dts_source_mask, #dts_qa_mask, #dts_sku_mask'));

function hashStr(s) {
  let h = 2166136261;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/** 从淘宝/天猫卡片（含 2025/2026 首页推荐流、无 <a> 跳转卡 & 直通车推广卡）中提取商品 ID 与链接 */
function extractTaobaoCardMeta(card, idRe, idx) {
  const links = [];
  const outerA = card.closest && card.closest('a[href]');
  if (outerA && !inPlugin(outerA)) links.push(outerA);
  if (card.tagName === 'A' && card.href && !links.includes(card)) links.push(card);
  card.querySelectorAll('a[href]').forEach((a) => { if (!links.includes(a)) links.push(a); });

  for (const a of links) {
    const m = a.href.match(idRe);
    if (m && m[1]) return { id: m[1], url: a.href.split('#')[0] };
  }

  /* 2025/2026 新版搜索卡 / 首页推荐卡常用 id="item_id_1234567890" 或 data-item-id / data-nid / data-id */
  const idNodes = [card, ...(outerA ? [outerA] : []), ...card.querySelectorAll('[id*="item_id_"], [data-item-id], [data-itemid], [data-nid], [data-id], [data-auction-id]')];
  for (const n of idNodes) {
    const rawId = n.id || '';
    const im = rawId.match(/item_id_(\d{6,})/i);
    if (im) return { id: im[1], url: `https://item.taobao.com/item.htm?id=${im[1]}` };
    for (const attr of ['data-item-id', 'data-itemid', 'data-nid', 'data-id', 'data-auction-id']) {
      const v = String(n.getAttribute(attr) || '').trim();
      if (/^\d{8,}$/.test(v)) return { id: v, url: `https://item.taobao.com/item.htm?id=${v}` };
    }
  }

  /* 直通车 / 首页推荐跳转链接中若带 id / nid / itemId 参数也能捞出 */
  for (const a of links) {
    const m = a.href.match(/[?&](?:id|nid|itemId|item_id)=(\d{8,})/i);
    if (m && m[1]) return { id: m[1], url: a.href.split('#')[0] };
  }

  /* 兜底：推广卡 / 纯 JS 跳转卡没有明文 ID 时，优先用主图特征码，其次用标题+价格内容哈希做稳定去重键（滚动复用 DOM 时不会漂移） */
  const firstLink = links.find((a) => /^https?:\/\//i.test(a.href) && !/javascript:/i.test(a.href));
  const img = pickImg(card, /alicdn|taobaocdn/i);
  const hashM = img && img.match(/(O1CN01[A-Za-z0-9]{8,}|TB\d[A-Za-z0-9]{8,})/);
  const sig = img || `${pickTitle(card, txt(card))}|${pickPrice(card, txt(card))}`;
  const fallbackId = hashM ? hashM[1].slice(0, 18) : (sig && sig !== '|' ? `tb_${hashStr(sig)}` : `tb_${idx + 1}`);
  return {
    id: fallbackId,
    url: (firstLink && firstLink.href.split('#')[0]) || location.href
  };
}

/**
 * 扫当前页面，返回商品数组。
 * 只读 DOM，不滚动、不点击——用户自己滚到哪就扫到哪，和详情页采集的原则一致。
 */
export function scanList(platform = listPlatform()) {
  if (!platform) return { platform: null, items: [] };

  /* 同一个商品在页面里可能出现多次（导航菜单、推荐位、真正卡片），
     每个 id 只留「字段最全」的那次，避免导航里的空壳把真卡片挤掉。 */
  const best = new Map();
  const seenImg = new Set();

  const consider = (id, url, card, opts = {}) => {
    if (!id || !card || inPlugin(card)) return;
    const text = txt(card);
    const { img, rawImg } = pickImgPair(card, platform.picHost);
    const it = {
      id,
      url,
      img,
      rawImg,
      title: pickTitle(card, text),
      price: pickPrice(card, text),
      sold: pickSold(text),
      shop: pickShop(card, text)
    };

    /* 过滤掉顶部广告横幅小图标/导航热区（既没价格又没标题的纯图标，如百亿补贴栏 4 个小图） */
    if (!it.img && !it.price) return;
    if (!it.price && (!it.title || it.title.length < 4)) return;
    /* 视觉兜底按主图去重，避免把已通过 <a> 扫出的同一商品再生成一条 fallbackId 重复记录 */
    if (opts.dedupeImg && it.img && seenImg.has(it.img)) return;

    const score = (it.title ? Math.min(it.title.length, 60) : 0)
      + (it.img ? 40 : 0) + (it.price ? 20 : 0) + (it.sold ? 10 : 0) + (it.shop ? 15 : 0);

    const prev = best.get(id);
    if (!prev || score > prev.score) {
      best.set(id, { ...it, score });
      if (it.img) seenImg.add(it.img);
    }
  };

  const links = [...document.querySelectorAll('a[href]')]
    .filter((a) => !inPlugin(a) && platform.idRe.test(a.href));

  for (const a of links) {
    const id = (a.href.match(platform.idRe) || [])[1];
    consider(id, a.href.split('#')[0], cardOf(a, platform.idRe, id));
  }

  /* 淘宝/天猫新版搜索页 & 首页推荐流 & 店铺页：
     2025/2026 版搜索卡片与首页「猜你喜欢/热卖商品」常使用混淆类名 + React onClick / simba 链接，
     没有标准 item.taobao.com?id= 的 <a>。先按常见卡片类名补扫，再用「≥110px 阿里主图 + ¥价格」
     视觉几何补扫（不因顶部横幅已有少量商品而跳过，自动按 ID 与主图去重）。 */
  if (platform.key === 'taobao') {
    const TB_CARD_SELS = [
      '[class*="doubleCardWrapperAdapt" i]',
      '[class*="doubleCard--" i]',
      '[class*="Card--doubleCard" i]',
      '[class*="commonCard--" i]',
      '[class*="CardV2--" i]',
      '[class*="itemCard--" i]',
      '[class*="tb-pick-content-item" i]',
      '[class*="tb-pick-item" i]',
      '[class*="recommend-item" i]',
      '[class*="tb-recommend-content-item" i]',
      '[id^="item_id_"]',
      '[data-item-id], [data-nid], [data-itemid]',
      '.J_TItems .item'
    ];
    const cardSet = new Set();
    for (const sel of TB_CARD_SELS) {
      let nodes = [];
      try { nodes = [...document.querySelectorAll(sel)]; } catch (e) { continue; }
      for (const n of nodes) {
        if (inPlugin(n)) continue;
        /* 跳过包含多张子卡片的外层容器 */
        if (n.querySelector('[class*="doubleCardWrapperAdapt" i], [class*="doubleCard--" i], [class*="commonCard--" i], [class*="tb-pick-content-item" i]')) continue;
        cardSet.add(n);
      }
      if (cardSet.size >= 8) break;
    }
    let idx = 0;
    for (const card of cardSet) {
      const meta = extractTaobaoCardMeta(card, platform.idRe, idx++);
      consider(meta.id, meta.url, card, { dedupeImg: true });
    }

    /* 视觉几何补扫：始终按「≥110px 阿里主图（含 <img> 与 background-image）+ ¥价格」扫描未命中的商品卡片 */
    const seenCards = new Set();
    const mediaEls = [];
    document.querySelectorAll('img').forEach((i) => {
      if (inPlugin(i)) return;
      const r = i.getBoundingClientRect();
      if (r.width < 110 || r.height < 110) return;
      const s = imgSrc(i);
      if (s && /alicdn|taobaocdn/i.test(s)) mediaEls.push(i);
    });
    document.querySelectorAll('[style*="background-image"], [class*="img" i], [class*="pic" i], [class*="cover" i]').forEach((el) => {
      if (inPlugin(el) || el.tagName === 'IMG') return;
      const r = el.getBoundingClientRect();
      if (r.width < 110 || r.height < 110 || r.width > 520 || r.height > 520) return;
      const bg = bgImgSrc(el);
      if (bg && /alicdn|taobaocdn/i.test(bg)) mediaEls.push(el);
    });

    mediaEls.forEach((mediaEl, i) => {
      let cur = mediaEl.parentElement;
      for (let up = 0; up < 7 && cur; up++) {
        if (cur === document.body || cur === document.documentElement || cur.tagName === 'MAIN') break;
        const r = cur.getBoundingClientRect();
        if (r.width > 520 || r.height > 760) break;
        const bigImgs = [...cur.querySelectorAll('img')].filter((x) => {
          const xr = x.getBoundingClientRect();
          return xr.width >= 110 && xr.height >= 110;
        });
        if (bigImgs.length > 1) break;
        const hasPrice = /[¥￥]\s*\d/.test(cur.innerText || '') || !!cur.querySelector('[class*="price" i]');
        if (hasPrice && r.width >= 130 && r.height >= 170) {
          if (!seenCards.has(cur)) {
            seenCards.add(cur);
            const meta = extractTaobaoCardMeta(cur, platform.idRe, i);
            consider(meta.id, meta.url, cur, { dedupeImg: true });
          }
          break;
        }
        cur = cur.parentElement;
      }
    });
  }

  /* 京东新版搜索页/首页/店铺页：部分卡片把商品链接换成 div[data-sku/data-skuid/data-wareid] + JS 跳转 */
  if (platform.key === 'jd') {
    document.querySelectorAll('[data-sku], [data-skuid], [data-wareid], [data-pid]').forEach((card) => {
      const id = String(
        card.getAttribute('data-sku')
        || card.getAttribute('data-skuid')
        || card.getAttribute('data-wareid')
        || card.getAttribute('data-pid')
        || ''
      ).trim();
      if (!/^\d{6,}$/.test(id) || !card.querySelector('img')) return;
      consider(id, `https://item.jd.com/${id}.html`, card);
    });
    /* 视觉兜底：京东首页/热卖页(re.m.jd.com)/频道流无 data-sku 卡片（商品大图 + ¥ 价格） */
    if (best.size < 3) {
      const seenCards = new Set();
      let idx = 0;
      document.querySelectorAll('img').forEach((img) => {
        const ir = img.getBoundingClientRect();
        if (ir.width < 88 || ir.height < 88) return;
        const src = normalizeImg(img.getAttribute('data-lazy-img') || img.getAttribute('data-src') || img.currentSrc || img.src || '');
        if (!src || !platform.picHost.test(src)) return;
        let cur = img.parentElement;
        for (let d = 0; d < 7 && cur && cur !== document.body; d++) {
          const r = cur.getBoundingClientRect();
          if (r.width > 480 || r.height > 620) break;
          if (r.width >= 120 && r.height >= 150 && /[¥￥]\s*\d/.test(txt(cur))) {
            if (!seenCards.has(cur)) {
              seenCards.add(cur);
              idx += 1;
              const a = cur.querySelector('a[href]');
              const href = a ? a.href : '';
              const m = href.match(platform.idRe);
              const id = (m && m[1]) || `jd_card_${idx}`;
              consider(id, m ? `https://item.jd.com/${id}.html` : (href || location.href), cur, { dedupeImg: true });
            }
            break;
          }
          cur = cur.parentElement;
        }
      });
    }
  }

  /* 1688 兜底：新版首页（www.1688.com/zw/hamlet.html「为你推荐」）与搜索流常走点击跳转或埋点属性，无直接 detail.1688.com <a> */
  if (platform.key === 'ali1688') {
    const extractAliOfferId = (el) => {
      if (!el || el.nodeType !== 1) return '';
      for (const attr of ['data-offer-id', 'data-offerid', 'offer-id', 'data-id', 'data-object-id', 'data-tracker', 'data-spm-anchor-id', 'href']) {
        const v = String(el.getAttribute(attr) || '');
        if (!v) continue;
        if (/^\d{8,15}$/.test(v.trim())) return v.trim();
        const m = v.match(/(?:offerId|offer_id|object_id|offer\/)[^\d]{0,4}(\d{8,15})/i);
        if (m) return m[1];
      }
      const a = el.querySelector && el.querySelector('a[href]');
      if (a) {
        const m = String(a.href || '').match(platform.idRe);
        if (m) return m[1];
      }
      return '';
    };

    document.querySelectorAll('[data-offer-id], [data-offerid], [offer-id]').forEach((card) => {
      const id = extractAliOfferId(card);
      if (!id || (!card.querySelector('img') && !bgImgSrc(card))) return;
      consider(id, `https://detail.1688.com/offer/${id}.html`, card);
    });

    /* 视觉兜底：1688 首页推荐流 / 频道页（商品大图/背景图 + ¥ 价格） */
    if (best.size < 3 || /^www\.1688\.com$/i.test(location.hostname)) {
      const seenCards = new Set();
      let idx = 0;
      const mediaEls = [];
      document.querySelectorAll('img').forEach((img) => {
        const ir = img.getBoundingClientRect();
        if (ir.width < 88 || ir.height < 88) return;
        const src = normalizeImg(imgSrc(img));
        if (src && platform.picHost.test(src)) mediaEls.push(img);
      });
      if (mediaEls.length < 4) {
        document.querySelectorAll('[style*="background"], [class*="img" i], [class*="pic" i], [class*="cover" i]').forEach((el) => {
          const ir = el.getBoundingClientRect();
          if (ir.width < 88 || ir.height < 88 || ir.width > 420 || ir.height > 420) return;
          const bg = bgImgSrc(el);
          if (bg && platform.picHost.test(bg)) mediaEls.push(el);
        });
      }
      mediaEls.forEach((media) => {
        let cur = media.parentElement;
        for (let d = 0; d < 7 && cur && cur !== document.body; d++) {
          const r = cur.getBoundingClientRect();
          if (r.width > 480 || r.height > 640) break;
          if (r.width >= 120 && r.height >= 150 && /[¥￥]\s*\d/.test(txt(cur))) {
            if (!seenCards.has(cur)) {
              seenCards.add(cur);
              idx += 1;
              const oid = extractAliOfferId(cur) || (cur.parentElement && extractAliOfferId(cur.parentElement)) || '';
              const a = cur.querySelector('a[href]');
              const url = oid ? `https://detail.1688.com/offer/${oid}.html` : ((a && a.href) || location.href);
              consider(oid || `ali_${idx}`, url, cur, { dedupeImg: true });
            }
            break;
          }
          cur = cur.parentElement;
        }
      });
    }
  }

  /* 拼多多批发兜底：若搜索卡片用 data-goods-id / data-gid 渲染而非 <a>，按属性反查 */
  if (!best.size && platform.key === 'pdd') {
    document.querySelectorAll('[data-goods-id], [data-gid]').forEach((card) => {
      const id = String(card.getAttribute('data-goods-id') || card.getAttribute('data-gid') || '').trim();
      if (!/^\d{6,}$/.test(id) || !card.querySelector('img')) return;
      consider(id, `https://pifa.pinduoduo.com/goods/detail/?gid=${id}`, card);
    });
  }

  const items = [...best.values()].map(({ score, ...rest }) => rest);
  return { platform, items };
}

export const LIST_PLATFORMS = PLATFORMS;
