import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { MaterialStatus } from '../types/workplan';

export interface ParsedMaterialDraft {
  tempId: string;
  stt: string;
  excelRowIndex?: number;
  dispImgId?: string;
  name: string;
  nameCn: string;
  specCode: string;
  quantity: number;
  unit: string;
  supplierLink: string;
  imageUrl: string;
  pendingImageBytes?: Uint8Array;
  pendingImageMimeType?: string;
  pendingImageName?: string;
  pendingImagePreviewUrl?: string;
  projectName: string;
  machineId?: string;
  status: MaterialStatus;
  notes: string;
  selected: boolean;
}

export interface ParsedMaterialExcelResult {
  sheetName: string;
  headerRowNumber: number;
  items: ParsedMaterialDraft[];
  totalQuantity: number;
  mergedCellsExpanded: number;
  extractedImagesCount: number;
  warnings: string[];
}

const CJK_REGEX = /[\u4e00-\u9fa5]/;

const BARE_SUPPLIER_DOMAIN_PREFIX_RE =
  /^(?:www\.)?(?:(?:item|m|h5|world|shop\d+|detail)\.)?(?:taobao\.com|1688\.com|tmall\.com|tb\.cn)(?:[/?#:].*|$)/i;

const EMBEDDED_URL_CANDIDATE_RE =
  /(?:https?:\/\/|\/\/|(?:www\.)?(?:(?:item|m|h5|world|shop\d+|detail)\.)?(?:taobao\.com|1688\.com|tmall\.com|tb\.cn)\/)[^\s"'<>)]*/i;

export function sanitizeSafeHttpUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  let trimmed = String(raw)
    .trim()
    .replace(/&amp;/gi, '&');
  if (!trimmed) return undefined;
  if (/^(?:javascript|data|vbscript|file):/i.test(trimmed)) {
    return undefined;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('//') && trimmed.length > 4) {
    return `https:${trimmed}`;
  }
  if (BARE_SUPPLIER_DOMAIN_PREFIX_RE.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return undefined;
}

export function isGoogleDriveOrImageHostUrl(url: string): boolean {
  return /(?:drive\.google\.com|lh3\.googleusercontent\.com|docs\.google\.com)/i.test(
    url
  );
}

export function normalizeExcelHeader(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitBilingualMaterialName(raw: string): {
  name: string;
  nameCn: string;
} {
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return { name: '', nameCn: '' };
  }

  const viLines: string[] = [];
  const cnLines: string[] = [];

  for (const line of lines) {
    if (CJK_REGEX.test(line)) {
      cnLines.push(line);
    } else {
      viLines.push(line);
    }
  }

  if (viLines.length > 0) {
    return {
      name: viLines.join(' ').trim(),
      nameCn: cnLines.join('\n').trim(),
    };
  }

  // Trường hợp gộp tiếng Việt và tiếng Trung trên cùng một dòng
  const firstLine = lines[0];
  const firstCjkIdx = firstLine.search(CJK_REGEX);
  if (firstCjkIdx > 0) {
    const prefix = firstLine
      .slice(0, firstCjkIdx)
      .replace(/[\s\-–—:/|(（【]+$/, '')
      .trim();
    const cjkTail = firstLine.slice(firstCjkIdx).trim();
    if (prefix.length >= 2 && /[a-zA-ZÀ-ỹ0-9]/.test(prefix)) {
      const restCn = [cjkTail, ...lines.slice(1)].filter(Boolean).join('\n').trim();
      return {
        name: prefix,
        nameCn: restCn,
      };
    }
  }

  // Nếu toàn bộ đều là tiếng Trung
  return {
    name: firstLine,
    nameCn: cnLines.join('\n').trim(),
  };
}

export function normalizeMaterialUnit(rawUnit?: unknown): string {
  const trimmed =
    rawUnit !== null && rawUnit !== undefined ? String(rawUnit).trim() : '';
  if (!trimmed || /^c[aá]i$/i.test(trimmed)) {
    return 'PCS';
  }
  return trimmed;
}

export function parseQuantityAndUnit(
  rawQty: unknown,
  rawUnit?: unknown,
  options?: { allowZero?: boolean }
): { quantity: number; unit: string } {
  const allowZero = Boolean(options?.allowZero);
  const explicitUnit =
    rawUnit !== null && rawUnit !== undefined ? String(rawUnit).trim() : '';
  const hasNonLegacyExplicitUnit =
    explicitUnit.length > 0 && !/^c[aá]i$/i.test(explicitUnit);

  if (
    typeof rawQty === 'number' &&
    Number.isFinite(rawQty) &&
    (allowZero ? rawQty >= 0 : rawQty > 0)
  ) {
    return {
      quantity: Math.round(rawQty * 100) / 100,
      unit: normalizeMaterialUnit(explicitUnit),
    };
  }

  const text = String(rawQty ?? '').trim();
  if (!text) {
    return { quantity: 1, unit: normalizeMaterialUnit(explicitUnit) };
  }

  const match = text.match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (match) {
    const num = Number(match[1].replace(',', '.'));
    const embeddedUnit = match[2].trim();
    const hasNonLegacyEmbeddedUnit =
      embeddedUnit.length > 0 && !/^c[aá]i$/i.test(embeddedUnit);

    let resolvedUnit = 'PCS';
    if (hasNonLegacyExplicitUnit) {
      resolvedUnit = normalizeMaterialUnit(explicitUnit);
    } else if (hasNonLegacyEmbeddedUnit) {
      resolvedUnit = normalizeMaterialUnit(embeddedUnit);
    } else if (explicitUnit) {
      resolvedUnit = normalizeMaterialUnit(explicitUnit);
    } else if (embeddedUnit) {
      resolvedUnit = normalizeMaterialUnit(embeddedUnit);
    }

    const isValidNum =
      Number.isFinite(num) && (allowZero ? num >= 0 : num > 0);
    return {
      quantity: isValidNum ? Math.round(num * 100) / 100 : 1,
      unit: resolvedUnit,
    };
  }

  return {
    quantity: 1,
    unit: normalizeMaterialUnit(explicitUnit),
  };
}

export function formatMaterialQuantityWithUnit(
  quantity: number | string,
  unit?: unknown,
  options?: { allowZero?: boolean }
): string {
  const parsed = parseQuantityAndUnit(quantity, unit, options);
  return `${parsed.quantity} ${parsed.unit}`;
}

export function extractCellHyperlink(
  cell: XLSX.CellObject | undefined
): string | undefined {
  if (!cell) return undefined;

  // a) Siêu liên kết chuẩn của Excel: cell.l?.Target
  const linkObj = cell.l as { Target?: string; target?: string } | undefined;
  const targetUrl = sanitizeSafeHttpUrl(linkObj?.Target || linkObj?.target);
  if (targetUrl) return targetUrl;

  // b) Công thức Hyperlink: =HYPERLINK("https://...", "Link") hoặc _xlfn.HYPERLINK(...)
  if (typeof cell.f === 'string' && cell.f.trim().length > 0) {
    const formulaText = cell.f.trim();
    if (/^(?:=\s*)?(?:_xlfn\.)?HYPERLINK\s*\(/i.test(formulaText)) {
      const formulaMatch = formulaText.match(/HYPERLINK\s*\(\s*["']([^"']+)["']/i);
      const formulaUrl = sanitizeSafeHttpUrl(formulaMatch?.[1]);
      if (formulaUrl) return formulaUrl;
    }
    const formulaUrlMatch = formulaText.match(EMBEDDED_URL_CANDIDATE_RE);
    const fallbackFormulaUrl = sanitizeSafeHttpUrl(formulaUrlMatch?.[0]);
    if (fallbackFormulaUrl) return fallbackFormulaUrl;
  }

  // c) Giá trị văn bản của ô (cell.v, cell.w hoặc HTML cell.h)
  const htmlCell = (cell as XLSX.CellObject & { h?: string }).h;
  const textCandidates = [
    typeof cell.w === 'string' ? cell.w : '',
    cell.v !== undefined && cell.v !== null ? String(cell.v) : '',
    typeof htmlCell === 'string' ? htmlCell : '',
  ];
  for (const candidate of textCandidates) {
    if (!candidate) continue;
    const trimmed = candidate.trim();
    const directSafe = sanitizeSafeHttpUrl(trimmed);
    if (directSafe) return directSafe;

    const urlMatch = trimmed.match(EMBEDDED_URL_CANDIDATE_RE);
    const safeUrl = sanitizeSafeHttpUrl(urlMatch?.[0]);
    if (safeUrl) return safeUrl;
  }

  return undefined;
}

export function getCellText(cell: XLSX.CellObject | undefined): string {
  if (!cell) return '';
  if (cell.v !== undefined && cell.v !== null) {
    return String(cell.v).trim();
  }
  if (typeof cell.w === 'string') {
    return cell.w.trim();
  }
  return '';
}

/**
 * Giải mã toàn bộ vùng ô gộp (worksheet['!merges']) trước khi đọc từng dòng:
 * Sao chép (fill down / fill across) giá trị chữ và siêu liên kết (cell.l.Target / HYPERLINK)
 * từ ô đầu tiên (s.r, s.c) xuống tất cả các ô con nằm trong vùng merge.
 */
export function expandWorksheetMerges(sheet: XLSX.WorkSheet): number {
  const merges = sheet['!merges'];
  if (!Array.isArray(merges) || merges.length === 0) return 0;

  let expandedCount = 0;

  for (const merge of merges) {
    const startAddr = XLSX.utils.encode_cell({ r: merge.s.r, c: merge.s.c });
    const masterCell = sheet[startAddr] as XLSX.CellObject | undefined;
    if (!masterCell) continue;

    const masterHasText = getCellText(masterCell).length > 0;
    const masterUrl = extractCellHyperlink(masterCell);
    const masterHasLink = Boolean(masterUrl);
    if (!masterHasText && !masterHasLink) continue;

    for (let r = merge.s.r; r <= merge.e.r; r++) {
      for (let c = merge.s.c; c <= merge.e.c; c++) {
        if (r === merge.s.r && c === merge.s.c) continue;
        const targetAddr = XLSX.utils.encode_cell({ r, c });
        const existing = sheet[targetAddr] as XLSX.CellObject | undefined;
        const hasExistingText = getCellText(existing).length > 0;
        const hasExistingLink = Boolean(extractCellHyperlink(existing));

        if (!hasExistingText && !hasExistingLink) {
          sheet[targetAddr] = {
            ...masterCell,
            ...(masterCell.l
              ? { l: { ...masterCell.l } }
              : masterUrl
              ? { l: { Target: masterUrl } }
              : {}),
          };
          expandedCount += 1;
        } else if (masterHasLink && !hasExistingLink && existing) {
          existing.l = masterCell.l
            ? { ...masterCell.l }
            : masterUrl
            ? { Target: masterUrl }
            : undefined;
          if (!existing.f && masterCell.f) {
            existing.f = masterCell.f;
          }
          expandedCount += 1;
        }
      }
    }
  }

  return expandedCount;
}

interface DetectedColumns {
  headerRow: number;
  sttCol: number;
  nameCol: number;
  nameCnCol: number;
  specCol: number;
  qtyCol: number;
  unitCol: number;
  supplierCol: number;
  imageCol: number;
  projectCol: number;
  notesCol: number;
}

function detectColumnsInSheet(
  sheet: XLSX.WorkSheet,
  range: XLSX.Range
): DetectedColumns | null {
  const maxScanRow = Math.min(range.e.r, range.s.r + 25);

  for (let r = range.s.r; r <= maxScanRow; r++) {
    let sttCol = -1;
    let nameCol = -1;
    let nameCnCol = -1;
    let specCol = -1;
    let qtyCol = -1;
    let unitCol = -1;
    let supplierCol = -1;
    let imageCol = -1;
    let projectCol = -1;
    let notesCol = -1;
    let score = 0;

    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const text = normalizeExcelHeader(getCellText(sheet[addr]));
      if (!text) continue;

      if (sttCol === -1 && (text === 'stt' || text === 'no' || text === 'tt' || text.startsWith('stt '))) {
        sttCol = c;
        score += 1;
      } else if (
        nameCnCol === -1 &&
        (text.includes('tieng trung') ||
          text.includes('ten trung') ||
          text === 'cn' ||
          text.includes('chinese'))
      ) {
        nameCnCol = c;
        score += 1;
      } else if (
        nameCol === -1 &&
        (text.includes('ten hang') ||
          text.includes('ten vat tu') ||
          text.includes('ten linh kien') ||
          text.includes('hang hoa') ||
          text.includes('品名') ||
          text === 'vat tu' ||
          text === 'ten')
      ) {
        nameCol = c;
        score += 2;
      } else if (
        specCol === -1 &&
        (text.includes('quy cach') ||
          text.includes('thong so') ||
          text.includes('ma hieu') ||
          text.includes('spec') ||
          text.includes('model') ||
          text.includes('kich thuoc') ||
          text.includes('规格'))
      ) {
        specCol = c;
        score += 2;
      } else if (
        qtyCol === -1 &&
        (text.includes('so luong') ||
          text === 'sl' ||
          text === 'qty' ||
          text.includes('quantity') ||
          text.includes('数量'))
      ) {
        qtyCol = c;
        score += 2;
      } else if (
        unitCol === -1 &&
        (text === 'don vi' ||
          text === 'dvt' ||
          text.includes('don vi tinh') ||
          text === 'unit' ||
          text.includes('单位'))
      ) {
        unitCol = c;
        score += 1;
      } else if (
        supplierCol === -1 &&
        (text.includes('nha cc') ||
          text.includes('nha cung cap') ||
          text.includes('ncc') ||
          text.includes('供货商') ||
          text.includes('供应商') ||
          text.includes('链接') ||
          text.includes('网址') ||
          text.includes('link') ||
          text.includes('taobao') ||
          text.includes('1688') ||
          text.includes('mua hang') ||
          text.includes('supplier') ||
          text === 'url')
      ) {
        supplierCol = c;
        score += 2;
      } else if (
        imageCol === -1 &&
        (text.includes('hinh anh') || text === 'anh' || text.includes('image') || text.includes('图片'))
      ) {
        imageCol = c;
        score += 1;
      } else if (
        projectCol === -1 &&
        (text.includes('du an') ||
          text.includes('may su dung') ||
          text.includes('ten may') ||
          text.includes('bp yeu cau') ||
          text === 'may' ||
          text.includes('project'))
      ) {
        projectCol = c;
        score += 1;
      } else if (
        notesCol === -1 &&
        (text.includes('ghi chu') || text.includes('note') || text.includes('mo ta') || text.includes('备注'))
      ) {
        notesCol = c;
        score += 1;
      }
    }

    if (nameCol !== -1 && score >= 4) {
      return {
        headerRow: r,
        sttCol,
        nameCol,
        nameCnCol,
        specCol,
        qtyCol,
        unitCol,
        supplierCol,
        imageCol,
        projectCol,
        notesCol,
      };
    }
  }

  return null;
}

function isLikelyFooterRow(
  name: string,
  specCode: string,
  qtyRaw: string,
  stt: string
): boolean {
  const norm = normalizeExcelHeader(name);
  if (!norm) {
    // Tuyệt đối không bỏ qua dòng con nếu có STT, Quy cách hoặc Số lượng hợp lệ
    return !specCode && !qtyRaw && !stt;
  }
  const footerKeywords = [
    'tong cong',
    'nguoi lap',
    'nguoi de nghi',
    'nguoi duyet',
    'phe duyet',
    'giam doc',
    'truong phong',
    'ky ten',
    'xac nhan',
  ];
  if (
    !specCode &&
    !qtyRaw &&
    footerKeywords.some((kw) => norm.startsWith(kw) || norm === kw)
  ) {
    return true;
  }
  return false;
}

function resolveRowSupplierLink(
  sheet: XLSX.WorkSheet,
  rowIndex: number,
  range: XLSX.Range,
  cols: DetectedColumns
): { url: string; sourceCol: number } {
  const primaryCol = cols.supplierCol !== -1 ? cols.supplierCol : 9;

  // 1. Kiểm tra cột Nhà CC đã nhận diện (a: cell.l?.Target, b: =HYPERLINK, c: URL text)
  if (cols.supplierCol !== -1) {
    const supplierCell = sheet[
      XLSX.utils.encode_cell({ r: rowIndex, c: cols.supplierCol })
    ] as XLSX.CellObject | undefined;
    const directUrl = extractCellHyperlink(supplierCell);
    if (directUrl) {
      return { url: directUrl, sourceCol: cols.supplierCol };
    }
  }

  // 2. Kiểm tra riêng cột J (index 9) nếu tiêu đề không khớp tên hoặc cột Nhà CC bị lệch
  if (
    9 >= range.s.c &&
    9 <= range.e.c &&
    9 !== cols.supplierCol &&
    9 !== cols.imageCol
  ) {
    const colJCell = sheet[
      XLSX.utils.encode_cell({ r: rowIndex, c: 9 })
    ] as XLSX.CellObject | undefined;
    const colJUrl = extractCellHyperlink(colJCell);
    if (colJUrl && (9 !== cols.notesCol || !isGoogleDriveOrImageHostUrl(colJUrl))) {
      return { url: colJUrl, sourceCol: 9 };
    }
  }

  // 3. Nguồn (d): Quét các cột bên cạnh trên cùng hàng đó xem có ô nào chứa cell.l?.Target (hoặc URL) trỏ tới http không
  const candidateCols: number[] = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    if (c === cols.supplierCol || c === 9 || c === cols.imageCol || c === cols.notesCol) {
      continue;
    }
    candidateCols.push(c);
  }
  candidateCols.sort(
    (a, b) => Math.abs(a - primaryCol) - Math.abs(b - primaryCol)
  );

  for (const c of candidateCols) {
    const cell = sheet[
      XLSX.utils.encode_cell({ r: rowIndex, c })
    ] as XLSX.CellObject | undefined;
    const foundUrl = extractCellHyperlink(cell);
    if (foundUrl && !isGoogleDriveOrImageHostUrl(foundUrl)) {
      return { url: foundUrl, sourceCol: c };
    }
  }

  return { url: '', sourceCol: cols.supplierCol };
}

export function parseMaterialsExcelBuffer(
  buffer: ArrayBuffer,
  defaultProjectName = ''
): ParsedMaterialExcelResult {
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellFormula: true,
    cellHTML: true,
  });
  const warnings: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) continue;

    // Bắt buộc giải mã vùng ô gộp (!merges) trước khi quét tiêu đề và từng dòng
    const mergedCellsExpanded = expandWorksheetMerges(sheet);

    const range = XLSX.utils.decode_range(sheet['!ref']);
    const cols = detectColumnsInSheet(sheet, range);
    if (!cols) continue;

    const headerNameNorm = normalizeExcelHeader(
      getCellText(sheet[XLSX.utils.encode_cell({ r: cols.headerRow, c: cols.nameCol })])
    );

    const items: ParsedMaterialDraft[] = [];
    let lastValidName = '';
    let lastValidNameCn = '';
    let lastValidSupplierLink = '';

    for (let r = cols.headerRow + 1; r <= range.e.r; r++) {
      const nameCell =
        cols.nameCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.nameCol })]
          : undefined;
      const nameCnCell =
        cols.nameCnCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.nameCnCol })]
          : undefined;
      const specCell =
        cols.specCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.specCol })]
          : undefined;
      const qtyCell =
        cols.qtyCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.qtyCol })]
          : undefined;
      const unitCell =
        cols.unitCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.unitCol })]
          : undefined;
      const imageCell =
        cols.imageCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.imageCol })]
          : undefined;
      const projectCell =
        cols.projectCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.projectCol })]
          : undefined;
      const notesCell =
        cols.notesCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.notesCol })]
          : undefined;
      const sttCell =
        cols.sttCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: cols.sttCol })]
          : undefined;

      const rawName = getCellText(nameCell);
      const rawNameCn = getCellText(nameCnCell);
      const specCode = getCellText(specCell);
      const qtyRaw = getCellText(qtyCell);
      const unitRaw = getCellText(unitCell);

      // Bỏ qua dòng tiêu đề phụ bị lặp lại do gộp ô 2 dòng header (vd: row 6-7 của mẫu Đề nghị mua hàng)
      if (
        r === cols.headerRow + 1 &&
        rawName &&
        normalizeExcelHeader(rawName) === headerNameNorm
      ) {
        continue;
      }

      const resolvedLink = resolveRowSupplierLink(sheet, r, range, cols);
      const rawSupplierLink = resolvedLink.url;
      const supplierCell =
        resolvedLink.sourceCol !== -1
          ? sheet[XLSX.utils.encode_cell({ r, c: resolvedLink.sourceCol })]
          : undefined;
      const imageUrl = extractCellHyperlink(imageCell) || '';
      const projectName = getCellText(projectCell) || defaultProjectName;
      const rawNotesText = getCellText(notesCell);
      const stt = getCellText(sttCell);

      const dispImgMatch =
        extractDispImgId(imageCell) || extractDispImgId(notesCell);
      const notes =
        rawNotesText && !/^=?DISPIMG\s*\(/i.test(rawNotesText)
          ? rawNotesText
          : '';

      if (
        !rawName &&
        !rawNameCn &&
        !specCode &&
        !qtyRaw &&
        !rawSupplierLink &&
        !stt
      ) {
        continue;
      }
      if (isLikelyFooterRow(rawName, specCode, qtyRaw, stt)) {
        continue;
      }

      const split = splitBilingualMaterialName(rawName);
      let finalName = split.name || rawNameCn;
      let finalNameCn = [split.nameCn, rawNameCn]
        .filter((s, idx, arr) => s && arr.indexOf(s) === idx)
        .join('\n');

      const hasSubRowSignal = Boolean(
        specCode || qtyRaw || /^\d+$/.test(stt)
      );

      if (finalName) {
        const isSameProductAsAbove =
          lastValidName &&
          finalName.trim().toLowerCase() === lastValidName.trim().toLowerCase();
        lastValidName = finalName;
        lastValidNameCn = finalNameCn;
        if (rawSupplierLink || !isSameProductAsAbove) {
          lastValidSupplierLink = rawSupplierLink;
        }
      } else if (hasSubRowSignal && lastValidName) {
        // Dự phòng cho dòng con có Quy cách/Số lượng/STT nhưng ô Tên hàng để trống do gộp tay
        finalName = lastValidName;
        if (!finalNameCn) {
          finalNameCn = lastValidNameCn;
        }
      } else if (!finalName && specCode) {
        finalName = specCode;
      }

      if (!finalName) {
        continue;
      }

      const supplierLink =
        rawSupplierLink || (hasSubRowSignal ? lastValidSupplierLink : '');

      const { quantity, unit } = parseQuantityAndUnit(
        qtyCell?.v ?? qtyRaw,
        unitRaw
      );

      // Nếu ô Nhà CC chứa text tên shop (không phải chữ "Link" chung chung hoặc URL) và chưa có ghi chú, giữ thông tin tham khảo
      const supplierText = getCellText(supplierCell);
      const combinedNotes = [
        notes,
        supplierText &&
        !/^link$/i.test(supplierText) &&
        !sanitizeSafeHttpUrl(supplierText)
          ? `NCC: ${supplierText}`
          : '',
      ]
        .filter(Boolean)
        .join(' · ');

      items.push({
        tempId: `xls-${r}-${items.length}-${Math.random().toString(36).slice(2, 7)}`,
        stt: stt || String(items.length + 1),
        excelRowIndex: r,
        ...(dispImgMatch ? { dispImgId: dispImgMatch } : {}),
        name: finalName,
        nameCn: finalNameCn,
        specCode,
        quantity,
        unit,
        supplierLink,
        imageUrl,
        projectName,
        status: 'Cần đặt',
        notes: combinedNotes,
        selected: true,
      });
    }

    if (items.length === 0) {
      warnings.push(
        `Đã nhận diện bảng tại dòng ${cols.headerRow + 1} trên sheet "${sheetName}" nhưng chưa có dòng dữ liệu vật tư hợp lệ.`
      );
    }

    const totalQuantity =
      Math.round(
        items.reduce(
          (sum, item) =>
            sum + (Number.isFinite(item.quantity) ? item.quantity : 0),
          0
        ) * 100
      ) / 100;

    return {
      sheetName,
      headerRowNumber: cols.headerRow + 1,
      items,
      totalQuantity,
      mergedCellsExpanded,
      extractedImagesCount: 0,
      warnings,
    };
  }

  throw new Error(
    'Không tìm thấy dòng tiêu đề hợp lệ (STT, Tên hàng, Quy cách, Số lượng, Nhà CC...) trong file Excel.'
  );
}

