import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MACHINES_STORAGE_KEY,
  buildBomMaterialsForMachine,
  buildMachinesCsv,
  computeMachineProfile,
  computeMachineStats,
  encodeMachineDescriptionWithAttachments,
  extractMachinesFromTasks,
  filterMachines,
  generateNextMachineCode,
  isRecordLinkedToMachine,
  loadMachinesFromStorage,
  matchesMachineFilter,
  matchesMachineTimeRange,
  normalizeStoredMachine,
  parseMachineDescriptionAndAttachments,
  parseMachineStartDate,
  sortMachinesByStartDate,
} from './machines';
import { MachineProject, MaterialItem, IncidentEntry, WorkTask } from '../types/workplan';
import { DEFAULT_WORK_TASKS, StorageLike } from './workplan';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

test('extractMachinesFromTasks auto-extracts unique machines from existing workplan tasks', () => {
  const tasks: WorkTask[] = [
    {
      ...DEFAULT_WORK_TASKS[0],
      id: 't1',
      createdAt: '2026-11-05',
      mainContent: 'Máy kiểm tra EOL',
      detailContent: 'Kiểm tra cảm biến đầu ra',
      status: 'Đang thực hiện',
      progress: 60,
    },
    {
      ...DEFAULT_WORK_TASKS[1],
      id: 't2',
      createdAt: '2026-11-02',
      mainContent: '  máy   kiểm tra EOL ',
      detailContent: 'Lắp tủ điện',
      status: 'Hoàn thành',
      progress: 100,
    },
    {
      ...DEFAULT_WORK_TASKS[2],
      id: 't3',
      createdAt: '2026-11-08',
      mainContent: 'Máy tự động SQ2118 - Máy nhỏ keo epoxy',
      detailContent: 'Hiệu chỉnh van nhỏ keo',
      status: 'Hoàn thành',
      progress: 100,
    },
  ];

  const extracted = extractMachinesFromTasks(tasks, '2026-11-20');
  assert.equal(extracted.length, 2);
  assert.equal(extracted[0].code, 'MAY-01');
  assert.equal(extracted[0].name, 'Máy kiểm tra EOL');
  assert.equal(extracted[0].startDate, '2026-11-02');
  assert.equal(extracted[0].status, 'Đang triển khai');

  assert.equal(extracted[1].code, 'MAY-02');
  assert.equal(extracted[1].name, 'Máy tự động SQ2118 - Máy nhỏ keo epoxy');
  assert.equal(extracted[1].status, 'Đã bàn giao');
});

test('loadMachinesFromStorage initializes from tasks when missing and preserves stored catalog when present', () => {
  const emptyStorage = createMemoryStorage();
  const autoLoaded = loadMachinesFromStorage(emptyStorage, DEFAULT_WORK_TASKS);
  assert.equal(autoLoaded.length, DEFAULT_WORK_TASKS.length);

  const customMachine: MachineProject = {
    id: 'mac-custom-1',
    code: 'SQ2118-WLD',
    name: 'Máy tự động SQ2118 - Máy hàn tự động',
    description: 'Cụm hàn tự động 4 trục',
    startDate: '2026-11-10',
    status: 'Chạy thử FAT/SAT',
    updatedAt: '2026-11-20',
  };

  const populatedStorage = createMemoryStorage({
    [MACHINES_STORAGE_KEY]: JSON.stringify([customMachine, { bad: true }]),
  });
  const loaded = loadMachinesFromStorage(populatedStorage, DEFAULT_WORK_TASKS);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, 'mac-custom-1');
  assert.equal(loaded[0].code, 'SQ2118-WLD');
  assert.equal(loaded[0].status, 'Chạy thử FAT/SAT');
});

