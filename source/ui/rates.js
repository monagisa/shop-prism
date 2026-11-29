/**
 * 评价列表弹窗 + 买家秀一键下载
 */

import { openPreview } from './preview.js';
import { openTaskModal } from './modal.js';
import { makeRateFetcher, buyerShowFiles } from '../core/rate.js';
import { downloadFiles, downloadEach } from '../core/downloader.js';

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TYPE_LABEL = { good: '好评', mid: '中评', bad: '差评' };
const TYPE_CLS = { good: 'good', mid: 'mid', bad: 'bad' };

let openEl = null;

export function openRatesModal({ adapter, data, toast, zipBase }) {
  if (openEl) openEl.remove();

  const fetchRates = makeRateFetcher(adapter);
  const state = {
    page: 0,
    list: [],
    stat: null,
    filter: 'all',
    loading: false,
    done: false
  };

  const mask = document.createElement('div');
  mask.id = 'dts_rate_mask';
  mask.innerHTML = `
    <div class="dts-rate">
      <header class="dts-rate-hd">
        <span class="dts-rate-title">商品评价</span>
        <span class="dts-rate-count"></span>
        <span class="dts-rate-close" data-act="close">✕</span>
      </header>
      <div class="dts-rate-body">
        <div class="dts-rate-stat"></div>
        <div class="dts-rate-tabs">
          <span class="rt on" data-f="all">全部</span>
          <span class="rt" data-f="media">有图/视频</span>
          <span class="rt" data-f="good">好评</span>
          <span class="rt" data-f="mid">中评</span>
          <span class="rt" data-f="bad">差评</span>
        </div>
        <div class="dts-rate-list"><div class="dts-rate-empty">加载中…</div></div>
      </div>
      <footer class="dts-rate-ft">
        <span class="dts-rate-tip"></span>
        <span class="dts-btn ghost" data-act="more">加载更多</span>
        <span class="dts-btn ghost" data-act="analysis">评价分析</span>
        <span class="dts-btn primary" data-act="buyer-show">下载买家秀</span>
        <span class="dts-btn ghost" data-act="close">关闭</span>
      </footer>
    </div>`;
  document.documentElement.appendChild(mask);
  openEl = mask;

  const el = (s) => mask.querySelector(s);
  const listBox = el('.dts-rate-list');

  function statHtml() {
    const s = state.stat || {};
    const cells = [
      ['全部评价', s.totalFuzzy || s.total || '—'],
      ['有图/视频', s.mediaCount || '—'],
      ['图片', s.picCount || '—'],
      ['视频', s.videoCount || '—']
    ];
    return cells.map(([k, v]) => `<div class="rs-cell"><b>${esc(v)}</b><span>${k}</span></div>`).join('');
  }

  function visibleList() {
    if (state.filter === 'media') return state.list.filter((it) => it.pics.length || it.video);
    if (state.filter === 'all') return state.list;
    return state.list.filter((it) => it.type === state.filter);
  }

  function itemHtml(it, i) {
    const pics = it.pics.map((u, pi) => `<img class="rp" src="${esc(u)}" data-u="${esc(u)}" data-i="${i}-${pi}" referrerpolicy="no-referrer-when-downgrade" />`).join('');
    const video = it.video
      ? `<video class="rv" src="${esc(it.video)}" ${it.videoCover ? `poster="${esc(it.videoCover)}"` : ''} controls playsinline preload="metadata" data-u="${esc(it.video)}"></video>`
      : '';
    return `
      <div class="dts-rate-item">
        <div class="ri-hd">
          <span class="ri-nick">${esc(it.nick || '匿名')}</span>
          ${it.type ? `<span class="ri-type ${TYPE_CLS[it.type] || ''}">${TYPE_LABEL[it.type] || ''}</span>` : ''}
          <span class="ri-time">${esc(it.time)}</span>
        </div>
        ${it.sku ? `<div class="ri-sku">${esc(it.sku)}</div>` : ''}
        <div class="ri-txt">${esc(it.content)}</div>
        ${pics || video ? `<div class="ri-pics">${pics}${video}</div>` : ''}
        ${it.reply ? `<div class="ri-reply">商家回复：${esc(it.reply)}</div>` : ''}
      </div>`;
  }

  function render() {
    el('.dts-rate-stat').innerHTML = statHtml();
    const list = visibleList();
    if (!list.length) {
      listBox.innerHTML = `<div class="dts-rate-empty">${state.loading ? '加载中…' : '没有符合条件的评价'}</div>`;
    } else {
      listBox.innerHTML = list.map(itemHtml).join('') +
        (state.loading ? '<div class="dts-rate-empty">加载中…</div>' : '')
        + (state.done ? '<div class="dts-rate-empty">到底了</div>' : '');
    }
    const withMedia = state.list.filter((it) => it.pics.length || it.video).length;
    el('.dts-rate-tip').textContent = `已加载 ${state.list.length} 条 · 含图 ${withMedia} 条`;
    el('[data-act="more"]').classList.toggle('hidden', state.done || state.filter !== 'all');
  }

  async function loadMore() {
    if (state.loading || state.done) return;
    state.loading = true;
    render();
    try {
      const p = state.page + 1;
      const r = await fetchRates({
        itemId: data.itemId,
        pageNo: p,
        pageSize: 20,
        rateType: ['good', 'mid', 'bad'].includes(state.filter) ? { good: 1, mid: 2, bad: 3 }[state.filter] : '',
        hasMedia: state.filter === 'media'
      });
      state.page = p;
      state.stat = r.stat;
      state.list = state.list.concat(r.list || []);
      if (!r.stat || !r.stat.hasNext || !(r.list || []).length) state.done = true;
      el('.dts-rate-count').textContent = r.stat && (r.stat.totalFuzzy || r.stat.total) ? `共 ${r.stat.totalFuzzy || r.stat.total}` : '';
    } catch (e) {
      console.warn('[DTS rates] 加载失败', e);
      toast(`评价加载失败：${e.message || e}`, 'error');
      state.done = true;
      listBox.innerHTML = `<div class="dts-rate-empty">评价加载失败：${esc(e.message || e)}</div>`;
    } finally {
      state.loading = false;
      render();
    }
  }

  /* 一次拉全部页（买家秀一键下载用） */
  async function loadAll(maxPages = 30) {
    let guard = 0;
    while (!state.done && guard < maxPages) {
      guard += 1;
      await loadMore();
      if (!state.stat || !state.stat.hasNext) break;
    }
  }

  mask.addEventListener('click', async (ev) => {
    const t = ev.target;
    if (t === mask) return close();

    if (t.matches('[data-act="close"]')) return close();

    if (t.matches('.rt')) {
      const f = t.dataset.f;
      if (f === state.filter) return;
      state.filter = f;
      mask.querySelectorAll('.rt').forEach((x) => x.classList.toggle('on', x === t));
      /* 换筛选要重新拉（好评/中评/差评由接口侧过滤） */
      state.page = 0;
      state.list = [];
      state.done = false;
      state.stat = null;
      render();
      await loadMore();
      return;
    }

    if (t.matches('[data-act="more"]')) return loadMore();

    if (t.matches('[data-act="buyer-show"]')) {
      /* 打开「买家秀下载设置」面板（与原版一致：范围/内容/归类/尺寸/格式） */
      const { openBuyerShowDialog } = await import('./buyershow.js');
      const totalPages = (state.stat && state.stat.totalPage) || 1;
      openBuyerShowDialog({
        adapter,
        data,
        totalPages: Math.min(Number(totalPages) || 1, 50),
        toast,
        zipBase: (zipBase || data.title || '商品').slice(0, 40)
      });
      return;
    }

    if (t.matches('[data-act="analysis"]')) {
      const { openAnalysisModal } = await import('./analysis.js');
      openAnalysisModal({ adapter, data, toast, title: data.title });
      return;
    }

    const img = t.closest('img.rp');
    if (img) {
      const urls = Array.from(mask.querySelectorAll('img.rp')).map((x) => x.dataset.u);
      const idx = urls.indexOf(img.dataset.u);
      openPreview({
        list: urls,
        index: idx < 0 ? 0 : idx,
        label: '买家秀',
        toast,
        onDownload: (url, i) => {
          downloadFiles([{ name: `买家秀_${i + 1}`, url }], { zip: false });
        }
      });
    }
  });

  function close() {
    mask.remove();
    openEl = null;
  }

  render();
  loadMore();
  return { close };
}
