/**
 * core/zip.js —— 极简 ZIP 打包器（STORE 模式，无依赖）
 * 图片本身已是压缩格式，STORE 打包体积几乎无差，且零 CSP / 零 vendor 依赖。
 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d = new Date()) {
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() / 2) & 0x1f);
  const date = (((d.getFullYear() - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f);
  return { time, date };
}

/** UTF-8 编码文件名 */
function encodeName(name) {
  return new TextEncoder().encode(name);
}

/**
 * 打包
 * @param {Array<{name:string, data:Uint8Array}>} entries
 * @param {(percent:number)=>void} onProgress
 * @returns {Promise<Blob>}
 */
export async function createZip(entries, onProgress = () => {}) {
  const { time, date } = dosDateTime();
  const locals = [];
  const centrals = [];
  let offset = 0;
  const total = entries.length || 1;

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const nameBytes = encodeName(e.name);
    const data = e.data;
    const crc = crc32(data);

    /* Local file header */
    const lh = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true);   // signature
    dv.setUint16(4, 10, true);           // version needed
    dv.setUint16(6, 0x0800, true);       // flag: UTF-8
    dv.setUint16(8, 0, true);            // method: store
    dv.setUint16(10, time, true);
    dv.setUint16(12, date, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, data.length, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);
    locals.push(lh, data);

    /* Central directory record */
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);           // version made by
    cv.setUint16(6, 10, true);           // version needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centrals.push(ch);

    offset += lh.length + data.length;
    onProgress(((i + 1) / total) * 100);
    /* 让出主线程，保持 UI 流畅 */
    if (i % 5 === 4) await new Promise((r) => setTimeout(r, 0));
  }

  const centralSize = centrals.reduce((s, c) => s + c.length, 0);

  /* End of central directory */
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...locals, ...centrals, eocd], { type: 'application/zip' });
}

/** Blob → Uint8Array */
export async function blobToBytes(blob) {
  return new Uint8Array(await blob.arrayBuffer());
}
