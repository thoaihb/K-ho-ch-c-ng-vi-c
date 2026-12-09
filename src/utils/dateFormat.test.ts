import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayTime,
  formatDisplayTimeRangeText,
  formatDisplayWeekdayDate,
  getActiveUiDateTimePreferences,
  setActiveUiDateTimePreferences,
} from './dateFormat';

test('formatDisplayDate handles ISO YYYY-MM-DD, DD/MM/YYYY, ISO timestamps, Date, and invalid values', () => {
  setActiveUiDateTimePreferences({ dateFormat: 'DD/MM/YYYY', timeFormat: '24h' });

  assert.equal(formatDisplayDate('2026-12-08'), '08/12/2026');
  assert.equal(formatDisplayDate('08/12/2026'), '08/12/2026');
  assert.equal(formatDisplayDate('2026-12-08T16:35:00'), '08/12/2026');
  assert.equal(formatDisplayDate(new Date(2026, 11, 8, 16, 35, 0)), '08/12/2026');

  // Switch active preference to YYYY-MM-DD: DD/MM/YYYY inputs must convert automatically
  setActiveUiDateTimePreferences({ dateFormat: 'YYYY-MM-DD', timeFormat: '24h' });
  assert.equal(getActiveUiDateTimePreferences().dateFormat, 'YYYY-MM-DD');
  assert.equal(formatDisplayDate('08/12/2026'), '2026-12-08');
  assert.equal(formatDisplayDate('8/2/2026'), '2026-02-08');
  assert.equal(formatDisplayDate('2026-12-08'), '2026-12-08');
  assert.equal(formatDisplayDate('08/12/2026 16:35:00'), '2026-12-08');

  // Empty and invalid values must safely return '-'
  assert.equal(formatDisplayDate(''), '-');
  assert.equal(formatDisplayDate(null), '-');
  assert.equal(formatDisplayDate(undefined), '-');
  assert.equal(formatDisplayDate('not-a-date'), '-');
  assert.equal(formatDisplayDate('2026-02-31'), '-');
  assert.equal(formatDisplayDate('32/13/2026'), '-');
});

test('formatDisplayDateTime formats both date and 24h/12h time accurately', () => {
  // 24h + DD/MM/YYYY
  setActiveUiDateTimePreferences({ dateFormat: 'DD/MM/YYYY', timeFormat: '24h' });
  assert.equal(formatDisplayDateTime('2026-12-08T16:35:00'), '08/12/2026 16:35');
  assert.equal(formatDisplayDateTime('08/12/2026 16:35:45'), '08/12/2026 16:35');
  assert.equal(
    formatDisplayDateTime('08/12/2026 16:35:45', { includeSeconds: true }),
    '08/12/2026 16:35:45'
  );
  // Date-only input should not append fake 00:00
  assert.equal(formatDisplayDateTime('2026-12-08'), '08/12/2026');

  // 12h + YYYY-MM-DD
  setActiveUiDateTimePreferences({ dateFormat: 'YYYY-MM-DD', timeFormat: '12h' });
  assert.equal(formatDisplayDateTime('2026-12-08T16:35:00'), '2026-12-08 04:35 CH');
  assert.equal(formatDisplayDateTime('08/12/2026 16:35:00'), '2026-12-08 04:35 CH');
  assert.equal(formatDisplayDateTime('08/12/2026 08:05'), '2026-12-08 08:05 SA');
  assert.equal(formatDisplayDateTime('2026-12-08 00:15'), '2026-12-08 12:15 SA');
  assert.equal(formatDisplayDateTime('2026-12-08 12:00'), '2026-12-08 12:00 CH');

  // UTC Z timestamp parses validly and obeys dateFormat + timeFormat
  const utcFormatted = formatDisplayDateTime('2026-12-08T16:35:00Z');
  assert.match(utcFormatted, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} (SA|CH)$/);

  // Invalid / empty
  assert.equal(formatDisplayDateTime(''), '-');
  assert.equal(formatDisplayDateTime(null), '-');
  assert.equal(formatDisplayDateTime('invalid'), '-');
});

test('formatDisplayTime and formatDisplayTimeRangeText format clock ranges while preserving durations', () => {
  setActiveUiDateTimePreferences({ dateFormat: 'DD/MM/YYYY', timeFormat: '12h' });
  assert.equal(formatDisplayTime('16:35'), '04:35 CH');
  assert.equal(formatDisplayTime('08:30'), '08:30 SA');
  assert.equal(formatDisplayTimeRangeText('08:30 - 16:35'), '08:30 SA - 04:35 CH');
  assert.equal(formatDisplayTimeRangeText('2.5 giờ'), '2.5 giờ');
  assert.equal(formatDisplayTimeRangeText('45 phút'), '45 phút');
  assert.equal(formatDisplayTimeRangeText(''), '-');

  setActiveUiDateTimePreferences({ dateFormat: 'YYYY-MM-DD', timeFormat: '24h' });
  assert.equal(formatDisplayTimeRangeText('08:30 SA - 04:35 CH'), '08:30 - 16:35');
  assert.equal(formatDisplayWeekdayDate('2026-12-09'), 'Thứ Tư, 2026-12-09');
  assert.equal(
    formatDisplayWeekdayDate('2026-12-09', { dateFormat: 'DD/MM/YYYY' }),
    'Thứ Tư, 09/12/2026'
  );

  // Restore defaults
  setActiveUiDateTimePreferences({ dateFormat: 'DD/MM/YYYY', timeFormat: '24h' });
});
