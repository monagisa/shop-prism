/**
 * core/qa.js —— 商品「问大家」Q&A 采集（纯前端多源融合）
 *
 * 数据来源：
 *   · 淘宝 / 天猫：
 *     1) 页面主世界内置状态（__ICE_APP_CONTEXT__ / __INIT_DATA__）+ 被动缓存的页面原生问大家回包
 *     2) mtop.taobao.detail.getdetail（apiStack.askAll）
 *     3) 问大家 MTOP 列表接口（mtop.taobao.social.feed.aggregate / mtop.alibaba.ugc.ask.list.get 等）
 *     4) DOM 启发式抓取（兼容新版 CSS Module 哈希类名 + 锚点标题解析）
 *   · 京东：question.jd.com/question/getQuestionAnswerList.action（JSONP）
 *   · 其他平台：DOM 启发式兜底
 */
import { callMtop, callPage, callBackground } from './util.js';

function stripJsonp(text) {
  const t = String(text || '').trim();
  const s = t.indexOf('(');
  const e = t.lastIndexOf(')');
  return s >= 0 && e > s ? t.slice(s + 1, e) : t;
}

function parseAnsCount(v) {
  if (typeof v === 'number' && isFinite(v)) return v;
  const m = String(v || '').match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}

function mergeQuestions(target, incoming) {
  const index = new Map();
  target.forEach((q) => {
    const k = String(q.question || '').replace(/\s+/g, '');
    if (k) index.set(k, q);
  });
  (incoming || []).forEach((item) => {
    const title = String((item && item.question) || '').trim();
    if (!title || title.length < 2) return;
    const k = title.replace(/\s+/g, '');
    const existing = index.get(k);
    const ansList = Array.isArray(item.answers) ? item.answers : [];
    if (existing) {
      ansList.forEach((a) => {
        if (a && a.content && !existing.answers.some((x) => x.content === a.content)) {
          existing.answers.push(a);
        }
      });
      if ((item.answerCount || 0) > (existing.answerCount || 0)) {
        existing.answerCount = item.answerCount;
      }
      if (!existing.askTime && item.askTime) existing.askTime = item.askTime;
      return;
    }
    const clean = {
      id: String(item.id || `q_${target.length}`),
      question: title,
      askTime: String(item.askTime || '').trim(),
      answerCount: Number(item.answerCount || ansList.length) || ansList.length,
      answers: ansList.filter((a) => a && a.content)
    };
    index.set(k, clean);
    target.push(clean);
  });
  return target;
}

/** 从 MTOP / apiStack 返回包中提取问题与标签 */
function extractQAFromPayload(root) {
  const questions = [];
  const tags = [];
  const seenTag = new Set();
  const visited = new WeakSet();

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

  const pushRow = (row) => {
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

    const dedup = [];
    const set = new Set();
    answers.forEach((a) => {
      if (a.content && !set.has(a.content)) {
        set.add(a.content);
        dedup.push(a);
      }
    });

    mergeQuestions(questions, [{
      id: String(q.topicId || q.questionId || q.askId || q.id || `m_${questions.length}`),
      question: title,
      askTime: String(q.gmtCreate || q.createTime || q.time || row.gmtCreate || '').trim(),
      answerCount: parseAnsCount(q.answerCount ?? q.answerCountText ?? row.answerCount ?? row.answerCountText) || dedup.length,
      answers: dedup
    }]);
  };

  const walk = (node, depth, inAskCtx) => {
    if (!node || depth > 11) return;
    if (typeof node === 'string') {
      if (node.length > 20 && node[0] === '{' && /askAll|askAround|askText|modelList|questionList/i.test(node)) {
        try { walk(JSON.parse(node), depth + 1, inAskCtx); } catch (e) { /* ignore */ }
      }
      return;
    }
    if (typeof node !== 'object' || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && i < 120; i++) {
        const el = node[i];
        if (inAskCtx && el && typeof el === 'object') pushRow(el);
        walk(el, depth + 1, inAskCtx);
      }
      return;
    }

    if (inAskCtx || node.askText || node.questionText) pushRow(node);

    for (const k of Object.keys(node)) {
      const v = node[k];
      if (!v) continue;
      if (inAskCtx && /^(tags|tagList|askTags)$/i.test(k) && Array.isArray(v)) {
        v.forEach((t) => {
          const name = typeof t === 'string' ? t : (t && (t.tagName || t.name || t.title));
          if (name && !seenTag.has(String(name))) {
            seenTag.add(String(name));
            tags.push(String(name));
          }
        });
        continue;
      }
      const nextAsk = inAskCtx || /askAll|askAround|askVO|askList|questionList|wendajia|askModule/i.test(k);
      if (nextAsk || /^(data|res|componentsVO|rateVO|rate|apiStack|value|modules|modelList|cards|list|result|feeds)$/i.test(k)) {
        walk(v, depth + 1, nextAsk);
      }
    }
  };

  walk(root, 0, false);
  return { questions, tags };
}

