import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import {
  DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL,
  getGoogleDriveWebhookUrl,
} from '../services/googleDriveWebhook';
import {
  extractCellHyperlink,
  formatMaterialQuantityWithUnit,
  matchMaterialLinksFromExcelBatch,
  normalizeMaterialUnit,
  parseMaterialsExcelBuffer,
  parseMaterialsExcelBufferWithImages,
  parseQuantityAndUnit,
  reconcileMaterialImportBatch,
  sanitizeSafeHttpUrl,
  splitBilingualMaterialName,
} from './materialExcel';
import { buildPurchaseRequestWorkbook } from './purchaseRequestExcel';

test('splitBilingualMaterialName separates Vietnamese line and Chinese lines accurately', () => {
  const multi = splitBilingualMaterialName(
    'Hộp số Servo chữ T 400W\nT型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机'
  );
  assert.equal(multi.name, 'Hộp số Servo chữ T 400W');
  assert.equal(
    multi.nameCn,
    'T型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机'
  );

  const inline = splitBilingualMaterialName(
    'Hộp giảm tốc hành tinh - 行星减速机'
  );
  assert.equal(inline.name, 'Hộp giảm tốc hành tinh');
  assert.equal(inline.nameCn, '行星减速机');

  const viOnly = splitBilingualMaterialName('Cảm biến tiệm cận M12 NPN');
  assert.equal(viOnly.name, 'Cảm biến tiệm cận M12 NPN');
  assert.equal(viOnly.nameCn, '');
});

test('parseQuantityAndUnit and normalizeMaterialUnit standardize cái/empty to PCS while keeping SET, m, bộ', () => {
  assert.equal(normalizeMaterialUnit('Cái'), 'PCS');
  assert.equal(normalizeMaterialUnit('cái'), 'PCS');
  assert.equal(normalizeMaterialUnit(''), 'PCS');
  assert.equal(normalizeMaterialUnit('SET'), 'SET');
  assert.equal(normalizeMaterialUnit('m'), 'm');
  assert.equal(normalizeMaterialUnit('bộ'), 'bộ');

  assert.deepEqual(parseQuantityAndUnit(2, 'Bộ'), { quantity: 2, unit: 'Bộ' });
  assert.deepEqual(parseQuantityAndUnit(2), { quantity: 2, unit: 'PCS' });
  assert.deepEqual(parseQuantityAndUnit('50m'), { quantity: 50, unit: 'm' });
  assert.deepEqual(parseQuantityAndUnit('50 m', 'Cái'), {
    quantity: 50,
    unit: 'm',
  });
  assert.deepEqual(parseQuantityAndUnit('10 cái'), {
    quantity: 10,
    unit: 'PCS',
  });
  assert.deepEqual(parseQuantityAndUnit('2,5 kg'), {
    quantity: 2.5,
    unit: 'kg',
  });
  assert.equal(formatMaterialQuantityWithUnit(10, 'Cái'), '10 PCS');
  assert.equal(formatMaterialQuantityWithUnit(2, 'SET'), '2 SET');
});

test('extractCellHyperlink extracts hidden Target URLs and rejects unsafe schemes', () => {
  assert.equal(
    extractCellHyperlink({
      t: 's',
      v: 'Link',
      l: { Target: 'https://item.taobao.com/item.htm?id=123456' },
    }),
    'https://item.taobao.com/item.htm?id=123456'
  );

  assert.equal(
    extractCellHyperlink({
      t: 's',
      v: 'Link',
      f: 'HYPERLINK("https://detail.1688.com/offer/999.html","Link")',
    }),
    'https://detail.1688.com/offer/999.html'
  );

  assert.equal(
    extractCellHyperlink({
      t: 's',
      v: 'Link',
      l: { Target: 'javascript:alert(1)' },
    }),
    undefined
  );
});

