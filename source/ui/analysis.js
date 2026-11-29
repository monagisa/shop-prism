/**
 * 评价分析弹窗
 *
 * 全量拉取评价后做统计：好中差分布、有图/视频率、SKU 维度、按月走势、高频词、差评摘录。
 * 纯前端计算，不依赖任何图表库。
 */

import { makeRateFetcher } from '../core/rate.js';

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STOP = new Set(
  `的 了 是 我 你 他 她 它 们 这 那 就 还 都 也 在 有 和 与 或 不 没 很 太 更 最 挺 蛮 真 好 用 买 说 东西 商品 物流 发货 快递 包装 收到
   一个 一下 一点 感觉 觉得 比较 非常 特别 确实 真的 还是 就是 可以 不能 不会 没有 什么 怎么 这个 那个 我们 你们 他们 自己
   而且 但是 因为 所以 如果 已经 一下 时候 现在 之前 以后 之前 起来 上去 下来 出来 过来 直接 一直 然后 其实 应该 可能
   一次 二次 这次 下次 有点 稍微 相当 实在 整体 总体 基本 绝对 完全 几乎 居然 果然 的确 肯定 一般 还行 不错 满意
   该用户 用户觉得 觉得该 该商品 用户 商品 东西 此用户 默认 评价方 系统 未填写 该评价`
    .split(/\s+/)
    .filter(Boolean)
);

/** 从正文里抠 2~4 字中文片段，过滤停用词与纯数字，按频次排序 */
function topWords(list, limit = 24) {
  const freq = new Map();
  list.forEach((it) => {
    /* 淘宝「该用户觉得商品非常不错」这类模板前缀先剥掉，否则全是碎片词 */
    const txt = String(it.content || '')
      .replace(/^[该此]用户(觉得|认为|表示)?/g, '')
      .replace(/[该此]用户(觉得|认为)/g, '');
    const chunks = txt.match(/[\u4e00-\u9fa5]{2,}/g) || [];
    chunks.forEach((chunk) => {
      for (let len = 2; len <= 4; len++) {
        for (let i = 0; i + len <= chunk.length; i++) {
          const w = chunk.slice(i, i + len);
          if (STOP.has(w)) continue;
          if (/用户|觉得|认为|评价方/.test(w)) continue;
          if (/^(.)\1+$/.test(w)) continue;
          freq.set(w, (freq.get(w) || 0) + 1);
        }
      }
    });
  });
  const arr = [...freq.entries()].filter(([, n]) => n >= 3);
  arr.sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
  /* 去掉被更长词包含且频次相近的短词 */
  const out = [];
  for (const [w, n] of arr) {
    if (out.some(([w2, n2]) => w2.includes(w) && n2 >= n * 0.9)) continue;
    out.push([w, n]);
    if (out.length >= limit) break;
  }
  return out;
}

function bars(rows, max) {
  return rows
    .map(
      ([label, n]) => `
      <div class="ana-bar">
        <span class="ana-bar-l" title="${esc(label)}">${esc(label)}</span>
        <span class="ana-bar-t"><i style="width:${max ? Math.max(2, Math.round((n / max) * 100)) : 0}%"></i></span>
        <span class="ana-bar-n">${n}</span>
      </div>`
    )
    .join('');
}