test('computeMachineProfile aggregates linked tasks, average progress, BOM materials, and incidents', () => {
  const machine: MachineProject = {
    id: 'mac-eol',
    code: 'EOL-01',
    name: 'Máy kiểm tra EOL',
    description: 'Trạm kiểm tra cuối chuyền',
    startDate: '2026-11-01',
    status: 'Đang triển khai',
    updatedAt: '2026-11-20',
  };

  const tasks: WorkTask[] = [
    {
      ...DEFAULT_WORK_TASKS[0],
      id: 't1',
      machineId: 'mac-eol',
      mainContent: 'Máy kiểm tra EOL',
      status: 'Hoàn thành',
      progress: 100,
    },
    {
      ...DEFAULT_WORK_TASKS[1],
      id: 't2',
      // legacy link by normalized name without machineId
      mainContent: '  máy kiểm tra EOL ',
      status: 'Đang thực hiện',
      progress: 40,
    },
    {
      ...DEFAULT_WORK_TASKS[2],
      id: 't3',
      machineId: 'other-mac',
      mainContent: 'Máy khác',
      status: 'Đang thực hiện',
      progress: 10,
    },
  ];

  const materials: MaterialItem[] = [
    {
      id: 'mat-a',
      name: 'Cảm biến quang',
      specCode: 'E3Z-T61',
      quantity: 4,
      unit: 'Cái',
      machineId: 'mac-eol',
      projectName: 'Máy kiểm tra EOL',
      status: 'Cần đặt',
      notes: '',
      updatedAt: '2026-11-20',
    },
    {
      id: 'mat-b',
      name: 'Van điện từ',
      specCode: 'SY5120',
      quantity: 2,
      unit: 'Cái',
      projectName: 'Máy kiểm tra EOL',
      status: 'Đã về kho',
      notes: '',
      updatedAt: '2026-11-20',
    },
  ];

  const incidents: IncidentEntry[] = [
    {
      id: 'inc-a',
      occurredAt: '2026-11-18',
      repairTime: '08:00 - 09:30',
      machineId: 'mac-eol',
      machineName: 'Máy kiểm tra EOL',
      description: 'Mất tín hiệu trigger',
      resolution: 'Thay dây sensor',
      assigneeId: 'mem-1',
      status: 'Đã khắc phục',
      attachments: [],
    },
    {
      id: 'inc-b',
      occurredAt: '2026-11-19',
      repairTime: '1.5 giờ',
      machineName: 'Máy kiểm tra EOL',
      description: 'Sai số đo dòng',
      resolution: '',
      assigneeId: 'mem-2',
      status: 'Đang xử lý',
      attachments: [],
    },
  ];

  const profile = computeMachineProfile(machine, tasks, materials, incidents);
  assert.equal(profile.tasks.length, 2);
  assert.equal(profile.completedTasks, 1);
  assert.equal(profile.averageProgress, 70);
  assert.equal(profile.materials.length, 2);
  assert.equal(profile.materialToOrder, 1);
  assert.equal(profile.materialInStock, 1);
  assert.equal(profile.incidents.length, 2);
  assert.equal(profile.openIncidents, 1);
  assert.equal(profile.resolvedIncidents, 1);

  assert.equal(isRecordLinkedToMachine(machine, 'mac-eol', 'Anything'), true);
  assert.equal(isRecordLinkedToMachine(machine, 'mac-other', 'Máy kiểm tra EOL'), false);
  assert.equal(
    matchesMachineFilter('mac-eol', [machine], undefined, 'Máy kiểm tra EOL'),
    true
  );
});

