/**
 * ui/datapanel.js —— 商家后台数据页面板
 *
 * 能力：
 *   · 自动识别页面所有 <table> / [role="table"] / [role="grid"]
 *   · 生意参谋页面自动扫描 localStorage 加密缓存并本地 AES-128-CBC 解密
 *   · 支持粘贴参谋 hex 密文一键本地解密并自动补 18 项衍生指标
 *   · 多表全部导出为 Multi-Sheet XLSX（一表一工作表）/ 合并 CSV / TSV 复制
 *   · 统一现代浅色通透顶栏 + 浅色毛玻璃收起竖条
 */
import { callBackground } from '../core/util.js';
import { downloadXlsx, downloadMultiSheetXlsx } from '../core/xlsx.js';
import { scanSycmCache, decryptSycmHex, objectsToTable, enrichTableWithDerived } from '../core/sycm.js';

const CSS_ID = 'sp_data_css';
const ROOT_ID = 'dts_item';

const MARK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.4 4 18.8h16L12 4.4Z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M1.4 11.7h4.9" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M14.9 9.7 22.5 5.6" stroke="#ffdf8a" stroke-width="1.7" stroke-linecap="round"/><path d="M16.2 11.9h6.3" stroke="#9bf0be" stroke-width="1.7" stroke-linecap="round"/><path d="M17.4 14.1 22.5 18.2" stroke="#ffb3b3" stroke-width="1.7" stroke-linecap="round"/></svg>`;
const ICON_REFRESH = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M13.1 8a5.1 5.1 0 1 1-1.55-3.63" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M13.3 2.7v2.9h-2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_COLLAPSE = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M9.6 3.6 5.2 8l4.4 4.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let tipTimer = 0;
function tip(text, type = 'info', ms = 1800) {
  let box = document.getElementById('sp_data_tip');
  if (!box) {
    box = document.createElement('div');
    box.id = 'sp_data_tip';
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
  box.style.background = type === 'error' ? '#e11d48' : type === 'success' ? '#059669' : '#0f172a';
  box.style.opacity = '1';
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => { box.style.opacity = '0'; }, ms);
}

const CSS = `
.spd-wrap{position:fixed;right:0;top:100px;width:348px;max-height:calc(100vh - 130px);z-index:2147483000;
  display:flex;flex-direction:column;background:#f8fafc;border:1px solid rgba(15,23,42,.09);border-right:0;
  border-radius:14px 0 0 14px;box-shadow:0 4px 12px rgba(15,23,42,.06),0 18px 40px -12px rgba(15,23,42,.16);
  font:12px/1.55 var(--sp-font,"Inter",-apple-system,"PingFang SC","Microsoft YaHei",sans-serif);
  color:#0f172a;overflow:hidden;font-variant-numeric:tabular-nums}
.spd-wrap,.spd-wrap *{box-sizing:border-box}
.spd-top{display:flex;align-items:center;gap:8px;padding:10px 12px;background:rgba(255,255,255,.94);
  backdrop-filter:blur(14px);border-bottom:1px solid rgba(15,23,42,.07);flex:0 0 auto}
.spd-logo{width:24px;height:24px;border-radius:7px;background:linear-gradient(145deg,#0f172a,#1e293b);
  box-shadow:0 2px 5px rgba(15,23,42,.18);display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto}
.spd-logo svg{width:14px;height:14px;display:block}
.spd-name{font-weight:600;font-size:13.5px;color:#0f172a}
.spd-mode{height:19px;padding:0 7px;border-radius:999px;background:#eff6ff;color:#2563eb;
  border:1px solid rgba(37,99,235,.14);font-size:10.5px;font-weight:600;display:inline-flex;align-items:center}
.spd-ops{margin-left:auto;display:flex;gap:2px}
.spd-ops>span{width:26px;height:26px;display:grid;place-items:center;border-radius:7px;cursor:pointer;color:#64748b;transition:background .15s,color .15s}
.spd-ops>span:hover{background:#f1f5f9;color:#0f172a}

.spd-body{padding:10px;overflow:auto;flex:1 1 auto}
.spd-sum-card{padding:10px 12px;border-radius:11px;background:#fff;border:1px solid rgba(15,23,42,.07);margin-bottom:10px}
.spd-sum{display:flex;align-items:baseline;gap:6px;margin-bottom:8px}
.spd-sum b{font-size:18px;font-weight:700;color:#2563eb}
.spd-sum span{color:#64748b;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.spd-opt{display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:#475569;margin-bottom:9px}
.spd-opt label{display:inline-flex;align-items:center;gap:5px;cursor:pointer;user-select:none}
.spd-opt input{appearance:auto!important;-webkit-appearance:checkbox!important;width:14px!important;height:14px!important;opacity:1!important;position:static!important;margin:0!important;pointer-events:auto!important;accent-color:#2563eb!important;cursor:pointer!important}
.spd-all{display:flex;gap:6px}
.spd-btn{flex:1;height:29px;border:1px solid rgba(15,23,42,.14);border-radius:8px;background:#fff;color:#0f172a;
  font:500 11.5px/1 inherit;cursor:pointer;box-shadow:0 1px 2px rgba(15,23,42,.04);transition:background .15s,border-color .15s}
.spd-btn:hover{background:#f1f5f9;border-color:rgba(15,23,42,.24)}
.spd-btn.pri{background:#0f172a;border-color:#0f172a;color:#fff}
.spd-btn.pri:hover{background:#1e293b}
.spd-btn:active{transform:translateY(1px) scale(.985)}

.spd-tb{background:#fff;border:1px solid rgba(15,23,42,.07);border-radius:11px;padding:10px 11px;margin-bottom:8px;
  transition:border-color .14s}
.spd-tb:hover{border-color:rgba(37,99,235,.25)}
.spd-tb-h{display:flex;align-items:center;gap:6px;margin-bottom:5px}
.spd-tb-n{font-weight:600;font-size:12px;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.spd-tb-badge{font-size:10px;padding:1px 6px;border-radius:999px;background:#ecfdf5;color:#059669;font-weight:600;flex:0 0 auto}
.spd-tb-m{color:#64748b;font-size:11px;margin-left:auto;flex:0 0 auto}
.spd-prev{font-size:10.5px;color:#64748b;line-height:1.5;max-height:32px;overflow:hidden;
  font-family:ui-monospace,Consolas,monospace;word-break:break-all;background:#f8fafc;padding:4px 7px;border-radius:6px}
.spd-mini{height:24px;padding:0 8px;border:1px solid rgba(15,23,42,.13);border-radius:6px;background:#fff;
  font:500 11px/1 inherit;color:#334155;cursor:pointer;transition:background .14s,color .14s,border-color .14s}
.spd-mini:hover{background:#eff6ff;color:#2563eb;border-color:rgba(37,99,235,.28)}
.spd-empty{background:#fff;border:1px dashed rgba(15,23,42,.12);border-radius:11px;color:#64748b;line-height:1.75;padding:18px 14px;text-align:center}
.spd-empty b{color:#0f172a;font-weight:600}

/* 参谋密文解密工具 */
.spd-dec{margin-top:8px;padding:10px 11px;border-radius:11px;background:#fff;border:1px solid rgba(15,23,42,.07)}
.spd-dec-hd{display:flex;align-items:center;justify-content:space-between;cursor:pointer;user-select:none;font-weight:600;color:#0f172a;font-size:12px}
.spd-dec-hd span{font-size:10.5px;color:#64748b;font-weight:400}
.spd-dec-bd{margin-top:8px;display:flex;flex-direction:column;gap:6px}
.spd-dec-bd[hidden]{display:none}
.spd-dec textarea{width:100%;height:68px;padding:7px 8px;border:1px solid rgba(15,23,42,.14);border-radius:8px;
  font:11px/1.4 ui-monospace,Consolas,monospace;resize:vertical;outline:none;color:#0f172a;background:#f8fafc}
.spd-dec textarea:focus{background:#fff;border-color:#2563eb}

/* 统一浅色毛玻璃收起竖条 */
.spd-rail{position:fixed;right:0;top:100px;z-index:2147483000;display:flex;flex-direction:column;
  align-items:center;gap:6px;padding:8px 6px;background:rgba(255,255,255,.94);backdrop-filter:blur(12px);
  border:1px solid rgba(15,23,42,.09);border-right:0;border-radius:12px 0 0 12px;
  box-shadow:0 4px 16px rgba(15,23,42,.12);user-select:none}
.spd-rail .spd-ball{width:32px;height:32px;border-radius:9px;background:#f1f5f9;border:1px solid rgba(15,23,42,.07);
  color:#334155;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:background .15s,color .15s}
.spd-rail .spd-ball.is-main{background:linear-gradient(145deg,#0f172a,#1e293b);color:#fff;border-color:transparent;box-shadow:0 2px 6px rgba(15,23,42,.2)}
.spd-rail .spd-ball:hover{background:#e2e8f0;color:#0f172a}
.spd-rail .spd-ball.is-main:hover{background:#1e293b;color:#fff}
.spd-rail .spd-ball svg{width:16px;height:16px;display:block}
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
      for (let i = 1; i < span; i++) cells.push('');
    });
    if (cells.some((c) => c)) rows.push(cells);
  });
  return rows;
}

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
  const csv = '\uFEFF' + toCsv(rows);
  const b64 = btoa(unescape(encodeURIComponent(csv)));
  const res = await callBackground('DownloadFile', {
    url: '',
    base64: b64,
    contentType: 'text/csv;charset=utf-8',
    filename: `${name}_${stamp()}.csv`
  });
  if (res && res.success) tip(`已导出 ${rows.length} 行（CSV）`, 'success');
  else tip('导出失败：' + ((res && res.error) || '未知'), 'error', 2400);
}

const copyText = (text, msg) => {
  navigator.clipboard.writeText(text)
    .then(() => tip(msg || '已复制', 'success'),
      () => tip('复制失败', 'error'));
};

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

  const isSycm = /sycm\.(taobao|1688)\.com/i.test(location.hostname);
  const state = {
    tables: [],
    sycmTables: [],
    collapsed: false,
    addDerived: true,
    showDecrypt: false
  };

  const title = (mod && mod.name) || '数据页';
  const pageName = (() => {
    const t = (document.title || '').split(/[-_|]/)[0].trim();
    return t.slice(0, 18) || title;
  })();

  const allTables = () => [...state.tables, ...state.sycmTables];
  const rowsOf = (t) => (state.addDerived && t.source !== 'sycm-decrypted' ? enrichTableWithDerived(t.rows) : t.rows);

  function render() {
    if (state.collapsed) {
      root.className = 'spd-rail';
      root.innerHTML = `
        <span class="spd-ball is-main" data-rail="expand" title="展开 ShopPrism 数据面板">${MARK}</span>
        <span class="spd-ball" data-rail="refresh" title="重新扫描表格">${ICON_REFRESH}</span>`;
      root.querySelector('[data-rail="expand"]').onclick = () => { state.collapsed = false; render(); };
      root.querySelector('[data-rail="refresh"]').onclick = async () => { state.collapsed = false; await scan(); render(); };
      return;
    }

    root.className = 'spd-wrap';
    const list = allTables();
    const total = list.length;
    const rowsAll = list.reduce((s, t) => s + t.rows.length, 0);

    root.innerHTML = `
      <div class="spd-top">
        <span class="spd-logo">${MARK}</span>
        <span class="spd-name">ShopPrism</span>
        <span class="spd-mode">${isSycm ? '生意参谋' : '数据页'}</span>
        <span class="spd-ops">
          <span class="act-refresh" title="重新扫描">${ICON_REFRESH}</span>
          <span class="act-collapse" title="收起面板">${ICON_COLLAPSE}</span>
        </span>
      </div>
      <div class="spd-body">
        <div class="spd-sum-card">
          <div class="spd-sum"><b>${total}</b><span>张表 · ${rowsAll} 行 · ${escapeHtml(pageName)}</span></div>
          <div class="spd-opt">
            <label><input type="checkbox" class="act-derived" ${state.addDerived ? 'checked' : ''} /> 导出时自动补算衍生指标</label>
          </div>
          ${total ? `
            <div class="spd-all">
              <button class="spd-btn pri act-all-xlsx">多表 XLSX</button>
              <button class="spd-btn act-all-csv">合并 CSV</button>
              <button class="spd-btn act-all-copy">全部复制</button>
            </div>` : ''}
        </div>

        ${total ? list.map((t, i) => `
          <div class="spd-tb">
            <div class="spd-tb-h">
              <span class="spd-tb-n" title="${escapeHtml(t.label)}">${escapeHtml(t.label).slice(0, 18)}</span>
              ${t.source === 'sycm-decrypted' ? '<span class="spd-tb-badge">AES解密</span>' : ''}
              <span class="spd-tb-m">${t.rows.length}×${t.cols}</span>
            </div>
            <div class="spd-prev">${escapeHtml((t.rows[0] || []).filter(Boolean).slice(0, 6).join(' | ')).slice(0, 96)}</div>
            <div style="display:flex;gap:6px;margin-top:7px">
              <button class="spd-mini act-copy" data-i="${i}">复制 TSV</button>
              <button class="spd-mini act-csv" data-i="${i}">CSV</button>
              <button class="spd-mini act-xlsx" data-i="${i}">XLSX</button>
            </div>
          </div>`).join('') : `
          <div class="spd-empty">
            当前页面暂未识别到可导出表格。<br>
            <b>提示：</b>等列表数据渲染完成后点右上角刷新即可。
          </div>`}

        ${isSycm ? `
          <div class="spd-dec">
            <div class="spd-dec-hd act-toggle-dec">
              <span>参谋密文本地解密（AES-128-CBC）</span>
              <span>${state.showDecrypt ? '收起 ▴' : '展开 ▾'}</span>
            </div>
            <div class="spd-dec-bd" ${state.showDecrypt ? '' : 'hidden'}>
              <textarea id="spd-hex" placeholder="粘贴 Network 响应中的加密 hex 字符串（data 字段），纯本地解密并自动补 18 项衍生指标…"></textarea>
              <button class="spd-btn pri act-do-dec">本地解密并加入导出列表</button>
            </div>
          </div>` : ''}
      </div>`;

    root.querySelector('.act-refresh').onclick = async () => { await scan(); render(); tip(`已重新扫描：${allTables().length} 张表`); };
    root.querySelector('.act-collapse').onclick = () => { state.collapsed = true; render(); };

    const derivedCk = root.querySelector('.act-derived');
    if (derivedCk) derivedCk.onchange = () => { state.addDerived = derivedCk.checked; };

    const allCsv = root.querySelector('.act-all-csv');
    if (allCsv) allCsv.onclick = () => exportAllCsv();
    const allXlsx = root.querySelector('.act-all-xlsx');
    if (allXlsx) allXlsx.onclick = () => exportAllXlsx();
    const allCopy = root.querySelector('.act-all-copy');
    if (allCopy) allCopy.onclick = () => copyText(
      allTables().map((t) => `# ${t.label}\n${toTsv(rowsOf(t))}`).join('\n\n'),
      `已复制 ${allTables().length} 张表`
    );

    root.querySelectorAll('.act-copy').forEach((b) => {
      b.onclick = () => {
        const t = allTables()[Number(b.dataset.i)];
        const rows = rowsOf(t);
        copyText(toTsv(rows), `已复制 ${rows.length} 行`);
      };
    });
    root.querySelectorAll('.act-csv').forEach((b) => {
      b.onclick = () => {
        const t = allTables()[Number(b.dataset.i)];
        downloadCsv(rowsOf(t), sanitize(t.label));
      };
    });
    root.querySelectorAll('.act-xlsx').forEach((b) => {
      b.onclick = () => {
        const t = allTables()[Number(b.dataset.i)];
        const rows = rowsOf(t);
        downloadXlsx(rows[0] || [], rows.slice(1), `${sanitize(t.label)}_${stamp()}.xlsx`)
          .then(() => tip(`已导出 ${rows.length} 行（XLSX）`, 'success'))
          .catch((e) => tip('导出失败：' + ((e && e.message) || e), 'error'));
      };
    });

    const toggleDec = root.querySelector('.act-toggle-dec');
    if (toggleDec) toggleDec.onclick = () => { state.showDecrypt = !state.showDecrypt; render(); };

    const doDec = root.querySelector('.act-do-dec');
    if (doDec) {
      doDec.onclick = async () => {
        const hex = (root.querySelector('#spd-hex').value || '').trim();
        if (!hex) return tip('请先粘贴加密 hex 字符串', 'error');
        try {
          const decoded = await decryptSycmHex(hex);
          const arr = Array.isArray(decoded)
            ? decoded
            : (decoded && (decoded.data || decoded.list || decoded.records || decoded.items)) || [decoded];
          const tbl = objectsToTable(Array.isArray(arr) ? arr : [arr], `手动解密_${state.sycmTables.length + 1}`);
          if (!tbl) throw new Error('解密成功但未识别出表格记录');
          state.sycmTables.unshift(tbl);
          tip(`解密成功：${tbl.rows.length - 1} 条记录（含衍生指标）`, 'success');
          render();
        } catch (e) {
          tip('解密失败：' + ((e && e.message) || e), 'error', 2600);
        }
      };
    }
  }

  function exportAllCsv() {
    const list = allTables();
    if (list.length === 1) return downloadCsv(rowsOf(list[0]), sanitize(list[0].label));
    const merged = [];
    list.forEach((t, i) => {
      if (i) merged.push([]);
      merged.push([`# ${t.label}`]);
      rowsOf(t).forEach((r) => merged.push(r));
    });
    downloadCsv(merged, sanitize(pageName) + '_全部表格');
  }

  function exportAllXlsx() {
    const list = allTables();
    if (!list.length) return;
    const sheets = list.map((t) => {
      const rows = rowsOf(t);
      return { name: t.label, headers: rows[0] || [], rows: rows.slice(1) };
    });
    const name = `${sanitize(pageName)}_多表汇总_${stamp()}.xlsx`;
    downloadMultiSheetXlsx(sheets, name)
      .then(() => tip(`已导出 ${sheets.length} 个工作表（XLSX）`, 'success'))
      .catch((e) => tip('导出失败：' + ((e && e.message) || e), 'error', 2400));
  }

  async function scan() {
    try { state.tables = scanTables(); } catch (e) { state.tables = []; }
    if (isSycm) {
      try {
        const dec = await scanSycmCache();
        if (dec.length) state.sycmTables = dec;
      } catch (e) { /* 静默 */ }
    }
  }

  scan().then(render);

  let timer = 0;
  const obs = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const before = allTables().length;
      await scan();
      if (allTables().length !== before) render();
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
