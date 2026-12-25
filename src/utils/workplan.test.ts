import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TEAM_MEMBERS,
  DEFAULT_WORK_TASKS,
  MEMBERS_STORAGE_KEY,
  TASKS_STORAGE_KEY,
  addTeamMember,
  clampProgress,
  computeSummaryStats,
  diffIsoDays,
  filterTasks,
  formatDateVi,
  formatFileSize,
  getTaskCompletionTimeliness,
  getTaskOverdueDays,
  isTaskCompletedLate,
  isTaskOverdue,
  loadMembersFromStorage,
  loadTasksFromStorage,
  resolveCompletedAtForStatus,
  resolveProgressForStatus,
  saveToStorage,
} from './workplan';
import { MAX_TEAM_MEMBERS, TeamMember } from '../types/workplan';
import { normalizeTeamMember } from './rbac';

test('formatDateVi formats ISO YYYY-MM-DD to Vietnamese DD/MM/YYYY', () => {
  assert.equal(formatDateVi('2026-11-20'), '20/11/2026');
  assert.equal(formatDateVi('2026-01-05'), '05/01/2026');
  assert.equal(formatDateVi(''), '—');
});

test('isTaskOverdue flags past due tasks unless status is Hoàn thành', () => {
  assert.equal(
    isTaskOverdue({ targetDate: '2026-11-18', status: 'Đang thực hiện' }, '2026-11-20'),
    true
  );
  assert.equal(
    isTaskOverdue({ targetDate: '2026-11-18', status: 'Tạm dừng' }, '2026-11-20'),
    true
  );
  assert.equal(
    isTaskOverdue({ targetDate: '2026-11-18', status: 'Hoàn thành' }, '2026-11-20'),
    false
  );
  assert.equal(
    isTaskOverdue({ targetDate: '2026-11-20', status: 'Đang thực hiện' }, '2026-11-20'),
    false
  );
});

test('filterTasks filters by status, assigneeId, machineId, search query, and combinations', () => {
  const byStatus = filterTasks(
    DEFAULT_WORK_TASKS,
    { status: 'Hoàn thành', assigneeId: 'all', machineId: 'all', search: '' },
    DEFAULT_TEAM_MEMBERS
  );
  assert.equal(byStatus.length, 2);
  assert.ok(byStatus.every((t) => t.status === 'Hoàn thành'));

  const byAssignee = filterTasks(
    DEFAULT_WORK_TASKS,
    { status: 'all', assigneeId: 'mem-1', machineId: 'all', search: '' },
    DEFAULT_TEAM_MEMBERS
  );
  assert.equal(byAssignee.length, 1);
  assert.equal(byAssignee[0].id, 'task-1');

  const byMachineName = filterTasks(
    DEFAULT_WORK_TASKS,
    {
      status: 'all',
      assigneeId: 'all',
      machineId: 'name:Lập trình PLC S7-1500 trạm cấp phôi tự động',
      search: '',
    },
    DEFAULT_TEAM_MEMBERS
  );
  assert.equal(byMachineName.length, 1);
  assert.equal(byMachineName[0].id, 'task-1');

  const bySearch = filterTasks(
    DEFAULT_WORK_TASKS,
    { status: 'all', assigneeId: 'all', machineId: 'all', search: 'camera' },
    DEFAULT_TEAM_MEMBERS
  );
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].id, 'task-3');

  const combined = filterTasks(
    DEFAULT_WORK_TASKS,
    {
      status: 'Đang thực hiện',
      assigneeId: 'mem-5',
      machineId: 'all',
      search: 'FAT',
    },
    DEFAULT_TEAM_MEMBERS
  );
  assert.equal(combined.length, 1);
  assert.equal(combined[0].id, 'task-5');
});

test('computeSummaryStats computes accurate totals, overdue count, and averageProgress', () => {
  const stats = computeSummaryStats(DEFAULT_WORK_TASKS, '2026-11-20');
  assert.equal(stats.total, 6);
  assert.equal(stats.inProgress, 3);
  assert.equal(stats.completed, 2);
  assert.equal(stats.paused, 1);
  // task-4 targetDate is 2026-11-15 with status Tạm dừng -> overdue
  assert.equal(stats.overdue, 1);
  // (65 + 100 + 45 + 30 + 25 + 100) / 6 = 60.83 -> 61
  assert.equal(stats.averageProgress, 61);

  const emptyStats = computeSummaryStats([], '2026-11-20');
  assert.equal(emptyStats.averageProgress, 0);
});

