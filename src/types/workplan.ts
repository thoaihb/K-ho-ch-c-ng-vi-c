import type { UiPreferences } from '../utils/uiPreferences';

export type TaskStatus = 'Đang thực hiện' | 'Hoàn thành' | 'Tạm dừng';

export const TASK_STATUSES: readonly TaskStatus[] = [
  'Đang thực hiện',
  'Hoàn thành',
  'Tạm dừng',
] as const;

export const MAX_TEAM_MEMBERS = 10;

export interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  dataUrl?: string;
  externalUrl?: string;
  viewUrl?: string;
  downloadUrl?: string;
  directImageUrl?: string;
  driveFileId?: string;
  originalSize?: number;
  compressedSize?: number;
  addedAt: string;
}

export type EmployeeStatus =
  | 'Đang làm việc'
  | 'Nghỉ phép'
  | 'Tạm nghỉ'
  | 'Đã nghỉ việc';

export const EMPLOYEE_STATUSES: readonly EmployeeStatus[] = [
  'Đang làm việc',
  'Nghỉ phép',
  'Tạm nghỉ',
  'Đã nghỉ việc',
] as const;

export type PermissionAction =
  | 'view'
  | 'create'
  | 'update'
  | 'assign_assignee'
  | 'delete'
  | 'export'
  | 'add'
  | 'edit';

export type ModuleKey =
  | 'machines'
  | 'workplan'
  | 'overtime'
  | 'materials'
  | 'spare-parts'
  | 'loans'
  | 'incidents'
  | 'audit'
  | 'drive'
  | 'summary'
  | 'settings';

export interface ModulePermissionRule {
  view: boolean;
  create: boolean;
  update: boolean;
  assign_assignee?: boolean;
  delete: boolean;
  export: boolean;
  add?: boolean;
  edit?: boolean;
}

export type UserPermissions = Record<ModuleKey, ModulePermissionRule>;

