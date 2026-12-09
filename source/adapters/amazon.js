/**
 * adapters/amazon.js —— 亚马逊 Amazon 全球站点商品详情页
 *
 * 覆盖：amazon.com / .co.uk / .de / .fr / .es / .it / .co.jp / .ca / .com.au / .com.mx / .sg / .in
 * 能力：
 *   · 解析内嵌 colorImages JSON 拿全高清 hiRes 主图
 *   · 剥离 Amazon CDN 缩略后缀（._AC_SX300_ / ._SS40_ 等）还原原图
 *   · 提取 A+ 页面（#aplus / #aplus_feature_div）全部详情长图与变体 SKU 矩阵
 */
import { pickText } from '../core/util.js';

const AMAZON_HOSTS = [
  'www.amazon.com', 'amazon.com', 'www.amazon.co.uk', 'www.amazon.de', 'www.amazon.fr',
  'www.amazon.es', 'www.amazon.it', 'www.amazon.co.jp', 'www.amazon.ca',
  'www.amazon.com.au', 'www.amazon.com.mx', 'www.amazon.sg', 'www.amazon.in'
];

/** 剥离亚马逊图床缩放后缀（如 ._AC_SX679_.jpg → .jpg），还原最高清晰度原图 */
export function amazonHiRes(raw) {
  let u = String(raw || '').trim();
  if (!u || /^data:/i.test(u) || /grey-pixel|transparent-pixel|spinner|sprite/i.test(u)) return '';
  if (u.startsWith('//')) u = 'https:' + u;
  if (!/^https?:\/\//i.test(u)) return '';
  return u.replace(/\._[A-Z0-9_,]+_\.(jpe?g|png|webp)(\?.*)?$/i, '.$1');
}

function dedupe(arr) {
  return [...new Set(arr.filter(Boolean))];
}

function asinFromPage() {
  const m = location.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
  if (m) return m[1].toUpperCase();
  const inp = document.querySelector('input#ASIN, input[name="ASIN"]');
  return inp && inp.value ? String(inp.value).trim().toUpperCase() : '';
}

/** 从页面内嵌脚本里提取 colorImages 高清主图数组 */
function parseColorImages() {
  const out = [];
  const scripts = document.querySelectorAll('script');
  for (const s of scripts) {
    const txt = s.textContent || '';
    if (!txt.includes('colorImages') && !txt.includes('hiRes')) continue;
    const re = /"(?:hiRes|large)"\s*:\s*"(https?:\/\/[^"]+media-amazon\.com\/images\/I\/[^"]+)"/g;
    let m;
    while ((m = re.exec(txt))) {
      const clean = amazonHiRes(m[1].replace(/\\\//g, '/'));
      if (clean) out.push(clean);
    }
    if (out.length) break;
  }
  return dedupe(out);
}

function collectMainImages() {
  const fromScript = parseColorImages();
  if (fromScript.length) return fromScript;

  const out = [];
  const landing = document.querySelector('#landingImage, #imgBlkFront, #main-image');
  if (landing) {
    const hi = landing.getAttribute('data-old-hires');
    if (hi) out.push(amazonHiRes(hi));
    const dyn = landing.getAttribute('data-a-dynamic-image');
    if (dyn) {
      try {
        const obj = JSON.parse(dyn);
        Object.keys(obj).forEach((k) => out.push(amazonHiRes(k)));
      } catch (e) { /* ignore */ }
    }
    if (landing.src) out.push(amazonHiRes(landing.src));
  }

  document.querySelectorAll('#altImages li.imageThumbnail img, #altImages .a-button-text img').forEach((img) => {
    const u = amazonHiRes(img.getAttribute('data-old-hires') || img.getAttribute('src'));
    if (u) out.push(u);
  });
  return dedupe(out);
}

function collectSkus(fallbackPrice) {
  const skus = [];
  const skuDetails = [];
  const seen = new Set();

  const nodes = document.querySelectorAll(
    '#variation_color_name li, #twister_feature_div li[data-defaultasin], #inline-twister-expander-content-color_name li, [id^="variation_"] li[data-defaultasin]'
  );
  nodes.forEach((li) => {
    const asin = String(li.getAttribute('data-defaultasin') || li.getAttribute('data-asin') || '').trim();
    const img = li.querySelector('img');
    const url = img ? amazonHiRes(img.getAttribute('src') || img.getAttribute('data-src')) : '';
    let name = (img && img.getAttribute('alt'))
      || li.getAttribute('title')
      || (li.innerText || '').trim().split('\n')[0]
      || '';
    name = name.replace(/^Click to select\s+/i, '').trim();
    const key = `${asin}|${name}|${url}`;
    if (!name && !url) return;
    if (seen.has(key)) return;
    seen.add(key);

    if (url) skus.push({ name: name || asin, url });
    const priceNode = li.querySelector('.twisterSwatchPrice, .a-size-mini');
    const pText = priceNode ? (priceNode.innerText || '').trim() : fallbackPrice;
    skuDetails.push({
      skuId: asin,
      specs: name || asin,
      price: pText || '',
      promoPrice: '',
      stock: '',
      imageUrl: url
    });
  });

  return { skus, skuDetails };
}

function collectDescImages() {
  const out = [];
  const boxes = document.querySelectorAll(
    '#aplus, #aplus_feature_div, #aplus3p_feature_div, #aplusBrandStory_feature_div, #productDescription, #dpx-aplus-product-description_feature_div'
  );
  boxes.forEach((box) => {
    box.querySelectorAll('img').forEach((img) => {
      const raw = img.getAttribute('data-src') || img.getAttribute('data-a-hires') || img.getAttribute('src') || '';
      const u = amazonHiRes(raw);
      if (u && /media-amazon|ssl-images-amazon/i.test(u)) out.push(u);
    });
  });
  return dedupe(out);
}

function collectVideos() {
  const out = [];
  document.querySelectorAll('video, video source').forEach((v) => {
    const src = v.getAttribute('src') || '';
    if (src && /\.(mp4|m3u8)/i.test(src)) out.push(src.startsWith('//') ? 'https:' + src : src);
  });
  return dedupe(out);
}

export default {
  key: 'amazon',
  platformKey: 'amazon',
  label: 'Amazon',
  hosts: AMAZON_HOSTS,

  match(loc) {
    return /(^|\.)amazon\.(com|co\.uk|de|fr|es|it|co\.jp|ca|com\.au|com\.mx|sg|in)$/i.test(loc.hostname);
  },

  platformName() {
    const m = location.hostname.match(/amazon\.([a-z.]+)$/i);
    return m ? `Amazon (${m[1].toUpperCase()})` : 'Amazon';
  },

  async extract() {
    const asin = asinFromPage();
    const title = pickText(['#productTitle', '#title', 'h1.a-size-large'], 200);
    const rawShop = pickText(['#bylineInfo', '#sellerProfileTriggerId', '#brand'], 80);
    const shopName = rawShop
      .replace(/^(Visit the|Brand:|Store:)\s*/i, '')
      .replace(/\s*Store$/i, '')
      .trim();
    const shopA = document.querySelector('#bylineInfo[href], #sellerProfileTriggerId[href]');
    const shopUrl = shopA ? shopA.href : '';

    const price = pickText([
      '#corePriceDisplay_desktop_feature_div .a-price .a-offscreen',
      '#corePrice_feature_div .a-price .a-offscreen',
      '#priceblock_ourprice',
      '#priceblock_dealprice',
      '.a-price .a-offscreen'
    ], 30);

    const rateCount = pickText(['#acrCustomerReviewText', '[data-hook="total-review-count"]'], 30)
      .replace(/[^\d,.\s万kK+]/g, '').trim();
    const ratingEl = document.querySelector('#acrPopover, [data-hook="rating-out-of-text"]');
    const ratingTxt = ratingEl ? (ratingEl.getAttribute('title') || ratingEl.innerText || '') : '';
    const ratingM = ratingTxt.match(/([\d.]+)\s*(?:out of|\/|星)/i);
    const favRate = ratingM ? `${ratingM[1]} / 5★` : '';

    const sales = pickText(['#social-proofing-faceout-title-tk_bought', '#social-proofing-faceout-title'], 40);
    const crumbs = [...document.querySelectorAll('#wayfinding-breadcrumbs_feature_div a')]
      .map((a) => (a.innerText || '').trim())
      .filter(Boolean);

    const images = collectMainImages();
    const videos = collectVideos();
    const { skus, skuDetails } = collectSkus(price);
    const descImages = collectDescImages();

    return {
      platform: this.platformName(),
      itemId: asin,
      title,
      shopName,
      price,
      sales,
      category: crumbs.join(' > '),
      url: asin ? `${location.origin}/dp/${asin}` : location.href.split('#')[0],
      images,
      videos,
      skus,
      descImages,
      extra: {
        shopUrl,
        rateCount,
        favRate,
        skuCount: skuDetails.length || skus.length || '',
        skuDetails,
        storeCard: {
          platform: this.platformName(),
          shopName,
          shopUrl,
          overallScore: ratingM ? ratingM[1] : '',
          evaluates: [],
          labels: crumbs.length ? [{ contentDesc: crumbs[0] }] : []
        }
      }
    };
  }
};
