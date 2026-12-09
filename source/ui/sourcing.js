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
  { name: '1688 源头货源', tag: '批发首选', mark: '1688', color: '#ea580c', bg: '#fff7ed', url: (q) => `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeGbkUri(q)}&n=y` },
  { name: '拼多多批发', tag: '件发比价', mark: '拼', color: '#e11d48', bg: '#fff1f2', url: (q) => `https://pifa.pinduoduo.com/search?word=${encodeURIComponent(q)}&keyword=${encodeURIComponent(q)}` },
  { name: '淘宝同款比价', tag: '零售参考', mark: '淘', color: '#f97316', bg: '#fff7ed', url: (q) => `https://s.taobao.com/search?q=${encodeURIComponent(q)}&ie=utf8` },
  { name: '京东同款搜索', tag: '标品比价', mark: '京', color: '#dc2626', bg: '#fef2f2', url: (q) => `https://search.jd.com/Search?keyword=${encodeURIComponent(q)}&enc=utf-8` },
  { name: '义乌购货源', tag: '小商品', mark: '义', color: '#2563eb', bg: '#eff6ff', url: (q) => `https://www.yiwugo.com/search/s.html?q=${encodeURIComponent(q)}` },
  { name: '亚马逊同款', tag: '跨境参考', mark: 'A', color: '#b45309', bg: '#fffbeb', url: (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}` }
];

const SOURCE_STYLE_ID = 'dts_source_modal_style';
const SOURCE_CSS = `
#dts_source_mask, #dts_source_mask * { box-sizing: border-box !important; }
#dts_source_mask .sp-modal {
  width: min(580px, 92vw) !important;
  max-height: min(86vh, 720px) !important;
  border-radius: 16px !important;
  overflow: hidden !important;
}
#dts_source_mask .sp-modal-bd {
  overflow-x: hidden !important;
  overflow-y: auto !important;
  padding: 16px 18px !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 14px !important;
}
#dts_source_mask .sp-src-sec {
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  border-radius: 12px !important;
  padding: 13px 14px !important;
}
#dts_source_mask .sp-src-sec-hd {
  display: flex !important;
  align-items: baseline !important;
  justify-content: space-between !important;
  gap: 10px !important;
  margin-bottom: 10px !important;
}
#dts_source_mask .sp-src-sec-hd b {
  font-size: 13px !important;
  font-weight: 600 !important;
  color: #0f172a !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
}
#dts_source_mask .sp-src-sec-hd b::before {
  content: "" !important;
  width: 3px !important;
  height: 12px !important;
  border-radius: 2px !important;
  background: #2563eb !important;
  display: inline-block !important;
}
#dts_source_mask .sp-src-sec-hd span {
  font-size: 11px !important;
  color: #64748b !important;
}
#dts_source_mask .sp-src-search {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  width: 100% !important;
  height: 38px !important;
  padding: 0 10px 0 12px !important;
  margin-bottom: 11px !important;
  border-radius: 10px !important;
  border: 1px solid rgba(15, 23, 42, 0.12) !important;
  background: #ffffff !important;
  transition: border-color 150ms ease, box-shadow 150ms ease !important;
}
#dts_source_mask .sp-src-search:focus-within {
  border-color: #2563eb !important;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12) !important;
}
#dts_source_mask .sp-src-search svg {
  width: 15px !important;
  height: 15px !important;
  flex: 0 0 15px !important;
  color: #94a3b8 !important;
}
#dts_source_mask .sp-src-search input {
  flex: 1 1 auto !important;
  min-width: 0 !important;
  width: 100% !important;
  height: 100% !important;
  border: 0 !important;
  outline: none !important;
  background: transparent !important;
  padding: 0 !important;
  margin: 0 !important;
  font-size: 13px !important;
  color: #0f172a !important;
  box-shadow: none !important;
}
#dts_source_mask .sp-src-reset {
  flex: 0 0 auto !important;
  height: 24px !important;
  padding: 0 8px !important;
  border: 0 !important;
  border-radius: 6px !important;
  background: #f1f5f9 !important;
  color: #64748b !important;
  font-size: 11px !important;
  cursor: pointer !important;
  transition: background 140ms ease, color 140ms ease !important;
}
#dts_source_mask .sp-src-reset:hover {
  background: #e2e8f0 !important;
  color: #0f172a !important;
}
#dts_source_mask .sp-src-grid {
  display: grid !important;
  grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  gap: 8px !important;
}
#dts_source_mask .sp-src-card {
  display: flex !important;
  align-items: center !important;
  gap: 10px !important;
  padding: 10px 11px !important;
  border-radius: 10px !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  background: #ffffff !important;
  cursor: pointer !important;
  text-align: left !important;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03) !important;
  transition: border-color 150ms ease, box-shadow 150ms ease, transform 150ms ease, background-color 150ms ease !important;
}
#dts_source_mask .sp-src-card:hover {
  background: #ffffff !important;
  border-color: rgba(37, 99, 235, 0.36) !important;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.07) !important;
  transform: translateY(-1px) !important;
}
#dts_source_mask .sp-src-mark {
  width: 30px !important;
  height: 30px !important;
  flex: 0 0 30px !important;
  border-radius: 8px !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  font-size: 11px !important;
  font-weight: 700 !important;
  letter-spacing: -0.04em !important;
}
#dts_source_mask .sp-src-meta {
  flex: 1 1 auto !important;
  min-width: 0 !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 2px !important;
}
#dts_source_mask .sp-src-card b {
  font-size: 12.5px !important;
  font-weight: 600 !important;
  color: #0f172a !important;
  line-height: 1.25 !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
}
#dts_source_mask .sp-src-card:hover b {
  color: #2563eb !important;
}
#dts_source_mask .sp-src-card span {
  font-size: 10.5px !important;
  color: #64748b !important;
  line-height: 1.2 !important;
}
#dts_source_mask .sp-src-arr {
  flex: 0 0 auto !important;
  font-size: 12px !important;
  color: #94a3b8 !important;
  transition: transform 150ms ease, color 150ms ease !important;
}
#dts_source_mask .sp-src-card:hover .sp-src-arr {
  color: #2563eb !important;
  transform: translate(1px, -1px) !important;
}
#dts_source_mask .sp-src-pics {
  display: grid !important;
  grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
  gap: 8px !important;
  margin-bottom: 12px !important;
}
#dts_source_mask .sp-src-pic {
  position: relative !important;
  aspect-ratio: 1 / 1 !important;
  border-radius: 9px !important;
  overflow: hidden !important;
  border: 2px solid rgba(15, 23, 42, 0.06) !important;
  cursor: pointer !important;
  background: #ffffff !important;
  transition: border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease !important;
}
#dts_source_mask .sp-src-pic:hover {
  border-color: rgba(37, 99, 235, 0.38) !important;
  transform: translateY(-1px) !important;
}
#dts_source_mask .sp-src-pic.on {
  border-color: #2563eb !important;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16) !important;
}
#dts_source_mask .sp-src-pic.on::after {
  content: "" !important;
  position: absolute !important;
  top: 4px !important;
  right: 4px !important;
  width: 15px !important;
  height: 15px !important;
  border-radius: 50% !important;
  background: #2563eb !important;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.24) !important;
}
#dts_source_mask .sp-src-pic.on::before {
  content: "" !important;
  position: absolute !important;
  top: 7px !important;
  right: 9.5px !important;
  z-index: 2 !important;
  width: 3.5px !important;
  height: 7px !important;
  border: solid #ffffff !important;
  border-width: 0 1.7px 1.7px 0 !important;
  transform: rotate(42deg) !important;
}
#dts_source_mask .sp-src-pic img {
  width: 100% !important;
  height: 100% !important;
  object-fit: cover !important;
  display: block !important;
}
#dts_source_mask .sp-src-actions {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  flex-wrap: wrap !important;
}
#dts_source_mask .sp-src-actions .sp-btn {
  height: 32px !important;
  padding: 0 12px !important;
  border-radius: 8px !important;
  font-size: 12px !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 5px !important;
}
#dts_source_mask .sp-src-actions .sp-btn--primary {
  background: #0f172a !important;
  border: 1px solid #0f172a !important;
  color: #ffffff !important;
}
#dts_source_mask .sp-src-actions .sp-btn--primary:hover {
  background: #1e293b !important;
}
#dts_source_mask .sp-src-actions .sp-btn--secondary {
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.14) !important;
  color: #334155 !important;
}
#dts_source_mask .sp-src-actions .sp-btn--secondary:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
}
`;

function ensureSourceStyle() {
  if (document.getElementById(SOURCE_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = SOURCE_STYLE_ID;
  st.textContent = SOURCE_CSS;
  (document.head || document.documentElement).appendChild(st);
}

export function openSourcingModal({ data, toast, onClose }) {
  ensureSourceStyle();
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
        <div class="sp-src-sec">
          <div class="sp-src-sec-hd">
            <b>按标题找同款</b>
            <span>已自动提炼核心词，可自由删改</span>
          </div>
          <div class="sp-src-search">
            <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.7 10.7 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
            <input id="src-q" value="${esc(defaultQuery)}" placeholder="输入找货关键词…" />
            <button type="button" class="sp-src-reset" data-act="reset-q" title="恢复默认核心词">重置</button>
          </div>
          <div class="sp-src-grid">
            ${SOURCES.map((s, i) => `
              <button type="button" class="sp-src-card" data-src="${i}">
                <span class="sp-src-mark" style="color:${s.color};background:${s.bg}">${esc(s.mark)}</span>
                <div class="sp-src-meta">
                  <b>${esc(s.name)}</b>
                  <span>${esc(s.tag)}</span>
                </div>
                <span class="sp-src-arr" aria-hidden="true">↗</span>
              </button>`).join('')}
          </div>
        </div>

        ${pics.length ? `
        <div class="sp-src-sec">
          <div class="sp-src-sec-hd">
            <b>以图搜同款</b>
            <span>选中主图后复制原图，在 1688 搜索栏 Ctrl+V 即可识图</span>
          </div>
          <div class="sp-src-pics">
            ${pics.map((u, idx) => `
              <div class="sp-src-pic ${idx === 0 ? 'on' : ''}" data-pic="${esc(u)}">
                <img src="${esc(u)}" referrerpolicy="no-referrer" alt="" />
              </div>`).join('')}
          </div>
          <div class="sp-src-actions">
            <button type="button" class="sp-btn sp-btn--primary sp-btn--sm" data-act="img-1688">
              <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="2" y="3.5" width="12" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8.2" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M5.5 3.5 6.3 2h3.4l.8 1.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>
              复制图片去 1688 搜图 ↗
            </button>
            <button type="button" class="sp-btn sp-btn--secondary sp-btn--sm" data-act="img-dl">下载该图</button>
            <button type="button" class="sp-btn sp-btn--secondary sp-btn--sm" data-act="img-copy">复制图片链接</button>
          </div>
        </div>` : ''}
      </div>

      <footer class="sp-modal-ft">
        <span class="sp-modal-note">提示：1688 首页搜索栏支持直接 Ctrl+V 粘贴图片识图找同款</span>
        <button type="button" class="sp-btn sp-btn--primary sp-btn--sm" data-act="close">关闭</button>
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
    if (act === 'reset-q') {
      qInput.value = defaultQuery;
      qInput.focus();
      return;
    }
    if (act === 'img-1688') {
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
      window.open('https://www.1688.com/', '_blank', 'noopener,noreferrer');
      if (toast) {
        toast(
          copiedImage
            ? '已复制原图到剪贴板：在 1688 搜索栏按 Ctrl+V 或点相机图标即可识图'
            : '已打开 1688（浏览器限制写入图片时，可点「下载该图」上传搜图）',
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
