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
  assert.equal(wk.startIso, '2026-12-26'); // Saturday
  assert.equal(wk.endIso, '2027-01-01'); // Friday
  assert.equal(wk.label, 'Tuần W53: 26/12/2026 (T7) - 01/01/2027 (T6)');

  // Saturday itself anchors the start of its own week
  const satWk = getWeekRangeForDate('2026-12-26');
  assert.equal(satWk.startIso, '2026-12-26');
  assert.equal(satWk.endIso, '2027-01-01');

  // Friday itself anchors the end of its own week
  const friWk = getWeekRangeForDate('2027-01-01');
  assert.equal(friWk.startIso, '2026-12-26');
  assert.equal(friWk.endIso, '2027-01-01');

  // Next Saturday shifts cleanly +7 days into next week
  const nextWk = getWeekRangeForDate('2027-01-02');
  assert.equal(nextWk.startIso, '2027-01-02');
  assert.equal(nextWk.endIso, '2027-01-08');

  const month = getMonthRange('2026-12');
  assert.equal(month.startIso, '2026-12-01');
  assert.equal(month.endIso, '2026-12-31');
});

test('detectGroupTag identifies JIG and AUTO 2 keywords accurately', () => {
  assert.equal(detectGroupTag('JIG-01 Đồ gá cảm biến'), 'JIG');
  assert.equal(detectGroupTag('Cải tiến line AUTO 2'), 'AUTO 2');
  assert.equal(detectGroupTag('Lắp ráp băng tải mới'), null);
});

