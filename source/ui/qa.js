/**
 * ui/qa.js —— 商品「问大家」Q&A 提取与导出弹窗
 */
import { fetchQA, activatePageQA } from '../core/qa.js';
import { safeName } from '../core/util.js';
import { downloadText } from '../core/downloader.js';
import { downloadXlsx } from '../core/xlsx.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function openQAModal({ adapter, data, toast, onClose }) {
  const old = document.getElementById('dts_qa_mask');
  if (old) old.remove();

  const d = data || {};
  const platformKey = (adapter && (adapter.key || adapter.platformKey)) || '';

  const mask = document.createElement('div');
  mask.id = 'dts_qa_mask';
  mask.className = 'sp-modal-mask';
  mask.innerHTML = `
    <div class="sp-modal sp-modal--lg" role="dialog" aria-label="问大家 Q&A">
      <header class="sp-modal-hd">
        <div class="sp-modal-title">
          <b>问大家 Q&amp;A</b>
          <span>${esc((d.title || '').slice(0, 36))}</span>
        </div>
        <button class="sp-modal-x" data-act="close" title="关闭">✕</button>
      </header>
      <div class="sp-modal-bar">
        <div class="sp-qa-tags" id="sp-qa-tags"></div>
        <input class="sp-input sp-modal-search" id="sp-qa-q" placeholder="搜索问题或回答关键词…" />
      </div>
      <div class="sp-modal-bd" id="sp-qa-bd">
        <div class="sp-modal-empty">正在拉取商品「问大家」数据…</div>
      </div>
      <footer class="sp-modal-ft">
        <span class="sp-modal-note" id="sp-qa-note">加载中…</span>
        <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="refresh">重新抓取</button>
        <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="csv" disabled>导出 CSV</button>
        <button class="sp-btn sp-btn--primary sp-btn--sm" data-act="xlsx" disabled>导出 XLSX</button>
      </footer>
    </div>`;

  document.documentElement.appendChild(mask);
  const bd = mask.querySelector('#sp-qa-bd');
  const tagsBox = mask.querySelector('#sp-qa-tags');
  const note = mask.querySelector('#sp-qa-note');
  const qInput = mask.querySelector('#sp-qa-q');
  const btnCsv = mask.querySelector('[data-act="csv"]');
  const btnXlsx = mask.querySelector('[data-act="xlsx"]');

  const state = { questions: [], tags: [], source: '', canActivatePage: false, errorHint: '' };

  function getFiltered() {
    const q = qInput.value.trim().toLowerCase();
    if (!q) return state.questions;
    return state.questions.filter((item) => {
      if (item.question.toLowerCase().includes(q)) return true;
      return item.answers.some((a) => a.content.toLowerCase().includes(q));
    });
  }

  function render() {
    const list = getFiltered();
    btnCsv.disabled = !list.length;
    btnXlsx.disabled = !list.length;
    tagsBox.innerHTML = state.tags.slice(0, 10)
      .map((t) => `<span class="sp-qa-tag" data-tag="${esc(t)}">${esc(t)}</span>`)
      .join('');

    if (!list.length) {
      if (state.questions.length) {
        bd.innerHTML = `<div class="sp-modal-empty">没有匹配该关键词的问答</div>`;
      } else {
        const riskTip = /RGV587|FAIL_SYS_SESSION|LOGIN/i.test(state.errorHint || '')
          ? '（接口触发风控或需登录）'
          : '（该商品可能暂无提问，或页面尚未展开「问大家」模块）';
        bd.innerHTML = `<div class="sp-modal-empty">
          <div>暂未获取到「问大家」数据${riskTip}</div>
          ${state.canActivatePage ? `
            <div style="margin-top:12px">
              <button class="sp-btn sp-btn--primary sp-btn--sm" data-act="activate">展开页面「问大家」并同步</button>
            </div>` : `
            <div style="margin-top:8px;font-size:11.5px;color:#94a3b8">提示：先在商品页下滑点击「问大家」展开提问列表，再点下方「重新抓取」即可同步导出</div>`}
        </div>`;
      }
      note.textContent = `共 0 条问答`;
      return;
    }

    const ansTotal = list.reduce((s, q) => s + q.answers.length, 0);
    note.textContent = `共 ${list.length} 个问题 · ${ansTotal} 条回答${state.source ? ` · ${state.source}` : ''}`;

    bd.innerHTML = list.map((item, idx) => `
      <article class="sp-qa-card">
        <div class="sp-qa-q">
          <span class="sp-qa-badge q">问</span>
          <span class="sp-qa-qt">${esc(item.question)}</span>
          <span class="sp-qa-meta">${item.answerCount ? `${item.answerCount} 回答` : ''}${item.askTime ? ` · ${esc(item.askTime)}` : ''}</span>
        </div>
        ${item.answers.length ? `
          <div class="sp-qa-ans">
            ${item.answers.map((a) => `
              <div class="sp-qa-a">
                <span class="sp-qa-badge a">答</span>
                <div class="sp-qa-at">
                  <div>${esc(a.content)}</div>
                  ${a.nick || a.time ? `<div class="sp-qa-ameta">${esc([a.nick, a.time].filter(Boolean).join(' · '))}</div>` : ''}
                </div>
              </div>`).join('')}
          </div>` : '<div class="sp-qa-noans">暂无公开回答</div>'}
      </article>`).join('');
  }

  async function load() {
    bd.innerHTML = '<div class="sp-modal-empty">正在拉取商品「问大家」数据…</div>';
    note.textContent = '正在请求接口…';
    btnCsv.disabled = true;
    btnXlsx.disabled = true;
    try {
      const r = await fetchQA({ platformKey, itemId: d.itemId || '', maxPages: 5 });
      state.questions = r.questions || [];
      state.tags = r.tags || [];
      state.source = r.source || '';
      state.canActivatePage = !!r.canActivatePage;
      state.errorHint = r.errorHint || '';
      render();
    } catch (e) {
      bd.innerHTML = `<div class="sp-modal-empty">获取失败：${esc((e && e.message) || e)}</div>`;
      note.textContent = '获取失败';
      if (toast) toast('问大家获取失败', 'error');
    }
  }

  qInput.addEventListener('input', render);

  const close = () => {
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);

  const head = ['序号', '问题', '提问时间', '回答数', '精选回答'];
  const buildRows = () => getFiltered().map((item, i) => [
    i + 1,
    item.question,
    item.askTime || '',
    item.answerCount || item.answers.length,
    item.answers.map((a) => a.content).join(' | ')
  ]);
  const baseFile = `${safeName(d.title || '问大家', 32)}_问大家`;

  mask.addEventListener('click', async (e) => {
    if (e.target === mask || e.target.closest('[data-act="close"]')) return close();
    const tag = e.target.closest('[data-tag]');
    if (tag) {
      qInput.value = tag.getAttribute('data-tag') || '';
      render();
      return;
    }
    const act = e.target.closest('[data-act]')?.getAttribute('data-act');
    if (act === 'refresh') return load();
    if (act === 'activate') {
      bd.innerHTML = '<div class="sp-modal-empty">正在展开页面「问大家」并同步数据…</div>';
      note.textContent = '同步页面中…';
      await activatePageQA();
      return load();
    }
    if (act === 'csv') {
      const rows = buildRows();
      const csv = [head, ...rows]
        .map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(','))
        .join('\r\n');
      await downloadText(csv, `${baseFile}.csv`, 'text/csv;charset=utf-8');
      if (toast) toast(`已导出 ${rows.length} 条问答（CSV）`, 'success');
      return;
    }
    if (act === 'xlsx') {
      const rows = buildRows();
      await downloadXlsx(head, rows, `${baseFile}.xlsx`);
      if (toast) toast(`已导出 ${rows.length} 条问答（XLSX）`, 'success');
    }
  });

  load();
  return { close };
}
