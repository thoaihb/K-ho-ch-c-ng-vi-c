import {
  INCIDENT_SEVERITY_LABELS,
  IncidentEntry,
  MachineProject,
  MaterialItem,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  formatVietnameseTodayLabel,
  getLowStockSpareParts,
  getPrioritizedOpenIncidents,
} from './dashboard';
import { formatUsedSparePartLabel } from './incidentSpareParts';
import { getIncidentSeverity } from './operations';
import { formatDateVi, getTodayIsoDate, isTaskOverdue } from './workplan';

export interface DashboardZaloReportInput {
  todayIso?: string;
  tasks: WorkTask[];
  machines: MachineProject[];
  incidents: IncidentEntry[];
  sparePartMaterials: MaterialItem[];
  members: TeamMember[];
}

export function buildDashboardZaloReportText(
  input: DashboardZaloReportInput
): string {
  const todayIso = input.todayIso || getTodayIsoDate();
  const todayDate = new Date(`${todayIso}T00:00:00`);
  const todayLabel = Number.isNaN(todayDate.getTime())
    ? formatDateVi(todayIso)
    : formatVietnameseTodayLabel(todayDate);

  const memberMap = new Map(input.members.map((m) => [m.id, m.name]));

  const completedTasks = input.tasks.filter((t) => t.status === 'Hoàn thành');
  const inProgressTasks = input.tasks.filter((t) => t.status === 'Đang thực hiện');
  const pausedTasks = input.tasks.filter((t) => t.status === 'Tạm dừng');
  const overdueTasks = input.tasks.filter((t) => isTaskOverdue(t, todayIso));

  const openIncidents = getPrioritizedOpenIncidents(input.incidents);
  const lowStockParts = getLowStockSpareParts(input.sparePartMaterials);

  const lines: string[] = [
    '📋 BÁO CÁO NHANH XƯỞNG - NHÓM TỰ ĐỘNG HOÁ (AUTO 1)',
    `📅 ${todayLabel}`,
    '',
    '1️⃣ TIẾN ĐỘ CÔNG VIỆC:',
    `• Hoàn thành: ${completedTasks.length} | Đang chạy: ${inProgressTasks.length} | Tạm dừng: ${pausedTasks.length} | Quá hạn: ${overdueTasks.length}`,
  ];

  if (overdueTasks.length > 0) {
    lines.push('⚠️ Công việc quá hạn cần ưu tiên:');
    overdueTasks.slice(0, 5).forEach((t) => {
      const assignee = memberMap.get(t.assigneeId) || 'Chưa phân công';
      lines.push(
        `  - ${t.mainContent} (${assignee} · Hạn ${formatDateVi(t.targetDate)} · ${t.progress}%)`
      );
    });
    if (overdueTasks.length > 5) {
      lines.push(`  ... và ${overdueTasks.length - 5} công việc quá hạn khác.`);
    }
  }

  lines.push('');
  lines.push(`2️⃣ SỰ CỐ ĐANG MỞ (${openIncidents.length}):`);
  if (openIncidents.length === 0) {
    lines.push('• ✅ Không có sự cố tồn đọng.');
  } else {
    openIncidents.slice(0, 6).forEach((inc) => {
      const sev = getIncidentSeverity(inc);
      const sevTag =
        sev === 'critical' ? '[Lỗi nghiêm trọng]' : '[Bình thường]';
      const assignee = memberMap.get(inc.assigneeId) || 'Chưa phân công';
      const shortDesc = inc.description.replace(/\s+/g, ' ').trim();
      lines.push(
        `• ${sevTag} ${inc.machineName}: ${shortDesc} (${inc.status} · ${assignee})`
      );
    });
    if (openIncidents.length > 6) {
      lines.push(`• ... và ${openIncidents.length - 6} sự cố đang mở khác.`);
    }
  }

  lines.push('');
  lines.push(`3️⃣ LINH KIỆN DƯỚI ĐỊNH MỨC CẦN MUA BÙ (${lowStockParts.length}):`);
  if (lowStockParts.length === 0) {
    lines.push('• ✅ Tất cả linh kiện dự phòng đều đạt định mức an toàn.');
  } else {
    lowStockParts.slice(0, 8).forEach((part) => {
      const tag = part.stockStatus === 'out' ? 'HẾT HÀNG' : 'Sắp hết';
      lines.push(
        `• [${part.partCode}] ${part.name}: còn ${part.quantity}/${part.minStock} ${part.unit} (${tag})`
      );
    });
    if (lowStockParts.length > 8) {
      lines.push(`• ... và ${lowStockParts.length - 8} linh kiện khác dưới định mức.`);
    }
  }

  return lines.join('\n');
}

export function buildIncidentZaloMessage(
  entry: IncidentEntry,
  options?: { assigneeName?: string }
): string {
  const severity = getIncidentSeverity(entry);
  const severityLabel = INCIDENT_SEVERITY_LABELS[severity];
  const usedParts = entry.usedSpareParts ?? [];
  const replacedText =
    usedParts.length > 0
      ? usedParts.map((sp) => formatUsedSparePartLabel(sp)).join(', ')
      : 'Không thay linh kiện';

  const desc = entry.description.replace(/\s+/g, ' ').trim();
  const resolution = entry.resolution?.replace(/\s+/g, ' ').trim();
  const lines: string[] = [
    `[${severityLabel}] ${entry.machineName} - ${desc}`,
    `• Linh kiện đã thay: ${replacedText}`,
    `• Trạng thái xử lý: ${entry.status}`,
  ];

  if (resolution) {
    lines.push(`• Cách khắc phục: ${resolution}`);
  }

  const metaParts: string[] = [`Ngày: ${formatDateVi(entry.occurredAt)}`];
  if (entry.repairTime?.trim()) {
    metaParts.push(`Thời gian sửa: ${entry.repairTime.trim()}`);
  }
  if (options?.assigneeName?.trim()) {
    metaParts.push(`Người xử lý: ${options.assigneeName.trim()}`);
  }
  lines.push(`• ${metaParts.join(' · ')}`);

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for iframe / restricted permissions
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