test('parseMaterialsExcelBuffer skips form title rows, splits bilingual names, and extracts hidden Taobao hyperlinks', () => {
  const rows = [
    ['CÔNG TY TỰ ĐỘNG HÓA'],
    ['ĐỀ NGHỊ / XÁC NHẬN MUA HÀNG VẬT TƯ'],
    [],
    ['STT', 'Tên hàng', 'Quy cách', 'Số lượng', 'Nhà CC', 'Ghi chú'],
    [
      1,
      'Hộp số Servo chữ T 400W\nT型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机',
      '60伺服二级速比 1:60\nTrục ra đôi φ14',
      2,
      'Link',
      'Lắp cho cụm cấp phôi',
    ],
    [
      2,
      'Xích tải nhựa\n塑料网带输送链',
      'PLF042-10-S2-P2减速比 1:10 P.C.D Φ46',
      '50m',
      'Link',
      '',
    ],
    ['Tổng cộng', '', '', '', '', ''],
  ];

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  // Gán hyperlink ẩn lên chữ "Link" ở cột E (index 4), hàng 5 và hàng 6 (0-indexed: row 4, row 5)
  sheet['E5'].l = { Target: 'https://item.taobao.com/item.htm?id=777888' };
  sheet['E6'].l = { Target: 'https://detail.1688.com/offer/111222.html' };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'MuaHang');
  const u8 = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Uint8Array;
  const arrayBuf = Uint8Array.from(u8).buffer;

  const parsed = parseMaterialsExcelBuffer(arrayBuf, 'Máy cấp phôi');
  assert.equal(parsed.sheetName, 'MuaHang');
  assert.equal(parsed.headerRowNumber, 4);
  assert.equal(parsed.items.length, 2);

  assert.equal(parsed.items[0].name, 'Hộp số Servo chữ T 400W');
  assert.equal(
    parsed.items[0].nameCn,
    'T型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机'
  );
  assert.equal(parsed.items[0].specCode, '60伺服二级速比 1:60\nTrục ra đôi φ14');
  assert.equal(parsed.items[0].quantity, 2);
  assert.equal(
    parsed.items[0].supplierLink,
    'https://item.taobao.com/item.htm?id=777888'
  );
  assert.equal(parsed.items[0].projectName, 'Máy cấp phôi');

  assert.equal(parsed.items[1].name, 'Xích tải nhựa');
  assert.equal(parsed.items[1].nameCn, '塑料网带输送链');
  assert.equal(parsed.items[1].quantity, 50);
  assert.equal(parsed.items[1].unit, 'm');
  assert.equal(
    parsed.items[1].supplierLink,
    'https://detail.1688.com/offer/111222.html'
  );
});

