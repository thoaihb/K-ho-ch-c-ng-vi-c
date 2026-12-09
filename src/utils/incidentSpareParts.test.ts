import test from 'node:test';
import assert from 'node:assert/strict';
import { IncidentEntry, IncidentSparePartUsage, MaterialItem } from '../types/workplan';
import {
  calculateReplenishmentOrderQty,
  createReplenishmentMaterialFromAlert,
  formatUsedSparePartLabel,
  getMaxSelectableQtyForIncidentPart,
  normalizeIncidentSparePartUsages,
  reconcileIncidentSpareParts,
} from './incidentSpareParts';
import { buildSparePartMaterialPayload } from './spareParts';
import { mapIncidentFromRow, mapIncidentToRow } from '../services/supabaseSync';

function makeSparePart(overrides: {
  id: string;
  partCode: string;
  name: string;
  nameCn?: string;
  specCode?: string;
  location?: string;
  quantity: number;
  minStock: number;
  unit?: string;
}): MaterialItem {
  const payload = buildSparePartMaterialPayload({
    partCode: overrides.partCode,
    name: overrides.name,
    nameCn: overrides.nameCn,
    specCode: overrides.specCode ?? 'Omron E2E',
    location: overrides.location ?? 'Tủ A1',
    category: 'Điện - Cảm biến',
    quantity: overrides.quantity,
    minStock: overrides.minStock,
    unit: overrides.unit ?? 'PCS',
  });
  return {
    ...payload,
    id: overrides.id,
    updatedAt: '2026-12-08',
  };
}

test('deducts stock, logs audit detail, and triggers low-stock alert when stock <= minStock', () => {
  const spare1 = makeSparePart({
    id: 'sp-1',
    partCode: 'LK-001',
    name: 'Cảm biến tiệm cận M12',
    nameCn: '接近开关',
    quantity: 3,
    minStock: 2,
  });
  const spare2 = makeSparePart({
    id: 'sp-2',
    partCode: 'LK-002',
    name: 'Xy lanh SMC 20x50',
    quantity: 10,
    minStock: 2,
  });

  const result = reconcileIncidentSpareParts(
    [],
    [
      {
        sparePartId: 'sp-1',
        partCode: 'LK-001',
        name: 'Cảm biến tiệm cận M12',
        nameCn: '接近开关',
        unit: 'PCS',
        quantity: 2,
      },
      {
        sparePartId: 'sp-2',
        partCode: 'LK-002',
        name: 'Xy lanh SMC 20x50',
        unit: 'PCS',
        quantity: 1,
      },
    ],
    [spare1, spare2],
    {
      machineId: 'm-1',
      machineName: 'Máy hàn tự động EED1412',
      todayIso: '2026-12-08',
    }
  );

  assert.equal(result.updatedSpareMaterials.length, 2);
  const updated1 = result.updatedSpareMaterials.find((m) => m.id === 'sp-1')!;
  const updated2 = result.updatedSpareMaterials.find((m) => m.id === 'sp-2')!;
  assert.equal(updated1.quantity, 1); // 3 - 2
  assert.equal(updated2.quantity, 9); // 10 - 1

  assert.equal(result.auditRecords.length, 2);
  assert.match(
    result.auditRecords[0].details,
    /Xuất kho thay thế cho sự cố máy Máy hàn tự động EED1412 - Số lượng: 2 PCS/
  );

  // Only sp-1 (1 <= 2) should trigger low-stock alert; sp-2 (9 > 2) should not
  assert.equal(result.lowStockAlerts.length, 1);
  assert.equal(result.lowStockAlerts[0].sparePartId, 'sp-1');
  assert.equal(result.lowStockAlerts[0].newStock, 1);
  assert.equal(result.lowStockAlerts[0].minStock, 2);
  assert.equal(result.lowStockAlerts[0].suggestedOrderQty, 3); // 2*2 - 1 = 3

  // Saved usages are stamped with deductedAt
  assert.equal(result.normalizedUsages[0].deductedAt, '2026-12-08');
});

