import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardMetrics,
  getLowStockSpareParts,
  getMyPrioritizedTasks,
  getPrioritizedOpenIncidents,
} from './dashboard';
import {
  IncidentEntry,
  MachineProject,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { encodeSparePartNotes } from './spareParts';

const user: TeamMember = {
  id: 'mem-1',
  name: 'Bùi Văn Thoại',
  role: 'Trưởng nhóm Tự động hoá',
  username: 'admin',
  isAdmin: true,
};

test('getMyPrioritizedTasks filters unfinished tasks assigned to user and sorts overdue -> today -> soon -> other', () => {
  const today = '2026-12-08';
  const tasks: WorkTask[] = [
    {
      id: 't-other',
      createdAt: '2026-12-01',
      mainContent: 'Việc xa hạn',
      detailContent: '',
      targetDate: '2026-12-20',
      assigneeId: 'mem-1',
      status: 'Đang thực hiện',
      progress: 10,
      attachments: [],
      notes: '',
    },
    {
      id: 't-done',
      createdAt: '2026-12-01',
      mainContent: 'Việc đã xong',
      detailContent: '',
      targetDate: '2026-12-05',
      assigneeId: 'mem-1',
      status: 'Hoàn thành',
      progress: 100,
      attachments: [],
      notes: '',
    },
    {
      id: 't-soon',
      createdAt: '2026-12-02',
      mainContent: 'Việc sắp đến hạn (2 ngày)',
      detailContent: '',
      targetDate: '2026-12-10',
      assigneeId: 'mem-2',
      assigneeIds: ['mem-2', 'mem-1'],
      status: 'Tạm dừng',
      progress: 40,
      attachments: [],
      notes: '',
    },
    {
      id: 't-today',
      createdAt: '2026-12-03',
      mainContent: 'Việc hạn hôm nay',
      detailContent: '',
      targetDate: '2026-12-08',
      assigneeId: 'mem-1',
      status: 'Đang thực hiện',
      progress: 50,
      attachments: [],
      notes: '',
    },
    {
      id: 't-overdue',
      createdAt: '2026-12-01',
      mainContent: 'Việc quá hạn',
      detailContent: '',
      targetDate: '2026-12-06',
      assigneeId: 'mem-1',
      status: 'Đang thực hiện',
      progress: 25,
      attachments: [],
      notes: '',
    },
    {
      id: 't-someone-else',
      createdAt: '2026-12-01',
      mainContent: 'Việc của người khác',
      detailContent: '',
      targetDate: '2026-12-06',
      assigneeId: 'mem-3',
      status: 'Đang thực hiện',
      progress: 20,
      attachments: [],
      notes: '',
    },
  ];

  const prioritized = getMyPrioritizedTasks(tasks, user.id, today);
  assert.deepEqual(
    prioritized.map((p) => p.task.id),
    ['t-overdue', 't-today', 't-soon', 't-other']
  );
  assert.deepEqual(
    prioritized.map((p) => p.bucket),
    ['overdue', 'today', 'soon', 'other']
  );
});

test('computeDashboardMetrics aggregates all 4 KPIs and module summaries accurately', () => {
  const today = '2026-12-08';

  const tasks: WorkTask[] = [
    {
      id: 't1',
      createdAt: '2026-12-01',
      mainContent: 'PLC',
      detailContent: '',
      targetDate: '2026-12-05',
      assigneeId: 'mem-1',
      status: 'Đang thực hiện',
      progress: 50,
      attachments: [],
      notes: '',
    },
    {
      id: 't2',
      createdAt: '2026-12-01',
      mainContent: 'HMI',
      detailContent: '',
      targetDate: '2026-12-12',
      assigneeId: 'mem-1',
      status: 'Tạm dừng',
      progress: 30,
      attachments: [],
      notes: '',
    },
    {
      id: 't3',
      createdAt: '2026-12-01',
      mainContent: 'Other overdue',
      detailContent: '',
      targetDate: '2026-12-02',
      assigneeId: 'mem-2',
      status: 'Đang thực hiện',
      progress: 20,
      attachments: [],
      notes: '',
    },
    {
      id: 't4',
      createdAt: '2026-12-01',
      mainContent: 'Completed task',
      detailContent: '',
      targetDate: '2026-12-01',
      assigneeId: 'mem-1',
      status: 'Hoàn thành',
      progress: 100,
      attachments: [],
      notes: '',
    },
  ];

  const incidents: IncidentEntry[] = [
    {
      id: 'i1',
      occurredAt: '2026-12-08',
      repairTime: '',
      machineName: 'Máy A',
      description: 'Lỗi biến tần',
      resolution: '',
      assigneeId: 'mem-1',
      status: 'Đang xử lý',
      severity: 'critical',
      attachments: [],
    },
    {
      id: 'i2',
      occurredAt: '2026-12-07',
      repairTime: '',
      machineName: 'Máy B',
      description: 'Cảnh báo cảm biến',
      resolution: '',
      assigneeId: 'mem-2',
      status: 'Theo dõi thêm',
      severity: 'normal',
      attachments: [],
    },
    {
      id: 'i3',
      occurredAt: '2026-12-06',
      repairTime: '1h',
      machineName: 'Máy C',
      description: 'Đã sửa',
      resolution: 'OK',
      assigneeId: 'mem-2',
      status: 'Đã khắc phục',
      severity: 'critical',
      attachments: [],
    },
  ];

  const purchaseMaterials: MaterialItem[] = [
    {
      id: 'm1',
      name: 'Cáp',
      specCode: 'S1',
      quantity: 10,
      unit: 'Mét',
      projectName: 'Máy A',
      status: 'Cần đặt',
      notes: '',
      updatedAt: '2026-12-08',
    },
  ];

  const spareParts: MaterialItem[] = [
    {
      id: 'sp1',
      name: 'Cảm biến M12',
      specCode: 'E2E',
      quantity: 0,
      unit: 'PCS',
      projectName: '[SPARE_PART] Điện - Cảm biến',
      status: 'Đã về kho',
      notes: encodeSparePartNotes({
        partCode: 'LK-001',
        location: 'A1',
        category: 'Điện - Cảm biến',
        minStock: 2,
        userNote: '',
      }),
      updatedAt: '2026-12-08',
    },
    {
      id: 'sp2',
      name: 'Van điện từ',
      specCode: 'SMC',
      quantity: 2,
      unit: 'PCS',
      projectName: '[SPARE_PART] Khí nén - Xy lanh',
      status: 'Đã về kho',
      notes: encodeSparePartNotes({
        partCode: 'LK-002',
        location: 'B2',
        category: 'Khí nén - Xy lanh',
        minStock: 2,
        userNote: '',
      }),
      updatedAt: '2026-12-08',
    },
    {
      id: 'sp3',
      name: 'Relay trung gian',
      specCode: 'MY2N',
      quantity: 10,
      unit: 'PCS',
      projectName: '[SPARE_PART] Điện - Cảm biến',
      status: 'Đã về kho',
      notes: encodeSparePartNotes({
        partCode: 'LK-003',
        location: 'A2',
        category: 'Điện - Cảm biến',
        minStock: 3,
        userNote: '',
      }),
      updatedAt: '2026-12-08',
    },
  ];

  const machines: MachineProject[] = [
    {
      id: 'mc1',
      code: 'SQ1',
      name: 'Máy SQ1',
      description: '',
      startDate: '2026-11-01',
      status: 'Đang triển khai',
      updatedAt: '2026-12-08',
    },
  ];

  const overtimeEntries: OvertimeEntry[] = [
    {
      id: 'ot1',
      date: '2026-12-07',
      memberId: 'mem-1',
      hours: 8,
      dayType: 'Cuối tuần',
      content: 'Test máy',
      notes: '',
      createdAt: '2026-12-07',
    },
    {
      id: 'ot2',
      date: '2026-11-28',
      memberId: 'mem-1',
      hours: 3,
      dayType: 'Ngày thường',
      content: 'Tháng trước',
      notes: '',
      createdAt: '2026-11-28',
    },
  ];

  const metrics = computeDashboardMetrics({
    currentUser: user,
    tasks,
    machines,
    incidents,
    purchaseMaterials,
    sparePartMaterials: spareParts,
    overtimeEntries,
    todayIso: today,
  });

  assert.equal(metrics.myUnfinishedCount, 2);
  assert.equal(metrics.myInProgressCount, 1);
  assert.equal(metrics.myPausedCount, 1);
  assert.equal(metrics.workshopOverdueCount, 2);
  assert.equal(metrics.unresolvedIncidentsCount, 2);
  assert.equal(metrics.criticalUnresolvedIncidentsCount, 1);
  assert.equal(metrics.lowStockSparePartsCount, 2);
  assert.equal(metrics.outOfStockSparePartsCount, 1);
  assert.equal(metrics.lowOnlySparePartsCount, 1);
  assert.equal(metrics.pendingMaterialsToOrderCount, 1);
  assert.equal(metrics.activeMachinesCount, 1);
  assert.equal(metrics.currentMonthOvertimeHours, 8);
  assert.equal(metrics.currentMonthWeightedOvertimeHours, 16);
  assert.equal(metrics.myCurrentMonthOvertimeHours, 8);

  const openIncidents = getPrioritizedOpenIncidents(incidents);
  assert.deepEqual(
    openIncidents.map((i) => i.id),
    ['i1', 'i2']
  );

  const lowParts = getLowStockSpareParts(spareParts);
  assert.deepEqual(
    lowParts.map((p) => p.partCode),
    ['LK-001', 'LK-002']
  );
});