test('parseMaterialsExcelBuffer expands vertically merged Name & Link cells and keeps every distinct spec row', () => {
  const rows = [
    ['STT', 'Tên hàng', 'Quy cách', 'Số lượng', 'Đơn vị', 'Nhà CC'],
    // Dây điện đơn: gộp 2 hàng (row index 1..2) cho Tên hàng (col 1) và Nhà CC (col 5)
    [
      1,
      'Dây điện đơn\n单芯电线',
      '200m Đỏ 0.75mm2',
      200,
      'm',
      'Link',
    ],
    [2, '', '100m Xanh 0.75mm2', 100, 'm', ''],
    // Xy lanh: gộp 4 hàng (row index 3..6) cho Tên hàng (col 1) và Nhà CC (col 5)
    [
      3,
      'Xy lanh khí nén\n气缸',
      'HLS12X75SA',
      2,
      'Cái',
      'Link',
    ],
    [4, '', 'HLS16X50SB', 6, 'Cái', ''],
    [5, '', 'HLS8X20SA', 4, 'Cái', ''],
    [6, '', 'HLS8X30SA', 2, 'Cái', ''],
  ];

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  // Gán hyperlink ẩn trên ô đầu tiên của mỗi vùng gộp Nhà CC (F2 và F4)
  sheet['F2'].l = { Target: 'https://item.taobao.com/item.htm?id=wire001' };
  sheet['F4'].l = { Target: 'https://item.taobao.com/item.htm?id=cyl002' };

  // Khai báo worksheet['!merges'] giống hệt file Excel thực tế
  sheet['!merges'] = [
    { s: { r: 1, c: 1 }, e: { r: 2, c: 1 } }, // B2:B3 (Tên hàng Dây điện đơn)
    { s: { r: 1, c: 5 }, e: { r: 2, c: 5 } }, // F2:F3 (Link Dây điện đơn)
    { s: { r: 3, c: 1 }, e: { r: 6, c: 1 } }, // B4:B7 (Tên hàng Xy lanh)
    { s: { r: 3, c: 5 }, e: { r: 6, c: 5 } }, // F4:F7 (Link Xy lanh)
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'VatTu');
  const u8 = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Uint8Array;
  const arrayBuf = Uint8Array.from(u8).buffer;

  const parsed = parseMaterialsExcelBuffer(arrayBuf);
  assert.equal(parsed.items.length, 6);
  assert.equal(parsed.totalQuantity, 314);
  assert.ok(parsed.mergedCellsExpanded >= 8);

  // Kiểm tra 2 hàng Dây điện đơn
  assert.equal(parsed.items[0].name, 'Dây điện đơn');
  assert.equal(parsed.items[0].nameCn, '单芯电线');
  assert.equal(parsed.items[0].specCode, '200m Đỏ 0.75mm2');
  assert.equal(parsed.items[0].quantity, 200);
  assert.equal(parsed.items[0].supplierLink, 'https://item.taobao.com/item.htm?id=wire001');

  assert.equal(parsed.items[1].name, 'Dây điện đơn');
  assert.equal(parsed.items[1].nameCn, '单芯电线');
  assert.equal(parsed.items[1].specCode, '100m Xanh 0.75mm2');
  assert.equal(parsed.items[1].quantity, 100);
  assert.equal(parsed.items[1].supplierLink, 'https://item.taobao.com/item.htm?id=wire001');

  // Kiểm tra 4 hàng Xy lanh giữ nguyên 4 mã quy cách, số lượng riêng (2, 6, 4, 2) và tự động chuẩn hóa 'Cái' -> 'PCS'
  const cylItems = parsed.items.slice(2);
  assert.deepEqual(
    cylItems.map((i) => ({ name: i.name, spec: i.specCode, qty: i.quantity, unit: i.unit, link: i.supplierLink })),
    [
      { name: 'Xy lanh khí nén', spec: 'HLS12X75SA', qty: 2, unit: 'PCS', link: 'https://item.taobao.com/item.htm?id=cyl002' },
      { name: 'Xy lanh khí nén', spec: 'HLS16X50SB', qty: 6, unit: 'PCS', link: 'https://item.taobao.com/item.htm?id=cyl002' },
      { name: 'Xy lanh khí nén', spec: 'HLS8X20SA', qty: 4, unit: 'PCS', link: 'https://item.taobao.com/item.htm?id=cyl002' },
      { name: 'Xy lanh khí nén', spec: 'HLS8X30SA', qty: 2, unit: 'PCS', link: 'https://item.taobao.com/item.htm?id=cyl002' },
    ]
  );
});

