import {
  AttachmentItem,
  AuditAction,
  AuditLogEntry,
  AuditTargetType,
  INCIDENT_STATUSES,
  IncidentEntry,
  IncidentSeverity,
  IncidentStatus,
  MACHINE_STATUSES,
  MATERIAL_STATUSES,
  MachineProject,
  MachineStatus,
  MaterialItem,
  MaterialStatus,
  OVERTIME_DAY_TYPES,
  OvertimeDayType,
  OvertimeEntry,
  TASK_STATUSES,
  TaskStatus,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  AUDIT_TARGET_LABELS,
  formatAuditTimestamp,
} from '../utils/auditLog';
import {
  encodeMachineDescriptionWithAttachments,
  findMachineForRecord,
  normalizeMachineStatus,
  normalizeProductionLine,
  parseMachineDescriptionAndAttachments,
} from '../utils/machines';
import { normalizeIncidentSeverity } from '../utils/operations';
import { normalizeIncidentSparePartUsages } from '../utils/incidentSpareParts';
import {
  MemberRoleMetaPayload,
  attachMemberPermMeta,
  encodeMemberRoleWithMeta,
  extractMemberPermMeta,
  getDefaultMemberPermissions,
  normalizeTeamMember,
  parseMemberRoleAndMeta,
  resolveMemberAvatarUrl,
  slugifyUsername,
} from '../utils/rbac';
import {
  formatMaterialQuantityWithUnit,
  normalizeMaterialUnit,
  parseQuantityAndUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import {
  clampProgress,
  createAttachmentId,
  deduplicateMembersById,
  getTodayIsoDate,
} from '../utils/workplan';
import {
  DEFAULT_MEMBER_PIN,
  TEAM_MEMBERS_PIN_SQL,
  resolveEffectiveMemberPin,
} from '../utils/pinAuth';
import {
  TEAM_MEMBERS_UI_PREFS_SQL,
  UiPreferences,
  normalizeUiPreferences,
} from '../utils/uiPreferences';
import {
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveDownloadUrl,
} from './googleDriveWebhook';
import {
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  SupabaseRawErrorInfo,
  extractSupabaseErrorInfo,
  formatSupabaseError,
  getSupabaseClient,
  isUsingDefaultSupabaseConfig,
  restoreDefaultSupabaseConfig,
} from './supabaseClient';

export {
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  isUsingDefaultSupabaseConfig,
  restoreDefaultSupabaseConfig,
};
import {
  DailyOvertimeReport,
  createEmptyDailyReport,
  decodeOvertimeNotes,
  isBuiVanThoai,
} from '../types/overtimeReport';
import {
  calculateElapsedHours,
  computeDayReportMeta,
} from '../utils/lunarDate';

export interface WorkspaceSnapshot {
  members: TeamMember[];
  machines: MachineProject[];
  tasks: WorkTask[];
  overtimeEntries: OvertimeEntry[];
  materials: MaterialItem[];
  incidents: IncidentEntry[];
}

export interface SupabaseFetchResult {
  isEmpty: boolean;
  data: WorkspaceSnapshot;
  loadedYear?: number;
  includeAllYears?: boolean;
}

export interface AuditLogPageResult {
  logs: AuditLogEntry[];
  hasMore: boolean;
  oldestTimestamp: string | null;
  includeAll: boolean;
}

export type SupabaseRealtimeEventType = 'INSERT' | 'UPDATE' | 'DELETE' | string;

export interface SupabaseRealtimeChangeEvent {
  table: string;
  eventType: SupabaseRealtimeEventType;
  newRow: Record<string, unknown> | null;
  oldRow: Record<string, unknown> | null;
}

export const DEFAULT_AUDIT_DAYS_BACK = 90;
export const DEFAULT_AUDIT_PAGE_LIMIT = 200;

export function getYearDateRange(year: number): {
  year: number;
  startIso: string;
  endIso: string;
  nextYearStartIso: string;
} {
  const safeYear = Number.isFinite(year) ? Math.floor(year) : new Date().getFullYear();
  return {
    year: safeYear,
    startIso: `${safeYear}-01-01`,
    endIso: `${safeYear}-12-31`,
    nextYearStartIso: `${safeYear + 1}-01-01`,
  };
}

export function getAuditCutoffIso(
  daysBack: number = DEFAULT_AUDIT_DAYS_BACK,
  referenceDate: Date = new Date()
): string {
  const safeDays = Number.isFinite(daysBack) && daysBack > 0 ? daysBack : DEFAULT_AUDIT_DAYS_BACK;
  const cutoff = new Date(referenceDate.getTime() - safeDays * 24 * 60 * 60 * 1000);
  return cutoff.toISOString();
}

export function upsertRecordById<T extends { id: string }>(
  prev: readonly T[],
  record: T,
  position: 'start' | 'end' = 'start'
): T[] {
  const idx = prev.findIndex((item) => item.id === record.id);
  if (idx >= 0) {
    const next = [...prev];
    next[idx] = record;
    return next;
  }
  return position === 'start' ? [record, ...prev] : [...prev, record];
}

export function mergeRecordsById<T extends { id: string }>(
  prev: readonly T[],
  incoming: readonly T[],
  position: 'start' | 'end' = 'start'
): T[] {
  if (incoming.length === 0) return [...prev];
  const incomingMap = new Map(incoming.map((item) => [item.id, item]));
  const updatedExisting = prev.map((item) => incomingMap.get(item.id) ?? item);
  const existingIds = new Set(prev.map((item) => item.id));
  const brandNew = incoming.filter((item) => !existingIds.has(item.id));
  return position === 'start'
    ? [...brandNew, ...updatedExisting]
    : [...updatedExisting, ...brandNew];
}

export function removeRecordById<T extends { id: string }>(
  prev: readonly T[],
  id: string
): T[] {
  return prev.filter((item) => item.id !== id);
}

export { TEAM_MEMBERS_PIN_SQL };

export interface TeamMemberRow {
  id: string;
  name: string;
  role: string;
  employee_code?: string;
  username?: string;
  pin?: string | null;
  password?: string;
  email?: string;
  phone?: string;
  address?: string;
  avatar_url?: string | null;
  avatar_color?: string;
  status?: string;
  is_admin?: boolean;
  is_locked?: boolean;
  permissions?: unknown;
  ui_preferences?: unknown;
  created_at?: string;
  updated_at?: string;
}

export interface MachineRow {
  id: string;
  code: string;
  name: string;
  description: string;
  start_date: string;
  status: string;
  updated_at?: string;
}

export interface WorkTaskRow {
  id: string;
  created_date: string;
  machine_id: string | null;
  main_content: string;
  detail_content: string;
  target_date: string;
  completed_at?: string | null;
  assignee_id: string | null;
  status: string;
  progress: number;
  notes: string;
}

export interface OvertimeRow {
  id: string;
  overtime_date: string;
  member_id: string;
  hours: number | string;
  day_type: string;
  content: string;
  notes: string;
  created_at?: string;
}

export interface MaterialRow {
  id: string;
  name: string;
  name_cn?: string | null;
  spec_code: string;
  quantity: number | string;
  unit: string;
  supplier_link?: string | null;
  supplier?: string | null;
  link?: string | null;
  image_url?: string | null;
  machine_id: string | null;
  project_name: string;
  status: string;
  notes: string;
  updated_at?: string;
}

export interface IncidentRow {
  id: string;
  occurred_at: string;
  repair_time: string;
  machine_id: string | null;
  machine_name: string;
  description: string;
  resolution: string;
  assignee_id: string | null;
  status: string;
  severity?: string | null;
}

export interface AttachmentRow {
  id: string;
  task_id: string | null;
  incident_id: string | null;
  name: string;
  size_bytes: number | string;
  mime_type: string;
  external_url: string | null;
  data_url: string | null;
  added_at: string;
}

function toIsoDateOnly(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  return fallback;
}

export function sanitizeSafeExternalUrl(url?: string | null): string | undefined {
  return sanitizeSafeHttpUrl(url);
}

export function sanitizeSafeDataUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function mapMemberFromRow(row: TeamMemberRow, index = 0): TeamMember {
  const normalized = normalizeTeamMember(row, index);
  if (normalized) return normalized;
  return {
    id: row.id,
    name: row.name,
    role: row.role || 'Kỹ sư Tự động hóa',
    username: row.id,
    pin: DEFAULT_MEMBER_PIN,
    password: DEFAULT_MEMBER_PIN,
    hasCustomPin: false,
    isAdmin: false,
    isLocked: false,
    avatarColor: '#2563EB',
    permissions: getDefaultMemberPermissions(),
  };
}

export function mapMemberToRow(member: TeamMember): TeamMemberRow {
  const cleanRole =
    parseMemberRoleAndMeta(member.role).role || 'Kỹ sư Tự động hóa';
  const { cleanPermissions } = extractMemberPermMeta(member.permissions);
  const effectivePin = resolveEffectiveMemberPin(member);
  // Tuyệt đối không lưu chuỗi Base64 (data:image/...) vào Supabase team_members.avatar_url hoặc MEM_META
  const safeAvatarUrl =
    sanitizeSafeExternalUrl(member.avatarUrl) || resolveMemberAvatarUrl(member);
  const safeRoleAvatar = resolveMemberAvatarUrl(member);
  const roleWithAvatarMeta = safeRoleAvatar
    ? encodeMemberRoleWithMeta(cleanRole, { avatar: safeRoleAvatar })
    : cleanRole;
  return {
    id: member.id,
    name: member.name.trim(),
    role: roleWithAvatarMeta,
    employee_code: member.employeeCode || undefined,
    username: member.username || undefined,
    pin: effectivePin,
    password: effectivePin,
    email: member.email || undefined,
    phone: member.phone || '',
    address: member.address || '',
    avatar_url: safeAvatarUrl || undefined,
    avatar_color: member.avatarColor || '#2563EB',
    status: member.status || 'Đang làm việc',
    is_admin: Boolean(member.isAdmin),
    is_locked: Boolean(member.isLocked),
    permissions: cleanPermissions || {},
    ...(member.uiPreferences
      ? { ui_preferences: normalizeUiPreferences(member.uiPreferences) }
      : {}),
    updated_at: new Date().toISOString(),
  };
}

export function mapMachineFromRow(row: MachineRow): MachineProject {
  const today = getTodayIsoDate();
  const status = normalizeMachineStatus(row.status);
  const parsed = parseMachineDescriptionAndAttachments(row.description);
  const line =
    normalizeProductionLine((row as { line?: string | null }).line) ??
    parsed.line;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: parsed.description,
    ...(line ? { line } : {}),
    startDate: toIsoDateOnly(row.start_date, today),
    status,
    ...(parsed.attachments.length > 0
      ? { attachments: parsed.attachments }
      : {}),
    ...(parsed.stageProgress ? { stageProgress: parsed.stageProgress } : {}),
    updatedAt: toIsoDateOnly(row.updated_at, today),
  };
}

export function mapMachineToRow(
  machine: MachineProject
): Omit<MachineRow, 'updated_at'> {
  return {
    id: machine.id,
    code: machine.code.trim(),
    name: machine.name.trim(),
    description: encodeMachineDescriptionWithAttachments(
      machine.description ?? '',
      machine.attachments,
      machine.stageProgress,
      machine.line
    ),
    start_date: toIsoDateOnly(machine.startDate, getTodayIsoDate()),
    status: normalizeMachineStatus(machine.status),
  };
}

export function mapAttachmentFromRow(row: AttachmentRow): AttachmentItem {
  const externalUrl = sanitizeSafeExternalUrl(row.external_url);
  const driveFileId = extractGoogleDriveFileId(externalUrl);
  return {
    id: row.id,
    name: row.name,
    size: Number(row.size_bytes) || 0,
    mimeType: row.mime_type || 'application/octet-stream',
    ...(externalUrl ? { externalUrl, viewUrl: externalUrl } : {}),
    ...(driveFileId
      ? {
          driveFileId,
          directImageUrl: getGoogleDriveDirectImageUrl(driveFileId),
          downloadUrl: getGoogleDriveDownloadUrl(driveFileId),
        }
      : {}),
    addedAt: toIsoDateOnly(row.added_at, getTodayIsoDate()),
  };
}

export function mapAttachmentToRow(
  att: AttachmentItem,
  parent: { taskId?: string; incidentId?: string }
): AttachmentRow {
  const today = getTodayIsoDate();
  const safeExtUrl = sanitizeSafeExternalUrl(att.externalUrl || att.viewUrl);
  const id =
    typeof att.id === 'string' && att.id.trim()
      ? att.id.trim()
      : createAttachmentId('att');
  return {
    id,
    task_id: parent.taskId ?? null,
    incident_id: parent.incidentId ?? null,
    name: att.name.trim() || 'file',
    size_bytes: Math.max(0, Math.round(Number(att.size) || 0)),
    mime_type: att.mimeType || 'application/octet-stream',
    external_url: safeExtUrl ?? null,
    data_url: null, // Tuyệt đối không lưu Base64 nặng vào Supabase Database
    added_at: toIsoDateOnly(att.addedAt, today),
  };
}

export function prepareAttachmentRowsForUpsert(
  attachments: AttachmentItem[],
  parent: { taskId?: string; incidentId?: string }
): AttachmentRow[] {
  const seenIds = new Set<string>();
  return attachments.map((att) => {
    const row = mapAttachmentToRow(att, parent);
    let uniqueId = row.id;
    while (!uniqueId || seenIds.has(uniqueId)) {
      uniqueId = createAttachmentId('att');
    }
    seenIds.add(uniqueId);
    return uniqueId === row.id ? row : { ...row, id: uniqueId };
  });
}

const TASK_META_REGEX = /\n?<!--TASK_META:([\s\S]*?)-->\s*$/;

export function stripTaskMetaMarker(rawNotes: string): string {
  return (rawNotes || '').replace(TASK_META_REGEX, '').trimEnd();
}

export function encodeTaskNotesWithMeta(
  notes: string,
  meta: { completedAt?: string }
): string {
  const cleanNotes = stripTaskMetaMarker(notes);
  const payload: Record<string, unknown> = {};
  if (
    meta.completedAt &&
    typeof meta.completedAt === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(meta.completedAt.trim())
  ) {
    payload.completedAt = meta.completedAt.trim();
  }
  if (Object.keys(payload).length === 0) {
    return cleanNotes;
  }
  const marker = `<!--TASK_META:${JSON.stringify(payload)}-->`;
  return cleanNotes ? `${cleanNotes}\n${marker}` : marker;
}

export function parseTaskNotesAndMeta(
  rawNotes: string | null | undefined,
  rawCompletedAtCol?: unknown
): {
  notes: string;
  completedAt?: string;
} {
  const text = typeof rawNotes === 'string' ? rawNotes : '';
  const match = TASK_META_REGEX.exec(text);
  const cleanNotes = match ? text.slice(0, match.index).trimEnd() : text;
  let markerCompletedAt: string | undefined;

  if (match?.[1]) {
    try {
      const parsed = JSON.parse(match[1]) as Record<string, unknown>;
      if (
        typeof parsed.completedAt === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.completedAt.trim())
      ) {
        markerCompletedAt = parsed.completedAt.trim();
      }
    } catch {
      // Ignore malformed marker metadata
    }
  }

  let colCompletedAt: string | undefined;
  if (typeof rawCompletedAtCol === 'string' && rawCompletedAtCol.trim()) {
    const normalized = toIsoDateOnly(rawCompletedAtCol.trim(), '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
      colCompletedAt = normalized;
    }
  }

  return {
    notes: cleanNotes,
    ...(colCompletedAt || markerCompletedAt
      ? { completedAt: colCompletedAt || markerCompletedAt }
      : {}),
  };
}

