/**
 * adapters/similar.js —— 「同款货源」按钮挂载（照店透视 AllTrigger 模块 1:1 搬过来）
 *
 * 反编译来源：other_platform_detail/js__AllTrigger.e0d95d10.deob.js
 *
 * 它做的是：在搜索页/列表页/详情页的商品卡片上插一个小按钮，点击跳「小天铺货 / ERP」。
 * 这套逻辑跟素材采集完全独立，所以单独一个文件，由 content_scripts 在页面加载后调用。
 *
 * 规则表结构（ Pe / Be / jn / ta / er 五个表，共 11 个 selectorGroups + 若干 detail 规则）：
 *   mounted        已挂载标记选择器（用来去重）
 *   items          商品卡片选择器（数组，任意一个命中即可）
 *   image          卡片里取主图的选择器
 *   imageRoot      先限定图片查找范围（可选）
 *   container      按钮插到哪个容器里
 *   useCardFallback container 找不到时是否退回卡片本身
 *   useContainerParent 插到容器的父节点
 *   raiseContainerLayer 把容器 z-index 提上来，避免按钮被遮挡
 *   mountSelf      直接挂在卡片上
 *   mountStyle     附加的内联样式
 *   title/root/cell/productLink 表格型页面用（飞瓜/TikTok 达人榜）
 */

/* ------------------------------------------------------------------ */
/* 规则数据 —— 从反编译产物逐字抄录                                    */
/* ------------------------------------------------------------------ */

const IMG_SIMPLE = ['img[srcset]', 'img[src]', 'img'];
const MOUNT = '.dts_jxlm_simi_wrap';

/** Allegro（波兰） */
const T_ALLEGRO = {
  hosts: ['allegro.pl'],
  rules: [
    {
      name: 'home',
      path: [/^\/?$/i],
      groups: [{
        items: ["[data-role='offer-tile']"],
        image: IMG_SIMPLE,
        raiseContainerLayer: true,
        useCardFallback: true
      }]
    },
    {
      name: 'list',
      path: [/^\/dzial\/[^/]+/i, /^\/kategoria\/[^/]+/i, /^\/listing\/?$/i, /^\/uzytkownik\/[^/]+/i],
      groups: [
        {
          items: ['main li article', 'li article', 'article'],
          image: IMG_SIMPLE,
          container: ['h2', "a[href*='/oferta/']"],
          useContainerParent: true,
          raiseContainerLayer: true,
          mountStyle: { marginTop: '6px' },
          useCardFallback: true
        },
        {
          items: [".opbox-carousel [data-role='offer-tile']", '.opbox-carousel > div'],
          image: IMG_SIMPLE,
          raiseContainerLayer: true,
          useCardFallback: true
        }
      ]
    },
    {
      name: 'detail',
      path: [/^\/oferta\/[^/]+/i, /^\/produkt\/[^/]+/i],
      detail: {
        title: ['h1'],
        image: ["[data-box-name='gallery container'] img", "[data-box-name='gallery'] img", "[data-role='app-container'] img[srcset]", 'img[srcset]', 'img[src]', 'img']
      }
    }
  ]
};

/** 蝉妈妈（抖音数据分析） */
const T_CHANMAMA = {
  hosts: ['chanmama.com/promotionRank'],
  rules: [
    {
      name: 'goodsLibrary',
      path: [/^\/promotionRank\/?$/i],
      groups: [{
        root: ['#e2e-product-search-table', '.search-list-section .tables > table', '.search-list-section table', '.search-list-section .data-table', '.data-table'],
        title: ['a.ellipsis-2.text-decoration-none.fs12.c333.link-hover.cursor-pointer', '[class*="title"]', 'a[href*="goods"]'],
        cell: ['td:first-child'],
        useContainerParent: true
      }]
    },
    {
      name: 'douyinSaleRank',
      path: [/^\/promotionRank\/tikGoodsSale\/?/i],
      groups: [{ root: ['.data-table'], title: ['.product-title', '[class*="title"]', 'a[href*="goods"]'], cell: ['td:first-child'], useContainerParent: true }]
    }
  ]
};

