import { useMemo, useState } from 'react';
import { BarChart3, Clock, Users } from 'lucide-react';
import { OvertimeEntry, TeamMember } from '../types/workplan';
import { DailyOvertimeReport } from '../types/overtimeReport';
import {
  calculateWeightedHours,
  computeOvertimeStats,
  formatHours,
  formatMonthVi,
  getMonthKey,
  roundHours,
} from '../utils/overtime';
import { formatDisplayDate } from '../utils/dateFormat';

interface OvertimeStatsDashboardProps {
  members: TeamMember[];
  reports: Record<string, DailyOvertimeReport>;
  entries: OvertimeEntry[];
  currentDate: string;
  onSelectDate: (dateIso: string) => void;
  onSwitchToDailyView: () => void;
}

export function OvertimeStatsDashboard({
  members,
  reports,
  entries,
  onSelectDate,
  onSwitchToDailyView,
}: OvertimeStatsDashboardProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>('');

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      const m = getMonthKey(e.date);
      if (m) set.add(m);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (!selectedMonth) return entries;
    return entries.filter((e) => getMonthKey(e.date) === selectedMonth);
  }, [entries, selectedMonth]);

  const stats = useMemo(
    () => computeOvertimeStats(filteredEntries),
    [filteredEntries]
  );

  const memberBreakdown = useMemo(() => {
    return members
      .map((m) => {
        const list = filteredEntries.filter((e) => e.memberId === m.id);
        const hours = roundHours(list.reduce((acc, e) => acc + e.hours, 0));
        const weighted = roundHours(
          list.reduce(
            (acc, e) => acc + calculateWeightedHours(e.hours, e.dayType),
            0
          )
        );
        return {
          member: m,
          count: list.length,
          hours,
          weighted,
        };
      })
      .sort((a, b) => b.weighted - a.weighted);
  }, [members, filteredEntries]);

  const maxWeighted = Math.max(
    1,
    ...memberBreakdown.map((item) => item.weighted)
  );

  const reportDates = useMemo(() => {
    const dates = new Set<string>();
    for (const e of filteredEntries) dates.add(e.date);
    for (const d of Object.keys(reports)) {
      if (!selectedMonth || d.startsWith(selectedMonth)) dates.add(d);
    }
    return Array.from(dates).sort((a, b) => b.localeCompare(a)).slice(0, 12);
  }, [filteredEntries, reports, selectedMonth]);

  return (
    <div className="space-y-5">
      {/* Filter Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-blue-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Thống kê &amp; Tổng hợp giờ tăng ca
            </h3>
            <p className="text-xs text-slate-500">
              Phân bổ giờ thực tế và giờ quy đổi hệ số theo từng thành viên
            </p>
          </div>
        </div>

        <select
          aria-label="Chọn tháng thống kê"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
        >
          <option value="">Tất cả các tháng</option>
          {availableMonths.map((m) => (
            <option key={m} value={m}>
              {formatMonthVi(m)}
            </option>
          ))}
        </select>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <p className="text-xs text-slate-500 font-medium">Tổng số lượt OT</p>
          <p className="mt-1 text-2xl font-bold font-mono text-slate-900">
            {stats.count}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <p className="text-xs text-blue-700 font-medium">Tổng giờ thực tế</p>
          <p className="mt-1 text-2xl font-bold font-mono text-slate-900">
            {formatHours(stats.totalHours)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <p className="text-xs text-emerald-700 font-medium">
            Tổng giờ quy đổi
          </p>
          <p className="mt-1 text-2xl font-bold font-mono text-slate-900">
            {formatHours(stats.totalWeightedHours)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <p className="text-xs text-amber-700 font-medium">
            Cuối tuần &amp; Lễ
          </p>
          <p className="mt-1 text-2xl font-bold font-mono text-slate-900">
            {formatHours(stats.weekendHours + stats.holidayHours)}
          </p>
        </div>
      </div>

      {/* Member Breakdown & Recent Days */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
            <Users className="w-4 h-4 text-blue-600" />
            <h4 className="text-sm font-bold text-slate-900">
              Xếp hạng giờ tăng ca theo thành viên
            </h4>
          </div>

          <div className="space-y-3">
            {memberBreakdown.map((item) => {
              const pct = Math.round((item.weighted / maxWeighted) * 100);
              return (
                <div key={item.member.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {item.member.name}
                      <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                        ({item.count} lượt)
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatHours(item.hours)}{' '}
                      <span className="text-blue-700">
                        ({formatHours(item.weighted)} quy đổi)
                      </span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-200">
            <Clock className="w-4 h-4 text-emerald-600" />
            <h4 className="text-sm font-bold text-slate-900">
              Các ngày có báo cáo tăng ca gần đây
            </h4>
          </div>

          {reportDates.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Chưa có dữ liệu tăng ca trong khoảng thời gian này.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {reportDates.map((d) => {
                const dayEntries = filteredEntries.filter((e) => e.date === d);
                const totalH = roundHours(
                  dayEntries.reduce((acc, e) => acc + e.hours, 0)
                );
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      onSelectDate(d);
                      onSwitchToDailyView();
                    }}
                    className="w-full py-2.5 px-2 flex items-center justify-between text-xs hover:bg-slate-50 rounded-lg cursor-pointer text-left"
                  >
                    <div>
                      <div className="font-mono font-bold text-slate-900">
                        {formatDisplayDate(d)}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                        {reports[d]?.reason ||
                          dayEntries[0]?.content ||
                          'Báo cáo tăng ca ngày'}
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 shrink-0">
                      {dayEntries.length} người · {formatHours(totalH)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
