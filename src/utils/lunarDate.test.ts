import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateElapsedHours,
  calculateLunchOverlapMinutes,
  computeDayReportMeta,
  parseTimeToMinutes,
} from './lunarDate';
import { calculateWeightedHours } from './overtime';
import {
  createEmptyDailyReport,
  resolveOvertimeRowDisplay,
} from '../types/overtimeReport';
import { buildDailyReportsFromEntries } from '../services/supabaseSync';
import { DEFAULT_TEAM_MEMBERS } from './workplan';

test('Sunday / Weekend (2x) formula calculates exact continuous cumulative OT hours with 12:00-12:40 lunch break', () => {
  // Exact 40-minute lunch overlap [12:00, 12:40]
  assert.equal(parseTimeToMinutes('07h30'), 450);
  assert.equal(parseTimeToMinutes('16h10'), 970);
  assert.equal(calculateLunchOverlapMinutes(450, 970), 40);

  // Requested benchmarks starting from 07:30 on Chủ Nhật (Cuối tuần 2x)
  const opts = { dayType: 'Cuối tuần' as const, isSunday: true };
  assert.equal(calculateElapsedHours('07h30', '16h10', opts), 8);
  assert.equal(calculateElapsedHours('07h30', '17h10', opts), 9);
  assert.equal(calculateElapsedHours('07h30', '18h10', opts), 10);
  assert.equal(calculateElapsedHours('07h30', '19h10', opts), 11);
  assert.equal(calculateElapsedHours('07h30', '20h10', opts), 12);
  assert.equal(calculateElapsedHours('07h30', '18h40', opts), 10.5);

  // Verify 200% (x2) weighted hours
  assert.equal(calculateWeightedHours(8, 'Cuối tuần'), 16);
  assert.equal(calculateWeightedHours(9, 'Cuối tuần'), 18);
  assert.equal(calculateWeightedHours(10, 'Cuối tuần'), 20);
  assert.equal(calculateWeightedHours(10.5, 'Cuối tuần'), 21);
  assert.equal(calculateWeightedHours(12, 'Cuối tuần'), 24);
});

test('Sunday lunch overlap handles partial/non-overlapping intervals and dateIso Sunday detection', () => {
  // 2026-12-06 is Sunday
  const meta = computeDayReportMeta('2026-12-06');
  assert.equal(meta.isSunday, true);
  assert.equal(meta.suggestedDayType, 'Cuối tuần');

  // Auto-detect Sunday via dateIso
  assert.equal(calculateElapsedHours('07h30', '16h10', { dateIso: '2026-12-06' }), 8);

  // Morning shift ending right at 12:00 (0 overlap) -> 4.5h
  assert.equal(calculateElapsedHours('07h30', '12h00', { dayType: 'Cuối tuần' }), 4.5);
  // Shift ending mid-lunch 12:20 (20 min overlap) -> 290 - 20 = 270 min = 4.5h
  assert.equal(calculateElapsedHours('07h30', '12h20', { dayType: 'Cuối tuần' }), 4.5);
  // Shift ending at end of lunch 12:40 (40 min overlap) -> 310 - 40 = 270 min = 4.5h
  assert.equal(calculateElapsedHours('07h30', '12h40', { dayType: 'Cuối tuần' }), 4.5);
  // Afternoon-only shift starting after lunch 12:40 -> 17:10 (0 overlap) -> 4.5h
  assert.equal(calculateElapsedHours('12h40', '17h10', { dayType: 'Cuối tuần' }), 4.5);
  // 13:00 -> 17:00 = 4h
  assert.equal(calculateElapsedHours('13h00', '17h00', { dayType: 'Cuối tuần' }), 4);
});

test('Weekday overtime formula keeps 0.5h dinner-break deduction for >= 3.5h shifts intact', () => {
  const weekdayOpts = { dayType: 'Ngày thường' as const, dateIso: '2026-12-03' }; // Thursday
  assert.equal(calculateElapsedHours('16h10', '18h10', weekdayOpts), 2);
  assert.equal(calculateElapsedHours('16h10', '20h10', weekdayOpts), 3.5);
  assert.equal(calculateElapsedHours('08h00', '17h00', weekdayOpts), 8.5);
});

