import {
  AuditAction,
  AuditLogEntry,
  AuditTargetType,
  TeamMember,
} from '../types/workplan';
import { StorageLike } from './workplan';

export function findMemberForAuditLog(
  log: Pick<AuditLogEntry, 'userId' | 'userUsername' | 'userName'>,
  members: readonly TeamMember[]
): TeamMember | undefined {
  if (log.userId) {
    const byId = members.find((m) => m.id === log.userId);
    if (byId) return byId;
  }
  const usernameNorm = (log.userUsername || '').trim().toLowerCase();
  if (usernameNorm) {
    const byUsername = members.find(
      (m) => (m.username || '').trim().toLowerCase() === usernameNorm
    );
    if (byUsername) return byUsername;
  }
  const nameNorm = (log.userName || '').trim().toLowerCase();
  if (nameNorm) {
    return members.find((m) => m.name.trim().toLowerCase() === nameNorm);
  }
  return undefined;
}

export const AUDIT_STORAGE_KEY = 'automation_audit_logs_v1';
const MAX_AUDIT_LOGS = 500;

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  create: 'Tạo mới',
  update: 'Cập nhật',
  delete: 'Xóa',
  status_change: 'Đổi trạng thái',
  progress_change: 'Cập nhật tiến độ',
  progress_update: 'Cập nhật tiến độ',
  assign: 'Phân công',
  permission_change: 'Phân quyền',
  login: 'Đăng nhập / Phiên',
  export: 'Xuất / Đồng bộ',
  import: 'Khôi phục dữ liệu',
};

export const AUDIT_TARGET_LABELS: Record<AuditTargetType, string> = {
  machine: 'Máy / Dự án',
  task: 'Công việc',
  material: 'Vật tư & Linh kiện',
  incident: 'Sự cố & Xử lý',
  overtime: 'Tăng ca',
  member: 'Tài khoản / Phân quyền',
  system: 'Hệ thống',
};

export function formatAuditTimestamp(date: Date = new Date()): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
}

export function createAuditEntry(
  performer: { id: string; name: string; username?: string; role?: string },
  action: AuditAction,
  targetType: AuditTargetType,
  targetId: string,
  targetName: string,
  details: string,
  machineCode?: string,
  machineName?: string
): AuditLogEntry {
  const now = new Date();
  return {
    id: `audit-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now.toISOString(),
    formattedTime: formatAuditTimestamp(now),
    userId: performer.id,
    userName: performer.name,
    userUsername: performer.username || 'member',
    userRole: performer.role || 'Kỹ sư Tự động hóa',
    action,
    targetType,
    targetId,
    targetName,
    ...(machineCode ? { machineCode } : {}),
    ...(machineName ? { machineName } : {}),
    details,
  };
}

export function loadAuditLogsFromStorage(storage: StorageLike): AuditLogEntry[] {
  try {
    const raw = storage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is AuditLogEntry => {
        if (!item || typeof item !== 'object') return false;
        const c = item as Record<string, unknown>;
        return (
          typeof c.id === 'string' &&
          typeof c.timestamp === 'string' &&
          typeof c.formattedTime === 'string' &&
          typeof c.userId === 'string' &&
          typeof c.userName === 'string' &&
          typeof c.action === 'string' &&
          typeof c.targetType === 'string' &&
          typeof c.details === 'string'
        );
      })
      .slice(0, MAX_AUDIT_LOGS);
  } catch {
    return [];
  }
}
