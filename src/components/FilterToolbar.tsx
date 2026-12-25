import { AlertCircle, RotateCcw, Search } from 'lucide-react';
import {
  MachineProject,
  TASK_STATUSES,
  TaskFilter,
  TaskFilterStatus,
  TeamMember,
} from '../types/workplan';
import { DEFAULT_TIME_RANGE } from '../utils/listPagination';
import { TimeRangeFilterControl } from './TablePaginationBar';

interface FilterToolbarProps {
  filter: TaskFilter;
  members: TeamMember[];
  machines: MachineProject[];
  totalCount: number;
  filteredCount: number;
  overdueCount?: number;
  completedLateCount?: number;
  isSupabaseConnected?: boolean;
  isLoadingOlderYears?: boolean;
  hasLoadedAllYears?: boolean;
  onLoadYearData?: (target: number | 'all') => void;
  onChangeFilter: (next: TaskFilter) => void;
  onResetFilter: () => void;
}

const STATUS_OPTIONS: Array<{ value: TaskFilterStatus; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  ...TASK_STATUSES.map((status) => ({ value: status, label: status })),
  { value: 'overdue', label: 'Quá hạn' },
];

export function FilterToolbar({
  filter,
  members,
  machines,
  totalCount,
  filteredCount,
  overdueCount = 0,
  completedLateCount = 0,
  isSupabaseConnected = false,
  isLoadingOlderYears = false,
  hasLoadedAllYears = false,
  onLoadYearData,
  onChangeFilter,
  onResetFilter,
}: FilterToolbarProps) {
  const currentYear = new Date().getFullYear();
  const isEarlyYear = new Date().getMonth() <= 2;
  const activeTimeRange = filter.timeRange ?? DEFAULT_TIME_RANGE;
  const hasActiveFilter =
    filter.status !== 'all' ||
    Boolean(filter.includeCompletedLate) ||
    filter.assigneeId !== 'all' ||
    filter.machineId !== 'all' ||
    activeTimeRange !== DEFAULT_TIME_RANGE ||
    filter.search.trim().length > 0;

  return (
    <section
      id="workplan-filter-toolbar"
      aria-label="Bộ lọc công việc"
      className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 space-y-3 scroll-mt-4"
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Lọc theo trạng thái"
            className="grid grid-cols-2 sm:inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-full sm:w-auto"
          >
            {STATUS_OPTIONS.map((option) => {
              const active = filter.status === option.value;
              const isOverdue = option.value === 'overdue';
              const buttonClass = isOverdue
                ? active
                  ? 'bg-rose-600 text-white shadow-xs font-semibold'
                  : overdueCount > 0
                  ? 'text-rose-700 hover:bg-rose-50 hover:text-rose-800 font-medium'
                  : 'text-slate-600 hover:text-slate-900 font-medium'
                : active
                ? 'bg-white text-slate-900 shadow-xs font-medium'
                : 'text-slate-600 hover:text-slate-900 font-medium';
              return (
                <button
                  key={option.value}
                  type="button"
                  data-testid={
                    isOverdue ? 'filter-status-overdue' : undefined
                  }
                  aria-pressed={active}
                  onClick={() =>
                    onChangeFilter({
                      ...filter,
                      status: option.value,
                      ...(option.value !== 'overdue'
                        ? { includeCompletedLate: false }
                        : {}),
                    })
                  }
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-center focus-visible:outline-2 focus-visible:outline-offset-1 ${
                    isOverdue
                      ? 'focus-visible:outline-rose-600'
                      : 'focus-visible:outline-blue-700'
                  } ${buttonClass}`}
                >
                  {isOverdue && (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{option.label}</span>
                  {isOverdue && (
                    <span
                      className={`inline-flex items-center justify-center px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums font-bold ${
                        active
                          ? 'bg-white/25 text-white'
                          : overdueCount > 0
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {overdueCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="filter-machine"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Máy / Dự án:
            </label>
            <select
              id="filter-machine"
              value={filter.machineId}
              onChange={(e) =>
                onChangeFilter({ ...filter, machineId: e.target.value })
              }
              className="h-9 max-w-[240px] px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            >
              <option value="all">Tất cả máy / dự án</option>
              {machines.map((machine) => (
                <option key={machine.id} value={machine.id}>
                  {machine.code} — {machine.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="filter-assignee"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Người đảm nhận:
            </label>
            <select
              id="filter-assignee"
              value={filter.assigneeId}
              onChange={(e) =>
                onChangeFilter({ ...filter, assigneeId: e.target.value })
              }
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            >
              <option value="all">Tất cả thành viên</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-60 sm:flex-initial">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm kiếm nội dung công việc"
              placeholder="Tìm nội dung, ghi chú, file..."
              value={filter.search}
              onChange={(e) =>
                onChangeFilter({ ...filter, search: e.target.value })
              }
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            Hiển thị {filteredCount}/{totalCount}
          </span>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={onResetFilter}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>
      </div>

      <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <TimeRangeFilterControl
            id="workplan-time-range"
            ariaLabel="Lọc kế hoạch công việc theo thời gian"
            value={activeTimeRange}
            onChange={(timeRange) => {
              onChangeFilter({ ...filter, timeRange });
              if (isSupabaseConnected && onLoadYearData && !hasLoadedAllYears) {
                if (timeRange === 'all') {
                  onLoadYearData('all');
                } else if (timeRange === 'last_3_months' && isEarlyYear) {
                  onLoadYearData(currentYear - 1);
                }
              }
            }}
          />

          {filter.status === 'overdue' && (
            <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50/70 text-xs font-medium text-amber-800 cursor-pointer select-none hover:bg-amber-50 transition-colors">
              <input
                type="checkbox"
                data-testid="filter-include-completed-late"
                checked={Boolean(filter.includeCompletedLate)}
                onChange={(e) =>
                  onChangeFilter({
                    ...filter,
                    includeCompletedLate: e.target.checked,
                  })
                }
                className="w-3.5 h-3.5 rounded border-amber-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
              />
              <span>
                Bao gồm việc đã hoàn thành trễ hạn
                {completedLateCount > 0 ? ` (${completedLateCount})` : ''}
              </span>
            </label>
          )}
        </div>

        {isSupabaseConnected && onLoadYearData && !hasLoadedAllYears && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>
              {isLoadingOlderYears
                ? 'Đang tải dữ liệu năm cũ...'
                : `Đang tải năm ${currentYear} (+ việc chưa hoàn thành)`}
            </span>
            <button
              type="button"
              disabled={isLoadingOlderYears}
              onClick={() => {
                onLoadYearData('all');
                onChangeFilter({ ...filter, timeRange: 'all' });
              }}
              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer disabled:opacity-50"
            >
              Tải thêm năm cũ
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
