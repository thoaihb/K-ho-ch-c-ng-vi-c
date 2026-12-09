import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMachineQrUrl,
  computeSixStageAveragePct,
  extractMachineIdFromSearch,
  extractMachineLineLabel,
  getResolvedSixStageProgress,
} from './machineQr';
import {
  encodeMachineDescriptionWithAttachments,
  parseMachineDescriptionAndAttachments,
} from './machines';
import { mapMachineFromRow, mapMachineToRow } from '../services/supabaseSync';
import { MachineProject } from '../types/workplan';

const sampleMachine: MachineProject = {
  id: 'mac-21',
  code: 'MAY-21',
  name: 'Máy kiểm tra từ hóa và cân bằng động',
  description: 'Line B2 - Tự động kiểm tra lực từ rotor trước đóng gói',
  startDate: '2026-10-01',
  status: 'Đang triển khai',
  stageProgress: {
    stage1: 100,
    stage2: 100,
    stage3: 75,
    stage4: 50,
    stage5: 0,
    stage6: 0,
  },
  updatedAt: '2026-12-09',
};

test('buildMachineQrUrl and extractMachineIdFromSearch round-trip machineId cleanly', () => {
  const url = buildMachineQrUrl('mac-21', 'https://auto1.example.com/');
  assert.equal(url, 'https://auto1.example.com/?machineId=mac-21');

  const search = new URL(url).search;
  assert.equal(extractMachineIdFromSearch(search), 'mac-21');
  assert.equal(extractMachineIdFromSearch('?foo=bar'), null);
  assert.equal(extractMachineIdFromSearch('?machineId=  '), null);
});

test('extractMachineLineLabel detects Line from description and falls back to machine code', () => {
  assert.equal(extractMachineLineLabel(sampleMachine), 'MAY-21 · Line B2');
  assert.equal(
    extractMachineLineLabel({ ...sampleMachine, description: 'Máy hàn laser tự động' }),
    'MAY-21'
  );
});

test('encode/parse [MAC_STAGES] preserves attachments and round-trips through Supabase mappers', () => {
  const machineWithAtt: MachineProject = {
    ...sampleMachine,
    attachments: [
      {
        id: 'att-1',
        name: 'layout.pdf',
        size: 1024,
        mimeType: 'application/pdf',
        externalUrl: 'https://drive.google.com/file/d/abc123/view',
        addedAt: '2026-12-09',
      },
    ],
  };

  const encoded = encodeMachineDescriptionWithAttachments(
    machineWithAtt.description,
    machineWithAtt.attachments,
    machineWithAtt.stageProgress
  );
  assert.ok(encoded.includes('[MAC_ATT]'));
  assert.ok(encoded.includes('[MAC_STAGES]'));

  const parsed = parseMachineDescriptionAndAttachments(encoded);
  assert.equal(parsed.description, machineWithAtt.description);
  assert.equal(parsed.attachments.length, 1);
  assert.deepEqual(parsed.stageProgress, machineWithAtt.stageProgress);

  const row = mapMachineToRow(machineWithAtt);
  const restored = mapMachineFromRow({ ...row, updated_at: '2026-12-09T00:00:00Z' });
  assert.equal(restored.description, machineWithAtt.description);
  assert.equal(restored.attachments?.length, 1);
  assert.deepEqual(restored.stageProgress, machineWithAtt.stageProgress);
});

test('getResolvedSixStageProgress and computeSixStageAveragePct honor saved stageProgress', () => {
  const stages = getResolvedSixStageProgress(sampleMachine, [], []);
  assert.equal(stages.stage1, 100);
  assert.equal(stages.stage3, 75);
  assert.equal(stages.stage4, 50);
  assert.equal(stages.stage5, 0);
  assert.equal(computeSixStageAveragePct(stages), 54);
});
