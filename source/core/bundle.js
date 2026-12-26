/**
 * core/bundle.js —— 标准化「发品素材包」生成引擎（纯前端确定性流水线）
 *
 * 设计架构（契约先行 · 审计分层 · 双指标预检 · 确定性出包）：
 *   1. TARGET_PLATFORMS：内置各发品平台契约（淘宝/天猫、拼多多、抖店、1688、通用/跨境）
 *   2. buildProductDraft()：将各平台异构采集结果归一为标准 Product Draft + 多维 SKU 矩阵
 *   3. runPreflight()：计算双指标（必填就绪率 vs 已验证事实率）、输出分类 Blockers 与三态门禁
 *   4. deduplicatePictureEntries()：按文件字节比对去重主图/详情图，生成「去重说明.txt」
 *   5. buildBundleWorkbookSheets() + buildPreviewHtml()：生成 4 表发品工作簿、离线审包页与结构化 JSON
 *   6. exportProductBundle()：抓取素材 → 可选 Canvas 方图规范化 / 长图拼接 → 字节去重 → 打包 ZIP
 */
import { BANNED_WORDS, titleBytes, analyzeTitle, extractRoots } from './suggest.js';
import { resolveCategoryName } from './categories.js';
import { recallTargetCategories, getTargetFieldSpec, mapFactsToFieldSpec } from './fieldspec.js';
import { fetchBlob, safePath } from './downloader.js';
import { buildMultiSheetXlsxBytes } from './xlsx.js';
import { createZip, blobToBytes } from './zip.js';
import { callBackground, safeName, suffix, addPreZero } from './util.js';

const enc = new TextEncoder();

/* ==========================================================================
   1. 目标平台发品契约（FieldSpec Lite）
   ========================================================================== */
export const TARGET_PLATFORMS = {
  taobao: {
    key: 'taobao',
    name: '淘宝 / 天猫',
    shortName: '淘宝天猫',
    titleMax: 60,
    titleUnit: 'bytes',
    titleUnitLabel: '字节',
    minMainPics: 5,
    minDetailPics: 3,
    recMainSize: 800,
    detailWidth: 750,
    currency: '¥',
    note: '淘宝/天猫标准 60 字节标题（中文 2 字节、英文 1 字节），建议 ≥5 张 800×800 正方形主图。'
  },
  pdd: {
    key: 'pdd',
    name: '拼多多',
    shortName: '拼多多',
    titleMax: 60,
    titleUnit: 'chars',
    titleUnitLabel: '字符',
    minMainPics: 5,
    minDetailPics: 3,
    recMainSize: 800,
    detailWidth: 750,
    currency: '¥',
    note: '拼多多上限 60 字符，建议 ≥5 张 800×800 清晰主图，SKU 规格支持按维度独立分列。'
  },
  douyin: {
    key: 'douyin',
    name: '抖店',
    shortName: '抖店',
    titleMax: 60,
    titleUnit: 'chars',
    titleUnitLabel: '字符',
    minMainPics: 5,
    minDetailPics: 3,
    recMainSize: 800,
    detailWidth: 750,
    currency: '¥',
    note: '抖店商品标题上限 60 字符，严控广告法极限词与夸大宣传，建议 ≥5 张 1:1 主图。'
  },
  ali1688: {
    key: 'ali1688',
    name: '1688',
    shortName: '1688',
    titleMax: 60,
    titleUnit: 'bytes',
    titleUnitLabel: '字节',
    minMainPics: 3,
    minDetailPics: 3,
    recMainSize: 800,
    detailWidth: 790,
    currency: '¥',
    note: '1688 标准 60 字节标题，建议 ≥3 张 800×800 主图、790px 详情图与明确货号/起批价。'
  },
  crossborder: {
    key: 'crossborder',
    name: '通用 / 跨境',
    shortName: '跨境通用',
    titleMax: 200,
    titleUnit: 'chars',
    titleUnitLabel: '字符',
    minMainPics: 5,
    minDetailPics: 3,
    recMainSize: 1000,
    detailWidth: 800,
    currency: '$',
    note: '适用于国际站 / Amazon / 独立站，推荐 1000×1000 白底方图与完整 product_draft.json 交接。'
  }
};

export function getTargetSpec(key) {
  return TARGET_PLATFORMS[key] || TARGET_PLATFORMS.taobao;
}

/** 按目标平台契约计算标题长度（字节或字符） */
export function measureTitleLen(title, spec) {
  const s = String(title || '').trim();
  return spec.titleUnit === 'bytes' ? titleBytes(s) : [...s].length;
}

/** 按目标平台上限确定性裁剪标题（不截断半个字符） */
export function trimTitleToSpec(title, spec) {
  const s = String(title || '').trim();
  if (measureTitleLen(s, spec) <= spec.titleMax) return s;
  let out = '';
  for (const ch of s) {
    const next = out + ch;
    if (measureTitleLen(next, spec) > spec.titleMax) break;
    out = next;
  }
  return out.replace(/[\s/|,，、\-+]+$/, '').trim();
}

/** 确定性清洗标题中的常见广告法极限/违禁词 */
export function cleanBannedWords(title) {
  let out = String(title || '').trim();
  for (const w of BANNED_WORDS) {
    if (out.includes(w)) out = out.split(w).join('');
  }
  return out.replace(/\s{2,}/g, ' ').replace(/^[\/|,，、\-+]+|[\/|,，、\-+]+$/g, '').trim();
}

/* ==========================================================================
   2. SKU 维度解析、安全归一与矩阵审计
   ========================================================================== */
const SIZE_ALIAS_MAP = {
  XXL: '2XL',
  XXXL: '3XL',
  XXXXL: '4XL',
  XXXXXL: '5XL',
  XXS: '2XS'
};

/** 对单个规格值做确定性安全归一（只返回明确可归一的建议，不猜测歧义值） */
export function normalizeSpecValue(dimKey, rawVal) {
  const original = String(rawVal == null ? '' : rawVal).trim();
  if (!original) return { value: '', normalized: '', note: '' };

  const isSizeDim = /尺码|码数|尺寸|型号|size/i.test(String(dimKey || ''));
  let candidate = original;
  let note = '';

  /* 剥离常见括号体重建议：「M（建议90-115斤）」/「L 105-120斤」→「M」/「L」 */
  if (isSizeDim) {
    const m = original.match(/^([0-9]?X{0,4}[SML]|均码|F|\d{2,3}(?:码)?)(?:\s*[（(\[]?\s*(?:建议|适合|推荐)?\s*\d+\s*[-~～]\s*\d+\s*(?:斤|kg|KG|cm|CM)[）)\]]?)?$/i);
    if (m && m[1] && m[1] !== original) {
      candidate = m[1].toUpperCase();
      note = `规格归一建议：${original} → ${candidate}`;
    }
    const upper = candidate.toUpperCase();
    if (SIZE_ALIAS_MAP[upper]) {
      const mapped = SIZE_ALIAS_MAP[upper];
      note = `尺码标准别名：${original} → ${mapped}`;
      candidate = mapped;
    }
  }

  return { value: original, normalized: candidate, note };
}

