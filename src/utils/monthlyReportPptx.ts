import PptxGenJS from 'pptxgenjs';
import { extractGoogleDriveFileId } from '../services/googleDriveWebhook';
import {
  MonthlyReportData,
  SIX_STAGE_DEFS,
  StageState,
} from './monthlyReport';
import { formatDateVi } from './workplan';

const NAVY = '1E3A8A';
const NAVY_DARK = '0F172A';
const TEAL = '0D9488';
const TEAL_LIGHT = 'CCFBF1';
const BLUE = '2563EB';
const BLUE_LIGHT = 'DBEAFE';
const ORANGE = 'EA580C';
const RED = 'DC2626';
const RED_LIGHT = 'FEE2E2';
const AMBER_LIGHT = 'FEF3C7';
const GREEN = '16A34A';
const GREEN_LIGHT = 'DCFCE7';
const CANVAS = 'F8FAFC';
const WHITE = 'FFFFFF';
const SLATE_TEXT = '0F172A';
const SLATE_MUTED = '475569';
const BORDER_HEX = 'CBD5E1';

const FONT = 'Malgun Gothic';

function truncateText(text: string, maxLen: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1))}…`;
}

function truncateMultilineText(text: string, maxLen: number): string {
  const clean = (text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1))}…`;
}

function addSlideHeader(
  slide: PptxGenJS.Slide,
  pres: PptxGenJS,
  titleVi: string,
  titleKr: string,
  metaLabel: string,
  slideIdx: number,
  totalSlides = 8
) {
  slide.background = { color: CANVAS };

  // Top navy bar
  slide.addShape(pres.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 10,
    h: 0.68,
    fill: { color: NAVY },
    line: { color: NAVY },
  });

  // Teal left accent strip on header
  slide.addShape(pres.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 0.12,
    h: 0.68,
    fill: { color: TEAL },
    line: { color: TEAL },
  });

  slide.addText(
    [
      {
        text: `${titleVi}  `,
        options: { fontSize: 14, bold: true, color: WHITE, fontFace: FONT },
      },
      {
        text: `|  ${titleKr}`,
        options: { fontSize: 12, bold: false, color: 'BFDBFE', fontFace: FONT },
      },
    ],
    { x: 0.25, y: 0.12, w: 7.4, h: 0.44, valign: 'middle' }
  );

  slide.addText(metaLabel, {
    x: 7.6,
    y: 0.14,
    w: 2.15,
    h: 0.4,
    align: 'right',
    valign: 'middle',
    fontSize: 9.5,
    bold: true,
    color: 'E2E8F0',
    fontFace: FONT,
  });

  // Footer
  slide.addShape(pres.ShapeType.line, {
    x: 0.3,
    y: 5.26,
    w: 9.4,
    h: 0,
    line: { color: BORDER_HEX, width: 0.75 },
  });
  slide.addText('NHÓM TỰ ĐỘNG HÓA AUTO 1 · AUTO 1팀 월간 업무 보고', {
    x: 0.3,
    y: 5.3,
    w: 6.5,
    h: 0.24,
    fontSize: 8,
    color: SLATE_MUTED,
    fontFace: FONT,
  });
  slide.addText(`${slideIdx} / ${totalSlides}`, {
    x: 8.4,
    y: 5.3,
    w: 1.3,
    h: 0.24,
    align: 'right',
    fontSize: 8.5,
    bold: true,
    color: NAVY,
    fontFace: FONT,
  });
}

function addKpiCardPptx(
  slide: PptxGenJS.Slide,
  pres: PptxGenJS,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    labelVi: string;
    labelKr: string;
    value: string;
    subText: string;
    accentColor: string;
  }
) {
  slide.addShape(pres.ShapeType.roundRect, {
    x: opts.x,
    y: opts.y,
    w: opts.w,
    h: opts.h,
    rectRadius: 0.06,
    fill: { color: WHITE },
    line: { color: BORDER_HEX, width: 1 },
  });
  slide.addShape(pres.ShapeType.rect, {
    x: opts.x,
    y: opts.y,
    w: opts.w,
    h: 0.06,
    fill: { color: opts.accentColor },
    line: { color: opts.accentColor },
  });
  slide.addText(opts.labelVi, {
    x: opts.x + 0.12,
    y: opts.y + 0.12,
    w: opts.w - 0.24,
    h: 0.22,
    fontSize: 9.5,
    bold: true,
    color: SLATE_TEXT,
    fontFace: FONT,
  });
  slide.addText(opts.labelKr, {
    x: opts.x + 0.12,
    y: opts.y + 0.32,
    w: opts.w - 0.24,
    h: 0.18,
    fontSize: 8,
    color: SLATE_MUTED,
    fontFace: FONT,
  });
  slide.addText(opts.value, {
    x: opts.x + 0.12,
    y: opts.y + 0.56,
    w: opts.w - 0.24,
    h: 0.42,
    fontSize: 22,
    bold: true,
    color: opts.accentColor,
    fontFace: FONT,
  });
  slide.addText(opts.subText, {
    x: opts.x + 0.12,
    y: opts.y + 1.02,
    w: opts.w - 0.24,
    h: 0.34,
    fontSize: 8.2,
    color: SLATE_MUTED,
    fontFace: FONT,
    valign: 'top',
  });
}

function getStageCellFormat(stage: StageState): {
  text: string;
  fill: string;
  color: string;
  bold: boolean;
} {
  if (stage.kind === 'done') {
    return { text: '✓', fill: GREEN_LIGHT, color: GREEN, bold: true };
  }
  if (stage.kind === 'in_progress') {
    return {
      text: `${stage.progress}%`,
      fill: AMBER_LIGHT,
      color: ORANGE,
      bold: true,
    };
  }
  return { text: '', fill: WHITE, color: SLATE_MUTED, bold: false };
}

function blobToJpegDataUrl(blob: Blob): Promise<string | undefined> {
  if (typeof document === 'undefined') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        const minSide = Math.min(img.width || size, img.height || size);
        const sx = Math.max(0, ((img.width || size) - minSide) / 2);
        const sy = Math.max(0, ((img.height || size) - minSide) / 2);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      } catch {
        resolve(undefined);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(undefined);
    };
    img.src = objectUrl;
  });
}