function extractDispImgId(cell: XLSX.CellObject | undefined): string | undefined {
  if (!cell) return undefined;
  const candidates = [
    typeof cell.f === 'string' ? cell.f : '',
    cell.v !== undefined && cell.v !== null ? String(cell.v) : '',
    typeof cell.w === 'string' ? cell.w : '',
  ];
  for (const text of candidates) {
    const m = text.match(/DISPIMG\(\s*["']([^"']+)["']/i);
    if (m?.[1]) return m[1];
  }
  return undefined;
}

export interface ExtractedExcelImage {
  rowIndex: number;
  toRowIndex: number;
  colIndex: number;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  dispImgId?: string;
}

function unescapeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function getXmlAttr(attrsStr: string, attrLocalName: string): string | undefined {
  const escaped = attrLocalName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(
    `(?:^|\\s)(?:[a-zA-Z0-9_-]+:)?${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
    'i'
  );
  const match = attrsStr.match(re);
  const raw = match?.[1] ?? match?.[2];
  return raw !== undefined ? unescapeXmlEntities(raw) : undefined;
}

function getRelsPathForXml(xmlPath: string): string {
  const clean = xmlPath.replace(/^\/+/, '');
  const lastSlash = clean.lastIndexOf('/');
  if (lastSlash === -1) return `_rels/${clean}.rels`;
  const dir = clean.slice(0, lastSlash);
  const base = clean.slice(lastSlash + 1);
  return `${dir}/_rels/${base}.rels`;
}

function resolveZipPath(baseFilePath: string, target: string): string {
  const cleanTarget = target.trim().replace(/\\/g, '/');
  if (cleanTarget.startsWith('/')) {
    return cleanTarget.replace(/^\/+/, '');
  }
  const parts = baseFilePath.replace(/^\/+/, '').split('/').slice(0, -1);
  for (const seg of cleanTarget.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/');
}

interface ZipRelationship {
  id: string;
  type: string;
  target: string;
}

async function readZipRelationships(
  zip: JSZip,
  relsPath: string
): Promise<Map<string, ZipRelationship>> {
  const map = new Map<string, ZipRelationship>();
  const file = zip.file(relsPath);
  if (!file) return map;
  const xml = await file.async('string');
  const relRegex = /<(?:[a-zA-Z0-9_-]+:)?Relationship\b([^>]*)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = relRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const id = getXmlAttr(attrs, 'Id');
    const type = getXmlAttr(attrs, 'Type') || '';
    const target = getXmlAttr(attrs, 'Target');
    if (id && target) {
      map.set(id, { id, type, target });
    }
  }
  return map;
}

function inferImageMimeType(filePath: string, bytes?: Uint8Array): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (bytes && bytes.length >= 4) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      return 'image/jpeg';
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
      return 'image/gif';
    }
  }
  return 'image/png';
}

function extractAnchorPoint(
  anchorXml: string,
  tagName: 'from' | 'to'
): { row: number; col: number; rowOff: number } | null {
  const tagRegex = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${tagName}\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`,
    'i'
  );
  const blockMatch = anchorXml.match(tagRegex);
  if (!blockMatch) return null;
  const block = blockMatch[1];
  const rowMatch = block.match(
    /<(?:[a-zA-Z0-9_-]+:)?row>\s*(\d+)\s*<\/(?:[a-zA-Z0-9_-]+:)?row>/i
  );
  const colMatch = block.match(
    /<(?:[a-zA-Z0-9_-]+:)?col>\s*(\d+)\s*<\/(?:[a-zA-Z0-9_-]+:)?col>/i
  );
  if (!rowMatch || !colMatch) return null;
  const rowOffMatch = block.match(
    /<(?:[a-zA-Z0-9_-]+:)?rowOff>\s*(-?\d+)\s*<\/(?:[a-zA-Z0-9_-]+:)?rowOff>/i
  );
  return {
    row: Number(rowMatch[1]),
    col: Number(colMatch[1]),
    rowOff: rowOffMatch ? Number(rowOffMatch[1]) : 0,
  };
}

/**
 * Dùng JSZip đọc thư mục xl/media/ và ánh xạ tọa độ dòng từ xl/drawings/drawing*.xml
 * (và hỗ trợ thêm WPS cellimages nếu file dùng hàm =DISPIMG(...)).
 */
export async function extractEmbeddedImagesFromXlsx(
  buffer: ArrayBuffer,
  targetSheetName: string
): Promise<{
  drawingImages: ExtractedExcelImage[];
  dispImgMap: Map<string, ExtractedExcelImage>;
  rowHyperlinks: Map<number, string[]>;
}> {
  const drawingImages: ExtractedExcelImage[] = [];
  const dispImgMap = new Map<string, ExtractedExcelImage>();
  const rowHyperlinks = new Map<number, string[]>();

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    // Có thể là file .xls cũ (BIFF) không phải OOXML zip
    return { drawingImages, dispImgMap, rowHyperlinks };
  }

  // 1. Xác định đường dẫn XML của sheet đang đọc (vd: xl/worksheets/sheet1.xml)
  let sheetXmlPath = '';
  const workbookFile = zip.file('xl/workbook.xml');
  if (workbookFile) {
    const workbookXml = await workbookFile.async('string');
    const wbRels = await readZipRelationships(zip, 'xl/_rels/workbook.xml.rels');
    const sheetRegex = /<(?:[a-zA-Z0-9_-]+:)?sheet\b([^>]*)\/?>/gi;
    let m: RegExpExecArray | null;
    while ((m = sheetRegex.exec(workbookXml)) !== null) {
      const attrs = m[1];
      const name = getXmlAttr(attrs, 'name');
      const rId = getXmlAttr(attrs, 'id');
      if (name === targetSheetName && rId) {
        const rel = wbRels.get(rId);
        if (rel) {
          sheetXmlPath = resolveZipPath('xl/workbook.xml', rel.target);
          break;
        }
      }
    }
  }

  if (!sheetXmlPath) {
    const firstSheet = Object.keys(zip.files)
      .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
      .sort()[0];
    if (firstSheet) sheetXmlPath = firstSheet;
  }

  // 2. Tìm tất cả drawing XML gắn với sheet đó (xl/drawings/drawing*.xml) + trích xuất bổ sung <hyperlinks> từ OOXML
  const drawingPaths = new Set<string>();
  if (sheetXmlPath) {
    const sheetRels = await readZipRelationships(
      zip,
      getRelsPathForXml(sheetXmlPath)
    );
    const sheetFile = zip.file(sheetXmlPath);
    if (sheetFile) {
      const sheetXml = await sheetFile.async('string');
      const drawingTagRegex = /<(?:[a-zA-Z0-9_-]+:)?drawing\b([^>]*)\/?>/gi;
      let dm: RegExpExecArray | null;
      while ((dm = drawingTagRegex.exec(sheetXml)) !== null) {
        const rId = getXmlAttr(dm[1], 'id');
        if (rId) {
          const rel = sheetRels.get(rId);
          if (rel) {
            drawingPaths.add(resolveZipPath(sheetXmlPath, rel.target));
          }
        }
      }

      // Đọc dự phòng thẻ <hyperlink ref="..." r:id="..."/> trực tiếp từ OOXML của sheet
      const hyperlinkTagRegex = /<(?:[a-zA-Z0-9_-]+:)?hyperlink\b([^>]*)\/?>/gi;
      let hm: RegExpExecArray | null;
      while ((hm = hyperlinkTagRegex.exec(sheetXml)) !== null) {
        const attrs = hm[1];
        const ref = getXmlAttr(attrs, 'ref');
        const rId = getXmlAttr(attrs, 'id');
        const location = getXmlAttr(attrs, 'location');
        const rawTarget = (rId ? sheetRels.get(rId)?.target : undefined) || location;
        const safeUrl = sanitizeSafeHttpUrl(rawTarget);
        if (!ref || !safeUrl || isGoogleDriveOrImageHostUrl(safeUrl)) continue;

        try {
          const decodedRange = ref.includes(':')
            ? XLSX.utils.decode_range(ref)
            : (() => {
                const cellPos = XLSX.utils.decode_cell(ref);
                return { s: cellPos, e: cellPos };
              })();
          for (let r = decodedRange.s.r; r <= decodedRange.e.r; r++) {
            const list = rowHyperlinks.get(r) ?? [];
            if (!list.includes(safeUrl)) {
              list.push(safeUrl);
              rowHyperlinks.set(r, list);
            }
          }
        } catch {
          // ignore malformed ref
        }
      }
    }
    for (const rel of sheetRels.values()) {
      if (/\/drawing$/i.test(rel.type) || /drawings\/drawing\d+\.xml/i.test(rel.target)) {
        drawingPaths.add(resolveZipPath(sheetXmlPath, rel.target));
      }
    }
  }

  // 3. Phân tích từng drawing*.xml để lấy tọa độ (fromRow, toRow, col) & file ảnh trong xl/media/
  for (const drawingPath of drawingPaths) {
    const drawingFile = zip.file(drawingPath);
    if (!drawingFile) continue;
    const drawingXml = await drawingFile.async('string');
    const drawingRels = await readZipRelationships(
      zip,
      getRelsPathForXml(drawingPath)
    );

    const anchorRegex =
      /<(?:[a-zA-Z0-9_-]+:)?(twoCellAnchor|oneCellAnchor)\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?\1>/gi;
    let am: RegExpExecArray | null;
    while ((am = anchorRegex.exec(drawingXml)) !== null) {
      const anchorBody = am[2];
      const fromPt = extractAnchorPoint(anchorBody, 'from');
      if (!fromPt) continue;
      const toPt = extractAnchorPoint(anchorBody, 'to');

      const blipMatch = anchorBody.match(
        /<(?:[a-zA-Z0-9_-]+:)?blip\b([^>]*)\/?>/i
      );
      if (!blipMatch) continue;
      const embedId =
        getXmlAttr(blipMatch[1], 'embed') || getXmlAttr(blipMatch[1], 'link');
      if (!embedId) continue;

      const rel = drawingRels.get(embedId);
      if (!rel) continue;

      const mediaPath = resolveZipPath(drawingPath, rel.target);
      const mediaFile = zip.file(mediaPath);
      if (!mediaFile) continue;

      const bytes = await mediaFile.async('uint8array');
      if (!bytes || bytes.length === 0) continue;

      const fileName = mediaPath.split('/').pop() || 'material-image.png';
      const mimeType = inferImageMimeType(mediaPath, bytes);
      const toRowIndex = toPt ? toPt.row : fromPt.row;
      const rowIndex =
        toPt && toPt.row >= fromPt.row + 2
          ? Math.floor((fromPt.row + toPt.row) / 2)
          : fromPt.row;

      drawingImages.push({
        rowIndex,
        toRowIndex,
        colIndex: fromPt.col,
        fileName,
        mimeType,
        bytes,
      });
    }
  }

  // 4. Hỗ trợ bổ sung WPS Office DISPIMG (xl/cellimages.xml -> xl/media/*)
  const cellImagesFile = zip.file('xl/cellimages.xml');
  if (cellImagesFile) {
    const cellImagesXml = await cellImagesFile.async('string');
    const cellImgRels = await readZipRelationships(
      zip,
      getRelsPathForXml('xl/cellimages.xml')
    );
    const cellImgRegex =
      /<(?:[a-zA-Z0-9_-]+:)?cellImage\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?cellImage>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = cellImgRegex.exec(cellImagesXml)) !== null) {
      const block = cm[1];
      const cNvPrMatch = block.match(
        /<(?:[a-zA-Z0-9_-]+:)?cNvPr\b([^>]*)\/?>/i
      );
      const dispId = cNvPrMatch ? getXmlAttr(cNvPrMatch[1], 'name') : undefined;
      const blipMatch = block.match(/<(?:[a-zA-Z0-9_-]+:)?blip\b([^>]*)\/?>/i);
      const embedId = blipMatch
        ? getXmlAttr(blipMatch[1], 'embed') || getXmlAttr(blipMatch[1], 'link')
        : undefined;
      if (!dispId || !embedId) continue;

      const rel = cellImgRels.get(embedId);
      if (!rel) continue;
      const mediaPath = resolveZipPath('xl/cellimages.xml', rel.target);
      const mediaFile = zip.file(mediaPath);
      if (!mediaFile) continue;
      const bytes = await mediaFile.async('uint8array');
      if (!bytes || bytes.length === 0) continue;

      const fileName = mediaPath.split('/').pop() || `${dispId}.png`;
      dispImgMap.set(dispId, {
        rowIndex: -1,
        toRowIndex: -1,
        colIndex: -1,
        fileName,
        mimeType: inferImageMimeType(mediaPath, bytes),
        bytes,
        dispImgId: dispId,
      });
    }
  }

  return { drawingImages, dispImgMap, rowHyperlinks };
}