test('prevents double deduction when re-saving an edited incident with unchanged spare parts', () => {
  const spare1 = makeSparePart({
    id: 'sp-1',
    partCode: 'LK-001',
    name: 'Cảm biến tiệm cận M12',
    quantity: 1,
    minStock: 2,
  });

  const alreadyDeducted: IncidentSparePartUsage[] = [
    {
      sparePartId: 'sp-1',
      partCode: 'LK-001',
      name: 'Cảm biến tiệm cận M12',
      unit: 'PCS',
      quantity: 2,
      deductedAt: '2026-12-07',
    },
  ];

  const result = reconcileIncidentSpareParts(
    alreadyDeducted,
    alreadyDeducted,
    [spare1],
    {
      machineName: 'Máy hàn tự động EED1412',
      todayIso: '2026-12-08',
    }
  );

  assert.equal(result.updatedSpareMaterials.length, 0);
  assert.equal(result.auditRecords.length, 0);
  assert.equal(result.lowStockAlerts.length, 0);
  assert.equal(result.normalizedUsages[0].deductedAt, '2026-12-07');
});

test('reconciles delta on edit: deducts only positive increase and returns stock on decrease/removal', () => {
  const spare1 = makeSparePart({
    id: 'sp-1',
    partCode: 'LK-001',
    name: 'Cảm biến tiệm cận M12',
    quantity: 4,
    minStock: 2,
  });
  const spare2 = makeSparePart({
    id: 'sp-2',
    partCode: 'LK-002',
    name: 'Rơ le trung gian 24V',
    quantity: 5,
    minStock: 2,
  });

  const previous: IncidentSparePartUsage[] = [
    {
      sparePartId: 'sp-1',
      partCode: 'LK-001',
      name: 'Cảm biến tiệm cận M12',
      unit: 'PCS',
      quantity: 1,
      deductedAt: '2026-12-07',
    },
    {
      sparePartId: 'sp-2',
      partCode: 'LK-002',
      name: 'Rơ le trung gian 24V',
      unit: 'PCS',
      quantity: 3,
      deductedAt: '2026-12-07',
    },
  ];

  // Increase sp-1 from 1 -> 3 (delta +2), remove sp-2 completely (delta -3)
  const next: IncidentSparePartUsage[] = [
    {
      sparePartId: 'sp-1',
      partCode: 'LK-001',
      name: 'Cảm biến tiệm cận M12',
      unit: 'PCS',
      quantity: 3,
      deductedAt: '2026-12-07',
    },
  ];

  const result = reconcileIncidentSpareParts(previous, next, [spare1, spare2], {
    machineName: 'Máy dán nhãn',
    todayIso: '2026-12-08',
  });

  const updated1 = result.updatedSpareMaterials.find((m) => m.id === 'sp-1')!;
  const updated2 = result.updatedSpareMaterials.find((m) => m.id === 'sp-2')!;
  assert.equal(updated1.quantity, 2); // 4 - 2
  assert.equal(updated2.quantity, 8); // 5 + 3 returned
  assert.equal(result.lowStockAlerts.length, 1); // sp-1 hit minStock 2 <= 2
  assert.equal(result.auditRecords.length, 2);
});

test('throws validation error when requested deduction exceeds available stock', () => {
  const spare1 = makeSparePart({
    id: 'sp-1',
    partCode: 'LK-001',
    name: 'Van điện từ 5/2',
    quantity: 2,
    minStock: 1,
  });

  assert.throws(
    () =>
      reconcileIncidentSpareParts(
        [],
        [
          {
            sparePartId: 'sp-1',
            partCode: 'LK-001',
            name: 'Van điện từ 5/2',
            unit: 'PCS',
            quantity: 3,
          },
        ],
        [spare1],
        { machineName: 'Máy đóng gói', todayIso: '2026-12-08' }
      ),
    /chỉ còn tồn 2 PCS/
  );

  // Max selectable quantity includes previously deducted qty when editing
  assert.equal(getMaxSelectableQtyForIncidentPart(0, 2), 2);
  assert.equal(getMaxSelectableQtyForIncidentPart(3, 2), 5);
});

