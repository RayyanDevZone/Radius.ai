import "server-only";
import { deflateRawSync } from "node:zlib";

// Writes tables to an .xlsx workbook (one sheet per table) or to a .zip of
// .csv files (CSV has no sheets). No dependencies: an .xlsx is a zip of XML
// files, and the zip is written by hand below. The reader side is
// src/lib/import/parse-file.ts.

export type Cell = string | number | null;

/** money = a number shown with 2 decimals (e.g. 460.00). */
export type ColumnType = "text" | "number" | "money";

export type Sheet = {
  /** Sheet / file name. Keep it short and unique: Excel allows 31 characters. */
  name: string;
  /** Column headers, and how to write each column's cells. */
  columns: { header: string; type?: ColumnType; width?: number }[];
  rows: Cell[][];
};

/* ------------------------------- XLSX --------------------------------- */

export function toXlsx(sheets: Sheet[]): Uint8Array {
  const names = uniqueSheetNames(sheets.map((s) => s.name));
  const files: [string, string][] = [
    [
      "[Content_Types].xml",
      xmlDoc(
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
          `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
          sheets
            .map(
              (_, i) =>
                `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
            )
            .join("") +
          `</Types>`,
      ),
    ],
    [
      "_rels/.rels",
      xmlDoc(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
          `</Relationships>`,
      ),
    ],
    [
      "xl/workbook.xml",
      xmlDoc(
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
          names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
          `</sheets></workbook>`,
      ),
    ],
    [
      "xl/_rels/workbook.xml.rels",
      xmlDoc(
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          sheets
            .map(
              (_, i) =>
                `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
            )
            .join("") +
          `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
          `</Relationships>`,
      ),
    ],
    // Style 0 = normal, 1 = bold header with a light fill, 2 = money (#,##0.00).
    [
      "xl/styles.xml",
      xmlDoc(
        `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
          `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
          `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
          `<fill><patternFill patternType="solid"><fgColor rgb="FFE8F0EA"/><bgColor indexed="64"/></patternFill></fill></fills>` +
          `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
          `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
          `<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
          `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
          `<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>` +
          `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
          `</styleSheet>`,
      ),
    ],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, worksheetXml(s)]),
  ];
  return zip(files.map(([path, text]) => ({ path, data: utf8(text) })));
}

function worksheetXml(sheet: Sheet): string {
  const { columns, rows } = sheet;
  const cols = columns
    .map((c, i) => {
      const longest = Math.max(c.header.length, ...rows.slice(0, 200).map((r) => String(r[i] ?? "").length));
      const width = c.width ?? Math.min(60, Math.max(10, longest + 2));
      return `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`;
    })
    .join("");

  const header = `<row r="1">${columns.map((c, i) => `<c r="${ref(i, 1)}" s="1" t="inlineStr"><is><t>${esc(c.header)}</t></is></c>`).join("")}</row>`;
  const body = rows
    .map((row, r) => {
      const n = r + 2;
      const cells = row
        .map((value, i) => {
          if (value === null || value === "") return "";
          const type = columns[i]?.type ?? "text";
          const asNumber = type === "text" ? NaN : Number(value);
          if (Number.isFinite(asNumber)) return `<c r="${ref(i, n)}"${type === "money" ? ` s="2"` : ""}><v>${asNumber}</v></c>`;
          return `<c r="${ref(i, n)}" t="inlineStr"><is><t xml:space="preserve">${esc(String(value))}</t></is></c>`;
        })
        .join("");
      return `<row r="${n}">${cells}</row>`;
    })
    .join("");

  return xmlDoc(
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      // Keep the header row in view while scrolling.
      `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
      `<cols>${cols}</cols><sheetData>${header}${body}</sheetData>` +
      (columns.length ? `<autoFilter ref="A1:${ref(columns.length - 1, rows.length + 1)}"/>` : "") +
      `</worksheet>`,
  );
}

/** Excel sheet names: ≤ 31 chars, none of []:*?/\ , unique ignoring case. */
function uniqueSheetNames(names: string[]): string[] {
  const seen = new Set<string>();
  return names.map((raw) => {
    const base = raw.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Sheet";
    let name = base;
    for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    seen.add(name.toLowerCase());
    return name;
  });
}

/** (0, 1) → "A1". */
function ref(col: number, row: number): string {
  let s = "";
  for (let c = col + 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return `${s}${row}`;
}

const xmlDoc = (body: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`;

/** Escapes XML text and drops control characters XML 1.0 doesn't allow. */
function esc(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ------------------------------- CSV ---------------------------------- */

/** One .csv per sheet, zipped. UTF-8 with a BOM so Excel shows Hindi text correctly. */
export function toCsvZip(sheets: Sheet[]): Uint8Array {
  const names = uniqueSheetNames(sheets.map((s) => s.name));
  return zip(sheets.map((s, i) => ({ path: `${names[i]}.csv`, data: utf8("﻿" + toCsv(s)) })));
}

export function toCsv(sheet: Sheet): string {
  const lines = [sheet.columns.map((c) => csvField(c.header, "text"))];
  for (const row of sheet.rows) lines.push(row.map((v, i) => csvField(v, sheet.columns[i]?.type ?? "text")));
  return lines.map((l) => l.join(",")).join("\r\n") + "\r\n";
}

function csvField(value: Cell, type: ColumnType): string {
  if (value === null) return "";
  let s = String(value);
  // A text cell starting with = + - @ would run as a formula when opened in a
  // spreadsheet app. Prefix it so it stays text.
  if (type === "text" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/* ------------------------------- ZIP ---------------------------------- */

const utf8 = (s: string) => new TextEncoder().encode(s);

/** Minimal zip writer (deflate, no zip64: fine for exports well under 4 GB). */
function zip(entries: { path: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const { time, date } = dosDateTime(new Date());

  for (const { path, data } of entries) {
    const name = utf8(path);
    const compressed = deflateRawSync(data);
    const crc = crc32(data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 8, true); // deflate
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, compressed.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, compressed);

    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(4, 20, true); // version made by
    dir.setUint16(6, 20, true); // version needed
    dir.setUint16(8, 0x0800, true);
    dir.setUint16(10, 8, true);
    dir.setUint16(12, time, true);
    dir.setUint16(14, date, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, compressed.length, true);
    dir.setUint32(24, data.length, true);
    dir.setUint16(28, name.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), name);

    offset += 30 + name.length + compressed.length;
  }

  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const part of all) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

function dosDateTime(d: Date) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

let crcTable: Uint32Array | undefined;
function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
