import {
  EmployeeStatus,
  ModuleKey,
  PermissionAction,
  TeamMember,
  UserPermissions,
  WorkTask,
} from '../types/workplan';
import { DEFAULT_MEMBER_PIN } from './pinAuth';
import { UiPreferences, normalizeUiPreferences } from './uiPreferences';

export const ACTIVE_USER_STORAGE_KEY = 'automation_active_user_id_v1';

export const MODULE_KEYS: readonly ModuleKey[] = [
  'machines',
  'workplan',
  'overtime',
  'materials',
  'spare-parts',
  'loans',
  'incidents',
  'audit',
  'drive',
  'summary',
  'settings',
] as const;

export const MODULE_NAMES: Record<ModuleKey, string> = {
  machines: 'Danh mục Máy / Dự án',
  workplan: 'Kế hoạch công việc',
  overtime: 'Báo giờ tăng ca',
  materials: 'Vật tư & Linh kiện',
  'spare-parts': 'Tồn kho (Linh kiện dự phòng)',
  loans: 'Quản lý Vay mượn Đồ & Vật tư',
  incidents: 'Nhật ký sự cố & Xử lý',
  audit: 'Lịch sử thay đổi (Audit Log)',
  drive: 'Google Drive',
  summary: 'Tổng hợp & Xuất dữ liệu',
  settings: 'Cài đặt hệ thống',
};

export const ACTION_NAMES: Record<PermissionAction, string> = {
  view: 'Xem (View)',
  create: 'Thêm mới (Create)',
  update: 'Chỉnh sửa (Update)',
  assign_assignee: 'Sửa người đảm nhận (Assign)',
  delete: 'Xóa (Delete)',
  export: 'Xuất dữ liệu (Export)',
  add: 'Thêm mới (Create)',
  edit: 'Chỉnh sửa (Update)',
};

export const RBAC_ACTIONS: readonly (Extract<
  PermissionAction,
  'view' | 'create' | 'update' | 'assign_assignee' | 'delete' | 'export'
>)[] = [
  'view',
  'create',
  'update',
  'assign_assignee',
  'delete',
  'export',
] as const;

export const ASSIGN_ASSIGNEE_MODULES: readonly ModuleKey[] = [
  'machines',
  'workplan',
  'overtime',
  'incidents',
] as const;

export function moduleSupportsAssignAssignee(moduleKey: ModuleKey): boolean {
  return ASSIGN_ASSIGNEE_MODULES.includes(moduleKey);
}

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
  const result = {} as UserPermissions;
  for (const mod of MODULE_KEYS) {
    result[mod] = {
      view: true,
      create: true,
      update: true,
      assign_assignee: true,
      delete: true,
      export: true,
      add: true,
      edit: true,
    };
  }
  return result;
}

export function getDefaultMemberPermissions(): UserPermissions {
  return {
    machines: { view: true, create: true, update: true, assign_assignee: false, delete: false, export: true, add: true, edit: true },
    workplan: { view: true, create: true, update: true, assign_assignee: false, delete: false, export: true, add: true, edit: true },
    overtime: { view: true, create: true, update: true, assign_assignee: false, delete: false, export: true, add: true, edit: true },
    materials: { view: true, create: true, update: true, assign_assignee: false, delete: false, export: true, add: true, edit: true },
    'spare-parts': { view: true, create: true, update: true, assign_assignee: false, delete: false, export: true, add: true, edit: true },
    loans: { view: true, create: true, update: true, assign_assignee: false, delete: false, export: true, add: true, edit: true },
    incidents: { view: true, create: true, update: true, assign_assignee: false, delete: false, export: true, add: true, edit: true },
    audit: { view: true, create: false, update: false, assign_assignee: false, delete: false, export: false, add: false, edit: false },
    drive: { view: true, create: true, update: false, assign_assignee: false, delete: false, export: true, add: true, edit: false },
    summary: { view: true, create: false, update: false, assign_assignee: false, delete: false, export: true, add: false, edit: false },
    settings: { view: false, create: false, update: false, assign_assignee: false, delete: false, export: false, add: false, edit: false },
  };
}

export type PermissionPreset = 'admin' | 'standard' | 'supervisor' | 'readonly';

