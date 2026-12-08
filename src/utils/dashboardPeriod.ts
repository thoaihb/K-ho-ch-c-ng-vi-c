import ExcelJS from 'exceljs';
import {
  IncidentEntry,
  MachineProject,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { getIncidentSeverity } from './operations';
import {
  calculateWeightedHours,
  roundHours,
} from './overtime';
import {
  clampProgress,
  formatDateVi,
  getTodayIsoDate,
  isTaskOverdue,
} from './workplan';
import { getTaskAssignees } from './rbac';

export type DateFilterBasis = 'created' | 'target' | 'either';
export type PeriodType = 'week' | 'month' | 'year' | 'custom';

export interface PeriodSubRange {
  startIso: string;
  endIso: string;
  label: string;
  subLabel: string;
}

export interface PeriodRange {
  type: PeriodType;
  label: string;
  subLabel: string;
  startIso: string;
  endIso: string;
  prevRange: PeriodSubRange;
}

export interface KpiMetrics {
  totalTasks: number;
  prevTotalTasks: number;
  totalTasksDeltaPct: number | null;
  deltaPercent?: number | null;

  completedTasks: number;
  prevCompletedTasks: number;
  completedDeltaPct: number | null;
  completionRatePct: number;
  onTimeRate?: number;

  inProgressTasks: number;
  pausedTasks: number;
  overdueTasks: number;

  averageProgress: number;
  prevAverageProgress: number;
  progressDeltaPct: number | null;

  overtimeHours: number;
  totalOvertimeHours?: number;
  prevOvertimeHours: number;
  overtimeWeightedHours: number;
  overtimeDeltaPct: number | null;

  incidentsCount: number;
  totalIncidents?: number;
  criticalIncidentsCount?: number;
  openIncidentsCount: number;
  resolvedIncidentsCount: number;
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  createdCount: number;
  plannedCount?: number;
  completedCount: number;
  overtimeHours: number;
}

export interface MemberPerformanceItem {
  member: TeamMember;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  overdueTasks: number;
  averageProgress: number;
  overtimeHours: number;
  weightedOvertimeHours: number;
}

export interface MachinePerformanceItem {
  machine: MachineProject;
  totalTasks: number;
  completedTasks: number;
  averageProgress: number;
  incidentsCount: number;
  openIncidentsCount: number;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDateLocal(iso: string): Date {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  return new Date();
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function getIsoWeekNumber(date: Date): { year: number; week: number } {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: temp.getUTCFullYear(), week };
}

export function getIsoWeekRange(year: number, week: number): { start: string; end: string } {
  const jan4 = new Date(year, 0, 4);
  const dayNum = jan4.getDay() || 7;
  const mondayWeek1 = addDays(jan4, 1 - dayNum);
  const start = addDays(mondayWeek1, (week - 1) * 7);
  const end = addDays(start, 6);
  return { start: toIsoDate(start), end: toIsoDate(end) };
}

export function getIsoWeeksInYear(year: number): number {
  const dec28 = new Date(year, 11, 28);
  return getIsoWeekNumber(dec28).week;
}

export function getPeriodFromDates(
  type: PeriodType,
  anchorDate: Date
): PeriodRange {
  if (type === 'week') {
    const day = anchorDate.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const start = addDays(anchorDate, diffToMon);
    const end = addDays(start, 6);
    const prevStart = addDays(start, -7);
    const prevEnd = addDays(end, -7);
    const weekNum = getIsoWeekNumber(start).week;
    const prevWeekNum = getIsoWeekNumber(prevStart).week;

    return {
      type: 'week',
      label: `Tuần ${weekNum}/${start.getFullYear()}`,
      subLabel: `${formatDateVi(toIsoDate(start))} – ${formatDateVi(toIsoDate(end))}`,
      startIso: toIsoDate(start),
      endIso: toIsoDate(end),
      prevRange: {
        startIso: toIsoDate(prevStart),
        endIso: toIsoDate(prevEnd),
        label: `Tuần ${prevWeekNum}/${prevStart.getFullYear()}`,
        subLabel: `${formatDateVi(toIsoDate(prevStart))} – ${formatDateVi(toIsoDate(prevEnd))}`,
      },
    };
  }

  if (type === 'month') {
    const y = anchorDate.getFullYear();
    const m = anchorDate.getMonth();
    const start = new Date(y, m, 1);
    const end = new Date(y, m + 1, 0);
    const prevStart = new Date(y, m - 1, 1);
    const prevEnd = new Date(y, m, 0);

    return {
      type: 'month',
      label: `Tháng ${String(m + 1).padStart(2, '0')}/${y}`,
      subLabel: `${formatDateVi(toIsoDate(start))} – ${formatDateVi(toIsoDate(end))}`,
      startIso: toIsoDate(start),
      endIso: toIsoDate(end),
      prevRange: {
        startIso: toIsoDate(prevStart),
        endIso: toIsoDate(prevEnd),
        label: `Tháng ${String(prevStart.getMonth() + 1).padStart(2, '0')}/${prevStart.getFullYear()}`,
        subLabel: `${formatDateVi(toIsoDate(prevStart))} – ${formatDateVi(toIsoDate(prevEnd))}`,
      },
    };
  }

  if (type === 'year') {
    const y = anchorDate.getFullYear();
    const start = new Date(y, 0, 1);
    const end = new Date(y, 11, 31);
    const prevStart = new Date(y - 1, 0, 1);
    const prevEnd = new Date(y - 1, 11, 31);

    return {
      type: 'year',
      label: `Năm ${y}`,
      subLabel: `01/01/${y} – 31/12/${y}`,
      startIso: toIsoDate(start),
      endIso: toIsoDate(end),
      prevRange: {
        startIso: toIsoDate(prevStart),
        endIso: toIsoDate(prevEnd),
        label: `Năm ${y - 1}`,
        subLabel: `01/01/${y - 1} – 31/12/${y - 1}`,
      },
    };
  }

  return buildCustomPeriod(toIsoDate(addDays(anchorDate, -6)), toIsoDate(anchorDate));
}

export function getCurrentPeriod(
  type: PeriodType,
  referenceDate: string = getTodayIsoDate()
): PeriodRange {
  return getPeriodFromDates(type, parseIsoDateLocal(referenceDate));
}

export function shiftPeriod(period: PeriodRange, direction: -1 | 1): PeriodRange {
  if (period.type === 'custom') {
    const start = parseIsoDateLocal(period.startIso);
    const end = parseIsoDateLocal(period.endIso);
    const spanDays = Math.max(
      1,
      Math.round((end.getTime() - start.getTime()) / 86400000) + 1
    );
    const nextStart = addDays(start, direction * spanDays);
    const nextEnd = addDays(end, direction * spanDays);
    return buildCustomPeriod(toIsoDate(nextStart), toIsoDate(nextEnd));
  }

  const anchor = parseIsoDateLocal(period.startIso);
  if (period.type === 'week') {
    return getPeriodFromDates('week', addDays(anchor, direction * 7));
  }
  if (period.type === 'month') {
    return getPeriodFromDates(
      'month',
      new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1)
    );
  }
  return getPeriodFromDates('year', new Date(anchor.getFullYear() + direction, 0, 1));
}

export function buildCustomPeriod(startIso: string, endIso: string): PeriodRange {
  const s = startIso <= endIso ? startIso : endIso;
  const e = startIso <= endIso ? endIso : startIso;
  const startDate = parseIsoDateLocal(s);
  const endDate = parseIsoDateLocal(e);
  const spanDays = Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1
  );
  const prevEnd = addDays(startDate, -1);
  const prevStart = addDays(prevEnd, -(spanDays - 1));

  return {
    type: 'custom',
    label: `${formatDateVi(s)} – ${formatDateVi(e)}`,
    subLabel: `${spanDays} ngày`,
    startIso: s,
    endIso: e,
    prevRange: {
      startIso: toIsoDate(prevStart),
      endIso: toIsoDate(prevEnd),
      label: `${formatDateVi(toIsoDate(prevStart))} – ${formatDateVi(toIsoDate(prevEnd))}`,
      subLabel: `${spanDays} ngày trước`,
    },
  };
}

