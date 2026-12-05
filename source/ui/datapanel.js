/**
 * ui/datapanel.js —— 数据页模式面板
 *
 * 用在商家后台类页面（生意参谋 / 电商罗盘 / 千牛 / 抖店 / 拼多多商家 / 万相台…）。
 * 这些页面没有商品素材可抓，但都有一件事值得做：**把当前页的表格变成可用的数据**。
 *
 * 能力：
 *   · 自动识别页面里所有 <table>（含分页表格、嵌套表）
 *   · 单表复制（TSV，可直接粘进 Excel）/ 单表导出 CSV
 *   · 全部导出（多表合并成一个 CSV，带分区标题）
 *   · 刷新重新扫描
 */
import { callBackground } from '../core/util.js';
import { downloadXlsx } from '../core/xlsx.js';

const CSS_ID = 'sp_data_css';
const ROOT_ID = 'dts_item';

/* 数据页模式不走素材面板的 toast 通道，自己来一个 */
let tipTimer = 0;
function tip(text, type = 'info', ms = 1800) {
  let box = document.getElementById('sp_data_tip');
  if (!box) {
    box = document.createElement('div');
    box.id = 'sp_data_tip';
    box.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:32px', 'transform:translateX(-50%)',
      'z-index:2147483600', 'padding:8px 14px', 'border-radius:8px',
      'font:12px/1.4 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif',
      'color:#fff', 'pointer-events:none', 'opacity:0', 'transition:opacity .2s'
    ].join(';');
    document.documentElement.appendChild(box);
  }
  box.textContent = text;
  box.style.background = type === 'error' ? '#b42318' : type === 'success' ? '#0f7b3f' : '#1b1f27';
  box.style.opacity = '1';
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => { box.style.opacity = '0'; }, ms);
}

const CSS = `
.spd-wrap{position:fixed;right:16px;top:120px;width:320px;max-height:min(720px,84vh);z-index:2147483000;
  display:flex;flex-direction:column;background:var(--sp-bg,#fff);border:1px solid var(--sp-line,rgba(15,17,21,.12));
  border-radius:10px;box-shadow:0 8px 28px rgba(15,17,21,.14);
  font:12px/1.5 var(--sp-font,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);color:var(--sp-ink,#0f1115);overflow:hidden}
.spd-top{display:flex;align-items:center;gap:8px;padding:9px 10px;border-bottom:1px solid var(--sp-line,rgba(15,17,21,.1));flex:0 0 auto}
.spd-dot{width:7px;height:7px;border-radius:50%;background:#0551fd;flex:0 0 auto}
.spd-name{font-weight:600;font-size:12px}
.spd-mode{font-size:10px;color:#6b7280;background:rgba(15,17,21,.06);padding:1px 5px;border-radius:4px}
.spd-ops{margin-left:auto;display:flex;gap:2px}
.spd-ops>span{width:22px;height:22px;display:grid;place-items:center;border-radius:6px;cursor:pointer;color:#6b7280}
.spd-ops>span:hover{background:rgba(15,17,21,.06);color:#0f1115}
.spd-body{padding:10px;overflow:auto;flex:1 1 auto}
.spd-hint{color:#6b7280;line-height:1.7;margin-bottom:8px}
.spd-sum{display:flex;align-items:baseline;gap:6px;margin-bottom:8px}
.spd-sum b{font-size:16px;font-weight:600}
.spd-sum span{color:#6b7280;font-size:11px}
.spd-all{display:flex;gap:6px;margin-bottom:10px}
.spd-btn{flex:1;height:28px;border:1px solid rgba(15,17,21,.22);border-radius:7px;background:#fff;color:#0f1115;
  font:500 12px/1 inherit;cursor:pointer;transition:background .18s,border-color .18s}
.spd-btn:hover{background:rgba(15,17,21,.04);border-color:rgba(15,17,21,.35)}
.spd-btn.pri{background:#0551fd;border-color:#0551fd;color:#fff}
.spd-btn.pri:hover{background:#0546d8}
.spd-btn:active{transform:translateY(1px) scale(.985)}
.spd-tb{border:1px solid rgba(15,17,21,.12);border-radius:8px;padding:8px;margin-bottom:8px}
.spd-tb-h{display:flex;align-items:center;gap:6px;margin-bottom:6px}
.spd-tb-n{font-weight:600;font-size:11.5px}
.spd-tb-m{color:#6b7280;font-size:10.5px;margin-left:auto}
.spd-mini{height:22px;padding:0 7px;border:1px solid rgba(15,17,21,.2);border-radius:5px;background:#fff;
  font:500 11px/1 inherit;color:#0f1115;cursor:pointer}
.spd-mini:hover{background:rgba(15,17,21,.05)}
.spd-prev{font-size:10.5px;color:#6b7280;line-height:1.5;max-height:34px;overflow:hidden;
  font-family:ui-monospace,Consolas,monospace;word-break:break-all}
.spd-empty{color:#6b7280;line-height:1.75;padding:4px 0}
.spd-empty b{color:#0f1115;font-weight:500}
.spd-collapsed{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;cursor:pointer;
  background:#0551fd;color:#fff;font-weight:600;font-size:12px}
`;

