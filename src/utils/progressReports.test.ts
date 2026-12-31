import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_REPORT_FILTERS,
  buildDailyReportData,
  buildPeriodReportData,
  buildProjectProgressData,
  buildZaloSummaryText,
  detectGroupTag,
  getMonthRange,
  getWeekRangeForDate,
  shiftIsoDate,
  shiftMonthIso,
} from './progressReports';
import type {
  IncidentEntry,
  MachineProject,
  TeamMember,
  WorkTask,
} from '../types/workplan';

const MEMBERS: TeamMember[] = [
  { id: 'm1', name: 'Bùi Văn Thoại', role: 'Trưởng nhóm', username: 'thoai', isAdmin: true },
  { id: 'm2', name: 'Nguyễn Văn An', role: 'Kỹ sư PLC', username: 'an', isAdmin: false },
];

const MACHINES: MachineProject[] = [
  {
    id: 'mac-1',
    code: 'JIG-01',
    name: 'JIG kiểm tra cảm biến',
    description: 'Đồ gá kiểm tra cụm dây',
    startDate: '2026-12-01',
    status: 'Đang triển khai',
    updatedAt: '2026-12-20',
  },
  {
    id: 'mac-2',
    code: 'M-202',
    name: 'Máy cấp vít tự động AUTO 2',
    description: 'Line B2',
    startDate: '2026-12-05',
    status: 'Chạy thử FAT/SAT',
    updatedAt: '2026-12-22',
  },
];

const TASKS: WorkTask[] = [
  {
    id: 't1',
    createdAt: '2026-12-28',
    machineId: 'mac-1',
    mainContent: 'Hoàn thiện bản vẽ 3D JIG',
    detailContent: 'Xuất file gia công',
    targetDate: '2026-12-30',
    completedAt: '2026-12-30',
    assigneeId: 'm1',
    status: 'Hoàn thành',
    progress: 100,
    attachments: [],
    notes: '',
  },
  {
    id: 't2',
    createdAt: '2026-12-20',
    machineId: 'mac-1',
    mainContent: 'Lắp đặt xy lanh kẹp',
    detailContent: 'Chờ đồ về',
    targetDate: '2026-12-27',
    assigneeId: 'm2',
    status: 'Đang thực hiện',
    progress: 60,
    attachments: [],
    notes: '',
  },
  {
    id: 't3',
    createdAt: '2026-12-26',
    machineId: 'mac-2',
    mainContent: 'Lập trình PLC AUTO 2',
    detailContent: 'Test tín hiệu servo',
    targetDate: '2026-12-29',
    completedAt: '2026-12-30',
    assigneeId: 'm2',
    status: 'Hoàn thành',
    progress: 100,
    attachments: [],
    notes: '',
  },
  {
    id: 't4',
    createdAt: '2026-12-30',
    machineId: 'mac-2',
    mainContent: 'Chạy thử có tải',
    detailContent: '200 chu kỳ liên tục',
    targetDate: '2026-12-31',
    assigneeId: 'm1',
    status: 'Đang thực hiện',
    progress: 20,
    attachments: [],
    notes: '',
  },
];

const INCIDENTS: IncidentEntry[] = [
  {
    id: 'inc-1',
    occurredAt: '2026-12-30',
    repairTime: '45 phút',
    machineId: 'mac-2',
    machineName: 'Máy cấp vít tự động AUTO 2',
    description: 'Kẹt phôi vít M3',
    resolution: 'Cần căn chỉnh lại ray rung',
    assigneeId: 'm2',
    status: 'Đang xử lý',
    attachments: [],
  },
];

test('date and ISO week helpers calculate exact boundaries across year rollover', () => {
  assert.equal(shiftIsoDate('2026-12-30', 1), '2026-12-31');
  assert.equal(shiftIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftMonthIso('2026-12', 1), '2027-01');
  assert.equal(shiftMonthIso('2026-01', -1), '2025-12');

  const wk = getWeekRangeForDate('2026-12-30');
  assert.equal(wk.week, 53);
  assert.equal(wk.startIso, '2026-12-28');
  assert.equal(wk.endIso, '2027-01-03');
  assert.equal(wk.label.includes('Tuần 53:'), true);

  const month = getMonthRange('2026-12');
  assert.equal(month.startIso, '2026-12-01');
  assert.equal(month.endIso, '2026-12-31');
});