export function getWeekPeriod(year: number, week: number): PeriodRange {
  const range = getIsoWeekRange(year, week);
  return getPeriodFromDates('week', parseIsoDateLocal(range.start));
}

export function getMonthPeriod(year: number, month: number): PeriodRange {
  return getPeriodFromDates('month', new Date(year, month - 1, 1));
}

export function getYearPeriod(year: number): PeriodRange {
  return getPeriodFromDates('year', new Date(year, 0, 1));
}

export function getCustomPeriod(startIso: string, endIso: string): PeriodRange {
  return buildCustomPeriod(startIso, endIso);
}

function isDateInRange(dateIso: string, startIso: string, endIso: string): boolean {
  if (!dateIso) return false;
  return dateIso >= startIso && dateIso <= endIso;
}

export function filterTasksInPeriod(
  tasks: WorkTask[],
  startIso: string,
  endIso: string,
  dateBasis: DateFilterBasis = 'target',
  machineId: string = 'all',
  assigneeId: string = 'all'
): WorkTask[] {
  return tasks.filter((task) => {
    if (machineId !== 'all' && task.machineId !== machineId) {
      return false;
    }
    if (assigneeId !== 'all') {
      const ids =
        Array.isArray(task.assigneeIds) && task.assigneeIds.length > 0
          ? task.assigneeIds
          : task.assigneeId
          ? [task.assigneeId]
          : [];
      if (!ids.includes(assigneeId)) {
        return false;
      }
    }

    const inCreated = isDateInRange(task.createdAt, startIso, endIso);
    const inTarget = isDateInRange(task.targetDate, startIso, endIso);
    if (dateBasis === 'created') return inCreated;
    if (dateBasis === 'target') return inTarget;
    return inCreated || inTarget;
  });
}

