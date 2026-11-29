/* 生成扩展图标：紫蓝渐变圆角方块 + 白色「店」字的简化几何图形 */
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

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
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function makePng(size) {
  const W = size, H = size;
  const raw = Buffer.alloc((W * 4 + 1) * H);
  const radius = W * 0.22;
  for (let y = 0; y < H; y++) {
    raw[y * (W * 4 + 1)] = 0; // filter none
    for (let x = 0; x < W; x++) {
      const off = y * (W * 4 + 1) + 1 + x * 4;
      // 圆角遮罩
      const dx = Math.max(radius - x, x - (W - 1 - radius), 0);
      const dy = Math.max(radius - y, y - (H - 1 - radius), 0);
      const inside = Math.hypot(dx, dy) <= radius;

      // 渐变 #7c5cff -> #38bdf8 (45deg)
      const t = Math.min(1, Math.max(0, (x / W) * 0.65 + (y / H) * 0.35));
      let r = Math.round(124 + (56 - 124) * t);
      let g = Math.round(92 + (189 - 92) * t);
      let b = Math.round(255 + (248 - 255) * t);

      // 中央白色「店」的笔形：广字头（横 + 撇）+ 竖 + 口框
      const cx = x / W, cy = y / H;
      const inRect = (x1, x2, y1, y2) => cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
      let white = false;
      if (inRect(0.14, 0.86, 0.19, 0.27)) white = true;           // 广字头横
      if (inRect(0.20, 0.30, 0.24, 0.90)) white = true;           // 撇（近似竖）
      if (inRect(0.36, 0.45, 0.34, 0.90)) white = true;           // 中竖
      if (inRect(0.52, 0.88, 0.45, 0.53)) white = true;           // 口上横
      if (inRect(0.52, 0.88, 0.82, 0.90)) white = true;           // 口下横
      if (inRect(0.52, 0.60, 0.45, 0.90)) white = true;           // 口左竖
      if (inRect(0.80, 0.88, 0.45, 0.90)) white = true;           // 口右竖

      if (white) { r = 255; g = 255; b = 255; }

      raw[off] = r; raw[off + 1] = g; raw[off + 2] = b;
      raw[off + 3] = inside ? 255 : 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const dir = path.join(__dirname, '..', 'icons');
fs.mkdirSync(dir, { recursive: true });
for (const s of [16, 32, 48, 128]) {
  const p = path.join(dir, `icon${s}.png`);
  fs.writeFileSync(p, makePng(s));
  console.log('wrote', p, fs.statSync(p).size, 'bytes');
}