export function getPermissionsPreset(preset: PermissionPreset): UserPermissions {
  if (preset === 'admin') {
    return getDefaultAdminPermissions();
  }
  if (preset === 'standard') {
    return getDefaultMemberPermissions();
  }
  if (preset === 'supervisor') {
    const p = getDefaultMemberPermissions();
    for (const k of MODULE_KEYS) {
      p[k] = {
        view: true,
        create: false,
        update: false,
        assign_assignee: false,
        delete: false,
        export: true,
        add: false,
        edit: false,
      };
    }
    p.settings = { view: false, create: false, update: false, assign_assignee: false, delete: false, export: false, add: false, edit: false };
    return p;
  }
  // 'readonly'
  const p = getDefaultMemberPermissions();
  for (const k of MODULE_KEYS) {
    p[k] = {
      view: true,
      create: false,
      update: false,
      assign_assignee: false,
      delete: false,
      export: false,
      add: false,
      edit: false,
    };
  }
  p.settings = { view: false, create: false, update: false, assign_assignee: false, delete: false, export: false, add: false, edit: false };
  return p;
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

export function mergePermissions(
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
      const canCreate =
        typeof mod.create === 'boolean'
          ? mod.create
          : typeof mod.add === 'boolean'
          ? mod.add
          : base[key].create;

      const canUpdate =
        typeof mod.update === 'boolean'
          ? mod.update
          : typeof mod.edit === 'boolean'
          ? mod.edit
          : base[key].update;

      const canView = typeof mod.view === 'boolean' ? mod.view : base[key].view;
      const canAssignAssignee = isAdmin
        ? true
        : moduleSupportsAssignAssignee(key) && typeof mod.assign_assignee === 'boolean'
        ? mod.assign_assignee
        : Boolean(base[key].assign_assignee);
      const canDelete = typeof mod.delete === 'boolean' ? mod.delete : base[key].delete;
      const canExport = typeof mod.export === 'boolean' ? mod.export : base[key].export;

      merged[key] = {
        view: canView,
        create: canCreate,
        update: canUpdate,
        assign_assignee: canAssignAssignee,
        delete: canDelete,
        export: canExport,
        add: canCreate,
        edit: canUpdate,
      };
    }
  }

  return merged;
}

export interface MemberRoleMetaPayload {
  pin?: string;
  password?: string;
  username?: string;
  employeeCode?: string;
  isAdmin?: boolean;
  isLocked?: boolean;
  status?: EmployeeStatus;
  email?: string;
  phone?: string;
  address?: string;
  avatar?: string;
  avatarUrl?: string;
  avatarColor?: string;
  permissions?: Partial<UserPermissions>;
  uiPreferences?: UiPreferences;
}

