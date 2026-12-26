/**
 * ui/bundle.js —— 多目标「发品素材包」弹窗（Modern Light Airy · 极简文案）
 *
 * 架构（源商品是事实，目标平台各自定契约）：
 *   1. 支持一次勾选 1 个或多个目标平台（淘宝/天猫、拼多多、抖店、1688、通用/跨境）；
 *   2. 每个目标平台独立召回 Top-3 候选叶子类目并独立加载类目级 FieldSpec；
 *   3. 来源属性逐格映射，缺失/待确认项支持点击枚举胶囊一键确认；
 *   4. 一次下载共享媒体，按目标平台各自投影独立工作表导出 ZIP 素材包。
 */
import {
  TARGET_PLATFORMS,
  getTargetSpec,
  trimTitleToSpec,
  cleanBannedWords,
  buildProductDraft,
  runMultiTargetPreflight,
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
  padding: 18px !important;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif !important;
}
#dts_bundle_mask .sp-bdl-dialog {
  width: min(780px, 95vw) !important;
  max-height: min(90vh, 840px) !important;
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
  padding: 14px 20px !important;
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
  font-size: 15px !important;
  font-weight: 700 !important;
  color: #0f172a !important;
  white-space: nowrap !important;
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
}
#dts_bundle_mask .sp-bdl-close:hover { background: #f1f5f9 !important; color: #0f172a !important; }
#dts_bundle_mask .sp-bdl-close svg { width: 15px !important; height: 15px !important; display: block !important; }

#dts_bundle_mask .sp-bdl-body {
  flex: 1 !important;
  min-height: 0 !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  padding: 14px 20px 18px !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 12px !important;
}

/* 多目标平台勾选栏 */
#dts_bundle_mask .sp-bdl-plat-bar {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
  flex-wrap: wrap !important;
}
#dts_bundle_mask .sp-bdl-plat-pills {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  flex-wrap: wrap !important;
}
#dts_bundle_mask .sp-bdl-plat-pill {
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
  padding: 5px 10px !important;
  border-radius: 9px !important;
  border: 1px solid rgba(15, 23, 42, 0.10) !important;
  background: #f8fafc !important;
  color: #475569 !important;
  font-size: 12px !important;
  font-weight: 500 !important;
  cursor: pointer !important;
  user-select: none !important;
  transition: all 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-plat-pill.is-selected {
  background: #eff6ff !important;
  border-color: rgba(37, 99, 235, 0.35) !important;
  color: #1d4ed8 !important;
  font-weight: 600 !important;
}
#dts_bundle_mask .sp-bdl-plat-pill.is-focus {
  border-color: #2563eb !important;
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.14) !important;
}
#dts_bundle_mask .sp-bdl-plat-note {
  font-size: 11.5px !important;
  color: #64748b !important;
}

