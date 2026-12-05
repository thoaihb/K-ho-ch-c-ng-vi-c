import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { OvertimeEntry, TeamMember } from '../types/workplan';
import {
  DailyOvertimeReport,
  getEffectiveMemberHours,
} from '../types/overtimeReport';
import { computeDayReportMeta } from '../utils/lunarDate';
import {
  calculateWeightedHours,
  formatHours,
  formatMonthVi,
  roundHours,
} from '../utils/overtime';

interface OvertimeCalendarMatrixProps {
  members: TeamMember[];
  reports: Record<string, DailyOvertimeReport>;
  entries: OvertimeEntry[];
  currentDate: string;
  onSelectDate: (dateIso: string) => void;
  onSwitchToDailyView: () => void;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function OvertimeCalendarMatrix({
  members,
  reports,
  entries,
  currentDate,
  onSelectDate,
  onSwitchToDailyView,
}: OvertimeCalendarMatrixProps) {
  const [monthKey, setMonthKey] = useState<string>(() =>
    currentDate && /^\d{4}-\d{2}/.test(currentDate)
      ? currentDate.slice(0, 7)
      : new Date().toISOString().slice(0, 7)
  );

  const daysInMonth = useMemo(() => {
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const totalDays = new Date(year, month, 0).getDate();
    return Array.from({ length: totalDays }, (_, i) => {
      const day = i + 1;
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const meta = computeDayReportMeta(iso);
      return { day, iso, meta };
    });
  }, [monthKey]);

  const hoursLookup = useMemo(() => {
    const map = new Map<string, { hours: number; weighted: number; isLeave: boolean }>();

    // Index direct entries first
    for (const entry of entries) {
      if (!entry.date.startsWith(monthKey)) continue;
      const key = `${entry.memberId}_${entry.date}`;
      const prev = map.get(key) || { hours: 0, weighted: 0, isLeave: false };
      const hours = roundHours(prev.hours + entry.hours);
      const weighted = roundHours(
        prev.weighted + calculateWeightedHours(entry.hours, entry.dayType)
      );
      map.set(key, { hours, weighted, isLeave: false });
    }

    // Overlay richer daily reports when available
    for (const [date, report] of Object.entries(reports)) {
      if (!date.startsWith(monthKey)) continue;
      for (const m of report.members) {
        const key = `${m.memberId}_${date}`;
        const h = getEffectiveMemberHours(m);
        if (m.isLeave) {
          map.set(key, { hours: 0, weighted: 0, isLeave: true });
        } else if (h > 0) {
          map.set(key, {
            hours: h,
            weighted: calculateWeightedHours(h, report.dayType),
            isLeave: false,
          });
        }
      }
    }

    return map;
  }, [entries, reports, monthKey]);

  const handleOpenDay = (iso: string) => {
    onSelectDate(iso);
    onSwitchToDailyView();
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-blue-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Ma trận chấm công tăng ca {formatMonthVi(monthKey)}
            </h3>
            <p className="text-xs text-slate-500">
              Nhấp vào ô ngày bất kỳ để mở biểu mẫu chấm công chi tiết ngày đó
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            aria-label="Tháng trước"
          >
            <ChevronLeft className="w-4 h-4 text-slate-600" />
          </button>
          <input
            type="month"
            value={monthKey}
            onChange={(e) => e.target.value && setMonthKey(e.target.value)}
            className="h-9 px-3 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg text-slate-900"
          />
          <button
            type="button"
            onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            aria-label="Tháng sau"
          >
            <ChevronRight className="w-4 h-4 text-slate-600" />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <th className="py-2.5 px-3 text-left sticky left-0 bg-slate-50 z-10 min-w-[160px] border-r border-slate-200">
                Thành viên
              </th>
              {daysInMonth.map(({ day, iso, meta }) => (
                <th
                  key={iso}
                  onClick={() => handleOpenDay(iso)}
                  title={`${formatDateViSafe(iso)} (${meta.weekdayVi})`}
                  className={`py-2 px-1.5 text-center min-w-[34px] border-r border-slate-100 cursor-pointer hover:bg-blue-100/70 ${
                    iso === currentDate
                      ? 'bg-blue-600 text-white'
                      : meta.isHoliday
                      ? 'bg-rose-50 text-rose-700'
                      : meta.isWeekend
                      ? 'bg-amber-50 text-amber-800'
                      : ''
                  }`}
                >
                  <div className="font-mono font-bold">{day}</div>
                </th>
              ))}
              <th className="py-2.5 px-3 text-right min-w-[75px] bg-slate-100 border-l border-slate-200">
                Tổng giờ
              </th>
              <th className="py-2.5 px-3 text-right min-w-[85px] bg-blue-50 text-blue-900">
                Quy đổi
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {members.map((member) => {
              let memberTotal = 0;
              let memberWeighted = 0;

              return (
                <tr key={member.id} className="hover:bg-slate-50/70">
                  <td className="py-2 px-3 font-medium text-slate-900 sticky left-0 bg-white z-10 border-r border-slate-200 whitespace-nowrap">
                    {member.name}
                  </td>
                  {daysInMonth.map(({ iso, meta }) => {
                    const cell = hoursLookup.get(`${member.id}_${iso}`);
                    if (cell) {
                      memberTotal += cell.hours;
                      memberWeighted += cell.weighted;
                    }

                    return (
                      <td
                        key={iso}
                        onClick={() => handleOpenDay(iso)}
                        className={`py-2 px-1 text-center font-mono border-r border-slate-100 cursor-pointer transition-colors hover:bg-blue-50 ${
                          cell?.isLeave
                            ? 'bg-amber-50 text-amber-700 font-semibold'
                            : cell && cell.hours > 0
                            ? 'bg-emerald-50/70 text-emerald-800 font-bold'
                            : meta.isWeekend
                            ? 'bg-slate-50/70 text-slate-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {cell?.isLeave
                          ? 'P'
                          : cell && cell.hours > 0
                          ? cell.hours
                          : '·'}
                      </td>
                    );
                  })}
                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 bg-slate-50 border-l border-slate-200">
                    {formatHours(memberTotal)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-blue-700 bg-blue-50/40">
                    {formatHours(memberWeighted)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function formatDateViSafe(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
