import ExcelJS from 'exceljs';
import {
  IncidentEntry,
  MachineProject,
  MachineStageKey,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { formatDisplayDate } from './dateFormat';
import { findMachineForRecord, isRecordLinkedToMachine } from './machines';
import {
  SIX_STAGE_DEFS,
  inferMachineSixStages,
} from './monthlyReport';
import { getIncidentSeverity } from './operations';
import { roundHours } from './overtime';
import { getTaskAssignees } from './rbac';
import {
  clampProgress,
  diffIsoDays,
  getTaskCompletionTimeliness,
  getTodayIsoDate,
  isTaskCompletedLate,
  isTaskOverdue,
} from './workplan';

export type ReportTabMode = 'daily' | 'weekly' | 'monthly' | 'project';
export type ReportTeamGroupFilter = 'all' | 'JIG' | 'AUTO 2';
export type ReportTaskStatusFilter =
  | 'all'
  | 'Đang thực hiện'
  | 'Hoàn thành'
  | 'Quá hạn';

export interface ReportSharedFilters {
  teamGroup: ReportTeamGroupFilter;
  assigneeId: string; // 'all' | memberId
  status: ReportTaskStatusFilter;
  projectId: string; // 'all' | machineId
}

export const DEFAULT_REPORT_FILTERS: ReportSharedFilters = {
  teamGroup: 'all',
  assigneeId: 'all',
  status: 'all',
  projectId: 'all',
};

export interface IsoWeekRange {
  year: number;
  week: number;
  startIso: string; // Monday YYYY-MM-DD
  endIso: string; // Sunday YYYY-MM-DD
  label: string; // Tuần 53: 28/12/2026 - 03/01/2027
}

export interface MonthRange {
  monthIso: string; // YYYY-MM
  year: number;
  month: number;
  startIso: string;
  endIso: string;
  label: string; // Tháng 12/2026
}

export interface DailyReportData {
  dateIso: string;
  tomorrowIso: string;
  kpi: {
    completedToday: number;
    inProgress: number;
    overdueInProgress: number;
    overdue: number;
    incidentsToday: number;
    overtimeHoursToday: number;
  };
  completedTodayList: WorkTask[];
  inProgressList: WorkTask[];
  todayResults: WorkTask[];
  tomorrowAndBacklog: WorkTask[];
  incidentsInDay: IncidentEntry[];
  overtimeInDay: OvertimeEntry[];
}

export interface TrendBucket {
  key: string;
  label: string;
  planned: number;
  completed: number;
  rangeLabel: string;
}

export interface StatusDonutSlice {
  key: 'completed' | 'in_progress' | 'overdue' | 'paused';
  name: string;
  value: number;
  color: string;
}

export interface MemberWorkloadItem {
  memberId: string;
  name: string;
  shortName: string;
  total: number;
  completed: number;
  inProgress: number;
  overdue: number;
  paused: number;
}

export interface PeriodReportData {
  mode: 'weekly' | 'monthly';
  startIso: string;
  endIso: string;
  label: string;
  kpi: {
    totalTasks: number;
    completedTasks: number;
    onTimeCompleted: number;
    onTimeRatePct: number;
    activeOverdueCount: number;
    completedLateCount: number;
    lateOrOverdueTotal: number;
    totalOvertimeHours: number;
    totalIncidents: number;
  };
  tasksInPeriod: WorkTask[];
  carryOverTasks: WorkTask[];
  incidentsInPeriod: IncidentEntry[];
  overtimeInPeriod: OvertimeEntry[];
  trendSeries: TrendBucket[];
  statusDonut: StatusDonutSlice[];
  memberWorkload: MemberWorkloadItem[];
}

export interface ProjectStageSummaryItem {
  key: MachineStageKey;
  code: string;
  shortLabel: string;
  labelVi: string;
  progress: number;
}

export interface ProjectProgressCardData {
  machine: MachineProject;
  groupTag: 'JIG' | 'AUTO 2' | null;
  overallProgress: number;
  stages: ProjectStageSummaryItem[];
  tasks: WorkTask[];
  incidents: IncidentEntry[];
  primaryOwners: TeamMember[];
  stats: {
    totalTasks: number;
    completedOnTime: number;
    completedLate: number;
    activeOverdue: number;
    inProgress: number;
    paused: number;
    incidentsCount: number;
    openIncidentsCount: number;
  };
}

// =============================================================================
// Date & ISO Week Helpers
// =============================================================================

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VIETNAM_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Chuyển chuỗi ngày hoặc timestamp ISO sang YYYY-MM-DD theo múi giờ Việt Nam (UTC+7).
 * Giữ nguyên nếu đầu vào đã là ngày thuần YYYY-MM-DD để không bị lệch ngày UTC.
 */
export function toVietnamIsoDate(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (ISO_DATE_RE.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    const prefix = trimmed.slice(0, 10);
    return ISO_DATE_RE.test(prefix) ? prefix : '';
  }
  return VIETNAM_DATE_FORMATTER.format(parsed);
}

export function getTodayVietnamIsoDate(now: Date = new Date()): string {
  return VIETNAM_DATE_FORMATTER.format(now);
}

function parseIsoParts(iso: string): { y: number; m: number; d: number } {
  const safe = ISO_DATE_RE.test(iso) ? iso : getTodayVietnamIsoDate();
  const [y, m, d] = safe.split('-').map(Number);
  return { y, m, d };
}

function toIsoDateFromUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const { y, m, d } = parseIsoParts(iso);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return toIsoDateFromUtc(dt);
}

export function shiftMonthIso(monthIso: string, deltaMonths: number): string {
  const safe = /^\d{4}-\d{2}$/.test(monthIso)
    ? monthIso
    : getTodayIsoDate().slice(0, 7);
  const [y, m] = safe.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getIsoWeekInfo(dateIso: string): { year: number; week: number } {
  const { y, m, d } = parseIsoParts(dateIso);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7; // Mon=1..Sun=7
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: dt.getUTCFullYear(), week };
}

export function getWeekRangeForDate(dateIso: string): IsoWeekRange {
  const { y, m, d } = parseIsoParts(toVietnamIsoDate(dateIso) || dateIso);
  const dt = new Date(Date.UTC(y, m - 1, d));
  // Reporting week runs Saturday (00:00) -> Friday (23:59): T7 -> CN -> T2 -> T3 -> T4 -> T5 -> T6
  const daysSinceSaturday = (dt.getUTCDay() + 1) % 7;
  const saturday = new Date(Date.UTC(y, m - 1, d - daysSinceSaturday));
  const friday = new Date(Date.UTC(y, m - 1, d - daysSinceSaturday + 6));
  const startIso = toIsoDateFromUtc(saturday);
  const endIso = toIsoDateFromUtc(friday);
  // Use Friday (endIso) so ISO week number matches the Mon-Fri workweek inside this Sat-Fri cycle
  const info = getIsoWeekInfo(endIso);
  const weekStr = String(info.week).padStart(2, '0');
  return {
    year: info.year,
    week: info.week,
    startIso,
    endIso,
    label: `Tuần W${weekStr}: ${formatDisplayDate(startIso)} (T7) - ${formatDisplayDate(endIso)} (T6)`,
  };
}

export function getMonthRange(monthIso: string): MonthRange {
  const safe = /^\d{4}-\d{2}$/.test(monthIso)
    ? monthIso
    : getTodayIsoDate().slice(0, 7);
  const [y, m] = safe.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const startIso = `${y}-${String(m).padStart(2, '0')}-01`;
  const endIso = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return {
    monthIso: `${y}-${String(m).padStart(2, '0')}`,
    year: y,
    month: m,
    startIso,
    endIso,
    label: `Tháng ${String(m).padStart(2, '0')}/${y}`,
  };
}

export function getDaysInRange(startIso: string, endIso: string): string[] {
  const days: string[] = [];
  let cursor = startIso;
  let guard = 0;
  while (cursor <= endIso && guard < 400) {
    days.push(cursor);
    cursor = shiftIsoDate(cursor, 1);
    guard += 1;
  }
  return days;
}

export function getWeeksCoveringMonth(
  startIso: string,
  endIso: string
): Array<{ index: number; label: string; startIso: string; endIso: string }> {
  const weeks: Array<{ index: number; label: string; startIso: string; endIso: string }> = [];
  let cursor = startIso;
  let index = 1;
  while (cursor <= endIso && index <= 6) {
    const wk = getWeekRangeForDate(cursor);
    const clampedStart = wk.startIso < startIso ? startIso : wk.startIso;
    const clampedEnd = wk.endIso > endIso ? endIso : wk.endIso;
    weeks.push({
      index,
      label: `Tuần ${index} (${clampedStart.slice(8, 10)}-${clampedEnd.slice(8, 10)})`,
      startIso: clampedStart,
      endIso: clampedEnd,
    });
    cursor = shiftIsoDate(clampedEnd, 1);
    index += 1;
  }
  return weeks;
}