/* ---------------- 表格读取 ---------------- */

const cellText = (td) => String(td.innerText || td.textContent || '')
  .replace(/\s+/g, ' ')
  .trim();

function readTable(table) {
  const rows = [];
  const trs = table.querySelectorAll('tr');
  trs.forEach((tr) => {
    const cells = [];
    tr.querySelectorAll('th,td').forEach((td) => {
      const t = cellText(td);
      const span = Math.max(1, Number(td.colSpan) || 1);
      cells.push(t);
      /* colspan 补空位，保证列对齐 */
      for (let i = 1; i < span; i++) cells.push('');
    });
    if (cells.some((c) => c)) rows.push(cells);
  });
  return rows;
}

/** 页面里所有「像表格」的东西：真表格 + 角色表格 + 结构规整的 div 网格 */
function scanTables() {
  const out = [];
  const seen = new Set();

  const push = (rows, label) => {
    if (!rows.length) return;
    const maxCol = Math.max(...rows.map((r) => r.length));
    if (maxCol < 2 || rows.length < 2) return;
    const sig = rows.slice(0, 2).map((r) => r.join('|')).join('#') + '@' + rows.length + 'x' + maxCol;
    if (seen.has(sig)) return;
    seen.add(sig);
    out.push({ rows, label, cols: maxCol });
  };

  document.querySelectorAll('table').forEach((t, i) => {
    if (!t.offsetParent && t.getBoundingClientRect().height === 0) return;
    const rows = readTable(t);
    const cap = (t.caption && cellText(t.caption)) || '';
    const head = rows[0] ? rows[0].filter(Boolean).slice(0, 2).join(' / ') : '';
    push(rows, cap || head || `表格 ${i + 1}`);
  });

  document.querySelectorAll('[role="table"],[role="grid"]').forEach((t, i) => {
    const rows = [];
    t.querySelectorAll('[role="row"]').forEach((tr) => {
      const cells = [];
      tr.querySelectorAll('[role="cell"],[role="columnheader"],[role="rowheader"]').forEach((td) => {
        cells.push(cellText(td));
      });
      if (cells.some((c) => c)) rows.push(cells);
    });
    const head = rows[0] ? rows[0].filter(Boolean).slice(0, 2).join(' / ') : '';
    push(rows, head || `网格 ${i + 1}`);
  });

  return out;
}

/* ---------------- 导出 ---------------- */