export function mapTaskFromRow(
  row: WorkTaskRow,
  attachments: AttachmentItem[]
): WorkTask {
  const today = getTodayIsoDate();
  const status = TASK_STATUSES.includes(row.status as TaskStatus)
    ? (row.status as TaskStatus)
    : 'Đang thực hiện';
  const { notes, completedAt } = parseTaskNotesAndMeta(
    row.notes,
    row.completed_at
  );
  return {
    id: row.id,
    createdAt: toIsoDateOnly(row.created_date, today),
    ...(row.machine_id ? { machineId: row.machine_id } : {}),
    mainContent: row.main_content,
    detailContent: row.detail_content ?? '',
    targetDate: toIsoDateOnly(row.target_date, today),
    ...(completedAt ? { completedAt } : {}),
    assigneeId: row.assignee_id ?? '',
    status,
    progress: clampProgress(Number(row.progress) || 0),
    attachments,
    notes,
  };
}

export function mapTaskToRow(
  task: WorkTask,
  validMachineIds?: Set<string>,
  validMemberIds?: Set<string>
): WorkTaskRow {
  const today = getTodayIsoDate();
  const machineId =
    task.machineId &&
    (!validMachineIds || validMachineIds.has(task.machineId))
      ? task.machineId
      : null;
  const assigneeId =
    task.assigneeId &&
    (!validMemberIds || validMemberIds.has(task.assigneeId))
      ? task.assigneeId
      : null;
  const encodedNotes = encodeTaskNotesWithMeta(task.notes ?? '', {
    completedAt:
      task.status === 'Hoàn thành' ? task.completedAt : undefined,
  });

  return {
    id: task.id,
    created_date: toIsoDateOnly(task.createdAt, today),
    machine_id: machineId,
    main_content: task.mainContent.trim(),
    detail_content: task.detailContent ?? '',
    target_date: toIsoDateOnly(task.targetDate, today),
    assignee_id: assigneeId,
    status: task.status,
    progress: clampProgress(task.progress),
    notes: encodedNotes,
  };
}

export function mapOvertimeFromRow(row: OvertimeRow): OvertimeEntry {
  const today = getTodayIsoDate();
  const dayType = OVERTIME_DAY_TYPES.includes(row.day_type as OvertimeDayType)
    ? (row.day_type as OvertimeDayType)
    : 'Ngày thường';
  return {
    id: row.id,
    date: toIsoDateOnly(row.overtime_date, today),
    memberId: row.member_id,
    hours: Math.max(0, Math.round(Number(row.hours) * 100) / 100),
    dayType,
    content: row.content,
    notes: row.notes ?? '',
    createdAt: toIsoDateOnly(row.created_at, today),
  };
}

export function mapOvertimeToRow(entry: OvertimeEntry): Omit<OvertimeRow, 'created_at'> {
  const today = getTodayIsoDate();
  const rawHours = Number(entry.hours);
  const safeHours = !Number.isFinite(rawHours) || rawHours < 0 ? 0 : Number(rawHours.toFixed(2));
  return {
    id: entry.id,
    overtime_date: toIsoDateOnly(entry.date, today),
    member_id: entry.memberId,
    hours: safeHours,
    day_type: entry.dayType,
    content: entry.content.trim(),
    notes: entry.notes ?? '',
  };
}

export function mapMaterialFromRow(row: MaterialRow): MaterialItem {
  const today = getTodayIsoDate();
  const status = MATERIAL_STATUSES.includes(row.status as MaterialStatus)
    ? (row.status as MaterialStatus)
    : 'Cần đặt';
  const nameCn =
    typeof row.name_cn === 'string' && row.name_cn.trim()
      ? row.name_cn.trim()
      : undefined;
  const rawSupplierCandidate =
    (typeof row.supplier_link === 'string' && row.supplier_link.trim()) ||
    (typeof row.supplier === 'string' && row.supplier.trim()) ||
    (typeof row.link === 'string' && row.link.trim()) ||
    '';
  const supplierLink = sanitizeSafeExternalUrl(rawSupplierCandidate);
  const rawImageUrl = sanitizeSafeExternalUrl(row.image_url);
  const driveId = rawImageUrl ? extractGoogleDriveFileId(rawImageUrl) : null;
  const imageUrl =
    rawImageUrl && /lh3\.googleusercontent\.com\/d\//i.test(rawImageUrl)
      ? rawImageUrl
      : driveId
      ? getGoogleDriveDirectImageUrl(driveId)
      : rawImageUrl;
  const isSparePart = String(row.project_name || '')
    .trim()
    .toUpperCase()
    .startsWith('[SPARE_PART]');
  const parsedQty = parseQuantityAndUnit(row.quantity, row.unit, {
    allowZero: isSparePart,
  });

  return {
    id: row.id,
    name: row.name,
    ...(nameCn ? { nameCn } : {}),
    specCode: row.spec_code ?? '',
    quantity: parsedQty.quantity,
    unit: parsedQty.unit,
    ...(supplierLink ? { supplierLink } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(row.machine_id ? { machineId: row.machine_id } : {}),
    projectName: row.project_name ?? '',
    status,
    notes: row.notes ?? '',
    updatedAt: toIsoDateOnly(row.updated_at, today),
  };
}

export function mapMaterialToRow(
  item: MaterialItem,
  validMachineIds?: Set<string>
): Omit<MaterialRow, 'updated_at'> {
  const machineId =
    item.machineId &&
    (!validMachineIds || validMachineIds.has(item.machineId))
      ? item.machineId
      : null;
  const isSparePart = String(item.projectName || '')
    .trim()
    .toUpperCase()
    .startsWith('[SPARE_PART]');
  const rawQty = Number(item.quantity);
  const safeQty = isSparePart
    ? Number.isFinite(rawQty) && rawQty >= 0
      ? Math.round(rawQty * 100) / 100
      : 0
    : Number.isFinite(rawQty) && rawQty > 0
    ? Math.max(0.01, Math.round(rawQty * 100) / 100)
    : 1;

  return stripUndefinedFields<Omit<MaterialRow, 'updated_at'>>({
    id: item.id,
    name: item.name.trim(),
    name_cn: item.nameCn?.trim() || null,
    spec_code: item.specCode ?? '',
    quantity: safeQty,
    unit: normalizeMaterialUnit(item.unit),
    supplier_link: sanitizeSafeExternalUrl(item.supplierLink) ?? null,
    // Tuyệt đối không lưu chuỗi Base64 (data:image/...) vào Supabase materials.image_url
    image_url: sanitizeSafeExternalUrl(item.imageUrl) ?? null,
    machine_id: machineId,
    project_name: (item.projectName ?? '').trim(),
    status: item.status,
    notes: item.notes ?? '',
  });
}

const INCIDENT_META_REGEX = /\n?<!--INC_META:([\s\S]*?)-->\s*$/;

export function stripIncidentSeverityMarker(rawResolution: string): string {
  return (rawResolution || '').replace(INCIDENT_META_REGEX, '').trimEnd();
}

export function encodeIncidentResolutionWithSeverity(
  resolution: string,
  severity: IncidentSeverity,
  usedSpareParts?: IncidentEntry['usedSpareParts'],
  options?: { omitSeverity?: boolean }
): string {
  const cleanRes = stripIncidentSeverityMarker(resolution);
  const normalizedParts = normalizeIncidentSparePartUsages(usedSpareParts);
  const payload: Record<string, unknown> = {};

  if (!options?.omitSeverity && severity === 'critical') {
    payload.severity = 'critical';
  }
  if (normalizedParts.length > 0) {
    payload.usedSpareParts = normalizedParts;
  }

  if (Object.keys(payload).length === 0) {
    return cleanRes;
  }

  const meta = `<!--INC_META:${JSON.stringify(payload)}-->`;
  return cleanRes ? `${cleanRes}\n${meta}` : meta;
}

export function parseIncidentResolutionAndSeverity(
  rawResolution: string | null | undefined,
  rawSeverityCol?: unknown
): {
  resolution: string;
  severity: IncidentSeverity;
  usedSpareParts: NonNullable<IncidentEntry['usedSpareParts']>;
} {
  const text = typeof rawResolution === 'string' ? rawResolution : '';
  const match = INCIDENT_META_REGEX.exec(text);
  let markerSeverity: IncidentSeverity | undefined;
  let usedSpareParts: NonNullable<IncidentEntry['usedSpareParts']> = [];
  const cleanResolution = match
    ? text.slice(0, match.index).trimEnd()
    : text;

  if (match?.[1]) {
    try {
      const parsed = JSON.parse(match[1]) as {
        severity?: unknown;
        usedSpareParts?: unknown;
      };
      if (parsed && parsed.severity !== undefined) {
        markerSeverity = normalizeIncidentSeverity(parsed.severity);
      }
      if (parsed && Array.isArray(parsed.usedSpareParts)) {
        usedSpareParts = normalizeIncidentSparePartUsages(parsed.usedSpareParts);
      }
    } catch {
      // Ignore malformed marker gracefully
    }
  }

  const colSeverity =
    typeof rawSeverityCol === 'string' && rawSeverityCol.trim()
      ? normalizeIncidentSeverity(rawSeverityCol)
      : undefined;

  return {
    resolution: cleanResolution,
    severity: colSeverity ?? markerSeverity ?? 'normal',
    usedSpareParts,
  };
}

export function mapIncidentFromRow(
  row: IncidentRow,
  attachments: AttachmentItem[]
): IncidentEntry {
  const today = getTodayIsoDate();
  const status = INCIDENT_STATUSES.includes(row.status as IncidentStatus)
    ? (row.status as IncidentStatus)
    : 'Đang xử lý';
  const parsed = parseIncidentResolutionAndSeverity(
    row.resolution,
    row.severity
  );
  return {
    id: row.id,
    occurredAt: toIsoDateOnly(row.occurred_at, today),
    repairTime: row.repair_time ?? '',
    ...(row.machine_id ? { machineId: row.machine_id } : {}),
    machineName: row.machine_name,
    description: row.description,
    resolution: parsed.resolution,
    assigneeId: row.assignee_id ?? '',
    status,
    severity: parsed.severity,
    attachments,
    ...(parsed.usedSpareParts.length > 0
      ? { usedSpareParts: parsed.usedSpareParts }
      : {}),
  };
}

export function mapIncidentToRow(
  entry: IncidentEntry,
  validMachineIds?: Set<string>,
  validMemberIds?: Set<string>,
  options?: { includeSeverityCol?: boolean }
): IncidentRow {
  const today = getTodayIsoDate();
  const machineId =
    entry.machineId &&
    (!validMachineIds || validMachineIds.has(entry.machineId))
      ? entry.machineId
      : null;
  const assigneeId =
    entry.assigneeId &&
    (!validMemberIds || validMemberIds.has(entry.assigneeId))
      ? entry.assigneeId
      : null;
  const severity = normalizeIncidentSeverity(entry.severity);
  const includeSeverityCol =
    options?.includeSeverityCol ?? detectedIncidentHasSeverityCol !== false;

  const row: IncidentRow = {
    id: entry.id,
    occurred_at: toIsoDateOnly(entry.occurredAt, today),
    repair_time: entry.repairTime ?? '',
    machine_id: machineId,
    machine_name: entry.machineName.trim(),
    description: entry.description.trim(),
    resolution: encodeIncidentResolutionWithSeverity(
      entry.resolution ?? '',
      severity,
      entry.usedSpareParts,
      { omitSeverity: includeSeverityCol }
    ),
    assignee_id: assigneeId,
    status: entry.status,
  };
  if (includeSeverityCol) {
    row.severity = severity;
  }
  return row;
}

export function assembleWorkspaceFromRows(rows: {
  members: TeamMemberRow[];
  machines: MachineRow[];
  tasks: WorkTaskRow[];
  overtimeEntries: OvertimeRow[];
  materials: MaterialRow[];
  incidents: IncidentRow[];
  attachments: AttachmentRow[];
}): SupabaseFetchResult {
  const taskAttMap = new Map<string, AttachmentItem[]>();
  const incAttMap = new Map<string, AttachmentItem[]>();

  for (const rawAtt of rows.attachments) {
    const item = mapAttachmentFromRow(rawAtt);
    if (rawAtt.task_id) {
      const list = taskAttMap.get(rawAtt.task_id) ?? [];
      list.push(item);
      taskAttMap.set(rawAtt.task_id, list);
    } else if (rawAtt.incident_id) {
      const list = incAttMap.get(rawAtt.incident_id) ?? [];
      list.push(item);
      incAttMap.set(rawAtt.incident_id, list);
    }
  }

  const members = deduplicateMembersById(
    rows.members.map((m, idx) => mapMemberFromRow(m, idx))
  );
  const machines = rows.machines.map(mapMachineFromRow);
  const tasks = rows.tasks.map((t) =>
    mapTaskFromRow(t, taskAttMap.get(t.id) ?? [])
  );
  const overtimeEntries = rows.overtimeEntries.map(mapOvertimeFromRow);
  const materials = rows.materials.map(mapMaterialFromRow);
  const incidents = rows.incidents.map((inc) =>
    mapIncidentFromRow(inc, incAttMap.get(inc.id) ?? [])
  );

  const isEmpty =
    members.length === 0 &&
    machines.length === 0 &&
    tasks.length === 0 &&
    overtimeEntries.length === 0 &&
    materials.length === 0 &&
    incidents.length === 0;

  return {
    isEmpty,
    data: {
      members,
      machines,
      tasks,
      overtimeEntries,
      materials,
      incidents,
    },
  };
}

export const TEAM_MEMBER_SELECT_COLUMNS = [
  'id',
  'name',
  'role',
  'employee_code',
  'username',
  'pin',
  'password',
  'email',
  'phone',
  'address',
  'avatar_url',
  'avatar_color',
  'status',
  'is_admin',
  'is_locked',
  'permissions',
  'ui_preferences',
  'created_at',
  'updated_at',
] as const;

export const MACHINE_BASE_SELECT_COLUMNS =
  'id, code, name, description, start_date, status';

export const MACHINE_SELECT_COLUMNS = `${MACHINE_BASE_SELECT_COLUMNS}, updated_at`;

export const WORK_TASK_SELECT_COLUMNS =
  'id, created_date, machine_id, main_content, detail_content, target_date, assignee_id, status, progress, notes';

export const OVERTIME_BASE_SELECT_COLUMNS =
  'id, overtime_date, member_id, hours, day_type, content, notes';

export const OVERTIME_SELECT_COLUMNS = `${OVERTIME_BASE_SELECT_COLUMNS}, created_at`;

export const MATERIAL_SELECT_COLUMNS = [
  'id',
  'name',
  'name_cn',
  'spec_code',
  'quantity',
  'unit',
  'supplier_link',
  'image_url',
  'machine_id',
  'project_name',
  'status',
  'notes',
  'updated_at',
] as const;

export const INCIDENT_BASE_SELECT_COLUMNS =
  'id, occurred_at, repair_time, machine_id, machine_name, description, resolution, assignee_id, status';

export const INCIDENT_WITH_SEVERITY_SELECT_COLUMNS = `${INCIDENT_BASE_SELECT_COLUMNS}, severity`;

// Tuyệt đối KHÔNG select cột data_url để tránh tải chuỗi Base64 nặng từ Supabase
export const ATTACHMENT_SELECT_COLUMNS =
  'id, task_id, incident_id, name, size_bytes, mime_type, external_url, added_at';

const skippedSelectMemberCols = new Set<string>();
const skippedSelectMaterialCols = new Set<string>();
let detectedMachineHasUpdatedAtCol: boolean | null = null;
let detectedOvertimeHasCreatedAtCol: boolean | null = null;
let detectedMaterialHasCreatedAtOrder: boolean | null = null;

function getMemberSelectColumnsString(): string {
  return TEAM_MEMBER_SELECT_COLUMNS.filter(
    (col) => !skippedSelectMemberCols.has(col)
  ).join(', ');
}

function getMaterialSelectColumnsString(): string {
  return MATERIAL_SELECT_COLUMNS.filter(
    (col) => !skippedSelectMaterialCols.has(col)
  ).join(', ');
}

function getMachineSelectColumnsString(): string {
  return detectedMachineHasUpdatedAtCol === false
    ? MACHINE_BASE_SELECT_COLUMNS
    : MACHINE_SELECT_COLUMNS;
}

function getOvertimeSelectColumnsString(): string {
  return detectedOvertimeHasCreatedAtCol === false
    ? OVERTIME_BASE_SELECT_COLUMNS
    : OVERTIME_SELECT_COLUMNS;
}

function getIncidentSelectColumnsString(): string {
  return detectedIncidentHasSeverityCol === false
    ? INCIDENT_BASE_SELECT_COLUMNS
    : INCIDENT_WITH_SEVERITY_SELECT_COLUMNS;
}

export function extractMissingColumnNameFromError(err: unknown): string | null {
  const info =
    err && typeof err === 'object' && 'code' in err && 'message' in err && !('status' in err) && !('stack' in err)
      ? (err as SupabaseRawErrorInfo)
      : extractSupabaseErrorInfo(err);
  const combined = `${info.message} ${info.details} ${info.hint}`;
  const match = combined.match(
    /Could not find the ['"]?([a-zA-Z0-9_]+)['"]? column|column (?:(?:["']?[a-zA-Z0-9_]+["']?\.)+)?["']?([a-zA-Z0-9_]+)["']?(?: of relation ['"]?[a-zA-Z0-9_.]+['"]?)? does not exist/i
  );
  const col = (match?.[1] || match?.[2] || '').trim().toLowerCase();
  return col || null;
}

