/**
 * ui/listpanel.js —— 列表页（搜索页 / 店铺页 / 类目页）商品卡片面板
 *
 * 和数据页面板（datapanel）的区别：那边是「把 <table> 搬出来」，
 * 这边是「把几十个商品卡片整理成表格」——列表页的商品从来不是 <table>，
 * 所以扫描逻辑在 adapters/list.js，这里只管展示和导出。
 *
 * 能力：
 *   · 扫当前页所有商品卡片（只读 DOM，不滚动、不点击）
 *   · 勾选后导出 CSV / 打包下载主图
 *   · 点标题打开商品详情页
 *   · 手动刷新（用户滚动加载更多后点一下）
 */
import { scanList, isOrderPage } from '../adapters/list.js';
import { downloadText, downloadFiles, safePath } from '../core/downloader.js';
import { downloadXlsx } from '../core/xlsx.js';

const CSS_ID = 'sp_list_css';
const ROOT_ID = 'dts_item';

const CSS = `
.spl-wrap{position:fixed;right:14px;top:96px;width:392px;max-height:calc(100vh - 130px);z-index:2147483000;
  display:flex;flex-direction:column;background:var(--sp-bg,#fff);border:1px solid var(--sp-line,rgba(15,17,21,.12));
  border-radius:var(--sp-r-lg,12px);box-shadow:0 12px 40px rgba(15,17,21,.16);
  font:12px/1.5 var(--sp-font,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);color:var(--sp-ink,#0f1115);overflow:hidden}
.spl-top{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--sp-line,rgba(15,17,21,.1));flex:0 0 auto}
.spl-title{font-weight:600;font-size:13px}
.spl-count{color:var(--sp-muted,#6b7280);font-size:11px}
.spl-sp{flex:1}
.spl-btn{height:26px;padding:0 10px;border-radius:6px;border:1px solid var(--sp-line-strong,rgba(15,17,21,.22));
  background:#fff;color:var(--sp-ink,#0f1115);font:inherit;cursor:pointer;transition:background .15s}
.spl-btn:hover{background:var(--sp-surface,#f6f7f9)}
.spl-btn.primary{background:var(--sp-action,#0551fd);border-color:var(--sp-action,#0551fd);color:#fff}
.spl-btn.primary:hover{filter:brightness(1.06)}
.spl-btn:disabled{opacity:.45;cursor:not-allowed}
.spl-bar{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--sp-line,rgba(15,17,21,.1));flex:0 0 auto;flex-wrap:wrap}
.spl-bar label{display:flex;align-items:center;gap:4px;cursor:pointer;user-select:none}
.spl-list{flex:1 1 auto;overflow:auto;padding:4px 0}
.spl-row{display:flex;gap:8px;padding:8px 12px;border-bottom:1px solid var(--sp-line,rgba(15,17,21,.06));align-items:flex-start}
.spl-row:hover{background:var(--sp-surface,#f6f7f9)}
.spl-row input{margin-top:2px;flex:0 0 auto}
.spl-thumb{width:52px;height:52px;flex:0 0 auto;border-radius:6px;object-fit:cover;background:var(--sp-surface-2,#eef0f4);cursor:zoom-in}
.spl-main{flex:1 1 auto;min-width:0}
.spl-name{font-size:12px;line-height:1.4;margin-bottom:3px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}
.spl-name:hover{color:var(--sp-action,#0551fd)}
.spl-meta{display:flex;gap:10px;color:var(--sp-muted,#6b7280);font-size:11px;flex-wrap:wrap}
.spl-price{color:#e5484d;font-weight:600}
.spl-empty{padding:28px 16px;text-align:center;color:var(--sp-muted,#6b7280);line-height:1.7}
.spl-foot{padding:8px 12px;border-top:1px solid var(--sp-line,rgba(15,17,21,.1));color:var(--sp-muted,#6b7280);font-size:11px;flex:0 0 auto}

/* 收起后的小竖条：与素材面板折叠条同款（石墨底 + 两个灰色圆角方块） */
.spl-rail{position:fixed;right:14px;top:96px;z-index:2147483000;display:flex;flex-direction:column;
  align-items:center;gap:6px;padding:8px 6px;background:#1a1d21;border-radius:10px;
  box-shadow:0 4px 18px rgba(15,23,42,.2);user-select:none}
.spl-rail .spl-ball{width:30px;height:30px;border-radius:8px;background:rgba(255,255,255,.18);
  color:#fff;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;
  transition:background .15s}
.spl-rail .spl-ball:hover{background:rgba(255,255,255,.32)}
.spl-rail .spl-ball svg{display:block;width:17px;height:17px}
.spl-wrap[hidden]{display:none!important}
`;