test('createReplenishmentMaterialFromAlert creates Cần đặt material with machine incident note', () => {
  const alert = {
    sparePartId: 'sp-1',
    partCode: 'LK-001',
    name: 'Cảm biến tiệm cận M12',
    nameCn: '接近开关',
    specCode: 'Omron E2E-X3D1-N',
    location: 'Tủ A1',
    unit: 'PCS',
    previousStock: 2,
    newStock: 0,
    minStock: 2,
    usedQuantity: 2,
    suggestedOrderQty: calculateReplenishmentOrderQty(0, 2),
    machineId: 'm-1',
    machineName: 'Máy hàn tự động EED1412',
  };

  assert.equal(alert.suggestedOrderQty, 4);

  const mat = createReplenishmentMaterialFromAlert(alert, 5, {
    id: 'mat-new-1',
    todayIso: '2026-12-08',
  });

  assert.equal(mat.status, 'Cần đặt');
  assert.equal(mat.quantity, 5);
  assert.equal(mat.name, 'Cảm biến tiệm cận M12');
  assert.equal(mat.nameCn, '接近开关');
  assert.match(
    mat.notes,
    /Mua bù tồn kho dự phòng \(Xuất sửa sự cố máy Máy hàn tự động EED1412\)/
  );
  assert.equal(
    formatUsedSparePartLabel({ name: 'Cảm biến tiệm cận', quantity: 1, unit: 'PCS' }),
    'Cảm biến tiệm cận (x1)'
  );
});

test('mapIncidentToRow and mapIncidentFromRow round-trip usedSpareParts alongside severity', () => {
  const incident: IncidentEntry = {
    id: 'inc-test-1',
    occurredAt: '2026-12-08',
    repairTime: '08:00 - 09:00',
    machineId: 'm-1',
    machineName: 'Máy hàn tự động',
    description: 'Lỗi cảm biến',
    resolution: 'Đã thay cảm biến mới và test ổn định',
    assigneeId: 'u-1',
    status: 'Đã khắc phục',
    severity: 'critical',
    attachments: [],
    usedSpareParts: [
      {
        sparePartId: 'sp-1',
        partCode: 'LK-001',
        name: 'Cảm biến tiệm cận M12',
        unit: 'PCS',
        quantity: 2,
        deductedAt: '2026-12-08',
      },
    ],
  };

  // With native severity column
  const nativeRow = mapIncidentToRow(incident, undefined, undefined, {
    includeSeverityCol: true,
  });
  assert.equal(nativeRow.severity, 'critical');
  assert.ok(nativeRow.resolution.includes('<!--INC_META:'));
  const restoredNative = mapIncidentFromRow(nativeRow, []);
  assert.equal(restoredNative.resolution, 'Đã thay cảm biến mới và test ổn định');
  assert.equal(restoredNative.severity, 'critical');
  assert.equal(restoredNative.usedSpareParts?.length, 1);
  assert.equal(restoredNative.usedSpareParts?.[0].quantity, 2);

  // Fallback without native severity column
  const fallbackRow = mapIncidentToRow(incident, undefined, undefined, {
    includeSeverityCol: false,
  });
  const restoredFallback = mapIncidentFromRow(fallbackRow, []);
  assert.equal(restoredFallback.resolution, 'Đã thay cảm biến mới và test ổn định');
  assert.equal(restoredFallback.severity, 'critical');
  assert.equal(restoredFallback.usedSpareParts?.length, 1);
  assert.equal(restoredFallback.usedSpareParts?.[0].partCode, 'LK-001');

  // Dedupes duplicate sparePartIds on normalize
  const deduped = normalizeIncidentSparePartUsages([
    { sparePartId: 'sp-1', partCode: 'LK-001', name: 'A', unit: 'PCS', quantity: 1 },
    { sparePartId: 'sp-1', partCode: 'LK-001', name: 'A', unit: 'PCS', quantity: 2 },
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].quantity, 3);
});