/**
 * Đọc file Excel (.xlsx) đầy đủ: giải mã ô gộp, tách hàng theo Quy cách,
 * đồng thời dùng JSZip trích xuất hình ảnh nhúng từ xl/media/ + xl/drawings/drawing*.xml
 * và đọc dự phòng thẻ <hyperlinks> OOXML nếu SheetJS bỏ sót.
 */
export async function parseMaterialsExcelBufferWithImages(
  buffer: ArrayBuffer,
  defaultProjectName = ''
): Promise<ParsedMaterialExcelResult> {
  const result = parseMaterialsExcelBuffer(buffer, defaultProjectName);
  const { drawingImages, dispImgMap, rowHyperlinks } =
    await extractEmbeddedImagesFromXlsx(buffer, result.sheetName);

  // Bổ sung dự phòng URL từ XML <hyperlinks> nếu SheetJS chưa bắt được ở bất kỳ dòng nào
  if (rowHyperlinks.size > 0) {
    result.items.forEach((item) => {
      if (item.supplierLink || item.excelRowIndex === undefined) return;
      const xmlLinks = rowHyperlinks.get(item.excelRowIndex);
      if (xmlLinks && xmlLinks.length > 0) {
        item.supplierLink = xmlLinks[0];
      }
    });
  }

  let extractedImagesCount = 0;

  // Khớp trực tiếp theo DISPIMG hoặc theo tọa độ dòng chính xác
  const unmatchedDrawings: ExtractedExcelImage[] = [];
  const imagesByRow = new Map<number, ExtractedExcelImage[]>();
  for (const img of drawingImages) {
    const list = imagesByRow.get(img.rowIndex) ?? [];
    list.push(img);
    imagesByRow.set(img.rowIndex, list);
  }

  const matchedItemIndices = new Set<number>();
  const matchedDrawingSet = new Set<ExtractedExcelImage>();

  result.items.forEach((item, idx) => {
    if (item.dispImgId && dispImgMap.has(item.dispImgId)) {
      const img = dispImgMap.get(item.dispImgId)!;
      item.pendingImageBytes = img.bytes;
      item.pendingImageMimeType = img.mimeType;
      item.pendingImageName = img.fileName;
      matchedItemIndices.add(idx);
      extractedImagesCount += 1;
      return;
    }

    if (item.excelRowIndex !== undefined) {
      const candidates = imagesByRow.get(item.excelRowIndex);
      if (candidates && candidates.length > 0) {
        // Ưu tiên ảnh ở cột ngoài cùng bên phải (thường là cột Hình ảnh / Ghi chú)
        const chosen = [...candidates].sort((a, b) => b.colIndex - a.colIndex)[0];
        item.pendingImageBytes = chosen.bytes;
        item.pendingImageMimeType = chosen.mimeType;
        item.pendingImageName = chosen.fileName;
        matchedItemIndices.add(idx);
        matchedDrawingSet.add(chosen);
        extractedImagesCount += 1;
      }
    }
  });

  for (const img of drawingImages) {
    if (!matchedDrawingSet.has(img)) {
      unmatchedDrawings.push(img);
    }
  }

  // Dự phòng nếu ảnh có khung bao phủ (fromRow..toRow) hơi lệch 1 dòng so với dòng dữ liệu
  if (unmatchedDrawings.length > 0) {
    for (const img of unmatchedDrawings) {
      const targetIdx = result.items.findIndex(
        (item, idx) =>
          !matchedItemIndices.has(idx) &&
          !item.pendingImageBytes &&
          item.excelRowIndex !== undefined &&
          item.excelRowIndex >= img.rowIndex &&
          item.excelRowIndex <= img.toRowIndex
      );
      if (targetIdx !== -1) {
        const targetItem = result.items[targetIdx];
        targetItem.pendingImageBytes = img.bytes;
        targetItem.pendingImageMimeType = img.mimeType;
        targetItem.pendingImageName = img.fileName;
        matchedItemIndices.add(targetIdx);
        extractedImagesCount += 1;
      }
    }
  }

  return {
    ...result,
    extractedImagesCount,
  };
}

