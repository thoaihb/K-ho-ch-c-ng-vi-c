import {
  MachineProject,
  MachineStageKey,
  MachineStageProgressMap,
  MaterialItem,
  WorkTask,
} from '../types/workplan';
import {
  SIX_STAGE_DEFS,
  inferMachineSixStages,
} from './monthlyReport';
import { clampProgress } from './workplan';

export const MACHINE_QR_PARAM = 'machineId';

export function buildMachineQrUrl(
  machineId: string,
  origin?: string
): string {
  const cleanId = machineId.trim();
  const resolvedOrigin =
    (origin ?? (typeof window !== 'undefined' ? window.location.origin : '')).replace(
      /\/+$/,
      ''
    );
  const query = `?${MACHINE_QR_PARAM}=${encodeURIComponent(cleanId)}`;
  return resolvedOrigin ? `${resolvedOrigin}/${query}` : `/${query}`;
}

export function extractMachineIdFromSearch(search: string): string | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(
      search.startsWith('?') ? search : `?${search}`
    );
    const value = params.get(MACHINE_QR_PARAM)?.trim();
    return value ? value : null;
  } catch {
    return null;
  }
}

export function extractMachineLineLabel(machine: MachineProject): string {
  const desc = machine.description || '';
  const lineMatch = desc.match(
    /(?:^|[\s,;|(\[])((?:Line|Chuyền|Khu vực|Xưởng)\s+[A-Za-z0-9À-ỹ._]+(?:\s+[A-Za-z0-9]{1,8})?)/i
  );
  if (lineMatch && lineMatch[1]) {
    const cleaned = lineMatch[1].trim().replace(/[.,;:\-]+$/, '').trim();
    if (cleaned) {
      return `${machine.code} · ${cleaned}`;
    }
  }
  return machine.code;
}

export function getResolvedSixStageProgress(
  machine: MachineProject,
  machineTasks: WorkTask[],
  machineMaterials: MaterialItem[]
): Record<MachineStageKey, number> {
  const inferred = inferMachineSixStages(machine, machineTasks, machineMaterials);
  return {
    stage1: clampProgress(inferred.stage1.progress),
    stage2: clampProgress(inferred.stage2.progress),
    stage3: clampProgress(inferred.stage3.progress),
    stage4: clampProgress(inferred.stage4.progress),
    stage5: clampProgress(inferred.stage5.progress),
    stage6: clampProgress(inferred.stage6.progress),
  };
}

export function computeSixStageAveragePct(
  stageProgress: MachineStageProgressMap | Record<MachineStageKey, number>
): number {
  const sum = SIX_STAGE_DEFS.reduce((acc, def) => {
    const val = stageProgress[def.key];
    return acc + (typeof val === 'number' && Number.isFinite(val) ? clampProgress(val) : 0);
  }, 0);
  return Math.round(sum / SIX_STAGE_DEFS.length);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].join(' ');
        let trimmed = rest;
        while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
          trimmed = trimmed.slice(0, -1).trimEnd();
        }
        lines.push(trimmed === rest ? rest : `${trimmed}…`);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function renderIndustrialQrLabelPngDataUrl(
  machine: MachineProject,
  qrDataUrl: string,
  lineLabel?: string
): Promise<string> {
  const width = 640;
  const height = 840;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return qrDataUrl;
  }

  // Outer white canvas + industrial border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#0F172A';
  ctx.stroke();
  ctx.restore();

  // Header industrial band
  ctx.save();
  drawRoundedRect(ctx, 22, 22, width - 44, 98, 20);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  // Square bottom corners of header
  ctx.fillRect(22, 92, width - 44, 28);
  ctx.restore();

  // Accent stripe below header
  ctx.fillStyle = '#2563EB';
  ctx.fillRect(22, 120, width - 44, 8);

  // Header brand text
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('AUTO 1 · MANAGEMENT', width / 2, 68);
  ctx.fillStyle = '#93C5FD';
  ctx.font = '600 16px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText('TEM QUẢN LÝ THIẾT BỊ · TỰ ĐỘNG HOÁ', width / 2, 100);

  // QR Frame
  const qrSize = 380;
  const qrX = (width - qrSize) / 2;
  const qrY = 156;
  ctx.save();
  drawRoundedRect(ctx, qrX - 18, qrY - 18, qrSize + 36, qrSize + 36, 18);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();
  ctx.restore();

  // Load and draw QR image
  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);
      resolve();
    };
    img.onerror = () => reject(new Error('Không thể tải ảnh mã QR.'));
    img.src = qrDataUrl;
  });

  // Machine Code / Line badge box
  const resolvedLine = (lineLabel || extractMachineLineLabel(machine)).trim();
  ctx.save();
  drawRoundedRect(ctx, 52, 586, width - 104, 52, 12);
  ctx.fillStyle = '#EFF6FF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#BFDBFE';
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#1D4ED8';
  ctx.textAlign = 'center';
  ctx.font = 'bold 24px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(resolvedLine, width / 2, 620);

  // Machine Name (wrapped up to 2 lines)
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 26px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  const nameLines = wrapCanvasText(ctx, machine.name, width - 110, 2);
  const nameStartY = nameLines.length === 1 ? 692 : 680;
  nameLines.forEach((line, index) => {
    ctx.fillText(line, width / 2, nameStartY + index * 34);
  });

  // Divider + Scan hint footer
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(52, 756);
  ctx.lineTo(width - 52, 756);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = '600 15px "Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';
  ctx.fillText(
    'Quét mã QR bằng điện thoại để Báo sự cố · Tra cứu BOM · Cập nhật tiến độ',
    width / 2,
    792
  );

  return canvas.toDataURL('image/png');
}
