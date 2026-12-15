import {
  AuditLogEntry,
  IncidentEntry,
  MachineProject,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
  WorkspaceBackupPayload,
} from '../types/workplan';
import { isLoanItem } from './loans';
import { isSparePartItem } from './spareParts';
import { getTodayIsoDate } from './workplan';

export const SYSTEM_BACKUP_VERSION = 2;

export interface SystemBackupCounts {
  machines: number;
  tasks: number;
  overtimeEntries: number;
  purchaseMaterials: number;
  spareParts: number;
  incidents: number;
  members: number;
  auditLogs: number;
  totalRecords: number;
}

export interface FullSystemBackupPayload extends WorkspaceBackupPayload {
  appName: string;
  exportedBy?: string;
  counts: SystemBackupCounts;
  purchaseMaterials: MaterialItem[];
  spareParts: MaterialItem[];
}

export interface BuildSystemBackupInput {
  machines: MachineProject[];
  tasks: WorkTask[];
  overtimeEntries: OvertimeEntry[];
  materials: MaterialItem[];
  incidents: IncidentEntry[];
  members: TeamMember[];
  auditLogs?: AuditLogEntry[];
  exportedBy?: string;
  exportedAtIso?: string;
}

export function buildBackupFilename(
  todayIso: string = getTodayIsoDate()
): string {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(todayIso.trim())
    ? todayIso.trim()
    : getTodayIsoDate();
  return `AUTO1_Backup_${cleanDate}.json`;
}

export function computeSystemBackupCounts(input: {
  machines: readonly MachineProject[];
  tasks: readonly WorkTask[];
  overtimeEntries: readonly OvertimeEntry[];
  materials: readonly MaterialItem[];
  incidents: readonly IncidentEntry[];
  members: readonly TeamMember[];
  auditLogs?: readonly AuditLogEntry[];
}): SystemBackupCounts {
  let spareParts = 0;
  let purchaseMaterials = 0;
  for (const item of input.materials) {
    if (isLoanItem(item)) {
      continue;
    }
    if (isSparePartItem(item)) {
      spareParts += 1;
    } else {
      purchaseMaterials += 1;
    }
  }
  const auditLogs = input.auditLogs?.length ?? 0;
  const totalRecords =
    input.machines.length +
    input.tasks.length +
    input.overtimeEntries.length +
    purchaseMaterials +
    spareParts +
    input.incidents.length +
    input.members.length;

  return {
    machines: input.machines.length,
    tasks: input.tasks.length,
    overtimeEntries: input.overtimeEntries.length,
    purchaseMaterials,
    spareParts,
    incidents: input.incidents.length,
    members: input.members.length,
    auditLogs,
    totalRecords,
  };
}

export function buildSystemBackupPayload(
  input: BuildSystemBackupInput
): FullSystemBackupPayload {
  const purchaseMaterials = input.materials.filter(
    (item) => !isSparePartItem(item) && !isLoanItem(item)
  );
  const spareParts = input.materials.filter((item) =>
    isSparePartItem(item)
  );
  const counts = computeSystemBackupCounts(input);

  return {
    version: SYSTEM_BACKUP_VERSION,
    appName: 'TỰ ĐỘNG HOÁ (Nhóm AUTO 1)',
    exportedAt: input.exportedAtIso ?? new Date().toISOString(),
    ...(input.exportedBy ? { exportedBy: input.exportedBy } : {}),
    counts,
    machines: input.machines,
    tasks: input.tasks,
    overtimeEntries: input.overtimeEntries,
    materials: input.materials,
    purchaseMaterials,
    spareParts,
    incidents: input.incidents,
    members: input.members,
    auditLogs: input.auditLogs ?? [],
  };
}

export function serializeSystemBackupJson(
  payload: FullSystemBackupPayload
): string {
  return JSON.stringify(payload, null, 2);
}

export function parseSystemBackupJson(
  rawText: string
): WorkspaceBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File không đúng định dạng JSON hợp lệ.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Cấu trúc file sao lưu không hợp lệ.');
  }

  const data = parsed as Record<string, unknown>;
  if (!Array.isArray(data.members) || !Array.isArray(data.tasks)) {
    throw new Error(
      'File sao lưu thiếu bảng dữ liệu bắt buộc (members hoặc tasks).'
    );
  }

  const combinedMaterials: MaterialItem[] = Array.isArray(data.materials)
    ? (data.materials as MaterialItem[])
    : [
        ...(Array.isArray(data.purchaseMaterials)
          ? (data.purchaseMaterials as MaterialItem[])
          : []),
        ...(Array.isArray(data.spareParts)
          ? (data.spareParts as MaterialItem[])
          : []),
      ];

  return {
    version: typeof data.version === 'number' ? data.version : 1,
    exportedAt:
      typeof data.exportedAt === 'string'
        ? data.exportedAt
        : new Date().toISOString(),
    members: data.members as TeamMember[],
    machines: Array.isArray(data.machines)
      ? (data.machines as MachineProject[])
      : [],
    tasks: data.tasks as WorkTask[],
    overtimeEntries: Array.isArray(data.overtimeEntries)
      ? (data.overtimeEntries as OvertimeEntry[])
      : [],
    materials: combinedMaterials,
    incidents: Array.isArray(data.incidents)
      ? (data.incidents as IncidentEntry[])
      : [],
    auditLogs: Array.isArray(data.auditLogs)
      ? (data.auditLogs as AuditLogEntry[])
      : [],
  };
}

export function downloadSystemBackupJson(
  input: BuildSystemBackupInput,
  todayIso: string = getTodayIsoDate()
): { filename: string; payload: FullSystemBackupPayload } {
  const payload = buildSystemBackupPayload(input);
  const filename = buildBackupFilename(todayIso);
  const jsonText = serializeSystemBackupJson(payload);

  const blob = new Blob([jsonText], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return { filename, payload };
}
