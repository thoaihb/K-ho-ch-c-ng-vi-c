import { Activity, CheckCircle2, ClipboardList, PauseCircle } from 'lucide-react';
import { SummaryStats } from '../types/workplan';

interface SummaryStripProps {
  stats: SummaryStats;
  isOverdueFilterActive?: boolean;
  onFilterOverdue?: () => void;
}

export function SummaryStrip({
  stats,
  isOverdueFilterActive = false,
  onFilterOverdue,
}: SummaryStripProps) {
  const inProgressPct =
    stats.total > 0 ? Math.round((stats.inProgress / stats.total) * 100) : 0;
  const completedPct =
    stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;
  const pausedPct =
    stats.total > 0 ? Math.round((stats.paused / stats.total) * 100) : 0;

  return (
    <section
      aria-label="Tổng quan tiến độ"
      className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
    >
      {/* Thẻ 1 – Tổng hạng mục & Tiến độ trung bình */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-3 sm:p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-2.5 sm:gap-3">
        <div className="flex items-start justify-between gap-1.5 sm:gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight">
              Tổng hạng mục
            </p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-50 leading-none">
              {stats.total}
            </p>
            <div className="mt-1.5 sm:hidden">
              {stats.overdue > 0 ? (
                onFilterOverdue ? (
                  <button
                    type="button"
                    onClick={onFilterOverdue}
                    aria-pressed={isOverdueFilterActive}
                    title="Bấm để lọc nhanh công việc quá hạn"
                    className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full font-mono tabular-nums whitespace-nowrap cursor-pointer transition-colors border ${
                      isOverdueFilterActive
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 hover:bg-rose-100 hover:border-rose-300'
                    }`}
                  >
                    {stats.overdue} quá hạn
                  </button>
                ) : (
                  <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono tabular-nums whitespace-nowrap">
                    {stats.overdue} quá hạn
                  </span>
                )
              ) : (
                <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                  Đúng hạn
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              {stats.overdue > 0 ? (
                onFilterOverdue ? (
                  <button
                    type="button"
                    data-testid="kpi-overdue-badge"
                    onClick={onFilterOverdue}
                    aria-pressed={isOverdueFilterActive}
                    title="Bấm để lọc nhanh công việc quá hạn"
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full font-mono tabular-nums whitespace-nowrap cursor-pointer transition-colors border focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-rose-600 ${
                      isOverdueFilterActive
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 hover:bg-rose-100 hover:border-rose-300'
                    }`}
                  >
                    {stats.overdue} quá hạn
                  </button>
                ) : (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono tabular-nums whitespace-nowrap">
                    {stats.overdue} quá hạn
                  </span>
                )
              ) : (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                  Đúng hạn
                </span>
              )}
            </div>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between text-[11px] sm:text-xs gap-1">
            <span className="text-slate-500 dark:text-slate-400 font-medium truncate">
              Tiến độ TB
            </span>
            <span
              data-testid="average-progress-value"
              className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 shrink-0"
            >
              {stats.averageProgress}%
            </span>
          </div>
          <div
            className="h-1.5 sm:h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${stats.averageProgress}%`,
                backgroundColor: 'var(--primary-color)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Thẻ 2 – Đang thực hiện */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-3 sm:p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight">
            Đang thực hiện
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-blue-600 dark:text-blue-400 leading-none">
            {stats.inProgress}
          </p>
          <p className="mt-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono tabular-nums">
              Tỷ trọng {inProgressPct}%
            </span>
          </p>
        </div>
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
          <Activity className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
        </div>
      </div>

      {/* Thẻ 3 – Tạm dừng */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-3 sm:p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight">
            Tạm dừng / Chờ
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400 leading-none">
            {stats.paused}
          </p>
          <p className="mt-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-mono tabular-nums">
              Tỷ trọng {pausedPct}%
            </span>
          </p>
        </div>
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
          <PauseCircle className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
        </div>
      </div>

      {/* Thẻ 4 – Hoàn thành */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-3 sm:p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight">
            Đã hoàn thành
          </p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 leading-none">
            {stats.completed}
          </p>
          <p className="mt-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
              Tỷ trọng {completedPct}%
            </span>
          </p>
        </div>
        <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}
