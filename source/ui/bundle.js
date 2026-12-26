/**
 * ui/bundle.js —— 多目标「发品素材包」工作台弹窗（Modern Light Airy Studio）
 *
 * 视觉与布局：
 *   - 顶栏 Hero：商品缩略图 + 来源信息胶囊 + 平台多选条（带品牌色标）
 *   - 双栏主体：左栏「目标平台类目召回 + 标题与 FieldSpec 字段」/ 右栏「素材缩略图与开关 + 打包规范 + 预检状态」
 *   - 底部交付栏：实时出包清单标签 + 主操作 CTA 按钮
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

/* 各目标平台品牌视觉色标 */
const PLAT_BRAND = {
  taobao: { mark: '淘', color: '#ff5000', bg: '#fff3ed' },
  pdd: { mark: '拼', color: '#e02e24', bg: '#fff1f0' },
  douyin: { mark: '抖', color: '#0f172a', bg: '#f1f5f9' },
  ali1688: { mark: '16', color: '#ea580c', bg: '#fff7ed' },
  crossborder: { mark: '跨', color: '#2563eb', bg: '#eff6ff' }
};

const ICON_CHECK = `<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.2 4.9 8.8 9.8 3.3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_DL = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v7.6m0 0L5.2 7.3M8 10.1l2.8-2.8M3 12.6h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON_CLOSE = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;
const ICON_SPARK = `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1.4l1.2 3.8L12 6.4 8.2 7.6 7 11.4 5.8 7.6 2 6.4l3.8-1.2L7 1.4Z" fill="currentColor"/></svg>`;

