import {
  KpiMetrics,
  MachinePerformanceItem,
  MemberPerformanceItem,
  PeriodRange,
  TimeSeriesPoint,
} from '../../utils/dashboardPeriod';
import { formatHours } from '../../utils/overtime';

interface DashboardChartsProps {
  period: PeriodRange;
  kpi: KpiMetrics;
  timeSeries: TimeSeriesPoint[];
  memberPerf: MemberPerformanceItem[];
  machinePerf: MachinePerformanceItem[];
}

export function DashboardCharts({
  period,
  kpi,
  timeSeries,
  memberPerf,
  machinePerf,
}: DashboardChartsProps) {
  const maxBar = Math.max(
    1,
    ...timeSeries.map((p) => Math.max(p.createdCount, p.completedCount))
  );

  // Donut calculations
  const totalStatus = Math.max(
    1,
    kpi.completedTasks + kpi.inProgressTasks + kpi.pausedTasks
  );
  const completedArc = (kpi.completedTasks / totalStatus) * 100;
  const inProgressArc = (kpi.inProgressTasks / totalStatus) * 100;
  const pausedArc = Math.max(0, 100 - completedArc - inProgressArc);

  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  const activeMembers = memberPerf.filter(
    (m) => m.totalTasks > 0 || m.overtimeHours > 0
  );
  const activeMachines = machinePerf
    .filter((m) => m.totalTasks > 0 || m.incidentsCount > 0)
    .slice(0, 6);

  return (
    <section
      aria-label="Biểu đồ phân tích trực quan"
      className="grid grid-cols-1 lg:grid-cols-12 gap-4"
    >
      {/* Chart 1: Timeline */}
      <div className="lg:col-span-5 border border-slate-200 rounded-xl p-4 bg-white space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
            Xu hướng công việc ({period.label})
          </h3>
          <div className="flex items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-500" />
              Phát sinh
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
              Hoàn thành
            </span>
          </div>
        </div>

        {timeSeries.length === 0 ? (
          <p className="text-xs text-slate-400 py-10 text-center">
            Không có dữ liệu biểu đồ
          </p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[260px] h-40 flex items-end gap-1.5 pt-4 pb-1 border-b border-slate-200">
              {timeSeries.map((pt) => {
                const hCreated = Math.round((pt.createdCount / maxBar) * 100);
                const hCompleted = Math.round(
                  (pt.completedCount / maxBar) * 100
                );
                return (
                  <div
                    key={pt.key}
                    className="flex-1 min-w-[16px] flex flex-col items-center gap-1 group"
                    title={`${pt.label}: ${pt.createdCount} mới, ${pt.completedCount} xong, ${pt.overtimeHours}h OT`}
                  >
                    <div className="w-full h-28 flex items-end justify-center gap-0.5">
                      <div
                        className="w-2.5 bg-blue-500 rounded-t transition-all"
                        style={{
                          height: `${Math.max(pt.createdCount > 0 ? 8 : 0, hCreated)}%`,
                        }}
                      />
                      <div
                        className="w-2.5 bg-emerald-500 rounded-t transition-all"
                        style={{
                          height: `${Math.max(pt.completedCount > 0 ? 8 : 0, hCompleted)}%`,
                        }}
                      />
                    </div>
                    <span className="text-[9px] font-mono text-slate-500 truncate max-w-full">
                      {pt.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Chart 2: Donut Status Distribution */}
      <div className="lg:col-span-3 border border-slate-200 rounded-xl p-4 bg-white space-y-3">
        <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
          Cơ cấu trạng thái
        </h3>

        <div className="flex items-center justify-center py-1">
          <svg
            viewBox="0 0 100 100"
            className="w-32 h-32 -rotate-90"
            role="img"
            aria-label="Biểu đồ tròn cơ cấu trạng thái công việc"
          >
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="transparent"
              stroke="#e2e8f0"
              strokeWidth="12"
            />
            {kpi.totalTasks > 0 && (
              <>
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="transparent"
                  stroke="#10b981"
                  strokeWidth="12"
                  strokeDasharray={`${(completedArc / 100) * circumference} ${circumference}`}
                  strokeDashoffset={0}
                />
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="transparent"
                  stroke="#3b82f6"
                  strokeWidth="12"
                  strokeDasharray={`${(inProgressArc / 100) * circumference} ${circumference}`}
                  strokeDashoffset={-((completedArc / 100) * circumference)}
                />
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="transparent"
                  stroke="#f59e0b"
                  strokeWidth="12"
                  strokeDasharray={`${(pausedArc / 100) * circumference} ${circumference}`}
                  strokeDashoffset={
                    -(((completedArc + inProgressArc) / 100) * circumference)
                  }
                />
              </>
            )}
          </svg>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              Hoàn thành
            </span>
            <span className="font-mono font-bold text-slate-900">
              {kpi.completedTasks}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
              Đang thực hiện
            </span>
            <span className="font-mono font-bold text-slate-900">
              {kpi.inProgressTasks}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-slate-700">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              Tạm dừng
            </span>
            <span className="font-mono font-bold text-slate-900">
              {kpi.pausedTasks}
            </span>
          </div>
        </div>
      </div>

      {/* Chart 3: Member & Machine Progress */}
      <div className="lg:col-span-4 border border-slate-200 rounded-xl p-4 bg-white space-y-3">
        <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
          Hiệu suất thành viên &amp; Máy
        </h3>

        <div className="space-y-2.5 max-h-44 overflow-y-auto pr-1">
          {activeMembers.length === 0 && activeMachines.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Chưa có hoạt động trong chu kỳ
            </p>
          ) : (
            <>
              {activeMembers.slice(0, 5).map((item) => (
                <div key={item.member.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-800 truncate max-w-[140px]">
                      {item.member.name}
                    </span>
                    <span className="font-mono text-slate-600">
                      {item.completedTasks}/{item.totalTasks} xong ·{' '}
                      {item.averageProgress}% · {formatHours(item.overtimeHours)}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: `${item.averageProgress}%` }}
                    />
                  </div>
                </div>
              ))}

              {activeMachines.length > 0 && (
                <div className="pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    Theo Máy / Dự án
                  </div>
                  {activeMachines.slice(0, 3).map((m) => (
                    <div
                      key={m.machine.id}
                      className="flex items-center justify-between text-[11px]"
                    >
                      <span className="text-slate-700 truncate max-w-[160px]">
                        {m.machine.code} — {m.machine.name}
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {m.averageProgress}% ({m.totalTasks} việc)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
