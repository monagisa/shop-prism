/**
 * 评价 / 买家秀采集
 * 淘宝、天猫：mtop.taobao.rate.detaillist.get v6.0（走页面主世界桥，页面自带签名）
 * 京东：club.jd.com/comment/productPageComments.action（JSONP，走 background fetch 绕跨域）
 */

import { callMtop, formatPicUrl, callBackground } from './util.js';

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

/* 统一入口：按平台选实现 */
export function makeRateFetcher(adapter) {
  if (adapter.platformKey === 'jd') {
    return (p) => fetchJdRates({ productId: p.itemId, page: p.pageNo - 1, pageSize: p.pageSize || 10, score: p.score || 0 });
  }
  return (p) => fetchTaobaoRates(p);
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