test('reconcileMaterialImportBatch matches strictly by name + specCode and keeps distinct specs separate', () => {
  const existing = [
    { id: 'db-cyl-1', name: 'Xy lanh khí nén', specCode: 'HLS12X75SA' },
  ];
  const incoming = [
    { id: 'tmp-1', name: 'Xy lanh khí nén', specCode: 'HLS12X75SA', quantity: 2 },
    { id: 'tmp-2', name: 'Xy lanh khí nén', specCode: 'HLS16X50SB', quantity: 6 },
    { id: 'tmp-3', name: 'Xy lanh khí nén', specCode: 'HLS8X20SA', quantity: 4 },
    { id: 'tmp-4', name: 'Xy lanh khí nén', specCode: 'HLS8X30SA', quantity: 2 },
  ];

  const { reconciledItems, insertedCount, updatedCount } =
    reconcileMaterialImportBatch(incoming, existing, (idx) => `mat-new-${idx}`);

  assert.equal(updatedCount, 1);
  assert.equal(insertedCount, 3);
  assert.equal(reconciledItems[0].id, 'db-cyl-1');
  assert.equal(new Set(reconciledItems.map((i) => i.id)).size, 4);
});

test('parseMaterialsExcelBufferWithImages extracts embedded xl/media images mapped via xl/drawings/drawing1.xml to exact rows', async () => {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('VatTuAnh');
  sheet.addRow(['STT', 'Tên hàng', 'Quy cách', 'Số lượng', 'Nhà CC', 'Hình ảnh']);
  sheet.addRow([1, 'Van điện từ 5/2\n电磁阀', '4V210-08 DC24V', 4, 'Link', '']);
  sheet.addRow([2, 'Cảm biến quang\n光电开关', 'E3Z-D61 2M', 6, 'Link', '']);

  // Tạo 2 ảnh PNG 1x1 hợp lệ khác nhau về byte để phân biệt từng dòng
  const png1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const png2 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );

  const imgId1 = wb.addImage({ base64: png1.toString('base64'), extension: 'png' });
  const imgId2 = wb.addImage({ base64: png2.toString('base64'), extension: 'png' });

  // ExcelJS dùng tọa độ 0-based: row 1 là hàng dữ liệu đầu tiên (hàng Excel 2), row 2 là hàng dữ liệu thứ 2 (hàng Excel 3)
  sheet.addImage(imgId1, {
    tl: { col: 5, row: 1 },
    ext: { width: 64, height: 64 },
  });
  sheet.addImage(imgId2, {
    tl: { col: 5, row: 2 },
    ext: { width: 64, height: 64 },
  });

  const rawBuf = await wb.xlsx.writeBuffer();
  const u8 = new Uint8Array(rawBuf);
  const parsed = await parseMaterialsExcelBufferWithImages(Uint8Array.from(u8).buffer);

  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.extractedImagesCount, 2);

  assert.ok(parsed.items[0].pendingImageBytes);
  assert.equal(parsed.items[0].pendingImageMimeType, 'image/png');
  assert.deepEqual(Buffer.from(parsed.items[0].pendingImageBytes!), png1);

  assert.ok(parsed.items[1].pendingImageBytes);
  assert.equal(parsed.items[1].pendingImageMimeType, 'image/png');
  assert.deepEqual(Buffer.from(parsed.items[1].pendingImageBytes!), png2);
});

test('getGoogleDriveWebhookUrl always falls back to the built-in default Apps Script Webhook URL', () => {
  const url = getGoogleDriveWebhookUrl();
  assert.equal(
    url,
    'https://script.google.com/macros/s/AKfycbxIFA2ScJ_gjjhogr2CbPYbmXePMtrdAGTGeFBegYBEPKSdkU1oh3pd_FBGRAjaTdAKPw/exec'
  );
  assert.equal(url, DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL);
});