export function getShortWeekdayVi(dateIso: string): string {
  const { y, m, d } = parseIsoParts(dateIso);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const labels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  return `${labels[dow]} (${dateIso.slice(8, 10)}/${dateIso.slice(5, 7)})`;
}

// =============================================================================
// Group & Filter Helpers
// =============================================================================

const JIG_KEYWORD_RE = /\bjig\b|đồ\s*gá|gá\s*đặt/i;
const AUTO2_KEYWORD_RE = /\bauto\s*[-_]?\s*2\b/i;

export function detectGroupTag(text: string): 'JIG' | 'AUTO 2' | null {
  if (!text) return null;
  if (JIG_KEYWORD_RE.test(text)) return 'JIG';
  if (AUTO2_KEYWORD_RE.test(text)) return 'AUTO 2';
  return null;
}

export function getMachineGroupTag(machine: MachineProject): 'JIG' | 'AUTO 2' | null {
  return detectGroupTag(`${machine.code} ${machine.name} ${machine.description}`);
}

export function getTaskGroupTag(
  task: WorkTask,
  machines: MachineProject[]
): 'JIG' | 'AUTO 2' | null {
  const explicit = detectGroupTag(
    `${task.mainContent} ${task.detailContent} ${task.notes}`
  );
  if (explicit) return explicit;
  const linked = findMachineForRecord(machines, task.machineId, '');
  if (linked) return getMachineGroupTag(linked);
  return null;
}

export function matchesGroupFilter(
  tag: 'JIG' | 'AUTO 2' | null,
  filter: ReportTeamGroupFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'JIG') return tag === 'JIG';
  // AUTO 2 filter includes explicit AUTO 2 and general non-JIG items
  return tag !== 'JIG';
}

export function isTaskAssignedTo(task: WorkTask, memberId: string): boolean {
  if (!memberId || memberId === 'all') return true;
  if (task.assigneeId === memberId) return true;
  return Array.isArray(task.assigneeIds) && task.assigneeIds.includes(memberId);
}

export function matchesTaskStatusFilter(
  task: WorkTask,
  statusFilter: ReportTaskStatusFilter,
  refDateIso: string
): boolean {
  if (statusFilter === 'all') return true;
  if (statusFilter === 'Quá hạn') return isTaskOverdue(task, refDateIso);
  if (statusFilter === 'Hoàn thành') return task.status === 'Hoàn thành';
  return task.status === 'Đang thực hiện';
}

export function filterTasksForReport(
  tasks: WorkTask[],
  machines: MachineProject[],
  filters: ReportSharedFilters,
  refDateIso: string
): WorkTask[] {
  return tasks.filter((task) => {
    if (filters.teamGroup !== 'all') {
      const tag = getTaskGroupTag(task, machines);
      if (!matchesGroupFilter(tag, filters.teamGroup)) return false;
    }
    if (filters.assigneeId !== 'all' && !isTaskAssignedTo(task, filters.assigneeId)) {
      return false;
    }
    if (!matchesTaskStatusFilter(task, filters.status, refDateIso)) {
      return false;
    }
    if (filters.projectId !== 'all') {
      const machine = machines.find((m) => m.id === filters.projectId);
      if (!machine || !isRecordLinkedToMachine(machine, task.machineId, '')) {
        return false;
      }
    }
    return true;
  });
}

export function filterIncidentsForReport(
  incidents: IncidentEntry[],
  machines: MachineProject[],
  filters: ReportSharedFilters
): IncidentEntry[] {
  return incidents.filter((inc) => {
    if (filters.teamGroup !== 'all') {
      const linked = findMachineForRecord(machines, inc.machineId, inc.machineName);
      const tag =
        detectGroupTag(`${inc.description} ${inc.resolution} ${inc.machineName}`) ??
        (linked ? getMachineGroupTag(linked) : null);
      if (!matchesGroupFilter(tag, filters.teamGroup)) return false;
    }
    if (filters.assigneeId !== 'all' && inc.assigneeId !== filters.assigneeId) {
      return false;
    }
    if (filters.projectId !== 'all') {
      const machine = machines.find((m) => m.id === filters.projectId);
      if (!machine || !isRecordLinkedToMachine(machine, inc.machineId, inc.machineName)) {
        return false;
      }
    }
    return true;
  });
}

export function getShortMemberName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return fullName.trim();
  return parts.slice(-2).join(' ');
}

function getIncidentDateIso(incident: IncidentEntry): string {
  const raw = (incident.occurredAt || '').trim();
  return raw.length >= 10 ? raw.slice(0, 10) : '';
}

function getEffectiveCompletedDate(task: WorkTask): string {
  if (task.status !== 'Hoàn thành') return '';
  if (task.completedAt && ISO_DATE_RE.test(task.completedAt)) {
    return task.completedAt;
  }
  if (task.targetDate && ISO_DATE_RE.test(task.targetDate)) {
    return task.targetDate;
  }
  return '';
}

export function getDailyInProgressPriority(
  task: WorkTask,
  dateIso: string
): {
  rank: 0 | 1 | 2 | 3;
  kind: 'overdue' | 'due_today' | 'due_soon' | 'normal';
  daysDelta: number;
} {
  const target = toVietnamIsoDate(task.targetDate);
  if (target) {
    const diff = diffIsoDays(dateIso, target);
    if (diff !== null) {
      if (diff < 0) return { rank: 0, kind: 'overdue', daysDelta: Math.abs(diff) };
      if (diff === 0) return { rank: 1, kind: 'due_today', daysDelta: 0 };
      if (diff <= 3) return { rank: 2, kind: 'due_soon', daysDelta: diff };
    }
  }
  return { rank: 3, kind: 'normal', daysDelta: 0 };
}

export function formatDailyCompletedBadge(
  task: WorkTask,
  refDateIso: string
): {
  label: string;
  zaloLabel: string;
  tone: 'emerald' | 'rose' | 'amber';
} {
  const doneDate = toVietnamIsoDate(task.completedAt) || refDateIso;
  const targetDate = toVietnamIsoDate(task.targetDate);
  if (targetDate && doneDate > targetDate) {
    const lateDays = Math.max(1, diffIsoDays(targetDate, doneDate) ?? 1);
    return {
      label: `✓ Hoàn thành (Quá hạn ${lateDays} ngày · Xong: ${formatDisplayDate(doneDate)})`,
      zaloLabel: `Trễ ${lateDays} ngày`,
      tone: 'amber',
    };
  }
  return {
    label: '✓ Hoàn thành đúng hạn',
    zaloLabel: 'Đúng hạn',
    tone: 'emerald',
  };
}

export function formatTaskTimelinessBadgeText(
  task: WorkTask,
  refDateIso: string
): {
  label: string;
  tone: 'emerald' | 'rose' | 'amber' | 'blue' | 'slate';
} {
  const normalizedTask: WorkTask =
    task.completedAt && !ISO_DATE_RE.test(task.completedAt)
      ? { ...task, completedAt: toVietnamIsoDate(task.completedAt) }
      : task;
  const timeliness = getTaskCompletionTimeliness(normalizedTask, refDateIso);
  if (timeliness.kind === 'completed_late') {
    return {
      label: `Quá hạn ${timeliness.lateDays} ngày · Xong: ${formatDisplayDate(timeliness.completedAt)}`,
      tone: 'rose',
    };
  }
  if (timeliness.kind === 'completed_on_time') {
    return {
      label: `Đúng hạn · Xong: ${formatDisplayDate(timeliness.completedAt)}`,
      tone: 'emerald',
    };
  }
  if (timeliness.kind === 'overdue_active') {
    return {
      label: `Quá hạn ${timeliness.overdueDays} ngày`,
      tone: 'rose',
    };
  }
  if (task.status === 'Hoàn thành') {
    return { label: 'Hoàn thành', tone: 'emerald' };
  }
  if (task.status === 'Tạm dừng') {
    return { label: 'Tạm dừng', tone: 'amber' };
  }
  return { label: `Đang làm (${clampProgress(task.progress)}%)`, tone: 'blue' };
}

// =============================================================================
// Daily Report Builder
// =============================================================================

