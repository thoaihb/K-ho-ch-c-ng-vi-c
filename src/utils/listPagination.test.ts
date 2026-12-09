import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCompactPageNumbers,
  getTimeRangeStartIso,
  isAnyIsoDateInTimeRange,
  isIsoDateInTimeRange,
  paginateItems,
  sliceMobileVisibleItems,
} from './listPagination';

test('isIsoDateInTimeRange filters accurately across this_month, last_3_months, this_year, and all', () => {
  const ref = '2026-12-09';

  assert.equal(getTimeRangeStartIso('this_month', ref), '2026-12-01');
  assert.equal(getTimeRangeStartIso('last_3_months', ref), '2026-09-09');
  assert.equal(getTimeRangeStartIso('this_year', ref), '2026-01-01');
  assert.equal(getTimeRangeStartIso('all', ref), null);

  // this_month
  assert.equal(isIsoDateInTimeRange('2026-12-01', 'this_month', ref), true);
  assert.equal(isIsoDateInTimeRange('2026-12-25', 'this_month', ref), true);
  assert.equal(isIsoDateInTimeRange('2026-11-30', 'this_month', ref), false);

  // last_3_months
  assert.equal(isIsoDateInTimeRange('2026-09-09', 'last_3_months', ref), true);
  assert.equal(isIsoDateInTimeRange('2026-11-15', 'last_3_months', ref), true);
  assert.equal(isIsoDateInTimeRange('2026-09-08', 'last_3_months', ref), false);
  assert.equal(isIsoDateInTimeRange('2025-12-09', 'last_3_months', ref), false);

  // this_year
  assert.equal(isIsoDateInTimeRange('2026-01-02', 'this_year', ref), true);
  assert.equal(isIsoDateInTimeRange('2025-12-31', 'this_year', ref), false);

  // all
  assert.equal(isIsoDateInTimeRange('2023-05-01', 'all', ref), true);
  assert.equal(isIsoDateInTimeRange('', 'all', ref), true);
});

test('isIsoDateInTimeRange handles year boundary in last_3_months', () => {
  const ref = '2026-02-15';
  assert.equal(getTimeRangeStartIso('last_3_months', ref), '2025-11-15');
  assert.equal(isIsoDateInTimeRange('2025-12-20', 'last_3_months', ref), true);
  assert.equal(isIsoDateInTimeRange('2025-10-30', 'last_3_months', ref), false);
});

test('isAnyIsoDateInTimeRange matches if either targetDate or createdAt is in range', () => {
  const ref = '2026-12-09';
  assert.equal(
    isAnyIsoDateInTimeRange(['2027-01-10', '2026-12-05'], 'this_month', ref),
    true
  );
  assert.equal(
    isAnyIsoDateInTimeRange(['2025-11-01', '2025-10-01'], 'this_year', ref),
    false
  );
});

test('paginateItems slices pages, computes indices, and clamps out-of-range pages', () => {
  const rows = Array.from({ length: 53 }, (_, i) => `row-${i + 1}`);

  const p1 = paginateItems(rows, 1, 20);
  assert.equal(p1.items.length, 20);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.startIndex, 1);
  assert.equal(p1.endIndex, 20);
  assert.equal(p1.offset, 0);

  const p3 = paginateItems(rows, 3, 20);
  assert.equal(p3.items.length, 13);
  assert.equal(p3.startIndex, 41);
  assert.equal(p3.endIndex, 53);
  assert.equal(p3.offset, 40);

  // Out of bounds clamps to last page
  const clamped = paginateItems(rows, 99, 20);
  assert.equal(clamped.page, 3);
  assert.equal(clamped.items[0], 'row-41');

  // Empty array
  const empty = paginateItems([], 1, 20);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);
});

test('sliceMobileVisibleItems supports incremental load-more counts', () => {
  const rows = Array.from({ length: 45 }, (_, i) => i + 1);
  const first = sliceMobileVisibleItems(rows, 20);
  assert.equal(first.visibleCount, 20);
  assert.equal(first.remainingCount, 25);
  assert.equal(first.hasMore, true);

  const second = sliceMobileVisibleItems(rows, 40);
  assert.equal(second.visibleCount, 40);
  assert.equal(second.remainingCount, 5);
  assert.equal(second.hasMore, true);

  const third = sliceMobileVisibleItems(rows, 60);
  assert.equal(third.visibleCount, 45);
  assert.equal(third.remainingCount, 0);
  assert.equal(third.hasMore, false);
});

test('getCompactPageNumbers includes ellipsis for large page counts', () => {
  assert.deepEqual(getCompactPageNumbers(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getCompactPageNumbers(5, 10), [
    1,
    'ellipsis',
    4,
    5,
    6,
    'ellipsis',
    10,
  ]);
});
