/**
 * ui/modal.js —— 下载任务弹窗（逐文件状态 + 总进度 + 失败重试）
 * 进度条：分段缓动 + 扫光 + 阶段文案 + 百分比（等宽数字），完成时整条收束成实色。
 */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtSize = (n) => {
  if (!n) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
};

/**
 * @param {{title?:string, files:Array<{name:string,url:string}>, onRetry?:Function, onClose?:Function}} cfg
 */
export function openTaskModal(cfg) {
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
        <div class="dts-task-summary">
          <div class="cell"><span class="k">成功</span><b class="v ok">0</b></div>
          <div class="cell"><span class="k">失败</span><b class="v fail">0</b></div>
          <div class="cell"><span class="k">总计</span><b class="v total">${files.length}</b></div>
        </div>
        <div class="dts-progress">
          <div class="dts-bar"><i><b class="shine"></b></i></div>
          <div class="dts-meta">
            <span class="dts-stage">准备中…</span>
            <span class="dts-pct"><b>0</b><em>%</em></span>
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
  const barEl = $('.dts-bar i');
  const pctEl = $('.dts-pct b');
  const stageEl = $('.dts-stage');
  const dialogEl = $('.dts-dialog');
  const summary = { ok: $('.v.ok'), fail: $('.v.fail'), total: $('.v.total') };
  const retryBtn = mask.querySelector('[data-act="retry"]');
  const noteEl = $('.dts-dialog-note');

  const rows = Array.from(listEl.querySelectorAll('li'));
  const counts = { ok: 0, fail: 0, total: files.length };
  let lastRow = null;
  let pct = 0;

  /* 进度：数值缓动 + 阶段类名（下载 / 打包 / 保存 / 完成 / 警告 / 失败） */
  function setPct(v, mode) {
    pct = Math.max(pct, Math.min(100, Math.round(v)));
    barEl.style.width = pct + '%';
    if (pctEl) pctEl.textContent = pct;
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
      setPct(98, 'download');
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
      render();
      cfg.onRetry(failed.map(({ i }) => i));
    }
  });

  render();
  return { updateFile, stage, close, el: mask };
}
