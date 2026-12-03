import ExcelJS from 'exceljs';
import { toBlob, toPng } from 'html-to-image';
import { DailyOvertimeReport, getEffectiveMemberHours } from '../types/overtimeReport';
import { calculateElapsedHours, computeDayReportMeta } from './lunarDate';

/**
 * Trigger browser file download from Blob
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}

const HEADER_BG_COLOR = 'FFB4C6E7'; // Soft blue from screenshot (#B4C6E7)
const BLACK_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } },
};

/**
 * Export daily overtime report to Excel .xlsx strictly matching template styling:
 * - Header block with #B4C6E7 background
 * - Bold red text for 'TỰ ĐỘNG HOÁ' and solar date
 * - Merged reason cell spanning across all member rows
 * - Merged 'Full time' cell for Bùi Văn Thoại
 * - Distinct thin black borders on all cells
 */
export async function exportOvertimeToExcel(
  report: DailyOvertimeReport,
  teamName = 'TỰ ĐỘNG HOÁ'
): Promise<void> {
  const meta = report.meta || computeDayReportMeta(report.date);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Hệ thống Quản lý Tự Động Hoá';
  wb.created = new Date();

  const ws = wb.addWorksheet('Báo Cáo Tăng Ca', {
    views: [{ showGridLines: true }],
  });

  // Column definitions (A to H)
  ws.columns = [
    { key: 'colA', width: 8 }, // STT
    { key: 'colB', width: 26 }, // Danh sách phát sinh giờ công
    { key: 'colC', width: 38 }, // Lý do phát sinh giờ công
    { key: 'colD', width: 14 }, // Phát sinh từ
    { key: 'colE', width: 16 }, // Kết thúc phát sinh
    { key: 'colF', width: 16 }, // Tổng giờ phát sinh
    { key: 'colG', width: 22 }, // Kế hoạch hoàn thành
    { key: 'colH', width: 22 }, // Ghi chú
  ];

  // Helper to format a cell with standard header style
  const styleHeaderCell = (
    cell: ExcelJS.Cell,
    options: {
      bold?: boolean;
      color?: string;
      align?: 'center' | 'left' | 'right';
      size?: number;
    } = {}
  ) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: HEADER_BG_COLOR },
    };
    cell.font = {
      name: 'Arial',
      size: options.size ?? 10.5,
      bold: options.bold ?? true,
      color: { argb: options.color ?? 'FF000000' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: options.align ?? 'center',
      wrapText: true,
    };
    cell.border = BLACK_BORDER;
  };

  // Helper for regular data cell
  const styleDataCell = (
    cell: ExcelJS.Cell,
    options: {
      bold?: boolean;
      color?: string;
      align?: 'center' | 'left' | 'right';
      size?: number;
      fill?: string;
    } = {}
  ) => {
    if (options.fill) {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: options.fill },
      };
    }
    cell.font = {
      name: 'Arial',
      size: options.size ?? 10,
      bold: options.bold ?? false,
      color: { argb: options.color ?? 'FF000000' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: options.align ?? 'center',
      wrapText: true,
    };
    cell.border = BLACK_BORDER;
  };

  // ROW 1:
  // Col A: Nhóm | Col B: TỰ ĐỘNG HOÁ (Red bold) | Col C: WEEKDAY | Col D: WEEKNUM | Col E: Lương | Col F: (blank) | Col G-H: Tết ...
  const r1 = ws.getRow(1);
  r1.height = 24;
  r1.getCell(1).value = 'Nhóm';
  styleHeaderCell(r1.getCell(1));

  r1.getCell(2).value = teamName;
  styleHeaderCell(r1.getCell(2), { bold: true, color: 'FFC00000', size: 12 });

  r1.getCell(3).value = 'WEEKDAY';
  styleHeaderCell(r1.getCell(3));

  r1.getCell(4).value = 'WEEKNUM';
  styleHeaderCell(r1.getCell(4));

  r1.getCell(5).value = 'Lương';
  styleHeaderCell(r1.getCell(5));

  r1.getCell(6).value = '';
  styleHeaderCell(r1.getCell(6));

  r1.getCell(7).value = meta.tetTitle;
  styleHeaderCell(r1.getCell(7));

  r1.getCell(8).value = '';
  styleHeaderCell(r1.getCell(8));
  ws.mergeCells('G1:H2');

  // ROW 2:
  // Col A: Dương lịch | Col B: 03/12/2026 (Red bold)
  const r2 = ws.getRow(2);
  r2.height = 24;
  r2.getCell(1).value = 'Dương lịch';
  styleHeaderCell(r2.getCell(1));

  r2.getCell(2).value = meta.solarDateVi;
  styleHeaderCell(r2.getCell(2), { bold: true, color: 'FFC00000', size: 11 });

  r2.getCell(3).value = '';
  styleHeaderCell(r2.getCell(3));
  ws.mergeCells('C1:C2');

  r2.getCell(4).value = '';
  styleHeaderCell(r2.getCell(4));
  ws.mergeCells('D1:D2');

  r2.getCell(5).value = '';
  styleHeaderCell(r2.getCell(5));
  ws.mergeCells('E1:E2');

  r2.getCell(6).value = '';
  styleHeaderCell(r2.getCell(6));
  ws.mergeCells('F1:F2');

  // ROW 3:
  // Col A: Âm Lịch | Col B: 25/10/2026 | Col C: Thứ Năm | Col D: W49 | Col E: 12d | Col F: (blank) | Col G-H: 65d
  const r3 = ws.getRow(3);
  r3.height = 24;
  r3.getCell(1).value = 'Âm Lịch';
  styleHeaderCell(r3.getCell(1));

  r3.getCell(2).value = meta.lunarDateVi;
  styleHeaderCell(r3.getCell(2), { bold: false });

  r3.getCell(3).value = meta.weekdayVi;
  styleHeaderCell(r3.getCell(3), { bold: true });

  r3.getCell(4).value = meta.weeknum;
  styleHeaderCell(r3.getCell(4), { bold: true });

  r3.getCell(5).value = meta.paydayCountdown;
  styleHeaderCell(r3.getCell(5), { bold: true });

  r3.getCell(6).value = '';
  styleHeaderCell(r3.getCell(6));

  r3.getCell(7).value = meta.tetCountdown;
  styleHeaderCell(r3.getCell(7), { bold: true });

  r3.getCell(8).value = '';
  styleHeaderCell(r3.getCell(8));
  ws.mergeCells('G3:H3');

  // ROW 4: Table Headers
  const r4 = ws.getRow(4);
  r4.height = 32;
  const tableHeaders = [
    'STT',
    'Danh sách phát sinh giờ công',
    'Lý do phát sinh giờ công',
    'Phát sinh từ',
    'Kết thúc phát sinh',
    'Tổng giờ phát sinh',
    'Kế hoạch hoàn thành',
    'Ghi chú',
  ];
  tableHeaders.forEach((title, idx) => {
    const cell = r4.getCell(idx + 1);
    cell.value = title;
    styleDataCell(cell, { bold: true, size: 10.5 });
  });

  // DATA ROWS (Row 5 onwards)
  const activeMembers = report.members.filter((m) => m.isAttending || m.isLeave);
  const displayMembers =
    activeMembers.length > 0
      ? activeMembers
      : report.members.slice(0, 1); // at least 1 row

  const startRow = 5;
  const endRow = startRow + displayMembers.length - 1;

  displayMembers.forEach((member, i) => {
    const rowNum = startRow + i;
    const row = ws.getRow(rowNum);
    row.height = 38;

    // Col A: STT
    row.getCell(1).value = i + 1;
    styleDataCell(row.getCell(1));

    // Col B: Member name
    row.getCell(2).value = member.memberName;
    styleDataCell(row.getCell(2), { bold: member.isFullTime });

    // Col C: Reason (value will be set on the first row, then merged)
    if (i === 0) {
      row.getCell(3).value = report.reason || 'Lắp ráp, cài đặt & kiểm tra máy tự động';
    }
    styleDataCell(row.getCell(3), { align: 'left' });

    // Col D: Start time
    row.getCell(4).value = member.isLeave ? '—' : member.startTime || '16h10';
    styleDataCell(row.getCell(4));

    // Col E & F: End time & Total hours (or merged Full time / Nghỉ)
    if (member.isLeave) {
      row.getCell(5).value = 'Nghỉ';
      styleDataCell(row.getCell(5), { bold: true, color: 'FFDC2626' });
      row.getCell(6).value = '—';
      styleDataCell(row.getCell(6), { color: 'FF6B7280' });
    } else if (member.isFullTime) {
      row.getCell(5).value = 'Full time';
      styleDataCell(row.getCell(5), { bold: true, color: 'FF1E293B' });
      row.getCell(6).value = '';
      styleDataCell(row.getCell(6));
      ws.mergeCells(`E${rowNum}:F${rowNum}`);
    } else {
      const displayEndTime = member.actualEndTime || member.endTime || '18h10';
      row.getCell(5).value = displayEndTime;
      styleDataCell(row.getCell(5));

      const effectiveHours = getEffectiveMemberHours(member);

      row.getCell(6).value = effectiveHours > 0 ? `${effectiveHours}h` : '—';
      styleDataCell(row.getCell(6), { bold: true });
    }

    // Col G: Plan
    row.getCell(7).value = member.planCompletion || '';
    styleDataCell(row.getCell(7), { align: 'left' });

    // Col H: Notes
    const actualNote = member.actualVarianceReason ? ` (TT: ${member.actualVarianceReason})` : '';
    const notes = (member.notes || (member.isLeave ? 'Báo nghỉ' : '')) + actualNote;
    row.getCell(8).value = notes;
    styleDataCell(row.getCell(8), { align: 'left' });
  });

  // Merge Column C (Lý do phát sinh giờ công) across all data rows
  if (displayMembers.length > 1) {
    ws.mergeCells(`C${startRow}:C${endRow}`);
  }

  // Generate Excel buffer
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const safeDateStr = meta.solarDate.replace(/-/g, '_');
  downloadBlob(blob, `Bao_cao_tang_ca_${safeDateStr}.xlsx`);
}

/**
 * Capture HTMLElement as high-resolution PNG image and trigger direct download
 */
export async function downloadOvertimeImage(
  element: HTMLElement,
  filename = 'Bao-cao-tang-ca.png'
): Promise<void> {
  const dataUrl = await toPng(element, {
    pixelRatio: 2.5,
    backgroundColor: '#FFFFFF',
    cacheBust: true,
  });

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => document.body.removeChild(a), 100);
}

/**
 * Copy HTMLElement directly to system clipboard as image/png
 */
export async function copyOvertimeImageToClipboard(
  element: HTMLElement
): Promise<boolean> {
  try {
    const blob = await toBlob(element, {
      pixelRatio: 2.5,
      backgroundColor: '#FFFFFF',
      cacheBust: true,
    });

    if (!blob) return false;

    if (navigator?.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      const item = new ClipboardItem({ 'image/png': blob });
      await navigator.clipboard.write([item]);
      return true;
    }
    return false;
  } catch (err) {
    console.error('Failed to copy image to clipboard:', err);
    return false;
  }
}
