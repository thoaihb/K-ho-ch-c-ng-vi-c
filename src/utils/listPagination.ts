import { TimeRangePreset } from '../types/workplan';
import { getTodayIsoDate } from './workplan';

export const DEFAULT_TIME_RANGE: TimeRangePreset = 'this_year';

export const TIME_RANGE_OPTIONS: ReadonlyArray<{
  value: TimeRangePreset;
  label: string;
}> = [
  { value: 'this_month', label: 'Tháng này' },
  { value: 'last_3_months', label: '3 tháng gần nhất' },
  { value: 'this_year', label: 'Năm hiện tại' },
  { value: 'all', label: 'Tất cả' },
] as const;

export const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;
export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];
export const DEFAULT_PAGE_SIZE: PageSizeOption = 20;
export const MOBILE_LOAD_MORE_STEP = 20;

const ISO_DATE_PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})/;

function extractIsoDate(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const match = value.trim().match(ISO_DATE_PREFIX_RE);
  if (!match) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function getTimeRangeStartIso(
  preset: TimeRangePreset,
  referenceTodayIso: string = getTodayIsoDate()
): string | null {
  if (preset === 'all') return null;
  const refIso = extractIsoDate(referenceTodayIso) ?? getTodayIsoDate();
  const [refYearStr, refMonthStr, refDayStr] = refIso.split('-');
  const refYear = Number(refYearStr);
  const refMonth = Number(refMonthStr);
  const refDay = Number(refDayStr);

  if (preset === 'this_year') {
    return `${refYearStr}-01-01`;
  }
  if (preset === 'this_month') {
    return `${refYearStr}-${refMonthStr}-01`;
  }
  // last_3_months: 3 calendar months prior to reference date
  const cutoff = new Date(refYear, refMonth - 1 - 3, refDay);
  const y = cutoff.getFullYear();
  const m = String(cutoff.getMonth() + 1).padStart(2, '0');
  const d = String(cutoff.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isIsoDateInTimeRange(
  dateValue: string | undefined | null,
  preset: TimeRangePreset = DEFAULT_TIME_RANGE,
  referenceTodayIso: string = getTodayIsoDate()
): boolean {
  if (preset === 'all') return true;
  const itemIso = extractIsoDate(dateValue);
  if (!itemIso) return false;

  const refIso = extractIsoDate(referenceTodayIso) ?? getTodayIsoDate();
  const [itemYear, itemMonth] = itemIso.split('-');
  const [refYear, refMonth] = refIso.split('-');

  if (preset === 'this_month') {
    return itemYear === refYear && itemMonth === refMonth;
  }
  if (preset === 'this_year') {
    return itemYear === refYear;
  }

  // last_3_months
  const startIso = getTimeRangeStartIso('last_3_months', refIso);
  return startIso ? itemIso >= startIso : true;
}

export function isAnyIsoDateInTimeRange(
  dateValues: ReadonlyArray<string | undefined | null>,
  preset: TimeRangePreset = DEFAULT_TIME_RANGE,
  referenceTodayIso: string = getTodayIsoDate()
): boolean {
  if (preset === 'all') return true;
  const validDates = dateValues
    .map((v) => extractIsoDate(v))
    .filter((v): v is string => v !== null);
  if (validDates.length === 0) return false;
  return validDates.some((d) => isIsoDateInTimeRange(d, preset, referenceTodayIso));
}

export interface PaginationResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number; // 1-based inclusive (0 when empty)
  endIndex: number; // 1-based inclusive (0 when empty)
  offset: number; // 0-based start offset for row STT numbering
}

export function paginateItems<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number
): PaginationResult<T> {
  const safeSize =
    Number.isFinite(pageSize) && pageSize > 0
      ? Math.floor(pageSize)
      : DEFAULT_PAGE_SIZE;
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.max(
    1,
    Math.min(totalPages, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1)
  );

  const offset = (safePage - 1) * safeSize;
  const sliced = items.slice(offset, offset + safeSize);
  const startIndex = totalItems === 0 ? 0 : offset + 1;
  const endIndex = totalItems === 0 ? 0 : offset + sliced.length;

  return {
    items: sliced,
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
    offset,
  };
}

export function sliceMobileVisibleItems<T>(
  items: readonly T[],
  visibleCount: number
): {
  items: T[];
  visibleCount: number;
  remainingCount: number;
  hasMore: boolean;
} {
  const safeLimit = Math.max(
    MOBILE_LOAD_MORE_STEP,
    Number.isFinite(visibleCount) ? Math.floor(visibleCount) : MOBILE_LOAD_MORE_STEP
  );
  const sliced = items.slice(0, safeLimit);
  const remainingCount = Math.max(0, items.length - sliced.length);
  return {
    items: sliced,
    visibleCount: sliced.length,
    remainingCount,
    hasMore: remainingCount > 0,
  };
}

export function getCompactPageNumbers(
  currentPage: number,
  totalPages: number
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}
