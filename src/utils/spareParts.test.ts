import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { mapMaterialFromRow, mapMaterialToRow } from '../services/supabaseSync';
import { MachineProject, MaterialItem } from '../types/workplan';
import { buildBomMaterialsForMachine } from './machines';
import {
  DEFAULT_SPARE_PART_PROJECT_NAME,
  batchAddMaterialsToSpareParts,
  buildSparePartMaterialPayload,
  computeSparePartStats,
  createOrMergeSparePartFromMaterial,
  createPurchaseRequestFromSparePart,
  encodeSparePartNotes,
  filterSpareParts,
  generateNextSparePartCode,
  getSparePartStockStatus,
  parseSparePartNotes,
  parseSparePartsExcelBufferWithImages,
  splitMaterialsAndSpareParts,
  toSparePartViewItem,
} from './spareParts';

test('encodeSparePartNotes and parseSparePartNotes round-trip metadata cleanly', () => {
  const encoded = encodeSparePartNotes({
    partCode: 'LK-009',
    location: 'Tủ Điện 02 - Ngăn B1',
    category: 'Điện - Cảm biến',
    minStock: 4,
    userNote: 'Cảm biến dùng chung line lắp ráp',
  });

  const decoded = parseSparePartNotes(encoded);
  assert.equal(decoded.partCode, 'LK-009');
  assert.equal(decoded.location, 'Tủ Điện 02 - Ngăn B1');
  assert.equal(decoded.category, 'Điện - Cảm biến');
  assert.equal(decoded.minStock, 4);
  assert.equal(decoded.userNote, 'Cảm biến dùng chung line lắp ráp');
});

test('zero-stock spare part survives Supabase mapMaterialToRow and mapMaterialFromRow without extra columns', () => {
  const payload = buildSparePartMaterialPayload({
    partCode: 'LK-003',
    name: 'Khớp nối mềm trục Servo',
    nameCn: '伺服电机梅花弹性联轴器',
    specCode: 'D30 L40',
    location: 'Tủ Cơ khí B - Ngăn 4',
    category: 'Cơ khí - Truyền động',
    quantity: 0,
    minStock: 4,
    unit: 'cái',
    supplierLink: 'https://detail.1688.com/offer/100000000013.html',
    userNote: 'Cần đặt gấp',
  });

  const item: MaterialItem = {
    ...payload,
    id: 'mat-sp-003',
    updatedAt: '2026-12-05',
  };

  const row = mapMaterialToRow(item, new Set());
  assert.equal(row.project_name, DEFAULT_SPARE_PART_PROJECT_NAME);
  assert.equal(row.quantity, 0);
  assert.equal(row.unit, 'PCS');
  // Ensure only known public.materials columns exist (no PGRST204 columns)
  const allowedCols = new Set([
    'id',
    'machine_id',
    'project_name',
    'name',
    'name_cn',
    'spec_code',
    'quantity',
    'unit',
    'supplier_link',
    'image_url',
    'status',
    'notes',
    'updated_at',
  ]);
  for (const key of Object.keys(row)) {
    assert.equal(allowedCols.has(key), true, `Unexpected column ${key}`);
  }

  const hydrated = mapMaterialFromRow(row);
  assert.equal(hydrated.quantity, 0);
  assert.equal(hydrated.unit, 'PCS');

  const view = toSparePartViewItem(hydrated);
  assert.equal(view.partCode, 'LK-003');
  assert.equal(view.quantity, 0);
  assert.equal(view.minStock, 4);
  assert.equal(view.stockStatus, 'out');
});