const STYLE_ID = 'dts_bundle_modal_style_v3';
const CSS = `
#dts_bundle_mask,
#dts_bundle_mask *,
#dts_bundle_mask *::before,
#dts_bundle_mask *::after {
  box-sizing: border-box !important;
  font-family: var(--sp-font, "Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Segoe UI", sans-serif) !important;
  -webkit-font-smoothing: antialiased !important;
  text-rendering: optimizeLegibility !important;
  letter-spacing: 0 !important;
}
#dts_bundle_mask button,
#dts_bundle_mask input,
#dts_bundle_mask textarea {
  margin: 0 !important;
  appearance: none !important;
  -webkit-appearance: none !important;
  text-transform: none !important;
  text-shadow: none !important;
}
#dts_bundle_mask label {
  margin: 0 !important;
  padding: 0 !important;
  font-weight: 500 !important;
}
#dts_bundle_mask {
  position: fixed !important;
  inset: 0 !important;
  z-index: 2147483645 !important;
  background: rgba(15, 23, 42, 0.44) !important;
  backdrop-filter: blur(6px) !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  padding: 18px !important;
  font-size: 13px !important;
  line-height: 1.5 !important;
  text-align: left !important;
}
#dts_bundle_mask .sp-bdl-dialog {
  width: min(880px, 95vw) !important;
  max-height: min(90vh, 800px) !important;
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.10) !important;
  border-radius: 18px !important;
  box-shadow: 0 28px 72px rgba(15, 23, 42, 0.24), 0 4px 16px rgba(15, 23, 42, 0.06) !important;
  display: flex !important;
  flex-direction: column !important;
  overflow: hidden !important;
  color: #0f172a !important;
}

/* 顶部 Hero */
#dts_bundle_mask .sp-bdl-hd {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 14px !important;
  padding: 14px 20px !important;
  background: #ffffff !important;
  border-bottom: 1px solid rgba(15, 23, 42, 0.07) !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-hero {
  display: flex !important;
  align-items: center !important;
  gap: 12px !important;
  min-width: 0 !important;
  flex: 1 !important;
}
#dts_bundle_mask .sp-bdl-cover {
  width: 42px !important;
  height: 42px !important;
  border-radius: 10px !important;
  object-fit: cover !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  background: #f1f5f9 !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-cover-ph {
  width: 42px !important;
  height: 42px !important;
  border-radius: 10px !important;
  background: linear-gradient(135deg, #eff6ff, #e2e8f0) !important;
  color: #2563eb !important;
  font-size: 15px !important;
  font-weight: 700 !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-hero-meta {
  min-width: 0 !important;
  flex: 1 !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 3px !important;
}
#dts_bundle_mask .sp-bdl-hero-top {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  min-width: 0 !important;
}
#dts_bundle_mask .sp-bdl-hero-top h3 {
  margin: 0 !important;
  font-size: 15px !important;
  font-weight: 600 !important;
  color: #0f172a !important;
  white-space: nowrap !important;
}
#dts_bundle_mask .sp-bdl-src-pill {
  display: inline-flex !important;
  align-items: center !important;
  padding: 2px 9px !important;
  border-radius: 999px !important;
  background: #f1f5f9 !important;
  color: #475569 !important;
  font-size: 12px !important;
  font-weight: 500 !important;
  white-space: nowrap !important;
  max-width: 340px !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
}
#dts_bundle_mask .sp-bdl-hero-sub {
  font-size: 12px !important;
  color: #64748b !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
}
#dts_bundle_mask .sp-bdl-close {
  width: 30px !important;
  height: 30px !important;
  border-radius: 9px !important;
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
#dts_bundle_mask .sp-bdl-close:hover { background: #f1f5f9 !important; color: #0f172a !important; }
#dts_bundle_mask .sp-bdl-close svg { width: 15px !important; height: 15px !important; display: block !important; }

/* 平台选择条 */
#dts_bundle_mask .sp-bdl-plat-strip {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 10px !important;
  padding: 10px 20px !important;
  background: #ffffff !important;
  border-bottom: 1px solid rgba(15, 23, 42, 0.07) !important;
  flex-shrink: 0 !important;
  flex-wrap: wrap !important;
}
#dts_bundle_mask .sp-bdl-plat-pills {
  display: flex !important;
  align-items: center !important;
  gap: 7px !important;
  flex-wrap: wrap !important;
}
#dts_bundle_mask .sp-bdl-plat-pill {
  display: inline-flex !important;
  align-items: center !important;
  gap: 7px !important;
  height: 32px !important;
  padding: 0 11px 0 7px !important;
  border-radius: 10px !important;
  border: 1px solid rgba(15, 23, 42, 0.10) !important;
  background: #ffffff !important;
  color: #475569 !important;
  font-size: 12px !important;
  font-weight: 500 !important;
  cursor: pointer !important;
  user-select: none !important;
  transition: all 150ms ease !important;
}
#dts_bundle_mask .sp-bdl-plat-pill:hover {
  border-color: rgba(15, 23, 42, 0.22) !important;
  color: #0f172a !important;
}
#dts_bundle_mask .sp-bdl-plat-pill.is-selected {
  background: #f8fafc !important;
  border-color: rgba(37, 99, 235, 0.38) !important;
  color: #0f172a !important;
  font-weight: 600 !important;
}
#dts_bundle_mask .sp-bdl-plat-pill.is-focus {
  background: #eff6ff !important;
  border-color: #2563eb !important;
  color: #1d4ed8 !important;
  box-shadow: 0 1px 4px rgba(37, 99, 235, 0.14) !important;
}
#dts_bundle_mask .sp-bdl-pmark {
  width: 20px !important;
  height: 20px !important;
  border-radius: 6px !important;
  font-size: 11px !important;
  font-weight: 600 !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-pchk {
  width: 14px !important;
  height: 14px !important;
  border-radius: 50% !important;
  border: 1.5px solid #cbd5e1 !important;
  background: #ffffff !important;
  color: #ffffff !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  transition: all 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-plat-pill.is-selected .sp-bdl-pchk {
  background: #2563eb !important;
  border-color: #2563eb !important;
}
#dts_bundle_mask .sp-bdl-pchk svg { width: 8.5px !important; height: 8.5px !important; display: none !important; }
#dts_bundle_mask .sp-bdl-plat-pill.is-selected .sp-bdl-pchk svg { display: block !important; }
#dts_bundle_mask .sp-bdl-strip-tip {
  font-size: 11.5px !important;
  color: #94a3b8 !important;
}

/* 双栏主工作区 */
#dts_bundle_mask .sp-bdl-body {
  flex: 1 !important;
  min-height: 0 !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  padding: 16px 20px !important;
  display: grid !important;
  grid-template-columns: minmax(0, 1.32fr) minmax(0, 0.88fr) !important;
  gap: 14px !important;
  align-items: start !important;
}
@media (max-width: 740px) {
  #dts_bundle_mask .sp-bdl-body {
    grid-template-columns: minmax(0, 1fr) !important;
  }
}
#dts_bundle_mask .sp-bdl-col {
  display: flex !important;
  flex-direction: column !important;
  gap: 12px !important;
  min-width: 0 !important;
}

/* 白底悬浮卡片 */
#dts_bundle_mask .sp-bdl-card {
  background: #ffffff !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  border-radius: 13px !important;
  padding: 14px 15px !important;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.03) !important;
}
#dts_bundle_mask .sp-bdl-card-hd {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
  margin-bottom: 11px !important;
}
#dts_bundle_mask .sp-bdl-card-hd b {
  font-size: 13px !important;
  font-weight: 600 !important;
  color: #0f172a !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 7px !important;
}
#dts_bundle_mask .sp-bdl-card-hd .sub {
  font-size: 12px !important;
  color: #64748b !important;
}

/* 多目标平台聚焦切换 + 候选叶子类目 */
#dts_bundle_mask .sp-bdl-tlist {
  display: flex !important;
  flex-direction: column !important;
  gap: 8px !important;
}
#dts_bundle_mask .sp-bdl-titem {
  padding: 10px 11px !important;
  border-radius: 10px !important;
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.07) !important;
  cursor: pointer !important;
  transition: all 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-titem:hover { border-color: rgba(37, 99, 235, 0.28) !important; }
#dts_bundle_mask .sp-bdl-titem.is-focus {
  background: #f8fbff !important;
  border-color: #2563eb !important;
  box-shadow: 0 2px 8px rgba(37, 99, 235, 0.08) !important;
}
#dts_bundle_mask .sp-bdl-titem-top {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
  margin-bottom: 8px !important;
}
#dts_bundle_mask .sp-bdl-titem-l {
  display: flex !important;
  align-items: center !important;
  gap: 7px !important;
}
#dts_bundle_mask .sp-bdl-titem-name {
  font-size: 13px !important;
  font-weight: 600 !important;
  color: #0f172a !important;
}
#dts_bundle_mask .sp-bdl-gate {
  display: inline-flex !important;
  align-items: center !important;
  gap: 4px !important;
  padding: 2px 8px !important;
  border-radius: 999px !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
}
#dts_bundle_mask .sp-bdl-gate .dot {
  width: 5px !important;
  height: 5px !important;
  border-radius: 50% !important;
  background: currentColor !important;
}
#dts_bundle_mask .sp-bdl-gate.is-READY { background: #ecfdf5 !important; color: #059669 !important; }
#dts_bundle_mask .sp-bdl-gate.is-NEEDS_CONFIRMATION { background: #fffbeb !important; color: #b45309 !important; }
#dts_bundle_mask .sp-bdl-gate.is-BLOCKED { background: #fef2f2 !important; color: #dc2626 !important; }
#dts_bundle_mask .sp-bdl-kpis {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  font-size: 12px !important;
  color: #64748b !important;
  font-variant-numeric: tabular-nums !important;
}
#dts_bundle_mask .sp-bdl-kpis b { color: #0f172a !important; font-weight: 600 !important; }
#dts_bundle_mask .sp-bdl-leaves {
  display: flex !important;
  flex-wrap: wrap !important;
  gap: 6px !important;
}
#dts_bundle_mask .sp-bdl-leaf {
  border: 1px solid rgba(15, 23, 42, 0.10) !important;
  background: #ffffff !important;
  color: #475569 !important;
  font-size: 12px !important;
  font-weight: 500 !important;
  padding: 4px 10px !important;
  border-radius: 8px !important;
  cursor: pointer !important;
  line-height: 1.35 !important;
  transition: all 130ms ease !important;
}
#dts_bundle_mask .sp-bdl-leaf:hover { border-color: #2563eb !important; color: #1d4ed8 !important; }
#dts_bundle_mask .sp-bdl-leaf.is-on {
  background: #2563eb !important;
  border-color: #2563eb !important;
  color: #ffffff !important;
  font-weight: 600 !important;
}

/* 表单 */
#dts_bundle_mask .sp-bdl-field {
  display: flex !important;
  flex-direction: column !important;
  gap: 5px !important;
}
#dts_bundle_mask .sp-bdl-frow {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 6px !important;
}
#dts_bundle_mask .sp-bdl-lbl {
  font-size: 12px !important;
  font-weight: 500 !important;
  color: #475569 !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 5px !important;
}
#dts_bundle_mask .sp-bdl-req { color: #ef4444 !important; font-weight: 600 !important; }
#dts_bundle_mask .sp-bdl-sdot {
  width: 6px !important;
  height: 6px !important;
  border-radius: 50% !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-sdot.is-verified { background: #10b981 !important; }
#dts_bundle_mask .sp-bdl-sdot.is-inferred { background: #3b82f6 !important; }
#dts_bundle_mask .sp-bdl-sdot.is-missing { background: #f59e0b !important; }
#dts_bundle_mask .sp-bdl-cnt {
  font-size: 11.5px !important;
  font-variant-numeric: tabular-nums !important;
  color: #94a3b8 !important;
}
#dts_bundle_mask .sp-bdl-cnt.is-over { color: #dc2626 !important; font-weight: 600 !important; }
#dts_bundle_mask .sp-bdl-inp,
#dts_bundle_mask .sp-bdl-ta {
  width: 100% !important;
  border: 1px solid rgba(15, 23, 42, 0.12) !important;
  border-radius: 8px !important;
  background: #ffffff !important;
  color: #0f172a !important;
  font-size: 12.5px !important;
  font-weight: 400 !important;
  line-height: 1.45 !important;
  padding: 6px 10px !important;
  outline: none !important;
  transition: border-color 140ms ease, box-shadow 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-inp:focus,
#dts_bundle_mask .sp-bdl-ta:focus {
  border-color: #2563eb !important;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12) !important;
}
#dts_bundle_mask .sp-bdl-grid3 {
  display: grid !important;
  grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
  gap: 9px !important;
  margin-top: 10px !important;
}
#dts_bundle_mask .sp-bdl-fsgrid {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  gap: 10px !important;
}
#dts_bundle_mask .sp-bdl-fscell {
  padding: 9px 10px !important;
  border-radius: 10px !important;
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 5px !important;
}
#dts_bundle_mask .sp-bdl-fscell.is-missing {
  background: #fffdf5 !important;
  border-color: rgba(245, 158, 11, 0.28) !important;
}
#dts_bundle_mask .sp-bdl-enums {
  display: flex !important;
  flex-wrap: wrap !important;
  gap: 4px !important;
  margin-top: 2px !important;
}
#dts_bundle_mask .sp-bdl-enum {
  border: 1px solid rgba(15, 23, 42, 0.10) !important;
  background: #ffffff !important;
  color: #475569 !important;
  font-size: 11.5px !important;
  font-weight: 500 !important;
  padding: 2px 8px !important;
  border-radius: 6px !important;
  cursor: pointer !important;
  line-height: 1.4 !important;
  transition: all 120ms ease !important;
}
#dts_bundle_mask .sp-bdl-enum:hover { border-color: #2563eb !important; color: #1d4ed8 !important; }
#dts_bundle_mask .sp-bdl-enum.is-on {
  background: #2563eb !important;
  border-color: #2563eb !important;
  color: #ffffff !important;
  font-weight: 500 !important;
}
#dts_bundle_mask .sp-bdl-chip-btn {
  display: inline-flex !important;
  align-items: center !important;
  gap: 4px !important;
  border: 1px solid rgba(37, 99, 235, 0.22) !important;
  background: #eff6ff !important;
  color: #1d4ed8 !important;
  font-size: 11.5px !important;
  font-weight: 500 !important;
  padding: 3px 9px !important;
  border-radius: 999px !important;
  cursor: pointer !important;
  line-height: 1.35 !important;
  transition: background 130ms ease !important;
}
#dts_bundle_mask .sp-bdl-chip-btn:hover { background: #dbeafe !important; }
#dts_bundle_mask .sp-bdl-chip-btn svg { width: 11px !important; height: 11px !important; }
#dts_bundle_mask .sp-bdl-more {
  margin-top: 9px !important;
  border: 0 !important;
  background: transparent !important;
  color: #2563eb !important;
  font-size: 11.5px !important;
  font-weight: 600 !important;
  padding: 0 !important;
  cursor: pointer !important;
}

/* 右栏：缩略图条 + 2×2 素材勾选 */
#dts_bundle_mask .sp-bdl-thumbs {
  display: grid !important;
  grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
  gap: 6px !important;
  margin-bottom: 10px !important;
}
#dts_bundle_mask .sp-bdl-thumb {
  position: relative !important;
  aspect-ratio: 1 / 1 !important;
  border-radius: 8px !important;
  overflow: hidden !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  background: #f1f5f9 !important;
}
#dts_bundle_mask .sp-bdl-thumb img {
  width: 100% !important;
  height: 100% !important;
  object-fit: cover !important;
  display: block !important;
}
#dts_bundle_mask .sp-bdl-thumb-more {
  position: absolute !important;
  inset: 0 !important;
  background: rgba(15, 23, 42, 0.56) !important;
  color: #ffffff !important;
  font-size: 12px !important;
  font-weight: 700 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
}
#dts_bundle_mask .sp-bdl-assets {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
  gap: 7px !important;
}
#dts_bundle_mask .sp-bdl-acard {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
  padding: 8px 10px !important;
  border-radius: 9px !important;
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.08) !important;
  cursor: pointer !important;
  user-select: none !important;
  transition: all 130ms ease !important;
}
#dts_bundle_mask .sp-bdl-acard.is-on {
  background: #eff6ff !important;
  border-color: rgba(37, 99, 235, 0.42) !important;
}
#dts_bundle_mask .sp-bdl-acard.is-empty { opacity: 0.52 !important; }
#dts_bundle_mask .sp-bdl-acard-l {
  display: flex !important;
  align-items: center !important;
  gap: 7px !important;
}
#dts_bundle_mask .sp-bdl-acard-l b { font-size: 12px !important; color: #0f172a !important; font-weight: 600 !important; }
#dts_bundle_mask .sp-bdl-acard-n {
  font-size: 11.5px !important;
  font-weight: 700 !important;
  font-variant-numeric: tabular-nums !important;
  color: #475569 !important;
}
#dts_bundle_mask .sp-bdl-acard.is-on .sp-bdl-acard-n { color: #2563eb !important; }
#dts_bundle_mask .sp-bdl-cb {
  width: 14px !important;
  height: 14px !important;
  border-radius: 4px !important;
  border: 1.5px solid #cbd5e1 !important;
  background: #ffffff !important;
  color: #ffffff !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-acard.is-on .sp-bdl-cb { background: #2563eb !important; border-color: #2563eb !important; }
#dts_bundle_mask .sp-bdl-cb svg { width: 9px !important; height: 9px !important; display: none !important; }
#dts_bundle_mask .sp-bdl-acard.is-on .sp-bdl-cb svg { display: block !important; }

/* 出包选项：分段器 + 现代滑块开关 */
#dts_bundle_mask .sp-bdl-opt-row {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 10px !important;
  padding: 8px 0 !important;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06) !important;
}
#dts_bundle_mask .sp-bdl-opt-row:last-child { border-bottom: 0 !important; padding-bottom: 0 !important; }
#dts_bundle_mask .sp-bdl-opt-row:first-child { padding-top: 0 !important; }
#dts_bundle_mask .sp-bdl-opt-name { font-size: 12px !important; font-weight: 500 !important; color: #334155 !important; }
#dts_bundle_mask .sp-bdl-seg {
  display: inline-flex !important;
  padding: 2px !important;
  border-radius: 8px !important;
  background: #f1f5f9 !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
}
#dts_bundle_mask .sp-bdl-seg button {
  border: 0 !important;
  background: transparent !important;
  color: #64748b !important;
  font-size: 11.5px !important;
  font-weight: 500 !important;
  padding: 4px 9px !important;
  border-radius: 6px !important;
  cursor: pointer !important;
  line-height: 1.2 !important;
  transition: all 130ms ease !important;
}
#dts_bundle_mask .sp-bdl-seg button.is-on {
  background: #ffffff !important;
  color: #2563eb !important;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.10) !important;
}
#dts_bundle_mask .sp-bdl-switch {
  width: 34px !important;
  height: 20px !important;
  border-radius: 999px !important;
  background: #cbd5e1 !important;
  position: relative !important;
  cursor: pointer !important;
  transition: background 160ms ease !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-switch::after {
  content: "" !important;
  position: absolute !important;
  top: 2px !important;
  left: 2px !important;
  width: 16px !important;
  height: 16px !important;
  border-radius: 50% !important;
  background: #ffffff !important;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.22) !important;
  transition: transform 160ms ease !important;
}
#dts_bundle_mask .sp-bdl-switch.is-on { background: #2563eb !important; }
#dts_bundle_mask .sp-bdl-switch.is-on::after { transform: translateX(14px) !important; }

/* 右栏预检状态列表 */
#dts_bundle_mask .sp-bdl-okbox {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  padding: 10px 12px !important;
  border-radius: 10px !important;
  background: #ecfdf5 !important;
  border: 1px solid rgba(16, 185, 129, 0.22) !important;
  color: #047857 !important;
  font-size: 12px !important;
  font-weight: 600 !important;
}
#dts_bundle_mask .sp-bdl-issues {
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
  background: #f8fafc !important;
  border: 1px solid rgba(15, 23, 42, 0.06) !important;
  font-size: 12px !important;
}
#dts_bundle_mask .sp-bdl-issue-l {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  min-width: 0 !important;
  color: #334155 !important;
}
#dts_bundle_mask .sp-bdl-issue-l span {
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  white-space: nowrap !important;
}
#dts_bundle_mask .sp-bdl-idot {
  width: 6px !important;
  height: 6px !important;
  border-radius: 50% !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-idot.is-blocking { background: #ef4444 !important; }
#dts_bundle_mask .sp-bdl-idot.is-warning { background: #f59e0b !important; }
#dts_bundle_mask .sp-bdl-idot.is-info { background: #3b82f6 !important; }

/* 底部交付栏 */
#dts_bundle_mask .sp-bdl-ft {
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 12px !important;
  padding: 12px 20px !important;
  border-top: 1px solid rgba(15, 23, 42, 0.08) !important;
  background: #ffffff !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-manifest {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  flex-wrap: wrap !important;
  min-width: 0 !important;
}
#dts_bundle_mask .sp-bdl-mtag {
  font-size: 11.5px !important;
  font-weight: 500 !important;
  color: #64748b !important;
  background: #f1f5f9 !important;
  padding: 3px 9px !important;
  border-radius: 6px !important;
}
#dts_bundle_mask .sp-bdl-ft-acts {
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  flex-shrink: 0 !important;
}
#dts_bundle_mask .sp-bdl-btn {
  height: 36px !important;
  padding: 0 15px !important;
  border-radius: 10px !important;
  font-size: 12.5px !important;
  font-weight: 600 !important;
  cursor: pointer !important;
  border: 1px solid rgba(15, 23, 42, 0.12) !important;
  background: #ffffff !important;
  color: #334155 !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 6px !important;
  transition: all 140ms ease !important;
}
#dts_bundle_mask .sp-bdl-btn:hover { background: #f8fafc !important; }
#dts_bundle_mask .sp-bdl-btn.primary {
  background: linear-gradient(180deg, #1e293b 0%, #0f172a 100%) !important;
  border-color: #0f172a !important;
  color: #ffffff !important;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18) !important;
}
#dts_bundle_mask .sp-bdl-btn.primary:hover {
  background: linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%) !important;
  border-color: #1d4ed8 !important;
  box-shadow: 0 4px 14px rgba(37, 99, 235, 0.28) !important;
}
#dts_bundle_mask .sp-bdl-btn svg { width: 14px !important; height: 14px !important; }
#dts_bundle_mask .sp-bdl-btn:disabled { opacity: 0.55 !important; cursor: not-allowed !important; }
`;

