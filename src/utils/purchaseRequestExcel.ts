import ExcelJS from 'exceljs';
import {
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from './materialExcel';
import { formatDateVi, getTodayIsoDate } from './workplan';

export interface PurchaseRequestLineInput {
  partNumber?: string;
  name: string;
  nameCn?: string;
  specCode: string;
  departmentOrProject: string;
  quantity: number;
  unit?: string;
  supplierLink?: string;
  imageUrl?: string;
  notes?: string;
}

export interface PurchaseRequestExportOptions {
  requestNo: string;
  requestDate?: string; // YYYY-MM-DD
  defaultDepartment?: string;
  items: PurchaseRequestLineInput[];
}

export const PURCHASE_REQUEST_HEADERS_ROW1 = [
  'STT\nSN',
  'Mã vật tư\nPN 料号',
  'Tên hàng\n品名',
  'Quy cách\n规格',
  'BP yêu cầu\n申请部门/备注',
  'Số lượng\n数量',
  'Phí vận chuyển\n运输费',
  'Đơn giá\n单价(RMB)',
  'Thành tiền\n金额',
  'Nhà CC\n供货商',
  'Quy trình TT\n支付流程',
  'CT thông quan\n通关',
  'Kiểm tra nhập kho / 验收入库清单',
  '',
  '',
  'Ghi chú\n备注',
] as const;

export const PURCHASE_REQUEST_SUBHEADERS_MNOP = {
  M: 'Ngày nhập\n入库日期',
  N: 'Số lượng\n数量',
  O: 'Xác nhận\n确认',
} as const;

const THIN_BLACK_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF1E293B' } },
  bottom: { style: 'thin', color: { argb: 'FF1E293B' } },
  left: { style: 'thin', color: { argb: 'FF1E293B' } },
  right: { style: 'thin', color: { argb: 'FF1E293B' } },
};

function estimateLineCount(text: string, approxCharsPerLine: number): number {
  if (!text) return 1;
  const paragraphs = text.split(/\r?\n/);
  let total = 0;
  for (const p of paragraphs) {
    total += Math.max(1, Math.ceil(p.length / Math.max(8, approxCharsPerLine)));
  }
  return Math.max(1, total);
}

/**
 * Tạo Workbook ExcelJS theo biểu mẫu chuẩn song ngữ Việt - Trung:
 * ĐỀ NGHỊ/ XÁC NHẬN MUA HÀNG (采购清单/购买确认书) gồm 16 cột (A -> P)
 * kèm khung ký duyệt góc trên bên phải (KTSX 1-2, Thu mua 4-5, Phê duyệt 3 & ô dọc Phê Duyệt 承认).
 */