/** 将 SKU 的 specs 字符串或 dimensions 数组解析为标准 [[key, value], ...] */
export function parseSkuDimensions(sku) {
  if (Array.isArray(sku && sku.dimensions) && sku.dimensions.length) {
    return sku.dimensions
      .map((pair) => (Array.isArray(pair) ? [String(pair[0] || '').trim(), String(pair[1] == null ? '' : pair[1]).trim()] : null))
      .filter((p) => p && p[0] && p[1]);
  }
  const raw = String((sku && (sku.specs || sku.name)) || '').trim();
  if (!raw) return [];
  const segs = raw.split(/\s*[/;；]\s*/).filter(Boolean);
  const dims = [];
  segs.forEach((seg, i) => {
    const idx = seg.indexOf(':');
    const cidx = idx >= 0 ? idx : seg.indexOf('：');
    if (cidx > 0) {
      const k = seg.slice(0, cidx).trim();
      const v = seg.slice(cidx + 1).trim();
      if (k && v) dims.push([k, v]);
    } else {
      dims.push([segs.length === 1 ? '规格' : `规格${i + 1}`, seg]);
    }
  });
  return dims;
}

function parsePriceNum(raw) {
  const m = String(raw == null ? '' : raw).replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : NaN;
}

/** 构造标准化 SKU 矩阵并做健康审计（不做无证据笛卡尔积） */
export function buildSkuMatrix(rawData) {
  const d = rawData || {};
  const ex = d.extra || {};
  const rawList = (Array.isArray(ex.skuDetails) && ex.skuDetails.length)
    ? ex.skuDetails
    : (Array.isArray(d.skus) ? d.skus.map((s, i) => ({
      skuId: '',
      specs: (s && s.name) || `规格_${i + 1}`,
      price: d.price || '',
      promoPrice: '',
      stock: '',
      imageUrl: (s && s.url) || ''
    })) : []);

  const dimKeySet = new Set();
  const seenCombo = new Map();
  let missingPrice = 0;
  let missingSpec = 0;
  let duplicateCombos = 0;
  let normHints = 0;

  const rows = rawList.map((s, i) => {
    const dims = parseSkuDimensions(s);
    const dimMap = {};
    const normNotes = [];
    dims.forEach(([k, v]) => {
      dimKeySet.add(k);
      const res = normalizeSpecValue(k, v);
      dimMap[k] = res.value;
      if (res.note) {
        normNotes.push(res.note);
        normHints += 1;
      }
    });

    const specs = String((s && s.specs) || dims.map(([k, v]) => `${k}:${v}`).join(' / ')).trim();
    if (!specs) missingSpec += 1;

    const price = String((s && s.price) != null ? s.price : '').trim();
    if (!Number.isFinite(parsePriceNum(price))) missingPrice += 1;

    const comboKey = dims.length
      ? dims.map(([k, v]) => `${k}=${normalizeSpecValue(k, v).normalized}`).join('|')
      : specs;
    const isDup = Boolean(comboKey && seenCombo.has(comboKey));
    if (isDup) duplicateCombos += 1;
    else if (comboKey) seenCombo.set(comboKey, i);

    return {
      index: i + 1,
      skuId: String((s && s.skuId) || '').trim(),
      specs,
      dimensions: dims,
      dimMap,
      price,
      promoPrice: String((s && s.promoPrice) || '').trim(),
      stock: String((s && s.stock) != null ? s.stock : '').trim(),
      imageUrl: String((s && s.imageUrl) || '').trim(),
      normNote: normNotes.join('；'),
      duplicate: isDup
    };
  });

  return {
    rows,
    dimensionKeys: Array.from(dimKeySet),
    audit: {
      total: rows.length,
      missingPrice,
      missingSpec,
      duplicateCombos,
      normHints,
      healthy: rows.length > 0 && missingSpec === 0 && duplicateCombos === 0
    }
  };
}

/* ==========================================================================
   3. Product Draft 统一商品草稿
   ========================================================================== */
function extractAttributes(rawData, overrides) {
  const d = rawData || {};
  const ex = d.extra || {};
  const attrs = [];
  const seen = new Set();
  const push = (k, v, source = '来源采集') => {
    const kk = String(k || '').trim();
    const vv = String(v == null ? '' : v).trim();
    if (!kk || !vv || vv === '—' || seen.has(kk)) return;
    seen.add(kk);
    attrs.push({ key: kk, value: vv, source });
  };

  if (overrides.brand) push('品牌', overrides.brand, '人工补录');
  if (overrides.itemNo || ex.itemNo) push('货号', overrides.itemNo || ex.itemNo, overrides.itemNo ? '人工补录' : '来源采集');
  if (overrides.deliverFrom || ex.deliverFrom) push('发货地', overrides.deliverFrom || ex.deliverFrom, overrides.deliverFrom ? '人工补录' : '来源采集');
  if (ex.freight) push('运费说明', ex.freight, '来源采集');
  if (d.category || overrides.category) push('所属类目', overrides.category || d.category, overrides.category ? '人工补录' : '来源采集');
  if (d.shopName) push('来源店铺', d.shopName, '来源采集');
  if (d.platform) push('来源平台', d.platform, '来源采集');
  if (d.itemId) push('来源商品ID', d.itemId, '来源采集');

  /* 解析 extra.skuProps（形如「材质:纯棉 / 风格:通勤」） */
  if (ex.skuProps) {
    String(ex.skuProps).split(/\s*[/;；]\s*/).forEach((seg) => {
      const idx = seg.indexOf(':');
      const cidx = idx >= 0 ? idx : seg.indexOf('：');
      if (cidx > 0) {
        const k = seg.slice(0, cidx).trim();
        const v = seg.slice(cidx + 1).trim();
        if (k && v && !/^\(\d+\)$/.test(v)) push(k, v, '来源采集');
      }
    });
  }

  /* 兼容结构化属性列表（部分适配器/详情页提供 extra.attrs / extra.params） */
  const extraPairs = ex.attrs || ex.params || ex.properties;
  if (Array.isArray(extraPairs)) {
    extraPairs.forEach((p) => {
      if (p && p.name && p.value) push(p.name, p.value, '来源采集');
      else if (Array.isArray(p) && p.length >= 2) push(p[0], p[1], '来源采集');
    });
  } else if (extraPairs && typeof extraPairs === 'object') {
    Object.entries(extraPairs).forEach(([k, v]) => push(k, v, '来源采集'));
  }

  /* 用户自定义补充属性（每行「属性名:属性值」） */
  if (overrides.customAttrs) {
    String(overrides.customAttrs).split(/\r?\n/).forEach((line) => {
      const t = line.trim();
      if (!t) return;
      const idx = t.indexOf(':');
      const cidx = idx >= 0 ? idx : t.indexOf('：');
      if (cidx > 0) push(t.slice(0, cidx), t.slice(cidx + 1), '人工补录');
    });
  }

  return attrs;
}

/**
 * 构建标准化 Product Draft
 * @param {object} rawData 适配器 extract() 输出
 * @param {object} overrides 弹窗中用户确认或微调的字段
 */
