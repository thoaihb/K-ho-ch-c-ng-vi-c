import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGroupedMachineOptions,
  computeUserRelevantMachineIds,
  getPinnedMachinesStorageKey,
  loadPinnedMachineIds,
  loadRecentMachineIds,
  matchesMachineSearchQuery,
  normalizeVietnameseSearch,
  recordRecentMachineId,
  togglePinnedMachineId,
} from './machineSelector';
import { MachineProject, WorkTask } from '../types/workplan';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

const SAMPLE_MACHINES: MachineProject[] = [
  {
    id: 'm-1',
    code: 'MAY-21',
    name: 'Máy cắt dây đồng tự động',
    description: 'LINE 2IN1 — cắt lá đồng',
    startDate: '2026-11-01',
    status: 'Đang triển khai',
    updatedAt: '2026-12-01',
  },
  {
    id: 'm-2',
    code: 'MAY-16',
    name: 'Máy Kiểm Tra No Marking U line',
    description: 'Kiểm tra vision camera',
    startDate: '2026-11-10',
    status: 'Chạy thử FAT/SAT',
    updatedAt: '2026-12-02',
  },
  {
    id: 'm-3',
    code: 'MAY-14',
    name: 'Máy Hàn tự động SQ1515',
    description: 'Máy nhúng Flux, hàn tự động',
    startDate: '2025-04-07',
    status: 'Đã bàn giao',
    updatedAt: '2026-10-01',
  },
  {
    id: 'm-4',
    code: 'MAY-13',
    name: 'Máy Hàn Kết Hợp Robot',
    description: 'S-LINE robot hàn',
    startDate: '2026-06-18',
    status: 'Huỷ bỏ',
    updatedAt: '2026-11-20',
  },
  {
    id: 'm-5',
    code: 'MAY-22',
    name: 'Máy Quấn Dây Bobbin 12 Trục',
    description: 'U-LINE quấn dây',
    startDate: '2026-12-01',
    status: 'Đang triển khai',
    updatedAt: '2026-12-05',
  },
];

test('normalizeVietnameseSearch and matchesMachineSearchQuery support diacritic-free Vietnamese, code, and line matching', () => {
  assert.equal(normalizeVietnameseSearch('Máy cắt dây đồng'), 'may cat day dong');
  assert.equal(normalizeVietnameseSearch('Đang triển khai'), 'dang trien khai');

  assert.equal(matchesMachineSearchQuery(SAMPLE_MACHINES[0], 'cat day'), true);
  assert.equal(matchesMachineSearchQuery(SAMPLE_MACHINES[0], 'MAY-21'), true);
  assert.equal(matchesMachineSearchQuery(SAMPLE_MACHINES[0], '2in1'), true);
  assert.equal(matchesMachineSearchQuery(SAMPLE_MACHINES[0], 'robot'), false);
  assert.equal(matchesMachineSearchQuery(SAMPLE_MACHINES[1], 'u line vision'), true);
});

test('per-user pinning and recent machine tracking isolate accounts and cap recents at 5', () => {
  const storage = new MemoryStorage();
  assert.equal(getPinnedMachinesStorageKey('mem-3'), 'pinned_machines_mem-3');

  togglePinnedMachineId(storage, 'mem-3', 'm-3');
  togglePinnedMachineId(storage, 'mem-3', 'm-1');
  assert.deepEqual(loadPinnedMachineIds(storage, 'mem-3'), ['m-1', 'm-3']);
  assert.deepEqual(loadPinnedMachineIds(storage, 'mem-2'), []);

  // Unpinning removes only that ID
  togglePinnedMachineId(storage, 'mem-3', 'm-1');
  assert.deepEqual(loadPinnedMachineIds(storage, 'mem-3'), ['m-3']);

  // Recent machines cap at 5 and move duplicates to front
  for (const id of ['m-1', 'm-2', 'm-3', 'm-4', 'm-5', 'm-6']) {
    recordRecentMachineId(storage, 'mem-3', id);
  }
  assert.deepEqual(loadRecentMachineIds(storage, 'mem-3'), [
    'm-6',
    'm-5',
    'm-4',
    'm-3',
    'm-2',
  ]);
  recordRecentMachineId(storage, 'mem-3', 'm-3');
  assert.equal(loadRecentMachineIds(storage, 'mem-3')[0], 'm-3');
});