test('splitMaterialsAndSpareParts, computeSparePartStats, and filterSpareParts categorize accurately', () => {
  const regularItem: MaterialItem = {
    id: 'm1',
    name: 'PLC Mitsubishi',
    specCode: 'FX5U-32MT/ES',
    quantity: 2,
    unit: 'PCS',
    projectName: 'Máy hàn tự động',
    status: 'Cần đặt',
    notes: '',
    updatedAt: '2026-12-05',
  };

  const spareOut: MaterialItem = {
    ...buildSparePartMaterialPayload({
      partCode: 'LK-001',
      name: 'Cảm biến tiệm cận',
      specCode: 'E2E-X3D1-N',
      location: 'Tủ A1',
      category: 'Điện - Cảm biến',
      quantity: 0,
      minStock: 5,
      unit: 'PCS',
    }),
    id: 'sp1',
    updatedAt: '2026-12-05',
  };

  const spareLow: MaterialItem = {
    ...buildSparePartMaterialPayload({
      partCode: 'LK-002',
      name: 'Xy lanh khí nén',
      specCode: 'MGPM20-50Z',
      location: 'Kệ B2',
      category: 'Khí nén - Xy lanh',
      quantity: 2,
      minStock: 3,
      unit: 'PCS',
    }),
    id: 'sp2',
    updatedAt: '2026-12-05',
  };

  const spareSafe: MaterialItem = {
    ...buildSparePartMaterialPayload({
      partCode: 'LK-003',
      name: 'Bạc đạn SKF',
      specCode: '6204-2Z',
      location: 'Kệ C1',
      category: 'Cơ khí - Truyền động',
      quantity: 12,
      minStock: 4,
      unit: 'PCS',
    }),
    id: 'sp3',
    updatedAt: '2026-12-05',
  };

  const { purchaseMaterials, sparePartMaterials } = splitMaterialsAndSpareParts([
    regularItem,
    spareOut,
    spareLow,
    spareSafe,
  ]);

  assert.equal(purchaseMaterials.length, 1);
  assert.equal(sparePartMaterials.length, 3);

  const views = sparePartMaterials.map((m, idx) => toSparePartViewItem(m, idx));
  const stats = computeSparePartStats(views);
  assert.equal(stats.total, 3);
  assert.equal(stats.outCount, 1);
  assert.equal(stats.lowOnlyCount, 1);
  assert.equal(stats.belowMinCount, 2);
  assert.equal(stats.safeCount, 1);
  assert.equal(stats.totalUnits, 14);

  assert.equal(getSparePartStockStatus(0, 5), 'out');
  assert.equal(getSparePartStockStatus(2, 3), 'low');
  assert.equal(getSparePartStockStatus(12, 4), 'safe');

  assert.equal(
    filterSpareParts(views, { status: 'out', category: 'all', search: '' }).length,
    1
  );
  assert.equal(
    filterSpareParts(views, { status: 'low', category: 'all', search: '' }).length,
    2
  );
  assert.equal(
    filterSpareParts(views, {
      status: 'all',
      category: 'Khí nén - Xy lanh',
      search: 'Kệ B2',
    }).length,
    1
  );
});

test('createPurchaseRequestFromSparePart & createOrMergeSparePartFromMaterial bridge purchasing and inventory', () => {
  const spareRaw: MaterialItem = {
    ...buildSparePartMaterialPayload({
      partCode: 'LK-010',
      name: 'Van điện từ 5/2',
      nameCn: '电磁阀',
      specCode: 'SY5120-5LZD-01',
      location: 'Tủ Khí nén 01',
      category: 'Khí nén - Xy lanh',
      quantity: 1,
      minStock: 4,
      unit: 'PCS',
      supplierLink: 'https://item.taobao.com/item.htm?id=999999',
    }),
    id: 'sp-10',
    updatedAt: '2026-12-05',
  };
  const spareView = toSparePartViewItem(spareRaw);

  // Push low spare part to Purchasing
  const purchaseReq = createPurchaseRequestFromSparePart(spareView, 8, {
    id: 'mat-buy-1',
    todayIso: '2026-12-05',
  });
  assert.equal(purchaseReq.status, 'Cần đặt');
  assert.equal(purchaseReq.quantity, 8);
  assert.equal(purchaseReq.projectName, 'Bổ sung tồn kho dự phòng');
  assert.equal(purchaseReq.notes.includes('LK-010'), true);

  // Mark received and merge back into existing spare stock
  const received: MaterialItem = {
    ...purchaseReq,
    status: 'Đã về kho',
  };
  const merged = createOrMergeSparePartFromMaterial(
    received,
    {
      partCode: 'LK-010',
      location: 'Tủ Khí nén 01',
      category: 'Khí nén - Xy lanh',
      minStock: 4,
      addQuantity: 8,
    },
    [spareRaw],
    { newId: 'unused', todayIso: '2026-12-05' }
  );

  assert.equal(merged.isMerged, true);
  assert.equal(merged.previousQuantity, 1);
  assert.equal(merged.itemToSave.id, 'sp-10');
  assert.equal(merged.itemToSave.quantity, 9);

  // Brand-new received material added to spare parts
  const brandNewMat: MaterialItem = {
    id: 'mat-new-1',
    name: 'Relay trung gian 24VDC',
    specCode: 'MY2N-GS',
    quantity: 5,
    unit: 'PCS',
    projectName: 'Máy Test 01',
    status: 'Đã về kho',
    notes: '',
    updatedAt: '2026-12-05',
  };
  const created = createOrMergeSparePartFromMaterial(
    brandNewMat,
    {
      partCode: 'LK-011',
      location: 'Tủ Điện 03',
      category: 'Điện - Cảm biến',
      minStock: 2,
      addQuantity: 5,
    },
    [spareRaw],
    { newId: 'sp-11', todayIso: '2026-12-05' }
  );

  assert.equal(created.isMerged, false);
  assert.equal(created.itemToSave.id, 'sp-11');
  assert.equal(created.itemToSave.quantity, 5);
  assert.equal(created.itemToSave.projectName, DEFAULT_SPARE_PART_PROJECT_NAME);
});

