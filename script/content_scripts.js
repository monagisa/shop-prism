/**
 * content_scripts.js —— 引导器
 *
 * document_start 注入：查平台注册表 → 决定模式 → 挂面板
 *   detail  素材面板（主图 / 详情图 / SKU / 视频 / 评价）
 *   data    数据页面板（表格抓取 / 导出 CSV）
 *
 * 注册表来自 source/adapters/registry.js，是 43 个模块 host 规则的归一化结果。
 */
(function () {
  if (window.top !== window.self) return;
  if (window.__DTS_PRO_BOOTED__) return;
  window.__DTS_PRO_BOOTED__ = true;

  /* 不再做「站名白名单」预过滤——它会把 detail.liangxinyao.com、item.jingdonghealth.cn
     这类不带品牌词的域名挡掉。注册表本身只有 20KB，动态 import 一次成本可以忽略。 */
  const host = location.hostname;
  const CURRENT = { adapter: null, mod: null };

  /* ---------------- 评价视频播放（要走商品页 referer） ---------------- */
  const playVideoOverlay = (url) => {
    if (!url) return;
    const old = document.getElementById('dts_play_mask');
    if (old) old.remove();
    const mask = document.createElement('div');
    mask.id = 'dts_play_mask';
    mask.style.cssText =
      'position:fixed;inset:0;z-index:2147483600;background:rgba(6,9,16,.86);display:flex;align-items:center;justify-content:center;';
    const box = document.createElement('div');
    box.className = 'dv-box';
    box.style.cssText = 'position:relative;';
    const v = document.createElement('video');
    v.controls = true;
    v.autoplay = true;
    v.playsInline = true;
    v.style.cssText = 'display:block;max-width:78vw;max-height:82vh;border-radius:8px;background:#000;';
    const close = document.createElement('span');
    close.className = 'dv-close';
    close.textContent = '✕';
    close.style.cssText =
      'position:absolute;top:-34px;right:-2px;width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;display:flex;align-items:center;justify-content:center;font-size:15px;cursor:pointer;';
    box.appendChild(v);
    box.appendChild(close);
    mask.appendChild(box);
    const done = () => {
      try {
        v.pause();
        v.removeAttribute('src');
      } catch (e) {}
      mask.remove();
      try {
        chrome.runtime.sendMessage({ action: 'DTS_PLAY_DONE' }, () => void chrome.runtime.lastError);
      } catch (e) {}
    };
    mask.addEventListener('click', (e) => {
      if (e.target === mask || e.target === close) done();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done();
    });
    document.body.appendChild(mask);
    v.src = url;
    v.load();
    v.play().catch(() => {
      v.muted = true;
      v.play().catch(() => {});
    });
  };

  /* ---------------- 测试用假评价（?dts_test=xxx 的本地页） ---------------- */
  const fakeRates = (p) => {
    const pageNo = Number(p.pageNo) || 1;
    const pageSize = Number(p.pageSize) || 20;
    const SKUS = [
      '【50cm宽*长3米】纯白色⭐【特厚-5MM】',
      '【100cm宽*长5米】米黄色⭐【超厚-9MM】',
      '【50cm宽*长10米】清新蓝⭐【特厚-5MM】',
      '【100cm宽*长3米】高雅灰⭐【超厚-9MM】'
    ];
    const TYPES = ['good', 'good', 'good', 'mid', 'good', 'bad', 'none', 'good'];
    const IMG = (i) => `${location.origin}/img/s${i % 6}.png`;
    const all = [];
    for (let i = 0; i < 60; i++) {
      const d = new Date(Date.now() - (i * 2 + (i % 5)) * 86400000);
      const pics = i % 3 === 0 ? [IMG(i), IMG(i + 1)] : i % 3 === 1 ? [IMG(i + 2)] : [];
      all.push({
        id: `fake-${i}`,
        nick: `买家***${i}`,
        time: d.toISOString().slice(0, 10),
        sku: SKUS[i % SKUS.length],
        type: TYPES[i % TYPES.length],
        content: `这是第 ${i + 1} 条测试评价，用来验证按 SKU、按类型、按时间的筛选与下载。`,
        pics,
        video: i % 7 === 0 ? `${location.origin}/img/video.mp4` : '',
        videoCover: i % 7 === 0 ? IMG(i) : '',
        useful: i % 9,
        reply: i % 11 === 0 ? '感谢支持' : ''
      });
    }
    const start = (pageNo - 1) * pageSize;
    return {
      list: all.slice(start, start + pageSize),
      stat: { total: all.length, totalPage: Math.ceil(all.length / pageSize), hasNext: start + pageSize < all.length }
    };
  };

  /* ---------------- 与扩展页面（page/rates.html）的桥 ---------------- */
  let bridgeBound = false;
  const bindBridge = () => {
    if (bridgeBound) return;
    bridgeBound = true;
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (!msg || !/^DTS_/.test(msg.action || '')) return;
      const reply = (p) => sendResponse(p);
      (async () => {
        try {
          if (msg.action === 'DTS_PING') {
            const m = CURRENT.mod;
            const root = document.getElementById('dts_item');
            return reply({
              ok: true,
              platform: (m && m.adapter) || '',
              module: (m && m.name) || '',
              mode: (m && m.mode) || '',
              mounted: !!root && !root.hidden,
              collapsed: !!root && !!root.hidden,
              detail: CURRENT.adapter ? isDetailPage() : false,
              url: location.href
            });
          }
          /* popup 里的「打开面板」：列表页被收起/关掉后从外部叫回来 */
          if (msg.action === 'DTS_OPEN_LIST') {
            const m = CURRENT.mod;
            if (!m || m.mode !== 'list') return reply({ ok: false, error: '当前页不是商品列表页' });
            await mountList(m);
            return reply({ ok: true });
          }
          if (msg.action === 'DTS_ITEM') {
            const a = CURRENT.adapter;
            if (!a) return reply({ ok: false, error: '当前页面没有加载适配器' });
            const d = await a.extract();
            return reply({
              ok: true,
              item: {
                platform: d.platform || a.platformName || '',
                platformKey: a.platformKey || a.key || '',
                itemId: d.itemId || '',
                title: d.title || '',
                shopName: d.shopName || '',
                price: d.price || '',
                category: d.category || '',
                url: location.href,
                skus: (d.skus || []).map((s) => s.name).filter(Boolean),
                extra: d.extra || {},
                images: (d.images || []).slice(0, 40)
              }
            });
          }
          if (msg.action === 'DTS_PROPS') {
            const { callPage } = await import(chrome.runtime.getURL('source/core/util.js'));
            const r = await callPage('pageData', null, 8000);
            const res = r && r.ok ? r.data : null;
            const props = (res && res.sku && res.sku.propNames) || [];
            return reply({ ok: !!res, props, sku: (res && res.sku) || null });
          }
          if (msg.action === 'DTS_RATES') {
            if (testKey) return reply({ ok: true, ...fakeRates(msg.payload || {}) });
            const a = CURRENT.adapter;
            if (!a) return reply({ ok: false, error: '当前页面没有加载适配器' });
            const { makeRateFetcher } = await import(chrome.runtime.getURL('source/core/rate.js'));
            const fetchRates = makeRateFetcher(a);
            const p = msg.payload || {};
            const itemId = p.itemId || (await a.extract()).itemId;
            const r = await fetchRates({
              itemId,
              pageNo: p.pageNo || 1,
              pageSize: p.pageSize || 20,
              rateType: p.rateType || '',
              hasMedia: !!p.hasMedia
            });
            return reply({ ok: true, list: r.list, stat: r.stat });
          }
          if (msg.action === 'DTS_PLAY_VIDEO') {
            playVideoOverlay(msg.url);
            return reply({ ok: true });
          }
          return reply({ ok: false, error: `未知 action: ${msg.action}` });
        } catch (e) {
          return reply({ ok: false, error: String((e && e.message) || e) });
        }
      })();
      return true;
    });
  };

  /* ---------------- 详情页判定 ---------------- */
  const DETAIL_GATE = {
    taobao: () => /[?&](id|itemId|item_id)=\d{6,}/.test(location.href)
      || /\/item\/\d{6,}/.test(location.pathname)
      || /(^|\.)detail\.(tmall\.com|tmall\.hk|liangxinyao\.com|yao\.95095\.com)$|^traveldetail\./.test(host),
    jd: () => /\/\d{6,}\.html$/i.test(location.pathname)
      || /\/product\/\d{6,}/i.test(location.pathname)
      || /[?&](sku|wareId|productId)=\d{6,}/i.test(location.search),
    ali1688: () => /\/offer\/\d+\.html$/.test(location.pathname),
    douyin: () => /^haohuo\./.test(host)
      || /\/goods\/|\/product\/|\/shop\/|[?&](goods_id|product_id)=\d+/.test(location.href),
    pdd: () => /[?&](goods_id|goodsId|gid)=\d+/.test(location.href)
      || /\/goods(\/|\.html)|\/goods_detail/.test(location.href),
    xhs: () => /goods/.test(location.href),
    amazon: () => /\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}/i.test(location.pathname),
    intl: () => true
  };
  const isDetailPage = () => {
    if (testKey) return true;
    const a = CURRENT.adapter;
    if (!a) return false;
    const f = DETAIL_GATE[a.key || a.platformKey];
    return f ? f() : true;
  };

  /* ---------------- 失败提示 ---------------- */
  const mountFailHint = (msg) => {
    try {
      if (document.getElementById('sp_fail_hint')) return;
      const el = document.createElement('div');
      el.id = 'sp_fail_hint';
      el.style.cssText = [
        'position:fixed', 'left:16px', 'bottom:16px', 'z-index:2147483000',
        'max-width:min(420px,80vw)', 'padding:9px 12px',
        'background:#1b1f27', 'color:#fff', 'border-radius:8px',
        'font:12px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
        'box-shadow:0 6px 20px rgba(0,0,0,.28)', 'cursor:pointer'
      ].join(';');
      el.textContent = `ShopPrism：${msg}（点此关闭）`;
      el.addEventListener('click', () => el.remove());
      (document.body || document.documentElement).appendChild(el);
      setTimeout(() => { try { el.remove(); } catch (e) {} }, 12000);
    } catch (e) { /* ignore */ }
  };

  const waitDOM = () => new Promise((resolve) => {
    if (document.body) return resolve();
    const obs = new MutationObserver(() => {
      if (document.body) { obs.disconnect(); resolve(); }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => { try { obs.disconnect(); } catch (e) {} resolve(); }, 15000);
  });

  /* ---------------- 启动 ---------------- */
  const testKey = new URLSearchParams(location.search).get('dts_test');

  const mountData = async (mod) => {
    await waitDOM();
    const { mountDataPanel } = await import(chrome.runtime.getURL('source/ui/datapanel.js'));
    mountDataPanel(mod);
  };

  /* 列表页（搜索页 / 店铺页 / 类目页）：商品不是 <table>，走卡片扫描 */
  const mountList = async (mod) => {
    await waitDOM();
    const { mountListPanel } = await import(chrome.runtime.getURL('source/ui/listpanel.js'));
    mountListPanel(mod);
  };

  const mountDetail = async (mod) => {
    let adapter = null;
    try {
      adapter = (await import(chrome.runtime.getURL(`source/adapters/${mod.adapter}.js`))).default;
    } catch (e) {
      console.error('[ShopPrism] 适配器加载失败:', mod.adapter, e);
      mountFailHint(`${mod.adapter} 适配器加载失败，右侧面板无法启动`);
      return;
    }
    if (!adapter || typeof adapter.extract !== 'function') {
      mountFailHint(`${mod.adapter} 适配器格式不正确`);
      return;
    }

    /* 抖音网页端不给商品数据：详情页一律是「请使用抖音APP扫码」的引导页，
       旧版 item2 页面已下线。这种情况直接给一条说明，不要挂一个全是「—」的空面板，
       否则用户会以为是插件坏了。 */
    if ((adapter.key || adapter.platformKey) === 'douyin') {
      await waitDOM();
      const bad = /请使用抖音APP扫码|检测到当前环境存在安全风险|页面已下线|当前页面版本过低/;
      let txt = '';
      /* 抖音是 SPA，扫码引导文案要等 JS 渲染完才出现，最多等 6 秒 */
      for (let i = 0; i < 12; i++) {
        txt = (document.body && document.body.innerText) || '';
        if (bad.test(txt)) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      if (bad.test(txt)) {
        mountFailHint('抖音网页版商品详情已下线（官方只在手机 APP 内展示），本插件在抖音不采集。需要素材请用手机 APP 另存。');
        return;
      }
    }

    CURRENT.adapter = adapter;
    CURRENT.mod = mod;
    bindBridge();

    try {
      const ui = await import(chrome.runtime.getURL('source/ui/panel.js'));
      await waitDOM();
      ui.initToast();
      await ui.mountPanel(adapter);

      /* 很多平台（1688 / 拼多多 / 京东新版）是异步渲染，面板挂载时画廊还没出来。
         这里补两次静默重采，用户什么都不用点。 */
      [3500, 8500].forEach((ms) => {
        setTimeout(() => {
          if (!document.getElementById('dts_item')) return;
          try { window.dispatchEvent(new CustomEvent('dts-desc-ready')); } catch (e) {}
        }, ms);
      });
    } catch (e) {
      console.error('[ShopPrism] 面板挂载失败:', e);
      mountFailHint(`面板挂载失败：${(e && e.message) || e}`);
    }
  };

  const isContextValid = () => {
    try {
      return !!(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id && typeof chrome.runtime.getURL === 'function');
    } catch (e) {
      return false;
    }
  };
  const isInvalidCtxErr = (e) => /Extension context invalidated|reading 'getURL'/i.test(String((e && e.message) || e || ''));

  let spaTimer = null;
  const stopSpaWatch = () => {
    if (spaTimer) {
      clearInterval(spaTimer);
      spaTimer = null;
    }
  };
  const startSpaWatch = () => {
    if (spaTimer || !isContextValid()) return;
    let last = location.href;
    spaTimer = setInterval(() => {
      if (!isContextValid()) {
        stopSpaWatch();
        return;
      }
      if (location.href !== last) {
        last = location.href;
        if (!document.getElementById('dts_item')) boot();
      }
    }, 1500);
  };

  const boot = async () => {
    /* 扩展重新加载后旧标签页的 content script 上下文会失效，直接静默退出并清理定时器 */
    if (!isContextValid()) {
      stopSpaWatch();
      return;
    }

    /* ?sp_data=1 强制在当前页开数据页面板（任意页面都能用，也方便调试） */
    const forceData = new URLSearchParams(location.search).get('sp_data');
    if (forceData) {
      await waitDOM();
      if (!isContextValid()) return;
      CURRENT.mod = { name: 'data_page', mode: 'data', adapter: null };
      bindBridge();
      await mountData(CURRENT.mod);
      return;
    }

    let mod = null;
    try {
      const { resolveModule } = await import(chrome.runtime.getURL('source/adapters/registry.js'));
      mod = resolveModule(location.href);
    } catch (e) {
      if (!isContextValid() || isInvalidCtxErr(e)) {
        stopSpaWatch();
        return;
      }
      console.warn('[ShopPrism] 注册表加载失败:', e);
    }

    /* ?dts_test=jd|taobao|ali1688|douyin|pdd 强制指定适配器（离线联调用） */
    if (testKey) mod = { name: `test_${testKey}`, mode: 'detail', adapter: testKey };

    if (!mod || mod.mode === 'off') {
      /* SPA 路由变化后再判一次（全局只保留一个定时器，避免指数级重复创建） */
      startSpaWatch();
      return;
    }

    stopSpaWatch();

    if (mod.mode === 'data') {
      CURRENT.mod = mod;
      bindBridge();
      await mountData(mod);
      return;
    }

    if (mod.mode === 'list') {
      CURRENT.mod = mod;
      bindBridge();
      await mountList(mod);
      return;
    }

    /* detail 模式：不是详情页时，支持列表扫描的电商站切到列表聚合面板，其余退化成数据页 */
    await waitDOM();
    if (!isContextValid()) return;
    if (!testKey && DETAIL_GATE[mod.adapter] && !DETAIL_GATE[mod.adapter]()) {
      const listAdapters = new Set(['pdd', 'ali1688', 'jd', 'taobao', 'amazon']);
      if (listAdapters.has(mod.adapter)) {
        CURRENT.mod = { name: mod.name, mode: 'list', adapter: 'list' };
        bindBridge();
        await mountList(CURRENT.mod);
        return;
      }
      CURRENT.mod = { name: mod.name, mode: 'data', adapter: null };
      bindBridge();
      await mountData(CURRENT.mod);
      return;
    }

    await mountDetail(mod);
  };

  /* 「同款货源」按钮：21 组规则挂载。
     与面板完全独立，失败不影响采集。document_start 时 body 还没建好，必须等 DOM ready。 */
  const mountSimilar = async () => {
    if (!isContextValid()) return;
    try {
      const { watchSimilar } = await import(chrome.runtime.getURL('source/adapters/similar.js'));
      watchSimilar();
    } catch (e) { /* 同款按钮失败不影响面板 */ }
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountSimilar, { once: true });
  } else {
    mountSimilar();
  }

  boot().catch((e) => {
    if (!isContextValid() || isInvalidCtxErr(e)) return;
    console.warn('[ShopPrism] boot failed:', e);
  });
})();