function extractAnyMissingColumnName(
  err: unknown,
  allowedCols: ReadonlySet<string>
): string | null {
  const col = extractMissingColumnNameFromError(err);
  if (col && allowedCols.has(col)) {
    return col;
  }
  return null;
}

async function selectMemberRowsResilient(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  errorContext: string
): Promise<TeamMemberRow[]> {
  for (let attempt = 0; attempt < TEAM_MEMBER_SELECT_COLUMNS.length; attempt++) {
    const { data, error } = await client
      .from('team_members')
      .select(getMemberSelectColumnsString());

    if (!error) {
      return (data ?? []) as unknown as TeamMemberRow[];
    }

    const missingCol = extractMissingMemberColumn(error);
    if (
      missingCol &&
      !skippedSelectMemberCols.has(missingCol) &&
      !['id', 'name', 'role'].includes(missingCol)
    ) {
      skippedSelectMemberCols.add(missingCol);
      continue;
    }

    throw new Error(formatSupabaseError(error, errorContext));
  }

  const { data, error } = await client
    .from('team_members')
    .select('id, name, role');
  if (error) {
    throw new Error(formatSupabaseError(error, errorContext));
  }
  return (data ?? []) as unknown as TeamMemberRow[];
}

async function selectMachineRowsResilient(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  errorContext: string
): Promise<MachineRow[]> {
  const cols = getMachineSelectColumnsString();
  const { data, error } = await client
    .from('machines')
    .select(cols)
    .order('start_date', { ascending: false });

  if (!error) {
    if (cols === MACHINE_SELECT_COLUMNS) {
      detectedMachineHasUpdatedAtCol = true;
    }
    return (data ?? []) as unknown as MachineRow[];
  }

  const missingCol = extractMissingColumnNameFromError(error);
  if (missingCol === 'updated_at' && cols !== MACHINE_BASE_SELECT_COLUMNS) {
    detectedMachineHasUpdatedAtCol = false;
    const { data: fallbackData, error: fallbackError } = await client
      .from('machines')
      .select(MACHINE_BASE_SELECT_COLUMNS)
      .order('start_date', { ascending: false });
    if (!fallbackError) {
      return (fallbackData ?? []) as unknown as MachineRow[];
    }
    throw new Error(formatSupabaseError(fallbackError, errorContext));
  }

  throw new Error(formatSupabaseError(error, errorContext));
}

async function selectOvertimeRowsResilient(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  applyFilter: (query: any) => any,
  errorContext: string
): Promise<OvertimeRow[]> {
  const buildQuery = (cols: string) =>
    applyFilter(
      client
        .from('overtime_entries')
        .select(cols)
        .order('overtime_date', { ascending: false })
    );

  const firstCols = getOvertimeSelectColumnsString();
  const { data, error } = await buildQuery(firstCols);

  if (!error) {
    if (firstCols === OVERTIME_SELECT_COLUMNS) {
      detectedOvertimeHasCreatedAtCol = true;
    }
    return (data ?? []) as unknown as OvertimeRow[];
  }

  const missingCol = extractMissingColumnNameFromError(error);
  if (missingCol === 'created_at' && firstCols !== OVERTIME_BASE_SELECT_COLUMNS) {
    detectedOvertimeHasCreatedAtCol = false;
    const { data: fallbackData, error: fallbackError } = await buildQuery(
      OVERTIME_BASE_SELECT_COLUMNS
    );
    if (!fallbackError) {
      return (fallbackData ?? []) as unknown as OvertimeRow[];
    }
    throw new Error(formatSupabaseError(fallbackError, errorContext));
  }

  throw new Error(formatSupabaseError(error, errorContext));
}

const OPTIONAL_SELECT_MATERIAL_COLS = new Set([
  'name_cn',
  'supplier_link',
  'image_url',
  'updated_at',
]);

async function selectMaterialRowsResilient(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  errorContext: string
): Promise<MaterialRow[]> {
  for (let attempt = 0; attempt <= OPTIONAL_SELECT_MATERIAL_COLS.size + 1; attempt++) {
    let query = client
      .from('materials')
      .select(getMaterialSelectColumnsString());
    if (detectedMaterialHasCreatedAtOrder !== false) {
      query = query.order('created_at', { ascending: false });
    }

    const { data, error } = await query;

    if (!error) {
      if (detectedMaterialHasCreatedAtOrder === null) {
        detectedMaterialHasCreatedAtOrder = true;
      }
      return (data ?? []) as unknown as MaterialRow[];
    }

    const missingRawCol = extractMissingColumnNameFromError(error);
    if (missingRawCol === 'created_at' && detectedMaterialHasCreatedAtOrder !== false) {
      detectedMaterialHasCreatedAtOrder = false;
      continue;
    }

    const missingCol = extractAnyMissingColumnName(
      error,
      OPTIONAL_SELECT_MATERIAL_COLS
    );
    if (missingCol && !skippedSelectMaterialCols.has(missingCol)) {
      skippedSelectMaterialCols.add(missingCol);
      continue;
    }

    throw new Error(formatSupabaseError(error, errorContext));
  }

  return [];
}

async function selectIncidentRowsResilient(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  applyFilter: (query: any) => any,
  errorContext: string
): Promise<IncidentRow[]> {
  const buildQuery = (cols: string) =>
    applyFilter(
      client
        .from('incidents')
        .select(cols)
        .order('occurred_at', { ascending: false })
    );

  const firstCols = getIncidentSelectColumnsString();
  const { data, error } = await buildQuery(firstCols);

  if (!error) {
    const rows = (data ?? []) as unknown as IncidentRow[];
    if (firstCols.includes('severity')) {
      detectedIncidentHasSeverityCol = true;
    }
    return rows;
  }

  const info = extractSupabaseErrorInfo(error);
  if (
    firstCols.includes('severity') &&
    isMissingIncidentSeverityColumnError(info)
  ) {
    detectedIncidentHasSeverityCol = false;
    const { data: fallbackData, error: fallbackError } = await buildQuery(
      INCIDENT_BASE_SELECT_COLUMNS
    );
    if (!fallbackError) {
      return (fallbackData ?? []) as unknown as IncidentRow[];
    }
    throw new Error(formatSupabaseError(fallbackError, errorContext));
  }

  throw new Error(formatSupabaseError(error, errorContext));
}

async function fetchAttachmentsForIds(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  taskIds: string[],
  incidentIds: string[]
): Promise<AttachmentRow[]> {
  const uniqueTaskIds = Array.from(new Set(taskIds.filter(Boolean)));
  const uniqueIncidentIds = Array.from(new Set(incidentIds.filter(Boolean)));

  if (uniqueTaskIds.length === 0 && uniqueIncidentIds.length === 0) {
    return [];
  }

  const CHUNK_SIZE = 100;
  const queries: Promise<AttachmentRow[]>[] = [];

  for (let i = 0; i < uniqueTaskIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueTaskIds.slice(i, i + CHUNK_SIZE);
    queries.push(
      Promise.resolve(
        client
          .from('attachments')
          .select(ATTACHMENT_SELECT_COLUMNS)
          .in('task_id', chunk)
      ).then(({ data, error }) => {
        if (error) {
          throw new Error(
            formatSupabaseError(error, 'Không thể tải file đính kèm công việc từ Supabase')
          );
        }
        return (data ?? []) as unknown as AttachmentRow[];
      })
    );
  }

  for (let i = 0; i < uniqueIncidentIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIncidentIds.slice(i, i + CHUNK_SIZE);
    queries.push(
      Promise.resolve(
        client
          .from('attachments')
          .select(ATTACHMENT_SELECT_COLUMNS)
          .in('incident_id', chunk)
      ).then(({ data, error }) => {
        if (error) {
          throw new Error(
            formatSupabaseError(error, 'Không thể tải file đính kèm sự cố từ Supabase')
          );
        }
        return (data ?? []) as unknown as AttachmentRow[];
      })
    );
  }

  const batches = await Promise.all(queries);
  const seenIds = new Set<string>();
  const combined: AttachmentRow[] = [];
  for (const batch of batches) {
    for (const row of batch) {
      if (seenIds.has(row.id)) continue;
      seenIds.add(row.id);
      combined.push(row);
    }
  }
  return combined;
}

export async function fetchMembersFromSupabase(): Promise<TeamMember[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const rows = await selectMemberRowsResilient(
    client,
    'Không thể tải danh sách tài khoản từ Supabase'
  );
  return deduplicateMembersById(
    rows.map((row, index) => mapMemberFromRow(row, index))
  );
}

export async function fetchMachinesFromSupabase(): Promise<MachineProject[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const rows = await selectMachineRowsResilient(
    client,
    'Không thể tải danh mục máy từ Supabase'
  );
  return rows.map(mapMachineFromRow);
}

export async function fetchMaterialsFromSupabase(): Promise<MaterialItem[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const rows = await selectMaterialRowsResilient(
    client,
    'Không thể tải danh sách vật tư từ Supabase'
  );
  return rows.map(mapMaterialFromRow);
}

export async function fetchWorkspaceFromSupabase(options?: {
  year?: number;
  includeAllYears?: boolean;
}): Promise<SupabaseFetchResult | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const targetYear = options?.year ?? new Date().getFullYear();
  const includeAllYears = options?.includeAllYears ?? true;
  const { startIso: yearStart } = getYearDateRange(targetYear);

  let tasksQuery = client
    .from('work_tasks')
    .select(WORK_TASK_SELECT_COLUMNS)
    .order('created_date', { ascending: false });

  if (!includeAllYears) {
    tasksQuery = tasksQuery.or(
      `target_date.gte.${yearStart},created_date.gte.${yearStart},status.neq.Hoàn thành`
    );
  }

  const [
    memberRows,
    machineRows,
    tasksRes,
    overtimeRows,
    materialRows,
    incidentRows,
  ] = await Promise.all([
    selectMemberRowsResilient(client, 'Không thể tải dữ liệu tài khoản từ Supabase'),
    selectMachineRowsResilient(client, 'Không thể tải danh mục máy từ Supabase'),
    tasksQuery,
    selectOvertimeRowsResilient(
      client,
      (q) => (includeAllYears ? q : q.gte('overtime_date', yearStart)),
      'Không thể tải dữ liệu tăng ca từ Supabase'
    ),
    selectMaterialRowsResilient(client, 'Không thể tải danh sách vật tư từ Supabase'),
    selectIncidentRowsResilient(
      client,
      (q) =>
        includeAllYears
          ? q
          : q.or(`occurred_at.gte.${yearStart},status.neq.Đã khắc phục`),
      'Không thể tải nhật ký sự cố từ Supabase'
    ),
  ]);

  if (tasksRes.error) {
    throw new Error(
      formatSupabaseError(tasksRes.error, 'Không thể tải dữ liệu từ Supabase')
    );
  }

  const taskRows = (tasksRes.data ?? []) as unknown as WorkTaskRow[];
  const attachmentRows = await fetchAttachmentsForIds(
    client,
    taskRows.map((t) => t.id),
    incidentRows.map((inc) => inc.id)
  );

  const assembled = assembleWorkspaceFromRows({
    members: memberRows,
    machines: machineRows,
    tasks: taskRows,
    overtimeEntries: overtimeRows,
    materials: materialRows,
    incidents: incidentRows,
    attachments: attachmentRows,
  });

  return {
    ...assembled,
    loadedYear: targetYear,
    includeAllYears,
  };
}

export async function fetchWorkTasksForPeriodFromSupabase(options: {
  year?: number;
  beforeYear?: number;
}): Promise<WorkTask[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  let query = client
    .from('work_tasks')
    .select(WORK_TASK_SELECT_COLUMNS)
    .order('created_date', { ascending: false });

  if (typeof options.year === 'number') {
    const { startIso, nextYearStartIso } = getYearDateRange(options.year);
    query = query.or(
      `and(created_date.gte.${startIso},created_date.lt.${nextYearStartIso}),and(target_date.gte.${startIso},target_date.lt.${nextYearStartIso})`
    );
  } else if (typeof options.beforeYear === 'number') {
    const { startIso } = getYearDateRange(options.beforeYear);
    query = query.or(
      `created_date.lt.${startIso},target_date.lt.${startIso}`
    );
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(
      formatSupabaseError(error, 'Không thể tải công việc các năm trước từ Supabase')
    );
  }

  const taskRows = (data ?? []) as unknown as WorkTaskRow[];
  const attachmentRows = await fetchAttachmentsForIds(
    client,
    taskRows.map((t) => t.id),
    []
  );
  const attMap = new Map<string, AttachmentItem[]>();
  for (const row of attachmentRows) {
    if (!row.task_id) continue;
    const list = attMap.get(row.task_id) ?? [];
    list.push(mapAttachmentFromRow(row));
    attMap.set(row.task_id, list);
  }

  return taskRows.map((row) => mapTaskFromRow(row, attMap.get(row.id) ?? []));
}

export async function fetchIncidentsForPeriodFromSupabase(options: {
  year?: number;
  beforeYear?: number;
}): Promise<IncidentEntry[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const incidentRows = await selectIncidentRowsResilient(
    client,
    (q) => {
      if (typeof options.year === 'number') {
        const { startIso, nextYearStartIso } = getYearDateRange(options.year);
        return q.gte('occurred_at', startIso).lt('occurred_at', nextYearStartIso);
      }
      if (typeof options.beforeYear === 'number') {
        const { startIso } = getYearDateRange(options.beforeYear);
        return q.lt('occurred_at', startIso);
      }
      return q;
    },
    'Không thể tải nhật ký sự cố các năm trước từ Supabase'
  );

  const attachmentRows = await fetchAttachmentsForIds(
    client,
    [],
    incidentRows.map((inc) => inc.id)
  );
  const attMap = new Map<string, AttachmentItem[]>();
  for (const row of attachmentRows) {
    if (!row.incident_id) continue;
    const list = attMap.get(row.incident_id) ?? [];
    list.push(mapAttachmentFromRow(row));
    attMap.set(row.incident_id, list);
  }

  return incidentRows.map((row) =>
    mapIncidentFromRow(row, attMap.get(row.id) ?? [])
  );
}

export async function fetchOvertimeForPeriodFromSupabase(options: {
  year?: number;
  beforeYear?: number;
}): Promise<OvertimeEntry[] | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const rows = await selectOvertimeRowsResilient(
    client,
    (q) => {
      if (typeof options.year === 'number') {
        const { startIso, nextYearStartIso } = getYearDateRange(options.year);
        return q.gte('overtime_date', startIso).lt('overtime_date', nextYearStartIso);
      }
      if (typeof options.beforeYear === 'number') {
        const { startIso } = getYearDateRange(options.beforeYear);
        return q.lt('overtime_date', startIso);
      }
      return q;
    },
    'Không thể tải dữ liệu tăng ca các năm trước từ Supabase'
  );

  return rows.map(mapOvertimeFromRow);
}