test('parseSparePartsExcelBufferWithImages expands merged cells, parses 0 stock, and extracts Taobao links', async () => {
  const wb = XLSX.utils.book_new();
  const wsData = [
    [
      'STT',
      'Mã linh kiện',
      'Tên linh kiện',
      'Quy cách',
      'Vị trí lưu kho',
      'Tồn thực tế',
      'Định mức tối thiểu',
      'Đơn vị',
      'Link mua bổ sung',
    ],
    [
      1,
      'LK-101',
      'Xy lanh khí nén\n气缸',
      'HLS12X75SA',
      'Kệ 1 - Ngăn A',
      0,
      4,
      'cái',
      'Link',
    ],
    [2, 'LK-102', '', 'HLS16X50SB', 'Kệ 1 - Ngăn B', 3, 2, 'PCS', ''],
  ];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  // Vertically merge Tên linh kiện (col C: r1..r2) and Link mua bổ sung (col I: r1..r2)
  ws['!merges'] = [
    { s: { r: 1, c: 2 }, e: { r: 2, c: 2 } },
    { s: { r: 1, c: 8 }, e: { r: 2, c: 8 } },
  ];
  ws['I2'].l = { Target: 'https://item.taobao.com/item.htm?id=555666777' };

  XLSX.utils.book_append_sheet(wb, ws, 'TonKho');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const parsed = await parseSparePartsExcelBufferWithImages(out);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].partCode, 'LK-101');
  assert.equal(parsed.items[0].quantity, 0);
  assert.equal(parsed.items[0].unit, 'PCS');
  assert.equal(
    parsed.items[0].supplierLink,
    'https://item.taobao.com/item.htm?id=555666777'
  );

  assert.equal(parsed.items[1].partCode, 'LK-102');
  assert.equal(parsed.items[1].name, 'Xy lanh khí nén');
  assert.equal(parsed.items[1].nameCn, '气缸');
  assert.equal(parsed.items[1].quantity, 3);
  assert.equal(
    parsed.items[1].supplierLink,
    'https://item.taobao.com/item.htm?id=555666777'
  );
});

test('buildBomMaterialsForMachine deducts spare-part stock and cleans [SP_META] notes when pulling from Tồn kho dự phòng', () => {
  const machine: MachineProject = {
    id: 'mac-eol-1',
    code: 'MAY-05',
    name: 'Máy kiểm tra camera',
    description: '',
    startDate: '2026-12-01',
    status: 'Đang triển khai',
    updatedAt: '2026-12-05',
  };

  const spareSource: MaterialItem = {
    ...buildSparePartMaterialPayload({
      partCode: 'LK-020',
      name: 'Cảm biến quang Omron',
      nameCn: '光电开关',
      specCode: 'E3Z-D61',
      location: 'Tủ Cảm biến - Ngăn 1',
      category: 'Điện - Cảm biến',
      quantity: 10,
      minStock: 3,
      unit: 'PCS',
      userNote: 'Dùng chuẩn 24VDC NPN',
    }),
    id: 'sp-20',
    updatedAt: '2026-12-05',
  };

  const res = buildBomMaterialsForMachine(
    machine,
    [{ sourceItem: spareSource, quantity: 3 }],
    [spareSource],
    (idx) => `bom-${idx}`,
    '2026-12-05',
    { deductFromSpareStock: true }
  );

  assert.equal(res.itemsToUpsert.length, 1);
  assert.equal(res.itemsToUpsert[0].id, 'bom-0');
  assert.equal(res.itemsToUpsert[0].machineId, 'mac-eol-1');
  assert.equal(res.itemsToUpsert[0].projectName, 'Máy kiểm tra camera');
  assert.equal(res.itemsToUpsert[0].status, 'Đã về kho');
  assert.equal(res.itemsToUpsert[0].quantity, 3);
  assert.equal(res.itemsToUpsert[0].notes.includes('[SP_META]'), false);
  assert.equal(res.itemsToUpsert[0].notes.includes('LK-020'), true);

  assert.equal(res.spareStockUpdates.length, 1);
  assert.equal(res.spareStockUpdates[0].id, 'sp-20');
  assert.equal(res.spareStockUpdates[0].quantity, 7);
  assert.equal(res.spareDeductions.length, 1);
  assert.equal(res.spareDeductions[0].deductedQuantity, 3);
  assert.equal(res.spareDeductions[0].nextQuantity, 7);
});