export function buildDailyReportData(params: {
  dateIso: string;
  tasks: WorkTask[];
  machines: MachineProject[];
  incidents: IncidentEntry[];
  overtimeEntries: OvertimeEntry[];
  filters: ReportSharedFilters;
  todayIso?: string;
}): DailyReportData {
  const dateIso =
    toVietnamIsoDate(params.dateIso) ||
    toVietnamIsoDate(params.todayIso) ||
    getTodayVietnamIsoDate();
  const tomorrowIso = shiftIsoDate(dateIso, 1);

  const filteredTasks = filterTasksForReport(
    params.tasks,
    params.machines,
    params.filters,
    dateIso
  );
  const filteredIncidents = filterIncidentsForReport(
    params.incidents,
    params.machines,
    params.filters
  );
  const overtimeInDay = params.overtimeEntries.filter((ot) => {
    if (toVietnamIsoDate(ot.date) !== dateIso) return false;
    if (params.filters.assigneeId !== 'all' && ot.memberId !== params.filters.assigneeId) {
      return false;
    }
    if (params.filters.teamGroup !== 'all') {
      const tag = detectGroupTag(`${ot.content} ${ot.notes}`);
      if (!matchesGroupFilter(tag, params.filters.teamGroup)) return false;
    }
    return true;
  });

  const incidentsInDay = filteredIncidents.filter(
    (inc) => toVietnamIsoDate(inc.occurredAt) === dateIso
  );

  // Block 1: Strictly tasks marked Hoàn thành with actual completed date == selectedDate (VN tz)
  const completedTodayList = filteredTasks
    .filter((t) => {
      if (t.status !== 'Hoàn thành') return false;
      const doneDate = toVietnamIsoDate(t.completedAt);
      return Boolean(doneDate) && doneDate === dateIso;
    })
    .sort((a, b) => {
      const aLate = formatDailyCompletedBadge(a, dateIso).tone === 'amber' ? 1 : 0;
      const bLate = formatDailyCompletedBadge(b, dateIso).tone === 'amber' ? 1 : 0;
      if (aLate !== bLate) return aLate - bLate;
      return (a.targetDate || '9999-99-99').localeCompare(b.targetDate || '9999-99-99');
    });

  // Block 2: All active 'Đang thực hiện' tasks as of selectedDate (< 100%, including overdue)
  const inProgressList = filteredTasks
    .filter((t) => {
      if (t.status !== 'Đang thực hiện') return false;
      if (clampProgress(t.progress) >= 100) return false;
      const created = toVietnamIsoDate(t.createdAt);
      if (created && created > dateIso) return false;
      return true;
    })
    .sort((a, b) => {
      const pa = getDailyInProgressPriority(a, dateIso);
      const pb = getDailyInProgressPriority(b, dateIso);
      if (pa.rank !== pb.rank) return pa.rank - pb.rank;
      const aTarget = toVietnamIsoDate(a.targetDate) || '9999-99-99';
      const bTarget = toVietnamIsoDate(b.targetDate) || '9999-99-99';
      if (aTarget !== bTarget) return aTarget.localeCompare(bTarget);
      return clampProgress(b.progress) - clampProgress(a.progress);
    });

  const overdueInProgress = inProgressList.filter(
    (t) => getDailyInProgressPriority(t, dateIso).kind === 'overdue'
  ).length;
  const overdueTasks = filteredTasks.filter((t) => isTaskOverdue(t, dateIso));

  const overtimeHoursToday = roundHours(
    overtimeInDay.reduce((sum, ot) => sum + (Number.isFinite(ot.hours) ? ot.hours : 0), 0)
  );

  return {
    dateIso,
    tomorrowIso,
    kpi: {
      completedToday: completedTodayList.length,
      inProgress: inProgressList.length,
      overdueInProgress,
      overdue: overdueTasks.length,
      incidentsToday: incidentsInDay.length,
      overtimeHoursToday,
    },
    completedTodayList,
    inProgressList,
    todayResults: completedTodayList,
    tomorrowAndBacklog: inProgressList,
    incidentsInDay,
    overtimeInDay,
  };
}

// =============================================================================
// Weekly & Monthly Report Builder
// =============================================================================

function isDateInRange(iso: string, startIso: string, endIso: string): boolean {
  const norm = toVietnamIsoDate(iso);
  return Boolean(norm) && norm >= startIso && norm <= endIso;
}

export function buildPeriodReportData(params: {
  mode: 'weekly' | 'monthly';
  startIso: string;
  endIso: string;
  label: string;
  tasks: WorkTask[];
  machines: MachineProject[];
  incidents: IncidentEntry[];
  overtimeEntries: OvertimeEntry[];
  members: TeamMember[];
  filters: ReportSharedFilters;
  todayIso?: string;
}): PeriodReportData {
  const refDateIso = params.todayIso ?? getTodayIsoDate();
  const { startIso, endIso, mode, label } = params;

  const filteredTasks = filterTasksForReport(
    params.tasks,
    params.machines,
    params.filters,
    refDateIso
  );
  const filteredIncidents = filterIncidentsForReport(
    params.incidents,
    params.machines,
    params.filters
  );

  const tasksInPeriod = filteredTasks.filter((t) => {
    const doneDate = getEffectiveCompletedDate(t);
    return (
      isDateInRange(t.targetDate, startIso, endIso) ||
      isDateInRange(t.createdAt, startIso, endIso) ||
      isDateInRange(doneDate, startIso, endIso)
    );
  });

  tasksInPeriod.sort((a, b) => {
    const rank = (t: WorkTask) => {
      if (isTaskOverdue(t, refDateIso)) return 0;
      if (isTaskCompletedLate(t)) return 1;
      if (t.status === 'Đang thực hiện') return 2;
      if (t.status === 'Tạm dừng') return 3;
      return 4;
    };
    return (
      rank(a) - rank(b) ||
      (a.targetDate || '9999-99-99').localeCompare(b.targetDate || '9999-99-99')
    );
  });

  const carryOverTasks = filteredTasks
    .filter((t) => {
      if (t.status === 'Hoàn thành') return false;
      return ISO_DATE_RE.test(t.targetDate)
        ? t.targetDate <= endIso
        : t.createdAt <= endIso;
    })
    .sort((a, b) =>
      (a.targetDate || '9999-99-99').localeCompare(b.targetDate || '9999-99-99')
    );

  const incidentsInPeriod = filteredIncidents.filter((inc) =>
    isDateInRange(getIncidentDateIso(inc), startIso, endIso)
  );

  const overtimeInPeriod = params.overtimeEntries.filter((ot) => {
    if (!isDateInRange(ot.date, startIso, endIso)) return false;
    if (params.filters.assigneeId !== 'all' && ot.memberId !== params.filters.assigneeId) {
      return false;
    }
    if (params.filters.teamGroup !== 'all') {
      const tag = detectGroupTag(`${ot.content} ${ot.notes}`);
      if (!matchesGroupFilter(tag, params.filters.teamGroup)) return false;
    }
    return true;
  });

  const completedTasksList = tasksInPeriod.filter((t) => t.status === 'Hoàn thành');
  const completedLateCount = completedTasksList.filter((t) =>
    isTaskCompletedLate(t)
  ).length;
  const onTimeCompleted = completedTasksList.length - completedLateCount;
  const activeOverdueCount = tasksInPeriod.filter((t) =>
    isTaskOverdue(t, refDateIso)
  ).length;
  const onTimeRatePct =
    completedTasksList.length > 0
      ? Math.round((onTimeCompleted / completedTasksList.length) * 100)
      : 0;

  const totalOvertimeHours = roundHours(
    overtimeInPeriod.reduce(
      (sum, ot) => sum + (Number.isFinite(ot.hours) ? ot.hours : 0),
      0
    )
  );

  // Trend series: daily for Weekly, weekly buckets for Monthly
  const trendSeries: TrendBucket[] =
    mode === 'weekly'
      ? getDaysInRange(startIso, endIso).map((dayIso) => {
          const planned = tasksInPeriod.filter((t) => t.targetDate === dayIso).length;
          const completed = tasksInPeriod.filter(
            (t) => getEffectiveCompletedDate(t) === dayIso
          ).length;
          return {
            key: dayIso,
            label: getShortWeekdayVi(dayIso),
            planned,
            completed,
            rangeLabel: formatDisplayDate(dayIso),
          };
        })
      : getWeeksCoveringMonth(startIso, endIso).map((wk) => {
          const planned = tasksInPeriod.filter((t) =>
            isDateInRange(t.targetDate, wk.startIso, wk.endIso)
          ).length;
          const completed = tasksInPeriod.filter((t) =>
            isDateInRange(getEffectiveCompletedDate(t), wk.startIso, wk.endIso)
          ).length;
          return {
            key: `wk-${wk.index}`,
            label: wk.label,
            planned,
            completed,
            rangeLabel: `${formatDisplayDate(wk.startIso)} - ${formatDisplayDate(wk.endIso)}`,
          };
        });

  // Donut: 4 exact buckets (Hoàn thành xanh lá, Đang làm xanh dương, Quá hạn đỏ, Tạm dừng cam)
  const completedCount = completedTasksList.length;
  const overdueCount = activeOverdueCount;
  const inProgressCount = tasksInPeriod.filter(
    (t) => t.status === 'Đang thực hiện' && !isTaskOverdue(t, refDateIso)
  ).length;
  const pausedCount = tasksInPeriod.filter(
    (t) => t.status === 'Tạm dừng' && !isTaskOverdue(t, refDateIso)
  ).length;

  const statusDonut: StatusDonutSlice[] = [
    { key: 'completed', name: 'Hoàn thành', value: completedCount, color: '#16A34A' },
    { key: 'in_progress', name: 'Đang làm', value: inProgressCount, color: '#2563EB' },
    { key: 'overdue', name: 'Quá hạn', value: overdueCount, color: '#DC2626' },
    { key: 'paused', name: 'Tạm dừng', value: pausedCount, color: '#EA580C' },
  ];

  // Member workload horizontal bar chart
  const memberWorkloadMap = new Map<string, MemberWorkloadItem>();
  for (const m of params.members) {
    memberWorkloadMap.set(m.id, {
      memberId: m.id,
      name: m.name,
      shortName: getShortMemberName(m.name),
      total: 0,
      completed: 0,
      inProgress: 0,
      overdue: 0,
      paused: 0,
    });
  }

  for (const task of tasksInPeriod) {
    const assigned = getTaskAssignees(task, params.members);
    const ids = assigned.length > 0 ? assigned.map((a) => a.id) : [task.assigneeId].filter(Boolean);
    const isOv = isTaskOverdue(task, refDateIso);
    for (const id of ids) {
      let item = memberWorkloadMap.get(id);
      if (!item) {
        item = {
          memberId: id,
          name: 'Chưa phân công',
          shortName: 'Chưa rõ',
          total: 0,
          completed: 0,
          inProgress: 0,
          overdue: 0,
          paused: 0,
        };
        memberWorkloadMap.set(id, item);
      }
      item.total += 1;
      if (task.status === 'Hoàn thành') item.completed += 1;
      else if (isOv) item.overdue += 1;
      else if (task.status === 'Tạm dừng') item.paused += 1;
      else item.inProgress += 1;
    }
  }

  const memberWorkload = Array.from(memberWorkloadMap.values())
    .filter((m) => m.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'vi'));

  return {
    mode,
    startIso,
    endIso,
    label,
    kpi: {
      totalTasks: tasksInPeriod.length,
      completedTasks: completedTasksList.length,
      onTimeCompleted,
      onTimeRatePct,
      activeOverdueCount,
      completedLateCount,
      lateOrOverdueTotal: activeOverdueCount + completedLateCount,
      totalOvertimeHours,
      totalIncidents: incidentsInPeriod.length,
    },
    tasksInPeriod,
    carryOverTasks,
    incidentsInPeriod,
    overtimeInPeriod,
    trendSeries,
    statusDonut,
    memberWorkload,
  };
}

