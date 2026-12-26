/**
 * ui/bundle.js —— 「发品素材包」发布前预检与交付弹窗（Modern Light Airy）
 *
 * 交互流程：
 *   1. 选择目标发品平台（淘宝/天猫、拼多多、抖店、1688、通用/跨境）→ 即时重跑 FieldSpec 契约预检
 *   2. 一页式查看三态门禁（READY / NEEDS_CONFIRMATION / BLOCKED）与双指标（必填就绪率 vs 已验证事实率）
 *   3. 直接在弹窗内编辑/补录核心字段，支持一键安全修复（清洗违禁词、按上限裁剪标题）
 *   4. 勾选素材范围、方图规范化（原图 / 800×800 / 1000×1000）、字节去重与详情长图拼接
 *   5. 一键打包生成标准「发品素材包」ZIP（含 4 表商品信息.xlsx + JSON 契约 + 离线审包总览 + 规范素材目录）
 */
import {
  TARGET_PLATFORMS,
  getTargetSpec,
  trimTitleToSpec,
  cleanBannedWords,
  buildProductDraft,
  runPreflight,
  buildBundleAssetQueue,
  exportProductBundle
} from '../core/bundle.js';
import { openTaskModal } from './modal.js';
import { resolveCategoryName } from '../core/categories.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE_ID = 'dts_bundle_modal_style';
const CSS = `
#dts_bundle_mask, #dts_bundle_mask * { box-sizing: border-box !important; }
#dts_bundle_mask {
  position: fixed !important;
  inset: 0 !important;
  z-index: 2147483645 !important;
  background: rgba(15, 23, 42, 0.42) !important;
  backdrop-filter: blur(4px) !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  padding: 20px !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif !important;
}
#dts_bundle_mask .sp-bdl-dialog {
  width: min(760px, 95vw) !important;
  max-height: min(90vh, 820px) !important;
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  border-radius: 16px !important;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.22) !important;
  display: flex !important;
  flex-direction: column !important;
  overflow: hidden !important;
  color: #0f172a !important;
}
#dts_bundle_mask .sp-bdl-hd {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 12px !important;
  padding: 15px 20px !important;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08) !important;
  background: #ffffff !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-title {
  display: flex !important;
  align-items: baseline !important;
  gap: 10px !important;
  min-width: 0 !important;
}
#dts_bundle_mask .sp-bdl-title h3 {
  margin: 0 !important;
  font-size: 15.5px !important;
  font-weight: 700 !important;
  color: #0f172a !important;
  line-height: 1.3 !important;
}
#dts_bundle_mask .sp-bdl-title span {
  font-size: 12px !important;
  color: #64748b !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
}
#dts_bundle_mask .sp-bdl-close {
  width: 28px !important;
  height: 28px !important;
  border-radius: 8px !important;
  border: 0 !important;
  background: transparent !important;
  color: #64748b !important;
  cursor: pointer !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-shrink: 0 !important;
  transition: background 140ms ease, color 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-close:hover {
  background: #f1f5f9 !important;
  color: #0f172a !important;
}
#dts_bundle_mask .sp-bdl-close svg {
  width: 15px !important;
  height: 15px !important;
  display: block !important;
}
#dts_bundle_mask .sp-bdl-body {
  flex: 1 !important;
  min-height: 0 !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  padding: 16px 20px 18px !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 14px !important;
  background: #ffffff !important;
}
#dts_bundle_mask .sp-bdl-plat-bar {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 10px !important;
  flex-wrap: wrap !important;
}
#dts_bundle_mask .sp-bdl-plat-tabs {
  display: inline-flex !important;
  align-items: center !important;
  gap: 4px !important;
  padding: 4px !important;
  border-radius: 10px !important;
  background: #f1f5f9 !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
}
#dts_bundle_mask .sp-bdl-plat-btn {
  border: 0 !important;
  background: transparent !important;
  color: #475569 !important;
  font-size: 12px !important;
  font-weight: 500 !important;
  padding: 6px 11px !important;
  border-radius: 7px !important;
  cursor: pointer !important;
  transition: all 140ms ease !important;
  line-height: 1.2 !important;
  white-space: nowrap !important;
}
#dts_bundle_mask .sp-bdl-plat-btn:hover {
  color: #0f172a !important;
}
#dts_bundle_mask .sp-bdl-plat-btn.is-active {
  background: #ffffff !important;
  color: #2563eb !important;
  font-weight: 600 !important;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08) !important;
}
#dts_bundle_mask .sp-bdl-plat-note {
  font-size: 11.5px !important;
  color: #64748b !important;
  line-height: 1.45 !important;
}

/* 预检门禁卡 */
#dts_bundle_mask .sp-bdl-gate {
  border-radius: 12px !important;
  padding: 13px 15px !important;
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 11px !important;
}
#dts_bundle_mask .sp-bdl-gate-top {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 10px !important;
  flex-wrap: wrap !important;
}
#dts_bundle_mask .sp-bdl-gate-pill {
  display: inline-flex !important;
  align-items: center !important;
  gap: 7px !important;
  padding: 5px 11px !important;
  border-radius: 999px !important;
  font-size: 12px !important;
  font-weight: 700 !important;
  line-height: 1.2 !important;
}
#dts_bundle_mask .sp-bdl-gate-pill .dot {
  width: 7px !important;
  height: 7px !important;
  border-radius: 50% !important;
  background: currentColor !important;
}
#dts_bundle_mask .sp-bdl-gate-pill.is-READY { background: #ecfdf5 !important; color: #059669 !important; }
#dts_bundle_mask .sp-bdl-gate-pill.is-NEEDS_CONFIRMATION { background: #fffbeb !important; color: #b45309 !important; }
#dts_bundle_mask .sp-bdl-gate-pill.is-BLOCKED { background: #fef2f2 !important; color: #dc2626 !important; }
#dts_bundle_mask .sp-bdl-gate-stats {
  display: flex !important;
  align-items: center !important;
  gap: 12px !important;
  font-size: 12px !important;
  color: #475569 !important;
}
#dts_bundle_mask .sp-bdl-gate-stats b {
  color: #0f172a !important;
  font-variant-numeric: tabular-nums !important;
}
#dts_bundle_mask .sp-bdl-bars {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  gap: 12px !important;
}
#dts_bundle_mask .sp-bdl-bar-item {
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  border-radius: 9px !important;
  padding: 9px 11px !important;
}
#dts_bundle_mask .sp-bdl-bar-hd {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  font-size: 11.5px !important;
  color: #475569 !important;
  margin-bottom: 6px !important;
}
#dts_bundle_mask .sp-bdl-bar-hd b {
  font-size: 13px !important;
  font-weight: 700 !important;
  font-variant-numeric: tabular-nums !important;
  color: #0f172a !important;
}
#dts_bundle_mask .sp-bdl-track {
  height: 6px !important;
  border-radius: 999px !important;
  background: #e2e8f0 !important;
  overflow: hidden !important;
}
#dts_bundle_mask .sp-bdl-fill {
  height: 100% !important;
  border-radius: 999px !important;
  transition: width 220ms ease !important;
}
#dts_bundle_mask .sp-bdl-fill.is-blue { background: #2563eb !important; }
#dts_bundle_mask .sp-bdl-fill.is-emerald { background: #10b981 !important; }

/* 卡片分组 */
#dts_bundle_mask .sp-bdl-sec {
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  border-radius: 12px !important;
  padding: 13px 15px !important;
}
#dts_bundle_mask .sp-bdl-sec-hd {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 10px !important;
  margin-bottom: 10px !important;
}
#dts_bundle_mask .sp-bdl-sec-hd b {
  font-size: 13px !important;
  font-weight: 600 !important;
  color: #0f172a !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
}
#dts_bundle_mask .sp-bdl-sec-hd b::before {
  content: "" !important;
  width: 3px !important;
  height: 12px !important;
  border-radius: 2px !important;
  background: #2563eb !important;
  display: inline-block !important;
}
#dts_bundle_mask .sp-bdl-sec-hd .sub {
  font-size: 11.5px !important;
  color: #64748b !important;
}

/* 表单 */
#dts_bundle_mask .sp-bdl-field {
  display: flex !important;
  flex-direction: column !important;
  gap: 5px !important;
}
#dts_bundle_mask .sp-bdl-field-row {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
}
#dts_bundle_mask .sp-bdl-label {
  font-size: 11.5px !important;
  font-weight: 600 !important;
  color: #475569 !important;
}
#dts_bundle_mask .sp-bdl-counter {
  font-size: 11.5px !important;
  font-variant-numeric: tabular-nums !important;
  color: #64748b !important;
}
#dts_bundle_mask .sp-bdl-counter.is-over {
  color: #dc2626 !important;
  font-weight: 600 !important;
}
#dts_bundle_mask .sp-bdl-input,
#dts_bundle_mask .sp-bdl-textarea {
  width: 100% !important;
  border: 1px solid rgba(15, 23, 42, 0.12) !important;
  border-radius: 9px !important;
  background: #ffffff !important;
  color: #0f172a !important;
  font-size: 12.5px !important;
  line-height: 1.45 !important;
  padding: 7px 10px !important;
  outline: none !important;
  font-family: inherit !important;
  transition: border-color 140ms ease, box-shadow 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-input:focus,
#dts_bundle_mask .sp-bdl-textarea:focus {
  border-color: #2563eb !important;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12) !important;
}
#dts_bundle_mask .sp-bdl-grid {
  display: grid !important;
  grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  gap: 10px !important;
  margin-top: 10px !important;
}
#dts_bundle_mask .sp-bdl-fixes {
  display: flex !important;
  flex-wrap: wrap !important;
  gap: 6px !important;
  margin-top: 7px !important;
}
#dts_bundle_mask .sp-bdl-chip-btn {
  border: 1px solid rgba(37, 99, 235, 0.24) !important;
  background: #eff6ff !important;
  color: #1d4ed8 !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  padding: 4px 10px !important;
  border-radius: 999px !important;
  cursor: pointer !important;
  transition: background 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-chip-btn:hover {
  background: #dbeafe !important;
}
#dts_bundle_mask .sp-bdl-more-toggle {
  margin-top: 9px !important;
  border: 0 !important;
  background: transparent !important;
  color: #2563eb !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  padding: 0 !important;
  cursor: pointer !important;
  align-self: flex-start !important;
}

/* 预检审计条目 */
#dts_bundle_mask .sp-bdl-blockers {
  display: flex !important;
  flex-direction: column !important;
  gap: 7px !important;
}
#dts_bundle_mask .sp-bdl-issue {
  display: flex !important;
  align-items: flex-start !important;
  justify-content: space-between !important;
  gap: 10px !important;
  padding: 9px 11px !important;
  border-radius: 9px !important;
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  border-left-width: 3px !important;
}
#dts_bundle_mask .sp-bdl-issue.is-blocking { border-left-color: #ef4444 !important; }
#dts_bundle_mask .sp-bdl-issue.is-warning { border-left-color: #f59e0b !important; }
#dts_bundle_mask .sp-bdl-issue.is-info { border-left-color: #3b82f6 !important; }
#dts_bundle_mask .sp-bdl-issue-main {
  min-width: 0 !important;
  flex: 1 !important;
}
#dts_bundle_mask .sp-bdl-issue-hd {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  font-size: 12px !important;
  font-weight: 600 !important;
  color: #0f172a !important;
}
#dts_bundle_mask .sp-bdl-tag {
  font-size: 10.5px !important;
  font-weight: 700 !important;
  padding: 1px 6px !important;
  border-radius: 5px !important;
  line-height: 1.4 !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-tag.is-blocking { background: #fef2f2 !important; color: #dc2626 !important; }
#dts_bundle_mask .sp-bdl-tag.is-warning { background: #fffbeb !important; color: #b45309 !important; }
#dts_bundle_mask .sp-bdl-tag.is-info { background: #eff6ff !important; color: #1d4ed8 !important; }
#dts_bundle_mask .sp-bdl-issue-sub {
  margin-top: 3px !important;
  font-size: 11.5px !important;
  color: #64748b !important;
  line-height: 1.45 !important;
}
#dts_bundle_mask .sp-bdl-empty-ok {
  padding: 10px 12px !important;
  border-radius: 9px !important;
  background: #ecfdf5 !important;
  color: #047857 !important;
  font-size: 12px !important;
  font-weight: 600 !important;
}

/* 素材勾选与打包策略 */
#dts_bundle_mask .sp-bdl-assets {
  display: grid !important;
  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
  gap: 8px !important;
}
#dts_bundle_mask .sp-bdl-check-card {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  padding: 9px 10px !important;
  border-radius: 9px !important;
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  cursor: pointer !important;
  user-select: none !important;
  transition: border-color 140ms ease, background 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-check-card.is-on {
  border-color: #2563eb !important;
  background: #eff6ff !important;
}
#dts_bundle_mask .sp-bdl-check-card.is-empty {
  opacity: 0.56 !important;
}
#dts_bundle_mask .sp-bdl-cb {
  width: 15px !important;
  height: 15px !important;
  border-radius: 4px !important;
  border: 1.5px solid #cbd5e1 !important;
  background: #ffffff !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-shrink: 0 !important;
  transition: all 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-check-card.is-on .sp-bdl-cb,
#dts_bundle_mask .sp-bdl-toggle-row.is-on .sp-bdl-cb {
  background: #2563eb !important;
  border-color: #2563eb !important;
}
#dts_bundle_mask .sp-bdl-cb svg {
  width: 10px !important;
  height: 10px !important;
  display: none !important;
}
#dts_bundle_mask .sp-bdl-check-card.is-on .sp-bdl-cb svg,
#dts_bundle_mask .sp-bdl-toggle-row.is-on .sp-bdl-cb svg {
  display: block !important;
}
#dts_bundle_mask .sp-bdl-check-meta {
  display: flex !important;
  flex-direction: column !important;
  min-width: 0 !important;
}
#dts_bundle_mask .sp-bdl-check-meta b {
  font-size: 12px !important;
  color: #0f172a !important;
  line-height: 1.2 !important;
}
#dts_bundle_mask .sp-bdl-check-meta span {
  font-size: 11px !important;
  color: #64748b !important;
  margin-top: 2px !important;
}
#dts_bundle_mask .sp-bdl-opts-row {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 10px !important;
  flex-wrap: wrap !important;
  margin-top: 11px !important;
  padding-top: 11px !important;
  border-top: 1px dashed rgba(15, 23, 42, 0.08) !important;
}
#dts_bundle_mask .sp-bdl-seg {
  display: inline-flex !important;
  align-items: center !important;
  gap: 3px !important;
  padding: 3px !important;
  border-radius: 8px !important;
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.09) !important;
}
#dts_bundle_mask .sp-bdl-seg button {
  border: 0 !important;
  background: transparent !important;
  color: #475569 !important;
  font-size: 11.5px !important;
  font-weight: 500 !important;
  padding: 4px 9px !important;
  border-radius: 6px !important;
  cursor: pointer !important;
}
#dts_bundle_mask .sp-bdl-seg button.is-on {
  background: #2563eb !important;
  color: #ffffff !important;
  font-weight: 600 !important;
}
#dts_bundle_mask .sp-bdl-toggles {
  display: flex !important;
  align-items: center !important;
  gap: 14px !important;
  flex-wrap: wrap !important;
  margin-top: 9px !important;
}
#dts_bundle_mask .sp-bdl-toggle-row {
  display: inline-flex !important;
  align-items: center !important;
  gap: 7px !important;
  font-size: 12px !important;
  color: #334155 !important;
  cursor: pointer !important;
  user-select: none !important;
}

/* 底部 */
#dts_bundle_mask .sp-bdl-ft {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 12px !important;
  padding: 13px 20px !important;
  border-top: 1px solid rgba(15, 23, 42, 0.08) !important;
  background: #f8fafc !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-ft-note {
  font-size: 11px !important;
  color: #64748b !important;
  line-height: 1.4 !important;
  flex: 1 !important;
  min-width: 0 !important;
}
#dts_bundle_mask .sp-bdl-ft-acts {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-btn {
  height: 35px !important;
  padding: 0 15px !important;
  border-radius: 9px !important;
  font-size: 12.5px !important;
  font-weight: 600 !important;
  cursor: pointer !important;
  border: 1px solid rgba(15, 23, 42, 0.12) !important;
  background: #ffffff !important;
  color: #334155 !important;
  transition: all 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-btn:hover { background: #f1f5f9 !important; }
#dts_bundle_mask .sp-bdl-btn.primary {
  background: #0f172a !important;
  border-color: #0f172a !important;
  color: #ffffff !important;
}
#dts_bundle_mask .sp-bdl-btn.primary:hover { background: #1e293b !important; }
#dts_bundle_mask .sp-bdl-btn:disabled { opacity: 0.55 !important; cursor: not-allowed !important; }
`;

