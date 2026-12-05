import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DailyOvertimeMemberItem,
  DailyOvertimeReport,
  createEmptyDailyReport,
  decodeOvertimeNotes,
  encodeOvertimeNotes,
  getEffectiveMemberHours,
} from '../types/overtimeReport';
import {
  buildDailyReportsFromEntries,
  mapOvertimeFromRow,
  mapOvertimeToRow,
} from './supabaseSync';
import { OvertimeEntry, TeamMember } from '../types/workplan';
import { calculateElapsedHours, calculateRawElapsedHours } from '../utils/lunarDate';

const mockMembers: TeamMember[] = [
  {
    id: 'mem-1',
    name: 'Bùi Văn Thoại',
    role: 'Trưởng nhóm Tự động hóa',
    username: 'thoai',
    isAdmin: true,
  },
  {
    id: 'mem-2',
    name: 'Nguyễn Văn Bằng',
    role: 'Kỹ sư Thiết kế Điện & Lập trình PLC',
    username: 'bang',
    isAdmin: false,
  },
  {
    id: 'mem-3',
    name: 'Lê Mạnh Chiến',
    role: 'Kỹ sư Lắp ráp & Căn chỉnh Cơ khí',
    username: 'chien',
    isAdmin: false,
  },
  {
    id: 'mem-4',
    name: 'Nguyễn Văn Hoàng',
    role: 'Kỹ sư Gia công Cơ khí Chính xác',
    username: 'hoang',
    isAdmin: false,
  },
];

test('1. Chọn một nhân viên và chuyển sang Nghỉ -> tải lại -> vẫn là Nghỉ', () => {
  const date = '2026-12-04';
  const report = createEmptyDailyReport(date, mockMembers);

  // Đánh dấu Nguyễn Văn Bằng nghỉ
  const targetMember = report.members.find((m) => m.memberId === 'mem-2')!;
  targetMember.isLeave = true;
  targetMember.isAttending = false;
  targetMember.hours = 0;
  targetMember.actualHours = 0;
  targetMember.notes = 'Nghỉ ốm';

  // Lưu lên Supabase (mã hóa sang OvertimeEntry)
  const entries: OvertimeEntry[] = report.members.map((m) => ({
    id: `ot-${date}-${m.memberId}`,
    date,
    memberId: m.memberId,
    hours: getEffectiveMemberHours(m),
    dayType: report.dayType,
    content: report.reason,
    notes: encodeOvertimeNotes(m),
    createdAt: date,
  }));

  // Giả lập lưu vào DB qua mapOvertimeToRow và đọc lại qua mapOvertimeFromRow
  const dbRows = entries.map(mapOvertimeToRow);
  const reloadedEntries = dbRows.map((r) =>
    mapOvertimeFromRow({ ...r, created_at: date })
  );

  // Tái cấu trúc DailyOvertimeReport khi mở/tải lại trang
  const restoredReports = buildDailyReportsFromEntries(reloadedEntries, mockMembers);
  const restoredReport = restoredReports[date];
  assert.ok(restoredReport);

  const restoredMember = restoredReport.members.find((m) => m.memberId === 'mem-2')!;
  assert.equal(restoredMember.isLeave, true, 'Trạng thái Nghỉ phải được khôi phục chính xác');
  assert.equal(restoredMember.isAttending, false, 'Checkbox chọn phải giữ nguyên false');
  assert.equal(restoredMember.hours, 0, 'Giờ tăng ca khi nghỉ phải là 0');
  assert.equal(restoredMember.notes, 'Nghỉ ốm', 'Ghi chú nghỉ phải được giữ nguyên');
});