/** TikTok Shop 达人后台 */
const TIKTOK_CELL = ['td:first-child'];
const TIKTOK_IMAGE_ROOT = ['td:first-child', '.flex.items-start', '.flex.items-center'];
const TIKTOK_IMAGE = [
  "img[src*='/ttm_product/']", "img[src*='ttm_product'][src*='/p-']",
  "img[data-src*='/ttm_product/']", "img[srcset*='/ttm_product/']",
  'img[src]', 'img[data-src]', 'img[srcset]', 'img'
];
const TIKTOK_LINK = ["a[href*='/app/discover/tiktok/products/']"];
const TIKTOK_TITLE = [...TIKTOK_LINK, "[class*='line-clamp']", "[class*='font-semibold']", 'td:first-child'];

const T_TIKTOK = {
  hosts: ['tiktok.com'],
  rules: [
    {
      name: 'productTable',
      path: [/^\/app\/discover\/tiktok\/shops\/\d+\/?$/i],
      groups: [{
        items: ['tbody > tr', 'table tbody > tr'],
        imageRoot: TIKTOK_IMAGE_ROOT,
        image: TIKTOK_IMAGE,
        productLink: TIKTOK_LINK,
        title: TIKTOK_TITLE,
        cell: TIKTOK_CELL,
        useContainerParent: true,
        mountStyle: { marginLeft: '8px', marginTop: '4px' }
      }]
    },
    {
      name: 'shopProductTable',
      path: [/^\/app\/discover\/tiktok\/shops\/\d+\/?$/i],
      groups: [{
        items: ['tbody > tr', 'table tbody > tr'],
        imageRoot: TIKTOK_IMAGE_ROOT,
        image: TIKTOK_IMAGE,
        title: TIKTOK_TITLE,
        cell: TIKTOK_CELL,
        useContainerParent: true,
        mountStyle: { marginLeft: '8px', marginTop: '4px' }
      }]
    },
    {
      name: 'dashboardProduct',
      path: [/^\/app\/discover\/tiktok\/shops\/\d+\/?$/i],
      groups: [{
        items: ["a[href*='/app/discover/tiktok/products/'][class*='group'][class*='block']", "a[href*='/app/discover/tiktok/products/'][class*='hover:bg-gray-50']"],
        image: TIKTOK_IMAGE,
        productLink: TIKTOK_LINK,
        title: ["[class*='font-semibold']", "[class*='font-medium']", "[class*='line-clamp']"],
        cell: [],
        mountSelf: true,
        mountStyle: { marginLeft: '0', marginTop: '6px' }
      }]
    },
    {
      name: 'ads',
      path: [/^\/app\/discover\/tiktok\/shops\/\d+\/?$/i],
      groups: [{
        items: ['tbody > tr', 'table tbody > tr'],
        imageRoot: ['td:nth-child(3)'],
        image: ["img[src*='/ttm_product/']", "img[src*='ttm_product'][src*='/p-']", "img[data-src*='/ttm_product/']", "img[srcset*='/ttm_product/']", 'img'],
        productLink: ["td:nth-child(3) a[href*='/app/discover/tiktok/products/']"],
        title: ["td:nth-child(3) a[href*='/app/discover/tiktok/products/']", "td:nth-child(3) [class*='line-clamp']", "td:nth-child(3) [class*='font-semibold']"],
        cell: ['td:nth-child(3)'],
        useContainerParent: true,
        mountStyle: { marginLeft: '8px', marginTop: '4px' }
      }]
    }
  ]
};

