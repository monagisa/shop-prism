/**
 * ui/shoprank.js —— 店铺榜单（接口优先 + HTML 兜底 + XLSX/CSV 导出）
 *
 * 销量榜 / 收藏榜 / 新品榜三个视图：
 *   · 淘宝/天猫：优先调用 mtop.taobao.shop.simple.item.fetch（结构化 JSON，不惧 SPA 空壳），
 *     失败后自动降级为 background 抓取店铺 search.htm 解析
 *   · 京东/1688：抓取店铺首页 HTML 解析商品卡片
 *   · 支持一键导出当前榜单为 XLSX 或 CSV
 */
import { callBackground, callMtop, safeName } from '../core/util.js';
import { downloadText } from '../core/downloader.js';
import { downloadXlsx } from '../core/xlsx.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TABS = [
  { k: 'sold', label: '销量榜', sort: 'sale-desc' },
  { k: 'fav', label: '收藏榜', sort: 'collect' },
  { k: 'new', label: '新品榜', sort: 'new' }
];

function normalizeUrl(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  return s.startsWith('//') ? 'https:' + s : s;
}

/** 淘宝/天猫接口直取店铺商品（mtop.taobao.shop.simple.item.fetch） */
async function fetchTaobaoShopApi(sellerId, sort) {
  if (!sellerId) return [];
  const r = await callMtop('mtop.taobao.shop.simple.item.fetch', '1.0', {
    sellerId: String(sellerId),
    pageSize: 30,
    currentPage: 1,
    sort: sort || 'sale-desc'
  }, 10000);
  const d = r && r.ok && r.data && r.data.data;
  const list = (d && (d.itemsArray || d.items || d.list)) || [];
  if (!Array.isArray(list) || !list.length) return [];

  return list.map((it) => {
    const id = String(it.auctionId || it.itemId || it.nid || it.id || '');
    return {
      id,
      title: String(it.title || it.rawTitle || '').trim(),
      price: String(it.salePrice || it.price || it.reservePrice || '').replace(/[¥￥]/g, '').trim(),
      pic: normalizeUrl(it.picUrl || it.pic || it.imgUrl || ''),
      url: id ? `https://item.taobao.com/item.htm?id=${id}` : normalizeUrl(it.itemUrl || ''),
      fav: it.favcount != null ? String(it.favcount) : null,
      sold: it.totalSoldQuantity != null
        ? String(it.totalSoldQuantity)
        : (it.sold != null ? String(it.sold) : null)
    };
  }).filter((x) => x.id);
}

/** 通用 HTML 兜底解析（兼容淘宝 / 京东 / 1688 店铺页） */
function parseShopHtml(html, base, platformKey) {
  const out = [];
  const seen = new Set();
  const re = platformKey === 'jd'
    ? /item\.jd\.com\/(\d{6,})\.html/g
    : platformKey === 'ali1688'
      ? /detail\.1688\.com\/offer\/(\d{6,})\.html/g
      : /item\.htm\?[^"'#]*?id=(\d+)/g;

  let m;
  while ((m = re.exec(html))) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const url = platformKey === 'jd'
      ? `https://item.jd.com/${id}.html`
      : platformKey === 'ali1688'
        ? `https://detail.1688.com/offer/${id}.html`
        : `${base}/item.htm?id=${id}`;
    out.push({ id, title: '', price: '', pic: '', url, fav: null, sold: null });
  }
  return out;
}

