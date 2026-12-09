/**
 * ui/profit.js —— 电商单品利润与保本 ROI 测算器（纯前端实时计算）
 *
 * 自动带入当前商品售价；货品成本属于商家隐私数据、网页不可见，默认留空由用户自行填写
 * （提供「去 1688 查同款价」快捷入口以及显式点击的比例试算按钮）。
 */
import { extractRoots } from '../core/suggest.js';
import { encodeGbkUri } from '../core/util.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function firstPrice(raw) {
  const m = String(raw || '').replace(/,/g, '').match(/[\d.]+/);
  return m ? parseFloat(m[0]) : 99;
}

export function openProfitModal({ data, toast, onClose }) {
  const old = document.getElementById('dts_profit_mask');
  if (old) old.remove();

  const d = data || {};
  const initPrice = firstPrice(d.price);
  const queryWord = extractRoots(d.title || '').slice(0, 4).join(' ') || String(d.title || '').slice(0, 20);
  const ali1688Url = `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeGbkUri(queryWord)}&n=y`;

  const mask = document.createElement('div');
  mask.id = 'dts_profit_mask';
  mask.className = 'sp-modal-mask';
  mask.innerHTML = `
    <div class="sp-modal" role="dialog" aria-label="利润与 ROI 测算">
      <header class="sp-modal-hd">
        <div class="sp-modal-title">
          <b>利润 &amp; 保本 ROI 测算</b>
          <span>${esc((d.title || '单品利润模型').slice(0, 30))}</span>
        </div>
        <button class="sp-modal-x" data-act="close" title="关闭">✕</button>
      </header>
      <div class="sp-modal-bd">
        <div class="sp-pf-kpis">
          <div class="sp-pf-kpi">
            <span>单笔净利</span>
            <b id="pf-net">—</b>
            <em id="pf-net-rate">请先填写货品成本</em>
          </div>
          <div class="sp-pf-kpi">
            <span>单笔毛利</span>
            <b id="pf-gross">—</b>
            <em id="pf-gross-rate">毛利率 —</em>
          </div>
          <div class="sp-pf-kpi accent">
            <span>保本 ROI</span>
            <b id="pf-roi">—</b>
            <em id="pf-roi-hint">含退货盈亏平衡线</em>
          </div>
        </div>

        <div class="sp-pf-grid">
          <label class="sp-pf-field">
            <span>商品售价（元 · 已自动带入）</span>
            <input type="number" step="0.01" min="0" id="pf-price" value="${initPrice}" />
          </label>
          <div class="sp-pf-field">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
              <span>货品成本（元 · 需手填）</span>
              <a href="${esc(ali1688Url)}" target="_blank" rel="noreferrer" style="font-size:11px;color:#2563eb;text-decoration:none">查 1688 拿货价 ↗</a>
            </div>
            <input type="number" step="0.01" min="0" id="pf-cost" value="" placeholder="输入真实拿货/生产成本" />
            <div style="display:flex;gap:4px;margin-top:2px">
              <button type="button" class="sp-btn sp-btn--ghost sp-btn--sm" style="height:21px;padding:0 6px;font-size:10.5px" data-ratio="0.3">按30%试算</button>
              <button type="button" class="sp-btn sp-btn--ghost sp-btn--sm" style="height:21px;padding:0 6px;font-size:10.5px" data-ratio="0.4">按40%试算</button>
              <button type="button" class="sp-btn sp-btn--ghost sp-btn--sm" style="height:21px;padding:0 6px;font-size:10.5px" data-ratio="0.5">按50%试算</button>
            </div>
          </div>
          <label class="sp-pf-field">
            <span>运费 + 包材（元）</span>
            <input type="number" step="0.01" min="0" id="pf-ship" value="4.5" />
          </label>
          <label class="sp-pf-field">
            <span>平台佣金 / 扣点（%）</span>
            <input type="number" step="0.1" min="0" max="99" id="pf-comm" value="5.0" />
          </label>
          <label class="sp-pf-field">
            <span>单笔推广费（元）</span>
            <input type="number" step="0.1" min="0" id="pf-ad" value="0" />
          </label>
          <label class="sp-pf-field">
            <span>预估退货率（%）</span>
            <input type="number" step="0.5" min="0" max="95" id="pf-ret" value="8" />
          </label>
        </div>

        <div class="sp-pf-breakdown" id="pf-bd"></div>
      </div>
      <footer class="sp-modal-ft">
        <span class="sp-modal-note">平台不公开商家成本，请输入你的实际拿货价测算</span>
        <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="copy">复制结果</button>
        <button class="sp-btn sp-btn--primary sp-btn--sm" data-act="close">完成</button>
      </footer>
    </div>`;

  document.documentElement.appendChild(mask);
  const $ = (s) => mask.querySelector(s);
  const num = (id) => Math.max(0, parseFloat($(id).value) || 0);

  let latestSummary = '';

  function calc() {
    const price = num('#pf-price');
    const costRaw = String($('#pf-cost').value || '').trim();
    const ship = num('#pf-ship');
    const commPct = Math.min(99, num('#pf-comm'));
    const ad = num('#pf-ad');
    const retPct = Math.min(95, num('#pf-ret'));

    const commFee = price * (commPct / 100);
    const retLossPerOrder = (retPct / 100) * ship;

    if (costRaw === '') {
      $('#pf-net').textContent = '待填成本';
      $('#pf-net').className = '';
      $('#pf-net-rate').textContent = '填入货品成本后自动计算';
      $('#pf-gross').textContent = '—';
      $('#pf-gross').className = '';
      $('#pf-gross-rate').textContent = '可点「查 1688 拿货价」参考';
      $('#pf-roi').textContent = '—';
      $('#pf-roi-hint').textContent = '含退货盈亏平衡线';
      $('#pf-bd').innerHTML = `
        <div><span>平台扣点</span><b>¥${commFee.toFixed(2)}</b></div>
        <div><span>退货运费摊销</span><b>¥${retLossPerOrder.toFixed(2)}</b></div>
        <div><span>推广费占比</span><b>${price > 0 ? ((ad / price) * 100).toFixed(1) : '0.0'}%</b></div>
        <div><span>1000单预估净利</span><b>—</b></div>`;
      latestSummary = '';
      return;
    }

    const cost = Math.max(0, parseFloat(costRaw) || 0);
    const gross = price - cost - ship - commFee;
    const grossRate = price > 0 ? gross / price : 0;

    const keep = 1 - retPct / 100;
    const effectiveNet = gross * keep - ad - retLossPerOrder;
    const netRate = price > 0 ? effectiveNet / price : 0;

    const effMargin = price > 0 ? (gross * keep - retLossPerOrder) / price : 0;
    const breakEvenRoi = effMargin > 0.001 ? 1 / effMargin : null;

    const netEl = $('#pf-net');
    netEl.textContent = `${effectiveNet >= 0 ? '¥' : '-¥'}${Math.abs(effectiveNet).toFixed(2)}`;
    netEl.className = effectiveNet >= 0 ? 'is-good' : 'is-bad';
    $('#pf-net-rate').textContent = `净利率 ${(netRate * 100).toFixed(1)}%`;

    const grossEl = $('#pf-gross');
    grossEl.textContent = `${gross >= 0 ? '¥' : '-¥'}${Math.abs(gross).toFixed(2)}`;
    grossEl.className = gross >= 0 ? '' : 'is-bad';
    $('#pf-gross-rate').textContent = `毛利率 ${(grossRate * 100).toFixed(1)}%`;

    $('#pf-roi').textContent = breakEvenRoi ? breakEvenRoi.toFixed(2) : '亏损';
    $('#pf-roi-hint').textContent = breakEvenRoi
      ? `单单最高可投 ¥${Math.max(0, gross * keep - retLossPerOrder).toFixed(2)}`
      : '当前毛利为负，无法保本';

    $('#pf-bd').innerHTML = `
      <div><span>平台扣点</span><b>¥${commFee.toFixed(2)}</b></div>
      <div><span>退货运费摊销</span><b>¥${retLossPerOrder.toFixed(2)}</b></div>
      <div><span>推广费占比</span><b>${price > 0 ? ((ad / price) * 100).toFixed(1) : '0.0'}%</b></div>
      <div><span>1000单预估净利</span><b class="${effectiveNet >= 0 ? 'is-good' : 'is-bad'}">¥${Math.round(effectiveNet * 1000).toLocaleString()}</b></div>`;

    latestSummary = [
      `商品：${d.title || '测算商品'}`,
      `售价 ¥${price.toFixed(2)} | 成本 ¥${cost.toFixed(2)} | 运费 ¥${ship.toFixed(2)} | 扣点 ${commPct}% | 推广 ¥${ad.toFixed(2)} | 退货 ${retPct}%`,
      `单笔毛利 ¥${gross.toFixed(2)}（${(grossRate * 100).toFixed(1)}%） | 单笔净利 ¥${effectiveNet.toFixed(2)}（${(netRate * 100).toFixed(1)}%） | 保本 ROI：${breakEvenRoi ? breakEvenRoi.toFixed(2) : '亏损'}`
    ].join('\n');
  }

  mask.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', calc));

  const close = () => {
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);

  mask.addEventListener('click', (e) => {
    if (e.target === mask || e.target.closest('[data-act="close"]')) return close();
    const ratioBtn = e.target.closest('[data-ratio]');
    if (ratioBtn) {
      const ratio = parseFloat(ratioBtn.getAttribute('data-ratio')) || 0.4;
      const p = num('#pf-price');
      $('#pf-cost').value = (p * ratio).toFixed(2);
      calc();
      return;
    }
    if (e.target.closest('[data-act="copy"]')) {
      if (!latestSummary) {
        if (toast) toast('请先填写货品成本后再复制', 'warning');
        return;
      }
      navigator.clipboard.writeText(latestSummary).then(
        () => toast && toast('测算结果已复制', 'success'),
        () => toast && toast('复制失败', 'error')
      );
    }
  });

  calc();
  return { close };
}