/* 目标平台独立叶子类目召回行 */
#dts_bundle_mask .sp-bdl-targets {
  display: flex !important;
  flex-direction: column !important;
  gap: 8px !important;
}
#dts_bundle_mask .sp-bdl-target-row {
  padding: 10px 12px !important;
  border-radius: 11px !important;
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 8px !important;
  cursor: pointer !important;
  transition: border-color 140ms ease, background 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-target-row.is-focus {
  background: #ffffff !important;
  border-color: #2563eb !important;
  box-shadow: 0 2px 10px rgba(37, 99, 235, 0.08) !important;
}
#dts_bundle_mask .sp-bdl-target-top {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
  flex-wrap: wrap !important;
}
#dts_bundle_mask .sp-bdl-target-left {
  display: flex !important;
  align-items: center !important;
  gap: 7px !important;
}
#dts_bundle_mask .sp-bdl-target-name {
  font-size: 12.5px !important;
  font-weight: 700 !important;
  color: #0f172a !important;
}
#dts_bundle_mask .sp-bdl-gate-pill {
  display: inline-flex !important;
  align-items: center !important;
  gap: 5px !important;
  padding: 2px 8px !important;
  border-radius: 999px !important;
  font-size: 11px !important;
  font-weight: 700 !important;
}
#dts_bundle_mask .sp-bdl-gate-pill .dot {
  width: 6px !important;
  height: 6px !important;
  border-radius: 50% !important;
  background: currentColor !important;
}
#dts_bundle_mask .sp-bdl-gate-pill.is-READY { background: #ecfdf5 !important; color: #059669 !important; }
#dts_bundle_mask .sp-bdl-gate-pill.is-NEEDS_CONFIRMATION { background: #fffbeb !important; color: #b45309 !important; }
#dts_bundle_mask .sp-bdl-gate-pill.is-BLOCKED { background: #fef2f2 !important; color: #dc2626 !important; }
#dts_bundle_mask .sp-bdl-target-metrics {
  display: flex !important;
  align-items: center !important;
  gap: 10px !important;
  font-size: 11.5px !important;
  color: #64748b !important;
  font-variant-numeric: tabular-nums !important;
}
#dts_bundle_mask .sp-bdl-target-metrics b { color: #0f172a !important; }
#dts_bundle_mask .sp-bdl-leaf-list {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  flex-wrap: wrap !important;
}
#dts_bundle_mask .sp-bdl-leaf-chip {
  border: 1px solid rgba(15, 23, 42, 0.11) !important;
  background: #ffffff !important;
  color: #475569 !important;
  font-size: 11.5px !important;
  padding: 3px 9px !important;
  border-radius: 7px !important;
  cursor: pointer !important;
  transition: all 130ms ease !important;
}
#dts_bundle_mask .sp-bdl-leaf-chip:hover { border-color: #2563eb !important; color: #1d4ed8 !important; }
#dts_bundle_mask .sp-bdl-leaf-chip.is-on {
  background: #2563eb !important;
  border-color: #2563eb !important;
  color: #ffffff !important;
  font-weight: 600 !important;
}

/* 卡片分组 */
#dts_bundle_mask .sp-bdl-sec {
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  border-radius: 12px !important;
  padding: 12px 14px !important;
}
#dts_bundle_mask .sp-bdl-sec-hd {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
  margin-bottom: 9px !important;
}
#dts_bundle_mask .sp-bdl-sec-hd b {
  font-size: 12.5px !important;
  font-weight: 600 !important;
  color: #0f172a !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
}
#dts_bundle_mask .sp-bdl-sec-hd b::before {
  content: "" !important;
  width: 3px !important;
  height: 11px !important;
  border-radius: 2px !important;
  background: #2563eb !important;
  display: inline-block !important;
}
#dts_bundle_mask .sp-bdl-sec-hd .sub { font-size: 11.5px !important; color: #64748b !important; }