test('buildPurchaseRequestWorkbook generates standard 16-column bilingual purchase request .xlsx with approval grid, red qty, and supplier hyperlinks', async () => {
  const wb = buildPurchaseRequestWorkbook({
    requestNo: 'PR-20261205-88',
    requestDate: '2026-12-05',
    defaultDepartment: 'KTSX',
    items: [
      {
        partNumber: 'PN-SRV-400',
        name: 'Hộp số Servo chữ T 400W',
        nameCn: 'T型双出轴伺服步进无刷电机换向器',
        specCode: '60伺服二级速比 1:60',
        departmentOrProject: 'MAY-01 (Trạm cấp phôi)',
        quantity: 2,
        unit: 'Bộ',
        supplierLink: 'https://item.taobao.com/item.htm?id=555666',
        imageUrl: 'https://lh3.googleusercontent.com/d/driveImg01',
        notes: 'Cần giao gấp',
      },
      {
        name: 'Dây điện đơn',
        specCode: '0.75mm2 Đỏ',
        departmentOrProject: 'KTSX',
        quantity: 200,
        unit: 'm',
        imageUrl: 'https://lh3.googleusercontent.com/d/driveImg02',
      },
      {
        name: 'Khớp nối mềm',
        specCode: 'D25 L30 8x10',
        departmentOrProject: 'KTSX',
        quantity: 4,
        unit: 'Cái',
        imageUrl: 'https://lh3.googleusercontent.com/d/driveImg03',
      },
    ],
  });

  const buf = await wb.xlsx.writeBuffer();
  const loadedWb = new ExcelJS.Workbook();
  await loadedWb.xlsx.load(buf);
  const sheet = loadedWb.getWorksheet('De_nghi_mua_hang');
  assert.ok(sheet);

  // Title & Request No
  assert.equal(sheet.getCell('A1').value, 'ĐỀ NGHỊ/ XÁC NHẬN MUA HÀNG');
  assert.equal(sheet.getCell('A2').value, '采购清单/购买确认书');
  assert.equal(sheet.getCell('A3').value, 'Số đề nghị:\n申请 NO:');
  assert.equal(sheet.getCell('C3').value, 'PR-20261205-88');

  // Top-right approval grid
  assert.equal(sheet.getCell('J1').value, 'KTSX/\n生产技术部');
  assert.equal(sheet.getCell('J2').value, 'Đảm nhận\n担当');
  assert.equal(sheet.getCell('K2').value, 'Trưởng BP\n部门长');
  assert.equal(sheet.getCell('L1').value, 'Thu mua\n采购部');
  assert.equal(sheet.getCell('N1').value, 'Phê duyệt\n承认');
  assert.equal(sheet.getCell('P1').value, 'Phê Duyệt\n承认');

  // 16 column headers (A..P)
  assert.equal(sheet.getCell('A6').value, 'STT\nSN');
  assert.equal(sheet.getCell('B6').value, 'Mã vật tư\nPN 料号');
  assert.equal(sheet.getCell('C6').value, 'Tên hàng\n品名');
  assert.equal(sheet.getCell('D6').value, 'Quy cách\n规格');
  assert.equal(sheet.getCell('E6').value, 'BP yêu cầu\n申请部门/备注');
  assert.equal(sheet.getCell('F6').value, 'Số lượng\n数量');
  assert.equal(sheet.getCell('G6').value, 'Phí vận chuyển\n运输费');
  assert.equal(sheet.getCell('H6').value, 'Đơn giá\n单价(RMB)');
  assert.equal(sheet.getCell('I6').value, 'Thành tiền\n金额');
  assert.equal(sheet.getCell('J6').value, 'Nhà CC\n供货商');
  assert.equal(sheet.getCell('K6').value, 'Quy trình TT\n支付流程');
  assert.equal(sheet.getCell('L6').value, 'CT thông quan\n通关');
  assert.equal(sheet.getCell('M6').value, 'Kiểm tra nhập kho / 验收入库清单');
  assert.equal(sheet.getCell('M7').value, 'Ngày nhập\n入库日期');
  assert.equal(sheet.getCell('N7').value, 'Số lượng\n数量');
  assert.equal(sheet.getCell('O7').value, 'Xác nhận\n确认');
  assert.equal(sheet.getCell('P6').value, 'Ghi chú\n备注');

  // Data row 1 (row 8)
  assert.equal(sheet.getCell('A8').value, 1);
  assert.equal(sheet.getCell('B8').value, 'PN-SRV-400');
  assert.equal(
    sheet.getCell('C8').value,
    'Hộp số Servo chữ T 400W\nT型双出轴伺服步进无刷电机换向器'
  );
  assert.equal(sheet.getCell('F8').value, 2);
  assert.equal(sheet.getCell('F8').numFmt, '#,##0.##" Bộ"');
  assert.equal(sheet.getCell('F8').font?.color?.argb, 'FFDC2626');
  assert.equal(sheet.getCell('F8').font?.bold, true);
  assert.equal(sheet.getCell('C8').alignment?.wrapText, true);
  assert.equal(sheet.getCell('F9').numFmt, '#,##0.##" m"');
  assert.equal(sheet.getCell('F10').value, 4);
  assert.equal(sheet.getCell('F10').numFmt, '#,##0.##" PCS"');

  // Hyperlink in Col J ("Link")
  const linkVal = sheet.getCell('J8').value as { text?: string; hyperlink?: string };
  assert.equal(linkVal.text, 'Link');
  assert.equal(linkVal.hyperlink, 'https://item.taobao.com/item.htm?id=555666');
  assert.equal(sheet.getCell('J8').font?.underline, true);
  assert.equal(sheet.getCell('J8').font?.color?.argb, 'FF2563EB');

  // Drive link in Notes Col P
  const noteText = String(sheet.getCell('P8').value);
  assert.ok(noteText.includes('Cần giao gấp'));
  assert.ok(noteText.includes('https://lh3.googleusercontent.com/d/driveImg01'));

  // Data row 2 (row 9) preserves unit ĐVT: m + Drive URL
  const row9NoteText = String(sheet.getCell('P9').value);
  assert.ok(row9NoteText.includes('ĐVT: m'));
  assert.ok(row9NoteText.includes('https://lh3.googleusercontent.com/d/driveImg02'));

  // Data row 3 (row 10) clickable Drive link when notes & custom unit are empty (normalized 'Cái' -> 'PCS')
  const row10Note = sheet.getCell('P10').value as { text?: string; hyperlink?: string };
  assert.equal(row10Note.hyperlink, 'https://lh3.googleusercontent.com/d/driveImg03');
});

