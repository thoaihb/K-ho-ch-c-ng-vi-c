import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupFilename,
  buildSystemBackupPayload,
  parseSystemBackupJson,
  serializeSystemBackupJson,
} from './systemBackup';
import { DEFAULT_TEAM_MEMBERS, DEFAULT_WORK_TASKS } from './workplan';
import { DEFAULT_OVERTIME_ENTRIES } from './overtime';
import {
  DEFAULT_INCIDENT_ENTRIES,
  DEFAULT_MATERIAL_ITEMS,
} from './operations';
import { MachineProject } from '../types/workplan';

const SAMPLE_MACHINES: MachineProject[] = [
  {
    id: 'mach-1',
    code: 'M-01',
    name: 'Máy hàn tự động Line 1',
    description: 'Cụm hàn tự động',
    startDate: '2026-01-10',
    status: 'Đang triển khai',
    updatedAt: '2026-12-09',
  },
];

test('buildBackupFilename formats AUTO1_Backup_YYYY-MM-DD.json', () => {
  assert.equal(buildBackupFilename('2026-12-09'), 'AUTO1_Backup_2026-12-09.json');
});

test('buildSystemBackupPayload packages all 7 datasets cleanly and round-trips via JSON', () => {
  const materialsWithSpare = [
    ...DEFAULT_MATERIAL_ITEMS,
    {
      id: 'sp-1',
      name: 'Cảm biến quang Omron',
      specCode: 'E3Z-T61',
      quantity: 5,
      unit: 'PCS',
      projectName: '[SPARE_PART] Kho linh kiện dự phòng',
      status: 'Đã về kho' as const,
      notes: 'Kệ A1',
      updatedAt: '2026-12-09',
    },
  ];

  const payload = buildSystemBackupPayload({
    machines: SAMPLE_MACHINES,
    tasks: DEFAULT_WORK_TASKS,
    overtimeEntries: DEFAULT_OVERTIME_ENTRIES,
    materials: materialsWithSpare,
    incidents: DEFAULT_INCIDENT_ENTRIES,
    members: DEFAULT_TEAM_MEMBERS,
    exportedBy: 'Bùi Văn Thoại (@admin)',
    exportedAtIso: '2026-12-09T08:00:00.000Z',
  });

  assert.equal(payload.machines?.length, SAMPLE_MACHINES.length);
  assert.equal(payload.tasks.length, DEFAULT_WORK_TASKS.length);
  assert.equal(payload.overtimeEntries.length, DEFAULT_OVERTIME_ENTRIES.length);
  assert.equal(payload.purchaseMaterials.length, DEFAULT_MATERIAL_ITEMS.length);
  assert.equal(payload.spareParts.length, 1);
  assert.equal(payload.materials?.length, materialsWithSpare.length);
  assert.equal(payload.incidents?.length, DEFAULT_INCIDENT_ENTRIES.length);
  assert.equal(payload.members.length, DEFAULT_TEAM_MEMBERS.length);
  assert.equal(payload.counts.spareParts, 1);
  assert.equal(payload.counts.purchaseMaterials, DEFAULT_MATERIAL_ITEMS.length);

  const json = serializeSystemBackupJson(payload);
  const restored = parseSystemBackupJson(json);

  assert.equal(restored.members.length, DEFAULT_TEAM_MEMBERS.length);
  assert.equal(restored.tasks.length, DEFAULT_WORK_TASKS.length);
  assert.equal(restored.machines?.length, SAMPLE_MACHINES.length);
  assert.equal(restored.materials?.length, materialsWithSpare.length);
  assert.equal(restored.incidents?.length, DEFAULT_INCIDENT_ENTRIES.length);
});

test('parseSystemBackupJson rejects invalid JSON and missing required tables', () => {
  assert.throws(() => parseSystemBackupJson('{bad json'), /JSON/);
  assert.throws(() => parseSystemBackupJson('{"foo": 1}'), /thiếu bảng dữ liệu/);
});
