/**
 * ShopPrism —— background service worker
 * 职责：跨域抓取、文件下载、存储、Cookie、消息路由
 */
const LOG = (...a) => console.log('[DTS]', ...a);

/* ------------------------------------------------------------------ */
/* 工具                                                                */
/* ------------------------------------------------------------------ */
function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * 下载图片/文件。
 * MV3 service worker 里没有 URL.createObjectURL，所以 base64 直接拼成 data URL 交给 downloads API。
 */
async function downloadFile({ url, base64, contentType, filename, saveAs = false }) {
  try {
    let finalUrl = url;
    if (base64) {
      finalUrl = `data:${contentType || 'application/octet-stream'};base64,${base64}`;
    }
    if (!finalUrl) return { success: false, error: 'no url' };
    const id = await chrome.downloads.download({
      url: finalUrl,
      filename,
      saveAs,
      conflictAction: 'uniquify'
    });
    return { success: true, id };
  } catch (e) {
    return { success: false, error: String((e && e.message) || e) };
  }
}

/** 通用抓取（带 referer 伪造，规避图床防盗链） */
async function fetchRequest({ url, options = {}, responseType = 'base64', timeout = 20000, referer }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers = Object.assign(
    {
      'User-Agent': navigator.userAgent,
      Accept: '*/*'
    },
    referer ? { Referer: referer } : {},
    options.headers || {}
  );
  try {
    const res = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
      credentials: 'include',
      redirect: 'follow'
    });
    clearTimeout(timer);
    if (!res.ok) return { success: false, status: res.status, error: 'HTTP ' + res.status };
    const contentType = res.headers.get('content-type') || '';
    if (responseType === 'text') {
      return { success: true, status: res.status, contentType, data: await res.text() };
    }
    if (responseType === 'json') {
      return { success: true, status: res.status, contentType, data: await res.json() };
    }
    const buf = await res.arrayBuffer();
    return { success: true, status: res.status, contentType, base64: arrayBufferToBase64(buf), size: buf.byteLength };
  } catch (e) {
    clearTimeout(timer);
    return { success: false, error: String(e && e.message || e) };
  }
}

/* ------------------------------------------------------------------ */
/* 消息路由                                                            */
/* ------------------------------------------------------------------ */
const handlers = {
  async init() {
    return { success: true, version: chrome.runtime.getManifest().version };
  },

  /* 跨域抓取 */
  FetchRequest: (d) => fetchRequest(d),

  /* 批量下载 */
  DownloadFile: (d) => downloadFile(d),

  /* 存储 */
  async GetLocalData({ key }) {
    const o = await chrome.storage.local.get(key);
    return { success: true, data: o[key] };
  },
  async SetLocalData({ key, value }) {
    await chrome.storage.local.set({ [key]: value });
    return { success: true };
  },
  async RemoveLocalData({ key }) {
    await chrome.storage.local.remove(key);
    return { success: true };
  },

  /* Cookie */
  async GetCookie({ url, name }) {
    const c = await chrome.cookies.get({ url, name });
    return { success: true, data: c ? c.value : '' };
  },

  /* 脚本注入（MAIN world，用于读取页面变量） */
  async InjectScript({ tabId, code }) {
    try {
      if (!tabId) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        tabId = tab && tab.id;
      }
      const out = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: new Function(code)
      });
      return { success: true, data: out && out[0] && out[0].result };
    } catch (e) {
      return { success: false, error: String(e && e.message || e) };
    }
  },

  /* 当前页信息 */
  async GetCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return { success: true, data: tab };
  },
  async CreateTab({ url, active = true }) {
    const tab = await chrome.tabs.create({ url, active });
    return { success: true, data: tab };
  }
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const fn = handlers[msg && msg.action];
  if (!fn) {
    sendResponse({ success: false, error: 'unknown action: ' + (msg && msg.action) });
    return false;
  }
  Promise.resolve(fn(msg.data || {}, sender))
    .then((r) => sendResponse(r))
    .catch((e) => sendResponse({ success: false, error: String(e && e.message || e) }));
  return true;
});

chrome.runtime.onInstalled.addListener(() => LOG('installed', chrome.runtime.getManifest().version));
