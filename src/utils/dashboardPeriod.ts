import ExcelJS from 'exceljs';
import {
  IncidentEntry,
  MachineProject,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { formatDateVi, getTodayIsoDate, isTaskOverdue } from './workplan';
import { calculateWeightedHours, formatHours } from './overtime';

export type PeriodType = 'week' | 'month' | 'year' | 'custom';
export type DateFilterBasis = 'target' | 'created' | 'either';

export interface PeriodRange {
  type: PeriodType;
  startIso: string;
  endIso: string;
  label: string;
  subLabel: string;
  year: number;
  weekNum?: number;
  month?: number;
  prevRange: {
    startIso: string;
    endIso: string;
    label: string;
  };
}

export interface KpiMetrics {
  totalTasks: number;
  prevTotalTasks: number;
  deltaPercent: number;
  isPositiveDelta: boolean;
  completedTasks: number;
  onTimeCompletedTasks: number;
  onTimeRate: number;
  averageProgress: number;
  inProgressTasks: number;
  pausedTasks: number;
  notStartedTasks: number;
  overdueTasks: number;
  totalOvertimeHours: number;
  weightedOvertimeHours: number;
  overtimeCount: number;
  totalIncidents: number;
  resolvedIncidents: number;
  inProgressIncidents: number;
}

export interface TimeSeriesPoint {
  key: string;
  label: string;
  subLabel?: string;
  plannedCount: number;
  completedCount: number;
  avgProgress: number;
  overtimeHours: number;
}

export interface MemberPerformance {
  memberId: string;
  memberName: string;
  role: string;
  avatarColor?: string;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  pausedTasks: number;
  avgProgress: number;
  completionRate: number;
  overtimeHours: number;
}

export interface MachinePerformance {
  machineId: string;
  machineCode: string;
  machineName: string;
  status: string;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  pausedTasks: number;
  avgProgress: number;
  completionRate: number;
  incidentCount: number;
}

/**
 * Tính số tuần ISO 8601 của một ngày
 */
export function getIsoWeekNumber(d: Date): { year: number; week: number } {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: date.getUTCFullYear(), week: weekNo };
}

/**
 * Số tuần ISO tối đa trong năm (52 hoặc 53)
 */
