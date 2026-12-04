/**
 * ui/panel.js —— 商品详情面板（#dts_item）
 * 布局：右侧固定、可折叠、可拖动；商品信息 + 图片勾选 + 一键打包 + 下载任务弹窗 + 设置。
 */
import { toast, addPreZero, safeName } from '../core/util.js';
import { downloadFiles, downloadText } from '../core/downloader.js';
import { openTaskModal } from './modal.js';
import { openPreview } from './preview.js';

import {
  loadSettings, saveSettings, resetSettings,
  loadState, saveState, loadChecks, saveChecks
} from '../core/store.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* 数值后面补单位：已有同单位就不重复加 */
const withUnit = (v, unit) => {
  if (v == null) return '';
  const s = String(v).trim();
  if (!s || s === '—') return s;
  if (s.endsWith(unit)) return s;
  /* 已经带了别的单位就别硬拼：兜底会把「已售 367件」塞进付款人数，
     再追加「人」就变成「367件人」 */
  if (/[件人万千个台套单笔次]$/.test(s)) return s;
  return `${s}${unit}`;
};
/* 数值类字段用品牌蓝，文字类字段保持墨色 */
const isNumVal = (v) => /^[¥￥\d]/.test(String(v == null ? '' : v).trim());
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};

const GROUPS = [
  { key: 'pic', label: '主图', icon: '🖼' },
  { key: 'vid', label: '主图视频', icon: '🎬' },
  { key: 'sku', label: 'SKU图', icon: '🏷' },
  { key: 'desc', label: '详情图', icon: '📄' }
];

