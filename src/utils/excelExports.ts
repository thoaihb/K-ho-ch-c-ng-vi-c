import ExcelJS from 'exceljs';
import {
  DailyOvertimeReport,
  getEffectiveMemberHours,
} from '../types/overtimeReport';
import { OvertimeEntry, TeamMember } from '../types/workplan';
import { DayReportMeta, computeDayReportMeta } from './lunarDate';
import { sanitizeSafeHttpUrl } from './materialExcel';
import { SparePartViewItem } from './spareParts';
import { formatDateVi, getTodayIsoDate } from './workplan';

const FONT_NAME = 'Times New Roman';

const THIN_BLACK_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
};

const OVERTIME_BLUE_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFC6D9F1' },
};

const SPARE_HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFD9E1F2' },
};

function getSparePartStatusLabel(item: SparePartViewItem): 'Đủ hàng' | 'Sắp hết' | 'Hết hàng' {
  if (item.stockStatus === 'out') return 'Hết hàng';
  if (item.stockStatus === 'low') return 'Sắp hết';
  return 'Đủ hàng';
}

function getSparePartStatusColor(status: 'Đủ hàng' | 'Sắp hết' | 'Hết hàng'): string {
  if (status === 'Hết hàng') return 'FFB91C1C';
  if (status === 'Sắp hết') return 'FFB45309';
  return 'FF15803D';
}