function calcDeltaPct(current: number, prev: number): number | null {
  if (prev === 0) {
    return current === 0 ? 0 : null;
  }
  return Math.round(((current - prev) / prev) * 100);
}

export function computeKpiMetrics(
  tasksInPeriod: WorkTask[],
  prevTasksInPeriod: WorkTask[],
  overtimeEntries: OvertimeEntry[],
  incidents: IncidentEntry[],
  period: PeriodRange,
  machineId: string = 'all',
  assigneeId: string = 'all'
): KpiMetrics {
  const today = getTodayIsoDate();
  const totalTasks = tasksInPeriod.length;
  const prevTotalTasks = prevTasksInPeriod.length;

  const completedTasks = tasksInPeriod.filter((t) => t.status === 'Hoàn thành').length;
  const prevCompletedTasks = prevTasksInPeriod.filter((t) => t.status === 'Hoàn thành').length;
  const inProgressTasks = tasksInPeriod.filter((t) => t.status === 'Đang thực hiện').length;
  const pausedTasks = tasksInPeriod.filter((t) => t.status === 'Tạm dừng').length;
  const overdueTasks = tasksInPeriod.filter((t) => isTaskOverdue(t, today)).length;

  const averageProgress =
    totalTasks > 0
      ? Math.round(
          tasksInPeriod.reduce((acc, t) => acc + clampProgress(t.progress), 0) /
            totalTasks
        )
      : 0;
  const prevAverageProgress =
    prevTotalTasks > 0
      ? Math.round(
          prevTasksInPeriod.reduce((acc, t) => acc + clampProgress(t.progress), 0) /
            prevTotalTasks
        )
      : 0;

  const currentOt = overtimeEntries.filter(
    (e) =>
      isDateInRange(e.date, period.startIso, period.endIso) &&
      (assigneeId === 'all' || e.memberId === assigneeId)
  );
  const prevOt = overtimeEntries.filter(
    (e) =>
      isDateInRange(e.date, period.prevRange.startIso, period.prevRange.endIso) &&
      (assigneeId === 'all' || e.memberId === assigneeId)
  );

  const overtimeHours = roundHours(currentOt.reduce((acc, e) => acc + e.hours, 0));
  const prevOvertimeHours = roundHours(prevOt.reduce((acc, e) => acc + e.hours, 0));
  const overtimeWeightedHours = roundHours(
    currentOt.reduce((acc, e) => acc + calculateWeightedHours(e.hours, e.dayType), 0)
  );

  const filteredIncidents = incidents.filter(
    (inc) =>
      isDateInRange(inc.occurredAt, period.startIso, period.endIso) &&
      (machineId === 'all' || inc.machineId === machineId) &&
      (assigneeId === 'all' || inc.assigneeId === assigneeId)
  );
  const resolvedIncidentsCount = filteredIncidents.filter(
    (i) => i.status === 'Đã khắc phục'
  ).length;
  const openIncidentsCount = filteredIncidents.length - resolvedIncidentsCount;
  const criticalIncidentsCount = filteredIncidents.filter(
    (i) => getIncidentSeverity(i) === 'critical'
  ).length;

  const totalTasksDeltaPct = calcDeltaPct(totalTasks, prevTotalTasks);
  const completionRatePct =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return {
    totalTasks,
    prevTotalTasks,
    totalTasksDeltaPct,
    deltaPercent: totalTasksDeltaPct,
    completedTasks,
    prevCompletedTasks,
    completedDeltaPct: calcDeltaPct(completedTasks, prevCompletedTasks),
    completionRatePct,
    onTimeRate: completionRatePct,
    inProgressTasks,
    pausedTasks,
    overdueTasks,
    averageProgress,
    prevAverageProgress,
    progressDeltaPct: averageProgress - prevAverageProgress,
    overtimeHours,
    totalOvertimeHours: overtimeHours,
    prevOvertimeHours,
    overtimeWeightedHours,
    overtimeDeltaPct: calcDeltaPct(overtimeHours, prevOvertimeHours),
    incidentsCount: filteredIncidents.length,
    totalIncidents: filteredIncidents.length,
    criticalIncidentsCount,
    openIncidentsCount,
    resolvedIncidentsCount,
  };
}