/* 品牌图标：棱镜 + 分光（与 icons/ 同源，内联 SVG 才能在页面里任意缩放） */
const MARK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.4 4 18.8h16L12 4.4Z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M1.4 11.7h4.9" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M14.9 9.7 22.5 5.6" stroke="#ffdf8a" stroke-width="1.7" stroke-linecap="round"/><path d="M16.2 11.9h6.3" stroke="#9bf0be" stroke-width="1.7" stroke-linecap="round"/><path d="M17.4 14.1 22.5 18.2" stroke="#ffb3b3" stroke-width="1.7" stroke-linecap="round"/></svg>`;

/* 工具箱：对齐原版详情页的三行工具条（商品 / 店铺 / 下载）。
 * 能纯前端做的直接跑；依赖服务端的（店铺档案、榜单、车图库、AI 系列）
 * 标成 off 状态并在 tooltip 里写明原因，不装作能用。 */
const TOOLS = [
  {
    name: '商品',
    items: [
      { k: 'split-title', label: '标题拆词' },
      { k: 'export', label: '商品数据' },
      { k: 'hide-item', label: '解除商品隐藏', need: '需服务端接口，纯前端拿不到' }
    ]
  },
  {
    name: '店铺',
    items: [
      { k: 'open-shop', label: '店铺首页' },
      { k: 'shop-profile', label: '店铺档案' },
      { k: 'shop-rank', label: '店铺榜单' },
      { k: 'shop-new', label: '店铺上新', need: '需服务端数据，本版未接入' }
    ]
  },
  {
    name: '分析',
    items: [
      { k: 'rate-analysis', label: '评价分析' },
      { k: 'shop-analysis', label: '市场分析', need: '需服务端数据，本版未接入' },
      { k: 'rank-query', label: '排名查询', need: '需服务端数据，本版未接入' }
    ]
  }
];

export async function mountPanel(adapter) {
  if (document.getElementById('dts_item')) return;

  const settings = loadSettings();
  const savedState = loadState();
  const state = {
    collapse: !!savedState.collapse,
    top: typeof savedState.top === 'number' ? savedState.top : 120,
    active: GROUPS.some((g) => g.key === savedState.active) ? savedState.active : 'pic',
    sections: Object.assign({ info: true, tools: true, media: true }, savedState.sections || {}),
    showSettings: false,
    data: null,
    loading: false,
    busy: false,
    checked: {},          // { pic: Set, vid: Set, sku: Set, desc: Set }
    itemId: ''
  };

  /* ---------- 面板骨架 ---------- */
  const root = el('div');
  root.id = 'dts_item';
  if (state.collapse) root.classList.add('is-collapse');
  root.innerHTML = `
    <div class="dts-wrap">
      <div class="top">
        <div class="brand">
          <span class="logo">${MARK}</span>
          <span class="name">ShopPrism</span>
        </div>
        <div class="ops">
          <span class="op act-refresh" title="重新采集"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.1 8a5.1 5.1 0 1 1-1.55-3.63" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M13.3 2.7v2.9h-2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <span class="op act-settings" title="设置"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.4 5.2h11.2M2.4 10.8h11.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="6" cy="5.2" r="1.8" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="10.2" cy="10.8" r="1.8" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></span>
          <span class="op act-collapse" title="折叠"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.6 3.6 5.2 8l4.4 4.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        </div>
      </div>
      <div class="collapsed-bar">
        <span class="ball act-expand" title="展开面板">${MARK}</span>
        <span class="ball act-refresh" title="刷新"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.1 8a5.1 5.1 0 1 1-1.55-3.63" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M13.3 2.7v2.9h-2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
      </div>
      <div class="bottom"></div>
    </div>`;
  document.documentElement.appendChild(root);
  const bottom = root.querySelector('.bottom');

  /* ---------- 分组/勾选辅助 ---------- */
  const groupList = (key) => {
    const d = state.data;
    if (!d) return [];
    if (key === 'pic') return d.images || [];
    if (key === 'vid') return d.videos || [];
    if (key === 'sku') return (d.skus || []).map((s) => s.url);
    if (key === 'desc') return d.descImages || [];
    return [];
  };
  const groupLabel = (key) => (GROUPS.find((g) => g.key === key) || {}).label || '';

  function ensureChecked() {
    GROUPS.forEach((g) => {
      const list = groupList(g.key);
      const prev = state.checked[g.key];
      if (prev && prev.size !== undefined && prev.__len === list.length) return;
      const restored = loadChecks(state.itemId) || {};
      const set = new Set();
      const white = restored[g.key];
      if (Array.isArray(white) && white.length) {
        const idxSet = new Set(white);
        list.forEach((u, i) => { if (idxSet.has(i)) set.add(i); });
      } else {
        list.forEach((u, i) => set.add(i));
      }
      set.__len = list.length;
      state.checked[g.key] = set;
    });
  }
  function persistChecked() {
    const out = {};
    GROUPS.forEach((g) => { out[g.key] = Array.from(state.checked[g.key] || []); });
    saveChecks(state.itemId, out);
  }
  const checkedList = (key) => {
    const set = state.checked[key] || new Set();
    return groupList(key).filter((u, i) => set.has(i));
  };

  /* ---------- 渲染 ---------- */
  function renderSkeleton() {
    bottom.innerHTML = `
      <div class="sec">
        <div class="sec-hd"><span class="title">商品信息</span></div>
        <div class="sec-bd">
          <div class="skeleton w80"></div>
          <div class="skeleton w60"></div>
          <div class="skeleton w70"></div>
          <div class="skeleton w50"></div>
        </div>
      </div>
      <div class="footer-note">正在解析当前页面…</div>`;
  }

  /* ---------------- 工具箱的分发 ---------------- */
  function splitTitle(title) {
    const raw = String(title || '');
    const cleaned = raw.replace(/[【】\[\]（）()《》<>]/g, ' ');
    const parts = cleaned.split(/[\s,，、/|+&·—\-~!！?？:：;；"'“”]+/).map((s) => s.trim()).filter((s) => s.length >= 2);
    const words = [];
    for (const p of parts) {
      if (/^[\d.]+$/.test(p)) continue;
      if (p.length > 8) {
        /* 长片段再按常见规格词切一刀 */
        const sub = p.split(/(?=（?\d)|(?=加厚|加绒|新款|冬季|夏季|男女|同款|大码|特价)/).filter(Boolean);
        sub.forEach((s) => s.length >= 2 && words.push(s));
      } else {
        words.push(p);
      }
    }
    return [...new Set(words)];
  }

  /* 打开「商品评价」大弹窗（原版形态：覆盖在商品页上的大浮层，4 个标签页） */
  async function openRatesPage() {
    const OLD = document.getElementById('dts_rates_mask');
    if (OLD) OLD.remove();

    let tabId = 0;
    try {
      const r = await callBackground('GetCurrentTab');
      tabId = (r && r.data && r.data.id) || 0;
    } catch (e) {
      void e;
    }

    const mask = document.createElement('div');
    mask.id = 'dts_rates_mask';
    mask.innerHTML = `
      <div class="dts-rt-box">
        <iframe class="dts-rt-frame" src="${chrome.runtime.getURL('page/rates.html')}${tabId ? `?tabId=${tabId}` : ''}" frameborder="0"></iframe>
      </div>`;
    document.body.appendChild(mask);

    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      window.removeEventListener('message', onMsg);
      document.removeEventListener('keydown', onKey, true);
      mask.remove();
    };
    const onMsg = (e) => {
      const d = e.data;
      if (d && d.from === 'dts_rates' && d.cmd === 'close') close();
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && document.getElementById('dts_rates_mask')) close();
    };
    mask.addEventListener('click', (e) => {
      if (e.target === mask) close();
    });
    window.addEventListener('message', onMsg);
    document.addEventListener('keydown', onKey, true);
  }

  async function handleTool(k, el) {
    const d = state.data || {};
    const ex = d.extra || {};
    const copy = (txt, msg) => navigator.clipboard
      .writeText(txt)
      .then(() => toast(msg || '已复制', 'success', 1400), () => toast('复制失败', 'error', 1400));

    if (el && el.classList.contains('off')) {
      toast(el.getAttribute('title') || '该功能需要服务端数据，本版未接入', 'warning', 2400);
      return;
    }

    switch (k) {

      case 'split-title': {
        const words = splitTitle(d.title);
        if (!words.length) { toast('标题为空', 'warning', 1400); return; }
        copy(words.join(' '), `已拆出 ${words.length} 个词并复制`);
        return;
      }

      case 'export':
        runExport();
        return;
      case 'shop-profile': {
        const { openShopCard } = await import('./shopcard.js');
        const card = ex.storeCard || {};
        openShopCard({
          shop: Object.assign({}, card, {
            shopName: card.shopName || d.shopName || '',
            shopUrl: card.shopUrl || ex.shopUrl || ''
          })
        });
        return;
      }
      case 'shop-rank': {
        const { openShopRank } = await import('./shoprank.js');
        const card2 = ex.storeCard || {};
        openShopRank({
          shop: { shopName: card2.shopName || d.shopName || '', shopUrl: card2.shopUrl || ex.shopUrl || '' },
          adapter,
          toast
        });
        return;
      }
      case 'open-shop': {
        const u = ex.shopUrl || '';
        if (!u) { toast('没拿到店铺链接', 'warning', 1600); return; }
        window.open(u, '_blank');
        return;
      }

      case 'dl-main': {
        const list = groupList('pic');
        if (!list.length) { toast('暂无主图', 'warning', 1600); return; }
        runDownload('pic', list, '商品主图');
        return;
      }
      case 'sku-preview': {
        const list = groupList('sku');
        if (!list.length) { toast('暂无 SKU 图', 'warning', 1600); return; }
        state.active = 'sku';
        render();
        openPreview({ list, index: 0, label: 'SKU图', onDownload: (u) => runDownload('sku', [u], 'SKU图'), toast });
        return;
      }
      case 'mobile-detail': {
        const id = d.itemId || '';
        if (!id) { toast('没拿到商品 ID', 'warning', 1600); return; }
        const host = location.host;
        let u;
        if (/jd\.com/.test(host)) u = `https://item.m.jd.com/product/${id}.html`;
        else if (/1688\.com/.test(host)) u = `https://m.1688.com/offer/${id}.html`;
        else if (/yangkeduo|pinduoduo/.test(host)) u = `https://mobile.yangkeduo.com/goods.html?goods_id=${id}`;
        else u = `https://item.m.taobao.com/awp/core/detail.htm?id=${id}`;
        copy(u, '手机端链接已复制并打开');
        window.open(u, '_blank');
        return;
      }
      case 'dl-buyer': {
        /* 直接打开「买家秀下载设置」（与原版一致），同时把评价列表也备好 */
        const { openBuyerShowDialog } = await import('./buyershow.js');
        const rates = await import('../core/rate.js');
        let stat = null;
        try {
          const r = await rates.makeRateFetcher(adapter)({ itemId: d.itemId, pageNo: 1, pageSize: 20 });
          stat = r.stat;
        } catch (e) {
          stat = null;
        }
        const pages = Math.min(Number((stat && stat.totalPage) || 1) || 1, 50);
        openBuyerShowDialog({
          adapter,
          data: d,
          totalPages: pages,
          toast,
          zipBase: zipBaseName('买家秀')
        });
        return;
      }
      case 'rate-analysis': {
        await openRatesPage();
        return;
      }

      default:
        toast('功能开发中', 'warning', 1400);
    }
  }

  function render() {
    if (state.showSettings) return renderSettings();
    const d = state.data;
    if (!d) return renderSkeleton();
    ensureChecked();

    const ex = d.extra || {};
    const num = (s) => {
      const m = String(s || '').replace(/,/g, '').match(/[\d.]+/);
      if (!m) return 0;
      let n = parseFloat(m[0]);
      if (/万/.test(String(s))) n *= 10000;
      return n;
    };
    const priceN = num(d.price);
    const soldN = num(ex.sold || d.sales);
    const gmv = priceN && soldN ? Math.round(priceN * soldN) : 0;
    const gmvText = gmv >= 10000 ? `${(gmv / 10000).toFixed(1).replace(/\.0$/, '')} 万` : gmv ? String(gmv) : '';

    /* 只有这三个字段需要「点一下复制」 */
    const COPYABLE = new Set(['宝贝ID', '店铺ID', '店铺']);
    const info = [
      ['店铺', d.shopName, 0],
      ['已售', withUnit(ex.sold || d.sales, '件'), 0],
      ['SKU数', ex.skuCount || '', 0],
      ['销售额约', gmvText, 0],
      ['评价', ex.rateCount || ex.rate, 0, 'rates'],
      ['好评率', ex.favRate || ex.goodRate, 0],
      ['收藏人数', withUnit(ex.collect || ex.favCount, '人'), 0],
      ['月收货人数', withUnit(ex.monthSold || ex.monthlySold, '人'), 0],
      ['问大家人数', withUnit(ex.askCnt || ex.askCount, '个'), 0],
      ['付款人数', withUnit(ex.payCnt || ex.payCount || ex.sold || d.sales, '人'), 1],
      ['宝贝ID', d.itemId, 1],
      ['店铺ID', ex.shopId, 1],
      ['规格', ex.skuProps, 1],
      ['发货地', [ex.deliverFrom, ex.freight].filter(Boolean).join(' · '), 1]
    ].map((r) => [r[0], r[1] == null || r[1] === '' ? '—' : r[1], r[2], r[3]]);

    const counts = {};
    GROUPS.forEach((g) => { counts[g.key] = groupList(g.key).length; });
    const activeList = groupList(state.active);
    const selCount = (state.checked[state.active] || new Set()).size;

    bottom.innerHTML = `
      <div class="sec" data-sec="info">
        <div class="sec-hd">
          <span class="title">商品信息</span>
          <span class="spacer"></span>
          <span class="mini-act act-copy-all" title="复制全部信息">复制</span>
          <span class="arrow ${state.sections.info ? 'open' : ''}">▾</span>
        </div>
        <div class="sec-bd ${state.sections.info ? '' : 'hidden'}">
          <div class="info-title" title="${esc(d.title)}">${esc(d.title || '未获取到标题')}</div>
          <div class="info-grid">
            ${info.map(([k, v, wide, open]) => {
              const canCopy = COPYABLE.has(k);
              return `
              <div class="ig-item ${wide ? 'wide' : ''} ${open ? 'clickable' : ''} ${canCopy ? 'copyable' : ''}" ${open ? `data-open="${open}"` : ''} ${canCopy ? `data-copy="${esc(v)}" title="点击复制：${esc(v)}"` : `title="${esc(v || k)}"`}>
                <span class="ig-k">${k}</span>
                <span class="ig-v ${k === '宝贝ID' || k === '店铺ID' ? 'mono' : isNumVal(v) ? 'num' : ''}">${esc(v)}</span>
                ${open ? '<span class="ig-more">›</span>' : ''}
                ${canCopy ? '<span class="ig-copy">复制</span>' : ''}
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="sec" data-sec="tools">
        <div class="sec-hd">
          <span class="title">工具箱</span>
          <span class="spacer"></span>
          <span class="arrow ${state.sections.tools ? 'open' : ''}">▾</span>
        </div>
        <div class="sec-bd ${state.sections.tools ? '' : 'hidden'}">
          ${TOOLS.map((g) => `
            <div class="tool-row">
              <span class="tool-tag">${g.name}</span>
              <div class="tool-items">
                ${g.items.map((it) => `<span class="tool ${it.need ? 'off' : ''}" data-tool="${it.k}" title="${esc(it.need || it.label)}">${it.label}</span>`).join('')}
              </div>
            </div>`).join('')}
        </div>
      </div>

      <div class="sec" data-sec="media">
        <div class="sec-hd">
          <span class="title">图片下载</span>
          <span class="spacer"></span>
          <span class="mini-act act-check-all">全选</span>
          <span class="mini-act act-check-none">清空</span>
          <span class="arrow ${state.sections.media ? 'open' : ''}">▾</span>
        </div>
        <div class="sec-bd ${state.sections.media ? '' : 'hidden'}">
          <div class="tabs">
            ${GROUPS.map((g) => `
              <div class="tab ${state.active === g.key ? 'on' : ''}" data-group="${g.key}">
                <span class="tab-n">${counts[g.key]}</span>
                <span class="tab-l">${g.label}</span>
              </div>`).join('')}
          </div>

          <div class="sel-bar">
            <span class="sel-info">已选 <b>${selCount}</b> / ${activeList.length}</span>
          </div>

          ${activeList.length ? `
            <div class="grid">
              ${activeList.slice(0, 40).map((u, i) => `
                <div class="cell ${(state.checked[state.active] || new Set()).has(i) ? 'on' : ''}" data-i="${i}" data-url="${esc(u)}">
                  <img src="${esc(u)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" />
                  <span class="seq">${i + 1}</span>
                </div>`).join('')}
            </div>
            ${activeList.length > 40 ? `<div class="footer-note">仅显示前 40 张，共 ${activeList.length} 张（下载会包含全部）</div>` : ''}
          ` : `<div class="empty">该类目暂无图片</div>`}

          <div class="btn-row">
            <button class="btn primary" data-act="download-main" ${state.busy || !counts.pic ? 'disabled' : ''}>一键下载主图</button>
            <button class="btn" data-act="download-sel" ${state.busy || !selCount ? 'disabled' : ''}>下载所选(${selCount})</button>
          </div>
          <div class="btn-row">
            <button class="btn" data-act="download-all" ${state.busy ? 'disabled' : ''}>下载全部</button>
            <button class="btn" data-act="export" ${state.busy ? 'disabled' : ''}>导出信息</button>
          </div>
        </div>
      </div>

      <div class="footer-note">
        页面实时解析 · ShopPrism
        ${settings.packZip ? ' · 打包下载' : ' · 逐张下载'}
      </div>`;
  }

  function renderSettings() {
    const s = settings;
    bottom.innerHTML = `
      <div class="sec">
        <div class="sec-hd">
          <span class="title">下载设置</span>
          <span class="spacer"></span>
          <span class="mini-act act-back">返回</span>
        </div>
        <div class="sec-bd">
          <div class="set-row">
            <span class="set-label">打包成 ZIP</span>
            <span class="switch ${s.packZip ? 'on' : ''}" data-set="packZip"></span>
          </div>
          <div class="set-row">
            <span class="set-label">文件名</span>
            <select class="set-select" data-set="naming">
              <option value="index" ${s.naming === 'index' ? 'selected' : ''}>主图_01</option>
              <option value="title" ${s.naming === 'title' ? 'selected' : ''}>标题_主图_01</option>
            </select>
          </div>
          <div class="set-row">
            <span class="set-label">文件名前缀</span>
            <input class="set-input" data-set="prefix" value="${esc(s.prefix)}" placeholder="可留空" />
          </div>
          <div class="set-row">
            <span class="set-label">进页自动采集</span>
            <span class="switch ${s.autoCollect ? 'on' : ''}" data-set="autoCollect"></span>
          </div>
          <div class="set-row">
            <span class="set-label">下载后关闭弹窗</span>
            <span class="switch ${s.closeAfterDownload ? 'on' : ''}" data-set="closeAfterDownload"></span>
          </div>
          <div class="footer-note">设置保存在本地，只影响本机这个浏览器。</div>
          <div class="btn-row">
            <button class="btn" data-act="reset-settings">恢复默认</button>
            <button class="btn primary" data-act="back">完成</button>
          </div>
        </div>
      </div>`;
  }

  /* ---------- 采集 ---------- */
  async function refresh(silent = false) {
    if (state.loading) return;
    state.loading = true;
    if (!state.data) renderSkeleton();
    try {
      const data = await adapter.extract();
      const prevId = state.itemId;
      state.data = data;
      state.itemId = data.itemId || location.pathname;
      if (prevId !== state.itemId) state.checked = {};
      const total = (data.images || []).length + (data.videos || []).length +
        (data.skus || []).length + (data.descImages || []).length;
      if (!silent) {
        toast(total
          ? `已采集：主图 ${data.images.length} · 视频 ${data.videos.length} · SKU ${data.skus.length} · 详情 ${data.descImages.length}`
          : '未采集到数据，请确认是商品详情页', total ? 'success' : 'warning');
      }
    } catch (e) {
      toast('采集失败：' + ((e && e.message) || e), 'error');
    } finally {
      state.loading = false;
      render();
    }
  }

  /* ---------- 文件名 ---------- */
  function fileNameFor(kind, url, index, total) {
    const d = state.data || {};
    const pad = (n) => addPreZero(n, String(total).length > 1 ? String(total).length : 2);
    let base;
    if (kind === 'pic') base = `主图_${pad(index + 1)}`;
    else if (kind === 'vid') base = `主图视频_${pad(index + 1)}`;
    else if (kind === 'sku') {
      const hit = (d.skus || []).find((s) => s.url === url);
      base = `SKU图_${pad(index + 1)}${hit && hit.name ? '_' + safeName(hit.name, 20) : ''}`;
    } else base = `详情图_${pad(index + 1)}`;

    if (settings.naming === 'title') {
      const t = safeName(d.title || '商品', 30);
      base = `${t}_${base}`;
    }
    if (settings.prefix) base = `${safeName(settings.prefix, 20)}_${base}`;
    return base;
  }

  function buildFiles(kind, list, allList) {
    const all = allList || list;
    return list.map((u) => {
      const idx = all.indexOf(u);
      return { url: u, name: fileNameFor(kind, u, idx >= 0 ? idx : 0, all.length) };
    });
  }

  function zipBaseName(suffixLabel) {
    const d = state.data || {};
    const t = safeName(d.title || '商品', 36);
    const p = d.platform || '';
    const id = d.itemId || '';
    const pre = settings.prefix ? safeName(settings.prefix, 16) + '_' : '';
    return `${pre}${p}_${id}_${t}${suffixLabel ? '-' + suffixLabel : ''}`;
  }

  /* ---------- 下载主流程 ---------- */
  /**
   * 详情图先不打扰用户，静默再采一次（淘宝/天猫走 mtop 接口，不滚动就能拿全）；
   * 只有接口没拿到时，才退化成「自动展开详情区」（滚一下页面，用户不用手动滑）。
   */
  let descTried = false;
  async function ensureDescLoaded(silent) {
    const d = state.data;
    if (!d || (d.descImages || []).length || descTried) return;
    descTried = true;

    // 第一次：等适配器的详情接口（淘宝/天猫走 mtop，不滚页面）
    if (typeof adapter.waitDesc === 'function') {
      if (!silent) toast('正在抓取详情图…', 'info');
      try {
        await adapter.waitDesc();
      } catch (e) { /* ignore */ }
      await refresh(true);
      if ((state.data.descImages || []).length) return;
    }

    // 第二次：自动展开详情区再采
    if (typeof adapter.prepareDesc !== 'function') return;
    if (!silent) toast('正在展开详情区，请稍候…', 'info');
    try {
      await adapter.prepareDesc();
      await refresh(true);
    } catch (e) { /* ignore */ }
  }

  /* 详情接口回来了 → 静默刷新一次，用户什么都不用点 */
  window.addEventListener('dts-desc-ready', () => {
    if (!document.getElementById('dts_item')) return;
    refresh(true);
  });

  async function runDownload(kind, urls, labelOverride) {
    if (kind === 'desc') await ensureDescLoaded();
    const d = state.data;
    if (!d || state.busy) return;
    const allList = groupList(kind);
    const files = buildFiles(kind, urls, allList);
    if (!files.length) return toast('暂无可下载的图片', 'warning');

    const label = labelOverride || groupLabel(kind);
    const modal = openTaskModal({
      title: `下载任务 · ${label}（${files.length}）`,
      files,
      onRetry: (indices) => retryDownload(kind, files, indices, label, modal),
      onClose: () => { if (state.busy) state.busy = false; }
    });

    state.busy = true;
    render();
    try {
      const zipName = zipBaseName(label === '主图' ? '商品主图' : label);
      const res = await downloadFiles(files, {
        zip: settings.packZip || files.length === 1,
        zipName,
        onFile: (i, patch) => modal.updateFile(i, patch),
        onStage: (name, info) => modal.stage(name, info)
      });
      if (res.success) {
        if (res.failed && res.failed.length) toast(`完成 ${res.count} 个，失败 ${res.failed.length} 个`, 'warning');
        else toast(`已下载 ${res.count} 个文件`, 'success');
        if (settings.closeAfterDownload && !(res.failed && res.failed.length)) setTimeout(() => modal.close(), 900);
      } else {
        toast(res.error || '下载失败', 'error');
      }
    } catch (e) {
      toast('下载失败：' + ((e && e.message) || e), 'error');
    } finally {
      state.busy = false;
      render();
    }
  }

  async function retryDownload(kind, files, indices, label, modal) {
    const sub = indices.map((i) => files[i]);
    try {
      const zipName = zipBaseName(label + '-重试');
      await downloadFiles(sub, {
        zip: settings.packZip || sub.length === 1,
        zipName,
        onFile: (i, patch) => modal.updateFile(indices[i], patch),
        onStage: (name, info) => modal.stage(name, info)
      });
      toast('重试完成', 'success');
    } catch (e) {
      toast('重试失败：' + ((e && e.message) || e), 'error');
    }
  }

  async function runDownloadAll() {
    await ensureDescLoaded();
    const d = state.data;
    if (!d || state.busy) return;
    const files = [
      ...buildFiles('pic', d.images || []),
      ...buildFiles('vid', d.videos || []),
      ...buildFiles('sku', (d.skus || []).map((s) => s.url)),
      ...buildFiles('desc', d.descImages || [])
    ];
    if (!files.length) return toast('暂无可下载的图片', 'warning');

    const modal = openTaskModal({
      title: `下载任务 · 全部文件（${files.length}）`,
      files,
      onRetry: (indices) => {
        const sub = indices.map((i) => files[i]);
        downloadFiles(sub, {
          zip: true,
          zipName: zipBaseName('全部文件-重试'),
          onFile: (i, patch) => modal.updateFile(indices[i], patch),
          onStage: (n, info) => modal.stage(n, info)
        }).then(() => toast('重试完成', 'success'));
      }
    });

    state.busy = true;
    render();
    try {
      const res = await downloadFiles(files, {
        zip: true,
        zipName: zipBaseName('全部文件'),
        onFile: (i, patch) => modal.updateFile(i, patch),
        onStage: (n, info) => modal.stage(n, info)
      });
      if (res.success) {
        if (res.failed && res.failed.length) toast(`完成 ${res.count} 个，失败 ${res.failed.length} 个`, 'warning');
        else toast(`已打包 ${res.count} 个文件`, 'success');
        if (settings.closeAfterDownload && !(res.failed && res.failed.length)) setTimeout(() => modal.close(), 900);
      } else {
        toast(res.error || '打包失败', 'error');
      }
    } catch (e) {
      toast('打包失败：' + ((e && e.message) || e), 'error');
    } finally {
      state.busy = false;
      render();
    }
  }

  /* ---------- 导出 ---------- */
  async function runExport() {
    const d = state.data;
    if (!d) return;
    const header = ['平台', '商品ID', '商品标题', '店铺名称', '价格', '销量', '类目', '商品链接',
      '主图数', '主图视频数', 'SKU图数', '详情图数', '主图链接', 'SKU图链接', '详情图链接'];
    const row = [
      d.platform, d.itemId, d.title, d.shopName, d.price, d.sales, d.category, d.url,
      (d.images || []).length, (d.videos || []).length, (d.skus || []).length, (d.descImages || []).length,
      (d.images || []).join(' | '),
      (d.skus || []).map((s) => s.url).join(' | '),
      (d.descImages || []).join(' | ')
    ];
    const csv = [header, row]
      .map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const name = zipBaseName('商品信息');
    const res = await downloadText(csv, `${name}.csv`, 'text/csv;charset=utf-8');
    toast(res && res.success !== false ? '商品信息已导出（CSV）' : '导出失败',
      res && res.success !== false ? 'success' : 'error');
  }

  /* ---------- 事件 ---------- */
  root.addEventListener('click', (e) => {
    const t = e.target;

    /* 刚刚拖过一下：吞掉这次 click，别顺手触发按钮 */
    if (suppressClick) {
      suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
      return;
    }

    /* 顶部操作 */
    if (t.closest('.act-collapse')) {
      state.collapse = true;
      root.classList.add('is-collapsing');
      setTimeout(() => {
        root.classList.remove('is-collapsing');
        root.classList.add('is-collapse');
      }, 150);
      savePanelState();
      return;
    }
    if (t.closest('.act-expand')) {
      state.collapse = false;
      root.classList.remove('is-collapse');
      root.classList.add('is-expanding');
      clearTimeout(root.__expandTimer);
      root.__expandTimer = setTimeout(() => root.classList.remove('is-expanding'), 340);
      savePanelState();
      return;
    }
    if (t.closest('.act-refresh')) { refresh(); return; }
    if (t.closest('.act-settings')) {
      state.showSettings = !state.showSettings;
      render();
      return;
    }
    if (t.closest('.act-back') || t.closest('[data-act="back"]')) {
      state.showSettings = false;
      render();
      return;
    }
    if (t.closest('[data-act="reset-settings"]')) {
      Object.assign(settings, resetSettings());
      toast('已恢复默认设置', 'success');
      render();
      return;
    }

    /* 设置项 */
    const setEl = t.closest('[data-set]');
    if (setEl) {
      const key = setEl.getAttribute('data-set');
      if (setEl.classList.contains('switch')) {
        settings[key] = !settings[key];
        setEl.classList.toggle('on', settings[key]);
      }
      saveSettings(settings);
      render();
      return;
    }

    /* 折叠分区 */
    const secHd = t.closest('.sec-hd');
    if (secHd && !t.closest('.mini-act')) {
      const sec = secHd.parentElement.getAttribute('data-sec');
      if (sec === 'info' || sec === 'media' || sec === 'tools') {
        state.sections[sec] = !state.sections[sec];
        savePanelState();
        render();
      }
      return;
    }

    /* 工具箱 */
    const toolEl = t.closest('[data-tool]');
    if (toolEl) {
      handleTool(toolEl.getAttribute('data-tool'), toolEl);
      return;
    }

    /* 可打开全屏页的字段（评价） */
    const openEl2 = t.closest('[data-open]');
    if (openEl2) {
      const kind = openEl2.getAttribute('data-open');
      if (kind === 'rates' && state.data) {
        openRatesPage();
        return;
      }
    }

    /* 宝贝ID / 店铺ID / 店铺名：点一下复制 */
    const copyEl = t.closest('[data-copy]');
    if (copyEl) {
      const val = copyEl.getAttribute('data-copy') || '';
      if (!val) return;
      navigator.clipboard.writeText(val).then(
        () => toast(`已复制：${val.length > 24 ? val.slice(0, 24) + '…' : val}`, 'success', 1400),
        () => toast('复制失败', 'error', 1400)
      );
      return;
    }

    if (t.closest('.act-copy-all')) {
      const d = state.data;
      if (!d) return;
      const txt = [
        `标题：${d.title || ''}`, `商品ID：${d.itemId || ''}`, `店铺：${d.shopName || ''}`,
        `价格：${d.price || ''}`, `销量：${d.sales || ''}`, `类目：${d.category || ''}`,
        `平台：${d.platform || ''}`, `链接：${d.url || ''}`
      ].join('\n');
      navigator.clipboard.writeText(txt).then(() => toast('商品信息已复制', 'success', 1400));
      return;
    }

    /* 分组切换 */
    const tab = t.closest('[data-group]');
    if (tab) {
      state.active = tab.getAttribute('data-group');
      savePanelState();
      render();
      if (state.active === 'desc') ensureDescLoaded();
      return;
    }

    /* 勾选操作 */
    if (t.closest('.act-check-all')) {
      const list = groupList(state.active);
      const set = new Set();
      list.forEach((u, i) => set.add(i));
      set.__len = list.length;
      state.checked[state.active] = set;
      persistChecked();
      render();
      return;
    }
    if (t.closest('.act-check-none')) {
      const set = new Set();
      set.__len = groupList(state.active).length;
      state.checked[state.active] = set;
      persistChecked();
      render();
      return;
    }
    /* 单元格：点整格即切换选中（勾选框、缩略图、序号都一样） */
    const cell = t.closest('.cell');
    if (cell) {
      const i = Number(cell.getAttribute('data-i'));
      const set = state.checked[state.active] || new Set();
      if (set.has(i)) set.delete(i); else set.add(i);
      set.__len = groupList(state.active).length;
      state.checked[state.active] = set;
      cell.classList.toggle('on', set.has(i));
      persistChecked();
      const selInfo = bottom.querySelector('.sel-info b');
      if (selInfo) selInfo.textContent = set.size;
      const selBtn = bottom.querySelector('[data-act="download-sel"]');
      if (selBtn) {
        selBtn.textContent = `下载所选(${set.size})`;
        selBtn.disabled = !set.size;
      }
      return;
    }

    /* 按钮 */
    const btn = t.closest('[data-act]');
    if (btn) {
      const act = btn.getAttribute('data-act');
      if (act === 'download-main') runDownload('pic', groupList('pic'), '主图');
      if (act === 'download-sel') {
        const urls = checkedList(state.active);
        if (!urls.length) return toast('还没有选中图片', 'warning');
        runDownload(state.active, urls, groupLabel(state.active));
      }
      if (act === 'download-all') runDownloadAll();
      if (act === 'export') runExport();
    }
  });

  /* 设置里的 select / input */
  root.addEventListener('change', (e) => {
    const t = e.target;
    const key = t.getAttribute && t.getAttribute('data-set');
    if (!key) return;
    if (t.tagName === 'SELECT') settings[key] = t.value;
    if (t.tagName === 'INPUT') settings[key] = t.value;
    saveSettings(settings);
  });
  root.addEventListener('blur', (e) => {
    const t = e.target;
    if (t.getAttribute && t.getAttribute('data-set') === 'prefix') {
      settings.prefix = t.value || '';
      saveSettings(settings);
    }
  }, true);

  /* ---------- 拖动（展开时拖顶栏，收起时拖整条竖条） ---------- */
  let drag = null;
  let suppressClick = false;
  root.addEventListener('mousedown', (e) => {
    const inTop = !!e.target.closest('.top');
    const inBar = !!e.target.closest('.collapsed-bar');
    if (!inTop && !inBar) return;
    if (e.target.closest('.op')) return;
    /* 折叠条整条都能拖：按下先记位置，超过 4px 才算拖动，否则交给 click 当按钮 */
    drag = {
      y: e.clientY,
      startTop: root.getBoundingClientRect().top,
      moved: false,
      fromBall: inBar && !!e.target.closest('.ball')
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    if (!drag.fromBall) {
      root.classList.add('is-dragging');
      document.body.style.userSelect = 'none';
      e.preventDefault();
    }
  });
  function onMove(e) {
    if (!drag) return;
    const dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dy) < 4) return;
      drag.moved = true;
      suppressClick = true;
      root.classList.add('is-dragging');
      document.body.style.userSelect = 'none';
    }
    const h = root.getBoundingClientRect().height || 120;
    const next = Math.max(4, Math.min(window.innerHeight - h - 4, drag.startTop + dy));
    root.style.top = next + 'px';
    state.top = next;
  }
  function onUp() {
    if (drag && drag.moved) savePanelState();
    drag = null;
    root.classList.remove('is-dragging');
    document.body.style.userSelect = '';
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    if (suppressClick) setTimeout(() => { suppressClick = false; }, 0);
  }

  function savePanelState() {
    saveState({
      collapse: state.collapse,
      top: state.top,
      active: state.active,
      sections: state.sections
    });
  }

  root.style.top = state.top + 'px';

  /* ---------- 首屏 ---------- */
  render();
  if (settings.autoCollect) {
    await refresh(true);
  } else {
    state.data = null;
    render();
  }

  /* SPA 异步渲染：数据为空时自动补采 */
  let retry = 0;
  const autoRetry = async () => {
    const d = state.data;
    const empty = !d || (!d.images.length && !d.descImages.length && !d.skus.length);
    if (empty && retry < 6 && !state.loading) {
      retry++;
      await new Promise((r) => setTimeout(r, 2000));
      if (!document.getElementById('dts_item')) return;
      await refresh(true);
      autoRetry();
    }
  };
  autoRetry();

  /* 详情图静默补采：不等用户点，进页面就把详情图拿到（淘宝/天猫走 mtop 接口，不滚屏） */
  setTimeout(() => {
    if (document.getElementById('dts_item')) ensureDescLoaded(true);
  }, 2200);

  return root;
}

/* ---------------- Toast 容器 ---------------- */
export function initToast() {
  if (document.getElementById('dts_toast_wrap')) return;
  const wrap = document.createElement('div');
  wrap.id = 'dts_toast_wrap';
  document.documentElement.appendChild(wrap);

  window.addEventListener('dts-toast', (e) => {
    const { text, type = 'info', duration = 2200 } = e.detail || {};
    if (!text) return;
    const n = document.createElement('div');
    n.className = 'dts-toast ' + type;
    n.textContent = text;
    wrap.appendChild(n);
    setTimeout(() => {
      n.classList.add('out');
      setTimeout(() => n.remove(), 260);
    }, duration);
  });
}
