/**
 * 评价 / 买家秀采集
 * 淘宝、天猫：mtop.taobao.rate.detaillist.get v6.0（走页面主世界桥，页面自带签名）
 * 京东：club.jd.com/comment/productPageComments.action（JSONP，走 background fetch 绕跨域）
 */

import { callMtop, callPage, formatPicUrl, callBackground } from './util.js';

const https = (u) => {
  const s = String(u || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  if (s.startsWith('http')) return s;
  return 'https:' + s;
};

/* 淘宝买家秀图：thumbnail 已经是可直连尺寸，补协议即可 */
const tbRatePic = (u) => https(u);

/* 京东晒图：shaidan/s616x405_jfs → shaidan/jfs（原图） */
const jdRatePic = (u) => {
  let s = https(u);
  s = s.replace(/\/(s\d+x\d+_|n\d\/)?jfs\//, '/jfs/');
  return s;
};

/* ---------------- 淘宝 / 天猫 ---------------- */

export async function fetchTaobaoRates({ itemId, pageNo = 1, pageSize = 20, rateType = '', hasMedia = false }) {
  const data = {
    auctionNumId: String(itemId),
    pageNo: Number(pageNo) || 1,
    pageSize: Number(pageSize) || 20,
    showTrueCount: false,
    expression: ''
  };
  if (rateType) data.rateType = String(rateType);
  if (hasMedia) data.hasMedia = true;

  /* mtop 偶尔会挂住，重试一次再放弃 */
  let r = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      r = await callMtop('mtop.taobao.rate.detaillist.get', '6.0', data, 22000);
      if (r && r.ok) break;
      lastErr = (r && r.error) || '评价接口调用失败';
    } catch (e) {
      lastErr = String((e && e.message) || e);
    }
    await new Promise((res) => setTimeout(res, 600 + attempt * 600));
  }
  if (!r || !r.ok) throw new Error(lastErr || '评价接口调用失败');
  const d = (r.data && r.data.data) || r.data || {};
  const list = (d.rateList || []).map((it) => {
    const v = it.video || {};
    return {
      id: it.id,
      nick: it.userNick || '',
      content: it.feedback || '',
      time: it.createTime || it.feedbackDate || '',
      sku: it.skuValueStr || '',
      type: (() => {
        const rt = String(it.rateType == null ? '' : it.rateType);
        const known = rt === '1' ? 'good' : rt === '2' ? 'mid' : rt === '3' ? 'bad' : '';
        if (known) return known;
        /* 平台偶尔不给 rateType（rateType 为空 / 0），按评价文本兜底判一次：
           宁可标成「差评」也不要让一条明显的差评落到「未标注」 */
        const txt = String(it.feedback || '');
        if (/差劲|太差|很差|不好|不满意|失望|垃圾|退货|退款|破损|破了|坏了|不值|骗人|假货|异味|掉色|起球|掉毛|缩水|质量问题|太薄|将就|粘不住|粘不上/.test(txt)) return 'bad';
        if (/一般|还行|凑合|凑活|勉强|就那样/.test(txt)) return 'mid';
        return '';
      })(),
      pics: (it.feedPicList || []).map((p) => tbRatePic(p.thumbnail)).filter(Boolean),
      video: https(v.sourceVideoUrl || v.cloudVideoUrl || ''),
      videoCover: https(v.coverUrl || ''),
      reply: it.reply || '',
      tags: (it.rateTagList || [])
        .map((t) => (t && (t.tagName || t.name || t.tag)) || '')
        .filter(Boolean)
    };
  });
  return {
    list,
    stat: {
      total: d.total || '',
      totalFuzzy: d.totalFuzzy || '',
      totalPage: Number(d.totalPage) || 1,
      hasNext: !!d.hasNext,
      allCount: d.feedAllCount || d.total || '',
      mediaCount: d.feedMediaCount || '',
      picCount: d.feedPicCount || '',
      videoCount: d.feedVideoCount || ''
    }
  };
}

