/**
 * page/xhs.js —— 小红书商城接口的主世界桥（MAIN world）
 *
 * 小红书的商品数据不在 DOM 里，而在商城接口：
 *   GET https://mall.xiaohongshu.com/api/store/jpd/edith/detail/h5/toc?version=0.0.5&item_id=<id>
 *   GET https://mall.xiaohongshu.com/api/store/jpd/edith/detail/h5/toc/variant?item_id=<id>&…
 *
 * 这个接口有两个前置条件，只有页面主世界能满足：
 *   1. 必须带 X-t / X-s 签名头，签名由页面的 window._webmsxyw(path) 算
 *      （未登录时该函数也存在，实测可用）
 *   2. 是跨域请求（www.xiaohongshu.com → mall.xiaohongshu.com），且要带 cookie
 *
 * 所以这里一次做完「签名 → fetch → 回 JSON」，content script 只负责传 path。
 * 实测：假 ID 返回 {"error_code":602,"msg":"item not found"}，说明接口不要求登录。
 */
(function () {
  if (window.__SP_XHS_BRIDGE__) return;
  window.__SP_XHS_BRIDGE__ = true;

  const API_HOST = 'https://mall.xiaohongshu.com';

  const reply = (id, ok, data, error) => {
    try {
      window.postMessage({ from: 'dts_pro_page', id, ok, data, error }, '*');
    } catch (e) { /* ignore */ }
  };

  /**
   * 取签名头。
   * _webmsxyw 是页面注入的签名函数，签名对象是「路径 + query」整串。
   * 它初始化有延迟，面板挂载瞬间可能还拿不到，所以轮询等待。
   */
  const sign = async (path, ms = 8000) => {
    const start = Date.now();
    let last = 'no-sign-fn';
    while (Date.now() - start < ms) {
      const fn = typeof window._webmsxyw === 'function' ? window._webmsxyw
        : (typeof window.encrypt_sign === 'function' ? window.encrypt_sign : null);
      if (fn) {
        try {
          let r = fn(path);
          if (r && typeof r.then === 'function') r = await r;
          const t = r && (r['X-t'] || r['x-t']);
          const s = r && (r['X-s'] || r['x-s']);
          if (t && s) return { 'X-t': t, 'X-s': s };
          last = 'empty-sign';
        } catch (e) {
          last = String((e && e.message) || e).slice(0, 60);
        }
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(last || 'sign-timeout');
  };

  window.addEventListener('message', async (ev) => {
    const m = ev.data;
    if (!m || m.from !== 'dts_pro_cs' || m.type !== 'xhsApi') return;

    const path = m.payload && m.payload.path;
    try {
      if (!path || path[0] !== '/') throw new Error('bad-path');

      const headers = Object.assign(
        { accept: 'application/json, text/plain, */*', 'Detail-Host': location.origin },
        await sign(path)
      );

      const r = await fetch(API_HOST + path, {
        method: 'GET',
        mode: 'cors',
        credentials: 'include',
        referrer: location.origin + '/',
        headers
      });

      const text = await r.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        throw new Error('not-json');
      }
      if (!r.ok) throw new Error('http-' + r.status);
      /* 接口的业务错误用 success:false 表达，抛出来让适配器退回 DOM */
      if (data && data.success === false) throw new Error(data.msg || ('code-' + data.error_code));

      reply(m.id, true, data);
    } catch (e) {
      reply(m.id, false, null, String((e && e.message) || e).slice(0, 120));
    }
  });
})();