export function buildProductDraft(rawData, overrides = {}) {
  const d = rawData || {};
  const ex = d.extra || {};
  const skuMatrix = buildSkuMatrix(d);

  const sourceTitle = String(d.title || '').trim();
  const title = overrides.title != null ? String(overrides.title).trim() : sourceTitle;
  const price = overrides.price != null && String(overrides.price).trim() !== ''
    ? String(overrides.price).trim()
    : String(d.price || '').trim();
  const rawCategory = overrides.category != null ? String(overrides.category).trim() : String(d.category || '').trim();
  const category = resolveCategoryName({
    platform: d.platform,
    category: rawCategory,
    categoryId: ex.categoryId,
    rootCategoryId: ex.rootCategoryId,
    title,
    attrs: ex.attrs || ex.params
  });
  const itemNo = overrides.itemNo != null ? String(overrides.itemNo).trim() : String(ex.itemNo || '').trim();
  const deliverFrom = overrides.deliverFrom != null ? String(overrides.deliverFrom).trim() : String(ex.deliverFrom || '').trim();
  const brand = overrides.brand != null ? String(overrides.brand).trim() : String(ex.brand || '').trim();

  const mainImages = Array.from(new Set((d.images || []).filter(Boolean)));
  const detailImages = Array.from(new Set((d.descImages || []).filter(Boolean)));
  const videos = Array.from(new Set((d.videos || []).filter(Boolean)));

  /* 汇总 SKU 图（保留规格名映射，不去重丢规格） */
  const skuImages = [];
  const seenSkuImg = new Set();
  if (Array.isArray(d.skus) && d.skus.length) {
    d.skus.forEach((s, i) => {
      const u = s && s.url;
      if (!u || seenSkuImg.has(u)) return;
      seenSkuImg.add(u);
      skuImages.push({ name: (s.name || `SKU_${addPreZero(i + 1, 2)}`).trim(), url: u });
    });
  }
  skuMatrix.rows.forEach((row, i) => {
    if (!row.imageUrl || seenSkuImg.has(row.imageUrl)) return;
    seenSkuImg.add(row.imageUrl);
    skuImages.push({ name: row.specs || `SKU_${addPreZero(i + 1, 2)}`, url: row.imageUrl });
  });

  const productId = `${safeName(d.platform || 'SP', 10)}_${d.itemId || Date.now().toString(36)}`;

  return {
    schemaVersion: 'shopprism.product-draft.v1',
    productId,
    capturedAt: new Date().toISOString(),
    sourcePlatform: String(d.platform || '').trim(),
    sourceItemId: String(d.itemId || '').trim(),
    sourceUrl: String(d.url || '').trim(),
    shopName: String(d.shopName || '').trim(),
    sourceTitle,
    title,
    titleEdited: title !== sourceTitle,
    category,
    price,
    sales: String(d.sales || '').trim(),
    itemNo,
    deliverFrom,
    brand,
    attributes: extractAttributes(d, overrides),
    skus: skuMatrix.rows,
    skuDimensionKeys: skuMatrix.dimensionKeys,
    skuAudit: skuMatrix.audit,
    assets: {
      mainImages,
      skuImages,
      detailImages,
      videos
    }
  };
}

/* ==========================================================================
   4. Preflight Gate（目标平台独立召回 + FieldSpec 逐格校验 + 双指标 + 三态门禁）
   ========================================================================== */
export function runPreflight(draft, targetKey = 'taobao', opts = {}) {
  const spec = getTargetSpec(targetKey);
  const titleDiag = analyzeTitle(draft.title);
  const titleLen = measureTitleLen(draft.title, spec);

  /* 目标平台独立召回 Top-3 候选叶子类目（绝不直接套用来源平台 catId） */
  const recall = recallTargetCategories(draft, spec.key, 3);
  const chosenLeafId = opts.selectedLeafId || recall.recommendedId;
  const fieldSpec = getTargetFieldSpec(spec.key, chosenLeafId);
  const mappedFields = mapFactsToFieldSpec(draft, fieldSpec, opts.fieldOverrides || {});
  const leafConfirmed = Boolean(recall.locked || opts.leafConfirmed);

  const blockers = [];
  const safeFixes = [];

  /* 必填检查项清单（核心资产 + 目标平台叶子类目 + 该类目 FieldSpec 必填属性） */
  const checks = [
    { key: 'title', label: '商品标题', filled: Boolean(draft.title), verified: Boolean(draft.title) && titleDiag.banned.length === 0 && titleLen <= spec.titleMax },
    { key: 'price', label: '商品价格', filled: Number.isFinite(parsePriceNum(draft.price)), verified: Number.isFinite(parsePriceNum(draft.price)) },
    { key: 'mainImages', label: '商品主图', filled: draft.assets.mainImages.length > 0, verified: draft.assets.mainImages.length >= spec.minMainPics },
    { key: 'detailImages', label: '商品详情图', filled: draft.assets.detailImages.length > 0, verified: draft.assets.detailImages.length >= spec.minDetailPics },
    { key: 'targetLeaf', label: `${spec.shortName}叶子类目`, filled: Boolean(fieldSpec.leaf && fieldSpec.leaf.id), verified: leafConfirmed && fieldSpec.leaf.domain !== 'general' },
    { key: 'skus', label: 'SKU / 规格', filled: draft.skus.length > 0, verified: draft.skuAudit.healthy }
  ];

  /* 纳入该目标平台 × 叶子类目的 FieldSpec 必填字段（逐格校验） */
  mappedFields.filter((f) => f.required).forEach((f) => {
    checks.push({
      key: `fs:${f.key}`,
      label: f.label,
      filled: Boolean(f.value),
      verified: f.status === 'verified'
    });
  });

  /* 1. 必传素材校验 */
  if (!draft.assets.mainImages.length) {
    blockers.push({
      type: 'required_asset',
      severity: 'blocking',
      field: '主图',
      message: '未采集到主图',
      suggestion: '请确认商品页图片已加载完毕，刷新面板后重试'
    });
  } else if (draft.assets.mainImages.length < spec.minMainPics) {
    blockers.push({
      type: 'required_asset',
      severity: 'warning',
      field: '主图',
      message: `仅 ${draft.assets.mainImages.length} 张（建议 ≥${spec.minMainPics} 张）`,
      suggestion: '可正常导出，发品前建议补充多角度主图'
    });
  }

  if (!draft.assets.detailImages.length) {
    blockers.push({
      type: 'required_asset',
      severity: 'warning',
      field: '详情图',
      message: '暂未采集到详情图',
      suggestion: '可点下方「补采详情图」，或导出时自动等待详情接口返回'
    });
  }

  /* 2. 标题合规与长度校验 */
  if (!draft.title) {
    blockers.push({
      type: 'source_fact',
      severity: 'blocking',
      field: '标题',
      message: '标题为空',
      suggestion: '请填写目标平台发品标题'
    });
  } else {
    if (titleDiag.banned.length) {
      blockers.push({
        type: 'compliance_fact',
        severity: 'warning',
        field: '标题',
        message: `含敏感词：${titleDiag.banned.slice(0, 4).join('、')}`,
        suggestion: '点击「修复」自动剔除常见广告法极限词',
        autoFix: 'clean-banned'
      });
      safeFixes.push({ id: 'clean-banned', label: '清洗违禁词' });
    }
    if (titleLen > spec.titleMax) {
      blockers.push({
        type: 'title_limit',
        severity: 'warning',
        field: '标题',
        message: `超出上限（${titleLen}/${spec.titleMax} ${spec.titleUnitLabel}）`,
        suggestion: `点击「修复」按 ${spec.titleMax} ${spec.titleUnitLabel} 自动裁剪`,
        autoFix: 'trim-title'
      });
      safeFixes.push({ id: 'trim-title', label: `裁剪至 ${spec.titleMax} ${spec.titleUnitLabel}` });
    }
  }

  /* 3. 目标叶子类目确认校验 */
  if (!leafConfirmed || fieldSpec.leaf.domain === 'general') {
    blockers.push({
      type: 'target_category',
      severity: 'warning',
      field: `${spec.shortName}类目`,
      message: fieldSpec.leaf.domain === 'general' ? '未命中细分叶子类目' : '有多个候选类目，待确认',
      suggestion: `请从 ${spec.shortName} 候选类目中点选确认目标叶子`
    });
  }

  /* 4. 目标平台 FieldSpec 必填属性逐格校验 */
  mappedFields.forEach((f) => {
    if (f.required && f.status === 'missing') {
      blockers.push({
        type: 'fieldspec_required',
        severity: 'warning',
        field: f.label,
        message: `${spec.shortName}必填属性缺失`,
        suggestion: f.note || `请在当前平台补填「${f.label}」`
      });
    } else if (f.required && f.status === 'inferred') {
      blockers.push({
        type: 'pending_confirmation',
        severity: 'info',
        field: f.label,
        message: `「${f.value}」为自动提取，待核对`,
        suggestion: f.note || `请确认「${f.label}」是否符合 ${spec.shortName} 类目枚举`
      });
    }
  });

  /* 5. 来源事实校验 */
  if (!Number.isFinite(parsePriceNum(draft.price))) {
    blockers.push({
      type: 'source_fact',
      severity: 'warning',
      field: '售价',
      message: '未识别到售价',
      suggestion: '请手动补充参考售价'
    });
  }

  /* 6. SKU 矩阵审计 */
  if (draft.skuAudit.duplicateCombos > 0) {
    blockers.push({
      type: 'sku_audit',
      severity: 'warning',
      field: 'SKU',
      message: `${draft.skuAudit.duplicateCombos} 条规格重复`,
      suggestion: '导出表已标出，请在「SKU明细」核对去重'
    });
  }
  if (draft.skuAudit.missingPrice > 0 && draft.skus.length > 0) {
    blockers.push({
      type: 'sku_audit',
      severity: 'warning',
      field: 'SKU',
      message: `${draft.skuAudit.missingPrice}/${draft.skus.length} 项缺独立价格`,
      suggestion: '导入后台前请核对各 SKU 售价'
    });
  }
  if (draft.skuAudit.normHints > 0) {
    blockers.push({
      type: 'pending_confirmation',
      severity: 'info',
      field: 'SKU',
      message: `${draft.skuAudit.normHints} 处尺码可标准化`,
      suggestion: '如 XXL→2XL、剥离体重建议，已写入「归一建议」列供核对'
    });
  }

  /* 7. 固定合规提醒 */
  const complianceNotice = '本素材包由来源商品页自动整理生成：系统不编造品牌授权、质检证书或尺码三围；正式上架前请务必核实知识产权、商标版权、真实库存与平台类目合规要求。';

  const filledCount = checks.filter((c) => c.filled).length;
  const verifiedCount = checks.filter((c) => c.verified).length;
  const requiredFillRate = Math.round((filledCount / checks.length) * 100);
  const verifiedFactRate = Math.round((verifiedCount / checks.length) * 100);

  const hasBlocking = blockers.some((b) => b.severity === 'blocking');
  const hasWarning = blockers.some((b) => b.severity === 'warning');
  const gate = hasBlocking ? 'BLOCKED' : (hasWarning ? 'NEEDS_CONFIRMATION' : 'READY');

  return {
    schemaVersion: 'shopprism.preflight.v2',
    targetPlatform: spec.key,
    targetPlatformName: spec.name,
    targetShortName: spec.shortName,
    recall,
    targetLeaf: fieldSpec.leaf,
    leafConfirmed,
    fieldSpec: {
      specId: fieldSpec.specId,
      leafId: fieldSpec.leaf.id,
      leafPath: fieldSpec.leaf.path,
      domain: fieldSpec.leaf.domain
    },
    mappedFields,
    gate,
    gateLabel: gate === 'READY' ? '可直接交付发品' : (gate === 'NEEDS_CONFIRMATION' ? '存在待确认项（可导出）' : '存在必填阻断项'),
    metrics: {
      requiredFillRate,
      verifiedFactRate,
      filledCount,
      verifiedCount,
      totalChecks: checks.length,
      titleLen,
      titleMax: spec.titleMax,
      titleUnitLabel: spec.titleUnitLabel,
      titleScore: titleDiag.score,
      roots: extractRoots(draft.title).slice(0, 12)
    },
    checks,
    blockers,
    safeFixes,
    complianceNotice,
    options: {
      mainImageMode: opts.mainImageMode || 'original',
      deduplicate: opts.deduplicate !== false,
      includeStitch: Boolean(opts.includeStitch),
      stitchWidth: Number(opts.stitchWidth) || spec.detailWidth
    }
  };
}