// =============================================================================
// By Project (6-Stage Matrix + Cards) Builder
// =============================================================================

const SHORT_STAGE_LABELS: Record<MachineStageKey, string> = {
  stage1: 'Concept',
  stage2: 'Thiết kế',
  stage3: 'Gia công·VT',
  stage4: 'Lắp ráp·PLC',
  stage5: 'Chạy thử',
  stage6: 'Bàn giao',
};

export function buildProjectProgressData(params: {
  machines: MachineProject[];
  tasks: WorkTask[];
  incidents: IncidentEntry[];
  materials: MaterialItem[];
  members: TeamMember[];
  filters: ReportSharedFilters;
  todayIso?: string;
}): ProjectProgressCardData[] {
  const refDateIso = params.todayIso ?? getTodayIsoDate();
  const memberById = new Map(params.members.map((m) => [m.id, m]));

  const filteredMachines = params.machines.filter((m) => {
    if (params.filters.projectId !== 'all' && m.id !== params.filters.projectId) {
      return false;
    }
    if (params.filters.teamGroup !== 'all') {
      const tag = getMachineGroupTag(m);
      if (!matchesGroupFilter(tag, params.filters.teamGroup)) return false;
    }
    return true;
  });

  const rows: ProjectProgressCardData[] = [];
  for (const machine of filteredMachines) {
    const linkedAllTasks = params.tasks.filter((t) =>
      isRecordLinkedToMachine(machine, t.machineId, '')
    );
    const linkedTasks = linkedAllTasks.filter((t) => {
      if (params.filters.assigneeId !== 'all' && !isTaskAssignedTo(t, params.filters.assigneeId)) {
        return false;
      }
      if (!matchesTaskStatusFilter(t, params.filters.status, refDateIso)) {
        return false;
      }
      return true;
    });

    // If assignee or status filter is active, hide machines with zero matching tasks
    if (
      (params.filters.assigneeId !== 'all' || params.filters.status !== 'all') &&
      linkedTasks.length === 0
    ) {
      continue;
    }

    const linkedMaterials = params.materials.filter((mat) =>
      isRecordLinkedToMachine(machine, mat.machineId, mat.projectName)
    );
    const linkedIncidents = params.incidents
      .filter((inc) => isRecordLinkedToMachine(machine, inc.machineId, inc.machineName))
      .sort((a, b) => (b.occurredAt || '').localeCompare(a.occurredAt || ''));

    const inferredStages = inferMachineSixStages(
      machine,
      linkedAllTasks,
      linkedMaterials
    );
    const stages: ProjectStageSummaryItem[] = SIX_STAGE_DEFS.map((def) => ({
      key: def.key,
      code: def.code,
      shortLabel: SHORT_STAGE_LABELS[def.key],
      labelVi: def.labelVi,
      progress: clampProgress(inferredStages[def.key].progress),
    }));
    const overallProgress = Math.round(
      stages.reduce((sum, s) => sum + s.progress, 0) / stages.length
    );

    const completedTasks = linkedTasks.filter((t) => t.status === 'Hoàn thành');
    const completedLate = completedTasks.filter((t) => isTaskCompletedLate(t)).length;
    const completedOnTime = completedTasks.length - completedLate;
    const activeOverdue = linkedTasks.filter((t) => isTaskOverdue(t, refDateIso)).length;
    const inProgress = linkedTasks.filter((t) => t.status === 'Đang thực hiện').length;
    const paused = linkedTasks.filter((t) => t.status === 'Tạm dừng').length;
    const openIncidentsCount = linkedIncidents.filter(
      (i) => i.status !== 'Đã khắc phục'
    ).length;

    // Determine primary owners by task frequency
    const freq = new Map<string, number>();
    for (const t of linkedAllTasks) {
      const ids =
        Array.isArray(t.assigneeIds) && t.assigneeIds.length > 0
          ? t.assigneeIds
          : t.assigneeId
            ? [t.assigneeId]
            : [];
      for (const id of ids) {
        freq.set(id, (freq.get(id) ?? 0) + 1);
      }
    }
    const primaryOwners = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id]) => memberById.get(id))
      .filter((m): m is TeamMember => Boolean(m));

    const sortedTasks = [...linkedTasks].sort((a, b) => {
      const rank = (t: WorkTask) => {
        if (isTaskOverdue(t, refDateIso)) return 0;
        if (t.status === 'Đang thực hiện') return 1;
        if (t.status === 'Tạm dừng') return 2;
        if (isTaskCompletedLate(t)) return 3;
        return 4;
      };
      return (
        rank(a) - rank(b) ||
        (a.targetDate || '9999-99-99').localeCompare(b.targetDate || '9999-99-99')
      );
    });

    rows.push({
      machine,
      groupTag: getMachineGroupTag(machine),
      overallProgress,
      stages,
      tasks: sortedTasks,
      incidents: linkedIncidents,
      primaryOwners,
      stats: {
        totalTasks: linkedTasks.length,
        completedOnTime,
        completedLate,
        activeOverdue,
        inProgress,
        paused,
        incidentsCount: linkedIncidents.length,
        openIncidentsCount,
      },
    });
  }

  return rows.sort((a, b) => {
    const statusRank = (s: MachineProject['status']) => {
      if (s === 'Đang triển khai') return 0;
      if (s === 'Chạy thử FAT/SAT') return 1;
      if (s === 'Đã bàn giao') return 2;
      return 3;
    };
    return (
      statusRank(a.machine.status) - statusRank(b.machine.status) ||
      b.stats.activeOverdue - a.stats.activeOverdue ||
      a.machine.code.localeCompare(b.machine.code, 'vi')
    );
  });
}

// =============================================================================
// Zalo / Text Summary Generator
// =============================================================================

function formatTaskBullet(
  task: WorkTask,
  members: TeamMember[],
  machines: MachineProject[],
  refDateIso: string
): string {
  const assignees = getTaskAssignees(task, members)
    .map((m) => getShortMemberName(m.name))
    .join(', ');
  const mac = findMachineForRecord(machines, task.machineId, '');
  const prefix = mac ? `[${mac.code}] ` : '';
  const timeliness = formatTaskTimelinessBadgeText(task, refDateIso);
  return `• ${prefix}${task.mainContent}${assignees ? ` (${assignees})` : ''} — ${timeliness.label}`;
}