/** 飞瓜（抖音榜单） */
const T_FEIGUA = {
  hosts: ['dy.feigua.cn'],
  rules: [{
    name: 'commonList',
    path: [/^#\/spu-rank\/index/i],
    groups: [{
      mountedAttr: 'data-dts-dy-feigua-similar-mounted',
      items: ['.virtual-item-view > .item-border-bottom > .list-row', '.virtual-item-view .list-row', '.list-bd .list-row'],
      image: ['.goods-user-card-wrapper .goods-cover-box img.goods-cover', '.goods-user-card-wrapper .goods-cover-box img[src]', '.goods-user-card-wrapper img.goods-cover'],
      title: ['.goods-user-card-wrapper .goods-user-info', ".goods-user-card-wrapper a[href*='goods-detail']", ".goods-user-card-wrapper a[href*='goods']"],
      cell: ['.goods-user-card-wrapper', '.col_item:first-child'],
      useContainerParent: true
    }]
  }]
};

/** 美客多（Mercado Libre，拉美） */
const T_MERCADOLIBRE = {
  hosts: ['mercadolibre.com', 'mercadolivre.com.br', 'mercadolibre.com.mx', 'mercadolibre.com.co', 'mercadolibre.com.ar', 'mercadolibre.cl'],
  rules: [
    {
      name: 'home',
      path: [/^\/?$/i],
      groups: [
        {
          items: ['.andes-carousel-snapped__slide .poly-card', '.poly-card'],
          image: ['.poly-card__portada img.poly-component__picture', 'img.poly-component__picture', 'img[srcset]', 'img'],
          container: ['.poly-card__content', '.poly-card'],
          useCardFallback: true
        },
        {
          items: ['.andes-carousel-snapped__slide .dynamic-carousel__item-container', '.dynamic-carousel__item-container'],
          image: ['img.dynamic-carousel__img', 'img[srcset]', 'img'],
          container: ['.dynamic-carousel__item-content', '.dynamic-carousel__item-container'],
          useCardFallback: true
        }
      ]
    },
    {
      name: 'list',
      path: [/^\/c\/.+/i, /^\/(tienda|loja|pagina)\/[^/]+/i, /^\/_Container_/i],
      groups: [
        {
          items: ['ol.ui-search-layout>li.ui-search-layout__item', 'ol.ui-search-layout li.ui-search-layout__item', 'li.ui-search-layout__item'],
          image: ['.poly-card__portada img.poly-component__picture', 'img.poly-component__picture', '.ui-search-result-image__element img', 'img[srcset]', 'img'],
          container: ['.poly-card__content', '.ui-search-result__content']
        },
        {
          items: ['.andes-carousel-snapped__slide .poly-card', '.ui-recommendations-carousel-snapped__slide .poly-card', '.poly-card'],
          image: ['.poly-card__portada img.poly-component__picture', 'img.poly-component__picture', 'img[srcset]', 'img'],
          container: ['.poly-card__content', '.poly-card'],
          useCardFallback: true
        }
      ]
    },
    {
      name: 'detail',
      path: [/\/p\/[A-Z]{2,4}\d+$/i, /\/up\/[A-Z0-9]+$/i, /^\/[A-Z]{2,4}-\d+.*_JM$/i, /articulo/],
      detail: {
        title: ['div.ui-pdp-header__title-container .ui-pdp-title', '.ui-pdp-title'],
        image: ['.ui-pdp-gallery__figure__image', '.ui-pdp-gallery img']
      }
    }
  ]
};

/** 剩余站点：反编译里由同一套 mounted 逻辑驱动，但规则表是空/通用，用兜底卡片规则 */
const T_GENERIC = {
  hosts: ['52dsy.com', 'jp0663.com', 'chinagoods.com', 'yiwugo.com', 'vip.com', 'chuhaijiang.com', 'fastmoss.com', 'cc.oceanengine.com', 'pipiads.com', 'kalodata.com', 'shein.com'],
  rules: [{
    name: 'auto',
    path: [],
    groups: [{
      items: ['[data-role="offer-tile"]', '.product-card', '.goods-item', '.poly-card', 'li.ui-search-layout__item', 'article'],
      image: ['img[srcset]', 'img[data-src]', 'img[data-lazy]', 'img[src]', 'img'],
      useCardFallback: true
    }]
  }]
};

export const SIMILAR_TABLES = [T_ALLEGRO, T_CHANMAMA, T_TIKTOK, T_FEIGUA, T_MERCADOLIBRE, T_GENERIC];

/* ------------------------------------------------------------------ */
/* 挂载引擎 —— 对应反编译里的 or() / sr / cr()                          */
/* ------------------------------------------------------------------ */

/** 从多选择器里取第一个命中元素（we.g） */
function firstOf(root, selectors) {
  for (const sel of selectors || []) {
    try {
      const el = root.querySelector(sel);
      if (el) return el;
    } catch (e) { /* 非法选择器忽略 */ }
  }
  return null;
}

/** 多选择器 querySelectorAll 去重（we.h） */
function allOf(root, selectors) {
  const out = [];
  for (const sel of selectors || []) {
    try {
      root.querySelectorAll(sel).forEach((el) => { if (!out.includes(el)) out.push(el); });
    } catch (e) { /* 非法选择器忽略 */ }
  }
  return out;
}

/** 取图片地址（ir）：srcset 要取第一个候选 */
function imgUrl(el) {
  if (!el) return '';
  const raw = el.currentSrc || el.src || el.getAttribute('src') || el.getAttribute('data-src') ||
    el.getAttribute('data-lazy') || el.getAttribute('data-original') || el.getAttribute('srcset') || '';
  if (!raw) return '';
  const first = raw.split(',')[0].trim().split(/\s+/)[0];
  return first.startsWith('//') ? 'https:' + first : first;
}

/** 判断 host（we.c）：支持「域名/路径」组合，如 chanmama.com/promotionRank */
function hostMatch(host, href, hosts) {
  const u = href || location.href;
  return hosts.some((h) => {
    if (h.includes('/')) return u.includes(h);
    return host === h || host.endsWith('.' + h);
  });
}

/** 路径匹配（we.e）：正则数组，空数组视为通过 */
function pathMatch(pathname, regs) {
  if (!regs || !regs.length) return true;
  return regs.some((re) => re.test(pathname));
}

/** 创建按钮（rr）——用原生 DOM，去掉 Vue 依赖 */
function makeButton(imgSrc) {
  const a = document.createElement('a');
  a.className = MOUNT.slice(1);
  a.href = 'https://puhuo.huitun.com/goods_restock?imgUrl=' + encodeURIComponent(imgSrc);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.title = '同款货源 · 一键铺货';
  a.textContent = '同款';
  Object.assign(a.style, {
    position: 'relative', zIndex: '10', marginTop: '5px',
    display: 'inline-flex', alignItems: 'center', gap: '3px',
    padding: '2px 7px', borderRadius: '3px',
    background: 'linear-gradient(135deg,#ff6a00,#ee0979)',
    color: '#fff', fontSize: '12px', lineHeight: '18px',
    textDecoration: 'none', cursor: 'pointer', whiteSpace: 'nowrap'
  });
  return a;
}

/**
 * 卡片型挂载（or）
 * 对应反编译：groups.forEach → allOf(items) → 去重 → image → container → append
 */
function mountGroups(rule) {
  let count = 0;
  for (const g of rule.groups || []) {
    const cards = allOf(document, g.items);
    for (const card of cards) {
      // 去重：已挂过就跳过（mounted 选择器或挂载属性）
      if (g.mountedAttr && card.getAttribute(g.mountedAttr)) continue;
      if (!g.mountedAttr && card.querySelector(MOUNT)) continue;

      const scope = g.imageRoot && g.imageRoot.length ? (firstOf(card, g.imageRoot) || card) : card;
      const src = imgUrl(firstOf(scope, g.image));
      if (!src) continue;

      let host = null;
      if (g.mountSelf) {
        host = card;
      } else {
        let c = g.container && g.container.length ? firstOf(card, g.container) : null;
        if (c && g.useContainerParent && c.parentElement) c = c.parentElement;
        if (!c && g.useCardFallback) c = card;
        if (!c) continue;
        host = c;
      }

      const btn = makeButton(src);
      if (g.mountStyle) Object.assign(btn.style, g.mountStyle);
      if (g.mountedAttr) card.setAttribute(g.mountedAttr, '1');
      host.appendChild(btn);
      if (g.raiseContainerLayer) {
        host.style.position = host.style.position || 'relative';
        host.style.zIndex = host.style.zIndex || '10';
      }
      count++;
    }
  }
  return count;
}

/** 详情型挂载（sr.detail）：标题旁边插按钮 */
function mountDetail(rule) {
  const t = rule.detail;
  if (!t || document.querySelector(MOUNT)) return 0;
  const title = firstOf(document, t.title || []);
  const src = imgUrl(firstOf(document, t.image || []));
  if (!title || !src) return 0;
  const btn = makeButton(src);
  Object.assign(btn.style, { marginLeft: '10px', marginRight: '10px', height: '20px' });
  title.appendChild(btn);
  return 1;
}

/** 入口：按 host + path 选规则并执行（cr） */
export function runSimilar() {
  try {
    const host = location.hostname;
    const href = location.href;
    const path = location.pathname + (location.hash || '');
    let total = 0;
    for (const table of SIMILAR_TABLES) {
      if (!hostMatch(host, href, table.hosts)) continue;
      for (const rule of table.rules) {
        if (!pathMatch(path, rule.path)) continue;
        total += rule.detail ? mountDetail(rule) : mountGroups(rule);
      }
    }
    return total;
  } catch (e) {
    return 0;
  }
}

/** MutationObserver：异步渲染的站点需要补挂 */
let observer = null;
export function watchSimilar() {
  if (observer) return;
  runSimilar();
  let timer = null;
  observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => runSimilar(), 400);
  });
  observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
}