const CHECK_SVG = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.2 4.9 8.8 9.8 3.3" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = CSS;
  (document.head || document.documentElement).appendChild(st);
}

/** 根据来源平台猜一个最贴合的默认目标平台 */
function guessDefaultPlatform(data) {
  const p = String((data && data.platform) || '').toLowerCase();
  if (p.includes('拼多多') || p.includes('pdd')) return 'pdd';
  if (p.includes('抖')) return 'douyin';
  if (p.includes('1688')) return 'ali1688';
  if (p.includes('amazon') || p.includes('亚马逊') || p.includes('国际')) return 'crossborder';
  return 'taobao';
}

/**
 * 打开「发品素材包」预检与交付弹窗
 * @param {{ data:object, toast:Function, ensureDesc?:Function }} cfg
 */
export function openBundleModal({ data: initialData, toast, ensureDesc }) {
  ensureStyle();
  document.getElementById('dts_bundle_mask')?.remove();

  let rawData = initialData || {};
  const ex = rawData.extra || {};

  const state = {
    targetPlatform: guessDefaultPlatform(rawData),
    overrides: {
      title: String(rawData.title || '').trim(),
      category: resolveCategoryName({
        platform: rawData.platform,
        category: rawData.category,
        categoryId: ex.categoryId,
        rootCategoryId: ex.rootCategoryId,
        title: rawData.title,
        attrs: ex.attrs || ex.params
      }),
      price: String(rawData.price || '').trim(),
      itemNo: String(ex.itemNo || '').trim(),
      brand: String(ex.brand || '').trim(),
      deliverFrom: String(ex.deliverFrom || '').trim(),
      customAttrs: ''
    },
    showMoreAttrs: false,
    fetchingDesc: false,
    exporting: false,
    options: {
      includeMain: true,
      includeSku: true,
      includeDetail: true,
      includeVideo: true,
      mainImageMode: 'original', // 'original' | '800' | '1000'
      deduplicate: true,
      includeStitch: false
    }
  };

  const mask = document.createElement('div');
  mask.id = 'dts_bundle_mask';
  document.documentElement.appendChild(mask);
  let composing = false;

  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    mask.remove();
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && !state.exporting) close();
  };
  document.addEventListener('keydown', onKey, true);

  function compute() {
    const draft = buildProductDraft(rawData, state.overrides);
    const spec = getTargetSpec(state.targetPlatform);
    const preflight = runPreflight(draft, state.targetPlatform, {
      ...state.options,
      stitchWidth: spec.detailWidth
    });
    return { draft, spec, preflight };
  }

  function render() {
    const { draft, spec, preflight } = compute();
    const m = preflight.metrics;
    const isOver = m.titleLen > m.titleMax;
    const sevLabel = { blocking: '阻断', warning: '待确认', info: '建议' };
    const gateShort = { READY: '预检通过', NEEDS_CONFIRMATION: '待确认', BLOCKED: '存在阻断' };

    const prevBody = mask.querySelector('.sp-bdl-body');
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;
    const activeFocus = document.activeElement && mask.contains(document.activeElement)
      ? {
        field: document.activeElement.getAttribute('data-field'),
        start: document.activeElement.selectionStart,
        end: document.activeElement.selectionEnd
      }
      : null;

    const mainCount = draft.assets.mainImages.length;
    const skuPicCount = draft.assets.skuImages.length;
    const detailCount = draft.assets.detailImages.length;
    const videoCount = draft.assets.videos.length;
    const queuePreview = buildBundleAssetQueue(draft, state.options);

    mask.innerHTML = `
      <div class="sp-bdl-dialog" role="dialog" aria-label="发品素材包">
        <header class="sp-bdl-hd">
          <div class="sp-bdl-title">
            <h3>发品素材包</h3>
            <span>${esc(draft.sourcePlatform || '商品页')} · ${draft.skuAudit.total} SKU</span>
          </div>
          <button class="sp-bdl-close" data-act="close" title="关闭">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          </button>
        </header>

        <div class="sp-bdl-body">
          <!-- 1. 目标平台 -->
          <div class="sp-bdl-plat-bar">
            <div class="sp-bdl-plat-tabs" role="tablist">
              ${Object.values(TARGET_PLATFORMS).map((p) => `
                <button type="button" class="sp-bdl-plat-btn ${p.key === state.targetPlatform ? 'is-active' : ''}" data-plat="${p.key}">${esc(p.name)}</button>
              `).join('')}
            </div>
            <span class="sp-bdl-plat-note">主图 ${spec.recMainSize}px · 详情 ${spec.detailWidth}px</span>
          </div>

          <!-- 2. 预检概览 -->
          <div class="sp-bdl-gate">
            <div class="sp-bdl-gate-top">
              <span class="sp-bdl-gate-pill is-${preflight.gate}">
                <span class="dot"></span>
                ${esc(gateShort[preflight.gate] || preflight.gateLabel)}
              </span>
              <div class="sp-bdl-gate-stats">
                <span>标题 <b>${m.titleLen}/${m.titleMax}</b></span>
                <span>媒体 <b>${queuePreview.length}</b></span>
                ${preflight.blockers.length ? `<span>待处理 <b>${preflight.blockers.length}</b></span>` : ''}
              </div>
            </div>
            <div class="sp-bdl-bars">
              <div class="sp-bdl-bar-item">
                <div class="sp-bdl-bar-hd">
                  <span>必填覆盖</span>
                  <b>${m.requiredFillRate}%</b>
                </div>
                <div class="sp-bdl-track"><div class="sp-bdl-fill is-blue" style="width:${m.requiredFillRate}%"></div></div>
              </div>
              <div class="sp-bdl-bar-item">
                <div class="sp-bdl-bar-hd">
                  <span>达标校验</span>
                  <b>${m.verifiedFactRate}%</b>
                </div>
                <div class="sp-bdl-track"><div class="sp-bdl-fill is-emerald" style="width:${m.verifiedFactRate}%"></div></div>
              </div>
            </div>
          </div>

          <!-- 3. 商品信息 -->
          <div class="sp-bdl-sec">
            <div class="sp-bdl-sec-hd">
              <b>商品信息</b>
              ${preflight.safeFixes.length ? `
                <div class="sp-bdl-fixes" style="margin-top:0 !important;">
                  ${preflight.safeFixes.map((f) => `
                    <button type="button" class="sp-bdl-chip-btn" data-fix="${esc(f.id)}">✦ ${esc(f.label)}</button>
                  `).join('')}
                </div>
              ` : ''}
            </div>
            <div class="sp-bdl-field">
              <div class="sp-bdl-field-row">
                <label class="sp-bdl-label">标题</label>
                <span class="sp-bdl-counter ${isOver ? 'is-over' : ''}">${m.titleLen}/${m.titleMax} ${esc(m.titleUnitLabel)}</span>
              </div>
              <input class="sp-bdl-input" type="text" data-field="title" value="${esc(state.overrides.title)}" placeholder="输入发品标题">
            </div>
            <div class="sp-bdl-grid">
              <div class="sp-bdl-field">
                <label class="sp-bdl-label">类目</label>
                <input class="sp-bdl-input" type="text" data-field="category" value="${esc(state.overrides.category)}" placeholder="选填">
              </div>
              <div class="sp-bdl-field">
                <label class="sp-bdl-label">售价（${esc(spec.currency)}）</label>
                <input class="sp-bdl-input" type="text" data-field="price" value="${esc(state.overrides.price)}" placeholder="选填">
              </div>
              <div class="sp-bdl-field">
                <label class="sp-bdl-label">货号</label>
                <input class="sp-bdl-input" type="text" data-field="itemNo" value="${esc(state.overrides.itemNo)}" placeholder="选填">
              </div>
              <div class="sp-bdl-field">
                <label class="sp-bdl-label">品牌</label>
                <input class="sp-bdl-input" type="text" data-field="brand" value="${esc(state.overrides.brand)}" placeholder="选填">
              </div>
              <div class="sp-bdl-field">
                <label class="sp-bdl-label">发货地</label>
                <input class="sp-bdl-input" type="text" data-field="deliverFrom" value="${esc(state.overrides.deliverFrom)}" placeholder="选填">
              </div>
              <div class="sp-bdl-field">
                <label class="sp-bdl-label">SKU</label>
                <input class="sp-bdl-input" type="text" value="${esc(draft.skuDimensionKeys.length ? draft.skuDimensionKeys.join(' × ') + `（${draft.skuAudit.total}）` : `${draft.skuAudit.total} 项`)}" readonly>
              </div>
            </div>
            <button type="button" class="sp-bdl-more-toggle" data-act="toggle-attrs">
              ${state.showMoreAttrs ? '▾ 收起属性' : '+ 补充属性'}
            </button>
            ${state.showMoreAttrs ? `
              <div class="sp-bdl-field" style="margin-top:8px;">
                <textarea class="sp-bdl-textarea" rows="3" data-field="customAttrs" placeholder="属性名:属性值（每行一条）">${esc(state.overrides.customAttrs)}</textarea>
              </div>
            ` : ''}
          </div>

          <!-- 4. 待处理提示（仅存在问题时显示） -->
          ${preflight.blockers.length ? `
            <div class="sp-bdl-sec">
              <div class="sp-bdl-sec-hd">
                <b>待处理</b>
                <span class="sub">${preflight.blockers.length} 项</span>
              </div>
              <div class="sp-bdl-blockers">
                ${preflight.blockers.map((b) => `
                  <div class="sp-bdl-issue is-${esc(b.severity)}" title="${esc(b.suggestion || '')}">
                    <div class="sp-bdl-issue-main">
                      <div class="sp-bdl-issue-hd">
                        <span class="sp-bdl-tag is-${esc(b.severity)}">${esc(sevLabel[b.severity] || '提示')}</span>
                        <span>${esc(b.field)}：${esc(b.message)}</span>
                      </div>
                    </div>
                    ${b.autoFix ? `<button type="button" class="sp-bdl-chip-btn" data-fix="${esc(b.autoFix)}">修复</button>` : ''}
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <!-- 5. 素材与打包 -->
          <div class="sp-bdl-sec">
            <div class="sp-bdl-sec-hd">
              <b>素材与打包</b>
              ${(!detailCount && typeof ensureDesc === 'function')
                ? `<button type="button" class="sp-bdl-chip-btn" data-act="fetch-desc" ${state.fetchingDesc ? 'disabled' : ''}>${state.fetchingDesc ? '补采中…' : '↻ 补采详情图'}</button>`
                : ''}
            </div>
            <div class="sp-bdl-assets">
              ${[
                { k: 'includeMain', label: '主图', count: mainCount, unit: '张' },
                { k: 'includeSku', label: 'SKU图', count: skuPicCount, unit: '张' },
                { k: 'includeDetail', label: '详情图', count: detailCount, unit: '张' },
                { k: 'includeVideo', label: '视频', count: videoCount, unit: '个' }
              ].map((it) => `
                <div class="sp-bdl-check-card ${state.options[it.k] ? 'is-on' : ''} ${it.count === 0 ? 'is-empty' : ''}" data-opt-toggle="${it.k}">
                  <span class="sp-bdl-cb">${CHECK_SVG}</span>
                  <div class="sp-bdl-check-meta">
                    <b>${esc(it.label)}</b>
                    <span>${it.count} ${it.unit}</span>
                  </div>
                </div>
              `).join('')}
            </div>

            <div class="sp-bdl-opts-row">
              <span class="sp-bdl-label">主图尺寸</span>
              <div class="sp-bdl-seg">
                ${[
                  { v: 'original', l: '原图' },
                  { v: '800', l: '800×800' },
                  { v: '1000', l: '1000×1000' }
                ].map((opt) => `
                  <button type="button" class="${state.options.mainImageMode === opt.v ? 'is-on' : ''}" data-main-mode="${opt.v}">${opt.l}</button>
                `).join('')}
              </div>
            </div>

            <div class="sp-bdl-toggles">
              <div class="sp-bdl-toggle-row ${state.options.deduplicate ? 'is-on' : ''}" data-opt-toggle="deduplicate" title="按文件字节自动合并重复图片，优先保留主图">
                <span class="sp-bdl-cb">${CHECK_SVG}</span>
                <span>图片去重</span>
              </div>
              <div class="sp-bdl-toggle-row ${state.options.includeStitch ? 'is-on' : ''}" data-opt-toggle="includeStitch" title="基于已下载详情图本地拼接，无需二次下载">
                <span class="sp-bdl-cb">${CHECK_SVG}</span>
                <span>拼接详情长图（${spec.detailWidth}px）</span>
              </div>
            </div>
          </div>
        </div>

        <footer class="sp-bdl-ft">
          <span class="sp-bdl-ft-note" title="${esc(preflight.complianceNotice)}">含信息表与预览页，上架前请核对版权与库存</span>
          <div class="sp-bdl-ft-acts">
            <button type="button" class="sp-bdl-btn" data-act="close">取消</button>
            <button type="button" class="sp-bdl-btn primary" data-act="export" ${state.exporting ? 'disabled' : ''}>
              ${state.exporting ? '打包中…' : '导出素材包'}
            </button>
          </div>
        </footer>
      </div>
    `;

    const nextBody = mask.querySelector('.sp-bdl-body');
    if (nextBody && prevScrollTop) nextBody.scrollTop = prevScrollTop;

    if (activeFocus && activeFocus.field) {
      const el = mask.querySelector(`[data-field="${activeFocus.field}"]`);
      if (el) {
        el.focus();
        try {
          if (typeof activeFocus.start === 'number') el.setSelectionRange(activeFocus.start, activeFocus.end);
        } catch (e) {}
      }
    }
  }

  function applyFix(fixId) {
    const spec = getTargetSpec(state.targetPlatform);
    if (fixId === 'clean-banned') {
      const next = cleanBannedWords(state.overrides.title);
      state.overrides.title = next;
      toast('已移除标题中的常见广告法违禁词', 'success', 1800);
    } else if (fixId === 'trim-title') {
      const next = trimTitleToSpec(state.overrides.title, spec);
      state.overrides.title = next;
      toast(`已按 ${spec.name} 上限（${spec.titleMax}${spec.titleUnitLabel}）裁剪标题`, 'success', 1800);
    }
    render();
  }

  async function doExport() {
    if (state.exporting) return;
    state.exporting = true;
    render();

    /* 如果勾选了详情图且当前为空，打包前静默补采一次 */
    if (state.options.includeDetail && !(rawData.descImages || []).length && typeof ensureDesc === 'function') {
      try {
        const refreshed = await ensureDesc();
        if (refreshed) rawData = refreshed;
      } catch (e) { /* 忽略补采失败 */ }
    }

    const { draft, spec, preflight } = compute();
    const queue = buildBundleAssetQueue(draft, state.options);
    const taskFiles = queue.length
      ? queue.map((q) => ({ name: q.name, url: q.url }))
      : [{ name: '商品信息.xlsx + 预检交付文档', url: '' }];

    close();

    const taskModal = openTaskModal({
      title: `发品素材包 · ${spec.shortName}（${queue.length} 媒体 + 4 文档）`,
      files: taskFiles
    });

    try {
      const res = await exportProductBundle({
        draft,
        preflight,
        options: { ...state.options, stitchWidth: spec.detailWidth },
        onFile: (idx, patch) => taskModal.updateFile(idx, patch),
        onStage: (name, info) => taskModal.stage(name, info)
      });
      if (!queue.length) taskModal.updateFile(0, { state: 'done' });
      const dedupText = res.dedupCount ? `，合并去重 ${res.dedupCount} 张` : '';
      toast(`发品素材包已生成（共 ${res.entryCount} 个文件${dedupText}）`, 'success', 3200);
    } catch (e) {
      taskModal.stage('done', { ok: 0, fail: 1, notice: (e && e.message) || '素材包生成失败' });
      toast('发品素材包生成失败：' + ((e && e.message) || e), 'error', 3000);
    }
  }

  mask.addEventListener('compositionstart', () => { composing = true; });
  mask.addEventListener('compositionend', (e) => {
    composing = false;
    const field = e.target && e.target.getAttribute && e.target.getAttribute('data-field');
    if (!field) return;
    state.overrides[field] = e.target.value;
    render();
  });

  mask.addEventListener('input', (e) => {
    const field = e.target && e.target.getAttribute && e.target.getAttribute('data-field');
    if (!field) return;
    state.overrides[field] = e.target.value;
    if (!composing) render();
  });

  mask.addEventListener('click', async (e) => {
    if (e.target === mask && !state.exporting) return close();
    const platBtn = e.target.closest('[data-plat]');
    if (platBtn) {
      state.targetPlatform = platBtn.getAttribute('data-plat');
      render();
      return;
    }
    const fixBtn = e.target.closest('[data-fix]');
    if (fixBtn) {
      applyFix(fixBtn.getAttribute('data-fix'));
      return;
    }
    const optEl = e.target.closest('[data-opt-toggle]');
    if (optEl) {
      const key = optEl.getAttribute('data-opt-toggle');
      state.options[key] = !state.options[key];
      render();
      return;
    }
    const modeBtn = e.target.closest('[data-main-mode]');
    if (modeBtn) {
      state.options.mainImageMode = modeBtn.getAttribute('data-main-mode');
      render();
      return;
    }
    const actBtn = e.target.closest('[data-act]');
    if (!actBtn) return;
    const act = actBtn.getAttribute('data-act');
    if (act === 'close' && !state.exporting) close();
    if (act === 'toggle-attrs') {
      state.showMoreAttrs = !state.showMoreAttrs;
      render();
    }
    if (act === 'fetch-desc' && typeof ensureDesc === 'function' && !state.fetchingDesc) {
      state.fetchingDesc = true;
      render();
      try {
        const refreshed = await ensureDesc();
        if (refreshed) rawData = refreshed;
        const cnt = (rawData.descImages || []).length;
        toast(cnt ? `已补采 ${cnt} 张详情图` : '暂未检测到更多详情图，可手动向下滚动页面后重试', cnt ? 'success' : 'warning', 2200);
      } finally {
        state.fetchingDesc = false;
        render();
      }
    }
    if (act === 'export') {
      await doExport();
    }
  });

  render();
}