const csvCell = (v) => {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
const toTsv = (rows) => rows.map((r) => r.map((c) => String(c == null ? '' : c).replace(/\t/g, ' ')).join('\t')).join('\n');

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

async function downloadCsv(rows, name) {
  /* 加 BOM，Excel 打开不乱码 */
  const csv = '\uFEFF' + toCsv(rows);
  const b64 = btoa(unescape(encodeURIComponent(csv)));
  const res = await callBackground('DownloadFile', {
    url: '',
    base64: b64,
    contentType: 'text/csv;charset=utf-8',
    filename: `${name}_${stamp()}.csv`
  });
  if (res && res.success) tip(`已导出 ${rows.length} 行`, 'success');
  else tip('导出失败：' + ((res && res.error) || '未知'), 'error', 2400);
}

const copyText = (text, msg) => {
  navigator.clipboard.writeText(text)
    .then(() => tip(msg || '已复制', 'success'),
      () => tip('复制失败', 'error'));
};

/* ---------------- 面板 ---------------- */

const ICON_REFRESH = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M13.1 8a5.1 5.1 0 1 1-1.55-3.63" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M13.3 2.7v2.9h-2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_COLLAPSE = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M9.6 3.6 5.2 8l4.4 4.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function mountDataPanel(mod) {
  if (document.getElementById(ROOT_ID)) return;

  if (!document.getElementById(CSS_ID)) {
    const st = document.createElement('style');
    st.id = CSS_ID;
    st.textContent = CSS;
    document.documentElement.appendChild(st);
  }

  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.className = 'spd-wrap';
  document.documentElement.appendChild(root);

  const state = { tables: [], collapsed: false };

  const title = (mod && mod.name) || '数据页';
  const pageName = (() => {
    const t = (document.title || '').split(/[-_|]/)[0].trim();
    return t.slice(0, 18) || title;
  })();

  function render() {
    if (state.collapsed) {
      root.className = '';
      root.style.cssText = 'position:fixed;right:16px;top:120px;z-index:2147483000;';
      root.innerHTML = '<div class="spd-collapsed" title="展开 ShopPrism">SP</div>';
      root.querySelector('.spd-collapsed').onclick = () => { state.collapsed = false; render(); };
      return;
    }
    root.className = 'spd-wrap';
    root.style.cssText = '';

    const total = state.tables.length;
    const rowsAll = state.tables.reduce((s, t) => s + t.rows.length, 0);

    root.innerHTML = `
      <div class="spd-top">
        <i class="spd-dot"></i>
        <span class="spd-name">ShopPrism</span>
        <span class="spd-mode">数据页</span>
        <span class="spd-ops">
          <span class="act-refresh" title="重新扫描">${ICON_REFRESH}</span>
          <span class="act-collapse" title="折叠">${ICON_COLLAPSE}</span>
        </span>
      </div>
      <div class="spd-body">
        <div class="spd-sum"><b>${total}</b><span>张表 · ${rowsAll} 行 · ${pageName}</span></div>
        ${total ? `
          <div class="spd-all">
            <button class="spd-btn pri act-all-csv">全部导出 CSV</button>
            <button class="spd-btn act-all-xlsx">全部导出 xlsx</button>
            <button class="spd-btn act-all-copy">全部复制</button>
          </div>` : ''}
        ${total ? state.tables.map((t, i) => `
          <div class="spd-tb">
            <div class="spd-tb-h">
              <span class="spd-tb-n">${escapeHtml(t.label).slice(0, 14)}</span>
              <span class="spd-tb-m">${t.rows.length}×${t.cols}</span>
            </div>
            <div class="spd-prev">${escapeHtml(t.rows[0].filter(Boolean).slice(0, 6).join(' | ')).slice(0, 90)}</div>
            <div style="display:flex;gap:6px;margin-top:6px">
              <button class="spd-mini act-copy" data-i="${i}">复制</button>
              <button class="spd-mini act-csv" data-i="${i}">CSV</button>
            </div>
          </div>`).join('') : `
          <div class="spd-empty">
            这个页面没有可识别的表格。<br>
            <b>可能的原因：</b>数据还没加载完，或者页面用的是 canvas / SVG 图表。<br>
            等数据出来后点右上角刷新。
          </div>`}
      </div>`;

    root.querySelector('.act-refresh').onclick = () => { scan(); render(); tip(`重新扫描：${state.tables.length} 张表`); };
    root.querySelector('.act-collapse').onclick = () => { state.collapsed = true; render(); };

    const allCsv = root.querySelector('.act-all-csv');
    if (allCsv) allCsv.onclick = () => exportAll();
    const allXlsx = root.querySelector('.act-all-xlsx');
    if (allXlsx) allXlsx.onclick = () => exportAllXlsx();
    const allCopy = root.querySelector('.act-all-copy');
    if (allCopy) allCopy.onclick = () => copyText(
      state.tables.map((t) => `# ${t.label}\n${toTsv(t.rows)}`).join('\n\n'),
      `已复制 ${state.tables.length} 张表`
    );

    root.querySelectorAll('.act-copy').forEach((b) => {
      b.onclick = () => {
        const t = state.tables[Number(b.dataset.i)];
        copyText(toTsv(t.rows), `已复制 ${t.rows.length} 行`);
      };
    });
    root.querySelectorAll('.act-csv').forEach((b) => {
      b.onclick = () => {
        const t = state.tables[Number(b.dataset.i)];
        downloadCsv(t.rows, sanitize(t.label));
      };
    });
  }

  function exportAll() {
    if (state.tables.length === 1) return downloadCsv(state.tables[0].rows, sanitize(state.tables[0].label));
    const merged = [];
    state.tables.forEach((t, i) => {
      if (i) merged.push([]);
      merged.push([`# ${t.label}`]);
      t.rows.forEach((r) => merged.push(r));
    });
    downloadCsv(merged, sanitize(pageName) + '_全部表格');
  }

  function exportAllXlsx() {
    if (!state.tables.length) return;
    /* xlsx 单表直接导出；多表按第一张表导出（xlsx 规范里一表一 sheet，
       这里保持简单：只导当前最大的表，避免把不同结构的表混在一起） */
    const t = state.tables.length === 1
      ? state.tables[0]
      : state.tables.reduce((a, b) => (b.rows.length > a.rows.length ? b : a));
    const name = `${sanitize(t.label)}_${stamp()}.xlsx`;
    downloadXlsx(t.rows[0] || [], t.rows.slice(1), name)
      .then(() => tip(`已导出 ${t.rows.length} 行`, 'success'))
      .catch((e) => tip('导出失败：' + ((e && e.message) || e), 'error', 2400));
  }

  function scan() {
    try { state.tables = scanTables(); } catch (e) { state.tables = []; }
  }

  scan();
  render();

  /* 后台页面多是异步渲染：观察 DOM 变化，表格出现后自动补一次扫描 */
  let timer = 0;
  const obs = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const before = state.tables.length;
      scan();
      if (state.tables.length !== before) render();
    }, 900);
  });
  try { obs.observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
  setTimeout(() => { try { obs.disconnect(); } catch (e) {} }, 60000);
}

function sanitize(s) {
  return String(s || '数据').replace(/[\\/:*?"<>|%\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || '数据';
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
