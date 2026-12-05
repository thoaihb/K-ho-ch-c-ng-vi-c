import {
  ModuleKey,
  PermissionAction,
  TeamMember,
  UserPermissions,
  WorkTask,
} from '../types/workplan';

export const ACTIVE_USER_STORAGE_KEY = 'automation_active_user_id_v1';

export const MODULE_KEYS: readonly ModuleKey[] = [
  'machines',
  'workplan',
  'overtime',
  'materials',
  'spare-parts',
  'incidents',
  'audit',
  'drive',
  'summary',
] as const;

export const MODULE_NAMES: Record<ModuleKey, string> = {
  machines: 'Danh mục Máy / Dự án',
  workplan: 'Kế hoạch công việc',
  overtime: 'Báo giờ tăng ca',
  materials: 'Vật tư & Linh kiện',
  'spare-parts': 'Tồn kho (Linh kiện dự phòng)',
  incidents: 'Nhật ký sự cố & Xử lý',
  audit: 'Lịch sử thay đổi (Audit Log)',
  drive: 'Google Drive',
  summary: 'Tổng hợp & Xuất dữ liệu',
};

export const ACTION_NAMES: Record<PermissionAction, string> = {
  view: 'Xem',
  add: 'Thêm mới',
  edit: 'Chỉnh sửa',
  delete: 'Xóa',
};

const AVATAR_PALETTE = [
  '#2563EB',
  '#0D9488',
  '#D97706',
  '#7C3AED',
  '#059669',
  '#DB2777',
  '#4F46E5',
  '#0284C7',
  '#EA580C',
  '#16A34A',
];

export function getDefaultAdminPermissions(): UserPermissions {
  return {
    machines: { view: true, add: true, edit: true, delete: true },
    workplan: { view: true, add: true, edit: true, delete: true },
    overtime: { view: true, add: true, edit: true, delete: true },
    materials: { view: true, add: true, edit: true, delete: true },
    'spare-parts': { view: true, add: true, edit: true, delete: true },
    incidents: { view: true, add: true, edit: true, delete: true },
    audit: { view: true, add: true, edit: true, delete: true },
    drive: { view: true, add: true, edit: true, delete: true },
    summary: { view: true, add: true, edit: true, delete: true },
  };
}

export function getDefaultMemberPermissions(): UserPermissions {
  return {
    machines: { view: true, add: true, edit: true, delete: false },
    workplan: { view: true, add: true, edit: true, delete: false },
    overtime: { view: true, add: true, edit: true, delete: false },
    materials: { view: true, add: true, edit: true, delete: false },
    'spare-parts': { view: true, add: true, edit: true, delete: false },
    incidents: { view: true, add: true, edit: true, delete: false },
    audit: { view: true, add: false, edit: false, delete: false },
    drive: { view: true, add: true, edit: false, delete: false },
    summary: { view: true, add: false, edit: false, delete: false },
  };
}

function stripVietnameseAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function slugifyUsername(name: string, fallbackId = 'member'): string {
  const cleaned = stripVietnameseAccents(name)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();

  if (!cleaned) {
    return fallbackId.toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'member';
  }

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0];
  }
  const givenName = parts[parts.length - 1];
  const familyName = parts[0];
  return `${givenName}.${familyName}`;
}

export function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const first = parts[0][0] ?? '';
  const last = parts[parts.length - 1][0] ?? '';
  return `${first}${last}`.toUpperCase();
}

function mergePermissions(
  rawPerms: unknown,
  isAdmin: boolean
): UserPermissions {
  const base = isAdmin
    ? getDefaultAdminPermissions()
    : getDefaultMemberPermissions();

  if (!rawPerms || typeof rawPerms !== 'object') {
    return base;
  }

  const source = rawPerms as Partial<Record<ModuleKey, Record<string, unknown>>>;
  const merged = { ...base };

  for (const key of MODULE_KEYS) {
    const mod = source[key];
    if (mod && typeof mod === 'object') {
      merged[key] = {
        view: typeof mod.view === 'boolean' ? mod.view : base[key].view,
        add: typeof mod.add === 'boolean' ? mod.add : base[key].add,
        edit: typeof mod.edit === 'boolean' ? mod.edit : base[key].edit,
        delete: typeof mod.delete === 'boolean' ? mod.delete : base[key].delete,
      };
    }
  }

  return merged;
}