export function buildTimeSeriesData(
  tasks: WorkTask[],
  overtimeEntries: OvertimeEntry[],
  period: PeriodRange,
  dateBasis: DateFilterBasis = 'target',
  machineId: string = 'all',
  assigneeId: string = 'all'
): TimeSeriesPoint[] {
  const filteredTasks = tasks.filter((task) => {
    if (machineId !== 'all' && task.machineId !== machineId) return false;
    if (assigneeId !== 'all') {
      const ids =
        Array.isArray(task.assigneeIds) && task.assigneeIds.length > 0
          ? task.assigneeIds
          : task.assigneeId
          ? [task.assigneeId]
          : [];
      if (!ids.includes(assigneeId)) return false;
    }
    return true;
  });

  const filteredOt = overtimeEntries.filter(
    (e) => assigneeId === 'all' || e.memberId === assigneeId
  );

  if (period.type === 'year') {
    const year = period.startIso.slice(0, 4);
    const points: TimeSeriesPoint[] = [];
    for (let m = 1; m <= 12; m++) {
      const monthKey = `${year}-${String(m).padStart(2, '0')}`;
      const startM = `${monthKey}-01`;
      const endM = `${monthKey}-31`;
      const createdCount = filteredTasks.filter((t) => {
        if (dateBasis === 'target') return isDateInRange(t.targetDate, startM, endM);
        return isDateInRange(t.createdAt, startM, endM);
      }).length;
      const completedCount = filteredTasks.filter(
        (t) =>
          t.status === 'Hoàn thành' &&
          (isDateInRange(t.targetDate, startM, endM) ||
            isDateInRange(t.createdAt, startM, endM))
      ).length;
      const otHours = roundHours(
        filteredOt
            .filter((e) => e.date.startsWith(monthKey))
            .reduce((acc, e) => acc + e.hours, 0)
      );
      points.push({
        key: monthKey,
        label: `T${m}`,
        createdCount,
        plannedCount: createdCount,
        completedCount,
        overtimeHours: otHours,
      });
    }
    return points;
  }

  const start = parseIsoDateLocal(period.startIso);
  const end = parseIsoDateLocal(period.endIso);
  const totalDays = Math.max(
    1,
    Math.round((end.getTime() - start.getTime()) / 86400000) + 1
  );

  // If <= 35 days, show daily buckets; otherwise weekly buckets
  if (totalDays <= 35) {
    const points: TimeSeriesPoint[] = [];
    for (let i = 0; i < totalDays; i++) {
      const d = addDays(start, i);
      const iso = toIsoDate(d);
      const createdCount = filteredTasks.filter((t) => {
        if (dateBasis === 'created') return t.createdAt === iso;
        if (dateBasis === 'target') return t.targetDate === iso;
        return t.createdAt === iso || t.targetDate === iso;
      }).length;
      const completedCount = filteredTasks.filter(
        (t) =>
          t.status === 'Hoàn thành' &&
          (t.targetDate === iso || t.createdAt === iso)
      ).length;
      const otHours = roundHours(
        filteredOt
          .filter((e) => e.date === iso)
          .reduce((acc, e) => acc + e.hours, 0)
      );
      points.push({
        key: iso,
        label: `${String(d.getDate()).padStart(2, '0')}/${String(
          d.getMonth() + 1
        ).padStart(2, '0')}`,
        createdCount,
        plannedCount: createdCount,
        completedCount,
        overtimeHours: otHours,
      });
    }
    return points;
  }

  const points: TimeSeriesPoint[] = [];
  let cursor = new Date(start);
  let idx = 1;
  while (cursor <= end) {
    const bucketEnd = addDays(cursor, 6);
    const actualEnd = bucketEnd <= end ? bucketEnd : end;
    const sIso = toIsoDate(cursor);
    const eIso = toIsoDate(actualEnd);

    const createdCount = filteredTasks.filter((t) => {
      if (dateBasis === 'created') return isDateInRange(t.createdAt, sIso, eIso);
      if (dateBasis === 'target') return isDateInRange(t.targetDate, sIso, eIso);
      return (
        isDateInRange(t.createdAt, sIso, eIso) ||
        isDateInRange(t.targetDate, sIso, eIso)
      );
    }).length;
    const completedCount = filteredTasks.filter(
      (t) =>
        t.status === 'Hoàn thành' &&
        (isDateInRange(t.targetDate, sIso, eIso) ||
          isDateInRange(t.createdAt, sIso, eIso))
    ).length;
    const otHours = roundHours(
      filteredOt
        .filter((e) => isDateInRange(e.date, sIso, eIso))
        .reduce((acc, e) => acc + e.hours, 0)
    );
    points.push({
      key: `${sIso}_${eIso}`,
      label: `Đợt ${idx}`,
      createdCount,
      plannedCount: createdCount,
      completedCount,
      overtimeHours: otHours,
    });
    idx += 1;
    cursor = addDays(actualEnd, 1);
  }
  return points;
}