test('buildGroupedMachineOptions partitions into pinned, relevant, active, and archived without duplicates', () => {
  const tasks: WorkTask[] = [
    {
      id: 't-1',
      createdAt: '2026-12-01',
      machineId: 'm-2',
      mainContent: 'Máy Kiểm Tra No Marking U line',
      detailContent: 'Test camera',
      targetDate: '2026-12-15',
      assigneeId: 'mem-3',
      status: 'Đang thực hiện',
      progress: 50,
      attachments: [],
      notes: '',
    },
  ];

  const relevantIds = computeUserRelevantMachineIds({
    currentUser: { id: 'mem-3', name: 'Lê Mạnh Chiến', username: 'chien.le' },
    machines: SAMPLE_MACHINES,
    tasks,
    recentIds: ['m-5'],
  });
  assert.deepEqual(relevantIds, ['m-5', 'm-2']);

  const groups = buildGroupedMachineOptions({
    machines: SAMPLE_MACHINES,
    searchQuery: '',
    pinnedIds: ['m-3'],
    relevantIds,
  });

  assert.deepEqual(
    groups.map((g) => [g.id, g.machines.map((m) => m.id)]),
    [
      ['pinned', ['m-3']],
      ['relevant', ['m-5', 'm-2']],
      ['active', ['m-1']],
      ['archived', ['m-4']],
    ]
  );

  // Search mode flattens into ranked search results prioritizing code match & pinned
  const searchGroups = buildGroupedMachineOptions({
    machines: SAMPLE_MACHINES,
    searchQuery: 'han',
    pinnedIds: ['m-3'],
    relevantIds,
  });
  assert.equal(searchGroups.length, 1);
  assert.equal(searchGroups[0].id, 'search');
  assert.deepEqual(
    searchGroups[0].machines.map((m) => m.id),
    ['m-3', 'm-4']
  );
  assert.equal(
    groups.find((g) => g.id === 'archived')?.label,
    'Đã bàn giao / Huỷ bỏ'
  );
});

test('excludeStatuses hides Huỷ bỏ machines across pinned, relevant, archived, and search results', () => {
  const relevantExcludingCancelled = computeUserRelevantMachineIds({
    currentUser: { id: 'mem-3', name: 'Lê Mạnh Chiến', username: 'chien.le' },
    machines: SAMPLE_MACHINES,
    recentIds: ['m-4', 'm-5'],
    excludeStatuses: ['Huỷ bỏ'],
  });
  assert.deepEqual(relevantExcludingCancelled, ['m-5']);

  const groupsWithoutCancelled = buildGroupedMachineOptions({
    machines: SAMPLE_MACHINES,
    searchQuery: '',
    pinnedIds: ['m-4'],
    relevantIds: ['m-4', 'm-5'],
    excludeStatuses: ['Huỷ bỏ'],
  });
  const allIds = groupsWithoutCancelled.flatMap((g) =>
    g.machines.map((m) => m.id)
  );
  assert.equal(allIds.includes('m-4'), false);
  assert.equal(groupsWithoutCancelled.some((g) => g.id === 'pinned'), false);
  assert.equal(
    groupsWithoutCancelled.find((g) => g.id === 'archived')?.label,
    'Đã bàn giao'
  );

  const searchWithoutCancelled = buildGroupedMachineOptions({
    machines: SAMPLE_MACHINES,
    searchQuery: 'han',
    pinnedIds: ['m-4', 'm-3'],
    relevantIds: ['m-4'],
    excludeStatuses: ['Huỷ bỏ'],
  });
  assert.deepEqual(
    searchWithoutCancelled[0]?.machines.map((m) => m.id),
    ['m-3']
  );
});
