/**
 * adapters/pdd.js —— 拼多多商品详情（pifa.pinduoduo.com / mobile.pinduoduo.com / mms 预览）
 */
import { makeAdapter } from './_generic.js';
import { formatPicUrl } from '../core/util.js';

function pddPic(raw) {
  let t = String(raw || '').trim();
  if (!t) return '';
  if (t.startsWith('//')) t = 'https:' + t;
  /* 拼多多图床缩略参数 */
  return formatPicUrl(t).replace(/_(\d+x\d+)?(q\d+)?\.(jpg|png|webp)$/i, '');
}

const base = makeAdapter({
  key: 'pdd',
  label: '拼多多',
  hosts: ['pifa.pinduoduo.com', 'mobile.pinduoduo.com', 'm.pinduoduo.com', 'yangkeduo.com'],
  platformName: () => '拼多多',
  picFn: pddPic,
  picHost: /pinduoduo|yangkeduo|pddpic/i,

  title: ['[class*="goods-name"]', '[class*="goodsName"]', '[class*="title"] h1', '[class*="detail-title"]'],
  shopName: ['[class*="mall-name"]', '[class*="shop-name"]', '[class*="mallName"]'],
  price: ['[class*="price"] [class*="num"]', '[class*="priceText"]', '[class*="group-price"]'],
  sales: ['[class*="sales"]', '[class*="sold"]'],
  category: ['[class*="breadcrumb"]', '[class*="crumbs"]'],

  thumbs: ['[class*="goods-gallery"] img', '[class*="gallery"] img', '[class*="swiper"] img', '[class*="banner"] img', '[class*="goods-img"] img'],
  skuImgs: ['[class*="sku"] img', '[class*="spec"] img'],
  descBoxes: ['[class*="goods-detail"]', '[class*="detail-content"]', '[class*="desc"] img'],

  idFromUrl() {
    const u = new URL(location.href);
    return u.searchParams.get('goods_id') || u.searchParams.get('goodsId') || (location.pathname.match(/\/(\d{6,})/) || [, ''])[1];
  },

  pageItem: (o) => Array.isArray(o.images) && o.images.length > 1 && (o.goodsId || o.goods_id)
});

export default base;
