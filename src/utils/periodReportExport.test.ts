import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPeriodDetailColumns,
  buildPeriodDetailRows,
  fitImageInsideBox,
  paginateRows,
} from './periodReportExport';
import {
  DEFAULT_REPORT_FILTERS,
  buildPeriodReportData,
  getWeekRangeForDate,
} from './progressReports';
import type { MachineProject, TeamMember, WorkTask } from '../types/workplan';

const MEMBERS: TeamMember[] = [
  { id: 'm1', name: 'Bùi Văn Thoại', role: 'Trưởng nhóm', username: 'thoai', isAdmin: true },
  { id: 'm2', name: 'Nguyễn Văn An', role: 'Kỹ sư PLC', username: 'an', isAdmin: false },
];

const MACHINES: MachineProject[] = [
  {
    id: 'mac-1',
    code: 'M1-01',
    name: 'Máy lắp ráp M-LINE',
    description: '',
    line: 'M-LINE',
    startDate: '2026-12-01',
    status: 'Đang triển khai',
    updatedAt: '2026-12-20',
  },
];

const TASKS: WorkTask[] = [
  {
    id: 't1',
    createdAt: '2026-12-28',
    machineId: 'mac-1',
    mainContent: 'Lập trình PLC chu trình chính',
    detailContent: 'Test cảm biến',
    targetDate: '2026-12-30',
    completedAt: '2026-12-30',
    assigneeId: 'm1',
    status: 'Hoàn thành',
    progress: 100,
    attachments: [],
    notes: 'OK',
  },
  {
    id: 't2',
    createdAt: '2026-12-20',
    machineId: 'mac-1',
    mainContent: 'Cân chỉnh cơ khí bàn xoay',
    detailContent: '',
    targetDate: '2026-12-24',
    assigneeId: 'm2',
    status: 'Đang thực hiện',
    progress: 55,
    attachments: [],
    notes: 'Chờ bạc đạn',
  },
];

test('buildPeriodDetailColumns toggles assignee column cleanly and keeps exact PPTX width budget', () => {
  const withAssignee = buildPeriodDetailColumns(true);
  const withoutAssignee = buildPeriodDetailColumns(false);

  assert.equal(withAssignee.some((c) => c.key === 'assignee'), true);
  assert.equal(withoutAssignee.some((c) => c.key === 'assignee'), false);
  assert.equal(withoutAssignee.length, withAssignee.length - 1);

  const sumWith = withAssignee.reduce((s, c) => s + c.pptxWidth, 0);
  const sumWithout = withoutAssignee.reduce((s, c) => s + c.pptxWidth, 0);
  assert.ok(Math.abs(sumWith - 9.3) < 0.01);
  assert.ok(Math.abs(sumWithout - 9.3) < 0.01);
});

test('buildPeriodDetailRows deduplicates carry-over tasks and includes LINE metadata', () => {
  const wk = getWeekRangeForDate('2026-12-30');
  const period = buildPeriodReportData({
    mode: 'weekly',
    startIso: wk.startIso,
    endIso: wk.endIso,
    label: wk.label,
    tasks: TASKS,
    machines: MACHINES,
    incidents: [],
    overtimeEntries: [],
    members: MEMBERS,
    filters: DEFAULT_REPORT_FILTERS,
    todayIso: '2026-12-30',
  });

  const rows = buildPeriodDetailRows({
    period,
    machines: MACHINES,
    members: MEMBERS,
    refDateIso: '2026-12-30',
  });

  assert.equal(rows.length, 2);
  assert.equal(rows[0].lineText, 'M-LINE');
  assert.equal(rows[0].sectionTag, 'in_period');
  assert.equal(rows[1].sectionTag, 'carry_over');
  assert.equal(rows[0].assigneeText, 'Văn Thoại');
});

test('paginateRows splits cleanly into 10-row slides and fitImageInsideBox preserves aspect ratio', () => {
  const items = Array.from({ length: 23 }, (_, i) => i + 1);
  const pages = paginateRows(items, 10);
  assert.deepEqual(pages.map((p) => p.length), [10, 10, 3]);

  const fitted = fitImageInsideBox(1000, 500, 400, 300);
  assert.equal(Math.round(fitted.width), 400);
  assert.equal(Math.round(fitted.height), 200);
  assert.equal(Math.round(fitted.offsetX), 0);
  assert.equal(Math.round(fitted.offsetY), 50);
});

test('formatProgressReportFilename formats clean Daily, Weekly (WXX), and Monthly filenames with AUTO1- prefix and no assignee suffix', async () => {
  const { formatProgressReportFilename } = await import('./progressReports');
  assert.equal(
    formatProgressReportFilename('weekly', '2026-12-26', 'xlsx'),
    'AUTO1-bao-cao-tuan-W53-2026-12-26.xlsx'
  );
  assert.equal(
    formatProgressReportFilename('weekly', '2026-12-28', 'pptx'),
    'AUTO1-bao-cao-tuan-W53-2026-12-26.pptx'
  );
  assert.equal(
    formatProgressReportFilename('weekly', '2026-01-05', 'xlsx'),
    'AUTO1-bao-cao-tuan-W02-2026-01-03.xlsx'
  );
  assert.equal(
    formatProgressReportFilename('monthly', '2026-12-01', 'xlsx'),
    'AUTO1-bao-cao-thang-2026-12.xlsx'
  );
  assert.equal(
    formatProgressReportFilename('monthly', '2026-12-01', 'pptx'),
    'AUTO1-bao-cao-thang-2026-12.pptx'
  );
  assert.equal(
    formatProgressReportFilename('daily', '2026-12-30', 'xlsx'),
    'AUTO1-bao-cao-ngay-2026-12-30.xlsx'
  );
  assert.equal(
    formatProgressReportFilename('daily', '2026-12-30', 'pptx'),
    'AUTO1-bao-cao-ngay-2026-12-30.pptx'
  );
});
