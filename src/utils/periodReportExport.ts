import ExcelJS from 'exceljs';
import { toCanvas } from 'html-to-image';
import html2canvas from 'html2canvas';
import PptxGenJS from 'pptxgenjs';
import {
  MachineProject,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { formatDisplayDate } from './dateFormat';
import { findMachineForRecord } from './machines';
import {
  DailyReportData,
  PeriodReportData,
  ReportSharedFilters,
  formatDailyCompletedBadge,
  formatProgressReportFilename,
  formatTaskTimelinessBadgeText,
  getDailyInProgressPriority,
  getShortMemberName,
} from './progressReports';
import { getTaskAssignees } from './rbac';
import { clampProgress } from './workplan';

export interface CapturedChartImage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface PeriodChartImages {
  kpiRow?: CapturedChartImage;
  plannedVsCompleted?: CapturedChartImage;
  statusDonut?: CapturedChartImage;
  memberWorkload?: CapturedChartImage;
}

export interface PeriodDetailColumnDef {
  key:
    | 'stt'
    | 'machine'
    | 'line'
    | 'content'
    | 'assignee'
    | 'targetDate'
    | 'status'
    | 'progress'
    | 'notes';
  label: string;
  excelWidth: number;
  pptxWidth: number; // inches in 16:9 (total = 9.3 in)
  align: 'center' | 'left';
}

export interface PeriodDetailRowData {
  stt: number;
  sectionTag: 'in_period' | 'carry_over';
  machineText: string;
  lineText: string;
  contentText: string;
  assigneeText: string;
  targetDateText: string;
  statusLabel: string;
  statusTone: 'emerald' | 'rose' | 'amber' | 'blue' | 'slate';
  progressText: string;
  notesText: string;
}

const NAVY_ARGB = 'FF1E3A8A';
const NAVY_HEX = '1E3A8A';
const SLATE_DARK_HEX = '0F172A';
const SLATE_MUTED_HEX = '475569';
const BORDER_ARGB = 'FFCBD5E1';
const BORDER_HEX = 'CBD5E1';
const CANVAS_HEX = 'F8FAFC';
const SUB_FILL_ARGB = 'FFEFF6FF';
const SECTION_CARRY_ARGB = 'FFFFF7ED';
const FONT_EXCEL = 'Times New Roman';
const FONT_PPTX = 'Malgun Gothic';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER_ARGB } },
  left: { style: 'thin', color: { argb: BORDER_ARGB } },
  bottom: { style: 'thin', color: { argb: BORDER_ARGB } },
  right: { style: 'thin', color: { argb: BORDER_ARGB } },
};

// =============================================================================
// Pure Column & Row Builders (shared across Excel, PPTX & unit tests)
// =============================================================================

export function buildPeriodDetailColumns(
  includeAssignee: boolean
): PeriodDetailColumnDef[] {
  if (includeAssignee) {
    return [
      { key: 'stt', label: 'STT', excelWidth: 6, pptxWidth: 0.42, align: 'center' },
      { key: 'machine', label: 'Máy / Dự án', excelWidth: 22, pptxWidth: 1.25, align: 'left' },
      { key: 'line', label: 'LINE', excelWidth: 13, pptxWidth: 0.78, align: 'center' },
      { key: 'content', label: 'Nội dung công việc', excelWidth: 36, pptxWidth: 2.0, align: 'left' },
      { key: 'assignee', label: 'Người đảm nhận', excelWidth: 20, pptxWidth: 1.15, align: 'left' },
      { key: 'targetDate', label: 'Hạn hoàn thành', excelWidth: 14, pptxWidth: 0.85, align: 'center' },
      { key: 'status', label: 'Trạng thái', excelWidth: 26, pptxWidth: 1.25, align: 'center' },
      { key: 'progress', label: 'Tiến độ', excelWidth: 10, pptxWidth: 0.62, align: 'center' },
      { key: 'notes', label: 'Ghi chú', excelWidth: 26, pptxWidth: 0.98, align: 'left' },
    ];
  }
  return [
    { key: 'stt', label: 'STT', excelWidth: 6, pptxWidth: 0.45, align: 'center' },
    { key: 'machine', label: 'Máy / Dự án', excelWidth: 24, pptxWidth: 1.4, align: 'left' },
    { key: 'line', label: 'LINE', excelWidth: 14, pptxWidth: 0.85, align: 'center' },
    { key: 'content', label: 'Nội dung công việc', excelWidth: 44, pptxWidth: 2.55, align: 'left' },
    { key: 'targetDate', label: 'Hạn hoàn thành', excelWidth: 15, pptxWidth: 0.95, align: 'center' },
    { key: 'status', label: 'Trạng thái', excelWidth: 28, pptxWidth: 1.35, align: 'center' },
    { key: 'progress', label: 'Tiến độ', excelWidth: 10, pptxWidth: 0.65, align: 'center' },
    { key: 'notes', label: 'Ghi chú', excelWidth: 30, pptxWidth: 1.1, align: 'left' },
  ];
}

export function buildPeriodDetailRows(params: {
  period: PeriodReportData;
  machines: MachineProject[];
  members: TeamMember[];
  refDateIso: string;
}): PeriodDetailRowData[] {
  const seen = new Set<string>();
  const rows: PeriodDetailRowData[] = [];
  let stt = 1;

  const pushTask = (task: WorkTask, sectionTag: 'in_period' | 'carry_over') => {
    if (seen.has(task.id)) return;
    seen.add(task.id);
    const mac = findMachineForRecord(params.machines, task.machineId, '');
    const assignees = getTaskAssignees(task, params.members)
      .map((m) => getShortMemberName(m.name))
      .join(', ');
    const badge = formatTaskTimelinessBadgeText(task, params.refDateIso);
    const contentText = task.detailContent
      ? `${task.mainContent}\n${task.detailContent}`
      : task.mainContent;
    rows.push({
      stt: stt++,
      sectionTag,
      machineText: mac ? `${mac.code} - ${mac.name}` : '—',
      lineText: mac?.line || '—',
      contentText,
      assigneeText: assignees || '—',
      targetDateText: task.targetDate ? formatDisplayDate(task.targetDate) : '—',
      statusLabel: badge.label,
      statusTone: badge.tone,
      progressText: `${clampProgress(task.progress)}%`,
      notesText: (task.notes || '').trim(),
    });
  };

  for (const t of params.period.tasksInPeriod) {
    pushTask(t, 'in_period');
  }
  for (const t of params.period.carryOverTasks) {
    pushTask(t, 'carry_over');
  }
  return rows;
}