test('2. Nhập giờ tăng ca -> tải lại trang -> giờ vẫn được giữ nguyên và trừ giờ ăn tối chính xác', () => {
  const date = '2026-12-04';
  const report = createEmptyDailyReport(date, mockMembers);

  // Nguyễn Văn Bằng tăng ca từ 16h10 đến 18h10 (2h)
  const memberBang = report.members.find((m) => m.memberId === 'mem-2')!;
  memberBang.startTime = '16h10';
  memberBang.endTime = '18h10';
  memberBang.isAttending = true;
  memberBang.isLeave = false;
  memberBang.hours = calculateElapsedHours('16h10', '18h10'); // 2h

  // Lê Mạnh Chiến tăng ca từ 16h10 đến 19h40 (3.5h thô -> trừ 0.5h ăn tối còn 3h)
  const memberChien = report.members.find((m) => m.memberId === 'mem-3')!;
  memberChien.startTime = '16h10';
  memberChien.endTime = '19h40';
  memberChien.isAttending = true;
  memberChien.isLeave = false;
  memberChien.hours = calculateElapsedHours('16h10', '19h40'); // 3h
  assert.equal(memberChien.hours, 3, '3.5h chênh lệch phải tự động trừ 0.5h ăn tối còn 3h');

  // Nguyễn Văn Hoàng về muộn thực tế 20h10 (4h thô -> trừ 0.5h ăn tối còn 3.5h)
  const memberHoang = report.members.find((m) => m.memberId === 'mem-4')!;
  memberHoang.startTime = '16h10';
  memberHoang.endTime = '18h10';
  memberHoang.actualEndTime = '20h10';
  memberHoang.isAttending = true;
  memberHoang.actualHours = calculateElapsedHours('16h10', '20h10'); // 3.5h
  memberHoang.actualVarianceReason = 'Làm thêm hỗ trợ FAT';
  assert.equal(memberHoang.actualHours, 3.5, '4h thô phải trừ 0.5h ăn tối còn 3.5h');

  const entries: OvertimeEntry[] = report.members.map((m) => ({
    id: `ot-${date}-${m.memberId}`,
    date,
    memberId: m.memberId,
    hours: getEffectiveMemberHours(m),
    dayType: report.dayType,
    content: report.reason,
    notes: encodeOvertimeNotes(m),
    createdAt: date,
  }));

  const restored = buildDailyReportsFromEntries(entries, mockMembers)[date];

  const restoredBang = restored.members.find((m) => m.memberId === 'mem-2')!;
  assert.equal(restoredBang.startTime, '16h10');
  assert.equal(restoredBang.endTime, '18h10');
  assert.equal(restoredBang.hours, 2);

  const restoredChien = restored.members.find((m) => m.memberId === 'mem-3')!;
  assert.equal(restoredChien.startTime, '16h10');
  assert.equal(restoredChien.endTime, '19h40');
  assert.equal(restoredChien.hours, 3);

  const restoredHoang = restored.members.find((m) => m.memberId === 'mem-4')!;
  assert.equal(restoredHoang.actualEndTime, '20h10');
  assert.equal(restoredHoang.actualHours, 3.5);
  assert.equal(restoredHoang.actualVarianceReason, 'Làm thêm hỗ trợ FAT');
  assert.equal(getEffectiveMemberHours(restoredHoang), 3.5);
});

test('3. Nhập nội dung tăng ca -> tải lại trang -> nội dung không bị mất', () => {
  const date = '2026-12-05';
  const customReason = '1. Cài đặt biến tần máy SQ2118\n2. Test I/O trạm robot';
  const report = createEmptyDailyReport(date, mockMembers, customReason);

  const entries: OvertimeEntry[] = report.members.map((m) => ({
    id: `ot-${date}-${m.memberId}`,
    date,
    memberId: m.memberId,
    hours: getEffectiveMemberHours(m),
    dayType: report.dayType,
    content: customReason,
    notes: encodeOvertimeNotes(m),
    createdAt: date,
  }));

  const restored = buildDailyReportsFromEntries(entries, mockMembers)[date];
  assert.equal(restored.reason, customReason);
});

test('4. Nhập kế hoạch hoàn thành và ghi chú -> tải lại trang -> vẫn còn đầy đủ', () => {
  const date = '2026-12-06';
  const report = createEmptyDailyReport(date, mockMembers);

  const chien = report.members.find((m) => m.memberId === 'mem-3')!;
  chien.planCompletion = 'Hoàn thành đấu nối cụm tay gắp';
  chien.notes = 'Cần đặt thêm cảm biến quang';

  const entries: OvertimeEntry[] = report.members.map((m) => ({
    id: `ot-${date}-${m.memberId}`,
    date,
    memberId: m.memberId,
    hours: getEffectiveMemberHours(m),
    dayType: report.dayType,
    content: report.reason,
    notes: encodeOvertimeNotes(m),
    createdAt: date,
  }));

  const restored = buildDailyReportsFromEntries(entries, mockMembers)[date];
  const restoredChien = restored.members.find((m) => m.memberId === 'mem-3')!;
  assert.equal(restoredChien.planCompletion, 'Hoàn thành đấu nối cụm tay gắp');
  assert.equal(restoredChien.notes, 'Cần đặt thêm cảm biến quang');
});