export function getMaterialNameSpecKey(name: string, specCode: string): string {
  const n = String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  const s = String(specCode || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
  return `${n}|||${s}`;
}

/**
 * Đối chiếu danh sách nhập mới với dữ liệu hiện có trên Supabase dựa trên đồng thời
 * cả Tên hàng + Quy cách (name + specCode). Các dòng khác quy cách luôn được tách
 * thành các bản ghi ID riêng biệt để không bao giờ bị gộp đè.
 */
export function reconcileMaterialImportBatch<
  T extends { id: string; name: string; specCode: string }
>(
  incomingItems: T[],
  existingItems: ReadonlyArray<{ id: string; name: string; specCode: string }>,
  createUniqueId: (index: number) => string
): {
  reconciledItems: T[];
  insertedCount: number;
  updatedCount: number;
} {
  const existingQueueByKey = new Map<string, string[]>();
  for (const existing of existingItems) {
    const key = getMaterialNameSpecKey(existing.name, existing.specCode);
    const list = existingQueueByKey.get(key) ?? [];
    list.push(existing.id);
    existingQueueByKey.set(key, list);
  }

  const usedIds = new Set<string>();
  let insertedCount = 0;
  let updatedCount = 0;

  const reconciledItems = incomingItems.map((item, idx) => {
    const key = getMaterialNameSpecKey(item.name, item.specCode);
    const queue = existingQueueByKey.get(key);
    let matchedExistingId: string | undefined;

    if (queue && queue.length > 0) {
      while (queue.length > 0) {
        const candidate = queue.shift()!;
        if (!usedIds.has(candidate)) {
          matchedExistingId = candidate;
          break;
        }
      }
    }

    if (matchedExistingId) {
      usedIds.add(matchedExistingId);
      updatedCount += 1;
      return { ...item, id: matchedExistingId };
    }

    let freshId = item.id && !usedIds.has(item.id) ? item.id : createUniqueId(idx);
    while (usedIds.has(freshId)) {
      freshId = `${createUniqueId(idx)}-${Math.random().toString(36).slice(2, 6)}`;
    }
    usedIds.add(freshId);
    insertedCount += 1;
    return { ...item, id: freshId };
  });

  return {
    reconciledItems,
    insertedCount,
    updatedCount,
  };
}

function normalizeTextForLinkMatch(val?: string | null): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Đối chiếu danh sách từ file Excel với các vật tư hiện có trên Supabase
 * để chỉ cập nhật đè cột supplier_link (không tạo dòng trùng lặp).
 */
export function matchMaterialLinksFromExcelBatch<
  E extends { id: string; name: string; nameCn?: string; specCode: string }
>(
  incomingItems: ReadonlyArray<{
    name: string;
    nameCn?: string;
    specCode: string;
    supplierLink?: string;
  }>,
  existingItems: ReadonlyArray<E>
): {
  updates: Array<{ existingItem: E; supplierLink: string }>;
  totalWithLinks: number;
  unmatchedCount: number;
} {
  const exactQueue = new Map<string, E[]>();
  const nameOnlyQueue = new Map<string, E[]>();

  for (const existing of existingItems) {
    const exactKey = getMaterialNameSpecKey(existing.name, existing.specCode);
    const list = exactQueue.get(exactKey) ?? [];
    list.push(existing);
    exactQueue.set(exactKey, list);

    if (existing.nameCn) {
      const cnExactKey = getMaterialNameSpecKey(existing.nameCn, existing.specCode);
      if (cnExactKey !== exactKey) {
        const cnList = exactQueue.get(cnExactKey) ?? [];
        cnList.push(existing);
        exactQueue.set(cnExactKey, cnList);
      }
    }

    const nameKey = normalizeTextForLinkMatch(existing.name);
    if (nameKey) {
      const nList = nameOnlyQueue.get(nameKey) ?? [];
      nList.push(existing);
      nameOnlyQueue.set(nameKey, nList);
    }
  }

  const usedIds = new Set<string>();
  const updates: Array<{ existingItem: E; supplierLink: string }> = [];
  let totalWithLinks = 0;
  let unmatchedCount = 0;

  for (const incoming of incomingItems) {
    const safeLink = sanitizeSafeHttpUrl(incoming.supplierLink);
    if (!safeLink) continue;
    totalWithLinks += 1;

    const exactKey = getMaterialNameSpecKey(incoming.name, incoming.specCode);
    const candidates = [
      ...(exactQueue.get(exactKey) ?? []),
      ...(incoming.nameCn
        ? exactQueue.get(getMaterialNameSpecKey(incoming.nameCn, incoming.specCode)) ?? []
        : []),
    ];

    let matched: E | undefined;
    for (const candidate of candidates) {
      if (!usedIds.has(candidate.id)) {
        matched = candidate;
        break;
      }
    }

    // Dự phòng: nếu chỉ có 1 bản ghi cùng Tên hàng và Quy cách tương đồng
    if (!matched) {
      const nameCandidates =
        nameOnlyQueue.get(normalizeTextForLinkMatch(incoming.name)) ?? [];
      const unusedByName = nameCandidates.filter((c) => !usedIds.has(c.id));
      const normInSpec = normalizeTextForLinkMatch(incoming.specCode);
      matched =
        unusedByName.find(
          (c) =>
            normalizeTextForLinkMatch(c.specCode) === normInSpec ||
            (!normInSpec && unusedByName.length === 1)
        ) || (unusedByName.length === 1 && !normInSpec ? unusedByName[0] : undefined);
    }

    if (matched) {
      usedIds.add(matched.id);
      updates.push({ existingItem: matched, supplierLink: safeLink });
    } else {
      unmatchedCount += 1;
    }
  }

  return {
    updates,
    totalWithLinks,
    unmatchedCount,
  };
}

export async function downloadSampleMaterialsExcel(): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('De_nghi_mua_hang');

  sheet.mergeCells('A1:H1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'ĐỀ NGHỊ / XÁC NHẬN MUA HÀNG VẬT TƯ LINH KIỆN';
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  sheet.mergeCells('A2:H2');
  const subCell = sheet.getCell('A2');
  subCell.value =
    'Hướng dẫn: Dòng trên cột Tên hàng ghi tiếng Việt, nhấn Alt+Enter để xuống dòng ghi tiếng Trung. Cột Nhà CC gán Hyperlink Taobao/1688 lên chữ "Link".';
  subCell.font = { italic: true, size: 10, color: { argb: 'FF475569' } };
  subCell.alignment = { horizontal: 'left', vertical: 'middle' };
  sheet.getRow(2).height = 20;

  const headers = [
    'STT',
    'Tên hàng',
    'Quy cách',
    'Số lượng',
    'Đơn vị',
    'Nhà CC',
    'Máy / Dự án',
    'Ghi chú',
  ];
  const headerRow = sheet.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E3A8A' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  const sampleRows = [
    {
      stt: 1,
      name: 'Hộp số Servo chữ T 400W\nT型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机',
      spec: '60伺服二级速比 1:60\nTrục ra đôi φ14',
      qty: 2,
      unit: 'Bộ',
      link: 'https://item.taobao.com/item.htm?id=100000000001',
      project: 'Trạm cấp phôi tự động S7-1500',
      notes: 'Ưu tiên giao nhanh xưởng cơ khí',
    },
    {
      stt: 2,
      name: 'Hộp giảm tốc hành tinh chính xác cao\n高精度行星减速机伺服电机配套',
      spec: 'PLF042-10-S2-P2减速比 1:10 P.C.D Φ46',
      qty: 10,
      unit: 'PCS',
      link: 'https://item.taobao.com/item.htm?id=100000000002',
      project: 'Line kiểm tra lỗi nhãn Camera',
      notes: 'Kiểm tra đúng mặt bích 42mm',
    },
  ];

  for (const r of sampleRows) {
    const row = sheet.addRow([
      r.stt,
      r.name,
      r.spec,
      r.qty,
      r.unit,
      { text: 'Link', hyperlink: r.link },
      r.project,
      r.notes,
    ]);
    row.height = 42;
    row.eachCell((cell, colNumber) => {
      cell.alignment = {
        wrapText: true,
        vertical: 'middle',
        horizontal: colNumber === 1 || colNumber === 4 || colNumber === 6 ? 'center' : 'left',
      };
      if (colNumber === 6) {
        cell.font = { color: { argb: 'FF2563EB' }, underline: true, bold: true };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  }

  sheet.columns = [
    { width: 8 },
    { width: 48 },
    { width: 34 },
    { width: 12 },
    { width: 10 },
    { width: 14 },
    { width: 28 },
    { width: 28 },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'Mau_De_Nghi_Mua_Hang_Vat_Tu.xlsx';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
