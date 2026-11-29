/**
 * ui/shopcard.js —— 店铺档案
 *
 * 数据全部来自商品页内嵌的 storeCardVO（天猫/淘宝详情页都有）：
 *   overallScore 综合体验分、starNum 星级、creditLevel 信用等级、
 *   evaluates[3] 宝贝质量/物流速度/服务保障、labelList 店铺标签、shopUrl 进店链接
 * 拿不到的字段显示 —，不编造。
 */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function stars(score) {
  const n = Math.max(0, Math.min(5, Math.round(Number(score) || 0)));
  return Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}">★</i>`).join('');
}

export function openShopCard({ shop, onClose }) {
  const old = document.getElementById('dts_shopcard_mask');
  if (old) old.remove();

  const s = shop || {};
  const evaluates = (s.evaluates || []).slice(0, 3);
  const labels = (s.labels || []).slice(0, 6);
  const isTmall = String(s.sellerType || '').toUpperCase() === 'B';

  const mask = document.createElement('div');
  mask.id = 'dts_shopcard_mask';
  mask.innerHTML = `
    <div class="dts-sc">
      <header class="dts-sc-hd">
        <span class="dts-sc-logo">${s.shopIcon ? `<img src="${esc(s.shopIcon)}" referrerpolicy="no-referrer" alt="" />` : '店'}</span>
        <div class="dts-sc-id">
          <div class="dts-sc-name">${esc(s.shopName || '店铺档案')}</div>
          <div class="dts-sc-meta">
            信用等级 <b>${esc(s.creditLevel || '—')}</b>
            ${s.sellerType ? `<span class="dts-sc-tag">${isTmall ? '天猫' : '淘宝'}</span>` : ''}
          </div>
        </div>
        <button class="dts-sc-close" title="关闭">✕</button>
      </header>

      <section class="dts-sc-sec">
        <h4>综合体验</h4>
        <div class="dts-sc-overall">
          <span class="dts-sc-stars">${stars(s.overallScore || s.starNum)}</span>
          <b>${esc(s.overallScore || s.starNum || '—')}</b>
        </div>
      </section>

      <section class="dts-sc-sec">
        <h4>评分详情</h4>
        <div class="dts-sc-grid">
          ${evaluates.length
            ? evaluates.map((e) => `
              <div class="dts-sc-item">
                <span>${esc(e.title)}</span>
                <b>${esc(e.score || '—')}</b>
              </div>`).join('')
            : '<div class="dts-sc-empty">这个店铺没有公开评分</div>'}
        </div>
      </section>

      <section class="dts-sc-sec">
        <h4>店铺标签</h4>
        <div class="dts-sc-labels">
          ${labels.length
            ? labels.map((l) => `<span>${esc(l.contentDesc || l.text || '')}</span>`).join('')
            : '<div class="dts-sc-empty">暂无店铺标签</div>'}
        </div>
      </section>

      <footer class="dts-sc-ft">
        ${s.shopUrl ? `<a class="sp-btn sp-btn--secondary" href="${esc(s.shopUrl)}" target="_blank" rel="noreferrer">进店看看</a>` : ''}
        <button class="sp-btn sp-btn--primary" data-act="close">关闭</button>
      </footer>
    </div>`;

  document.documentElement.appendChild(mask);

  const close = () => {
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  mask.addEventListener('click', (e) => {
    if (e.target === mask || e.target.closest('.dts-sc-close') || e.target.closest('[data-act="close"]')) close();
  });
  document.addEventListener('keydown', onKey, true);
  return { close };
}
