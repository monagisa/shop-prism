/**
 * core/suggest.js —— 标题诊断 + 全网搜索下拉词抓取（纯前端）
 *
 * 1. analyzeTitle(title)：计算 60 字节利用率、检测常见极限/违禁词、重复词与标点浪费、拆解词根
 * 2. fetchSuggest(platform, keyword)：实时拉取淘宝 / 京东 / 1688 公开搜索下拉联想词
 */
import { callBackground } from './util.js';

/** 广告法与电商平台常见极限/敏感词（静态词库，纯本地匹配） */
export const BANNED_WORDS = [
  '国家级', '世界级', '全球第一', '全网第一', '全网最低', '销量第一', '第一品牌', '排名第一',
  '唯一', '绝对', '极致', '顶级', '极品', '终极', '王者', '领导品牌', '史无前例', '前无古人',
  '最好', '最佳', '最优', '最便宜', '最低价', '最划算', '最高级', '最新技术', '最先进',
  '100%有效', '百分百有效', '永久', '万能', '根治', '彻底治愈', '特效', '神效', '零风险',
  '独家', '首家', '全网独家', '绝无仅有', '顶级工艺', '假一赔十', '绝对正品'
];

/** 淘宝/1688 标准字节计算：中文/全角占 2 字节，英文数字空格占 1 字节 */
export function titleBytes(str) {
  let n = 0;
  for (const ch of String(str || '')) {
    n += /[\u0000-\u00ff]/.test(ch) ? 1 : 2;
  }
  return n;
}