export interface PreparedSupabaseRows {
  members: TeamMemberRow[];
  machines: Omit<MachineRow, 'updated_at'>[];
  tasks: WorkTaskRow[];
  overtimeEntries: Omit<OvertimeRow, 'created_at'>[];
  materials: Omit<MaterialRow, 'updated_at'>[];
  incidents: IncidentRow[];
  attachments: AttachmentRow[];
}

export function prepareNormalizedSupabaseRows(
  snapshot: WorkspaceSnapshot
): PreparedSupabaseRows {
  const seenMemberIds = new Set<string>();
  const seenMemberNames = new Set<string>();
  const members: TeamMemberRow[] = [];
  for (const m of snapshot.members) {
    const row = mapMemberToRow(m);
    if (!row.id || !row.name) continue;
    const nameKey = row.name.toLowerCase();
    if (seenMemberIds.has(row.id) || seenMemberNames.has(nameKey)) continue;
    seenMemberIds.add(row.id);
    seenMemberNames.add(nameKey);
    members.push(row);
  }
  const validMemberIds = new Set(members.map((m) => m.id));

  const seenMachineCodes = new Set<string>();
  const normalizedMachines: MachineProject[] = [];
  const machines: Omit<MachineRow, 'updated_at'>[] = [];
  for (const mac of snapshot.machines) {
    const row = mapMachineToRow(mac);
    if (!row.name) continue;
    let code = row.code || 'MAY-00';
    if (seenMachineCodes.has(code.toLowerCase())) {
      let suffix = 2;
      while (seenMachineCodes.has(`${code}-${suffix}`.toLowerCase())) {
        suffix += 1;
      }
      code = `${code}-${suffix}`;
    }
    seenMachineCodes.add(code.toLowerCase());
    machines.push({ ...row, code });
    normalizedMachines.push({ ...mac, code });
  }
  const validMachineIds = new Set(machines.map((m) => m.id));

  const tasks: WorkTaskRow[] = [];
  const validTaskIds = new Set<string>();
  for (const task of snapshot.tasks) {
    const resolvedMachine = findMachineForRecord(
      normalizedMachines,
      task.machineId,
      task.mainContent
    );
    const enriched: WorkTask = resolvedMachine
      ? { ...task, machineId: resolvedMachine.id }
      : task;
    const row = mapTaskToRow(enriched, validMachineIds, validMemberIds);
    if (!row.main_content) continue;
    validTaskIds.add(row.id);
    tasks.push(row);
  }

  const overtimeEntries: Omit<OvertimeRow, 'created_at'>[] = snapshot.overtimeEntries
    .filter((entry) => validMemberIds.has(entry.memberId) && entry.content.trim())
    .map(mapOvertimeToRow);

  const materials: Omit<MaterialRow, 'updated_at'>[] = [];
  for (const mat of snapshot.materials) {
    const resolvedMachine = findMachineForRecord(
      normalizedMachines,
      mat.machineId,
      mat.projectName
    );
    const enriched: MaterialItem = resolvedMachine
      ? { ...mat, machineId: resolvedMachine.id }
      : mat;
    const row = mapMaterialToRow(enriched, validMachineIds);
    if (!row.name) continue;
    materials.push(row);
  }

  const incidents: IncidentRow[] = [];
  const validIncidentIds = new Set<string>();
  for (const inc of snapshot.incidents) {
    const resolvedMachine = findMachineForRecord(
      normalizedMachines,
      inc.machineId,
      inc.machineName
    );
    const enriched: IncidentEntry = resolvedMachine
      ? { ...inc, machineId: resolvedMachine.id }
      : inc;
    const row = mapIncidentToRow(enriched, validMachineIds, validMemberIds);
    if (!row.machine_name || !row.description) continue;
    validIncidentIds.add(row.id);
    incidents.push(row);
  }

  const seenAttachmentIds = new Set<string>();
  const attachments: AttachmentRow[] = [];
  for (const task of snapshot.tasks) {
    if (!validTaskIds.has(task.id)) continue;
    for (const att of task.attachments) {
      if (seenAttachmentIds.has(att.id)) continue;
      seenAttachmentIds.add(att.id);
      attachments.push(mapAttachmentToRow(att, { taskId: task.id }));
    }
  }
  for (const inc of snapshot.incidents) {
    if (!validIncidentIds.has(inc.id)) continue;
    for (const att of inc.attachments) {
      if (seenAttachmentIds.has(att.id)) continue;
      seenAttachmentIds.add(att.id);
      attachments.push(mapAttachmentToRow(att, { incidentId: inc.id }));
    }
  }

  return {
    members,
    machines,
    tasks,
    overtimeEntries,
    materials,
    incidents,
    attachments,
  };
}