function ensureStyle() {
  document.getElementById('dts_bundle_modal_style')?.remove();
  document.getElementById('dts_bundle_modal_style_v2')?.remove();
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
    const gateShort = { READY: '就绪', NEEDS_CONFIRMATION: '待确认', BLOCKED: '有阻断' };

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

    const mainPics = draft.assets.mainImages || [];
    const mainCount = mainPics.length;
    const skuPicCount = draft.assets.skuImages.length;
    const detailCount = draft.assets.detailImages.length;
    const videoCount = draft.assets.videos.length;
    const queuePreview = buildBundleAssetQueue(draft, state.options);
    const targetCount = multi.targets.length;
    const coverUrl = mainPics[0] || (draft.assets.skuImages[0] && draft.assets.skuImages[0].url) || '';
    const thumbPreview = mainPics.slice(0, 5);

    mask.innerHTML = `
      <div class="sp-bdl-dialog" role="dialog" aria-label="发品素材包">
        <!-- 顶部 Hero -->
        <header class="sp-bdl-hd">
          <div class="sp-bdl-hero">
            ${coverUrl
              ? `<img class="sp-bdl-cover" src="${esc(coverUrl)}" alt="" />`
              : `<span class="sp-bdl-cover-ph">包</span>`}
            <div class="sp-bdl-hero-meta">
              <div class="sp-bdl-hero-top">
                <h3>发品素材包</h3>
                <span class="sp-bdl-src-pill">${esc(draft.sourcePlatform || '商品')}${draft.category ? ` · ${esc(draft.category)}` : ''}</span>
              </div>
              <div class="sp-bdl-hero-sub">${draft.price ? `¥${esc(draft.price)} · ` : ''}${draft.skuAudit.total} SKU · 主图 ${mainCount} · 详情 ${detailCount}</div>
            </div>
          </div>
          <button class="sp-bdl-close" data-act="close" title="关闭">${ICON_CLOSE}</button>
        </header>

        <!-- 目标平台多选条 -->
        <div class="sp-bdl-plat-strip">
          <div class="sp-bdl-plat-pills">
            ${Object.values(TARGET_PLATFORMS).map((p) => {
              const sel = state.selectedTargets.includes(p.key);
              const foc = state.focusTarget === p.key;
              const br = PLAT_BRAND[p.key] || PLAT_BRAND.taobao;
              return `
                <div class="sp-bdl-plat-pill ${sel ? 'is-selected' : ''} ${foc ? 'is-focus' : ''}" data-plat-toggle="${p.key}">
                  <span class="sp-bdl-pmark" style="color:${br.color};background:${br.bg}">${br.mark}</span>
                  <span>${esc(p.shortName)}</span>
                  <span class="sp-bdl-pchk" data-plat-check="${p.key}" title="${sel ? '取消选择' : '加入导出'}">${ICON_CHECK}</span>
                </div>`;
            }).join('')}
          </div>
          <span class="sp-bdl-strip-tip">可多选 · 分平台独立分表</span>
        </div>

        <!-- 双栏主工作区 -->
        <div class="sp-bdl-body">
          <!-- 左栏：目标类目召回 + 商品标题 + 当前平台 FieldSpec -->
          <div class="sp-bdl-col">
            <div class="sp-bdl-card">
              <div class="sp-bdl-card-hd">
                <b>目标类目</b>
                <span class="sub">按平台独立召回</span>
              </div>
              <div class="sp-bdl-tlist">
                ${multi.targets.map((pf) => {
                  const isFocus = pf.targetPlatform === state.focusTarget;
                  const br = PLAT_BRAND[pf.targetPlatform] || PLAT_BRAND.taobao;
                  return `
                    <div class="sp-bdl-titem ${isFocus ? 'is-focus' : ''}" data-focus-plat="${pf.targetPlatform}">
                      <div class="sp-bdl-titem-top">
                        <div class="sp-bdl-titem-l">
                          <span class="sp-bdl-pmark" style="color:${br.color};background:${br.bg}">${br.mark}</span>
                          <span class="sp-bdl-titem-name">${esc(pf.targetShortName)}</span>
                          <span class="sp-bdl-gate is-${pf.gate}"><span class="dot"></span>${esc(gateShort[pf.gate] || pf.gate)}</span>
                        </div>
                        <div class="sp-bdl-kpis">
                          <span>必填 <b>${pf.metrics.requiredFillRate}%</b></span>
                          <span>达标 <b>${pf.metrics.verifiedFactRate}%</b></span>
                        </div>
                      </div>
                      <div class="sp-bdl-leaves">
                        ${(pf.recall.candidates || []).map((c) => {
                          const on = pf.targetLeaf && pf.targetLeaf.id === c.id;
                          return `<button type="button" class="sp-bdl-leaf ${on ? 'is-on' : ''}" data-pick-leaf="${pf.targetPlatform}:${esc(c.id)}">${esc(c.path)}</button>`;
                        }).join('')}
                      </div>
                    </div>`;
                }).join('')}
              </div>
            </div>

            <div class="sp-bdl-card">
              <div class="sp-bdl-card-hd">
                <b>基础信息</b>
                <div style="display:flex;gap:5px;flex-wrap:wrap">
                  ${activeReport.safeFixes.map((f) => `
                    <button type="button" class="sp-bdl-chip-btn" data-fix="${esc(f.id)}">${ICON_SPARK}${esc(f.label)}</button>
                  `).join('')}
                </div>
              </div>
              <div class="sp-bdl-field">
                <div class="sp-bdl-frow">
                  <label class="sp-bdl-lbl">标题</label>
                  <span class="sp-bdl-cnt ${isOver ? 'is-over' : ''}">${m.titleLen}/${m.titleMax} ${esc(m.titleUnitLabel)}</span>
                </div>
                <input class="sp-bdl-inp" type="text" data-field="title" value="${esc(state.overrides.title)}" placeholder="输入发品标题">
              </div>
              <div class="sp-bdl-grid3">
                <div class="sp-bdl-field">
                  <label class="sp-bdl-lbl">售价 (${esc(focusSpec.currency)})</label>
                  <input class="sp-bdl-inp" type="text" data-field="price" value="${esc(state.overrides.price)}" placeholder="选填">
                </div>
                <div class="sp-bdl-field">
                  <label class="sp-bdl-lbl">货号</label>
                  <input class="sp-bdl-inp" type="text" data-field="itemNo" value="${esc(state.overrides.itemNo)}" placeholder="选填">
                </div>
                <div class="sp-bdl-field">
                  <label class="sp-bdl-lbl">品牌</label>
                  <input class="sp-bdl-inp" type="text" data-field="brand" value="${esc(state.overrides.brand)}" placeholder="选填">
                </div>
              </div>
            </div>

            <div class="sp-bdl-card">
              <div class="sp-bdl-card-hd">
                <b>${esc(activeReport.targetShortName)}类目字段</b>
                <span class="sub">${esc((activeReport.targetLeaf && activeReport.targetLeaf.leaf) || '')}</span>
              </div>
              <div class="sp-bdl-fsgrid">
                ${(activeReport.mappedFields || []).map((f) => `
                  <div class="sp-bdl-fscell ${f.required && f.status === 'missing' ? 'is-missing' : ''}">
                    <div class="sp-bdl-frow">
                      <label class="sp-bdl-lbl">
                        <span class="sp-bdl-sdot is-${esc(f.status)}" title="${esc(f.source)}"></span>
                        ${esc(f.label)}${f.required ? '<span class="sp-bdl-req">*</span>' : ''}
                      </label>
                      <span class="sp-bdl-cnt">${esc(f.source)}</span>
                    </div>
                    <input class="sp-bdl-inp" type="text" data-fs-field="${esc(f.key)}" value="${esc(f.value)}" placeholder="${esc(f.hint || '选填')}">
                    ${Array.isArray(f.options) && f.options.length ? `
                      <div class="sp-bdl-enums">
                        ${f.options.slice(0, 6).map((opt) => `
                          <button type="button" class="sp-bdl-enum ${f.value === opt ? 'is-on' : ''}" data-fs-enum="${esc(f.key)}::${esc(opt)}">${esc(opt)}</button>
                        `).join('')}
                      </div>
                    ` : ''}
                  </div>
                `).join('')}
              </div>
              <button type="button" class="sp-bdl-more" data-act="toggle-attrs">
                ${state.showMoreAttrs ? '▾ 收起补充属性' : '+ 补充属性'}
              </button>
              ${state.showMoreAttrs ? `
                <div class="sp-bdl-field" style="margin-top:8px;">
                  <textarea class="sp-bdl-ta" rows="2" data-field="customAttrs" placeholder="属性名:属性值（每行一条）">${esc(state.overrides.customAttrs)}</textarea>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- 右栏：素材预览 + 打包规范 + 预检状态 -->
          <div class="sp-bdl-col">
            <div class="sp-bdl-card">
              <div class="sp-bdl-card-hd">
                <b>素材范围</b>
                ${(!detailCount && typeof ensureDesc === 'function')
                  ? `<button type="button" class="sp-bdl-chip-btn" data-act="fetch-desc" ${state.fetchingDesc ? 'disabled' : ''}>${state.fetchingDesc ? '补采中…' : '↻ 补采详情图'}</button>`
                  : `<span class="sub">共 ${queuePreview.length} 项</span>`}
              </div>
              ${thumbPreview.length ? `
                <div class="sp-bdl-thumbs">
                  ${thumbPreview.map((u, idx) => `
                    <div class="sp-bdl-thumb">
                      <img src="${esc(u)}" loading="lazy" alt="" />
                      ${idx === 4 && mainCount > 5 ? `<span class="sp-bdl-thumb-more">+${mainCount - 5}</span>` : ''}
                    </div>
                  `).join('')}
                </div>
              ` : ''}
              <div class="sp-bdl-assets">
                ${[
                  { k: 'includeMain', label: '主图', count: mainCount },
                  { k: 'includeSku', label: 'SKU图', count: skuPicCount },
                  { k: 'includeDetail', label: '详情图', count: detailCount },
                  { k: 'includeVideo', label: '视频', count: videoCount }
                ].map((it) => `
                  <div class="sp-bdl-acard ${state.options[it.k] ? 'is-on' : ''} ${it.count === 0 ? 'is-empty' : ''}" data-opt-toggle="${it.k}">
                    <div class="sp-bdl-acard-l">
                      <span class="sp-bdl-cb">${ICON_CHECK}</span>
                      <b>${it.label}</b>
                    </div>
                    <span class="sp-bdl-acard-n">${it.count}</span>
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="sp-bdl-card">
              <div class="sp-bdl-card-hd">
                <b>打包规范</b>
                <span class="sub">${focusSpec.recMainSize}px / ${focusSpec.detailWidth}px</span>
              </div>
              <div class="sp-bdl-opt-row">
                <span class="sp-bdl-opt-name">主图尺寸</span>
                <div class="sp-bdl-seg">
                  ${[
                    { v: 'original', l: '原图' },
                    { v: '800', l: '800²' },
                    { v: '1000', l: '1000²' }
                  ].map((opt) => `
                    <button type="button" class="${state.options.mainImageMode === opt.v ? 'is-on' : ''}" data-main-mode="${opt.v}">${opt.l}</button>
                  `).join('')}
                </div>
              </div>
              <div class="sp-bdl-opt-row" title="按文件字节自动合并重复图片，优先保留主图">
                <span class="sp-bdl-opt-name">图片去重</span>
                <span class="sp-bdl-switch ${state.options.deduplicate ? 'is-on' : ''}" data-opt-toggle="deduplicate" role="switch" aria-checked="${state.options.deduplicate}"></span>
              </div>
              <div class="sp-bdl-opt-row" title="基于已下载详情图本地拼接，无需二次下载">
                <span class="sp-bdl-opt-name">拼接详情长图（${focusSpec.detailWidth}px）</span>
                <span class="sp-bdl-switch ${state.options.includeStitch ? 'is-on' : ''}" data-opt-toggle="includeStitch" role="switch" aria-checked="${state.options.includeStitch}"></span>
              </div>
            </div>

            <div class="sp-bdl-card">
              <div class="sp-bdl-card-hd">
                <b>${esc(activeReport.targetShortName)}预检</b>
                <span class="sub">${activeReport.blockers.length ? `${activeReport.blockers.length} 项待关注` : '全部通过'}</span>
              </div>
              ${activeReport.blockers.length ? `
                <div class="sp-bdl-issues">
                  ${activeReport.blockers.map((b) => `
                    <div class="sp-bdl-issue" title="${esc(b.suggestion || '')}">
                      <div class="sp-bdl-issue-l">
                        <span class="sp-bdl-idot is-${esc(b.severity)}"></span>
                        <span><b>${esc(b.field)}</b>：${esc(b.message)}</span>
                      </div>
                      ${b.autoFix ? `<button type="button" class="sp-bdl-chip-btn" data-fix="${esc(b.autoFix)}">修复</button>` : ''}
                    </div>
                  `).join('')}
                </div>
              ` : `<div class="sp-bdl-okbox"><span class="sp-bdl-sdot is-verified"></span>当前平台校验已全部就绪</div>`}
            </div>
          </div>
        </div>

        <!-- 底部交付栏 -->
        <footer class="sp-bdl-ft">
          <div class="sp-bdl-manifest" title="${esc(activeReport.complianceNotice)}">
            <span class="sp-bdl-mtag">${targetCount} 张发品表</span>
            <span class="sp-bdl-mtag">SKU 明细</span>
            <span class="sp-bdl-mtag">离线预览页</span>
            <span class="sp-bdl-mtag">${queuePreview.length} 媒体</span>
          </div>
          <div class="sp-bdl-ft-acts">
            <button type="button" class="sp-bdl-btn" data-act="close">取消</button>
            <button type="button" class="sp-bdl-btn primary" data-act="export" ${state.exporting ? 'disabled' : ''}>
              ${ICON_DL}
              <span>${state.exporting ? '打包中…' : (targetCount > 1 ? `导出 ${targetCount} 平台素材包` : '导出素材包')}</span>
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

    const platCheck = e.target.closest('[data-plat-check]');
    const platToggle = e.target.closest('[data-plat-toggle]');
    if (platToggle) {
      const k = platToggle.getAttribute('data-plat-toggle');
      const idx = state.selectedTargets.indexOf(k);
      if (idx >= 0) {
        if (!platCheck && state.focusTarget !== k) {
          state.focusTarget = k;
        } else if (state.selectedTargets.length > 1) {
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

    const focusRow = e.target.closest('[data-focus-plat]');
    if (focusRow) {
      state.focusTarget = focusRow.getAttribute('data-focus-plat');
      render();
      return;
    }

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
