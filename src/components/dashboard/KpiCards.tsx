import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Gauge,
  Layers,
  PauseCircle,
  PlayCircle,
  Wrench,
} from 'lucide-react';
import { KpiMetrics, PeriodRange } from '../../utils/dashboardPeriod';
import { formatHours } from '../../utils/overtime';

interface KpiCardsProps {
  kpi: KpiMetrics;
  period: PeriodRange;
}

export function KpiCards({ kpi, period }: KpiCardsProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
      {/* Card 1: Tổng hạng mục công việc */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs flex flex-col justify-between hover:border-blue-300 transition-colors">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Tổng công việc
          </p>
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4 text-blue-600" aria-hidden="true" />
          </div>
        </div>

        <div className="my-2.5">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
              {kpi.totalTasks}
            </span>
            <span className="text-xs text-slate-500 font-medium">hạng mục</span>
          </div>

          {/* So sánh kỳ trước */}
          <div className="flex items-center gap-1.5 mt-1.5">
            {kpi.prevTotalTasks > 0 ? (
              <span
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold font-mono ${
                  kpi.isPositiveDelta
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {kpi.isPositiveDelta ? (
                  <ArrowUpRight className="w-3 h-3 shrink-0" />
                ) : (
                  <ArrowDownRight className="w-3 h-3 shrink-0" />
                )}
                {kpi.isPositiveDelta ? '+' : ''}
                {kpi.deltaPercent}%
              </span>
            ) : (
              <span className="text-[11px] text-slate-400 font-medium">Kỳ ban đầu</span>
            )}
            <span className="text-[11px] text-slate-400 truncate" title={`So với ${period.prevRange.label}`}>
              so với {period.prevRange.label}
            </span>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span>Đang làm: <strong className="text-blue-700">{kpi.inProgressTasks}</strong></span>
          <span>Xong: <strong className="text-emerald-700">{kpi.completedTasks}</strong></span>
        </div>
      </div>

      {/* Card 2: Tỷ lệ hoàn thành đúng hạn (On-time Rate) */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs flex flex-col justify-between hover:border-emerald-300 transition-colors">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Hoàn thành đúng hạn
          </p>
          <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
        </div>

        <div className="my-2.5">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold font-mono tabular-nums text-emerald-700">
              {kpi.onTimeRate}%
            </span>
            <span className="text-xs text-emerald-800 font-medium">on-time</span>
          </div>

          <p className="text-[11px] text-slate-500 mt-1 font-mono">
            {kpi.onTimeCompletedTasks} / {kpi.totalTasks} việc đúng hạn
          </p>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
          <span className="text-slate-500">Đã xong tổng số:</span>
          <span className="font-semibold text-emerald-800 font-mono">
            {kpi.completedTasks} việc ({kpi.totalTasks > 0 ? Math.round((kpi.completedTasks / kpi.totalTasks) * 100) : 0}%)
          </span>
        </div>
      </div>

      {/* Card 3: Tiến độ trung bình */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs flex flex-col justify-between hover:border-blue-300 transition-colors">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Tiến độ trung bình
          </p>
          <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center shrink-0">
            <Gauge className="w-4 h-4 text-indigo-600" aria-hidden="true" />
          </div>
        </div>

        <div className="my-2.5 space-y-2">
          <div className="flex items-baseline justify-between">
            <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
              {kpi.averageProgress}%
            </span>
            <span
              className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                kpi.averageProgress >= 80
                  ? 'bg-emerald-50 text-emerald-700'
                  : kpi.averageProgress >= 50
                  ? 'bg-blue-50 text-blue-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              {kpi.averageProgress >= 80 ? 'Xuất sắc' : kpi.averageProgress >= 50 ? 'Khá' : 'Cần tăng tốc'}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                kpi.averageProgress >= 80
                  ? 'bg-emerald-500'
                  : kpi.averageProgress >= 50
                  ? 'bg-blue-600'
                  : 'bg-amber-500'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, kpi.averageProgress))}%` }}
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between font-mono">
          <span>Khối lượng kỳ:</span>
          <span className="font-semibold text-slate-700">{kpi.totalTasks} đầu việc</span>
        </div>
      </div>

      {/* Card 4: Đang thực hiện & Cảnh báo Trễ hạn */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs flex flex-col justify-between hover:border-amber-300 transition-colors">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Đang làm &amp; Cảnh báo
          </p>
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              kpi.overdueTasks > 0
                ? 'bg-rose-50 border border-rose-200'
                : 'bg-amber-50 border border-amber-100'
            }`}
          >
            {kpi.overdueTasks > 0 ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 animate-pulse" aria-hidden="true" />
            ) : (
              <PlayCircle className="w-4 h-4 text-amber-600" aria-hidden="true" />
            )}
          </div>
        </div>

        <div className="my-2.5">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold font-mono tabular-nums text-blue-700">
              {kpi.inProgressTasks}
            </span>
            <span className="text-xs text-slate-500 font-medium">đang triển khai</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            {kpi.overdueTasks > 0 ? (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                <AlertTriangle className="w-3 h-3 text-rose-600" />
                <span>{kpi.overdueTasks} trễ hạn</span>
              </span>
            ) : (
              <span className="text-[11px] text-emerald-700 font-medium">✓ Không có việc trễ</span>
            )}
            {kpi.pausedTasks > 0 && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                <PauseCircle className="w-3 h-3 text-amber-600" />
                <span>{kpi.pausedTasks} tạm dừng</span>
              </span>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span>Chưa bắt đầu:</span>
          <span className="font-semibold text-slate-700">{kpi.notStartedTasks}</span>
        </div>
      </div>

      {/* Card 5: Tăng ca & Sự cố thiết bị */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-xs flex flex-col justify-between hover:border-purple-300 transition-colors">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Tăng ca &amp; Sự cố
          </p>
          <div className="w-8 h-8 rounded-lg bg-purple-50 border border-purple-100 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 text-purple-600" aria-hidden="true" />
          </div>
        </div>

        <div className="my-2.5">
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-bold font-mono tabular-nums text-purple-700">
              {formatHours(kpi.totalOvertimeHours)}
            </span>
            <span className="text-xs text-slate-500 font-medium">giờ OT</span>
          </div>

          <p className="text-[11px] text-slate-500 mt-1 font-mono">
            {formatHours(kpi.weightedOvertimeHours)}h quy đổi ({kpi.overtimeCount} lượt)
          </p>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1 text-slate-500">
            <Wrench className="w-3.5 h-3.5 text-slate-400" />
            <span>Sự cố thiết bị:</span>
          </span>
          <span
            className={`font-semibold font-mono ${
              kpi.inProgressIncidents > 0 ? 'text-rose-600' : 'text-slate-700'
            }`}
          >
            {kpi.totalIncidents} ({kpi.resolvedIncidents} đã sửa)
          </span>
        </div>
      </div>
    </div>
  );
}