export interface TeamMember {
  id: string;
  employeeCode?: string;
  name: string;
  role: string;
  username: string;
  pin?: string;
  password?: string;
  hasCustomPin?: boolean;
  email?: string;
  phone?: string;
  address?: string;
  avatarUrl?: string;
  status?: EmployeeStatus;
  isAdmin: boolean;
  isLocked?: boolean;
  avatarColor?: string;
  permissions?: Partial<UserPermissions>;
  uiPreferences?: UiPreferences;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkTask {
  id: string;
  createdAt: string; // YYYY-MM-DD
  machineId?: string;
  mainContent: string;
  detailContent: string;
  targetDate: string; // YYYY-MM-DD
  completedAt?: string; // YYYY-MM-DD actual completion date
  assigneeId: string; // Primary assignee ID
  assigneeIds?: string[]; // Multiple assigned member IDs
  status: TaskStatus;
  progress: number; // 0 - 100
  attachments: AttachmentItem[];
  notes: string;
}

export type TimeRangePreset =
  | 'this_month'
  | 'last_3_months'
  | 'this_year'
  | 'all';

export type TaskFilterStatus = 'all' | 'overdue' | TaskStatus;

export interface TaskFilter {
  status: TaskFilterStatus;
  assigneeId: string; // 'all' or member id
  machineId: string; // 'all' or machine id
  search: string;
  timeRange?: TimeRangePreset;
  includeCompletedLate?: boolean;
}

export interface SummaryStats {
  total: number;
  inProgress: number;
  completed: number;
  paused: number;
  overdue: number;
  completedLate?: number;
  averageProgress: number;
}

export type AppSection =
  | 'dashboard'
  | 'reports'
  | 'machines'
  | 'workplan'
  | 'overtime'
  | 'notes'
  | 'materials'
  | 'spare-parts'
  | 'loans'
  | 'incidents'
  | 'audit'
  | 'drive'
  | 'summary'
  | 'settings';

export type MachineStatus =
  | 'Đang triển khai'
  | 'Chạy thử FAT/SAT'
  | 'Đã bàn giao'
  | 'Huỷ bỏ';

export const MACHINE_STATUSES: readonly MachineStatus[] = [
  'Đang triển khai',
  'Chạy thử FAT/SAT',
  'Đã bàn giao',
  'Huỷ bỏ',
] as const;

export type MachineStageKey =
  | 'stage1'
  | 'stage2'
  | 'stage3'
  | 'stage4'
  | 'stage5'
  | 'stage6';

export type MachineStageProgressMap = Partial<Record<MachineStageKey, number>>;

export type ProductionLine =
  | 'S-LINE'
  | 'U-LINE'
  | 'C-LINE'
  | '2IN1-LINE'
  | 'E-LINE'
  | 'FAN MOTOR'
  | 'M-LINE';

export const PRODUCTION_LINES: readonly ProductionLine[] = [
  'S-LINE',
  'U-LINE',
  'C-LINE',
  '2IN1-LINE',
  'E-LINE',
  'FAN MOTOR',
  'M-LINE',
] as const;

export type MachineLineFilter = 'all' | 'unassigned' | ProductionLine;

export interface MachineProject {
  id: string;
  code: string;
  name: string;
  description: string;
  line?: ProductionLine;
  startDate: string; // YYYY-MM-DD
  status: MachineStatus;
  attachments?: AttachmentItem[];
  stageProgress?: MachineStageProgressMap;
  updatedAt: string; // YYYY-MM-DD
}

export type MachineTimeRangePreset =
  | 'all'
  | 'last_3_months'
  | 'last_6_months'
  | 'last_12_months'
  | 'this_year';

export type MachineDateSortOrder =
  | 'newest'
  | 'oldest'
  | 'line_asc'
  | 'line_desc'
  | 'default';

export interface MachineFilter {
  status: 'all' | MachineStatus;
  line?: MachineLineFilter;
  search: string;
  timeRange?: MachineTimeRangePreset;
  sortOrder?: MachineDateSortOrder;
}

export interface MachineSummaryStats {
  total: number;
  inProgress: number;
  testing: number;
  delivered: number;
  paused: number;
}

export type OvertimeDayType = 'Ngày thường' | 'Cuối tuần' | 'Ngày lễ';

export const OVERTIME_DAY_TYPES: readonly OvertimeDayType[] = [
  'Ngày thường',
  'Cuối tuần',
  'Ngày lễ',
] as const;

export const OVERTIME_MULTIPLIERS: Record<OvertimeDayType, number> = {
  'Ngày thường': 1.5,
  'Cuối tuần': 2.0,
  'Ngày lễ': 3.0,
};

export interface OvertimeEntry {
  id: string;
  date: string; // YYYY-MM-DD
  memberId: string;
  hours: number;
  dayType: OvertimeDayType;
  content: string;
  notes: string;
  createdAt: string; // YYYY-MM-DD
}

export interface OvertimeFilter {
  memberId: string; // 'all' or member id
  month: string; // '' (all months) or 'YYYY-MM'
  search: string;
}

export interface OvertimeSummaryStats {
  count: number;
  totalHours: number;
  totalWeightedHours: number;
  regularHours: number;
  weekendHours: number;
  holidayHours: number;
}

export interface MemberSummaryRow {
  member: TeamMember;
  taskCount: number;
  averageTaskProgress: number;
  overtimeHours: number;
  weightedOvertimeHours: number;
}

export type MaterialStatus = 'Cần đặt' | 'Đã đặt' | 'Đã về kho';

export const MATERIAL_STATUSES: readonly MaterialStatus[] = [
  'Cần đặt',
  'Đã đặt',
  'Đã về kho',
] as const;

export interface MaterialItem {
  id: string;
  name: string;
  nameCn?: string;
  specCode: string;
  quantity: number;
  unit: string;
  supplierLink?: string;
  imageUrl?: string;
  machineId?: string;
  projectName: string;
  status: MaterialStatus;
  notes: string;
  updatedAt: string; // YYYY-MM-DD
}

export interface MaterialFilter {
  status: 'all' | MaterialStatus;
  machineId: string; // 'all', machineId, or 'name:<projectName>'
  search: string;
}

export interface MaterialSummaryStats {
  total: number;
  toOrder: number;
  ordered: number;
  inStock: number;
  totalQuantity: number;
}

export type IncidentStatus = 'Đang xử lý' | 'Theo dõi thêm' | 'Đã khắc phục';

export const INCIDENT_STATUSES: readonly IncidentStatus[] = [
  'Đang xử lý',
  'Theo dõi thêm',
  'Đã khắc phục',
] as const;

export type IncidentSeverity = 'normal' | 'critical';

export const INCIDENT_SEVERITIES: readonly IncidentSeverity[] = [
  'normal',
  'critical',
] as const;

export const INCIDENT_SEVERITY_LABELS: Record<IncidentSeverity, string> = {
  normal: 'Bình thường',
  critical: 'Lỗi nghiêm trọng',
};

export interface IncidentSparePartUsage {
  sparePartId: string;
  partCode: string;
  name: string;
  nameCn?: string;
  specCode?: string;
  unit: string;
  quantity: number;
  deductedAt?: string; // ISO YYYY-MM-DD when deducted from spare_parts
}

export interface IncidentEntry {
  id: string;
  occurredAt: string; // YYYY-MM-DD
  repairTime: string;
  machineId?: string;
  machineName: string;
  description: string;
  resolution: string;
  assigneeId: string;
  status: IncidentStatus;
  severity?: IncidentSeverity;
  attachments: AttachmentItem[];
  usedSpareParts?: IncidentSparePartUsage[];
}

export interface IncidentFilter {
  status: 'all' | IncidentStatus;
  severity?: 'all' | IncidentSeverity;
  assigneeId: string; // 'all' or member id
  machineId: string; // 'all', machineId, or 'name:<machineName>'
  search: string;
  timeRange?: TimeRangePreset;
}

export interface IncidentSummaryStats {
  total: number;
  inProgress: number;
  monitoring: number;
  resolved: number;
  critical: number;
  normal: number;
}

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'status_change'
  | 'progress_change'
  | 'progress_update'
  | 'assign'
  | 'permission_change'
  | 'login'
  | 'export'
  | 'import';

export type AuditTargetType =
  | 'machine'
  | 'task'
  | 'material'
  | 'incident'
  | 'overtime'
  | 'member'
  | 'system';

export interface AuditLogEntry {
  id: string;
  timestamp: string; // ISO datetime string
  formattedTime: string; // DD/MM/YYYY HH:mm:ss
  userId: string;
  userName: string;
  userUsername: string;
  userRole?: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  targetName: string;
  machineCode?: string;
  machineName?: string;
  details: string;
}

export interface AuditFilter {
  userId: string; // 'all' or userId
  targetType: 'all' | AuditTargetType;
  machineId: string; // 'all' or machineId
  action: 'all' | AuditAction;
  timeRange?: TimeRangePreset;
  startDate: string; // YYYY-MM-DD or ''
  endDate: string; // YYYY-MM-DD or ''
  search: string;
}

export interface WorkspaceBackupPayload {
  version: number;
  exportedAt: string;
  members: TeamMember[];
  machines?: MachineProject[];
  tasks: WorkTask[];
  overtimeEntries: OvertimeEntry[];
  materials?: MaterialItem[];
  incidents?: IncidentEntry[];
  auditLogs?: AuditLogEntry[];
}

export interface DriveAuthProps {
  userEmail?: string | null;
  accessToken: string | null;
  isSigningIn: boolean;
  onSignIn: () => Promise<void>;
  onTokenExpired: () => void;
}