export function openAnalysisModal({ adapter, data, toast, title }) {
  const old = document.getElementById('dts_ana_mask');
  if (old) old.remove();

  const fetchRates = makeRateFetcher(adapter);
  const mask = document.createElement('div');
  mask.id = 'dts_ana_mask';
  mask.style.cssText =
    'position:fixed;inset:0;z-index:2147483017;background:rgba(8,11,20,.5);display:flex;align-items:center;justify-content:center;font-size:12px;color:#1f2329;';
  mask.innerHTML = `
    <div class="dts-ana" style="width:760px;max-width:calc(100vw - 60px);max-height:86vh;display:flex;flex-direction:column;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 18px 48px rgba(15,23,42,.24);">
      <header class="dts-ana-hd" style="display:flex;align-items:baseline;gap:10px;padding:12px 16px;border-bottom:1px solid #eef1f6;flex:0 0 auto;background:#fff;">
        <span class="dts-ana-title" style="font-size:15px;font-weight:600;">评价分析</span>
        <span class="dts-ana-sub" style="color:#8b93a1;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc((title || data.title || '').slice(0, 40))}</span>
        <span class="dts-ana-close" data-act="close" style="cursor:pointer;color:#8b93a1;font-size:15px;">✕</span>
      </header>
      <div class="dts-ana-bd" style="flex:1 1 auto;min-height:0;overflow-y:auto;padding:14px 16px 18px;background:#fff;">
        <div class="ana-loading">正在拉取全部评价…</div>
      </div>
    </div>`;
  document.documentElement.appendChild(mask);

  const el = (s) => mask.querySelector(s);
  const close = () => mask.remove();
  mask.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-act="close"]')) close();
  });

  async function run() {
    const list = [];
    let pageNo = 1;
    let hasNext = true;
    let lastErr = null;
    while (hasNext && pageNo <= 20) {
      try {
        const r = await fetchRates({ itemId: data.itemId, pageNo, pageSize: 20 });
        const got = (r.list || []).length;
        got && (r.list || []).forEach((it) => list.push(it));
        el('.ana-loading').textContent = `正在拉取全部评价… 已 ${list.length} 条`;
        if (!got) break; /* 空页 = 到底，别再无脑翻 */
        hasNext = !!(r.stat && r.stat.hasNext);
      } catch (e) {
        lastErr = e;
        hasNext = false;
      }
      pageNo += 1;
    }
    if (!list.length && lastErr) throw lastErr;

    const total = list.length;
    const nGood = list.filter((x) => x.type === 'good').length;
    const nMid = list.filter((x) => x.type === 'mid').length;
    const nBad = list.filter((x) => x.type === 'bad').length;
    const nOther = total - nGood - nMid - nBad;
    const nPic = list.filter((x) => x.pics.length).length;
    const nVid = list.filter((x) => x.video).length;
    const rate = total ? Math.round((nGood / total) * 1000) / 10 : 0;

    /* SKU 维度 */
    const skuMap = new Map();
    list.forEach((x) => {
      const k = x.sku || '未填规格';
      const o = skuMap.get(k) || { n: 0, bad: 0 };
      o.n += 1;
      if (x.type === 'bad') o.bad += 1;
      skuMap.set(k, o);
    });
    const skuRows = [...skuMap.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 10);

    /* 月度走势 */
    const monthMap = new Map();
    const nowYear = new Date().getFullYear();
    list.forEach((x) => {
      const raw = String(x.time || '');
      let m = raw.match(/(\d{4})[-/年](\d{1,2})/);
      let key = '';
      if (m) key = `${m[1]}-${String(m[2]).padStart(2, '0')}`;
      else {
        /* 淘宝只给「10月21日」这种，补当年 */
        m = raw.match(/(\d{1,2})月(\d{1,2})日/);
        key = m ? `${nowYear}-${String(m[1]).padStart(2, '0')}` : '未知';
      }
      monthMap.set(key, (monthMap.get(key) || 0) + 1);
    });
    const monthRows = [...monthMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-12);

    /* 标签（淘宝自带 rateTagList） */
    const tagMap = new Map();
    list.forEach((x) => (x.tags || []).forEach((t) => tagMap.set(t, (tagMap.get(t) || 0) + 1)));
    const tagRows = [...tagMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);

    const words = topWords(list);
    const badList = list.filter((x) => x.type === 'bad').slice(0, 12);

    const maxSku = skuRows.length ? skuRows[0][1].n : 0;
    const maxMonth = monthRows.reduce((m, [, n]) => Math.max(m, n), 0);
    const maxTag = tagRows.length ? tagRows[0][1] : 0;

    el('.dts-ana-bd').innerHTML = `
      <div class="ana-cards">
        <div class="ana-card"><b>${total}</b><span>已分析评价</span></div>
        <div class="ana-card"><b>${rate}%</b><span>好评率</span></div>
        <div class="ana-card"><b>${total ? Math.round((nPic / total) * 100) : 0}%</b><span>晒图率（${nPic} 条）</span></div>
        <div class="ana-card"><b>${total ? Math.round((nVid / total) * 100) : 0}%</b><span>视频率（${nVid} 条）</span></div>
      </div>

      <div class="ana-sec">
        <div class="ana-sec-hd">好中差分布</div>
        <div class="ana-dist">
          <span class="dgood" style="flex:${nGood || 0}"></span>
          <span class="dmid" style="flex:${nMid || 0}"></span>
          <span class="dbad" style="flex:${nBad || 0}"></span>
          <span class="dother" style="flex:${nOther || 0}"></span>
        </div>
        <div class="ana-legend">
          <span><i class="dgood"></i>好评 ${nGood}</span>
          <span><i class="dmid"></i>中评 ${nMid}</span>
          <span><i class="dbad"></i>差评 ${nBad}</span>
          ${nOther > 0 ? `<span><i class="dother"></i>未标注 ${nOther}</span>` : ''}
        </div>
      </div>

      ${
        skuRows.length
          ? `<div class="ana-sec">
              <div class="ana-sec-hd">按规格分布（前 10）</div>
              ${bars(skuRows.map(([k, v]) => [`${k}${v.bad ? ` · 差评${v.bad}` : ''}`, v.n]), maxSku)}
            </div>`
          : ''
      }

      ${
        monthRows.length
          ? `<div class="ana-sec">
              <div class="ana-sec-hd">评价时间分布</div>
              ${bars(monthRows, maxMonth)}
            </div>`
          : ''
      }

      ${
        tagRows.length
          ? `<div class="ana-sec">
              <div class="ana-sec-hd">评价标签</div>
              <div class="ana-tags">${tagRows.map(([t, n]) => `<span class="ana-tag">${esc(t)} <b>${n}</b></span>`).join('')}</div>
            </div>`
          : ''
      }

      ${
        words.length
          ? `<div class="ana-sec">
              <div class="ana-sec-hd">高频关键词（正文提取）</div>
              <div class="ana-tags">${words.map(([w, n]) => `<span class="ana-tag ${n >= 5 ? 'hot' : ''}">${esc(w)} <b>${n}</b></span>`).join('')}</div>
            </div>`
          : ''
      }

      ${
        badList.length
          ? `<div class="ana-sec">
              <div class="ana-sec-hd">差评摘录（${nBad} 条中的前 ${badList.length} 条）</div>
              ${badList
                .map(
                  (x) => `<div class="ana-bad">
                    <div class="ab-meta"><b>${esc(x.nick || '匿名')}</b> · ${esc(x.time || '')}${x.sku ? ` · ${esc(x.sku)}` : ''}</div>
                    <div class="ab-txt">${esc(x.content || '(无文字)')}</div>
                  </div>`
                )
                .join('')}
            </div>`
          : ''
      }
    `;
  }

  run().catch((e) => {
    console.warn('[DTS analysis] 失败', e);
    const bd = el('.dts-ana-bd');
    if (bd) bd.innerHTML = `<div class="ana-loading">分析失败：${esc(e.message || e)}</div>`;
    if (toast) toast(`评价分析失败：${e.message || e}`, 'error');
  });

  return { close };
}
