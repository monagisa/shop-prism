/**
 * ui/sourcing.js —— 全网找货 / 同款比价弹窗（搜标题 + 以图找货源）
 * 纯前端跳转各货源与电商平台搜索页，零外部接口依赖。
 */
import { extractRoots } from '../core/suggest.js';
import { downloadFiles } from '../core/downloader.js';
import { encodeGbkUri, callBackground } from '../core/util.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normUrl = (u) => {
  const s = String(u || '').trim();
  if (!s) return '';
  return s.startsWith('//') ? 'https:' + s : s;
};

/** 借助后台 FetchRequest 绕过图床 CORS，将所选商品图转为标准 PNG Blob 以便写入系统剪贴板 */
async function fetchPngBlob(url) {
  const res = await callBackground('FetchRequest', {
    url,
    responseType: 'base64',
    referer: location.href,
    timeout: 15000
  }, 18000);
  if (!res || !res.success || !res.base64) throw new Error('图片拉取失败');
  const mime = (res.contentType && res.contentType.split(';')[0]) || 'image/jpeg';
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = `data:${mime};base64,${res.base64}`;
  });
  const maxSide = 1000;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG 转换失败');
  return blob;
}

const SOURCES = [
  { name: '1688 源头货源', tag: '批发首选', url: (q) => `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeGbkUri(q)}&n=y` },
  { name: '拼多多批发', tag: '件发比价', url: (q) => `https://pifa.pinduoduo.com/search?word=${encodeURIComponent(q)}&keyword=${encodeURIComponent(q)}` },
  { name: '淘宝同款比价', tag: '零售参考', url: (q) => `https://s.taobao.com/search?q=${encodeURIComponent(q)}&ie=utf8` },
  { name: '京东同款搜索', tag: '标品比价', url: (q) => `https://search.jd.com/Search?keyword=${encodeURIComponent(q)}&enc=utf-8` },
  { name: '义乌购货源', tag: '小商品', url: (q) => `https://www.yiwugo.com/search/s.html?q=${encodeURIComponent(q)}` },
  { name: '亚马逊同款', tag: '跨境参考', url: (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}` }
];

export function openSourcingModal({ data, toast, onClose }) {
  const old = document.getElementById('dts_source_mask');
  if (old) old.remove();

  const d = data || {};
  const roots = extractRoots(d.title || '');
  const defaultQuery = roots.slice(0, 4).join(' ') || String(d.title || '').slice(0, 24);
  const rawPics = [...(d.images || []).slice(0, 8), ...(d.skus || []).map((s) => s.url).filter(Boolean).slice(0, 4)]
    .map(normUrl)
    .filter(Boolean);
  const pics = Array.from(new Set(rawPics)).slice(0, 12);
  let activeImg = pics[0] || '';
  const pngCache = new Map();
  const warmPng = (u) => {
    if (!u || pngCache.has(u)) return pngCache.get(u);
    const p = fetchPngBlob(u).catch(() => null);
    pngCache.set(u, p);
    return p;
  };
  if (activeImg) warmPng(activeImg);

  const mask = document.createElement('div');
  mask.id = 'dts_source_mask';
  mask.className = 'sp-modal-mask';
  mask.innerHTML = `
    <div class="sp-modal" role="dialog" aria-label="全网找货与同款比价">
      <header class="sp-modal-hd">
        <div class="sp-modal-title">
          <b>全网找货 · 同款比价</b>
          <span>一键查源头货源与多平台同款价格</span>
        </div>
        <button class="sp-modal-x" data-act="close" title="关闭">✕</button>
      </header>

      <div class="sp-modal-bd">
        <div class="sp-to-sec">
          <div class="sp-to-sec-hd">
            <b>按标题找同款</b>
            <span>已自动提炼核心词，可自由删改</span>
          </div>
          <input class="sp-input" id="src-q" style="width:100%;height:34px;margin-bottom:10px" value="${esc(defaultQuery)}" placeholder="输入找货关键词…" />
          <div class="sp-src-grid">
            ${SOURCES.map((s, i) => `
              <button class="sp-src-card" data-src="${i}">
                <b>${esc(s.name)}</b>
                <span>${esc(s.tag)} ↗</span>
              </button>`).join('')}
          </div>
        </div>

        ${pics.length ? `
        <div class="sp-to-sec" style="margin-top:14px">
          <div class="sp-to-sec-hd">
            <b>以图搜同款</b>
            <span>选中主图后一键复制原图到剪贴板，在 1688 / 拼多多搜索框直接 Ctrl+V 即可识图</span>
          </div>
          <div class="sp-src-pics">
            ${pics.map((u, idx) => `
              <div class="sp-src-pic ${idx === 0 ? 'on' : ''}" data-pic="${esc(u)}">
                <img src="${esc(u)}" referrerpolicy="no-referrer" alt="" />
              </div>`).join('')}
          </div>
          <div class="sp-src-actions">
            <button class="sp-btn sp-btn--primary sp-btn--sm" data-act="img-1688">复制图片去 1688 搜图 ↗</button>
            <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="img-pdd">复制图片去拼多多搜图 ↗</button>
            <button class="sp-btn sp-btn--secondary sp-btn--sm" data-act="img-dl">下载该图</button>
            <button class="sp-btn sp-btn--ghost sp-btn--sm" data-act="img-copy">复制图片链接</button>
          </div>
        </div>` : ''}
      </div>

      <footer class="sp-modal-ft">
        <span class="sp-modal-note">提示：1688 与拼多多批发首页搜索栏均支持直接 Ctrl+V 粘贴图片识图找同款</span>
        <button class="sp-btn sp-btn--primary sp-btn--sm" data-act="close">关闭</button>
      </footer>
    </div>`;

  document.documentElement.appendChild(mask);
  const qInput = mask.querySelector('#src-q');

  const close = () => {
    mask.remove();
    document.removeEventListener('keydown', onKey, true);
    if (typeof onClose === 'function') onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey, true);

  mask.addEventListener('click', async (e) => {
    if (e.target === mask || e.target.closest('[data-act="close"]')) return close();

    const srcCard = e.target.closest('[data-src]');
    if (srcCard) {
      const q = (qInput.value || '').trim();
      if (!q) { if (toast) toast('请输入搜索关键词', 'warning'); return; }
      const item = SOURCES[Number(srcCard.getAttribute('data-src'))];
      if (item) window.open(item.url(q), '_blank', 'noopener,noreferrer');
      return;
    }

    const picEl = e.target.closest('[data-pic]');
    if (picEl) {
      activeImg = picEl.getAttribute('data-pic') || '';
      if (activeImg) warmPng(activeImg);
      mask.querySelectorAll('.sp-src-pic').forEach((n) => n.classList.toggle('on', n === picEl));
      return;
    }

    const act = e.target.closest('[data-act]')?.getAttribute('data-act');
    if (act === 'img-1688' || act === 'img-pdd') {
      const targetUrl = act === 'img-1688' ? 'https://www.1688.com/' : 'https://pifa.pinduoduo.com/';
      const targetName = act === 'img-1688' ? '1688' : '拼多多批发';
      let copiedImage = false;
      if (activeImg && typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
        try {
          const blob = await warmPng(activeImg);
          if (blob) {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            copiedImage = true;
          }
        } catch (err) { /* 降级到下载或链接复制 */ }
      }
      if (!copiedImage && activeImg) {
        navigator.clipboard.writeText(activeImg).catch(() => {});
      }
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
      if (toast) {
        toast(
          copiedImage
            ? `已复制原图到剪贴板：在 ${targetName} 搜索栏按 Ctrl+V 或点相机图标即可识图`
            : `已打开 ${targetName}（浏览器限制写入图片时，可点「下载该图」上传搜图）`,
          copiedImage ? 'success' : 'info',
          3200
        );
      }
      return;
    }
    if (act === 'img-copy') {
      if (!activeImg) return;
      navigator.clipboard.writeText(activeImg).then(
        () => toast && toast('原图链接已复制', 'success', 1500),
        () => toast && toast('复制失败', 'error')
      );
      return;
    }
    if (act === 'img-dl') {
      if (!activeImg) return;
      try {
        await downloadFiles([{ url: activeImg, name: `找同款原图_${d.itemId || 'pic'}` }], { zip: false });
        if (toast) toast('原图已下载，可拖入 1688/淘宝搜图框', 'success', 2200);
      } catch (err) {
        if (toast) toast('下载失败', 'error');
      }
    }
  });

  return { close };
}