export async function buildSparePartsExcelBuffer(
  items: SparePartViewItem[],
  exportDateIso: string = getTodayIsoDate()
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TỰ ĐỘNG HOÁ - AUTO 1';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Tồn kho dự phòng', {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9, // A4
    },
  });

  // Column widths for exact 10 columns
  sheet.columns = [
    { key: 'stt', width: 7 },
    { key: 'partCode', width: 14 },
    { key: 'nameBilingual', width: 34 },
    { key: 'specCode', width: 24 },
    { key: 'location', width: 22 },
    { key: 'unit', width: 10 },
    { key: 'quantity', width: 14 },
    { key: 'minStock', width: 16 },
    { key: 'status', width: 14 },
    { key: 'supplierLink', width: 32 },
  ];

  // Row 1: Main Title
  sheet.mergeCells('A1:J1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'BẢNG KIỂM KÊ & QUẢN LÝ LINH KIỆN DỰ PHÒNG - NHÓM AUTO 1';
  titleCell.font = {
    name: FONT_NAME,
    size: 14,
    bold: true,
    color: { argb: 'FF0F172A' },
  };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  // Row 2: Subtitle / Summary
  const outCount = items.filter((i) => i.stockStatus === 'out').length;
  const lowCount = items.filter((i) => i.stockStatus === 'low').length;
  const safeCount = items.filter((i) => i.stockStatus === 'safe').length;
  sheet.mergeCells('A2:J2');
  const subtitleCell = sheet.getCell('A2');
  subtitleCell.value = `Ngày xuất: ${formatDateVi(exportDateIso)}   |   Tổng mã: ${items.length}   |   Đủ hàng: ${safeCount}   |   Sắp hết: ${lowCount}   |   Hết hàng: ${outCount}`;
  subtitleCell.font = {
    name: FONT_NAME,
    size: 11,
    italic: true,
    color: { argb: 'FF334155' },
  };
  subtitleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 20;

  // Row 3: Blank spacer
  sheet.getRow(3).height = 8;

  // Row 4: Column Headers
  const headers = [
    'STT',
    'Mã linh kiện',
    'Tên linh kiện (Việt - Trung)',
    'Quy cách',
    'Vị trí tủ/kệ',
    'Đơn vị',
    'Tồn thực tế',
    'Định mức tối thiểu',
    'Trạng thái',
    'Link mua bổ sung',
  ];
  const headerRow = sheet.getRow(4);
  headerRow.height = 28;
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = {
      name: FONT_NAME,
      size: 11,
      bold: true,
      color: { argb: 'FF000000' },
    };
    cell.fill = SPARE_HEADER_FILL;
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BLACK_BORDER;
  });

  // Data Rows starting at Row 5
  items.forEach((item, idx) => {
    const rowIndex = 5 + idx;
    const row = sheet.getRow(rowIndex);
    const bilingualName = item.nameCn
      ? `${item.name}\n${item.nameCn}`
      : item.name;
    const statusLabel = getSparePartStatusLabel(item);
    const safeUrl = sanitizeSafeHttpUrl(item.supplierLink);

    const values: Array<string | number> = [
      idx + 1,
      item.partCode,
      bilingualName,
      item.specCode || '',
      item.location || '',
      item.unit || 'PCS',
      item.quantity,
      item.minStock,
      statusLabel,
      safeUrl || '',
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.font = {
        name: FONT_NAME,
        size: 11,
        color: { argb: 'FF000000' },
      };
      cell.border = THIN_BLACK_BORDER;
      cell.alignment = {
        vertical: 'middle',
        wrapText: true,
        horizontal:
          colIdx === 0 || colIdx === 1 || colIdx === 5 || colIdx === 8
            ? 'center'
            : colIdx === 6 || colIdx === 7
            ? 'right'
            : 'left',
      };

      if (colIdx === 9 && safeUrl) {
        cell.value = {
          text: safeUrl,
          hyperlink: safeUrl,
          tooltip: 'Mở link mua bổ sung',
        };
        cell.font = {
          name: FONT_NAME,
          size: 10,
          color: { argb: 'FF1D4ED8' },
          underline: true,
        };
      } else {
        cell.value = val;
      }

      if (colIdx === 6 || colIdx === 7) {
        cell.font = {
          name: FONT_NAME,
          size: 11,
          bold: colIdx === 6,
          color: {
            argb:
              colIdx === 6
                ? getSparePartStatusColor(statusLabel)
                : 'FF000000',
          },
        };
      }

      if (colIdx === 8) {
        cell.font = {
          name: FONT_NAME,
          size: 11,
          bold: true,
          color: { argb: getSparePartStatusColor(statusLabel) },
        };
      }
    });

    row.height = item.nameCn ? 34 : 24;
  });

  // Footer Summary Row
  const footerRowIdx = 5 + items.length;
  const footerRow = sheet.getRow(footerRowIdx);
  footerRow.height = 24;
  sheet.mergeCells(`A${footerRowIdx}:F${footerRowIdx}`);
  const totalLabelCell = footerRow.getCell(1);
  totalLabelCell.value = `Tổng cộng: ${items.length} mã linh kiện`;
  totalLabelCell.font = { name: FONT_NAME, size: 11, bold: true };
  totalLabelCell.alignment = { horizontal: 'right', vertical: 'middle' };

  const totalQty =
    Math.round(items.reduce((sum, item) => sum + item.quantity, 0) * 100) / 100;
  const totalQtyCell = footerRow.getCell(7);
  totalQtyCell.value = totalQty;
  totalQtyCell.font = { name: FONT_NAME, size: 11, bold: true };
  totalQtyCell.alignment = { horizontal: 'right', vertical: 'middle' };

  for (let c = 1; c <= 10; c += 1) {
    const cell = footerRow.getCell(c);
    cell.border = THIN_BLACK_BORDER;
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF8FAFC' },
    };
  }

  return await workbook.xlsx.writeBuffer();
}

