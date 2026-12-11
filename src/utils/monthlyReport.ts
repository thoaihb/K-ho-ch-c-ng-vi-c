import {
  IncidentEntry,
  IncidentSeverity,
  MachineProject,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { isRecordLinkedToMachine } from './machines';
import { getIncidentSeverity } from './operations';
import { calculateWeightedHours, roundHours } from './overtime';
import {
  getTaskAssignees,
  resolveMemberAvatarUrl,
  sanitizeAvatarHttpUrl,
} from './rbac';
import { splitMaterialsAndSpareParts } from './spareParts';
import { clampProgress, formatDateVi, getTodayIsoDate } from './workplan';

export const MONTHLY_REPORT_CONFIG_KEY = 'auto1_monthly_report_config_v1';

export type KoreanRank = '과장' | '대리' | '계장' | '사원';
export type OrgTier = 'lead' | 'senior' | 'staff';
export type ProjectKind = 'new' | 'improvement';

export type StageState =
  | { kind: 'done'; progress: 100 }
  | { kind: 'in_progress'; progress: number }
  | { kind: 'todo'; progress: 0 };

export const SIX_STAGE_DEFS = [
  { key: 'stage1', code: 'GĐ1', labelVi: 'Khảo sát / Concept', labelKr: '컨셉' },
  { key: 'stage2', code: 'GĐ2', labelVi: 'Thiết kế 2D/3D & Điện', labelKr: '설계' },
  { key: 'stage3', code: 'GĐ3', labelVi: 'Gia công & Vật tư', labelKr: '가공·자재' },
  { key: 'stage4', code: 'GĐ4', labelVi: 'Lắp ráp & PLC/HMI', labelKr: '조립·PLC' },
  { key: 'stage5', code: 'GĐ5', labelVi: 'Chạy thử FAT', labelKr: '시운전' },
  { key: 'stage6', code: 'GĐ6', labelVi: 'Lắp đặt & Bàn giao', labelKr: '설치·인계' },
] as const;

export type StageKey = (typeof SIX_STAGE_DEFS)[number]['key'];

export interface OrgMemberOverride {
  rankKr?: KoreanRank;
  roleVi?: string;
  tier?: OrgTier;
  phone?: string;
  email?: string;
  joinDate?: string;
  photoUrl?: string;
}

export interface MachineReportOverride {
  line?: string;
  targetDate?: string;
  projectKind?: ProjectKind;
  note?: string;
  stages?: Partial<Record<StageKey, StageState>>;
}

export interface MonthlyReportTextsOverride {
  strengthsText?: string;
  improvementsText?: string;
  carryOverNote?: string;
  issuesAndMaterialsText?: string;
  nextMonthPlanText?: string;
}

export interface MonthlyReportConfig {
  departmentName: string;
  reporterName: string;
  excludeJig?: boolean;
  orgMembers: Record<string, OrgMemberOverride>;
  machineOverrides: Record<string, MachineReportOverride>;
  monthlyTexts: Record<string, MonthlyReportTextsOverride>; // keyed by YYYY-MM
}

export interface MonthlyReportMetadata {
  monthIso: string; // YYYY-MM
  year: number;
  month: number;
  monthLabelVi: string; // MM/YYYY
  monthLabelKr: string; // YYYY년 MM월
  departmentName: string;
  reporterName: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  preparedDate: string; // YYYY-MM-DD
  excludeJig?: boolean;
}

export interface OrgMemberNode {
  memberId: string;
  name: string;
  roleVi: string;
  rankKr: KoreanRank;
  tier: OrgTier;
  phone: string;
  email: string;
  joinDate: string;
  photoUrl?: string;
  avatarColor: string;
  isAdmin: boolean;
}

export interface MonthlyKpiStats {
  // Block A - Workplan performance
  totalTasks: number;
  completedTasks: number;
  completionRatePct: number;
  onTimeCompletedTasks: number;
  onTimeRatePct: number;
  carryOverTotal: number;
  carryOverInProgress: number;
  carryOverNotStarted: number;
  overdueTasks: number;

  // Block B - Projects & Operations
  totalProjects: number;
  newProjectsCount: number;
  improvementProjectsCount: number;
  deliveredProjects: number;
  avgSixStageProgressPct: number;
  totalIncidentsInMonth: number;
  criticalIncidentsInMonth: number;
  resolvedIncidentsInMonth: number;
  openIncidentsCount: number;
  criticalOpenIncidentsCount: number;
  overtimeHours: number;
  overtimeWeightedHours: number;
  excludedJigCount: number;
}

export interface WorkCategoryStat {
  key: string;
  labelVi: string;
  labelKr: string;
  colorHex: string;
  count: number;
  completedCount: number;
  onTimeCount: number;
  onTimeRatePct: number;
}

export interface WeeklyTrendPoint {
  weekNumber: number;
  labelVi: string;
  labelKr: string;
  dayRangeLabel: string;
  taskCount: number;
  completedCount: number;
  onTimeCount: number;
  onTimeRatePct: number;
  overtimeHours: number;
}

export interface CarryOverTaskRow {
  id: string;
  title: string;
  detail: string;
  machineLabel: string;
  assigneeNames: string;
  targetDate: string;
  progress: number;
  statusKind: 'not_started' | 'in_progress' | 'paused';
  statusLabelVi: string;
  statusLabelKr: string;
  isOverdue: boolean;
  notes: string;
}

export interface MachineSixStageRow {
  machine: MachineProject;
  line: string;
  targetDate: string;
  projectKind: ProjectKind;
  stages: Record<StageKey, StageState>;
  overallProgressPct: number;
  linkedTasksCount: number;
  completedTasksCount: number;
  pendingMaterialsCount: number;
  totalMaterialsCount: number;
  openIncidentsCount: number;
  resolvedIncidentsCount: number;
  summaryNote: string;
}

export interface PendingMaterialReportItem {
  id: string;
  name: string;
  nameCn?: string;
  specCode: string;
  quantity: number;
  unit: string;
  projectName: string;
  status: MaterialItem['status'];
}

export interface IncidentReportItem {
  id: string;
  machineName: string;
  description: string;
  solution: string;
  occurredAt: string;
  severity: IncidentSeverity;
  status: IncidentEntry['status'];
  assigneeName: string;
}

export interface MonthlyReportData {
  metadata: MonthlyReportMetadata;
  orgNodes: OrgMemberNode[];
  kpi: MonthlyKpiStats;
  categories: WorkCategoryStat[];
  weeklyTrend: WeeklyTrendPoint[];
  peakWeek: WeeklyTrendPoint | null;
  carryOverTasks: CarryOverTaskRow[];
  machineRows: MachineSixStageRow[];
  pendingMaterials: PendingMaterialReportItem[];
  monthIncidents: IncidentReportItem[];
  texts: {
    strengthsText: string;
    improvementsText: string;
    carryOverNote: string;
    issuesAndMaterialsText: string;
    nextMonthPlanText: string;
  };
  defaultTexts: {
    strengthsText: string;
    improvementsText: string;
    carryOverNote: string;
    issuesAndMaterialsText: string;
    nextMonthPlanText: string;
  };
}

export const DEFAULT_MONTHLY_REPORT_CONFIG: MonthlyReportConfig = {
  departmentName: 'Bộ phận AUTO 1 · AUTO 1팀',
  reporterName: 'Bùi Văn Thoại',
  excludeJig: false,
  orgMembers: {},
  machineOverrides: {},
  monthlyTexts: {},
};

export function loadMonthlyReportConfig(storage?: {
  getItem(k: string): string | null;
}): MonthlyReportConfig {
  const s =
    storage || (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return { ...DEFAULT_MONTHLY_REPORT_CONFIG };
  try {
    const raw = s.getItem(MONTHLY_REPORT_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_MONTHLY_REPORT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<MonthlyReportConfig>;
    return {
      departmentName:
        typeof parsed.departmentName === 'string' && parsed.departmentName.trim()
          ? parsed.departmentName
          : DEFAULT_MONTHLY_REPORT_CONFIG.departmentName,
      reporterName:
        typeof parsed.reporterName === 'string'
          ? parsed.reporterName
          : DEFAULT_MONTHLY_REPORT_CONFIG.reporterName,
      excludeJig: false,
      orgMembers:
        parsed.orgMembers && typeof parsed.orgMembers === 'object'
          ? parsed.orgMembers
          : {},
      machineOverrides:
        parsed.machineOverrides && typeof parsed.machineOverrides === 'object'
          ? parsed.machineOverrides
          : {},
      monthlyTexts:
        parsed.monthlyTexts && typeof parsed.monthlyTexts === 'object'
          ? parsed.monthlyTexts
          : {},
    };
  } catch {
    return { ...DEFAULT_MONTHLY_REPORT_CONFIG };
  }
}

export function saveMonthlyReportConfig(
  config: MonthlyReportConfig,
  storage?: { setItem(k: string, v: string): void }
): void {
  const s =
    storage || (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!s) return;
  try {
    s.setItem(MONTHLY_REPORT_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getMonthBoundaries(monthIso: string): {
  monthIso: string;
  year: number;
  month: number;
  startIso: string;
  endIso: string;
  daysInMonth: number;
  monthLabelVi: string;
  monthLabelKr: string;
} {
  const match = /^(\d{4})-(\d{2})$/.exec(monthIso.trim());
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const month = match
    ? Math.max(1, Math.min(12, Number(match[2])))
    : now.getMonth() + 1;
  const normalizedMonth = `${year}-${String(month).padStart(2, '0')}`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const startIso = `${normalizedMonth}-01`;
  const endIso = `${normalizedMonth}-${String(daysInMonth).padStart(2, '0')}`;
  return {
    monthIso: normalizedMonth,
    year,
    month,
    startIso,
    endIso,
    daysInMonth,
    monthLabelVi: `${String(month).padStart(2, '0')}/${year}`,
    monthLabelKr: `${year}년 ${String(month).padStart(2, '0')}월`,
  };
}

export function getDefaultReportMonthIso(todayIso = getTodayIsoDate()): string {
  return /^\d{4}-\d{2}/.test(todayIso) ? todayIso.slice(0, 7) : '2026-12';
}

export function isJigText(_text?: string): boolean {
  return false;
}

export function isMachineExcludedForAuto1(
  _machine?: MachineProject,
  _excludeJig?: boolean
): boolean {
  return false;
}

export function isTaskExcludedForAuto1(
  _task?: WorkTask,
  _machineMap?: Map<string, MachineProject>,
  _excludeJig?: boolean
): boolean {
  return false;
}

function normalizeVietnamese(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function inferDefaultMemberTierAndRank(member: TeamMember, index: number): {
  tier: OrgTier;
  rankKr: KoreanRank;
} {
  const roleNorm = normalizeVietnamese(member.role || '');
  if (
    member.isAdmin ||
    roleNorm.includes('truong nhom') ||
    roleNorm.includes('quan ly') ||
    roleNorm.includes('manager')
  ) {
    return { tier: 'lead', rankKr: '과장' };
  }
  if (
    roleNorm.includes('pho nhom') ||
    roleNorm.includes('lead') ||
    roleNorm.includes('tich hop') ||
    index <= 2
  ) {
    return {
      tier: 'senior',
      rankKr: index === 1 ? '대리' : '계장',
    };
  }
  return { tier: 'staff', rankKr: '사원' };
}

export function buildOrgChartMembers(
  members: TeamMember[],
  overrides: Record<string, OrgMemberOverride> = {}
): OrgMemberNode[] {
  return members.map((member, index) => {
    const inferred = inferDefaultMemberTierAndRank(member, index);
    const ov = overrides[member.id] ?? {};
    const overridePhotoUrl = sanitizeAvatarHttpUrl(ov.photoUrl);
    const resolvedPhotoUrl = overridePhotoUrl || resolveMemberAvatarUrl(member);
    return {
      memberId: member.id,
      name: member.name,
      roleVi: ov.roleVi?.trim() || member.role || 'Kỹ sư Tự động hóa',
      rankKr: ov.rankKr || inferred.rankKr,
      tier: ov.tier || inferred.tier,
      phone: ov.phone?.trim() || '',
      email: ov.email?.trim() || member.email || '',
      joinDate: ov.joinDate?.trim() || '',
      photoUrl: resolvedPhotoUrl,
      avatarColor: member.avatarColor || '#2563EB',
      isAdmin: member.isAdmin,
    };
  });
}

const CATEGORY_DEFS = [
  {
    key: 'design',
    labelVi: 'Thiết kế & Cải tiến',
    labelKr: '설계 · 개선',
    colorHex: '2563EB',
    keywords: [
      'thiet ke',
      'ban ve',
      'cad',
      'solidworks',
      'cai tien',
      'nang cap',
      'concept',
      'layout',
      'so do',
      '3d',
      '2d',
    ],
  },
  {
    key: 'plc_hmi_vision',
    labelVi: 'Lập trình PLC / HMI / Vision',
    labelKr: 'PLC · HMI · 비전 제어',
    colorHex: '0D9488',
    keywords: [
      'plc',
      'hmi',
      'wincc',
      'tia',
      's7-',
      'servo',
      'camera',
      'vision',
      'thi giac',
      'lap trinh',
      'code',
      'gateway',
      'opc',
      'iiot',
      'encoder',
      'trigger',
      'profinet',
    ],
  },
  {
    key: 'assembly_wiring',
    labelVi: 'Lắp ráp & Đấu tủ điện',
    labelKr: '조립 · 전장 배선',
    colorHex: '1E3A8A',
    keywords: [
      'lap rap',
      'dau noi',
      'tu dien',
      'mcc',
      'di day',
      'khi nen',
      'co khi',
      'cum',
      'bang tai',
      'xi-lanh',
      'xy lanh',
      'bien tan',
      'i/o',
      'han tu dong',
      'nho keo',
    ],
  },
  {
    key: 'procurement_bom',
    labelVi: 'Vật tư & BOM mua hàng',
    labelKr: '자재 발주 · BOM',
    colorHex: '7C3AED',
    keywords: [
      'vat tu',
      'linh kien',
      'bom',
      'dat mua',
      'nha cung cap',
      'bao gia',
      'nhap kho',
      'ton kho',
    ],
  },
  {
    key: 'testing_handover',
    labelVi: 'Chạy thử, Bàn giao & Sự cố',
    labelKr: '시운전 · 인계 · 트러블',
    colorHex: 'EA580C',
    keywords: [
      'chay thu',
      'fat',
      'sat',
      'ban giao',
      'nghiem thu',
      'su co',
      'khac phuc',
      'eol',
      'kiem thu',
      'test',
      'hieu chuan',
      'bao tri',
      'e-stop',
    ],
  },
  {
    key: 'other',
    labelVi: 'Hỗ trợ SX & Công việc khác',
    labelKr: '생산 지원 · 기타',
    colorHex: '64748B',
    keywords: [],
  },
] as const;

export function classifyTaskCategory(task: WorkTask): (typeof CATEGORY_DEFS)[number] {
  const hay = normalizeVietnamese(
    `${task.mainContent} ${task.detailContent} ${task.notes}`
  );
  for (const cat of CATEGORY_DEFS) {
    if (cat.key === 'other') continue;
    if (cat.keywords.some((kw) => hay.includes(kw))) {
      return cat;
    }
  }
  return CATEGORY_DEFS[CATEGORY_DEFS.length - 1];
}

export function isTaskMarkedDelayed(task: WorkTask): boolean {
  const norm = normalizeVietnamese(task.notes || '');
  return (
    norm.includes('tre han') ||
    norm.includes('qua han') ||
    norm.includes('cham tien do') ||
    norm.includes('delay')
  );
}

export function isTaskCompletedOnTime(task: WorkTask): boolean {
  return task.status === 'Hoàn thành' && !isTaskMarkedDelayed(task);
}

function filterMonthTasks(
  tasks: WorkTask[],
  startIso: string,
  endIso: string
): { included: WorkTask[]; excludedJigCount: number } {
  const included: WorkTask[] = [];

  for (const task of tasks) {
    const createdIn = task.createdAt >= startIso && task.createdAt <= endIso;
    const targetIn = task.targetDate >= startIso && task.targetDate <= endIso;
    const spansMonth =
      Boolean(task.createdAt && task.targetDate) &&
      task.createdAt <= endIso &&
      task.targetDate >= startIso;

    if (createdIn || targetIn || spansMonth) {
      included.push(task);
    }
  }
  return { included, excludedJigCount: 0 };
}

function getStageStatusProgress(state: StageState): number {
  if (state.kind === 'done') return 100;
  if (state.kind === 'todo') return 0;
  return clampProgress(state.progress);
}

export function inferMachineSixStages(
  machine: MachineProject,
  machineTasks: WorkTask[],
  machineMaterials: MaterialItem[],
  override?: MachineReportOverride
): Record<StageKey, StageState> {
  const avgTaskProg =
    machineTasks.length > 0
      ? Math.round(
          machineTasks.reduce((s, t) => s + clampProgress(t.progress), 0) /
            machineTasks.length
        )
      : 0;

  const matTotal = machineMaterials.length;
  const matInStock = machineMaterials.filter(
    (m) => m.status === 'Đã về kho'
  ).length;
  const matOrderedOrIn = machineMaterials.filter(
    (m) => m.status === 'Đã đặt' || m.status === 'Đã về kho'
  ).length;
  const matReadyPct =
    matTotal > 0 ? Math.round((matInStock / matTotal) * 100) : 0;

  const makeDefault = (): Record<StageKey, StageState> => {
    if (machine.status === 'Đã bàn giao') {
      return {
        stage1: { kind: 'done', progress: 100 },
        stage2: { kind: 'done', progress: 100 },
        stage3: { kind: 'done', progress: 100 },
        stage4: { kind: 'done', progress: 100 },
        stage5: { kind: 'done', progress: 100 },
        stage6: { kind: 'done', progress: 100 },
      };
    }

    if (machine.status === 'Chạy thử FAT/SAT') {
      const testProgress = avgTaskProg > 0 ? Math.max(50, avgTaskProg) : 70;
      return {
        stage1: { kind: 'done', progress: 100 },
        stage2: { kind: 'done', progress: 100 },
        stage3:
          matTotal === 0 || matInStock === matTotal
            ? { kind: 'done', progress: 100 }
            : { kind: 'in_progress', progress: Math.max(60, matReadyPct) },
        stage4: { kind: 'done', progress: 100 },
        stage5:
          testProgress >= 100
            ? { kind: 'done', progress: 100 }
            : { kind: 'in_progress', progress: testProgress },
        stage6: { kind: 'todo', progress: 0 },
      };
    }

    // For 'Đang triển khai' or 'Tạm dừng', infer from tasks + materials keywords
    const stageBuckets: Record<StageKey, WorkTask[]> = {
      stage1: [],
      stage2: [],
      stage3: [],
      stage4: [],
      stage5: [],
      stage6: [],
    };

    for (const t of machineTasks) {
      const norm = normalizeVietnamese(
        `${t.mainContent} ${t.detailContent} ${t.notes}`
      );
      if (norm.includes('concept') || norm.includes('khao sat')) {
        stageBuckets.stage1.push(t);
      } else if (
        norm.includes('thiet ke') ||
        norm.includes('ban ve') ||
        norm.includes('layout') ||
        norm.includes('cad')
      ) {
        stageBuckets.stage2.push(t);
      } else if (
        norm.includes('vat tu') ||
        norm.includes('gia cong') ||
        norm.includes('bom') ||
        norm.includes('dat mua')
      ) {
        stageBuckets.stage3.push(t);
      } else if (
        norm.includes('lap rap') ||
        norm.includes('plc') ||
        norm.includes('hmi') ||
        norm.includes('dau noi') ||
        norm.includes('tu dien') ||
        norm.includes('camera') ||
        norm.includes('vision') ||
        norm.includes('lap trinh')
      ) {
        stageBuckets.stage4.push(t);
      } else if (
        norm.includes('chay thu') ||
        norm.includes('fat') ||
        norm.includes('hieu chuan') ||
        norm.includes('kiem thu')
      ) {
        stageBuckets.stage5.push(t);
      } else if (
        norm.includes('ban giao') ||
        norm.includes('sat') ||
        norm.includes('nghiem thu')
      ) {
        stageBuckets.stage6.push(t);
      }
    }

    const fromTasksOrFallback = (
      key: StageKey,
      fallbackState: StageState
    ): StageState => {
      const list = stageBuckets[key];
      if (list.length > 0) {
        const avg = Math.round(
          list.reduce((s, t) => s + clampProgress(t.progress), 0) / list.length
        );
        if (list.every((t) => t.status === 'Hoàn thành') || avg >= 100) {
          return { kind: 'done', progress: 100 };
        }
        if (avg > 0 || list.some((t) => t.status === 'Đang thực hiện')) {
          return { kind: 'in_progress', progress: Math.max(10, avg) };
        }
        return { kind: 'todo', progress: 0 };
      }
      return fallbackState;
    };

    const s1 = fromTasksOrFallback('stage1', { kind: 'done', progress: 100 });
    const s2 = fromTasksOrFallback(
      'stage2',
      avgTaskProg >= 35
        ? { kind: 'done', progress: 100 }
        : { kind: 'in_progress', progress: Math.max(40, avgTaskProg) }
    );
    const s3Fallback: StageState =
      matTotal > 0
        ? matInStock === matTotal
          ? { kind: 'done', progress: 100 }
          : matOrderedOrIn > 0
          ? { kind: 'in_progress', progress: Math.max(25, matReadyPct) }
          : { kind: 'in_progress', progress: 15 }
        : avgTaskProg >= 55
        ? { kind: 'done', progress: 100 }
        : avgTaskProg > 15
        ? { kind: 'in_progress', progress: Math.min(80, avgTaskProg + 15) }
        : { kind: 'todo', progress: 0 };
    const s3 = fromTasksOrFallback('stage3', s3Fallback);

    const s4Fallback: StageState =
      avgTaskProg >= 85
        ? { kind: 'done', progress: 100 }
        : avgTaskProg > 0
        ? { kind: 'in_progress', progress: avgTaskProg }
        : { kind: 'todo', progress: 0 };
    const s4 = fromTasksOrFallback('stage4', s4Fallback);
    const s5 = fromTasksOrFallback('stage5', { kind: 'todo', progress: 0 });
    const s6 = fromTasksOrFallback('stage6', { kind: 'todo', progress: 0 });

    return {
      stage1: s1,
      stage2: s2,
      stage3: s3,
      stage4: s4,
      stage5: s5,
      stage6: s6,
    };
  };

  const base = makeDefault();
  const merged = { ...base };

  if (machine.stageProgress) {
    for (const def of SIX_STAGE_DEFS) {
      const savedPct = machine.stageProgress[def.key];
      if (typeof savedPct === 'number' && Number.isFinite(savedPct)) {
        const pct = clampProgress(savedPct);
        merged[def.key] =
          pct >= 100
            ? { kind: 'done', progress: 100 }
            : pct <= 0
            ? { kind: 'todo', progress: 0 }
            : { kind: 'in_progress', progress: pct };
      }
    }
  }

  if (!override?.stages) return merged;

  for (const def of SIX_STAGE_DEFS) {
    const custom = override.stages[def.key];
    if (custom) {
      merged[def.key] =
        custom.kind === 'done'
          ? { kind: 'done', progress: 100 }
          : custom.kind === 'todo'
          ? { kind: 'todo', progress: 0 }
          : { kind: 'in_progress', progress: clampProgress(custom.progress) };
    }
  }
  return merged;
}

export function inferMachineKind(machine: MachineProject): ProjectKind {
  const norm = normalizeVietnamese(
    `${machine.code} ${machine.name} ${machine.description}`
  );
  if (
    norm.includes('cai tien') ||
    norm.includes('nang cap') ||
    norm.includes('upgrade') ||
    norm.includes('improve') ||
    norm.includes('modify')
  ) {
    return 'improvement';
  }
  return 'new';
}

export function buildMonthlyReportData(params: {
  tasks: WorkTask[];
  members: TeamMember[];
  machines: MachineProject[];
  overtimeEntries: OvertimeEntry[];
  materials: MaterialItem[];
  incidents: IncidentEntry[];
  monthIso: string;
  periodStart?: string;
  periodEnd?: string;
  preparedDate?: string;
  config: MonthlyReportConfig;
  todayIso?: string;
}): MonthlyReportData {
  const todayIso = params.todayIso || getTodayIsoDate();
  const bounds = getMonthBoundaries(params.monthIso);
  const periodStart =
    params.periodStart && /^\d{4}-\d{2}-\d{2}$/.test(params.periodStart)
      ? params.periodStart
      : bounds.startIso;
  const periodEnd =
    params.periodEnd && /^\d{4}-\d{2}-\d{2}$/.test(params.periodEnd)
      ? params.periodEnd
      : bounds.endIso;
  const preparedDate =
    params.preparedDate && /^\d{4}-\d{2}-\d{2}$/.test(params.preparedDate)
      ? params.preparedDate
      : todayIso;

  const excludeJig = params.config.excludeJig;
  const machineMap = new Map(params.machines.map((m) => [m.id, m]));

  const metadata: MonthlyReportMetadata = {
    monthIso: bounds.monthIso,
    year: bounds.year,
    month: bounds.month,
    monthLabelVi: bounds.monthLabelVi,
    monthLabelKr: bounds.monthLabelKr,
    departmentName:
      params.config.departmentName.trim() ||
      DEFAULT_MONTHLY_REPORT_CONFIG.departmentName,
    reporterName:
      params.config.reporterName.trim() ||
      params.members.find((m) => m.isAdmin)?.name ||
      params.members[0]?.name ||
      'Bùi Văn Thoại',
    periodStart,
    periodEnd,
    preparedDate,
    excludeJig,
  };

  // Slide 1: Org Chart
  const orgNodes = buildOrgChartMembers(
    params.members,
    params.config.orgMembers
  );

  // Include all machine projects
  const auto1Machines = params.machines;
  const { purchaseMaterials } = splitMaterialsAndSpareParts(params.materials);

  // Filter month tasks
  const { included: monthTasks } = filterMonthTasks(
    params.tasks,
    periodStart,
    periodEnd
  );

  // Block A KPI
  const totalTasks = monthTasks.length;
  const completedTasksList = monthTasks.filter((t) => t.status === 'Hoàn thành');
  const completedTasks = completedTasksList.length;
  const completionRatePct =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const onTimeCompletedTasks = monthTasks.filter(isTaskCompletedOnTime).length;
  const onTimeRatePct =
    totalTasks > 0 ? Math.round((onTimeCompletedTasks / totalTasks) * 100) : 0;

  const unfinishedTasks = monthTasks.filter((t) => t.status !== 'Hoàn thành');
  const carryOverInProgress = unfinishedTasks.filter(
    (t) => t.status === 'Đang thực hiện' && clampProgress(t.progress) > 0
  ).length;
  const carryOverNotStarted = unfinishedTasks.length - carryOverInProgress;

  const refCompareDate = todayIso < periodEnd ? todayIso : periodEnd;
  const overdueTasks = unfinishedTasks.filter(
    (t) => Boolean(t.targetDate) && t.targetDate < refCompareDate
  ).length;

  // Slide 6 & 7: Machine 6-Stage Rows
  const machineRows: MachineSixStageRow[] = auto1Machines.map((machine) => {
    const ov = params.config.machineOverrides[machine.id];
    const mTasks = params.tasks.filter((t) =>
      isRecordLinkedToMachine(machine, t.machineId, t.mainContent)
    );
    const mMaterials = purchaseMaterials.filter((m) =>
      isRecordLinkedToMachine(machine, m.machineId, m.projectName)
    );
    const mIncidents = params.incidents.filter((inc) =>
      isRecordLinkedToMachine(machine, inc.machineId, inc.machineName)
    );

    const stages = inferMachineSixStages(machine, mTasks, mMaterials, ov);
    const totalStagePct = SIX_STAGE_DEFS.reduce(
      (sum, d) => sum + getStageStatusProgress(stages[d.key]),
      0
    );
    const overallProgressPct = Math.round(totalStagePct / SIX_STAGE_DEFS.length);

    const latestTaskTarget =
      mTasks
        .map((t) => t.targetDate)
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort()
        .pop() || '';

    const pendingMaterialsCount = mMaterials.filter(
      (m) => m.status !== 'Đã về kho'
    ).length;
    const openIncidentsCount = mIncidents.filter(
      (i) => i.status !== 'Đã khắc phục'
    ).length;

    return {
      machine,
      line: ov?.line?.trim() || 'AUTO 1',
      targetDate: ov?.targetDate?.trim() || latestTaskTarget || periodEnd,
      projectKind: ov?.projectKind || inferMachineKind(machine),
      stages,
      overallProgressPct,
      linkedTasksCount: mTasks.length,
      completedTasksCount: mTasks.filter((t) => t.status === 'Hoàn thành').length,
      pendingMaterialsCount,
      totalMaterialsCount: mMaterials.length,
      openIncidentsCount,
      resolvedIncidentsCount: mIncidents.length - openIncidentsCount,
      summaryNote:
        ov?.note?.trim() ||
        machine.description?.trim() ||
        `${mTasks.length} đầu việc · ${mMaterials.length} vật tư BOM`,
    };
  });

  // Block B KPI
  const newProjectsCount = machineRows.filter(
    (m) => m.projectKind === 'new'
  ).length;
  const improvementProjectsCount = machineRows.length - newProjectsCount;
  const deliveredProjects = machineRows.filter(
    (m) => m.machine.status === 'Đã bàn giao'
  ).length;
  const avgSixStageProgressPct =
    machineRows.length > 0
      ? Math.round(
          machineRows.reduce((s, r) => s + r.overallProgressPct, 0) /
            machineRows.length
        )
      : 0;

  const monthOvertime = params.overtimeEntries.filter(
    (e) => e.date >= periodStart && e.date <= periodEnd
  );
  const overtimeHours = roundHours(
    monthOvertime.reduce((s, e) => s + e.hours, 0)
  );
  const overtimeWeightedHours = roundHours(
    monthOvertime.reduce(
      (s, e) => s + calculateWeightedHours(e.hours, e.dayType),
      0
    )
  );

  const memberNameMap = new Map(params.members.map((m) => [m.id, m.name]));
  const filteredIncidents = params.incidents.filter((inc) => {
    const inPeriod = inc.occurredAt >= periodStart && inc.occurredAt <= periodEnd;
    return inPeriod || inc.status !== 'Đã khắc phục';
  });

  const incidentsStrictlyInMonth = params.incidents.filter((inc) => {
    return inc.occurredAt >= periodStart && inc.occurredAt <= periodEnd;
  });

  const criticalIncidentsInMonth = incidentsStrictlyInMonth.filter(
    (i) => getIncidentSeverity(i) === 'critical'
  ).length;
  const resolvedIncidentsInMonth = incidentsStrictlyInMonth.filter(
    (i) => i.status === 'Đã khắc phục'
  ).length;
  const openIncidentsCount = filteredIncidents.filter(
    (i) => i.status !== 'Đã khắc phục'
  ).length;
  const criticalOpenIncidentsCount = filteredIncidents.filter(
    (i) => i.status !== 'Đã khắc phục' && getIncidentSeverity(i) === 'critical'
  ).length;

  const kpi: MonthlyKpiStats = {
    totalTasks,
    completedTasks,
    completionRatePct,
    onTimeCompletedTasks,
    onTimeRatePct,
    carryOverTotal: unfinishedTasks.length,
    carryOverInProgress,
    carryOverNotStarted,
    overdueTasks,
    totalProjects: machineRows.length,
    newProjectsCount,
    improvementProjectsCount,
    deliveredProjects,
    avgSixStageProgressPct,
    totalIncidentsInMonth: incidentsStrictlyInMonth.length,
    criticalIncidentsInMonth,
    resolvedIncidentsInMonth,
    openIncidentsCount,
    criticalOpenIncidentsCount,
    overtimeHours,
    overtimeWeightedHours,
    excludedJigCount: 0,
  };

  // Slide 3: Category breakdown
  const catBuckets = new Map<
    string,
    {
      def: (typeof CATEGORY_DEFS)[number];
      count: number;
      completedCount: number;
      onTimeCount: number;
    }
  >();
  for (const def of CATEGORY_DEFS) {
    catBuckets.set(def.key, {
      def,
      count: 0,
      completedCount: 0,
      onTimeCount: 0,
    });
  }
  for (const task of monthTasks) {
    const def = classifyTaskCategory(task);
    const bucket = catBuckets.get(def.key)!;
    bucket.count += 1;
    if (task.status === 'Hoàn thành') bucket.completedCount += 1;
    if (isTaskCompletedOnTime(task)) bucket.onTimeCount += 1;
  }

  const categories: WorkCategoryStat[] = Array.from(catBuckets.values())
    .filter((b) => b.count > 0)
    .map((b) => ({
      key: b.def.key,
      labelVi: b.def.labelVi,
      labelKr: b.def.labelKr,
      colorHex: b.def.colorHex,
      count: b.count,
      completedCount: b.completedCount,
      onTimeCount: b.onTimeCount,
      onTimeRatePct:
        b.count > 0 ? Math.round((b.onTimeCount / b.count) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // Slide 4: Weekly Trend (Tuần 1 .. Tuần 5)
  const weekRanges = [
    { w: 1, startDay: 1, endDay: 7 },
    { w: 2, startDay: 8, endDay: 14 },
    { w: 3, startDay: 15, endDay: 21 },
    { w: 4, startDay: 22, endDay: 28 },
    { w: 5, startDay: 29, endDay: bounds.daysInMonth },
  ];

  const resolveTaskWeek = (task: WorkTask): number => {
    const candidate =
      task.targetDate >= periodStart && task.targetDate <= periodEnd
        ? task.targetDate
        : task.createdAt >= periodStart && task.createdAt <= periodEnd
        ? task.createdAt
        : periodEnd;
    const day = Number(candidate.slice(8, 10)) || 1;
    if (day <= 7) return 1;
    if (day <= 14) return 2;
    if (day <= 21) return 3;
    if (day <= 28) return 4;
    return 5;
  };

  const weeklyTrend: WeeklyTrendPoint[] = weekRanges.map((wr) => {
    const startDay = Math.min(wr.startDay, bounds.daysInMonth);
    const endDay = Math.min(wr.endDay, bounds.daysInMonth);
    const wStartIso = `${bounds.monthIso}-${String(startDay).padStart(2, '0')}`;
    const wEndIso = `${bounds.monthIso}-${String(endDay).padStart(2, '0')}`;

    const wTasks = monthTasks.filter((t) => resolveTaskWeek(t) === wr.w);
    const wCompleted = wTasks.filter((t) => t.status === 'Hoàn thành').length;
    const wOnTime = wTasks.filter(isTaskCompletedOnTime).length;
    const wOt = roundHours(
      monthOvertime
        .filter((e) => e.date >= wStartIso && e.date <= wEndIso)
        .reduce((s, e) => s + e.hours, 0)
    );

    return {
      weekNumber: wr.w,
      labelVi: `Tuần ${wr.w}`,
      labelKr: `${wr.w}주차`,
      dayRangeLabel:
        wr.w === 5 && bounds.daysInMonth < 29
          ? '—'
          : `${String(startDay).padStart(2, '0')}–${String(endDay).padStart(2, '0')}/${String(
              bounds.month
            ).padStart(2, '0')}`,
      taskCount: wTasks.length,
      completedCount: wCompleted,
      onTimeCount: wOnTime,
      onTimeRatePct:
        wTasks.length > 0 ? Math.round((wOnTime / wTasks.length) * 100) : 0,
      overtimeHours: wOt,
    };
  });

  const peakWeek =
    weeklyTrend.reduce<WeeklyTrendPoint | null>(
      (best, cur) =>
        cur.taskCount > (best?.taskCount ?? 0) ? cur : best,
      null
    ) || null;

  // Slide 5: Carry-over tasks sorted ascending by targetDate
  const carryOverTasks: CarryOverTaskRow[] = [...unfinishedTasks]
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
    .map((task) => {
      const prog = clampProgress(task.progress);
      const statusKind: CarryOverTaskRow['statusKind'] =
        task.status === 'Tạm dừng'
          ? 'paused'
          : prog > 0
          ? 'in_progress'
          : 'not_started';
      const statusLabelVi =
        statusKind === 'paused'
          ? `Tạm dừng (${prog}%)`
          : statusKind === 'in_progress'
          ? `Đang làm (${prog}%)`
          : 'Chưa làm (0%)';
      const statusLabelKr =
        statusKind === 'paused'
          ? '보류'
          : statusKind === 'in_progress'
          ? `진행 ${prog}%`
          : '미착수';
      const linkedMachine = task.machineId
        ? machineMap.get(task.machineId)
        : undefined;
      const assignees = getTaskAssignees(task, params.members)
        .map((a) => a.name)
        .join(', ');

      return {
        id: task.id,
        title: task.detailContent
          ? `${task.mainContent} — ${task.detailContent}`
          : task.mainContent,
        detail: task.detailContent,
        machineLabel: linkedMachine
          ? `${linkedMachine.code} · ${linkedMachine.name}`
          : task.mainContent,
        assigneeNames: assignees || 'Chưa phân công',
        targetDate: task.targetDate,
        progress: prog,
        statusKind,
        statusLabelVi,
        statusLabelKr,
        isOverdue: Boolean(task.targetDate && task.targetDate < refCompareDate),
        notes: task.notes || '',
      };
    });

  // Slide 8: Pending Materials & Incidents
  const pendingMaterials: PendingMaterialReportItem[] = purchaseMaterials
    .filter((m) => m.status !== 'Đã về kho')
    .map((m) => ({
      id: m.id,
      name: m.name,
      nameCn: m.nameCn,
      specCode: m.specCode,
      quantity: m.quantity,
      unit: m.unit,
      projectName: m.projectName || 'Chung AUTO 1',
      status: m.status,
    }));

  const monthIncidents: IncidentReportItem[] = filteredIncidents.map((inc) => ({
    id: inc.id,
    machineName: inc.machineName,
    description: inc.description,
    solution: inc.resolution,
    occurredAt: inc.occurredAt,
    severity: getIncidentSeverity(inc),
    status: inc.status,
    assigneeName: memberNameMap.get(inc.assigneeId) || 'Kỹ sư AUTO 1',
  }));

  // Auto-generated bilingual narrative defaults
  const topCat = categories[0];
  const weakCat = [...categories].sort(
    (a, b) => a.onTimeRatePct - b.onTimeRatePct
  )[0];

  const defaultStrengthsText = [
    totalTasks > 0
      ? `• Hoàn thành ${completedTasks}/${totalTasks} đầu việc (${completionRatePct}%), trong đó ${onTimeCompletedTasks} việc đạt đúng hạn (${onTimeRatePct}%).`
      : '• Chưa phát sinh đầu việc mới trong kỳ báo cáo.',
    topCat
      ? `• Nhóm ${topCat.labelVi} (${topCat.labelKr}) dẫn đầu khối lượng với ${topCat.count} việc (${topCat.onTimeRatePct}% đúng hạn).`
      : '• Đội ngũ duy trì phối hợp thiết kế, lắp ráp và chạy thử ổn định.',
    overtimeHours > 0
      ? `• Đáp ứng tiến độ tăng ca linh hoạt với ${overtimeHours}h thực tế (${resolvedIncidentsInMonth} sự cố đã xử lý dứt điểm).`
      : `• Các dự án máy AUTO 1 đạt tiến độ bình quân ${avgSixStageProgressPct}%.`,
    `[KR] 전체 ${totalTasks}건 중 ${completedTasks}건 완료(${completionRatePct}%), 설비 평균 진척률 ${avgSixStageProgressPct}% 달성.`,
  ].join('\n');

  const defaultImprovementsText = [
    carryOverTasks.length > 0
      ? `• Còn ${carryOverTasks.length} đầu việc chuyển tiếp sang tháng sau (${carryOverInProgress} đang làm, ${carryOverNotStarted} chưa làm/tạm dừng).`
      : '• Không còn đầu việc tồn đọng trễ hạn trong tháng.',
    weakCat && weakCat.onTimeRatePct < 80
      ? `• Nhóm ${weakCat.labelVi} (${weakCat.labelKr}) cần ưu tiên rút ngắn thời gian xử lý (đúng hạn ${weakCat.onTimeRatePct}%).`
      : '• Tiếp tục chuẩn hóa kiểm tra chéo bản vẽ & BOM trước khi đặt mua.',
    pendingMaterials.length > 0
      ? `• Theo dõi sát ${pendingMaterials.length} hạng mục vật tư đang đặt / chờ về kho để tránh trễ giai đoạn lắp ráp.`
      : '• Kiểm soát tốt tiến độ vật tư đầu vào cho các dự án tháng tới.',
    `[KR] 이월 업무 ${carryOverTasks.length}건 및 미입고 자재 ${pendingMaterials.length}건 집중 관리 필요.`,
  ].join('\n');

  const defaultCarryOverNote =
    carryOverTasks.length > 0
      ? `Nguyên nhân chính: Chờ vật tư nhập khẩu bổ sung, điều chỉnh thiết kế/layout theo yêu cầu sản xuất và ưu tiên dồn nguồn lực chạy thử FAT/SAT.\n[참고] 자재 입고 지연 및 현장 시운전 일정 조율로 인해 차월 이월 진행.`
      : 'Toàn bộ kế hoạch công việc trong tháng đã hoàn tất.\n[참고] 당월 계획 업무 100% 완료.';

  const topMatSummary = pendingMaterials
    .slice(0, 4)
    .map(
      (m) =>
        `  - ${m.name}${m.specCode ? ` (${m.specCode})` : ''}: ${m.quantity} ${m.unit} [${m.status}]`
    )
    .join('\n');

  const topIncSummary = monthIncidents
    .slice(0, 3)
    .map(
      (i) =>
        `  - ${i.severity === 'critical' ? '[NGHIÊM TRỌNG] ' : ''}${i.machineName} (${formatDateVi(i.occurredAt)}): ${i.description} → ${i.status}`
    )
    .join('\n');

  const defaultIssuesAndMaterialsText = [
    `1. Vật tư chờ đặt / chờ về kho (${pendingMaterials.length} mục) · 자재 대기 현황:`,
    topMatSummary || '  - Toàn bộ vật tư BOM hiện tại đã về kho đầy đủ.',
    `2. Sự cố kỹ thuật & Điểm nghẽn (Tổng tháng: ${incidentsStrictlyInMonth.length} sự cố · Lỗi nghiêm trọng: ${criticalIncidentsInMonth} · Đang mở: ${openIncidentsCount}) · 트러블 현황:`,
    topIncSummary || '  - Không ghi nhận sự cố tồn đọng nghiêm trọng.',
    overdueTasks > 0
      ? `3. Công việc quá hạn cần ưu tiên: ${overdueTasks} đầu việc chậm mốc mục tiêu.`
      : '3. Tiến độ tổng thể các máy AUTO 1 đang bám sát kế hoạch.',
  ].join('\n');

  const activeMachinesFocus = machineRows
    .filter((m) => m.machine.status !== 'Đã bàn giao')
    .slice(0, 4)
    .map(
      (m) =>
        `  - ${m.machine.code} (${m.machine.name}): mục tiêu ${formatDateVi(
          m.targetDate
        )} · hiện tại ${m.overallProgressPct}% (${m.machine.status})`
    )
    .join('\n');

  const defaultNextMonthPlanText = [
    `1. Đóng toàn bộ ${carryOverTasks.length} đầu việc chuyển tiếp từ tháng ${bounds.monthLabelVi} (${carryOverTasks.length}건 이월 업무 완료).`,
    '2. Trọng tâm bàn giao & chạy thử các máy AUTO 1 (설비 시운전 및 인계):',
    activeMachinesFocus || '  - Khởi động các dự án cải tiến và thiết kế mới theo kế hoạch xưởng.',
    '3. Đẩy nhanh tiến độ vật tư chờ về & chuẩn hóa tài liệu vận hành / bảo trì định kỳ (자재 입고 독촉 및 표준화).',
  ].join('\n');

  const savedTexts = params.config.monthlyTexts[bounds.monthIso] ?? {};

  return {
    metadata,
    orgNodes,
    kpi,
    categories,
    weeklyTrend,
    peakWeek,
    carryOverTasks,
    machineRows,
    pendingMaterials,
    monthIncidents,
    defaultTexts: {
      strengthsText: defaultStrengthsText,
      improvementsText: defaultImprovementsText,
      carryOverNote: defaultCarryOverNote,
      issuesAndMaterialsText: defaultIssuesAndMaterialsText,
      nextMonthPlanText: defaultNextMonthPlanText,
    },
    texts: {
      strengthsText: savedTexts.strengthsText ?? defaultStrengthsText,
      improvementsText: savedTexts.improvementsText ?? defaultImprovementsText,
      carryOverNote: savedTexts.carryOverNote ?? defaultCarryOverNote,
      issuesAndMaterialsText:
        savedTexts.issuesAndMaterialsText ?? defaultIssuesAndMaterialsText,
      nextMonthPlanText:
        savedTexts.nextMonthPlanText ?? defaultNextMonthPlanText,
    },
  };
}
