import { Activity, CheckCircle2, ClipboardList, PauseCircle } from 'lucide-react';
import { SummaryStats } from '../types/workplan';

interface SummaryStripProps {
  stats: SummaryStats;
}

export function SummaryStrip({ stats }: SummaryStripProps) {
  const inProgressPct =
    stats.total > 0 ? Math.round((stats.inProgress / stats.total) * 100) : 0;
  const completedPct =
    stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;
  const pausedPct =
    stats.total > 0 ? Math.round((stats.paused / stats.total) * 100) : 0;

  return (
    <section
      aria-label="Tổng quan tiến độ"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
    >
      {/* Thẻ 1 – Tổng hạng mục & Tiến độ trung bình */}
      <div className="bg-gradient-to-br from-slate-50 to-indigo-50/70 border border-indigo-200/70 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-600">Tổng hạng mục</p>
            <p className="mt-1 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900">
              {stats.total}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {stats.overdue > 0 ? (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 border border-red-200 text-red-700 font-mono tabular-nums whitespace-nowrap">
                {stats.overdue} quá hạn
              </span>
            ) : (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100/70 border border-emerald-200 text-emerald-700 whitespace-nowrap">
                Đúng hạn
              </span>
            )}
            <div className="w-10 h-10 rounded-xl bg-indigo-100/80 border border-indigo-200/60 text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
              <ClipboardList className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="space-y-1.5 pt-1 border-t border-indigo-100/80">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-600 font-medium">Tiến độ trung bình</span>
            <span
              data-testid="average-progress-value"
              className="font-mono tabular-nums font-bold text-slate-900"
            >
              {stats.averageProgress}%
            </span>
          </div>
          <div
            className="h-2 w-full bg-slate-200/70 rounded-full overflow-hidden"
            aria-hidden="true"
          >
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 rounded-full transition-all duration-300"
              style={{ width: `${stats.averageProgress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Thẻ 2 – Đang thực hiện */}
      <div className="bg-gradient-to-br from-blue-50/90 to-sky-50/80 border border-blue-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold text-blue-700">Đang thực hiện</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-blue-700">
            {stats.inProgress}
          </p>
          <p className="mt-1.5 text-xs text-blue-600/90 font-medium">
            Tỷ trọng: <span className="font-mono font-bold">{inProgressPct}%</span>
          </p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-blue-100/80 border border-blue-200/70 text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
          <Activity className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>

      {/* Thẻ 3 – Tạm dừng */}
      <div className="bg-gradient-to-br from-amber-50/90 to-orange-50/70 border border-amber-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold text-amber-700">Tạm dừng / Chờ</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-700">
            {stats.paused}
          </p>
          <p className="mt-1.5 text-xs text-amber-600/90 font-medium">
            Tỷ trọng: <span className="font-mono font-bold">{pausedPct}%</span>
          </p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-amber-100/80 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0 shadow-xs">
          <PauseCircle className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>

      {/* Thẻ 4 – Hoàn thành */}
      <div className="bg-gradient-to-br from-emerald-50/90 to-teal-50/70 border border-emerald-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold text-emerald-700">Đã hoàn thành</p>
          <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700">
            {stats.completed}
          </p>
          <p className="mt-1.5 text-xs text-emerald-600/90 font-medium">
            Tỷ trọng: <span className="font-mono font-bold">{completedPct}%</span>
          </p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-emerald-100/80 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
          <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}
