/**
 * rates.js —— 商品评价全屏页（弹窗里的那个工作台）
 *
 * 数据来源：把请求转回当前商品标签页的 content script，由它调各平台接口
 *（淘宝 mtop / 京东 club.jd.com / 1688 mtop / 拼多多 H5 proxy）。
 *
 * 这个文件比较长（2000+ 行），内部按注释分成五块，搜下面的关键词能跳过去：
 *
 *   1. 分页采集   —— pullPage / collectAll / loadNext，含各平台的分页换算与收尾判断
 *   2. 图表       —— 手写 SVG（环形图、趋势线、条形图），刻意不引 echarts
 *   3. 评价分析   —— 好评率、SKU 差评率、问题关键词；无星级平台显示「—」而不是 0%
 *   4. SKU 分析   —— 按规格维度聚合
 *   5. 词频分析   —— 分词 + Canvas 词云（renderWordCloud 在 wordcloud.js）
 *
 * 样式在 rates.css，覆盖层在 rates-polish.css（后者优先级更高，改样式先看它）。
 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
import { renderWordCloud } from './wordcloud.js';
import { downloadMultiSheetXlsx } from '../source/core/xlsx.js';

let wcCloud = null;

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => {
  const s = String(v == null ? '' : v).replace(/,/g, '');
  const m = s.match(/([\d.]+)\s*(万|w|W)?/);
  if (!m) return 0;
  return Math.round(parseFloat(m[1]) * (m[2] ? 10000 : 1)) || 0;
};
const https = (u) => {
  const s = String(u || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (/^https?:/.test(s)) return s;
  return 'https://' + s.replace(/^\/+/, '');
};

/* ---------------- toast ---------------- */
function toast(msg, type = '') {
  const wrap = $('#toast-wrap');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, 2200);
}

/* ---------------- 与 content script 通信 ---------------- */
const params = new URLSearchParams(location.search);
let TAB_ID = Number(params.get('tabId')) || 0;

function pingTab(tabId, timeout = 1600) {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) { done = true; resolve(false); }
    }, timeout);
    try {
      chrome.tabs.sendMessage(tabId, { action: 'DTS_PING' }, (res) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(!chrome.runtime.lastError && !!res && res.ok === true);
      });
    } catch (e) {
      done = true;
      clearTimeout(timer);
      resolve(false);
    }
  });
}

/** 找到那个真正注入了适配器的商品详情页标签 */
async function resolveTab() {
  if (TAB_ID && (await pingTab(TAB_ID))) return TAB_ID;
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({});
  } catch (e) {
    return 0;
  }
  const cands = tabs.filter(
    (t) =>
      t.id &&
      /^https?:/.test(t.url || '') &&
      (/tmall\.com|taobao\.com|jd\.com|1688\.com|jinritemai\.com|pinduoduo\.com|yangkeduo\.com|xiaohongshu\.com/.test(t.url) ||
        /* 本地 fixture（?dts_test=）也当商品页，方便离线联调 */
        /[?&]dts_test=/.test(t.url))
  );
  /* 优先选带商品 id 的详情页 */
  cands.sort((a, b) => {
    const score = (u) => (/[?&](id|itemId)=\d+/.test(u) || /\/\d+\.html/.test(u) || /offer\/\d+/.test(u) ? 1 : 0);
    return score(b.url) - score(a.url);
  });
  for (const t of cands.slice(0, 12)) {
    if (await pingTab(t.id)) return t.id;
  }
  return 0;
}

function send(action, payload, timeout = 40000) {
  return new Promise((resolve, reject) => {
    if (!TAB_ID) return reject(new Error('缺少 tabId'));
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error('采集超时'));
    }, timeout);
    try {
      chrome.tabs.sendMessage(TAB_ID, { action, payload }, (res) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const err = chrome.runtime.lastError;
        if (err) return reject(new Error(err.message || '无法连接商品页，请刷新商品页再试'));
        if (!res) return reject(new Error('商品页无响应，请刷新商品页再试'));
        if (res.ok === false) return reject(new Error(res.error || '采集失败'));
        resolve(res);
      });
    } catch (e) {
      done = true;
      clearTimeout(timer);
      reject(e);
    }
  });
}

/* ---------------- 状态 ---------------- */
const state = {
  item: null,
  list: [],
  stat: null,
  page: 1,
  pageSize: 50,
  actualPageSize: 50,
  sort: 'default',
  dateKey: '',
  skuKey: '',
  filterDefault: false,
  q: '',
  checked: new Set(),
  loading: false,
  kwMode: 'bad',
  wfMode: 'all',
  dimOn: {},
  skuGate: 10,
  /* 分页采集 */
  pageNo: 1, // 下一次要拉的页码
  totalPage: 1,
  auto: false,
  finished: false,
  /* 下载筛选：按 SKU / 评价类型 / 评价时间 */
  dlf: loadDlf()
};

/* ---------------- 采集 ---------------- */
async function loadItem() {
  const r = await send('DTS_ITEM', null, 20000);
  state.item = r.item;
  document.title = `商品评价 · ${state.item.title || state.item.itemId || ''}`;
  const brand = $('.brand-name');
  /* 优先商品名：弹窗是在给「这件商品」看评价，店铺名做标题会让人以为是店铺评价 */
  if (brand) brand.textContent = `商品评价 · ${state.item.title || state.item.shopName || ''}`.slice(0, 40);
}

/* ==========================================================================
   分页采集：默认只拉第 1 页，其余交给「加载下一页 / 自动加载」
   ========================================================================== */
const SPEED_GAP = { slow: 700, normal: 200, fast: 60 };

/* 拉一页并合并进 state.list；返回本页新增条数 */
async function pullPage(pageNo) {
  setProgress(true, `正在采集第 ${pageNo} 页${state.totalPage > 1 ? ` / 共 ${state.totalPage} 页` : ''}…`);
  const r = await send('DTS_RATES', { itemId: state.item && state.item.itemId, pageNo, pageSize: state.pageSize }, 30000);
  state.stat = r.stat || state.stat;
  const total = num((r.stat && (r.stat.total || r.stat.allCount)) || 0);
  if (total) $('#total').textContent = total;
  const tp = Number((r.stat && r.stat.totalPage) || 0);
  if (tp) state.totalPage = tp;
  /* 平台实际每页条数：淘宝按请求的 50 条返回，京东单页最多 30 条 → 用首页真实条数换算 */
  if (pageNo === 1 && (r.list || []).length) state.actualPageSize = (r.list || []).length;

  const seen = new Set(state.list.map((x) => x.id || `${x.nick}-${x.time}-${(x.content || '').slice(0, 12)}`));
  let added = 0;
  (r.list || []).forEach((it) => {
    const k = it.id || `${it.nick}-${it.time}-${(it.content || '').slice(0, 12)}`;
    if (seen.has(k)) return;
    seen.add(k);
    state.list.push(it);
    added += 1;
  });
  $('#loaded').textContent = state.list.length;
  /* 接口给的 total 有时是模糊值（如「100+」），出现少于已加载条数时以已加载为准。
     注意：这里只影响「分母怎么显示」，不能反过来当成「总量已到顶」的判断依据——
     1688 / 拼多多这类接口不返回总数，若拿已加载数当总数，首屏 50 条就会被误判成
     「已全部加载」，翻页按钮直接变成空操作。 */
  const shownTotal = Math.max(num($('#total').textContent) || 0, total || 0, state.list.length);
  $('#total').textContent = shownTotal;
  /* 给主循环用：只有接口真的报了总数，才允许用它判断是否到底 */
  state.apiTotal = total;
  if (!$('#total').textContent || $('#total').textContent === '0') $('#total').textContent = total || state.list.length;
  if (r.stat && r.stat.hasNext === false) state.totalPage = Math.max(state.totalPage, pageNo);
  return { added, got: (r.list || []).length };
}

/* 底部控件状态同步 */
function syncLoadUI() {
  const pgOf = $('#pg-of');
  if (pgOf) {
    const localPages = Math.max(1, Math.ceil(state.list.length / (state.pageSize || 50)));
    pgOf.textContent = Math.max(localPages, state.totalPage || 1);
  }
  const busy = $('#pg-busy');
  if (busy) {
    const isMore = !state.finished && !state.loading;
    busy.textContent = state.finished
      ? '已全部加载'
      : (state.loading ? '正在加载评价…' : '继续加载（+10 页）');
    busy.classList.toggle('done', !!state.finished);
    busy.classList.toggle('is-loading', !!state.loading);
    busy.classList.toggle('can-more', isMore);
    busy.disabled = !isMore;
    busy.title = isMore ? '点击继续向后拉取 10 页评价（防限流分批加载）' : '';
  }
}

/* 分批继续加载 N 页（点击底部「继续加载（+10 页）」） */
async function loadMoreBatch(pages = 10) {
  if (state.loading || state.finished) return;
  state.loading = true;
  state.auto = false;
  const before = state.list.length;
  setProgress(true, `继续采集第 ${state.pageNo} 页起（共 ${pages} 页）…`);
  syncLoadUI();
  try {
    const startP = state.pageNo || 1;
    for (let i = 0; i < pages; i++) {
      const p = startP + i;
      let res;
      try {
        res = await pullPage(p);
      } catch (e) {
        toast(`第 ${p} 页采集失败，已保留 ${state.list.length} 条`, 'error');
        break;
      }
      if (state.list.length) renderAll();
      if (!res.got || (state.stat && state.stat.hasNext === false)) {
        state.finished = true;
        break;
      }
      state.pageNo = p + 1;
      if (state.apiTotal && state.list.length >= state.apiTotal) {
        state.finished = true;
        break;
      }
      if (i + 1 < pages) await new Promise((r) => setTimeout(r, SPEED_GAP.normal));
    }
    const diff = state.list.length - before;
    toast(state.finished ? `已全部加载，共 ${state.list.length} 条评价` : `本次新增 ${diff} 条，累计 ${state.list.length} 条评价`, 'success');
  } catch (e) {
    toast(`采集中断：${e.message}`, 'error');
  } finally {
    state.loading = false;
    setProgress(false);
    buildFilters();
    renderAll();
    syncLoadUI();
  }
}

/* 加载下一页 */
async function loadNext() {
  if (state.loading) return;
  if (state.finished) {
    toast('已经是最后一页了', 'info');
    return;
  }
  state.loading = true;
  state.auto = false;
  syncLoadUI();
  try {
    const res = await pullPage(state.pageNo || 1);
    if (!res.got || (state.stat && state.stat.hasNext === false)) state.finished = true;
    else if (state.pageNo >= (state.totalPage || 1)) state.finished = true;
    state.pageNo = (state.pageNo || 1) + 1;
    if (state.list.length) renderAll();
  } catch (e) {
    toast(`采集中断：${e.message}`, 'error');
  } finally {
    state.loading = false;
    setProgress(false);
    buildFilters();
    renderAll();
    syncLoadUI();
  }
}

/* 自动加载：从 from 页连续拉到 to 页 */

/* 重新采集：清空后连续拉到最后一页（点右上「重新采集」用） */
async function collectAll() {
  if (state.loading) return;
  state.loading = true;
  state.list = [];
  state.checked.clear();
  state.pageNo = 1;
  state.totalPage = 1;
  state.finished = false;
  setProgress(true, '正在连接商品页，读取评价…');
  renderAll();
  syncLoadUI();
  try {
    /* 首屏只拉 11 页（约 550 条）就收手：
       - 500 条对好评率 / 词频 / SKU 分布已经足够有统计意义
       - 1688 每页要打 3 次 mtop，拉 20 页以上很容易被限流挂住
       想要更多可以点底部「›」继续加载（loadNext 每次一页）。 */
    for (let p = 1; p <= 11; p++) {
      let res;
      try {
        res = await pullPage(p);
      } catch (e) {
        /* 单页失败不要把已采集的全丢掉 */
        toast(`第 ${p} 页采集失败，已保留 ${state.list.length} 条`, 'error');
        break;
      }
      if (state.list.length) renderAll();
      if (!res.got || (state.stat && state.stat.hasNext === false)) {
        state.finished = true;
        break;
      }
      state.pageNo = p + 1;
      /* 只有接口报了总数才据此收尾；没报就靠「本页返回空」终止 */
      if (state.apiTotal && state.list.length >= state.apiTotal) {
        state.finished = true;
        break;
      }
      await new Promise((r) => setTimeout(r, SPEED_GAP.normal));
    }
    toast(`已采集 ${state.list.length} 条评价`, 'success');
  } catch (e) {
    toast(`采集中断：${e.message}`, 'error');
  } finally {
    state.loading = false;
    setProgress(false);
    buildFilters();
    renderAll();
    syncLoadUI();
  }
}