/**
 * 多目标平台并行预检（同一次来源采集，分别对每个目标平台独立召回叶子类目与校验 FieldSpec）
 * @param {object} draft
 * @param {Array<{targetKey:string, selectedLeafId?:string, leafConfirmed?:boolean, fieldOverrides?:object}>} targetConfigs
 * @param {object} commonOpts
 */
export function runMultiTargetPreflight(draft, targetConfigs = [], commonOpts = {}) {
  const list = (Array.isArray(targetConfigs) && targetConfigs.length)
    ? targetConfigs
    : [{ targetKey: 'taobao' }];
  const targets = list.map((cfg) => runPreflight(draft, cfg.targetKey, {
    ...commonOpts,
    selectedLeafId: cfg.selectedLeafId,
    leafConfirmed: cfg.leafConfirmed,
    fieldOverrides: cfg.fieldOverrides
  }));

  const hasBlocked = targets.some((t) => t.gate === 'BLOCKED');
  const hasWarn = targets.some((t) => t.gate === 'NEEDS_CONFIRMATION');
  const overallGate = hasBlocked ? 'BLOCKED' : (hasWarn ? 'NEEDS_CONFIRMATION' : 'READY');

  return {
    schemaVersion: 'shopprism.multi-preflight.v1',
    multiTarget: targets.length > 1,
    targetKeys: targets.map((t) => t.targetPlatform),
    overallGate,
    targets,
    complianceNotice: targets[0].complianceNotice
  };
}

/* ==========================================================================
   5. 字节级图片去重（优先留主图，SKU 图独立保留）
   ========================================================================== */
export function deduplicatePictureEntries(entries, { crossGroup = true } = {}) {
  const groups = new Map([['商品主图', []], ['商品详情图', []]]);
  for (const entry of entries) {
    if (!entry || !entry.data || !entry.name || entry.name.endsWith('.txt')) continue;
    const folder = entry.name.split('/')[0];
    if (groups.has(folder)) groups.get(folder).push(entry);
  }

  const bySize = new Map();
  const removed = new Set();
  const notes = [];
  const mappings = [];

  for (const [group, photos] of groups) {
    if (!crossGroup) bySize.clear();
    const lines = [];
    for (const photo of photos) {
      const bytes = photo.data;
      const bucket = bySize.get(bytes.length) || [];
      const original = bucket.find((e) => e.data.length === bytes.length && e.data.every((b, idx) => b === bytes[idx]));
      if (original) {
        removed.add(photo);
        const line = `${photo.name} → ${original.name}`;
        lines.push(line);
        mappings.push({ removed: photo.name, kept: original.name, group });
      } else {
        bucket.push(photo);
        bySize.set(bytes.length, bucket);
      }
    }
    if (lines.length) {
      const text = [
        '以下图片与右侧保留文件字节内容完全相同，已自动合并去重（保留原编号便于核对）：',
        ...lines
      ].join('\r\n');
      notes.push({
        name: `${group}/去重说明.txt`,
        data: enc.encode('\uFEFF' + text)
      });
    }
  }

  if (!removed.size) return { removedCount: 0, mappings: [], notice: '' };
  const kept = entries.filter((e) => !removed.has(e));
  entries.splice(0, entries.length, ...kept, ...notes);
  return {
    removedCount: removed.size,
    mappings,
    notice: `已按字节内容合并 ${removed.size} 张重复图片（详见各目录「去重说明.txt」）`
  };
}