test('generateNextSparePartCode continues sequentially after highest LK code', () => {
  assert.equal(generateNextSparePartCode([]), 'LK-001');
  assert.equal(
    generateNextSparePartCode([{ partCode: 'LK-002' }, { partCode: 'LK-005' }]),
    'LK-006'
  );
});

test('batchAddMaterialsToSpareParts syncs Drive imageUrl, supplierLink, sequential LK codes, and duplicate modes', () => {
  const existingSpare: MaterialItem = {
    ...buildSparePartMaterialPayload({
      partCode: 'LK-005',
      name: 'Cảm biến tiệm cận M12',
      nameCn: '接近开关',
      specCode: 'E2E-X3D1-N',
      location: 'Tủ A1',
      category: 'Điện - Cảm biến',
      quantity: 4,
      minStock: 2,
      unit: 'PCS',
    }),
    id: 'sp-existing-5',
    updatedAt: '2026-12-05',
  };

  const matExistingMatch: MaterialItem = {
    id: 'mat-1',
    name: 'Cảm biến tiệm cận M12',
    nameCn: '接近开关',
    specCode: 'E2E-X3D1-N',
    quantity: 3,
    unit: 'cái',
    supplierLink: 'https://item.taobao.com/item.htm?id=111222',
    imageUrl: 'https://lh3.googleusercontent.com/d/DriveFileId123',
    projectName: 'Máy A',
    status: 'Đã về kho',
    notes: '',
    updatedAt: '2026-12-06',
  };

  const matNew: MaterialItem = {
    id: 'mat-2',
    name: 'Xy lanh kẹp SMC',
    nameCn: '气缸',
    specCode: 'MHZ2-16D',
    quantity: 2,
    unit: 'PCS',
    supplierLink: 'https://item.taobao.com/item.htm?id=333444',
    imageUrl: 'https://lh3.googleusercontent.com/d/DriveFileId456',
    projectName: 'Máy B',
    status: 'Đã về kho',
    notes: '',
    updatedAt: '2026-12-06',
  };

  // Mode 1: add (cộng dồn)
  const addRes = batchAddMaterialsToSpareParts(
    [
      { material: matExistingMatch, quantity: 3, minStock: 2, location: '' },
      { material: matNew, quantity: 2, minStock: 3, location: 'Kệ B1' },
    ],
    [existingSpare],
    {
      duplicateMode: 'add',
      createId: (idx) => `new-${idx}`,
      todayIso: '2026-12-06',
    }
  );
  assert.equal(addRes.mergedCount, 1);
  assert.equal(addRes.createdCount, 1);
  assert.equal(addRes.itemsToSync.length, 2);
  assert.equal(addRes.itemsToSync[0].quantity, 7); // 4 + 3
  assert.equal(
    addRes.itemsToSync[0].imageUrl,
    'https://lh3.googleusercontent.com/d/DriveFileId123'
  );
  assert.equal(
    addRes.itemsToSync[0].supplierLink,
    'https://item.taobao.com/item.htm?id=111222'
  );

  const createdView = toSparePartViewItem(addRes.itemsToSync[1]);
  assert.equal(createdView.partCode, 'LK-006');
  assert.equal(createdView.location, 'Kệ B1');
  assert.equal(createdView.minStock, 3);
  assert.equal(
    createdView.imageUrl,
    'https://lh3.googleusercontent.com/d/DriveFileId456'
  );

  // Mode 2: skip duplicates
  const skipRes = batchAddMaterialsToSpareParts(
    [
      { material: matExistingMatch, quantity: 3, minStock: 2, location: '' },
      { material: matNew, quantity: 2, minStock: 2, location: 'Kệ B2' },
    ],
    [existingSpare],
    {
      duplicateMode: 'skip',
      createId: (idx) => `skip-new-${idx}`,
      todayIso: '2026-12-06',
    }
  );
  assert.equal(skipRes.skippedCount, 1);
  assert.equal(skipRes.createdCount, 1);
  assert.equal(skipRes.itemsToSync.length, 1);
  assert.equal(toSparePartViewItem(skipRes.itemsToSync[0]).partCode, 'LK-006');

  // Mode 3: overwrite existing
  const overwriteRes = batchAddMaterialsToSpareParts(
    [{ material: matExistingMatch, quantity: 10, minStock: 4, location: 'Tủ Z9' }],
    [existingSpare],
    {
      duplicateMode: 'overwrite',
      createId: (idx) => `ow-${idx}`,
      todayIso: '2026-12-06',
    }
  );
  assert.equal(overwriteRes.overwrittenCount, 1);
  assert.equal(overwriteRes.itemsToSync[0].quantity, 10);
  const owView = toSparePartViewItem(overwriteRes.itemsToSync[0]);
  assert.equal(owView.location, 'Tủ Z9');
  assert.equal(owView.minStock, 4);
});