test('clampProgress and resolveProgressForStatus enforce 0..100 and Hoàn thành -> 100%', () => {
  assert.equal(clampProgress(-10), 0);
  assert.equal(clampProgress(120), 100);
  assert.equal(clampProgress(42.6), 43);
  assert.equal(clampProgress(Number.NaN), 0);

  assert.equal(resolveProgressForStatus(35, 'Hoàn thành'), 100);
  assert.equal(resolveProgressForStatus(100, 'Đang thực hiện'), 100);
  assert.equal(resolveProgressForStatus(45, 'Tạm dừng'), 45);
});

test('addTeamMember enforces max 10 members, rejects empty and duplicate names', () => {
  const members: TeamMember[] = Array.from({ length: 9 }, (_, idx) =>
    normalizeTeamMember(
      {
        id: `m-${idx + 1}`,
        name: `Thành viên ${idx + 1}`,
        role: 'Kỹ sư',
      },
      idx
    )!
  );

  const emptyRes = addTeamMember(members, '   ', '');
  assert.equal(emptyRes.ok, false);

  const dupRes = addTeamMember(members, 'thành viên 1', '');
  assert.equal(dupRes.ok, false);

  const tenthRes = addTeamMember(members, 'Thành viên 10', 'Kỹ sư PLC', () => 'm-10');
  assert.equal(tenthRes.ok, true);
  assert.equal(tenthRes.members.length, MAX_TEAM_MEMBERS);

  const eleventhRes = addTeamMember(tenthRes.members, 'Thành viên 11', 'Kỹ sư');
  assert.equal(eleventhRes.ok, false);
  assert.equal(eleventhRes.members.length, MAX_TEAM_MEMBERS);
  assert.match(eleventhRes.error ?? '', /tối đa 10/);
});

test('formatFileSize formats bytes cleanly', () => {
  assert.equal(formatFileSize(0), 'Liên kết');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(1048576), '1.00 MB');
});

test('storage helpers load defaults on empty/corrupt data and persist round-trips', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  assert.equal(loadTasksFromStorage(mockStorage).length, DEFAULT_WORK_TASKS.length);
  assert.equal(loadMembersFromStorage(mockStorage).length, DEFAULT_TEAM_MEMBERS.length);

  map.set(TASKS_STORAGE_KEY, '{invalid-json');
  map.set(MEMBERS_STORAGE_KEY, 'not-an-array');
  assert.equal(loadTasksFromStorage(mockStorage).length, DEFAULT_WORK_TASKS.length);
  assert.equal(loadMembersFromStorage(mockStorage).length, DEFAULT_TEAM_MEMBERS.length);

  const customTasks = [DEFAULT_WORK_TASKS[0]];
  const saveRes = saveToStorage(mockStorage, TASKS_STORAGE_KEY, customTasks);
  assert.equal(saveRes.ok, true);
  assert.equal(loadTasksFromStorage(mockStorage).length, 1);

  // Legacy tasks without progress field: Hoàn thành -> 100, others -> 0
  const legacyTasks = [
    {
      id: 'legacy-1',
      createdAt: '2026-11-01',
      mainContent: 'Hạng mục cũ hoàn thành',
      detailContent: '',
      targetDate: '2026-11-10',
      assigneeId: 'mem-1',
      status: 'Hoàn thành',
      attachments: [],
      notes: '',
    },
    {
      id: 'legacy-2',
      createdAt: '2026-11-02',
      mainContent: 'Hạng mục cũ đang làm',
      detailContent: '',
      targetDate: '2026-11-25',
      assigneeId: 'mem-2',
      status: 'Đang thực hiện',
      attachments: [],
      notes: '',
    },
  ];
  map.set(TASKS_STORAGE_KEY, JSON.stringify(legacyTasks));
  const migrated = loadTasksFromStorage(mockStorage);
  assert.equal(migrated.length, 2);
  assert.equal(migrated[0].progress, 100);
  assert.equal(migrated[1].progress, 0);
});

