/**
 * core/xlsx.js —— 极简 XLSX 生成器（无依赖）
 *
 * xlsx 本质是一个 zip，里面装几个 XML。图片已压缩，用 STORE 模式打包即可。
 * 复用 core/zip.js 的 createZip，不引入 SheetJS，避免 CSP 与体积问题。
 *
 * 支持：表头 + 字符串/数字单元格 + UTF-8 中文 + 自动列宽（近似）。
 * 不支持公式、样式、多工作表——导出商品列表够用。
 */
import { createZip, blobToBytes } from './zip.js';
import { callBackground } from './util.js';

const enc = new TextEncoder();

/** XML 转义 */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 列号 → 字母（0 → A） */
function colName(n) {
  let s = '';
  n += 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** 判断能否作为数字写入 */
function isNum(v) {
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v !== 'string') return false;
  return /^-?\d+(?:\.\d+)?$/.test(v.trim());
}

/**
 * 生成 xlsx 并下载
 * @param {string[]} headers 表头
 * @param {Array<Array<string|number>>} rows 数据行
 * @param {string} filename 文件名（含 .xlsx）
 */
export async function downloadXlsx(headers, rows, filename) {
  const all = [headers, ...rows];
  const colCount = Math.max(1, ...all.map((r) => r.length));

  /* 近似列宽：按字符数估算，中文按 2 个字符算，限制在 10~48 */
  const widths = [];
  for (let c = 0; c < colCount; c++) {
    let max = 8;
    for (const row of all) {
      const v = String(row[c] == null ? '' : row[c]);
      const w = [...v].reduce((n, ch) => n + (/[\u2e80-\uffff]/.test(ch) ? 2 : 1), 0);
      if (w > max) max = w;
    }
    widths.push(Math.min(48, max + 2));
  }

  const sheetRows = all.map((row, ri) => {
    const cells = [];
    for (let c = 0; c < colCount; c++) {
      const v = row[c];
      const ref = colName(c) + (ri + 1);
      if (isNum(v)) {
        cells.push(`<c r="${ref}"><v>${v}</v></c>`);
      } else {
        /* inlineStr：不需要 sharedStrings.xml，中文直接写 */
        cells.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
      }
    }
    return `<row r="${ri + 1}">${cells.join('')}</row>`;
  }).join('');

  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${sheetRows}</sheetData></worksheet>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const entries = [
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'xl/workbook.xml', data: enc.encode(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(workbookRels) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheet) }
  ];

  const zipBlob = await createZip(entries);
  const bytes = await blobToBytes(zipBlob);
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  const base64 = btoa(bin);
  return callBackground('DownloadFile', {
    base64,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename
  });
}
