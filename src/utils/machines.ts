import {
  AttachmentItem,
  IncidentEntry,
  MACHINE_STATUSES,
  MachineDateSortOrder,
  MachineFilter,
  MachineLineFilter,
  MachineProject,
  MachineStageKey,
  MachineStageProgressMap,
  MachineStatus,
  MachineSummaryStats,
  MachineTimeRangePreset,
  MaterialItem,
  PRODUCTION_LINES,
  ProductionLine,
  WorkTask,
} from '../types/workplan';
import { parseCalendarDateParts } from './dateFormat';
import { escapeCsvCell } from './overtime';
import { sanitizeSafeHttpUrl } from './materialExcel';
import { isLoanProject } from './loans';
import { isSparePartProject, parseSparePartNotes } from './spareParts';
import {
  StorageLike,
  clampProgress,
  formatDateVi,
  getTodayIsoDate,
} from './workplan';

export const MACHINES_STORAGE_KEY = 'automation_team_machines_v1';

export function createMachineId(): string {
  return `mac-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeMachineName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizeMachineStatus(rawStatus: unknown): MachineStatus {
  if (MACHINE_STATUSES.includes(rawStatus as MachineStatus)) {
    return rawStatus as MachineStatus;
  }
  if (typeof rawStatus === 'string') {
    const norm = rawStatus.trim().toLowerCase();
    if (
      norm === 'tạm dừng' ||
      norm === 'tam dung' ||
      norm === 'tạm ngừng' ||
      norm === 'tam ngung' ||
      norm === 'paused' ||
      norm === 'huỷ bỏ' ||
      norm === 'hủy bỏ' ||
      norm === 'huy bo' ||
      norm === 'cancelled' ||
      norm === 'canceled'
    ) {
      return 'Huỷ bỏ';
    }
    if (norm === 'đã bàn giao' || norm === 'da ban giao' || norm === 'delivered') {
      return 'Đã bàn giao';
    }
    if (
      norm === 'chạy thử fat/sat' ||
      norm === 'chay thu fat/sat' ||
      norm === 'fat/sat' ||
      norm === 'testing'
    ) {
      return 'Chạy thử FAT/SAT';
    }
  }
  return 'Đang triển khai';
}

export function generateNextMachineCode(
  existing: Pick<MachineProject, 'code'>[]
): string {
  const used = new Set(existing.map((m) => m.code.trim().toUpperCase()));
  let idx = existing.length + 1;
  while (used.has(`MAY-${String(idx).padStart(2, '0')}`)) {
    idx += 1;
  }
  return `MAY-${String(idx).padStart(2, '0')}`;
}

export function extractMachinesFromTasks(
  tasks: WorkTask[],
  nowIso: string = getTodayIsoDate()
): MachineProject[] {
  const groups = new Map<
    string,
    {
      name: string;
      tasks: WorkTask[];
    }
  >();

  for (const task of tasks) {
    const rawName = task.mainContent.trim();
    if (!rawName) continue;
    const key = normalizeMachineName(rawName);
    const existing = groups.get(key);
    if (existing) {
      existing.tasks.push(task);
    } else {
      groups.set(key, { name: rawName, tasks: [task] });
    }
  }

  const extracted: MachineProject[] = [];
  let seq = 1;

  for (const group of groups.values()) {
    const code = `MAY-${String(seq).padStart(2, '0')}`;
    const earliestDate =
      group.tasks
        .map((t) => t.createdAt)
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort()[0] ?? nowIso;

    const allCompleted = group.tasks.every((t) => t.status === 'Hoàn thành');
    const allPaused = group.tasks.every((t) => t.status === 'Tạm dừng');
    const status: MachineStatus = allCompleted
      ? 'Đã bàn giao'
      : allPaused
      ? 'Huỷ bỏ'
      : 'Đang triển khai';

    const firstDetail =
      group.tasks.find((t) => t.detailContent.trim())?.detailContent.trim() ??
      '';

    const existingId = group.tasks.find((t) => t.machineId)?.machineId;

    extracted.push({
      id: existingId || `mac-seed-${seq}`,
      code,
      name: group.name,
      description: firstDetail,
      startDate: earliestDate,
      status,
      updatedAt: nowIso,
    });
    seq += 1;
  }

  return extracted;
}

const MACHINE_ATTACHMENTS_TAG_REGEX = /\n?\[MAC_ATT\]([\s\S]*?)\[\/MAC_ATT\]/;
const MACHINE_STAGES_TAG_REGEX = /\n?\[MAC_STAGES\]([\s\S]*?)\[\/MAC_STAGES\]/;
const MACHINE_LINE_TAG_REGEX = /\n?\[MAC_LINE\]([\s\S]*?)\[\/MAC_LINE\]/;
const VALID_MACHINE_STAGE_KEYS: readonly MachineStageKey[] = [
  'stage1',
  'stage2',
  'stage3',
  'stage4',
  'stage5',
  'stage6',
] as const;

export const PRODUCTION_LINE_BADGE_CLASSES: Record<ProductionLine, string> = {
  'S-LINE': 'bg-blue-50 text-blue-700 border-blue-200',
  'U-LINE': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'C-LINE': 'bg-purple-50 text-purple-700 border-purple-200',
  '2IN1-LINE': 'bg-amber-50 text-amber-700 border-amber-200',
  'E-LINE': 'bg-rose-50 text-rose-700 border-rose-200',
  'FAN MOTOR': 'bg-cyan-50 text-cyan-700 border-cyan-200',
  'M-LINE': 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

export const UNASSIGNED_LINE_BADGE_CLASS =
  'bg-slate-50 text-slate-500 border-slate-200';

export function getProductionLineBadgeClass(line?: ProductionLine): string {
  return line ? PRODUCTION_LINE_BADGE_CLASSES[line] : UNASSIGNED_LINE_BADGE_CLASS;
}

export function normalizeProductionLine(
  input: unknown
): ProductionLine | undefined {
  if (typeof input !== 'string') return undefined;
  const cleaned = input.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned) return undefined;
  if (cleaned === 'S-LINE' || cleaned === 'SLINE') return 'S-LINE';
  if (cleaned === 'U-LINE' || cleaned === 'ULINE') return 'U-LINE';
  if (cleaned === 'C-LINE' || cleaned === 'CLINE') return 'C-LINE';
  if (
    cleaned === '2IN1-LINE' ||
    cleaned === '2IN1LINE' ||
    cleaned === '2IN1'
  ) {
    return '2IN1-LINE';
  }
  if (cleaned === 'E-LINE' || cleaned === 'ELINE') return 'E-LINE';
  if (
    cleaned === 'FANMOTOR' ||
    cleaned === 'FAN-MOTOR' ||
    cleaned === 'FAN_MOTOR' ||
    cleaned === 'FANMOTOR-LINE' ||
    cleaned === 'FANMOTORLINE'
  ) {
    return 'FAN MOTOR';
  }
  if (cleaned === 'M-LINE' || cleaned === 'MLINE') return 'M-LINE';
  return undefined;
}

export function getProductionLineRank(line?: ProductionLine): number {
  if (!line) return PRODUCTION_LINES.length;
  const idx = PRODUCTION_LINES.indexOf(line);
  return idx >= 0 ? idx : PRODUCTION_LINES.length;
}

export function computeMachineLineCounts(
  machines: readonly MachineProject[]
): Record<MachineLineFilter, number> {
  const counts: Record<MachineLineFilter, number> = {
    all: machines.length,
    'S-LINE': 0,
    'U-LINE': 0,
    'C-LINE': 0,
    '2IN1-LINE': 0,
    'E-LINE': 0,
    'FAN MOTOR': 0,
    'M-LINE': 0,
    unassigned: 0,
  };
  for (const m of machines) {
    if (m.line && PRODUCTION_LINES.includes(m.line)) {
      counts[m.line] += 1;
    } else {
      counts.unassigned += 1;
    }
  }
  return counts;
}

export function sanitizeMachineStageProgress(
  input: unknown
): MachineStageProgressMap | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const raw = input as Record<string, unknown>;
  const clean: MachineStageProgressMap = {};
  let hasAny = false;
  for (const key of VALID_MACHINE_STAGE_KEYS) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
    const num = Number(raw[key]);
    if (Number.isFinite(num)) {
      clean[key] = clampProgress(num);
      hasAny = true;
    }
  }
  return hasAny ? clean : undefined;
}

function sanitizeMachineAttachments(input: unknown): AttachmentItem[] {
  if (!Array.isArray(input)) return [];
  const list: AttachmentItem[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.name !== 'string' || !item.name.trim()) continue;
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id
        : typeof crypto !== 'undefined' &&
          typeof crypto.randomUUID === 'function'
        ? `mac-att-${crypto.randomUUID()}`
        : `mac-att-${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${list.length}`;
    const externalUrl =
      typeof item.externalUrl === 'string'
        ? sanitizeSafeHttpUrl(item.externalUrl)
        : undefined;
    const viewUrl =
      typeof item.viewUrl === 'string'
        ? sanitizeSafeHttpUrl(item.viewUrl)
        : undefined;
    const downloadUrl =
      typeof item.downloadUrl === 'string'
        ? sanitizeSafeHttpUrl(item.downloadUrl)
        : undefined;
    const directImageUrl =
      typeof item.directImageUrl === 'string'
        ? sanitizeSafeHttpUrl(item.directImageUrl)
        : undefined;

    const att: AttachmentItem = {
      id,
      name: item.name.trim(),
      size: Number(item.size) || 0,
      mimeType:
        typeof item.mimeType === 'string' && item.mimeType.trim()
          ? item.mimeType
          : 'application/octet-stream',
      ...(externalUrl ? { externalUrl } : {}),
      ...(viewUrl ? { viewUrl } : {}),
      ...(downloadUrl ? { downloadUrl } : {}),
      ...(directImageUrl ? { directImageUrl } : {}),
      ...(typeof item.driveFileId === 'string' && item.driveFileId.trim()
        ? { driveFileId: item.driveFileId.trim() }
        : {}),
      addedAt:
        typeof item.addedAt === 'string' && item.addedAt.trim()
          ? item.addedAt
          : getTodayIsoDate(),
    };
    list.push(att);
  }
  return list;
}

export function parseMachineDescriptionAndAttachments(
  rawDescription?: string | null
): {
  description: string;
  attachments: AttachmentItem[];
  stageProgress?: MachineStageProgressMap;
  line?: ProductionLine;
} {
  const raw = typeof rawDescription === 'string' ? rawDescription : '';
  let working = raw;
  let attachments: AttachmentItem[] = [];
  let stageProgress: MachineStageProgressMap | undefined;
  let line: ProductionLine | undefined;

  const lineMatch = working.match(MACHINE_LINE_TAG_REGEX);
  if (lineMatch) {
    working = working.replace(MACHINE_LINE_TAG_REGEX, '');
    line = normalizeProductionLine(lineMatch[1]);
  }

  const stagesMatch = working.match(MACHINE_STAGES_TAG_REGEX);
  if (stagesMatch) {
    working = working.replace(MACHINE_STAGES_TAG_REGEX, '');
    try {
      stageProgress = sanitizeMachineStageProgress(JSON.parse(stagesMatch[1]));
    } catch {
      stageProgress = undefined;
    }
  }

  const attMatch = working.match(MACHINE_ATTACHMENTS_TAG_REGEX);
  if (attMatch) {
    working = working.replace(MACHINE_ATTACHMENTS_TAG_REGEX, '');
    try {
      attachments = sanitizeMachineAttachments(JSON.parse(attMatch[1]));
    } catch {
      attachments = [];
    }
  }

  return {
    description: working.trimEnd(),
    attachments,
    ...(stageProgress ? { stageProgress } : {}),
    ...(line ? { line } : {}),
  };
}

export function encodeMachineDescriptionWithAttachments(
  description: string,
  attachments?: AttachmentItem[],
  stageProgress?: MachineStageProgressMap,
  line?: ProductionLine
): string {
  const parsed = parseMachineDescriptionAndAttachments(description);
  const cleanDesc = parsed.description;
  const validAttachments = sanitizeMachineAttachments(attachments);
  const validStages = sanitizeMachineStageProgress(stageProgress);
  const validLine = normalizeProductionLine(line);

  const parts: string[] = [];
  if (cleanDesc) parts.push(cleanDesc);

  if (validAttachments.length > 0) {
    const compact = validAttachments.map((att) => ({
      id: att.id,
      name: att.name,
      size: att.size,
      mimeType: att.mimeType,
      ...(att.externalUrl ? { externalUrl: att.externalUrl } : {}),
      ...(att.viewUrl ? { viewUrl: att.viewUrl } : {}),
      ...(att.downloadUrl ? { downloadUrl: att.downloadUrl } : {}),
      ...(att.directImageUrl ? { directImageUrl: att.directImageUrl } : {}),
      ...(att.driveFileId ? { driveFileId: att.driveFileId } : {}),
      addedAt: att.addedAt,
    }));
    parts.push(`[MAC_ATT]${JSON.stringify(compact)}[/MAC_ATT]`);
  }

  if (validStages) {
    parts.push(`[MAC_STAGES]${JSON.stringify(validStages)}[/MAC_STAGES]`);
  }

  if (validLine) {
    parts.push(`[MAC_LINE]${validLine}[/MAC_LINE]`);
  }

  return parts.join('\n');
}

export function normalizeStoredMachine(item: unknown): MachineProject | null {
  if (!item || typeof item !== 'object') return null;
  const c = item as Record<string, unknown>;
  if (
    typeof c.id !== 'string' ||
    typeof c.name !== 'string' ||
    !c.name.trim()
  ) {
    return null;
  }
  const rawStatusStr = typeof c.status === 'string' ? c.status.trim() : '';
  const isKnownLegacyStatus =
    rawStatusStr.toLowerCase() === 'tạm dừng' ||
    rawStatusStr.toLowerCase() === 'paused' ||
    rawStatusStr.toLowerCase() === 'hủy bỏ' ||
    MACHINE_STATUSES.includes(c.status as MachineStatus);
  if (!isKnownLegacyStatus) {
    return null;
  }

  const parsedDesc = parseMachineDescriptionAndAttachments(
    typeof c.description === 'string' ? c.description : ''
  );
  const explicitAttachments = sanitizeMachineAttachments(c.attachments);
  const attachments =
    explicitAttachments.length > 0
      ? explicitAttachments
      : parsedDesc.attachments;
  const explicitStages = sanitizeMachineStageProgress(c.stageProgress);
  const stageProgress = explicitStages ?? parsedDesc.stageProgress;
  const explicitLine = normalizeProductionLine(c.line);
  const line = explicitLine ?? parsedDesc.line;

  return {
    id: c.id,
    code:
      typeof c.code === 'string' && c.code.trim()
        ? c.code.trim().toUpperCase()
        : 'MAY-00',
    name: c.name.trim(),
    description: parsedDesc.description,
    ...(line ? { line } : {}),
    startDate:
      typeof c.startDate === 'string' && c.startDate
        ? c.startDate
        : getTodayIsoDate(),
    status: normalizeMachineStatus(c.status),
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(stageProgress ? { stageProgress } : {}),
    updatedAt:
      typeof c.updatedAt === 'string' && c.updatedAt
        ? c.updatedAt
        : getTodayIsoDate(),
  };
}

export function loadMachinesFromStorage(
  storage: StorageLike,
  tasks: WorkTask[]
): MachineProject[] {
  try {
    const raw = storage.getItem(MACHINES_STORAGE_KEY);
    if (!raw) {
      return extractMachinesFromTasks(tasks);
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return extractMachinesFromTasks(tasks);
    }
    return parsed
      .map(normalizeStoredMachine)
      .filter((item): item is MachineProject => item !== null);
  } catch {
    return extractMachinesFromTasks(tasks);
  }
}

export function findMachineForRecord(
  machines: MachineProject[],
  machineId?: string,
  fallbackName?: string
): MachineProject | undefined {
  if (machineId) {
    const byId = machines.find((m) => m.id === machineId);
    if (byId) return byId;
  }
  if (fallbackName && fallbackName.trim()) {
    const norm = normalizeMachineName(fallbackName);
    return machines.find((m) => normalizeMachineName(m.name) === norm);
  }
  return undefined;
}

export function isRecordLinkedToMachine(
  machine: MachineProject,
  recordMachineId?: string,
  recordFallbackName?: string
): boolean {
  if (recordMachineId) {
    return recordMachineId === machine.id;
  }
  if (recordFallbackName && recordFallbackName.trim()) {
    return (
      normalizeMachineName(recordFallbackName) ===
      normalizeMachineName(machine.name)
    );
  }
  return false;
}

export function matchesMachineFilter(
  filterMachineId: string,
  machines: MachineProject[],
  recordMachineId?: string,
  recordFallbackName?: string
): boolean {
  if (!filterMachineId || filterMachineId === 'all') {
    return true;
  }
  if (filterMachineId.startsWith('name:')) {
    const targetName = filterMachineId.slice(5);
    return (
      normalizeMachineName(recordFallbackName ?? '') ===
      normalizeMachineName(targetName)
    );
  }
  const machine = machines.find((m) => m.id === filterMachineId);
  if (!machine) {
    return recordMachineId === filterMachineId;
  }
  return isRecordLinkedToMachine(machine, recordMachineId, recordFallbackName);
}

export const DEFAULT_MACHINE_TIME_RANGE: MachineTimeRangePreset = 'all';
export const DEFAULT_MACHINE_SORT_ORDER: MachineDateSortOrder = 'newest';

export const MACHINE_DATE_SORT_OPTIONS: ReadonlyArray<{
  value: MachineDateSortOrder;
  label: string;
}> = [
  { value: 'newest', label: 'Ngày bắt đầu: Mới nhất trước' },
  { value: 'oldest', label: 'Ngày bắt đầu: Cũ nhất trước' },
  { value: 'line_asc', label: 'Nhóm / Sắp xếp theo LINE (S → U → C → 2IN1 → E → FAN MOTOR → M)' },
  { value: 'line_desc', label: 'Sắp xếp theo LINE (Đảo ngược)' },
  { value: 'default', label: 'Theo thứ tự nhập / Mặc định' },
] as const;

export function getMachineTimeRangeOptions(
  referenceDate: Date = new Date()
): Array<{ value: MachineTimeRangePreset; label: string }> {
  const currentYear = referenceDate.getFullYear();
  return [
    { value: 'all', label: 'Tất cả' },
    { value: 'last_3_months', label: '3 tháng gần nhất' },
    { value: 'last_6_months', label: '6 tháng gần nhất' },
    { value: 'last_12_months', label: '1 năm gần nhất' },
    { value: 'this_year', label: `Năm nay (${currentYear})` },
  ];
}

export interface ParsedMachineStartDate {
  year: number;
  month: number;
  day: number;
  timestamp: number;
}

export function parseMachineStartDate(
  raw?: string | null
): ParsedMachineStartDate | null {
  const parts = parseCalendarDateParts(raw);
  if (!parts) return null;
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    timestamp: Date.UTC(parts.year, parts.month - 1, parts.day),
  };
}

function subtractCalendarMonthsUtc(
  refYear: number,
  refMonth: number,
  refDay: number,
  months: number
): number {
  const zeroBasedMonth = refYear * 12 + (refMonth - 1) - months;
  const targetYear = Math.floor(zeroBasedMonth / 12);
  const targetMonthZero = ((zeroBasedMonth % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonthZero + 1, 0)
  ).getUTCDate();
  const targetDay = Math.min(refDay, lastDayOfTargetMonth);
  return Date.UTC(targetYear, targetMonthZero, targetDay);
}

export function matchesMachineTimeRange(
  startDate: string | undefined | null,
  timeRange: MachineTimeRangePreset = DEFAULT_MACHINE_TIME_RANGE,
  referenceDate: Date = new Date()
): boolean {
  if (!timeRange || timeRange === 'all') {
    return true;
  }
  const parsed = parseMachineStartDate(startDate);
  if (!parsed) {
    return false;
  }

  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;
  const refDay = referenceDate.getDate();

  if (timeRange === 'this_year') {
    return parsed.year === refYear;
  }

  const monthsBack =
    timeRange === 'last_3_months'
      ? 3
      : timeRange === 'last_6_months'
        ? 6
        : 12;
  const cutoffUtc = subtractCalendarMonthsUtc(
    refYear,
    refMonth,
    refDay,
    monthsBack
  );
  return parsed.timestamp >= cutoffUtc;
}

export function sortMachinesByStartDate(
  machines: readonly MachineProject[],
  sortOrder: MachineDateSortOrder = 'default'
): MachineProject[] {
  if (sortOrder === 'default') {
    return [...machines];
  }

  return machines
    .map((machine, index) => ({
      machine,
      index,
      parsed: parseMachineStartDate(machine.startDate),
      lineRank: getProductionLineRank(machine.line),
    }))
    .sort((a, b) => {
      if (sortOrder === 'line_asc' || sortOrder === 'line_desc') {
        if (a.lineRank !== b.lineRank) {
          return sortOrder === 'line_asc'
            ? a.lineRank - b.lineRank
            : b.lineRank - a.lineRank;
        }
        // Within each LINE group, keep newest startDate on top
        if (a.parsed === null && b.parsed !== null) return 1;
        if (a.parsed !== null && b.parsed === null) return -1;
        if (
          a.parsed !== null &&
          b.parsed !== null &&
          a.parsed.timestamp !== b.parsed.timestamp
        ) {
          return b.parsed.timestamp - a.parsed.timestamp;
        }
        return a.index - b.index;
      }

      if (a.parsed === null && b.parsed === null) {
        return a.index - b.index;
      }
      if (a.parsed === null) return 1;
      if (b.parsed === null) return -1;
      if (a.parsed.timestamp !== b.parsed.timestamp) {
        return sortOrder === 'newest'
          ? b.parsed.timestamp - a.parsed.timestamp
          : a.parsed.timestamp - b.parsed.timestamp;
      }
      return a.index - b.index;
    })
    .map((item) => item.machine);
}

export function filterMachines(
  machines: MachineProject[],
  filter: MachineFilter,
  referenceDate: Date = new Date()
): MachineProject[] {
  const query = filter.search.trim().toLowerCase();
  const timeRange = filter.timeRange ?? DEFAULT_MACHINE_TIME_RANGE;
  const lineFilter = filter.line ?? 'all';
  const filtered = machines.filter((machine) => {
    if (filter.status !== 'all' && machine.status !== filter.status) {
      return false;
    }
    if (lineFilter !== 'all') {
      if (lineFilter === 'unassigned') {
        if (machine.line) return false;
      } else if (machine.line !== lineFilter) {
        return false;
      }
    }
    if (!matchesMachineTimeRange(machine.startDate, timeRange, referenceDate)) {
      return false;
    }
    if (query) {
      const haystack = [
        machine.code,
        machine.name,
        machine.description,
        machine.line ?? '',
        machine.line ? machine.line.replace(/[-\s_]+/g, '') : '',
        machine.status,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });

  return sortMachinesByStartDate(filtered, filter.sortOrder ?? 'default');
}

export function computeMachineStats(
  machines: MachineProject[]
): MachineSummaryStats {
  let inProgress = 0;
  let testing = 0;
  let delivered = 0;
  let paused = 0;

  for (const m of machines) {
    if (m.status === 'Đang triển khai') inProgress += 1;
    else if (m.status === 'Chạy thử FAT/SAT') testing += 1;
    else if (m.status === 'Đã bàn giao') delivered += 1;
    else if (m.status === 'Huỷ bỏ') paused += 1;
  }

  return {
    total: machines.length,
    inProgress,
    testing,
    delivered,
    paused,
  };
}

export interface MachineProfileData {
  machine: MachineProject;
  tasks: WorkTask[];
  averageProgress: number;
  completedTasks: number;
  materials: MaterialItem[];
  materialToOrder: number;
  materialOrdered: number;
  materialInStock: number;
  incidents: IncidentEntry[];
  openIncidents: number;
  resolvedIncidents: number;
}

export function computeMachineProfile(
  machine: MachineProject,
  allTasks: WorkTask[],
  allMaterials: MaterialItem[],
  allIncidents: IncidentEntry[]
): MachineProfileData {
  const tasks = allTasks.filter((t) =>
    isRecordLinkedToMachine(machine, t.machineId, t.mainContent)
  );
  const completedTasks = tasks.filter((t) => t.status === 'Hoàn thành').length;
  const averageProgress =
    tasks.length > 0
      ? Math.round(
          tasks.reduce((sum, t) => sum + clampProgress(t.progress), 0) /
            tasks.length
        )
      : 0;

  const materials = allMaterials.filter((m) =>
    isRecordLinkedToMachine(machine, m.machineId, m.projectName)
  );
  const materialToOrder = materials.filter((m) => m.status === 'Cần đặt').length;
  const materialOrdered = materials.filter((m) => m.status === 'Đã đặt').length;
  const materialInStock = materials.filter(
    (m) => m.status === 'Đã về kho'
  ).length;

  const incidents = allIncidents.filter((inc) =>
    isRecordLinkedToMachine(machine, inc.machineId, inc.machineName)
  );
  const resolvedIncidents = incidents.filter(
    (inc) => inc.status === 'Đã khắc phục'
  ).length;
  const openIncidents = incidents.length - resolvedIncidents;

  return {
    machine,
    tasks,
    averageProgress,
    completedTasks,
    materials,
    materialToOrder,
    materialOrdered,
    materialInStock,
    incidents,
    openIncidents,
    resolvedIncidents,
  };
}

export function buildMachinesCsv(
  machines: MachineProject[],
  tasks: WorkTask[],
  materials: MaterialItem[],
  incidents: IncidentEntry[]
): string {
  const headers = [
    'STT',
    'Mã máy',
    'Tên máy / Dự án',
    'Ngày bắt đầu',
    'Trạng thái chung',
    'Tiến độ TB (%)',
    'Số đầu việc',
    'Số vật tư BOM',
    'Số sự cố',
    'Mô tả tổng quan',
  ];

  const rows = machines.map((machine, idx) => {
    const profile = computeMachineProfile(machine, tasks, materials, incidents);
    return [
      idx + 1,
      machine.code,
      machine.name,
      formatDateVi(machine.startDate),
      machine.status,
      `${profile.averageProgress}%`,
      profile.tasks.length,
      profile.materials.length,
      profile.incidents.length,
      machine.description,
    ];
  });

  const lines = [headers, ...rows].map((row) =>
    row.map(escapeCsvCell).join(',')
  );
  return `\uFEFF${lines.join('\r\n')}`;
}

export interface BomMaterialSelection {
  sourceItem: MaterialItem;
  quantity: number;
}

export interface SparePartBomDeduction {
  spareItemId: string;
  partCode: string;
  name: string;
  previousQuantity: number;
  deductedQuantity: number;
  nextQuantity: number;
  unit: string;
}

/**
 * Chuẩn bị danh sách bản ghi MaterialItem để thêm vào BOM của một máy cụ thể:
 * - Nếu máy đã có vật tư trùng ID hoặc trùng (Tên + Quy cách) trong BOM -> cập nhật số lượng mới (hoặc cộng dồn nếu xuất thêm từ Tồn kho).
 * - Nếu vật tư gốc chưa gắn cho máy nào (!machineId && !projectName) -> gán trực tiếp sang máy này.
 * - Nếu vật tư gốc thuộc Tồn kho dự phòng ([SPARE_PART]) -> làm sạch ghi chú [SP_META], đánh dấu "Đã về kho" trong BOM và tùy chọn trừ tồn kho dự phòng.
 * - Nếu vật tư gốc đang thuộc máy khác -> nhân bản thành bản ghi BOM riêng cho máy hiện tại (không làm mất BOM máy kia).
 */
export function buildBomMaterialsForMachine(
  machine: MachineProject,
  selections: BomMaterialSelection[],
  existingMaterials: MaterialItem[],
  createUniqueId: (index: number) => string,
  todayIso: string = getTodayIsoDate(),
  options?: { deductFromSpareStock?: boolean }
): {
  itemsToUpsert: MaterialItem[];
  spareStockUpdates: MaterialItem[];
  spareDeductions: SparePartBomDeduction[];
  updatedCount: number;
  attachedUnassignedCount: number;
  clonedCount: number;
} {
  const existingMachineBom = existingMaterials.filter(
    (m) =>
      !isSparePartProject(m.projectName) &&
      !isLoanProject(m.projectName) &&
      isRecordLinkedToMachine(machine, m.machineId, m.projectName)
  );
  const bomById = new Map(existingMachineBom.map((m) => [m.id, m]));
  const bomByNameSpec = new Map<string, MaterialItem>();
  for (const item of existingMachineBom) {
    const key = `${normalizeMachineName(item.name)}||${normalizeMachineName(
      item.specCode || ''
    )}`;
    if (!bomByNameSpec.has(key)) {
      bomByNameSpec.set(key, item);
    }
  }

  const itemsToUpsert: MaterialItem[] = [];
  const spareStockUpdatesMap = new Map<string, MaterialItem>();
  const spareDeductions: SparePartBomDeduction[] = [];
  let updatedCount = 0;
  let attachedUnassignedCount = 0;
  let clonedCount = 0;

  selections.forEach((sel, idx) => {
    const qtyNum = Number(sel.quantity);
    const cleanQty =
      Number.isFinite(qtyNum) && qtyNum > 0
        ? Math.round(qtyNum * 100) / 100
        : 1;
    const src = sel.sourceItem;
    const isFromSpare = isSparePartProject(src.projectName);
    const key = `${normalizeMachineName(src.name)}||${normalizeMachineName(
      src.specCode || ''
    )}`;
    const existingTarget = bomById.get(src.id) || bomByNameSpec.get(key);

    if (isFromSpare && options?.deductFromSpareStock) {
      const currentSpare = spareStockUpdatesMap.get(src.id) ?? src;
      const available =
        Number.isFinite(currentSpare.quantity) && currentSpare.quantity > 0
          ? currentSpare.quantity
          : 0;
      const deductQty = Math.min(available, cleanQty);
      if (deductQty > 0) {
        const nextQty = Math.max(
          0,
          Math.round((available - deductQty) * 100) / 100
        );
        const updatedSpare: MaterialItem = {
          ...currentSpare,
          quantity: nextQty,
          updatedAt: todayIso,
        };
        spareStockUpdatesMap.set(src.id, updatedSpare);
        const meta = parseSparePartNotes(src.notes);
        spareDeductions.push({
          spareItemId: src.id,
          partCode: meta.partCode || 'LK',
          name: src.name,
          previousQuantity: available,
          deductedQuantity: deductQty,
          nextQuantity: nextQty,
          unit: src.unit,
        });
      }
    }

    const spareMeta = isFromSpare ? parseSparePartNotes(src.notes) : null;
    const spareCleanNote = spareMeta
      ? [
          `Xuất từ Tồn kho [${spareMeta.partCode || 'Dự phòng'}]`,
          spareMeta.location ? `Vị trí: ${spareMeta.location}` : '',
          spareMeta.userNote || '',
        ]
          .filter(Boolean)
          .join(' · ')
      : src.notes;

    if (existingTarget) {
      updatedCount += 1;
      const nextBomQty = isFromSpare
        ? Math.round((existingTarget.quantity + cleanQty) * 100) / 100
        : cleanQty;
      itemsToUpsert.push({
        ...existingTarget,
        quantity: nextBomQty,
        machineId: machine.id,
        projectName: machine.name,
        status: isFromSpare ? 'Đã về kho' : existingTarget.status,
        notes: isFromSpare
          ? [existingTarget.notes, spareCleanNote].filter(Boolean).join('\n')
          : existingTarget.notes,
        updatedAt: todayIso,
      });
      return;
    }

    const isUnassigned = !isFromSpare && !src.machineId && !src.projectName.trim();
    if (isUnassigned) {
      attachedUnassignedCount += 1;
      itemsToUpsert.push({
        ...src,
        quantity: cleanQty,
        machineId: machine.id,
        projectName: machine.name,
        updatedAt: todayIso,
      });
      return;
    }

    clonedCount += 1;
    itemsToUpsert.push({
      ...src,
      id: createUniqueId(idx),
      quantity: cleanQty,
      machineId: machine.id,
      projectName: machine.name,
      status: isFromSpare ? 'Đã về kho' : 'Cần đặt',
      notes: isFromSpare ? spareCleanNote : src.notes,
      updatedAt: todayIso,
    });
  });

  return {
    itemsToUpsert,
    spareStockUpdates: Array.from(spareStockUpdatesMap.values()),
    spareDeductions,
    updatedCount,
    attachedUnassignedCount,
    clonedCount,
  };
}