let state = { items: [], checked: new Set(), platform: null };

/* 收起后靠这根竖条回来；popup 里的「打开面板」也走 openListPanel() */
const PILL_ID = 'dts_item_pill';
let currentMod = null;

/* 与素材面板 MARK 同一个棱镜图标（白三角 + 三色分光） */
const MARK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.4 4 18.8h16L12 4.4Z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M1.4 11.7h4.9" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M14.9 9.7 22.5 5.6" stroke="#ffdf8a" stroke-width="1.7" stroke-linecap="round"/><path d="M16.2 11.9h6.3" stroke="#9bf0be" stroke-width="1.7" stroke-linecap="round"/><path d="M17.4 14.1 22.5 18.2" stroke="#ffb3b3" stroke-width="1.7" stroke-linecap="round"/></svg>`;
const REFRESH = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.1 8a5.1 5.1 0 1 1-1.55-3.63" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M13.3 2.7v2.9h-2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** 收起：面板隐藏，换成素材面板同款的小竖条 */
function collapse(root) {
  root.hidden = true;
  if (document.getElementById(PILL_ID)) return syncPill();
  const rail = document.createElement('div');
  rail.id = PILL_ID;
  rail.className = 'spl-rail';
  rail.innerHTML = `<span class="spl-ball" data-rail="expand">${MARK}</span>
    <span class="spl-ball" data-rail="refresh">${REFRESH}</span>`;
  rail.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-rail]');
    if (!b) return;
    if (b.getAttribute('data-rail') === 'refresh') {
      expand();
      const r = document.getElementById(ROOT_ID);
      if (r) refresh(r);
      return;
    }
    expand();
  });
  document.body.appendChild(rail);
  syncPill();
}

/** 只更新 tooltip 里的条数（竖条上不显示文字，和素材面板一致） */
function syncPill() {
  const rail = document.getElementById(PILL_ID);
  if (!rail) return;
  const b = rail.querySelector('[data-rail="expand"]');
  if (b) b.title = state.items.length ? `展开商品列表（${state.items.length} 个）` : '展开商品列表';
}

/** 展开：把胶囊收掉，面板显示出来 */
function expand() {
  const pill = document.getElementById(PILL_ID);
  if (pill) pill.remove();
  const root = document.getElementById(ROOT_ID);
  if (root) {
    root.hidden = false;
    refresh(root);
    return;
  }
  /* 面板被彻底移除（比如换页），重新挂一次 */
  if (currentMod) mountListPanel(currentMod);
}

/** 给 popup / 内容脚本用的对外入口 */
export function openListPanel() {
  expand();
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function tip(text, type = 'info', ms = 1800) {
  let box = document.getElementById('sp_list_tip');
  if (!box) {
    box = document.createElement('div');
    box.id = 'sp_list_tip';
    box.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:32px', 'transform:translateX(-50%)',
      'z-index:2147483600', 'padding:8px 14px', 'border-radius:8px',
      'font:12px/1.4 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif',
      'color:#fff', 'pointer-events:none', 'opacity:0', 'transition:opacity .2s'
    ].join(';');
    document.body.appendChild(box);
  }
  box.textContent = text;
  box.style.background = type === 'error' ? '#e5484d' : type === 'warning' ? '#f5a524' : '#0f1115';
  box.style.opacity = '1';
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => { box.style.opacity = '0'; }, ms);
}
let tipTimer = 0;

function renderList(root) {
  const box = root.querySelector('.spl-list');
  const { items } = state;

  if (!items.length) {
    box.innerHTML = `<div class="spl-empty">这个页面没扫到商品卡片。<br>
      可能还在加载，或者它不是商品列表页。<br>
      滚到有商品的位置后点右上角「刷新」。</div>`;
    return;
  }

  box.innerHTML = items.map((it, i) => `
    <div class="spl-row" data-i="${i}">
      <input type="checkbox" data-ck="${i}" ${state.checked.has(i) ? 'checked' : ''} />
      <img class="spl-thumb" src="${esc(it.img)}" referrerpolicy="no-referrer" loading="lazy" data-img="${i}" />
      <div class="spl-main">
        <div class="spl-name" data-open="${esc(it.url)}" title="${esc(it.title)}">${esc(it.title || '(无标题)')}</div>
        <div class="spl-meta">
          ${it.price ? `<span class="spl-price">¥${esc(it.price)}</span>` : ''}
          ${it.sold ? `<span>已售 ${esc(it.sold)}</span>` : ''}
          ${it.shop ? `<span>${esc(it.shop)}</span>` : ''}
          <span>ID ${esc(it.id)}</span>
        </div>
      </div>
    </div>`).join('');
}

function refresh(root) {
  const r = scanList();
  state.platform = r.platform;
  state.items = r.items;
  state.checked = new Set();

  const cnt = root.querySelector('.spl-count');
  if (cnt) {
    cnt.textContent = r.platform
      ? `${r.platform.name} · ${r.items.length} 个商品`
      : '不认识的列表页';
  }
  renderList(root);
  updateBar(root);
  syncPill();
}

function updateBar(root) {
  const n = state.checked.size;
  const btnCsv = root.querySelector('[data-act="csv"]');
  const btnXlsx = root.querySelector('[data-act="xlsx"]');
  const btnImg = root.querySelector('[data-act="img"]');
  if (btnCsv) { btnCsv.disabled = !n; btnCsv.textContent = n ? `导出 CSV (${n})` : '导出 CSV'; }
  if (btnXlsx) { btnXlsx.disabled = !n; btnXlsx.textContent = n ? `导出 xlsx (${n})` : '导出 xlsx'; }
  if (btnImg) { btnImg.disabled = !n; btnImg.textContent = n ? `下载主图 (${n})` : '下载主图'; }
  const all = root.querySelector('[data-act="all"]');
  if (all) all.checked = n > 0 && n === state.items.length;
}

function csvOf(items) {
  const head = ['序号', '商品ID', '标题', '价格', '销量', '店铺', '主图', '链接'];
  const rows = items.map((it, i) => [
    i + 1, it.id, it.title, it.price, it.sold, it.shop, it.img, it.url
  ].map((v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(','));
  return [head.join(','), ...rows].join('\r\n');
}

export function mountListPanel(mod) {
  currentMod = mod;

  /* 已经挂过：可能是收起了，直接展开，不要重复插一份 */
  if (document.getElementById(ROOT_ID)) { expand(); return; }

  if (!document.getElementById(CSS_ID)) {
    const st = document.createElement('style');
    st.id = CSS_ID;
    st.textContent = CSS;
    document.documentElement.appendChild(st);
  }

  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.className = 'spl-wrap';
  root.innerHTML = `
    <div class="spl-top">
      <span class="spl-title">${isOrderPage() ? '订单商品' : '商品列表'}</span>
      <span class="spl-count">扫描中…</span>
      <span class="spl-sp"></span>
      <button class="spl-btn" data-act="refresh">刷新</button>
      <button class="spl-btn" data-act="close">×</button>
    </div>
    <div class="spl-bar">
      <label><input type="checkbox" data-act="all" /> 全选</label>
      <button class="spl-btn" data-act="csv" disabled>导出 CSV</button>
      <button class="spl-btn" data-act="xlsx" disabled>导出 xlsx</button>
      <button class="spl-btn primary" data-act="img" disabled>下载主图</button>
    </div>
    <div class="spl-list"></div>
    <div class="spl-foot">只扫当前已渲染的商品；滚动加载更多后点「刷新」。</div>`;
  document.body.appendChild(root);

  refresh(root);

  /* 列表页的商品是异步渲染的：面板挂载时（页面刚起 1~2 秒）往往还是空列表。
     这里补扫几次，扫到就停——不用 MutationObserver，免得在长列表上一直触发。 */
  [1200, 3500, 7000].forEach((ms) => {
    setTimeout(() => {
      if (!document.getElementById(ROOT_ID)) return;
      if (state.items.length) return;
      refresh(root);
    }, ms);
  });

  root.addEventListener('click', async (ev) => {
    const t = ev.target;

    if (t.matches('[data-act="close"]')) { collapse(root); return; }
    if (t.matches('[data-act="refresh"]')) { refresh(root); tip('已重新扫描'); return; }

    /* 点标题开新标签 */
    if (t.matches('[data-open]')) {
      const url = t.getAttribute('data-open');
      if (url) window.open(url, '_blank');
      return;
    }

    /* 点缩略图看大图 */
    if (t.matches('[data-img]')) {
      const it = state.items[Number(t.getAttribute('data-img'))];
      if (it && it.img) window.open(it.img, '_blank');
      return;
    }

    const picked = [...state.checked].map((i) => state.items[i]).filter(Boolean);

    if (t.matches('[data-act="csv"]')) {
      if (!picked.length) return;
      const name = `${isOrderPage() ? '订单商品' : '商品列表'}_${state.platform ? state.platform.name : '未知'}_${picked.length}条.csv`;
      try {
        await downloadText(csvOf(picked), name, 'text/csv;charset=utf-8');
        tip(`已导出 ${picked.length} 条`);
      } catch (e) {
        tip('导出失败：' + ((e && e.message) || e), 'error');
      }
      return;
    }

    if (t.matches('[data-act="xlsx"]')) {
      if (!picked.length) return;
      const name = `${isOrderPage() ? '订单商品' : '商品列表'}_${state.platform ? state.platform.name : '未知'}_${picked.length}条.xlsx`;
      try {
        const head = ['序号', '商品ID', '标题', '价格', '销量', '店铺', '主图', '链接'];
        const rows = picked.map((it, i) => [
          i + 1, it.id, it.title, it.price, it.sold, it.shop, it.img, it.url
        ]);
        await downloadXlsx(head, rows, name);
        tip(`已导出 ${picked.length} 条`);
      } catch (e) {
        tip('导出失败：' + ((e && e.message) || e), 'error');
      }
      return;
    }

    if (t.matches('[data-act="img"]')) {
      const files = picked
        .filter((x) => x.img)
        .map((x) => ({
          name: `${safePath(x.id)}_${safePath((x.title || '').slice(0, 24))}.jpg`,
          url: x.img
        }));
      if (!files.length) { tip('所选商品没有主图', 'warning'); return; }
      try {
        /* downloadFiles 会自己补 .zip，这里不要带扩展名 */
        await downloadFiles(files, { zipName: `主图_${files.length}张` });
        tip(`开始下载 ${files.length} 张`);
      } catch (e) {
        tip('下载失败：' + ((e && e.message) || e), 'error');
      }
    }
  });

  root.addEventListener('change', (ev) => {
    const t = ev.target;

    if (t.matches('[data-act="all"]')) {
      state.checked = t.checked ? new Set(state.items.map((_, i) => i)) : new Set();
      root.querySelectorAll('[data-ck]').forEach((ck) => { ck.checked = t.checked; });
      updateBar(root);
      return;
    }

    if (t.matches('[data-ck]')) {
      const i = Number(t.getAttribute('data-ck'));
      if (t.checked) state.checked.add(i); else state.checked.delete(i);
      updateBar(root);
    }
  });
}
