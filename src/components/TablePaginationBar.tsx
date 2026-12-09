import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { TimeRangePreset } from '../types/workplan';
import {
  MOBILE_LOAD_MORE_STEP,
  PAGE_SIZE_OPTIONS,
  PageSizeOption,
  TIME_RANGE_OPTIONS,
  getCompactPageNumbers,
} from '../utils/listPagination';

interface TimeRangeFilterControlProps {
  value: TimeRangePreset;
  onChange: (next: TimeRangePreset) => void;
  ariaLabel?: string;
  id?: string;
}

export function TimeRangeFilterControl({
  value,
  onChange,
  ariaLabel = 'Lọc nhanh theo thời gian',
  id,
}: TimeRangeFilterControlProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 whitespace-nowrap">
        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        <span>Thời gian:</span>
      </span>
      <div
        id={id}
        role="group"
        aria-label={ariaLabel}
        className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
      >
        {TIME_RANGE_OPTIONS.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white text-blue-700 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface DesktopPaginationBarProps {
  page: number;
  pageSize: PageSizeOption;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: PageSizeOption) => void;
}

export function DesktopPaginationBar({
  page,
  pageSize,
  totalItems,
  totalPages,
  startIndex,
  endIndex,
  itemLabel = 'bản ghi',
  onPageChange,
  onPageSizeChange,
}: DesktopPaginationBarProps) {
  if (totalItems === 0) return null;

  const pageNumbers = getCompactPageNumbers(page, totalPages);

  return (
    <div
      data-testid="desktop-pagination-bar"
      className="hidden md:flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50/80 border-t border-slate-200/80 text-xs text-slate-600"
    >
      <div className="flex items-center gap-3">
        <span className="font-mono tabular-nums text-slate-600">
          Hiển thị{' '}
          <strong className="text-slate-900">
            {startIndex}–{endIndex}
          </strong>{' '}
          / <strong className="text-slate-900">{totalItems}</strong> {itemLabel}
        </span>

        <div className="inline-flex items-center gap-1.5">
          <label htmlFor="pagination-page-size" className="text-slate-500">
            Mỗi trang:
          </label>
          <select
            id="pagination-page-size"
            aria-label="Số dòng hiển thị mỗi trang"
            value={pageSize}
            onChange={(e) =>
              onPageSizeChange(Number(e.target.value) as PageSizeOption)
            }
            className="h-8 px-2 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>
                {size} dòng
              </option>
            ))}
          </select>
        </div>
      </div>

      <nav
        aria-label="Phân trang danh sách"
        className="inline-flex items-center gap-1"
      >
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Trang trước"
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer font-medium"
        >
          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Trước</span>
        </button>

        {pageNumbers.map((token, idx) =>
          token === 'ellipsis' ? (
            <span
              key={`ellipsis-${idx}`}
              className="px-2 text-slate-400 select-none"
            >
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              aria-current={token === page ? 'page' : undefined}
              onClick={() => onPageChange(token)}
              className={`min-w-[32px] h-8 px-2 rounded-md font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                token === page
                  ? 'bg-blue-600 text-white border border-blue-600 shadow-2xs'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
              }`}
            >
              {token}
            </button>
          )
        )}

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Trang sau"
          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer font-medium"
        >
          <span>Sau</span>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}

interface MobileLoadMoreFooterProps {
  visibleCount: number;
  totalItems: number;
  remainingCount: number;
  step?: number;
  itemLabel?: string;
  onLoadMore: () => void;
}

export function MobileLoadMoreFooter({
  visibleCount,
  totalItems,
  remainingCount,
  step = MOBILE_LOAD_MORE_STEP,
  itemLabel = 'bản ghi',
  onLoadMore,
}: MobileLoadMoreFooterProps) {
  if (totalItems === 0) return null;

  return (
    <div
      data-testid="mobile-load-more-footer"
      className="md:hidden pt-2 flex flex-col items-center gap-2"
    >
      <p className="text-xs font-mono tabular-nums text-slate-500">
        Đang hiển thị {visibleCount} / {totalItems} {itemLabel}
      </p>
      {remainingCount > 0 && (
        <button
          type="button"
          onClick={onLoadMore}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 active:bg-slate-100 text-slate-800 text-xs font-semibold shadow-2xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <ChevronDown className="w-4 h-4 text-blue-600" aria-hidden="true" />
          <span>
            Xem thêm ({Math.min(step, remainingCount)} / còn {remainingCount})
          </span>
        </button>
      )}
    </div>
  );
}
