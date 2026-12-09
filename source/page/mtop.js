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

  /** 页面刚打开时 lib.mtop 还没挂上，等一会儿再发 */
  const waitMtop = async (ms = 10000) => {
    const start = Date.now();
    let m = getMtop();
    while (!m && Date.now() - start < ms) {
      await new Promise((r) => setTimeout(r, 200));
      m = getMtop();
    }
    return m;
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
    return {
      item: {
        itemId: item.itemId, title: item.title, spuId: item.spuId,
        sold: item.vagueSellCount, commentCount: (res.componentsVO && res.componentsVO.rateVO && res.componentsVO.rateVO.totalCount) || '',
        images: Array.isArray(item.images) ? item.images.slice(0, 30) : []
      },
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