test('extractCellHyperlink and parseMaterialsExcelBuffer capture all 4 Taobao/1688 link sources, merged child text, and adjacent fallback', async () => {
  // Source (c): bare domains and protocol-relative URLs
  assert.equal(
    sanitizeSafeHttpUrl('item.taobao.com/item.htm?id=555'),
    'https://item.taobao.com/item.htm?id=555'
  );
  assert.equal(
    sanitizeSafeHttpUrl('//detail.1688.com/offer/888.html'),
    'https://detail.1688.com/offer/888.html'
  );
  assert.equal(
    extractCellHyperlink({
      t: 's',
      v: 'Link',
      f: '_xlfn.HYPERLINK("https://item.taobao.com/item.htm?id=777", "Link")',
    }),
    'https://item.taobao.com/item.htm?id=777'
  );

  // Create workbook with 16-column Purchase Request header + duplicate 2-row merged subheader + 4 rows testing sources (a)-(d)
  const rows = [
    ['ĐỀ NGHỊ/ XÁC NHẬN MUA HÀNG'],
    ['STT', 'Mã vật tư', 'Tên hàng\n品名', 'Quy cách\n规格', 'BP yêu cầu', 'Số lượng\n数量', 'Phí VC', 'Đơn giá', 'Thành tiền', 'Nhà CC\n供货商', 'Ghi chú'],
    ['', '', '', '', '', '', '', '', '', '', ''], // simulated merged header sub-row
    [1, 'M1', 'Vật tư A\nA料', 'Spec A', 'KTSX', 2, 0, 0, 0, 'Link', 'https://lh3.googleusercontent.com/d/driveOnlyImg'], // (a) merged vertical cell.l.Target even when child says 'Link'
    [2, 'M2', 'Vật tư A\nA料', 'Spec A-2', 'KTSX', 4, 0, 0, 0, 'Link', ''], // child row of merged link
    [3, 'M3', 'Vật tư B', 'Spec B', 'KTSX', 5, 0, 0, 0, 'Link', ''], // (b) HYPERLINK formula
    [4, 'M4', 'Vật tư C', 'Spec C', 'KTSX', 3, 0, 0, 0, 'detail.1688.com/offer/333.html', ''], // (c) bare text domain
    [5, 'M5', 'Vật tư D', 'Spec D', 'KTSX', 1, 0, 0, 0, '', 'Link mua'], // (d) adjacent column fallback (Col K) skipping Drive host on row 1
  ];

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['J4'].l = { Target: 'https://item.taobao.com/item.htm?id=merge111' };
  sheet['J6'] = { t: 's', v: 'Link', f: 'HYPERLINK("https://item.taobao.com/item.htm?id=formula222","Link")' };
  sheet['K8'].l = { Target: 'https://item.taobao.com/item.htm?id=adj444' };
  sheet['!merges'] = [
    { s: { r: 1, c: 2 }, e: { r: 2, c: 2 } }, // merged header C2:C3
    { s: { r: 3, c: 9 }, e: { r: 4, c: 9 } }, // merged Nhà CC J4:J5 across child with text 'Link'
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'MuaHang');
  const u8 = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Uint8Array;

  const parsed = await parseMaterialsExcelBufferWithImages(Uint8Array.from(u8).buffer);
  assert.equal(parsed.items.length, 5);
  assert.equal(parsed.items[0].supplierLink, 'https://item.taobao.com/item.htm?id=merge111');
  assert.equal(parsed.items[1].supplierLink, 'https://item.taobao.com/item.htm?id=merge111');
  assert.equal(parsed.items[2].supplierLink, 'https://item.taobao.com/item.htm?id=formula222');
  assert.equal(parsed.items[3].supplierLink, 'https://detail.1688.com/offer/333.html');
  assert.equal(parsed.items[4].supplierLink, 'https://item.taobao.com/item.htm?id=adj444');
});