function sqlLiteral(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  const clean = String(value).replace(/\0/g, '').replace(/'/g, "''");
  return `'${clean}'`;
}

function buildInsertStatement(
  table: string,
  columns: string[],
  rows: Array<Array<string | number | null | undefined>>,
  updateColumns: string[]
): string {
  if (rows.length === 0) {
    return `-- Không có bản ghi nào trong bảng ${table}`;
  }
  const valuesSql = rows
    .map((cols) => `  (${cols.map(sqlLiteral).join(', ')})`)
    .join(',\n');
  const setSql = updateColumns
    .map((col) => `${col} = EXCLUDED.${col}`)
    .join(', ');

  return [
    `INSERT INTO public.${table} (${columns.join(', ')})`,
    'VALUES',
    valuesSql,
    `ON CONFLICT (id) DO UPDATE SET ${setSql};`,
  ].join('\n');
}

export function buildSupabaseInsertSql(snapshot: WorkspaceSnapshot): string {
  const prepared = prepareNormalizedSupabaseRows(snapshot);

  const sections: string[] = [
    '-- ============================================================================',
    '-- SCRIPT ĐỒNG BỘ DỮ LIỆU TỪ ỨNG DỤNG "TỰ ĐỘNG HOÁ" LÊN SUPABASE',
    `-- Tạo lúc: ${getTodayIsoDate()}`,
    '-- Hướng dẫn: Dán toàn bộ nội dung vào Supabase -> SQL Editor -> Run',
    '-- ============================================================================',
    '',
    'BEGIN;',
    '',
    '-- 1. Thành viên nhóm (team_members)',
    buildInsertStatement(
      'team_members',
      ['id', 'name', 'role'],
      prepared.members.map((r) => [r.id, r.name, r.role]),
      ['name', 'role']
    ),
    '',
    '-- 2. Danh mục Máy / Dự án (machines)',
    buildInsertStatement(
      'machines',
      ['id', 'code', 'name', 'description', 'start_date', 'status'],
      prepared.machines.map((r) => [
        r.id,
        r.code,
        r.name,
        r.description,
        r.start_date,
        r.status,
      ]),
      ['code', 'name', 'description', 'start_date', 'status']
    ),
    '',
    '-- 3. Kế hoạch công việc (work_tasks)',
    buildInsertStatement(
      'work_tasks',
      [
        'id',
        'created_date',
        'machine_id',
        'main_content',
        'detail_content',
        'target_date',
        'assignee_id',
        'status',
        'progress',
        'notes',
      ],
      prepared.tasks.map((r) => [
        r.id,
        r.created_date,
        r.machine_id,
        r.main_content,
        r.detail_content,
        r.target_date,
        r.assignee_id,
        r.status,
        r.progress,
        r.notes,
      ]),
      [
        'created_date',
        'machine_id',
        'main_content',
        'detail_content',
        'target_date',
        'assignee_id',
        'status',
        'progress',
        'notes',
      ]
    ),
    '',
    '-- 4. Báo giờ tăng ca (overtime_entries — weighted_hours tự động tính trong DB)',
    buildInsertStatement(
      'overtime_entries',
      ['id', 'overtime_date', 'member_id', 'hours', 'day_type', 'content', 'notes'],
      prepared.overtimeEntries.map((r) => [
        r.id,
        r.overtime_date,
        r.member_id,
        Number(r.hours),
        r.day_type,
        r.content,
        r.notes,
      ]),
      ['overtime_date', 'member_id', 'hours', 'day_type', 'content', 'notes']
    ),
    '',
    '-- 5. Vật tư & Linh kiện BOM (materials)',
    buildInsertStatement(
      'materials',
      [
        'id',
        'name',
        'spec_code',
        'quantity',
        'unit',
        'machine_id',
        'project_name',
        'status',
        'notes',
      ],
      prepared.materials.map((r) => [
        r.id,
        r.name,
        r.spec_code,
        Number(r.quantity),
        r.unit,
        r.machine_id,
        r.project_name,
        r.status,
        r.notes,
      ]),
      [
        'name',
        'spec_code',
        'quantity',
        'unit',
        'machine_id',
        'project_name',
        'status',
        'notes',
      ]
    ),
    '',
    '-- 6. Nhật ký sự cố & Xử lý (incidents)',
    buildInsertStatement(
      'incidents',
      [
        'id',
        'occurred_at',
        'repair_time',
        'machine_id',
        'machine_name',
        'description',
        'resolution',
        'assignee_id',
        'status',
      ],
      prepared.incidents.map((r) => [
        r.id,
        r.occurred_at,
        r.repair_time,
        r.machine_id,
        r.machine_name,
        r.description,
        r.severity === 'critical'
          ? encodeIncidentResolutionWithSeverity(r.resolution, 'critical')
          : r.resolution,
        r.assignee_id,
        r.status,
      ]),
      [
        'occurred_at',
        'repair_time',
        'machine_id',
        'machine_name',
        'description',
        'resolution',
        'assignee_id',
        'status',
      ]
    ),
    '',
    '-- 7. File đính kèm (attachments)',
    buildInsertStatement(
      'attachments',
      [
        'id',
        'task_id',
        'incident_id',
        'name',
        'size_bytes',
        'mime_type',
        'external_url',
        'data_url',
        'added_at',
      ],
      prepared.attachments.map((r) => [
        r.id,
        r.task_id,
        r.incident_id,
        r.name,
        Number(r.size_bytes),
        r.mime_type,
        r.external_url,
        r.data_url,
        r.added_at,
      ]),
      [
        'task_id',
        'incident_id',
        'name',
        'size_bytes',
        'mime_type',
        'external_url',
        'data_url',
        'added_at',
      ]
    ),
    '',
    'COMMIT;',
  ];

  return sections.join('\n');
}

export interface PushWorkspaceResult {
  membersCount: number;
  machinesCount: number;
  tasksCount: number;
  overtimeCount: number;
  materialsCount: number;
  incidentsCount: number;
  attachmentsCount: number;
  totalCount: number;
}

export async function pushWorkspaceToSupabase(
  snapshot: WorkspaceSnapshot
): Promise<PushWorkspaceResult> {
  const client = getSupabaseClient();
  const emptyResult: PushWorkspaceResult = {
    membersCount: 0,
    machinesCount: 0,
    tasksCount: 0,
    overtimeCount: 0,
    materialsCount: 0,
    incidentsCount: 0,
    attachmentsCount: 0,
    totalCount: 0,
  };
  if (!client) return emptyResult;

  const prepared = prepareNormalizedSupabaseRows(snapshot);

  if (snapshot.members.length > 0) {
    const uniqueMembers = deduplicateMembersById(snapshot.members);
    await upsertMemberRowsResilient(
      client,
      uniqueMembers,
      'Lỗi đồng bộ thành viên nhóm'
    );
  }

  if (prepared.machines.length > 0) {
    const { error } = await client
      .from('machines')
      .upsert(prepared.machines, { onConflict: 'id' });
    if (error) {
      throw new Error(formatSupabaseError(error, 'Lỗi đồng bộ danh mục máy'));
    }
  }

  if (prepared.tasks.length > 0) {
    const { error } = await client
      .from('work_tasks')
      .upsert(prepared.tasks, { onConflict: 'id' });
    if (error) {
      throw new Error(formatSupabaseError(error, 'Lỗi đồng bộ kế hoạch công việc'));
    }
  }

  if (prepared.overtimeEntries.length > 0) {
    const { error } = await client
      .from('overtime_entries')
      .upsert(prepared.overtimeEntries, { onConflict: 'id' });
    if (error) {
      throw new Error(formatSupabaseError(error, 'Lỗi đồng bộ giờ tăng ca'));
    }
  }

  if (prepared.materials.length > 0) {
    await upsertMaterialRowsResilient(
      client,
      prepared.materials,
      'Lỗi đồng bộ vật tư linh kiện'
    );
  }

  if (snapshot.incidents.length > 0) {
    const validMachineIdSet = new Set(prepared.machines.map((m) => m.id));
    const validMemberIdSet = new Set(prepared.members.map((m) => m.id));
    const resolvedIncidents = snapshot.incidents
      .map((inc) => {
        const resolvedMachine = findMachineForRecord(
          snapshot.machines,
          inc.machineId,
          inc.machineName
        );
        return resolvedMachine ? { ...inc, machineId: resolvedMachine.id } : inc;
      })
      .filter((inc) => inc.machineName.trim() && inc.description.trim());

    await upsertIncidentRowsResilient(
      client,
      resolvedIncidents,
      validMachineIdSet,
      validMemberIdSet,
      'Lỗi đồng bộ nhật ký sự cố'
    );
  }

  if (prepared.attachments.length > 0) {
    const { error } = await client
      .from('attachments')
      .upsert(prepared.attachments, { onConflict: 'id' });
    if (error) {
      throw new Error(formatSupabaseError(error, 'Lỗi đồng bộ file đính kèm'));
    }
  }

  const membersCount = prepared.members.length;
  const machinesCount = prepared.machines.length;
  const tasksCount = prepared.tasks.length;
  const overtimeCount = prepared.overtimeEntries.length;
  const materialsCount = prepared.materials.length;
  const incidentsCount = prepared.incidents.length;
  const attachmentsCount = prepared.attachments.length;
  const totalCount =
    membersCount +
    machinesCount +
    tasksCount +
    overtimeCount +
    materialsCount +
    incidentsCount +
    attachmentsCount;

  return {
    membersCount,
    machinesCount,
    tasksCount,
    overtimeCount,
    materialsCount,
    incidentsCount,
    attachmentsCount,
    totalCount,
  };
}

export function extractMissingMemberColumn(err: unknown): string | null {
  const info = extractSupabaseErrorInfo(err);
  const combined = `${info.message} ${info.details} ${info.hint}`;
  const pgrstMatch = combined.match(
    /Could not find the ['"]([a-zA-Z0-9_]+)['"] column of ['"]team_members['"]/i
  );
  if (pgrstMatch?.[1]) return pgrstMatch[1];

  const pgMatch = combined.match(
    /column (?:(?:["']?team_members["']?\.)+)?["']?([a-zA-Z0-9_]+)["']?(?: of relation ["']?team_members["']?)? does not exist/i
  );
  if (pgMatch?.[1]) return pgMatch[1];

  return null;
}

export function buildMemberFallbackMeta(
  member: TeamMember,
  skippedCols: Set<string>,
  includePermissions: boolean
): MemberRoleMetaPayload {
  const meta: MemberRoleMetaPayload = {};
  const effectivePin = resolveEffectiveMemberPin(member);
  if (skippedCols.has('pin')) meta.pin = effectivePin;
  if (skippedCols.has('password')) meta.password = effectivePin;
  if (skippedCols.has('username')) meta.username = member.username;
  if (skippedCols.has('employee_code')) meta.employeeCode = member.employeeCode;
  if (skippedCols.has('is_admin')) meta.isAdmin = Boolean(member.isAdmin);
  if (skippedCols.has('is_locked')) meta.isLocked = Boolean(member.isLocked);
  if (skippedCols.has('status')) meta.status = member.status;
  if (skippedCols.has('email')) meta.email = member.email;
  if (skippedCols.has('phone')) meta.phone = member.phone;
  if (skippedCols.has('address')) meta.address = member.address;
  if (skippedCols.has('avatar_url')) {
    const safeAvatar = resolveMemberAvatarUrl(member);
    if (safeAvatar) {
      meta.avatar = safeAvatar;
      meta.avatarUrl = safeAvatar;
    }
  }
  if (skippedCols.has('avatar_color')) meta.avatarColor = member.avatarColor;
  if (skippedCols.has('ui_preferences') && member.uiPreferences) {
    meta.uiPreferences = normalizeUiPreferences(member.uiPreferences);
  }
  if (includePermissions && skippedCols.has('permissions')) {
    meta.permissions = member.permissions;
  }
  return meta;
}

async function upsertMemberRowsResilient(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  members: TeamMember[],
  errorContext: string
): Promise<void> {
  if (members.length === 0) return;

  const skippedCols = new Set<string>();
  let lastError: unknown = null;

  const buildRowsForSkipped = (): Array<Record<string, unknown>> => {
    const permsSkipped = skippedCols.has('permissions');
    return members.map((member) => {
      const baseRow: Record<string, unknown> = { ...mapMemberToRow(member) };
      const safeAvatar = resolveMemberAvatarUrl(member);
      if (!skippedCols.has('avatar_url')) {
        // Explicit null clears previously stored URL when user removes avatar
        baseRow.avatar_url = safeAvatar ?? null;
      }
      for (const col of skippedCols) {
        delete baseRow[col];
      }
      const cleanRole =
        parseMemberRoleAndMeta(member.role).role || 'Kỹ sư Tự động hóa';
      if (!permsSkipped) {
        const permMeta = buildMemberFallbackMeta(member, skippedCols, false);
        baseRow.role = safeAvatar
          ? encodeMemberRoleWithMeta(cleanRole, { avatar: safeAvatar })
          : cleanRole;
        baseRow.permissions = attachMemberPermMeta(
          member.permissions,
          permMeta
        );
      } else {
        const roleMeta = buildMemberFallbackMeta(member, skippedCols, true);
        if (safeAvatar && !roleMeta.avatar) {
          roleMeta.avatar = safeAvatar;
        }
        baseRow.role = encodeMemberRoleWithMeta(cleanRole, roleMeta);
      }
      return baseRow;
    });
  };

  for (let attempt = 0; attempt < 20; attempt++) {
    const payloadRows = buildRowsForSkipped();
    const { error } = await client
      .from('team_members')
      .upsert(payloadRows, { onConflict: 'id' });
    if (!error) {
      return;
    }
    lastError = error;
    const missingCol = extractMissingMemberColumn(error);
    if (
      missingCol &&
      !skippedCols.has(missingCol) &&
      !['id', 'name', 'role'].includes(missingCol)
    ) {
      skippedCols.add(missingCol);
      continue;
    }
    break;
  }

  // Final guaranteed minimal-table fallback (id, name, role with full metadata marker)
  const fallbackSkipped = new Set<string>([
    'pin',
    'password',
    'username',
    'employee_code',
    'is_admin',
    'is_locked',
    'status',
    'email',
    'phone',
    'address',
    'avatar_url',
    'avatar_color',
    'permissions',
    'ui_preferences',
  ]);
  const baseRows = members.map((m) => ({
    id: m.id,
    name: m.name.trim(),
    role: encodeMemberRoleWithMeta(
      m.role,
      buildMemberFallbackMeta(m, fallbackSkipped, true)
    ),
  }));
  const { error: fallbackErr } = await client
    .from('team_members')
    .upsert(baseRows, { onConflict: 'id' });
  if (fallbackErr) {
    throw new Error(
      formatSupabaseError(fallbackErr || lastError, errorContext)
    );
  }
}

export async function syncSaveAllMembers(
  nextMembers: TeamMember[],
  previousMembers: TeamMember[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;

  if (nextMembers.length > 0) {
    await upsertMemberRowsResilient(
      client,
      nextMembers,
      'Lỗi lưu thành viên lên Supabase'
    );
  }

  const nextIds = new Set(nextMembers.map((m) => m.id));
  const removedIds = previousMembers
    .map((m) => m.id)
    .filter((id) => !nextIds.has(id));

  if (removedIds.length > 0) {
    const { error } = await client
      .from('team_members')
      .delete()
      .in('id', removedIds);
    if (error) {
      throw new Error(formatSupabaseError(error, 'Lỗi xóa thành viên trên Supabase'));
    }
  }
}

export async function syncSaveSingleMember(member: TeamMember): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await upsertMemberRowsResilient(
    client,
    [member],
    'Lỗi cập nhật thành viên lên Supabase'
  );
}

export interface PinUpdateSyncResult {
  mode: 'pin_column' | 'password_column' | 'permissions_meta' | 'role_meta' | 'upserted' | 'local';
  missingPinColumn: boolean;
  sqlHelper?: string;
}

export async function syncUpdateMemberPin(
  member: TeamMember,
  nextPin: string
): Promise<PinUpdateSyncResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { mode: 'local', missingPinColumn: false };
  }

  const cleanPin = nextPin.trim();
  const cleanRole =
    parseMemberRoleAndMeta(member.role).role || 'Kỹ sư Tự động hóa';
  const safeAvatar = resolveMemberAvatarUrl(member);
  const rolePreservingAvatar = safeAvatar
    ? encodeMemberRoleWithMeta(cleanRole, { avatar: safeAvatar })
    : cleanRole;
  const { cleanPermissions } = extractMemberPermMeta(member.permissions);
  const nowIso = new Date().toISOString();

  let updatePayload: Record<string, unknown> = {
    pin: cleanPin,
    password: cleanPin,
    role: rolePreservingAvatar,
    permissions: cleanPermissions ?? {},
    updated_at: nowIso,
  };
  const skippedCols = new Set<string>();

  for (let attempt = 0; attempt < 8; attempt++) {
    const { data, error } = await client
      .from('team_members')
      .update(updatePayload)
      .eq('id', member.id)
      .select('id');

    if (!error) {
      const missingPinColumn = skippedCols.has('pin');
      const sqlHelper = missingPinColumn ? TEAM_MEMBERS_PIN_SQL : undefined;
      if (Array.isArray(data) && data.length > 0) {
        if (!missingPinColumn) {
          return { mode: 'pin_column', missingPinColumn: false };
        }
        if (!skippedCols.has('password')) {
          return { mode: 'password_column', missingPinColumn: true, sqlHelper };
        }
        return {
          mode: skippedCols.has('permissions') ? 'role_meta' : 'permissions_meta',
          missingPinColumn: true,
          sqlHelper,
        };
      }
      // Member row didn't exist in Supabase yet -> upsert full record with new PIN
      await upsertMemberRowsResilient(
        client,
        [
          {
            ...member,
            role: cleanRole,
            pin: cleanPin,
            password: cleanPin,
            hasCustomPin: true,
            updatedAt: nowIso,
          },
        ],
        'Lỗi cập nhật mã PIN lên Supabase'
      );
      return {
        mode: 'upserted',
        missingPinColumn,
        sqlHelper,
      };
    }

    const missingCol = extractMissingMemberColumn(error);
    if (
      !missingCol ||
      skippedCols.has(missingCol) ||
      ['id', 'name', 'role'].includes(missingCol)
    ) {
      throw new Error(
        formatSupabaseError(error, 'Lỗi cập nhật mã PIN lên Supabase')
      );
    }

    skippedCols.add(missingCol);
    const nextPayload: Record<string, unknown> = { ...updatePayload };
    delete nextPayload[missingCol];

    if (skippedCols.has('pin') || skippedCols.has('password')) {
      const metaPatch: MemberRoleMetaPayload = {};
      if (skippedCols.has('pin')) metaPatch.pin = cleanPin;
      if (skippedCols.has('password')) metaPatch.password = cleanPin;
      if (member.uiPreferences) {
        metaPatch.uiPreferences = normalizeUiPreferences(member.uiPreferences);
      }

      if (!skippedCols.has('permissions')) {
        nextPayload.role = rolePreservingAvatar;
        nextPayload.permissions = attachMemberPermMeta(
          cleanPermissions,
          metaPatch
        );
      } else {
        nextPayload.role = encodeMemberRoleWithMeta(cleanRole, {
          ...metaPatch,
          username: member.username,
          employeeCode: member.employeeCode,
          isAdmin: member.isAdmin,
          isLocked: member.isLocked,
          status: member.status,
          ...(safeAvatar ? { avatar: safeAvatar } : {}),
        });
      }
    }
    updatePayload = nextPayload;
  }

  // Final guaranteed fallback via role column
  const encodedRole = encodeMemberRoleWithMeta(cleanRole, {
    pin: cleanPin,
    password: cleanPin,
    username: member.username,
    employeeCode: member.employeeCode,
    isAdmin: member.isAdmin,
    isLocked: member.isLocked,
    status: member.status,
    ...(safeAvatar ? { avatar: safeAvatar } : {}),
    ...(member.uiPreferences
      ? { uiPreferences: normalizeUiPreferences(member.uiPreferences) }
      : {}),
  });
  const { data: finalData, error: finalErr } = await client
    .from('team_members')
    .update({ role: encodedRole })
    .eq('id', member.id)
    .select('id');
  if (finalErr) {
    throw new Error(
      formatSupabaseError(finalErr, 'Lỗi cập nhật mã PIN lên Supabase')
    );
  }
  const missingPinColumn = skippedCols.has('pin');
  const sqlHelper = missingPinColumn ? TEAM_MEMBERS_PIN_SQL : undefined;
  if (!finalData || finalData.length === 0) {
    await upsertMemberRowsResilient(
      client,
      [
        {
          ...member,
          role: cleanRole,
          pin: cleanPin,
          password: cleanPin,
          hasCustomPin: true,
          updatedAt: nowIso,
        },
      ],
      'Lỗi cập nhật mã PIN lên Supabase'
    );
    return { mode: 'upserted', missingPinColumn, sqlHelper };
  }
  return { mode: 'role_meta', missingPinColumn, sqlHelper };
}

export interface UiPrefsSyncResult {
  mode: 'ui_preferences_column' | 'permissions_meta' | 'role_meta' | 'upserted' | 'local';
  missingColumn: boolean;
  sqlHelper?: string;
}

export async function syncUpdateMemberUiPreferences(
  member: TeamMember,
  nextPrefs: UiPreferences
): Promise<UiPrefsSyncResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { mode: 'local', missingColumn: false };
  }

  const normalizedPrefs = normalizeUiPreferences(nextPrefs);
  const cleanRole =
    parseMemberRoleAndMeta(member.role).role || 'Kỹ sư Tự động hóa';
  const { cleanPermissions, meta: existingPermMeta } = extractMemberPermMeta(
    member.permissions
  );
  const effectivePin = resolveEffectiveMemberPin(member);
  const nowIso = new Date().toISOString();

  // Attempt 1: dedicated ui_preferences jsonb column
  const { data: directData, error: directErr } = await client
    .from('team_members')
    .update({
      ui_preferences: normalizedPrefs,
      updated_at: nowIso,
    })
    .eq('id', member.id)
    .select('id');

  if (!directErr) {
    if (Array.isArray(directData) && directData.length > 0) {
      return { mode: 'ui_preferences_column', missingColumn: false };
    }
    await upsertMemberRowsResilient(
      client,
      [{ ...member, uiPreferences: normalizedPrefs, updatedAt: nowIso }],
      'Lỗi đồng bộ giao diện lên Supabase'
    );
    return { mode: 'upserted', missingColumn: false };
  }

  const missingDirectCol = extractMissingMemberColumn(directErr);
  if (missingDirectCol && missingDirectCol !== 'ui_preferences' && missingDirectCol !== 'updated_at') {
    throw new Error(
      formatSupabaseError(directErr, 'Lỗi đồng bộ tùy chọn giao diện lên Supabase')
    );
  }

  // Attempt 2: store inside permissions.__memberMeta.uiPreferences (zero schema changes needed!)
  const mergedMeta: MemberRoleMetaPayload = {
    ...existingPermMeta,
    uiPreferences: normalizedPrefs,
    ...(member.hasCustomPin ? { pin: effectivePin } : {}),
  };
  const { data: permData, error: permErr } = await client
    .from('team_members')
    .update({
      permissions: attachMemberPermMeta(cleanPermissions, mergedMeta),
    })
    .eq('id', member.id)
    .select('id');

  if (!permErr) {
    if (Array.isArray(permData) && permData.length > 0) {
      return {
        mode: 'permissions_meta',
        missingColumn: true,
        sqlHelper: TEAM_MEMBERS_UI_PREFS_SQL,
      };
    }
    await upsertMemberRowsResilient(
      client,
      [{ ...member, uiPreferences: normalizedPrefs, updatedAt: nowIso }],
      'Lỗi đồng bộ giao diện lên Supabase'
    );
    return {
      mode: 'upserted',
      missingColumn: true,
      sqlHelper: TEAM_MEMBERS_UI_PREFS_SQL,
    };
  }

  // Attempt 3: minimal-table fallback via role metadata marker
  const { meta: existingRoleMeta } = parseMemberRoleAndMeta(member.role);
  const safeAvatar = resolveMemberAvatarUrl(member);
  const encodedRole = encodeMemberRoleWithMeta(cleanRole, {
    ...existingRoleMeta,
    ...mergedMeta,
    username: member.username,
    employeeCode: member.employeeCode,
    isAdmin: member.isAdmin,
    isLocked: member.isLocked,
    status: member.status,
    ...(safeAvatar ? { avatar: safeAvatar } : {}),
  });
  const { error: roleErr } = await client
    .from('team_members')
    .update({ role: encodedRole })
    .eq('id', member.id)
    .select('id');

  if (roleErr) {
    throw new Error(
      formatSupabaseError(roleErr, 'Lỗi đồng bộ tùy chọn giao diện lên Supabase')
    );
  }

  return {
    mode: 'role_meta',
    missingColumn: true,
    sqlHelper: TEAM_MEMBERS_UI_PREFS_SQL,
  };
}

export async function syncUpdateMemberPassword(
  member: TeamMember,
  nextPassword: string
): Promise<'column' | 'permissions_meta' | 'role_meta' | 'upserted' | 'local'> {
  const result = await syncUpdateMemberPin(member, nextPassword);
  if (result.mode === 'pin_column' || result.mode === 'password_column') {
    return 'column';
  }
  return result.mode;
}

export async function syncUpsertMachine(
  machine: MachineProject
): Promise<MachineProject> {
  const client = getSupabaseClient();
  if (!client) return machine;
  const row = mapMachineToRow(machine);
  const cols = getMachineSelectColumnsString();
  const { data, error } = await client
    .from('machines')
    .upsert(row, { onConflict: 'id' })
    .select(cols)
    .single();
  if (error) {
    const missingCol = extractMissingColumnNameFromError(error);
    if (missingCol === 'updated_at' && cols !== MACHINE_BASE_SELECT_COLUMNS) {
      detectedMachineHasUpdatedAtCol = false;
      const retry = await client
        .from('machines')
        .upsert(row, { onConflict: 'id' })
        .select(MACHINE_BASE_SELECT_COLUMNS)
        .single();
      if (retry.error) {
        throw new Error(formatSupabaseError(retry.error, 'Lỗi lưu máy/dự án lên Supabase'));
      }
      return retry.data
        ? mapMachineFromRow(retry.data as unknown as MachineRow)
        : machine;
    }
    throw new Error(formatSupabaseError(error, 'Lỗi lưu máy/dự án lên Supabase'));
  }
  if (cols === MACHINE_SELECT_COLUMNS) {
    detectedMachineHasUpdatedAtCol = true;
  }
  return data
    ? mapMachineFromRow(data as unknown as MachineRow)
    : machine;
}

export async function syncDeleteMachine(machineId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('machines').delete().eq('id', machineId);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Lỗi xóa máy/dự án trên Supabase'));
  }
}

