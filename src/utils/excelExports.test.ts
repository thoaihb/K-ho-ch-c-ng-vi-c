import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  buildOvertimeExcelBuffer,
  buildSparePartsExcelBuffer,
} from './excelExports';
import { SparePartViewItem } from './spareParts';
import { DailyOvertimeReport } from '../types/overtimeReport';

test('buildSparePartsExcelBuffer outputs Times New Roman workbook with 10 columns, borders, statuses, and clickable hyperlinks', async () => {
  const items: SparePartViewItem[] = [
    {
      id: 'sp-1',
      partCode: 'LK-001',
      name: 'Cảm biến tiệm cận M12',
      nameCn: '电感式接近开关',
      specCode: 'PR12-4DN',
      location: 'Tủ Điện 01 - A2',
      category: 'Cảm biến',
      unit: 'PCS',
      quantity: 1,
      minStock: 2,
      stockStatus: 'low',
      supplierLink: 'https://item.taobao.com/item.htm?id=123456',
      imageUrl: '',
      userNote: '',
      updatedAt: '2026-12-09',
      raw: {
        id: 'sp-1',
        name: 'Cảm biến tiệm cận M12',
        nameCn: '电感式接近开关',
        specCode: 'PR12-4DN',
        quantity: 1,
        unit: 'PCS',
        projectName: '[SPARE_PART] Kho dự phòng',
        status: 'Đã về kho',
        notes: '',
        updatedAt: '2026-12-09',
      },
    },
    {
      id: 'sp-2',
      partCode: 'LK-002',
      name: 'Xy lanh SMC 20x50',
      nameCn: '',
      specCode: 'CDJ2B16-50Z',
      location: 'Kệ Khí nén 02',
      category: 'Khí nén',
      unit: 'PCS',
      quantity: 8,
      minStock: 2,
      stockStatus: 'safe',
      supplierLink: '',
      imageUrl: '',
      userNote: '',
      updatedAt: '2026-12-09',
      raw: {
        id: 'sp-2',
        name: 'Xy lanh SMC 20x50',
        specCode: 'CDJ2B16-50Z',
        quantity: 8,
        unit: 'PCS',
        projectName: '[SPARE_PART] Kho dự phòng',
        status: 'Đã về kho',
        notes: '',
        updatedAt: '2026-12-09',
      },
    },
    {
      id: 'sp-3',
      partCode: 'LK-003',
      name: 'Relay trung gian 24VDC',
      nameCn: '中间继电器',
      specCode: 'MY2N-GS',
      location: 'Tủ Điện 02',
      category: 'Điện điều khiển',
      unit: 'PCS',
      quantity: 0,
      minStock: 3,
      stockStatus: 'out',
      supplierLink: '',
      imageUrl: '',
      userNote: '',
      updatedAt: '2026-12-09',
      raw: {
        id: 'sp-3',
        name: 'Relay trung gian 24VDC',
        specCode: 'MY2N-GS',
        quantity: 0,
        unit: 'PCS',
        projectName: '[SPARE_PART] Kho dự phòng',
        status: 'Đã về kho',
        notes: '',
        updatedAt: '2026-12-09',
      },
    },
  ];

  const buffer = await buildSparePartsExcelBuffer(items, '2026-12-09');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws = wb.worksheets[0];
  assert.ok(ws);
  assert.equal(
    ws.getCell('A1').value,
    'BẢNG KIỂM KÊ & QUẢN LÝ LINH KIỆN DỰ PHÒNG - NHÓM AUTO 1'
  );
  assert.equal(ws.getCell('A1').font?.name, 'Times New Roman');

  // Verify exact 10 column headers on row 4
  const headerValues = Array.from({ length: 10 }, (_, i) =>
    ws.getRow(4).getCell(i + 1).value
  );
  assert.deepEqual(headerValues, [
    'STT',
    'Mã linh kiện',
    'Tên linh kiện (Việt - Trung)',
    'Quy cách',
    'Vị trí tủ/kệ',
    'Đơn vị',
    'Tồn thực tế',
    'Định mức tối thiểu',
    'Trạng thái',
    'Link mua bổ sung',
  ]);

  // Verify row 5 bilingual name, status, border, font, and clickable hyperlink
  assert.equal(ws.getCell('C5').value, 'Cảm biến tiệm cận M12\n电感式接近开关');
  assert.equal(ws.getCell('I5').value, 'Sắp hết');
  assert.equal(ws.getCell('I6').value, 'Đủ hàng');
  assert.equal(ws.getCell('I7').value, 'Hết hàng');
  assert.equal(ws.getCell('C5').font?.name, 'Times New Roman');
  assert.equal(ws.getCell('C5').border?.top?.style, 'thin');

  const linkVal = ws.getCell('J5').value as { hyperlink?: string; text?: string };
  assert.equal(linkVal.hyperlink, 'https://item.taobao.com/item.htm?id=123456');
});

