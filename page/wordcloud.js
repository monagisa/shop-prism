/**
 * 词云：Canvas 布局 + 命中检测（悬停出提示、点击回调）。
 * 不引第三方库：阿基米德螺旋放置 + 矩形碰撞检测，尺寸按频次线性映射。
 */

const COLORS = ['#0551fd', '#1d4ed8', '#0ea5e9', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0891b2'];

export function renderWordCloud(host, words, opts = {}) {
  if (!host) return null;
  const list = (words || []).filter((w) => w && w.w);
  if (!list.length) {
    host.innerHTML = '<div class="kw-empty">还没有足够的评价文本</div>';
    return null;
  }

  host.innerHTML = '<canvas id="wc-canvas"></canvas><div class="wc-tip" id="wc-tip"></div>';
  const cv = host.querySelector('#wc-canvas');
  const tip = host.querySelector('#wc-tip');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(320, host.clientWidth || 720);
  const H = opts.height || Math.max(300, Math.min(380, Math.round(W * 0.42)));
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.textBaseline = 'alphabetic';

  const max = list[0].n;
  const min = list[list.length - 1].n;
  const fontSize = (n) => 12 + Math.round(30 * ((n - min) / Math.max(1, max - min)) ** 0.85);
  const boxes = [];
  const cx = W / 2;
  const cy = H / 2;
  let angle = 0;
  const R_MAX = Math.max(W, H) * 0.95;
  const TRIES = 6000;

  list.forEach((w, i) => {
    const fs = fontSize(w.n);
    ctx.font = `600 ${fs}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
    const tw = Math.ceil(ctx.measureText(w.w).width);
    const th = Math.ceil(fs * 1.18);
    let placed = false;
    for (let k = 0; k < TRIES && !placed; k++) {
      angle += 0.22;
      const r = R_MAX * Math.sqrt((k + 1) / TRIES);
      const x = cx + Math.cos(angle) * r * 1.35 - tw / 2;
      const y = cy + Math.sin(angle) * r * 0.78 - th / 2;
      if (x < 3 || y < 3 || x + tw > W - 3 || y + th > H - 3) continue;
      const clash = boxes.some((b) => !(x + tw < b.x - 5 || x > b.x + b.w + 5 || y + th < b.y - 4 || y > b.y + b.h + 4));
      if (clash) continue;
      boxes.push({ x, y, w: tw, h: th, word: w.w, n: w.n, i });
      ctx.globalAlpha = 0.96 - Math.min(0.4, i * 0.014);
      ctx.fillStyle = COLORS[i % COLORS.length];
      ctx.fillText(w.w, x, y + fs);
      ctx.globalAlpha = 1;
      placed = true;
    }
  });

  if (!boxes.length) {
    host.innerHTML = '<div class="kw-empty">词太少，画不出词云</div>';
    return null;
  }

  /* 悬停 / 点击 */
  const hit = (px, py) => boxes.find((b) => px >= b.x - 4 && px <= b.x + b.w + 4 && py >= b.y - 4 && py <= b.y + b.h + 4);
  const scale = () => cv.getBoundingClientRect().width / W;

  cv.addEventListener('mousemove', (e) => {
    const r = cv.getBoundingClientRect();
    const b = hit((e.clientX - r.left) / scale(), (e.clientY - r.top) / scale());
    if (!b) {
      tip.classList.remove('on');
      cv.style.cursor = 'default';
      return;
    }
    cv.style.cursor = 'pointer';
    tip.textContent = `${b.word} · ${b.n} 次`;
    tip.classList.add('on');
    const tx = Math.min(Math.max(8, e.clientX - r.left + 14), Math.max(8, r.width - tip.offsetWidth - 8));
    const ty = Math.min(Math.max(8, e.clientY - r.top + 16), Math.max(8, r.height - tip.offsetHeight - 8));
    tip.style.left = `${tx}px`;
    tip.style.top = `${ty}px`;
  });
  cv.addEventListener('mouseleave', () => tip.classList.remove('on'));
  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect();
    const b = hit((e.clientX - r.left) / scale(), (e.clientY - r.top) / scale());
    if (b && typeof opts.onPick === 'function') opts.onPick(b);
  });

  return {
    boxes,
    toDataURL: () => cv.toDataURL('image/png'),
    redraw: () => renderWordCloud(host, words, opts)
  };
}