export function sanitizeAvatarHttpUrl(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^(data:|blob:|javascript:|vbscript:)/i.test(trimmed)) {
    return undefined;
  }
  const drivePatterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /\/d\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
    /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/,
  ];
  for (const re of drivePatterns) {
    const match = trimmed.match(re);
    if (match?.[1] && /drive\.google\.com|googleusercontent\.com/i.test(trimmed)) {
      return `https://lh3.googleusercontent.com/d/${encodeURIComponent(match[1])}`;
    }
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function resolveMemberAvatarUrl(
  member?:
    | Partial<TeamMember>
    | {
        avatarUrl?: unknown;
        avatar?: unknown;
        avatar_url?: unknown;
        role?: unknown;
        permissions?: unknown;
      }
    | null
): string | undefined {
  if (!member || typeof member !== 'object') return undefined;
  const rec = member as Record<string, unknown>;
  const { meta: roleMeta } = parseMemberRoleAndMeta(rec.role);
  const { meta: permMeta } = extractMemberPermMeta(
    rec.permissions ?? rec.user_permissions
  );

  const candidates = [
    rec.avatarUrl,
    rec.avatar,
    rec.avatar_url,
    roleMeta.avatar,
    roleMeta.avatarUrl,
    permMeta.avatar,
    permMeta.avatarUrl,
  ];
  for (const candidate of candidates) {
    const clean = sanitizeAvatarHttpUrl(candidate);
    if (clean) return clean;
  }
  return undefined;
}

const MEM_ROLE_META_REGEX = /\s*<!--MEM_META:([\s\S]*?)-->\s*$/;

export function parseMemberRoleAndMeta(rawRole: unknown): {
  role: string;
  meta: MemberRoleMetaPayload;
} {
  const text = typeof rawRole === 'string' ? rawRole : '';
  const match = MEM_ROLE_META_REGEX.exec(text);
  const cleanRole = (match ? text.slice(0, match.index) : text).trim();
  if (!match?.[1]) {
    return { role: cleanRole, meta: {} };
  }
  try {
    const parsed = JSON.parse(match[1]);
    if (parsed && typeof parsed === 'object') {
      return { role: cleanRole, meta: parsed as MemberRoleMetaPayload };
    }
  } catch {
    // Ignore malformed metadata marker gracefully
  }
  return { role: cleanRole, meta: {} };
}

export function encodeMemberRoleWithMeta(
  rawRole: unknown,
  meta: MemberRoleMetaPayload
): string {
  const cleanRole =
    parseMemberRoleAndMeta(rawRole).role || 'Kỹ sư Tự động hóa';
  const cleanedEntries = Object.entries(meta).filter(
    ([, val]) => val !== undefined
  );
  if (cleanedEntries.length === 0) {
    return cleanRole;
  }
  const compactMeta = Object.fromEntries(cleanedEntries);
  return `${cleanRole}\n<!--MEM_META:${JSON.stringify(compactMeta)}-->`;
}

export function extractMemberPermMeta(rawPerms: unknown): {
  cleanPermissions: unknown;
  meta: MemberRoleMetaPayload;
} {
  if (!rawPerms || typeof rawPerms !== 'object' || Array.isArray(rawPerms)) {
    return { cleanPermissions: rawPerms, meta: {} };
  }
  const record = rawPerms as Record<string, unknown>;
  const rawMeta = record.__memberMeta;
  const meta: MemberRoleMetaPayload =
    rawMeta && typeof rawMeta === 'object' && !Array.isArray(rawMeta)
      ? (rawMeta as MemberRoleMetaPayload)
      : {};
  if (!Object.prototype.hasOwnProperty.call(record, '__memberMeta')) {
    return { cleanPermissions: rawPerms, meta };
  }
  const clone = { ...record };
  delete clone.__memberMeta;
  return { cleanPermissions: clone, meta };
}

export function attachMemberPermMeta(
  rawPerms: unknown,
  meta: MemberRoleMetaPayload
): Record<string, unknown> {
  const { cleanPermissions } = extractMemberPermMeta(rawPerms);
  const base =
    cleanPermissions &&
    typeof cleanPermissions === 'object' &&
    !Array.isArray(cleanPermissions)
      ? { ...(cleanPermissions as Record<string, unknown>) }
      : {};
  const cleanedEntries = Object.entries(meta).filter(
    ([, val]) => val !== undefined
  );
  if (cleanedEntries.length > 0) {
    base.__memberMeta = Object.fromEntries(cleanedEntries);
  }
  return base;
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
  const { role: parsedRole, meta: roleMeta } = parseMemberRoleAndMeta(
    candidate.role
  );
  const role = parsedRole || 'Kỹ sư Tự động hóa';

  const rawPermsInput = candidate.permissions || candidate.user_permissions;
  const { cleanPermissions, meta: permMeta } =
    extractMemberPermMeta(rawPermsInput);
  const fallbackMeta: MemberRoleMetaPayload = {
    ...roleMeta,
    ...permMeta,
  };

  const resolvedUsernameRaw =
    typeof candidate.username === 'string' && candidate.username.trim()
      ? candidate.username.trim()
      : typeof fallbackMeta.username === 'string' && fallbackMeta.username.trim()
      ? fallbackMeta.username.trim()
      : undefined;

  const normalizedAscii = stripVietnameseAccents(name).toLowerCase();
  const isThoaiAdmin =
    normalizedAscii.includes('bui van thoai') ||
    Boolean(
      resolvedUsernameRaw && resolvedUsernameRaw.toLowerCase() === 'admin'
    );

  const isAdmin =
    typeof candidate.isAdmin === 'boolean'
      ? candidate.isAdmin
      : typeof candidate.is_admin === 'boolean'
      ? candidate.is_admin
      : typeof fallbackMeta.isAdmin === 'boolean'
      ? fallbackMeta.isAdmin
      : isThoaiAdmin;

  const username = resolvedUsernameRaw
    ? resolvedUsernameRaw.toLowerCase()
    : isThoaiAdmin
    ? 'admin'
    : slugifyUsername(name, id);

  const metaPin =
    typeof permMeta.pin === 'string' && permMeta.pin.trim().length > 0
      ? permMeta.pin.trim()
      : typeof roleMeta.pin === 'string' && roleMeta.pin.trim().length > 0
      ? roleMeta.pin.trim()
      : undefined;
  const metaPwd =
    typeof permMeta.password === 'string' && permMeta.password.trim().length > 0
      ? permMeta.password.trim()
      : typeof roleMeta.password === 'string' && roleMeta.password.trim().length > 0
      ? roleMeta.password.trim()
      : undefined;
  const rawColPin =
    typeof candidate.pin === 'string' && candidate.pin.trim().length > 0
      ? candidate.pin.trim()
      : undefined;
  const rawColPwd =
    typeof candidate.password === 'string' && candidate.password.trim().length > 0
      ? candidate.password.trim()
      : undefined;
  const resolvedPin = rawColPin ?? metaPin ?? metaPwd ?? rawColPwd;
  const hasCustomPin = Boolean(resolvedPin);
  const effectivePin = resolvedPin ?? DEFAULT_MEMBER_PIN;
  const password = effectivePin;

  const email =
    typeof candidate.email === 'string' && candidate.email.trim()
      ? candidate.email.trim()
      : typeof fallbackMeta.email === 'string' && fallbackMeta.email.trim()
      ? fallbackMeta.email.trim()
      : isThoaiAdmin
      ? 'thoaihb@gmail.com'
      : `${username}@automation.vn`;

  const phone =
    typeof candidate.phone === 'string'
      ? candidate.phone.trim()
      : typeof candidate.phone_number === 'string'
      ? candidate.phone_number.trim()
      : typeof fallbackMeta.phone === 'string'
      ? fallbackMeta.phone.trim()
      : '';

  const address =
    typeof candidate.address === 'string'
      ? candidate.address.trim()
      : typeof fallbackMeta.address === 'string'
      ? fallbackMeta.address.trim()
      : '';

  const avatarUrl = resolveMemberAvatarUrl({
    avatarUrl: candidate.avatarUrl,
    avatar: candidate.avatar,
    avatar_url: candidate.avatar_url,
    role: candidate.role,
    permissions: rawPermsInput,
  });

  const statusRaw =
    typeof candidate.status === 'string' && candidate.status.trim()
      ? candidate.status.trim()
      : typeof fallbackMeta.status === 'string'
      ? fallbackMeta.status.trim()
      : '';
  const status: EmployeeStatus =
    statusRaw === 'Nghỉ phép' ||
    statusRaw === 'Tạm nghỉ' ||
    statusRaw === 'Đã nghỉ việc'
      ? statusRaw
      : 'Đang làm việc';

  const employeeCode =
    typeof candidate.employeeCode === 'string' && candidate.employeeCode.trim()
      ? candidate.employeeCode.trim()
      : typeof candidate.employee_code === 'string' && candidate.employee_code.trim()
      ? candidate.employee_code.trim()
      : typeof fallbackMeta.employeeCode === 'string' &&
        fallbackMeta.employeeCode.trim()
      ? fallbackMeta.employeeCode.trim()
      : `AT-${String(index + 1).padStart(3, '0')}`;

  const avatarColor =
    typeof candidate.avatarColor === 'string' && candidate.avatarColor.trim()
      ? candidate.avatarColor.trim()
      : typeof candidate.avatar_color === 'string' && candidate.avatar_color.trim()
      ? candidate.avatar_color.trim()
      : typeof fallbackMeta.avatarColor === 'string' &&
        fallbackMeta.avatarColor.trim()
      ? fallbackMeta.avatarColor.trim()
      : AVATAR_PALETTE[index % AVATAR_PALETTE.length];

  const isLocked =
    typeof candidate.isLocked === 'boolean'
      ? candidate.isLocked
      : typeof candidate.is_locked === 'boolean'
      ? candidate.is_locked
      : typeof fallbackMeta.isLocked === 'boolean'
      ? fallbackMeta.isLocked
      : false;

  const createdAt =
    typeof candidate.createdAt === 'string'
      ? candidate.createdAt
      : typeof candidate.created_at === 'string'
      ? candidate.created_at
      : undefined;

  const updatedAt =
    typeof candidate.updatedAt === 'string'
      ? candidate.updatedAt
      : typeof candidate.updated_at === 'string'
      ? candidate.updated_at
      : undefined;

  const perms = fallbackMeta.permissions || cleanPermissions;

  const rawUiPrefs =
    candidate.uiPreferences ??
    candidate.ui_preferences ??
    fallbackMeta.uiPreferences;
  const uiPreferences =
    rawUiPrefs && typeof rawUiPrefs === 'object' && !Array.isArray(rawUiPrefs)
      ? normalizeUiPreferences(rawUiPrefs)
      : undefined;

  return {
    id,
    employeeCode,
    name,
    role,
    username,
    pin: effectivePin,
    password,
    hasCustomPin,
    email,
    phone,
    address,
    avatarUrl,
    status,
    isAdmin,
    isLocked: Boolean(isLocked),
    avatarColor,
    permissions: mergePermissions(perms, isAdmin),
    ...(uiPreferences ? { uiPreferences } : {}),
    createdAt,
    updatedAt,
  };
}

export function hasPermission(
  user: TeamMember | null | undefined,
  module: ModuleKey,
  action: PermissionAction
): boolean {
  if (!user || user.isLocked) return false;
  if (user.isAdmin) return true;
  if (module === 'settings') return false; // Settings is strictly Admin-only

  const defaults = getDefaultMemberPermissions();
  const modPerm = user.permissions?.[module];

  // Resolve action alias
  let effectiveAction:
    | 'view'
    | 'create'
    | 'update'
    | 'assign_assignee'
    | 'delete'
    | 'export';
  if (action === 'add' || action === 'create') {
    effectiveAction = 'create';
  } else if (action === 'edit' || action === 'update') {
    effectiveAction = 'update';
  } else {
    effectiveAction = action as
      | 'view'
      | 'assign_assignee'
      | 'delete'
      | 'export';
  }

  if (
    effectiveAction === 'assign_assignee' &&
    !moduleSupportsAssignAssignee(module)
  ) {
    return false;
  }

  if (modPerm) {
    const explicitVal = modPerm[effectiveAction];
    if (typeof explicitVal === 'boolean') {
      return explicitVal;
    }
    // Check legacy aliases
    if (effectiveAction === 'create' && typeof modPerm.add === 'boolean') {
      return modPerm.add;
    }
    if (effectiveAction === 'update' && typeof modPerm.edit === 'boolean') {
      return modPerm.edit;
    }
  }

  return defaults[module]?.[effectiveAction] ?? false;
}

export function canAssignAssignee(
  user: TeamMember | null | undefined,
  module: ModuleKey
): boolean {
  if (!user || user.isLocked) return false;
  if (isUserAdmin(user)) return true;
  return hasPermission(user, module, 'assign_assignee');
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
  if (isUserAdmin(user)) return true;
  if (!hasPermission(user, 'workplan', 'update')) return false;
  if (hasPermission(user, 'workplan', 'assign_assignee')) return true;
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

export function isUserAdmin(user?: TeamMember | null): boolean {
  if (!user || user.isLocked) return false;
  if (user.isAdmin) return true;
  const roleLower = (user.role || '').toLowerCase().trim();
  if (
    roleLower === 'admin' ||
    roleLower.includes('admin') ||
    roleLower.includes('quản trị') ||
    roleLower.includes('trưởng nhóm')
  ) {
    return true;
  }
  const usernameLower = (user.username || '').toLowerCase().trim();
  if (usernameLower === 'admin' || usernameLower === 'thoai.bv') {
    return true;
  }
  return false;
}

export function canManageOvertime(user?: TeamMember | null): boolean {
  if (!user || user.isLocked) return false;
  if (isUserAdmin(user)) return true;
  if (hasPermission(user, 'overtime', 'assign_assignee')) return true;
  const roleLower = (user.role || '').toLowerCase().trim();
  if (
    roleLower.includes('quản lý') ||
    roleLower.includes('chấm ot') ||
    roleLower.includes('supervisor') ||
    roleLower.includes('leader')
  ) {
    return true;
  }
  if (user.permissions?.overtime?.update && user.permissions?.overtime?.delete) {
    return true;
  }
  return false;
}