test('5. Sửa nhiều thông tin của cùng một nhân viên -> tất cả thông tin phải được cập nhật', () => {
  const date = '2026-12-07';
  const report = createEmptyDailyReport(date, mockMembers);

  const bang = report.members.find((m) => m.memberId === 'mem-2')!;
  bang.isAttending = true;
  bang.isLeave = false;
  bang.startTime = '16h10';
  bang.endTime = '18h40';
  bang.hours = calculateElapsedHours('16h10', '18h40'); // 2.5h
  bang.actualEndTime = '19h10';
  bang.actualHours = calculateElapsedHours('16h10', '19h10'); // 3h
  bang.actualVarianceReason = 'Fix lỗi servo trục Z';
  bang.planCompletion = 'Viết function block chuyển động';
  bang.notes = 'Đã backup code lên GitHub';

  const entries: OvertimeEntry[] = report.members.map((m) => ({
    id: `ot-${date}-${m.memberId}`,
    date,
    memberId: m.memberId,
    hours: getEffectiveMemberHours(m),
    dayType: report.dayType,
    content: report.reason,
    notes: encodeOvertimeNotes(m),
    createdAt: date,
  }));

  const restored = buildDailyReportsFromEntries(entries, mockMembers)[date];
  const r = restored.members.find((m) => m.memberId === 'mem-2')!;

  assert.equal(r.isAttending, true);
  assert.equal(r.isLeave, false);
  assert.equal(r.startTime, '16h10');
  assert.equal(r.endTime, '18h40');
  assert.equal(r.hours, 2.5);
  assert.equal(r.actualEndTime, '19h10');
  assert.equal(r.actualHours, 3);
  assert.equal(r.actualVarianceReason, 'Fix lỗi servo trục Z');
  assert.equal(r.planCompletion, 'Viết function block chuyển động');
  assert.equal(r.notes, 'Đã backup code lên GitHub');
});

test('6. Thay đổi thông tin của nhiều nhân viên -> không bị ghi đè dữ liệu lẫn nhau', () => {
  const date = '2026-12-08';
  const report = createEmptyDailyReport(date, mockMembers);

  // Nhân viên 1: Quản lý Thoại Fulltime
  const thoai = report.members.find((m) => m.memberId === 'mem-1')!;
  assert.equal(thoai.isFullTime, true);
  thoai.notes = 'Giám sát chung';

  // Nhân viên 2: Bằng đi làm tăng ca
  const bang = report.members.find((m) => m.memberId === 'mem-2')!;
  bang.isAttending = true;
  bang.isLeave = false;
  bang.startTime = '16h10';
  bang.endTime = '18h10';
  bang.hours = 2;
  bang.planCompletion = 'Xong mạch điều khiển';

  // Nhân viên 3: Chiến nghỉ
  const chien = report.members.find((m) => m.memberId === 'mem-3')!;
  chien.isLeave = true;
  chien.isAttending = false;
  chien.hours = 0;
  chien.notes = 'Nghỉ có phép';

  // Nhân viên 4: Hoàng không tham gia tăng ca (checkbox false, không nghỉ)
  const hoang = report.members.find((m) => m.memberId === 'mem-4')!;
  hoang.isAttending = false;
  hoang.isLeave = false;
  hoang.hours = 0;
  hoang.notes = 'Về đúng giờ hành chính';

  const entries: OvertimeEntry[] = report.members.map((m) => ({
    id: `ot-${date}-${m.memberId}`,
    date,
    memberId: m.memberId,
    hours: getEffectiveMemberHours(m),
    dayType: report.dayType,
    content: report.reason,
    notes: encodeOvertimeNotes(m),
    createdAt: date,
  }));

  const restored = buildDailyReportsFromEntries(entries, mockMembers)[date];

  const rThoai = restored.members.find((m) => m.memberId === 'mem-1')!;
  assert.equal(rThoai.isFullTime, true);
  assert.equal(rThoai.notes, 'Giám sát chung');

  const rBang = restored.members.find((m) => m.memberId === 'mem-2')!;
  assert.equal(rBang.isLeave, false);
  assert.equal(rBang.isAttending, true);
  assert.equal(rBang.hours, 2);
  assert.equal(rBang.planCompletion, 'Xong mạch điều khiển');

  const rChien = restored.members.find((m) => m.memberId === 'mem-3')!;
  assert.equal(rChien.isLeave, true);
  assert.equal(rChien.isAttending, false);
  assert.equal(rChien.hours, 0);
  assert.equal(rChien.notes, 'Nghỉ có phép');

  const rHoang = restored.members.find((m) => m.memberId === 'mem-4')!;
  assert.equal(rHoang.isLeave, false);
  assert.equal(rHoang.isAttending, false);
  assert.equal(rHoang.hours, 0);
  assert.equal(rHoang.notes, 'Về đúng giờ hành chính');
});