export function buildPurchaseRequestWorkbook(
  options: PurchaseRequestExportOptions
): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Kế hoạch Tự động hóa';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('De_nghi_mua_hang', {
    views: [{ state: 'frozen', ySplit: 7 }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.4,
        bottom: 0.4,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  // 16 columns A..P
  sheet.columns = [
    { width: 6 },   // A: STT / SN
    { width: 14 },  // B: Mã vật tư / PN 料号
    { width: 38 },  // C: Tên hàng / 品名
    { width: 30 },  // D: Quy cách / 规格
    { width: 19 },  // E: BP yêu cầu / 申请部门/备注
    { width: 11 },  // F: Số lượng / 数量
    { width: 13 },  // G: Phí vận chuyển / 运输费
    { width: 13 },  // H: Đơn giá / 单价(RMB)
    { width: 14 },  // I: Thành tiền / 金额
    { width: 12 },  // J: Nhà CC / 供货商
    { width: 13 },  // K: Quy trình TT / 支付流程
    { width: 13 },  // L: CT thông quan / 通关
    { width: 13 },  // M: Ngày nhập / 入库日期
    { width: 11 },  // N: Số lượng / 数量
    { width: 12 },  // O: Xác nhận / 确认
    { width: 28 },  // P: Ghi chú / 备注
  ];

  // ── TOP LEFT TITLE AREA (A1:I4) ───────────────────────────────────────────
  sheet.mergeCells('A1:I1');
  const titleVi = sheet.getCell('A1');
  titleVi.value = 'ĐỀ NGHỊ/ XÁC NHẬN MUA HÀNG';
  titleVi.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF0F172A' } };
  titleVi.alignment = { horizontal: 'center', vertical: 'middle' };

  sheet.mergeCells('A2:I2');
  const titleCn = sheet.getCell('A2');
  titleCn.value = '采购清单/购买确认书';
  titleCn.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF1E293B' } };
  titleCn.alignment = { horizontal: 'center', vertical: 'middle' };

  sheet.mergeCells('A3:B3');
  const reqLabel = sheet.getCell('A3');
  reqLabel.value = 'Số đề nghị:\n申请 NO:';
  reqLabel.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  reqLabel.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

  sheet.mergeCells('C3:I3');
  const reqVal = sheet.getCell('C3');
  reqVal.value = options.requestNo.trim() || 'PR-001';
  reqVal.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF1D4ED8' } };
  reqVal.alignment = { horizontal: 'left', vertical: 'middle' };

  sheet.mergeCells('A4:B4');
  const dateLabel = sheet.getCell('A4');
  dateLabel.value = 'Ngày đề nghị:\n申请日期:';
  dateLabel.font = { name: 'Arial', size: 9.5, bold: true, color: { argb: 'FF334155' } };
  dateLabel.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

  const isoDate = options.requestDate || getTodayIsoDate();
  const dateDisplay = formatDateVi(isoDate);
  sheet.mergeCells('C4:I4');
  const dateVal = sheet.getCell('C4');
  dateVal.value = options.defaultDepartment?.trim()
    ? `${dateDisplay}   |   BP yêu cầu: ${options.defaultDepartment.trim()}`
    : dateDisplay;
  dateVal.font = { name: 'Arial', size: 10, color: { argb: 'FF334155' } };
  dateVal.alignment = { horizontal: 'left', vertical: 'middle' };

  // ── TOP RIGHT APPROVAL BOX (J1:P4) ────────────────────────────────────────
  // Group 1: KTSX/ 生产技术部 (J: Đảm nhận 担当 [1], K: Trưởng BP 部门长 [2])
  sheet.mergeCells('J1:K1');
  sheet.getCell('J1').value = 'KTSX/\n生产技术部';
  sheet.getCell('J2').value = 'Đảm nhận\n担当';
  sheet.getCell('K2').value = 'Trưởng BP\n部门长';
  sheet.mergeCells('J3:J4');
  sheet.getCell('J3').value = '1';
  sheet.mergeCells('K3:K4');
  sheet.getCell('K3').value = '2';

  // Group 2: Thu mua 采购部 (L: Đảm nhận 担当 [4], M: Trưởng BP 部门长 [5])
  sheet.mergeCells('L1:M1');
  sheet.getCell('L1').value = 'Thu mua\n采购部';
  sheet.getCell('L2').value = 'Đảm nhận\n担当';
  sheet.getCell('M2').value = 'Trưởng BP\n部门长';
  sheet.mergeCells('L3:L4');
  sheet.getCell('L3').value = '4';
  sheet.mergeCells('M3:M4');
  sheet.getCell('M3').value = '5';

  // Group 3: Phê duyệt 承认 (N:O [3]) + vertical box P1:P4 (Phê Duyệt 承认)
  sheet.mergeCells('N1:O2');
  sheet.getCell('N1').value = 'Phê duyệt\n承认';
  sheet.mergeCells('N3:O4');
  sheet.getCell('N3').value = '3';

  sheet.mergeCells('P1:P4');
  const verticalApprovalCell = sheet.getCell('P1');
  verticalApprovalCell.value = 'Phê Duyệt\n承认';
  verticalApprovalCell.font = {
    name: 'Arial',
    size: 11,
    bold: true,
    color: { argb: 'FF0F172A' },
  };
  verticalApprovalCell.alignment = {
    horizontal: 'center',
    vertical: 'middle',
    textRotation: 90,
    wrapText: true,
  };
  verticalApprovalCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF8FAFC' },
  };

  for (let r = 1; r <= 4; r++) {
    for (let c = 10; c <= 16; c++) {
      const cell = sheet.getCell(r, c);
      cell.border = THIN_BLACK_BORDER;
      if (c === 16) continue;
      if (r <= 2) {
        cell.font = {
          name: 'Arial',
          size: 9,
          bold: true,
          color: { argb: 'FF0F172A' },
        };
        cell.alignment = {
          horizontal: 'center',
          vertical: 'middle',
          wrapText: true,
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF1F5F9' },
        };
      } else {
        cell.font = {
          name: 'Arial',
          size: 10,
          bold: true,
          color: { argb: 'FF94A3B8' },
        };
        cell.alignment = {
          horizontal: 'center',
          vertical: 'middle',
        };
      }
    }
  }

  sheet.getRow(1).height = 28;
  sheet.getRow(2).height = 28;
  sheet.getRow(3).height = 24;
  sheet.getRow(4).height = 24;
  sheet.getRow(5).height = 8;

  // ── TABLE HEADER (ROWS 6 & 7, COLS A..P = 16 COLS) ────────────────────────
  for (let colIdx = 1; colIdx <= 16; colIdx++) {
    const headerLabel = PURCHASE_REQUEST_HEADERS_ROW1[colIdx - 1];
    if (colIdx >= 13 && colIdx <= 15) {
      // M6:O6 merged header "Kiểm tra nhập kho / 验收入库清单"
      if (colIdx === 13) {
        sheet.mergeCells('M6:O6');
        sheet.getCell('M6').value = headerLabel;
      }
    } else {
      sheet.mergeCells(6, colIdx, 7, colIdx);
      sheet.getCell(6, colIdx).value = headerLabel;
    }
  }

  sheet.getCell('M7').value = PURCHASE_REQUEST_SUBHEADERS_MNOP.M;
  sheet.getCell('N7').value = PURCHASE_REQUEST_SUBHEADERS_MNOP.N;
  sheet.getCell('O7').value = PURCHASE_REQUEST_SUBHEADERS_MNOP.O;

  for (let r = 6; r <= 7; r++) {
    sheet.getRow(r).height = r === 6 ? 24 : 26;
    for (let c = 1; c <= 16; c++) {
      const cell = sheet.getCell(r, c);
      cell.font = {
        name: 'Arial',
        size: 9.5,
        bold: true,
        color: { argb: 'FF0F172A' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE2E8F0' },
      };
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = THIN_BLACK_BORDER;
    }
  }

  // ── DATA ROWS (START AT ROW 8) ────────────────────────────────────────────
  const firstDataRow = 8;
  const rowsList = options.items;

  rowsList.forEach((item, idx) => {
    const rowNum = firstDataRow + idx;
    const row = sheet.getRow(rowNum);

    const safeSupplierLink = sanitizeSafeHttpUrl(item.supplierLink);
    const safeImageUrl = sanitizeSafeHttpUrl(item.imageUrl);
    const cleanName = item.name.trim();
    const cleanNameCn = (item.nameCn || '').trim();
    const bilingualName = cleanNameCn ? `${cleanName}\n${cleanNameCn}` : cleanName;

    const normalizedUnit = normalizeMaterialUnit(item.unit);
    const cleanNotes = (item.notes || '').trim();
    const unitNote =
      normalizedUnit.toLowerCase() !== 'pcs' ? `ĐVT: ${normalizedUnit}` : '';
    const noteParts = [cleanNotes, unitNote].filter(Boolean);
    if (safeImageUrl) {
      noteParts.push(`Ảnh Drive: ${safeImageUrl}`);
    }
    const combinedNotes = noteParts.join('\n');

    const qtyNum = Number(item.quantity);
    const cleanQty =
      Number.isFinite(qtyNum) && qtyNum > 0
        ? Math.round(qtyNum * 100) / 100
        : 1;

    // A: STT
    const cellA = row.getCell(1);
    cellA.value = idx + 1;
    cellA.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cellA.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };

    // B: Mã vật tư / PN 料号
    const cellB = row.getCell(2);
    cellB.value = (item.partNumber || '').trim();
    cellB.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cellB.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };

    // C: Tên hàng / 品名 (VI trên, CN dưới)
    const cellC = row.getCell(3);
    cellC.value = bilingualName;
    cellC.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    cellC.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };

    // D: Quy cách / 规格
    const cellD = row.getCell(4);
    cellD.value = (item.specCode || '').trim();
    cellD.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    cellD.font = { name: 'Arial', size: 10, color: { argb: 'FF1E293B' } };

    // E: BP yêu cầu / 申请部门/备注
    const cellE = row.getCell(5);
    cellE.value = (item.departmentOrProject || '').trim();
    cellE.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cellE.font = { name: 'Arial', size: 9.5, color: { argb: 'FF1E293B' } };

    // F: Số lượng / 数量 (Red bold + kèm đơn vị chuẩn PCS/SET/m...)
    const cellF = row.getCell(6);
    const safeFmtUnit = normalizedUnit.replace(/"/g, '');
    cellF.value = cleanQty;
    cellF.numFmt = safeFmtUnit ? `#,##0.##" ${safeFmtUnit}"` : '#,##0.##';
    cellF.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cellF.font = {
      name: 'Arial',
      size: 10.5,
      bold: true,
      color: { argb: 'FFDC2626' },
    };

    // G: Phí vận chuyển / 运输费
    const cellG = row.getCell(7);
    cellG.value = null;
    cellG.numFmt = '#,##0.00';
    cellG.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
    cellG.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };

    // H: Đơn giá / 单价(RMB)
    const cellH = row.getCell(8);
    cellH.value = null;
    cellH.numFmt = '#,##0.00';
    cellH.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
    cellH.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };

    // I: Thành tiền / 金额
    const cellI = row.getCell(9);
    cellI.value = {
      formula: `IF(H${rowNum}="","",F${rowNum}*H${rowNum}+IF(G${rowNum}="",0,G${rowNum}))`,
    };
    cellI.numFmt = '#,##0.00';
    cellI.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
    cellI.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };

    // J: Nhà CC / 供货商 (Hyperlink "Link" blue underlined)
    const cellJ = row.getCell(10);
    if (safeSupplierLink) {
      cellJ.value = {
        text: 'Link',
        hyperlink: safeSupplierLink,
        tooltip: safeSupplierLink,
      };
      cellJ.font = {
        name: 'Arial',
        size: 10,
        bold: true,
        underline: true,
        color: { argb: 'FF2563EB' },
      };
    } else {
      cellJ.value = '';
      cellJ.font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };
    }
    cellJ.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };

    // K..O: Quy trình TT, CT thông quan, Ngày nhập, Số lượng nhập, Xác nhận
    for (let c = 11; c <= 15; c++) {
      const cCell = row.getCell(c);
      cCell.value = '';
      cCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cCell.font = { name: 'Arial', size: 9.5, color: { argb: 'FF0F172A' } };
    }

    // P: Ghi chú / 备注 (Notes + Google Drive Image link if present)
    const cellP = row.getCell(16);
    if (safeImageUrl && !cleanNotes && !unitNote) {
      cellP.value = {
        text: `Ảnh Drive: ${safeImageUrl}`,
        hyperlink: safeImageUrl,
        tooltip: 'Mở ảnh linh kiện trên Google Drive',
      };
      cellP.font = {
        name: 'Arial',
        size: 9,
        underline: true,
        color: { argb: 'FF2563EB' },
      };
    } else {
      cellP.value = combinedNotes;
      cellP.font = { name: 'Arial', size: 9, color: { argb: 'FF334155' } };
    }
    cellP.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    for (let c = 1; c <= 16; c++) {
      row.getCell(c).border = THIN_BLACK_BORDER;
    }

    const linesNeeded = Math.max(
      estimateLineCount(bilingualName, 34),
      estimateLineCount(item.specCode || '', 26),
      estimateLineCount(combinedNotes, 25),
      estimateLineCount(item.departmentOrProject || '', 16)
    );
    row.height = Math.max(26, Math.min(130, linesNeeded * 15 + 8));
  });

  // ── TOTAL ROW ─────────────────────────────────────────────────────────────
  const lastDataRow = Math.max(firstDataRow, firstDataRow + rowsList.length - 1);
  const totalRowNum = firstDataRow + rowsList.length;
  sheet.mergeCells(totalRowNum, 1, totalRowNum, 5);
  const totalLabelCell = sheet.getCell(totalRowNum, 1);
  totalLabelCell.value = 'Tổng cộng / 合计';
  totalLabelCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  totalLabelCell.alignment = { horizontal: 'center', vertical: 'middle' };

  const totalQtyCell = sheet.getCell(totalRowNum, 6);
  totalQtyCell.value =
    rowsList.length > 0 ? { formula: `SUM(F${firstDataRow}:F${lastDataRow})` } : 0;
  totalQtyCell.numFmt = '#,##0.##';
  totalQtyCell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: 'FFDC2626' } };
  totalQtyCell.alignment = { horizontal: 'center', vertical: 'middle' };

  const totalShipCell = sheet.getCell(totalRowNum, 7);
  totalShipCell.value =
    rowsList.length > 0 ? { formula: `SUM(G${firstDataRow}:G${lastDataRow})` } : 0;
  totalShipCell.numFmt = '#,##0.00';
  totalShipCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  totalShipCell.alignment = { horizontal: 'right', vertical: 'middle' };

  const totalAmtCell = sheet.getCell(totalRowNum, 9);
  totalAmtCell.value =
    rowsList.length > 0 ? { formula: `SUM(I${firstDataRow}:I${lastDataRow})` } : 0;
  totalAmtCell.numFmt = '#,##0.00';
  totalAmtCell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
  totalAmtCell.alignment = { horizontal: 'right', vertical: 'middle' };

  sheet.getRow(totalRowNum).height = 24;
  for (let c = 1; c <= 16; c++) {
    const cell = sheet.getCell(totalRowNum, c);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF8FAFC' },
    };
    cell.border = THIN_BLACK_BORDER;
  }

  return workbook;
}

export async function exportPurchaseRequestExcel(
  options: PurchaseRequestExportOptions
): Promise<string> {
  const workbook = buildPurchaseRequestWorkbook(options);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const safeReq = (options.requestNo || 'PR')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `De_Nghi_Mua_Hang_${safeReq || getTodayIsoDate()}.xlsx`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return filename;
}
