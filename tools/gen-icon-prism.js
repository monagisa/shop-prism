// ShopPrism 图标生成器：棱镜 + 分光光束，SDF 抗锯齿 + 4x 超采样
// 输出 icons/icon16|32|48|128.png
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const S = 1024; // 超采样画布
const OUT_DIR = path.join(process.cwd(), 'icons');

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const len2 = vx * vx + vy * vy || 1;
  let t = (wx * vx + wy * vy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + vx * t), dy = py - (ay + vy * t);
  return Math.hypot(dx, dy);
}

function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}

// 三角形 3 条边的最小距离（线段距离）
function sdTriangleEdges(px, py, v) {
  return Math.min(
    segDist(px, py, v[0][0], v[0][1], v[1][0], v[1][1]),
    segDist(px, py, v[1][0], v[1][1], v[2][0], v[2][1]),
    segDist(px, py, v[2][0], v[2][1], v[0][0], v[0][1])
  );
}

function insideTriangle(px, py, v) {
  const sign = (x1, y1, x2, y2, x3, y3) => (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3);
  const d1 = sign(px, py, v[0][0], v[0][1], v[1][0], v[1][1]);
  const d2 = sign(px, py, v[1][0], v[1][1], v[2][0], v[2][1]);
  const d3 = sign(px, py, v[2][0], v[2][1], v[0][0], v[0][1]);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

function render(size, bold) {
  const k = S / 512; // 512 设计坐标 → 超采样
  const V = [
    [256 * k, 118 * k],
    [112 * k, 368 * k],
    [400 * k, 368 * k],
  ];
  const stroke = (bold ? 40 : 30) * k; // 三角描边总宽
  const beamW = (bold ? 22 : 13) * k;
  // 出射点贴右斜边：右斜边 x(y) = 256 + 144*(y-118)/250
  const rx = (y) => (256 + (144 * (y - 118)) / 250) * k;
  const rays = bold
    ? [[[rx(300), 300 * k], [482 * k, 300 * k], [255, 255, 255]]]
    : [
        [[rx(250), 250 * k], [482 * k, 190 * k], [255, 209, 102]],
        [[rx(300), 300 * k], [482 * k, 300 * k], [134, 239, 172]],
        [[rx(350), 350 * k], [482 * k, 410 * k], [252, 165, 165]],
      ];
  const inBeam = [[24 * k, 300 * k], [150 * k, 300 * k]];

  const buf = new Float32Array(S * S * 4); // premultiplied-ish straight alpha over bg
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      // 背景：圆角方块 + 对角渐变
      const d = sdRoundRect(x + 0.5, y + 0.5, S / 2, S / 2, S / 2, S / 2, 118 * k);
      const bgA = clamp01(0.5 - d); // 1px AA
      if (bgA <= 0) { buf[i + 3] = 0; continue; }
      const t = clamp01(((x / S) * 0.55 + (y / S) * 0.45 - 0.06) / 0.9);
      let r = lerp(6, 64, t), g = lerp(58, 191, t), b = lerp(222, 250, t);
      // 左上高光
      const hl = clamp01(1 - Math.hypot(x - S * 0.22, y - S * 0.16) / (S * 0.55)) * 0.16;
      r = lerp(r, 255, hl); g = lerp(g, 255, hl); b = lerp(b, 255, hl);

      // 光束
      const bw = beamW / 2;
      const dIn = segDist(x, y, inBeam[0][0], inBeam[0][1], inBeam[1][0], inBeam[1][1]);
      const aIn = clamp01(bw - dIn + 0.5);
      if (aIn > 0) { r = lerp(r, 255, aIn * 0.96); g = lerp(g, 255, aIn * 0.96); b = lerp(b, 255, aIn * 0.96); }
      for (const [p1, p2, c] of rays) {
        const dd = segDist(x, y, p1[0], p1[1], p2[0], p2[1]);
        const aa = clamp01(bw * 0.85 - dd + 0.5) * 0.95;
        if (aa > 0) {
          r = lerp(r, c[0], aa); g = lerp(g, c[1], aa); b = lerp(b, c[2], aa);
        }
      }

      // 棱镜：内部玻璃感 + 白色描边
      const inside = insideTriangle(x + 0.5, y + 0.5, V);
      if (inside) {
        const g2 = 0.16;
        r = lerp(r, 255, g2); g = lerp(g, 255, g2); b = lerp(b, 255, g2);
      }
      const dEdge = sdTriangleEdges(x + 0.5, y + 0.5, V);
      const edgeA = clamp01(stroke / 2 - dEdge + 0.5);
      if (edgeA > 0) { r = lerp(r, 255, edgeA); g = lerp(g, 255, edgeA); b = lerp(b, 255, edgeA); }

      buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = bgA * 255;
    }
  }

  // 盒式降采样
  const dst = new Uint8Array(size * size * 4);
  const f = S / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0, cnt = 0;
      const x0 = Math.floor(x * f), x1 = Math.floor((x + 1) * f);
      const y0 = Math.floor(y * f), y1 = Math.floor((y + 1) * f);
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * S + xx) * 4;
          const al = buf[i + 3] / 255;
          r += buf[i] * al; g += buf[i + 1] * al; b += buf[i + 2] * al; a += al; cnt++;
        }
      }
      const o = (y * size + x) * 4;
      const aAvg = a / cnt;
      dst[o + 3] = Math.round(clamp01(aAvg) * 255);
      if (aAvg > 0.0001) {
        dst[o] = Math.max(0, Math.min(255, Math.round(r / a)));
        dst[o + 1] = Math.max(0, Math.min(255, Math.round(g / a)));
        dst[o + 2] = Math.max(0, Math.min(255, Math.round(b / a)));
      }
    }
  }
  return dst;
}

// ---- PNG 编码 ----
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = c ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(rgba, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy ? null : null;
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const size of [128, 48, 32, 16]) {
  const px = render(size, size <= 32);
  const data = png(Buffer.from(px), size);
  const p = path.join(OUT_DIR, `icon${size}.png`);
  fs.writeFileSync(p, data);
  console.log(`icon${size}.png ${data.length} bytes`);
}
