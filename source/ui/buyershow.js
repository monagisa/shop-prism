/**
 * 买家秀下载设置弹窗（对齐原版下载面板）
 *
 * 下载范围 / 下载内容 / 文件归类 / 图片尺寸 / 下载格式 / 预览数据 / 一键下载
 */

import { makeRateFetcher } from '../core/rate.js';
import { downloadFiles, downloadEach, downloadText } from '../core/downloader.js';

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** 800px 缩略图（淘宝图床支持 `_800x800.jpg` 后缀缩放；其它平台原样返回） */
function resizePic(url, size) {
  if (size !== '800') return url;
  if (!/alicdn\.com/.test(url)) return url;
  if (/_(\d+x\d+)\.(jpg|png|webp)$/i.test(url)) return url.replace(/_(\d+x\d+)\.(jpg|png|webp)$/i, '_800x800.$2');
  return `${url}_800x800.jpg`;
}

function pad(n, w = 2) {
  return String(n).padStart(w, '0');
}

function skuFolder(it) {
  const s = String(it.sku || '').replace(/[\\/:*?"<>|]/g, ' ').trim();
  return s ? s.slice(0, 40) : '未分类规格';
}

function dateFolder(it) {
  const m = String(it.time || '').match(/(\d{4})[-/年](\d{1,2})/);
  return m ? `${m[1]}-${pad(m[2])}` : '未知日期';
}

function csvCell(v) {
  const s = String(v == null ? '' : v).replace(/"/g, '""');
  return `"${s}"`;
}

/**
 * @param {object} opts
 * @param {object} opts.adapter  当前平台适配器
 * @param {object} opts.data     面板采集到的商品数据
 * @param {number} opts.totalPages 可用页数
 * @param {function} opts.toast
 * @param {string} opts.zipBase  zip 文件名前缀
 */
export function openBuyerShowDialog(opts) {
  const { adapter, data, totalPages = 1, toast, zipBase = '商品' } = opts;
  const fetchRates = makeRateFetcher(adapter);

  const cfg = {
    fromPage: 1,
    toPage: 1,
    withText: true,
    withPic: true,
    withVideo: true,
    withData: true,
    group: 'sku',
    byBuyer: false,
    size: 'origin',
    format: 'folder'
  };

  const mask = document.createElement('div');
  mask.id = 'dts_bsu_mask';
  mask.innerHTML = `
    <div class="dts-bsu">
      <header class="dts-bsu-hd">
        <span class="dts-bsu-title">买家秀</span>
        <span class="dts-bsu-close" data-act="close">✕</span>
      </header>
      <div class="dts-bsu-bd">
        <div class="bsu-tip">ShopPrism 下载的文件或数据等资料仅供学习与参考，切勿私自商用，如造成侵权后果自负！</div>

        <div class="bsu-row">
          <span class="bsu-k">下载范围</span>
          <span class="bsu-v">
            共 <b>${totalPages}</b> 页，第
            <input class="bsu-num" data-set="fromPage" type="number" min="1" max="${totalPages}" value="1" />
            页 ~ 第
            <input class="bsu-num" data-set="toPage" type="number" min="1" max="${totalPages}" value="${totalPages}" />
            页
          </span>
        </div>

        <div class="bsu-row">
          <span class="bsu-k">下载内容</span>
          <span class="bsu-v bsu-checks">
            <label class="bsu-ck"><input type="checkbox" data-set="withText" checked /> 评价文字</label>
            <label class="bsu-ck"><input type="checkbox" data-set="withPic" checked /> 晒图</label>
            <label class="bsu-ck"><input type="checkbox" data-set="withVideo" checked /> 视频</label>
            <label class="bsu-ck"><input type="checkbox" data-set="withData" checked /> Excel数据</label>
          </span>
        </div>

        <div class="bsu-row">
          <span class="bsu-k">文件归类</span>
          <span class="bsu-v">
            <select class="bsu-sel" data-set="group">
              <option value="sku">按SKU[多文件]</option>
              <option value="date">按日期[多文件]</option>
              <option value="none">不归类</option>
            </select>
            <label class="bsu-ck bsu-inline"><span>买家子目录</span>
              <span class="bsu-switch" data-set="byBuyer"><i></i></span>
            </label>
          </span>
        </div>

        <div class="bsu-row">
          <span class="bsu-k">图片尺寸</span>
          <span class="bsu-v bsu-radios">
            <label class="bsu-rd"><input type="radio" name="bsu-size" data-set="size" value="800" /> 800px</label>
            <label class="bsu-rd"><input type="radio" name="bsu-size" data-set="size" value="origin" checked /> 原图</label>
          </span>
        </div>

        <div class="bsu-row">
          <span class="bsu-k">下载格式</span>
          <span class="bsu-v bsu-radios">
            <label class="bsu-rd"><input type="radio" name="bsu-fmt" data-set="format" value="folder" checked /> 文件夹</label>
            <label class="bsu-rd"><input type="radio" name="bsu-fmt" data-set="format" value="zip" /> zip</label>
          </span>
        </div>
      </div>
      <footer class="dts-bsu-ft">
        <span class="dts-btn ghost" data-act="preview">预览数据</span>
        <span class="dts-btn primary" data-act="start">一键下载</span>
      </footer>
    </div>`;
  document.documentElement.appendChild(mask);

  const el = (s) => mask.querySelector(s);
  const close = () => mask.remove();

  /* ---------- 表单绑定 ---------- */
  mask.querySelectorAll('[data-set]').forEach((node) => {
    const key = node.dataset.set;
    if (node.classList.contains('bsu-switch')) {
      node.addEventListener('click', () => {
        cfg[key] = !cfg[key];
        node.classList.toggle('on', cfg[key]);
      });
      return;
    }
    if (node.type === 'checkbox') {
      node.checked = cfg[key];
      node.addEventListener('change', () => { cfg[key] = node.checked; });
      return;
    }
    if (node.type === 'radio') {
      node.checked = cfg[key] === node.value;
      node.addEventListener('change', () => { if (node.checked) cfg[key] = node.value; });
      return;
    }
    node.value = cfg[key];
    node.addEventListener('change', () => {
      if (node.type === 'number') {
        let v = Math.round(Number(node.value) || 1);
        v = Math.min(Math.max(v, 1), totalPages);
        node.value = v;
        cfg[key] = v;
        if (cfg.fromPage > cfg.toPage) {
          cfg.toPage = cfg.fromPage;
          el('[data-set="toPage"]').value = cfg.toPage;
        }
      } else {
        cfg[key] = node.value;
      }
    });
  });

  mask.addEventListener('click', async (ev) => {
    const act = ev.target.closest('[data-act]');
    if (!act) return;
    const a = act.dataset.act;
    if (a === 'close') return close();
    if (a === 'preview') return doPreview();
    if (a === 'start') return doStart(act);
  });

  /* ---------- 拉取评价 ---------- */
  async function fetchAll(onProgress) {
    const out = [];
    for (let p = cfg.fromPage; p <= cfg.toPage; p++) {
      if (onProgress) onProgress(p - cfg.fromPage + 1, cfg.toPage - cfg.fromPage + 1);
      const r = await fetchRates({ itemId: data.itemId, pageNo: p, pageSize: 20 });
      const got = (r.list || []).length;
      got && (r.list || []).forEach((it) => out.push(it));
      if (!got) break;
      if (r.stat && r.stat.hasNext === false) break;
    }
    return out;
  }

  /* ---------- 预览 ---------- */
  async function doPreview() {
    const btn = el('[data-act="preview"]');
    btn.textContent = '加载中…';
    try {
      const list = await fetchAll();
      const withPic = list.filter((x) => x.pics.length).length;
      const withVid = list.filter((x) => x.video).length;
      const pics = list.reduce((n, x) => n + (cfg.withPic ? x.pics.length : 0), 0);
      const vids = list.reduce((n, x) => n + (cfg.withVideo && x.video ? 1 : 0), 0);
      showPreviewTable(list, { withPic, withVid, pics, vids });
    } catch (e) {
      toast(`预览失败：${e.message || e}`, 'error');
    } finally {
      btn.textContent = '预览数据';
    }
  }

  function showPreviewTable(list, st) {
    const old = document.getElementById('dts_bsu_prev');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'dts_bsu_prev';
    const rows = list.filter((x) => x.pics.length || x.video).slice(0, 200);
    box.innerHTML = `
      <div class="bsu-prev">
        <header class="bsu-prev-hd">
          <span>数据预览 · 共 <b>${list.length}</b> 条评价，含图 <b>${st.withPic}</b> 条，含视频 <b>${st.withVid}</b> 条；本次将下载 图片 <b>${st.pics}</b> 张、视频 <b>${st.vids}</b> 个</span>
          <span class="bsu-prev-close" data-act="pclose">✕</span>
        </header>
        <div class="bsu-prev-bd">
          ${rows
            .map(
              (it) => `
            <div class="bsu-prev-item">
              <div class="bp-meta"><b>${esc(it.nick || '匿名')}</b> · ${esc(it.time || '')}${it.sku ? ` · ${esc(it.sku)}` : ''}</div>
              <div class="bp-txt">${esc(it.content || '')}</div>
              <div class="bp-pics">${it.pics.slice(0, 6).map((u) => `<img src="${esc(resizePic(u, cfg.size))}" referrerpolicy="no-referrer-when-downgrade" />`).join('')}${it.video ? '<span class="bp-vtag">视频</span>' : ''}</div>
            </div>`
            )
            .join('')}
        </div>
      </div>`;
    document.documentElement.appendChild(box);
    box.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-act="pclose"]')) box.remove();
    });
  }

  /* ---------- 正式下载 ---------- */
  async function doStart(btn) {
    btn.textContent = '准备中…';
    try {
      const list = await fetchAll((i, n) => { btn.textContent = `拉取评价 ${i}/${n}`; });

      /* 1. 组装文件 */
      const files = [];
      let seq = 0;
      list.forEach((it) => {
        const hasMedia = (cfg.withPic && it.pics.length) || (cfg.withVideo && it.video);
        if (!hasMedia) return;
        seq += 1;
        const idx = pad(seq, 3);
        const groupDir = cfg.group === 'sku' ? skuFolder(it) : cfg.group === 'date' ? dateFolder(it) : '';
        const buyerDir = cfg.byBuyer ? String(it.nick || '匿名').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 20) : '';
        const dir = [groupDir, buyerDir].filter(Boolean).join('/');

        if (cfg.withPic) {
          it.pics.forEach((u, pi) => {
            const nm = `买家秀_${idx}_${pad(pi + 1)}.jpg`;
            files.push({ name: nm, path: dir ? `${dir}/${nm}` : nm, url: resizePic(u, cfg.size) });
          });
        }
        if (cfg.withVideo && it.video) {
          const nm = `买家秀视频_${idx}.mp4`;
          files.push({ name: nm, path: dir ? `${dir}/${nm}` : nm, url: it.video });
        }
      });

      if (!files.length && !cfg.withText && !cfg.withData) {
        toast('没有可下载的内容', 'warning');
        btn.textContent = '一键下载';
        return;
      }

      /* 2. 数据文件（评价文字 / Excel） */
      const baseName = /-买家秀$/.test(zipBase) ? zipBase : `${zipBase}-买家秀`;
      if (cfg.withText || cfg.withData) {
        const header = ['序号', '昵称', '评价时间', '规格', '类型', '评价内容', '图片数', '视频', '商家回复'];
        const lines = [header.map(csvCell).join(',')];
        list.forEach((it, i) => {
          lines.push(
            [
              i + 1,
              it.nick || '',
              it.time || '',
              it.sku || '',
              { good: '好评', mid: '中评', bad: '差评' }[it.type] || '',
              it.content || '',
              it.pics.length,
              it.video ? '有' : '',
              it.reply || ''
            ].map(csvCell).join(',')
          );
        });
        await downloadText(lines.join('\r\n'), `${baseName}-评价数据.csv`, 'text/csv;charset=utf-8');
      }

      if (!files.length) {
        toast(`已导出 ${list.length} 条评价数据`, 'success');
        btn.textContent = '一键下载';
        return;
      }

      /* 3. 下载 */
      close();
      const { openTaskModal } = await import('./modal.js');
      const modal = openTaskModal({ title: `买家秀 · ${files.length} 个文件`, files });
      let done = 0;
      const onFile = (i, patch) => {
        modal.updateFile(i, patch);
        if (patch.state === 'done' || patch.state === 'failed') {
          done += 1;
          modal.stage('download', { done, total: files.length });
        }
      };

      if (cfg.format === 'zip' && files.length <= 60) {
        const r = await downloadFiles(files, {
          zip: true,
          zipName: baseName,
          onFile,
          onStage: (s, info) => modal.stage(s, info)
        });
        if (r && r.success === false) toast(r.error || '打包失败', 'error');
      } else {
        if (cfg.format === 'zip') toast('文件较多，已改为逐张下载到文件夹', 'warning');
        await downloadEach(files, { folder: baseName, concurrency: 3, onFile });
        modal.stage('done', { ok: done, fail: 0 });
      }
    } catch (e) {
      toast(`下载失败：${e.message || e}`, 'error');
      btn.textContent = '一键下载';
    }
  }

  return { close };
}
