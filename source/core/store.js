/**
 * core/store.js —— 面板状态与用户设置（localStorage 持久化）
 */

const KEY_STATE = 'dts_pro_panel_state';
const KEY_SETTINGS = 'dts_pro_settings';
const KEY_CHECKS = 'dts_pro_checked';

export const DEFAULT_SETTINGS = {
  /* 下载 */
  packZip: true,          // 多个文件打成一个 zip
  naming: 'index',        // index=主图_01 / title=带商品标题
  prefix: '',             // 自定义文件名前缀
  stitchWidth: 750,       // 详情长图拼接宽度（750 / 790 / 800 / 0=原宽）
  sizeMode: 'origin',     // origin=原图 / custom=指定尺寸
  customW: 750,
  customH: 750,
  /* 交互 */
  autoCollect: true,      // 进页面自动采集
  closeAfterDownload: false,
  showWatermarkTip: true
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? { ...fallback, ...v } : fallback;
  } catch (e) {
    return fallback;
  }
}
function write(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 配额/隐私模式忽略 */ }
}

export function loadSettings() { return read(KEY_SETTINGS, DEFAULT_SETTINGS); }
export function saveSettings(s) { write(KEY_SETTINGS, s); }
export function resetSettings() {
  write(KEY_SETTINGS, DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS };
}

export function loadState() { return read(KEY_STATE, { collapse: false, top: 120, active: 'pic' }); }
export function saveState(s) { write(KEY_STATE, s); }

/* 勾选状态按商品 ID 存，避免不同商品互相干扰 */
export function loadChecks(itemId) {
  const all = read(KEY_CHECKS, {});
  return all[itemId] || null;
}
export function saveChecks(itemId, checked) {
  if (!itemId) return;
  const all = read(KEY_CHECKS, {});
  /* 只留最近 30 个商品，防止无限膨胀 */
  const keys = Object.keys(all);
  if (keys.length > 30 && !all[itemId]) delete all[keys[0]];
  all[itemId] = checked;
  write(KEY_CHECKS, all);
}