/* ---------------- 过滤 / 排序 ---------------- */
function dateKeyOf(t) {
  const s = String(t || '');
  const m = s.match(/(\d{4})[-/年](\d{1,2})(?:[-/月](\d{1,2}))?/);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}${m[3] ? '-' + String(m[3]).padStart(2, '0') : ''}`;
  const m2 = s.match(/(\d{1,2})月(\d{1,2})日/);
  if (m2) return `${new Date().getFullYear()}-${String(m2[1]).padStart(2, '0')}-${String(m2[2]).padStart(2, '0')}`;
  return '未知';
}

function visibleList() {
  let arr = state.list.slice();
  if (state.filterDefault) arr = arr.filter((x) => (x.content || '').trim().length > 4);
  if (state.dateKey) arr = arr.filter((x) => dateKeyOf(x.time).startsWith(state.dateKey));
  if (state.skuKey) arr = arr.filter((x) => String(x.sku || '').includes(state.skuKey));
  if (state.q) {
    const q = state.q.toLowerCase();
    arr = arr.filter((x) =>
      [x.nick, x.content, x.sku, x.reply].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }
  if (state.sort === 'date') {
    arr.sort((a, b) => String(b.time || '').localeCompare(String(a.time || '')));
  }
  return arr;
}

function buildFilters() {
  const dates = new Map();
  const skus = new Map();
  state.list.forEach((x) => {
    const d = dateKeyOf(x.time);
    if (d !== '未知') dates.set(d.slice(0, 7), (dates.get(d.slice(0, 7)) || 0) + 1);
    if (x.sku) skus.set(x.sku, (skus.get(x.sku) || 0) + 1);
  });
  const dSel = $('#flt-date');
  dSel.innerHTML =
    '<option value="">请选择</option>' +
    [...dates.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([k, n]) => `<option value="${esc(k)}">${esc(k)}（${n}）</option>`)
      .join('');
  const sSel = $('#flt-sku');
  sSel.innerHTML =
    '<option value="">SKU筛选</option>' +
    [...skus.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 200)
      .map(([k, n]) => `<option value="${esc(k)}">${esc(k.slice(0, 34))}（${n}）</option>`)
      .join('');
}

/* ---------------- 表格 ---------------- */
function typeTag(t) {
  if (t === 'good') return '<span class="tag-good">好评</span>';
  if (t === 'mid') return '<span class="tag-mid">中评</span>';
  if (t === 'bad') return '<span class="tag-bad">差评</span>';
  return '<span class="tag-none" title="平台未提供这条评价的类型">未标注</span>';
}

function picsCell(pics, video, videoCover) {
  const list = (pics || []).filter(Boolean);
  const items = [];
  if (video) {
    const cover = videoCover || '';
    items.push(
      `<div class="pv" data-video="${esc(video)}" data-full="${esc(cover)}">${
        cover
          ? `<img src="${esc(cover)}" referrerpolicy="no-referrer-when-downgrade" />`
          : '<span class="pv-empty"></span>'
      }<i class="pv-play"></i></div>`
    );
  }
  list.forEach((u) =>
    items.push(`<img src="${esc(u)}" data-full="${esc(u)}" referrerpolicy="no-referrer-when-downgrade" />`)
  );
  if (!items.length) return '<span class="pic-none">—</span>';
  /* 一行最多 3 格；超过就把前 2 个摆出来、剩下塞进 +N（不换行，行高统一） */
  const MAX = 3;
  const shown = items.length > MAX ? items.slice(0, MAX - 1) : items;
  const rest = items.length - shown.length;
  const more = rest > 0 ? `<span class="more" data-more="${rest}">+${rest}</span>` : '';
  return `<div class="pics">${shown.join('')}${more}</div>`;
}

/* --------- 晒图/视频 悬浮大图预览（鼠标放上去立刻看原图） --------- */
let pvFloat = null;
let pvTimer = 0;
let pvLast = { x: 0, y: 0 };

function ensurePvFloat() {
  if (pvFloat && document.body.contains(pvFloat)) return pvFloat;
  pvFloat = document.createElement('div');
  pvFloat.className = 'pv-float';
  pvFloat.innerHTML =
    '<img alt="" referrerpolicy="no-referrer-when-downgrade" />' +
    '<video muted playsinline controls preload="auto" loop></video>' +
    '<span class="pv-badge"></span>' +
    '<span class="pv-float-note"></span>';
  document.body.appendChild(pvFloat);
  return pvFloat;
}

/* ---------------- 视频：悬停自动播放（blob 化绕防盗链） ---------------- */
const vcache = new Map(); /* url -> { blobUrl, size } */
const VCACHE_MAX = 2;
let vLoadSeq = 0;
let refReferer = '';

function bgFetch(data, timeout = 60000) {
  return new Promise((res) => {
    try {
      chrome.runtime.sendMessage({ action: 'FetchRequest', data }, (r) => res(r || {}));
    } catch (e) {
      res({});
    }
  });
}

async function refererOfProduct() {
  if (refReferer) return refReferer;
  refReferer = await new Promise((res) => {
    try {
      chrome.tabs.get(TAB_ID, (t) => {
        try {
          res(t && t.url ? new URL(t.url).origin + '/' : '');
        } catch (e) {
          res('');
        }
      });
    } catch (e) {
      res('');
    }
  });
  return refReferer;
}

function dropVideoCache(url) {
  const it = vcache.get(url);
  if (it) {
    try {
      URL.revokeObjectURL(it.blobUrl);
    } catch (e) {}
    vcache.delete(url);
  }
}

async function getVideoBlobUrl(url) {
  const hit = vcache.get(url);
  if (hit) return hit.blobUrl;
  const referer = await refererOfProduct();
  const r = await bgFetch({ url, options: { method: 'GET' }, responseType: 'base64', referer, timeout: 60000 });
  if (!r || !r.base64) throw new Error((r && r.error) || '视频下载失败');
  const bin = atob(r.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: r.contentType || 'video/mp4' }));
  while (vcache.size >= VCACHE_MAX) dropVideoCache(vcache.keys().next().value);
  vcache.set(url, { blobUrl, size: bytes.length });
  return blobUrl;
}

/** 悬停视频格：立刻显示封面 + 转圈，同时在后台取字节，到位后静音自动播放 */
/** 把浮层放到格子正下方（下方空间不足则放上方），水平居中对齐 */
let floatAnchor = null;
function placeFloatUnder() {
  const f = pvFloat;
  const el = floatAnchor;
  if (!f || !el || !document.body.contains(el)) return;
  const r = el.getBoundingClientRect();
  const fr = f.getBoundingClientRect();
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  const w = fr.width || 320;
  const h = fr.height || 180;
  let left = r.left + r.width / 2 - w / 2;
  left = Math.max(8, Math.min(left, vw - w - 8));
  let top = r.bottom + 10;
  if (top + h > vh - 8) top = r.top - h - 10;
  if (top < 8) top = 8;
  f.style.left = Math.round(left) + 'px';
  f.style.top = Math.round(top) + 'px';
}

function showVideoFloat(el, x, y) {
  const cover = el.getAttribute('data-full') || '';
  const url = el.getAttribute('data-video') || '';
  if (!url) return;
  clearTimeout(floatHideTimer);
  const f = ensurePvFloat();
  const img = f.querySelector('img');
  const video = f.querySelector('video');
  const badge = f.querySelector('.pv-badge');
  const note = f.querySelector('.pv-float-note');
  const seq = ++vLoadSeq;
  floatAnchor = el;
  if (f.__curVideo === url) {
    /* 同一个视频：直接续播（鼠标从格子移到播放器上时不重来） */
    f.classList.add('on', 'is-video');
    return;
  }
  f.__curVideo = url;
  f.classList.add('on', 'is-video');
  startFloatWatch();
  video.classList.remove('on');
  video.pause();
  if (cover && img.getAttribute('src') !== cover) img.setAttribute('src', cover);
  img.classList.remove('hide');
  badge.textContent = '加载中…';
  note.textContent = '';
  placePvFloat(x, y);
  placeFloatUnder();
  getVideoBlobUrl(url)
    .then((blobUrl) => {
      if (seq !== vLoadSeq) return;
      if (video.getAttribute('src') !== blobUrl) video.setAttribute('src', blobUrl);
      video.classList.add('on');
      img.classList.add('hide');
      badge.textContent = '';
      /* 固定白框尺寸，不再随视频比例变化（避免加载时抖动） */
      f.style.width = '';
      f.style.height = '';
      placeFloatUnder();
      const p = video.play();
      if (p && p.catch) p.catch(() => {});
    })
    .catch((e) => {
      if (seq !== vLoadSeq) return;
      badge.textContent = '预览不可用';
      note.textContent = '点击可播放（' + (e.message || '加载失败') + '）';
    });
}

function hideVideoFloat() {
  vLoadSeq++;
  floatAnchor = null;
  if (!pvFloat) return;
  const video = pvFloat.querySelector('video');
  if (video) {
    try {
      video.pause();
    } catch (e) {}
    video.classList.remove('on');
    video.removeAttribute('src');
    try {
      video.load();
    } catch (e) {}
  }
  pvFloat.__curVideo = '';
  pvFloat.classList.remove('is-video', 'on');
}

function placePvFloat(x, y) {
  if (!pvFloat) return;
  const r = pvFloat.getBoundingClientRect();
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  let left = x + 18;
  if (left + r.width > vw - 8) left = Math.max(8, x - r.width - 18);
  let top = y - r.height / 2;
  if (top + r.height > vh - 8) top = Math.max(8, vh - r.height - 8);
  if (top < 8) top = 8;
  pvFloat.style.left = Math.round(left) + 'px';
  pvFloat.style.top = Math.round(top) + 'px';
}

function showPvFloat(el, x, y) {
  const isVideo = el.tagName === 'VIDEO' || el.classList.contains('pv');
  if (isVideo && el.getAttribute && el.getAttribute('data-video')) return showVideoFloat(el, x, y);
  const url = isVideo
    ? el.getAttribute('poster') || el.getAttribute('data-full')
    : el.getAttribute('data-full') || el.currentSrc || el.src;
  if (!url) return;
  const f = ensurePvFloat();
  const img = f.querySelector('img');
  img.classList.remove('hide');
  f.querySelector('video').classList.remove('on');
  if (img.getAttribute('src') !== url) img.setAttribute('src', url);
  f.querySelector('.pv-badge').textContent = '';
  f.querySelector('.pv-float-note').textContent = isVideo ? '视频封面 · 点击播放' : '点击查看大图';
  f.classList.add('on');
  startFloatWatch();
  placePvFloat(x, y);
}

/** 兜底监管：浮层显示期间每 300ms 校验鼠标是否真的在格子或浮层内，否则收起 */
let floatWatch = 0;
function startFloatWatch() {
  if (floatWatch) return;
  floatWatch = setInterval(() => {
    if (!pvFloat || !pvFloat.classList.contains('on')) return;
    let u = null;
    try {
      u = pvLast && document.elementFromPoint(pvLast.x, pvLast.y);
    } catch (e) {}
    if (!u) {
      hidePvFloat();
      return;
    }
    if (u.closest && u.closest('.pics .pv, .pics img, .pics video')) return;
    if (pvFloat.contains(u)) return;
    hidePvFloat();
  }, 300);
}

function hidePvFloat() {
  hideVideoFloat();
  if (pvFloat) pvFloat.classList.remove('on');
}

/** 防抖隐藏：滚动/失焦等场景用，鼠标其实还在格子上时保持显示 */
let floatHideTimer = 0;
function hidePvFloatSoon() {
  clearTimeout(floatHideTimer);
  floatHideTimer = setTimeout(() => {
    try {
      const under = pvLast && document.elementFromPoint(pvLast.x, pvLast.y);
      if (under && under.closest && under.closest('.pics .pv, .pics img, .pics video')) return;
      if (pvFloat && pvFloat.contains(under)) return;
    } catch (e) {}
    hidePvFloat();
  }, 260);
}

function bindPicHover() {
  const pick = (e) => {
    const t = e.target;
    if (!t || !t.closest) return null;
    const pv = t.closest('.pics .pv');
    if (pv) return pv;
    return t.closest('.pics img, .pics video');
  };
  document.addEventListener(
    'mouseover',
    (e) => {
      const el = pick(e);
      if (!el) {
        if (pvFloat && pvFloat.classList.contains('on')) hidePvFloatSoon();
        return;
      }
      clearTimeout(floatHideTimer);
      pvLast = { x: e.clientX, y: e.clientY };
      clearTimeout(pvTimer);
      pvTimer = setTimeout(() => showPvFloat(el, pvLast.x, pvLast.y), 110);
    },
    true
  );
  document.addEventListener(
    'mouseout',
    (e) => {
      if (!pick(e)) return;
      clearTimeout(pvTimer);
      hidePvFloatSoon();
    },
    true
  );
  document.addEventListener(
    'mousemove',
    (e) => {
      pvLast = { x: e.clientX, y: e.clientY };
      if (!pvFloat || !pvFloat.classList.contains('on')) return;
      if (pvFloat.contains(e.target)) return;
      if (pvFloat.classList.contains('is-video')) {
        /* 视频播放器固定在格子下方，不跟随鼠标 */
        placeFloatUnder();
        return;
      }
      placePvFloat(e.clientX, e.clientY);
    },
    true
  );
  /* 滚动时收起（防抖，鼠标仍在格子上就保持） */
  window.addEventListener('scroll', hidePvFloatSoon, true);
  window.addEventListener('blur', hidePvFloat);
  window.addEventListener('resize', hidePvFloatSoon);
  /* 鼠标真正离开整个页面时收起（不要监听 mouseout：视频控件在 shadow DOM 里会产生 relatedTarget=null 的假离开事件） */
  document.addEventListener('mouseleave', (e) => {
    if (!e.relatedTarget) hidePvFloat();
  });
}

/* ---------------- 视频播放遮罩 ---------------- */
let MY_TAB = 0;
try {
  chrome.tabs.getCurrent((t) => {
    MY_TAB = t && t.id ? t.id : 0;
  });
} catch (e) {}

function backToRates() {
  if (MY_TAB) {
    try {
      chrome.tabs.update(MY_TAB, { active: true });
    } catch (e) {}
  }
}

function backToProduct() {
  if (!TAB_ID) return;
  try {
    chrome.tabs.update(TAB_ID, { active: true });
  } catch (e) {}
}

try {
  chrome.runtime.onMessage.addListener((m) => {
    if (m && m.action === 'DTS_PLAY_DONE') backToRates();
  });
} catch (e) {}

function openVideo(url) {
  if (!url) return;
  /* 评价视频走 alicdn 防盗链：在商品页内播放才放行；扩展页直接放会卡在 readyState 0 */
  if (TAB_ID) {
    try {
      chrome.tabs.sendMessage(TAB_ID, { action: 'DTS_PLAY_VIDEO', url }, () => {
        void chrome.runtime.lastError;
        backToProduct();
      });
      return;
    } catch (e) {
      /* 落到本地兜底 */
    }
  }
  let mask = document.getElementById('dts-video-mask');
  if (!mask) {
    mask = document.createElement('div');
    mask.id = 'dts-video-mask';
    mask.innerHTML = '<div class="dv-box"><video controls autoplay playsinline preload="auto"></video><span class="dv-close">✕</span></div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', (e) => {
      if (e.target === mask || e.target.classList.contains('dv-close')) closeVideo();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      closeVideo();
      txtPinned = false;
      hideTxtFloat(true);
    });
  }
  mask.querySelector('video').src = url;
  mask.classList.add('on');
}

function closeVideo() {
  const mask = document.getElementById('dts-video-mask');
  if (!mask) return;
  const v = mask.querySelector('video');
  v.pause();
  v.removeAttribute('src');
  mask.classList.remove('on');
}

/* ---------------- 正文单行省略 + 悬浮全文 ---------------- */
let txtFloat = null;
let txtTimer = 0;
let txtPinned = false;

function markOverflow(root) {
  (root || document).querySelectorAll('.cell-txt').forEach((el) => {
    el.classList.toggle('over', el.scrollWidth > el.clientWidth + 1);
  });
}

function hideTxtFloat(force) {
  clearTimeout(txtTimer);
  if (txtPinned && !force) return;
  if (txtFloat) txtFloat.classList.remove('on');
}

function showTxtFloat(el) {
  if (!el) return;
  const url = el.getAttribute('data-full') || el.textContent || '';
  if (!url.trim()) return;
  if (!txtFloat || !document.body.contains(txtFloat)) {
    txtFloat = document.createElement('div');
    txtFloat.className = 'txt-float';
    document.body.appendChild(txtFloat);
  }
  txtFloat.textContent = url;
  txtFloat.classList.add('on');
  const r = el.getBoundingClientRect();
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  const fw = txtFloat.offsetWidth;
  const fh = txtFloat.offsetHeight;
  let left = r.left;
  if (left + fw > vw - 10) left = Math.max(10, vw - fw - 10);
  let top = r.bottom + 6;
  if (top + fh > vh - 10) top = Math.max(10, r.top - fh - 6);
  txtFloat.style.left = Math.round(left) + 'px';
  txtFloat.style.top = Math.round(top) + 'px';
}

function bindTextHover() {
  document.addEventListener(
    'mouseover',
    (e) => {
      const el = e.target && e.target.closest ? e.target.closest('.cell-txt') : null;
      if (!el) return;
      clearTimeout(txtTimer);
      const full = (el.getAttribute('data-full') || '').trim();
      if (!full) return;
      /* 只有被截断（放不下）时才弹全文提示 */
      const clipped = el.scrollWidth > el.clientWidth + 1;
      if (!clipped && !el.classList.contains('open')) return;
      txtTimer = setTimeout(() => showTxtFloat(el), 130);
    },
    true
  );
  document.addEventListener(
    'mouseout',
    (e) => {
      if (!e.target || !e.target.closest) return;
      if (!e.target.closest('.cell-txt')) return;
      hideTxtFloat();
    },
    true
  );
  window.addEventListener('scroll', hideTxtFloat, true);
  window.addEventListener('blur', hideTxtFloat);
}

/* ---------------- 骨架屏 ---------------- */
function skeletonRows(n = 8) {
  return Array.from({ length: n })
    .map(
      () => `<tr class="sk-row">
      <td class="c-ck"><span class="sk sk-box"></span></td>
      <td class="c-idx"><span class="sk sk-w-60"></span></td>
      <td class="c-nick"><span class="sk sk-w-70"></span></td>
      <td class="c-time"><span class="sk sk-w-80"></span></td>
      <td class="c-type"><span class="sk sk-w-40"></span></td>
      <td class="c-sku"><span class="sk sk-line"></span><span class="sk sk-line short"></span></td>
      <td class="c-body"><span class="sk sk-line"></span><span class="sk sk-line"></span><span class="sk sk-line short"></span></td>
      <td class="c-pic"><span class="sk sk-box"></span></td>
      <td class="c-num"><span class="sk sk-w-30"></span></td>
      <td class="c-reply"><span class="sk sk-line short"></span></td>
      <td class="c-time"><span class="sk sk-w-80"></span></td>
      <td class="c-pic"><span class="sk sk-box dim"></span></td>
      <td class="c-act"><span class="sk sk-w-40"></span></td>
    </tr>`
    )
    .join('');
}

/* SKU 明细表骨架（三列） */
function skeletonSkuRows(n = 6) {
  return Array.from({ length: n })
    .map(
      (_, i) => `<tr class="sk-row">
      <td class="c-sku"><span class="sk sk-w-${i % 2 ? 60 : 70}"></span></td>
      <td class="c-num"><span class="sk sk-w-30"></span></td>
      <td class="c-num"><span class="sk sk-w-40"></span></td>
    </tr>`
    )
    .join('');
}

const skBlock = (h, extra = '') => `<div class="sk-chart" style="height:${h}px">${extra}</div>`;
const skChips = (n = 8, w = [46, 64, 52, 74, 58, 70, 44, 66]) =>
  `<div class="sk-chips">${Array.from({ length: n })
    .map((_, i) => `<span class="sk" style="width:${w[i % w.length]}px"></span>`)
    .join('')}</div>`;
const skLines = (n = 5) =>
  `<div class="sk-lines">${Array.from({ length: n })
    .map((_, i) => `<span class="sk sk-line${i % 3 === 2 ? ' short' : ''}"></span>`)
    .join('')}</div>`;
/* 词云骨架：多行、字号错落 */
function skCloud(n = 22) {
  const items = Array.from({ length: n })
    .map((_, i) => {
      const w = 44 + ((i * 37) % 78);
      const h = 16 + ((i * 13) % 20);
      return `<span class="sk" style="width:${w}px;height:${h}px"></span>`;
    })
    .join('');
  return `<div class="sk-cloud">${items}</div>`;
}
/* 词频排行骨架：词 / 条 / 次数 三段 */
function skBars(n = 10) {
  return `<div class="sk-bars">${Array.from({ length: n })
    .map(
      (_, i) =>
        `<div class="sk-bar-row">
        <span class="sk" style="width:${56 + ((i * 7) % 28)}px;height:12px"></span>
        <span class="sk" style="width:${34 + ((i * 23) % 62)}%;height:10px"></span>
        <span class="sk" style="width:26px;height:12px"></span>
      </div>`
    )
    .join('')}</div>`;
}

const skeletonOn = () => state.loading && !state.list.length;

/* 采集进度：顶部进度条 + 文案 */
function setProgress(on, txt) {
  const bar = $('#prog');
  if (bar) bar.classList.toggle('on', !!on);
  document.body.classList.toggle('is-loading', !!on);
  const label = $('#prog-txt');
  if (label && txt) label.textContent = txt;
}

function renderTable() {
  const arr = visibleList();
  const totalPage = Math.max(1, Math.ceil(arr.length / state.pageSize));
  if (state.page > totalPage) state.page = totalPage;
  const start = (state.page - 1) * state.pageSize;
  const pageRows = arr.slice(start, start + state.pageSize);

  $('#row-count').textContent = arr.length;
  $('#pg-num').textContent = state.page;
  $('#pg-of').textContent = Math.max(totalPage, state.totalPage || 1);
  $('#pg-go').value = state.page;
  $('#loaded').textContent = state.list.length;
  /* 接口给的 total 有时是模糊值（如「100+」），已采到更多时以实际条数为准，避免出现 149/100 */
  const apiTotal = num((state.stat && (state.stat.total || state.stat.allCount)) || 0) || 0;
  $('#total').textContent = Math.max(apiTotal, state.list.length);

  const tb = $('#rows');
  if (skeletonOn()) {
    tb.innerHTML = skeletonRows(8);
    $('#tb-empty').classList.remove('on');
    return;
  }
  tb.innerHTML = pageRows
    .map((x, i) => {
      const idx = start + i + 1;
      const on = state.checked.has(x.id || String(idx)) ? 'on' : '';
      const ck = state.checked.has(x.id || String(idx)) ? 'checked' : '';
      return `<tr class="${on}" data-k="${esc(x.id || String(idx))}">
        <td class="c-ck"><input type="checkbox" class="ck" ${ck} /></td>
        <td class="c-idx">${idx}</td>
        <td class="c-nick">${esc(x.nick || '匿名买家')}</td>
        <td class="c-time">${esc(x.time || '')}</td>
        <td class="c-type">${typeTag(x.type)}</td>
        <td class="c-sku"><div class="cell-txt" data-full="${esc(x.sku || '')}">${esc(x.sku || '')}</div></td>
        <td class="c-body"><div class="cell-txt" data-full="${esc(x.content || '')}">${esc(x.content || '')}</div></td>
        <td class="c-pic">${picsCell(x.pics, x.video, x.videoCover)}</td>
        <td class="c-num">${num(x.useful) || 0}</td>
        <td class="c-reply">${esc(String(x.reply || '').slice(0, 40))}</td>
        <td class="c-time">${esc(x.replyTime || '')}</td>
        <td class="c-pic">${picsCell(x.replyPics || [], '', '')}</td>
        <td class="c-act"><button class="link" data-dl="${idx - 1}">下载</button></td>
      </tr>`;
    })
    .join('');

  $('#tb-empty').classList.toggle('on', !arr.length);
  markOverflow(tb);
  syncBulkCounts();

  const allCk = $('#ck-all');
  if (allCk) allCk.checked = pageRows.length > 0 && pageRows.every((x, i) => state.checked.has(x.id || String(start + i + 1)));
}

/* ---------------- 事件 ---------------- */
function bindEvents() {
  /* tab 切换 */
  $('#tabs').addEventListener('click', (e) => {
    const t = e.target.closest('.tab');
    if (!t) return;
    $$('.tab').forEach((x) => x.classList.toggle('on', x === t));
    $$('.pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === t.dataset.tab));
    if (t.dataset.tab === 'analysis') renderAnalysis();
    if (t.dataset.tab === 'sku') renderSkuPane();
    if (t.dataset.tab === 'words') renderWords();
  });

  /* 排序 */
  $$('[data-sort]').forEach((b) =>
    b.addEventListener('click', () => {
      $$('[data-sort]').forEach((x) => x.classList.toggle('on', x === b));
      state.sort = b.dataset.sort;
      state.page = 1;
      renderTable();
    })
  );

  /* 筛选 */
  $('#flt-date').addEventListener('change', (e) => {
    state.dateKey = e.target.value;
    state.page = 1;
    renderTable();
  });
  $('#flt-sku').addEventListener('change', (e) => {
    state.skuKey = e.target.value;
    state.page = 1;
    renderTable();
  });
  $('#flt-default').addEventListener('click', (e) => {
    e.currentTarget.classList.toggle('on');
    state.filterDefault = e.currentTarget.classList.contains('on');
    state.page = 1;
    renderTable();
  });
  $('#q').addEventListener('input', (e) => {
    state.q = e.target.value.trim();
    state.page = 1;
    renderTable();
  });

  /* 全选 */
  $('#ck-all').addEventListener('change', (e) => {
    const arr = visibleList();
    const start = (state.page - 1) * state.pageSize;
    const pageRows = arr.slice(start, start + state.pageSize);
    pageRows.forEach((x, i) => {
      const k = x.id || String(start + i + 1);
      if (e.target.checked) state.checked.add(k);
      else state.checked.delete(k);
    });
    renderTable();
    syncBulkCounts();
  });

  /* 表格内交互 */
  $('#rows').addEventListener('click', async (e) => {
    const ck = e.target.closest('.ck');
    if (ck) {
      const tr = ck.closest('tr');
      const k = tr.dataset.k;
      if (ck.checked) state.checked.add(k);
      else state.checked.delete(k);
      syncBulkCounts();
      tr.classList.toggle('on', ck.checked);
      return;
    }
    const txt = e.target.closest('.cell-txt');
    if (txt) {
      /* 点击钉住全文提示，再点一次收起（不改行高、不换行） */
      txtPinned = !txtPinned;
      if (txtPinned) showTxtFloat(txt);
      else hideTxtFloat(true);
      return;
    }
    const pv = e.target.closest('.pics .pv');
    if (pv) {
      openVideo(pv.dataset.video);
      return;
    }
    const img = e.target.closest('.pics img');
    if (img) {
      window.open(img.dataset.full, '_blank');
      return;
    }
    const vid = e.target.closest('.pics video');
    if (vid) {
      if (vid.paused) vid.play();
      else vid.pause();
      return;
    }
    const dl = e.target.closest('[data-dl]');
    if (dl) {
      const i = Number(dl.dataset.dl);
      const x = visibleList()[i];
      if (x) downloadOne(x);
    }
  });

  /* 分页（表格分页）：翻到已加载数据的最后一页时，自动再拉一页；点击「继续加载」一次补拉 10 页 */
  $('.pager').addEventListener('click', async (e) => {
    const moreBtn = e.target.closest('#pg-busy.can-more');
    if (moreBtn) {
      await loadMoreBatch(10);
      return;
    }
    const b = e.target.closest('.pg-btn');
    if (!b) return;
    const act = b.dataset.act;
    const totalPage = () => Math.max(1, Math.ceil(visibleList().length / state.pageSize));
    if (act === 'prev') {
      state.page = Math.max(1, state.page - 1);
      renderTable();
      return;
    }
    if (act === 'next') {
      if (state.page >= totalPage()) {
        /* 已经在最后一页：自动去接口取下一页（50 条）再翻过去 */
        if (state.finished || state.loading) return;
        b.classList.add('is-busy');
        try {
          await loadNext();
        } finally {
          b.classList.remove('is-busy');
        }
        if (totalPage() > state.page) state.page += 1;
        renderTable();
        return;
      }
      state.page = Math.min(totalPage(), state.page + 1);
      renderTable();
    }
  });
  /* 页范围输入被用户改过就不再自动覆盖 */
  $('#pg-go').addEventListener('change', async (e) => {
    const target = Math.max(1, Number(e.target.value) || 1);
    /* 跳到还没加载的页：自动把中间缺的页补上 */
    let guard = 0;
    while (target > Math.max(1, Math.ceil(visibleList().length / state.pageSize)) && !state.finished && !state.loading && guard++ < 60) {
      await loadNext();
    }
    const totalPage = Math.max(1, Math.ceil(visibleList().length / state.pageSize));
    state.page = Math.min(totalPage, target);
    renderTable();
  });

  /* 顶栏 / 工具按钮 */
  document.addEventListener('click', async (e) => {
    const bulkHit = e.target.closest('[data-bulk]');
    if (bulkHit) {
      if (bulkHit.dataset.bulk === 'xlsx') {
        closeBulkMenu();
        await exportRatesXlsx();
        return;
      }
      await runBulk(bulkHit.dataset.bulk);
      return;
    }
    if (!e.target.closest('.bulk-wrap')) closeBulkMenu();
    if (!e.target.closest('.dl-wrap')) closeDlset();
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'reload') {
      toast('正在重新采集…');
      await loadItem().catch(() => {});
      collectAll();
    }
    if (act === 'close') {
      /* 在商品页的大弹窗（iframe）里就通知父层收起，独立标签页则关自己 */
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ from: 'dts_rates', cmd: 'close' }, '*');
      } else {
        window.close();
      }
    }
    if (act === 'clear-cache') {
      state.list = [];
      state.checked.clear();
      renderAll();
      toast('已清空本地缓存');
    }
    if (act === 'batch-dl') {
      toggleBulkMenu();
    }
    if (act === 'dl-setting') toggleDlset();
    if (act === 'col-setting') toast('列设置：默认展示全部 13 列');
  });

  /* 关键词切换 */
  $$('[data-kw]').forEach((b) =>
    b.addEventListener('click', () => {
      $$('[data-kw]').forEach((x) => x.classList.toggle('on', x === b));
      state.kwMode = b.dataset.kw;
      renderAnalysis();
    })
  );
  const wcExport = $('#wc-export');
  if (wcExport) {
    wcExport.addEventListener('click', () => {
      if (!wcCloud || typeof wcCloud.toDataURL !== 'function') {
        toast('还没有词云可以导出', 'warning');
        return;
      }
      const a = document.createElement('a');
      a.href = wcCloud.toDataURL();
      a.download = '词云.png';
      a.click();
      toast('词云已导出', 'success');
    });
  }

  $$('[data-wf]').forEach((b) =>
    b.addEventListener('click', () => {
      $$('[data-wf]').forEach((x) => x.classList.toggle('on', x === b));
      state.wfMode = b.dataset.wf;
      renderWords();
    })
  );
  $('#sku-gate').addEventListener('change', (e) => {
    state.skuGate = Math.max(1, Number(e.target.value) || 10);
    renderAnalysis();
  });

  /* 下载设置面板（按 SKU / 评价类型 / 评价时间） */
  const dlBox = dlsetEl();
  if (dlBox) {
    dlBox.addEventListener('click', (e) => {
      const act = e.target.closest('[data-dlf]');
      if (act) {
        e.stopPropagation();
        handleDlf(act.dataset.dlf);
        return;
      }
      const row = e.target.closest('.dlf-row');
      if (row) {
        e.stopPropagation();
        row.classList.toggle('on');
        toggleDlfSku(row.dataset.sku);
        refreshDlfSummary();
        return;
      }
      const tp = e.target.closest('.dlf-type');
      if (tp) {
        e.stopPropagation();
        tp.classList.toggle('on');
        toggleDlfType(tp.dataset.type);
        refreshDlfSummary();
      }
    });
    dlBox.addEventListener('input', (e) => {
      if (e.target.id !== 'dlf-kw') return;
      dlBox.dataset.kw = e.target.value;
      const pos = e.target.selectionStart || 0;
      renderDlset();
      const next = document.getElementById('dlf-kw');
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
    dlBox.addEventListener('change', (e) => {
      if (e.target.id === 'dlf-from') state.dlf.from = e.target.value;
      else if (e.target.id === 'dlf-to') state.dlf.to = e.target.value;
      else return;
      saveDlf();
      refreshDlfSummary();
    });
  }

  /* Esc：先收菜单/浮层，再关弹窗（在商品页大弹窗里通知父层关闭） */
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const menu = bulkMenuEl();
    if (menu && menu.classList.contains('on')) {
      closeBulkMenu();
      return;
    }
    if (dlsetOpen()) {
      closeDlset();
      return;
    }
    if (document.getElementById('dts-video-mask')) return; // 视频遮罩自己处理
    if (document.querySelector('.txt-float.on')) return; // 全文气泡自己处理
    if (document.querySelector('.pv-float.on')) return;
    if (document.getElementById('dts_preview')) return;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ from: 'dts_rates', cmd: 'close' }, '*');
    }
  });
}

/* ---------------- 下载 ---------------- */
async function fetchBlob(url) {
  const r = await fetch(url, { credentials: 'omit' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.blob();
}

async function saveBlob(blob, filename) {
  const objUrl = URL.createObjectURL(blob);
  await new Promise((resolve, reject) => {
    chrome.downloads.download({ url: objUrl, filename, conflictAction: 'uniquify', saveAs: false }, (id) => {
      if (chrome.runtime.lastError || id == null) reject(new Error(chrome.runtime.lastError?.message || '下载失败'));
      else resolve(id);
    });
  });
  setTimeout(() => URL.revokeObjectURL(objUrl), 60000);
}

function baseName() {
  const it = state.item || {};
  const t = String(it.title || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 36);
  return `${it.platform || '淘宝'}_${it.itemId || ''}_${t}`.replace(/_+$/, '');
}

async function downloadOne(x, idx = 1) {
  const files = [];
  (x.pics || []).forEach((u, i) => files.push({ name: `买家秀_${String(idx).padStart(3, '0')}_${String(i + 1).padStart(2, '0')}.jpg`, url: u }));
  if (x.video) files.push({ name: `买家秀视频_${String(idx).padStart(3, '0')}.mp4`, url: x.video });
  if (!files.length) return toast('这条评价没有晒图/视频', 'error');
  toast(`开始下载 ${files.length} 个文件…`);
  let ok = 0;
  for (const f of files) {
    try {
      const blob = await fetchBlob(f.url);
      await saveBlob(blob, `${baseName()}-买家秀/${f.name}`);
      ok += 1;
    } catch (e) {
      void e;
    }
  }
  toast(`完成 ${ok}/${files.length}`, ok === files.length ? 'success' : 'error');
}

function filesOf(list) {
  const files = [];
  list.forEach((x, i) => {
    (x.pics || []).forEach((u, j) =>
      files.push({
        name: `买家秀_${String(i + 1).padStart(3, '0')}_${String(j + 1).padStart(2, '0')}.jpg`,
        url: u
      })
    );
    if (x.video) files.push({ name: `买家秀视频_${String(i + 1).padStart(3, '0')}.mp4`, url: x.video });
  });
  return files;
}

async function downloadSet(list, opts = {}) {
  const { withCsv = false, label = '' } = opts;
  if (!list || !list.length) return toast('没有可下载的数据', 'error');
  const files = filesOf(list);
  if (!files.length) return toast('选中的评价没有晒图/视频', 'error');
  toast(`${label}开始下载 ${files.length} 个文件…`);
  let ok = 0;
  for (const f of files) {
    try {
      const blob = await fetchBlob(f.url);
      await saveBlob(blob, `${baseName()}-买家秀/${f.name}`);
      ok += 1;
    } catch (e) {
      void e;
    }
  }
  if (withCsv) exportCsv(list);
  toast(`完成 ${ok}/${files.length}${withCsv ? '，已附带导出评价数据' : ''}`, ok === files.length ? 'success' : 'error');
}

/* ---------------- 下载筛选：按 SKU / 评价类型 / 评价时间 ---------------- */
const DLF_KEY = 'sp_dl_filter';
const DLF_TYPES = [
  { k: 'good', label: '好评' },
  { k: 'mid', label: '中评' },
  { k: 'bad', label: '差评' },
  { k: 'none', label: '未标注' }
];

function loadDlf() {
  let o = {};
  try {
    o = JSON.parse(localStorage.getItem(DLF_KEY) || '{}') || {};
  } catch (e) {
    void e;
  }
  return {
    skus: Array.isArray(o.skus) ? o.skus : [],
    types: Array.isArray(o.types) ? o.types : [],
    from: o.from || '',
    to: o.to || ''
  };
}

function saveDlf() {
  try {
    localStorage.setItem(DLF_KEY, JSON.stringify(state.dlf));
  } catch (e) {
    void e;
  }
}

function dlfActiveCount() {
  const d = state.dlf;
  return (d.skus.length ? 1 : 0) + (d.types.length ? 1 : 0) + (d.from || d.to ? 1 : 0);
}

/* 一条评价是否命中下载筛选 */
function dlMatch(x) {
  const d = state.dlf;
  if (d.skus.length && !d.skus.includes(x.sku || '')) return false;
  if (d.types.length && !d.types.includes(x.type || 'none')) return false;
  const key = dateKeyOf(x.time);
  if (d.from && key && key < d.from) return false;
  if (d.to && key && key > d.to) return false;
  if ((d.from || d.to) && !key) return false;
  return true;
}

/* 已过「列表筛选 + 下载筛选」的评价池，批量下载都以它为准 */
function dlPool() {
  return visibleList().filter(dlMatch);
}

/* SKU 聚合：出现次数从多到少 */
function skuPool() {
  const m = new Map();
  state.list.forEach((x) => {
    const k = x.sku || '';
    if (!k) return;
    m.set(k, (m.get(k) || 0) + 1);
  });
  return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh'));
}

function typeCount() {
  const out = { good: 0, mid: 0, bad: 0, none: 0 };
  state.list.forEach((x) => {
    const k = x.type || 'none';
    out[k] = (out[k] || 0) + 1;
  });
  return out;
}

function dayAgoKey(n) {
  const t = new Date();
  t.setDate(t.getDate() - n);
  return dateKeyOf(t.toISOString().slice(0, 10).replace(/-/g, '-')) || '';
}

function dlsetEl() {
  return document.getElementById('dlset');
}

function dlsetOpen() {
  const p = dlsetEl();
  return !!(p && p.classList.contains('on'));
}

function renderDlset() {
  const box = dlsetEl();
  if (!box) return;
  const d = state.dlf;
  const cnt = typeCount();
  const skus = skuPool();
  const kw = (box.dataset.kw || '').toLowerCase();
  const pick = kw ? skus.filter(([k]) => k.toLowerCase().includes(kw)) : skus;
  const shown = pick.slice(0, 400);
  const tc = DLF_TYPES.map(
    (t) => `
      <label class="dlf-type${d.types.includes(t.k) ? ' on' : ''}" data-type="${t.k}">
        <i class="dlf-box"></i>${t.label}<b>${cnt[t.k] || 0}</b>
      </label>`
  ).join('');

  box.innerHTML = `
    <div class="dlf-hd">
      <span class="dlf-title">下载设置</span>
      <span class="dlf-hint">筛选只影响「批量下载」与导出</span>
      <button class="dlf-x" data-dlf="close" title="关闭">✕</button>
    </div>
    <div class="dlf-bd">
      <div class="dlf-sec">
        <div class="dlf-sec-hd">
          <span>按 SKU</span>
          <span class="dlf-ops">
            <button data-dlf="sku-all">全选</button>
            <button data-dlf="sku-none">清空</button>
            <b>${d.skus.length ? `已选 ${d.skus.length}` : '全部'}</b>
          </span>
        </div>
        <label class="dlf-search"><svg class="sic" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.3 10.3 14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><input id="dlf-kw" placeholder="搜索 SKU" value="${esc(box.dataset.kw || '')}" /></label>
        <div class="dlf-list">
          ${
            shown.length
              ? shown
                  .map(
                    ([k, n]) => `
            <label class="dlf-row${d.skus.includes(k) ? ' on' : ''}" data-sku="${esc(k)}">
              <i class="dlf-box"></i><span class="dlf-name">${esc(k)}</span><b>${n}</b>
            </label>`
                  )
                  .join('')
              : '<div class="dlf-empty">暂无 SKU 数据</div>'
          }
        </div>
      </div>
      <div class="dlf-sec">
        <div class="dlf-sec-hd"><span>按评价类型</span><span class="dlf-ops"><button data-dlf="type-none">清空</button></span></div>
        <div class="dlf-types">${tc}</div>
      </div>
      <div class="dlf-sec">
        <div class="dlf-sec-hd"><span>按评价时间</span><span class="dlf-ops"><button data-dlf="date-all">全部时间</button></span></div>
        <div class="dlf-dates">
          <input type="date" id="dlf-from" value="${d.from}" />
          <span class="dlf-wave">~</span>
          <input type="date" id="dlf-to" value="${d.to}" />
        </div>
        <div class="dlf-quick">
          <button data-dlf="d7">近 7 天</button>
          <button data-dlf="d30">近 30 天</button>
          <button data-dlf="d90">近 90 天</button>
        </div>
      </div>
    </div>
    <div class="dlf-ft">
      <span class="dlf-sum">筛选后 <b>${dlPool().length}</b> 条 · 将下载 <b>${filesOf(dlPool()).length}</b> 个文件</span>
      <button class="tbtn" data-dlf="reset">重置</button>
      <button class="tbtn primary" data-dlf="run">按筛选下载</button>
    </div>`;
}

function toggleDlset(force) {
  const p = dlsetEl();
  if (!p) return;
  const on = force != null ? force : !p.classList.contains('on');
  if (on) {
    renderDlset();
    p.classList.add('on');
  } else p.classList.remove('on');
}

function closeDlset() {
  const p = dlsetEl();
  if (p) p.classList.remove('on');
}

/* 勾选 / 取消 SKU */
function toggleDlfSku(sku) {
  const arr = state.dlf.skus;
  const i = arr.indexOf(sku);
  if (i >= 0) arr.splice(i, 1);
  else arr.push(sku);
  saveDlf();
}

function toggleDlfType(t) {
  const arr = state.dlf.types;
  const i = arr.indexOf(t);
  if (i >= 0) arr.splice(i, 1);
  else arr.push(t);
  saveDlf();
}

/* 只刷新底部统计与按钮角标，不重建面板（避免输入框失焦） */
function refreshDlfSummary() {
  const box = dlsetEl();
  if (box) {
    const pool = dlPool();
    const sum = box.querySelector('.dlf-sum');
    if (sum) sum.innerHTML = `筛选后 <b>${pool.length}</b> 条 · 将下载 <b>${filesOf(pool).length}</b> 个文件`;
    const skuN = box.querySelector('[data-dlf="sku-all"]');
    if (skuN) {
      const b = skuN.parentElement && skuN.parentElement.querySelector('b');
      if (b) b.textContent = state.dlf.skus.length ? `已选 ${state.dlf.skus.length}` : '全部';
    }
  }
  syncDlfBadge();
  syncBulkCounts();
}

function handleDlf(act) {
  const d = state.dlf;
  if (act === 'close') return closeDlset();
  if (act === 'run') return runDlFiltered();
  if (act === 'reset') {
    state.dlf = { skus: [], types: [], from: '', to: '' };
    saveDlf();
    renderDlset();
    syncDlfBadge();
    syncBulkCounts();
    return toast('已重置下载设置', 'info');
  }
  if (act === 'sku-all') d.skus = skuPool().map(([k]) => k);
  if (act === 'sku-none') d.skus = [];
  if (act === 'type-none') d.types = [];
  if (act === 'date-all') {
    d.from = '';
    d.to = '';
  }
  if (act === 'd7' || act === 'd30' || act === 'd90') {
    const n = act === 'd7' ? 7 : act === 'd30' ? 30 : 90;
    d.from = dayAgoKey(n);
    d.to = dateKeyOf(new Date().toISOString().slice(0, 10)) || '';
  }
  saveDlf();
  renderDlset();
  syncDlfBadge();
  syncBulkCounts();
}

function syncDlfBadge() {
  const b = document.getElementById('dlf-badge');
  if (!b) return;
  const n = dlfActiveCount();
  b.textContent = n ? String(n) : '';
  b.classList.toggle('on', !!n);
}

async function runDlFiltered() {
  const list = dlPool();
  if (!list.length) return toast('当前筛选条件下没有评价', 'error');
  if (!filesOf(list).length) return toast('这些评价里没有可下载的图片或视频', 'error');
  closeDlset();
  await downloadSet(list, { withCsv: true, label: '按筛选下载：' });
}

/* ---------------- 批量下载菜单 ---------------- */
const BULK_LABEL = { checked: '下载选中：', all: '下载全部：', pic: '下载带图评价：', video: '下载带视频评价：' };

function bulkMenuEl() {
  return document.getElementById('bulk-menu');
}

function syncBulkCounts() {
  const all = dlPool();
  const set = (id, n) => {
    const el = document.getElementById(id);
    if (el) el.textContent = n;
  };
  set('bulk-xlsx', all.length);
  set('bulk-ck', state.checked.size);
  set('bulk-all', all.length);
  set('bulk-pic', all.filter((x) => (x.pics || []).length).length);
  set('bulk-video', all.filter((x) => !!x.video).length);
  syncDlfBadge();
}

function toggleBulkMenu(force) {
  const m = bulkMenuEl();
  if (!m) return;
  const on = force != null ? force : !m.classList.contains('on');
  if (on) syncBulkCounts();
  m.classList.toggle('on', on);
}

function closeBulkMenu() {
  const m = bulkMenuEl();
  if (m) m.classList.remove('on');
}

function bulkList(mode) {
  const all = dlPool();
  if (mode === 'checked') {
    const keys = state.checked;
    return all.filter((x, i) => keys.has(x.id || String(i + 1)));
  }
  if (mode === 'all') return all.slice();
  if (mode === 'pic') return all.filter((x) => (x.pics || []).length);
  if (mode === 'video') return all.filter((x) => !!x.video);
  return [];
}

async function exportRatesXlsx() {
  const list = visibleList();
  if (!list.length) return toast('当前列表里没有可导出的评价', 'error');

  const typeLabel = { good: '好评', mid: '中评', bad: '差评' };
  const detailRows = list.map((x, i) => [
    i + 1,
    x.nick || '',
    x.time || '',
    typeLabel[x.type] || '未标注',
    x.sku || '',
    x.content || '',
    (x.pics || []).length,
    x.video ? '有' : '',
    Number(x.useful || 0),
    x.reply || '',
    (x.pics || []).join(' | ')
  ]);

  /* 汇总统计 Sheet */
  const nGood = list.filter((x) => x.type === 'good').length;
  const nMid = list.filter((x) => x.type === 'mid').length;
  const nBad = list.filter((x) => x.type === 'bad').length;
  const nPic = list.filter((x) => (x.pics || []).length).length;
  const nVid = list.filter((x) => !!x.video).length;
  const summaryRows = [
    ['商品标题', (state.item && state.item.title) || ''],
    ['平台', (state.item && state.item.platform) || ''],
    ['商品ID', (state.item && state.item.itemId) || ''],
    ['导出评价条数', list.length],
    ['好评', nGood],
    ['中评', nMid],
    ['差评', nBad],
    ['晒图条数', nPic],
    ['视频条数', nVid]
  ];

  /* SKU 统计 Sheet */
  const skuMap = new Map();
  list.forEach((x) => {
    const k = x.sku || '未标注规格';
    const o = skuMap.get(k) || { n: 0, bad: 0 };
    o.n += 1;
    if (x.type === 'bad' || x.type === 'mid') o.bad += 1;
    skuMap.set(k, o);
  });
  const skuRows = [...skuMap.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([k, v]) => [k, v.n, `${((v.n / list.length) * 100).toFixed(1)}%`, v.bad, `${((v.bad / v.n) * 100).toFixed(1)}%`]);

  const titlePart = String((state.item && state.item.title) || '商品评价')
    .replace(/[\\/:*?"<>|%\r\n\t]/g, ' ')
    .trim()
    .slice(0, 28);
  const filename = `${titlePart || '商品评价'}_评价分析_${list.length}条.xlsx`;
  try {
    await downloadMultiSheetXlsx([
      {
        name: '评价明细',
        headers: ['序号', '用户名', '初评时间', '评价类型', 'SKU', '评价内容', '晒图数', '视频', '有用数', '商家回复/追评', '晒图链接'],
        rows: detailRows
      },
      {
        name: 'SKU分布',
        headers: ['SKU规格', '评价条数', '占比', '中差评数', '中差评率'],
        rows: skuRows
      },
      {
        name: '评价汇总',
        headers: ['指标', '数值'],
        rows: summaryRows
      }
    ], filename);
    toast(`已导出 ${list.length} 条评价（3 工作表 XLSX）`, 'success');
  } catch (e) {
    toast('导出失败：' + ((e && e.message) || e), 'error');
  }
}

async function runBulk(mode) {
  closeBulkMenu();
  const list = bulkList(mode);
  if (!list.length) {
    const msg =
      mode === 'checked'
        ? '请先勾选要下载的评价'
        : mode === 'pic'
          ? '当前列表里没有带图的评价'
          : mode === 'video'
            ? '当前列表里没有带视频的评价'
            : '当前列表里没有数据';
    return toast(msg, 'error');
  }
  await downloadSet(list, { withCsv: true, label: BULK_LABEL[mode] || '批量下载：' });
}

/* ---------------- 导出 ---------------- */
function csvOf(list) {
  const head = ['序号', '用户名', '初评时间', '评价类型', 'SKU', '初评', '晒图数', '视频', '有用', '追评', '商家回复'];
  const rows = list.map((x, i) => [
    i + 1,
    x.nick || '',
    x.time || '',
    x.type === 'good' ? '好评' : x.type === 'mid' ? '中评' : x.type === 'bad' ? '差评' : '未标注',
    x.sku || '',
    (x.content || '').replace(/\s+/g, ' '),
    (x.pics || []).length,
    x.video ? '有' : '',
    num(x.useful) || 0,
    x.reply || '',
    x.reply || ''
  ]);
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  return '\ufeff' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
}

function exportCsv(list) {
  const data = list || visibleList();
  if (!data.length) return toast('没有可导出的数据', 'error');
  const blob = new Blob([csvOf(data)], { type: 'text/csv;charset=utf-8' });
  saveBlob(blob, `${baseName()}-评价数据.csv`);
  toast(`已导出 ${data.length} 条`, 'success');
}

/* ==========================================================================
   图表（手写 SVG，不引第三方库）
   ========================================================================== */
const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

/* 图表悬浮提示：把 data-tip 文本贴在鼠标旁 */
function attachTip(box) {
  if (!box) return null;
  let tip = box.querySelector('.chart-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'chart-tip';
    box.appendChild(tip);
  }
  if (box.__tipBound) return tip;
  box.__tipBound = true;
  /* 注意：每次渲染都会 box.innerHTML = ''，tip 会被重建；
     所以事件里必须现场查 tip，不能闭包里缓存 */
  const liveTip = () => box.querySelector('.chart-tip');
  box.addEventListener('mousemove', (e) => {
    const tip = liveTip();
    if (!tip) return;
    const t = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
    if (!t) {
      tip.classList.remove('on');
      return;
    }
    const rect = box.getBoundingClientRect();
    tip.innerHTML = String(t.getAttribute('data-tip') || '').replace(/\n/g, '<br>');
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    let x = ox + 14;
    let y = oy - tip.offsetHeight - 12; /* 优先放上方，避免挡住正在看的图形 */
    if (y < 2) y = oy + 16;
    if (x + tip.offsetWidth > rect.width) x = Math.max(4, rect.width - tip.offsetWidth - 8);
    if (y + tip.offsetHeight > rect.height) y = Math.max(2, rect.height - tip.offsetHeight - 6);
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
    tip.classList.add('on');
  });
  box.addEventListener('mouseleave', () => {
    const tip = liveTip();
    if (tip) tip.classList.remove('on');
  });
  return tip;
}

function donutSvg(box, parts) {
  box.innerHTML = '';
  attachTip(box);
  const total = parts.reduce((s, p) => s + p.n, 0);
  const size = 190;
  const r = 74;
  const cx = size / 2;
  const cy = size / 2;
  const root = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'hv' });

  root.appendChild(svg('circle', { cx, cy, r, fill: 'none', stroke: '#f1f3f7', 'stroke-width': 26 }));

  const t1 = svg('text', { x: cx, y: cy - 2, 'text-anchor': 'middle', 'font-size': '26', 'font-weight': '700', fill: '#1f2329', class: 'donut-v' });
  t1.textContent = total;
  const t2 = svg('text', { x: cx, y: cy + 18, 'text-anchor': 'middle', 'font-size': '12', fill: '#6b7280', class: 'donut-k' });
  t2.textContent = '有效评价';

  const reset = () => {
    t1.textContent = total;
    t2.textContent = '有效评价';
  };

  if (total > 0) {
    let acc = 0;
    const C = 2 * Math.PI * r;
    parts.forEach((p) => {
      if (!p.n) return;
      const frac = p.n / total;
      const pct = ((p.n / total) * 100).toFixed(1).replace(/\.0$/, '');
      const arc = svg('circle', {
        cx,
        cy,
        r,
        fill: 'none',
        stroke: p.color,
        'stroke-width': 26,
        'stroke-dasharray': `${C * frac} ${C * (1 - frac)}`,
        'stroke-dashoffset': -C * acc,
        transform: `rotate(-90 ${cx} ${cy})`,
        'stroke-linecap': 'butt',
        class: 'hv-arc'
      });
      arc.setAttribute('data-tip', `${p.name}　${p.n} 条　${pct}%`);
      arc.addEventListener('mouseenter', () => {
        t1.textContent = p.n;
        t2.textContent = p.name;
        t1.setAttribute('fill', p.color);
      });
      arc.addEventListener('mouseleave', () => {
        t1.setAttribute('fill', '#1f2329');
        reset();
      });
      root.appendChild(arc);
      acc += frac;
    });
  }

  root.appendChild(t1);
  root.appendChild(t2);
  box.appendChild(root);
}

/** 折线（百分比） + 柱（数量） 双轴图 */
function trendSvg(box, days) {
  box.innerHTML = '';
  attachTip(box);
  const W = box.clientWidth || 620;
  const H = box.clientHeight || 210;
  const pad = { l: 38, r: 34, t: 12, b: 26 };
  const iw = Math.max(10, W - pad.l - pad.r);
  const ih = Math.max(10, H - pad.t - pad.b);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}` });

  [0, 0.25, 0.5, 0.75, 1].forEach((p) => {
    const y = pad.t + ih * (1 - p);
    root.appendChild(svg('line', { x1: pad.l, y1: y, x2: pad.l + iw, y2: y, stroke: '#eef1f6', 'stroke-width': 1 }));
    const t = svg('text', { x: pad.l - 6, y: y + 3, 'text-anchor': 'end', 'font-size': '10', fill: '#9aa1ad' });
    t.textContent = `${Math.round(p * 100)}%`;
    root.appendChild(t);
  });

  if (!days.length) {
    const t = svg('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', 'font-size': '12', fill: '#9aa1ad' });
    t.textContent = '暂无数据';
    root.appendChild(t);
    box.appendChild(root);
    return;
  }

  const maxN = Math.max(1, ...days.map((d) => d.n));
  const step = days.length > 1 ? iw / (days.length - 1) : 0;
  const bw = Math.min(18, Math.max(6, iw / Math.max(1, days.length) / 2.4));

  days.forEach((d, i) => {
    const x = pad.l + (days.length > 1 ? step * i : iw / 2);
    const h = (d.n / maxN) * ih * 0.92;
    root.appendChild(svg('rect', { x: x - bw / 2, y: pad.t + ih - h, width: bw, height: h, fill: '#dbe7ff', rx: 2 }));
  });

  const series = [
    { key: 'good', color: '#22c55e' },
    { key: 'mid', color: '#f5a524' },
    { key: 'bad', color: '#ef4444' }
  ];
  series.forEach((s) => {
    const pts = days.map((d, i) => {
      const x = pad.l + (days.length > 1 ? step * i : iw / 2);
      const y = pad.t + ih * (1 - (d[s.key] || 0));
      return `${x},${y}`;
    });
    root.appendChild(svg('polyline', { points: pts.join(' '), fill: 'none', stroke: s.color, 'stroke-width': 2 }));
    days.forEach((d, i) => {
      const x = pad.l + (days.length > 1 ? step * i : iw / 2);
      const y = pad.t + ih * (1 - (d[s.key] || 0));
      root.appendChild(svg('circle', { cx: x, cy: y, r: 2.6, fill: '#fff', stroke: s.color, 'stroke-width': 2 }));
    });
  });

  const labelStep = Math.ceil(days.length / 8) || 1;
  days.forEach((d, i) => {
    if (i % labelStep && i !== days.length - 1) return;
    const x = pad.l + (days.length > 1 ? step * i : iw / 2);
    const t = svg('text', { x, y: H - 8, 'text-anchor': 'middle', 'font-size': '10', fill: '#9aa1ad' });
    t.textContent = d.key.slice(5);
    root.appendChild(t);
  });

  /* 每天一条透明的悬浮热区：hover 出高亮 + 提示 */
  const colW = Math.max(6, days.length > 1 ? step : iw);
  days.forEach((d, i) => {
    const x = pad.l + (days.length > 1 ? step * i : iw / 2);
    const p = (k) => `${Math.round((d[k] || 0) * 100)}%`;
    const col = svg('rect', {
      x: x - colW / 2,
      y: pad.t,
      width: colW,
      height: ih,
      fill: 'transparent',
      class: 'hv-col'
    });
    col.setAttribute(
      'data-tip',
      `${d.key}\n好评率 ${p('good')}　中评率 ${p('mid')}　差评率 ${p('bad')}\n评价量 ${d.n} 条`
    );
    root.appendChild(col);
  });

  box.appendChild(root);
}

