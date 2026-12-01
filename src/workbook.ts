import type { Sheet } from './importing';

const MAX_ROWS = 10001, MAX_COLS = 100, MAX_XML = 20_000_000;
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], value = '', quoted = false, closed = false;
  const cell = () => { row.push(value); value = ''; closed = false; if (row.length > MAX_COLS) throw new Error('Maximum 100 columns supported.'); };
  const line = () => { cell(); rows.push(row); row = []; if (rows.length > MAX_ROWS) throw new Error('Maximum 10,000 data rows supported.'); };
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; } else value += c;
    } else if (c === ',') cell();
    else if (c === '\r' || c === '\n') { if (c === '\r' && text[i + 1] === '\n') i++; line(); }
    else if (c === '"' && !value && !closed) quoted = true;
    else if (closed || c === '"') throw new Error('Malformed CSV quoting. Export the spreadsheet as CSV and try again.');
    else value += c;
  }
  if (quoted) throw new Error('CSV contains an unclosed quoted field.');
  if (value || row.length || closed) line();
  if (!rows.length) throw new Error('The file is empty.');
  return rows;
}

// Minimal read-only OOXML reader: no formulas, macros, links, or embedded content are executed.
// Uses the browser's ZIP deflate decompressor; unsupported workbooks can be exported as CSV.
async function readXlsx(buffer: ArrayBuffer): Promise<Sheet[]> {
  const data = new Uint8Array(buffer), view = new DataView(buffer), decoder = new TextDecoder();
  const u16 = (at: number) => view.getUint16(at, true), u32 = (at: number) => view.getUint32(at, true);
  let end = data.length - 22;
  while (end >= Math.max(0, data.length - 65557) && u32(end) !== 0x06054b50) end--;
  if (end < 0 || end < data.length - 65557) throw new Error('Invalid XLSX archive. Export as a new .xlsx or CSV.');
  if (u16(end + 4) || u16(end + 6) || u16(end + 10) > 5000) throw new Error('Unsupported XLSX archive.');
  const entries = new Map<string, { method: number; compressed: number; size: number; offset: number }>();
  let pos = u32(end + 16), total = 0;
  for (let i = 0; i < u16(end + 10); i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50 || u16(pos + 8) & 1) throw new Error('Invalid or encrypted XLSX archive.');
    const nameLength = u16(pos + 28), extraLength = u16(pos + 30), commentLength = u16(pos + 32);
    const name = decoder.decode(data.subarray(pos + 46, pos + 46 + nameLength));
    const size = u32(pos + 24); total += size;
    if (size > MAX_XML || total > 40_000_000) throw new Error('Expanded workbook is too large. Export only the needed worksheet as CSV.');
    if (entries.has(name)) throw new Error('Duplicate XLSX archive entry.');
    entries.set(name, { method: u16(pos + 10), compressed: u32(pos + 20), size, offset: u32(pos + 42) });
    pos += 46 + nameLength + extraLength + commentLength;
  }
  async function xml(name: string, optional = false): Promise<Document | undefined> {
    const entry = entries.get(name);
    if (!entry) { if (optional) return; throw new Error(`Workbook is missing ${name}.`); }
    const at = entry.offset;
    if (at + 30 > data.length || u32(at) !== 0x04034b50) throw new Error('Invalid XLSX entry.');
    const start = at + 30 + u16(at + 26) + u16(at + 28);
    if (start + entry.compressed > data.length) throw new Error('Truncated XLSX entry.');
    let unpacked = data.slice(start, start + entry.compressed);
    if (entry.method === 8) {
      const reader = new Blob([unpacked]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks: Uint8Array[] = []; let count = 0;
      try {
        while (true) {
          const chunk = await reader.read(); if (chunk.done) break;
          count += chunk.value.length;
          if (count > entry.size || count > MAX_XML) throw new Error('Expanded worksheet exceeds the workbook limit.');
          chunks.push(chunk.value);
        }
      } finally { await reader.cancel(); }
      unpacked = new Uint8Array(count); let offset = 0;
      for (const chunk of chunks) { unpacked.set(chunk, offset); offset += chunk.length; }
    } else if (entry.method !== 0) throw new Error('Unsupported workbook compression. Export as CSV.');
    if (unpacked.length !== entry.size) throw new Error('XLSX entry size mismatch.');
    const text = decoder.decode(unpacked);
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('Unsupported XML declarations.');
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Invalid workbook XML.');
    return doc;
  }
  const workbook = (await xml('xl/workbook.xml'))!, rels = (await xml('xl/_rels/workbook.xml.rels'))!;
  const shared = await xml('xl/sharedStrings.xml', true), styles = await xml('xl/styles.xml', true);
  const strings = Array.from(shared?.getElementsByTagName('si') ?? []).map(si => Array.from(si.getElementsByTagName('t')).map(t => t.textContent ?? '').join(''));
  const formats = new Map(Array.from(styles?.getElementsByTagName('numFmt') ?? []).map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') ?? '']));
  const cellStyles = Array.from(styles?.getElementsByTagName('cellXfs')[0]?.children ?? []).map(x => formats.get(x.getAttribute('numFmtId')) ?? '');
  const relations = new Map(Array.from(rels.getElementsByTagName('Relationship')).filter(r => r.getAttribute('TargetMode') !== 'External').map(r => [r.getAttribute('Id'), r.getAttribute('Target')!]));
  const sheets: Sheet[] = [];
  for (const sheet of Array.from(workbook.getElementsByTagName('sheet'))) {
    if (sheets.length >= 30) throw new Error('Maximum 30 worksheets supported.');
    const target = relations.get(sheet.getAttribute('r:id'));
    if (!target) throw new Error('Missing internal worksheet relationship.');
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    if (path.includes('..') || !path.startsWith('xl/')) throw new Error('Unsupported worksheet path.');
    const doc = (await xml(path))!, rows: string[][] = [];
    for (const row of Array.from(doc.getElementsByTagName('row'))) {
      const number = Number(row.getAttribute('r'));
      if (!Number.isInteger(number) || number < 1 || number > MAX_ROWS) throw new Error('Worksheet exceeds 10,001 rows.');
      while (rows.length < number) rows.push([]);
      for (const cell of Array.from(row.getElementsByTagName('c'))) {
        const ref = /^([A-Z]+)\d+$/.exec(cell.getAttribute('r') ?? '');
        if (!ref) throw new Error('Invalid worksheet cell reference.');
        const col = Array.from(ref[1]).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
        // Ignore purely formatted cells outside the supported data area.
        if (!cell.getElementsByTagName('v').length && !cell.getElementsByTagName('t').length && !cell.getElementsByTagName('f').length) continue;
        if (col >= MAX_COLS) throw new Error('Worksheet exceeds 100 data columns.');
        const type = cell.getAttribute('t'), raw = cell.getElementsByTagName('v')[0]?.textContent ?? '';
        let value = type === 's' ? strings[Number(raw)] ?? '' : type === 'inlineStr' ? Array.from(cell.getElementsByTagName('t')).map(t => t.textContent ?? '').join('') : raw;
        const format = cellStyles[Number(cell.getAttribute('s') ?? 0)];
        if (/^0+$/.test(format) && /^\d+$/.test(value)) value = value.padStart(format.length, '0');
        if (cell.getElementsByTagName('f').length) value = '#FORMULA! Export values first';
        if (type === 'e') value = '#FORMULA! Spreadsheet error';
        rows[number - 1][col] = value;
      }
    }
    sheets.push({ name: sheet.getAttribute('name') ?? `Sheet ${sheets.length + 1}`, rows: rows.map(r => Array.from({ length: r.length }, (_, i) => r[i] ?? '')) });
  }
  if (!sheets.length) throw new Error('No worksheets found.');
  return sheets;
}
export async function readWorkbook(file: File): Promise<Sheet[]> {
  if (file.size > 5_000_000) throw new Error('Upload a file smaller than 5 MB.');
  if (/\.csv$/i.test(file.name)) return [{ name: 'CSV', rows: parseCsv(await file.text()) }];
  if (/\.xlsx$/i.test(file.name)) return readXlsx(await file.arrayBuffer());
  throw new Error('Choose .xlsx or comma-separated .csv. Export legacy .xls files first.');
}