export async function syncUpsertTask(task: WorkTask): Promise<WorkTask> {
  const client = getSupabaseClient();
  if (!client) return task;
  const { data: savedTaskRow, error: taskError } = await client
    .from('work_tasks')
    .upsert(mapTaskToRow(task), { onConflict: 'id' })
    .select(WORK_TASK_SELECT_COLUMNS)
    .single();
  if (taskError) {
    throw new Error(formatSupabaseError(taskError, 'Lỗi lưu công việc lên Supabase'));
  }

  const { error: delAttError } = await client
    .from('attachments')
    .delete()
    .eq('task_id', task.id);
  if (delAttError) {
    throw new Error(
      formatSupabaseError(delAttError, 'Lỗi cập nhật file đính kèm trên Supabase')
    );
  }

  let savedAttachments = task.attachments;
  if (task.attachments.length > 0) {
    const attachmentRows = prepareAttachmentRowsForUpsert(task.attachments, {
      taskId: task.id,
    });
    const { data: insAttData, error: insAttError } = await client
      .from('attachments')
      .upsert(attachmentRows, { onConflict: 'id' })
      .select(ATTACHMENT_SELECT_COLUMNS);
    if (insAttError) {
      throw new Error(
        formatSupabaseError(insAttError, 'Lỗi lưu file đính kèm lên Supabase')
      );
    }
    if (Array.isArray(insAttData)) {
      savedAttachments = (insAttData as unknown as AttachmentRow[]).map(
        mapAttachmentFromRow
      );
    }
  }

  if (!savedTaskRow) return task;
  const mapped = mapTaskFromRow(
    savedTaskRow as unknown as WorkTaskRow,
    savedAttachments
  );
  return {
    ...mapped,
    ...(task.assigneeIds && task.assigneeIds.length > 0
      ? { assigneeIds: task.assigneeIds }
      : {}),
  };
}

export async function syncDeleteTask(taskId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('work_tasks').delete().eq('id', taskId);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Lỗi xóa công việc trên Supabase'));
  }
}

export async function syncUpsertOvertime(
  entry: OvertimeEntry
): Promise<OvertimeEntry> {
  const client = getSupabaseClient();
  if (!client) return entry;

  if (!entry.memberId || typeof entry.memberId !== 'string' || !entry.memberId.trim()) {
    throw new Error('Chưa chọn nhân sự tăng ca.');
  }
  const h = Number(entry.hours);
  if (!Number.isFinite(h) || h <= 0 || h > 24) {
    throw new Error('Số giờ tăng ca phải lớn hơn 0 và không quá 24 giờ');
  }

  const sanitizedEntry: OvertimeEntry = {
    ...entry,
    hours: Number(h.toFixed(2)),
  };

  const row = mapOvertimeToRow(sanitizedEntry);
  const cols = getOvertimeSelectColumnsString();
  const { data, error } = await client
    .from('overtime_entries')
    .upsert(row, { onConflict: 'id' })
    .select(cols)
    .single();
  if (error) {
    const missingCol = extractMissingColumnNameFromError(error);
    if (missingCol === 'created_at' && cols !== OVERTIME_BASE_SELECT_COLUMNS) {
      detectedOvertimeHasCreatedAtCol = false;
      const retry = await client
        .from('overtime_entries')
        .upsert(row, { onConflict: 'id' })
        .select(OVERTIME_BASE_SELECT_COLUMNS)
        .single();
      if (retry.error) {
        throw new Error(formatSupabaseError(retry.error, 'Lỗi lưu giờ tăng ca lên Supabase'));
      }
      return retry.data
        ? mapOvertimeFromRow(retry.data as unknown as OvertimeRow)
        : sanitizedEntry;
    }
    throw new Error(formatSupabaseError(error, 'Lỗi lưu giờ tăng ca lên Supabase'));
  }
  if (cols === OVERTIME_SELECT_COLUMNS) {
    detectedOvertimeHasCreatedAtCol = true;
  }
  return data
    ? mapOvertimeFromRow(data as unknown as OvertimeRow)
    : sanitizedEntry;
}

export async function syncUpsertOvertimeBatch(
  entries: OvertimeEntry[]
): Promise<OvertimeEntry[]> {
  const client = getSupabaseClient();
  if (!client || entries.length === 0) return entries;

  // Lọc và chuẩn hóa dữ liệu:
  // 1. Tự động bỏ qua các dòng trống chưa có thông tin nhân viên hoặc giờ công.
  // 2. Không gửi các bản ghi có hours <= 0 lên bảng overtime_entries để tuân thủ ràng buộc CHECK (hours > 0).
  // 3. Chuẩn hóa hours là Number hợp lệ làm tròn 2 chữ số thập phân, tuyệt đối không gửi NaN, null, undefined.
  const validEntries = entries
    .filter((e) => {
      if (!e.memberId || typeof e.memberId !== 'string' || !e.memberId.trim()) return false;
      const h = Number(e.hours);
      return Number.isFinite(h) && h > 0 && h <= 24;
    })
    .map((e) => ({
      ...e,
      hours: Number(Number(e.hours).toFixed(2)),
    }));

  if (validEntries.length === 0) {
    return [];
  }

  const rows = validEntries.map(mapOvertimeToRow);
  const cols = getOvertimeSelectColumnsString();
  const { data, error } = await client
    .from('overtime_entries')
    .upsert(rows, { onConflict: 'id' })
    .select(cols);
  if (error) {
    const missingCol = extractMissingColumnNameFromError(error);
    if (missingCol === 'created_at' && cols !== OVERTIME_BASE_SELECT_COLUMNS) {
      detectedOvertimeHasCreatedAtCol = false;
      const retry = await client
        .from('overtime_entries')
        .upsert(rows, { onConflict: 'id' })
        .select(OVERTIME_BASE_SELECT_COLUMNS);
      if (retry.error) {
        throw new Error(formatSupabaseError(retry.error, 'Lỗi lưu danh sách tăng ca lên Supabase'));
      }
      return Array.isArray(retry.data)
        ? (retry.data as unknown as OvertimeRow[]).map(mapOvertimeFromRow)
        : validEntries;
    }
    throw new Error(formatSupabaseError(error, 'Lỗi lưu danh sách tăng ca lên Supabase'));
  }
  if (cols === OVERTIME_SELECT_COLUMNS) {
    detectedOvertimeHasCreatedAtCol = true;
  }
  return Array.isArray(data)
    ? (data as unknown as OvertimeRow[]).map(mapOvertimeFromRow)
    : validEntries;
}

export async function syncDeleteOvertime(entryId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('overtime_entries')
    .delete()
    .eq('id', entryId);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Lỗi xóa giờ tăng ca trên Supabase'));
  }
}

export async function syncDeleteOvertimeBatch(entryIds: string[]): Promise<void> {
  const client = getSupabaseClient();
  if (!client || entryIds.length === 0) return;
  const { error } = await client
    .from('overtime_entries')
    .delete()
    .in('id', entryIds);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Lỗi xóa các bản ghi tăng ca cũ trên Supabase'));
  }
}

export const MATERIALS_SETUP_SQL = `-- Tạo bảng materials chuẩn (nếu chưa có)
CREATE TABLE IF NOT EXISTS public.materials (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  name TEXT NOT NULL,
  name_cn TEXT,
  spec_code TEXT NOT NULL DEFAULT '',
  quantity TEXT NOT NULL DEFAULT '1 PCS',
  unit TEXT NOT NULL DEFAULT 'PCS',
  supplier_link TEXT,
  image_url TEXT,
  machine_id TEXT REFERENCES public.machines(id) ON DELETE SET NULL,
  project_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Cần đặt',
  notes TEXT NOT NULL DEFAULT ''
);

-- Chuyển kiểu cột quantity sang TEXT để lưu số lượng kèm đơn vị (vd: '2 PCS', '50 m')
ALTER TABLE public.materials ALTER COLUMN quantity TYPE TEXT USING quantity::TEXT;
ALTER TABLE public.materials ALTER COLUMN quantity SET DEFAULT '1 PCS';
ALTER TABLE public.materials ALTER COLUMN unit SET DEFAULT 'PCS';

-- Bổ sung cột còn thiếu cho vật tư song ngữ, link mua hàng và hình ảnh
ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS name_cn TEXT;
ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS supplier_link TEXT;
ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS image_url TEXT;

-- Cấp quyền đầy đủ cho role anon và authenticated + cấu hình RLS policy
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.materials TO anon, authenticated;

ALTER TABLE public.materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access on materials" ON public.materials;
CREATE POLICY "Allow anon full access on materials"
  ON public.materials
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.materials;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';`;

export class MaterialSyncError extends Error {
  code: string;
  rawMessage: string;
  details: string;
  hint: string;
  needsSqlSetup: boolean;

  constructor(context: string, info: SupabaseRawErrorInfo) {
    const parts: string[] = [];
    if (info.code) parts.push(`[${info.code}]`);
    if (info.message) parts.push(info.message);
    if (info.details) parts.push(`Details: ${info.details}`);
    if (info.hint) parts.push(`Hint: ${info.hint}`);
    super(parts.length > 0 ? `${context}: ${parts.join(' | ')}` : context);
    this.name = 'MaterialSyncError';
    this.code = info.code;
    this.rawMessage = info.message;
    this.details = info.details;
    this.hint = info.hint;
    this.needsSqlSetup = isAuditSchemaOrPermissionError(info);
  }
}

export function toMaterialErrorState(
  err: unknown,
  fallbackSummary = 'Lỗi đồng bộ bảng materials trên Supabase'
): AuditLogErrorState {
  if (err instanceof MaterialSyncError) {
    return {
      summary: err.message,
      code: err.code,
      message: err.rawMessage,
      details: err.details,
      hint: err.hint,
      needsSqlSetup: err.needsSqlSetup,
    };
  }
  const info = extractSupabaseErrorInfo(err);
  return {
    summary: formatSupabaseError(err, fallbackSummary),
    code: info.code,
    message: info.message,
    details: info.details,
    hint: info.hint,
    needsSqlSetup: isAuditSchemaOrPermissionError(info),
  };
}

const OPTIONAL_MATERIAL_COLUMNS = new Set([
  'image_url',
  'name_cn',
  'supplier_link',
  'supplier',
  'updated_at',
]);

let detectedMaterialHasSupplierCol: boolean | null = false;
let detectedIncidentHasSeverityCol: boolean | null = null;

export function isMissingIncidentSeverityColumnError(
  info: SupabaseRawErrorInfo
): boolean {
  const combined = `${info.message} ${info.details} ${info.hint}`.toLowerCase();
  const isMissingCol =
    info.code === 'PGRST204' ||
    info.code === '42703' ||
    combined.includes('could not find') ||
    combined.includes('does not exist');
  return isMissingCol && combined.includes('severity');
}

async function upsertIncidentRowsResilient(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  entries: IncidentEntry[],
  validMachineIds: Set<string> | undefined,
  validMemberIds: Set<string> | undefined,
  contextMessage: string
): Promise<IncidentRow[]> {
  if (entries.length === 0) return [];

  const includeSeverity = detectedIncidentHasSeverityCol !== false;
  const rows = entries.map((entry) =>
    mapIncidentToRow(entry, validMachineIds, validMemberIds, {
      includeSeverityCol: includeSeverity,
    })
  );

  const selectCols = includeSeverity
    ? INCIDENT_WITH_SEVERITY_SELECT_COLUMNS
    : INCIDENT_BASE_SELECT_COLUMNS;

  const { data, error } = await client
    .from('incidents')
    .upsert(rows, { onConflict: 'id' })
    .select(selectCols);

  if (!error) {
    if (includeSeverity) {
      detectedIncidentHasSeverityCol = true;
    }
    return (data ?? []) as unknown as IncidentRow[];
  }

  const info = extractSupabaseErrorInfo(error);
  if (includeSeverity && isMissingIncidentSeverityColumnError(info)) {
    detectedIncidentHasSeverityCol = false;
    const fallbackRows = entries.map((entry) =>
      mapIncidentToRow(entry, validMachineIds, validMemberIds, {
        includeSeverityCol: false,
      })
    );
    const { data: fallbackData, error: fallbackError } = await client
      .from('incidents')
      .upsert(fallbackRows, { onConflict: 'id' })
      .select(INCIDENT_BASE_SELECT_COLUMNS);
    if (fallbackError) {
      throw new Error(formatSupabaseError(fallbackError, contextMessage));
    }
    return (fallbackData ?? []) as unknown as IncidentRow[];
  }

  throw new Error(formatSupabaseError(error, contextMessage));
}

export function extractMissingMaterialColumn(
  info: SupabaseRawErrorInfo
): string | null {
  const col = extractMissingColumnNameFromError(info);
  if (col && OPTIONAL_MATERIAL_COLUMNS.has(col)) {
    return col;
  }
  return null;
}

export interface MaterialUpsertResult {
  skippedColumns: string[];
  droppedNonEmptyColumns: string[];
  items?: MaterialItem[];
}

export function stripColumnsFromMaterialRows(
  rows: Omit<MaterialRow, 'updated_at'>[],
  columnsToStrip: ReadonlySet<string>
): Record<string, unknown>[] {
  return rows.map((row) => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      if (!columnsToStrip.has(k)) {
        clean[k] = v;
      }
    }
    return clean;
  });
}

async function upsertMaterialRowsResilient(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  rows: Omit<MaterialRow, 'updated_at'>[],
  errorContext: string
): Promise<MaterialUpsertResult> {
  const skippedSet = new Set<string>(skippedSelectMaterialCols);
  const droppedNonEmptySet = new Set<string>();

  if (detectedMaterialHasSupplierCol !== true) {
    skippedSet.add('supplier');
  }

  const enrichedRows: Omit<MaterialRow, 'updated_at'>[] = rows.map((r) => ({
    ...r,
    ...(detectedMaterialHasSupplierCol === true && !skippedSet.has('supplier')
      ? { supplier: r.supplier ?? r.supplier_link ?? null }
      : {}),
  }));

  for (let attempt = 0; attempt <= OPTIONAL_MATERIAL_COLUMNS.size + 1; attempt++) {
    const payload =
      skippedSet.size > 0
        ? stripColumnsFromMaterialRows(enrichedRows, skippedSet)
        : enrichedRows;
    const selectCols = MATERIAL_SELECT_COLUMNS.filter(
      (col) => !skippedSet.has(col)
    ).join(', ');
    const { data, error } = await client
      .from('materials')
      .upsert(payload, { onConflict: 'id' })
      .select(selectCols);

    if (!error) {
      const savedItems = Array.isArray(data)
        ? (data as unknown as MaterialRow[]).map(mapMaterialFromRow)
        : undefined;
      return {
        skippedColumns: Array.from(skippedSet).filter((c) => c !== 'supplier'),
        droppedNonEmptyColumns: Array.from(droppedNonEmptySet),
        items: savedItems,
      };
    }

    const info = extractSupabaseErrorInfo(error);
    const missingCol = extractMissingMaterialColumn(info);
    if (missingCol && !skippedSet.has(missingCol)) {
      if (missingCol === 'supplier') {
        detectedMaterialHasSupplierCol = false;
      } else {
        const hadNonEmpty = enrichedRows.some((r) => {
          const val = (r as Record<string, unknown>)[missingCol];
          return val !== null && val !== undefined && String(val).trim().length > 0;
        });
        if (hadNonEmpty) {
          droppedNonEmptySet.add(missingCol);
        }
      }
      skippedSet.add(missingCol);
      if (OPTIONAL_SELECT_MATERIAL_COLS.has(missingCol)) {
        skippedSelectMaterialCols.add(missingCol);
      }
      continue;
    }

    throw new MaterialSyncError(errorContext, info);
  }

  return {
    skippedColumns: Array.from(skippedSet).filter((c) => c !== 'supplier'),
    droppedNonEmptyColumns: Array.from(droppedNonEmptySet),
  };
}

export async function syncUpsertMaterial(
  item: MaterialItem
): Promise<MaterialUpsertResult> {
  const client = getSupabaseClient();
  if (!client) {
    return { skippedColumns: [], droppedNonEmptyColumns: [], items: [item] };
  }
  return upsertMaterialRowsResilient(
    client,
    [mapMaterialToRow(item)],
    'Lỗi lưu vật tư lên Supabase (materials)'
  );
}

export async function syncUpsertMaterialBatch(
  items: MaterialItem[]
): Promise<MaterialUpsertResult> {
  const client = getSupabaseClient();
  if (!client || items.length === 0) {
    return { skippedColumns: [], droppedNonEmptyColumns: [], items };
  }
  const rows = items.map((item) => mapMaterialToRow(item));
  return upsertMaterialRowsResilient(
    client,
    rows,
    'Lỗi lưu hàng loạt vật tư từ Excel lên Supabase (materials)'
  );
}