test('7. Xuất báo cáo -> dữ liệu khớp với dữ liệu đã lưu', () => {
  const date = '2026-12-09';
  const report = createEmptyDailyReport(date, mockMembers);

  const chien = report.members.find((m) => m.memberId === 'mem-3')!;
  chien.isLeave = true;

  const bang = report.members.find((m) => m.memberId === 'mem-2')!;
  bang.isAttending = true;
  bang.isLeave = false;
  bang.actualEndTime = '19h10';
  bang.actualHours = 3;

  const activeRows = report.members.filter((m) => m.isAttending || m.isLeave);
  assert.ok(activeRows.some((m) => m.memberId === 'mem-3' && m.isLeave));
  assert.ok(activeRows.some((m) => m.memberId === 'mem-2' && m.actualHours === 3));
});

test('8. Tính toán giờ tăng ca qua đêm (22:00 -> 02:00 sáng hôm sau): tự động cộng 24h thành 4.0h raw và 3.5h net', () => {
  const rawHours = calculateRawElapsedHours('22:00', '02:00');
  assert.equal(rawHours, 4.0, '22:00 đến 02:00 phải ra đúng 4 giờ dương thay vì âm');

  const netHours = calculateElapsedHours('22:00', '02:00');
  assert.equal(netHours, 3.5, '4.0h >= 3.5h nên tự động trừ 0.5h ăn tối còn 3.5h net');

  // Thêm ca 23:00 -> 01:00 (2h không bị trừ ăn tối)
  const shortOvernightRaw = calculateRawElapsedHours('23:00', '01:00');
  assert.equal(shortOvernightRaw, 2.0);
  const shortOvernightNet = calculateElapsedHours('23:00', '01:00');
  assert.equal(shortOvernightNet, 2.0);
});

test('9. Chuẩn hóa mapOvertimeToRow: hours luôn là số thực hợp lệ, làm tròn 2 chữ số, không gửi NaN/âm', () => {
  const rowValid = mapOvertimeToRow({
    id: 'ot-1',
    date: '2026-12-04',
    memberId: 'mem-2',
    hours: 3.333333,
    dayType: 'Ngày thường',
    content: 'Tăng ca',
    notes: '',
    createdAt: '2026-12-04',
  });
  assert.equal(rowValid.hours, 3.33);

  const rowNegative = mapOvertimeToRow({
    id: 'ot-2',
    date: '2026-12-04',
    memberId: 'mem-2',
    hours: -5,
    dayType: 'Ngày thường',
    content: 'Lỗi âm',
    notes: '',
    createdAt: '2026-12-04',
  });
  assert.equal(rowNegative.hours, 0);

  const rowNaN = mapOvertimeToRow({
    id: 'ot-3',
    date: '2026-12-04',
    memberId: 'mem-2',
    hours: Number.NaN,
    dayType: 'Ngày thường',
    content: 'NaN',
    notes: '',
    createdAt: '2026-12-04',
  });
  assert.equal(rowNaN.hours, 0);
});

test('10. Đồng bộ snapshot toàn ngày: khôi phục nguyên vẹn trạng thái Nghỉ ngay cả khi không gửi dòng hours <= 0 lên Supabase', () => {
  const date = '2026-12-10';
  const report = createEmptyDailyReport(date, mockMembers);

  // Nguyễn Văn Bằng tăng ca (hours = 2)
  const bang = report.members.find((m) => m.memberId === 'mem-2')!;
  bang.isAttending = true;
  bang.isLeave = false;
  bang.startTime = '16h10';
  bang.endTime = '18h10';
  bang.hours = 2;

  // Lê Mạnh Chiến nghỉ
  const chien = report.members.find((m) => m.memberId === 'mem-3')!;
  chien.isAttending = false;
  chien.isLeave = true;
  chien.notes = 'Nghỉ phép năm';

  // Chỉ gửi bản ghi có hours > 0 lên Supabase
  const attendingEntries: OvertimeEntry[] = [
    {
      id: `ot-${date}-mem-2`,
      date,
      memberId: 'mem-2',
      hours: 2,
      dayType: report.dayType,
      content: 'Tăng ca',
      // Mã hoá kèm toàn bộ thành viên trong ngày
      notes: encodeOvertimeNotes(bang, report.members),
      createdAt: date,
    },
  ];

  // Khôi phục từ Supabase
  const restored = buildDailyReportsFromEntries(attendingEntries, mockMembers)[date];
  assert.ok(restored);

  // Kiểm tra thành viên tăng ca
  const rBang = restored.members.find((m) => m.memberId === 'mem-2')!;
  assert.equal(rBang.isAttending, true);
  assert.equal(rBang.hours, 2);

  // Kiểm tra thành viên nghỉ (dù không có row riêng trên Supabase)
  const rChien = restored.members.find((m) => m.memberId === 'mem-3')!;
  assert.equal(rChien.isLeave, true, 'Trạng thái Nghỉ phải được khôi phục từ snapshot ngày');
  assert.equal(rChien.notes, 'Nghỉ phép năm');
});
