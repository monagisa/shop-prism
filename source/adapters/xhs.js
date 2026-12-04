/**
 * adapters/xhs.js —— 小红书商品页（www.xiaohongshu.com/goods/…）
 *
 * 小红书的商品页有两套结构：PC 商城页和笔记里的商品卡。
 * 这里用「笔记内嵌 __INITIAL_STATE__ + 通用选择器」两条路，取不到就退回 DOM。
 */
import { makeAdapter, pageDataList, deepFind, uniq } from './_generic.js';
import { formatPicUrl } from '../core/util.js';

function xhsPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 小红书图床：sns-img-*.xhscdn.com/…!nd_dft_wlteh_webp_3 这种后缀要去掉 */
  return formatPicUrl(t).replace(/![^!?]*$/, '');
}

const base = makeAdapter({
  key: 'xhs',
  label: '小红书',
  hosts: ['www.xiaohongshu.com'],
  platformName: () => '小红书',
  picFn: xhsPic,
  picHost: /xhscdn\.com|xiaohongshu/i,

  title: ['#detail-title', '[class*="title"]', 'h1'],
  shopName: ['[class*="seller"] [class*="name"]', '[class*="shop-name"]', '[class*="store"] [class*="name"]'],
  price: ['[class*="price"]', '[class*="price-current"]'],
  sales: ['[class*="sold"]', '[class*="sales"]'],
  category: ['[class*="breadcrumb"]', '[class*="crumb"]'],

  thumbs: ['[class*="carousel"] img', '[class*="slider"] img', '[class*="gallery"] img', '[class*="swiper"] img'],
  skuImgs: ['[class*="sku"] img', '[class*="spec"] img'],
  descBoxes: ['[class*="detail"] img', '[class*="desc"] img', '[class*="note"] img'],

  idFromUrl() {
    const u = new URL(location.href);
    return u.searchParams.get('goodsId') || u.searchParams.get('goods_id')
      || (location.pathname.match(/\/(?:goods|goods-detail)\/([a-z0-9]{6,})/i) || [, ''])[1];
  },

  pageItem: (o) => Array.isArray(o.images) && o.images.length > 1 && (o.goodsId || o.itemId)
});

const orig = base.extract.bind(base);
base.extract = async function () {
  const r = await orig();
  if (r.images.length) return r;

  /* 小红书把商品数据塞在 __INITIAL_STATE__ / RSC payload 里，DOM 常常还没渲染 */
  const data = pageDataList();
  for (const d of data) {
    const hit = deepFind(d, (o) => (o.goodsId || o.itemId) && (Array.isArray(o.imageList) || Array.isArray(o.images)));
    if (hit) {
      const list = hit.imageList || hit.images || [];
      r.images = uniq(list.map((x) => xhsPic(typeof x === 'string' ? x : (x.url || x.imageUrl || ''))).filter(Boolean));
      r.title = r.title || hit.title || hit.goodsName || '';
      r.itemId = r.itemId || String(hit.goodsId || hit.itemId || '');
      break;
    }
  }
  if (!r.images.length) {
    const urls = new Set();
    document.querySelectorAll('script').forEach((s) => {
      const t = s.textContent || '';
      if (!/xhscdn/.test(t)) return;
      for (const m of t.matchAll(/https?:\\?\/\\?\/[^"'\\\s]*xhscdn\.com[^"'\\\s]+\.(?:jpg|jpeg|png|webp)/gi)) {
        urls.add(xhsPic(m[0].replace(/\\\//g, '/')));
      }
    });
    r.images = Array.from(urls).slice(0, 40);
  }
  return r;
};

export default base;