export async function syncOverwriteMaterialLinksBatch(
  updates: ReadonlyArray<{ id: string; supplierLink: string }>
): Promise<{ updatedCount: number; droppedSupplierLinkCol: boolean }> {
  const client = getSupabaseClient();
  const cleanUpdates = updates
    .map((u) => ({
      id: u.id,
      supplierLink: sanitizeSafeExternalUrl(u.supplierLink) || '',
    }))
    .filter((u) => u.id && u.supplierLink);

  if (!client || cleanUpdates.length === 0) {
    return {
      updatedCount: cleanUpdates.length,
      droppedSupplierLinkCol: false,
    };
  }

  const first = cleanUpdates[0];
  const firstRes = await client
    .from('materials')
    .update({ supplier_link: first.supplierLink })
    .eq('id', first.id);

  if (firstRes.error) {
    throw new MaterialSyncError(
      'Lỗi cập nhật đè cột supplier_link trên Supabase (materials)',
      extractSupabaseErrorInfo(firstRes.error)
    );
  }

  const rest = cleanUpdates.slice(1);
  const CHUNK_SIZE = 15;
  for (let i = 0; i < rest.length; i += CHUNK_SIZE) {
    const chunk = rest.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      chunk.map((entry) =>
        client
          .from('materials')
          .update({ supplier_link: entry.supplierLink })
          .eq('id', entry.id)
      )
    );
    const failed = results.find((r) => Boolean(r.error));
    if (failed?.error) {
      throw new MaterialSyncError(
        'Lỗi cập nhật đè cột supplier_link trên Supabase (materials)',
        extractSupabaseErrorInfo(failed.error)
      );
    }
  }

  return {
    updatedCount: cleanUpdates.length,
    droppedSupplierLinkCol: false,
  };
}

export async function syncDeleteAllMaterials(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client
    .from('materials')
    .delete()
    .neq('id', '__never_exist_material_id__');
  if (error) {
    throw new MaterialSyncError(
      'Lỗi xóa toàn bộ vật tư cũ trên Supabase (materials)',
      extractSupabaseErrorInfo(error)
    );
  }
}

export async function syncNormalizeMaterialsPcsBatch(
  items: MaterialItem[]
): Promise<{ updatedCount: number; convertedToPcsCount: number }> {
  const client = getSupabaseClient();
  let convertedToPcsCount = 0;

  const normalizedPayloads = items.map((item) => {
    const rawUnit = (item.unit || '').trim();
    const nextUnit = normalizeMaterialUnit(rawUnit);
    if (!rawUnit || /^c[aá]i$/i.test(rawUnit)) {
      convertedToPcsCount += 1;
    }
    const isSpare = String(item.projectName || '')
      .trim()
      .toUpperCase()
      .startsWith('[SPARE_PART]');
    const quantityText = formatMaterialQuantityWithUnit(item.quantity, nextUnit, {
      allowZero: isSpare,
    });
    return {
      id: item.id,
      quantityText,
      unit: nextUnit,
    };
  });

  if (!client || normalizedPayloads.length === 0) {
    return {
      updatedCount: normalizedPayloads.length,
      convertedToPcsCount,
    };
  }

  // Kiểm tra trước bản ghi đầu tiên để bắt ngay lỗi 22P02 (cột quantity vẫn là NUMERIC)
  const first = normalizedPayloads[0];
  const firstRes = await client
    .from('materials')
    .update({ quantity: first.quantityText, unit: first.unit })
    .eq('id', first.id);

  if (firstRes.error) {
    throw new MaterialSyncError(
      'Lỗi chuẩn hóa đơn vị PCS trên Supabase (materials)',
      extractSupabaseErrorInfo(firstRes.error)
    );
  }

  const rest = normalizedPayloads.slice(1);
  const CHUNK_SIZE = 15;
  for (let i = 0; i < rest.length; i += CHUNK_SIZE) {
    const chunk = rest.slice(i, i + CHUNK_SIZE);
    const results = await Promise.all(
      chunk.map((entry) =>
        client
          .from('materials')
          .update({ quantity: entry.quantityText, unit: entry.unit })
          .eq('id', entry.id)
      )
    );
    const failed = results.find((r) => Boolean(r.error));
    if (failed?.error) {
      throw new MaterialSyncError(
        'Lỗi chuẩn hóa đơn vị PCS trên Supabase (materials)',
        extractSupabaseErrorInfo(failed.error)
      );
    }
  }

  return {
    updatedCount: normalizedPayloads.length,
    convertedToPcsCount,
  };
}

export async function syncDeleteMaterial(itemId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('materials').delete().eq('id', itemId);
  if (error) {
    throw new MaterialSyncError(
      'Lỗi xóa vật tư trên Supabase (materials)',
      extractSupabaseErrorInfo(error)
    );
  }
}

export async function syncUpsertIncident(
  entry: IncidentEntry
): Promise<IncidentEntry> {
  const client = getSupabaseClient();
  if (!client) return entry;
  const savedRows = await upsertIncidentRowsResilient(
    client,
    [entry],
    undefined,
    undefined,
    'Lỗi lưu sự cố lên Supabase'
  );

  const { error: delAttError } = await client
    .from('attachments')
    .delete()
    .eq('incident_id', entry.id);
  if (delAttError) {
    throw new Error(
      formatSupabaseError(delAttError, 'Lỗi cập nhật file sự cố trên Supabase')
    );
  }

  let savedAttachments = entry.attachments;
  if (entry.attachments.length > 0) {
    const attachmentRows = prepareAttachmentRowsForUpsert(entry.attachments, {
      incidentId: entry.id,
    });
    const { data: insAttData, error: insAttError } = await client
      .from('attachments')
      .upsert(attachmentRows, { onConflict: 'id' })
      .select(ATTACHMENT_SELECT_COLUMNS);
    if (insAttError) {
      throw new Error(
        formatSupabaseError(insAttError, 'Lỗi lưu file sự cố lên Supabase')
      );
    }
    if (Array.isArray(insAttData)) {
      savedAttachments = (insAttData as unknown as AttachmentRow[]).map(
        mapAttachmentFromRow
      );
    }
  }

  if (savedRows.length > 0) {
    return mapIncidentFromRow(savedRows[0], savedAttachments);
  }
  return { ...entry, attachments: savedAttachments };
}

export async function syncDeleteIncident(entryId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('incidents').delete().eq('id', entryId);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Lỗi xóa sự cố trên Supabase'));
  }
}

export const AUDIT_LOGS_SETUP_SQL = `-- Tạo bảng audit_logs chuẩn (nếu chưa có)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_name TEXT NOT NULL,
  user_role TEXT NOT NULL DEFAULT 'Kỹ sư Tự động hóa',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  machine_name TEXT,
  details TEXT NOT NULL DEFAULT ''
);

-- Bổ sung cột còn thiếu nếu bảng đã tồn tại từ trước
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_name TEXT;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS user_role TEXT DEFAULT 'Kỹ sư Tự động hóa';
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS action TEXT;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS entity_type TEXT;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS machine_name TEXT;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS details TEXT DEFAULT '';

-- Cấp quyền đầy đủ cho role anon và authenticated + cấu hình RLS policy
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.audit_logs TO anon, authenticated;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access on audit_logs" ON public.audit_logs;
CREATE POLICY "Allow anon full access on audit_logs"
  ON public.audit_logs
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Bật Realtime cho bảng audit_logs
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;`;

export function isAuditSchemaOrPermissionError(
  info: SupabaseRawErrorInfo
): boolean {
  const code = info.code.toUpperCase();
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === '42501' ||
    code === '22P02'
  ) {
    return true;
  }
  return /does not exist|could not find the table|could not find the .* column|permission denied|row-level security|schema cache|invalid input syntax for type numeric/i.test(
    `${info.message} ${info.details} ${info.hint}`
  );
}

export interface AuditLogErrorState {
  summary: string;
  code: string;
  message: string;
  details: string;
  hint: string;
  needsSqlSetup: boolean;
}

export class AuditLogSyncError extends Error {
  code: string;
  rawMessage: string;
  details: string;
  hint: string;
  needsSqlSetup: boolean;

  constructor(context: string, info: SupabaseRawErrorInfo) {
    const parts: string[] = [];
    if (info.code) parts.push(`[${info.code}]`);
    if (info.message) parts.push(info.message);
    if (info.details) parts.push(`Details: ${info.details}`);
    if (info.hint) parts.push(`Hint: ${info.hint}`);
    super(parts.length > 0 ? `${context}: ${parts.join(' | ')}` : context);
    this.name = 'AuditLogSyncError';
    this.code = info.code;
    this.rawMessage = info.message;
    this.details = info.details;
    this.hint = info.hint;
    this.needsSqlSetup = isAuditSchemaOrPermissionError(info);
  }
}

export function toAuditLogErrorState(
  err: unknown,
  fallbackSummary = 'Lỗi kết nối bảng audit_logs trên Supabase'
): AuditLogErrorState {
  if (err instanceof AuditLogSyncError) {
    return {
      summary: err.message,
      code: err.code,
      message: err.rawMessage,
      details: err.details,
      hint: err.hint,
      needsSqlSetup: err.needsSqlSetup,
    };
  }
  const info = extractSupabaseErrorInfo(err);
  return {
    summary: formatSupabaseError(err, fallbackSummary),
    code: info.code,
    message: info.message,
    details: info.details,
    hint: info.hint,
    needsSqlSetup: isAuditSchemaOrPermissionError(info),
  };
}

export interface AuditLogRow {
  id?: string | number;
  created_at?: string;
  timestamp?: string;
  user_name: string;
  user_role?: string | null;
  action: string;
  entity_type: string;
  machine_name?: string | null;
  details: string;
  user_id?: string | null;
  user_username?: string | null;
  target_id?: string | null;
  target_name?: string | null;
  machine_code?: string | null;
}

export interface AuditLogInsertPayload {
  user_name: string;
  user_role: string;
  action: string;
  entity_type: string;
  machine_name: string | null;
  details: string;
}

function stripUndefinedFields<T extends object>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean as T;
}

export function mapAuditLogToInsertPayload(
  entry: AuditLogEntry
): AuditLogInsertPayload {
  const resolvedMachineName =
    entry.machineName?.trim() ||
    (entry.targetType === 'machine' ? entry.targetName?.trim() : '') ||
    null;

  return stripUndefinedFields<AuditLogInsertPayload>({
    user_name: entry.userName?.trim() || 'Thành viên',
    user_role: entry.userRole?.trim() || 'Kỹ sư Tự động hóa',
    action: String(entry.action || 'update'),
    entity_type: String(entry.targetType || 'system'),
    machine_name: resolvedMachineName,
    details: String(entry.details ?? ''),
  });
}