export function buildZaloSummaryText(params: {
  mode: ReportTabMode;
  daily?: DailyReportData;
  period?: PeriodReportData;
  projects?: ProjectProgressCardData[];
  members: TeamMember[];
  machines: MachineProject[];
  filters: ReportSharedFilters;
  todayIso?: string;
  includeAssignee?: boolean;
}): string {
  const refDate = params.todayIso ?? getTodayIsoDate();
  const shouldIncludeAssignee = params.includeAssignee !== false;
  const filterNote =
    params.filters.teamGroup !== 'all' ? ` | Nhóm: ${params.filters.teamGroup}` : '';

  if (params.mode === 'daily' && params.daily) {
    const d = params.daily;
    const formatShortDayMonth = (iso: string) => {
      const norm = toVietnamIsoDate(iso);
      if (!norm) return '';
      return `${norm.slice(8, 10)}/${norm.slice(5, 7)}`;
    };

    const lines = [
      `📅 BÁO CÁO CÔNG VIỆC NGÀY ${formatDisplayDate(d.dateIso)}${filterNote}`,
      `────────────────────`,
      `✅ ĐÃ HOÀN THÀNH TRONG NGÀY (${d.completedTodayList.length} việc):`,
    ];

    if (d.completedTodayList.length === 0) {
      lines.push('• Chưa có công việc hoàn thành trong ngày.');
    } else {
      for (const t of d.completedTodayList) {
        const mac = findMachineForRecord(params.machines, t.machineId, '');
        const machineLabel = mac ? `${mac.code}${mac.name ? `/${mac.name}` : ''}` : 'Chung';
        const assignees = shouldIncludeAssignee
          ? getTaskAssignees(t, params.members)
              .map((m) => getShortMemberName(m.name))
              .join(', ')
          : '';
        const badge = formatDailyCompletedBadge(t, d.dateIso);
        lines.push(
          `• ${machineLabel} - ${t.mainContent}${assignees ? ` (${assignees})` : ''} [${badge.zaloLabel}]`
        );
      }
    }

    lines.push('', `🔄 ĐANG THỰC HIỆN (${d.inProgressList.length} việc):`);
    if (d.inProgressList.length === 0) {
      lines.push('• Không có công việc đang thực hiện.');
    } else {
      for (const t of d.inProgressList) {
        const mac = findMachineForRecord(params.machines, t.machineId, '');
        const machineLabel = mac ? `${mac.code}${mac.name ? `/${mac.name}` : ''}` : 'Chung';
        const assignees = shouldIncludeAssignee
          ? getTaskAssignees(t, params.members)
              .map((m) => getShortMemberName(m.name))
              .join(', ')
          : '';
        const priority = getDailyInProgressPriority(t, d.dateIso);
        const dueShort = formatShortDayMonth(t.targetDate);
        const metaParts: string[] = [];
        if (dueShort) metaParts.push(`Hạn: ${dueShort}`);
        if (priority.kind === 'overdue') {
          metaParts.push(`Quá hạn ${priority.daysDelta} ngày`);
        } else if (priority.kind === 'due_today') {
          metaParts.push('Hạn hôm nay');
        }
        const metaTag = metaParts.length > 0 ? ` [${metaParts.join(' | ')}]` : '';
        lines.push(
          `• ${machineLabel} - ${t.mainContent} - Tiến độ ${clampProgress(t.progress)}%${assignees ? ` (${assignees})` : ''}${metaTag}`
        );
      }
    }

    const summaryParts: string[] = [];
    if (d.incidentsInDay.length > 0) {
      const critCount = d.incidentsInDay.filter(
        (i) => getIncidentSeverity(i) === 'critical'
      ).length;
      const topDesc = d.incidentsInDay
        .slice(0, 2)
        .map((i) => i.description)
        .join('; ');
      summaryParts.push(
        `${d.incidentsInDay.length} sự cố${critCount > 0 ? ` (${critCount} nghiêm trọng)` : ''}: ${topDesc}`
      );
    }
    if (d.kpi.overtimeHoursToday > 0) {
      summaryParts.push(
        `Tăng ca ${d.kpi.overtimeHoursToday}h (${d.overtimeInDay.length} lượt)`
      );
    }
    if (summaryParts.length > 0) {
      lines.push('', `⚠️ Sự cố / Tăng ca: ${summaryParts.join(' | ')}`);
    } else {
      lines.push('', `⚠️ Sự cố / Tăng ca: Không có phát sinh.`);
    }

    return lines.join('\n');
  }

  if ((params.mode === 'weekly' || params.mode === 'monthly') && params.period) {
    const p = params.period;
    const title =
      params.mode === 'weekly'
        ? `📊 BÁO CÁO TUẦN — ${p.label}`
        : `📊 BÁO CÁO THÁNG — ${p.label}`;
    const completed = p.tasksInPeriod.filter((t) => t.status === 'Hoàn thành');
    const lateOrOverdue = p.tasksInPeriod.filter(
      (t) => isTaskOverdue(t, refDate) || isTaskCompletedLate(t)
    );
    const lines = [
      `${title}${filterNote}`,
      `────────────────────`,
      `📌 Tổng hạng mục phát sinh: ${p.kpi.totalTasks}`,
      `✅ Hoàn thành: ${p.kpi.completedTasks} | Đúng hạn: ${p.kpi.onTimeRatePct}% (${p.kpi.onTimeCompleted}/${p.kpi.completedTasks})`,
      `⚠️ Quá hạn / Hoàn thành trễ: ${p.kpi.lateOrOverdueTotal} (${p.kpi.activeOverdueCount} đang trễ, ${p.kpi.completedLateCount} xong trễ)`,
      `⏱️ Tổng tăng ca: ${p.kpi.totalOvertimeHours}h | 🚨 Sự cố: ${p.kpi.totalIncidents}`,
    ];

    lines.push('', `1️⃣ VIỆC ĐÃ HOÀN THÀNH (${completed.length}):`);
    if (completed.length === 0) {
      lines.push('• Chưa có công việc hoàn thành trong kỳ.');
    } else {
      for (const t of completed.slice(0, 8)) {
        lines.push(formatTaskBullet(t, params.members, params.machines, refDate));
      }
      if (completed.length > 8) {
        lines.push(`• ... và ${completed.length - 8} việc hoàn thành khác.`);
      }
    }

    lines.push('', `2️⃣ VIỆC QUÁ HẠN / HOÀN THÀNH TRỄ (${lateOrOverdue.length}):`);
    if (lateOrOverdue.length === 0) {
      lines.push('• Không có hạng mục quá hạn/trễ hạn.');
    } else {
      for (const t of lateOrOverdue.slice(0, 8)) {
        lines.push(formatTaskBullet(t, params.members, params.machines, refDate));
      }
    }

    lines.push('', `3️⃣ TỒN ĐỌNG CHUYỂN KỲ SAU (${p.carryOverTasks.length}):`);
    if (p.carryOverTasks.length === 0) {
      lines.push('• Không có việc tồn chuyển kỳ sau.');
    } else {
      for (const t of p.carryOverTasks.slice(0, 6)) {
        lines.push(formatTaskBullet(t, params.members, params.machines, refDate));
      }
    }

    if (p.incidentsInPeriod.length > 0) {
      lines.push('', `🚨 SỰ CỐ TRONG KỲ (${p.incidentsInPeriod.length}):`);
      for (const inc of p.incidentsInPeriod.slice(0, 5)) {
        lines.push(`• ${inc.description} (${inc.machineName || 'Chưa rõ máy'}) — ${inc.status}`);
      }
    }
    return lines.join('\n');
  }

  // Project Progress mode
  const projects = params.projects ?? [];
  const avgPct =
    projects.length > 0
      ? Math.round(projects.reduce((s, p) => s + p.overallProgress, 0) / projects.length)
      : 0;
  const totalOverdue = projects.reduce((s, p) => s + p.stats.activeOverdue, 0);
  const lines = [
    `🏭 TIẾN ĐỘ THEO DỰ ÁN / MÁY${filterNote}`,
    `Ngày cập nhật: ${formatDisplayDate(refDate)}`,
    `────────────────────`,
    `📦 Số dự án: ${projects.length} | Tiến độ TB: ${avgPct}% | Việc quá hạn: ${totalOverdue}`,
    '',
  ];
  for (const proj of projects.slice(0, 12)) {
    const overdueTag = proj.stats.activeOverdue > 0 ? ` | ⚠️ ${proj.stats.activeOverdue} trễ` : '';
    lines.push(
      `• [${proj.machine.code}] ${proj.machine.name} — ${proj.overallProgress}% (${proj.machine.status}${overdueTag})`
    );
  }
  if (projects.length > 12) {
    lines.push(`• ... và ${projects.length - 12} dự án khác.`);
  }
  return lines.join('\n');
}

// =============================================================================
// ExcelJS Exporter (.xlsx)
// =============================================================================

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF143A66' },
};

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFEEF4FA' },
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = { name: 'Times New Roman', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });
  row.height = 26;
}

function appendTasksWorksheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  title: string,
  tasks: WorkTask[],
  members: TeamMember[],
  machines: MachineProject[],
  refDateIso: string,
  includeAssignee = true
) {
  const ws = workbook.addWorksheet(sheetName.slice(0, 31), {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const colDefs: Array<{ key: string; width: number; header: string; align: 'center' | 'left' }> = [
    { key: 'stt', width: 6, header: 'STT', align: 'center' },
    { key: 'machine', width: 22, header: 'Máy / Dự án', align: 'left' },
    { key: 'line', width: 14, header: 'LINE', align: 'center' },
    { key: 'main', width: includeAssignee ? 34 : 40, header: 'Hạng mục chính', align: 'left' },
    { key: 'detail', width: includeAssignee ? 34 : 38, header: 'Chi tiết công việc', align: 'left' },
    ...(includeAssignee
      ? [{ key: 'assignee', width: 20, header: 'Người đảm nhận', align: 'left' as const }]
      : []),
    { key: 'created', width: 13, header: 'Ngày tạo', align: 'center' },
    { key: 'target', width: 13, header: 'Hạn HT', align: 'center' },
    { key: 'completed', width: 13, header: 'Ngày xong', align: 'center' },
    { key: 'progress', width: 10, header: 'Tiến độ', align: 'center' },
    { key: 'status', width: 34, header: 'Trạng thái / Đánh giá hạn', align: 'left' },
  ];
  ws.columns = colDefs.map((c) => ({ key: c.key, width: c.width }));

  ws.mergeCells(1, 1, 1, colDefs.length);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: 'Times New Roman', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  const hdr = ws.addRow(colDefs.map((c) => c.header));
  styleHeaderRow(hdr);

  tasks.forEach((task, idx) => {
    const mac = findMachineForRecord(machines, task.machineId, '');
    const assignees = includeAssignee
      ? getTaskAssignees(task, members).map((m) => m.name).join(', ')
      : '';
    const badge =
      task.status === 'Hoàn thành'
        ? formatDailyCompletedBadge(task, refDateIso)
        : formatTaskTimelinessBadgeText(task, refDateIso);
    const doneDate = toVietnamIsoDate(task.completedAt);
    const valByKey: Record<string, string | number> = {
      stt: idx + 1,
      machine: mac ? `${mac.code} - ${mac.name}` : '-',
      line: mac?.line || '-',
      main: task.mainContent,
      detail: task.detailContent || '',
      assignee: assignees || '-',
      created: task.createdAt ? formatDisplayDate(task.createdAt) : '-',
      target: task.targetDate ? formatDisplayDate(task.targetDate) : '-',
      completed: doneDate ? formatDisplayDate(doneDate) : '-',
      progress: `${clampProgress(task.progress)}%`,
      status: badge.label,
    };
    const row = ws.addRow(colDefs.map((c) => valByKey[c.key]));
    row.eachCell((cell, colNumber) => {
      const colDef = colDefs[colNumber - 1];
      const isStatusCol = colDef?.key === 'status';
      cell.font = {
        name: 'Times New Roman',
        size: 10,
        color:
          isStatusCol && badge.tone === 'rose'
            ? { argb: 'FFB91C1C' }
            : isStatusCol && badge.tone === 'amber'
              ? { argb: 'FFB45309' }
              : isStatusCol && badge.tone === 'emerald'
                ? { argb: 'FF15803D' }
                : { argb: 'FF0F172A' },
      };
      cell.alignment = {
        horizontal: colDef?.align ?? 'left',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = THIN_BORDER;
    });
  });
}

export function formatProgressReportFilename(
  mode: 'daily' | 'weekly' | 'monthly',
  startOrDateIso: string,
  ext: 'xlsx' | 'pptx'
): string {
  if (mode === 'daily') {
    const dayIso = toVietnamIsoDate(startOrDateIso) || startOrDateIso;
    return `AUTO1-bao-cao-ngay-${dayIso}.${ext}`;
  }
  if (mode === 'weekly') {
    const wk = getWeekRangeForDate(startOrDateIso);
    const weekStr = String(wk.week).padStart(2, '0');
    return `AUTO1-bao-cao-tuan-W${weekStr}-${wk.startIso}.${ext}`;
  }
  const monthIso = (toVietnamIsoDate(startOrDateIso) || startOrDateIso).slice(0, 7);
  return `AUTO1-bao-cao-thang-${monthIso}.${ext}`;
}

const DAILY_NAVY_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF1E3A8A' },
};

const DAILY_GREEN_BANNER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFDCFCE7' },
};

const DAILY_GREEN_HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF166534' },
};

const DAILY_BLUE_BANNER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFDBEAFE' },
};

const DAILY_ZEBRA_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};

const DAILY_FONT = 'Times New Roman';

function estimateWrappedRowHeight(
  cells: Array<{ text: string; width: number }>,
  minHeight = 22
): number {
  let maxLines = 1;
  for (const { text, width } of cells) {
    if (!text) continue;
    const charsPerLine = Math.max(8, Math.floor(width * 1.05));
    const paragraphs = text.split('\n');
    let lines = 0;
    for (const p of paragraphs) {
      lines += Math.max(1, Math.ceil(p.length / charsPerLine));
    }
    if (lines > maxLines) maxLines = lines;
  }
  return Math.max(minHeight, maxLines * 14.5 + 8);
}

function getDailyTaskColumns(includeAssignee: boolean) {
  return [
    { key: 'stt', width: 6, header: 'STT', align: 'center' as const },
    { key: 'machine', width: includeAssignee ? 21 : 22, header: 'Máy / Dự án', align: 'left' as const },
    { key: 'line', width: includeAssignee ? 13 : 14, header: 'LINE', align: 'center' as const },
    { key: 'main', width: includeAssignee ? 32 : 38, header: 'Hạng mục chính', align: 'left' as const },
    { key: 'detail', width: includeAssignee ? 32 : 36, header: 'Chi tiết công việc', align: 'left' as const },
    ...(includeAssignee
      ? [{ key: 'assignee', width: 19, header: 'Người đảm nhận', align: 'left' as const }]
      : []),
    { key: 'created', width: includeAssignee ? 12 : 13, header: 'Ngày tạo', align: 'center' as const },
    { key: 'target', width: includeAssignee ? 12 : 13, header: 'Hạn HT', align: 'center' as const },
    { key: 'completed', width: includeAssignee ? 12 : 13, header: 'Ngày xong', align: 'center' as const },
    { key: 'progress', width: 10, header: 'Tiến độ', align: 'center' as const },
    { key: 'status', width: includeAssignee ? 30 : 32, header: 'Trạng thái / Đánh giá hạn', align: 'left' as const },
  ];
}

function styleRangeBorder(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  startCol: number,
  endCol: number,
  border: Partial<ExcelJS.Borders> = THIN_BORDER
) {
  for (let c = startCol; c <= endCol; c += 1) {
    ws.getCell(rowIdx, c).border = border;
  }
}