export function normalizeTeamMember(
  item: unknown,
  index = 0
): TeamMember | null {
  if (!item || typeof item !== 'object') return null;
  const candidate = item as Record<string, unknown>;
  if (
    typeof candidate.id !== 'string' ||
    !candidate.id.trim() ||
    typeof candidate.name !== 'string' ||
    !candidate.name.trim()
  ) {
    return null;
  }

  const id = candidate.id.trim();
  const name = candidate.name.trim();
  const role =
    typeof candidate.role === 'string' && candidate.role.trim()
      ? candidate.role.trim()
      : 'Kỹ sư Tự động hóa';

  const normalizedAscii = stripVietnameseAccents(name).toLowerCase();
  const isThoaiAdmin =
    normalizedAscii.includes('bui van thoai') ||
    (typeof candidate.username === 'string' &&
      candidate.username.trim().toLowerCase() === 'admin');

  const isAdmin =
    typeof candidate.isAdmin === 'boolean' ? candidate.isAdmin : isThoaiAdmin;

  const username =
    typeof candidate.username === 'string' && candidate.username.trim()
      ? candidate.username.trim().toLowerCase()
      : isThoaiAdmin
      ? 'admin'
      : slugifyUsername(name, id);

  const password =
    typeof candidate.password === 'string' && candidate.password.length > 0
      ? candidate.password
      : '123';

  const email =
    typeof candidate.email === 'string' && candidate.email.trim()
      ? candidate.email.trim()
      : isThoaiAdmin
      ? 'thoaihb@gmail.com'
      : `${username}@automation.vn`;

  const avatarColor =
    typeof candidate.avatarColor === 'string' && candidate.avatarColor.trim()
      ? candidate.avatarColor.trim()
      : AVATAR_PALETTE[index % AVATAR_PALETTE.length];

  return {
    id,
    name,
    role,
    username,
    password,
    email,
    isAdmin,
    isLocked: Boolean(candidate.isLocked),
    avatarColor,
    permissions: mergePermissions(candidate.permissions, isAdmin),
  };
}

export function hasPermission(
  user: TeamMember | null | undefined,
  module: ModuleKey,
  action: PermissionAction
): boolean {
  if (!user || user.isLocked) return false;
  if (user.isAdmin) return true;
  const defaults = getDefaultMemberPermissions();
  const modPerm = user.permissions?.[module];
  if (modPerm && typeof modPerm[action] === 'boolean') {
    return modPerm[action];
  }
  return defaults[module][action];
}

export function getTaskAssignees(
  task: WorkTask,
  members: TeamMember[]
): TeamMember[] {
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const ids =
    Array.isArray(task.assigneeIds) && task.assigneeIds.length > 0
      ? task.assigneeIds
      : task.assigneeId
      ? [task.assigneeId]
      : [];

  const result: TeamMember[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const found = memberMap.get(id);
    if (found) result.push(found);
  }
  return result;
}

function isUserAssignedToTask(user: TeamMember, task: WorkTask): boolean {
  if (Array.isArray(task.assigneeIds) && task.assigneeIds.includes(user.id)) {
    return true;
  }
  return task.assigneeId === user.id;
}

export function canEditTask(
  user: TeamMember | null | undefined,
  task: WorkTask
): boolean {
  if (!user || user.isLocked) return false;
  if (user.isAdmin) return true;
  if (!hasPermission(user, 'workplan', 'edit')) return false;
  return isUserAssignedToTask(user, task);
}

export function canDeleteTask(
  user: TeamMember | null | undefined,
  task: WorkTask
): boolean {
  if (!user || user.isLocked) return false;
  if (user.isAdmin) return true;
  if (!hasPermission(user, 'workplan', 'delete')) return false;
  return isUserAssignedToTask(user, task);
}
