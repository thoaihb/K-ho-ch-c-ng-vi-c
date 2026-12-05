import { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Cpu,
  Layers,
  PieChart,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  KpiMetrics,
  MachinePerformance,
  MemberPerformance,
  PeriodRange,
  TimeSeriesPoint,
} from '../../utils/dashboardPeriod';
import { formatHours } from '../../utils/overtime';

interface DashboardChartsProps {
  period: PeriodRange;
  kpi: KpiMetrics;
  timeSeries: TimeSeriesPoint[];
  memberPerf: MemberPerformance[];
  machinePerf: MachinePerformance[];
}

export function DashboardCharts({
  period,
  kpi,
  timeSeries,
  memberPerf,
  machinePerf,
}: DashboardChartsProps) {
  const [breakdownMode, setBreakdownMode] = useState<'member' | 'machine'>('member');
  const [hoveredPoint, setHoveredPoint] = useState<TimeSeriesPoint | null>(null);

  // ------------------------------------------------------------------
  // Chart 1: Time-series Bar & Trend calculations
  // ------------------------------------------------------------------
  const maxBarValue = Math.max(
    5,
    ...timeSeries.map((p) => Math.max(p.plannedCount, p.completedCount))
  );

  const chartWidth = 600;
  const chartHeight = 220;
  const padding = { top: 20, right: 30, bottom: 35, left: 35 };
  const innerWidth = chartWidth - padding.left - padding.right;
  const innerHeight = chartHeight - padding.top - padding.bottom;

  const barGroupWidth = timeSeries.length > 0 ? innerWidth / timeSeries.length : 40;
  const barWidth = Math.max(6, Math.min(18, (barGroupWidth - 10) / 2));

  // ------------------------------------------------------------------
  // Chart 2: Donut Chart Slices (SVG circle stroke-dasharray)
  // ------------------------------------------------------------------
  const statusSlices = [
    { label: 'Hoàn thành', count: kpi.completedTasks, color: '#10B981' },
    { label: 'Đang thực hiện', count: kpi.inProgressTasks, color: '#2563EB' },
    { label: 'Trễ hạn', count: kpi.overdueTasks, color: '#EF4444' },
    { label: 'Tạm dừng', count: kpi.pausedTasks, color: '#F59E0B' },
    { label: 'Chưa bắt đầu', count: kpi.notStartedTasks, color: '#94A3B8' },
  ].filter((s) => s.count > 0);

  const donutTotal = kpi.totalTasks > 0 ? kpi.totalTasks : 1;
  const radius = 55;
  const circumference = 2 * Math.PI * radius;
  let accumulatedPercent = 0;

  return (
    <div className="space-y-4">
      {/* Row 1: Biểu đồ thời gian (Chart 1) + Biểu đồ Donut trạng thái (Chart 2) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Biểu đồ 1: Tiến độ & Khối lượng theo thời gian */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-blue-600" />
                <span>
                  {period.type === 'week'
                    ? 'Tiến độ & Công việc hoàn thành theo ngày trong tuần'
                    : period.type === 'month'
                    ? 'Xu hướng công việc theo các tuần trong tháng'
                    : period.type === 'year'
                    ? 'So sánh Kế hoạch & Hoàn thành theo 12 tháng'
                    : 'Xu hướng công việc theo các mốc thời gian'}
                </span>
              </h3>
              <p className="text-xs text-slate-500">
                Đối chiếu số lượng công việc đã giao, hoàn thành và tiến độ trung bình
              </p>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-600">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-400 inline-block" />
                <span>Kế hoạch</span>
              </span>
              <span className="flex items-center gap-1.5 font-medium text-slate-600">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                <span>Hoàn thành</span>
              </span>
              <span className="flex items-center gap-1.5 font-medium text-slate-600">
                <span className="w-3 h-0.5 bg-blue-700 inline-block" />
                <span>Tiến độ TB</span>
              </span>
            </div>
          </div>

          {/* SVG Chart Area */}
          <div className="relative w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-auto max-h-[250px]"
              role="img"
              aria-label="Biểu đồ tiến độ theo thời gian"
            >
              {/* Grid Lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
                const y = padding.top + innerHeight * (1 - pct);
                const val = Math.round(maxBarValue * pct);
                return (
                  <g key={idx}>
                    <line
                      x1={padding.left}
                      y1={y}
                      x2={chartWidth - padding.right}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={pct === 0 ? '' : '3 3'}
                      strokeWidth={1}
                    />
                    <text
                      x={padding.left - 6}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="9"
                      fill="#94A3B8"
                      className="font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Bars and Labels */}
              {timeSeries.map((point, idx) => {
                const groupX = padding.left + idx * barGroupWidth;
                const centerX = groupX + barGroupWidth / 2;

                const plannedH = (point.plannedCount / maxBarValue) * innerHeight;
                const completedH = (point.completedCount / maxBarValue) * innerHeight;

                const plannedY = padding.top + innerHeight - plannedH;
                const completedY = padding.top + innerHeight - completedH;

                const isHovered = hoveredPoint?.key === point.key;

                return (
                  <g
                    key={point.key}
                    onMouseEnter={() => setHoveredPoint(point)}
                    onMouseLeave={() => setHoveredPoint(null)}
                    className="cursor-pointer transition-opacity"
                  >
                    {/* Hover highlight background */}
                    {isHovered && (
                      <rect
                        x={groupX + 2}
                        y={padding.top}
                        width={barGroupWidth - 4}
                        height={innerHeight}
                        fill="#EFF6FF"
                        rx="4"
                        opacity={0.6}
                      />
                    )}

                    {/* Bar: Kế hoạch */}
                    <rect
                      x={centerX - barWidth - 1}
                      y={plannedY}
                      width={barWidth}
                      height={Math.max(2, plannedH)}
                      fill="#93C5FD"
                      rx="2"
                    />

                    {/* Bar: Hoàn thành */}
                    <rect
                      x={centerX + 1}
                      y={completedY}
                      width={barWidth}
                      height={Math.max(2, completedH)}
                      fill="#10B981"
                      rx="2"
                    />

                    {/* Values on top of bars if space permits */}
                    {point.plannedCount > 0 && (
                      <text
                        x={centerX - barWidth / 2 - 1}
                        y={plannedY - 3}
                        textAnchor="middle"
                        fontSize="8"
                        fill="#3B82F6"
                        fontWeight="bold"
                        className="font-mono"
                      >
                        {point.plannedCount}
                      </text>
                    )}
                    {point.completedCount > 0 && (
                      <text
                        x={centerX + barWidth / 2 + 1}
                        y={completedY - 3}
                        textAnchor="middle"
                        fontSize="8"
                        fill="#059669"
                        fontWeight="bold"
                        className="font-mono"
                      >
                        {point.completedCount}
                      </text>
                    )}

                    {/* X-axis label */}
                    <text
                      x={centerX}
                      y={chartHeight - padding.bottom + 14}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="600"
                      fill={isHovered ? '#1E40AF' : '#475569'}
                    >
                      {point.label}
                    </text>
                    {point.subLabel && (
                      <text
                        x={centerX}
                        y={chartHeight - padding.bottom + 25}
                        textAnchor="middle"
                        fontSize="8"
                        fill="#94A3B8"
                        className="font-mono"
                      >
                        {point.subLabel}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Trend Line for Average Progress (%) */}
              {timeSeries.length > 1 && (
                <path
                  d={timeSeries
                    .map((p, idx) => {
                      const centerX = padding.left + idx * barGroupWidth + barGroupWidth / 2;
                      const y = padding.top + innerHeight * (1 - (p.avgProgress || 0) / 100);
                      return `${idx === 0 ? 'M' : 'L'} ${centerX} ${y}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke="#1D4ED8"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Dots on progress line */}
              {timeSeries.map((p, idx) => {
                const centerX = padding.left + idx * barGroupWidth + barGroupWidth / 2;
                const y = padding.top + innerHeight * (1 - (p.avgProgress || 0) / 100);
                return (
                  <circle
                    key={`dot-${p.key}`}
                    cx={centerX}
                    cy={y}
                    r={hoveredPoint?.key === p.key ? 5 : 3.5}
                    fill="#FFFFFF"
                    stroke="#1D4ED8"
                    strokeWidth="2"
                  />
                );
              })}
            </svg>

            {/* Hover Tooltip Box */}
            {hoveredPoint && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-slate-900/90 text-white text-xs px-3 py-1.5 rounded-lg shadow-lg pointer-events-none flex items-center gap-3 backdrop-blur-xs">
                <span className="font-semibold text-slate-200">
                  {hoveredPoint.label} {hoveredPoint.subLabel ? `(${hoveredPoint.subLabel})` : ''}:
                </span>
                <span className="text-blue-300">Kế hoạch: {hoveredPoint.plannedCount}</span>
                <span className="text-emerald-300">Đã xong: {hoveredPoint.completedCount}</span>
                <span className="text-amber-300">Tiến độ: {hoveredPoint.avgProgress}%</span>
                {hoveredPoint.overtimeHours > 0 && (
                  <span className="text-purple-300">OT: {formatHours(hoveredPoint.overtimeHours)}h</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Biểu đồ 2: Biểu đồ tròn Donut (Status Breakdown) */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col justify-between">
          <div className="mb-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <PieChart className="w-4 h-4 text-emerald-600" />
              <span>Tỷ trọng trạng thái công việc</span>
            </h3>
            <p className="text-xs text-slate-500">Phân bổ tỷ lệ % theo từng trạng thái</p>
          </div>

          {/* SVG Donut */}
          <div className="relative flex items-center justify-center my-1">
            <svg width="170" height="170" viewBox="0 0 170 170" className="transform -rotate-90">
              {/* Background circle */}
              <circle
                cx="85"
                cy="85"
                r={radius}
                fill="transparent"
                stroke="#F1F5F9"
                strokeWidth="20"
              />

              {/* Slices */}
              {statusSlices.map((slice) => {
                const percent = slice.count / donutTotal;
                const strokeDasharray = `${percent * circumference} ${circumference}`;
                const strokeDashoffset = -accumulatedPercent * circumference;
                accumulatedPercent += percent;

                return (
                  <circle
                    key={slice.label}
                    cx="85"
                    cy="85"
                    r={radius}
                    fill="transparent"
                    stroke={slice.color}
                    strokeWidth="20"
                    strokeDasharray={strokeDasharray}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="butt"
                    className="transition-all duration-300 hover:opacity-90"
                  />
                );
              })}
            </svg>

            {/* Center Label */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {kpi.totalTasks}
              </span>
              <span className="text-[10px] uppercase font-semibold text-slate-400">
                Công việc
              </span>
            </div>
          </div>

          {/* Donut Legend */}
          <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
            {statusSlices.length === 0 ? (
              <p className="text-center text-slate-400 py-2">Không có công việc trong kỳ</p>
            ) : (
              statusSlices.map((s) => {
                const pct = Math.round((s.count / donutTotal) * 100);
                return (
                  <div key={s.label} className="flex items-center justify-between text-slate-700">
                    <span className="flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      <span className="truncate max-w-[120px]">{s.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 font-semibold text-[11px]">
                      {s.count} <span className="text-slate-400 font-normal">({pct}%)</span>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Biểu đồ cột ngang (Chart 3 - Phân bổ theo Thành viên hoặc Máy / Dự án) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-indigo-600" />
              <span>
                {breakdownMode === 'member'
                  ? 'Khối lượng & Tỷ lệ hoàn thành theo Thành viên đảm nhận'
                  : 'Tiến độ & Tình trạng theo Máy / Dự án'}
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Đánh giá tải công việc thực tế và tỷ lệ hoàn thành của từng đối tượng
            </p>
          </div>

          {/* Toggle Switch */}
          <div className="flex items-center p-1 bg-slate-100 rounded-lg w-fit self-start sm:self-center">
            <button
              type="button"
              onClick={() => setBreakdownMode('member')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                breakdownMode === 'member'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Theo Thành viên ({memberPerf.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setBreakdownMode('machine')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                breakdownMode === 'machine'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Theo Máy / Dự án ({machinePerf.length})</span>
            </button>
          </div>
        </div>

        {/* Breakdown List */}
        {breakdownMode === 'member' ? (
          <div className="space-y-3">
            {memberPerf.length === 0 ? (
              <p className="text-center text-slate-400 py-4 text-xs">Không có thành viên nào</p>
            ) : (
              memberPerf.map((mp) => (
                <div
                  key={mp.memberId}
                  className="p-3 bg-slate-50 hover:bg-slate-100/70 rounded-lg border border-slate-200/80 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  {/* Left: Info */}
                  <div className="flex items-center gap-3 min-w-[220px]">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-white text-xs shrink-0 shadow-xs"
                      style={{ backgroundColor: mp.avatarColor || '#3B82F6' }}
                    >
                      {mp.memberName.slice(0, 1)}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <span>{mp.memberName}</span>
                        {mp.completionRate === 100 && mp.totalTasks > 0 && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 inline" />
                        )}
                      </h4>
                      <p className="text-[11px] text-slate-500">{mp.role}</p>
                    </div>
                  </div>

                  {/* Middle: Horizontal Progress Bar */}
                  <div className="flex-1 max-w-xl space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono">
                      <span>
                        Xong: <strong className="text-emerald-700">{mp.completedTasks}</strong> | Đang làm:{' '}
                        <strong className="text-blue-700">{mp.inProgressTasks}</strong> | Dừng:{' '}
                        <strong className="text-amber-700">{mp.pausedTasks}</strong>
                      </span>
                      <span>
                        Tiến độ TB: <strong>{mp.avgProgress}%</strong>
                      </span>
                    </div>

                    <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden flex">
                      <div
                        className="bg-emerald-500 h-full transition-all"
                        style={{
                          width: `${mp.totalTasks > 0 ? (mp.completedTasks / mp.totalTasks) * 100 : 0}%`,
                        }}
                        title={`Hoàn thành: ${mp.completedTasks}`}
                      />
                      <div
                        className="bg-blue-500 h-full transition-all"
                        style={{
                          width: `${mp.totalTasks > 0 ? (mp.inProgressTasks / mp.totalTasks) * 100 : 0}%`,
                        }}
                        title={`Đang làm: ${mp.inProgressTasks}`}
                      />
                      <div
                        className="bg-amber-400 h-full transition-all"
                        style={{
                          width: `${mp.totalTasks > 0 ? (mp.pausedTasks / mp.totalTasks) * 100 : 0}%`,
                        }}
                        title={`Tạm dừng: ${mp.pausedTasks}`}
                      />
                    </div>
                  </div>

                  {/* Right: Summary badges */}
                  <div className="flex items-center gap-2.5 shrink-0 text-xs">
                    <div className="text-right">
                      <span className="block font-bold font-mono text-slate-900">
                        {mp.totalTasks} việc
                      </span>
                      <span className="text-[11px] text-emerald-700 font-semibold font-mono">
                        {mp.completionRate}% đạt
                      </span>
                    </div>

                    {mp.overtimeHours > 0 && (
                      <span className="px-2 py-1 bg-purple-50 text-purple-700 border border-purple-200 rounded-md font-mono text-[11px] font-semibold">
                        +{formatHours(mp.overtimeHours)}h OT
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {machinePerf.length === 0 ? (
              <p className="text-center text-slate-400 py-4 text-xs">Không có máy/dự án nào</p>
            ) : (
              machinePerf.map((mac) => (
                <div
                  key={mac.machineId}
                  className="p-3 bg-slate-50 hover:bg-slate-100/70 rounded-lg border border-slate-200/80 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  {/* Left: Machine Info */}
                  <div className="min-w-[240px]">
                    <div className="flex items-center gap-1.5">
                      {mac.machineCode && (
                        <span className="px-1.5 py-0.5 bg-blue-100 text-blue-800 font-mono text-[10px] font-bold rounded">
                          {mac.machineCode}
                        </span>
                      )}
                      <h4 className="text-xs font-bold text-slate-900 truncate max-w-[200px]" title={mac.machineName}>
                        {mac.machineName}
                      </h4>
                    </div>
                    <span className="text-[11px] text-slate-500 font-medium">
                      Trạng thái máy: {mac.status}
                    </span>
                  </div>

                  {/* Middle: Progress Bar */}
                  <div className="flex-1 max-w-xl space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-600 font-mono">
                      <span>
                        Xong: <strong className="text-emerald-700">{mac.completedTasks}</strong> | Đang làm:{' '}
                        <strong className="text-blue-700">{mac.inProgressTasks}</strong> | Dừng:{' '}
                        <strong className="text-amber-700">{mac.pausedTasks}</strong>
                      </span>
                      <span>
                        Tiến độ dự án: <strong>{mac.avgProgress}%</strong>
                      </span>
                    </div>

                    <div className="h-2.5 w-full bg-slate-200 rounded-full overflow-hidden flex">
                      <div
                        className="bg-emerald-500 h-full transition-all"
                        style={{
                          width: `${mac.totalTasks > 0 ? (mac.completedTasks / mac.totalTasks) * 100 : 0}%`,
                        }}
                      />
                      <div
                        className="bg-blue-500 h-full transition-all"
                        style={{
                          width: `${mac.totalTasks > 0 ? (mac.inProgressTasks / mac.totalTasks) * 100 : 0}%`,
                        }}
                      />
                      <div
                        className="bg-amber-400 h-full transition-all"
                        style={{
                          width: `${mac.totalTasks > 0 ? (mac.pausedTasks / mac.totalTasks) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Right: Metrics */}
                  <div className="flex items-center gap-2.5 shrink-0 text-xs">
                    <div className="text-right">
                      <span className="block font-bold font-mono text-slate-900">
                        {mac.totalTasks} việc
                      </span>
                      <span className="text-[11px] text-emerald-700 font-semibold font-mono">
                        {mac.completionRate}% xong
                      </span>
                    </div>

                    {mac.incidentCount > 0 && (
                      <span className="px-2 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-md font-mono text-[11px] font-semibold">
                        {mac.incidentCount} sự cố
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