export function buildMemberPerformanceList(
  members: TeamMember[],
  tasksInPeriod: WorkTask[],
  overtimeEntries: OvertimeEntry[],
  period: PeriodRange
): MemberPerformanceItem[] {
  const today = getTodayIsoDate();
  return members.map((member) => {
    const memberTasks = tasksInPeriod.filter((t) => {
      const assignees = getTaskAssignees(t, members);
      return assignees.some((a) => a.id === member.id) || t.assigneeId === member.id;
    });
    const completedTasks = memberTasks.filter((t) => t.status === 'Hoàn thành').length;
    const inProgressTasks = memberTasks.filter(
      (t) => t.status === 'Đang thực hiện'
    ).length;
    const overdueTasks = memberTasks.filter((t) =>
      isTaskOverdue(t, today)
    ).length;
    const averageProgress =
      memberTasks.length > 0
        ? Math.round(
            memberTasks.reduce((acc, t) => acc + clampProgress(t.progress), 0) /
              memberTasks.length
          )
        : 0;

    const memberOt = overtimeEntries.filter(
      (e) =>
        e.memberId === member.id &&
        isDateInRange(e.date, period.startIso, period.endIso)
    );
    const overtimeHours = roundHours(
      memberOt.reduce((acc, e) => acc + e.hours, 0)
    );
    const weightedOvertimeHours = roundHours(
      memberOt.reduce(
        (acc, e) => acc + calculateWeightedHours(e.hours, e.dayType),
        0
      )
    );

    return {
      member,
      totalTasks: memberTasks.length,
      completedTasks,
      inProgressTasks,
      overdueTasks,
      averageProgress,
      overtimeHours,
      weightedOvertimeHours,
    };
  });
}

