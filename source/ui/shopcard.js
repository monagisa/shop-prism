/**
 * ui/shopcard.js —— 跨平台店铺档案
 *
 * 支持淘宝/天猫（storeCardVO）、京东（BatchGetShopInfoByVenderId）、
 * 1688（offerBaseInfo + queryDsrRateDataV2）等店铺档案展示。
 */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function stars(score) {
  const n = Math.max(0, Math.min(5, Math.round(Number(score) || 0)));
  return Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'on' : ''}">★</i>`).join('');
}

function platformBadge(sellerType, platform) {
  const t = String(sellerType || '').toUpperCase();
  if (t === 'B') return '天猫';
  if (t === 'C') return '淘宝';
  if (t === 'JD_SELF') return '京东自营';
  if (t === 'JD') return '京东';
  if (t === '1688') return '1688';
  return platform || '';
}

export function openShopCard({ shop, onClose }) {
  const old = document.getElementById('dts_shopcard_mask');
  if (old) old.remove();

  const s = shop || {};
  const evaluates = (s.evaluates || []).slice(0, 3);
  const labels = (s.labels || []).slice(0, 6);
  const badge = platformBadge(s.sellerType, s.platform);
  const scoreVal = s.overallScore || s.starNum || '';

  const mask = document.createElement('div');
  mask.id = 'dts_shopcard_mask';
  mask.innerHTML = `
    <div class="dts-sc">
      <header class="dts-sc-hd">
        <span class="dts-sc-logo">${s.shopIcon ? `<img src="${esc(s.shopIcon)}" referrerpolicy="no-referrer" alt="" />` : '店'}</span>
        <div class="dts-sc-id">
          <div class="dts-sc-name">${esc(s.shopName || '店铺档案')}</div>
          <div class="dts-sc-meta">
            ${s.creditLevel ? `信用等级 <b>${esc(s.creditLevel)}</b>` : '<span>店铺公开档案</span>'}
            ${badge ? `<span class="dts-sc-tag">${esc(badge)}</span>` : ''}
          </div>
        </div>
        <button class="dts-sc-close" title="关闭">✕</button>
      </header>

      ${scoreVal ? `
      <section class="dts-sc-sec">
        <h4>综合体验</h4>
        <div class="dts-sc-overall">
          <span class="dts-sc-stars">${stars(scoreVal)}</span>
          <b>${esc(scoreVal)}</b>
        </div>
      </section>` : ''}

      <section class="dts-sc-sec">
        <h4>评分详情</h4>
        <div class="dts-sc-grid">
          ${evaluates.length
            ? evaluates.map((e) => `
              <div class="dts-sc-item">
                <span>${esc(e.title)}</span>
                <b>${esc(e.score || '—')}</b>
              </div>`).join('')
            : '<div class="dts-sc-empty">当前店铺未公开三项细分评分</div>'}
        </div>
      </section>

      ${labels.length ? `
      <section class="dts-sc-sec">
        <h4>店铺标签</h4>
        <div class="dts-sc-labels">
          ${labels.map((l) => `<span>${esc(l.contentDesc || l.text || '')}</span>`).join('')}
        </div>
      </section>` : ''}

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