/* ==========================================================================
   6. Canvas 主图规范化（统一 800×800 / 1000×1000 白底方图）
   ========================================================================== */
function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e || new Error('图片解码失败')); };
    img.src = url;
  });
}

async function normalizeSquareImageBlob(blob, size = 800, quality = 0.92) {
  const img = await blobToImage(blob);
  const w = img.naturalWidth || 1;
  const h = img.naturalHeight || 1;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  const scale = Math.min(size / w, size / h);
  const dw = Math.round(w * scale);
  const dh = Math.round(h * scale);
  const dx = Math.round((size - dw) / 2);
  const dy = Math.round((size - dh) / 2);
  ctx.drawImage(img, dx, dy, dw, dh);
  return new Promise((resolve, reject) => {
    canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('方图导出失败'))), 'image/jpeg', quality);
  });
}

/** 从已下载的详情图 Blob 本地拼接为 750/790/800px 长图（零重复网络请求！） */
async function stitchFromBlobs(blobs, targetWidth = 750, quality = 0.92) {
  const MAX_H = 14000;
  const MAX_N = 30;
  const imgs = [];
  for (const b of blobs) {
    try {
      const img = await blobToImage(b);
      if (img.naturalWidth > 20 && img.naturalHeight > 20) imgs.push(img);
    } catch (e) { /* 跳过损坏图 */ }
  }
  if (!imgs.length) return [];

  const slices = [];
  let cur = [];
  let curH = 0;
  for (const img of imgs) {
    const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * targetWidth));
    if (cur.length && (curH + h > MAX_H || cur.length >= MAX_N)) {
      slices.push({ items: cur, height: curH });
      cur = [];
      curH = 0;
    }
    cur.push({ img, h });
    curH += h;
  }
  if (cur.length) slices.push({ items: cur, height: curH });

  const out = [];
  for (let i = 0; i < slices.length; i++) {
    const sl = slices[i];
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = sl.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, sl.height);
    let y = 0;
    for (const item of sl.items) {
      ctx.drawImage(item.img, 0, y, targetWidth, item.h);
      y += item.h;
    }
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('长图导出失败'))), 'image/jpeg', quality);
    });
    const bytes = await blobToBytes(blob);
    const suffixPart = slices.length > 1 ? `_${addPreZero(i + 1, 2)}` : '';
    out.push({ name: `商品详情长图/详情长图_${targetWidth}px${suffixPart}.jpg`, data: bytes });
  }
  return out;
}

/* ==========================================================================
   7. 按目标平台独立投影的发品工作簿（商品信息.xlsx）+ 离线审包总览 HTML
   ========================================================================== */
function normalizeTargetReports(preflightOrMulti) {
  if (preflightOrMulti && Array.isArray(preflightOrMulti.targets) && preflightOrMulti.targets.length) {
    return preflightOrMulti.targets;
  }
  return preflightOrMulti ? [preflightOrMulti] : [];
}

const STATUS_LABEL = {
  verified: '已验证',
  inferred: '待确认',
  missing: '缺失',
  invalid: '异常'
};

export function buildBundleWorkbookSheets(draft, preflightOrMulti, assetSummary = {}, dedupMappings = []) {
  const reports = normalizeTargetReports(preflightOrMulti);
  const dimKeys = draft.skuDimensionKeys || [];
  const mainCnt = assetSummary.mainCount != null ? assetSummary.mainCount : draft.assets.mainImages.length;
  const skuCnt = assetSummary.skuCount != null ? assetSummary.skuCount : draft.assets.skuImages.length;
  const detailCnt = assetSummary.detailCount != null ? assetSummary.detailCount : draft.assets.detailImages.length;
  const videoCnt = assetSummary.videoCount != null ? assetSummary.videoCount : draft.assets.videos.length;

  /* 按每个目标平台独立投影专属发品 Sheet（各自叶子类目、各自 FieldSpec 字段与枚举，绝不硬塞跨平台字段） */
  const platformSheets = reports.map((pf) => {
    const spec = getTargetSpec(pf.targetPlatform);
    const leafPath = (pf.targetLeaf && pf.targetLeaf.path) || '';
    const sheetName = `${spec.shortName}_发品表`.slice(0, 31);
    const titleFit = pf.metrics.titleLen <= spec.titleMax;
    const rows = [
      ['目标平台', '系统', spec.name, '目标契约', '已验证', `上限 ${spec.titleMax}${spec.titleUnitLabel} · 主图 ${spec.recMainSize}px`],
      ['目标叶子类目', '必填', leafPath, pf.leafConfirmed ? '目标树确认' : '候选待确认', pf.leafConfirmed ? '已验证' : '待确认', `FieldSpec: ${(pf.fieldSpec && pf.fieldSpec.specId) || ''}`],
      ['商品标题', '必填', draft.title || '', draft.titleEdited ? '人工编辑' : '来源采集', titleFit ? '已验证' : '待确认', `${pf.metrics.titleLen}/${spec.titleMax} ${spec.titleUnitLabel}`],
      [`销售价(${spec.currency})`, '必填', draft.price || '', '来源事实', Number.isFinite(parsePriceNum(draft.price)) ? '已验证' : '缺失', ''],
      ['商品主图目录', '必填', `商品主图/ (${mainCnt}张)`, '素材打包', mainCnt >= spec.minMainPics ? '已验证' : (mainCnt ? '待确认' : '缺失'), `建议 ≥${spec.minMainPics} 张`],
      ['SKU规格图目录', '选填', `SKU规格图/ (${skuCnt}张)`, '素材打包', '已验证', '独立保留不跨组去重'],
      ['商品详情图目录', '必填', `商品详情图/ (${detailCnt}张)`, '素材打包', detailCnt >= spec.minDetailPics ? '已验证' : '待确认', `建议宽 ${spec.detailWidth}px`],
      ['商品视频目录', '选填', `商品视频/ (${videoCnt}个)`, '素材打包', '已验证', ''],
      ...(pf.mappedFields || []).map((f) => [
        f.label,
        f.required ? '必填' : '选填',
        f.value || '',
        f.source || '',
        STATUS_LABEL[f.status] || f.status,
        f.note || (Array.isArray(f.options) && f.options.length ? `可选：${f.options.join(' / ')}` : '')
      ]),
      ['来源语义类目（仅参考）', '参考', draft.category || '', `${draft.sourcePlatform || '来源'}采集`, '已验证', '仅作来源参考，非目标平台 catId'],
      ['来源商品链接', '参考', draft.sourceUrl || '', draft.sourcePlatform || '', '已验证', `来源ID: ${draft.sourceItemId || ''}`]
    ];
    return {
      name: sheetName,
      headers: ['字段名称', '是否必填', '填值', '数据来源', '校验状态', '平台枚举 / 说明'],
      rows
    };
  });

  /* 共享 Sheet：多维分列 SKU 明细 */
  const skuImgPathByUrl = assetSummary.skuPathByUrl || {};
  const skuSheet = {
    name: 'SKU明细',
    headers: ['序号', 'SKU ID', '规格组合', ...dimKeys, '价格', '优惠价', '库存', '本地规格图', '规格图链接', '归一与审计提示'],
    rows: draft.skus.length
      ? draft.skus.map((s, i) => [
        i + 1,
        s.skuId || '',
        s.specs || '',
        ...dimKeys.map((k) => (s.dimMap && s.dimMap[k]) || ''),
        s.price || '',
        s.promoPrice || '',
        s.stock || '',
        (s.imageUrl && skuImgPathByUrl[s.imageUrl]) || '',
        s.imageUrl || '',
        [s.duplicate ? '重复规格组合' : '', s.normNote].filter(Boolean).join('；')
      ])
      : [['1', '', '单规格（来源未提供独立 SKU 矩阵）', ...dimKeys.map(() => ''), draft.price || '', '', '', '', '', '请发品时按实际库存填写']]
  };

  /* 共享 Sheet：来源商品属性参数（完整保留来源事实） */
  const attrSheet = {
    name: '来源商品属性',
    headers: ['序号', '属性名称', '属性值', '数据来源'],
    rows: draft.attributes.length
      ? draft.attributes.map((a, i) => [i + 1, a.key, a.value, a.source])
      : [['1', '提示', '来源页未提取到结构化属性参数', '系统提示']]
  };

  /* 共享 Sheet：分平台发布前预检与去重报告 */
  const reportRows = [];
  reports.forEach((pf) => {
    const spec = getTargetSpec(pf.targetPlatform);
    reportRows.push([
      spec.shortName,
      '预检门禁',
      pf.gate,
      'summary',
      `${pf.gateLabel}（目标类目：${(pf.targetLeaf && pf.targetLeaf.path) || '未确认'}）`,
      `必填覆盖 ${pf.metrics.requiredFillRate}% · 达标校验 ${pf.metrics.verifiedFactRate}%`
    ]);
    (pf.blockers || []).forEach((b) => {
      reportRows.push([spec.shortName, b.field, b.severity, b.type, b.message, b.suggestion]);
    });
  });
  dedupMappings.forEach((m) => {
    reportRows.push(['共享素材', m.group, 'info', 'image_dedup', `重复图合并：${m.removed}`, `保留原图：${m.kept}`]);
  });
  if (reports[0]) {
    reportRows.push(['通用', '合规声明', 'info', 'compliance_notice', reports[0].complianceNotice, '正式提交上架前请人工复核']);
  }

  const reportSheet = {
    name: '发布前预检报告',
    headers: ['目标平台', '检查项', '级别', '类型', '检查结果', '处理建议'],
    rows: reportRows
  };

  return [...platformSheets, skuSheet, attrSheet, reportSheet];
}

