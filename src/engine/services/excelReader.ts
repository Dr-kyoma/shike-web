import { cleanText, rowHasContent } from "../domain";

export type SheetMatrixMap = Record<string, string[][]>;

export interface SpreadsheetFileLike {
  readonly name: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

function cellToStr(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    return Number.isInteger(value) ? String(Math.trunc(value)) : String(value);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return cleanText(value);
}

function decodeCsvBytes(bytes: Uint8Array): string {
  // Strip UTF-8 BOM if present
  const hasUtf8Bom =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const view = hasUtf8Bom ? bytes.subarray(3) : bytes;

  for (const encoding of ["utf-8", "gb18030", "gbk"] as const) {
    try {
      const decoder = new TextDecoder(encoding, { fatal: true });
      return decoder.decode(view);
    } catch {
      // Try next encoding
    }
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(view);
}

/** RFC 4180 compliant CSV parser supporting quotes, escaped quotes, and multiline cells. */
export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  while (i < len) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
    } else if (ch === ",") {
      row.push(cellToStr(field));
      field = "";
      i += 1;
    } else if (ch === "\r") {
      row.push(cellToStr(field));
      field = "";
      rows.push(row);
      row = [];
      i += i + 1 < len && text[i + 1] === "\n" ? 2 : 1;
    } else if (ch === "\n") {
      row.push(cellToStr(field));
      field = "";
      rows.push(row);
      row = [];
      i += 1;
    } else {
      field += ch;
      i += 1;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(cellToStr(field));
    rows.push(row);
  }
  return rows;
}

function hasMagic(bytes: Uint8Array, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

function looksLikeMarkupTable(bytes: Uint8Array): boolean {
  let start = 0;
  if (hasMagic(bytes, [0xef, 0xbb, 0xbf])) start = 3;
  while (start < bytes.length && start < 64) {
    const b = bytes[start];
    if (b === 0x20 || b === 0x09 || b === 0x0d || b === 0x0a) {
      start += 1;
    } else {
      break;
    }
  }
  return start < bytes.length && bytes[start] === 0x3c; // '<' (HTML / SpreadsheetML XML)
}

function assertValidExcelContainer(bytes: Uint8Array, suffix: string): void {
  if (bytes.length < 4) {
    throw new Error(`无效或损坏的 ${suffix} 文件（文件内容为空或过短）`);
  }
  const isZip =
    hasMagic(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    hasMagic(bytes, [0x50, 0x4b, 0x05, 0x06]);
  const isOle2 = hasMagic(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const isBiff =
    bytes[0] === 0x09 &&
    (bytes[1] === 0x00 || bytes[1] === 0x02 || bytes[1] === 0x04 || bytes[1] === 0x08);

  if (suffix === ".xlsx") {
    if (!isZip && !isOle2) {
      throw new Error("无效或损坏的 .xlsx 工作簿文件格式");
    }
    return;
  }
  if (suffix === ".xls") {
    if (!isOle2 && !isZip && !isBiff && !looksLikeMarkupTable(bytes)) {
      throw new Error("无效或损坏的 .xls 工作簿文件格式");
    }
  }
}

async function readWorkbookBuffer(
  bytes: Uint8Array,
  suffix: string,
): Promise<SheetMatrixMap> {
  assertValidExcelContainer(bytes, suffix);
  // CRITICAL: Dynamic import keeps SheetJS (xlsx) completely out of the initial entry bundle!
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(bytes, { type: "array", raw: true });
  const sheets: SheetMatrixMap = {};

  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) {
      sheets[sheetName] = [];
      continue;
    }
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
      header: 1,
      raw: true,
      defval: "",
      blankrows: true,
    });
    sheets[sheetName] = rawRows.map((rawRow) =>
      Array.isArray(rawRow) ? rawRow.map((cell) => cellToStr(cell)) : [],
    );
  }
  return sheets;
}

export function getFileExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot >= 0 ? filename.slice(dot).toLowerCase() : "";
}

export async function readSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array,
  filename: string,
): Promise<SheetMatrixMap> {
  const suffix = getFileExtension(filename);
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  if (suffix === ".csv") {
    const text = decodeCsvBytes(bytes);
    return { CSV: parseCsvText(text) };
  }
  if (suffix === ".xlsx" || suffix === ".xls") {
    return readWorkbookBuffer(bytes, suffix);
  }
  throw new Error(`不支持的文件格式：${suffix || "未知"}（仅支持 .xlsx、.xls、.csv）`);
}

export async function readSpreadsheetFile(
  file: SpreadsheetFileLike,
): Promise<SheetMatrixMap> {
  const buffer = await file.arrayBuffer();
  return readSpreadsheetBuffer(buffer, file.name);
}

export function nonEmptySheets(
  sheets: SheetMatrixMap,
): [SheetMatrixMap, string[]] {
  const valid: SheetMatrixMap = {};
  const empty: string[] = [];
  for (const [name, rows] of Object.entries(sheets)) {
    if (rows.length > 0 && rows.some((r) => rowHasContent(r))) {
      valid[name] = rows;
    } else {
      empty.push(name);
    }
  }
  return [valid, empty];
}