test('loadMembersFromStorage prevents duplicate mem-1 keys on legacy data and duplicate rows', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };

  // Case 1: Legacy stored list already uses mem-1 for another member without Thoai
  map.set(
    MEMBERS_STORAGE_KEY,
    JSON.stringify([
      { id: 'mem-1', name: 'Nguyễn Minh Tuấn', role: 'Trưởng nhóm' },
      { id: 'mem-2', name: 'Trần Thị Lan Anh', role: 'Kỹ sư' },
      { id: 'mem-1', name: 'Bản ghi trùng ID', role: 'Kỹ sư' },
    ])
  );

  const loaded = loadMembersFromStorage(mockStorage);
  const ids = loaded.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.filter((id) => id === 'mem-1').length, 1);
  assert.ok(loaded.some((m) => m.name.includes('Bùi Văn Thoại')));
  assert.ok(loaded.some((m) => m.id === 'mem-1' && m.name === 'Nguyễn Minh Tuấn'));
});

test('overdue filter, completedAt resolution, and late-completion timeliness work accurately', () => {
  assert.equal(diffIsoDays('2026-12-20', '2026-12-24'), 4);
  assert.equal(diffIsoDays('2026-12-24', '2026-12-20'), -4);

  const sampleTasks = [
    {
      ...DEFAULT_WORK_TASKS[0],
      id: 't-active-overdue',
      targetDate: '2026-12-20',
      status: 'Đang thực hiện' as const,
      progress: 50,
      completedAt: undefined,
    },
    {
      ...DEFAULT_WORK_TASKS[1],
      id: 't-completed-late',
      targetDate: '2026-12-18',
      status: 'Hoàn thành' as const,
      progress: 100,
      completedAt: '2026-12-21',
    },
    {
      ...DEFAULT_WORK_TASKS[2],
      id: 't-completed-ontime',
      targetDate: '2026-12-22',
      status: 'Hoàn thành' as const,
      progress: 100,
      completedAt: '2026-12-21',
    },
  ];

  // Filter overdue strictly (active incomplete overdue only)
  const overdueOnly = filterTasks(
    sampleTasks,
    { status: 'overdue', assigneeId: 'all', machineId: 'all', search: '' },
    DEFAULT_TEAM_MEMBERS,
    [],
    '2026-12-24'
  );
  assert.deepEqual(
    overdueOnly.map((t) => t.id),
    ['t-active-overdue']
  );

  // Filter overdue including completed-late history
  const overdueWithLate = filterTasks(
    sampleTasks,
    {
      status: 'overdue',
      assigneeId: 'all',
      machineId: 'all',
      search: '',
      includeCompletedLate: true,
    },
    DEFAULT_TEAM_MEMBERS,
    [],
    '2026-12-24'
  );
  assert.deepEqual(
    overdueWithLate.map((t) => t.id),
    ['t-active-overdue', 't-completed-late']
  );

  // Timeliness checks
  assert.deepEqual(
    getTaskCompletionTimeliness(sampleTasks[0], '2026-12-24'),
    { kind: 'overdue_active', overdueDays: 4 }
  );
  assert.deepEqual(
    getTaskCompletionTimeliness(sampleTasks[1], '2026-12-24'),
    { kind: 'completed_late', lateDays: 3, completedAt: '2026-12-21' }
  );
  assert.deepEqual(
    getTaskCompletionTimeliness(sampleTasks[2], '2026-12-24'),
    { kind: 'completed_on_time', completedAt: '2026-12-21' }
  );
  assert.equal(isTaskCompletedLate(sampleTasks[1]), true);
  assert.equal(isTaskCompletedLate(sampleTasks[2]), false);
  assert.equal(getTaskOverdueDays(sampleTasks[1], '2026-12-24'), 3);

  // Summary stats counts active overdue and completedLate separately
  const summary = computeSummaryStats(sampleTasks, '2026-12-24');
  assert.equal(summary.overdue, 1);
  assert.equal(summary.completedLate, 1);

  // Transitioning to Hoàn thành records today, editing keeps existing, reopening clears
  assert.equal(
    resolveCompletedAtForStatus('Đang thực hiện', undefined, 'Hoàn thành', '2026-12-24'),
    '2026-12-24'
  );
  assert.equal(
    resolveCompletedAtForStatus('Hoàn thành', '2026-12-21', 'Hoàn thành', '2026-12-24'),
    '2026-12-21'
  );
  assert.equal(
    resolveCompletedAtForStatus('Hoàn thành', '2026-12-21', 'Đang thực hiện', '2026-12-24'),
    undefined
  );
});