/* 表单 */
#dts_bundle_mask .sp-bdl-field {
  display: flex !important;
  flex-direction: column !important;
  gap: 4px !important;
}
#dts_bundle_mask .sp-bdl-field-row {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 6px !important;
}
#dts_bundle_mask .sp-bdl-label {
  font-size: 11.5px !important;
  font-weight: 600 !important;
  color: #475569 !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 4px !important;
}
#dts_bundle_mask .sp-bdl-req { color: #ef4444 !important; font-weight: 700 !important; }
#dts_bundle_mask .sp-bdl-dot {
  width: 6px !important;
  height: 6px !important;
  border-radius: 50% !important;
  display: inline-block !important;
}
#dts_bundle_mask .sp-bdl-dot.is-verified { background: #10b981 !important; }
#dts_bundle_mask .sp-bdl-dot.is-inferred { background: #3b82f6 !important; }
#dts_bundle_mask .sp-bdl-dot.is-missing { background: #f59e0b !important; }
#dts_bundle_mask .sp-bdl-counter {
  font-size: 11.5px !important;
  font-variant-numeric: tabular-nums !important;
  color: #64748b !important;
}
#dts_bundle_mask .sp-bdl-counter.is-over { color: #dc2626 !important; font-weight: 600 !important; }
#dts_bundle_mask .sp-bdl-input,
#dts_bundle_mask .sp-bdl-textarea {
  width: 100% !important;
  border: 1px solid rgba(15, 23, 42, 0.12) !important;
  border-radius: 8px !important;
  background: #ffffff !important;
  color: #0f172a !important;
  font-size: 12px !important;
  line-height: 1.4 !important;
  padding: 6px 9px !important;
  outline: none !important;
  font-family: inherit !important;
}
#dts_bundle_mask .sp-bdl-input:focus,
#dts_bundle_mask .sp-bdl-textarea:focus {
  border-color: #2563eb !important;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.11) !important;
}
#dts_bundle_mask .sp-bdl-grid {
  display: grid !important;
  grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  gap: 9px !important;
  margin-top: 9px !important;
}
#dts_bundle_mask .sp-bdl-fs-grid {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  gap: 9px !important;
}
#dts_bundle_mask .sp-bdl-enums {
  display: flex !important;
  flex-wrap: wrap !important;
  gap: 4px !important;
  margin-top: 3px !important;
}
#dts_bundle_mask .sp-bdl-enum-btn {
  border: 1px solid rgba(15, 23, 42, 0.10) !important;
  background: #ffffff !important;
  color: #475569 !important;
  font-size: 11px !important;
  padding: 2px 7px !important;
  border-radius: 5px !important;
  cursor: pointer !important;
}
#dts_bundle_mask .sp-bdl-enum-btn.is-on {
  background: #eff6ff !important;
  border-color: #2563eb !important;
  color: #1d4ed8 !important;
  font-weight: 600 !important;
}
#dts_bundle_mask .sp-bdl-fixes {
  display: flex !important;
  flex-wrap: wrap !important;
  gap: 6px !important;
}
#dts_bundle_mask .sp-bdl-chip-btn {
  border: 1px solid rgba(37, 99, 235, 0.24) !important;
  background: #eff6ff !important;
  color: #1d4ed8 !important;
  font-size: 11px !important;
  font-weight: 600 !important;
  padding: 3px 9px !important;
  border-radius: 999px !important;
  cursor: pointer !important;
}
#dts_bundle_mask .sp-bdl-chip-btn:hover { background: #dbeafe !important; }
#dts_bundle_mask .sp-bdl-more-toggle {
  margin-top: 8px !important;
  border: 0 !important;
  background: transparent !important;
  color: #2563eb !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  padding: 0 !important;
  cursor: pointer !important;
}

/* 待处理 */
#dts_bundle_mask .sp-bdl-blockers {
  display: flex !important;
  flex-direction: column !important;
  gap: 6px !important;
}
#dts_bundle_mask .sp-bdl-issue {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
  padding: 7px 10px !important;
  border-radius: 8px !important;
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  border-left-width: 3px !important;
}
#dts_bundle_mask .sp-bdl-issue.is-blocking { border-left-color: #ef4444 !important; }
#dts_bundle_mask .sp-bdl-issue.is-warning { border-left-color: #f59e0b !important; }
#dts_bundle_mask .sp-bdl-issue.is-info { border-left-color: #3b82f6 !important; }
#dts_bundle_mask .sp-bdl-issue-hd {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  font-size: 12px !important;
  font-weight: 500 !important;
  color: #0f172a !important;
  min-width: 0 !important;
}
#dts_bundle_mask .sp-bdl-tag {
  font-size: 10px !important;
  font-weight: 700 !important;
  padding: 1px 6px !important;
  border-radius: 4px !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-tag.is-blocking { background: #fef2f2 !important; color: #dc2626 !important; }
#dts_bundle_mask .sp-bdl-tag.is-warning { background: #fffbeb !important; color: #b45309 !important; }
#dts_bundle_mask .sp-bdl-tag.is-info { background: #eff6ff !important; color: #1d4ed8 !important; }

/* 素材与打包 */
#dts_bundle_mask .sp-bdl-assets {
  display: grid !important;
  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
  gap: 8px !important;
}
#dts_bundle_mask .sp-bdl-check-card {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  padding: 8px 10px !important;
  border-radius: 9px !important;
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  cursor: pointer !important;
  user-select: none !important;
}
#dts_bundle_mask .sp-bdl-check-card.is-on { border-color: #2563eb !important; background: #eff6ff !important; }
#dts_bundle_mask .sp-bdl-check-card.is-empty { opacity: 0.54 !important; }
#dts_bundle_mask .sp-bdl-cb {
  width: 14px !important;
  height: 14px !important;
  border-radius: 4px !important;
  border: 1.5px solid #cbd5e1 !important;
  background: #ffffff !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-check-card.is-on .sp-bdl-cb,
