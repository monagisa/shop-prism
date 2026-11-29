/**
 * ui/preview.js —— 大图预览（左右切换 / 复制链接 / 下载单张）
 */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * @param {{list:string[], index?:number, label?:string, onDownload?:Function, toast?:Function}} cfg
 */
export function openPreview(cfg) {
  const list = (cfg.list || []).filter(Boolean);
  if (!list.length) return;
  document.getElementById('dts_preview')?.remove();

  let i = Math.max(0, Math.min(list.length - 1, cfg.index || 0));

  const box = document.createElement('div');
  box.id = 'dts_preview';
  box.innerHTML = `
    <div class="pv-toolbar">
      <span class="pv-label">${esc(cfg.label || '预览')}</span>
      <span class="pv-counter"><b class="pv-cur">${i + 1}</b> / ${list.length}</span>
      <span class="pv-spacer"></span>
      <span class="pv-act" data-act="copy">复制链接</span>
      <span class="pv-act" data-act="download">下载此图</span>
      <span class="pv-act close" data-act="close">✕</span>
    </div>
    <div class="pv-stage">
      <span class="pv-nav prev" data-act="prev">‹</span>
      <img class="pv-img" src="${esc(list[i])}" referrerpolicy="no-referrer-when-downgrade" />
      <span class="pv-nav next" data-act="next">›</span>
    </div>
    <div class="pv-thumbs">
      ${list.map((u, k) => `<img src="${esc(u)}" data-k="${k}" class="${k === i ? 'on' : ''}" referrerpolicy="no-referrer-when-downgrade" />`).join('')}
    </div>`;
  document.documentElement.appendChild(box);

  const imgEl = box.querySelector('.pv-img');
  const curEl = box.querySelector('.pv-cur');
  const thumbs = Array.from(box.querySelectorAll('.pv-thumbs img'));

  function go(n) {
    i = (n + list.length) % list.length;
    imgEl.src = list[i];
    curEl.textContent = i + 1;
    thumbs.forEach((t, k) => t.classList.toggle('on', k === i));
    thumbs[i].scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function close() {
    box.remove();
    document.removeEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') go(i - 1);
    if (e.key === 'ArrowRight') go(i + 1);
  }
  document.addEventListener('keydown', onKey);

  box.addEventListener('click', (e) => {
    const t = e.target;
    if (t === box || t.classList.contains('pv-stage')) return close();
    const thumb = t.closest('[data-k]');
    if (thumb) return go(Number(thumb.getAttribute('data-k')));
    const act = t.closest('[data-act]')?.getAttribute('data-act');
    if (!act) return;
    if (act === 'close') return close();
    if (act === 'prev') return go(i - 1);
    if (act === 'next') return go(i + 1);
    if (act === 'copy') {
      navigator.clipboard.writeText(list[i]).then(
        () => cfg.toast && cfg.toast('图片链接已复制', 'success'),
        () => cfg.toast && cfg.toast('复制失败', 'error')
      );
      return;
    }
    if (act === 'download') {
      if (cfg.onDownload) cfg.onDownload(list[i], i);
    }
  });

  return { close, go };
}
