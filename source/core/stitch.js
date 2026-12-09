/**
 * core/stitch.js —— 详情长图拼接与图片尺寸规范化（纯前端 Canvas）
 *
 * 能力：
 *   · 抓取商品详情图，按目标宽度（750px / 790px / 800px / 原宽）等比归一化
 *   · 自动分段（每张长图不超过 30 张或 14000px 高，规避浏览器 16384px Canvas 上限）
 *   · 白底无黑边渲染为高质量 JPEG，单段直接保存，多段自动打成 ZIP
 */
import { fetchBlob } from './downloader.js';
import { createZip, blobToBytes } from './zip.js';
import { callBackground, safeName } from './util.js';

const MAX_HEIGHT = 14000;
const MAX_PER_SLICE = 30;

function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e || new Error('图片解码失败'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('画布导出失败'));
    }, type, quality);
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
}

/**
 * 拼接详情长图并下载
 * @param {string[]} urls 详情图列表
 * @param {object} opts
 *   width: number       目标宽度（750 / 790 / 800 / 0=自动取首张宽）
 *   baseName: string    文件名前缀
 *   quality: number     JPEG 质量（默认 0.92）
 *   onProgress(info)    { phase:'fetch'|'render'|'save', done, total }
 */
export async function stitchDetailImages(urls, opts = {}) {
  const list = (urls || []).filter(Boolean);
  if (!list.length) return { success: false, error: '没有可拼接的详情图' };

  const targetWidthOpt = Number(opts.width) || 750;
  const quality = opts.quality || 0.92;
  const baseName = safeName(opts.baseName || '详情长图', 60);
  const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};

  /* 1. 并发抓取图片（4 路） */
  const imgs = new Array(list.length).fill(null);
  let cursor = 0;
  let fetched = 0;
  let failed = 0;

  const workers = Array.from({ length: Math.min(4, list.length) }, async () => {
    while (cursor < list.length) {
      const idx = cursor++;
      try {
        const blob = await fetchBlob(list[idx]);
        const img = await blobToImage(blob);
        if (img.naturalWidth > 20 && img.naturalHeight > 20) {
          imgs[idx] = img;
        }
      } catch (e) {
        failed += 1;
      } finally {
        fetched += 1;
        onProgress({ phase: 'fetch', done: fetched, total: list.length });
      }
    }
  });
  await Promise.all(workers);

  const valid = imgs.filter(Boolean);
  if (!valid.length) return { success: false, error: '全部详情图抓取失败，无法拼接' };

  /* 2. 计算目标宽度与安全切片 */
  const width = targetWidthOpt > 0
    ? targetWidthOpt
    : Math.min(1200, Math.max(600, valid[0].naturalWidth || 750));

  const slices = [];
  let cur = [];
  let curH = 0;

  for (const img of valid) {
    const h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * width));
    if (cur.length && (curH + h > MAX_HEIGHT || cur.length >= MAX_PER_SLICE)) {
      slices.push({ items: cur, height: curH });
      cur = [];
      curH = 0;
    }
    cur.push({ img, h });
    curH += h;
  }
  if (cur.length) slices.push({ items: cur, height: curH });

  /* 3. 渲染长图 */
  const outputs = [];
  for (let si = 0; si < slices.length; si++) {
    onProgress({ phase: 'render', done: si + 1, total: slices.length });
    const slice = slices[si];
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = slice.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, slice.height);
    let y = 0;
    for (const { img, h } of slice.items) {
      ctx.drawImage(img, 0, y, width, h);
      y += h;
    }
    const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    const name = slices.length === 1
      ? `${baseName}_长图_${width}px.jpg`
      : `${baseName}_长图_${width}px_${String(si + 1).padStart(2, '0')}.jpg`;
    outputs.push({ name, blob, width, height: slice.height, count: slice.items.length });
  }

  /* 4. 保存：单张直下，多段打 ZIP */
  onProgress({ phase: 'save', done: 1, total: 1 });
  if (outputs.length === 1) {
    const base64 = await blobToBase64(outputs[0].blob);
    const r = await callBackground('DownloadFile', {
      base64,
      contentType: 'image/jpeg',
      filename: outputs[0].name
    });
    if (r && r.success === false) return { success: false, error: r.error || '保存失败' };
    return { success: true, slices: 1, images: valid.length, failed, width, totalHeight: outputs[0].height };
  }

  const entries = [];
  for (const o of outputs) {
    entries.push({ name: o.name, data: await blobToBytes(o.blob) });
  }
  const zipBlob = await createZip(entries);
  const base64 = await blobToBase64(zipBlob);
  const r = await callBackground('DownloadFile', {
    base64,
    contentType: 'application/zip',
    filename: `${baseName}_长图(${outputs.length}段).zip`
  });
  if (r && r.success === false) return { success: false, error: r.error || '保存失败' };
  return {
    success: true,
    slices: outputs.length,
    images: valid.length,
    failed,
    width,
    totalHeight: outputs.reduce((s, o) => s + o.height, 0)
  };
}
