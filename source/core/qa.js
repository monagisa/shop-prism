/**
 * core/qa.js —— 商品「问大家」Q&A 采集（纯前端）
 *
 * 数据来源：
 *   · 淘宝 / 天猫：mtop.taobao.social.feed.aggregate（问题列表）+ mtop.alibaba.ugc.ask.tags.get（标签）
 *   · 京东：question.jd.com/question/getQuestionAnswerList.action（JSONP）
 *   · 其他平台：DOM 启发式兜底
 */
import { callMtop, callBackground } from './util.js';

function stripJsonp(text) {
  const t = String(text || '').trim();
  const s = t.indexOf('(');
  const e = t.lastIndexOf(')');
  return s >= 0 && e > s ? t.slice(s + 1, e) : t;
}

/** 淘宝 / 天猫 问大家 */
async function fetchTaobaoQA(itemId, maxPages = 5) {
  const questions = [];
  const tags = [];

  /* 1. 尝试抓问题标签（失败不影响主列表） */
  try {
    const tr = await callMtop('mtop.alibaba.ugc.ask.tags.get', '1.0', {
      itemId: String(itemId),
      type: 'item'
    }, 8000);
    const list = (tr && tr.ok && tr.data && tr.data.data && (tr.data.data.tags || tr.data.data.tagList)) || [];
    list.forEach((t) => {
      const name = typeof t === 'string' ? t : (t && (t.tagName || t.name || t.title));
      if (name) tags.push(String(name));
    });
  } catch (e) { /* 静默 */ }

  /* 2. 分页抓问题与回答 */
  let cursor = '';
  for (let page = 1; page <= maxPages; page++) {
    let r = null;
    try {
      const payload = {
        params: JSON.stringify({
          itemId: String(itemId),
          pageNo: page,
          pageSize: 10,
          cursor
        }),
        itemId: String(itemId),
        pageNo: page,
        pageSize: 10
      };
      r = await callMtop('mtop.taobao.social.feed.aggregate', '1.0', payload, 12000);
    } catch (e) {
      break;
    }
    const d = (r && r.ok && r.data && r.data.data) || null;
    if (!d) break;

    const rawList = d.list || d.cards || d.questions || d.askList || d.result || [];
    if (!Array.isArray(rawList) || !rawList.length) break;

    for (const row of rawList) {
      const q = row.question || row.ask || row;
      const title = String(q.askText || q.title || q.content || q.text || '').trim();
      if (!title) continue;
      const ansArr = row.answers || row.answerList || q.answers || q.answerList || [];
      const answers = (Array.isArray(ansArr) ? ansArr : [])
        .map((a) => ({
          content: String((a && (a.content || a.answerText || a.text)) || '').trim(),
          nick: String((a && (a.userNick || a.nick || a.authorName)) || '').trim(),
          time: String((a && (a.gmtCreate || a.createTime || a.time)) || '').trim()
        }))
        .filter((a) => a.content);

      questions.push({
        id: String(q.topicId || q.questionId || q.id || `${page}_${questions.length}`),
        question: title,
        askTime: String(q.gmtCreate || q.createTime || q.time || '').trim(),
        answerCount: Number(q.answerCount || q.replyCount || answers.length) || answers.length,
        answers
      });
    }

    cursor = d.nextCursor || d.cursor || '';
    const hasMore = d.hasMore !== false && rawList.length >= 10;
    if (!hasMore) break;
  }

  return { questions, tags, source: 'taobao-mtop' };
}

/** 京东 问大家 */
async function fetchJdQA(skuId, maxPages = 5) {
  const questions = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = `https://question.jd.com/question/getQuestionAnswerList.action?callback=spqa&page=${page}&productId=${encodeURIComponent(skuId)}`;
    const r = await callBackground('FetchRequest', {
      url,
      responseType: 'text',
      timeout: 15000,
      referer: `https://item.jd.com/${skuId}.html`
    }, 20000);
    if (!r || !r.success || !r.data) break;
    let json = null;
    try { json = JSON.parse(stripJsonp(r.data)); } catch (e) { break; }
    const list = (json && json.questionList) || [];
    if (!list.length) break;

    for (const q of list) {
      const answers = (q.answerList || []).map((a) => ({
        content: String(a.content || '').trim(),
        nick: String(a.nickName || a.pin || '').trim(),
        time: String(a.created || '').trim()
      })).filter((a) => a.content);

      questions.push({
        id: String(q.id || `${page}_${questions.length}`),
        question: String(q.content || '').trim(),
        askTime: String(q.created || '').trim(),
        answerCount: Number(q.answerCount || answers.length) || answers.length,
        answers
      });
    }
    if (list.length < 10) break;
  }
  return { questions: questions.filter((q) => q.question), tags: [], source: 'jd-question' };
}

/** DOM 兜底：从当前页面已渲染的问大家区域抓取 */
function scrapeDomQA() {
  const questions = [];
  const seen = new Set();
  const sels = [
    '[class*="askAround"] [class*="item"]',
    '[class*="AskAround"] [class*="item"]',
    '[class*="question-item"]',
    '[class*="ask-item"]',
    '.ask-list li'
  ];
  for (const sel of sels) {
    const nodes = document.querySelectorAll(sel);
    if (!nodes.length) continue;
    nodes.forEach((n, idx) => {
      const lines = String(n.innerText || '')
        .split(/\n+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2);
      if (!lines.length) return;
      const qText = lines[0].replace(/^问[:：\s]*/, '');
      if (qText.length < 3 || seen.has(qText)) return;
      seen.add(qText);
      const ans = lines.slice(1)
        .filter((s) => !/^\d+\s*个回答$/.test(s))
        .map((s) => ({ content: s.replace(/^答[:：\s]*/, ''), nick: '', time: '' }));
      questions.push({
        id: `dom_${idx}`,
        question: qText,
        askTime: '',
        answerCount: ans.length,
        answers: ans
      });
    });
    if (questions.length) break;
  }
  return { questions, tags: [], source: 'dom' };
}

/**
 * 统一入口：按平台拉取商品问大家
 * @param {{ platformKey: string, itemId: string, maxPages?: number }} opts
 */
export async function fetchQA({ platformKey, itemId, maxPages = 5 }) {
  let res = { questions: [], tags: [], source: 'none' };
  if (platformKey === 'jd' && itemId) {
    try { res = await fetchJdQA(itemId, maxPages); } catch (e) { /* fallback */ }
  } else if (platformKey === 'taobao' && itemId) {
    try { res = await fetchTaobaoQA(itemId, maxPages); } catch (e) { /* fallback */ }
  }

  if (!res.questions.length) {
    const domRes = scrapeDomQA();
    if (domRes.questions.length) res = domRes;
  }
  return res;
}
