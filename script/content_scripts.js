/**
 * content_scripts.js —— 引导器
 * document_start 注入：判断平台 → 动态加载对应 adapter → 挂载面板
 */
(function () {
  console.log('[DTS Pro] content script start @', location.href);
  if (window.top !== window.self) return;
  if (window.__DTS_PRO_BOOTED__) return;
  window.__DTS_PRO_BOOTED__ = true;

  const RULES = [
    { key: 'taobao', test: (h) => /(^|\.)(detail|new-detail|chaoshi\.detail)\.tmall\.com$|^item\.taobao\.com$|^new-item\.taobao\.com$|^detail\.tmall\.hk$|^detail\.liangxinyao\.com$|^detail\.yao\.95095\.com$|^traveldetail\.fliggy\.com$/.test(h) },
    { key: 'jd', test: (h) => /^item\.jd\.com$|^item\.m\.jd\.com$|^npcitem\.jd\.hk$/.test(h) },
    { key: 'ali1688', test: (h) => /^detail\.1688\.com$|^m\.1688\.com$/.test(h) },
    { key: 'douyin', test: (h) => /^haohuo\.jinritemai\.com$|^fxg\.jinritemai\.com$|^buyin\.jinritemai\.com$|^(www|m)\.douyin\.com$/.test(h) },
    { key: 'pdd', test: (h) => /^pifa\.pinduoduo\.com$|^mobile\.pinduoduo\.com$|^m\.pinduoduo\.com$|yangkeduo\.com$/.test(h) }
  ];

  const host = location.hostname;
  let hit = RULES.find((r) => r.test(host));

  /* 供扩展独立页面（page/rates.html）远程调用采集 */
  const CURRENT = { adapter: null, hit: null };

  /* 在商品页内播放评价视频（评价视频走 alicdn 防盗链，只有同源 Referer 才放行） */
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

  /* 测试用假评价：只在 ?dts_test=xxx 的本地 fixture 页启用，方便验证下载筛选 */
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
            return reply({ ok: true, platform: CURRENT.hit && CURRENT.hit.key, url: location.href });
          }
          if (msg.action === 'DTS_ITEM') {
            const a = CURRENT.adapter;
            if (!a) return reply({ ok: false, error: '当前页面没有加载适配器' });
            const d = await a.extract();
            return reply({
              ok: true,
              item: {
                platform: d.platform || a.platformName || '',
                platformKey: a.platformKey || (CURRENT.hit && CURRENT.hit.key) || '',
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
            if (typeof testKey !== 'undefined' && testKey) return reply({ ok: true, ...fakeRates(msg.payload || {}) });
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
      return true; /* 异步 sendResponse */
    });
  };

  /* 调试/离线联调：?dts_test=jd|taobao|ali1688|douyin|pdd 强制注入对应适配器 */
  const testKey = new URLSearchParams(location.search).get('dts_test');
  if (!hit && testKey) {
    hit = RULES.find((r) => r.key === testKey) || null;
  }
  if (!hit) return;
  bindBridge();

  /* 仅商品详情类页面（排除列表页/首页，减少打扰） */
  const isDetailPage = () => {
    if (testKey) return true;
    if (hit.key === 'taobao') {
      return /detail\.tmall|item\.taobao|new-item|traveldetail/.test(host)
        ? /[?&](id|itemId)=\d+|\/item\/\d+/.test(location.href) || /detail\.tmall|item\.taobao/.test(host)
        : false;
    }
    if (hit.key === 'jd') return /\/\d+\.html/.test(location.pathname);
    if (hit.key === 'ali1688') return /\/offer\/\d+\.html/.test(location.pathname);
    if (hit.key === 'douyin') return /goods|product|detail|haohuo/.test(location.href);
    if (hit.key === 'pdd') return /goods|detail/.test(location.href);
    return true;
  };

  const waitDOM = () => new Promise((resolve) => {
    if (document.body) return resolve();
    const obs = new MutationObserver(() => {
      if (document.body) { obs.disconnect(); resolve(); }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => { try { obs.disconnect(); } catch (e) {} resolve(); }, 15000);
  });

  const boot = async () => {
    if (!isDetailPage()) {
      /* SPA 路由切换后再判断一次 */
      let last = location.href;
      setInterval(() => {
        if (location.href !== last) {
          last = location.href;
          if (isDetailPage() && !document.getElementById('dts_item')) boot();
        }
      }, 1500);
      return;
    }

    try {
      const adapterUrl = chrome.runtime.getURL(`source/adapters/${hit.key}.js`);
      const adapter = (await import(adapterUrl)).default;
      if (!adapter || typeof adapter.extract !== 'function') return;
      CURRENT.adapter = adapter;
      CURRENT.hit = hit;
      bindBridge();

      const uiUrl = chrome.runtime.getURL('source/ui/panel.js');
      const ui = await import(uiUrl);

      await waitDOM();
      ui.initToast();
      await ui.mountPanel(adapter);

      /* SPA 路由变化：销毁旧面板并重新采集 */
      let lastUrl = location.href;
      setInterval(() => {
        if (location.href !== lastUrl) {
          lastUrl = location.href;
          if (!isDetailPage()) {
            document.getElementById('dts_item')?.remove();
            return;
          }
          if (!document.getElementById('dts_item')) boot();
        }
      }, 1500);
    } catch (e) {
      console.warn('[DTS Pro] boot failed:', e);
    }
  };

  boot();
})();