const htmlEsc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 生成离线双击即可审包的多平台现代浅色总览页（00_发品预检总览.html） */
export function buildPreviewHtml(draft, preflightOrMulti, fileList = [], dedupInfo = {}) {
  const reports = normalizeTargetReports(preflightOrMulti);
  const first = reports[0];
  const mainFiles = fileList.filter((f) => f.startsWith('商品主图/') && !f.endsWith('.txt'));
  const skuFiles = fileList.filter((f) => f.startsWith('SKU规格图/') && !f.endsWith('.txt'));
  const detailFiles = fileList.filter((f) => f.startsWith('商品详情图/') && !f.endsWith('.txt'));
  const stitchFiles = fileList.filter((f) => f.startsWith('商品详情长图/'));

  const gateStyle = (g) => g === 'READY'
    ? { c: '#059669', bg: '#ecfdf5', txt: '预检通过' }
    : (g === 'BLOCKED' ? { c: '#dc2626', bg: '#fef2f2', txt: '存在阻断' } : { c: '#d97706', bg: '#fffbeb', txt: '待确认' });

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>发品预检总览 · ${htmlEsc(draft.title || draft.productId)}</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#f8fafc;color:#0f172a;font:13.5px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;padding:24px}
  .wrap{max-width:1120px;margin:0 auto;display:flex;flex-direction:column;gap:16px}
  .card{background:#fff;border:1px solid rgba(15,23,42,.08);border-radius:14px;padding:18px 20px;box-shadow:0 2px 10px rgba(15,23,42,.04)}
  .hd{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .brand{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .badge{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600}
  .title{font-size:17px;font-weight:700;margin:10px 0 8px;color:#0f172a}
  .btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid rgba(15,23,42,.14);background:#fff;color:#0f172a;font-size:12px;font-weight:500;cursor:pointer}
  .btn:hover{background:#f1f5f9}
  .btn.pri{background:#0f172a;border-color:#0f172a;color:#fff}
  .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:12px}
  .kpi{background:#f8fafc;border:1px solid rgba(15,23,42,.06);border-radius:10px;padding:10px 12px}
  .kpi span{display:block;font-size:11.5px;color:#64748b}
  .kpi b{font-size:16px;color:#0f172a;font-variant-numeric:tabular-nums}
  .sec-t{font-size:14px;font-weight:700;margin:0 0 12px;display:flex;align-items:center;gap:7px}
  .sec-t::before{content:"";width:3px;height:14px;border-radius:2px;background:#2563eb;display:inline-block}
  .plat-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}
  .plat-box{background:#f8fafc;border:1px solid rgba(15,23,42,.08);border-radius:12px;padding:14px}
  .plat-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
  .plat-leaf{font-size:12px;color:#334155;margin-bottom:10px}
  .st-tag{display:inline-block;padding:1px 6px;border-radius:4px;font-size:11px;font-weight:600}
  .st-verified{background:#ecfdf5;color:#059669}
  .st-inferred{background:#eff6ff;color:#2563eb}
  .st-missing{background:#fffbeb;color:#b45309}
  .blk{display:flex;flex-direction:column;gap:6px;margin-top:10px}
  .blk-item{padding:7px 10px;border-radius:8px;background:#fff;border-left:3px solid #f59e0b;font-size:12px}
  .blk-item.blocking{border-left-color:#ef4444;background:#fef2f2}
  .blk-item.info{border-left-color:#2563eb}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}
  .pic{background:#f8fafc;border:1px solid rgba(15,23,42,.08);border-radius:10px;overflow:hidden;text-decoration:none;color:inherit}
  .pic img{width:100%;aspect-ratio:1/1;object-fit:cover;display:block;background:#fff}
  .pic span{display:block;padding:5px 7px;font-size:11px;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  table{width:100%;border-collapse:collapse;font-size:12px}
  th,td{padding:6px 8px;border-bottom:1px solid rgba(15,23,42,.07);text-align:left;vertical-align:top}
  th{background:#f1f5f9;color:#475569;font-weight:600}
  .note{font-size:12px;color:#64748b;background:#f8fafc;border-radius:10px;padding:10px 12px;margin-top:10px}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="hd">
      <div class="brand">
        <strong>ShopPrism 发品素材包</strong>
        ${reports.map((pf) => `<span class="badge" style="background:#eff6ff;color:#2563eb">${htmlEsc(pf.targetShortName || pf.targetPlatformName)}</span>`).join('')}
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn pri" onclick="copyText(${JSON.stringify(draft.title || '')}, this)">复制标题</button>
        <button class="btn" onclick="copyText(${JSON.stringify(draft.sourceUrl || '')}, this)">复制来源链接</button>
      </div>
    </div>
    <div class="title">${htmlEsc(draft.title || '未命名商品')}</div>
    <div class="kpis">
      <div class="kpi"><span>来源平台 / 类目</span><b>${htmlEsc(draft.sourcePlatform || '—')}${draft.category ? ` · ${htmlEsc(draft.category)}` : ''}</b></div>
      <div class="kpi"><span>参考售价</span><b>${draft.price ? htmlEsc(draft.price) : '未填写'}</b></div>
      <div class="kpi"><span>素材数量</span><b>主图 ${mainFiles.length} · 详情 ${detailFiles.length} · SKU图 ${skuFiles.length}</b></div>
      <div class="kpi"><span>SKU 组合数</span><b>${draft.skus.length}</b></div>
    </div>
    <div class="note">${htmlEsc((first && first.complianceNotice) || '')}${dedupInfo.notice ? `<br/>${htmlEsc(dedupInfo.notice)}` : ''}</div>
  </div>

  <div class="card">
    <h2 class="sec-t">目标平台契约与预检（${reports.length} 个平台）</h2>
    <div class="plat-grid">
      ${reports.map((pf) => {
        const gs = gateStyle(pf.gate);
        return `
        <div class="plat-box">
          <div class="plat-hd">
            <strong>${htmlEsc(pf.targetPlatformName)}</strong>
            <span class="badge" style="background:${gs.bg};color:${gs.c}">${gs.txt} · ${pf.metrics.requiredFillRate}%/${pf.metrics.verifiedFactRate}%</span>
          </div>
          <div class="plat-leaf">目标类目：<b>${htmlEsc((pf.targetLeaf && pf.targetLeaf.path) || '未确认')}</b></div>
          <table>
            <thead><tr><th>字段</th><th>填值</th><th>状态</th></tr></thead>
            <tbody>
              ${(pf.mappedFields || []).map((f) => `
                <tr>
                  <td>${htmlEsc(f.label)}${f.required ? ' *' : ''}</td>
                  <td>${htmlEsc(f.value || '—')}</td>
                  <td><span class="st-tag st-${htmlEsc(f.status)}">${htmlEsc(STATUS_LABEL[f.status] || f.status)}</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
          ${pf.blockers.length ? `
            <div class="blk">
              ${pf.blockers.map((b) => `<div class="blk-item ${htmlEsc(b.severity)}"><b>${htmlEsc(b.field)}</b>：${htmlEsc(b.message)}</div>`).join('')}
            </div>` : ''}
        </div>`;
      }).join('')}
    </div>
  </div>

  ${mainFiles.length ? `
  <div class="card">
    <h2 class="sec-t">商品主图（${mainFiles.length} 张）</h2>
    <div class="grid">
      ${mainFiles.map((f) => `<a class="pic" href="${htmlEsc(f)}" target="_blank"><img src="${htmlEsc(f)}" loading="lazy" /><span>${htmlEsc(f.split('/').pop())}</span></a>`).join('')}
    </div>
  </div>` : ''}

  ${skuFiles.length ? `
  <div class="card">
    <h2 class="sec-t">SKU 规格图（${skuFiles.length} 张）</h2>
    <div class="grid">
      ${skuFiles.map((f) => `<a class="pic" href="${htmlEsc(f)}" target="_blank"><img src="${htmlEsc(f)}" loading="lazy" /><span>${htmlEsc(f.split('/').pop())}</span></a>`).join('')}
    </div>
  </div>` : ''}

  <div class="card">
    <h2 class="sec-t">SKU 明细（${draft.skus.length}）</h2>
    <div style="overflow:auto">
      <table>
        <thead><tr><th>#</th><th>SKU ID</th><th>规格组合</th><th>价格</th><th>库存</th><th>归一提示</th></tr></thead>
        <tbody>
          ${draft.skus.slice(0, 200).map((s) => `
            <tr>
              <td>${s.index}</td>
              <td>${htmlEsc(s.skuId || '—')}</td>
              <td>${htmlEsc(s.specs || '—')}</td>
              <td>${htmlEsc(s.price || '—')}</td>
              <td>${htmlEsc(s.stock || '—')}</td>
              <td>${htmlEsc(s.normNote || (s.duplicate ? '重复组合' : '—'))}</td>
            </tr>`).join('') || '<tr><td colspan="6">暂无多规格矩阵</td></tr>'}
        </tbody>
      </table>
    </div>
  </div>

  ${draft.attributes.length ? `
  <div class="card">
    <h2 class="sec-t">来源商品属性（${draft.attributes.length}）</h2>
    <table>
      <thead><tr><th>属性名</th><th>属性值</th><th>来源</th></tr></thead>
      <tbody>
        ${draft.attributes.map((a) => `<tr><td>${htmlEsc(a.key)}</td><td>${htmlEsc(a.value)}</td><td>${htmlEsc(a.source)}</td></tr>`).join('')}
      </tbody>
    </table>
  </div>` : ''}

  ${detailFiles.length || stitchFiles.length ? `
  <div class="card">
    <h2 class="sec-t">商品详情图（${detailFiles.length} 张${stitchFiles.length ? ` · 含 ${stitchFiles.length} 张拼接长图` : ''}）</h2>
    ${stitchFiles.length ? `<div style="margin-bottom:10px;display:flex;gap:8px;flex-wrap:wrap">${stitchFiles.map((f) => `<a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="${htmlEsc(f)}" target="_blank">查看 ${htmlEsc(f.split('/').pop())} ↗</a>`).join('')}</div>` : ''}
    <div class="grid">
      ${detailFiles.slice(0, 60).map((f) => `<a class="pic" href="${htmlEsc(f)}" target="_blank"><img src="${htmlEsc(f)}" loading="lazy" /><span>${htmlEsc(f.split('/').pop())}</span></a>`).join('')}
    </div>
  </div>` : ''}
</div>
<script>
function copyText(t, btn){
  navigator.clipboard.writeText(t).then(function(){
    var old=btn.textContent; btn.textContent='已复制 ✓';
    setTimeout(function(){ btn.textContent=old; }, 1400);
  });
}
</script>
</body>
</html>`;
}

/* ==========================================================================
   8. 完整流水线出包（接入水位波浪球任务弹窗）
   ========================================================================== */
const KNOWN_EXT_RE = /\.(?:jpe?g|png|webp|gif|bmp|avif|mp4|m3u8|mov)$/i;
function guessExt(blob, url) {
  const type = (blob && blob.type) || '';
  if (type.includes('png')) return 'png';
  if (type.includes('webp')) return 'webp';
  if (type.includes('gif')) return 'gif';
  if (type.includes('mp4')) return 'mp4';
  if (type.includes('jpeg') || type.includes('jpg')) return 'jpg';
  const s = suffix(url || '');
  return s || 'jpg';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
}

async function runPool(items, worker, concurrency = 4) {
  const results = new Array(items.length);
  let cursor = 0;
  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      try {
        results[idx] = await worker(items[idx], idx);
      } catch (e) {
        results[idx] = { ok: false, error: (e && e.message) || String(e) };
      }
    }
  });
  await Promise.all(lanes);
  return results;
}

/** 构造本次发品素材包的媒体抓取队列（同时用于任务进度弹窗与打包流水线，保证索引严格一致） */
export function buildBundleAssetQueue(draft, options = {}) {
  const queue = [];
  if (options.includeMain !== false) {
    (draft.assets.mainImages || []).forEach((url, i) => {
      queue.push({ group: 'main', name: `商品主图/主图_${addPreZero(i + 1, 2)}`, url });
    });
  }
  if (options.includeSku !== false) {
    (draft.assets.skuImages || []).forEach((s, i) => {
      const label = safeName(s.name || `SKU_${addPreZero(i + 1, 2)}`, 36);
      queue.push({ group: 'sku', name: `SKU规格图/${addPreZero(i + 1, 2)}_${label}`, url: s.url });
    });
  }
  if (options.includeDetail !== false) {
    (draft.assets.detailImages || []).forEach((url, i) => {
      queue.push({ group: 'detail', name: `商品详情图/详情图_${addPreZero(i + 1, 2)}`, url });
    });
  }
  if (options.includeVideo !== false) {
    (draft.assets.videos || []).forEach((url, i) => {
      queue.push({ group: 'video', name: `商品视频/主图视频_${addPreZero(i + 1, 2)}`, url });
    });
  }
  return queue;
}

/**
 * 执行完整「发品素材包」打包下载（支持单平台或多目标平台一次出包）
 * @param {{ draft:object, preflight:object, options:object, onFile?:Function, onStage?:Function }} cfg
 */
export async function exportProductBundle({ draft, preflight, options = {}, onFile = () => {}, onStage = () => {} }) {
  const reports = normalizeTargetReports(preflight);
  const firstReport = reports[0] || preflight;
  const spec = getTargetSpec(firstReport && firstReport.targetPlatform);
  const mainMode = options.mainImageMode || 'original'; // 'original' | '800' | '1000'
  const doDedup = options.deduplicate !== false;
  const doStitch = Boolean(options.includeStitch);
  const stitchWidth = Number(options.stitchWidth) || spec.detailWidth;

  const queue = buildBundleAssetQueue(draft, options);

  queue.forEach((_, i) => onFile(i, { state: 'pending' }));
  onStage('start', { total: Math.max(1, queue.length) });

  let done = 0;
  const detailBlobs = [];
  const skuPathByUrl = {};
  const failed = [];
  const entries = [];
  const usedNames = new Set();

  const pushEntry = (rawPath, bytes) => {
    let finalName = safePath(rawPath);
    if (usedNames.has(finalName)) {
      const dot = finalName.lastIndexOf('.');
      const stem = dot > 0 ? finalName.slice(0, dot) : finalName;
      const ext = dot > 0 ? finalName.slice(dot) : '';
      let k = 2;
      while (usedNames.has(`${stem}_${k}${ext}`)) k += 1;
      finalName = `${stem}_${k}${ext}`;
    }
    usedNames.add(finalName);
    entries.push({ name: finalName, data: bytes });
    return finalName;
  };

  if (queue.length) {
    const results = await runPool(queue, async (item, idx) => {
      onFile(idx, { state: 'downloading' });
      try {
        let blob = await fetchBlob(item.url);
        let forceJpg = false;
        if (item.group === 'main' && (mainMode === '800' || mainMode === '1000')) {
          try {
            blob = await normalizeSquareImageBlob(blob, Number(mainMode));
            forceJpg = true;
          } catch (e) { /* 个别非常规图片无法 Canvas 处理则保留原图 */ }
        }
        const ext = forceJpg ? 'jpg' : guessExt(blob, item.url);
        const path = KNOWN_EXT_RE.test(item.name) ? item.name : `${item.name}.${ext}`;
        const bytes = await blobToBytes(blob);
        done += 1;
        onFile(idx, { state: 'done', size: bytes.length });
        onStage('download', { done, total: queue.length });
        return { ok: true, group: item.group, url: item.url, path, blob, bytes };
      } catch (e) {
        done += 1;
        const msg = (e && e.message) || String(e);
        onFile(idx, { state: 'failed', error: msg });
        onStage('download', { done, total: queue.length });
        return { ok: false, group: item.group, name: item.name, url: item.url, error: msg };
      }
    }, 4);

    for (const r of results) {
      if (r && r.ok) {
        const finalPath = pushEntry(r.path, r.bytes);
        if (r.group === 'detail') detailBlobs.push(r.blob);
        if (r.group === 'sku') skuPathByUrl[r.url] = finalPath;
      } else if (r) {
        failed.push(r);
      }
    }
  }

  /* 字节级图片去重（优先保留商品主图，SKU 图独立保留） */
  let dedupInfo = { removedCount: 0, mappings: [], notice: '' };
  if (doDedup) {
    dedupInfo = deduplicatePictureEntries(entries, { crossGroup: true });
  }

  /* 可选：用已下载的详情图 Blob 直接本地拼接长图（无需二次下载） */
  if (doStitch && detailBlobs.length) {
    try {
      const stitched = await stitchFromBlobs(detailBlobs, stitchWidth);
      stitched.forEach((s) => pushEntry(s.name, s.data));
    } catch (e) { /* 长图拼接失败不阻断主包交付 */ }
  }

  /* 失败清单 */
  if (failed.length) {
    const txt = failed.map((f) => `${f.name}\t${f.url}\t${f.error || '下载失败'}`).join('\r\n');
    pushEntry('未下载清单(请自行下载).txt', enc.encode('\uFEFF' + txt));
  }

  /* 统计最终包内各组数量 */
  const fileNames = entries.map((e) => e.name);
  const assetSummary = {
    mainCount: fileNames.filter((n) => n.startsWith('商品主图/') && !n.endsWith('.txt')).length,
    skuCount: fileNames.filter((n) => n.startsWith('SKU规格图/') && !n.endsWith('.txt')).length,
    detailCount: fileNames.filter((n) => n.startsWith('商品详情图/') && !n.endsWith('.txt')).length,
    videoCount: fileNames.filter((n) => n.startsWith('商品视频/') && !n.endsWith('.txt')).length,
    skuPathByUrl
  };

  /* 写入结构化产物：商品信息.xlsx + product_draft.json + preflight_report.json + 00_发品预检总览.html */
  const sheets = buildBundleWorkbookSheets(draft, preflight, assetSummary, dedupInfo.mappings);
  const xlsxBytes = await buildMultiSheetXlsxBytes(sheets);
  pushEntry('商品信息.xlsx', xlsxBytes);

  const finalPreflight = {
    ...preflight,
    packageSummary: {
      ...assetSummary,
      deduplicatedCount: dedupInfo.removedCount,
      failedAssetCount: failed.length,
      generatedAt: new Date().toISOString()
    },
    dedupMappings: dedupInfo.mappings
  };
  pushEntry('product_draft.json', enc.encode(JSON.stringify(draft, null, 2)));
  pushEntry('preflight_report.json', enc.encode(JSON.stringify(finalPreflight, null, 2)));

  const html = buildPreviewHtml(draft, finalPreflight, entries.map((e) => e.name), dedupInfo);
  pushEntry('00_发品预检总览.html', enc.encode(html));

  /* 打包 ZIP 并触发下载 */
  onStage('zip', { done: 0, total: entries.length, percent: 0 });
  const zipBlob = await createZip(entries, (p) => {
    onStage('zip', { done: Math.round((p / 100) * entries.length), total: entries.length, percent: p });
  });

  onStage('save', { done: 0, total: 1 });
  const titleStem = safeName(draft.title || draft.sourceItemId || '商品素材', 44);
  const platTag = reports.length > 1
    ? `多平台(${reports.map((r) => getTargetSpec(r.targetPlatform).shortName).join('+')})`
    : spec.shortName;
  const zipFileName = `${titleStem}_${platTag}_发品素材包.zip`;
  const base64 = await blobToBase64(zipBlob);
  const saveRes = await callBackground('DownloadFile', {
    base64,
    contentType: 'application/zip',
    filename: zipFileName
  });
  if (saveRes && saveRes.success === false) {
    throw new Error(saveRes.error || '压缩包保存失败');
  }

  onStage('done', {
    ok: entries.length - (failed.length ? 1 : 0),
    fail: failed.length,
    notice: dedupInfo.notice
  });

  return {
    success: true,
    fileName: zipFileName,
    entryCount: entries.length,
    failedCount: failed.length,
    dedupCount: dedupInfo.removedCount,
    notice: dedupInfo.notice
  };
}