/** 横向条形图 */
function hbarSvg(box, rows, colors) {
  box.innerHTML = '';
  if (!rows.length) {
    box.innerHTML = '<div style="color:#9aa1ad;font-size:12px;padding:60px 0;text-align:center">暂无数据</div>';
    return;
  }
  attachTip(box);
  const rowH = 26;
  const H = rows.length * rowH + 10;
  const W = box.clientWidth || 560;
  const labelW = Math.min(190, Math.max(96, Math.round(W * 0.34)));
  const iw = Math.max(40, W - labelW - 46);
  /* 字号 11px 的中文约 11px/字，按像素预算截断，避免文字压到条形上被盖住 */
  const maxChars = Math.max(4, Math.floor((labelW - 10) / 11));
  const root = svg('svg', {
    viewBox: `0 0 ${W} ${H}`,
    width: W,
    height: H,
    preserveAspectRatio: 'xMinYMin meet',
    style: 'height:auto;max-height:100%',
  });
  const hasRate = rows.some((r) => typeof r.rate === 'number');
  const max = hasRate
    ? Math.max(0.25, ...rows.map((r) => r.rate || 0))
    : Math.max(1, ...rows.map((r) => r.n));
  rows.forEach((r, i) => {
    const y = i * rowH + 6;
    const full = String(r.name || '');
    const rate = typeof r.rate === 'number' ? `　差评率 ${(r.rate * 100).toFixed(1)}%` : '';
    const samples = typeof r.samples === 'number' ? `　样本 ${r.samples} 条` : `　${r.n} 条`;
    const tipText = `${full}${rate}${samples}`;
    const t = svg('text', { x: 0, y: y + 13, 'font-size': '11', fill: '#475569', class: 'hv-label' });
    t.textContent = full.length > maxChars ? full.slice(0, maxChars) + '…' : full;
    t.setAttribute('data-tip', tipText);
    root.appendChild(t);
    /* 整行热区，方便悬停 */
    const hot = svg('rect', { x: 0, y: y - 4, width: W, height: rowH, fill: 'transparent', class: 'hv-row' });
    hot.setAttribute('data-tip', tipText);
    root.appendChild(hot);
    root.appendChild(svg('rect', { x: labelW, y: y + 3, width: iw, height: 14, fill: '#f1f5f9', rx: 7 }));
    const ratioVal = hasRate ? (r.rate || 0) / max : r.n / max;
    const fillBar = svg('rect', {
      x: labelW,
      y: y + 3,
      width: Math.max(4, Math.min(iw, ratioVal * iw)),
      height: 14,
      fill: (colors && colors[i % colors.length]) || '#2563eb',
      rx: 7,
      class: 'hv-bar'
    });
    fillBar.setAttribute('data-tip', tipText);
    root.appendChild(fillBar);
    const v = svg('text', { x: W - 6, y: y + 14, 'text-anchor': 'end', 'font-size': '11', fill: '#64748b' });
    v.textContent = r.label != null ? String(r.label) : String(r.n);
    root.appendChild(v);
  });
  box.appendChild(root);
}

