/**
 * page/pool.js —— 独立选品池 / 重点店铺 / 浏览历史监控工作台
 */
import {
  listPoolItems, removePoolItem, updatePoolItemMeta,
  listWatchShops, removeWatchShop,
  listHistory, clearHistory
} from '../source/core/pool.js';
import { downloadMultiSheetXlsx } from '../source/core/xlsx.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  tab: 'items',
  q: '',
  items: [],
  shops: [],
  history: [],
  compare: new Set()
};

let tipTimer = 0;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(tipTimer);
  tipTimer = setTimeout(() => el.classList.remove('on'), 2000);
}

function fmtTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}-${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function loadAll() {
  const [items, shops, history] = await Promise.all([
    listPoolItems(),
    listWatchShops(),
    listHistory()
  ]);
  state.items = items;
  state.shops = shops;
  state.history = history;
  $('#cnt-items').textContent = items.length;
  $('#cnt-shops').textContent = shops.length;
  $('#cnt-hist').textContent = history.length;
  render();
}

function renderCompare() {
  const box = $('#cmp-box');
  const picked = state.items.filter((x) => state.compare.has(x.key)).slice(0, 6);
  if (picked.length < 2) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.innerHTML = `
    <div class="cmp-hd">
      <b>同屏竞品对比（已选 ${picked.length} 款）</b>
      <button class="sp-btn sp-btn--ghost sp-btn--sm" id="btn-clear-cmp">取消对比</button>
    </div>
    <div class="cmp-grid">
      ${picked.map((x) => `
        <div class="cmp-col">
          ${x.image ? `<img src="${esc(x.image)}" referrerpolicy="no-referrer" alt="" />` : ''}
          <div class="t" title="${esc(x.title)}">${esc(x.title || '(无标题)')}</div>
          <div class="cmp-kv"><span>平台</span><b>${esc(x.platform || '—')}</b></div>
          <div class="cmp-kv"><span>价格</span><b class="price">${x.price ? `¥${esc(String(x.price).replace(/^[¥￥]/, ''))}` : '—'}</b></div>
          <div class="cmp-kv"><span>销量</span><b>${esc(x.sales || '—')}</b></div>
          <div class="cmp-kv"><span>评价 / 好评</span><b>${esc([x.rateCount, x.favRate].filter(Boolean).join(' · ') || '—')}</b></div>
          <div class="cmp-kv"><span>SKU 数</span><b>${x.skuCount || '—'}</b></div>
          <div class="cmp-kv"><span>店铺</span><b title="${esc(x.shopName)}">${esc((x.shopName || '—').slice(0, 12))}</b></div>
        </div>`).join('')}
    </div>`;
  const clearBtn = $('#btn-clear-cmp');
  if (clearBtn) clearBtn.onclick = () => { state.compare.clear(); render(); };
}

function renderItems() {
  renderCompare();
  const q = state.q.trim().toLowerCase();
  const list = q
    ? state.items.filter((x) => `${x.title} ${x.shopName} ${x.itemId} ${x.platform} ${x.note}`.toLowerCase().includes(q))
    : state.items;

  const box = $('#items-box');
  if (!list.length) {
    box.innerHTML = `<div class="empty"><b>选品池还没有商品</b><br>在任意商品详情页点击顶栏「收藏入池」，或在列表页勾选「入选品池」即可跨平台汇总到这里并同屏对比。</div>`;
    return;
  }

  box.innerHTML = `
    <div class="card">
      <table class="tb">
        <thead>
          <tr>
            <th style="width:42px">对比</th>
            <th>商品信息</th>
            <th style="width:92px">平台</th>
            <th style="width:86px">价格</th>
            <th style="width:86px">销量</th>
            <th style="width:110px">评价 / 好评</th>
            <th style="width:140px">店铺</th>
            <th style="width:155px">备注</th>
            <th style="width:72px">操作</th>
          </tr>
        </thead>
        <tbody>
          ${list.map((x) => `
            <tr>
              <td><input type="checkbox" data-cmp="${esc(x.key)}" ${state.compare.has(x.key) ? 'checked' : ''} style="accent-color:#2563eb;cursor:pointer" /></td>
              <td>
                <div class="good">
                  ${x.image ? `<img src="${esc(x.image)}" referrerpolicy="no-referrer" alt="" />` : ''}
                  <div>
                    <a href="${esc(x.url)}" target="_blank" rel="noreferrer">${esc(x.title || '(无标题)')}</a>
                    <div class="sub-id">ID ${esc(x.itemId || '—')} · ${fmtTime(x.updatedAt)}</div>
                  </div>
                </div>
              </td>
              <td><span class="plat-tag">${esc(x.platform || '—')}</span></td>
              <td class="price">${x.price ? `¥${esc(String(x.price).replace(/^[¥￥]/, ''))}` : '—'}</td>
              <td>${esc(x.sales || '—')}</td>
              <td>${esc([x.rateCount, x.favRate].filter(Boolean).join(' · ') || '—')}</td>
              <td style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(x.shopName)}">${esc(x.shopName || '—')}</td>
              <td><input class="note-in" data-note="${esc(x.key)}" value="${esc(x.note || '')}" placeholder="添加选品备注…" /></td>
              <td><button class="sp-btn sp-btn--ghost sp-btn--sm" data-del-item="${esc(x.key)}">移除</button></td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function goodsOfShop(shop) {
  const sn = String(shop.shopName || '').trim();
  const su = String(shop.shopUrl || '').trim().replace(/\/+$/, '');
  const sp = String(shop.platform || '').trim().toLowerCase();
  const match = (x) => {
    if (!x) return false;
    const xp = String(x.platform || '').trim().toLowerCase();
    if (sp && xp && sp !== xp) return false;
    if (sn && String(x.shopName || '').trim() === sn) return true;
    if (su && String(x.shopUrl || '').trim().replace(/\/+$/, '') === su) return true;
    return false;
  };
  const saved = state.items.filter(match);
  const savedKeys = new Set(saved.map((x) => x.key));
  const visited = state.history.filter((h) => match(h) && !savedKeys.has(h.key));
  return { saved, visited, all: [...saved, ...visited] };
}

function renderShops() {
  const q = state.q.trim().toLowerCase();
  const list = q
    ? state.shops.filter((x) => `${x.shopName} ${x.platform} ${x.note}`.toLowerCase().includes(q))
    : state.shops;

  const box = $('#shops-box');
  if (!list.length) {
    box.innerHTML = `<div class="empty"><b>还没有收藏的店铺</b><br>在任意商品详情页工具箱点击「收藏店铺」，即可将竞品店铺收入此处，并自动聚合你收藏或浏览过的同店商品。</div>`;
    return;
  }

  box.innerHTML = `
    <div class="shop-grid">
      ${list.map((s) => {
        const g = goodsOfShop(s);
        const statParts = [];
        if (s.overallScore) statParts.push(`评分 ${esc(s.overallScore)}`);
        if (g.saved.length) statParts.push(`入池 ${g.saved.length} 款`);
        if (g.all.length > g.saved.length) statParts.push(`浏览 ${g.all.length} 款`);
        statParts.push(`收藏于 ${fmtTime(s.addedAt)}`);
        return `
        <div class="shop-card">
          <div class="shop-top">
            <b title="${esc(s.shopName)}">${esc(s.shopName)}</b>
            <span class="plat-tag">${esc(s.platform || '店铺')}</span>
          </div>
          <div class="shop-meta">${statParts.join(' · ')}</div>
          ${g.all.length ? `
            <div class="shop-goods">
              ${g.all.slice(0, 4).map((it) => {
                const p = it.price || (it.snapshots && it.snapshots.length ? it.snapshots[it.snapshots.length - 1].price : '');
                return `
                  <a class="shop-good" href="${esc(it.url || '#')}" target="_blank" rel="noreferrer" title="${esc(it.title || '')}">
                    ${it.image ? `<img src="${esc(it.image)}" loading="lazy" alt="" />` : ''}
                    <span class="shop-good-t">${esc(it.title || '(无标题)')}</span>
                    ${p ? `<span class="shop-good-p">${esc(fmtPrice(p))}</span>` : ''}
                  </a>`;
              }).join('')}
            </div>` : ''}
          <div class="shop-ops">
            ${s.shopUrl ? `<a class="sp-btn sp-btn--secondary sp-btn--sm" href="${esc(s.shopUrl)}" target="_blank" rel="noreferrer">打开店铺 ↗</a>` : ''}
            <button class="sp-btn sp-btn--ghost sp-btn--sm" data-del-shop="${esc(s.key)}">取消收藏</button>
          </div>
        </div>`;
      }).join('')}
    </div>`;
}

function renderHistory() {
  const q = state.q.trim().toLowerCase();
  const list = q
    ? state.history.filter((x) => `${x.title} ${x.shopName} ${x.itemId} ${x.platform}`.toLowerCase().includes(q))
    : state.history;

  const box = $('#hist-box');
  if (!list.length) {
    box.innerHTML = `<div class="empty"><b>暂无商品浏览监控记录</b><br>打开任意支持平台的商品详情页时，ShopPrism 会自动记录价格/销量/评价快照；再次回访时自动对比数据变化。</div>`;
    return;
  }

  box.innerHTML = `
    <div class="card">
      <table class="tb">
        <thead>
          <tr>
            <th>商品信息</th>
            <th style="width:90px">平台</th>
            <th style="width:90px">最新价格</th>
            <th style="width:90px">最新销量</th>
            <th style="width:90px">快照次数</th>
            <th>最近一次数据变化</th>
            <th style="width:110px">最近访问</th>
          </tr>
        </thead>
        <tbody>
          ${list.map((h) => {
            const snaps = Array.isArray(h.snapshots) ? h.snapshots : [];
            const latest = snaps[snaps.length - 1] || {};
            const diff = h.lastDiff;
            return `
            <tr>
              <td>
                <div class="good">
                  ${h.image ? `<img src="${esc(h.image)}" referrerpolicy="no-referrer" alt="" />` : ''}
                  <div>
                    <a href="${esc(h.url)}" target="_blank" rel="noreferrer">${esc(h.title || '(无标题)')}</a>
                    <div class="sub-id">${esc(h.shopName || '')} ${h.itemId ? `· ID ${esc(h.itemId)}` : ''}</div>
                  </div>
                </div>
              </td>
              <td><span class="plat-tag">${esc(h.platform || '—')}</span></td>
              <td class="price">${latest.price ? `¥${esc(String(latest.price).replace(/^[¥￥]/, ''))}` : '—'}</td>
              <td>${esc(latest.sales || '—')}</td>
              <td>${snaps.length} 次</td>
              <td>
                ${diff && diff.summary && diff.summary.length
                  ? `<div class="diff-tags">${diff.summary.map((s) => `<span class="diff-tag ${/\+/.test(s) ? 'up' : /-/.test(s) ? 'down' : ''}">${esc(s)}</span>`).join('')}</div>`
                  : '<span style="color:#94a3b8;font-size:12px">暂无波动</span>'}
              </td>
              <td style="color:#64748b;font-size:12px">${fmtTime(h.lastVisit)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>`;
}

function render() {
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === state.tab));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === state.tab));
  $('#btn-clear-hist').hidden = state.tab !== 'history' || !state.history.length;
  if (state.tab === 'items') renderItems();
  else if (state.tab === 'shops') renderShops();
  else renderHistory();
}

/* ---------------- 事件 ---------------- */
document.querySelectorAll('.tab').forEach((b) => {
  b.addEventListener('click', () => {
    state.tab = b.dataset.tab;
    render();
  });
});

$('#q').addEventListener('input', (e) => {
  state.q = e.target.value || '';
  render();
});

$('#btn-refresh').addEventListener('click', async () => {
  await loadAll();
  toast('已刷新最新数据');
});

$('#btn-clear-hist').addEventListener('click', async () => {
  await clearHistory();
  await loadAll();
  toast('已清空浏览历史');
});

$('#btn-export').addEventListener('click', async () => {
  const sheets = [];
  if (state.items.length) {
    sheets.push({
      name: '商品选品库',
      headers: ['平台', '商品ID', '商品标题', '价格', '销量', '评价数', '好评率', 'SKU数', '店铺', '备注', '链接'],
      rows: state.items.map((x) => [x.platform, x.itemId, x.title, x.price, x.sales, x.rateCount, x.favRate, x.skuCount, x.shopName, x.note, x.url])
    });
  }
  if (state.shops.length) {
    sheets.push({
      name: '收藏店铺',
      headers: ['平台', '店铺名称', '评分', '关联商品数', '备注', '店铺链接'],
      rows: state.shops.map((s) => [s.platform, s.shopName, s.overallScore, goodsOfShop(s).all.length, s.note, s.shopUrl])
    });
  }
  if (state.history.length) {
    sheets.push({
      name: '浏览监控历史',
      headers: ['平台', '商品ID', '商品标题', '最新价格', '最新销量', '快照次数', '最近变化', '链接'],
      rows: state.history.map((h) => {
        const last = (h.snapshots && h.snapshots[h.snapshots.length - 1]) || {};
        return [h.platform, h.itemId, h.title, last.price || '', last.sales || '', (h.snapshots || []).length, (h.lastDiff && h.lastDiff.summary || []).join(' / '), h.url];
      })
    });
  }
  if (!sheets.length) return toast('选品池暂无可导出数据');
  await downloadMultiSheetXlsx(sheets, `ShopPrism_选品池汇总_${new Date().toISOString().slice(0, 10)}.xlsx`);
  toast(`已导出 ${sheets.length} 个工作表（XLSX）`);
});

document.addEventListener('click', async (e) => {
  const delItem = e.target.closest('[data-del-item]');
  if (delItem) {
    const key = delItem.getAttribute('data-del-item');
    state.compare.delete(key);
    await removePoolItem(key);
    await loadAll();
    toast('已从选品池移除');
    return;
  }
  const delShop = e.target.closest('[data-del-shop]');
  if (delShop) {
    await removeWatchShop(delShop.getAttribute('data-del-shop'));
    await loadAll();
    toast('已取消收藏店铺');
  }
});

document.addEventListener('change', async (e) => {
  const cmp = e.target.closest('[data-cmp]');
  if (cmp) {
    const k = cmp.getAttribute('data-cmp');
    if (cmp.checked) {
      if (state.compare.size >= 6) {
        cmp.checked = false;
        return toast('同屏最多对比 6 款商品');
      }
      state.compare.add(k);
    } else {
      state.compare.delete(k);
    }
    renderCompare();
    return;
  }
  const noteEl = e.target.closest('[data-note]');
  if (noteEl) {
    await updatePoolItemMeta(noteEl.getAttribute('data-note'), { note: noteEl.value.trim() });
    toast('备注已保存');
  }
});

loadAll();