#dts_bundle_mask .sp-bdl-toggle-row.is-on .sp-bdl-cb,
#dts_bundle_mask .sp-bdl-plat-pill.is-selected .sp-bdl-cb {
  background: #2563eb !important;
  border-color: #2563eb !important;
}
#dts_bundle_mask .sp-bdl-cb svg { width: 9px !important; height: 9px !important; display: none !important; }
#dts_bundle_mask .sp-bdl-check-card.is-on .sp-bdl-cb svg,
#dts_bundle_mask .sp-bdl-toggle-row.is-on .sp-bdl-cb svg,
#dts_bundle_mask .sp-bdl-plat-pill.is-selected .sp-bdl-cb svg { display: block !important; }
#dts_bundle_mask .sp-bdl-check-meta { display: flex !important; flex-direction: column !important; }
#dts_bundle_mask .sp-bdl-check-meta b { font-size: 12px !important; color: #0f172a !important; line-height: 1.2 !important; }
#dts_bundle_mask .sp-bdl-check-meta span { font-size: 11px !important; color: #64748b !important; margin-top: 2px !important; }
#dts_bundle_mask .sp-bdl-opts-row {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 10px !important;
  flex-wrap: wrap !important;
  margin-top: 10px !important;
  padding-top: 10px !important;
  border-top: 1px dashed rgba(15, 23, 42, 0.08) !important;
}
#dts_bundle_mask .sp-bdl-seg {
  display: inline-flex !important;
  align-items: center !important;
  gap: 3px !important;
  padding: 2px !important;
  border-radius: 8px !important;
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.09) !important;
}
#dts_bundle_mask .sp-bdl-seg button {
  border: 0 !important;
  background: transparent !important;
  color: #475569 !important;
  font-size: 11.5px !important;
  padding: 4px 9px !important;
  border-radius: 6px !important;
  cursor: pointer !important;
}
#dts_bundle_mask .sp-bdl-seg button.is-on { background: #2563eb !important; color: #ffffff !important; font-weight: 600 !important; }
#dts_bundle_mask .sp-bdl-toggles {
  display: flex !important;
  align-items: center !important;
  gap: 14px !important;
  flex-wrap: wrap !important;
  margin-top: 8px !important;
}
#dts_bundle_mask .sp-bdl-toggle-row {
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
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
  padding: 12px 20px !important;
  border-top: 1px solid rgba(15, 23, 42, 0.08) !important;
  background: #f8fafc !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-ft-note { font-size: 11px !important; color: #64748b !important; flex: 1 !important; min-width: 0 !important; }
#dts_bundle_mask .sp-bdl-ft-acts { display: flex !important; align-items: center !important; gap: 8px !important; flex-shrink: 0 !important; }
#dts_bundle_mask .sp-bdl-btn {
  height: 34px !important;
  padding: 0 14px !important;
  border-radius: 9px !important;
  font-size: 12.5px !important;
  font-weight: 600 !important;
  cursor: pointer !important;
  border: 1px solid rgba(15, 23, 42, 0.12) !important;
  background: #ffffff !important;
  color: #334155 !important;
}
#dts_bundle_mask .sp-bdl-btn:hover { background: #f1f5f9 !important; }
#dts_bundle_mask .sp-bdl-btn.primary { background: #0f172a !important; border-color: #0f172a !important; color: #ffffff !important; }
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

function guessDefaultPlatform(data) {
  const p = String((data && data.platform) || '').toLowerCase();
  if (p.includes('拼多多') || p.includes('pdd')) return 'pdd';
  if (p.includes('抖')) return 'douyin';
  if (p.includes('1688')) return 'ali1688';
  if (p.includes('amazon') || p.includes('亚马逊') || p.includes('国际')) return 'crossborder';
  return 'taobao';
}