/** 饼图 */
function pieSvg(box, parts) {
  box.innerHTML = '';
  attachTip(box);
  const total = parts.reduce((s, p) => s + p.n, 0);
  if (!total) {
    box.innerHTML = '<div style="color:#9aa1ad;font-size:12px;padding:70px 0;text-align:center">暂无数据</div>';
    return;
  }
  const W = box.clientWidth || 520;
  const H = box.clientHeight || 240;
  const cx = 130;
  const cy = H / 2;
  const r = Math.min(96, H / 2 - 12);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}` });
  const palette = ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#14b8a6', '#f97316', '#64748b', '#ec4899'];
  let a0 = -Math.PI / 2;
  parts.slice(0, 10).forEach((p, i) => {
    const a1 = a0 + (p.n / total) * Math.PI * 2;
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`;
    const seg = svg('path', {
      d,
      fill: palette[i % palette.length],
      stroke: '#fff',
      'stroke-width': 1.5,
      class: 'hv-seg',
      'data-tip': `${String(p.name).slice(0, 26)}\n${p.n} 条　${((p.n / total) * 100).toFixed(1)}%`
    });
    root.appendChild(seg);
    a0 = a1;
  });
  /* 图例 */
  parts.slice(0, 10).forEach((p, i) => {
    const y = 22 + i * 18;
    if (y > H - 8) return;
    root.appendChild(svg('rect', { x: cx + r + 22, y: y - 8, width: 9, height: 9, rx: 2, fill: palette[i % palette.length] }));
    const t = svg('text', { x: cx + r + 37, y: y, 'font-size': '11', fill: '#4b5563' });
    t.textContent = `${String(p.name).slice(0, 20)}  ${((p.n / total) * 100).toFixed(1)}%`;
    root.appendChild(t);
  });
  box.appendChild(root);
}