/** 标题词根拆解 */
export function extractRoots(title) {
  const cleaned = String(title || '').replace(/[【】\[\]（）()《》<>「」]/g, ' ');
  const rawParts = cleaned
    .split(/[\s,，、/|+&·—\-~!！?？:：;；"'“”]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const roots = [];
  for (const p of rawParts) {
    if (/^[\d.]+$/.test(p)) continue;
    if (p.length > 7) {
      const sub = p
        .split(/(?<=[\u4e00-\u9fa5])(?=\d)|(?<=\d)(?=[\u4e00-\u9fa5])|(?=加厚|加绒|新款|早秋|春秋|冬季|夏季|法式|轻熟|设计感|男女|同款|大码|宽松|显瘦|百搭|网红|爆款|套装|两件套|纯棉|透气|防滑|迷你|便携|家用|学生|儿童|官方|旗舰)/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && !/^\d+$/.test(s));
      if (sub.length > 1) {
        sub.forEach((s) => roots.push(s));
        continue;
      }
    }
    roots.push(p);
  }
  return roots;
}

/** 标题综合诊断 */
export function analyzeTitle(title) {
  const raw = String(title || '').trim();
  const bytes = titleBytes(raw);
  const chars = [...raw].length;

  const banned = BANNED_WORDS.filter((w) => raw.includes(w));
  const roots = extractRoots(raw);

  /* 检测重复出现的词根 */
  const seen = new Map();
  roots.forEach((r) => {
    const k = r.toLowerCase();
    seen.set(k, (seen.get(k) || 0) + 1);
  });
  const duplicates = [...seen.entries()].filter(([, c]) => c > 1).map(([k]) => k);
  const uniqueRoots = [...new Set(roots)];

  /* 标点/空格浪费统计 */
  const wasteSpaces = (raw.match(/[\s【】\[\]（）()《》<>|/+·、，,！!]+/g) || []).join('').length;

  let score = 100;
  const tips = [];

  if (!raw) {
    return { bytes: 0, chars: 0, banned: [], duplicates: [], roots: [], score: 0, tips: ['标题为空'] };
  }
  if (bytes < 44) {
    score -= 18;
    tips.push(`当前仅 ${bytes}/60 字节，建议补充长尾属性/场景词充分利用 60 字节权重`);
  } else if (bytes > 60) {
    score -= 15;
    tips.push(`超出 60 字节（当前 ${bytes} 字节），淘宝/1688 标题会被截断`);
  } else {
    tips.push(`长度优秀（${bytes}/60 字节），权重利用率高`);
  }

  if (banned.length) {
    score -= Math.min(35, banned.length * 15);
    tips.push(`检测到 ${banned.length} 个敏感/极限词（${banned.slice(0, 4).join('、')}），建议替换以防违规`);
  }
  if (duplicates.length) {
    score -= Math.min(18, duplicates.length * 6);
    tips.push(`存在重复词（${duplicates.slice(0, 4).join('、')}），重复堆砌不加权，建议换同义搜索词`);
  }
  if (wasteSpaces >= 6) {
    score -= 8;
    tips.push(`符号/空格占用了 ${wasteSpaces} 字符，可精简腾出更多有效词根`);
  }

  return {
    bytes,
    chars,
    banned,
    duplicates,
    roots: uniqueRoots,
    wasteSpaces,
    score: Math.max(0, Math.min(100, score)),
    tips
  };
}

function stripJsonp(text) {
  const t = String(text || '').trim();
  const s = t.indexOf('(');
  const e = t.lastIndexOf(')');
  return s >= 0 && e > s ? t.slice(s + 1, e) : t;
}

/** 实时拉取淘宝 / 京东 / 1688 公开搜索下拉词 */
export async function fetchSuggest(platform, keyword) {
  const q = String(keyword || '').trim();
  if (!q) return [];

  if (platform === 'jd') {
    const url = `https://dd-search.jd.com/?ver=2&zip=1&key=${encodeURIComponent(q)}&terminal=pc&callback=spsug`;
    const r = await callBackground('FetchRequest', {
      url, responseType: 'text', timeout: 10000, referer: 'https://www.jd.com/'
    }, 12000);
    if (!r || !r.success || !r.data) return [];
    try {
      const arr = JSON.parse(stripJsonp(r.data));
      if (!Array.isArray(arr)) return [];
      return arr
        .map((x) => ({
          word: String((x && (x.key || x.keyword)) || '').trim(),
          count: String((x && (x.qre || x.resultCount || '')) || '')
        }))
        .filter((x) => x.word);
    } catch (e) {
      return [];
    }
  }

  if (platform === '1688') {
    const url = `https://suggest.1688.com/bin/suggest?type=offer&q=${encodeURIComponent(q)}&encode=utf8`;
    const r = await callBackground('FetchRequest', {
      url, responseType: 'text', timeout: 10000, referer: 'https://www.1688.com/'
    }, 12000);
    if (!r || !r.success || !r.data) return [];
    try {
      const raw = r.data.replace(/^[^{]*(\{[\s\S]*\})[^}]*$/, '$1');
      const json = JSON.parse(raw);
      const list = (json && json.result) || [];
      return list
        .map((x) => ({
          word: String(Array.isArray(x) ? x[0] : (x && x.q) || '').replace(/<[^>]+>/g, '').trim(),
          count: String(Array.isArray(x) ? (x[1] || '') : '')
        }))
        .filter((x) => x.word);
    } catch (e) {
      return [];
    }
  }

  /* 默认：淘宝公开下拉词 */
  const url = `https://suggest.taobao.com/sug?code=utf-8&q=${encodeURIComponent(q)}`;
  const r = await callBackground('FetchRequest', {
    url, responseType: 'text', timeout: 10000, referer: 'https://www.taobao.com/'
  }, 12000);
  if (!r || !r.success || !r.data) return [];
  try {
    const json = JSON.parse(stripJsonp(r.data));
    const list = (json && json.result) || [];
    return list
      .map((x) => ({
        word: String(Array.isArray(x) ? x[0] : '').replace(/<[^>]+>/g, '').trim(),
        count: String(Array.isArray(x) ? (x[1] || '') : '')
      }))
      .filter((x) => x.word);
  } catch (e) {
    return [];
  }
}
