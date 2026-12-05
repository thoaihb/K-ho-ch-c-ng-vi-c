import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import {
  extractCellHyperlink,
  parseMaterialsExcelBuffer,
  parseMaterialsExcelBufferWithImages,
  parseQuantityAndUnit,
  reconcileMaterialImportBatch,
  splitBilingualMaterialName,
} from './materialExcel';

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

test('parseQuantityAndUnit handles numeric and embedded unit strings cleanly', () => {
  assert.deepEqual(parseQuantityAndUnit(2, 'Bộ'), { quantity: 2, unit: 'Bộ' });
  assert.deepEqual(parseQuantityAndUnit('50m'), { quantity: 50, unit: 'm' });
  assert.deepEqual(parseQuantityAndUnit('10 cái'), {
    quantity: 10,
    unit: 'cái',
  });
  assert.deepEqual(parseQuantityAndUnit('2,5 kg'), {
    quantity: 2.5,
    unit: 'kg',
  });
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

  // Kiểm tra 4 hàng Xy lanh giữ nguyên 4 mã quy cách và số lượng riêng (2, 6, 4, 2)
  const cylItems = parsed.items.slice(2);
  assert.deepEqual(
    cylItems.map((i) => ({ name: i.name, spec: i.specCode, qty: i.quantity, link: i.supplierLink })),
    [
      { name: 'Xy lanh khí nén', spec: 'HLS12X75SA', qty: 2, link: 'https://item.taobao.com/item.htm?id=cyl002' },
      { name: 'Xy lanh khí nén', spec: 'HLS16X50SB', qty: 6, link: 'https://item.taobao.com/item.htm?id=cyl002' },
      { name: 'Xy lanh khí nén', spec: 'HLS8X20SA', qty: 4, link: 'https://item.taobao.com/item.htm?id=cyl002' },
      { name: 'Xy lanh khí nén', spec: 'HLS8X30SA', qty: 2, link: 'https://item.taobao.com/item.htm?id=cyl002' },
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


