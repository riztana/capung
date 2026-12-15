// Pembaca & penulis XLSX minimal (tanpa dependensi berat). Hanya membuka sheet yang diminta.
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';

export type Cell = string | number | boolean | null;
export type SheetRows = Map<number, Map<string, Cell>>; // row -> col letter -> value

const decode = (s: string) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const textOf = (xml: string) => { let t = ''; for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) t += m[1]; return decode(t); };

/** Nama-nama sheet dalam urutan workbook. */
export function sheetNames(data: Uint8Array): string[] {
  const meta = unzipSync(data, { filter: (f) => f.name === 'xl/workbook.xml' });
  return [...strFromU8(meta['xl/workbook.xml']).matchAll(/<sheet\b[^>]*>/g)].map((m) => decode(/name="([^"]*)"/.exec(m[0])?.[1] ?? ''));
}

/** Baca sheet-sheet tertentu (berdasar nama) dari file xlsx. */
export function readSheets(data: Uint8Array, wanted: string[]): Record<string, SheetRows> {
  const want = new Set(wanted.map((w) => w.toLowerCase()));
  const meta = unzipSync(data, { filter: (f) => ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml'].includes(f.name) });
  const wb = strFromU8(meta['xl/workbook.xml']);
  const rels = strFromU8(meta['xl/_rels/workbook.xml.rels']);
  const relTarget = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /Id="([^"]+)"/.exec(m[0])?.[1], target = /Target="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) relTarget.set(id, target.replace(/^\/?xl\//, ''));
  }
  const files = new Map<string, string>(); // path -> sheet name
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = decode(/name="([^"]*)"/.exec(m[0])?.[1] ?? '');
    const rid = /r:id="([^"]+)"/.exec(m[0])?.[1] ?? '';
    if (want.has(name.toLowerCase()) && relTarget.has(rid)) files.set(`xl/${relTarget.get(rid)}`, name);
  }
  const shared: string[] = [];
  if (meta['xl/sharedStrings.xml']) for (const m of strFromU8(meta['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));
  const sheets = unzipSync(data, { filter: (f) => files.has(f.name) });
  const out: Record<string, SheetRows> = {};
  for (const [path, name] of files) {
    if (!sheets[path]) continue;
    const xml = strFromU8(sheets[path]);
    const rows: SheetRows = new Map();
    for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      if (!r[2]) continue;
      const rn = Number(/\br="(\d+)"/.exec(r[1])?.[1]);
      const cells = new Map<string, Cell>();
      for (const c of r[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1];
        if (!col) continue;
        const t = /\bt="([^"]+)"/.exec(c[1])?.[1];
        const body = c[2] ?? '';
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
        let val: Cell = null;
        if (t === 's' && v !== undefined) val = shared[Number(v)] ?? '';
        else if (t === 'inlineStr') val = textOf(body);
        else if (t === 'str') val = v !== undefined ? decode(v) : null;
        else if (t === 'b') val = v === '1';
        else if (t === 'e') val = null;
        else if (v !== undefined) val = Number(v);
        if (val !== null && val !== '') cells.set(col, val);
      }
      if (cells.size) rows.set(rn, cells);
    }
    out[name] = rows;
  }
  return out;
}

/** CSV sederhana → baris (dukung tanda kutip). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ''));
}

/* ---------------- Writer ---------------- */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i: number) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

export interface WriteSheet {
  name: string; header: string[]; rows: Cell[][]; dateCols?: number[]; widths?: number[];
  /** Tulis '' sebagai sel teks kosong (seperti export Money Manager), bukan melewatinya. */
  keepEmptyStrings?: boolean;
}

/** Tulis workbook xlsx. Gaya mengikuti export Money Manager: header berlatar abu + border + rata tengah, tanggal dd/MM/yyyy HH:mm:ss. */
export function writeXlsx(sheets: WriteSheet[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  files['_rels/.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  files['xl/workbook.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  files['xl/_rels/workbook.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  files['xl/styles.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/MM/yyyy HH:mm:ss"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs></styleSheet>`);
  sheets.forEach((sh, si) => {
    const parts: string[] = [];
    const rowXml = (cells: Cell[], r: number, header = false) => {
      const cs: string[] = [];
      cells.forEach((v, ci) => {
        if (v === null || v === undefined || (v === '' && !(sh.keepEmptyStrings && !header))) return;
        const ref = `${colName(ci)}${r}`;
        if (typeof v === 'number') cs.push(`<c r="${ref}"${!header && sh.dateCols?.includes(ci) ? ' s="1"' : ''}><v>${v}</v></c>`);
        else if (typeof v === 'boolean') cs.push(`<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`);
        else if (v === '') cs.push(`<c r="${ref}" t="inlineStr"><is><t></t></is></c>`);
        else cs.push(`<c r="${ref}" t="inlineStr"${header ? ' s="2"' : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
      });
      return `<row r="${r}">${cs.join('')}</row>`;
    };
    parts.push(rowXml(sh.header, 1, true));
    sh.rows.forEach((row, i) => parts.push(rowXml(row, i + 2)));
    const cols = sh.widths ? `<cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    files[`xl/worksheets/sheet${si + 1}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${parts.join('')}</sheetData></worksheet>`);
  });
  return zipSync(files, { level: 6 });
}

export const csvEscape = (v: Cell) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
