import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateElapsedHours,
  computeDayReportMeta,
  formatElapsedHours,
  formatWeeknum,
  getPaydayCountdown,
  getTetCountdown,
  normalizeTimeString,
} from './lunarDate';
import { getEffectiveMemberHours, isBuiVanThoai } from '../types/overtimeReport';

test('computeDayReportMeta computes exact values matching spreadsheet image for 2026-12-03', () => {
  const meta = computeDayReportMeta('2026-12-03');
  assert.equal(meta.solarDateVi, '03/12/2026');
  assert.equal(meta.weekdayVi, 'Thứ Năm');
  assert.equal(meta.weeknum, 'W49');
  assert.equal(meta.paydayCountdown, '12d');
  assert.equal(meta.tetTitle, 'Tết Đinh Mùi');
  assert.equal(meta.tetCountdown, '65d');
});

test('calculateElapsedHours parses Vietnamese time notation correctly and applies dinner deduction', () => {
  // Case < 3.5h: no deduction
  assert.equal(calculateElapsedHours('16h10', '18h10'), 2);
  assert.equal(calculateElapsedHours('16:10', '18:10'), 2);
  assert.equal(calculateElapsedHours('17h00', '18h30'), 1.5);
  assert.equal(calculateElapsedHours('16:10', '19:10'), 3);

  // Case >= 3.5h: deducts 0.5h for dinner break
  // 16:10 to 19:40 = raw 3.5h -> 3h net
  assert.equal(calculateElapsedHours('16:10', '19:40'), 3);
  assert.equal(calculateElapsedHours('16h10', '19h40'), 3);

  // 16:10 to 20:10 = raw 4.0h -> 3.5h net
  assert.equal(calculateElapsedHours('16:10', '20:10'), 3.5);
  assert.equal(calculateElapsedHours('16h10', '20h10'), 3.5);

  // 16:10 to 21:10 = raw 5.0h -> 4.5h net
  assert.equal(calculateElapsedHours('16:10', '21:10'), 4.5);

  assert.equal(formatElapsedHours(2), '2h');
  assert.equal(formatElapsedHours(3), '3h');
  assert.equal(formatElapsedHours(3.5), '3.5h');
});

test('normalizeTimeString standardizes diverse time inputs', () => {
  assert.equal(normalizeTimeString('16:10'), '16h10');
  assert.equal(normalizeTimeString('16h10'), '16h10');
  assert.equal(normalizeTimeString('1610'), '16h10');
  assert.equal(normalizeTimeString('8h'), '8h00');
});

test('isBuiVanThoai matches variations of Bui Van Thoai with diacritics and case tolerance', () => {
  assert.equal(isBuiVanThoai('Bùi Văn Thoại'), true);
  assert.equal(isBuiVanThoai('Bui Van Thoai'), true);
  assert.equal(isBuiVanThoai('bùi văn thoại'), true);
  assert.equal(isBuiVanThoai('Thoại'), true);
  assert.equal(isBuiVanThoai('Nguyễn Văn Bằng'), false);
  assert.equal(isBuiVanThoai('Lê Mạnh Chiến'), false);
});

test('getEffectiveMemberHours prioritizes actual overtime hours over registered hours', () => {
  // Case: actualEndTime not set -> uses registered hours
  const itemWithoutActual = {
    memberId: 'm-1',
    memberName: 'Nguyễn Văn Bằng',
    isAttending: true,
    isLeave: false,
    isFullTime: false,
    startTime: '16h10',
    endTime: '18h10',
    hours: 2,
    planCompletion: '',
    notes: '',
  };
  assert.equal(getEffectiveMemberHours(itemWithoutActual), 2);

  // Case: actualEndTime set to 17h40 -> actualHours 1.5 takes priority
  const itemWithEarlyActual = {
    ...itemWithoutActual,
    actualEndTime: '17h40',
    actualHours: 1.5,
  };
  assert.equal(getEffectiveMemberHours(itemWithEarlyActual), 1.5);

  // Case: actualEndTime set to 19h10 -> actualHours 3 takes priority
  const itemWithLateActual = {
    ...itemWithoutActual,
    actualEndTime: '19h10',
    actualHours: 3,
  };
  assert.equal(getEffectiveMemberHours(itemWithLateActual), 3);

  // Case: Full time or on leave -> 0
  assert.equal(getEffectiveMemberHours({ ...itemWithoutActual, isFullTime: true }), 0);
  assert.equal(getEffectiveMemberHours({ ...itemWithoutActual, isLeave: true }), 0);
});