function populateOvertimeDailyWorksheet(
  sheet: ExcelJS.Worksheet,
  report: DailyOvertimeReport,
  dayMeta: DayReportMeta
) {
  sheet.columns = [
    { key: 'stt', width: 13 },
    { key: 'name', width: 26 },
    { key: 'reason', width: 38 },
    { key: 'start', width: 14 },
    { key: 'end', width: 16 },
    { key: 'hours', width: 15 },
    { key: 'plan', width: 20 },
    { key: 'notes', width: 22 },
  ];

  const styleBlueHeader = (
    cell: ExcelJS.Cell,
    opts?: { color?: string; size?: number; bold?: boolean }
  ) => {
    cell.fill = OVERTIME_BLUE_FILL;
    cell.border = THIN_BLACK_BORDER;
    cell.font = {
      name: FONT_NAME,
      size: opts?.size ?? 11,
      bold: opts?.bold ?? true,
      color: { argb: opts?.color ?? 'FF000000' },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
  };

  // Row 1: Nhóm | TỰ ĐỘNG HOÁ | WEEKDAY | WEEKNUM | Lương (E1:F1) | Tết Đinh Mùi (G1:H1)
  const r1 = sheet.getRow(1);
  r1.height = 24;
  sheet.mergeCells('E1:F1');
  sheet.mergeCells('G1:H1');
  r1.getCell(1).value = 'Nhóm';
  r1.getCell(2).value = 'TỰ ĐỘNG HOÁ';
  r1.getCell(3).value = 'WEEKDAY';
  r1.getCell(4).value = 'WEEKNUM';
  r1.getCell(5).value = 'Lương';
  r1.getCell(7).value = dayMeta.tetTitle || 'Tết Đinh Mùi';
  for (let c = 1; c <= 8; c += 1) {
    styleBlueHeader(r1.getCell(c), {
      color: c === 2 ? 'FFD00000' : 'FF000000',
      size: c === 2 ? 12 : 11,
    });
  }

  // Row 2: Dương lịch | solarDateVi | '' | '' | '' (E2:F2) | '' (G2:H2)
  const r2 = sheet.getRow(2);
  r2.height = 24;
  sheet.mergeCells('E2:F2');
  sheet.mergeCells('G2:H2');
  r2.getCell(1).value = 'Dương lịch';
  r2.getCell(2).value = dayMeta.solarDateVi;
  r2.getCell(3).value = '';
  r2.getCell(4).value = '';
  r2.getCell(5).value = '';
  r2.getCell(7).value = '';
  for (let c = 1; c <= 8; c += 1) {
    styleBlueHeader(r2.getCell(c), {
      color: c === 2 ? 'FFD00000' : 'FF000000',
      size: c === 2 ? 12 : 11,
    });
  }

  // Row 3: Âm Lịch | lunarDateVi | weekdayVi | weeknum | paydayCountdown (E3:F3) | tetCountdown (G3:H3)
  const r3 = sheet.getRow(3);
  r3.height = 24;
  sheet.mergeCells('E3:F3');
  sheet.mergeCells('G3:H3');
  r3.getCell(1).value = 'Âm Lịch';
  r3.getCell(2).value = dayMeta.lunarDateVi || dayMeta.lunarDateStr;
  r3.getCell(3).value = dayMeta.weekdayVi;
  r3.getCell(4).value = dayMeta.weeknum;
  r3.getCell(5).value = dayMeta.paydayCountdown;
  r3.getCell(7).value = dayMeta.tetCountdown;
  for (let c = 1; c <= 8; c += 1) {
    styleBlueHeader(r3.getCell(c));
  }

  // Row 4: 8 Standard Column Headers
  const r4 = sheet.getRow(4);
  r4.height = 28;
  const colHeaders = [
    'STT',
    'Danh sách phát sinh giờ công',
    'Lý do phát sinh giờ công',
    'Phát sinh từ',
    'Kết thúc phát sinh',
    'Tổng giờ phát sinh',
    'Kế hoạch hoàn thành',
    'Ghi chú',
  ];
  colHeaders.forEach((title, i) => {
    r4.getCell(i + 1).value = title;
    styleBlueHeader(r4.getCell(i + 1));
  });

  // Body Rows
  const members = report.members || [];
  const reasonText =
    report.reason && report.reason.trim()
      ? report.reason.trim()
      : 'Triển khai công việc tự động hoá theo tiến độ';
  const isWeekendMode = dayMeta.isSunday || report.dayType === 'Cuối tuần';
  const fallbackStart = isWeekendMode ? '07h30' : '16h10';
  const fallbackEnd = isWeekendMode ? '16h10' : '18h10';

  const startRow = 5;
  members.forEach((m, idx) => {
    const rowIdx = startRow + idx;
    const row = sheet.getRow(rowIdx);
    row.height = 24;

    const isFullTime = m.isFullTime || (!m.isAttending && !m.isLeave);
    const isLeave = m.isLeave;
    const effHours = getEffectiveMemberHours(m);
    const endTimeDisplay = m.actualEndTime?.trim()
      ? m.actualEndTime.trim()
      : m.endTime || fallbackEnd;

    // 1. STT
    const c1 = row.getCell(1);
    c1.value = idx + 1;
    c1.alignment = { horizontal: 'center', vertical: 'middle' };

    // 2. Danh sách phát sinh giờ công
    const c2 = row.getCell(2);
    c2.value = m.memberName;
    c2.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    // 3. Lý do (set on first row, merged vertically below)
    const c3 = row.getCell(3);
    if (idx === 0) {
      c3.value = reasonText;
    }
    c3.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    // 4. Phát sinh từ
    const c4 = row.getCell(4);
    c4.value = isLeave ? '—' : m.startTime || fallbackStart;
    c4.alignment = { horizontal: 'center', vertical: 'middle' };

    // 5 & 6. Kết thúc phát sinh & Tổng giờ phát sinh
    const c5 = row.getCell(5);
    const c6 = row.getCell(6);
    if (isFullTime) {
      sheet.mergeCells(`E${rowIdx}:F${rowIdx}`);
      c5.value = 'Full time';
      c5.alignment = { horizontal: 'center', vertical: 'middle' };
    } else if (isLeave) {
      c5.value = 'Nghỉ';
      c5.alignment = { horizontal: 'center', vertical: 'middle' };
      c6.value = '—';
      c6.alignment = { horizontal: 'center', vertical: 'middle' };
    } else {
      c5.value = endTimeDisplay;
      c5.alignment = { horizontal: 'center', vertical: 'middle' };
      c6.value =
        effHours > 0 ? `${effHours}h` : m.hours > 0 ? `${m.hours}h` : '—';
      c6.alignment = { horizontal: 'center', vertical: 'middle' };
    }

    // 7. Kế hoạch hoàn thành
    const c7 = row.getCell(7);
    c7.value = isLeave ? '—' : m.planCompletion || '';
    c7.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    // 8. Ghi chú
    const c8 = row.getCell(8);
    if (isLeave) {
      c8.value = m.notes?.trim() || 'Nghỉ';
    } else {
      c8.value = `${m.notes || ''}${
        m.actualVarianceReason ? ` (${m.actualVarianceReason})` : ''
      }`.trim();
    }
    c8.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    // Apply Times New Roman + full thin black borders
    for (let c = 1; c <= 8; c += 1) {
      const cell = row.getCell(c);
      cell.border = THIN_BLACK_BORDER;
      cell.font = {
        name: FONT_NAME,
        size: 11,
        bold:
          c === 2 ||
          (isFullTime && c === 5) ||
          (isLeave && (c === 5 || c === 8)) ||
          (!isFullTime && !isLeave && c === 6),
        italic: isFullTime && c === 5,
        color: {
          argb:
            isLeave && (c === 5 || c === 8) ? 'FFD00000' : 'FF000000',
        },
      };
    }
  });

  // Vertically merge Column C (Lý do phát sinh giờ công) across all member rows
  if (members.length > 1) {
    sheet.mergeCells(`C${startRow}:C${startRow + members.length - 1}`);
  }
}

export async function buildOvertimeExcelBuffer(options: {
  report: DailyOvertimeReport;
  dayMeta?: DayReportMeta;
  allReports?: Record<string, DailyOvertimeReport>;
  members?: TeamMember[];
  entries?: OvertimeEntry[];
}): Promise<ArrayBuffer> {
  const { report, allReports, members = [] } = options;
  const dayMeta = options.dayMeta ?? computeDayReportMeta(report.date);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TỰ ĐỘNG HOÁ - AUTO 1';
  workbook.created = new Date();

  const dailySheetName = `Ngày ${report.date.slice(8, 10)}-${report.date.slice(5, 7)}`;
  const dailySheet = workbook.addWorksheet(dailySheetName, {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      paperSize: 9,
    },
  });

  populateOvertimeDailyWorksheet(dailySheet, report, dayMeta);

  // Sheet 2: Monthly summary for current month (YYYY-MM)
  const monthPrefix = report.date.slice(0, 7);
  const monthLabel = `${monthPrefix.slice(5, 7)}-${monthPrefix.slice(0, 4)}`;
  const monthlyReportsMap: Record<string, DailyOvertimeReport> = {
    ...(allReports ?? {}),
    [report.date]: report,
  };
  const monthDates = Object.keys(monthlyReportsMap)
    .filter((d) => d.startsWith(monthPrefix))
    .sort();

  if (monthDates.length > 0) {
    const summarySheet = workbook.addWorksheet(`Tổng hợp T${monthLabel}`, {
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        paperSize: 9,
      },
    });

    const resolvedMembers =
      members.length > 0
        ? members.map((m) => ({ id: m.id, name: m.name, role: m.role }))
        : report.members.map((m) => ({
            id: m.memberId,
            name: m.memberName,
            role: m.memberRole,
          }));

    const totalCols = 3 + monthDates.length + 2;
    const lastColLetter = summarySheet.getColumn(totalCols).letter;
    summarySheet.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = summarySheet.getCell('A1');
    titleCell.value = `BẢNG TỔNG HỢP CHẤM CÔNG & TĂNG CA THÁNG ${monthPrefix.slice(5, 7)}/${monthPrefix.slice(0, 4)} - NHÓM TỰ ĐỘNG HOÁ`;
    titleCell.font = { name: FONT_NAME, size: 13, bold: true };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    summarySheet.getRow(1).height = 26;

    const hdrRow = summarySheet.getRow(3);
    hdrRow.height = 26;
    const baseHeaders = ['STT', 'Họ và tên', 'Vai trò'];
    baseHeaders.forEach((h, i) => {
      const cell = hdrRow.getCell(i + 1);
      cell.value = h;
      cell.fill = OVERTIME_BLUE_FILL;
      cell.border = THIN_BLACK_BORDER;
      cell.font = { name: FONT_NAME, size: 11, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    monthDates.forEach((d, i) => {
      const cell = hdrRow.getCell(4 + i);
      cell.value = d.slice(8, 10) + '/' + d.slice(5, 7);
      cell.fill = OVERTIME_BLUE_FILL;
      cell.border = THIN_BLACK_BORDER;
      cell.font = { name: FONT_NAME, size: 10, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      summarySheet.getColumn(4 + i).width = 9;
    });

    const totalHrsHeader = hdrRow.getCell(4 + monthDates.length);
    totalHrsHeader.value = 'Tổng giờ OT';
    totalHrsHeader.fill = OVERTIME_BLUE_FILL;
    totalHrsHeader.border = THIN_BLACK_BORDER;
    totalHrsHeader.font = { name: FONT_NAME, size: 11, bold: true };
    totalHrsHeader.alignment = { horizontal: 'center', vertical: 'middle' };

    const leaveDaysHeader = hdrRow.getCell(5 + monthDates.length);
    leaveDaysHeader.value = 'Ngày nghỉ';
    leaveDaysHeader.fill = OVERTIME_BLUE_FILL;
    leaveDaysHeader.border = THIN_BLACK_BORDER;
    leaveDaysHeader.font = { name: FONT_NAME, size: 11, bold: true };
    leaveDaysHeader.alignment = { horizontal: 'center', vertical: 'middle' };

    summarySheet.getColumn(1).width = 7;
    summarySheet.getColumn(2).width = 24;
    summarySheet.getColumn(3).width = 18;
    summarySheet.getColumn(4 + monthDates.length).width = 14;
    summarySheet.getColumn(5 + monthDates.length).width = 12;

    resolvedMembers.forEach((mem, idx) => {
      const row = summarySheet.getRow(4 + idx);
      row.height = 22;
      row.getCell(1).value = idx + 1;
      row.getCell(2).value = mem.name;
      row.getCell(3).value = mem.role || '';

      let sumHours = 0;
      let leaveDays = 0;

      monthDates.forEach((d, dIdx) => {
        const rep = monthlyReportsMap[d];
        const mRow = rep?.members.find((x) => x.memberId === mem.id);
        const cell = row.getCell(4 + dIdx);
        if (!mRow) {
          cell.value = '';
        } else if (mRow.isLeave) {
          cell.value = 'Nghỉ';
          leaveDays += 1;
        } else if (mRow.isFullTime) {
          cell.value = 'FT';
        } else if (mRow.isAttending) {
          const hrs = getEffectiveMemberHours(mRow);
          sumHours += hrs;
          cell.value = hrs > 0 ? hrs : '';
        } else {
          cell.value = '';
        }
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.font = {
          name: FONT_NAME,
          size: 10,
          color: { argb: mRow?.isLeave ? 'FFD00000' : 'FF000000' },
          bold: Boolean(mRow?.isLeave),
        };
        cell.border = THIN_BLACK_BORDER;
      });

      const sumCell = row.getCell(4 + monthDates.length);
      sumCell.value = Math.round(sumHours * 100) / 100;
      sumCell.alignment = { horizontal: 'right', vertical: 'middle' };
      sumCell.font = { name: FONT_NAME, size: 11, bold: true };
      sumCell.border = THIN_BLACK_BORDER;

      const leaveCell = row.getCell(5 + monthDates.length);
      leaveCell.value = leaveDays;
      leaveCell.alignment = { horizontal: 'center', vertical: 'middle' };
      leaveCell.font = { name: FONT_NAME, size: 11 };
      leaveCell.border = THIN_BLACK_BORDER;

      for (let c = 1; c <= 3; c += 1) {
        const cell = row.getCell(c);
        cell.border = THIN_BLACK_BORDER;
        cell.font = { name: FONT_NAME, size: 11, bold: c === 2 };
        cell.alignment = {
          horizontal: c === 1 ? 'center' : 'left',
          vertical: 'middle',
        };
      }
    });
  }

  return await workbook.xlsx.writeBuffer();
}

function triggerXlsxDownload(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadSparePartsInventoryExcel(
  items: SparePartViewItem[],
  exportDateIso: string = getTodayIsoDate()
): Promise<string> {
  const buffer = await buildSparePartsExcelBuffer(items, exportDateIso);
  const filename = `Ton_kho_linh_kien_du_phong_AUTO1_${exportDateIso}.xlsx`;
  triggerXlsxDownload(buffer, filename);
  return filename;
}

export async function downloadOvertimeExcel(options: {
  report: DailyOvertimeReport;
  dayMeta?: DayReportMeta;
  allReports?: Record<string, DailyOvertimeReport>;
  members?: TeamMember[];
  entries?: OvertimeEntry[];
}): Promise<string> {
  const buffer = await buildOvertimeExcelBuffer(options);
  const dateStr = options.report.date || getTodayIsoDate();
  const filename = `Bao_cao_tang_ca_AUTO1_${dateStr}.xlsx`;
  triggerXlsxDownload(buffer, filename);
  return filename;
}