/* ---------------- 京东 ---------------- */

export async function fetchJdRates({ productId, page = 0, pageSize = 10, score = 0 }) {
  const url =
    'https://club.jd.com/comment/productPageComments.action?callback=dtscb' +
    `&productId=${encodeURIComponent(productId)}&score=${score}&sortType=5` +
    `&page=${page}&pageSize=${pageSize}&isShadowSku=0&fold=1`;
  const r = await callBackground(
    'FetchRequest',
    {
      url,
      options: { method: 'GET' },
      responseType: 'text',
      referer: `${location.protocol}//${location.host}/`
    },
    20000
  );
  if (!r || r.success === false) throw new Error((r && r.error) || '京东评价接口失败');
  let text = r.data || '';
  if (typeof text !== 'string') text = JSON.stringify(text);
  const s = text.indexOf('(');
  const e = text.lastIndexOf(')');
  const json = JSON.parse(s >= 0 && e > s ? text.slice(s + 1, e) : text);
  const sum = json.productCommentSummary || {};
  const bodyText = (document.body && document.body.innerText) || '';
  const domGrab = (re) => {
    const m = bodyText.match(re);
    return m ? String(m[1]).trim() : '';
  };
  const list = (json.comments || []).map((it) => ({
    id: it.id,
    nick: it.nickname || '',
    content: it.content || '',
    time: it.creationTime || '',
    sku: [it.productColor, it.productSize].filter(Boolean).join(' '),
    type: it.score === 5 ? 'good' : it.score >= 3 ? 'mid' : 'bad',
    pics: (it.images || []).map((p) => jdRatePic(p.imgUrl || p.img_url)).filter(Boolean),
    /* 京东 videos[0]：videoUrl/videoId 只是数字 ID，真实 mp4 在 remark，封面在 mainUrl */
    video: (() => {
      const v = (it.videos && it.videos[0]) || {};
      const cands = [v.remark, v.videoUrl, v.url, v.playUrl];
      const hit = cands.find((u) => typeof u === 'string' && /^https?:\/\/.+\.(mp4|m3u8|mov|flv)/i.test(u)) || cands.find((u) => typeof u === 'string' && /^https?:\/\//.test(u));
      return hit || '';
    })(),
    videoCover: (it.videos && it.videos[0] && (it.videos[0].mainUrl || it.videos[0].coverUrl || it.videos[0].imgUrl)) || '',
    reply: (it.reply && (it.reply.content || it.reply)) || '',
    tags: []
  }));
  const total = sum.commentCount || sum.commentCountStr || domGrab(/商品评价\s*[（(]?([\d.]+\s*万?\+?)/);
  return {
    list,
    stat: {
      total,
      totalFuzzy: '',
      totalPage: Number(json.maxPage) || 1,
      hasNext: page + 1 < (Number(json.maxPage) || 1),
      allCount: total,
      mediaCount: sum.afterCount || domGrab(/有图\s*[（(]?([\d.]+\s*万?\+?)/),
      picCount: sum.pictureReviewCount || '',
      videoCount: sum.videoReviewCount || domGrab(/视频\s*[（(]?([\d.]+\s*万?\+?)/)
    }
  };
}

/* ---------------- 1688 ----------------
   逆向 + 真机抓包确认的调用方式（店透视 ali_detail 用的也是这个 api）：

     mtop.request({
       api: 'mtop.1688.trade.service.MtopRateService.queryItemRatedListV2',
       v: '1.0',
       data: { orderFieldForMtop:2, page, scene:'item', itemId, loginId, site:null,
               pageSize, tagName:'全部', tagType:'common' }
     })

   三个坑（都是真机上踩出来的）：
     1) 不能传 type:'originaljson' —— 页面 mtop 会回「UNEXCEPT_REQUEST::错误的请求类型」，
        只传 {api, v, data} 就行；
     2) 参数是 itemId 不是 offerId，而且必须带 loginId（店铺的 1688 登录名）；
     3) loginId 要从页面变量 context.result.data.offerBaseInfo.sellerLoginId 取，走 probe 桥。
*/

const pad2 = (n) => String(n).padStart(2, '0');
const fmtTime = (v) => {
  if (!v) return '';
  if (typeof v === 'number' || /^\d{10,13}$/.test(String(v))) {
    const d = new Date(Number(v));
    if (!isNaN(d.getTime())) return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }
  return String(v).slice(0, 10);
};

async function get1688LoginId() {
  const paths = [
    /* 真机确认的路径（context.result.data.Root.fields.dataJson 这一层是 1688 的 SSR 壳） */
    'context.result.data.Root.fields.dataJson.offerBaseInfo.sellerLoginId',
    'context.result.data.Root.fields.dataJson.tempModel.sellerLoginId'
  ];
  for (const p of paths) {
    try {
      const r = await callPage('probe', { path: p }, 2500);
      if (r && r.ok && r.data) return String(r.data);
    } catch (e) { /* 换下一个 */ }
  }
  return '';
}

export async function fetch1688Rates({ itemId, pageNo = 1, pageSize = 20 }) {
  /* 接口单页上限 20（30/40/50 一律 SYSTEM_ERROR），
     所以这里把「要第 pageNo 页、每页 pageSize 条」翻译成若干个 20 条的底层页再拼。 */
  const MAX = 20;
  const want = Math.max(1, Number(pageSize) || MAX);
  const start = (Math.max(1, Number(pageNo) || 1) - 1) * want;
  const firstSub = Math.floor(start / MAX) + 1;
  const offset = start % MAX;
  const need = Math.ceil((offset + want) / MAX);

  const loginId = await get1688LoginId();
  const collected = [];

  for (let i = 0; i < need; i++) {
    const data = {
      orderFieldForMtop: 2,
      page: firstSub + i,
      scene: 'item',
      itemId: Number(itemId),
      loginId,
      site: null,
      pageSize: MAX,
      tagName: '全部',
      tagType: 'common'
    };
    let r = await callMtop('mtop.1688.trade.service.MtopRateService.queryItemRatedListV2', '1.0', data, 20000);
    if (!r || !r.ok) {
      /* mtop 偶发 SYSTEM_ERROR（并发抢 token），隔一下重试一次 */
      await new Promise((res) => setTimeout(res, 600));
      r = await callMtop('mtop.1688.trade.service.MtopRateService.queryItemRatedListV2', '1.0', data, 20000);
    }
    if (!r || !r.ok) throw new Error('1688 评价接口失败：' + ((r && r.error) || '未知'));

    const ret = (r.data && r.data.ret) || [];
    if (!ret.some((x) => /SUCCESS/.test(String(x)))) {
      throw new Error('1688 评价接口返回：' + ret.join(' '));
    }

    const model = (r.data && r.data.data && r.data.data.model) || {};
    /* model 是「数字键对象」不是数组，要自己转 */
    const pageItems = Object.keys(model).filter((k) => /^\d+$/.test(k)).map((k) => model[k]);
    collected.push(...pageItems);
    if (pageItems.length < MAX) break; /* 到底了 */
  }

  const raw = collected.slice(offset, offset + want);

  const list = raw.map((it, i) => {
    const star = Number(it.starLevel) || 0;
    const pics = (Array.isArray(it.images) ? it.images : [])
      .map((p) => formatPicUrl(https(typeof p === 'string' ? p : (p && (p.fullPathImageURI || p.url || p.imageUrl)) || '')))
      .filter(Boolean);
    return {
      id: String(it.id || `ali-${pageNo}-${i}`),
      nick: it.raterUserNick || '',
      time: fmtTime(it.gmtCreate || it.gmtPublished),
      sku: it.specInfo || '',
      type: star >= 4 ? 'good' : star === 3 ? 'mid' : star <= 2 ? 'bad' : 'none',
      content: it.content || '',
      pics,
      video: '',
      videoCover: '',
      useful: 0,
      reply: ''
    };
  });

  return {
    list,
    stat: {
      total: '',
      totalFuzzy: '',
      totalPage: pageNo + (list.length >= want ? 1 : 0),
      hasNext: list.length >= want,
      allCount: '',
      mediaCount: '',
      picCount: '',
      videoCount: ''
    }
  };
}
/* ---------------- 拼多多 ----------------
   接口：GET /proxy/api/reviews/{goodsId}/list?page=N
   实测结论（2026-12，mobile.yangkeduo.com 真机）：
   - 分页参数只认 query 里的 page，body 里的 page/pageSize 一律无效
   - 每页固定 10 条，pageSize 改不动
   - page 从 1 开始，50 页封顶（500 条），51 页起返回空数组
   - 不需要 anti_content（这点跟商品详情接口不同，那个已经加密化了）
   - 返回是「全量评价」，不是精选：400 条连翻无重复，含大量默认好评
   - 该接口不给星级（stars 恒为 0），所以 type 只能是 none，好评率算不出来
   所以这里把「第 pageNo 页 / 每页 pageSize 条」翻译成若干个 10 条的底层页再拼。 */

const PDD_PAGE_SIZE = 10;
const PDD_MAX_PAGE = 50;

/* specs 是 JSON 字符串：[{"spec_key":"套餐","spec_value":"橙色麻点…"}] */
function pddSkuText(specs) {
  if (!specs) return '';
  try {
    const arr = typeof specs === 'string' ? JSON.parse(specs) : specs;
    if (!Array.isArray(arr)) return '';
    return arr.map((s) => (s && (s.spec_value || s.specValue)) || '').filter(Boolean).join(' / ');
  } catch (e) {
    return String(specs).slice(0, 60);
  }
}

/* 评价接口只挂在 H5 站上。批发站（pifa）自己的 /pifa/goods/queryGoodsReviewList
   要 anti_content，一律回 40001；但 pifa 与 H5 共用同一套 goodsId，
   所以统一打 H5 接口，跨域部分交给 background（有 <all_urls> 权限，不受 CORS 限制）。 */
const PDD_H5_HOST = 'mobile.yangkeduo.com';

async function pddReviewPage(goodsId, page) {
  const url = `https://${PDD_H5_HOST}/proxy/api/reviews/${goodsId}/list?page=${page}`;
  let text = '';

  if (location.hostname === PDD_H5_HOST) {
    /* H5 站：同源直连，带 cookie 即可 */
    let res;
    try {
      res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
    } catch (e) {
      throw new Error('拼多多评价请求失败：' + String((e && e.message) || e));
    }
    if (!res.ok) throw new Error('拼多多评价接口 HTTP ' + res.status);
    text = await res.text();
  } else {
    /* 批发站等：content script 直连会被 CORS/风控拦成 403，必须走后台 */
    const r = await callBackground(
      'FetchRequest',
      {
        url,
        options: { method: 'GET' },
        responseType: 'text',
        referer: `https://${PDD_H5_HOST}/`
      },
      25000
    );
    if (!r || r.success === false) throw new Error((r && r.error) || '拼多多评价接口失败');
    text = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
  }

  let j;
  try {
    j = JSON.parse(text);
  } catch (e) {
    throw new Error('拼多多评价返回不是 JSON');
  }
  if (j && j.error_code) {
    throw new Error(`拼多多评价接口返回 ${j.error_code}：${j.error_msg || '未知'}（多半是未登录或触发风控）`);
  }
  return Array.isArray(j.data) ? j.data : [];
}

export async function fetchPddRates({ itemId, pageNo = 1, pageSize = 20 }) {
  const goodsId = String(itemId || '').trim();
  if (!goodsId) throw new Error('拼多多评价缺少商品 ID');

  const want = Math.max(1, Number(pageSize) || 20);
  const start = (Math.max(1, Number(pageNo) || 1) - 1) * want;
  const firstSub = Math.floor(start / PDD_PAGE_SIZE) + 1;
  const offset = start % PDD_PAGE_SIZE;
  const need = Math.ceil((offset + want) / PDD_PAGE_SIZE);

  const collected = [];
  for (let i = 0; i < need; i++) {
    const sub = firstSub + i;
    if (sub > PDD_MAX_PAGE) break;
    const pageItems = await pddReviewPage(goodsId, sub);
    collected.push(...pageItems);
    if (pageItems.length < PDD_PAGE_SIZE) break; /* 到底了 */
  }

  const raw = collected.slice(offset, offset + want);
  let picCount = 0;

  const list = raw.map((it, i) => {
    const pics = (Array.isArray(it.pictures) ? it.pictures : [])
      .map((p) => formatPicUrl(https(typeof p === 'string' ? p : (p && p.url) || '')))
      .filter(Boolean);
    if (pics.length) picCount++;
    return {
      id: String(it.review_id || `pdd-${pageNo}-${i}`),
      nick: it.name || '',
      /* PDD 的 time 是「秒」，fmtTime 只认毫秒，所以先乘 1000 */
      time: fmtTime(it.time ? Number(it.time) * 1000 : 0),
      sku: pddSkuText(it.specs),
      type: 'none',
      content: it.comment || '',
      pics,
      video: '',
      videoCover: '',
      useful: Number(it.favor_count) || 0,
      reply: Array.isArray(it.reply_list) && it.reply_list.length
        ? String((it.reply_list[0] && (it.reply_list[0].content || it.reply_list[0].reply)) || '')
        : ''
    };
  });

  return {
    list,
    stat: {
      total: '',
      totalFuzzy: '',
      totalPage: pageNo + (list.length >= want ? 1 : 0),
      hasNext: list.length >= want,
      allCount: '',
      mediaCount: '',
      picCount: String(picCount),
      videoCount: '0'
    }
  };
}

/* 统一入口：按平台选实现
   已实现：淘宝/天猫（mtop）、京东（club.jd.com）、1688（mtop）、拼多多（H5 proxy）。
   其余平台直接抛明确错误——比让它们掉进淘宝分支然后莫名其妙失败要好。 */
export function makeRateFetcher(adapter) {
  const key = adapter.platformKey || adapter.key || '';
  if (key === 'jd') {
    return (p) => fetchJdRates({ productId: p.itemId, page: p.pageNo - 1, pageSize: p.pageSize || 10, score: p.score || 0 });
  }
  if (key === 'taobao') {
    return (p) => fetchTaobaoRates(p);
  }
  if (key === 'ali1688') {
    return (p) => fetch1688Rates({ itemId: p.itemId, pageNo: p.pageNo || 1, pageSize: p.pageSize || 20 });
  }
  if (key === 'pdd') {
    return (p) => fetchPddRates({ itemId: p.itemId, pageNo: p.pageNo || 1, pageSize: p.pageSize || 20 });
  }
  const label = (adapter.platformName && adapter.platformName()) || adapter.label || key || '该平台';
  return async () => {
    const e = new Error(`${label}暂不支持评价采集（当前支持淘宝/天猫、京东、1688、拼多多）`);
    e.code = 'RATE_UNSUPPORTED';
    throw e;
  };
}

/* 把评价列表里的图片/视频摊平成下载任务 */
export function buyerShowFiles(list, { withVideo = true } = {}) {
  const out = [];
  list.forEach((it, ri) => {
    const pad = String(ri + 1).padStart(2, '0');
    (it.pics || []).forEach((u, pi) => {
      out.push({ name: `买家秀_${pad}_${String(pi + 1).padStart(2, '0')}`, url: u });
    });
    if (withVideo && it.video) {
      out.push({ name: `买家秀视频_${pad}`, url: it.video });
    }
  });
  return out;
}