test('buildDailyReportData aggregates Completed Today (VN tz), prioritized In Progress, KPIs, and Zalo template', async () => {
  const { toVietnamIsoDate, formatDailyCompletedBadge } = await import('./progressReports');

  // 2026-12-29T18:30:00Z is 2026-12-30 01:30 in Asia/Ho_Chi_Minh (UTC+7)
  assert.equal(toVietnamIsoDate('2026-12-29T18:30:00Z'), '2026-12-30');
  assert.equal(toVietnamIsoDate('2026-12-30'), '2026-12-30');

  const extendedTasks: WorkTask[] = [
    ...TASKS,
    {
      id: 't5',
      createdAt: '2026-12-29',
      machineId: 'mac-2',
      mainContent: 'Kiểm tra nguồn 24V (xong UTC đêm)',
      detailContent: '',
      targetDate: '2026-12-30',
      completedAt: '2026-12-29T19:00:00Z', // 2026-12-30 02:00 VN
      assigneeId: 'm1',
      status: 'Hoàn thành',
      progress: 100,
      attachments: [],
      notes: '',
    },
    {
      id: 't6',
      createdAt: '2026-12-29',
      machineId: 'mac-1',
      mainContent: 'Hàn khung phụ (hạn hôm nay)',
      detailContent: '',
      targetDate: '2026-12-30',
      assigneeId: 'm2',
      status: 'Đang thực hiện',
      progress: 50,
      attachments: [],
      notes: '',
    },
    {
      id: 't7',
      createdAt: '2026-12-29',
      machineId: 'mac-1',
      mainContent: 'Đặt hàng bulong dài hạn',
      detailContent: '',
      targetDate: '2027-01-15',
      assigneeId: 'm1',
      status: 'Đang thực hiện',
      progress: 15,
      attachments: [],
      notes: '',
    },
  ];

  const daily = buildDailyReportData({
    dateIso: '2026-12-30',
    tasks: extendedTasks,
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

  // Block 1: t1 (on time), t5 (on time via VN tz), t3 (late 1 day)
  assert.equal(daily.kpi.completedToday, 3);
  assert.equal(daily.completedTodayList.length, 3);
  assert.equal(formatDailyCompletedBadge(TASKS[0], '2026-12-30').zaloLabel, 'Đúng hạn');
  assert.equal(formatDailyCompletedBadge(TASKS[2], '2026-12-30').zaloLabel, 'Trễ 1 ngày');
  assert.equal(
    formatDailyCompletedBadge(TASKS[2], '2026-12-30').label,
    '✓ Hoàn thành (Quá hạn 1 ngày · Xong: 30/12/2026)'
  );

  // Block 2 priority: overdue (t2) -> due today (t6) -> due soon (t4) -> normal (t7)
  assert.deepEqual(
    daily.inProgressList.map((t) => t.id),
    ['t2', 't6', 't4', 't7']
  );
  assert.equal(daily.kpi.inProgress, 4);
  assert.equal(daily.kpi.overdueInProgress, 1);
  assert.equal(daily.kpi.incidentsToday, 1);
  assert.equal(daily.kpi.overtimeHoursToday, 2.5);

  const zalo = buildZaloSummaryText({
    mode: 'daily',
    daily,
    members: MEMBERS,
    machines: MACHINES,
    filters: DEFAULT_REPORT_FILTERS,
    todayIso: '2026-12-30',
  });
  assert.equal(zalo.includes('📅 BÁO CÁO CÔNG VIỆC NGÀY 30/12/2026'), true);
  assert.equal(zalo.includes('✅ ĐÃ HOÀN THÀNH TRONG NGÀY (3 việc):'), true);
  assert.equal(zalo.includes('🔄 ĐANG THỰC HIỆN (4 việc):'), true);
  assert.equal(zalo.includes('[Trễ 1 ngày]'), true);
  assert.equal(zalo.includes('[Đúng hạn]'), true);
  assert.equal(zalo.includes('Quá hạn 3 ngày'), true);
  assert.equal(zalo.includes('⚠️ Sự cố / Tăng ca:'), true);
  assert.equal(zalo.includes('(Văn Thoại)'), true);

  const zaloNoAssignee = buildZaloSummaryText({
    mode: 'daily',
    daily,
    members: MEMBERS,
    machines: MACHINES,
    filters: DEFAULT_REPORT_FILTERS,
    todayIso: '2026-12-30',
    includeAssignee: false,
  });
  assert.equal(zaloNoAssignee.includes('(Văn Thoại)'), false);
  assert.equal(zaloNoAssignee.includes('(Văn An)'), false);
  assert.equal(zaloNoAssignee.includes('[Đúng hạn]'), true);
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

  assert.equal(report.kpi.totalTasks, 4); // t1, t2 (Sun 27/12), t3, t4 inside Sat 26/12 - Fri 01/01
  assert.equal(report.kpi.completedTasks, 2);
  assert.equal(report.kpi.onTimeCompleted, 1); // t1
  assert.equal(report.kpi.completedLateCount, 1); // t3
  assert.equal(report.kpi.onTimeRatePct, 50);
  assert.equal(report.trendSeries.length, 7);
  assert.deepEqual(
    report.trendSeries.map((b) => b.label),
    [
      'T7 (26/12)',
      'CN (27/12)',
      'T2 (28/12)',
      'T3 (29/12)',
      'T4 (30/12)',
      'T5 (31/12)',
      'T6 (01/01)',
    ]
  );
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

test('buildDailySingleSheetWorkbook produces one BaoCao_Ngay sheet with only KPI, Completed, and In Progress sections', async () => {
  const { buildDailySingleSheetWorkbook } = await import('./progressReports');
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
        hours: 2,
        dayType: 'Ngày thường',
        content: 'Hiệu chỉnh ray vít',
        notes: '{"v":2,"raw":"hidden"}',
        createdAt: '2026-12-30',
      },
    ],
    filters: DEFAULT_REPORT_FILTERS,
  });

  const wbNoAssignee = buildDailySingleSheetWorkbook({
    daily,
    members: MEMBERS,
    machines: MACHINES,
    filters: DEFAULT_REPORT_FILTERS,
    refDate: '2026-12-30',
    includeAssignee: false,
  });
  assert.equal(wbNoAssignee.worksheets.length, 1);
  const ws = wbNoAssignee.worksheets[0];
  assert.equal(ws.name, 'BaoCao_Ngay');
  assert.equal(ws.columnCount, 10);
  assert.equal(ws.getCell(1, 1).value, 'BÁO CÁO CÔNG VIỆC NGÀY 30/12/2026');
  assert.equal(ws.getCell(1, 1).fill?.type, 'pattern');
  if (ws.getCell(1, 1).fill?.type === 'pattern') {
    assert.equal(ws.getCell(1, 1).fill.fgColor?.argb, 'FF1E3A8A');
  }

  const allTextNoAssignee: string[] = [];
  ws.eachRow((row) => {
    row.eachCell((cell) => {
      if (cell.value != null) allTextNoAssignee.push(String(cell.value));
    });
  });
  const joinedNo = allTextNoAssignee.join('\n');
  assert.equal(joinedNo.includes('HOÀN THÀNH TRONG NGÀY'), true);
  assert.equal(joinedNo.includes('ĐANG THỰC HIỆN'), true);
  assert.equal(joinedNo.includes('✅ 1. CÔNG VIỆC ĐÃ HOÀN THÀNH TRONG NGÀY (2 việc)'), true);
  assert.equal(joinedNo.includes('🔄 2. CÔNG VIỆC ĐANG THỰC HIỆN (2 việc)'), true);
  // Section 3 (Incidents & Overtime table) must never appear
  assert.equal(joinedNo.includes('3. SỰ CỐ & GIỜ TĂNG CA TRONG NGÀY'), false);
  assert.equal(joinedNo.includes('Kẹt phôi vít M3'), false);
  assert.equal(joinedNo.includes('Hiệu chỉnh ray vít'), false);
  assert.equal(joinedNo.includes('{"v":2'), false);
  assert.equal(joinedNo.includes('Người đảm nhận'), false);
  assert.equal(joinedNo.includes('Nguyễn Văn An'), false);
  assert.equal(joinedNo.includes('Bùi Văn Thoại'), false);

  const wbWithAssignee = buildDailySingleSheetWorkbook({
    daily,
    members: MEMBERS,
    machines: MACHINES,
    filters: DEFAULT_REPORT_FILTERS,
    refDate: '2026-12-30',
    includeAssignee: true,
  });
  assert.equal(wbWithAssignee.worksheets.length, 1);
  const wsWith = wbWithAssignee.worksheets[0];
  assert.equal(wsWith.columnCount, 11);
  const allTextWith: string[] = [];
  wsWith.eachRow((row) => {
    row.eachCell((cell) => {
      if (cell.value != null) allTextWith.push(String(cell.value));
    });
  });
  const joinedWith = allTextWith.join('\n');
  assert.equal(joinedWith.includes('Người đảm nhận'), true);
  assert.equal(joinedWith.includes('Nguyễn Văn An'), true);
  assert.equal(joinedWith.includes('Bùi Văn Thoại'), true);
  assert.equal(joinedWith.includes('3. SỰ CỐ & GIỜ TĂNG CA TRONG NGÀY'), false);
  assert.equal(joinedWith.includes('Kẹt phôi vít M3'), false);
  assert.equal(joinedWith.includes('{"v":2'), false);
});