function enrichFromHtml(html, list) {
  for (const it of list) {
    const at = html.indexOf(it.id);
    if (at < 0) continue;
    const seg = html.slice(Math.max(0, at - 1200), at + 1200);
    const pic = seg.match(/(?:src|data-src|data-lazy-img)="((?:https?:)?\/\/[^"]+\.(?:jpg|png|webp)[^"]*)"/i);
    if (pic) it.pic = normalizeUrl(pic[1]);
    const price = seg.match(/(?:￥|¥|price["':\s]{1,4})(\d+(?:\.\d+)?)/i);
    if (price) it.price = price[1];
    const title = seg.match(/(?:title|alt)="([^"]{6,80})"/);
    if (title) it.title = title[1];
  }
  return list;
}

export async function openShopRank({ shop, adapter, toast, onClose }) {
  const old = document.getElementById('dts_shoprank_mask');
  if (old) old.remove();

  const platformKey = (adapter && (adapter.key || adapter.platformKey)) || 'taobao';
  const shopUrl = (shop && shop.shopUrl) || '';
  const shopId = (shop && shop.shopId) || '';

  const mask = document.createElement('div');
  mask.id = 'dts_shoprank_mask';
  mask.innerHTML = `
    <div class="dts-sr">
      <header class="dts-sr-hd">
        <div class="dts-sr-title">
          <b>${esc((shop && shop.shopName) || '店铺榜单')}</b>
          <span class="dts-sr-sub" id="dts-sr-sub">接口优先 · 累计口径</span>
        </div>
        <button class="dts-sr-refresh" title="重新抓取">刷新</button>
        <button class="dts-sr-close" title="关闭">✕</button>
      </header>
      <nav class="dts-sr-tabs">
        ${TABS.map((t, i) => `<button class="dts-sr-tab ${i === 0 ? 'on' : ''}" data-tab="${t.k}">${t.label}</button>`).join('')}
      </nav>
      <div class="dts-sr-body"><div class="dts-sr-loading">正在读取店铺商品…</div></div>
      <footer class="dts-sr-ft">
        <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="export-csv" disabled>导出 CSV</button>
        <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="export-xlsx" disabled>导出 XLSX</button>
        <span style="flex:1"></span>
        ${shopUrl ? `<a class="sp-btn sp-btn--secondary sp-btn--sm" href="${esc(shopUrl)}" target="_blank" rel="noreferrer">打开店铺页</a>` : ''}
        <button class="sp-btn sp-btn--primary sp-btn--sm" data-act="close">关闭</button>
      </footer>
    </div>`;

  document.documentElement.appendChild(mask);
  const body = mask.querySelector('.dts-sr-body');
  const subEl = mask.querySelector('#dts-sr-sub');
  const btnCsv = mask.querySelector('[data-act="export-csv"]');
  const btnXlsx = mask.querySelector('[data-act="export-xlsx"]');
  const state = { tab: 'sold', items: [], loading: false, source: '' };

  const close = () => {
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);

  function syncExportBtns() {
    const empty = !state.items.length;
    if (btnCsv) btnCsv.disabled = empty;
    if (btnXlsx) btnXlsx.disabled = empty;
  }

  async function load() {
    if (state.loading) return;
    state.loading = true;
    body.innerHTML = '<div class="dts-sr-loading">正在读取店铺商品…</div>';
    syncExportBtns();

    try {
      let list = [];
      /* 1. 淘宝/天猫优先走 mtop 店铺商品接口 */
      if (platformKey === 'taobao' && shopId) {
        const curTab = TABS.find((t) => t.k === state.tab) || TABS[0];
        try {
          list = await fetchTaobaoShopApi(shopId, curTab.sort);
          if (list.length) state.source = 'mtop 店铺接口';
        } catch (e) { /* 降级到 HTML */ }
      }

      /* 2. 降级：抓取店铺页 HTML */
      if (!list.length) {
        const base = (shopUrl || '').replace(/\/+$/, '');
        if (!base) {
          body.innerHTML = '<div class="dts-sr-empty">未拿到店铺地址或店铺 ID，无法读取店铺榜单。</div>';
          state.loading = false;
          return;
        }
        const targetUrl = platformKey === 'taobao' ? `${base}/search.htm` : base;
        const r = await callBackground('FetchRequest', {
          url: targetUrl,
          options: { method: 'GET' },
          responseType: 'text',
          referer: `${location.protocol}//${location.host}/`,
          timeout: 20000
        }, 26000);
        const html = (r && r.data) || '';
        if (!html || r.success === false) throw new Error((r && r.error) || '店铺页抓取失败');
        list = enrichFromHtml(html, parseShopHtml(html, base, platformKey)).slice(0, 40);
        state.source = '店铺页解析';
      }

      if (!list.length) {
        body.innerHTML = `<div class="dts-sr-empty">
          店铺页未返回可解析的商品列表（可能需要先在店铺页登录，或页面为动态渲染）。<br />
          <span>可点击下方「打开店铺页」，进入列表页后自动使用「商品列表面板」抓取。</span>
        </div>`;
        state.loading = false;
        syncExportBtns();
        return;
      }

      state.items = list;
      if (subEl) subEl.textContent = `${state.source} · 共 ${list.length} 个商品`;
      renderBody();
      syncExportBtns();
      if (platformKey === 'taobao' && state.source !== 'mtop 店铺接口') enrichLoop();
    } catch (e) {
      body.innerHTML = `<div class="dts-sr-empty">读取店铺商品失败：${esc(e.message || e)}</div>`;
      if (typeof toast === 'function') toast('店铺榜单读取失败：' + (e.message || e), 'error');
    } finally {
      state.loading = false;
    }
  }

  async function enrichLoop() {
    const arr = state.items.slice(0, 10);
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      if (it.fav != null && it.sold != null) continue;
      try {
        const r = await callMtop('mtop.taobao.detail.getdetail', '6.0', { itemNumId: it.id }, 8000);
        const item = r && r.data && r.data.data && r.data.data.item;
        if (item) {
          if (item.favcount != null) it.fav = String(item.favcount);
          if (item.sold != null) it.sold = String(item.sold);
        }
      } catch (e) { /* 单个失败忽略 */ }
      if (!document.getElementById('dts_shoprank_mask')) return;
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
      <div class="dts-sr-tip">共 ${arr.length} 个商品 · 数据来源：${esc(state.source || '店铺列表')}</div>`;
  }

  mask.addEventListener('click', async (e) => {
    if (e.target === mask || e.target.closest('.dts-sr-close') || e.target.closest('[data-act="close"]')) return close();
    if (e.target.closest('.dts-sr-refresh')) return load();

    const tab = e.target.closest('.dts-sr-tab');
    if (tab) {
      mask.querySelectorAll('.dts-sr-tab').forEach((b) => b.classList.toggle('on', b === tab));
      state.tab = tab.dataset.tab;
      if (platformKey === 'taobao' && shopId) return load();
      if (state.items.length) renderBody();
      return;
    }

    if (e.target.closest('[data-act="export-csv"]')) {
      const arr = sortItems();
      const head = ['排名', '商品ID', '标题', '价格', '收藏', '付款', '主图', '链接'];
      const rows = arr.map((it, i) => [i + 1, it.id, it.title, it.price, it.fav || '', it.sold || '', it.pic, it.url]);
      const csv = [head, ...rows].map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      await downloadText(csv, `${safeName((shop && shop.shopName) || '店铺榜单', 30)}_${state.tab}.csv`, 'text/csv;charset=utf-8');
      if (toast) toast(`已导出 ${arr.length} 条榜单（CSV）`, 'success');
      return;
    }

    if (e.target.closest('[data-act="export-xlsx"]')) {
      const arr = sortItems();
      const head = ['排名', '商品ID', '标题', '价格', '收藏', '付款', '主图', '链接'];
      const rows = arr.map((it, i) => [i + 1, it.id, it.title, it.price, it.fav || '', it.sold || '', it.pic, it.url]);
      await downloadXlsx(head, rows, `${safeName((shop && shop.shopName) || '店铺榜单', 30)}_${state.tab}.xlsx`);
      if (toast) toast(`已导出 ${arr.length} 条榜单（XLSX）`, 'success');
    }
  });

  load();
  return { close };
}