/** 淘宝 / 天猫 问大家（多源融合） */
async function fetchTaobaoQA(itemId, maxPages = 5) {
  const questions = [];
  const tagSet = new Set();
  const sources = [];
  let lastError = '';

  const addTags = (arr) => (arr || []).forEach((t) => { if (t) tagSet.add(String(t)); });

  /* 1. 优先读取页面主世界已有状态（__ICE_APP_CONTEXT__ / __INIT_DATA__ / 被动拦截缓存） */
  try {
    const pr = await callPage('askData', null, 6000);
    if (pr && pr.ok && pr.data) {
      addTags(pr.data.tags);
      if (pr.data.questions && pr.data.questions.length) {
        mergeQuestions(questions, pr.data.questions);
        sources.push(pr.data.cachedApiCount ? '页面同步' : '页面内置');
      }
    }
  } catch (e) { /* ignore */ }

  /* 2. 尝试通过淘宝详情接口（mtop.taobao.detail.getdetail v6.0）解析 apiStack.askAll */
  try {
    const dr = await callMtop('mtop.taobao.detail.getdetail', '6.0', { itemNumId: String(itemId) }, 10000);
    if (dr && dr.ok && dr.data) {
      const parsed = extractQAFromPayload(dr.data);
      addTags(parsed.tags);
      if (parsed.questions.length) {
        const before = questions.length;
        mergeQuestions(questions, parsed.questions);
        if (questions.length > before || !sources.length) sources.push('详情接口');
      }
    }
  } catch (e) { /* ignore */ }

  /* 3. 尝试问题标签接口（失败不影响主列表） */
  try {
    const tr = await callMtop('mtop.alibaba.ugc.ask.tags.get', '1.0', {
      itemId: String(itemId),
      type: 'item'
    }, 6000);
    const list = (tr && tr.ok && tr.data && tr.data.data && (tr.data.data.tags || tr.data.data.tagList)) || [];
    list.forEach((t) => {
      const name = typeof t === 'string' ? t : (t && (t.tagName || t.name || t.title));
      if (name) tagSet.add(String(name));
    });
  } catch (e) { /* 静默 */ }

  /* 4. 尝试 MTOP 问答分页接口（按候选顺序探测，一旦命中则翻页拉全） */
  const candidates = [
    {
      api: 'mtop.taobao.social.feed.aggregate',
      v: '1.0',
      build: (page, cursor) => ({
        params: JSON.stringify({ itemId: String(itemId), type: 'ask', pageNum: page, pageNo: page, pageSize: 10, cursor }),
        itemId: String(itemId),
        type: 'ask',
        pageNo: page,
        pageSize: 10
      })
    },
    {
      api: 'mtop.alibaba.ugc.ask.list.get',
      v: '1.0',
      build: (page) => ({ itemId: String(itemId), pageNo: page, pageSize: 10 })
    },
    {
      api: 'mtop.taobao.ask.question.list',
      v: '1.0',
      build: (page) => ({ itemId: String(itemId), pageNo: page, pageSize: 10 })
    }
  ];

  for (const cand of candidates) {
    let cursor = '';
    let hitApi = false;
    for (let page = 1; page <= maxPages; page++) {
      let r = null;
      try {
        r = await callMtop(cand.api, cand.v, cand.build(page, cursor), 9000);
      } catch (e) {
        lastError = String((e && e.message) || e);
        break;
      }
      if (!r || !r.ok || !r.data) {
        if (r && r.error) lastError = String(r.error);
        break;
      }
      const parsed = extractQAFromPayload(r.data);
      addTags(parsed.tags);
      if (!parsed.questions.length) break;
      hitApi = true;
      mergeQuestions(questions, parsed.questions);
      const d = (r.data && r.data.data) || {};
      cursor = d.nextCursor || d.cursor || '';
      const hasMore = d.hasMore !== false && parsed.questions.length >= 10;
      if (!hasMore) break;
    }
    if (hitApi) {
      sources.push('问答接口');
      break;
    }
  }

  return {
    questions,
    tags: Array.from(tagSet),
    source: sources.join(' + ') || 'taobao-mtop',
    errorHint: lastError
  };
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

/** 排除插件自身 DOM 节点 */
function isPluginNode(el) {
  return !!(el && el.closest && el.closest('#dts_item, #dts_qa_mask, #dts_dialog_mask, #dts_source_mask, #dts_profit_mask, #dts_sku_mask'));
}

/** DOM 兜底：兼容 CSS Module 哈希类名 + 锚点「问大家」标题解析 */
function scrapeDomQA() {
  const questions = [];
  const seen = new Set();

  const pushFromNode = (n, idx) => {
    if (!n || isPluginNode(n)) return;
    const lines = String(n.innerText || '')
      .split(/\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && !/^(问|答|展开|收起|有用|赞|举报|查看全部)$/.test(s));
    if (!lines.length) return;
    const qText = lines[0].replace(/^问[:：\s]*/, '').trim();
    if (qText.length < 3 || qText.length > 140 || /^(问大家|查看全部|全部提问)/.test(qText) || seen.has(qText)) return;
    seen.add(qText);
    let cnt = 0;
    const ans = [];
    lines.slice(1).forEach((s) => {
      const cm = s.match(/(\d+)\s*个?回答/);
      if (cm) { cnt = Math.max(cnt, Number(cm[1])); return; }
      const cleaned = s.replace(/^答[:：\s]*/, '').trim();
      if (cleaned.length >= 2) ans.push({ content: cleaned, nick: '', time: '' });
    });
    questions.push({
      id: `dom_${idx}`,
      question: qText,
      askTime: '',
      answerCount: cnt || ans.length,
      answers: ans
    });
  };

  /* 策略 1：大小写不敏感类名选择器 */
  const sels = [
    '[class*="askAround" i] [class*="item" i]',
    '[class*="askAll" i] [class*="item" i]',
    '[class*="askItem" i]',
    '[class*="questionItem" i]',
    '[class*="question-item" i]',
    '[class*="ask-item" i]',
    '.ask-list li'
  ];
  for (const sel of sels) {
    let nodes = [];
    try { nodes = document.querySelectorAll(sel); } catch (e) { continue; }
    if (!nodes.length) continue;
    nodes.forEach((n, idx) => pushFromNode(n, idx));
    if (questions.length) break;
  }

  /* 策略 2：通过页面内「问大家」标题锚点反查区域内问答 */
  if (!questions.length) {
    const all = document.querySelectorAll('h1,h2,h3,h4,div,span,section');
    for (const el of all) {
      if (isPluginNode(el)) continue;
      if (el.children.length > 3) continue;
      const txt = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!/^问大家(\s*[\(（]\d+\+?[\)）])?$/.test(txt)) continue;
      let box = el.parentElement;
      for (let up = 0; up < 4 && box; up++) {
        const raw = String(box.innerText || '');
        if (raw.length > 30 && /[?？]|个回答/.test(raw)) {
          const lines = raw.split(/\n+/).map((s) => s.trim()).filter(Boolean);
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (/^问大家|查看全部|去提问|我要提问/.test(line)) continue;
            const isQ = /[?？]$/.test(line) || (i > 0 && lines[i - 1] === '问');
            if (!isQ || line.length < 3 || line.length > 140 || seen.has(line)) continue;
            seen.add(line);
            const ans = [];
            let cnt = 0;
            for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
              const nxt = lines[j];
              if (nxt === '问' || /[?？]$/.test(nxt) || /^问大家|查看全部/.test(nxt)) break;
              if (nxt === '答') continue;
              const cm = nxt.match(/(\d+)\s*个?回答/);
              if (cm) { cnt = Math.max(cnt, Number(cm[1])); continue; }
              if (nxt.length >= 2) ans.push({ content: nxt.replace(/^答[:：\s]*/, ''), nick: '', time: '' });
            }
            questions.push({
              id: `dom_h_${questions.length}`,
              question: line.replace(/^问[:：\s]*/, ''),
              askTime: '',
              answerCount: cnt || ans.length,
              answers: ans
            });
          }
          if (questions.length) break;
        }
        box = box.parentElement;
      }
      if (questions.length) break;
    }
  }

  return { questions, tags: [], source: '页面DOM' };
}