test('detectGroupTag identifies JIG and AUTO 2 keywords accurately', () => {
  assert.equal(detectGroupTag('JIG-01 Đồ gá cảm biến'), 'JIG');
  assert.equal(detectGroupTag('Cải tiến line AUTO 2'), 'AUTO 2');
  assert.equal(detectGroupTag('Lắp ráp băng tải mới'), null);
});

test('buildDailyReportData aggregates KPIs, today results, and tomorrow backlog', () => {
  const daily = buildDailyReportData({
    dateIso: '2026-12-30',
    tasks: TASKS,
    machines: MACHINES,
    incidents: INCIDENTS,
    overtimeEntries: [
      {
        id: 'ot-1',
        date: '2026-12-30',
        memberId: 'm2',
        hours: 2.5,
        dayType: 'Ngày thường',
        content: 'Test AUTO 2',
        notes: '',
        createdAt: '2026-12-30',
      },
    ],
    filters: DEFAULT_REPORT_FILTERS,
  });

  assert.equal(daily.kpi.completedToday, 2); // t1 and t3 completedAt 2026-12-30
  assert.equal(daily.kpi.inProgress, 2); // t2 and t4
  assert.equal(daily.kpi.overdue, 1); // t2 due 2026-12-27
  assert.equal(daily.kpi.incidentsToday, 1);
  assert.equal(daily.kpi.overtimeHoursToday, 2.5);
  assert.equal(daily.tomorrowAndBacklog.length, 2); // t2 overdue + t4 due tomorrow
});

test('buildPeriodReportData computes weekly trend, donut slices, late completion rate, and workload', () => {
  const wk = getWeekRangeForDate('2026-12-30');
  const report = buildPeriodReportData({
    mode: 'weekly',
    startIso: wk.startIso,
    endIso: wk.endIso,
    label: wk.label,
    tasks: TASKS,
    machines: MACHINES,
    incidents: INCIDENTS,
    overtimeEntries: [],
    members: MEMBERS,
    filters: DEFAULT_REPORT_FILTERS,
    todayIso: '2026-12-30',
  });

  assert.equal(report.kpi.totalTasks, 3); // t1, t3, t4 inside 28/12 - 03/01
  assert.equal(report.kpi.completedTasks, 2);
  assert.equal(report.kpi.onTimeCompleted, 1); // t1
  assert.equal(report.kpi.completedLateCount, 1); // t3
  assert.equal(report.kpi.onTimeRatePct, 50);
  assert.equal(report.trendSeries.length, 7);
  assert.equal(report.statusDonut.length, 4);
  assert.equal(report.carryOverTasks.some((t) => t.id === 't2'), true);

  const zalo = buildZaloSummaryText({
    mode: 'weekly',
    period: report,
    members: MEMBERS,
    machines: MACHINES,
    filters: DEFAULT_REPORT_FILTERS,
    todayIso: '2026-12-30',
  });
  assert.equal(zalo.includes('BÁO CÁO TUẦN'), true);
  assert.equal(zalo.includes('50%'), true);
  assert.equal(zalo.includes('Quá hạn 1 ngày'), true);
});

test('buildProjectProgressData respects group filter and computes 6-stage matrix', () => {
  const jigOnly = buildProjectProgressData({
    machines: MACHINES,
    tasks: TASKS,
    incidents: INCIDENTS,
    materials: [],
    members: MEMBERS,
    filters: { ...DEFAULT_REPORT_FILTERS, teamGroup: 'JIG' },
    todayIso: '2026-12-30',
  });

  assert.equal(jigOnly.length, 1);
  assert.equal(jigOnly[0].machine.code, 'JIG-01');
  assert.equal(jigOnly[0].stages.length, 6);
  assert.equal(jigOnly[0].stats.activeOverdue, 1);
  assert.equal(jigOnly[0].stats.completedOnTime, 1);
});