export function buildDailySingleSheetWorkbook(params: {
  daily: DailyReportData;
  members: TeamMember[];
  machines: MachineProject[];
  filters: ReportSharedFilters;
  refDate: string;
  includeAssignee: boolean;
}): ExcelJS.Workbook {
  const { daily: d, members, machines, filters, refDate, includeAssignee } = params;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TỰ ĐỘNG HOÁ - AUTO 1';
  workbook.created = new Date();

  const colDefs = getDailyTaskColumns(includeAssignee);
  const totalCols = colDefs.length;

  const ws = workbook.addWorksheet('BaoCao_Ngay', {
    views: [{ showGridLines: true }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.4,
        bottom: 0.4,
        header: 0.2,
        footer: 0.2,
      },
    },
  });
  ws.columns = colDefs.map((c) => ({ key: c.key, width: c.width }));

  let curRow = 1;

  // --- PHẦN 1: TIÊU ĐỀ & TỔNG QUAN KPI ---
  ws.mergeCells(curRow, 1, curRow, totalCols);
  const titleCell = ws.getCell(curRow, 1);
  titleCell.value = `BÁO CÁO CÔNG VIỆC NGÀY ${formatDisplayDate(d.dateIso)}`;
  titleCell.font = { name: DAILY_FONT, size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  titleCell.fill = DAILY_NAVY_FILL;
  styleRangeBorder(ws, curRow, 1, totalCols, {
    top: { style: 'medium', color: { argb: 'FF1E3A8A' } },
    left: { style: 'medium', color: { argb: 'FF1E3A8A' } },
    right: { style: 'medium', color: { argb: 'FF1E3A8A' } },
  });
  ws.getRow(curRow).height = 34;
  curRow += 1;

  ws.mergeCells(curRow, 1, curRow, totalCols);
  const subCell = ws.getCell(curRow, 1);
  const groupLabel = filters.teamGroup === 'all' ? 'Tất cả' : filters.teamGroup;
  const statusLabel = filters.status === 'all' ? 'Tất cả' : filters.status;
  subCell.value = `Ngày xuất: ${formatDisplayDate(refDate)}   |   Nhóm: ${groupLabel}   |   Trạng thái: ${statusLabel}`;
  subCell.font = { name: DAILY_FONT, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  subCell.fill = DAILY_NAVY_FILL;
  styleRangeBorder(ws, curRow, 1, totalCols, {
    left: { style: 'medium', color: { argb: 'FF1E3A8A' } },
    right: { style: 'medium', color: { argb: 'FF1E3A8A' } },
    bottom: { style: 'medium', color: { argb: 'FF1E3A8A' } },
  });
  ws.getRow(curRow).height = 24;
  curRow += 1;

  // Blank spacer before KPI summary strip
  ws.getRow(curRow).height = 10;
  curRow += 1;

  const kpiCards: Array<{
    startCol: number;
    endCol: number;
    label: string;
    value: string;
    note: string;
    accentColor: string;
    bgArgb: string;
  }> = [
    {
      startCol: 1,
      endCol: 2,
      label: 'HOÀN THÀNH TRONG NGÀY',
      value: `${d.kpi.completedToday} việc`,
      note: 'Số mục Phần 1',
      accentColor: 'FF15803D',
      bgArgb: 'FFF0FDF4',
    },
    {
      startCol: 3,
      endCol: 5,
      label: 'ĐANG THỰC HIỆN',
      value: `${d.kpi.inProgress} việc`,
      note: 'Số mục Phần 2',
      accentColor: 'FF1E3A8A',
      bgArgb: 'FFEFF6FF',
    },
    {
      startCol: 6,
      endCol: 8,
      label: 'TRONG ĐÓ QUÁ HẠN',
      value: `${d.kpi.overdueInProgress} việc`,
      note: 'Việc đang làm bị trễ hạn',
      accentColor: d.kpi.overdueInProgress > 0 ? 'FFB91C1C' : 'FF475569',
      bgArgb: d.kpi.overdueInProgress > 0 ? 'FFFEF2F2' : 'FFF8FAFC',
    },
    {
      startCol: 9,
      endCol: totalCols,
      label: 'SỰ CỐ / GIỜ TĂNG CA',
      value: `${d.kpi.incidentsToday} sự cố / ${d.kpi.overtimeHoursToday}h`,
      note: `${d.overtimeInDay.length} lượt chấm tăng ca`,
      accentColor: 'FFB45309',
      bgArgb: 'FFFFFBEB',
    },
  ];

  const kpiLabelRow = curRow;
  const kpiValRow = curRow + 1;
  const kpiNoteRow = curRow + 2;

  for (const card of kpiCards) {
    const fill: ExcelJS.Fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: card.bgArgb },
    };

    ws.mergeCells(kpiLabelRow, card.startCol, kpiLabelRow, card.endCol);
    const lblCell = ws.getCell(kpiLabelRow, card.startCol);
    lblCell.value = card.label;
    lblCell.font = { name: DAILY_FONT, size: 9.5, bold: true, color: { argb: card.accentColor } };
    lblCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    lblCell.fill = fill;
    styleRangeBorder(ws, kpiLabelRow, card.startCol, card.endCol, {
      top: { style: 'medium', color: { argb: card.accentColor } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    });

    ws.mergeCells(kpiValRow, card.startCol, kpiValRow, card.endCol);
    const valCell = ws.getCell(kpiValRow, card.startCol);
    valCell.value = card.value;
    valCell.font = { name: DAILY_FONT, size: 15, bold: true, color: { argb: card.accentColor } };
    valCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    valCell.fill = fill;
    styleRangeBorder(ws, kpiValRow, card.startCol, card.endCol, {
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    });

    ws.mergeCells(kpiNoteRow, card.startCol, kpiNoteRow, card.endCol);
    const noteCell = ws.getCell(kpiNoteRow, card.startCol);
    noteCell.value = card.note;
    noteCell.font = { name: DAILY_FONT, size: 9.5, italic: true, color: { argb: 'FF475569' } };
    noteCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    noteCell.fill = fill;
    styleRangeBorder(ws, kpiNoteRow, card.startCol, card.endCol, {
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    });
  }
  ws.getRow(kpiLabelRow).height = 20;
  ws.getRow(kpiValRow).height = 28;
  ws.getRow(kpiNoteRow).height = 18;
  curRow = kpiNoteRow + 1;

  // Helper to append a task section (Completed / In Progress)
  const appendTaskSection = (opts: {
    bannerText: string;
    bannerFill: ExcelJS.Fill;
    bannerTextColor: string;
    bannerBorderColor: string;
    headerFill: ExcelJS.Fill;
    tasks: WorkTask[];
    emptyMessage: string;
    isCompletedBlock: boolean;
  }) => {
    // 2 compact blank spacer rows between sections
    ws.getRow(curRow).height = 10;
    curRow += 1;
    ws.getRow(curRow).height = 8;
    curRow += 1;

    // Sub-header section bar
    ws.mergeCells(curRow, 1, curRow, totalCols);
    const bannerCell = ws.getCell(curRow, 1);
    bannerCell.value = opts.bannerText;
    bannerCell.font = {
      name: DAILY_FONT,
      size: 12,
      bold: true,
      color: { argb: opts.bannerTextColor },
    };
    bannerCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1, wrapText: true };
    bannerCell.fill = opts.bannerFill;
    styleRangeBorder(ws, curRow, 1, totalCols, {
      top: { style: 'medium', color: { argb: opts.bannerBorderColor } },
      left: { style: 'medium', color: { argb: opts.bannerBorderColor } },
      right: { style: 'medium', color: { argb: opts.bannerBorderColor } },
      bottom: { style: 'thin', color: { argb: opts.bannerBorderColor } },
    });
    ws.getRow(curRow).height = 26;
    curRow += 1;

    // Column header row
    const hdrRow = ws.getRow(curRow);
    colDefs.forEach((c, idx) => {
      const cell = hdrRow.getCell(idx + 1);
      cell.value = c.header;
      cell.fill = opts.headerFill;
      cell.font = { name: DAILY_FONT, size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = THIN_BORDER;
    });
    hdrRow.height = 26;
    curRow += 1;

    if (opts.tasks.length === 0) {
      ws.mergeCells(curRow, 1, curRow, totalCols);
      const emptyCell = ws.getCell(curRow, 1);
      emptyCell.value = opts.emptyMessage;
      emptyCell.font = { name: DAILY_FONT, size: 10.5, italic: true, color: { argb: 'FF64748B' } };
      emptyCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      emptyCell.fill = DAILY_ZEBRA_FILL;
      styleRangeBorder(ws, curRow, 1, totalCols, THIN_BORDER);
      ws.getRow(curRow).height = 26;
      curRow += 1;
      return;
    }

    opts.tasks.forEach((task, idx) => {
      const mac = findMachineForRecord(machines, task.machineId, '');
      const assignees = includeAssignee
        ? getTaskAssignees(task, members).map((m) => m.name).join(', ')
        : '';
      const badge = opts.isCompletedBlock
        ? formatDailyCompletedBadge(task, d.dateIso)
        : formatTaskTimelinessBadgeText(task, d.dateIso);
      const doneDate = toVietnamIsoDate(task.completedAt);
      const valByKey: Record<string, string | number> = {
        stt: idx + 1,
        machine: mac ? `${mac.code} - ${mac.name}` : '-',
        line: mac?.line || '-',
        main: task.mainContent,
        detail: task.detailContent || '',
        assignee: assignees || '-',
        created: task.createdAt ? formatDisplayDate(task.createdAt) : '-',
        target: task.targetDate ? formatDisplayDate(task.targetDate) : '-',
        completed: doneDate ? formatDisplayDate(doneDate) : '-',
        progress: `${clampProgress(task.progress)}%`,
        status: badge.label,
      };
      const row = ws.getRow(curRow);
      const isZebra = idx % 2 === 1;
      colDefs.forEach((colDef, colIdx) => {
        const cell = row.getCell(colIdx + 1);
        cell.value = valByKey[colDef.key];
        const isStatusCol = colDef.key === 'status';
        const isLineCol = colDef.key === 'line';
        cell.font = {
          name: DAILY_FONT,
          size: 10,
          bold: isLineCol || (isStatusCol && (badge.tone === 'rose' || badge.tone === 'emerald')),
          color:
            isStatusCol && badge.tone === 'rose'
              ? { argb: 'FFB91C1C' }
              : isStatusCol && badge.tone === 'amber'
                ? { argb: 'FFB45309' }
                : isStatusCol && badge.tone === 'emerald'
                  ? { argb: 'FF15803D' }
                  : { argb: 'FF0F172A' },
        };
        if (isZebra) cell.fill = DAILY_ZEBRA_FILL;
        cell.alignment = {
          horizontal: colDef.align,
          vertical: 'middle',
          wrapText: true,
        };
        cell.border = THIN_BORDER;
      });
      row.height = estimateWrappedRowHeight(
        colDefs.map((c) => ({ text: String(valByKey[c.key] ?? ''), width: c.width })),
        22
      );
      curRow += 1;
    });
  };

  // --- PHẦN 2: CÔNG VIỆC ĐÃ HOÀN THÀNH TRONG NGÀY ---
  appendTaskSection({
    bannerText: `✅ 1. CÔNG VIỆC ĐÃ HOÀN THÀNH TRONG NGÀY (${d.completedTodayList.length} việc)`,
    bannerFill: DAILY_GREEN_BANNER_FILL,
    bannerTextColor: 'FF166534',
    bannerBorderColor: 'FF16A34A',
    headerFill: DAILY_GREEN_HEADER_FILL,
    tasks: d.completedTodayList,
    emptyMessage: `Chưa có công việc hoàn thành trong ngày ${formatDisplayDate(d.dateIso)}.`,
    isCompletedBlock: true,
  });

  // --- PHẦN 3: CÔNG VIỆC ĐANG THỰC HIỆN (ưu tiên quá hạn lên đầu) ---
  const sortedInProgress = [...d.inProgressList].sort((a, b) => {
    const pa = getDailyInProgressPriority(a, d.dateIso);
    const pb = getDailyInProgressPriority(b, d.dateIso);
    if (pa.rank !== pb.rank) return pa.rank - pb.rank;
    return (a.targetDate || '9999-12-31').localeCompare(b.targetDate || '9999-12-31');
  });

  appendTaskSection({
    bannerText: `🔄 2. CÔNG VIỆC ĐANG THỰC HIỆN (${sortedInProgress.length} việc)`,
    bannerFill: DAILY_BLUE_BANNER_FILL,
    bannerTextColor: 'FF1E3A8A',
    bannerBorderColor: 'FF2563EB',
    headerFill: DAILY_NAVY_FILL,
    tasks: sortedInProgress,
    emptyMessage: `Không có công việc đang thực hiện tính đến ngày ${formatDisplayDate(d.dateIso)}.`,
    isCompletedBlock: false,
  });

  return workbook;
}

