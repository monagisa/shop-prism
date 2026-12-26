/**
 * ui/listpanel.js —— 列表页商品面板（搜索页 / 店铺页 / 类目页 / 订单页）
 *
 * 能力：
 *   · 商品列表：筛选排序、搜索查排名（按商品ID/店铺名定位第几位）、批量加入选品池、CSV/XLSX/主图下载
 *   · 主图墙（车图对比）：3 列大图平铺对比竞品首图点击卖点，勾选一键批量下载车图
 *   · 市场分析：均价/区间、销量头部集中度（Top5 占比）、价格带分布、全市场标题高频词、店铺分布
 */
import { scanList, isOrderPage } from '../adapters/list.js';
import { downloadText, downloadFiles, safePath } from '../core/downloader.js';
import { downloadXlsx, downloadMultiSheetXlsx } from '../core/xlsx.js';
import { extractRoots } from '../core/suggest.js';
import { savePoolItem } from '../core/pool.js';
import { openTaskModal } from './modal.js';

const CSS_ID = 'sp_list_css';
const ROOT_ID = 'dts_item';
const PILL_ID = 'dts_item_pill';

const MARK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.4 4 18.8h16L12 4.4Z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M1.4 11.7h4.9" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M14.9 9.7 22.5 5.6" stroke="#ffdf8a" stroke-width="1.7" stroke-linecap="round"/><path d="M16.2 11.9h6.3" stroke="#9bf0be" stroke-width="1.7" stroke-linecap="round"/><path d="M17.4 14.1 22.5 18.2" stroke="#ffb3b3" stroke-width="1.7" stroke-linecap="round"/></svg>`;
const REFRESH = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.1 8a5.1 5.1 0 1 1-1.55-3.63" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M13.3 2.7v2.9h-2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const COLLAPSE = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.6 3.6 5.2 8l4.4 4.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const CSS = `
.spl-wrap{position:fixed;right:0;top:84px;width:416px;max-height:calc(100vh - 104px);z-index:2147483000;
  display:flex;flex-direction:column;background:#f8fafc;border:1px solid rgba(15,23,42,.09);border-right:0;
  border-radius:14px 0 0 14px;box-shadow:0 4px 12px rgba(15,23,42,.06),0 18px 40px -12px rgba(15,23,42,.16);
  font:12px/1.55 var(--sp-font,"Inter",-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:#0f172a;overflow:hidden;font-variant-numeric:tabular-nums}
.spl-wrap,.spl-wrap *{box-sizing:border-box}
.spl-top{display:flex;align-items:center;gap:8px;padding:10px 12px;background:rgba(255,255,255,.94);
  backdrop-filter:blur(14px);border-bottom:1px solid rgba(15,23,42,.07);flex:0 0 auto}
.spl-logo{width:24px;height:24px;border-radius:7px;background:linear-gradient(145deg,#0f172a,#1e293b);
  box-shadow:0 2px 5px rgba(15,23,42,.18);display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
.spl-logo svg{width:14px;height:14px;display:block}
.spl-title{font-weight:600;font-size:13.5px;color:#0f172a;letter-spacing:-.01em}
.spl-pill{display:inline-flex;align-items:center;height:19px;padding:0 7px;border-radius:999px;
  background:#eff6ff;color:#2563eb;border:1px solid rgba(37,99,235,.14);font-size:10.5px;font-weight:600;white-space:nowrap}
.spl-sp{flex:1}
.spl-op{width:26px;height:26px;border-radius:7px;border:0;background:transparent;color:#64748b;
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s,color .15s}
.spl-op:hover{background:#f1f5f9;color:#0f172a}
.spl-op svg{width:14px;height:14px;display:block}

.spl-tabs{display:flex;gap:2px;padding:7px 12px 0;background:#fff;border-bottom:1px solid rgba(15,23,42,.07);flex:0 0 auto}
.spl-tab{position:relative;padding:6px 11px 8px;border:0;background:transparent;color:#64748b;
  font:500 12px/1 inherit;cursor:pointer;transition:color .15s}
.spl-tab:hover{color:#0f172a}
.spl-tab.on{color:#2563eb;font-weight:600}
.spl-tab.on::after{content:"";position:absolute;left:9px;right:9px;bottom:0;height:2px;border-radius:2px 2px 0 0;background:#2563eb}

.spl-filter{display:flex;align-items:center;gap:6px;padding:8px 12px;background:#fff;border-bottom:1px solid rgba(15,23,42,.06);flex:0 0 auto}
.spl-search{flex:1;min-width:0;height:28px;padding:0 9px;border:1px solid rgba(15,23,42,.13);border-radius:7px;
  background:#f8fafc;color:#0f172a;font:400 12px/1 inherit;outline:none;transition:border-color .15s,background .15s}
.spl-search:focus{background:#fff;border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,.12)}
.spl-sort{height:28px;padding:0 7px;border:1px solid rgba(15,23,42,.13);border-radius:7px;
  background:#fff;color:#334155;font:500 11.5px/1 inherit;outline:none;cursor:pointer}

.spl-rankbar{display:flex;align-items:center;gap:6px;padding:6px 12px;background:#f8fafc;border-bottom:1px solid rgba(15,23,42,.06);font-size:11.5px}
.spl-rankbar input{flex:1;min-width:0;height:25px;padding:0 8px;border:1px solid rgba(15,23,42,.12);border-radius:6px;background:#fff;font:11.5px/1 inherit;outline:none}
.spl-rankbar input:focus{border-color:#2563eb}
.spl-rank-res{font-size:11px;font-weight:600;color:#2563eb;white-space:nowrap}
.spl-rank-res.miss{color:#94a3b8;font-weight:400}

.spl-bar{display:flex;align-items:center;gap:5px;padding:7px 12px;background:#f8fafc;
  border-bottom:1px solid rgba(15,23,42,.06);flex:0 0 auto;flex-wrap:wrap}
#dts_item.spl-wrap .spl-all{display:inline-flex!important;align-items:center!important;gap:6px!important;
  cursor:pointer!important;user-select:none!important;color:#334155!important;font:500 12px/1 inherit!important;
  margin:0 auto 0 0!important;padding:3px 6px 3px 2px!important;border:0!important;background:transparent!important;
  border-radius:6px!important;pointer-events:auto!important;appearance:none!important}
#dts_item.spl-wrap .spl-all:hover{background:rgba(15,23,42,.04)!important;color:#0f172a!important}
#dts_item.spl-wrap .spl-ck{position:relative!important;width:16px!important;height:16px!important;min-width:16px!important;
  max-width:16px!important;flex:0 0 16px!important;margin:0!important;padding:0!important;border-radius:5px!important;
  border:1.5px solid rgba(15,23,42,.26)!important;background:#ffffff!important;cursor:pointer!important;
  display:inline-flex!important;align-items:center!important;justify-content:center!important;
  pointer-events:auto!important;appearance:none!important;transition:background-color .14s,border-color .14s,box-shadow .14s!important}
#dts_item.spl-wrap .spl-ck:hover{border-color:#2563eb!important}
#dts_item.spl-wrap .spl-ck.on,#dts_item.spl-wrap .spl-all.on .spl-ck{background:#2563eb!important;border-color:#2563eb!important;
  box-shadow:0 1px 3px rgba(37,99,235,.28)!important}
#dts_item.spl-wrap .spl-ck.on::after,#dts_item.spl-wrap .spl-all.on .spl-ck::after{content:""!important;
  position:absolute!important;left:4.5px!important;top:1.5px!important;width:4px!important;height:8px!important;
  border:solid #ffffff!important;border-width:0 1.8px 1.8px 0!important;transform:rotate(42deg)!important}
#dts_item.spl-wrap .spl-all.partial .spl-ck{background:#2563eb!important;border-color:#2563eb!important}
#dts_item.spl-wrap .spl-all.partial .spl-ck::after{content:""!important;position:absolute!important;
  left:3px!important;top:5.5px!important;width:7px!important;height:2px!important;border:0!important;
  border-radius:1px!important;background:#ffffff!important;transform:none!important}
.spl-btn{height:26px;padding:0 8px;border-radius:7px;border:1px solid rgba(15,23,42,.14);
  background:#fff;color:#0f172a;font:500 11px/1 inherit;cursor:pointer;box-shadow:0 1px 2px rgba(15,23,42,.04);
  transition:background .15s,border-color .15s;white-space:nowrap}
.spl-btn:hover:not(:disabled){background:#f1f5f9;border-color:rgba(15,23,42,.24)}
.spl-btn.primary{background:#0f172a;border-color:#0f172a;color:#fff}
.spl-btn.primary:hover:not(:disabled){background:#1e293b}
.spl-btn:disabled{opacity:.42;cursor:not-allowed}

.spl-body{flex:1 1 auto;min-height:0;overflow:auto;padding:8px 10px}
.spl-row{display:flex;gap:9px;padding:9px 10px;margin-bottom:6px;border-radius:10px;background:#fff;
  border:1px solid rgba(15,23,42,.07);align-items:flex-start;cursor:pointer;transition:border-color .14s,box-shadow .14s,background-color .14s}
.spl-row:hover{border-color:rgba(37,99,235,.28);box-shadow:0 2px 8px rgba(15,23,42,.05)}
.spl-row.on{border-color:rgba(37,99,235,.48);background:#f8fbff}
.spl-row.hit{border-color:#2563eb;background:#eff6ff;box-shadow:0 0 0 2px rgba(37,99,235,.15)}
#dts_item.spl-wrap .spl-row .spl-ck{margin-top:2px!important}
.spl-rank-num{min-width:20px;height:18px;border-radius:5px;background:#f1f5f9;color:#64748b;font-size:10px;font-weight:600;
  display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;margin-top:2px}
.spl-thumb{width:52px;height:52px;flex:0 0 auto;border-radius:8px;object-fit:cover;background:#f1f5f9;
  border:1px solid rgba(15,23,42,.06);cursor:zoom-in}
.spl-main{flex:1 1 auto;min-width:0}
.spl-name{font-size:12px;font-weight:500;line-height:1.42;color:#0f172a;margin-bottom:4px;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}
.spl-name:hover{color:#2563eb}
.spl-meta{display:flex;gap:8px;color:#64748b;font-size:11px;flex-wrap:wrap;align-items:center}
.spl-price{color:#e11d48;font-weight:600;font-size:12px}
.spl-shop{max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.spl-empty{padding:32px 16px;text-align:center;color:#94a3b8;line-height:1.75}

/* 主图/车图对比墙 */
.spl-wall{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.spl-wcard{position:relative;border-radius:10px;overflow:hidden;background:#fff;border:1.5px solid rgba(15,23,42,.08);
  cursor:pointer;transition:border-color .14s,transform .14s}
.spl-wcard:hover{transform:translateY(-1px);border-color:rgba(37,99,235,.4)}
.spl-wcard.on{border-color:#2563eb;box-shadow:0 0 0 2px rgba(37,99,235,.16)}
.spl-wcard img{width:100%;aspect-ratio:1/1;object-fit:cover;display:block;background:#f1f5f9}
.spl-wcard-rank{position:absolute;top:5px;left:5px;padding:1px 5px;border-radius:5px;background:rgba(15,23,42,.72);color:#fff;font-size:10px;font-weight:600}
.spl-wcard-ck{position:absolute;top:5px;right:5px;width:16px;height:16px;border-radius:50%;background:rgba(255,255,255,.9);
  border:1.5px solid rgba(15,23,42,.25)}
.spl-wcard.on .spl-wcard-ck{background:#2563eb;border-color:#2563eb}
.spl-wcard.on .spl-wcard-ck::after{content:"";position:absolute;left:4.5px;top:1.5px;width:4px;height:8px;border:solid #fff;border-width:0 1.8px 1.8px 0;transform:rotate(42deg)}
.spl-wcard-ft{padding:5px 6px;display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:10.5px;background:#fff}
.spl-wcard-ft b{color:#e11d48;font-weight:600}
.spl-wcard-ft span{color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* 市场分析页 */
.spl-kpis{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:10px}
.spl-kpi{padding:10px 12px;border-radius:10px;background:#fff;border:1px solid rgba(15,23,42,.07)}
.spl-kpi span{display:block;font-size:10.5px;color:#64748b;margin-bottom:2px}
.spl-kpi b{font-size:16px;font-weight:700;color:#0f172a}
.spl-kpi em{display:block;font-style:normal;font-size:10px;color:#64748b;margin-top:2px}
.spl-kpi.accent b{color:#2563eb}
.spl-card{padding:11px 12px;border-radius:11px;background:#fff;border:1px solid rgba(15,23,42,.07);margin-bottom:10px}
.spl-card-hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:9px}
.spl-card-hd b{font-size:12px;font-weight:600;color:#0f172a;padding-left:8px;position:relative}
.spl-card-hd b::before{content:"";position:absolute;left:0;top:50%;transform:translateY(-50%);width:2.5px;height:11px;border-radius:2px;background:#2563eb}
.spl-card-hd span{font-size:10.5px;color:#94a3b8}
.spl-dist-row{display:grid;grid-template-columns:98px 1fr 56px;align-items:center;gap:8px;margin-bottom:6px;font-size:11.5px}
.spl-dist-l{color:#334155;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.spl-dist-track{height:8px;border-radius:999px;background:#f1f5f9;overflow:hidden}
.spl-dist-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,#3b82f6,#2563eb)}
.spl-dist-n{text-align:right;color:#64748b;font-size:10.5px;white-space:nowrap}
.spl-words{display:flex;flex-wrap:wrap;gap:6px}
.spl-word{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;background:#f8fafc;
  border:1px solid rgba(15,23,42,.08);color:#334155;font-size:11px;cursor:pointer}
.spl-word:hover{background:#eff6ff;border-color:rgba(37,99,235,.3);color:#2563eb}
.spl-word em{font-style:normal;font-size:10px;color:#2563eb;font-weight:600}

.spl-foot{padding:8px 12px;border-top:1px solid rgba(15,23,42,.07);background:#fff;color:#94a3b8;font-size:10.5px;flex:0 0 auto;display:flex;align-items:center;justify-content:space-between}

/* 统一浅色毛玻璃收起竖条 */
.spl-rail{position:fixed;right:0;top:84px;z-index:2147483000;display:flex;flex-direction:column;
  align-items:center;gap:6px;padding:8px 6px;background:rgba(255,255,255,.94);backdrop-filter:blur(12px);
  border:1px solid rgba(15,23,42,.09);border-right:0;border-radius:12px 0 0 12px;
  box-shadow:0 4px 16px rgba(15,23,42,.12);user-select:none}
.spl-rail .spl-ball{width:32px;height:32px;border-radius:9px;background:#f1f5f9;border:1px solid rgba(15,23,42,.07);
  color:#334155;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s,color .15s}
.spl-rail .spl-ball[data-rail="expand"]{background:linear-gradient(145deg,#0f172a,#1e293b);color:#fff;border-color:transparent;box-shadow:0 2px 6px rgba(15,23,42,.2)}
.spl-rail .spl-ball:hover{background:#e2e8f0;color:#0f172a}
.spl-rail .spl-ball[data-rail="expand"]:hover{background:#1e293b;color:#fff}
.spl-rail .spl-ball svg{display:block;width:16px;height:16px}
.spl-wrap[hidden]{display:none!important}
`;

let state = { items: [], checked: new Set(), platform: null, tab: 'list', q: '', rankQ: '', sort: 'default' };
let currentMod = null;
let hrefWatchTimer = 0;
let domObserver = null;
let scrollHandler = null;

const esc = (s) => String(s == null ? '' : s)
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const itemKey = (it, idx = 0) => String((it && (it.id || it.url)) || `row_${idx}`);
const curSym = () => (state.platform && state.platform.currency) || '¥';

function toPriceNum(p) {
  const m = String(p || '').replace(/,/g, '').match(/[\d.]+/);
  return m ? parseFloat(m[0]) : NaN;
}

function toSoldNum(s) {
  const m = String(s || '').replace(/,/g, '').match(/([\d.]+)\s*(万|千)?/);
  if (!m) return 0;
  let n = parseFloat(m[1]);
  if (m[2] === '万') n *= 10000;
  if (m[2] === '千') n *= 1000;
  return n;
}

function visibleIndices() {
  const q = state.q.trim().toLowerCase();
  let arr = state.items.map((it, idx) => ({ it, idx }));
  if (q) {
    arr = arr.filter(({ it }) => `${it.title} ${it.shop} ${it.id} ${it.price}`.toLowerCase().includes(q));
  }
  if (state.sort === 'price-asc') {
    arr.sort((a, b) => (toPriceNum(a.it.price) || 1e9) - (toPriceNum(b.it.price) || 1e9));
  } else if (state.sort === 'price-desc') {
    arr.sort((a, b) => (toPriceNum(b.it.price) || -1) - (toPriceNum(a.it.price) || -1));
  } else if (state.sort === 'sold-desc') {
    arr.sort((a, b) => toSoldNum(b.it.sold) - toSoldNum(a.it.sold));
  }
  return arr;
}

/** 纯前端市场分析：均价/价格带/销量头部集中度(CR5)/标题高频卖点词/店铺分布 */
function computeAnalytics(items) {
  const prices = items.map((x) => toPriceNum(x.price)).filter((n) => Number.isFinite(n) && n > 0);
  const avg = prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : 0;
  const min = prices.length ? Math.min(...prices) : 0;
  const max = prices.length ? Math.max(...prices) : 0;

  /* 销量头部集中度（Top5 占比 CR5） */
  const solds = items.map((x) => toSoldNum(x.sold)).filter((n) => n > 0).sort((a, b) => b - a);
  const totalSold = solds.reduce((a, b) => a + b, 0);
  const top5Sold = solds.slice(0, 5).reduce((a, b) => a + b, 0);
  const cr5 = totalSold > 0 ? Math.round((top5Sold / totalSold) * 100) : null;
  const cr5Hint = cr5 == null
    ? '暂无销量数据'
    : cr5 >= 65
      ? '头部高度垄断 · 谨慎切入'
      : cr5 >= 40
        ? '竞争格局温和 · 可做差异化'
        : '流量充分分散 · 新手友好';

  /* 价格带 5 档 */
  const sym = curSym();
  const bands = [];
  if (prices.length) {
    if (max <= min) {
      bands.push({ label: `${sym}${min.toFixed(0)}`, count: prices.length });
    } else {
      const step = Math.max(1, Math.ceil((max - min) / 5));
      for (let i = 0; i < 5; i++) {
        const lo = Math.floor(min + i * step);
        const hi = i === 4 ? Math.ceil(max) : Math.floor(min + (i + 1) * step);
        const cnt = prices.filter((p) => (i === 4 ? p >= lo && p <= hi : p >= lo && p < hi)).length;
        if (cnt > 0) bands.push({ label: `${sym}${lo} ~ ${sym}${hi}`, count: cnt });
      }
    }
  }

  /* 全市场标题高频词根 */
  const wordMap = new Map();
  items.forEach((it) => {
    const unique = new Set(extractRoots(it.title || ''));
    unique.forEach((w) => {
      if (w.length < 2 || w.length > 8) return;
      wordMap.set(w, (wordMap.get(w) || 0) + 1);
    });
  });
  const topWords = [...wordMap.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18);

  /* 店铺分布 */
  const shopMap = new Map();
  items.forEach((it) => {
    const s = (it.shop || '').trim();
    if (!s) return;
    shopMap.set(s, (shopMap.get(s) || 0) + 1);
  });
  const shops = [...shopMap.entries()].sort((a, b) => b[1] - a[1]);

  return { total: items.length, priced: prices.length, avg, min, max, cr5, cr5Hint, bands, topWords, shops };
}

function collapse(root) {
  root.hidden = true;
  if (document.getElementById(PILL_ID)) return syncPill();
  const rail = document.createElement('div');
  rail.id = PILL_ID;
  rail.className = 'spl-rail';
  rail.innerHTML = `<span class="spl-ball" data-rail="expand">${MARK}</span>
    <span class="spl-ball" data-rail="refresh" title="重新扫描">${REFRESH}</span>`;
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
  document.documentElement.appendChild(rail);
  syncPill();
}

function syncPill() {
  const rail = document.getElementById(PILL_ID);
  if (!rail) return;
  const b = rail.querySelector('[data-rail="expand"]');
  if (b) b.title = state.items.length ? `展开商品列表（${state.items.length} 个）` : '展开商品列表';
}

function expand() {
  const pill = document.getElementById(PILL_ID);
  if (pill) pill.remove();
  const root = document.getElementById(ROOT_ID);
  if (root) {
    root.hidden = false;
    refresh(root, { merge: true, forceRender: true });
    return;
  }
  if (currentMod) mountListPanel(currentMod);
}

export function openListPanel() {
  expand();
}

let tipTimer = 0;
function tip(text, type = 'info', ms = 1800) {
  let box = document.getElementById('sp_list_tip');
  if (!box) {
    box = document.createElement('div');
    box.id = 'sp_list_tip';
    box.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:32px', 'transform:translateX(-50%)',
      'z-index:2147483600', 'padding:8px 14px', 'border-radius:9px',
      'font:500 12px/1.4 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif',
      'color:#fff', 'pointer-events:none', 'opacity:0', 'transition:opacity .18s',
      'box-shadow:0 8px 24px rgba(15,23,42,.22)'
    ].join(';');
    document.documentElement.appendChild(box);
  }
  box.textContent = text;
  box.style.background = type === 'error' ? '#e11d48' : type === 'warning' ? '#d97706' : '#0f172a';
  box.style.opacity = '1';
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => { box.style.opacity = '0'; }, ms);
}

/** 查排名定位 */
function findRankMatches() {
  const q = state.rankQ.trim().toLowerCase();
  if (!q) return [];
  const hits = [];
  state.items.forEach((it, i) => {
    if (String(it.id || '').toLowerCase().includes(q) || String(it.shop || '').toLowerCase().includes(q)) {
      hits.push(i);
    }
  });
  return hits;
}

function renderRankResult(root) {
  const resEl = root.querySelector('#spl-rank-res');
  if (!resEl) return;
  if (!state.rankQ.trim()) {
    resEl.textContent = '';
    resEl.className = 'spl-rank-res';
    return;
  }
  const hits = findRankMatches();
  if (!hits.length) {
    resEl.textContent = `当前页未上榜（共 ${state.items.length} 个）`;
    resEl.className = 'spl-rank-res miss';
  } else {
    resEl.textContent = `第 ${hits.map((i) => i + 1).slice(0, 3).join(' / ')} 位（共 ${hits.length} 个）`;
    resEl.className = 'spl-rank-res';
  }
}

function renderBody(root) {
  const box = root.querySelector('.spl-body');
  const filterRow = root.querySelector('.spl-filter');
  const rankRow = root.querySelector('.spl-rankbar');
  const actionRow = root.querySelector('.spl-bar');

  const isStats = state.tab === 'stats';
  if (filterRow) filterRow.style.display = isStats ? 'none' : '';
  if (rankRow) rankRow.style.display = state.tab === 'list' ? '' : 'none';
  if (actionRow) actionRow.style.display = isStats ? 'none' : '';

  if (isStats) {
    const st = computeAnalytics(state.items);
    if (!st.total) {
      box.innerHTML = '<div class="spl-empty">暂无已扫描的商品，无法生成市场分析。</div>';
      return;
    }
    const maxBand = Math.max(1, ...st.bands.map((b) => b.count));
    const maxShop = Math.max(1, ...(st.shops.slice(0, 8).map((s) => s[1])));
    const sym = curSym();
    box.innerHTML = `
      <div class="spl-kpis">
        <div class="spl-kpi accent"><span>已扫商品 / 店铺</span><b>${st.total} / ${st.shops.length || '—'}</b><em>当前页有效商品卡片</em></div>
        <div class="spl-kpi"><span>均价 &amp; 区间</span><b>${st.priced ? `${sym}${st.avg.toFixed(1)}` : '—'}</b><em>${st.priced ? `${sym}${st.min.toFixed(0)} ~ ${sym}${st.max.toFixed(0)}` : '无价格数据'}</em></div>
        <div class="spl-kpi" style="grid-column:1/-1">
          <span>头部集中度（Top5 销量占比）</span>
          <b>${st.cr5 != null ? `${st.cr5}%` : '—'}</b>
          <em>${st.cr5Hint}</em>
        </div>
      </div>

      ${st.bands.length ? `
      <div class="spl-card">
        <div class="spl-card-hd"><b>价格带分布</b><span>${st.priced} 个含价商品</span></div>
        ${st.bands.map((b) => `
          <div class="spl-dist-row">
            <span class="spl-dist-l">${esc(b.label)}</span>
            <span class="spl-dist-track"><span class="spl-dist-fill" style="display:block;width:${Math.max(4, Math.round((b.count / maxBand) * 100))}%"></span></span>
            <span class="spl-dist-n">${b.count} (${Math.round((b.count / st.priced) * 100)}%)</span>
          </div>`).join('')}
      </div>` : ''}

      ${st.topWords.length ? `
      <div class="spl-card">
        <div class="spl-card-hd"><b>全市场标题高频卖点词</b><span>点击按词筛选商品</span></div>
        <div class="spl-words">
          ${st.topWords.map(([w, c]) => `<span class="spl-word" data-filterword="${esc(w)}">${esc(w)}<em>${c}</em></span>`).join('')}
        </div>
      </div>` : ''}

      ${st.shops.length ? `
      <div class="spl-card">
        <div class="spl-card-hd"><b>热门店铺分布</b><span>前 ${Math.min(8, st.shops.length)} 家</span></div>
        ${st.shops.slice(0, 8).map(([name, cnt]) => `
          <div class="spl-dist-row">
            <span class="spl-dist-l" title="${esc(name)}">${esc(name)}</span>
            <span class="spl-dist-track"><span class="spl-dist-fill" style="display:block;width:${Math.max(6, Math.round((cnt / maxShop) * 100))}%"></span></span>
            <span class="spl-dist-n">${cnt} 款</span>
          </div>`).join('')}
      </div>` : ''}

      <button class="spl-btn primary" style="width:100%;height:32px" data-act="report-xlsx">导出市场分析报告（多表 XLSX）</button>`;
    return;
  }

  const vis = visibleIndices();
  if (!vis.length) {
    box.innerHTML = `<div class="spl-empty">${
      state.items.length
        ? '没有符合筛选条件的商品'
        : '这个页面暂未扫到商品卡片。<br>滚到有商品的位置后点右上角刷新即可。'
    }</div>`;
    return;
  }

  const sym = curSym();

  /* 主图 / 车图对比墙 */
  if (state.tab === 'wall') {
    box.innerHTML = `
      <div class="spl-wall">
        ${vis.map(({ it, idx }) => {
          const k = itemKey(it, idx);
          const on = state.checked.has(k);
          const src = it.img || it.rawImg || '';
          const fb = it.rawImg && it.rawImg !== src ? it.rawImg : '';
          return `
          <div class="spl-wcard ${on ? 'on' : ''}" data-wall-id="${esc(k)}" title="${esc(it.title)}">
            ${src ? `<img src="${esc(src)}" data-fallback="${esc(fb)}" referrerpolicy="no-referrer" loading="lazy" alt="" />` : '<div style="aspect-ratio:1/1;background:#f1f5f9"></div>'}
            <span class="spl-wcard-rank">#${idx + 1}</span>
            <span class="spl-wcard-ck"></span>
            <div class="spl-wcard-ft">
              <b>${it.price ? `${sym}${esc(it.price)}` : '—'}</b>
              <span>${it.sold ? esc(it.sold) : ''}</span>
            </div>
          </div>`;
        }).join('')}
      </div>`;
    return;
  }

  /* 商品列表视图 */
  const hitSet = new Set(findRankMatches());
  box.innerHTML = vis.map(({ it, idx }) => {
    const k = itemKey(it, idx);
    const on = state.checked.has(k);
    const src = it.img || it.rawImg || '';
    const fb = it.rawImg && it.rawImg !== src ? it.rawImg : '';
    return `
    <div class="spl-row ${on ? 'on' : ''} ${hitSet.has(idx) ? 'hit' : ''}" data-i="${idx}" data-id="${esc(k)}">
      <button type="button" class="spl-ck ${on ? 'on' : ''}" role="checkbox" aria-checked="${on ? 'true' : 'false'}" data-ck="${esc(k)}" title="选中/取消选中"></button>
      <span class="spl-rank-num">${idx + 1}</span>
      ${src ? `<img class="spl-thumb" src="${esc(src)}" data-fallback="${esc(fb)}" referrerpolicy="no-referrer" loading="lazy" data-img="${idx}" />` : '<span class="spl-thumb" style="display:inline-block"></span>'}
      <div class="spl-main">
        <div class="spl-name" data-open="${esc(it.url)}" title="${esc(it.title)}">${esc(it.title || '(无标题)')}</div>
        <div class="spl-meta">
          ${it.price ? `<span class="spl-price">${sym}${esc(it.price)}</span>` : ''}
          ${it.sold ? `<span>已售 ${esc(it.sold)}</span>` : ''}
          ${it.shop ? `<span class="spl-shop" title="${esc(it.shop)}">${esc(it.shop)}</span>` : ''}
          <span>ID ${esc(it.id)}</span>
        </div>
      </div>
    </div>`;
  }).join('');
  renderRankResult(root);
}

function updateBar(root) {
  const validKeys = new Set(state.items.map((it, idx) => itemKey(it, idx)));
  for (const k of [...state.checked]) {
    if (!validKeys.has(k)) state.checked.delete(k);
  }
  const n = state.checked.size;
  const vis = visibleIndices();
  const visChecked = vis.filter(({ it, idx }) => state.checked.has(itemKey(it, idx))).length;
  const btnPool = root.querySelector('[data-act="add-pool"]');
  const btnCsv = root.querySelector('[data-act="csv"]');
  const btnXlsx = root.querySelector('[data-act="xlsx"]');
  const btnImg = root.querySelector('[data-act="img"]');
  if (btnPool) { btnPool.disabled = !n; btnPool.textContent = n ? `入池(${n})` : '入选品池'; }
  if (btnCsv) { btnCsv.disabled = !n; btnCsv.textContent = n ? `CSV(${n})` : 'CSV'; }
  if (btnXlsx) { btnXlsx.disabled = !n; btnXlsx.textContent = n ? `XLSX(${n})` : 'XLSX'; }
  if (btnImg) { btnImg.disabled = !n; btnImg.textContent = n ? `下主图(${n})` : '下载主图'; }
  const allBtn = root.querySelector('[data-act="all"]');
  if (allBtn) {
    const isAll = vis.length > 0 && visChecked === vis.length;
    const isPartial = visChecked > 0 && visChecked < vis.length;
    allBtn.classList.toggle('on', isAll);
    allBtn.classList.toggle('partial', isPartial);
    allBtn.setAttribute('aria-checked', isAll ? 'true' : isPartial ? 'mixed' : 'false');
  }
}

const MAX_ACCUM_ITEMS = 1000;

function mergeScannedItems(prevItems, nextItems) {
  const merged = prevItems.slice();
  const byKey = new Map();
  const byImg = new Map();
  const byTitlePrice = new Map();

  const indexOf = (it, i) => {
    const k = itemKey(it, i);
    byKey.set(k, i);
    if (it.img) byImg.set(it.img, i);
    if (it.title && it.price) byTitlePrice.set(`${it.title}|${it.price}`, i);
  };
  merged.forEach(indexOf);

  let added = 0;
  let updated = 0;

  for (let i = 0; i < nextItems.length; i++) {
    const it = nextItems[i];
    const k = itemKey(it, i);
    const tp = it.title && it.price ? `${it.title}|${it.price}` : '';
    let hitIdx = byKey.has(k) ? byKey.get(k) : undefined;
    if (hitIdx === undefined && it.img && byImg.has(it.img)) hitIdx = byImg.get(it.img);
    if (hitIdx === undefined && tp && byTitlePrice.has(tp)) hitIdx = byTitlePrice.get(tp);

    if (hitIdx !== undefined) {
      const old = merged[hitIdx];
      let dirty = false;
      /* 若旧记录是临时 tb_ 键而新扫描拿到真实数字 ID，平滑升级并迁移勾选态 */
      const oldKey = itemKey(old, hitIdx);
      if (/^tb_/.test(old.id || '') && /^\d{6,}$/.test(it.id || '')) {
        old.id = it.id;
        if (state.checked.has(oldKey)) {
          state.checked.delete(oldKey);
          state.checked.add(itemKey(old, hitIdx));
        }
        dirty = true;
      }
      if (!old.img && it.img) { old.img = it.img; dirty = true; }
      if (!old.rawImg && it.rawImg) { old.rawImg = it.rawImg; dirty = true; }
      if ((!old.title || old.title.length < 4) && it.title) { old.title = it.title; dirty = true; }
      if (!old.price && it.price) { old.price = it.price; dirty = true; }
      if (!old.sold && it.sold) { old.sold = it.sold; dirty = true; }
      if (!old.shop && it.shop) { old.shop = it.shop; dirty = true; }
      if ((old.url === location.href || !old.url) && it.url && it.url !== location.href) { old.url = it.url; dirty = true; }
      if (dirty) {
        indexOf(old, hitIdx);
        updated += 1;
      }
    } else if (merged.length < MAX_ACCUM_ITEMS) {
      const ni = merged.length;
      merged.push(it);
      indexOf(it, ni);
      added += 1;
    }
  }

  return { items: merged, added, updated };
}

function refresh(root, opts = {}) {
  const merge = !!opts.merge;
  const forceRender = !!opts.forceRender;
  const r = scanList();
  state.platform = r.platform || state.platform;

  let changed = true;
  if (merge && state.items.length) {
    const res = mergeScannedItems(state.items, r.items);
    state.items = res.items;
    changed = res.added > 0 || res.updated > 0;
  } else {
    state.items = r.items;
    /* 保留仍然在当前页的已选商品 ID，避免重置扫描时丢失仍在页内的勾选 */
    const nextKeys = new Set(r.items.map((it, idx) => itemKey(it, idx)));
    const kept = new Set();
    state.checked.forEach((k) => { if (nextKeys.has(k)) kept.add(k); });
    state.checked = kept;
  }

  const pill = root.querySelector('.spl-pill');
  if (pill) {
    pill.textContent = state.platform
      ? `${state.platform.name} · ${state.items.length}`
      : `${state.items.length} 条`;
  }
  syncPill();

  /* 面板收起或无新增/变更时跳过 DOM 重绘，保持滚动流畅且不打断面板内滚动位置 */
  if (root.hidden || (!changed && !forceRender)) return;

  const bodyEl = root.querySelector('.spl-body');
  const prevScrollTop = bodyEl ? bodyEl.scrollTop : 0;
  renderBody(root);
  if (bodyEl && merge && prevScrollTop > 0) bodyEl.scrollTop = prevScrollTop;
  updateBar(root);
}

function csvOf(items) {
  const head = ['排名', '商品ID', '标题', '价格', '销量', '店铺', '主图', '链接'];
  const rows = items.map((it, i) => [
    i + 1, it.id, it.title, it.price, it.sold, it.shop, it.img, it.url
  ].map((v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(','));
  return [head.join(','), ...rows].join('\r\n');
}

export function mountListPanel(mod) {
  currentMod = mod;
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
      <span class="spl-logo">${MARK}</span>
      <span class="spl-title">${isOrderPage() ? '订单商品' : '市场与列表'}</span>
      <span class="spl-pill">扫描中…</span>
      <span class="spl-sp"></span>
      <button class="spl-op" data-act="refresh" title="重新扫描">${REFRESH}</button>
      <button class="spl-op" data-act="close" title="收起面板">${COLLAPSE}</button>
    </div>
    <div class="spl-tabs">
      <button class="spl-tab on" data-tab="list">商品列表</button>
      <button class="spl-tab" data-tab="wall">主图对比墙</button>
      <button class="spl-tab" data-tab="stats">市场分析</button>
    </div>
    <div class="spl-filter">
      <input class="spl-search" id="spl-q" placeholder="筛选标题 / 店铺 / 商品 ID…" />
      <select class="spl-sort" id="spl-sort">
        <option value="default">默认排序</option>
        <option value="price-asc">价格 ↑</option>
        <option value="price-desc">价格 ↓</option>
        <option value="sold-desc">销量 ↓</option>
      </select>
    </div>
    <div class="spl-rankbar">
      <span style="color:#64748b;white-space:nowrap">查排名</span>
      <input id="spl-rank" placeholder="输入自家商品ID或店铺名定位当前页排名…" />
      <span class="spl-rank-res" id="spl-rank-res"></span>
    </div>
    <div class="spl-bar">
      <button type="button" class="spl-all" role="checkbox" aria-checked="false" data-act="all">
        <span class="spl-ck" aria-hidden="true"></span>
        <span>全选</span>
      </button>
      <button class="spl-btn" data-act="add-pool" disabled>入选品池</button>
      <button class="spl-btn" data-act="csv" disabled>CSV</button>
      <button class="spl-btn" data-act="xlsx" disabled>XLSX</button>
      <button class="spl-btn primary" data-act="img" disabled>下载主图</button>
    </div>
    <div class="spl-body"></div>
    <div class="spl-foot">
      <span>向下滑动自动增量采集 · 右上角可重置重扫</span>
      <span>ShopPrism</span>
    </div>`;
  document.documentElement.appendChild(root);

  refresh(root, { forceRender: true });

  /* 节流增量补扫：供首屏延迟渲染、滚动加载更多、DOM 新增商品共用 */
  let scanTimer = 0;
  let lastScanAt = 0;
  const scheduleIncrementalScan = (delay = 600) => {
    clearTimeout(scanTimer);
    const wait = Math.max(delay, 900 - (Date.now() - lastScanAt));
    scanTimer = setTimeout(() => {
      if (!document.getElementById(ROOT_ID)) return;
      lastScanAt = Date.now();
      refresh(root, { merge: true });
    }, wait);
  };

  [1200, 3200, 6500].forEach((ms) => {
    setTimeout(() => {
      if (!document.getElementById(ROOT_ID)) return;
      refresh(root, { merge: true });
    }, ms);
  });

  /* 无限滚动主页 / 瀑布流（淘宝首页、1688、拼多多等）：向下滑动自动增量补扫新出现的商品 */
  if (scrollHandler) window.removeEventListener('scroll', scrollHandler, true);
  scrollHandler = (ev) => {
    if (!document.getElementById(ROOT_ID)) {
      window.removeEventListener('scroll', scrollHandler, true);
      return;
    }
    /* 忽略面板自身内部滚动 */
    if (ev && ev.target && ev.target.closest && ev.target.closest(`#${ROOT_ID}`)) return;
    scheduleIncrementalScan(450);
  };
  window.addEventListener('scroll', scrollHandler, { passive: true, capture: true });

  /* 监听页面新增商品 DOM（无限滚动追加、虚拟列表替换、异步渲染均会自动增量收入） */
  const startDomWatch = () => {
    if (domObserver) { try { domObserver.disconnect(); } catch (e) {} }
    if (!document.body) return;
    domObserver = new MutationObserver((mutations) => {
      if (!document.getElementById(ROOT_ID)) { domObserver.disconnect(); return; }
      const hasAdded = mutations.some((m) => m.addedNodes && m.addedNodes.length > 0);
      if (!hasAdded) return;
      scheduleIncrementalScan(700);
    });
    domObserver.observe(document.body, { childList: true, subtree: true });
  };
  startDomWatch();

  clearInterval(hrefWatchTimer);
  let lastHref = location.href;
  hrefWatchTimer = setInterval(() => {
    if (!document.getElementById(ROOT_ID)) {
      clearInterval(hrefWatchTimer);
      if (domObserver) { try { domObserver.disconnect(); } catch (e) {} }
      if (scrollHandler) window.removeEventListener('scroll', scrollHandler, true);
      return;
    }
    if (location.href !== lastHref) {
      lastHref = location.href;
      /* URL 变化（翻页/换词/切类目）时先清旧重扫，随后继续增量采集 */
      setTimeout(() => { if (document.getElementById(ROOT_ID)) refresh(root, { merge: false, forceRender: true }); }, 900);
      setTimeout(() => { if (document.getElementById(ROOT_ID)) refresh(root, { merge: true }); }, 2500);
    }
  }, 1500);

  root.querySelector('#spl-q').addEventListener('input', (e) => {
    state.q = e.target.value || '';
    renderBody(root);
    updateBar(root);
  });
  root.querySelector('#spl-sort').addEventListener('change', (e) => {
    state.sort = e.target.value || 'default';
    renderBody(root);
    updateBar(root);
  });
  root.querySelector('#spl-rank').addEventListener('input', (e) => {
    state.rankQ = e.target.value || '';
    renderBody(root);
    const hit = root.querySelector('.spl-row.hit');
    if (hit) hit.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  /* 缩略图加载失败时自动回退到页面原始 rawImg（避免原图归一化在个别图床上 404 显示裂图） */
  root.addEventListener('error', (ev) => {
    const el = ev.target;
    if (!el || el.tagName !== 'IMG') return;
    const fb = el.getAttribute('data-fallback');
    if (fb && el.src !== fb) {
      el.removeAttribute('data-fallback');
      el.src = fb;
    }
  }, true);

  root.addEventListener('click', async (ev) => {
    const t = ev.target;

    const tabBtn = t.closest('[data-tab]');
    if (tabBtn) {
      state.tab = tabBtn.getAttribute('data-tab');
      root.querySelectorAll('.spl-tab').forEach((b) => b.classList.toggle('on', b === tabBtn));
      renderBody(root);
      updateBar(root);
      return;
    }

    const filterWord = t.closest('[data-filterword]');
    if (filterWord) {
      const w = filterWord.getAttribute('data-filterword') || '';
      state.q = w;
      state.tab = 'list';
      root.querySelector('#spl-q').value = w;
      root.querySelectorAll('.spl-tab').forEach((b) => b.classList.toggle('on', b.getAttribute('data-tab') === 'list'));
      renderBody(root);
      updateBar(root);
      return;
    }

    /* 全选 / 取消全选当前可见商品 */
    const allBtn = t.closest('[data-act="all"]');
    if (allBtn) {
      const vis = visibleIndices();
      const allSelected = vis.length > 0 && vis.every(({ it, idx }) => state.checked.has(itemKey(it, idx)));
      if (allSelected) vis.forEach(({ it, idx }) => state.checked.delete(itemKey(it, idx)));
      else vis.forEach(({ it, idx }) => state.checked.add(itemKey(it, idx)));
      renderBody(root);
      updateBar(root);
      return;
    }

    /* 主图对比墙点击选中 */
    const wcard = t.closest('[data-wall-id]');
    if (wcard) {
      const k = wcard.getAttribute('data-wall-id');
      if (state.checked.has(k)) state.checked.delete(k); else state.checked.add(k);
      wcard.classList.toggle('on', state.checked.has(k));
      updateBar(root);
      return;
    }

    if (t.closest('[data-act="close"]')) { collapse(root); return; }
    if (t.closest('[data-act="refresh"]')) { refresh(root, { merge: false, forceRender: true }); tip(`已重新扫描：${state.items.length} 个商品`); return; }

    const openNode = t.closest('[data-open]');
    if (openNode) {
      const url = openNode.getAttribute('data-open');
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }

    const imgNode = t.closest('[data-img]');
    if (imgNode) {
      const it = state.items[Number(imgNode.getAttribute('data-img'))];
      if (it && it.img) window.open(it.img, '_blank', 'noopener,noreferrer');
      return;
    }

    /* 点击复选框或整行空白区域均可切换选中（避免宿主 CSS 影响原生 checkbox 或点不中） */
    const ckNode = t.closest('[data-ck]');
    const rowNode = ckNode ? ckNode.closest('.spl-row') : t.closest('.spl-row');
    if (rowNode) {
      const k = (ckNode && ckNode.getAttribute('data-ck')) || rowNode.getAttribute('data-id');
      if (k) {
        if (state.checked.has(k)) state.checked.delete(k); else state.checked.add(k);
        const on = state.checked.has(k);
        rowNode.classList.toggle('on', on);
        const ckEl = rowNode.querySelector('.spl-ck');
        if (ckEl) {
          ckEl.classList.toggle('on', on);
          ckEl.setAttribute('aria-checked', on ? 'true' : 'false');
        }
        updateBar(root);
      }
      return;
    }

    if (t.closest('[data-act="report-xlsx"]')) {
      const st = computeAnalytics(state.items);
      const sheets = [
        {
          name: '商品列表',
          headers: ['排名', '商品ID', '标题', '价格', '销量', '店铺', '主图', '链接'],
          rows: state.items.map((it, i) => [i + 1, it.id, it.title, it.price, it.sold, it.shop, it.img, it.url])
        }
      ];
      if (st.bands.length) {
        sheets.push({
          name: '价格带分布',
          headers: ['价格区间', '商品数', '占比'],
          rows: st.bands.map((b) => [b.label, b.count, `${((b.count / st.priced) * 100).toFixed(1)}%`])
        });
      }
      if (st.topWords.length) {
        sheets.push({
          name: '标题高频词',
          headers: ['高频卖点词', '出现商品数'],
          rows: st.topWords
        });
      }
      if (st.shops.length) {
        sheets.push({
          name: '店铺分布',
          headers: ['店铺名称', '上榜商品数'],
          rows: st.shops
        });
      }
      const name = `市场分析_${state.platform ? state.platform.name : '商品'}_${state.items.length}条.xlsx`;
      try {
        await downloadMultiSheetXlsx(sheets, name);
        tip(`已导出 ${sheets.length} 个工作表市场报告`);
      } catch (e) {
        tip('导出失败：' + ((e && e.message) || e), 'error');
      }
      return;
    }

    const picked = state.items.filter((it, idx) => state.checked.has(itemKey(it, idx)));

    if (t.closest('[data-act="add-pool"]')) {
      if (!picked.length) return;
      let added = 0;
      for (const it of picked) {
        const r = await savePoolItem({
          platform: state.platform ? state.platform.name : '列表页',
          itemId: it.id,
          title: it.title,
          price: it.price,
          sales: it.sold,
          shopName: it.shop,
          image: it.img,
          url: it.url
        });
        if (r && r.added) added += 1;
      }
      tip(`已将 ${picked.length} 款商品同步到选品池（新增 ${added} 款）`);
      return;
    }

    if (t.closest('[data-act="csv"]')) {
      if (!picked.length) return;
      const name = `${isOrderPage() ? '订单商品' : '商品列表'}_${state.platform ? state.platform.name : '未知'}_${picked.length}条.csv`;
      try {
        await downloadText(csvOf(picked), name, 'text/csv;charset=utf-8');
        tip(`已导出 ${picked.length} 条（CSV）`);
      } catch (e) {
        tip('导出失败：' + ((e && e.message) || e), 'error');
      }
      return;
    }

    if (t.closest('[data-act="xlsx"]')) {
      if (!picked.length) return;
      const name = `${isOrderPage() ? '订单商品' : '商品列表'}_${state.platform ? state.platform.name : '未知'}_${picked.length}条.xlsx`;
      try {
        const head = ['排名', '商品ID', '标题', '价格', '销量', '店铺', '主图', '链接'];
        const rows = picked.map((it, i) => [i + 1, it.id, it.title, it.price, it.sold, it.shop, it.img, it.url]);
        await downloadXlsx(head, rows, name);
        tip(`已导出 ${picked.length} 条（XLSX）`);
      } catch (e) {
        tip('导出失败：' + ((e && e.message) || e), 'error');
      }
      return;
    }

    if (t.closest('[data-act="img"]')) {
      const files = picked
        .filter((x) => x.img)
        .map((x, idx) => ({
          name: `${String(idx + 1).padStart(2, '0')}_${safePath(x.id)}_${safePath((x.title || '').slice(0, 24))}`,
          url: x.img
        }));
      if (!files.length) { tip('所选商品没有主图', 'warning'); return; }
      const runBatch = async (subset, modal) => {
        const r = await downloadFiles(subset, {
          zip: subset.length > 1,
          zipName: `主图车图_${subset.length}张`,
          onFile: (i, patch) => modal.updateFile(subset[i]._origIdx != null ? subset[i]._origIdx : i, patch),
          onStage: (st, info) => modal.stage(st, info)
        });
        if (r && r.success === false && r.error) tip(r.error, 'error', 2600);
      };
      const modal = openTaskModal({
        title: `下载主图车图 (${files.length})`,
        files,
        onRetry: (failedIndices) => {
          const retryList = failedIndices.map((i) => ({ ...files[i], _origIdx: i }));
          runBatch(retryList, modal);
        }
      });
      try {
        await runBatch(files, modal);
      } catch (e) {
        tip('下载失败：' + ((e && e.message) || e), 'error');
      }
    }
  });
}