export function paginateRows<T>(items: T[], pageSize: number): T[][] {
  if (items.length === 0) return [];
  const safeSize = Math.max(1, pageSize);
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    pages.push(items.slice(i, i + safeSize));
  }
  return pages;
}

export function fitImageInsideBox(
  imgWidth: number,
  imgHeight: number,
  boxWidth: number,
  boxHeight: number
): { width: number; height: number; offsetX: number; offsetY: number } {
  const safeW = imgWidth > 0 ? imgWidth : 1;
  const safeH = imgHeight > 0 ? imgHeight : 1;
  const ratio = Math.min(boxWidth / safeW, boxHeight / safeH);
  const width = safeW * ratio;
  const height = safeH * ratio;
  return {
    width,
    height,
    offsetX: (boxWidth - width) / 2,
    offsetY: (boxHeight - height) / 2,
  };
}

// =============================================================================
// High-DPI DOM Capture Helper (Recharts + Tailwind v4 oklch safe)
// =============================================================================

export async function waitForChartsPaint(delayMs = 140): Promise<void> {
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.setTimeout(resolve, delayMs);
      });
    });
  });
}

export async function captureReportElementAsPng(
  element: HTMLElement | null | undefined
): Promise<CapturedChartImage | undefined> {
  if (!element || element.offsetWidth === 0 || element.offsetHeight === 0) {
    return undefined;
  }

  let canvas: HTMLCanvasElement | null = null;

  // Prefer html-to-image (SVG foreignObject handles Tailwind v4 oklch() colors cleanly)
  try {
    const rendered = await toCanvas(element, {
      backgroundColor: '#FFFFFF',
      pixelRatio: 2,
      skipFonts: true,
      fontEmbedCSS: '',
      cacheBust: true,
    });
    if (rendered && rendered.width > 0 && rendered.height > 0) {
      canvas = rendered;
    }
  } catch (err) {
    console.warn('toCanvas fallback to html2canvas for report chart:', err);
  }

  if (!canvas) {
    try {
      const rendered = await html2canvas(element, {
        backgroundColor: '#FFFFFF',
        scale: 2,
        useCORS: true,
        logging: false,
      });
      if (rendered && rendered.width > 0 && rendered.height > 0) {
        canvas = rendered;
      }
    } catch (err) {
      console.warn('html2canvas capture failed for report chart:', err);
      return undefined;
    }
  }

  if (!canvas) return undefined;

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
  };
}

function getBase64FromDataUrl(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
}

function buildFilterSubtitle(
  refDateIso: string,
  filters: ReportSharedFilters,
  includeAssignee: boolean
): string {
  const parts = [
    `Ngày xuất: ${formatDisplayDate(refDateIso)}`,
    `Nhóm: ${filters.teamGroup === 'all' ? 'Tất cả' : filters.teamGroup}`,
    `Trạng thái: ${filters.status === 'all' ? 'Tất cả' : filters.status}`,
    includeAssignee ? 'Có cột Người đảm nhận' : 'Ẩn cột Người đảm nhận',
  ];
  return parts.join('   |   ');
}

function getStatusColorExcel(tone: PeriodDetailRowData['statusTone']): string {
  switch (tone) {
    case 'emerald':
      return 'FF15803D';
    case 'rose':
      return 'FFB91C1C';
    case 'amber':
      return 'FFB45309';
    case 'blue':
      return 'FF1D4ED8';
    default:
      return 'FF334155';
  }
}

function getStatusBgExcel(tone: PeriodDetailRowData['statusTone']): string {
  switch (tone) {
    case 'emerald':
      return 'FFF0FDF4';
    case 'rose':
      return 'FFFEF2F2';
    case 'amber':
      return 'FFFFFBEB';
    case 'blue':
      return 'FFEFF6FF';
    default:
      return 'FFFFFFFF';
  }
}