/* ==========================================================================
   评价分析
   ========================================================================== */
function statOf(list) {
  const nGood = list.filter((x) => x.type === 'good').length;
  const nMid = list.filter((x) => x.type === 'mid').length;
  const nBad = list.filter((x) => x.type === 'bad').length;
  return { nGood, nMid, nBad, nOther: list.length - nGood - nMid - nBad, total: list.length };
}

function renderAnalysis() {
  if (skeletonOn()) {
    ['ts-good', 'ts-mid', 'ts-bad', 'ts-badrate'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '—';
    });
    ['ts-good-n', 'ts-mid-n', 'ts-bad-n', 'ts-badrate-n'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '统计中';
    });
    $('#ana-loaded').textContent = '0';
    $('#ana-total').textContent = '0';
    $('#struct-tip').textContent = '统计中…';
    $('#trend-tip').textContent = '统计中…';
    $('#sku-tip').textContent = '统计中…';
    $('#kw-tip').textContent = '统计中…';
    $('#donut').innerHTML = skBlock(190);
    $('#donut-legend').innerHTML = skLines(4);
    $('#trend').innerHTML = skBlock(210);
    $('#sku-bad').innerHTML = skBlock(210);
    $('#kw-box').innerHTML = skChips(10);
    return;
  }
  const list = state.list;
  const s = statOf(list);
  const pct = (n) => (s.total ? ((n / s.total) * 100).toFixed(n === 0 ? 0 : 1).replace(/\.0$/, '') : '0') + '%';

  $('#ana-loaded').textContent = list.length;
  $('#ana-total').textContent = num((state.stat && (state.stat.total || state.stat.allCount)) || 0) || list.length;
  /* 拼多多这类接口不返回星级，全部落到「未标注」。此时四个卡片一律显示「—」，
     不要显示 0%——那会让人误读成「全是差评」。 */
  const rated = s.nGood + s.nMid + s.nBad;
  const noStar = rated === 0;
  $('#ts-good').textContent = noStar ? '—' : pct(s.nGood);
  $('#ts-good-n').textContent = noStar ? '无星级数据' : `${s.nGood}条`;
  $('#ts-mid').textContent = noStar ? '—' : pct(s.nMid);
  $('#ts-mid-n').textContent = noStar ? '无星级数据' : `${s.nMid}条`;
  $('#ts-bad').textContent = noStar ? '—' : pct(s.nBad);
  $('#ts-bad-n').textContent = noStar ? '无星级数据' : `${s.nBad}条`;
  const badRate = s.total ? (((s.nMid + s.nBad) / s.total) * 100).toFixed(1).replace(/\.0$/, '') : '0';
  $('#ts-badrate').textContent = noStar ? '—' : `${badRate}%`;
  $('#ts-badrate-n').textContent = noStar ? '无星级数据' : `${s.nMid + s.nBad}条`;

  /* 环形图 */
  $('#struct-tip').textContent = `${s.total} 条有效评价`;
  donutSvg($('#donut'), [
    { name: '好评', n: s.nGood, color: '#22c55e' },
    { name: '中评', n: s.nMid, color: '#f5a524' },
    { name: '差评', n: s.nBad, color: '#ef4444' },
    { name: '未标注', n: s.nOther, color: '#c9cdd4' }
  ]);
  $('#donut-legend').innerHTML = [
    { name: '好评', n: s.nGood, color: '#22c55e' },
    { name: '中评', n: s.nMid, color: '#f5a524' },
    { name: '差评', n: s.nBad, color: '#ef4444' },
    { name: '未标注', n: s.nOther, color: '#c9cdd4' }
  ]
    .filter((x) => x.n > 0 || x.name !== '未标注')
    .map(
      (x) =>
        `<div class="dl-row"><i style="background:${x.color}"></i><b>${x.name}</b> ${x.n}条<span class="dl-n">${s.total ? ((x.n / s.total) * 100).toFixed(0) : 0}%</span></div>`
    )
    .join('');

  /* 趋势：按日聚合 */
  const days = new Map();
  list.forEach((x) => {
    const k = dateKeyOf(x.time);
    if (k === '未知') return;
    if (!days.has(k)) days.set(k, { key: k, n: 0, good: 0, mid: 0, bad: 0 });
    const d = days.get(k);
    d.n += 1;
    if (x.type === 'good') d.good += 1;
    else if (x.type === 'mid') d.mid += 1;
    else if (x.type === 'bad') d.bad += 1;
  });
  const dayArr = [...days.values()].sort((a, b) => a.key.localeCompare(b.key));
  dayArr.forEach((d) => {
    d.good = d.n ? d.good / d.n : 0;
    d.mid = d.n ? d.mid / d.n : 0;
    d.bad = d.n ? d.bad / d.n : 0;
  });
  $('#trend-tip').textContent = `${dayArr.length} 个评价日`;
  trendSvg($('#trend'), dayArr);

  /* SKU 差评率 */
  const skuMap = new Map();
  list.forEach((x) => {
    if (!x.sku) return;
    if (!skuMap.has(x.sku)) skuMap.set(x.sku, { name: x.sku, n: 0, bad: 0 });
    const s2 = skuMap.get(x.sku);
    s2.n += 1;
    if (x.type === 'bad' || x.type === 'mid') s2.bad += 1;
  });
  const skuRows = [...skuMap.values()].filter((x) => x.n >= state.skuGate);
  $('#sku-tip').textContent = `${[...skuMap.values()].reduce((a, b) => a + b.n, 0)} 条含 SKU 评价 · ${skuMap.size} 个 SKU`;
  if (!skuRows.length) {
    $('#sku-bad').innerHTML =
      '<div style="color:#9aa1ad;font-size:12px;padding:70px 0;text-align:center">SKU 样本不足，可降低样本门槛（当前 ' +
      state.skuGate +
      '）</div>';
  } else {
    hbarSvg(
      $('#sku-bad'),
      skuRows
        .sort((a, b) => b.bad / b.n - a.bad / a.n)
        .slice(0, 12)
        .map((x) => ({
          name: x.name,
          n: x.bad,
          rate: x.bad / x.n,
          samples: x.n,
          label: `${((x.bad / x.n) * 100).toFixed(1)}%`
        })),
      ['#f43f5e', '#f59e0b']
    );
  }

  /* 问题关键词（小样本自动降频，若有中差评但无高频词则直接展示原句摘录，不再误报无中差评） */
  const pool = list.filter((x) => (state.kwMode === 'bad' ? x.type === 'bad' || x.type === 'mid' : x.type === 'bad'));
  $('#kw-tip').textContent = `${pool.length} 条评价文本`;
  const words = topWords(pool, 30, pool.length <= 12 ? 1 : pool.length <= 30 ? 2 : 3);
  if (words.length) {
    $('#kw-box').innerHTML = words
      .map((w) => `<span class="kw-tag">${esc(w.w)}<span class="n">${w.n}</span></span>`)
      .join('');
  } else if (pool.length) {
    const snippets = pool
      .map((x) => String(x.content || '').trim())
      .filter(Boolean)
      .slice(0, 6);
    $('#kw-box').innerHTML = snippets.length
      ? `<div class="kw-snippets">${snippets.map((s) => `<div class="kw-snip">“${esc(s.slice(0, 80))}${s.length > 80 ? '…' : ''}”</div>`).join('')}</div>`
      : `<div class="kw-empty">共 ${pool.length} 条${state.kwMode === 'bad' ? '中差评' : '差评'}，均未填写有效正文</div>`;
  } else {
    $('#kw-box').innerHTML = `<div class="kw-empty">${state.kwMode === 'bad' ? '当前样本中没有中差评' : '当前样本中没有差评'}</div>`;
  }
}

