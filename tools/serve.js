/**
 * tools/serve.js —— 本地联调服务：模拟详情页 + 动态图片
 * 用法: node tools/serve.js [port]
 * 打开: http://localhost:8899/fixture.html?dts_test=jd|taobao|ali1688
 */
const http = require('http');
const zlib = require('zlib');
const path = require('path');
const fs = require('fs');

const PORT = Number(process.argv[2] || 8899);
const ROOT = path.join(__dirname, '..');

/* ---------- 动态 PNG ---------- */
function crc32(buf) {
  let c, table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function makePng(w, h, seed) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  const hue = (seed * 47) % 360;
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const off = y * (w * 4 + 1) + 1 + x * 4;
      const t = (x / w + y / h) / 2;
      raw[off] = Math.round(120 + 100 * Math.sin((hue + t * 90) * Math.PI / 180));
      raw[off + 1] = Math.round(120 + 100 * Math.sin((hue + 120 + t * 90) * Math.PI / 180));
      raw[off + 2] = Math.round(120 + 100 * Math.sin((hue + 240 + t * 90) * Math.PI / 180));
      raw[off + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/* ---------- 模拟详情页（同时包含京东/淘宝/1688 的 DOM 特征） ---------- */
function fixtureHtml() {
  const img = (seed) => `http://localhost:${PORT}/img/${seed}.png`;
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>测试商品详情页 - 店透视联调</title>
<style>
  body{font-family:"Microsoft YaHei",sans-serif;margin:0;background:#f5f6f8;color:#333}
  .wrap{max-width:1200px;margin:0 auto;padding:20px 380px 20px 20px}
  .card{background:#fff;border-radius:8px;padding:16px;margin-bottom:12px}
  #spec-list ul{display:flex;gap:8px;list-style:none;padding:0;margin:8px 0}
  #spec-list img,[class*="thumbnailItem--"] img{width:64px;height:64px;object-fit:cover;border:1px solid #eee;border-radius:4px}
  [class*="thumbnailItem--"]{display:inline-block;margin-right:6px}
  .sku-name{font-size:18px;margin:8px 0}
  .mainTitle--abc{font-size:18px;font-weight:600}
  #jd-price{color:#e1251b;font-size:22px;font-weight:700}
  #description img,#J-detail-content img{width:220px;margin:6px;border-radius:4px}
  .row{display:flex;gap:12px;flex-wrap:wrap;margin:6px 0}
  .kv{color:#999}
</style></head>
<body>
<div class="wrap">
  <div class="card">
    <div class="mainTitle--xyz">【测试】2026新款加厚保暖卫衣 男女同款</div>
    <h1 class="sku-name">【测试】2026新款加厚保暖卫衣 男女同款（京东字段）</h1>
    <div class="kv">商品ID（URL 决定）</div>
    <div id="jd-price">199.00</div>
    <div class="tm-price">¥199.00</div>
    <div class="shopName">测试旗舰店</div>
    <div class="company-name">测试旗舰店（1688字段）</div>
    <div id="J_SellCounter">已售 1234</div>
  </div>

  <div class="card">
    <h3>主图（京东 #spec-list）</h3>
    <div id="spec-list"><ul>
      ${[1, 2, 3, 4].map((i) => `<li><img src="${img('jd' + i)}"></li>`).join('')}
    </ul></div>

    <h3>主图（淘宝 thumbnailItem--）</h3>
    ${[5, 6, 7].map((i) => `<div class="thumbnailItem--q"><img src="${img('tb' + i)}"></div>`).join('')}

    <h3>SKU 图</h3>
    <div id="choose-attrs">
      ${[8, 9].map((i) => `<div class="item" title="规格${i}"><img src="${img('sku' + i)}" title="规格${i}" alt="规格${i}"></div>`).join('')}
    </div>
  </div>

  <div class="card">
    <h3>详情图（京东 #J-detail-content）</h3>
    <div id="J-detail-content">
      ${[10, 11].map((i) => `<img data-lazyload-org-src="${img('desc' + i)}">`).join('')}
    </div>
    <h3>详情图（淘宝 #description）</h3>
    <div id="description">
      ${[12, 13, 14].map((i) => `<img src="${img('desc' + i)}">`).join('')}
    </div>
  </div>

  <div class="card">
    <h3>主图视频</h3>
    <video src="http://localhost:${PORT}/img/video.mp4" controls width="320"></video>
  </div>
</div>
</body></html>`;
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  const send = (code, type, body) => {
    res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    res.end(body);
  };

  if (u.pathname === '/fixture.html' || u.pathname === '/') {
    return send(200, 'text/html; charset=utf-8', fixtureHtml());
  }
  const m = u.pathname.match(/^\/img\/(\w+)\.(png|jpg|mp4)$/);
  if (m) {
    const seed = m[1].split('').reduce((s, c) => s + c.charCodeAt(0), 0);
    if (m[2] === 'mp4') {
      return send(200, 'video/mp4', Buffer.alloc(1024));
    }
    return send(200, 'image/png', makePng(600, 600, seed));
  }
  if (u.pathname === '/desc/detail.html') {
    return send(200, 'text/html; charset=utf-8',
      `<html><body><div>${[21, 22, 23].map((i) => `<img src="http://localhost:${PORT}/img/remote${i}.png">`).join('')}</div></body></html>`);
  }
  /* 静态文件 */
  const file = path.join(ROOT, u.pathname.replace(/^\/+/, ''));
  if (fs.existsSync(file) && fs.statSync(file).isFile()) {
    const ext = path.extname(file).toLowerCase();
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };
    return send(200, types[ext] || 'application/octet-stream', fs.readFileSync(file));
  }
  send(404, 'text/plain; charset=utf-8', 'not found');
});

server.listen(PORT, () => {
  console.log(`fixture server on http://localhost:${PORT}/fixture.html`);
  console.log(`  jd:  http://localhost:${PORT}/fixture.html?dts_test=jd`);
  console.log(`  tb:  http://localhost:${PORT}/fixture.html?id=123456789&dts_test=taobao`);
  console.log(`  1688:http://localhost:${PORT}/fixture.html?dts_test=ali1688`);
});
