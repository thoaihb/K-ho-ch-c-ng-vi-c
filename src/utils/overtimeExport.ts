import ExcelJS from 'exceljs';
import html2canvas from 'html2canvas';
import { toPng } from 'html-to-image';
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
 * Render overtime table element to a clean, crisp Canvas with Times New Roman
 * and accurate layout without scroll clipping or margin offset.
 * Places temporary container inside the viewport (fixed top: 0 left: 0 z-index: -1 opacity: 1)
 * and captures clone directly with html2canvas and toPng fallback.
 */
export async function renderOvertimeElementToCanvas(
  element: HTMLElement
): Promise<HTMLCanvasElement> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('renderOvertimeElementToCanvas requires a browser DOM environment.');
  }

  // 1. Wait for document fonts to load completely before capturing (with 300ms safety timeout)
  if ('fonts' in document && (document as unknown as { fonts?: { ready: Promise<void> } }).fonts?.ready) {
    try {
      await Promise.race([
        (document as unknown as { fonts: { ready: Promise<void> } }).fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 300)),
      ]);
    } catch {
      // Ignore font readiness errors
    }
  }

  // 2. Container tạm nằm trong vùng hiển thị: position: fixed; top: 0; left: 0; z-index: -1; opacity: 1; background: #ffffff; padding: 20px; width: fit-content; pointer-events: none;
  const wrapper = document.createElement('div');
  wrapper.style.position = 'fixed';
  wrapper.style.top = '0';
  wrapper.style.left = '0';
  wrapper.style.zIndex = '-1';
  wrapper.style.opacity = '1';
  wrapper.style.backgroundColor = '#ffffff';
  wrapper.style.padding = '20px';
  wrapper.style.width = 'fit-content';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.overflow = 'visible';

  // 3. Clone target element với đầy đủ thuộc tính hiển thị
  const clone = element.cloneNode(true) as HTMLElement;
  clone.id = 'cloned-overtime-export-root';
  clone.style.margin = '0';
  clone.style.padding = '0';
  clone.style.maxWidth = 'none';
  clone.style.transform = 'none';
  clone.style.boxShadow = 'none';
  clone.style.width = 'fit-content';
  clone.style.overflow = 'visible';
  clone.style.overflowX = 'visible';
  clone.style.color = '#000000';
  clone.style.opacity = '1';
  clone.style.visibility = 'visible';
  clone.style.fontFamily = '"Times New Roman", Times, serif';

  // Gỡ bỏ bất kỳ overflow-x: auto nào trên toàn bộ phần tử con, giữ nguyên cấu trúc table
  clone.querySelectorAll('*').forEach((el) => {
    const htmlEl = el as HTMLElement;
    if (htmlEl.style) {
      if (htmlEl.style.overflowX === 'auto' || htmlEl.style.overflow === 'auto') {
        htmlEl.style.overflowX = 'visible';
        htmlEl.style.overflow = 'visible';
      }
    }
  });

  // Force Times New Roman, màu chữ, visibility cho bảng và toàn bộ các phần tử con
  const styleTag = document.createElement('style');
  styleTag.textContent = `
    #cloned-overtime-export-root,
    #cloned-overtime-export-root table,
    #cloned-overtime-export-root tr,
    #cloned-overtime-export-root td,
    #cloned-overtime-export-root th,
    #cloned-overtime-export-root span,
    #cloned-overtime-export-root div {
      font-family: "Times New Roman", Times, serif !important;
      letter-spacing: normal !important;
      line-height: 1.35 !important;
      font-variant-ligatures: none !important;
      -webkit-font-smoothing: antialiased !important;
      box-sizing: border-box !important;
      visibility: visible !important;
      opacity: 1 !important;
    }
  `;
  clone.appendChild(styleTag);
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  try {
    // Chờ 80ms để trình duyệt hoàn tất render layout DOM
    await new Promise((resolve) => setTimeout(resolve, 80));

    try {
      // Gọi html2canvas trực tiếp trên phần tử bảng clone
      const canvas = await html2canvas(clone, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false,
      });
      return canvas;
    } catch (h2cError) {
      console.warn('html2canvas gặp lỗi, tự động chuyển sang html-to-image toPng fallback:', h2cError);
      // Fallback bằng html-to-image với skipFonts: true để tránh lỗi cssRules và oklch màu Tailwind
      const dataUrl = await toPng(clone, {
        skipFonts: true,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
      });

      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Không thể tải dữ liệu ảnh fallback'));
        img.src = dataUrl;
      });

      const fallbackCanvas = document.createElement('canvas');
      fallbackCanvas.width = img.naturalWidth || img.width;
      fallbackCanvas.height = img.naturalHeight || img.height;
      const ctx = fallbackCanvas.getContext('2d');
      if (!ctx) throw new Error('Không thể khởi tạo 2d canvas context');
      ctx.drawImage(img, 0, 0);
      return fallbackCanvas;
    }
  } finally {
    // Xóa container tạm ngay trong khối finally sau khi chụp xong để không ảnh hưởng giao diện chính
    if (document.body.contains(wrapper)) {
      document.body.removeChild(wrapper);
    }
  }
}

/**
 * Capture HTMLElement as high-resolution PNG image and trigger direct download
 */
export async function downloadOvertimeImage(
  element: HTMLElement,
  filename = 'Bao-cao-tang-ca.png'
): Promise<void> {
  const canvas = await renderOvertimeElementToCanvas(element);
  const dataUrl = canvas.toDataURL('image/png');

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (document.body.contains(a)) {
      document.body.removeChild(a);
    }
  }, 100);
}

export interface CopyImageResult {
  success: boolean;
  dataUrl?: string;
  error?: string;
}

/**
 * Copy HTMLElement directly to system clipboard as image/png.
 * Follows a 2-step flow:
 * Step 1: Render high-resolution canvas with Times New Roman and generate dataUrl & Blob.
 * Step 2: Attempt navigator.clipboard.write. If blocked by iframe or browser permissions,
 * returns { success: false, dataUrl } so the UI can download automatically and notify the user.
 */
export async function copyOvertimeImageToClipboard(
  element: HTMLElement,
  _filename = 'Bao-cao-tang-ca.png'
): Promise<CopyImageResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { success: false, error: 'Yêu cầu môi trường trình duyệt' };
  }

  try {
    // Bước 1: Nhân bản bảng (căn giữa, Times New Roman, đủ chiều rộng) & chụp ra dataUrl / Blob
    const canvas = await renderOvertimeElementToCanvas(element);
    const dataUrl = canvas.toDataURL('image/png');

    const blob: Blob | null = await new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/png');
    });

    if (!blob) {
      return { success: false, dataUrl, error: 'Không tạo được Blob ảnh từ canvas' };
    }

    // Bước 2: Thử gọi navigator.clipboard.write
    if (typeof ClipboardItem !== 'undefined' && navigator?.clipboard?.write) {
      try {
        const item = new ClipboardItem({ 'image/png': blob });
        await navigator.clipboard.write([item]);
        return { success: true, dataUrl };
      } catch (clipErr) {
        // Trình duyệt / iframe AI Studio chặn quyền clipboard-write
        console.warn('navigator.clipboard.write bị chặn bởi môi trường iframe:', clipErr);
        return {
          success: false,
          dataUrl,
          error: clipErr instanceof Error ? clipErr.name || clipErr.message : String(clipErr),
        };
      }
    }

    return {
      success: false,
      dataUrl,
      error: 'ClipboardItem không được hỗ trợ trên trình duyệt này',
    };
  } catch (err) {
    console.error('Lỗi khi render ảnh tăng ca:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}