export async function exportProgressReportExcel(params: {
  mode: ReportTabMode;
  daily?: DailyReportData;
  period?: PeriodReportData;
  projects?: ProjectProgressCardData[];
  members: TeamMember[];
  machines: MachineProject[];
  filters: ReportSharedFilters;
  todayIso?: string;
  includeAssignee?: boolean;
}): Promise<string> {
  const refDate = params.todayIso ?? getTodayIsoDate();
  const shouldIncludeAssignee = params.includeAssignee !== false;

  if (params.mode === 'daily' && params.daily) {
    const filename = formatProgressReportFilename('daily', params.daily.dateIso, 'xlsx');
    const workbook = buildDailySingleSheetWorkbook({
      daily: params.daily,
      members: params.members,
      machines: params.machines,
      filters: params.filters,
      refDate,
      includeAssignee: shouldIncludeAssignee,
    });
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return filename;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TỰ ĐỘNG HOÁ - AUTO 1';
  workbook.created = new Date();

  const summary = workbook.addWorksheet('Tổng hợp KPI', {
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });
  summary.columns = [
    { width: 34 },
    { width: 24 },
    { width: 42 },
  ];

  let filename = `bao-cao-tien-do-${refDate}.xlsx`;
  let headerTitle = 'BÁO CÁO & TIẾN ĐỘ — AUTO 1';
  const kpiRows: Array<[string, string | number, string]> = [];

  if ((params.mode === 'weekly' || params.mode === 'monthly') && params.period) {
    const p = params.period;
    filename = formatProgressReportFilename(params.mode, p.startIso, 'xlsx');
    headerTitle = `BÁO CÁO ${params.mode === 'weekly' ? 'TUẦN' : 'THÁNG'} — ${p.label}`;
    kpiRows.push(
      ['Tổng hạng mục phát sinh', p.kpi.totalTasks, `${formatDisplayDate(p.startIso)} - ${formatDisplayDate(p.endIso)}`],
      ['Việc đã hoàn thành', p.kpi.completedTasks, `${p.kpi.onTimeCompleted} đúng hạn / ${p.kpi.completedLateCount} xong trễ`],
      ['Tỷ lệ hoàn thành đúng hạn', `${p.kpi.onTimeRatePct}%`, 'Tính trên các việc đã hoàn thành'],
      ['Số việc đang quá hạn', p.kpi.activeOverdueCount, 'Cần ưu tiên xử lý'],
      ['Tổng giờ tăng ca', `${p.kpi.totalOvertimeHours}h`, `${p.overtimeInPeriod.length} lượt chấm`],
      ['Sự cố phát sinh', p.kpi.totalIncidents, 'Nhật ký sự cố trong kỳ']
    );
  } else {
    const projs = params.projects ?? [];
    filename = `tien-do-du-an-${refDate}.xlsx`;
    headerTitle = `BÁO CÁO TIẾN ĐỘ THEO DỰ ÁN / MÁY (${formatDisplayDate(refDate)})`;
    const avg =
      projs.length > 0
        ? Math.round(projs.reduce((s, p) => s + p.overallProgress, 0) / projs.length)
        : 0;
    kpiRows.push(
      ['Tổng số Máy / Dự án', projs.length, 'Theo bộ lọc hiện hành'],
      ['Tiến độ trung bình 6 giai đoạn', `${avg}%`, 'GĐ1 → GĐ6'],
      ['Tổng việc quá hạn', projs.reduce((s, p) => s + p.stats.activeOverdue, 0), 'Đang trễ hạn'],
      ['Tổng sự cố đang mở', projs.reduce((s, p) => s + p.stats.openIncidentsCount, 0), 'Chưa khắc phục xong']
    );
  }

  summary.mergeCells('A1:C1');
  const titleCell = summary.getCell('A1');
  titleCell.value = headerTitle;
  titleCell.font = { name: 'Times New Roman', size: 15, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  summary.getRow(1).height = 30;

  summary.mergeCells('A2:C2');
  const subCell = summary.getCell('A2');
  subCell.value = `Ngày xuất: ${formatDisplayDate(refDate)}   |   Nhóm: ${params.filters.teamGroup === 'all' ? 'Tất cả' : params.filters.teamGroup}   |   Trạng thái: ${params.filters.status === 'all' ? 'Tất cả' : params.filters.status}`;
  subCell.font = { name: 'Times New Roman', size: 10, italic: true, color: { argb: 'FF475569' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  subCell.fill = SUBHEADER_FILL;
  summary.getRow(2).height = 22;

  styleHeaderRow(summary.addRow(['Chỉ số KPI', 'Giá trị', 'Ghi chú']));
  for (const r of kpiRows) {
    const row = summary.addRow(r);
    row.eachCell((cell, col) => {
      cell.font = { name: 'Times New Roman', size: 11, bold: col === 2 };
      cell.alignment = { horizontal: col === 2 ? 'center' : 'left', vertical: 'middle' };
      cell.border = THIN_BORDER;
    });
    row.height = 22;
  }

  if ((params.mode === 'weekly' || params.mode === 'monthly') && params.period) {
    appendTasksWorksheet(
      workbook,
      'Chi tiết trong kỳ',
      `DANH SÁCH CÔNG VIỆC TRONG KỲ — ${params.period.label}`,
      params.period.tasksInPeriod,
      params.members,
      params.machines,
      refDate,
      shouldIncludeAssignee
    );
    appendTasksWorksheet(
      workbook,
      'Tồn chuyển kỳ sau',
      `VIỆC TỒN CHUYỂN SANG KỲ SAU — ${params.period.label}`,
      params.period.carryOverTasks,
      params.members,
      params.machines,
      refDate,
      shouldIncludeAssignee
    );
  } else {
    const ws = workbook.addWorksheet('Ma trận 6 giai đoạn', {
      pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    ws.columns = [
      { width: 6 },
      { width: 14 },
      { width: 32 },
      { width: 16 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 12 },
      { width: 12 },
    ];
    ws.mergeCells('A1:L1');
    const tCell = ws.getCell('A1');
    tCell.value = 'BẢNG MA TRẬN TIẾN ĐỘ 6 GIAI ĐOẠN THEO DỰ ÁN / MÁY';
    tCell.font = { name: 'Times New Roman', size: 14, bold: true };
    tCell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 28;

    styleHeaderRow(
      ws.addRow([
        'STT',
        'Mã máy',
        'Tên dự án / máy',
        'Trạng thái',
        'GĐ1',
        'GĐ2',
        'GĐ3',
        'GĐ4',
        'GĐ5',
        'GĐ6',
        'Tổng %',
        'Quá hạn',
      ])
    );
    (params.projects ?? []).forEach((p, idx) => {
      const row = ws.addRow([
        idx + 1,
        p.machine.code,
        p.machine.name,
        p.machine.status,
        ...p.stages.map((s) => `${s.progress}%`),
        `${p.overallProgress}%`,
        p.stats.activeOverdue,
      ]);
      row.eachCell((cell, col) => {
        cell.font = { name: 'Times New Roman', size: 10, bold: col === 11 };
        cell.alignment = { horizontal: col === 3 ? 'left' : 'center', vertical: 'middle', wrapText: true };
        cell.border = THIN_BORDER;
      });
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export { diffIsoDays };