function getStatusColorHex(tone: PeriodDetailRowData['statusTone']): string {
  switch (tone) {
    case 'emerald':
      return '15803D';
    case 'rose':
      return 'B91C1C';
    case 'amber':
      return 'B45309';
    case 'blue':
      return '1D4ED8';
    default:
      return '334155';
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function truncateText(text: string, maxLen: number): string {
  const clean = (text || '').replace(/\r\n/g, '\n').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1))}…`;
}

// =============================================================================
// ExcelJS Exporter (.xlsx) with Embedded Charts & Optional Assignee Column
// =============================================================================

export async function exportPeriodReportExcelWithCharts(params: {
  period: PeriodReportData;
  machines: MachineProject[];
  members: TeamMember[];
  filters: ReportSharedFilters;
  includeAssignee: boolean;
  charts: PeriodChartImages;
  todayIso: string;
}): Promise<string> {
  const { period, filters, includeAssignee, charts, todayIso } = params;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TỰ ĐỘNG HOÁ - AUTO 1';
  workbook.created = new Date();

  const periodKindLabel = period.mode === 'weekly' ? 'TUẦN' : 'THÁNG';
  const filename = formatProgressReportFilename(period.mode, period.startIso, 'xlsx');

  // ---------------------------------------------------------------------------
  // Sheet 1: TongQuan_BieuDo
  // ---------------------------------------------------------------------------
  const wsSummary = workbook.addWorksheet('TongQuan_BieuDo', {
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
    },
    views: [{ showGridLines: true }],
  });

  // 14 uniform columns (~140 char total width ≈ 1008px at 7.2px/char)
  wsSummary.columns = Array.from({ length: 14 }, () => ({ width: 10.5 }));

  // Row 1: Navy Title Banner
  wsSummary.mergeCells('A1:N1');
  const titleCell = wsSummary.getCell('A1');
  titleCell.value = `BÁO CÁO ${periodKindLabel} — ${period.label}`;
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_ARGB } };
  titleCell.font = {
    name: FONT_EXCEL,
    size: 16,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  wsSummary.getRow(1).height = 34;

  // Row 2: Navy Subtitle Banner
  wsSummary.mergeCells('A2:N2');
  const subCell = wsSummary.getCell('A2');
  subCell.value = buildFilterSubtitle(todayIso, filters, includeAssignee);
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_ARGB } };
  subCell.font = {
    name: FONT_EXCEL,
    size: 10,
    italic: true,
    color: { argb: 'FFDBEAFE' },
  };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  wsSummary.getRow(2).height = 22;

  wsSummary.getRow(3).height = 10;

  // KPI Table Header (Row 4)
  wsSummary.mergeCells('A4:E4');
  wsSummary.mergeCells('F4:H4');
  wsSummary.mergeCells('I4:N4');
  wsSummary.getCell('A4').value = 'CHỈ SỐ KPI TỔNG HỢP';
  wsSummary.getCell('F4').value = 'GIÁ TRỊ';
  wsSummary.getCell('I4').value = 'DIỄN GIẢI / GHI CHÚ';
  for (let col = 1; col <= 14; col++) {
    const c = wsSummary.getCell(4, col);
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_ARGB } };
    c.font = { name: FONT_EXCEL, size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = THIN_BORDER;
  }
  wsSummary.getRow(4).height = 24;

  const kpiRows: Array<{ label: string; value: string; note: string; color: string }> = [
    {
      label: 'Tổng hạng mục phát sinh',
      value: `${period.kpi.totalTasks}`,
      note: `${period.kpi.completedTasks} việc đã hoàn thành · ${formatDisplayDate(period.startIso)} - ${formatDisplayDate(period.endIso)}`,
      color: 'FF0F172A',
    },
    {
      label: 'Tỷ lệ hoàn thành đúng hạn',
      value: `${period.kpi.onTimeRatePct}%`,
      note: `${period.kpi.onTimeCompleted}/${period.kpi.completedTasks} việc xong đúng hạn`,
      color: 'FF15803D',
    },
    {
      label: 'Trễ hạn / Hoàn thành trễ',
      value: `${period.kpi.lateOrOverdueTotal}`,
      note: `${period.kpi.activeOverdueCount} việc đang trễ · ${period.kpi.completedLateCount} việc xong trễ`,
      color: 'FFB91C1C',
    },
    {
      label: 'Tổng giờ tăng ca & Sự cố',
      value: `${period.kpi.totalOvertimeHours}h / ${period.kpi.totalIncidents} sự cố`,
      note: `${period.overtimeInPeriod.length} lượt chấm tăng ca trong kỳ`,
      color: 'FFB45309',
    },
  ];

  kpiRows.forEach((item, idx) => {
    const r = 5 + idx;
    wsSummary.mergeCells(`A${r}:E${r}`);
    wsSummary.mergeCells(`F${r}:H${r}`);
    wsSummary.mergeCells(`I${r}:N${r}`);
    wsSummary.getCell(`A${r}`).value = item.label;
    wsSummary.getCell(`F${r}`).value = item.value;
    wsSummary.getCell(`I${r}`).value = item.note;
    for (let col = 1; col <= 14; col++) {
      const cell = wsSummary.getCell(r, col);
      cell.border = THIN_BORDER;
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: idx % 2 === 0 ? 'FFFFFFFF' : SUB_FILL_ARGB },
      };
      cell.alignment = {
        horizontal: col >= 6 && col <= 8 ? 'center' : 'left',
        vertical: 'middle',
      };
      cell.font = {
        name: FONT_EXCEL,
        size: col >= 6 && col <= 8 ? 12 : 11,
        bold: col <= 8,
        color: { argb: col >= 6 && col <= 8 ? item.color : 'FF0F172A' },
      };
    }
    wsSummary.getRow(r).height = 24;
  });

  // Section header for embedded charts (Row 10)
  wsSummary.getRow(9).height = 12;
  wsSummary.mergeCells('A10:N10');
  const chartHeader = wsSummary.getCell('A10');
  chartHeader.value = includeAssignee
    ? 'BIỂU ĐỒ TRỰC QUAN (3 biểu đồ: Kế hoạch vs Hoàn thành · Tỷ trọng trạng thái · Khối lượng việc theo thành viên)'
    : 'BIỂU ĐỒ TRỰC QUAN (2 biểu đồ: Kế hoạch vs Hoàn thành · Tỷ trọng trạng thái)';
  chartHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_FILL_ARGB } };
  chartHeader.font = { name: FONT_EXCEL, size: 11, bold: true, color: { argb: NAVY_ARGB } };
  chartHeader.alignment = { horizontal: 'left', vertical: 'middle' };
  chartHeader.border = THIN_BORDER;
  wsSummary.getRow(10).height = 22;

  // Reserve clean blank rows for charts (18px/row approx in Excel)
  const addChartImage = (
    img: CapturedChartImage | undefined,
    tlCol: number,
    tlRow: number,
    boxPxW: number,
    boxPxH: number
  ) => {
    if (!img) return;
    const fitted = fitImageInsideBox(img.width, img.height, boxPxW, boxPxH);
    const imageId = workbook.addImage({
      base64: getBase64FromDataUrl(img.dataUrl),
      extension: 'png',
    });
    wsSummary.addImage(imageId, {
      tl: { col: tlCol, row: tlRow },
      ext: { width: Math.round(fitted.width), height: Math.round(fitted.height) },
      editAs: 'oneCell',
    });
  };

  // Approximate row height 20pt ≈ 26px → 14 rows ≈ 364px
  for (let r = 11; r <= 24; r++) {
    wsSummary.getRow(r).height = 20;
  }

  // Row 10 (0-indexed) starts directly below row 10 header!
  if (includeAssignee) {
    // Top row: Chart 1 (left 8 cols) + Chart 2 (right 6 cols)
    addChartImage(charts.plannedVsCompleted, 0.15, 10.2, 570, 325);
    addChartImage(charts.statusDonut, 8.2, 10.2, 420, 325);

    // Bottom row: Chart 3 centered cleanly across cols 0..14
    for (let r = 25; r <= 39; r++) {
      wsSummary.getRow(r).height = 20;
    }
    addChartImage(charts.memberWorkload, 1.5, 24.6, 780, 340);
  } else {
    // 2 evenly balanced charts stretched cleanly across the full sheet width
    addChartImage(charts.plannedVsCompleted, 0.15, 10.2, 540, 330);
    addChartImage(charts.statusDonut, 7.6, 10.2, 470, 330);
  }

  // ---------------------------------------------------------------------------
  // Sheet 2: ChiTiet_CongViec
  // ---------------------------------------------------------------------------
  const wsDetail = workbook.addWorksheet('ChiTiet_CongViec', {
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const columns = buildPeriodDetailColumns(includeAssignee);
  const lastColIdx = columns.length;
  wsDetail.columns = columns.map((c) => ({ key: c.key, width: c.excelWidth }));

  // Row 1: Title
  wsDetail.mergeCells(1, 1, 1, lastColIdx);
  const dTitle = wsDetail.getCell(1, 1);
  dTitle.value = `CHI TIẾT CÔNG VIỆC — ${period.label}`;
  dTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_ARGB } };
  dTitle.font = { name: FONT_EXCEL, size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  dTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  wsDetail.getRow(1).height = 30;

  // Row 2: Subtitle
  wsDetail.mergeCells(2, 1, 2, lastColIdx);
  const dSub = wsDetail.getCell(2, 1);
  dSub.value = buildFilterSubtitle(todayIso, filters, includeAssignee);
  dSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_FILL_ARGB } };
  dSub.font = { name: FONT_EXCEL, size: 10, italic: true, color: { argb: 'FF334155' } };
  dSub.alignment = { horizontal: 'center', vertical: 'middle' };
  dSub.border = THIN_BORDER;
  wsDetail.getRow(2).height = 22;

  // Row 3: Table Header
  const headerRow = wsDetail.addRow(columns.map((c) => c.label));
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_ARGB } };
    cell.font = { name: FONT_EXCEL, size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });
  headerRow.height = 26;

  const detailRows = buildPeriodDetailRows({
    period,
    machines: params.machines,
    members: params.members,
    refDateIso: todayIso,
  });

  if (detailRows.length === 0) {
    const emptyRow = wsDetail.addRow(['Không có công việc nào trong kỳ báo cáo.']);
    wsDetail.mergeCells(emptyRow.number, 1, emptyRow.number, lastColIdx);
    const cell = wsDetail.getCell(emptyRow.number, 1);
    cell.font = { name: FONT_EXCEL, size: 11, italic: true, color: { argb: 'FF64748B' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_BORDER;
    emptyRow.height = 28;
  } else {
    let addedCarryBanner = false;
    for (const item of detailRows) {
      if (item.sectionTag === 'carry_over' && !addedCarryBanner) {
        addedCarryBanner = true;
        const bannerRow = wsDetail.addRow(['VIỆC TỒN ĐỌNG / QUÁ HẠN CHUYỂN KỲ SAU']);
        wsDetail.mergeCells(bannerRow.number, 1, bannerRow.number, lastColIdx);
        const bc = wsDetail.getCell(bannerRow.number, 1);
        bc.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: SECTION_CARRY_ARGB },
        };
        bc.font = {
          name: FONT_EXCEL,
          size: 10,
          bold: true,
          color: { argb: 'FFC2410C' },
        };
        bc.alignment = { horizontal: 'left', vertical: 'middle' };
        for (let col = 1; col <= lastColIdx; col++) {
          wsDetail.getCell(bannerRow.number, col).border = THIN_BORDER;
        }
        bannerRow.height = 22;
      }

      const valueMap: Record<PeriodDetailColumnDef['key'], string | number> = {
        stt: item.stt,
        machine: item.machineText,
        line: item.lineText,
        content: item.contentText,
        assignee: item.assigneeText,
        targetDate: item.targetDateText,
        status: item.statusLabel,
        progress: item.progressText,
        notes: item.notesText,
      };

      const row = wsDetail.addRow(columns.map((c) => valueMap[c.key]));
      columns.forEach((colDef, idx) => {
        const cell = row.getCell(idx + 1);
        const isStatusCol = colDef.key === 'status';
        cell.font = {
          name: FONT_EXCEL,
          size: 10,
          bold: isStatusCol || colDef.key === 'line',
          color: {
            argb: isStatusCol ? getStatusColorExcel(item.statusTone) : 'FF0F172A',
          },
        };
        if (isStatusCol) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: getStatusBgExcel(item.statusTone) },
          };
        }
        cell.alignment = {
          horizontal: colDef.align,
          vertical: 'middle',
          wrapText: true,
        };
        cell.border = THIN_BORDER;
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, filename);
  return filename;
}

// =============================================================================
// PowerPoint Exporter (.pptx, 16:9) with Slide 1 Charts & Paginated Detail Slides
// =============================================================================

export async function exportPeriodReportPptxWithCharts(params: {
  period: PeriodReportData;
  machines: MachineProject[];
  members: TeamMember[];
  filters: ReportSharedFilters;
  includeAssignee: boolean;
  charts: PeriodChartImages;
  todayIso: string;
}): Promise<string> {
  const { period, filters, includeAssignee, charts, todayIso } = params;
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_16x9'; // 10 x 5.625 in
  pres.author = 'TỰ ĐỘNG HOÁ - AUTO 1';
  pres.title = `Báo cáo ${period.mode === 'weekly' ? 'Tuần' : 'Tháng'} - ${period.label}`;

  const periodKindLabel = period.mode === 'weekly' ? 'TUẦN' : 'THÁNG';
  const detailRows = buildPeriodDetailRows({
    period,
    machines: params.machines,
    members: params.members,
    refDateIso: todayIso,
  });
  const detailPages = paginateRows(detailRows, 10);
  const totalSlides = 1 + Math.max(1, detailPages.length);

  const addSlideChrome = (slide: PptxGenJS.Slide, titleText: string, slideNum: number) => {
    slide.background = { color: CANVAS_HEX };
    // Navy top header bar
    slide.addShape(pres.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.68,
      fill: { color: NAVY_HEX },
      line: { color: NAVY_HEX, width: 0 },
    });
    slide.addText(titleText, {
      x: 0.35,
      y: 0.08,
      w: 7.4,
      h: 0.32,
      fontFace: FONT_PPTX,
      fontSize: 16,
      bold: true,
      color: 'FFFFFF',
      valign: 'middle',
    });
    slide.addText(buildFilterSubtitle(todayIso, filters, includeAssignee), {
      x: 0.35,
      y: 0.4,
      w: 8.6,
      h: 0.22,
      fontFace: FONT_PPTX,
      fontSize: 8.5,
      color: 'DBEAFE',
      valign: 'middle',
    });
    slide.addText(`${slideNum} / ${totalSlides}`, {
      x: 8.9,
      y: 0.16,
      w: 0.78,
      h: 0.32,
      fontFace: FONT_PPTX,
      fontSize: 10,
      bold: true,
      color: 'DBEAFE',
      align: 'right',
      valign: 'middle',
    });

    // Subtle footer
    slide.addText(`TỰ ĐỘNG HOÁ · AUTO 1 MANAGEMENT  —  ${period.label}`, {
      x: 0.35,
      y: 5.36,
      w: 6.5,
      h: 0.2,
      fontFace: FONT_PPTX,
      fontSize: 7.5,
      color: '64748B',
    });
    slide.addText(`Trang ${slideNum}/${totalSlides}`, {
      x: 8.3,
      y: 5.36,
      w: 1.35,
      h: 0.2,
      fontFace: FONT_PPTX,
      fontSize: 7.5,
      color: '64748B',
      align: 'right',
    });
  };

  // ---------------------------------------------------------------------------
  // Slide 1: KPI Cards + Embedded Charts
  // ---------------------------------------------------------------------------
  const slide1 = pres.addSlide();
  addSlideChrome(slide1, `BÁO CÁO ${periodKindLabel} — ${period.label}`, 1);

  const kpiCards = [
    {
      title: 'TỔNG HẠNG MỤC',
      value: `${period.kpi.totalTasks}`,
      sub: `${period.kpi.completedTasks} đã hoàn thành`,
      accent: '2563EB',
      valColor: SLATE_DARK_HEX,
    },
    {
      title: 'TỶ LỆ ĐÚNG HẠN',
      value: `${period.kpi.onTimeRatePct}%`,
      sub: `${period.kpi.onTimeCompleted}/${period.kpi.completedTasks} xong đúng hạn`,
      accent: '16A34A',
      valColor: '15803D',
    },
    {
      title: 'TRỄ / HOÀN THÀNH TRỄ',
      value: `${period.kpi.lateOrOverdueTotal}`,
      sub: `${period.kpi.activeOverdueCount} đang trễ · ${period.kpi.completedLateCount} xong trễ`,
      accent: 'DC2626',
      valColor: 'B91C1C',
    },
    {
      title: 'TĂNG CA & SỰ CỐ',
      value: `${period.kpi.totalOvertimeHours}h / ${period.kpi.totalIncidents}`,
      sub: `${period.overtimeInPeriod.length} lượt OT · ${period.kpi.totalIncidents} sự cố`,
      accent: 'D97706',
      valColor: 'B45309',
    },
  ];

  const cardW = 2.21;
  const cardGap = 0.15;
  kpiCards.forEach((card, i) => {
    const x = 0.35 + i * (cardW + cardGap);
    const y = 0.85;
    slide1.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w: cardW,
      h: 0.92,
      rectRadius: 0.06,
      fill: { color: 'FFFFFF' },
      line: { color: BORDER_HEX, width: 0.75 },
    });
    slide1.addShape(pres.ShapeType.rect, {
      x,
      y,
      w: cardW,
      h: 0.06,
      fill: { color: card.accent },
      line: { color: card.accent, width: 0 },
    });
    slide1.addText(card.title, {
      x: x + 0.12,
      y: y + 0.12,
      w: cardW - 0.24,
      h: 0.18,
      fontFace: FONT_PPTX,
      fontSize: 7.5,
      bold: true,
      color: SLATE_MUTED_HEX,
    });
    slide1.addText(card.value, {
      x: x + 0.12,
      y: y + 0.3,
      w: cardW - 0.24,
      h: 0.36,
      fontFace: FONT_PPTX,
      fontSize: 20,
      bold: true,
      color: card.valColor,
    });
    slide1.addText(card.sub, {
      x: x + 0.12,
      y: y + 0.68,
      w: cardW - 0.24,
      h: 0.18,
      fontFace: FONT_PPTX,
      fontSize: 7.5,
      color: '64748B',
    });
  });

  const addChartCard = (
    x: number,
    y: number,
    w: number,
    h: number,
    img: CapturedChartImage | undefined,
    fallbackTitle: string
  ) => {
    slide1.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: 0.06,
      fill: { color: 'FFFFFF' },
      line: { color: BORDER_HEX, width: 0.75 },
    });
    const pad = 0.08;
    if (img) {
      const fitted = fitImageInsideBox(
        img.width,
        img.height,
        w - pad * 2,
        h - pad * 2
      );
      slide1.addImage({
        data: img.dataUrl,
        x: x + pad + fitted.offsetX,
        y: y + pad + fitted.offsetY,
        w: fitted.width,
        h: fitted.height,
      });
    } else {
      slide1.addText(`${fallbackTitle}\n(Không có dữ liệu biểu đồ)`, {
        x: x + pad,
        y: y + pad,
        w: w - pad * 2,
        h: h - pad * 2,
        fontFace: FONT_PPTX,
        fontSize: 10,
        color: '94A3B8',
        align: 'center',
        valign: 'middle',
      });
    }
  };

  const chartY = 1.95;
  const chartH = 3.25;
  if (includeAssignee) {
    // 3 crisp charts evenly arranged across 9.3 in width
    addChartCard(0.35, chartY, 3.45, chartH, charts.plannedVsCompleted, 'Kế hoạch vs Hoàn thành');
    addChartCard(3.92, chartY, 2.52, chartH, charts.statusDonut, 'Tỷ trọng trạng thái');
    addChartCard(6.56, chartY, 3.09, chartH, charts.memberWorkload, 'Khối lượng theo thành viên');
  } else {
    // 2 wider balanced charts across 9.3 in width
    addChartCard(0.35, chartY, 5.2, chartH, charts.plannedVsCompleted, 'Kế hoạch vs Hoàn thành');
    addChartCard(5.72, chartY, 3.93, chartH, charts.statusDonut, 'Tỷ trọng trạng thái');
  }

  // ---------------------------------------------------------------------------
  // Slide 2+: Paginated Task Detail Tables (max 10 rows per slide)
  // ---------------------------------------------------------------------------
  const columns = buildPeriodDetailColumns(includeAssignee);

  if (detailPages.length === 0) {
    const emptySlide = pres.addSlide();
    addSlideChrome(emptySlide, `CHI TIẾT CÔNG VIỆC — ${period.label}`, 2);
    emptySlide.addText('Không có công việc nào trong kỳ báo cáo.', {
      x: 0.5,
      y: 2.2,
      w: 9,
      h: 0.6,
      fontFace: FONT_PPTX,
      fontSize: 13,
      color: '64748B',
      align: 'center',
      valign: 'middle',
    });
  } else {
    detailPages.forEach((pageRows, pageIdx) => {
      const slide = pres.addSlide();
      const rangeStart = pageRows[0]?.stt ?? 1;
      const rangeEnd = pageRows[pageRows.length - 1]?.stt ?? rangeStart;
      addSlideChrome(
        slide,
        `CHI TIẾT CÔNG VIỆC (${rangeStart}–${rangeEnd} / ${detailRows.length}) — ${period.label}`,
        2 + pageIdx
      );

      const headerTableRow: PptxGenJS.TableRow = columns.map((c) => ({
        text: c.label,
        options: {
          fill: { color: NAVY_HEX },
          color: 'FFFFFF',
          bold: true,
          fontFace: FONT_PPTX,
          fontSize: 8.5,
          align: 'center',
          valign: 'middle',
          border: { pt: 0.5, color: NAVY_HEX },
        },
      }));

      const bodyRows: PptxGenJS.TableRow[] = pageRows.map((item, rowIdx) => {
        const bgHex =
          item.sectionTag === 'carry_over'
            ? 'FFF7ED'
            : rowIdx % 2 === 0
              ? 'FFFFFF'
              : 'F8FAFC';

        const valMap: Record<PeriodDetailColumnDef['key'], string> = {
          stt: String(item.stt),
          machine: truncateText(item.machineText, 30),
          line: item.lineText,
          content: truncateText(item.contentText, includeAssignee ? 76 : 96),
          assignee: truncateText(item.assigneeText, 24),
          targetDate: item.targetDateText,
          status: truncateText(item.statusLabel, 28),
          progress: item.progressText,
          notes: truncateText(item.notesText || (item.sectionTag === 'carry_over' ? 'Tồn kỳ sau' : ''), 34),
        };

        return columns.map((colDef) => {
          const isStatus = colDef.key === 'status';
          return {
            text: valMap[colDef.key],
            options: {
              fill: { color: bgHex },
              color: isStatus ? getStatusColorHex(item.statusTone) : SLATE_DARK_HEX,
              bold: isStatus || colDef.key === 'line',
              fontFace: FONT_PPTX,
              fontSize: 8,
              align: colDef.align,
              valign: 'middle',
              border: { pt: 0.5, color: BORDER_HEX },
              margin: [2, 4, 2, 4],
            },
          };
        });
      });

      slide.addTable([headerTableRow, ...bodyRows], {
        x: 0.35,
        y: 0.88,
        w: 9.3,
        colW: columns.map((c) => c.pptxWidth),
        rowH: 0.38,
        autoPage: false,
      });
    });
  }

  const filename = formatProgressReportFilename(period.mode, period.startIso, 'pptx');
  await pres.writeFile({ fileName: filename });
  return filename;
}

// =============================================================================
// Daily PowerPoint Exporter (.pptx, 16:9) with optional Người đảm nhận column
// =============================================================================

export async function exportDailyReportPptx(params: {
  daily: DailyReportData;
  machines: MachineProject[];
  members: TeamMember[];
  filters: ReportSharedFilters;
  includeAssignee: boolean;
  todayIso: string;
}): Promise<string> {
  const { daily, filters, includeAssignee, todayIso } = params;
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_16x9'; // 10 x 5.625 in
  pres.author = 'TỰ ĐỘNG HOÁ - AUTO 1';
  pres.title = `Báo cáo Ngày ${formatDisplayDate(daily.dateIso)}`;

  const columns = buildPeriodDetailColumns(includeAssignee);

  const mapDailyRows = (
    tasks: WorkTask[],
    isCompletedBlock: boolean
  ): PeriodDetailRowData[] =>
    tasks.map((task, idx) => {
      const mac = findMachineForRecord(params.machines, task.machineId, '');
      const assignees = includeAssignee
        ? getTaskAssignees(task, params.members)
            .map((m) => getShortMemberName(m.name))
            .join(', ')
        : '';
      const contentText = task.detailContent
        ? `${task.mainContent}\n${task.detailContent}`
        : task.mainContent;
      let statusLabel = '';
      let statusTone: PeriodDetailRowData['statusTone'] = 'blue';
      if (isCompletedBlock) {
        const badge = formatDailyCompletedBadge(task, daily.dateIso);
        statusLabel = badge.label;
        statusTone = badge.tone;
      } else {
        const pr = getDailyInProgressPriority(task, daily.dateIso);
        if (pr.kind === 'overdue') {
          statusLabel = `Quá hạn ${pr.daysDelta} ngày`;
          statusTone = 'rose';
        } else if (pr.kind === 'due_today') {
          statusLabel = 'Hạn hôm nay';
          statusTone = 'amber';
        } else if (pr.kind === 'due_soon') {
          statusLabel = `Còn ${pr.daysDelta} ngày`;
          statusTone = 'blue';
        } else {
          statusLabel = 'Đang triển khai';
          statusTone = 'blue';
        }
      }
      return {
        stt: idx + 1,
        sectionTag: 'in_period',
        machineText: mac ? `${mac.code} - ${mac.name}` : '—',
        lineText: mac?.line || '—',
        contentText,
        assigneeText: assignees || '—',
        targetDateText: task.targetDate ? formatDisplayDate(task.targetDate) : '—',
        statusLabel,
        statusTone,
        progressText: `${clampProgress(task.progress)}%`,
        notesText: (task.notes || '').trim(),
      };
    });

  const completedPages = paginateRows(
    mapDailyRows(daily.completedTodayList, true),
    10
  );
  const inProgressPages = paginateRows(
    mapDailyRows(daily.inProgressList, false),
    10
  );
  const totalSlides =
    1 + Math.max(1, completedPages.length) + Math.max(1, inProgressPages.length);

  let slideNo = 0;
  const addChrome = (slide: PptxGenJS.Slide, titleText: string) => {
    slideNo += 1;
    slide.background = { color: CANVAS_HEX };
    slide.addShape(pres.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.68,
      fill: { color: NAVY_HEX },
      line: { color: NAVY_HEX, width: 0 },
    });
    slide.addText(titleText, {
      x: 0.35,
      y: 0.08,
      w: 8.2,
      h: 0.32,
      fontFace: FONT_PPTX,
      fontSize: 15.5,
      bold: true,
      color: 'FFFFFF',
      valign: 'middle',
    });
    slide.addText(buildFilterSubtitle(todayIso, filters, includeAssignee), {
      x: 0.35,
      y: 0.4,
      w: 8.6,
      h: 0.22,
      fontFace: FONT_PPTX,
      fontSize: 8.5,
      color: 'DBEAFE',
      valign: 'middle',
    });
    slide.addText(`${slideNo} / ${totalSlides}`, {
      x: 8.9,
      y: 0.16,
      w: 0.78,
      h: 0.32,
      fontFace: FONT_PPTX,
      fontSize: 10,
      bold: true,
      color: 'DBEAFE',
      align: 'right',
      valign: 'middle',
    });
    slide.addText(
      `TỰ ĐỘNG HOÁ · AUTO 1 MANAGEMENT  —  Ngày ${formatDisplayDate(daily.dateIso)}`,
      {
        x: 0.35,
        y: 5.36,
        w: 6.5,
        h: 0.2,
        fontFace: FONT_PPTX,
        fontSize: 7.5,
        color: '64748B',
      }
    );
    slide.addText(`Trang ${slideNo}/${totalSlides}`, {
      x: 8.3,
      y: 5.36,
      w: 1.35,
      h: 0.2,
      fontFace: FONT_PPTX,
      fontSize: 7.5,
      color: '64748B',
      align: 'right',
    });
  };

  // Slide 1: Daily KPI Overview + Incidents/Overtime Summary
  const slide1 = pres.addSlide();
  addChrome(slide1, `BÁO CÁO CÔNG VIỆC NGÀY ${formatDisplayDate(daily.dateIso)}`);

  const kpis = [
    {
      title: 'HOÀN THÀNH TRONG NGÀY',
      value: `${daily.kpi.completedToday}`,
      sub: 'Khối 1 · Đã tích xong',
      accent: '16A34A',
      valColor: '15803D',
    },
    {
      title: 'ĐANG THỰC HIỆN',
      value: `${daily.kpi.inProgress}`,
      sub: 'Khối 2 · Chưa hoàn thành',
      accent: '2563EB',
      valColor: SLATE_DARK_HEX,
    },
    {
      title: 'TRONG ĐÓ QUÁ HẠN',
      value: `${daily.kpi.overdueInProgress}`,
      sub: 'Việc đang làm bị trễ hạn',
      accent: 'DC2626',
      valColor: 'B91C1C',
    },
    {
      title: 'SỰ CỐ / GIỜ TĂNG CA',
      value: `${daily.kpi.incidentsToday} / ${daily.kpi.overtimeHoursToday}h`,
      sub: `${daily.overtimeInDay.length} lượt chấm tăng ca`,
      accent: 'D97706',
      valColor: 'B45309',
    },
  ];
  const cardW = 2.21;
  const cardGap = 0.15;
  kpis.forEach((card, i) => {
    const x = 0.35 + i * (cardW + cardGap);
    const y = 0.95;
    slide1.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w: cardW,
      h: 1.08,
      rectRadius: 0.06,
      fill: { color: 'FFFFFF' },
      line: { color: BORDER_HEX, width: 0.75 },
    });
    slide1.addShape(pres.ShapeType.rect, {
      x,
      y,
      w: cardW,
      h: 0.07,
      fill: { color: card.accent },
      line: { color: card.accent, width: 0 },
    });
    slide1.addText(card.title, {
      x: x + 0.14,
      y: y + 0.16,
      w: cardW - 0.28,
      h: 0.2,
      fontFace: FONT_PPTX,
      fontSize: 7.5,
      bold: true,
      color: SLATE_MUTED_HEX,
    });
    slide1.addText(card.value, {
      x: x + 0.14,
      y: y + 0.38,
      w: cardW - 0.28,
      h: 0.4,
      fontFace: FONT_PPTX,
      fontSize: 22,
      bold: true,
      color: card.valColor,
    });
    slide1.addText(card.sub, {
      x: x + 0.14,
      y: y + 0.8,
      w: cardW - 0.28,
      h: 0.18,
      fontFace: FONT_PPTX,
      fontSize: 7.5,
      color: '64748B',
    });
  });

  // Incidents & Overtime quick boxes on Slide 1
  const addSummaryBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    heading: string,
    accentHex: string,
    lines: string[],
    emptyText: string
  ) => {
    slide1.addShape(pres.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: 0.06,
      fill: { color: 'FFFFFF' },
      line: { color: BORDER_HEX, width: 0.75 },
    });
    slide1.addText(heading, {
      x: x + 0.16,
      y: y + 0.12,
      w: w - 0.32,
      h: 0.26,
      fontFace: FONT_PPTX,
      fontSize: 10.5,
      bold: true,
      color: accentHex,
    });
    slide1.addShape(pres.ShapeType.line, {
      x: x + 0.16,
      y: y + 0.4,
      w: w - 0.32,
      h: 0,
      line: { color: 'E2E8F0', width: 0.75 },
    });
    slide1.addText(
      lines.length > 0 ? lines.join('\n') : emptyText,
      {
        x: x + 0.16,
        y: y + 0.5,
        w: w - 0.32,
        h: h - 0.62,
        fontFace: FONT_PPTX,
        fontSize: 9.5,
        color: lines.length > 0 ? SLATE_DARK_HEX : '94A3B8',
        valign: 'top',
        lineSpacingMultiple: 1.35,
      }
    );
  };

  addSummaryBox(
    0.35,
    2.28,
    4.55,
    2.8,
    `SỰ CỐ PHÁT SINH TRONG NGÀY (${daily.incidentsInDay.length})`,
    'B91C1C',
    daily.incidentsInDay
      .slice(0, 7)
      .map((i) => `• ${truncateText(i.description, 56)} (${i.status})`),
    'Không ghi nhận sự cố phát sinh trong ngày.'
  );
  addSummaryBox(
    5.1,
    2.28,
    4.55,
    2.8,
    `TỔNG HỢP TĂNG CA (${daily.kpi.overtimeHoursToday}h · ${daily.overtimeInDay.length} lượt)`,
    'B45309',
    daily.overtimeInDay.slice(0, 7).map((ot) => {
      const memName = includeAssignee
        ? `${params.members.find((m) => m.id === ot.memberId)?.name || 'Thành viên'}: `
        : '';
      return `• ${memName}${ot.hours}h — ${truncateText(ot.content || 'Tăng ca theo phân công', 44)}`;
    }),
    'Không ghi nhận giờ tăng ca trong ngày.'
  );

  const renderDetailSlides = (
    pages: PeriodDetailRowData[][],
    blockTitle: string,
    emptyText: string,
    headerColor: string
  ) => {
    if (pages.length === 0) {
      const sl = pres.addSlide();
      addChrome(sl, blockTitle);
      sl.addText(emptyText, {
        x: 0.5,
        y: 2.3,
        w: 9,
        h: 0.6,
        fontFace: FONT_PPTX,
        fontSize: 13,
        color: '64748B',
        align: 'center',
        valign: 'middle',
      });
      return;
    }
    pages.forEach((pageRows, idx) => {
      const sl = pres.addSlide();
      const suffix = pages.length > 1 ? ` (Phần ${idx + 1}/${pages.length})` : '';
      addChrome(sl, `${blockTitle}${suffix}`);
      const hdrRow: PptxGenJS.TableRow = columns.map((c) => ({
        text: c.label,
        options: {
          fill: { color: headerColor },
          color: 'FFFFFF',
          bold: true,
          fontFace: FONT_PPTX,
          fontSize: 8.5,
          align: 'center',
          valign: 'middle',
          border: { pt: 0.5, color: headerColor },
        },
      }));
      const bodyRows: PptxGenJS.TableRow[] = pageRows.map((item, rIdx) => {
        const bgHex = rIdx % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
        const valMap: Record<PeriodDetailColumnDef['key'], string> = {
          stt: String(item.stt),
          machine: truncateText(item.machineText, 30),
          line: item.lineText,
          content: truncateText(item.contentText, includeAssignee ? 76 : 96),
          assignee: truncateText(item.assigneeText, 24),
          targetDate: item.targetDateText,
          status: truncateText(item.statusLabel, 30),
          progress: item.progressText,
          notes: truncateText(item.notesText, 34),
        };
        return columns.map((colDef) => {
          const isStatus = colDef.key === 'status';
          return {
            text: valMap[colDef.key],
            options: {
              fill: { color: bgHex },
              color: isStatus ? getStatusColorHex(item.statusTone) : SLATE_DARK_HEX,
              bold: isStatus || colDef.key === 'line',
              fontFace: FONT_PPTX,
              fontSize: 8,
              align: colDef.align,
              valign: 'middle',
              border: { pt: 0.5, color: BORDER_HEX },
              margin: [2, 4, 2, 4],
            },
          };
        });
      });
      sl.addTable([hdrRow, ...bodyRows], {
        x: 0.35,
        y: 0.88,
        w: 9.3,
        colW: columns.map((c) => c.pptxWidth),
        rowH: 0.38,
        autoPage: false,
      });
    });
  };

  renderDetailSlides(
    completedPages,
    `1. HOÀN THÀNH TRONG NGÀY ${formatDisplayDate(daily.dateIso)} (${daily.completedTodayList.length} việc)`,
    `Chưa có đầu việc nào hoàn thành trong ngày ${formatDisplayDate(daily.dateIso)}.`,
    '15803D'
  );
  renderDetailSlides(
    inProgressPages,
    `2. ĐANG THỰC HIỆN — TÍNH ĐẾN ${formatDisplayDate(daily.dateIso)} (${daily.inProgressList.length} việc)`,
    `Không có đầu việc nào đang thực hiện tính đến ngày ${formatDisplayDate(daily.dateIso)}.`,
    NAVY_HEX
  );

  const filename = formatProgressReportFilename('daily', daily.dateIso, 'pptx');
  await pres.writeFile({ fileName: filename });
  return filename;
}