test('buildOvertimeExcelBuffer produces 3-row #C6D9F1 header, 8 body columns, vertical merge on reason, and monthly summary sheet', async () => {
  const report: DailyOvertimeReport = {
    date: '2026-12-09',
    dayType: 'Ngày thường',
    reason: '1. Lắp ráp máy MAY-21\n2. Chạy thử FAT',
    members: [
      {
        memberId: 'm1',
        memberName: 'Bùi Văn Thoại',
        memberRole: 'Trưởng nhóm',
        isFullTime: true,
        isAttending: false,
        isLeave: false,
        startTime: '16h10',
        endTime: '18h10',
        hours: 0,
        planCompletion: 'Đúng tiến độ',
        notes: 'Giám sát chung',
      },
      {
        memberId: 'm2',
        memberName: 'Dư Trường Nam',
        memberRole: 'Kỹ sư điện',
        isFullTime: false,
        isAttending: true,
        isLeave: false,
        startTime: '16h10',
        endTime: '18h10',
        hours: 2,
        planCompletion: 'Hoàn thành tủ điện',
        notes: 'Đấu nối PLC',
      },
      {
        memberId: 'm3',
        memberName: 'Nguyễn Văn An',
        memberRole: 'Kỹ sư cơ khí',
        isFullTime: false,
        isAttending: false,
        isLeave: true,
        startTime: '16h10',
        endTime: '18h10',
        hours: 0,
        planCompletion: '',
        notes: 'Nghỉ phép năm',
      },
      {
        memberId: 'm4',
        memberName: 'Lê Hoàng Minh',
        memberRole: 'Kỹ sư tự động hóa',
        isFullTime: false,
        isAttending: false,
        isLeave: false,
        startTime: '16h10',
        endTime: '',
        hours: 0,
        planCompletion: '',
        notes: 'Làm hành chính',
      },
      {
        memberId: 'm5',
        memberName: 'Trần Quốc Bảo',
        memberRole: 'Kỹ sư điện',
        isFullTime: false,
        isAttending: true,
        isLeave: false,
        startTime: '16h10',
        endTime: '',
        hours: 0,
        actualEndTime: '',
        planCompletion: '',
        notes: 'Chờ giờ về thực tế',
      },
    ],
  };

  const buffer = await buildOvertimeExcelBuffer({ report });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  assert.ok(wb.worksheets.length >= 2);
  const ws = wb.worksheets[0];

  // Check 3-row blue header #C6D9F1
  assert.equal(ws.getCell('A1').value, 'Nhóm');
  assert.equal(ws.getCell('B1').value, 'TỰ ĐỘNG HOÁ');
  assert.equal(ws.getCell('C1').value, 'WEEKDAY');
  assert.equal(ws.getCell('D1').value, 'WEEKNUM');
  assert.equal(ws.getCell('E1').value, 'Lương');
  assert.equal(ws.getCell('A2').value, 'Dương lịch');
  assert.equal(ws.getCell('A3').value, 'Âm Lịch');
  assert.equal((ws.getCell('A1').fill as ExcelJS.FillPattern)?.fgColor?.argb, 'FFC6D9F1');
  assert.equal(ws.getCell('B1').font?.name, 'Times New Roman');

  // Check Row 4 exact 8 columns
  const cols = Array.from({ length: 8 }, (_, i) => ws.getRow(4).getCell(i + 1).value);
  assert.deepEqual(cols, [
    'STT',
    'Danh sách phát sinh giờ công',
    'Lý do phát sinh giờ công',
    'Phát sinh từ',
    'Kết thúc phát sinh',
    'Tổng giờ phát sinh',
    'Kế hoạch hoàn thành',
    'Ghi chú',
  ]);

  // Check vertical merge on Column C (C5:C9)
  assert.equal(ws.getCell('C5').value, '1. Lắp ráp máy MAY-21\n2. Chạy thử FAT');
  assert.equal(ws.getCell('C6').isMerged, true);
  assert.equal(ws.getCell('C7').isMerged, true);
  assert.equal(ws.getCell('C8').isMerged, true);
  assert.equal(ws.getCell('C9').isMerged, true);

  // Check Full time (Thoai only), Overtime, Leave, and non-Thoai empty endTime rows
  assert.equal(ws.getCell('D5').value, '16h10');
  assert.equal(ws.getCell('E5').value, 'Full time');
  assert.equal(ws.getCell('E5').isMerged, true);
  assert.equal(ws.getCell('F5').isMerged, true);
  assert.equal(ws.getCell('E5').font?.bold, true);
  assert.equal(ws.getCell('E5').font?.italic, true);

  assert.equal(ws.getCell('F6').value, '2h');
  assert.equal(ws.getCell('E7').value, 'Nghỉ');

  // Row 8: non-Thoai in Hành chính -> NEVER Full time, never merged E:F, E="", F="—"
  assert.equal(ws.getCell('D8').value, '16h10');
  assert.equal(String(ws.getCell('E8').value ?? ''), '');
  assert.equal(ws.getCell('E8').isMerged, false);
  assert.equal(ws.getCell('F8').value, '—');

  // Row 9: non-Thoai in Tăng ca with empty endTime & actualEndTime -> E="", F="—"
  assert.equal(ws.getCell('D9').value, '16h10');
  assert.equal(String(ws.getCell('E9').value ?? ''), '');
  assert.equal(ws.getCell('E9').isMerged, false);
  assert.equal(ws.getCell('F9').value, '—');

  assert.equal(ws.getCell('A5').border?.bottom?.style, 'thin');
});
