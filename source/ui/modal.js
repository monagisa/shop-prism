/**
 * ui/modal.js —— 下载任务弹窗（逐文件状态 + 环形总进度 + 失败重试）
 * 环形进度圈：SVG 圆环按下载进度平滑填充 + 居中百分比与阶段标签 + 汇总计数，完成时切换语义实色。
 */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtSize = (n) => {
  if (!n) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
};

const RING_R = 35;
const RING_C = +(2 * Math.PI * RING_R).toFixed(2);
const MODE_LABEL = {
  download: '下载中',
  zip: '打包中',
  save: '保存中',
  done: '已完成',
  warn: '部分失败',
  fail: '下载失败',
};

/* 自包含环形进度样式：避免宿主页面重置 SVG 样式或未重载扩展时旧 CSS 缓存导致错位 */
const RING_STYLE_ID = 'dts_modal_ring_style';
const RING_CSS = `
#dts_dialog_mask .dts-progress {
  display: flex !important;
  align-items: center !important;
  gap: 18px !important;
  padding: 14px 16px !important;
  margin: 0 0 14px !important;
  border-radius: 12px !important;
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  box-sizing: border-box !important;
}
#dts_dialog_mask .dts-ring-wrap {
  position: relative !important;
  width: 84px !important;
  height: 84px !important;
  min-width: 84px !important;
  max-width: 84px !important;
  flex: 0 0 84px !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
}
#dts_dialog_mask .dts-ring-svg {
  width: 84px !important;
  height: 84px !important;
  display: block !important;
  overflow: visible !important;
  flex: none !important;
}
#dts_dialog_mask .dts-ring-track {
  fill: #ffffff !important;
  stroke: #e2e8f0 !important;
  stroke-width: 6 !important;
}
#dts_dialog_mask .dts-ring-fill {
  fill: none !important;
  stroke: #2563eb !important;
  stroke-width: 6 !important;
  stroke-linecap: round !important;
  transform: rotate(-90deg);
  transform-origin: 42px 42px;
  opacity: 0;
  transition: stroke-dashoffset 320ms cubic-bezier(0.22, 1, 0.36, 1), stroke 220ms ease, opacity 180ms ease;
  filter: drop-shadow(0 2px 5px rgba(37, 99, 235, 0.22));
}
#dts_dialog_mask .dts-progress.is-zip .dts-ring-fill {
  stroke: #4f46e5 !important;
  filter: drop-shadow(0 2px 5px rgba(79, 70, 229, 0.22));
}
#dts_dialog_mask .dts-progress.is-done .dts-ring-fill {
  stroke: #10b981 !important;
  filter: drop-shadow(0 2px 5px rgba(16, 185, 129, 0.22));
}
#dts_dialog_mask .dts-progress.is-warn .dts-ring-fill {
  stroke: #f59e0b !important;
  filter: drop-shadow(0 2px 5px rgba(245, 158, 11, 0.22));
}
#dts_dialog_mask .dts-progress.is-fail .dts-ring-fill {
  stroke: #ef4444 !important;
  filter: drop-shadow(0 2px 5px rgba(239, 68, 68, 0.22));
}
#dts_dialog_mask .dts-ring-center {
  position: absolute !important;
  inset: 0 !important;
  display: flex !important;
  flex-direction: column !important;
  align-items: center !important;
  justify-content: center !important;
  gap: 3px !important;
  pointer-events: none !important;
}
#dts_dialog_mask .dts-ring-center .dts-pct {
  display: inline-flex !important;
  align-items: baseline !important;
  gap: 1px !important;
  line-height: 1 !important;
  font-variant-numeric: tabular-nums !important;
  color: #0f172a !important;
}
#dts_dialog_mask .dts-ring-center .dts-pct b {
  font: 700 18px/1 var(--sp-mono, ui-monospace, SFMono-Regular, Menlo, monospace) !important;
  letter-spacing: -0.03em !important;
  color: #0f172a !important;
}
#dts_dialog_mask .dts-ring-center .dts-pct em {
  font: 500 10px/1 var(--sp-font, system-ui, sans-serif) !important;
  font-style: normal !important;
  color: #64748b !important;
}
#dts_dialog_mask .dts-ring-sub {
  font-size: 10px !important;
  line-height: 1 !important;
  font-weight: 500 !important;
  color: #64748b !important;
}
#dts_dialog_mask .dts-progress.is-running .dts-ring-sub { color: #2563eb !important; }
#dts_dialog_mask .dts-progress.is-zip .dts-ring-sub { color: #4f46e5 !important; }
#dts_dialog_mask .dts-progress.is-done .dts-ring-sub { color: #059669 !important; }
#dts_dialog_mask .dts-progress.is-warn .dts-ring-sub { color: #d97706 !important; }
#dts_dialog_mask .dts-progress.is-fail .dts-ring-sub { color: #dc2626 !important; }
#dts_dialog_mask .dts-ring-info {
  flex: 1 !important;
  min-width: 0 !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 10px !important;
}
#dts_dialog_mask .dts-ring-info .dts-stage {
  flex: none !important;
  font-size: 13.5px !important;
  font-weight: 600 !important;
  line-height: 1.35 !important;
  color: #0f172a !important;
}
#dts_dialog_mask .dts-progress.is-done .dts-stage { color: #059669 !important; }
#dts_dialog_mask .dts-progress.is-warn .dts-stage { color: #d97706 !important; }
#dts_dialog_mask .dts-progress.is-fail .dts-stage { color: #dc2626 !important; }
#dts_dialog_mask .dts-dialog .dts-ring-info .dts-task-summary {
  display: grid !important;
  grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  gap: 8px !important;
  padding: 0 !important;
  margin: 0 !important;
  border: 0 !important;
  background: none !important;
}
#dts_dialog_mask .dts-dialog .dts-ring-info .dts-task-summary .cell {
  display: flex !important;
  flex-direction: column !important;
  align-items: flex-start !important;
  gap: 4px !important;
  padding: 7px 10px !important;
  border-radius: 8px !important;
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
}
#dts_dialog_mask .dts-dialog .dts-ring-info .dts-task-summary .k {
  font-size: 11px !important;
  line-height: 1 !important;
  color: #64748b !important;
}
#dts_dialog_mask .dts-dialog .dts-ring-info .dts-task-summary .v {
  font: 600 15px/1 var(--sp-mono, ui-monospace, SFMono-Regular, Menlo, monospace) !important;
  font-variant-numeric: tabular-nums !important;
  color: #0f172a !important;
}
#dts_dialog_mask .dts-dialog .dts-ring-info .dts-task-summary .v.ok { color: #059669 !important; }
#dts_dialog_mask .dts-dialog .dts-ring-info .dts-task-summary .v.fail { color: #dc2626 !important; }
#dts_dialog_mask .dts-dialog .dts-ring-info .dts-task-summary .v.fail.is-zero { color: #94a3b8 !important; }
`;

