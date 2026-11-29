/**
 * ui/shoprank.js —— 店铺榜单
 *
 * 销量榜 / 收藏榜 / 新品榜三个视图，数据来源是店铺页商品列表
 * （`https://shop<id>.taobao.com/search.htm`，走 background 带 referer 抓，
 *  绕开页面侧 CORS）。店铺页需要登录、或返回 SPA 空壳时，会显示空态与
 *  「打开店铺页」按钮，不会拿假数据凑数。
 *
 * 口径说明：原版那三列是近 30 天的「收藏 / 付款 / 感兴趣」，
 * 属于服务端聚合数据；这里给的是页面能看到的累计值，表头会标「累计」。
 */
import { callBackground, callMtop } from '../core/util.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TABS = [
  { k: 'sold', label: '销量榜' },
  { k: 'fav', label: '收藏榜' },
  { k: 'new', label: '新品榜' }
];

function parseShopHtml(html, base) {
  const out = [];
  const seen = new Set();
  const re = /item\.htm\?[^"'#]*?id=(\d+)/g;
  let m;
  while ((m = re.exec(html))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, title: '', price: '', pic: '', url: `${base}/item.htm?id=${id}` });
  }
  return out;
}

/* 从一段 HTML 里按 item id 就近抠标题/价格/图（店铺页结构经常变，尽量宽松） */
function enrich(html, list) {
  for (const it of list) {
    const at = html.indexOf(it.id);
    if (at < 0) continue;
    const seg = html.slice(Math.max(0, at - 1200), at + 1200);
    const pic = seg.match(/(?:src|data-src)="(\/\/[^"]+\.(?:jpg|png|webp)[^"]*)"/i);
    if (pic) it.pic = pic[1].startsWith('//') ? `https:${pic[1]}` : pic[1];
    const price = seg.match(/(?:￥|¥|price["':\s]{1,4})(\d+(?:\.\d+)?)/i);
    if (price) it.price = price[1];
    const title = seg.match(/title="([^"]{6,80})"/);
    if (title) it.title = title[1];
  }
  return list;
}

export async function openShopRank({ shop, adapter, toast, onClose }) {
  const old = document.getElementById('dts_shoprank_mask');
  if (old) old.remove();

  const host = adapter && adapter.hosts ? '' : '';
  const shopUrl = (shop && shop.shopUrl) || '';
  const mask = document.createElement('div');
  mask.id = 'dts_shoprank_mask';
  mask.innerHTML = `
    <div class="dts-sr">
      <header class="dts-sr-hd">
        <div class="dts-sr-title">
          <b>${esc((shop && shop.shopName) || '店铺榜单')}</b>
          <span class="dts-sr-sub">数据来自店铺商品列表 · 累计口径</span>
        </div>
        <button class="dts-sr-refresh" title="重新抓取">刷新</button>
        <button class="dts-sr-close" title="关闭">✕</button>
      </header>
      <nav class="dts-sr-tabs">
        ${TABS.map((t, i) => `<button class="dts-sr-tab ${i === 0 ? 'on' : ''}" data-tab="${t.k}">${t.label}</button>`).join('')}
      </nav>
      <div class="dts-sr-body"><div class="dts-sr-loading">正在读取店铺商品…</div></div>
      <footer class="dts-sr-ft">
        ${shopUrl ? `<a class="sp-btn sp-btn--secondary" href="${esc(shopUrl)}" target="_blank" rel="noreferrer">打开店铺页</a>` : ''}
        <button class="sp-btn sp-btn--primary" data-act="close">关闭</button>
      </footer>
    </div>`;

  document.documentElement.appendChild(mask);
  const body = mask.querySelector('.dts-sr-body');
  const state = { tab: 'sold', items: [], loading: false };

  const close = () => {
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);

  async function load() {
    if (state.loading) return;
    state.loading = true;
    body.innerHTML = '<div class="dts-sr-loading">正在读取店铺商品…</div>';
    const base = (shopUrl || '').replace(/\/+$/, '');
    if (!base) {
      body.innerHTML = '<div class="dts-sr-empty">没拿到店铺地址，无法列出店铺商品。</div>';
      state.loading = false;
      return;
    }
    try {
      const r = await callBackground('FetchRequest', {
        url: `${base}/search.htm`,
        options: { method: 'GET' },
        responseType: 'text',
        referer: `${location.protocol}//${location.host}/`,
        timeout: 20000
      }, 26000);
      const html = (r && r.data) || '';
      if (!html || r.success === false) throw new Error((r && r.error) || '店铺页抓取失败');
      let list = parseShopHtml(html, base);
      list = enrich(html, list).slice(0, 40);
      if (!list.length) {
        body.innerHTML = `<div class="dts-sr-empty">
          店铺页没有返回商品列表（需要登录店铺页，或用了 SPA 空壳）。<br />
          <span>可点下面「打开店铺页」人工查看。</span>
        </div>`;
        state.loading = false;
        return;
      }
      state.items = list.map((x) => Object.assign(x, { fav: null, sold: null }));
      renderBody();
      enrichLoop();
    } catch (e) {
      body.innerHTML = `<div class="dts-sr-empty">读取店铺商品失败：${esc(e.message || e)}</div>`;
      if (typeof toast === 'function') toast('店铺榜单读取失败：' + (e.message || e), 'error');
    } finally {
      state.loading = false;
    }
  }

  /* 逐个商品补 收藏 / 已售（mtop 详情接口，仅天猫商品有 favcount） */
  async function enrichLoop() {
    const arr = state.items.slice(0, 10);
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      try {
        const r = await callMtop('mtop.taobao.detail.getdetail', '6.0', { itemNumId: it.id }, 8000);
        const item = r && r.data && r.data.data && r.data.data.item;
        if (item) {
          if (item.favcount != null) it.fav = String(item.favcount);
          if (item.sold != null) it.sold = String(item.sold);
        }
      } catch (e) {
        /* 单个失败不影响整表 */
      }
      renderBody();
      await new Promise((res) => setTimeout(res, 120));
    }
  }

  function sortItems() {
    const arr = state.items.slice();
    if (state.tab === 'fav') arr.sort((a, b) => (Number(b.fav) || 0) - (Number(a.fav) || 0));
    if (state.tab === 'sold') arr.sort((a, b) => (Number(b.sold) || 0) - (Number(a.sold) || 0));
    if (state.tab === 'new') arr.reverse();
    return arr;
  }

  function renderBody() {
    const arr = sortItems();
    body.innerHTML = `
      <table class="dts-sr-table">
        <thead>
          <tr>
            <th class="c-rank">排名</th>
            <th class="c-item">商品信息</th>
            <th class="c-price">价格</th>
            <th class="c-num">收藏</th>
            <th class="c-num">付款</th>
            <th class="c-act">操作</th>
          </tr>
        </thead>
        <tbody>
          ${arr.map((it, i) => `
            <tr>
              <td class="c-rank">${i + 1}</td>
              <td class="c-item">
                <div class="dts-sr-good">
                  ${it.pic ? `<img src="${esc(it.pic)}" referrerpolicy="no-referrer" alt="" />` : '<span class="dts-sr-noimg"></span>'}
                  <div class="dts-sr-goodinfo">
                    <a href="${esc(it.url)}" target="_blank" rel="noreferrer">${esc(it.title || '商品 ' + it.id)}</a>
                    <span class="dts-sr-id">${esc(it.id)}</span>
                  </div>
                </div>
              </td>
              <td class="c-price">${it.price ? '¥' + esc(it.price) : '—'}</td>
              <td class="c-num">${it.fav == null ? '—' : esc(it.fav)}</td>
              <td class="c-num">${it.sold == null ? '—' : esc(it.sold)}</td>
              <td class="c-act"><a href="${esc(it.url)}" target="_blank" rel="noreferrer">查看</a></td>
            </tr>`).join('')}
        </tbody>
      </table>
      <div class="dts-sr-tip">共 ${arr.length} 个商品。收藏 / 付款为累计口径，需逐个商品详情接口才能拿到，当前列表不请求。</div>`;
  }

  mask.addEventListener('click', (e) => {
    if (e.target === mask || e.target.closest('.dts-sr-close') || e.target.closest('[data-act="close"]')) return close();
    if (e.target.closest('.dts-sr-refresh')) return load();
    const tab = e.target.closest('.dts-sr-tab');
    if (tab) {
      mask.querySelectorAll('.dts-sr-tab').forEach((b) => b.classList.toggle('on', b === tab));
      state.tab = tab.dataset.tab;
      if (state.items.length) renderBody();
      return;
    }
  });

  load();
  return { close };
}