/* ---------------- 分词（简易 2~4 字滑窗 + 停用词） ---------------- */
const STOP = new Set(
  `的 了 是 我 你 他 她 它 们 这 那 就 还 都 也 在 有 和 与 或 不 没 很 太 更 最 挺 蛮 真 好 用 买 说 东西 商品 物流 发货 快递 包装 收到
   一个 一下 一点 感觉 觉得 比较 非常 特别 确实 真的 还是 就是 可以 不能 不会 没有 什么 怎么 这个 那个 我们 你们 他们 自己
   而且 但是 因为 所以 如果 已经 时候 现在 之前 以后 起来 上去 下来 出来 过来 直接 一直 然后 其实 应该 可能
   一次 二次 这次 下次 有点 稍微 相当 实在 整体 总体 基本 绝对 完全 几乎 居然 果然 的确 肯定 一般 还行 不错 满意
   该用户 用户觉得 觉得该 该商品 用户 此用户 默认 评价方 系统 未填写 该评价`
    .split(/\s+/)
    .filter(Boolean)
);

function topWords(list, limit = 30, minFreq = null) {
  const threshold = minFreq != null ? minFreq : (list.length <= 12 ? 1 : list.length <= 30 ? 2 : 3);
  const freq = new Map();
  list.forEach((it) => {
    const txt = String(it.content || '')
      .replace(/^[该此]用户(觉得|认为|表示)?/g, '')
      .replace(/[该此]用户(觉得|认为)/g, '')
      /* 平台默认/占位文案不是真实评价内容，先整段剔掉 */
      .replace(/[该此]?用户?未填写评价内容?/g, '')
      .replace(/未填写评价内容?/g, '')
      .replace(/评价方未及时(做出|作出)评价[^，。]*/g, '')
      .replace(/未及时(主动)?评价/g, '')
      .replace(/及时主动评价/g, '')
      .replace(/系统默认好评/g, '')
      .replace(/默认好评/g, '');
    /* 先按标点切成短句，避免跨句拼出无意义片段 */
    const segs = txt.split(/[，。！？、；：,.!?;:\s~～…—\-（）()【】\[\]]+/);
    segs.forEach((seg) => {
      const chunk = seg.trim();
      if (chunk.length < 2) return;
      const maxLen = Math.min(6, chunk.length);
      for (let len = 2; len <= maxLen; len++) {
        for (let i = 0; i + len <= chunk.length; i++) {
          const w = chunk.slice(i, i + len);
          if (STOP.has(w)) continue;
          if (/用户|觉得|认为|评价方|该商|此商|评价|默认|系统|未及时|主动|未填写|填写/.test(w) && !/好评率/.test(w)) continue;
          if (/[了的地得]/.test(w) && w.length >= 3) continue;
          if (/^(.)\1+$/.test(w)) continue;
          freq.set(w, (freq.get(w) || 0) + 1);
        }
      }
    });
  });

  const arr = [...freq.entries()]
    .filter(([w, n]) => n >= threshold && w.length >= 2)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);

  /* 去碎片：若短词几乎完全被一个更高频的长词包含，就丢掉短词
     （「品非」被「商品非常」吃掉，但「好评」不会被「五星好评」吃掉） */
  const keep = [];
  for (const [w, n] of arr) {
    const covered = arr.some(
      ([w2, n2]) => w2 !== w && w2.length > w.length && w2.includes(w) && n2 >= n * 0.9
    );
    if (!covered) keep.push([w, n]);
    if (keep.length >= limit) break;
  }
  return keep.map(([w, n]) => ({ w, n }));
}