export function buildMachinePerformanceList(
  machines: MachineProject[],
  tasksInPeriod: WorkTask[],
  incidents: IncidentEntry[],
  period: PeriodRange
): MachinePerformanceItem[] {
  return machines.map((machine) => {
    const mTasks = tasksInPeriod.filter(
      (t) => t.machineId === machine.id || t.mainContent === machine.name
    );
    const completedTasks = mTasks.filter((t) => t.status === 'Hoàn thành').length;
    const averageProgress =
      mTasks.length > 0
        ? Math.round(
            mTasks.reduce((acc, t) => acc + clampProgress(t.progress), 0) /
              mTasks.length
          )
        : 0;
    const mIncidents = incidents.filter(
      (inc) =>
        (inc.machineId === machine.id || inc.machineName === machine.name) &&
        isDateInRange(inc.occurredAt, period.startIso, period.endIso)
    );
    const openIncidentsCount = mIncidents.filter(
      (i) => i.status !== 'Đã khắc phục'
    ).length;

    return {
      machine,
      totalTasks: mTasks.length,
      completedTasks,
      averageProgress,
      incidentsCount: mIncidents.length,
      openIncidentsCount,
    };
  });
}

export async function exportDashboardExcel(
  period: PeriodRange,
  kpi: KpiMetrics,
  tasksInPeriod: WorkTask[],
  members: TeamMember[],
  machines: MachineProject[],
  memberPerf: MemberPerformanceItem[],
  machinePerf: MachinePerformanceItem[]
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TỰ ĐỘNG HOÁ';
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet('Tổng quan KPI');
  summarySheet.columns = [
    { header: 'Chỉ số / Hạng mục', key: 'metric', width: 34 },
    { header: 'Giá trị kỳ hiện tại', key: 'current', width: 22 },
    { header: 'Ghi chú / So sánh', key: 'note', width: 36 },
  ];

  summarySheet.addRow({
    metric: 'Chu kỳ báo cáo',
    current: period.label,
    note: period.subLabel,
  });
  summarySheet.addRow({
    metric: 'Tổng số công việc trong kỳ',
    current: kpi.totalTasks,
    note: `Kỳ trước: ${kpi.prevTotalTasks}`,
  });
  summarySheet.addRow({
    metric: 'Công việc đã hoàn thành',
    current: kpi.completedTasks,
    note: `Tỷ lệ hoàn thành: ${kpi.completionRatePct}%`,
  });
  summarySheet.addRow({
    metric: 'Đang thực hiện / Tạm dừng / Quá hạn',
    current: `${kpi.inProgressTasks} / ${kpi.pausedTasks} / ${kpi.overdueTasks}`,
    note: 'Theo trạng thái thực tế',
  });
  summarySheet.addRow({
    metric: 'Tiến độ trung bình (%)',
    current: `${kpi.averageProgress}%`,
    note: `Kỳ trước: ${kpi.prevAverageProgress}%`,
  });
  summarySheet.addRow({
    metric: 'Tổng giờ tăng ca thực tế',
    current: `${kpi.overtimeHours}h`,
    note: `Quy đổi hệ số: ${kpi.overtimeWeightedHours}h`,
  });
  summarySheet.addRow({
    metric: 'Sự cố ghi nhận trong kỳ',
    current: kpi.incidentsCount,
    note: `Đã khắc phục: ${kpi.resolvedIncidentsCount} · Còn mở: ${kpi.openIncidentsCount}`,
  });

  summarySheet.getRow(1).font = { bold: true };

  summarySheet.addRow({});
  const memHeader = summarySheet.addRow([
    'Thành viên',
    'Công việc / Hoàn thành',
    'Tiến độ TB / Giờ tăng ca',
  ]);
  memHeader.font = { bold: true };
  for (const item of memberPerf) {
    summarySheet.addRow([
      item.member.name,
      `${item.totalTasks} (${item.completedTasks} xong)`,
      `${item.averageProgress}% · ${item.overtimeHours}h OT`,
    ]);
  }

  summarySheet.addRow({});
  const macHeader = summarySheet.addRow([
    'Máy / Dự án',
    'Công việc / Hoàn thành',
    'Tiến độ TB / Sự cố',
  ]);
  macHeader.font = { bold: true };
  for (const item of machinePerf.filter((m) => m.totalTasks > 0 || m.incidentsCount > 0)) {
    summarySheet.addRow([
      `${item.machine.code} - ${item.machine.name}`,
      `${item.totalTasks} (${item.completedTasks} xong)`,
      `${item.averageProgress}% · ${item.incidentsCount} sự cố`,
    ]);
  }

  const detailSheet = workbook.addWorksheet('Chi tiết công việc');
  detailSheet.columns = [
    { header: 'STT', key: 'stt', width: 8 },
    { header: 'Ngày tạo', key: 'createdAt', width: 14 },
    { header: 'Máy / Dự án', key: 'machine', width: 30 },
    { header: 'Nội dung chi tiết', key: 'detail', width: 42 },
    { header: 'Người đảm nhận', key: 'assignees', width: 26 },
    { header: 'Hạn hoàn thành', key: 'targetDate', width: 16 },
    { header: 'Trạng thái', key: 'status', width: 18 },
    { header: 'Tiến độ (%)', key: 'progress', width: 14 },
    { header: 'Ghi chú', key: 'notes', width: 32 },
  ];
  detailSheet.getRow(1).font = { bold: true };

  const machineMap = new Map(machines.map((m) => [m.id, m]));
  tasksInPeriod.forEach((task, idx) => {
    const m = task.machineId ? machineMap.get(task.machineId) : undefined;
    const assignees = getTaskAssignees(task, members)
      .map((a) => a.name)
      .join(', ');
    detailSheet.addRow({
      stt: idx + 1,
      createdAt: formatDateVi(task.createdAt),
      machine: m ? `${m.code} - ${m.name}` : task.mainContent,
      detail: task.detailContent || task.mainContent,
      assignees: assignees || 'Chưa phân công',
      targetDate: formatDateVi(task.targetDate),
      status: task.status,
      progress: `${clampProgress(task.progress)}%`,
      notes: task.notes || '',
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Bao-cao-KPI-${period.label.replace(/[^a-zA-Z0-9_-]/g, '-')}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