export function openBundleModal({ data: initialData, toast, ensureDesc }) {
  ensureStyle();
  document.getElementById('dts_bundle_mask')?.remove();

  let rawData = initialData || {};
  const ex = rawData.extra || {};
  const initPlat = guessDefaultPlatform(rawData);

  const state = {
    selectedTargets: [initPlat],
    focusTarget: initPlat,
    /* 各目标平台独立的叶子类目选择与 FieldSpec 补录（互不串台） */
    targetState: {},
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
      mainImageMode: 'original',
      deduplicate: true,
      includeStitch: false
    }
  };

  const ensureTargetState = (k) => {
    if (!state.targetState[k]) {
      state.targetState[k] = { selectedLeafId: '', leafConfirmed: false, fieldOverrides: {} };
    }
    return state.targetState[k];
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
    const configs = state.selectedTargets.map((k) => {
      const ts = ensureTargetState(k);
      return {
        targetKey: k,
        selectedLeafId: ts.selectedLeafId || undefined,
        leafConfirmed: ts.leafConfirmed,
        fieldOverrides: ts.fieldOverrides
      };
    });
    const focusSpec = getTargetSpec(state.focusTarget);
    const multi = runMultiTargetPreflight(draft, configs, {
      ...state.options,
      stitchWidth: focusSpec.detailWidth
    });
    const activeReport = multi.targets.find((t) => t.targetPlatform === state.focusTarget) || multi.targets[0];
    return { draft, multi, activeReport, focusSpec };
  }

  function render() {
    const { draft, multi, activeReport, focusSpec } = compute();
    const m = activeReport.metrics;
    const isOver = m.titleLen > m.titleMax;
    const sevLabel = { blocking: '阻断', warning: '待确认', info: '建议' };
    const gateShort = { READY: '预检通过', NEEDS_CONFIRMATION: '待确认', BLOCKED: '存在阻断' };

    const prevBody = mask.querySelector('.sp-bdl-body');
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;
    const activeFocus = document.activeElement && mask.contains(document.activeElement)
      ? {
        field: document.activeElement.getAttribute('data-field'),
        fsKey: document.activeElement.getAttribute('data-fs-field'),
        start: document.activeElement.selectionStart,
        end: document.activeElement.selectionEnd
      }
      : null;

    const mainCount = draft.assets.mainImages.length;
    const skuPicCount = draft.assets.skuImages.length;
    const detailCount = draft.assets.detailImages.length;
    const videoCount = draft.assets.videos.length;
    const queuePreview = buildBundleAssetQueue(draft, state.options);
    const targetCount = multi.targets.length;

    mask.innerHTML = `
      <div class="sp-bdl-dialog" role="dialog" aria-label="发品素材包">
        <header class="sp-bdl-hd">
          <div class="sp-bdl-title">
            <h3>发品素材包</h3>
            <span>来源：${esc(draft.sourcePlatform || '商品页')}${draft.category ? ` · ${esc(draft.category)}` : ''} · ${draft.skuAudit.total} SKU</span>
          </div>
          <button class="sp-bdl-close" data-act="close" title="关闭">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
          </button>
        </header>

        <div class="sp-bdl-body">
          <!-- 1. 目标平台多选 -->
          <div class="sp-bdl-plat-bar">
            <div class="sp-bdl-plat-pills">
              ${Object.values(TARGET_PLATFORMS).map((p) => {
                const sel = state.selectedTargets.includes(p.key);
                const foc = state.focusTarget === p.key;
                return `
                  <div class="sp-bdl-plat-pill ${sel ? 'is-selected' : ''} ${foc ? 'is-focus' : ''}" data-plat-toggle="${p.key}">
                    <span class="sp-bdl-cb">${CHECK_SVG}</span>
                    <span>${esc(p.name)}</span>
                  </div>`;
              }).join('')}
            </div>
            <span class="sp-bdl-plat-note">可多选 · 分平台生成独立发品表</span>
          </div>

          <!-- 2. 各目标平台独立类目召回 & 预检概览 -->
          <div class="sp-bdl-targets">
            ${multi.targets.map((pf) => {
              const isFocus = pf.targetPlatform === state.focusTarget;
              return `
                <div class="sp-bdl-target-row ${isFocus ? 'is-focus' : ''}" data-focus-plat="${pf.targetPlatform}">
                  <div class="sp-bdl-target-top">
                    <div class="sp-bdl-target-left">
                      <span class="sp-bdl-target-name">${esc(pf.targetPlatformName)}</span>
                      <span class="sp-bdl-gate-pill is-${pf.gate}">
                        <span class="dot"></span>${esc(gateShort[pf.gate] || pf.gate)}
                      </span>
                    </div>
                    <div class="sp-bdl-target-metrics">
                      <span>必填 <b>${pf.metrics.requiredFillRate}%</b></span>
                      <span>达标 <b>${pf.metrics.verifiedFactRate}%</b></span>
                      <span>标题 <b>${pf.metrics.titleLen}/${pf.metrics.titleMax}</b></span>
                    </div>
                  </div>
                  <div class="sp-bdl-leaf-list">
                    ${(pf.recall.candidates || []).map((c) => {
                      const on = pf.targetLeaf && pf.targetLeaf.id === c.id;
                      return `<button type="button" class="sp-bdl-leaf-chip ${on ? 'is-on' : ''}" data-pick-leaf="${pf.targetPlatform}:${esc(c.id)}" title="${esc(c.path)}">${on ? '✓ ' : ''}${esc(c.path)}</button>`;
                    }).join('')}
                  </div>
                </div>`;
            }).join('')}
          </div>

          <!-- 3. 来源核心信息 -->
          <div class="sp-bdl-sec">
            <div class="sp-bdl-sec-hd">
              <b>商品信息</b>
              ${activeReport.safeFixes.length ? `
                <div class="sp-bdl-fixes">
                  ${activeReport.safeFixes.map((f) => `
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
                <label class="sp-bdl-label">售价（${esc(focusSpec.currency)}）</label>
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
            </div>
          </div>

          <!-- 4. 当前平台 FieldSpec 属性映射（按平台 × 叶子类目独立呈现） -->
          <div class="sp-bdl-sec">
            <div class="sp-bdl-sec-hd">
              <b>${esc(activeReport.targetShortName)}类目字段</b>
              <span class="sub">${esc((activeReport.targetLeaf && activeReport.targetLeaf.leaf) || '')}</span>
            </div>
            <div class="sp-bdl-fs-grid">
              ${(activeReport.mappedFields || []).map((f) => `
                <div class="sp-bdl-field">
                  <div class="sp-bdl-field-row">
                    <label class="sp-bdl-label">
                      <span class="sp-bdl-dot is-${esc(f.status)}" title="${esc(f.source)}"></span>
                      ${esc(f.label)}${f.required ? '<span class="sp-bdl-req">*</span>' : ''}
                    </label>
                    <span class="sp-bdl-counter">${esc(f.source)}</span>
                  </div>
                  <input class="sp-bdl-input" type="text" data-fs-field="${esc(f.key)}" value="${esc(f.value)}" placeholder="${esc(f.hint || '选填')}">
                  ${Array.isArray(f.options) && f.options.length ? `
                    <div class="sp-bdl-enums">
                      ${f.options.slice(0, 6).map((opt) => `
                        <button type="button" class="sp-bdl-enum-btn ${f.value === opt ? 'is-on' : ''}" data-fs-enum="${esc(f.key)}::${esc(opt)}">${esc(opt)}</button>
                      `).join('')}
                    </div>
                  ` : ''}
                </div>
              `).join('')}
            </div>
            <button type="button" class="sp-bdl-more-toggle" data-act="toggle-attrs">
              ${state.showMoreAttrs ? '▾ 收起补充属性' : '+ 补充属性'}
            </button>
            ${state.showMoreAttrs ? `
              <div class="sp-bdl-field" style="margin-top:8px;">
                <textarea class="sp-bdl-textarea" rows="2" data-field="customAttrs" placeholder="属性名:属性值（每行一条）">${esc(state.overrides.customAttrs)}</textarea>
              </div>
            ` : ''}
          </div>

          <!-- 5. 待处理（仅存在问题时显示） -->
          ${activeReport.blockers.length ? `
            <div class="sp-bdl-sec">
              <div class="sp-bdl-sec-hd">
                <b>${esc(activeReport.targetShortName)}待处理</b>
                <span class="sub">${activeReport.blockers.length} 项</span>
              </div>
              <div class="sp-bdl-blockers">
                ${activeReport.blockers.map((b) => `
                  <div class="sp-bdl-issue is-${esc(b.severity)}" title="${esc(b.suggestion || '')}">
                    <div class="sp-bdl-issue-hd">
                      <span class="sp-bdl-tag is-${esc(b.severity)}">${esc(sevLabel[b.severity] || '提示')}</span>
                      <span>${esc(b.field)}：${esc(b.message)}</span>
                    </div>
                    ${b.autoFix ? `<button type="button" class="sp-bdl-chip-btn" data-fix="${esc(b.autoFix)}">修复</button>` : ''}
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <!-- 6. 素材与打包 -->
          <div class="sp-bdl-sec">
            <div class="sp-bdl-sec-hd">
              <b>素材与打包</b>
              ${(!detailCount && typeof ensureDesc === 'function')
                ? `<button type="button" class="sp-bdl-chip-btn" data-act="fetch-desc" ${state.fetchingDesc ? 'disabled' : ''}>${state.fetchingDesc ? '补采中…' : '↻ 补采详情图'}</button>`
                : `<span class="sub">共享媒体 ${queuePreview.length} · ${targetCount} 张平台发品表</span>`}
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
                <span>拼接详情长图（${focusSpec.detailWidth}px）</span>
              </div>
            </div>
          </div>
        </div>

        <footer class="sp-bdl-ft">
          <span class="sp-bdl-ft-note" title="${esc(activeReport.complianceNotice)}">按目标平台独立分表，上架前请核对类目与版权</span>
          <div class="sp-bdl-ft-acts">
            <button type="button" class="sp-bdl-btn" data-act="close">取消</button>
            <button type="button" class="sp-bdl-btn primary" data-act="export" ${state.exporting ? 'disabled' : ''}>
              ${state.exporting ? '打包中…' : (targetCount > 1 ? `导出 ${targetCount} 平台素材包` : '导出素材包')}
            </button>
          </div>
        </footer>
      </div>
    `;

    const nextBody = mask.querySelector('.sp-bdl-body');
    if (nextBody && prevScrollTop) nextBody.scrollTop = prevScrollTop;

    if (activeFocus) {
      const el = activeFocus.field
        ? mask.querySelector(`[data-field="${activeFocus.field}"]`)
        : (activeFocus.fsKey ? mask.querySelector(`[data-fs-field="${activeFocus.fsKey}"]`) : null);
      if (el) {
        el.focus();
        try {
          if (typeof activeFocus.start === 'number') el.setSelectionRange(activeFocus.start, activeFocus.end);
        } catch (e) {}
      }
    }
  }

  function applyFix(fixId) {
    const spec = getTargetSpec(state.focusTarget);
    if (fixId === 'clean-banned') {
      state.overrides.title = cleanBannedWords(state.overrides.title);
      toast('已清洗违禁词', 'success', 1500);
    } else if (fixId === 'trim-title') {
      state.overrides.title = trimTitleToSpec(state.overrides.title, spec);
      toast(`已裁剪至 ${spec.titleMax} ${spec.titleUnitLabel}`, 'success', 1500);
    }
    render();
  }

  async function doExport() {
    if (state.exporting) return;
    state.exporting = true;
    render();

    if (state.options.includeDetail && !(rawData.descImages || []).length && typeof ensureDesc === 'function') {
      try {
        const refreshed = await ensureDesc();
        if (refreshed) rawData = refreshed;
      } catch (e) {}
    }

    const { draft, multi, focusSpec } = compute();
    const queue = buildBundleAssetQueue(draft, state.options);
    const taskFiles = queue.length
      ? queue.map((q) => ({ name: q.name, url: q.url }))
      : [{ name: '商品信息.xlsx + 预检交付文档', url: '' }];

    close();

    const label = multi.targets.length > 1
      ? `${multi.targets.map((t) => t.targetShortName).join('+')}`
      : focusSpec.shortName;
    const taskModal = openTaskModal({
      title: `发品素材包 · ${label}（${queue.length} 媒体）`,
      files: taskFiles
    });

    try {
      const res = await exportProductBundle({
        draft,
        preflight: multi,
        options: { ...state.options, stitchWidth: focusSpec.detailWidth },
        onFile: (idx, patch) => taskModal.updateFile(idx, patch),
        onStage: (name, info) => taskModal.stage(name, info)
      });
      if (!queue.length) taskModal.updateFile(0, { state: 'done' });
      const dedupText = res.dedupCount ? `，去重 ${res.dedupCount} 张` : '';
      toast(`素材包已生成（${res.entryCount} 个文件${dedupText}）`, 'success', 3000);
    } catch (e) {
      taskModal.stage('done', { ok: 0, fail: 1, notice: (e && e.message) || '生成失败' });
      toast('发品素材包生成失败：' + ((e && e.message) || e), 'error', 3000);
    }
  }

  const syncFieldInput = (target) => {
    if (!target || !target.getAttribute) return false;
    const field = target.getAttribute('data-field');
    if (field) {
      state.overrides[field] = target.value;
      return true;
    }
    const fsKey = target.getAttribute('data-fs-field');
    if (fsKey) {
      const ts = ensureTargetState(state.focusTarget);
      ts.fieldOverrides[fsKey] = target.value;
      return true;
    }
    return false;
  };

  mask.addEventListener('compositionstart', () => { composing = true; });
  mask.addEventListener('compositionend', (e) => {
    composing = false;
    if (syncFieldInput(e.target)) render();
  });
  mask.addEventListener('input', (e) => {
    if (syncFieldInput(e.target) && !composing) render();
  });

  mask.addEventListener('click', async (e) => {
    if (e.target === mask && !state.exporting) return close();

    /* 多选目标平台切换 */
    const platToggle = e.target.closest('[data-plat-toggle]');
    if (platToggle) {
      const k = platToggle.getAttribute('data-plat-toggle');
      const idx = state.selectedTargets.indexOf(k);
      if (idx >= 0) {
        if (state.selectedTargets.length > 1) {
          state.selectedTargets.splice(idx, 1);
          if (state.focusTarget === k) state.focusTarget = state.selectedTargets[0];
        } else {
          state.focusTarget = k;
        }
      } else {
        state.selectedTargets.push(k);
        state.focusTarget = k;
      }
      render();
      return;
    }

    /* 点选某目标平台的候选叶子类目 */
    const leafBtn = e.target.closest('[data-pick-leaf]');
    if (leafBtn) {
      const [plat, leafId] = leafBtn.getAttribute('data-pick-leaf').split(':');
      const ts = ensureTargetState(plat);
      ts.selectedLeafId = leafId;
      ts.leafConfirmed = true;
      state.focusTarget = plat;
      render();
      return;
    }

    /* 点击平台行切换当前查看平台 */
    const focusRow = e.target.closest('[data-focus-plat]');
    if (focusRow) {
      state.focusTarget = focusRow.getAttribute('data-focus-plat');
      render();
      return;
    }

    /* 一键点选当前平台枚举选项 */
    const enumBtn = e.target.closest('[data-fs-enum]');
    if (enumBtn) {
      const raw = enumBtn.getAttribute('data-fs-enum');
      const sep = raw.indexOf('::');
      if (sep > 0) {
        const fsKey = raw.slice(0, sep);
        const val = raw.slice(sep + 2);
        const ts = ensureTargetState(state.focusTarget);
        ts.fieldOverrides[fsKey] = val;
        render();
      }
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
        toast(cnt ? `已补采 ${cnt} 张详情图` : '暂未检测到详情图', cnt ? 'success' : 'warning', 2000);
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