/** 查找页面原生的「问大家」Tab / 展开按钮 */
export function findPageQAEntry() {
  const candidates = document.querySelectorAll('a,button,li,[role="tab"],div,span');
  for (const el of candidates) {
    if (isPluginNode(el)) continue;
    if (el.children.length > 3) continue;
    const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (!rect || (rect.width === 0 && rect.height === 0)) continue;
    const txt = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    if (/^(问大家|查看全部提问|全部提问)(\s*[\(（]\d+\+?[\)）])?$/.test(txt)) {
      return el;
    }
  }
  return null;
}

/** 点击页面原生「问大家」入口，触发平台自身接口加载与 DOM 渲染 */
export async function activatePageQA() {
  const el = findPageQAEntry();
  if (!el) return false;
  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await new Promise((r) => setTimeout(r, 350));
    el.click();
    await new Promise((r) => setTimeout(r, 1500));
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * 统一入口：按平台拉取商品问大家
 * @param {{ platformKey: string, itemId: string, maxPages?: number }} opts
 */
export async function fetchQA({ platformKey, itemId, maxPages = 5 }) {
  let res = { questions: [], tags: [], source: 'none', errorHint: '' };
  if (platformKey === 'jd' && itemId) {
    try { res = await fetchJdQA(itemId, maxPages); } catch (e) { /* fallback */ }
  } else if (platformKey === 'taobao' && itemId) {
    try { res = await fetchTaobaoQA(itemId, maxPages); } catch (e) { /* fallback */ }
  }

  const domRes = scrapeDomQA();
  if (domRes.questions.length) {
    const before = res.questions.length;
    mergeQuestions(res.questions, domRes.questions);
    if (!before) res.source = domRes.source;
    else if (res.questions.length > before) res.source = `${res.source} + ${domRes.source}`;
  }

  res.canActivatePage = !!findPageQAEntry();
  return res;
}
