import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  TrendingUp,
} from 'lucide-react';
import { KpiMetrics, PeriodRange } from '../../utils/dashboardPeriod';
import { formatHours } from '../../utils/overtime';

interface KpiCardsProps {
  kpi: KpiMetrics;
  period: PeriodRange;
}

function formatDeltaBadge(
  delta: number | null,
  suffix = '%',
  prevLabel = ''
): string {
  if (delta === null) return `Mới (kỳ trước 0)`;
  if (delta === 0) return `Không đổi${prevLabel ? ` vs ${prevLabel}` : ''}`;
  const sign = delta > 0 ? '+' : '';
  return `${sign}${delta}${suffix}${prevLabel ? ` vs ${prevLabel}` : ''}`;
}

export function KpiCards({ kpi, period }: KpiCardsProps) {
  return (
    <section
      aria-label="Chỉ số KPI tổng quan"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
    >
      {/* 1. Total Tasks */}
      <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600">
            Tổng công việc
          </span>
          <ClipboardList className="w-4 h-4 text-blue-600" />
        </div>
        <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
          {kpi.totalTasks}
        </div>
        <div className="text-[11px] text-slate-500">
          {formatDeltaBadge(
            kpi.totalTasksDeltaPct,
            '%',
            period.prevRange.label
          )}
        </div>
      </div>

      {/* 2. Completed Tasks */}
      <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3.5 space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-emerald-800">
            Đã hoàn thành
          </span>
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono tabular-nums text-emerald-950">
            {kpi.completedTasks}
          </span>
          <span className="text-xs font-mono font-semibold text-emerald-700">
            ({kpi.completionRatePct}%)
          </span>
        </div>
        <div className="text-[11px] text-emerald-700/90">
          {formatDeltaBadge(kpi.completedDeltaPct, '%')}
        </div>
      </div>

      {/* 3. Average Progress */}
      <div className="bg-blue-50/50 border border-blue-200 rounded-xl p-3.5 space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-blue-800">
            Tiến độ trung bình
          </span>
          <TrendingUp className="w-4 h-4 text-blue-600" />
        </div>
        <div className="text-2xl font-bold font-mono tabular-nums text-blue-950">
          {kpi.averageProgress}%
        </div>
        <div className="text-[11px] text-blue-700/90">
          {formatDeltaBadge(kpi.progressDeltaPct, ' điểm %')}
        </div>
      </div>

      {/* 4. Overtime */}
      <div className="bg-purple-50/50 border border-purple-200 rounded-xl p-3.5 space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-purple-800">
            Giờ tăng ca
          </span>
          <Clock className="w-4 h-4 text-purple-600" />
        </div>
        <div className="text-2xl font-bold font-mono tabular-nums text-purple-950">
          {formatHours(kpi.overtimeHours)}
        </div>
        <div className="text-[11px] text-purple-700/90">
          Quy đổi: {formatHours(kpi.overtimeWeightedHours)}
        </div>
      </div>

      {/* 5. Incidents & Overdue */}
      <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-3.5 space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-amber-900">
            Sự cố &amp; Quá hạn
          </span>
          <AlertTriangle className="w-4 h-4 text-amber-600" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono tabular-nums text-amber-950">
            {kpi.incidentsCount}
          </span>
          <span className="text-xs font-mono text-rose-700 font-semibold">
            · {kpi.overdueTasks} trễ hạn
          </span>
        </div>
        <div className="text-[11px] text-amber-800/90">
          Đã xử lý: {kpi.resolvedIncidentsCount} · Mở: {kpi.openIncidentsCount}
          {(kpi.criticalIncidentsCount ?? 0) > 0 && (
            <span className="text-[#DC2626] font-bold">
              {' '}
              · Nghiêm trọng: {kpi.criticalIncidentsCount}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