export function mapAuditLogFromRow(
  row: AuditLogRow,
  members: TeamMember[] = []
): AuditLogEntry {
  const rawTimestamp =
    typeof row.created_at === 'string' && row.created_at.trim()
      ? row.created_at.trim()
      : typeof row.timestamp === 'string' && row.timestamp.trim()
      ? row.timestamp.trim()
      : new Date().toISOString();
  const parsedDate = new Date(rawTimestamp);
  const formattedTime = Number.isNaN(parsedDate.getTime())
    ? formatAuditTimestamp(new Date())
    : formatAuditTimestamp(parsedDate);

  const rawUserName = (row.user_name ?? '').trim();
  const normalizedUserName = rawUserName.toLowerCase();
  const matchedMember =
    members.find((m) => row.user_id && m.id === row.user_id) ||
    members.find(
      (m) =>
        row.user_username &&
        m.username?.toLowerCase() === row.user_username.trim().toLowerCase()
    ) ||
    members.find((m) => m.name.trim().toLowerCase() === normalizedUserName);

  const userName = rawUserName || matchedMember?.name || 'Thành viên';
  const userId =
    (typeof row.user_id === 'string' && row.user_id.trim()) ||
    matchedMember?.id ||
    userName;
  const userUsername =
    (typeof row.user_username === 'string' && row.user_username.trim()) ||
    matchedMember?.username ||
    slugifyUsername(userName);
  const userRole =
    (typeof row.user_role === 'string' && row.user_role.trim()) ||
    matchedMember?.role ||
    '';

  const rawEntity =
    row.entity_type ||
    ((row as unknown as Record<string, unknown>).target_type as string) ||
    'system';
  const targetType = rawEntity as AuditTargetType;
  const action = (row.action || 'update') as AuditAction;
  const machineName =
    typeof row.machine_name === 'string' && row.machine_name.trim()
      ? row.machine_name.trim()
      : undefined;
  const targetName =
    (typeof row.target_name === 'string' && row.target_name.trim()) ||
    machineName ||
    AUDIT_TARGET_LABELS[targetType] ||
    'Hệ thống';

  return {
    id:
      row.id !== undefined && row.id !== null && String(row.id).trim() !== ''
        ? String(row.id)
        : `sb-audit-${rawTimestamp}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: rawTimestamp,
    formattedTime,
    userId,
    userName,
    userUsername,
    ...(userRole ? { userRole } : {}),
    action,
    targetType,
    targetId: (typeof row.target_id === 'string' && row.target_id) || '',
    targetName,
    ...(typeof row.machine_code === 'string' && row.machine_code.trim()
      ? { machineCode: row.machine_code.trim() }
      : {}),
    ...(machineName ? { machineName } : {}),
    details: row.details || '',
  };
}

function isMissingColumnOrderError(err: unknown): boolean {
  const info = extractSupabaseErrorInfo(err);
  const code = info.code.toUpperCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    /column .* does not exist|could not find the .* column/i.test(
      `${info.message} ${info.details}`
    )
  );
}

const AUDIT_SELECT_BASE_COLS = [
  'id',
  'created_at',
  'timestamp',
  'user_name',
  'user_role',
  'action',
  'entity_type',
  'machine_name',
  'details',
] as const;

const skippedAuditSelectCols = new Set<string>(['timestamp']);
let detectedAuditTimestampCol: 'created_at' | 'timestamp' | null = 'created_at';

function getAuditSelectColumnsString(): string {
  return AUDIT_SELECT_BASE_COLS.filter(
    (col) => !skippedAuditSelectCols.has(col)
  ).join(', ');
}

function extractMissingAuditColumn(err: unknown): string | null {
  const col = extractMissingColumnNameFromError(err);
  if (
    col &&
    ['created_at', 'timestamp', 'user_role', 'machine_name'].includes(col)
  ) {
    return col;
  }
  return null;
}

export async function fetchAuditLogsPageFromSupabase(
  members: TeamMember[] = [],
  options?: {
    daysBack?: number;
    limit?: number;
    beforeTimestamp?: string;
    startDate?: string;
    endDate?: string;
    includeAll?: boolean;
  }
): Promise<AuditLogPageResult | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const daysBack = options?.daysBack ?? DEFAULT_AUDIT_DAYS_BACK;
  const limit = options?.limit ?? DEFAULT_AUDIT_PAGE_LIMIT;
  const includeAll = Boolean(options?.includeAll);
  const fetchLimit = limit + 1;

  for (let attempt = 0; attempt < 6; attempt++) {
    let query = client
      .from('audit_logs')
      .select(getAuditSelectColumnsString());

    const tsCol = detectedAuditTimestampCol;
    if (tsCol) {
      if (!includeAll && !options?.beforeTimestamp && !options?.startDate) {
        query = query.gte(tsCol, getAuditCutoffIso(daysBack));
      }
      if (options?.startDate) {
        query = query.gte(tsCol, `${options.startDate}T00:00:00.000Z`);
      }
      if (options?.endDate) {
        query = query.lte(tsCol, `${options.endDate}T23:59:59.999Z`);
      }
      if (options?.beforeTimestamp) {
        query = query.lt(tsCol, options.beforeTimestamp);
      }
      query = query.order(tsCol, { ascending: false });
    }

    const { data, error } = await query.limit(fetchLimit);

    if (!error) {
      const rawRows = (data ?? []) as unknown as AuditLogRow[];
      const hasMore = rawRows.length > limit;
      const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;
      const logs = pageRows
        .map((row) => mapAuditLogFromRow(row, members))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      const oldestTimestamp =
        logs.length > 0 ? logs[logs.length - 1].timestamp : null;

      return {
        logs,
        hasMore,
        oldestTimestamp,
        includeAll,
      };
    }

    const missingCol = extractMissingAuditColumn(error);
    if (missingCol) {
      if (missingCol === 'created_at') {
        skippedAuditSelectCols.add('created_at');
        if (detectedAuditTimestampCol === 'created_at') {
          skippedAuditSelectCols.delete('timestamp');
          detectedAuditTimestampCol = 'timestamp';
        }
        continue;
      }
      if (missingCol === 'timestamp') {
        skippedAuditSelectCols.add('timestamp');
        if (detectedAuditTimestampCol === 'timestamp') {
          detectedAuditTimestampCol = null;
        }
        continue;
      }
      if (!skippedAuditSelectCols.has(missingCol)) {
        skippedAuditSelectCols.add(missingCol);
        continue;
      }
    }

    if (isMissingColumnOrderError(error)) {
      if (detectedAuditTimestampCol === 'created_at') {
        skippedAuditSelectCols.add('created_at');
        skippedAuditSelectCols.delete('timestamp');
        detectedAuditTimestampCol = 'timestamp';
        continue;
      }
      if (detectedAuditTimestampCol === 'timestamp') {
        skippedAuditSelectCols.add('timestamp');
        detectedAuditTimestampCol = null;
        continue;
      }
    }

    throw new AuditLogSyncError(
      'Không thể tải lịch sử thay đổi (audit_logs) từ Supabase',
      extractSupabaseErrorInfo(error)
    );
  }

  return {
    logs: [],
    hasMore: false,
    oldestTimestamp: null,
    includeAll,
  };
}

export async function fetchAuditLogsFromSupabase(
  members: TeamMember[] = [],
  limit = DEFAULT_AUDIT_PAGE_LIMIT,
  daysBack = DEFAULT_AUDIT_DAYS_BACK
): Promise<AuditLogEntry[] | null> {
  const page = await fetchAuditLogsPageFromSupabase(members, {
    limit,
    daysBack,
  });
  return page ? page.logs : null;
}

export async function insertAuditLogToSupabase(
  entry: AuditLogEntry,
  members: TeamMember[] = []
): Promise<AuditLogEntry | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const payload = mapAuditLogToInsertPayload(entry);
  let selectCols = getAuditSelectColumnsString();

  let { data, error } = await client
    .from('audit_logs')
    .insert(payload)
    .select(selectCols)
    .single();

  if (error && isMissingColumnOrderError(error)) {
    const missingCol = extractMissingAuditColumn(error);
    if (missingCol) {
      skippedAuditSelectCols.add(missingCol);
      if (missingCol === 'created_at') {
        skippedAuditSelectCols.delete('timestamp');
        detectedAuditTimestampCol = 'timestamp';
      }
      selectCols = getAuditSelectColumnsString();
      const retrySelect = await client
        .from('audit_logs')
        .insert(payload)
        .select(selectCols)
        .single();
      data = retrySelect.data;
      error = retrySelect.error;
    }
  }

  // Dự phòng trường hợp cột id trong Supabase chưa đặt DEFAULT gen_random_uuid()
  if (
    error &&
    (error.code === '23502' || /null value in column "id"/i.test(error.message || ''))
  ) {
    const retryPayload = stripUndefinedFields({ id: entry.id, ...payload });
    const retryRes = await client
      .from('audit_logs')
      .insert(retryPayload)
      .select(selectCols)
      .single();
    data = retryRes.data;
    error = retryRes.error;
  }

  if (error) {
    throw new AuditLogSyncError(
      'Không thể ghi lịch sử thao tác lên Supabase (audit_logs)',
      extractSupabaseErrorInfo(error)
    );
  }

  return data ? mapAuditLogFromRow(data as unknown as AuditLogRow, members) : null;
}

/**
 * Pure helpers để cập nhật từng bản ghi Realtime (delta update) vào state React
 * mà không cần tải lại toàn bộ bảng từ Supabase.
 */
export function applyAttachmentRealtimeToTasks(
  prevTasks: readonly WorkTask[],
  eventType: SupabaseRealtimeEventType,
  newRow: Partial<AttachmentRow> | null,
  oldRow: Partial<AttachmentRow> | null
): WorkTask[] {
  const upperEvent = String(eventType || '').toUpperCase();
  if (upperEvent === 'DELETE') {
    const deletedId = oldRow?.id ? String(oldRow.id) : '';
    if (!deletedId) return [...prevTasks];
    let changed = false;
    const next = prevTasks.map((task) => {
      if (!task.attachments.some((att) => att.id === deletedId)) return task;
      changed = true;
      return {
        ...task,
        attachments: task.attachments.filter((att) => att.id !== deletedId),
      };
    });
    return changed ? next : [...prevTasks];
  }

  if (!newRow || !newRow.id || !newRow.task_id) {
    return [...prevTasks];
  }

  const mappedAtt = mapAttachmentFromRow(newRow as AttachmentRow);
  const targetTaskId = String(newRow.task_id);
  let changed = false;
  const next = prevTasks.map((task) => {
    if (task.id !== targetTaskId) return task;
    changed = true;
    return {
      ...task,
      attachments: upsertRecordById(task.attachments, mappedAtt, 'end'),
    };
  });
  return changed ? next : [...prevTasks];
}

export function applyAttachmentRealtimeToIncidents(
  prevIncidents: readonly IncidentEntry[],
  eventType: SupabaseRealtimeEventType,
  newRow: Partial<AttachmentRow> | null,
  oldRow: Partial<AttachmentRow> | null
): IncidentEntry[] {
  const upperEvent = String(eventType || '').toUpperCase();
  if (upperEvent === 'DELETE') {
    const deletedId = oldRow?.id ? String(oldRow.id) : '';
    if (!deletedId) return [...prevIncidents];
    let changed = false;
    const next = prevIncidents.map((inc) => {
      if (!inc.attachments.some((att) => att.id === deletedId)) return inc;
      changed = true;
      return {
        ...inc,
        attachments: inc.attachments.filter((att) => att.id !== deletedId),
      };
    });
    return changed ? next : [...prevIncidents];
  }

  if (!newRow || !newRow.id || !newRow.incident_id) {
    return [...prevIncidents];
  }

  const mappedAtt = mapAttachmentFromRow(newRow as AttachmentRow);
  const targetIncidentId = String(newRow.incident_id);
  let changed = false;
  const next = prevIncidents.map((inc) => {
    if (inc.id !== targetIncidentId) return inc;
    changed = true;
    return {
      ...inc,
      attachments: upsertRecordById(inc.attachments, mappedAtt, 'end'),
    };
  });
  return changed ? next : [...prevIncidents];
}

export function applyRealtimeChangeToAuditLogs(
  prevLogs: readonly AuditLogEntry[],
  event: SupabaseRealtimeChangeEvent,
  members: TeamMember[] = [],
  maxItems = 500
): AuditLogEntry[] {
  const upperEvent = String(event.eventType || '').toUpperCase();
  if (upperEvent === 'DELETE') {
    const oldId = event.oldRow?.id ? String(event.oldRow.id) : '';
    if (!oldId) return [...prevLogs];
    return removeRecordById(prevLogs, oldId);
  }
  if (!event.newRow) return [...prevLogs];
  const mapped = mapAuditLogFromRow(
    event.newRow as unknown as AuditLogRow,
    members
  );
  return upsertRecordById(prevLogs, mapped, 'start')
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, maxItems);
}

/**
 * Đăng ký kênh Realtime Supabase lắng nghe toàn bộ thay đổi (INSERT, UPDATE, DELETE)
 * và truyền trực tiếp bản ghi thay đổi (payload.new / payload.old) về UI để cập nhật Delta.
 */
export function subscribeToSupabaseRealtime(
  onTableChange: (event: SupabaseRealtimeChangeEvent) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  const channel = client.channel('workspace-db-realtime-channel');
  const tables = [
    'team_members',
    'machines',
    'work_tasks',
    'overtime_entries',
    'materials',
    'incidents',
    'attachments',
    'audit_logs',
  ];

  tables.forEach((tableName) => {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: tableName },
      (payload) => {
        const rawNew =
          payload.new &&
          typeof payload.new === 'object' &&
          Object.keys(payload.new).length > 0
            ? (payload.new as Record<string, unknown>)
            : null;
        const rawOld =
          payload.old &&
          typeof payload.old === 'object' &&
          Object.keys(payload.old).length > 0
            ? (payload.old as Record<string, unknown>)
            : null;
        onTableChange({
          table: tableName,
          eventType: payload.eventType,
          newRow: rawNew,
          oldRow: rawOld,
        });
      }
    );
  });

  channel.subscribe((status, err) => {
    if (status === 'CHANNEL_ERROR') {
      console.warn('[Supabase Realtime] Lỗi kênh Realtime:', err);
    }
  });

  return () => {
    void client.removeChannel(channel);
  };
}

/**
 * Tái cấu trúc danh sách Báo cáo tăng ca theo ngày (DailyOvertimeReport)
 * trực tiếp từ bảng overtime_entries trên Supabase, đảm bảo đồng bộ 100% giữa các thiết bị.
 */
export function buildDailyReportsFromEntries(
  entries: OvertimeEntry[],
  members: TeamMember[]
): Record<string, DailyOvertimeReport> {
  const result: Record<string, DailyOvertimeReport> = {};
  const entriesByDate = new Map<string, OvertimeEntry[]>();

  for (const entry of entries) {
    const list = entriesByDate.get(entry.date) ?? [];
    list.push(entry);
    entriesByDate.set(entry.date, list);
  }

  for (const [date, dateEntries] of entriesByDate) {
    const report = createEmptyDailyReport(date, members);

    const firstReason = dateEntries.find((e) => e.content?.trim())?.content;
    if (firstReason) report.reason = firstReason;
    const firstDayType = dateEntries.find((e) => e.dayType)?.dayType;
    if (firstDayType) report.dayType = firstDayType;

    const entryByMemberId = new Map(dateEntries.map((e) => [e.memberId, e]));

    // Tìm snapshot dayMembersSummary nếu có trong bất kỳ entry nào của ngày đó
    type DaySummaryItem = NonNullable<NonNullable<ReturnType<typeof decodeOvertimeNotes>>['dayMembersSummary']>[number];
    const daySummaryMap = new Map<string, DaySummaryItem>();
    for (const entry of dateEntries) {
      const decoded = decodeOvertimeNotes(entry.notes);
      if (decoded && Array.isArray(decoded.dayMembersSummary) && decoded.dayMembersSummary.length > 0) {
        for (const s of decoded.dayMembersSummary) {
          if (s.memberId) {
            daySummaryMap.set(s.memberId, s);
          }
        }
        break;
      }
    }

    const dateMeta = computeDayReportMeta(date);
    const isWeekendMode =
      dateMeta.isSunday || report.dayType === 'Cuối tuần';
    const calcOptions = {
      dayType: report.dayType,
      isSunday: dateMeta.isSunday,
      dateIso: date,
    };
    const defaultStartTime = isWeekendMode ? '07h30' : '16h10';
    const defaultEndTime = isWeekendMode ? '16h10' : '18h10';

    report.members = report.members.map((m) => {
      const isThoai = isBuiVanThoai(m.memberName);
      const entry = entryByMemberId.get(m.memberId);
      if (entry) {
        // Kiểm tra xem notes có chứa metadata chuẩn JSON (v: 2) không
        const decoded = decodeOvertimeNotes(entry.notes);
        if (decoded && decoded.v === 2) {
          const isLeave = Boolean(decoded.isLeave);
          const isAttending = Boolean(decoded.isAttending);
          const startTime =
            decoded.startTime || (isLeave ? '' : defaultStartTime);
          const endTime =
            typeof decoded.endTime === 'string'
              ? decoded.endTime
              : isAttending && !isLeave && !isThoai && entry.hours > 0
              ? defaultEndTime
              : '';
          const actualEndTime = decoded.actualEndTime || '';
          const hasThoaiExplicitHours =
            isThoai &&
            isAttending &&
            !isLeave &&
            (Boolean(endTime.trim()) ||
              Boolean(actualEndTime.trim()) ||
              Number(decoded.hours) > 0 ||
              Number(decoded.actualHours) > 0);
          const isFullTime = isThoai && !isLeave && !hasThoaiExplicitHours;

          let hours = 0;
          let actualHours: number | undefined = undefined;

          if (!isLeave && !isFullTime && isAttending) {
            hours = endTime.trim()
              ? calculateElapsedHours(startTime, endTime, calcOptions)
              : 0;
            if (actualEndTime && actualEndTime.trim().length > 0) {
              actualHours = calculateElapsedHours(
                startTime,
                actualEndTime,
                calcOptions
              );
            } else if (
              typeof decoded.actualHours === 'number' &&
              decoded.actualHours > 0
            ) {
              actualHours = decoded.actualHours;
            }
          }

          return {
            ...m,
            isLeave,
            isAttending,
            isFullTime,
            startTime,
            endTime,
            hours,
            actualEndTime,
            actualHours,
            actualVarianceReason: decoded.actualVarianceReason || '',
            planCompletion: decoded.planCompletion || '',
            notes: decoded.notes || '',
            actualUpdatedAt: decoded.actualUpdatedAt,
            actualUpdatedBy: decoded.actualUpdatedBy,
          };
        }

        // Tương thích ngược: dữ liệu legacy dạng văn bản thuần
        const matchVariance = entry.notes?.match(/\(Thực tế: ([^)]+)\)/);
        const cleanNotes =
          entry.notes?.replace(/\(Thực tế: [^)]+\)/, '').trim() ?? '';

        const isAttending = entry.hours > 0 || isThoai;
        const legacyFullTime = isThoai && entry.hours <= 0;

        return {
          ...m,
          isAttending,
          isLeave: false,
          isFullTime: legacyFullTime,
          hours: entry.hours,
          actualHours: entry.hours,
          notes: cleanNotes,
          actualVarianceReason: matchVariance ? matchVariance[1] : undefined,
        };
      }

      // Nếu thành viên không có entry riêng (ví dụ nghỉ hoặc 0 giờ để tuân thủ CHECK hours > 0)
      // nhưng có trong daySummaryMap của ngày: khôi phục nguyên vẹn trạng thái
      if (daySummaryMap.has(m.memberId)) {
        const sumItem = daySummaryMap.get(m.memberId)!;
        const isLeave = Boolean(sumItem.isLeave);
        const isAttending = Boolean(sumItem.isAttending);
        const startTime =
          sumItem.startTime || (isLeave ? '' : defaultStartTime);
        const endTime =
          typeof sumItem.endTime === 'string' ? sumItem.endTime : '';
        const actualEndTime = sumItem.actualEndTime || '';
        const hasThoaiExplicitHours =
          isThoai &&
          isAttending &&
          !isLeave &&
          (Boolean(endTime.trim()) ||
            Boolean(actualEndTime.trim()) ||
            Number(sumItem.hours) > 0 ||
            Number(sumItem.actualHours) > 0);
        const isFullTime = isThoai && !isLeave && !hasThoaiExplicitHours;

        let hours = 0;
        let actualHours: number | undefined = undefined;

        if (!isLeave && !isFullTime && isAttending) {
          hours = endTime.trim()
            ? calculateElapsedHours(startTime, endTime, calcOptions)
            : 0;
          if (actualEndTime && actualEndTime.trim().length > 0) {
            actualHours = calculateElapsedHours(
              startTime,
              actualEndTime,
              calcOptions
            );
          } else if (
            typeof sumItem.actualHours === 'number' &&
            sumItem.actualHours > 0
          ) {
            actualHours = sumItem.actualHours;
          }
        }

        return {
          ...m,
          isLeave,
          isAttending,
          isFullTime,
          startTime,
          endTime,
          hours,
          actualEndTime,
          actualHours,
          actualVarianceReason: sumItem.actualVarianceReason || '',
          planCompletion: sumItem.planCompletion || '',
          notes: sumItem.notes || '',
        };
      }

      return m;
    });

    result[date] = report;
  }

  return result;
}
