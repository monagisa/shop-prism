/**
 * page/jd.js —— 京东详情页的主世界桥（MAIN world）
 *
 * 京东的接口签名 h5st 只能由页面自己的 `window.PSign` 算（京东风控 SDK），
 * 隔离世界的 content script 拿不到。这里把签名能力暴露给 content script：
 *
 *   content script  --postMessage(jdSign)-->  本文件（主世界）
 *                                            window.PSign.sign({appid,functionId,body,t,…})
 *   content script  <--postMessage(h5st)----
 *
 * 拿到 h5st 后，实际请求走 background 的 FetchRequest（带 referer + cookie），
 * 这样不用改页面的 fetch，也不受 CORS 限制。
 */
(function () {
  if (window.__SP_JD_BRIDGE__) return;
  window.__SP_JD_BRIDGE__ = true;

  const reply = (id, ok, data, error) => {
    try {
      window.postMessage({ from: 'dts_pro_page', id, ok, data, error }, '*');
    } catch (e) { /* ignore */ }
  };

  const getPSign = () => {
    const p = window.PSign;
    return p && typeof p.sign === 'function' ? p : null;
  };

  /** 京东风控 SDK 是异步加载的，等一会儿。
      实测面板挂载时（页面刚起 1~2 秒）PSign 往往还没就绪，8 秒偏紧，放宽到 15 秒。 */
  const waitPSign = async (ms = 8000) => {
    const start = Date.now();
    let p = getPSign();
    while (!p && Date.now() - start < ms) {
      await new Promise((r) => setTimeout(r, 150));
      p = getPSign();
    }
    return p;
  };

  const sha256 = async (s) => {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  };

  /** 单次签名：拿不到 h5st 就返回空串（不抛错，交给外层重试） */
  const signOnce = (P, plain) => new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v || ''); };
    const timer = setTimeout(() => finish(''), 2500);
    try {
      Promise.resolve(P.sign(plain)).then(
        /* 正常回 {h5st:'…'}；个别版本直接回字符串 */
        (r) => {
          clearTimeout(timer);
          finish((r && r.h5st) || (typeof r === 'string' ? r : ''));
        },
        (e) => {
          clearTimeout(timer);
          finish('');
        }
      );
    } catch (e) {
      clearTimeout(timer);
      finish('');
    }
  });

  /** 与店透视一致：body 先做 SHA256，再交给 PSign.sign。
      关键差异：店透视只在「页面已经跑了很久」时才调它，所以一次就成。
      我们是在面板挂载瞬间调（页面刚起 1~2 秒），这时 PSign 对象已存在、
      sign 也是函数，但内部还没初始化完，调下去会静默回空。
      所以这里必须重试，而不是拿到空就认输。 */
  const sign = async (payload) => {
    const P = await waitPSign();
    if (!P) throw new Error('no-PSign');
    const o = Object.assign({}, payload || {});
    if (typeof o.body === 'string' && o.body) o.body = await sha256(o.body);
    const plain = JSON.parse(JSON.stringify(o));

    let h5st = '';
    for (let i = 0; i < 6 && !h5st; i++) {
      h5st = await signOnce(P, plain);
      if (h5st) break;
      /* PSign 未初始化完时回空，隔 700ms 再来 */
      await new Promise((r) => setTimeout(r, 700));
    }
    if (!h5st) throw new Error('no-h5st');
    return h5st;
  };

  /** 京东把设备指纹放在 window.getJsToken 里，接口要带 x-api-eid-token */
  const getEidToken = (ms = 1500) => new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v || ''); } };
    setTimeout(() => finish(''), ms);
    try {
      if (typeof window.getJsToken !== 'function') return finish('');
      window.getJsToken((r) => finish(r && (r.jsToken || r)));
    } catch (e) {
      finish('');
    }
  });

  window.addEventListener('message', async function (ev) {
    const m = ev.data;
    if (!m || m.from !== 'dts_pro_cs' || !m.id) return;

    if (m.type === 'jdPing') {
      return reply(m.id, true, { hasPSign: !!getPSign(), href: location.href });
    }

    if (m.type === 'jdSign') {
      try {
        const h5st = await sign(m.payload);
        const eidToken = await getEidToken();
        return reply(m.id, true, { h5st, eidToken });
      } catch (e) {
        return reply(m.id, false, null, String((e && e.message) || e));
      }
    }
  });
})();
