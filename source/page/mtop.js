/**
 * page/mtop.js —— 注入到页面主世界（MAIN world）的桥
 *
 * 淘宝/天猫详情页把 mtop 请求能力放在 `window.lib.mtop`，它自带签名（sign/h5 token），
 * 只有页面主世界能访问。隔离世界的 content script 通过 window.postMessage 请求它代发，
 * 于是「商品详情图」不必滚动页面触发懒加载，一次接口就能拿全 —— 这才是"点一下全部下载"。
 */
(function () {
  if (window.__DTS_PRO_BRIDGE__) return;
  window.__DTS_PRO_BRIDGE__ = true;

  const reply = (id, ok, data, error) => {
    try {
      window.postMessage({ from: 'dts_pro_page', id, ok, data, error }, '*');
    } catch (e) {
      /* ignore */
    }
  };

  const getMtop = () => {
    const lib = window.lib;
    if (lib && lib.mtop && typeof lib.mtop.request === 'function') return lib.mtop;
    return null;
  };

  /* 被动记录页面自身发起的「问大家」mtop 回包（纯只读观察，不改动任何请求与返回值） */
  const qaCache = [];
  const QA_API_RE = /ask|question|wendajia|social\.feed/i;
  const recordQaPayload = (api, res) => {
    try {
      if (!api || !QA_API_RE.test(String(api)) || !res) return;
      qaCache.push({ api: String(api), ts: Date.now(), data: res });
      if (qaCache.length > 20) qaCache.shift();
    } catch (e) { /* ignore */ }
  };

  const hookMtopOnce = () => {
    const m = getMtop();
    if (!m || m.__dtsQaHooked) return;
    m.__dtsQaHooked = true;
    const orig = m.request;
    m.request = function (opts, onOk, onErr) {
      const api = opts && opts.api;
      const watch = api && QA_API_RE.test(String(api));
      const wrappedOk = watch && typeof onOk === 'function'
        ? function (res) { recordQaPayload(api, res); return onOk.apply(this, arguments); }
        : onOk;
      const ret = orig.call(this, opts, wrappedOk, onErr);
      if (watch && ret && typeof ret.then === 'function') {
        ret.then((res) => recordQaPayload(api, res), () => {});
      }
      return ret;
    };
  };
  hookMtopOnce();
  setTimeout(hookMtopOnce, 1200);
  setTimeout(hookMtopOnce, 3500);

  /** 页面刚打开时 lib.mtop 还没挂上，等一会儿再发 */
  const waitMtop = async (ms = 10000) => {
    const start = Date.now();
    let m = getMtop();
    while (!m && Date.now() - start < ms) {
      await new Promise((r) => setTimeout(r, 200));
      m = getMtop();
    }
    if (m) hookMtopOnce();
    return m;
  };

  /** 从任意嵌套对象（含 apiStack JSON 字符串）中提取「问大家」问题、回答和标签 */
  const extractAskFromObj = (root, outQ, outTags, seenQ, seenTag) => {
    const visited = new WeakSet();
    const parseAnsCount = (v) => {
      if (typeof v === 'number' && isFinite(v)) return v;
      const m = String(v || '').match(/(\d+)/);
      return m ? Number(m[1]) : 0;
    };
    const pushAnswer = (arr, a) => {
      if (!a) return;
      if (typeof a === 'string') {
        const txt = a.trim();
        if (txt) arr.push({ content: txt, nick: '', time: '' });
        return;
      }
      if (typeof a === 'object') {
        const txt = String(a.content || a.answerText || a.text || a.desc || a.firstAnswer || '').trim();
        if (!txt) return;
        arr.push({
          content: txt,
          nick: String(a.userNick || a.nick || a.authorName || a.userName || '').trim(),
          time: String(a.gmtCreate || a.createTime || a.time || a.date || '').trim()
        });
      }
    };
    const pushQuestion = (row) => {
      if (!row || typeof row !== 'object') return;
      const q = (row.question && typeof row.question === 'object') ? row.question
        : (row.ask && typeof row.ask === 'object') ? row.ask
          : row;
      const rawTitle = q.askText || q.questionText || q.question || q.askTitle || row.askText || row.questionText || '';
      const fallbackTitle = (!rawTitle && (q.answerCount != null || q.answerCountText || q.firstAnswer || q.answers || q.answerList || row.answers || row.answerList))
        ? (q.title || q.content || q.text || '')
        : '';
      const title = String(rawTitle || fallbackTitle || '').trim();
      if (!title || title.length < 2 || /^(问大家|查看全部|全部提问|去提问)/.test(title)) return;

      const answers = [];
      const ansArr = row.answers || row.answerList || q.answers || q.answerList || row.replyList || q.replyList;
      if (Array.isArray(ansArr)) ansArr.forEach((a) => pushAnswer(answers, a));
      pushAnswer(answers, row.firstAnswer || q.firstAnswer || row.bestAnswer || q.bestAnswer);

      const dedupAns = [];
      const ansSet = new Set();
      answers.forEach((a) => {
        if (a.content && !ansSet.has(a.content)) {
          ansSet.add(a.content);
          dedupAns.push(a);
        }
      });

      const key = title.replace(/\s+/g, '');
      const existing = seenQ.get(key);
      if (existing) {
        dedupAns.forEach((a) => {
          if (!existing.answers.some((x) => x.content === a.content)) existing.answers.push(a);
        });
        const cnt = parseAnsCount(q.answerCount ?? q.answerCountText ?? row.answerCount ?? row.answerCountText);
        if (cnt > existing.answerCount) existing.answerCount = cnt;
        return;
      }

      const item = {
        id: String(q.topicId || q.questionId || q.askId || q.id || `p_${outQ.length}`),
        question: title,
        askTime: String(q.gmtCreate || q.createTime || q.time || row.gmtCreate || '').trim(),
        answerCount: parseAnsCount(q.answerCount ?? q.answerCountText ?? row.answerCount ?? row.answerCountText) || dedupAns.length,
        answers: dedupAns
      };
      seenQ.set(key, item);
      outQ.push(item);
    };

    const walk = (node, depth, inAskCtx) => {
      if (!node || depth > 11) return;
      if (typeof node === 'string') {
        if (node.length > 20 && node[0] === '{' && /askAll|askAround|askText|modelList|questionList/i.test(node)) {
          try { walk(JSON.parse(node), depth + 1, inAskCtx); } catch (e) { /* ignore */ }
        }
        return;
      }
      if (typeof node !== 'object') return;
      if (visited.has(node)) return;
      visited.add(node);

      if (Array.isArray(node)) {
        for (let i = 0; i < node.length && i < 120; i++) {
          const el = node[i];
          if (inAskCtx && el && typeof el === 'object') pushQuestion(el);
          walk(el, depth + 1, inAskCtx);
        }
        return;
      }

      if (inAskCtx || node.askText || node.questionText) {
        pushQuestion(node);
      }

      for (const k of Object.keys(node)) {
        const v = node[k];
        if (!v) continue;
        if (inAskCtx && /^(tags|tagList|askTags)$/i.test(k) && Array.isArray(v)) {
          v.forEach((t) => {
            const name = typeof t === 'string' ? t : (t && (t.tagName || t.name || t.title));
            if (name && !seenTag.has(String(name))) {
              seenTag.add(String(name));
              outTags.push(String(name));
            }
          });
          continue;
        }
        const nextAsk = inAskCtx || /askAll|askAround|askVO|askList|questionList|wendajia|askModule/i.test(k);
        if (nextAsk || /^(loaderData|home|data|res|componentsVO|rateVO|rate|apiStack|value|modules|modelList|cards|list|result|feeds)$/i.test(k)) {
          walk(v, depth + 1, nextAsk);
        }
      }
    };

    walk(root, 0, false);
  };

  const readAskData = () => {
    const questions = [];
    const tags = [];
    const seenQ = new Map();
    const seenTag = new Set();

    qaCache.forEach((entry) => extractAskFromObj(entry.data, questions, tags, seenQ, seenTag));
    [
      window.__ICE_APP_CONTEXT__,
      window.__INIT_DATA__,
      window._DATA_Detail,
      window.__INITIAL_STATE__
    ].forEach((src) => {
      if (src) extractAskFromObj(src, questions, tags, seenQ, seenTag);
    });

    return {
      questions,
      tags,
      cachedApiCount: qaCache.length
    };
  };

  /** 页面内嵌的商品数据（隔离世界看不到 window.__ICE_APP_CONTEXT__，只能让主世界代取）
   *  只挑面板要显示的字段回传，别把几十 KB 的整包数据搬过去 */
  const readPageData = () => {
    const c = window.__ICE_APP_CONTEXT__;
    const res = c && c.loaderData && c.loaderData.home && c.loaderData.home.data && c.loaderData.home.data.res;
    if (!res) return null;
    const seller = res.seller || {};
    const cvo = res.componentsVO || {};
    const rate = cvo.rateVO || {};
    const card = cvo.storeCardVO || {};
    const price = cvo.priceVO && cvo.priceVO.price ? cvo.priceVO.price : {};
    const delivery = cvo.deliveryVO || {};
    const skuBase = res.skuBase || {};
    const skuCore = res.skuCore || {};
    const sku2info = skuCore.sku2info || {};
    const item = res.item || {};
    const pickKeys = (o) => Object.keys(o || {}).slice(0, 40);

    const propValMap = {};
    (skuBase.props || []).forEach((p) => {
      (p.values || []).forEach((v) => {
        propValMap[`${p.pid}:${v.vid}`] = {
          propName: p.name || '',
          valName: v.name || '',
          image: v.image || v.imageUrl || ''
        };
      });
    });
    const skuDetails = (Array.isArray(skuBase.skus) ? skuBase.skus : []).slice(0, 300).map((s) => {
      const info = sku2info[String(s.skuId)] || {};
      const parts = String(s.propPath || '').split(';').filter(Boolean);
      const specNames = [];
      let image = '';
      parts.forEach((pair) => {
        const hit = propValMap[pair];
        if (hit) {
          specNames.push(hit.propName ? `${hit.propName}:${hit.valName}` : hit.valName);
          if (!image && hit.image) image = hit.image;
        }
      });
      const pObj = info.price || {};
      const subObj = info.subPrice || {};
      return {
        skuId: String(s.skuId || ''),
        specs: specNames.join(' / '),
        price: String(pObj.priceText || pObj.priceMoney || '').trim(),
        promoPrice: String(subObj.priceText || '').trim(),
        stock: info.quantity != null ? String(info.quantity) : '',
        imageUrl: image
      };
    });
    const pickProps = () => {
      const out = [];
      const seen = new Set();
      const push = (k, v) => {
        const kk = String(k || '').trim();
        const vv = String(v == null ? '' : v).trim();
        if (!kk || !vv || seen.has(kk)) return;
        seen.add(kk);
        out.push({ name: kk, value: vv });
      };
      const extInfos = cvo.extensionInfoVO && cvo.extensionInfoVO.infos;
      if (Array.isArray(extInfos)) {
        extInfos.forEach((g) => {
          if (g && Array.isArray(g.items)) {
            g.items.forEach((it) => {
              if (it && it.title) push(it.title, Array.isArray(it.text) ? it.text.join(' ') : (it.text || it.value || ''));
            });
          } else if (g && g.title && (g.text || g.value)) {
            push(g.title, Array.isArray(g.text) ? g.text.join(' ') : (g.text || g.value));
          }
        });
      }
      const gp = res.props && res.props.groupProps;
      if (Array.isArray(gp)) {
        gp.forEach((grp) => {
          if (!grp || typeof grp !== 'object') return;
          Object.values(grp).forEach((arr) => {
            if (!Array.isArray(arr)) return;
            arr.forEach((pair) => {
              if (pair && typeof pair === 'object') {
                Object.entries(pair).forEach(([k, v]) => push(k, v));
              }
            });
          });
        });
      }
      return out.slice(0, 60);
    };
    return {
      item: {
        itemId: item.itemId, title: item.title, spuId: item.spuId,
        sold: item.vagueSellCount, commentCount: (res.componentsVO && res.componentsVO.rateVO && res.componentsVO.rateVO.totalCount) || '',
        categoryId: item.categoryId || '', rootCategoryId: item.rootCategoryId || '',
        categoryName: item.categoryName || item.catName || '',
        rootCategoryName: item.rootCategoryName || '',
        images: Array.isArray(item.images) ? item.images.slice(0, 30) : []
      },
      props: pickProps(),
      seller: {
        sellerNick: seller.sellerNick, shopName: seller.shopName,
        pcShopUrl: seller.pcShopUrl, sellerId: seller.sellerId, sellerType: seller.sellerType
      },
      rate: { totalCount: rate.totalCount, favorableRate: rate.favorableRate, keywords: (rate.keywords || []).slice(0, 8) },
      card: {
        starNum: card.starNum, creditLevel: card.creditLevel, sellerType: card.sellerType,
        shopUrl: card.shopUrl, shopName: card.shopName, shopIcon: card.shopIcon,
        overallScore: card.overallScore,
        evaluates: (card.evaluates || []).slice(0, 4).map((e) => ({ title: e.title, score: e.score })),
        labels: (card.labelList || []).slice(0, 6).map((l) => ({ contentDesc: l.contentDesc }))
      },
      price: { priceText: price.priceText, priceDesc: price.priceDesc, priceTitle: price.priceTitle },
      delivery: { deliveryFromAddr: delivery.deliveryFromAddr, freight: delivery.freight },
      crumbs: (() => {
        const sels = ['[class*="crumbs"] a', '[class*="Crumbs"] a', '[class*="Crumb"] a',
          '[class*="breadcrumb"] a', '[class*="Breadcrumb"] a', '#J_CrumbSlideCon a'];
        for (const s of sels) {
          const arr = Array.from(document.querySelectorAll(s))
            .map((e) => (e.innerText || '').trim()).filter(Boolean);
          if (arr.length > 1) return arr.slice(0, 6);
        }
        return [];
      })(),
      sku: {
        propNames: (skuBase.props || []).map((p) => `${p.name}(${(p.values || []).length})`),
        count: Array.isArray(skuBase.skus) ? skuBase.skus.length : 0,
        details: skuDetails
      },
      cvoKeys: pickKeys(cvo),
      resKeys: pickKeys(res)
    };
  };

  window.addEventListener('message', async function (ev) {
    // 注意：跨世界（isolated ↔ main）时 ev.source 不一定是本世界的 window，不能用来过滤
    const m = ev.data;
    if (!m || m.from !== 'dts_pro_cs' || !m.id) return;

    if (m.type === 'ping') {
      return reply(m.id, true, { hasMtop: !!getMtop(), href: location.href });
    }

    if (m.type === 'pageData') {
      try {
        return reply(m.id, true, readPageData());
      } catch (e) {
        return reply(m.id, false, null, String((e && e.message) || e));
      }
    }

    if (m.type === 'askData') {
      try {
        return reply(m.id, true, readAskData());
      } catch (e) {
        return reply(m.id, false, null, String((e && e.message) || e));
      }
    }

    if (m.type === 'mtop') {
      const mtop = await waitMtop(m.waitMs || 10000);
      if (!mtop) return reply(m.id, false, null, 'no-mtop');
      try {
        const res = await mtop.request(m.payload);
        reply(m.id, true, res);
      } catch (e) {
        reply(m.id, false, null, (e && (e.message || (e.ret && e.ret.join(' ')) || JSON.stringify(e))) || 'mtop-error');
      }
    }
  });
})();