test('filterMachines, computeMachineStats, generateNextMachineCode, and buildMachinesCsv work accurately', () => {
  const machines: MachineProject[] = [
    {
      id: 'm1',
      code: 'MAY-01',
      name: 'Máy nhỏ keo epoxy',
      description: 'SQ2118',
      startDate: '2026-11-01',
      status: 'Đang triển khai',
      updatedAt: '2026-11-20',
    },
    {
      id: 'm2',
      code: 'MAY-02',
      name: 'Máy hàn tự động',
      description: 'SQ2118',
      startDate: '2026-11-05',
      status: 'Chạy thử FAT/SAT',
      updatedAt: '2026-11-20',
    },
    {
      id: 'm3',
      code: 'MAY-04',
      name: 'Máy kiểm tra EOL',
      description: 'Cuối chuyền',
      startDate: '2026-10-15',
      status: 'Đã bàn giao',
      updatedAt: '2026-11-20',
    },
  ];

  assert.equal(generateNextMachineCode(machines), 'MAY-05');

  const stats = computeMachineStats(machines);
  assert.equal(stats.total, 3);
  assert.equal(stats.inProgress, 1);
  assert.equal(stats.testing, 1);
  assert.equal(stats.delivered, 1);
  assert.equal(stats.paused, 0);

  const filtered = filterMachines(machines, {
    status: 'Chạy thử FAT/SAT',
    search: 'hàn',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'm2');

  const csv = buildMachinesCsv(machines, DEFAULT_WORK_TASKS, [], []);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.equal(csv.includes('Mã máy'), true);
  assert.equal(csv.includes('Máy nhỏ keo epoxy'), true);
});

test('buildBomMaterialsForMachine attaches unassigned items, updates existing BOM items, and clones cross-machine items cleanly', () => {
  const targetMachine: MachineProject = {
    id: 'mac-target',
    code: 'MAY-02',
    name: 'Máy hàn tự động',
    description: '',
    startDate: '2026-12-01',
    status: 'Đang triển khai',
    updatedAt: '2026-12-01',
  };

  const existingBomItem: MaterialItem = {
    id: 'mat-existing',
    name: 'Cảm biến M12',
    nameCn: '接近开关',
    specCode: 'E2E-X5ME1',
    quantity: 2,
    unit: 'Cái',
    machineId: 'mac-target',
    projectName: 'Máy hàn tự động',
    status: 'Đã đặt',
    notes: '',
    updatedAt: '2026-12-01',
  };

  const unassignedItem: MaterialItem = {
    id: 'mat-free',
    name: 'Dây điện đơn',
    specCode: '0.75mm2 Đỏ',
    quantity: 50,
    unit: 'm',
    projectName: '',
    status: 'Cần đặt',
    notes: '',
    updatedAt: '2026-12-01',
  };

  const otherMachineItem: MaterialItem = {
    id: 'mat-other',
    name: 'Xy lanh khí nén',
    nameCn: '气缸',
    specCode: 'HLS12X75SA',
    quantity: 4,
    unit: 'Cái',
    supplierLink: 'https://item.taobao.com/item.htm?id=123',
    imageUrl: 'https://lh3.googleusercontent.com/d/img123',
    machineId: 'mac-other',
    projectName: 'Máy khác',
    status: 'Đã về kho',
    notes: 'Ghi chú gốc',
    updatedAt: '2026-12-01',
  };

  const res = buildBomMaterialsForMachine(
    targetMachine,
    [
      { sourceItem: existingBomItem, quantity: 6 },
      { sourceItem: unassignedItem, quantity: 100 },
      { sourceItem: otherMachineItem, quantity: 3 },
    ],
    [existingBomItem, unassignedItem, otherMachineItem],
    (idx) => `mat-clone-${idx}`,
    '2026-12-05'
  );

  assert.equal(res.updatedCount, 1);
  assert.equal(res.attachedUnassignedCount, 1);
  assert.equal(res.clonedCount, 1);
  assert.equal(res.itemsToUpsert.length, 3);

  assert.equal(res.itemsToUpsert[0].id, 'mat-existing');
  assert.equal(res.itemsToUpsert[0].quantity, 6);

  assert.equal(res.itemsToUpsert[1].id, 'mat-free');
  assert.equal(res.itemsToUpsert[1].machineId, 'mac-target');
  assert.equal(res.itemsToUpsert[1].quantity, 100);

  assert.equal(res.itemsToUpsert[2].id, 'mat-clone-2');
  assert.equal(res.itemsToUpsert[2].machineId, 'mac-target');
  assert.equal(res.itemsToUpsert[2].projectName, 'Máy hàn tự động');
  assert.equal(res.itemsToUpsert[2].quantity, 3);
  assert.equal(res.itemsToUpsert[2].status, 'Cần đặt');
  assert.equal(res.itemsToUpsert[2].imageUrl, 'https://lh3.googleusercontent.com/d/img123');
});

test('encodeMachineDescriptionWithAttachments and parseMachineDescriptionAndAttachments round-trip attachments cleanly', () => {
  const plain = encodeMachineDescriptionWithAttachments('Mô tả thuần', []);
  assert.equal(plain, 'Mô tả thuần');
  assert.deepEqual(parseMachineDescriptionAndAttachments(plain), {
    description: 'Mô tả thuần',
    attachments: [],
  });

  const encoded = encodeMachineDescriptionWithAttachments('Dây chuyền lắp ráp', [
    {
      id: 'att-mac-1',
      name: 'Clipboard_20261208_133500.png',
      size: 54321,
      mimeType: 'image/png',
      driveFileId: 'driveId999',
      directImageUrl: 'https://lh3.googleusercontent.com/d/driveId999',
      viewUrl: 'https://drive.google.com/file/d/driveId999/view',
      addedAt: '2026-12-08',
    },
  ]);

  const parsed = parseMachineDescriptionAndAttachments(encoded);
  assert.equal(parsed.description, 'Dây chuyền lắp ráp');
  assert.equal(parsed.attachments.length, 1);
  assert.equal(parsed.attachments[0].name, 'Clipboard_20261208_133500.png');
  assert.equal(
    parsed.attachments[0].directImageUrl,
    'https://lh3.googleusercontent.com/d/driveId999'
  );

  const normalized = normalizeStoredMachine({
    id: 'mac-att',
    code: 'may-09',
    name: 'Máy dán nhãn',
    description: encoded,
    startDate: '2026-12-08',
    status: 'Đang triển khai',
    updatedAt: '2026-12-08',
  });
  assert.ok(normalized);
  assert.equal(normalized.description, 'Dây chuyền lắp ráp');
  assert.equal(normalized.attachments?.length, 1);
});

test('parseMachineStartDate supports ISO, slash, Vietnamese DD/MM/YYYY, and rejects empty or invalid dates', () => {
  const iso = parseMachineStartDate('2026-04-17');
  assert.ok(iso);
  assert.equal(iso.year, 2026);
  assert.equal(iso.month, 4);
  assert.equal(iso.day, 17);

  const dmy = parseMachineStartDate('17/04/2026');
  assert.ok(dmy);
  assert.equal(dmy.timestamp, iso.timestamp);

  const shortDmy = parseMachineStartDate('8/2/2026');
  assert.ok(shortDmy);
  assert.equal(shortDmy.year, 2026);
  assert.equal(shortDmy.month, 2);
  assert.equal(shortDmy.day, 8);

  const slashIso = parseMachineStartDate('2026/03/18');
  assert.ok(slashIso);
  assert.equal(slashIso.month, 3);
  assert.equal(slashIso.day, 18);

  assert.equal(parseMachineStartDate(''), null);
  assert.equal(parseMachineStartDate('-'), null);
  assert.equal(parseMachineStartDate('—'), null);
  assert.equal(parseMachineStartDate('31/02/2026'), null);
});

test('matchesMachineTimeRange filters accurately across all, 3/6/12 months, and this_year', () => {
  const ref = new Date(2026, 4, 31); // 2026-05-31 (tests month-end clamping to Feb 28)

  assert.equal(matchesMachineTimeRange('', 'all', ref), true);
  assert.equal(matchesMachineTimeRange('-', 'last_3_months', ref), false);

  // last_3_months from 2026-05-31 => cutoff 2026-02-28
  assert.equal(matchesMachineTimeRange('2026-02-28', 'last_3_months', ref), true);
  assert.equal(matchesMachineTimeRange('18/03/2026', 'last_3_months', ref), true);
  assert.equal(matchesMachineTimeRange('2026-02-27', 'last_3_months', ref), false);

  // last_6_months from 2026-05-31 => cutoff 2025-11-30
  assert.equal(matchesMachineTimeRange('2025-11-30', 'last_6_months', ref), true);
  assert.equal(matchesMachineTimeRange('2025-11-29', 'last_6_months', ref), false);

  // last_12_months from 2026-05-31 => cutoff 2025-05-31
  assert.equal(matchesMachineTimeRange('31/05/2025', 'last_12_months', ref), true);
  assert.equal(matchesMachineTimeRange('2025-05-30', 'last_12_months', ref), false);

  // this_year (2026)
  assert.equal(matchesMachineTimeRange('2026-01-01', 'this_year', ref), true);
  assert.equal(matchesMachineTimeRange('2025-12-31', 'this_year', ref), false);
});

test('sortMachinesByStartDate and filterMachines sort newest/oldest with missing dates pushed to bottom', () => {
  const ref = new Date(2026, 4, 20); // 2026-05-20
  const baseMachines: MachineProject[] = [
    {
      id: 'm-old',
      code: 'MAY-01',
      name: 'Máy cũ 2025',
      description: 'SQ1',
      startDate: '2025-08-10',
      status: 'Đã bàn giao',
      updatedAt: '2026-01-01',
    },
    {
      id: 'm-missing',
      code: 'MAY-02',
      name: 'Máy thiếu ngày',
      description: 'SQ2',
      startDate: '-',
      status: 'Đang triển khai',
      updatedAt: '2026-01-01',
    },
    {
      id: 'm-mid',
      code: 'MAY-03',
      name: 'Máy tháng 3',
      description: 'SQ3',
      startDate: '18/03/2026',
      status: 'Đang triển khai',
      updatedAt: '2026-03-18',
    },
    {
      id: 'm-new',
      code: 'MAY-04',
      name: 'Máy mới nhất',
      description: 'SQ4',
      startDate: '2026-04-17',
      status: 'Đang triển khai',
      updatedAt: '2026-04-17',
    },
    {
      id: 'm-empty',
      code: 'MAY-05',
      name: 'Máy rỗng ngày',
      description: 'SQ5',
      startDate: '',
      status: 'Huỷ bỏ',
      updatedAt: '2026-01-01',
    },
  ];

  // Newest first: m-new (Apr 17) -> m-mid (Mar 18) -> m-old (Aug 10 2025) -> missing dates at bottom preserving relative order
  const newest = sortMachinesByStartDate(baseMachines, 'newest');
  assert.deepEqual(
    newest.map((m) => m.id),
    ['m-new', 'm-mid', 'm-old', 'm-missing', 'm-empty']
  );

  // Oldest first: m-old -> m-mid -> m-new -> missing dates STILL at bottom
  const oldest = sortMachinesByStartDate(baseMachines, 'oldest');
  assert.deepEqual(
    oldest.map((m) => m.id),
    ['m-old', 'm-mid', 'm-new', 'm-missing', 'm-empty']
  );

  // Default order preserves insertion order
  const defaultOrder = sortMachinesByStartDate(baseMachines, 'default');
  assert.deepEqual(
    defaultOrder.map((m) => m.id),
    ['m-old', 'm-missing', 'm-mid', 'm-new', 'm-empty']
  );

  // Combined filterMachines: status + timeRange + sortOrder
  const combined = filterMachines(
    baseMachines,
    {
      status: 'Đang triển khai',
      search: '',
      timeRange: 'last_3_months',
      sortOrder: 'newest',
    },
    ref
  );
  assert.deepEqual(
    combined.map((m) => m.id),
    ['m-new', 'm-mid']
  );
});

test('normalizeMachineStatus maps legacy Tạm dừng and Paused statuses to Huỷ bỏ', async () => {
  const { normalizeMachineStatus, normalizeStoredMachine } = await import('./machines');
  assert.equal(normalizeMachineStatus('Tạm dừng'), 'Huỷ bỏ');
  assert.equal(normalizeMachineStatus('Paused'), 'Huỷ bỏ');
  assert.equal(normalizeMachineStatus('Huỷ bỏ'), 'Huỷ bỏ');
  assert.equal(normalizeMachineStatus('Hủy bỏ'), 'Huỷ bỏ');
  assert.equal(normalizeMachineStatus('Đang triển khai'), 'Đang triển khai');

  const legacy = normalizeStoredMachine({
    id: 'm-legacy',
    code: 'MAY-99',
    name: 'Máy cũ tạm dừng',
    status: 'Tạm dừng',
    startDate: '2025-05-01',
  });
  assert.ok(legacy);
  assert.equal(legacy.status, 'Huỷ bỏ');

  const legacyPaused = normalizeStoredMachine({
    id: 'm-legacy-en',
    code: 'MAY-98',
    name: 'Legacy Paused Machine',
    status: 'Paused',
    startDate: '2025-05-01',
  });
  assert.ok(legacyPaused);
  assert.equal(legacyPaused.status, 'Huỷ bỏ');
});

test('production LINE metadata round-trips safely and supports counts, AND filtering, and canonical sorting', async () => {
  const {
    computeMachineLineCounts,
    normalizeProductionLine,
    sortMachinesByStartDate,
  } = await import('./machines');
  const { matchesMachineSearchQuery } = await import('./machineSelector');

  assert.equal(normalizeProductionLine('s-line'), 'S-LINE');
  assert.equal(normalizeProductionLine('2in1'), '2IN1-LINE');
  assert.equal(normalizeProductionLine('fan motor'), 'FAN MOTOR');
  assert.equal(normalizeProductionLine('fan-motor'), 'FAN MOTOR');
  assert.equal(normalizeProductionLine('m-line'), 'M-LINE');
  assert.equal(normalizeProductionLine('mline'), 'M-LINE');
  assert.equal(normalizeProductionLine('unknown'), undefined);

  const encoded = encodeMachineDescriptionWithAttachments(
    'Máy dán tem tự động',
    [],
    { stage1: 100 },
    'C-LINE'
  );
  assert.equal(encoded.includes('[MAC_LINE]C-LINE[/MAC_LINE]'), true);
  const decoded = parseMachineDescriptionAndAttachments(encoded);
  assert.equal(decoded.description, 'Máy dán tem tự động');
  assert.equal(decoded.line, 'C-LINE');
  assert.deepEqual(decoded.stageProgress, { stage1: 100 });

  const encodedFan = encodeMachineDescriptionWithAttachments(
    'Máy lắp ráp quạt',
    [],
    undefined,
    'FAN MOTOR'
  );
  assert.equal(encodedFan.includes('[MAC_LINE]FAN MOTOR[/MAC_LINE]'), true);
  assert.equal(parseMachineDescriptionAndAttachments(encodedFan).line, 'FAN MOTOR');

  const encodedM = encodeMachineDescriptionWithAttachments(
    'Máy kiểm tra M-LINE',
    [],
    undefined,
    'M-LINE'
  );
  assert.equal(encodedM.includes('[MAC_LINE]M-LINE[/MAC_LINE]'), true);
  assert.equal(parseMachineDescriptionAndAttachments(encodedM).line, 'M-LINE');

  const sample: MachineProject[] = [
    { id: '1', code: 'E1', name: 'E-1', description: '', line: 'E-LINE', startDate: '2026-12-01', status: 'Đang triển khai', updatedAt: '2026-12-01' },
    { id: '2', code: 'S-old', name: 'S Old', description: '', line: 'S-LINE', startDate: '2026-01-10', status: 'Đã bàn giao', updatedAt: '2026-01-10' },
    { id: '3', code: 'N1', name: 'No Line', description: '', startDate: '2026-11-01', status: 'Đang triển khai', updatedAt: '2026-11-01' },
    { id: '4', code: 'S-new', name: 'S New', description: '', line: 'S-LINE', startDate: '2026-10-05', status: 'Đang triển khai', updatedAt: '2026-10-05' },
    { id: '5', code: 'U1', name: 'U-1', description: '', line: 'U-LINE', startDate: '2026-06-01', status: 'Chạy thử FAT/SAT', updatedAt: '2026-06-01' },
    { id: '6', code: '2IN1', name: '2in1-1', description: '', line: '2IN1-LINE', startDate: '2026-08-01', status: 'Đang triển khai', updatedAt: '2026-08-01' },
    { id: '7', code: 'FM1', name: 'Assembly Rig', description: '', line: 'FAN MOTOR', startDate: '2026-09-15', status: 'Đang triển khai', updatedAt: '2026-09-15' },
    { id: '8', code: 'M1', name: 'Test Bench', description: '', line: 'M-LINE', startDate: '2026-10-20', status: 'Đang triển khai', updatedAt: '2026-10-20' },
  ];

  const counts = computeMachineLineCounts(sample);
  assert.equal(counts.all, 8);
  assert.equal(counts['S-LINE'], 2);
  assert.equal(counts['U-LINE'], 1);
  assert.equal(counts['C-LINE'], 0);
  assert.equal(counts['2IN1-LINE'], 1);
  assert.equal(counts['E-LINE'], 1);
  assert.equal(counts['FAN MOTOR'], 1);
  assert.equal(counts['M-LINE'], 1);
  assert.equal(counts.unassigned, 1);

  const asc = sortMachinesByStartDate(sample, 'line_asc').map((m) => m.id);
  assert.deepEqual(asc, ['4', '2', '5', '6', '1', '7', '8', '3']);

  const desc = sortMachinesByStartDate(sample, 'line_desc').map((m) => m.id);
  assert.deepEqual(desc, ['3', '8', '7', '1', '6', '5', '4', '2']);

  // AND logic: S-LINE + Đang triển khai
  const filtered = filterMachines(sample, {
    status: 'Đang triển khai',
    line: 'S-LINE',
    search: '',
  });
  assert.deepEqual(
    filtered.map((m) => m.id),
    ['4']
  );

  // Compact search works in filterMachines as well
  assert.deepEqual(
    filterMachines(sample, { status: 'all', search: 'mline' }).map((m) => m.id),
    ['8']
  );

  // SmartProjectSelector search matches LINE name and hyphenless alias
  assert.equal(matchesMachineSearchQuery(sample[6], 'fan'), true);
  assert.equal(matchesMachineSearchQuery(sample[6], 'fan motor'), true);
  assert.equal(matchesMachineSearchQuery(sample[7], 'm-line'), true);
  assert.equal(matchesMachineSearchQuery(sample[7], 'mline'), true);
  assert.equal(matchesMachineSearchQuery(sample[0], 'mline'), false);
});
