/**
 * ui/titleopt.js —— 标题优化诊断 & 全网搜索下拉热词挖掘弹窗
 */
import { analyzeTitle, fetchSuggest } from '../core/suggest.js';
import { downloadText } from '../core/downloader.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function openTitleOptModal({ data, toast, onClose }) {
  const old = document.getElementById('dts_titleopt_mask');
  if (old) old.remove();

  const d = data || {};
  const initTitle = String(d.title || '');
  let curPlat = /jd\.com/i.test(location.hostname) ? 'jd' : /1688\.com/i.test(location.hostname) ? '1688' : 'taobao';
  let sugList = [];

  const mask = document.createElement('div');
  mask.id = 'dts_titleopt_mask';
  mask.className = 'sp-modal-mask';
  mask.innerHTML = `
    <div class="sp-modal sp-modal--lg" role="dialog" aria-label="标题优化与下拉热词">
      <header class="sp-modal-hd">
        <div class="sp-modal-title">
          <b>标题优化 &amp; 下拉热词</b>
          <span>60 字节校验 · 违禁词检测 · 实时下拉词挖掘</span>
        </div>
        <button class="sp-modal-x" data-act="close" title="关闭">✕</button>
      </header>

      <div class="sp-modal-bd">
        <div class="sp-to-box">
          <div class="sp-to-row">
            <span class="sp-to-lbl">编辑测试标题</span>
            <span class="sp-to-meter" id="to-meter">0 / 60 字节</span>
            <span class="sp-to-score" id="to-score">评分 0</span>
          </div>
          <textarea class="sp-to-input" id="to-input" rows="2" placeholder="输入或编辑商品标题…">${esc(initTitle)}</textarea>
          <div class="sp-to-bar"><i id="to-bar"></i></div>
          <div class="sp-to-tips" id="to-tips"></div>
        </div>

        <div class="sp-to-sec">
          <div class="sp-to-sec-hd">
            <b>标题词根拆解</b>
            <span>点击词根直接查询该词的实时下拉热词</span>
          </div>
          <div class="sp-to-chips" id="to-roots"></div>
        </div>

        <div class="sp-to-sec">
          <div class="sp-to-sec-hd">
            <b>全网搜索下拉热词</b>
            <div class="sp-to-sugbar">
              <div class="sp-seg" id="to-plats">
                <button class="${curPlat === 'taobao' ? 'on' : ''}" data-plat="taobao">淘宝</button>
                <button class="${curPlat === 'jd' ? 'on' : ''}" data-plat="jd">京东</button>
                <button class="${curPlat === '1688' ? 'on' : ''}" data-plat="1688">1688</button>
              </div>
              <input class="sp-input" id="to-seed" style="height:28px;width:150px" placeholder="输入核心词根…" />
              <button class="sp-btn sp-btn--primary sp-btn--sm" data-act="query-sug">查下拉词</button>
            </div>
          </div>
          <div class="sp-to-suglist" id="to-suglist">
            <div class="sp-to-empty">点击上方任意词根，或输入核心词点击「查下拉词」</div>
          </div>
        </div>
      </div>

      <footer class="sp-modal-ft">
        <span class="sp-modal-note">点击下拉词可直接追加到标题中</span>
        <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="clean-banned">一键去违禁词</button>
        <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="export-sug" disabled>导出下拉词</button>
        <button class="sp-btn sp-btn--primary sp-btn--sm" data-act="copy-title">复制优化标题</button>
      </footer>
    </div>`;

  document.documentElement.appendChild(mask);
  const $ = (s) => mask.querySelector(s);
  const input = $('#to-input');
  const seedInput = $('#to-seed');
  const exportBtn = $('[data-act="export-sug"]');

  function renderDiagnosis() {
    const res = analyzeTitle(input.value);
    const meter = $('#to-meter');
    const bar = $('#to-bar');
    const score = $('#to-score');
    meter.textContent = `${res.bytes} / 60 字节（${res.chars} 字）`;
    meter.className = 'sp-to-meter ' + (res.bytes > 60 ? 'is-bad' : res.bytes >= 44 ? 'is-good' : 'is-warn');
    bar.style.width = `${Math.min(100, Math.round((res.bytes / 60) * 100))}%`;
    bar.className = res.bytes > 60 ? 'is-bad' : res.bytes >= 44 ? 'is-good' : 'is-warn';
    score.textContent = `健康分 ${res.score}`;
    score.className = 'sp-to-score ' + (res.score >= 85 ? 'is-good' : res.score >= 65 ? 'is-warn' : 'is-bad');

    $('#to-tips').innerHTML = res.tips
      .map((t) => `<div class="sp-to-tip">· ${esc(t)}</div>`)
      .join('');

    $('#to-roots').innerHTML = res.roots.length
      ? res.roots.map((r) => `<span class="sp-to-chip" data-root="${esc(r)}" title="点击查询下拉词">${esc(r)}</span>`).join('')
      : '<span class="sp-to-empty">暂无可拆解词根</span>';

    if (!seedInput.value && res.roots.length) {
      seedInput.value = res.roots[0];
    }
  }

  async function runSuggest(kw) {
    const q = String(kw || seedInput.value || '').trim();
    if (!q) { if (toast) toast('请先输入核心词', 'warning'); return; }
    seedInput.value = q;
    const box = $('#to-suglist');
    box.innerHTML = `<div class="sp-to-empty">正在拉取「${esc(q)}」实时搜索下拉词…</div>`;
    try {
      sugList = await fetchSuggest(curPlat, q);
      exportBtn.disabled = !sugList.length;
      if (!sugList.length) {
        box.innerHTML = `<div class="sp-to-empty">未获取到下拉联想词（可换一个更通用的词根重试）</div>`;
        return;
      }
      box.innerHTML = sugList.map((s, idx) => `
        <span class="sp-to-sug" data-add="${esc(s.word)}" title="点击追加到标题">
          <span class="idx">${idx + 1}</span>
          <span>${esc(s.word)}</span>
          ${s.count ? `<em>${esc(s.count)}</em>` : ''}
        </span>`).join('');
    } catch (e) {
      box.innerHTML = `<div class="sp-to-empty">下拉词查询失败：${esc((e && e.message) || e)}</div>`;
    }
  }

  input.addEventListener('input', renderDiagnosis);
  seedInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') runSuggest(); });

  const close = () => {
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);

  mask.addEventListener('click', async (e) => {
    if (e.target === mask || e.target.closest('[data-act="close"]')) return close();

    const platBtn = e.target.closest('[data-plat]');
    if (platBtn) {
      curPlat = platBtn.getAttribute('data-plat');
      mask.querySelectorAll('[data-plat]').forEach((b) => b.classList.toggle('on', b === platBtn));
      if (seedInput.value.trim()) runSuggest();
      return;
    }

    const rootChip = e.target.closest('[data-root]');
    if (rootChip) {
      runSuggest(rootChip.getAttribute('data-root'));
      return;
    }

    const addChip = e.target.closest('[data-add]');
    if (addChip) {
      const w = addChip.getAttribute('data-add') || '';
      if (w && !input.value.includes(w)) {
        input.value = (input.value.trim() + ' ' + w).trim();
        renderDiagnosis();
        if (toast) toast(`已追加「${w}」`, 'success', 1200);
      }
      return;
    }

    const act = e.target.closest('[data-act]')?.getAttribute('data-act');
    if (act === 'query-sug') return runSuggest();
    if (act === 'clean-banned') {
      const diag = analyzeTitle(input.value);
      if (!diag.banned.length) { if (toast) toast('未发现常见违禁词', 'success', 1400); return; }
      let next = input.value;
      diag.banned.forEach((w) => { next = next.split(w).join(''); });
      input.value = next.replace(/\s{2,}/g, ' ').trim();
      renderDiagnosis();
      if (toast) toast(`已移除 ${diag.banned.length} 个敏感词`, 'success', 1600);
      return;
    }
    if (act === 'export-sug') {
      if (!sugList.length) return;
      const csv = [['序号', '平台', '关键词', '下拉联想词', '参考热度'], ...sugList.map((s, i) => [i + 1, curPlat, seedInput.value.trim(), s.word, s.count])]
        .map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(','))
        .join('\r\n');
      await downloadText(csv, `下拉热词_${curPlat}_${seedInput.value.trim()}.csv`, 'text/csv;charset=utf-8');
      if (toast) toast(`已导出 ${sugList.length} 条下拉词（CSV）`, 'success');
      return;
    }
    if (act === 'copy-title') {
      navigator.clipboard.writeText(input.value.trim()).then(
        () => toast && toast('优化后的标题已复制', 'success', 1500),
        () => toast && toast('复制失败', 'error')
      );
    }
  });

  renderDiagnosis();
  return { close };
}
