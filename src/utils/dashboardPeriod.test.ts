import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getIsoWeekNumber,
  getIsoWeekRange,
  getIsoWeeksInYear,
  getWeekPeriod,
  getMonthPeriod,
  getYearPeriod,
  getCustomPeriod,
  filterTasksInPeriod,
  computeKpiMetrics,
  buildTimeSeriesData,
  buildMemberPerformanceList,
  buildMachinePerformanceList,
} from './dashboardPeriod';
import { WorkTask, TeamMember, MachineProject, OvertimeEntry, IncidentEntry } from '../types/workplan';

test('getIsoWeekNumber and getIsoWeekRange calculate ISO 8601 weeks accurately', () => {
  // Test 2026-12-04 is in week 49
  const d = new Date(2026, 11, 4);
  const weekInfo = getIsoWeekNumber(d);
  assert.equal(weekInfo.year, 2026);
  assert.equal(weekInfo.week, 49);

  // Week 49 range must be Monday 2026-11-30 to Sunday 2026-12-06
  const range49 = getIsoWeekRange(2026, 49);
  assert.equal(range49.start, '2026-11-30');
  assert.equal(range49.end, '2026-12-06');

  // Week 1 range of 2026
  const range1 = getIsoWeekRange(2026, 1);
  assert.equal(range1.start, '2025-12-29');
  assert.equal(range1.end, '2026-01-04');

  // Total weeks in 2026
  assert.equal(getIsoWeeksInYear(2026), 53);
});

test('Period generators create accurate periods with previous comparative periods', () => {
  const weekP = getWeekPeriod(2026, 49);
  assert.equal(weekP.type, 'week');
  assert.equal(weekP.startIso, '2026-11-30');
  assert.equal(weekP.endIso, '2026-12-06');
  assert.equal(weekP.prevRange.startIso, '2026-11-23');
  assert.equal(weekP.prevRange.endIso, '2026-11-29');

  const monthP = getMonthPeriod(2026, 12);
  assert.equal(monthP.type, 'month');
  assert.equal(monthP.startIso, '2026-12-01');
  assert.equal(monthP.endIso, '2026-12-31');
  assert.equal(monthP.prevRange.startIso, '2026-11-01');
  assert.equal(monthP.prevRange.endIso, '2026-11-30');

  const yearP = getYearPeriod(2026);
  assert.equal(yearP.type, 'year');
  assert.equal(yearP.startIso, '2026-01-01');
  assert.equal(yearP.endIso, '2026-12-31');
  assert.equal(yearP.prevRange.startIso, '2025-01-01');

  const customP = getCustomPeriod('2026-11-01', '2026-11-15');
  assert.equal(customP.type, 'custom');
  assert.equal(customP.startIso, '2026-11-01');
  assert.equal(customP.endIso, '2026-11-15');
});

test('filterTasksInPeriod and computeKpiMetrics evaluate tasks, overtime, and incidents', () => {
  const dummyTasks: (WorkTask & { completedAt?: string })[] = [
    {
      id: 'task-1',
      mainContent: 'Thiết kế tủ điện',
      detailContent: 'Sơ đồ nguyên lý',
      status: 'Hoàn thành',
      progress: 100,
      targetDate: '2026-12-02',
      completedAt: '2026-12-01',
      createdAt: '2026-11-28',
      machineId: 'm-1',
      assigneeId: 'u-1',
      assigneeIds: ['u-1'],
      notes: '',
      attachments: [],
    },
    {
      id: 'task-2',
      mainContent: 'Lắp ráp cơ khí',
      detailContent: 'Khung nhôm định hình',
      status: 'Đang thực hiện',
      progress: 60,
      targetDate: '2026-12-05',
      createdAt: '2026-12-01',
      machineId: 'm-1',
      assigneeId: 'u-2',
      assigneeIds: ['u-2'],
      notes: '',
      attachments: [],
    },
    {
      id: 'task-3',
      mainContent: 'Hàn khung máy',
      detailContent: 'Hàn tig inox',
      status: 'Tạm dừng',
      progress: 40,
      targetDate: '2026-12-20', // Out of week 49
      createdAt: '2026-11-20',
      machineId: 'm-2',
      assigneeId: 'u-1',
      assigneeIds: ['u-1'],
      notes: '',
      attachments: [],
    },
  ];

  const inWeek49 = filterTasksInPeriod(dummyTasks, '2026-11-30', '2026-12-06', 'target');
  assert.equal(inWeek49.length, 2);

  const prevTasks: WorkTask[] = [
    {
      id: 'task-old',
      mainContent: 'Bản vẽ cũ',
      detailContent: '',
      status: 'Hoàn thành',
      progress: 100,
      targetDate: '2026-11-25',
      createdAt: '2026-11-15',
      assigneeId: 'u-1',
      notes: '',
      attachments: [],
    },
  ];

  const dummyOt: OvertimeEntry[] = [
    {
      id: 'ot-1',
      date: '2026-12-02',
      hours: 2.5,
      dayType: 'Ngày thường',
      memberId: 'u-1',
      content: 'Tăng ca hoàn thiện tủ',
      notes: '',
      createdAt: '2026-12-02',
    },
  ];

  const dummyInc: IncidentEntry[] = [
    {
      id: 'inc-1',
      occurredAt: '2026-12-03',
      repairTime: '1.5h',
      machineName: 'Máy 1',
      description: 'Lỗi van khí',
      resolution: 'Thay thế van',
      status: 'Đã khắc phục',
      assigneeId: 'u-1',
      attachments: [],
    },
  ];

  const period = getWeekPeriod(2026, 49);
  const kpi = computeKpiMetrics(inWeek49, prevTasks, dummyOt, dummyInc, period);

  assert.equal(kpi.totalTasks, 2);
  assert.equal(kpi.prevTotalTasks, 1);
  assert.equal(kpi.deltaPercent, 100);
  assert.equal(kpi.completedTasks, 1);
  assert.equal(kpi.inProgressTasks, 1);
  assert.equal(kpi.onTimeRate, 50); // 1 out of 2 completed on time
  assert.equal(kpi.averageProgress, 80); // (100 + 60)/2 = 80
  assert.equal(kpi.totalOvertimeHours, 2.5);
  assert.equal(kpi.totalIncidents, 1);
});

test('buildTimeSeriesData builds 7 data points for week period', () => {
  const dummyTasks: WorkTask[] = [
    {
      id: 'task-1',
      mainContent: 'Lắp ráp',
      detailContent: 'Module cấp phôi',
      status: 'Hoàn thành',
      progress: 100,
      targetDate: '2026-11-30',
      createdAt: '2026-11-25',
      assigneeId: 'u-1',
      notes: '',
      attachments: [],
    },
  ];
  const period = getWeekPeriod(2026, 49);
  const points = buildTimeSeriesData(dummyTasks, [], period, 'target');
  assert.equal(points.length, 7);
  assert.equal(points[0].plannedCount, 1);
  assert.equal(points[0].completedCount, 1);
  assert.equal(points[1].plannedCount, 0);
});