test('createEmptyDailyReport and buildDailyReportsFromEntries apply Sunday 07h30 defaults and exact hours on reload', () => {
  const sundayReport = createEmptyDailyReport('2026-12-06', DEFAULT_TEAM_MEMBERS);
  assert.equal(sundayReport.dayType, 'Cuối tuần');
  const firstNonManager = sundayReport.members.find((m) => !m.isFullTime);
  assert.ok(firstNonManager);
  assert.equal(firstNonManager.startTime, '07h30');
  assert.equal(firstNonManager.endTime, '');

  const hydrated = buildDailyReportsFromEntries(
    [
      {
        id: 'ot-2026-12-06-mem-1',
        date: '2026-12-06',
        memberId: 'mem-1',
        hours: 10,
        dayType: 'Cuối tuần',
        content: 'Lắp máy Chủ Nhật',
        notes: JSON.stringify({
          v: 2,
          isAttending: true,
          isLeave: false,
          isFullTime: false,
          startTime: '07h30',
          endTime: '18h10',
          hours: 10,
          actualEndTime: '18h40',
          notes: '',
        }),
        createdAt: '2026-12-06',
      },
    ],
    DEFAULT_TEAM_MEMBERS
  );

  const restored = hydrated['2026-12-06'].members.find((m) => m.memberId === 'mem-1');
  assert.ok(restored);
  assert.equal(restored.hours, 10);
  assert.equal(restored.actualHours, 10.5);
});

test('resolveOvertimeRowDisplay enforces Full time exclusively for Bùi Văn Thoại in Hành chính and blank endTime + dash for others', () => {
  // 1. Bùi Văn Thoại in Hành chính -> Full time merged, start 16h10
  const thoaiRegular = resolveOvertimeRowDisplay(
    {
      memberId: 'm1',
      memberName: 'Bùi Văn Thoại',
      memberRole: 'Trưởng nhóm',
      isAttending: false,
      isLeave: false,
      isFullTime: true,
      startTime: '',
      endTime: '',
      hours: 0,
      notes: '',
    },
    '16h10'
  );
  assert.equal(thoaiRegular.isFullTimeDisplay, true);
  assert.equal(thoaiRegular.startTimeDisplay, '16h10');
  assert.equal(thoaiRegular.endTimeDisplay, 'Full time');

  // 2. Bùi Văn Thoại in Tăng ca with explicit hours -> shows actual hours, not Full time
  const thoaiOvertime = resolveOvertimeRowDisplay(
    {
      memberId: 'm1',
      memberName: 'Bùi Văn Thoại',
      memberRole: 'Trưởng nhóm',
      isAttending: true,
      isLeave: false,
      isFullTime: false,
      startTime: '16h10',
      endTime: '18h10',
      hours: 2,
      notes: '',
    },
    '16h10'
  );
  assert.equal(thoaiOvertime.isFullTimeDisplay, false);
  assert.equal(thoaiOvertime.endTimeDisplay, '18h10');
  assert.equal(thoaiOvertime.totalHoursDisplay, '2h');

  // 3. Other member in Hành chính -> NEVER Full time, empty endTime, dash total
  const otherRegular = resolveOvertimeRowDisplay(
    {
      memberId: 'm2',
      memberName: 'Nguyễn Văn A',
      memberRole: 'Kỹ sư',
      isAttending: false,
      isLeave: false,
      isFullTime: true, // even if stale flag is true
      startTime: '16h10',
      endTime: '18h10', // stale planned time while in Hành chính
      hours: 0,
      notes: '',
    },
    '16h10'
  );
  assert.equal(otherRegular.isFullTimeDisplay, false);
  assert.equal(otherRegular.startTimeDisplay, '16h10');
  assert.equal(otherRegular.endTimeDisplay, '');
  assert.equal(otherRegular.totalHoursDisplay, '—');

  // 4. Other member in Tăng ca with empty endTime & actualEndTime -> empty endTime, dash total
  const otherEmptyOt = resolveOvertimeRowDisplay(
    {
      memberId: 'm3',
      memberName: 'Trần Văn B',
      memberRole: 'Kỹ sư',
      isAttending: true,
      isLeave: false,
      isFullTime: false,
      startTime: '16h10',
      endTime: '',
      hours: 0,
      actualEndTime: '',
      notes: '',
    },
    '16h10'
  );
  assert.equal(otherEmptyOt.isFullTimeDisplay, false);
  assert.equal(otherEmptyOt.startTimeDisplay, '16h10');
  assert.equal(otherEmptyOt.endTimeDisplay, '');
  assert.equal(otherEmptyOt.totalHoursDisplay, '—');

  // 5. Other member with actualEndTime -> uses actualEndTime & effective hours
  const otherActual = resolveOvertimeRowDisplay(
    {
      memberId: 'm3',
      memberName: 'Trần Văn B',
      memberRole: 'Kỹ sư',
      isAttending: true,
      isLeave: false,
      isFullTime: false,
      startTime: '16h10',
      endTime: '18h10',
      hours: 2,
      actualEndTime: '19h10',
      actualHours: 3,
      notes: '',
    },
    '16h10'
  );
  assert.equal(otherActual.isFullTimeDisplay, false);
  assert.equal(otherActual.endTimeDisplay, '19h10');
  assert.equal(otherActual.totalHoursDisplay, '3h');
});