function loadCorsImageToJpegDataUrl(
  url: string,
  timeoutMs = 5000
): Promise<string | undefined> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: string | undefined) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(undefined), timeoutMs);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(undefined);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        const minSide = Math.min(img.width || size, img.height || size);
        const sx = Math.max(0, ((img.width || size) - minSide) / 2);
        const sy = Math.max(0, ((img.height || size) - minSide) / 2);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        finish(canvas.toDataURL('image/jpeg', 0.88));
      } catch {
        finish(undefined);
      }
    };
    img.onerror = () => finish(undefined);
    img.src = url;
  });
}

export async function resolveImageDataUrlForPptx(
  photoUrl?: string
): Promise<string | undefined> {
  if (!photoUrl) return undefined;
  const trimmed = photoUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (!/^https?:\/\//i.test(trimmed)) return undefined;

  const fileId = extractGoogleDriveFileId(trimmed);
  const candidates = Array.from(
    new Set(
      [
        trimmed,
        fileId
          ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`
          : '',
        fileId
          ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w400`
          : '',
      ].filter(Boolean)
    )
  );

  for (const url of candidates) {
    try {
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer =
        controller && typeof window !== 'undefined'
          ? window.setTimeout(() => controller.abort(), 5000)
          : undefined;
      try {
        const res = await fetch(url, {
          mode: 'cors',
          referrerPolicy: 'no-referrer',
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (res.ok) {
          const blob = await res.blob();
          const dataUrl = await blobToJpegDataUrl(blob);
          if (dataUrl) return dataUrl;
        }
      } finally {
        if (timer !== undefined) window.clearTimeout(timer);
      }
    } catch {
      // Fallback to CORS <img> + canvas below
    }

    try {
      const dataUrl = await loadCorsImageToJpegDataUrl(url, 5000);
      if (dataUrl) return dataUrl;
    } catch {
      // Continue to next candidate URL or fallback to initials
    }
  }

  return undefined;
}

export function buildAuto1MonthlyPresentation(
  report: MonthlyReportData,
  resolvedPhotoMap?: Map<string, string>
): PptxGenJS {
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_16x9';
  pres.author = report.metadata.reporterName;
  pres.company = report.metadata.departmentName;
  pres.subject = `Báo cáo công việc tháng ${report.metadata.monthLabelVi} - AUTO 1`;
  pres.title = `BÁO CÁO CÔNG VIỆC THÁNG ${report.metadata.monthLabelVi} · ${report.metadata.monthLabelKr}`;
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };

  const metaShort = `${report.metadata.departmentName.split('·').pop()?.trim() || 'AUTO 1팀'} · ${report.metadata.monthLabelVi}`;

  // =========================================================================
  // SLIDE 1: Cover Header + 1. SƠ ĐỒ TỔ CHỨC NHÓM AUTO 1 (조직도)
  // =========================================================================
  {
    const s1 = pres.addSlide();
    s1.background = { color: CANVAS };

    // Top Hero Banner
    s1.addShape(pres.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 1.48,
      fill: { color: NAVY },
      line: { color: NAVY },
    });
    s1.addShape(pres.ShapeType.rect, {
      x: 0,
      y: 1.42,
      w: 10,
      h: 0.06,
      fill: { color: TEAL },
      line: { color: TEAL },
    });

    s1.addText(
      `BÁO CÁO CÔNG VIỆC THÁNG ${report.metadata.monthLabelVi}  |  ${report.metadata.monthLabelKr} 업무 보고`,
      {
        x: 0.35,
        y: 0.16,
        w: 9.3,
        h: 0.45,
        fontSize: 19,
        bold: true,
        color: WHITE,
        fontFace: FONT,
      }
    );

    s1.addText(
      `Bộ phận (부서): ${report.metadata.departmentName}   |   Người báo cáo (보고자): ${report.metadata.reporterName}`,
      {
        x: 0.35,
        y: 0.66,
        w: 9.3,
        h: 0.28,
        fontSize: 10.5,
        color: 'E2E8F0',
        fontFace: FONT,
      }
    );
    s1.addText(
      `Kỳ báo cáo (보고 기간): ${formatDateVi(report.metadata.periodStart)} ~ ${formatDateVi(
        report.metadata.periodEnd
      )}   |   Ngày lập (작성일): ${formatDateVi(
        report.metadata.preparedDate
      )}   |   Phạm vi (범위): Nhóm AUTO 1 · AUTO 1팀`,
      {
        x: 0.35,
        y: 0.96,
        w: 9.3,
        h: 0.28,
        fontSize: 9.5,
        color: '93C5FD',
        fontFace: FONT,
      }
    );

    // Section Title
    s1.addText(
      '1. SƠ ĐỒ TỔ CHỨC NHÓM AUTO 1  |  AUTO 1팀 조직도',
      {
        x: 0.35,
        y: 1.62,
        w: 9.3,
        h: 0.32,
        fontSize: 12.5,
        bold: true,
        color: NAVY,
        fontFace: FONT,
      }
    );

    const leads = report.orgNodes.filter((n) => n.tier === 'lead');
    const seniors = report.orgNodes.filter((n) => n.tier === 'senior');
    const staffs = report.orgNodes.filter((n) => n.tier === 'staff');

    const drawMemberNode = (
      node: (typeof report.orgNodes)[number],
      x: number,
      y: number,
      w: number,
      h: number,
      accentHex: string
    ) => {
      s1.addShape(pres.ShapeType.roundRect, {
        x,
        y,
        w,
        h,
        rectRadius: 0.06,
        fill: { color: WHITE },
        line: { color: accentHex, width: 1.2 },
      });
      s1.addShape(pres.ShapeType.rect, {
        x,
        y,
        w,
        h: 0.24,
        fill: { color: accentHex },
        line: { color: accentHex },
      });
      s1.addText(`${node.rankKr} · ${node.name}`, {
        x: x + 0.08,
        y: y + 0.02,
        w: w - 0.16,
        h: 0.2,
        fontSize: 9,
        bold: true,
        color: WHITE,
        fontFace: FONT,
        valign: 'middle',
      });

      const embeddedPhotoData =
        resolvedPhotoMap?.get(node.memberId) ||
        (node.photoUrl && node.photoUrl.startsWith('data:image/')
          ? node.photoUrl
          : undefined);

      if (embeddedPhotoData) {
        s1.addImage({
          data: embeddedPhotoData,
          x: x + 0.1,
          y: y + 0.31,
          w: 0.42,
          h: 0.42,
          rounding: true,
        });
      } else {
        s1.addShape(pres.ShapeType.ellipse, {
          x: x + 0.1,
          y: y + 0.31,
          w: 0.4,
          h: 0.4,
          fill: { color: BLUE_LIGHT },
          line: { color: accentHex, width: 0.8 },
        });
        const initials = node.name
          .trim()
          .split(/\s+/)
          .slice(-2)
          .map((p) => p[0] || '')
          .join('')
          .toUpperCase();
        s1.addText(initials, {
          x: x + 0.1,
          y: y + 0.31,
          w: 0.4,
          h: 0.4,
          align: 'center',
          valign: 'middle',
          fontSize: 9,
          bold: true,
          color: NAVY,
          fontFace: FONT,
        });
      }

      const infoLines = [
        truncateText(node.roleVi, 28),
        node.phone ? `Tel: ${node.phone}` : node.email ? truncateText(node.email, 26) : '',
        node.joinDate ? `입사일: ${formatDateVi(node.joinDate)}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      s1.addText(infoLines, {
        x: x + 0.56,
        y: y + 0.28,
        w: w - 0.64,
        h: h - 0.32,
        fontSize: 7.5,
        color: SLATE_TEXT,
        fontFace: FONT,
        valign: 'top',
      });
    };

    // Tier 1: Leads
    const leadW = 3.1;
    const leadCount = Math.max(1, leads.length);
    const leadStartX = Math.max(0.35, (10 - leadCount * leadW - (leadCount - 1) * 0.25) / 2);
    leads.slice(0, 2).forEach((node, idx) => {
      drawMemberNode(node, leadStartX + idx * (leadW + 0.25), 2.02, leadW, 0.88, NAVY);
    });

    // Connector vertical & horizontal lines
    s1.addShape(pres.ShapeType.line, {
      x: 5,
      y: 2.9,
      w: 0,
      h: 0.2,
      line: { color: BORDER_HEX, width: 1.2 },
    });

    // Tier 2: Seniors
    const tier2Nodes = seniors.length > 0 ? seniors : staffs.slice(0, 3);
    const tier3Nodes = seniors.length > 0 ? staffs : staffs.slice(3);

    if (tier2Nodes.length > 0) {
      const cols2 = Math.min(4, tier2Nodes.length);
      const cardW2 = Math.min(2.8, (9.2 - (cols2 - 1) * 0.2) / cols2);
      const startX2 = (10 - (cols2 * cardW2 + (cols2 - 1) * 0.2)) / 2;
      tier2Nodes.slice(0, 4).forEach((node, idx) => {
        drawMemberNode(node, startX2 + idx * (cardW2 + 0.2), 3.12, cardW2, 0.92, TEAL);
      });
    }

    if (tier3Nodes.length > 0) {
      const cols3 = Math.min(4, tier3Nodes.length);
      const cardW3 = Math.min(2.25, (9.3 - (cols3 - 1) * 0.15) / cols3);
      const startX3 = (10 - (cols3 * cardW3 + (cols3 - 1) * 0.15)) / 2;
      tier3Nodes.slice(0, 4).forEach((node, idx) => {
        drawMemberNode(node, startX3 + idx * (cardW3 + 0.15), 4.2, cardW3, 0.92, BLUE);
      });
    }

    s1.addText(`Tổng nhân sự AUTO 1: ${report.orgNodes.length} thành viên (총 인원 ${report.orgNodes.length}명)`, {
      x: 0.35,
      y: 5.26,
      w: 7,
      h: 0.26,
      fontSize: 8.5,
      color: SLATE_MUTED,
      fontFace: FONT,
    });
    s1.addText('1 / 8', {
      x: 8.4,
      y: 5.26,
      w: 1.3,
      h: 0.26,
      align: 'right',
      fontSize: 8.5,
      bold: true,
      color: NAVY,
      fontFace: FONT,
    });
  }

  // =========================================================================
  // SLIDE 2: 2. TỔNG QUAN KẾT QUẢ THÁNG - CHỈ SỐ KPI (핵심 성과 지표)
  // =========================================================================
  {
    const s2 = pres.addSlide();
    addSlideHeader(
      s2,
      pres,
      '2. TỔNG QUAN KẾT QUẢ THÁNG – CHỈ SỐ KPI',
      '월간 핵심 성과 지표 (KPI)',
      metaShort,
      2
    );

    // Block A header
    s2.addText(
      'KHỐI A · HIỆU SUẤT KẾ HOẠCH CÔNG VIỆC  |  업무 계획 실적',
      {
        x: 0.35,
        y: 0.85,
        w: 9.3,
        h: 0.28,
        fontSize: 10.5,
        bold: true,
        color: NAVY,
        fontFace: FONT,
      }
    );

    const k = report.kpi;
    const cardW = 2.22;
    const gap = 0.14;
    const startX = 0.35;

    addKpiCardPptx(s2, pres, {
      x: startX,
      y: 1.18,
      w: cardW,
      h: 1.48,
      labelVi: 'Tổng đầu việc trong tháng',
      labelKr: '총 업무 건수',
      value: `${k.totalTasks}`,
      subText: `Hoàn thành: ${k.completedTasks} việc\nTồn chuyển: ${k.carryOverTotal} việc`,
      accentColor: BLUE,
    });
    addKpiCardPptx(s2, pres, {
      x: startX + (cardW + gap),
      y: 1.18,
      w: cardW,
      h: 1.48,
      labelVi: 'Tỷ lệ hoàn thành',
      labelKr: '업무 완료율',
      value: `${k.completionRatePct}%`,
      subText: `${k.completedTasks} / ${k.totalTasks} đầu việc trong kỳ`,
      accentColor: TEAL,
    });
    addKpiCardPptx(s2, pres, {
      x: startX + 2 * (cardW + gap),
      y: 1.18,
      w: cardW,
      h: 1.48,
      labelVi: 'Hoàn thành đúng hạn',
      labelKr: '납기 준수율',
      value: `${k.onTimeRatePct}%`,
      subText: `${k.onTimeCompletedTasks} / ${k.totalTasks} việc đạt mốc`,
      accentColor: GREEN,
    });
    addKpiCardPptx(s2, pres, {
      x: startX + 3 * (cardW + gap),
      y: 1.18,
      w: cardW,
      h: 1.48,
      labelVi: 'Việc tồn chuyển tháng sau',
      labelKr: '이월 미완료 업무',
      value: `${k.carryOverTotal}`,
      subText: `Đang làm: ${k.carryOverInProgress} · Chưa làm: ${k.carryOverNotStarted}\nQuá hạn: ${k.overdueTasks}`,
      accentColor: k.carryOverTotal > 0 ? ORANGE : GREEN,
    });

    // Block B header
    s2.addText(
      'KHỐI B · TIẾN ĐỘ DỰ ÁN / MÁY & VẬN HÀNH  |  설비 프로젝트 및 운영 실적',
      {
        x: 0.35,
        y: 2.88,
        w: 9.3,
        h: 0.28,
        fontSize: 10.5,
        bold: true,
        color: TEAL,
        fontFace: FONT,
      }
    );

    addKpiCardPptx(s2, pres, {
      x: startX,
      y: 3.2,
      w: cardW,
      h: 1.48,
      labelVi: 'Tổng Máy / Dự án triển khai',
      labelKr: '총 설비 프로젝트 수',
      value: `${k.totalProjects}`,
      subText: `Máy mới: ${k.newProjectsCount} · Cải tiến: ${k.improvementProjectsCount}`,
      accentColor: NAVY,
    });
    addKpiCardPptx(s2, pres, {
      x: startX + (cardW + gap),
      y: 3.2,
      w: cardW,
      h: 1.48,
      labelVi: 'Hoàn thành bàn giao',
      labelKr: '설비 완료 및 인계',
      value: `${k.deliveredProjects}`,
      subText: `Trên tổng số ${k.totalProjects} dự án AUTO 1`,
      accentColor: GREEN,
    });
    addKpiCardPptx(s2, pres, {
      x: startX + 2 * (cardW + gap),
      y: 3.2,
      w: cardW,
      h: 1.48,
      labelVi: 'Tiến độ TB 6 giai đoạn',
      labelKr: '6단계 평균 진척률',
      value: `${k.avgSixStageProgressPct}%`,
      subText: 'Tổng hợp GĐ1 → GĐ6 toàn dự án',
      accentColor: BLUE,
    });
    addKpiCardPptx(s2, pres, {
      x: startX + 3 * (cardW + gap),
      y: 3.2,
      w: cardW,
      h: 1.48,
      labelVi: 'Sự cố & Giờ tăng ca',
      labelKr: '트러블 조치 / 잔업 시간',
      value: `${k.resolvedIncidentsInMonth}/${k.totalIncidentsInMonth}`,
      subText: `Phát sinh tháng: ${k.totalIncidentsInMonth} · Nghiêm trọng: ${k.criticalIncidentsInMonth}\nOT: ${k.overtimeHours}h (quy đổi ${k.overtimeWeightedHours}h) · Mở: ${k.openIncidentsCount}`,
      accentColor: k.criticalIncidentsInMonth > 0 || k.openIncidentsCount > 0 ? RED : TEAL,
    });
  }

  // =========================================================================
  // SLIDE 3: 3. KẾT QUẢ THEO PHÂN LOẠI CÔNG VIỆC AUTO 1 (업무 유형별 실적)
  // =========================================================================
  {
    const s3 = pres.addSlide();
    addSlideHeader(
      s3,
      pres,
      '3. KẾT QUẢ THEO PHÂN LOẠI CÔNG VIỆC AUTO 1',
      '업무 유형별 실적 및 분석',
      metaShort,
      3
    );

    // Left: Horizontal Bar Chart Card
    s3.addShape(pres.ShapeType.roundRect, {
      x: 0.35,
      y: 0.85,
      w: 5.7,
      h: 4.25,
      rectRadius: 0.06,
      fill: { color: WHITE },
      line: { color: BORDER_HEX, width: 1 },
    });
    s3.addText('Phân bổ đầu việc & % Đúng hạn theo nhóm kỹ thuật | 유형별 건수·납기율', {
      x: 0.5,
      y: 0.94,
      w: 5.4,
      h: 0.26,
      fontSize: 9.5,
      bold: true,
      color: NAVY,
      fontFace: FONT,
    });

    const cats = report.categories.slice(0, 6);
    if (cats.length > 0) {
      const chartLabels = cats.map((c) => `${c.labelVi}\n(${c.labelKr})`);
      s3.addChart(
        pres.ChartType.bar,
        [
          {
            name: 'Số đầu việc (건수)',
            labels: chartLabels,
            values: cats.map((c) => c.count),
          },
          {
            name: 'Đúng hạn (정시 완료)',
            labels: chartLabels,
            values: cats.map((c) => c.onTimeCount),
          },
        ],
        {
          x: 0.45,
          y: 1.24,
          w: 5.45,
          h: 2.35,
          barDir: 'bar',
          barGrouping: 'clustered',
          chartColors: [BLUE, TEAL],
          showLegend: true,
          legendPos: 'b',
          legendFontSize: 8,
          legendFontFace: FONT,
          showValue: true,
          dataLabelFontSize: 8,
          dataLabelColor: SLATE_TEXT,
          catAxisLabelFontSize: 7.5,
          catAxisLabelFontFace: FONT,
          valAxisLabelFontSize: 7.5,
          valGridLine: { color: 'E2E8F0', size: 0.5 },
        }
      );

      // Compact % table below chart
      const catTableRows: PptxGenJS.TableRow[] = [
        [
          {
            text: 'Nhóm công việc / 업무 유형',
            options: { bold: true, fill: { color: NAVY }, color: WHITE, fontSize: 7.5 },
          },
          {
            text: 'Tổng',
            options: { bold: true, fill: { color: NAVY }, color: WHITE, align: 'center', fontSize: 7.5 },
          },
          {
            text: 'Đúng hạn',
            options: { bold: true, fill: { color: NAVY }, color: WHITE, align: 'center', fontSize: 7.5 },
          },
        ],
        ...cats.map((c) => [
          { text: `${c.labelVi} (${c.labelKr})`, options: { fontSize: 7.5, color: SLATE_TEXT } },
          { text: String(c.count), options: { fontSize: 7.5, align: 'center' as const, bold: true } },
          {
            text: `${c.onTimeRatePct}%`,
            options: {
              fontSize: 7.5,
              align: 'center' as const,
              bold: true,
              color: c.onTimeRatePct >= 80 ? GREEN : c.onTimeRatePct >= 50 ? ORANGE : RED,
            },
          },
        ]),
      ];
      s3.addTable(catTableRows, {
        x: 0.48,
        y: 3.62,
        w: 5.44,
        colW: [3.64, 0.8, 1.0],
        rowH: 0.21,
        border: { type: 'solid', pt: 0.5, color: BORDER_HEX },
        fontFace: FONT,
      });
    } else {
      s3.addText('Chưa có dữ liệu công việc trong kỳ báo cáo.', {
        x: 0.6,
        y: 2.5,
        w: 5.1,
        h: 0.4,
        align: 'center',
        fontSize: 10,
        color: SLATE_MUTED,
        fontFace: FONT,
      });
    }

    // Right: Strengths & Improvements
    s3.addShape(pres.ShapeType.roundRect, {
      x: 6.22,
      y: 0.85,
      w: 3.45,
      h: 2.04,
      rectRadius: 0.06,
      fill: { color: WHITE },
      line: { color: BORDER_HEX, width: 1 },
    });
    s3.addShape(pres.ShapeType.rect, {
      x: 6.22,
      y: 0.85,
      w: 3.45,
      h: 0.3,
      fill: { color: TEAL },
      line: { color: TEAL },
    });
    s3.addText('ĐIỂM MẠNH  |  강점 (Strengths)', {
      x: 6.32,
      y: 0.87,
      w: 3.25,
      h: 0.26,
      fontSize: 9.5,
      bold: true,
      color: WHITE,
      fontFace: FONT,
      valign: 'middle',
    });
    s3.addText(truncateMultilineText(report.texts.strengthsText, 420), {
      x: 6.32,
      y: 1.2,
      w: 3.25,
      h: 1.62,
      fontSize: 8.2,
      color: SLATE_TEXT,
      fontFace: FONT,
      valign: 'top',
    });

    s3.addShape(pres.ShapeType.roundRect, {
      x: 6.22,
      y: 3.04,
      w: 3.45,
      h: 2.06,
      rectRadius: 0.06,
      fill: { color: WHITE },
      line: { color: BORDER_HEX, width: 1 },
    });
    s3.addShape(pres.ShapeType.rect, {
      x: 6.22,
      y: 3.04,
      w: 3.45,
      h: 0.3,
      fill: { color: ORANGE },
      line: { color: ORANGE },
    });
    s3.addText('CẦN CẢI THIỆN  |  개선 필요', {
      x: 6.32,
      y: 3.06,
      w: 3.25,
      h: 0.26,
      fontSize: 9.5,
      bold: true,
      color: WHITE,
      fontFace: FONT,
      valign: 'middle',
    });
    s3.addText(truncateMultilineText(report.texts.improvementsText, 420), {
      x: 6.32,
      y: 3.39,
      w: 3.25,
      h: 1.64,
      fontSize: 8.2,
      color: SLATE_TEXT,
      fontFace: FONT,
      valign: 'top',
    });
  }

  // =========================================================================
  // SLIDE 4: 4. KHỐI LƯỢNG & ĐÚNG HẠN THEO TUẦN (주간 업무량 및 납기 현황)
  // =========================================================================
  {
    const s4 = pres.addSlide();
    addSlideHeader(
      s4,
      pres,
      '4. KHỐI LƯỢNG CÔNG VIỆC & TỶ LỆ ĐÚNG HẠN THEO TUẦN',
      '주간 업무량 및 납기 현황',
      metaShort,
      4
    );

    s4.addShape(pres.ShapeType.roundRect, {
      x: 0.35,
      y: 0.85,
      w: 9.3,
      h: 3.22,
      rectRadius: 0.06,
      fill: { color: WHITE },
      line: { color: BORDER_HEX, width: 1 },
    });

    const wLabels = report.weeklyTrend.map(
      (w) => `${w.labelVi} (${w.labelKr})\n${w.dayRangeLabel}`
    );

    const multiChart: PptxGenJS.IChartMulti[] = [
      {
        type: pres.ChartType.bar,
        data: [
          {
            name: 'Khối lượng công việc (업무 건수)',
            labels: wLabels,
            values: report.weeklyTrend.map((w) => w.taskCount),
          },
        ],
        options: {
          barDir: 'col',
          chartColors: [BLUE],
          showValue: true,
          dataLabelPosition: 'outEnd',
          dataLabelFontSize: 9,
          dataLabelColor: NAVY,
          valAxisTitle: 'Số việc (건)',
          valAxisMinVal: 0,
        },
      },
      {
        type: pres.ChartType.line,
        data: [
          {
            name: 'Tỷ lệ đúng hạn (%) (납기 준수율)',
            labels: wLabels,
            values: report.weeklyTrend.map((w) => w.onTimeRatePct),
          },
        ],
        options: {
          chartColors: [TEAL],
          lineSize: 3,
          lineDataSymbol: 'circle',
          lineDataSymbolSize: 7,
          showValue: true,
          dataLabelPosition: 't',
          dataLabelFontSize: 9,
          dataLabelColor: TEAL,
          secondaryValAxis: true,
          valAxisMaxVal: 100,
          valAxisMinVal: 0,
        },
      },
    ];

    s4.addChart(multiChart, null as unknown as Record<string, unknown>[], {
      x: 0.5,
      y: 0.96,
      w: 9.0,
      h: 3.0,
      showLegend: true,
      legendPos: 't',
      legendFontSize: 9,
      legendFontFace: FONT,
      catAxisLabelFontSize: 8.5,
      catAxisLabelFontFace: FONT,
      valGridLine: { color: 'E2E8F0', size: 0.5 },
      valAxes: [
        { valAxisTitle: 'Số việc (건)', valAxisMinVal: 0 },
        { valAxisTitle: 'Đúng hạn (%)', valAxisMinVal: 0, valAxisMaxVal: 100 },
      ],
      catAxes: [
        { catAxisLabelFontSize: 8.5, catAxisLabelFontFace: FONT },
        { catAxisHidden: true },
      ],
    });

    // Bottom 5-week breakdown strip + Peak callout
    const peakText = report.peakWeek
      ? `${report.peakWeek.labelVi} (${report.peakWeek.labelKr}): ${report.peakWeek.taskCount} việc · Đúng hạn ${report.peakWeek.onTimeRatePct}%`
      : 'Chưa có dữ liệu tuần';

    s4.addShape(pres.ShapeType.roundRect, {
      x: 0.35,
      y: 4.18,
      w: 9.3,
      h: 0.96,
      rectRadius: 0.06,
      fill: { color: BLUE_LIGHT },
      line: { color: BLUE, width: 0.8 },
    });

    s4.addText(
      `TUẦN CAO ĐIỂM (피크 주차): ${peakText}   |   Tổng tăng ca tháng: ${report.kpi.overtimeHours}h`,
      {
        x: 0.5,
        y: 4.24,
        w: 9.0,
        h: 0.24,
        fontSize: 9.5,
        bold: true,
        color: NAVY,
        fontFace: FONT,
      }
    );

    const wSummaryLine = report.weeklyTrend
      .map(
        (w) =>
          `${w.labelVi}: ${w.taskCount} việc (${w.onTimeRatePct}% đúng hạn · ${w.overtimeHours}h OT)`
      )
      .join('   |   ');
    s4.addText(wSummaryLine, {
      x: 0.5,
      y: 4.52,
      w: 9.0,
      h: 0.55,
      fontSize: 8,
      color: SLATE_TEXT,
      fontFace: FONT,
      valign: 'top',
    });
  }

  // =========================================================================
  // SLIDE 5: 5. DANH SÁCH CÔNG VIỆC TỒN CHUYỂN THÁNG SAU (이월 미완료 업무)
  // =========================================================================
  {
    const s5 = pres.addSlide();
    addSlideHeader(
      s5,
      pres,
      '5. DANH SÁCH CÔNG VIỆC TỒN CHUYỂN SANG THÁNG SAU',
      '이월 미완료 업무 목록',
      metaShort,
      5
    );

    const maxCarryRows = 8;
    const shownCarry = report.carryOverTasks.slice(0, maxCarryRows);

    if (shownCarry.length > 0) {
      const carryRows: PptxGenJS.TableRow[] = [
        [
          {
            text: 'STT',
            options: { bold: true, fill: { color: NAVY }, color: WHITE, align: 'center', fontSize: 8.5 },
          },
          {
            text: 'Công việc / 업무 내용',
            options: { bold: true, fill: { color: NAVY }, color: WHITE, fontSize: 8.5 },
          },
          {
            text: 'Phụ trách / 담당자',
            options: { bold: true, fill: { color: NAVY }, color: WHITE, fontSize: 8.5 },
          },
          {
            text: 'Hạn / 마감일',
            options: { bold: true, fill: { color: NAVY }, color: WHITE, align: 'center', fontSize: 8.5 },
          },
          {
            text: 'Trạng thái / 상태',
            options: { bold: true, fill: { color: NAVY }, color: WHITE, align: 'center', fontSize: 8.5 },
          },
        ],
        ...shownCarry.map((item, idx) => {
          const bg = item.isOverdue ? RED_LIGHT : idx % 2 === 1 ? CANVAS : WHITE;
          const statusColor =
            item.statusKind === 'not_started' || item.isOverdue
              ? RED
              : item.statusKind === 'paused'
              ? ORANGE
              : BLUE;
          return [
            { text: String(idx + 1), options: { align: 'center' as const, fontSize: 8, fill: { color: bg } } },
            {
              text: truncateText(item.title, 74),
              options: { fontSize: 8, fill: { color: bg }, color: SLATE_TEXT },
            },
            {
              text: truncateText(item.assigneeNames, 24),
              options: { fontSize: 8, fill: { color: bg }, color: SLATE_TEXT },
            },
            {
              text: formatDateVi(item.targetDate),
              options: {
                align: 'center' as const,
                fontSize: 8,
                bold: item.isOverdue,
                color: item.isOverdue ? RED : SLATE_TEXT,
                fill: { color: bg },
              },
            },
            {
              text: `${item.statusLabelVi}\n${item.statusLabelKr}`,
              options: {
                align: 'center' as const,
                fontSize: 7.5,
                bold: true,
                color: statusColor,
                fill: { color: bg },
              },
            },
          ];
        }),
      ];

      s5.addTable(carryRows, {
        x: 0.35,
        y: 0.86,
        w: 9.3,
        colW: [0.5, 4.45, 1.55, 1.1, 1.7],
        rowH: 0.36,
        border: { type: 'solid', pt: 0.5, color: BORDER_HEX },
        fontFace: FONT,
        valign: 'middle',
      });
    } else {
      s5.addShape(pres.ShapeType.roundRect, {
        x: 0.35,
        y: 1.0,
        w: 9.3,
        h: 2.5,
        rectRadius: 0.06,
        fill: { color: GREEN_LIGHT },
        line: { color: GREEN, width: 1 },
      });
      s5.addText(
        'KHÔNG CÓ CÔNG VIỆC TỒN CHUYỂN SANG THÁNG SAU  |  이월 미완료 업무 없음 (100% 완료)',
        {
          x: 0.5,
          y: 1.9,
          w: 9.0,
          h: 0.6,
          align: 'center',
          fontSize: 12,
          bold: true,
          color: GREEN,
          fontFace: FONT,
        }
      );
    }

    if (report.carryOverTasks.length > maxCarryRows) {
      s5.addText(
        `(+ ${report.carryOverTasks.length - maxCarryRows} công việc tồn khác được theo dõi chi tiết trong hệ thống)`,
        {
          x: 0.35,
          y: 4.15,
          w: 9.3,
          h: 0.2,
          fontSize: 8,
          italic: true,
          color: SLATE_MUTED,
          fontFace: FONT,
        }
      );
    }

    // Bottom root-cause note box
    s5.addShape(pres.ShapeType.roundRect, {
      x: 0.35,
      y: 4.38,
      w: 9.3,
      h: 0.78,
      rectRadius: 0.06,
      fill: { color: AMBER_LIGHT },
      line: { color: ORANGE, width: 0.8 },
    });
    s5.addText(
      `Ghi chú nguyên nhân & phương án xử lý (참고 및 대책):\n${truncateMultilineText(
        report.texts.carryOverNote,
        260
      )}`,
      {
        x: 0.48,
        y: 4.43,
        w: 9.04,
        h: 0.68,
        fontSize: 8.2,
        color: SLATE_TEXT,
        fontFace: FONT,
        valign: 'top',
      }
    );
  }

  // =========================================================================
  // SLIDE 6: 6. TIẾN ĐỘ 6 GIAI ĐOẠN CÁC MÁY / DỰ ÁN (설비 6단계 진척 현황)
  // =========================================================================
  {
    const s6 = pres.addSlide();
    addSlideHeader(
      s6,
      pres,
      '6. TIẾN ĐỘ 6 GIAI ĐOẠN CÁC MÁY / DỰ ÁN AUTO 1',
      '설비 6단계 진척 현황',
      metaShort,
      6
    );

    const maxMatrixRows = 10;
    const shownMachines = report.machineRows.slice(0, maxMatrixRows);

    const matrixHeader: PptxGenJS.TableRow = [
      { text: 'Máy / Dự án (설비명)', options: { bold: true, fill: { color: NAVY }, color: WHITE, fontSize: 8 } },
      { text: 'Line', options: { bold: true, fill: { color: NAVY }, color: WHITE, align: 'center', fontSize: 8 } },
      { text: 'Mục tiêu\n목표일', options: { bold: true, fill: { color: NAVY }, color: WHITE, align: 'center', fontSize: 7.5 } },
      ...SIX_STAGE_DEFS.map((st) => ({
        text: `${st.code}\n${st.labelKr}`,
        options: { bold: true, fill: { color: NAVY }, color: WHITE, align: 'center' as const, fontSize: 7.5 },
      })),
      { text: 'Tổng %\n전체', options: { bold: true, fill: { color: TEAL }, color: WHITE, align: 'center', fontSize: 8 } },
    ];

    const matrixBody: PptxGenJS.TableRow[] = shownMachines.map((row, idx) => {
      const rowBg = idx % 2 === 1 ? CANVAS : WHITE;
      return [
        {
          text: `${row.machine.code} · ${truncateText(row.machine.name, 26)}`,
          options: { fontSize: 7.8, bold: true, color: SLATE_TEXT, fill: { color: rowBg } },
        },
        {
          text: truncateText(row.line, 10),
          options: { fontSize: 7.5, align: 'center', fill: { color: rowBg }, color: SLATE_MUTED },
        },
        {
          text: formatDateVi(row.targetDate),
          options: { fontSize: 7.5, align: 'center', fill: { color: rowBg }, color: SLATE_MUTED },
        },
        ...SIX_STAGE_DEFS.map((st) => {
          const fmt = getStageCellFormat(row.stages[st.key]);
          return {
            text: fmt.text,
            options: {
              fontSize: 8,
              align: 'center' as const,
              bold: fmt.bold,
              color: fmt.color,
              fill: { color: fmt.fill },
            },
          };
        }),
        {
          text: `${row.overallProgressPct}%`,
          options: {
            fontSize: 8.5,
            align: 'center',
            bold: true,
            color: row.overallProgressPct >= 100 ? GREEN : NAVY,
            fill: { color: row.overallProgressPct >= 100 ? TEAL_LIGHT : BLUE_LIGHT },
          },
        },
      ];
    });

    if (shownMachines.length > 0) {
      s6.addTable([matrixHeader, ...matrixBody], {
        x: 0.35,
        y: 0.85,
        w: 9.3,
        colW: [2.35, 0.72, 0.9, 0.76, 0.76, 0.76, 0.76, 0.76, 0.76, 0.77],
        rowH: 0.36,
        border: { type: 'solid', pt: 0.5, color: BORDER_HEX },
        fontFace: FONT,
        valign: 'middle',
      });
    } else {
      s6.addText('Chưa có Máy / Dự án AUTO 1 nào được ghi nhận.', {
        x: 0.5,
        y: 2.2,
        w: 9.0,
        h: 0.5,
        align: 'center',
        fontSize: 11,
        color: SLATE_MUTED,
        fontFace: FONT,
      });
    }

    // Legend bar
    s6.addText(
      'Chú thích (범례):   [✓] Đã hoàn thành giai đoạn (완료)     |     [%] Đang triển khai (진행 중)     |     [Ô trống] Chưa bắt đầu (미착수)',
      {
        x: 0.35,
        y: 4.94,
        w: 9.3,
        h: 0.24,
        fontSize: 8.2,
        color: SLATE_MUTED,
        fontFace: FONT,
      }
    );
  }

  // =========================================================================
  // SLIDE 7: 7. CHI TIẾT TIẾN ĐỘ TỪNG MÁY / DỰ ÁN (프로젝트별 진척 현황)
  // =========================================================================
  {
    const s7 = pres.addSlide();
    addSlideHeader(
      s7,
      pres,
      '7. CHI TIẾT TIẾN ĐỘ TỪNG MÁY / DỰ ÁN',
      '프로젝트별 진척 현황',
      metaShort,
      7
    );

    const cards = report.machineRows.slice(0, 6);
    if (cards.length > 0) {
      const cols = 3;
      const cardW = 2.98;
      const cardH = 1.92;
      const gapX = 0.18;
      const gapY = 0.18;

      cards.forEach((row, idx) => {
        const col = idx % cols;
        const r = Math.floor(idx / cols);
        const x = 0.35 + col * (cardW + gapX);
        const y = 0.88 + r * (cardH + gapY);

        const accent =
          row.machine.status === 'Đã bàn giao'
            ? GREEN
            : row.machine.status === 'Chạy thử FAT/SAT'
            ? TEAL
            : row.machine.status === 'Tạm dừng'
            ? ORANGE
            : BLUE;

        s7.addShape(pres.ShapeType.roundRect, {
          x,
          y,
          w: cardW,
          h: cardH,
          rectRadius: 0.06,
          fill: { color: WHITE },
          line: { color: BORDER_HEX, width: 1 },
        });
        s7.addShape(pres.ShapeType.rect, {
          x,
          y,
          w: cardW,
          h: 0.06,
          fill: { color: accent },
          line: { color: accent },
        });

        s7.addText(`${row.machine.code} · ${row.line}`, {
          x: x + 0.12,
          y: y + 0.12,
          w: cardW - 0.9,
          h: 0.2,
          fontSize: 8,
          bold: true,
          color: accent,
          fontFace: FONT,
        });
        s7.addText(`${row.overallProgressPct}%`, {
          x: x + cardW - 0.82,
          y: y + 0.1,
          w: 0.7,
          h: 0.26,
          align: 'right',
          fontSize: 14,
          bold: true,
          color: accent,
          fontFace: FONT,
        });

        s7.addText(truncateText(row.machine.name, 48), {
          x: x + 0.12,
          y: y + 0.34,
          w: cardW - 0.24,
          h: 0.42,
          fontSize: 9.5,
          bold: true,
          color: SLATE_TEXT,
          fontFace: FONT,
          valign: 'top',
        });

        // Progress bar track + fill
        const barW = cardW - 0.24;
        const fillW = Math.max(0.05, (barW * row.overallProgressPct) / 100);
        s7.addShape(pres.ShapeType.roundRect, {
          x: x + 0.12,
          y: y + 0.82,
          w: barW,
          h: 0.12,
          rectRadius: 0.04,
          fill: { color: 'E2E8F0' },
          line: { color: 'E2E8F0' },
        });
        if (row.overallProgressPct > 0) {
          s7.addShape(pres.ShapeType.roundRect, {
            x: x + 0.12,
            y: y + 0.82,
            w: fillW,
            h: 0.12,
            rectRadius: 0.04,
            fill: { color: accent },
            line: { color: accent },
          });
        }

        s7.addText(
          `Mục tiêu (목표): ${formatDateVi(row.targetDate)}   |   ${row.machine.status}`,
          {
            x: x + 0.12,
            y: y + 1.0,
            w: cardW - 0.24,
            h: 0.22,
            fontSize: 7.8,
            bold: true,
            color: SLATE_MUTED,
            fontFace: FONT,
          }
        );

        s7.addText(
          `Công việc: ${row.completedTasksCount}/${row.linkedTasksCount} xong · Vật tư chờ: ${row.pendingMaterialsCount}/${row.totalMaterialsCount}\n${truncateText(
            row.summaryNote,
            78
          )}`,
          {
            x: x + 0.12,
            y: y + 1.24,
            w: cardW - 0.24,
            h: 0.6,
            fontSize: 7.5,
            color: SLATE_TEXT,
            fontFace: FONT,
            valign: 'top',
          }
        );
      });
    } else {
      s7.addText('Chưa có Máy / Dự án AUTO 1 để hiển thị.', {
        x: 0.5,
        y: 2.3,
        w: 9.0,
        h: 0.4,
        align: 'center',
        fontSize: 11,
        color: SLATE_MUTED,
        fontFace: FONT,
      });
    }
  }

  // =========================================================================
  // SLIDE 8: 8. TÌNH HÌNH VẬT TƯ, SỰ CỐ & KẾ HOẠCH THÁNG TỚI
  // =========================================================================
  {
    const s8 = pres.addSlide();
    addSlideHeader(
      s8,
      pres,
      '8. TÌNH HÌNH VẬT TƯ, SỰ CỐ & KẾ HOẠCH THÁNG TỚI',
      '자재·트러블 현황 및 차월 계획',
      metaShort,
      8
    );

    // Left column: Issues, Materials & Incidents
    s8.addShape(pres.ShapeType.roundRect, {
      x: 0.35,
      y: 0.86,
      w: 4.52,
      h: 4.26,
      rectRadius: 0.06,
      fill: { color: WHITE },
      line: { color: BORDER_HEX, width: 1 },
    });
    s8.addShape(pres.ShapeType.rect, {
      x: 0.35,
      y: 0.86,
      w: 4.52,
      h: 0.34,
      fill: { color: ORANGE },
      line: { color: ORANGE },
    });
    s8.addText('VẤN ĐỀ TỒN TẠI, VẬT TƯ & SỰ CỐ  |  문제점 · 자재 · 트러블', {
      x: 0.48,
      y: 0.89,
      w: 4.26,
      h: 0.28,
      fontSize: 9.5,
      bold: true,
      color: WHITE,
      fontFace: FONT,
      valign: 'middle',
    });

    s8.addText(truncateMultilineText(report.texts.issuesAndMaterialsText, 980), {
      x: 0.48,
      y: 1.28,
      w: 4.26,
      h: 3.32,
      fontSize: 8.5,
      color: SLATE_TEXT,
      fontFace: FONT,
      valign: 'top',
    });

    s8.addText(
      `Tổng hợp: ${report.pendingMaterials.length} vật tư chờ về · ${report.kpi.totalIncidentsInMonth} sự cố tháng (${report.kpi.criticalIncidentsInMonth} nghiêm trọng · ${report.kpi.openIncidentsCount} đang mở)`,
      {
        x: 0.48,
        y: 4.74,
        w: 4.26,
        h: 0.28,
        fontSize: 7.8,
        bold: true,
        color: report.kpi.criticalIncidentsInMonth > 0 ? RED : ORANGE,
        fontFace: FONT,
      }
    );

    // Right column: Next month plan
    s8.addShape(pres.ShapeType.roundRect, {
      x: 5.13,
      y: 0.86,
      w: 4.52,
      h: 4.26,
      rectRadius: 0.06,
      fill: { color: WHITE },
      line: { color: BORDER_HEX, width: 1 },
    });
    s8.addShape(pres.ShapeType.rect, {
      x: 5.13,
      y: 0.86,
      w: 4.52,
      h: 0.34,
      fill: { color: NAVY_DARK },
      line: { color: NAVY_DARK },
    });
    s8.addText('KẾ HOẠCH TRỌNG TÂM THÁNG TỚI  |  차월 중점 계획', {
      x: 5.26,
      y: 0.89,
      w: 4.26,
      h: 0.28,
      fontSize: 9.5,
      bold: true,
      color: WHITE,
      fontFace: FONT,
      valign: 'middle',
    });

    s8.addText(truncateMultilineText(report.texts.nextMonthPlanText, 980), {
      x: 5.26,
      y: 1.28,
      w: 4.26,
      h: 3.32,
      fontSize: 8.5,
      color: SLATE_TEXT,
      fontFace: FONT,
      valign: 'top',
    });

    s8.addText(
      `Người lập (작성자): ${report.metadata.reporterName} · Ngày (작성일): ${formatDateVi(
        report.metadata.preparedDate
      )}`,
      {
        x: 5.26,
        y: 4.74,
        w: 4.26,
        h: 0.28,
        fontSize: 8,
        bold: true,
        color: TEAL,
        fontFace: FONT,
      }
    );
  }

  return pres;
}

export function getAuto1PptxFilename(monthIso: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthIso.trim());
  if (!m) return 'Bao-cao-AUTO1-Thang.pptx';
  return `Bao-cao-AUTO1-Thang-${m[2]}-${m[1]}.pptx`;
}

export async function exportAuto1MonthlyPptx(
  report: MonthlyReportData
): Promise<string> {
  const resolvedEntries = await Promise.all(
    report.orgNodes.map(async (node) => {
      const dataUrl = await resolveImageDataUrlForPptx(node.photoUrl);
      return dataUrl ? ([node.memberId, dataUrl] as const) : null;
    })
  );
  const resolvedPhotoMap = new Map<string, string>();
  for (const entry of resolvedEntries) {
    if (entry) {
      resolvedPhotoMap.set(entry[0], entry[1]);
    }
  }

  const pres = buildAuto1MonthlyPresentation(report, resolvedPhotoMap);
  const fileName = getAuto1PptxFilename(report.metadata.monthIso);
  await pres.writeFile({ fileName, compression: true });
  return fileName;
}