export function getIsoWeeksInYear(year: number): number {
  const d = new Date(Date.UTC(year, 11, 28));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/**
 * Tính khoảng ngày bắt đầu (thứ Hai) và kết thúc (Chủ nhật) của tuần ISO
 */
export function getIsoWeekRange(year: number, week: number): { start: string; end: string } {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const day = jan4.getUTCDay() || 7;
  const monWeek1 = new Date(jan4.getTime() - (day - 1) * 86400000);
  const targetMon = new Date(monWeek1.getTime() + (week - 1) * 7 * 86400000);
  const targetSun = new Date(targetMon.getTime() + 6 * 86400000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { start: fmt(targetMon), end: fmt(targetSun) };
}

/**
 * Lấy danh sách tất cả các tuần trong năm để hiển thị dropdown
 */
export function getAllWeeksForYear(year: number): Array<{ week: number; start: string; end: string; label: string }> {
  const maxWeeks = getIsoWeeksInYear(year);
  const list = [];
  for (let w = 1; w <= maxWeeks; w++) {
    const range = getIsoWeekRange(year, w);
    list.push({
      week: w,
      start: range.start,
      end: range.end,
      label: `Tuần ${w}: ${formatDateVi(range.start)} - ${formatDateVi(range.end)}`,
    });
  }
  return list;
}

/**
 * Tạo PeriodRange cho chế độ Tuần
 */
export function getWeekPeriod(year: number, week: number): PeriodRange {
  const range = getIsoWeekRange(year, week);
  const maxWeeks = getIsoWeeksInYear(year);

  // Tính tuần trước
  let prevYear = year;
  let prevWeek = week - 1;
  if (prevWeek < 1) {
    prevYear = year - 1;
    prevWeek = getIsoWeeksInYear(prevYear);
  }
  const prevRange = getIsoWeekRange(prevYear, prevWeek);

  return {
    type: 'week',
    startIso: range.start,
    endIso: range.end,
    label: `Tuần ${week}/${year}`,
    subLabel: `${formatDateVi(range.start)} - ${formatDateVi(range.end)}`,
    year,
    weekNum: week,
    prevRange: {
      startIso: prevRange.start,
      endIso: prevRange.end,
      label: `Tuần ${prevWeek}/${prevYear}`,
    },
  };
}

/**
 * Tạo PeriodRange cho chế độ Tháng
 */
export function getMonthPeriod(year: number, month: number): PeriodRange {
  const pad = (n: number) => String(n).padStart(2, '0');
  const startIso = `${year}-${pad(month)}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endIso = `${year}-${pad(month)}-${pad(lastDay)}`;

  let prevYear = year;
  let prevMonth = month - 1;
  if (prevMonth < 1) {
    prevYear = year - 1;
    prevMonth = 12;
  }
  const prevLastDay = new Date(prevYear, prevMonth, 0).getDate();
  const prevStartIso = `${prevYear}-${pad(prevMonth)}-01`;
  const prevEndIso = `${prevYear}-${pad(prevMonth)}-${pad(prevLastDay)}`;

  return {
    type: 'month',
    startIso,
    endIso,
    label: `Tháng ${month}/${year}`,
    subLabel: `${formatDateVi(startIso)} - ${formatDateVi(endIso)}`,
    year,
    month,
    prevRange: {
      startIso: prevStartIso,
      endIso: prevEndIso,
      label: `Tháng ${prevMonth}/${prevYear}`,
    },
  };
}

/**
 * Tạo PeriodRange cho chế độ Năm
 */
export function getYearPeriod(year: number): PeriodRange {
  const startIso = `${year}-01-01`;
  const endIso = `${year}-12-31`;

  const prevYear = year - 1;
  const prevStartIso = `${prevYear}-01-01`;
  const prevEndIso = `${prevYear}-12-31`;

  return {
    type: 'year',
    startIso,
    endIso,
    label: `Năm ${year}`,
    subLabel: `01/01/${year} - 31/12/${year}`,
    year,
    prevRange: {
      startIso: prevStartIso,
      endIso: prevEndIso,
      label: `Năm ${prevYear}`,
    },
  };
}

/**
 * Tạo PeriodRange cho khoảng ngày tự do (Custom)
 */
export function getCustomPeriod(startIso: string, endIso: string): PeriodRange {
  const dStart = new Date(startIso);
  const dEnd = new Date(endIso);
  const durationMs = Math.max(86400000, dEnd.getTime() - dStart.getTime());

  const prevEnd = new Date(dStart.getTime() - 86400000);
  const prevStart = new Date(prevEnd.getTime() - durationMs);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  return {
    type: 'custom',
    startIso,
    endIso,
    label: 'Khoảng tùy chọn',
    subLabel: `${formatDateVi(startIso)} - ${formatDateVi(endIso)}`,
    year: dStart.getFullYear(),
    prevRange: {
      startIso: fmt(prevStart),
      endIso: fmt(prevEnd),
      label: `${formatDateVi(fmt(prevStart))} - ${formatDateVi(fmt(prevEnd))}`,
    },
  };
}

/**
 * Khởi tạo PeriodRange mặc định từ ngày hiện tại
 */
export function getCurrentPeriod(type: PeriodType, referenceDate: Date = new Date()): PeriodRange {
  const year = referenceDate.getFullYear();
  if (type === 'week') {
    const { week } = getIsoWeekNumber(referenceDate);
    return getWeekPeriod(year, week);
  }
  if (type === 'month') {
    const month = referenceDate.getMonth() + 1;
    return getMonthPeriod(year, month);
  }
  if (type === 'year') {
    return getYearPeriod(year);
  }
  // custom
  const today = getTodayIsoDate(referenceDate);
  return getCustomPeriod(today, today);
}

/**
 * Lọc công việc theo khoảng thời gian và tiêu chí phụ
 */
export function filterTasksInPeriod(
  tasks: WorkTask[],
  startIso: string,
  endIso: string,
  basis: DateFilterBasis = 'either',
  machineId: string = 'all',
  assigneeId: string = 'all'
): WorkTask[] {
  return tasks.filter((t) => {
    // 1. Kiểm tra ngày
    let matchDate = false;
    if (basis === 'target') {
      matchDate = Boolean(t.targetDate && t.targetDate >= startIso && t.targetDate <= endIso);
    } else if (basis === 'created') {
      matchDate = Boolean(t.createdAt && t.createdAt >= startIso && t.createdAt <= endIso);
    } else {
      // either
      const matchTarget = Boolean(t.targetDate && t.targetDate >= startIso && t.targetDate <= endIso);
      const matchCreated = Boolean(t.createdAt && t.createdAt >= startIso && t.createdAt <= endIso);
      matchDate = matchTarget || matchCreated;
    }

    if (!matchDate) return false;

    // 2. Lọc theo máy
    if (machineId !== 'all') {
      if (t.machineId !== machineId && t.mainContent !== machineId) {
        return false;
      }
    }

    // 3. Lọc theo người đảm nhận
    if (assigneeId !== 'all') {
      const assignees = t.assigneeIds || (t.assigneeId ? [t.assigneeId] : []);
      if (!assignees.includes(assigneeId)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Tính toán 5 chỉ số KPI cho kỳ hiện tại và kỳ trước
 */
export function computeKpiMetrics(
  tasksInPeriod: WorkTask[],
  prevTasksInPeriod: WorkTask[],
  overtimeEntries: OvertimeEntry[],
  incidents: IncidentEntry[],
  period: PeriodRange,
  machineId: string = 'all',
  assigneeId: string = 'all'
): KpiMetrics {
  const totalTasks = tasksInPeriod.length;
  const prevTotalTasks = prevTasksInPeriod.length;

  // Tính % tăng giảm so với kỳ trước
  let deltaPercent = 0;
  let isPositiveDelta = true;
  if (prevTotalTasks > 0) {
    deltaPercent = Math.round(((totalTasks - prevTotalTasks) / prevTotalTasks) * 100);
    isPositiveDelta = deltaPercent >= 0;
  } else if (totalTasks > 0) {
    deltaPercent = 100;
    isPositiveDelta = true;
  }

  let completedTasks = 0;
  let onTimeCompletedTasks = 0;
  let inProgressTasks = 0;
  let pausedTasks = 0;
  let notStartedTasks = 0;
  let overdueTasks = 0;
  let sumProgress = 0;

  const todayIso = getTodayIsoDate();

  for (const t of tasksInPeriod) {
    sumProgress += t.progress || 0;
    if (t.status === 'Hoàn thành') {
      completedTasks++;
      // Đánh giá hoàn thành đúng hạn
      const completedAt = (t as { completedAt?: string }).completedAt;
      if (!t.targetDate || !completedAt || completedAt <= t.targetDate) {
        onTimeCompletedTasks++;
      }
    } else if (t.status === 'Đang thực hiện') {
      inProgressTasks++;
      if (isTaskOverdue(t, todayIso)) {
        overdueTasks++;
      }
    } else if (t.status === 'Tạm dừng') {
      pausedTasks++;
      if (isTaskOverdue(t, todayIso)) {
        overdueTasks++;
      }
    } else if ((t.status as string) === 'Chưa bắt đầu') {
      notStartedTasks++;
      if (isTaskOverdue(t, todayIso)) {
        overdueTasks++;
      }
    }
  }

  const averageProgress = totalTasks > 0 ? Math.round(sumProgress / totalTasks) : 0;
  const onTimeRate = totalTasks > 0 ? Math.round((onTimeCompletedTasks / totalTasks) * 100) : 0;

  // Tăng ca trong kỳ
  const relevantOvertime = overtimeEntries.filter((e) => {
    if (e.date < period.startIso || e.date > period.endIso) return false;
    if (assigneeId !== 'all' && e.memberId !== assigneeId) return false;
    return true;
  });

  const totalOvertimeHours = relevantOvertime.reduce((s, e) => s + (e.hours || 0), 0);
  const weightedOvertimeHours = relevantOvertime.reduce(
    (s, e) => s + calculateWeightedHours(e.hours, e.dayType),
    0
  );

  // Sự cố trong kỳ
  const relevantIncidents = incidents.filter((i) => {
    if (i.occurredAt < period.startIso || i.occurredAt > period.endIso) return false;
    if (machineId !== 'all' && i.machineId !== machineId && i.machineName !== machineId) return false;
    if (assigneeId !== 'all' && i.assigneeId !== assigneeId) return false;
    return true;
  });

  const totalIncidents = relevantIncidents.length;
  const resolvedIncidents = relevantIncidents.filter((i) => i.status === 'Đã khắc phục').length;
  const inProgressIncidents = totalIncidents - resolvedIncidents;

  return {
    totalTasks,
    prevTotalTasks,
    deltaPercent,
    isPositiveDelta,
    completedTasks,
    onTimeCompletedTasks,
    onTimeRate,
    averageProgress,
    inProgressTasks,
    pausedTasks,
    notStartedTasks,
    overdueTasks,
    totalOvertimeHours,
    weightedOvertimeHours,
    overtimeCount: relevantOvertime.length,
    totalIncidents,
    resolvedIncidents,
    inProgressIncidents,
  };
}

/**
 * Tạo dữ liệu chuỗi thời gian (Time-series) cho Biểu đồ 1 theo Tuần / Tháng / Năm
 */
export function buildTimeSeriesData(
  tasks: WorkTask[],
  overtimeEntries: OvertimeEntry[],
  period: PeriodRange,
  basis: DateFilterBasis = 'either',
  machineId: string = 'all',
  assigneeId: string = 'all'
): TimeSeriesPoint[] {
  const points: TimeSeriesPoint[] = [];

  if (period.type === 'week') {
    // 7 ngày từ Thứ Hai đến Chủ nhật
    const d = new Date(period.startIso);
    const dayNames = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
    for (let i = 0; i < 7; i++) {
      const current = new Date(d.getTime() + i * 86400000);
      const iso = current.toISOString().slice(0, 10);
      const dayTasks = filterTasksInPeriod(tasks, iso, iso, basis, machineId, assigneeId);
      const dayOt = overtimeEntries
        .filter((e) => e.date === iso && (assigneeId === 'all' || e.memberId === assigneeId))
        .reduce((sum, e) => sum + (e.hours || 0), 0);

      const completed = dayTasks.filter((t) => t.status === 'Hoàn thành').length;
      const avgProg = dayTasks.length > 0 ? Math.round(dayTasks.reduce((s, t) => s + (t.progress || 0), 0) / dayTasks.length) : 0;

      points.push({
        key: iso,
        label: dayNames[i],
        subLabel: `${current.getDate()}/${current.getMonth() + 1}`,
        plannedCount: dayTasks.length,
        completedCount: completed,
        avgProgress: avgProg,
        overtimeHours: dayOt,
      });
    }
  } else if (period.type === 'month') {
    // 4 hoặc 5 khoảng tuần trong tháng
    const year = period.year;
    const month = period.month || 1;
    const lastDay = new Date(year, month, 0).getDate();
    const intervals = [
      { start: 1, end: 7, label: 'Tuần 1 (1-7)' },
      { start: 8, end: 14, label: 'Tuần 2 (8-14)' },
      { start: 15, end: 21, label: 'Tuần 3 (15-21)' },
      { start: 22, end: 28, label: 'Tuần 4 (22-28)' },
    ];
    if (lastDay > 28) {
      intervals.push({ start: 29, end: lastDay, label: `Tuần 5 (29-${lastDay})` });
    }

    const pad = (n: number) => String(n).padStart(2, '0');
    for (const item of intervals) {
      const startIso = `${year}-${pad(month)}-${pad(item.start)}`;
      const endIso = `${year}-${pad(month)}-${pad(item.end)}`;
      const intervalTasks = filterTasksInPeriod(tasks, startIso, endIso, basis, machineId, assigneeId);
      const intervalOt = overtimeEntries
        .filter((e) => e.date >= startIso && e.date <= endIso && (assigneeId === 'all' || e.memberId === assigneeId))
        .reduce((sum, e) => sum + (e.hours || 0), 0);

      const completed = intervalTasks.filter((t) => t.status === 'Hoàn thành').length;
      const avgProg =
        intervalTasks.length > 0 ? Math.round(intervalTasks.reduce((s, t) => s + (t.progress || 0), 0) / intervalTasks.length) : 0;

      points.push({
        key: `${item.start}-${item.end}`,
        label: item.label,
        plannedCount: intervalTasks.length,
        completedCount: completed,
        avgProgress: avgProg,
        overtimeHours: intervalOt,
      });
    }
  } else if (period.type === 'year') {
    // 12 tháng
    const year = period.year;
    const pad = (n: number) => String(n).padStart(2, '0');

    for (let m = 1; m <= 12; m++) {
      const lastDay = new Date(year, m, 0).getDate();
      const startIso = `${year}-${pad(m)}-01`;
      const endIso = `${year}-${pad(m)}-${pad(lastDay)}`;

      const mTasks = filterTasksInPeriod(tasks, startIso, endIso, basis, machineId, assigneeId);
      const mOt = overtimeEntries
        .filter((e) => e.date >= startIso && e.date <= endIso && (assigneeId === 'all' || e.memberId === assigneeId))
        .reduce((sum, e) => sum + (e.hours || 0), 0);

      const completed = mTasks.filter((t) => t.status === 'Hoàn thành').length;
      const avgProg = mTasks.length > 0 ? Math.round(mTasks.reduce((s, t) => s + (t.progress || 0), 0) / mTasks.length) : 0;

      points.push({
        key: `thang-${m}`,
        label: `Thg ${m}`,
        plannedCount: mTasks.length,
        completedCount: completed,
        avgProgress: avgProg,
        overtimeHours: mOt,
      });
    }
  } else {
    // custom: chia 5 mốc
    const dStart = new Date(period.startIso).getTime();
    const dEnd = new Date(period.endIso).getTime();
    const step = Math.max(86400000, Math.floor((dEnd - dStart) / 5));

    for (let i = 0; i < 5; i++) {
      const curStart = new Date(dStart + i * step);
      const curEnd = i === 4 ? new Date(dEnd) : new Date(dStart + (i + 1) * step - 86400000);
      const startIso = curStart.toISOString().slice(0, 10);
      const endIso = curEnd.toISOString().slice(0, 10);

      const rangeTasks = filterTasksInPeriod(tasks, startIso, endIso, basis, machineId, assigneeId);
      const rangeOt = overtimeEntries
        .filter((e) => e.date >= startIso && e.date <= endIso && (assigneeId === 'all' || e.memberId === assigneeId))
        .reduce((sum, e) => sum + (e.hours || 0), 0);

      const completed = rangeTasks.filter((t) => t.status === 'Hoàn thành').length;
      const avgProg =
        rangeTasks.length > 0 ? Math.round(rangeTasks.reduce((s, t) => s + (t.progress || 0), 0) / rangeTasks.length) : 0;

      points.push({
        key: `step-${i}`,
        label: `${curStart.getDate()}/${curStart.getMonth() + 1}`,
        subLabel: `${curEnd.getDate()}/${curEnd.getMonth() + 1}`,
        plannedCount: rangeTasks.length,
        completedCount: completed,
        avgProgress: avgProg,
        overtimeHours: rangeOt,
      });
    }
  }

  return points;
}

/**
 * Tổng hợp hiệu suất theo từng thành viên trong kỳ
 */
export function buildMemberPerformanceList(
  members: TeamMember[],
  tasksInPeriod: WorkTask[],
  overtimeEntries: OvertimeEntry[],
  period: PeriodRange
): MemberPerformance[] {
  return members
    .map((member) => {
      const memberTasks = tasksInPeriod.filter((t) => {
        const assignees = t.assigneeIds || (t.assigneeId ? [t.assigneeId] : []);
        return assignees.includes(member.id);
      });

      const total = memberTasks.length;
      const completed = memberTasks.filter((t) => t.status === 'Hoàn thành').length;
      const inProgress = memberTasks.filter((t) => t.status === 'Đang thực hiện').length;
      const paused = memberTasks.filter((t) => t.status === 'Tạm dừng').length;
      const sumProg = memberTasks.reduce((s, t) => s + (t.progress || 0), 0);
      const avgProgress = total > 0 ? Math.round(sumProg / total) : 0;
      const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

      const memberOt = overtimeEntries
        .filter((e) => e.memberId === member.id && e.date >= period.startIso && e.date <= period.endIso)
        .reduce((s, e) => s + (e.hours || 0), 0);

      return {
        memberId: member.id,
        memberName: member.name,
        role: member.role,
        avatarColor: member.avatarColor,
        totalTasks: total,
        completedTasks: completed,
        inProgressTasks: inProgress,
        pausedTasks: paused,
        avgProgress,
        completionRate,
        overtimeHours: memberOt,
      };
    })
    .sort((a, b) => b.totalTasks - a.totalTasks || b.completionRate - a.completionRate);
}

/**
 * Tổng hợp hiệu suất theo từng máy / dự án trong kỳ
 */
export function buildMachinePerformanceList(
  machines: MachineProject[],
  tasksInPeriod: WorkTask[],
  incidents: IncidentEntry[],
  period: PeriodRange
): MachinePerformance[] {
  return machines
    .map((machine) => {
      const machineTasks = tasksInPeriod.filter(
        (t) => t.machineId === machine.id || t.mainContent === machine.name
      );

      const total = machineTasks.length;
      const completed = machineTasks.filter((t) => t.status === 'Hoàn thành').length;
      const inProgress = machineTasks.filter((t) => t.status === 'Đang thực hiện').length;
      const paused = machineTasks.filter((t) => t.status === 'Tạm dừng').length;
      const sumProg = machineTasks.reduce((s, t) => s + (t.progress || 0), 0);
      const avgProgress = total > 0 ? Math.round(sumProg / total) : 0;
      const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;

      const incidentCount = incidents.filter(
        (i) =>
          (i.machineId === machine.id || i.machineName === machine.name) &&
          i.occurredAt >= period.startIso &&
          i.occurredAt <= period.endIso
      ).length;

      return {
        machineId: machine.id,
        machineCode: machine.code,
        machineName: machine.name,
        status: machine.status,
        totalTasks: total,
        completedTasks: completed,
        inProgressTasks: inProgress,
        pausedTasks: paused,
        avgProgress,
        completionRate,
        incidentCount,
      };
    })
    .sort((a, b) => b.totalTasks - a.totalTasks || b.completionRate - a.completionRate);
}

/**
 * Tạo và tải xuống file Excel (.xlsx) báo cáo KPI & Tiến độ chuyên nghiệp bằng ExcelJS
 */
export async function exportDashboardExcel(
  period: PeriodRange,
  kpi: KpiMetrics,
  tasks: WorkTask[],
  members: TeamMember[],
  machines: MachineProject[],
  memberPerf: MemberPerformance[],
  machinePerf: MachinePerformance[]
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Automation Workplan System';
  workbook.created = new Date();

  // ----------------------------------------------------
  // Sheet 1: Tổng quan & KPI Báo Cáo
  // ----------------------------------------------------
  const summarySheet = workbook.addWorksheet('Tổng quan KPI', {
    views: [{ showGridLines: true }],
  });

  // Title
  summarySheet.mergeCells('A1:G1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = 'BÁO CÁO TỔNG QUAN TIẾN ĐỘ & CHỈ SỐ KPI TỰ ĐỘNG HÓA';
  titleCell.font = { name: 'Times New Roman', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' }, // Blue 900
  };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  summarySheet.getRow(1).height = 36;

  // Subtitle
  summarySheet.mergeCells('A2:G2');
  const subCell = summarySheet.getCell('A2');
  subCell.value = `Chu kỳ: ${period.label} (${period.subLabel}) · Ngày xuất: ${formatDateVi(getTodayIsoDate())}`;
  subCell.font = { name: 'Times New Roman', size: 11, italic: true };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  summarySheet.getRow(2).height = 22;

  // Space
  summarySheet.getRow(3).height = 12;

  // Header KPI Cards
  summarySheet.getCell('A4').value = '1. BẢNG CHỈ SỐ KPI CHÍNH';
  summarySheet.getCell('A4').font = { name: 'Times New Roman', size: 13, bold: true, color: { argb: 'FF1E40AF' } };

  const kpiHeaders = [
    'Chỉ số KPI',
    'Giá trị đạt được',
    'So với kỳ trước',
    'Chi tiết bổ sung',
    'Mục tiêu / Đánh giá',
  ];
  const kpiHeaderRow = summarySheet.getRow(5);
  kpiHeaders.forEach((h, idx) => {
    const cell = kpiHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Times New Roman', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });
  kpiHeaderRow.height = 26;

  const kpiData = [
    [
      'Tổng hạng mục công việc trong kỳ',
      `${kpi.totalTasks} công việc`,
      kpi.prevTotalTasks > 0
        ? `${kpi.isPositiveDelta ? '+' : ''}${kpi.deltaPercent}% (${kpi.prevTotalTasks} việc kỳ trước)`
        : 'Kỳ gốc',
      `Đang làm: ${kpi.inProgressTasks} | Xong: ${kpi.completedTasks} | Tạm dừng: ${kpi.pausedTasks}`,
      '100% kiểm soát tiến độ',
    ],
    [
      'Tỷ lệ hoàn thành đúng hạn (On-time Rate)',
      `${kpi.onTimeRate}%`,
      `${kpi.onTimeCompletedTasks} / ${kpi.totalTasks} việc`,
      `Hoàn thành tổng: ${kpi.completedTasks} việc`,
      kpi.onTimeRate >= 80 ? 'Đạt chuẩn xuất sắc (>=80%)' : 'Cần cải thiện',
    ],
    [
      'Tiến độ trung bình toàn bộ hạng mục',
      `${kpi.averageProgress}%`,
      'Thang đo 0 - 100%',
      `Tổng số công việc: ${kpi.totalTasks}`,
      kpi.averageProgress >= 75 ? 'Đạt chỉ tiêu' : 'Chậm tiến độ',
    ],
    [
      'Công việc trễ hạn / cảnh báo rủi ro',
      `${kpi.overdueTasks} việc trễ`,
      kpi.overdueTasks === 0 ? 'Tối ưu (0 việc)' : 'Cảnh báo tiến độ',
      `Tạm dừng: ${kpi.pausedTasks} | Chưa bắt đầu: ${kpi.notStartedTasks}`,
      kpi.overdueTasks === 0 ? 'An toàn' : 'Cần hỗ trợ gấp',
    ],
    [
      'Tổng giờ tăng ca & Sự cố phát sinh',
      `${formatHours(kpi.totalOvertimeHours)}h tăng ca`,
      `Quy đổi: ${formatHours(kpi.weightedOvertimeHours)}h`,
      `Sự cố phát sinh: ${kpi.totalIncidents} (Đã xử lý: ${kpi.resolvedIncidents})`,
      'Đối chiếu hiệu suất & an toàn',
    ],
  ];

  kpiData.forEach((rowVals, rIdx) => {
    const row = summarySheet.getRow(6 + rIdx);
    rowVals.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Times New Roman', size: 10, bold: cIdx === 1 };
      cell.alignment = { horizontal: cIdx === 0 ? 'left' : 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      if (rIdx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
    });
    row.height = 22;
  });

  // Member Performance Table
  const memberStartRow = 13;
  summarySheet.getCell(`A${memberStartRow}`).value = '2. HIỆU SUẤT THEO THÀNH VIÊN ĐẢM NHẬN';
  summarySheet.getCell(`A${memberStartRow}`).font = {
    name: 'Times New Roman',
    size: 13,
    bold: true,
    color: { argb: 'FF1E40AF' },
  };

  const memHeaders = [
    'STT',
    'Thành viên',
    'Vai trò',
    'Tổng việc',
    'Hoàn thành',
    'Đang làm',
    'Tỷ lệ hoàn thành',
    'Tiến độ TB',
    'Tăng ca (h)',
  ];
  const memHeaderRow = summarySheet.getRow(memberStartRow + 1);
  memHeaders.forEach((h, idx) => {
    const cell = memHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D9488' } }; // Teal
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });
  memHeaderRow.height = 24;

  memberPerf.forEach((mp, idx) => {
    const row = summarySheet.getRow(memberStartRow + 2 + idx);
    const vals = [
      idx + 1,
      mp.memberName,
      mp.role,
      mp.totalTasks,
      mp.completedTasks,
      mp.inProgressTasks,
      `${mp.completionRate}%`,
      `${mp.avgProgress}%`,
      formatHours(mp.overtimeHours),
    ];
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Times New Roman', size: 10 };
      cell.alignment = {
        horizontal: cIdx === 1 || cIdx === 2 ? 'left' : 'center',
        vertical: 'middle',
      };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
    });
    row.height = 20;
  });

  // Adjust column widths
  summarySheet.columns = [
    { width: 34 },
    { width: 28 },
    { width: 26 },
    { width: 38 },
    { width: 26 },
    { width: 14 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
  ];

  // ----------------------------------------------------
  // Sheet 2: Danh sách chi tiết công việc trong kỳ
  // ----------------------------------------------------
  const detailSheet = workbook.addWorksheet('Chi tiết công việc', {
    views: [{ showGridLines: true }],
  });

  // Title
  detailSheet.mergeCells('A1:J1');
  const dTitleCell = detailSheet.getCell('A1');
  dTitleCell.value = `DANH SÁCH CHI TIẾT CÔNG VIỆC — ${period.label.toUpperCase()}`;
  dTitleCell.font = { name: 'Times New Roman', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  dTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  dTitleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  detailSheet.getRow(1).height = 32;

  const taskHeaders = [
    'STT',
    'Mã máy',
    'Tên máy / Dự án',
    'Hạng mục công việc',
    'Chi tiết nội dung',
    'Người phụ trách',
    'Kế hoạch hoàn thành',
    'Trạng thái',
    'Tiến độ (%)',
    'Ghi chú / Đính kèm',
  ];

  const tHeaderRow = detailSheet.getRow(2);
  taskHeaders.forEach((h, idx) => {
    const cell = tHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });
  tHeaderRow.height = 26;

  // Build lookup maps
  const machineMap = new Map(machines.map((m) => [m.id, m]));
  const memberMap = new Map(members.map((m) => [m.id, m]));

  tasks.forEach((task, idx) => {
    const row = detailSheet.getRow(3 + idx);
    const machine = task.machineId ? machineMap.get(task.machineId) : null;
    const machineCode = machine ? machine.code : '—';
    const machineName = machine ? machine.name : task.mainContent || '—';

    const assignees = task.assigneeIds || (task.assigneeId ? [task.assigneeId] : []);
    const assigneeNames = assignees
      .map((id) => memberMap.get(id)?.name || id)
      .join(', ') || 'Chưa phân công';

    const attNames = task.attachments?.map((a) => a.name).join('; ') || '';
    const noteText = [task.notes, attNames ? `[File: ${attNames}]` : ''].filter(Boolean).join(' - ');

    const rowVals = [
      idx + 1,
      machineCode,
      machineName,
      task.mainContent,
      task.detailContent || '—',
      assigneeNames,
      formatDateVi(task.targetDate),
      task.status,
      `${task.progress}%`,
      noteText || '—',
    ];

    rowVals.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Times New Roman', size: 10 };
      cell.alignment = {
        horizontal: cIdx === 0 || cIdx === 1 || cIdx === 6 || cIdx === 7 || cIdx === 8 ? 'center' : 'left',
        vertical: 'middle',
      };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };

      // Status color highlights
      if (cIdx === 7) {
        if (task.status === 'Hoàn thành') {
          cell.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: 'FF047857' } };
        } else if (task.status === 'Đang thực hiện') {
          cell.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: 'FF1D4ED8' } };
        } else if (task.status === 'Tạm dừng') {
          cell.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: 'FFB45309' } };
        }
      }

      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
    });
    row.height = 22;
  });

  detailSheet.columns = [
    { width: 6 },
    { width: 14 },
    { width: 26 },
    { width: 30 },
    { width: 36 },
    { width: 24 },
    { width: 18 },
    { width: 16 },
    { width: 14 },
    { width: 32 },
  ];

  // Write file buffer and trigger download in browser
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const fileNameSlug = period.label.toLowerCase().replace(/[^a-z0-9]/g, '-');
  link.download = `bao-cao-cong-viec-${fileNameSlug}-${getTodayIsoDate()}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