/* ==========================================================================
   SKU 分析
   ========================================================================== */
function splitSku(skuStr) {
  return String(skuStr || '')
    .split(/[;；]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function renderSkuPane() {
  const list = state.list.filter((x) => x.sku);
  if (skeletonOn()) {
    $('#dim-list').innerHTML = skChips(10, [92, 120, 86, 108, 96, 130, 84, 100, 88, 116]);
    $('#skupie').innerHTML = skBlock(210);
    $('#skutime').innerHTML = skBlock(210);
    $('#sku-rows').innerHTML = skeletonSkuRows(6);
    $('#skupie-tip').textContent = '统计中…';
    $('#skutime-tip').textContent = '统计中…';
    $('#skutab-tip').textContent = '统计中…';
    return;
  }
  /* 维度：按位置切分 SKU 串 */
  const dimCount = Math.max(0, ...list.map((x) => splitSku(x.sku).length));
  const dims = [];
  for (let d = 0; d < dimCount; d++) {
    const vals = new Map();
    list.forEach((x) => {
      const parts = splitSku(x.sku);
      const v = parts[d];
      if (v) vals.set(v, (vals.get(v) || 0) + 1);
    });
    if (vals.size) dims.push({ idx: d, name: `规格${d + 1}`, vals });
  }
  if (state.item && state.item.skus && state.item.skus.length) {
    state.item.skus.forEach((s, i) => {
      const parts = splitSku(s);
      parts.forEach((p, d) => {
        if (dims[d] && !dims[d].vals.has(p)) dims[d].vals.set(p, 0);
        if (!dims[d]) dims[d] = { idx: d, name: `规格${d + 1}`, vals: new Map([[p, 0]]) };
      });
      void i;
    });
  }

  if (!dims.length) {
    $('#dim-list').innerHTML = '<span class="dim-empty">暂无可用的规格数据（该商品的评价未带 SKU）</span>';
  } else {
    $('#dim-list').innerHTML = dims
      .map(
        (d) =>
          `<div class="dim-row"><span class="dim-name">规格${d.idx + 1}</span>${[...d.vals.entries()]
            .slice(0, 24)
            .map(([v, n]) => {
              const on = state.dimOn[`${d.idx}:${v}`] ? 'on' : '';
              return `<span class="dim-ck ${on}" data-dim="${d.idx}" data-val="${esc(v)}">${esc(String(v).slice(0, 22))}${n ? ` (${n})` : ''}</span>`;
            })
            .join('')}</div>`
      )
      .join('');
    $$('#dim-list .dim-ck').forEach((el) =>
      el.addEventListener('click', () => {
        el.classList.toggle('on');
        state.dimOn[`${el.dataset.dim}:${el.dataset.val}`] = el.classList.contains('on');
        renderSkuPane();
      })
    );
  }

  /* 组合统计 */
  const onKeys = Object.keys(state.dimOn).filter((k) => state.dimOn[k]);
  const map = new Map();
  list.forEach((x) => {
    const parts = splitSku(x.sku);
    const hit = !onKeys.length || onKeys.some((k) => {
      const [d, v] = [k.split(':')[0], k.slice(k.indexOf(':') + 1)];
      return parts[Number(d)] === v;
    });
    if (!hit) return;
    map.set(x.sku, (map.get(x.sku) || 0) + 1);
  });
  const rows = [...map.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
  const total = rows.reduce((s, r) => s + r.n, 0);

  $('#skupie-tip').textContent = `${rows.length} 个组合`;
  pieSvg($('#skupie'), rows.slice(0, 10));

  /* 时间轴 */
  const dayMap = new Map();
  list.forEach((x) => {
    const k = dateKeyOf(x.time);
    if (k === '未知') return;
    dayMap.set(k, (dayMap.get(k) || 0) + 1);
  });
  const dayArr = [...dayMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, n]) => ({ key, n }));
  $('#skutime-tip').textContent = `${dayArr.length} 天`;
  trendSvg($('#skutime'), dayArr.map((d) => ({ key: d.key, n: d.n, good: d.n / Math.max(1, Math.max(...dayArr.map((x) => x.n))), mid: 0, bad: 0 })));

  /* 明细表 */
  $('#skutab-tip').textContent = `${rows.length} 行`;
  $('#sku-rows').innerHTML = rows
    .map((r) => `<tr><td class="c-sku"><div class="cell-txt" data-full="${esc(r.name)}">${esc(r.name)}</div></td><td class="c-num">${r.n}</td><td class="c-num">${total ? ((r.n / total) * 100).toFixed(2) : '0.00'}%</td></tr>`)
    .join('');
  markOverflow($('#sku-rows'));
}

/* ==========================================================================
   词频分析
   ========================================================================== */
function renderWords() {
  if (skeletonOn()) {
    $('#cloud').innerHTML = skCloud(24);
    $('#wf-bars').innerHTML = skBars(10);
    $('#wf-tip').textContent = '统计中…';
    return;
  }
  const PLACEHOLDER = /(未及时|及时主动|默认(给出)?好评|系统默认|未填写评价内容|此用户未填写|评价方)/;
  const real = state.list.filter((x) => x.content && !PLACEHOLDER.test(x.content));
  const pool =
    state.wfMode === 'good'
      ? real.filter((x) => x.type === 'good')
      : state.wfMode === 'bad'
      ? real.filter((x) => x.type === 'bad' || x.type === 'mid')
      : real;
  $('#wf-tip').textContent = `${pool.length} 条有效评价文本` + (state.list.length > pool.length ? `（已剔除 ${state.list.length - pool.length} 条系统默认好评）` : '');
  const words = topWords(pool, 40);
  if (!words.length) {
    $('#cloud').innerHTML = '<div class="kw-empty">这一页的评价大多是系统默认好评，词云样本不足。<br />可以点「加载下一页」多取几页，或切到「好评 / 中差评」看看。</div>';
    $('#wf-bars').innerHTML = '';
    return;
  }
  const max = words[0].n;
  wcCloud = renderWordCloud($('#cloud'), words, {
    height: 340,
    onPick: (b) => {
      const row = Array.from(document.querySelectorAll('#wf-bars .wf-row')).find((r) => r.dataset.word === b.word);
      if (row) {
        row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        row.classList.add('hit');
        setTimeout(() => row.classList.remove('hit'), 1200);
      }
    }
  });
  $('#wf-bars').innerHTML = words
    .slice(0, 40)
    .map(
      (w) =>
        `<div class="wf-row" data-word="${esc(w.w)}"><span class="wf-name" title="${esc(w.w)}">${esc(w.w)}</span><span class="wf-track"><span class="wf-fill" style="width:${(w.n / max) * 100}%"></span></span><span class="wf-n">${w.n}</span></div>`
    )
    .join('');
}

/* ---------------- 总渲染 ---------------- */
function renderAll() {
  renderTable();
  renderAnalysis();
  const skuPane = document.querySelector('.pane[data-pane="sku"]');
  if (skuPane && skuPane.classList.contains('on')) renderSkuPane();
  renderWords();
}

/* ---------------- 启动 ---------------- */
(async function boot() {
  bindEvents();
  bindPicHover();
  bindTextHover();
  state.loading = true;
  setProgress(true, '正在连接商品页…');
  renderAll();

  /* 调试：?skeleton=1 只画骨架屏，不真采数据（用于截图/验收） */
  if (params.get('skeleton')) {
    setProgress(true, '正在采集第 1 页…');
    return;
  }

  TAB_ID = await resolveTab();
  if (!TAB_ID) {
    state.loading = false;
    setProgress(false);
    renderAll();
    toast('没找到已加载插件的商品详情页，请先打开淘宝/天猫/京东商品页再点「评价」', 'error');
    return;
  }
  try {
    await loadItem();
    renderAll();
  } catch (e) {
    toast(`读取商品信息失败：${e.message}`, 'error');
  }
  /* 打开就把所有页都拉回来（不再有「加载下一页 / 自动加载」这一套） */
  state.loading = false;
  await collectAll();
})();