function ensureRingStyle() {
  if (document.getElementById(RING_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = RING_STYLE_ID;
  st.textContent = RING_CSS;
  (document.head || document.documentElement).appendChild(st);
}

/**
 * @param {{title?:string, files:Array<{name:string,url:string}>, onRetry?:Function, onClose?:Function}} cfg
 */
export function openTaskModal(cfg) {
  ensureRingStyle();
  document.getElementById('dts_dialog_mask')?.remove();

  const files = cfg.files || [];
  const mask = document.createElement('div');
  mask.id = 'dts_dialog_mask';
  mask.innerHTML = `
    <div class="dts-dialog" role="dialog" aria-label="下载任务">
      <header class="dts-dialog-hd">
        <span class="dts-dialog-title">${esc(cfg.title || '下载任务')}</span>
        <span class="dts-dialog-close" title="关闭">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
        </span>
      </header>
      <div class="dts-dialog-bd">
        <div class="dts-progress">
          <div class="dts-ring-wrap" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <svg class="dts-ring-svg" width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
              <circle class="dts-ring-track" cx="42" cy="42" r="${RING_R}" fill="#ffffff" stroke="#e2e8f0" stroke-width="6"/>
              <circle class="dts-ring-fill" cx="42" cy="42" r="${RING_R}" fill="none" stroke="#2563eb" stroke-width="6" stroke-linecap="round" stroke-dasharray="${RING_C}" stroke-dashoffset="${RING_C}"/>
            </svg>
            <div class="dts-ring-center">
              <span class="dts-pct"><b>0</b><em>%</em></span>
              <span class="dts-ring-sub">准备中</span>
            </div>
          </div>
          <div class="dts-ring-info">
            <div class="dts-stage">准备中…</div>
            <div class="dts-task-summary">
              <div class="cell"><span class="k">成功</span><b class="v ok">0</b></div>
              <div class="cell"><span class="k">失败</span><b class="v fail is-zero">0</b></div>
              <div class="cell"><span class="k">总计</span><b class="v total">${files.length}</b></div>
            </div>
          </div>
        </div>
        <ul class="dts-task-list">
          ${files.map((f, i) => `
            <li data-i="${i}" class="pending">
              <span class="idx">${String(i + 1).padStart(2, '0')}</span>
              <span class="ico"></span>
              <span class="nm" title="${esc(f.name)}">${esc(f.name)}</span>
              <span class="st">等待</span>
            </li>`).join('')}
        </ul>
      </div>
      <footer class="dts-dialog-ft">
        <span class="dts-dialog-note"></span>
        <button class="dts-btn" data-act="retry" disabled>重试失败项</button>
        <button class="dts-btn primary" data-act="close">关闭</button>
      </footer>
    </div>`;
  document.documentElement.appendChild(mask);

  const $ = (s) => mask.querySelector(s);
  const listEl = $('.dts-task-list');
  const barWrap = $('.dts-progress');
  const ringWrap = $('.dts-ring-wrap');
  const ringFill = $('.dts-ring-fill');
  const pctEl = $('.dts-pct b');
  const subEl = $('.dts-ring-sub');
  const stageEl = $('.dts-stage');
  const dialogEl = $('.dts-dialog');
  const summary = { ok: $('.v.ok'), fail: $('.v.fail'), total: $('.v.total') };
  const retryBtn = mask.querySelector('[data-act="retry"]');
  const noteEl = $('.dts-dialog-note');

  const rows = Array.from(listEl.querySelectorAll('li'));
  const counts = { ok: 0, fail: 0, total: files.length };
  let lastRow = null;
  let pct = 0;

  /* 进度：环形进度平滑缓动 + 阶段类名（下载 / 打包 / 保存 / 完成 / 警告 / 失败） */
  function setPct(v, mode, opts = {}) {
    const clamped = Math.max(0, Math.min(100, Math.round(v)));
    pct = opts.reset ? clamped : Math.max(pct, clamped);
    const offset = +(RING_C * (1 - pct / 100)).toFixed(2);
    ringFill.style.strokeDashoffset = String(offset);
    ringFill.style.opacity = pct > 0 ? '1' : '0';
    ringWrap.setAttribute('aria-valuenow', String(pct));
    if (pctEl) pctEl.textContent = pct;
    if (subEl && MODE_LABEL[mode]) subEl.textContent = MODE_LABEL[mode];
    const ended = mode === 'done' || mode === 'warn' || mode === 'fail';
    barWrap.classList.toggle('is-running', !ended);
    barWrap.classList.toggle('is-zip', mode === 'zip');
    barWrap.classList.toggle('is-done', mode === 'done');
    barWrap.classList.toggle('is-warn', mode === 'warn');
    barWrap.classList.toggle('is-fail', mode === 'fail');
  }

  function render() {
    summary.ok.textContent = counts.ok;
    summary.fail.textContent = counts.fail;
    summary.fail.classList.toggle('is-zero', counts.fail === 0);
    summary.total.textContent = counts.total;
    retryBtn.disabled = counts.fail === 0;
  }

  function updateFile(i, patch) {
    const row = rows[i];
    if (!row) return;
    const st = row.querySelector('.st');
    if (patch.state) {
      row.className = patch.state;
      if (patch.state === 'pending') st.textContent = '等待';
      if (patch.state === 'downloading') {
        st.textContent = '下载中';
        if (lastRow && lastRow !== row) lastRow.classList.remove('focus');
        row.classList.add('focus');
        lastRow = row;
        row.scrollIntoView({ block: 'nearest' });
      }
      if (patch.state === 'done') {
        st.textContent = patch.size ? fmtSize(patch.size) : '已完成';
        counts.ok++;
        render();
      }
      if (patch.state === 'failed') {
        st.textContent = '失败';
        st.title = patch.error || '';
        counts.fail++;
        render();
      }
      if (patch.state === 'skipped') st.textContent = '跳过';
      if (patch.state === 'retrying') {
        st.textContent = '重试中';
        counts.fail = Math.max(0, counts.fail - 1);
        render();
      }
    }
  }

  function stage(name, info = {}) {
    if (name === 'start') {
      stageEl.textContent = `共 ${info.total} 个文件，开始下载…`;
      setPct(2, 'download');
    }
    if (name === 'download') {
      stageEl.textContent = `正在下载 ${info.done}/${info.total}`;
      setPct(info.total ? 2 + (info.done / info.total) * 78 : 2, 'download');
    }
    if (name === 'zip') {
      const px = info.percent != null ? Math.floor(info.percent) : 0;
      stageEl.textContent = info.percent != null ? `正在打包 ${px}%` : '正在打包文件…';
      setPct(82 + (px / 100) * 15, 'zip');
    }
    if (name === 'save') {
      stageEl.textContent = info.total > 1 ? `正在保存 ${info.done}/${info.total}` : '正在保存…';
      setPct(98, 'save');
    }
    if (name === 'done') {
      const mode = info.fail ? (info.ok ? 'warn' : 'fail') : 'done';
      setPct(100, mode);
      dialogEl.classList.remove('is-done', 'is-warn', 'is-fail');
      dialogEl.classList.add(`is-${mode}`);
      stageEl.textContent = info.fail ? `完成：成功 ${info.ok} 个，失败 ${info.fail} 个` : `全部完成，共 ${info.ok} 个文件`;
      noteEl.textContent = info.fail ? '失败项已写成「(请自行下载).txt」放进压缩包' : '';
      render();
    }
  }

  function close() {
    mask.remove();
    if (cfg.onClose) cfg.onClose();
  }

  mask.addEventListener('click', (e) => {
    if (e.target === mask) return close();
    if (e.target.closest('.dts-dialog-close')) return close();
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    if (act === 'close') close();
    if (act === 'retry' && cfg.onRetry) {
      const failed = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.classList.contains('failed'));
      if (!failed.length) return;
      failed.forEach(({ i }) => {
        rows[i].className = 'pending';
        rows[i].querySelector('.st').textContent = '等待';
      });
      counts.fail = 0;
      counts.ok = counts.total - failed.length;
      dialogEl.classList.remove('is-done', 'is-warn', 'is-fail');
      stageEl.textContent = `正在重试 ${failed.length} 个失败项…`;
      noteEl.textContent = '';
      setPct(counts.total ? Math.round((counts.ok / counts.total) * 78) : 0, 'download', { reset: true });
      render();
      cfg.onRetry(failed.map(({ i }) => i));
    }
  });

  render();
  return { updateFile, stage, close, el: mask };
}