test('matchMaterialLinksFromExcelBatch matches existing materials by name + specCode without duplicating rows', () => {
  const existing = [
    { id: 'mat-1', name: 'Xy lanh khí nén', nameCn: '气缸', specCode: 'HLS12X75SA' },
    { id: 'mat-2', name: 'Xy lanh khí nén', nameCn: '气缸', specCode: 'HLS16X50SB' },
    { id: 'mat-3', name: 'Cảm biến quang', specCode: 'E3Z-D61' },
  ];
  const incoming = [
    {
      name: 'Xy lanh khí nén',
      nameCn: '气缸',
      specCode: 'HLS12X75SA',
      supplierLink: 'item.taobao.com/item.htm?id=cyl1',
    },
    {
      name: 'Xy lanh khí nén',
      nameCn: '气缸',
      specCode: 'HLS16X50SB',
      supplierLink: 'https://item.taobao.com/item.htm?id=cyl2',
    },
    {
      name: 'Vật tư chưa có',
      specCode: 'XYZ',
      supplierLink: 'https://detail.1688.com/offer/999.html',
    },
  ];

  const result = matchMaterialLinksFromExcelBatch(incoming, existing);
  assert.equal(result.totalWithLinks, 3);
  assert.equal(result.updates.length, 2);
  assert.equal(result.unmatchedCount, 1);
  assert.equal(result.updates[0].existingItem.id, 'mat-1');
  assert.equal(result.updates[0].supplierLink, 'https://item.taobao.com/item.htm?id=cyl1');
  assert.equal(result.updates[1].existingItem.id, 'mat-2');
  assert.equal(result.updates[1].supplierLink, 'https://item.taobao.com/item.htm?id=cyl2');
});

