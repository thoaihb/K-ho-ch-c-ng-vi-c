import { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Filter,
  Search,
  UserCheck,
} from 'lucide-react';
import { OvertimeEntry, TeamMember } from '../types/workplan';
import {
  DailyOvertimeReport,
  isBuiVanThoai,
} from '../types/overtimeReport';
import { calculateElapsedHours, getWeekdayVi } from '../utils/lunarDate';

interface OvertimeCalendarMatrixProps {
  members: TeamMember[];
  reports: Record<string, DailyOvertimeReport>;
  entries: OvertimeEntry[];
  currentDate: string;
  onSelectDate: (date: string) => void;
  onSwitchToDailyView: () => void;
}

export function OvertimeCalendarMatrix({
  members,
  reports,
  entries,
  currentDate,
  onSelectDate,
  onSwitchToDailyView,
}: OvertimeCalendarMatrixProps) {
  // Current month in 'YYYY-MM' format (defaults to month of currentDate)
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    return currentDate ? currentDate.slice(0, 7) : new Date().toISOString().slice(0, 7);
  });
  const [searchMember, setSearchMember] = useState('');

  // Year and Month numbers
  const [yearNum, monthNum] = useMemo(() => {
    const parts = selectedMonth.split('-').map(Number);
    return [parts[0] || new Date().getFullYear(), parts[1] || new Date().getMonth() + 1];
  }, [selectedMonth]);

  // Total days in the month
  const daysInMonth = useMemo(() => {
    return new Date(yearNum, monthNum, 0).getDate();
  }, [yearNum, monthNum]);

  // List of all days in the month with metadata
  const daysList = useMemo(() => {
    const list: Array<{
      dateIso: string;
      dayNumber: number;
      dayLabel: string;
      weekdayVi: string;
      weekdayShort: string;
      isWeekend: boolean;
      isSunday: boolean;
      isToday: boolean;
    }> = [];

    const todayIso = new Date().toISOString().slice(0, 10);

    for (let d = 1; d <= daysInMonth; d++) {
      const dayStr = String(d).padStart(2, '0');
      const monthStr = String(monthNum).padStart(2, '0');
      const dateIso = `${yearNum}-${monthStr}-${dayStr}`;

      const dateObj = new Date(yearNum, monthNum - 1, d);
      const dayOfWeek = dateObj.getDay(); // 0 is Sunday, 6 is Saturday
      const weekdayVi = getWeekdayVi(dateObj);

      let weekdayShort = 'T2';
      if (dayOfWeek === 0) weekdayShort = 'CN';
      else if (dayOfWeek === 1) weekdayShort = 'T2';
      else if (dayOfWeek === 2) weekdayShort = 'T3';
      else if (dayOfWeek === 3) weekdayShort = 'T4';
      else if (dayOfWeek === 4) weekdayShort = 'T5';
      else if (dayOfWeek === 5) weekdayShort = 'T6';
      else if (dayOfWeek === 6) weekdayShort = 'T7';

      list.push({
        dateIso,
        dayNumber: d,
        dayLabel: dayStr,
        weekdayVi,
        weekdayShort,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        isSunday: dayOfWeek === 0,
        isToday: dateIso === todayIso,
      });
    }

    return list;
  }, [yearNum, monthNum, daysInMonth]);

  // Sorted members with Bùi Văn Thoại at index 0
  const sortedMembers = useMemo(() => {
    const sorted = [...members].sort((a, b) => {
      const isA = isBuiVanThoai(a.name);
      const isB = isBuiVanThoai(b.name);
      if (isA && !isB) return -1;
      if (!isA && isB) return 1;
      return a.name.localeCompare(b.name, 'vi');
    });

    if (!searchMember.trim()) return sorted;
    const q = searchMember.toLowerCase().trim();
    return sorted.filter((m) => m.name.toLowerCase().includes(q) || m.role?.toLowerCase().includes(q));
  }, [members, searchMember]);

  // Month navigation
  const handleStepMonth = (delta: number) => {
    const nextDate = new Date(yearNum, monthNum - 1 + delta, 1);
    const y = nextDate.getFullYear();
    const m = String(nextDate.getMonth() + 1).padStart(2, '0');
    setSelectedMonth(`${y}-${m}`);
  };

  const handleSelectDay = (dateIso: string) => {
    onSelectDate(dateIso);
    onSwitchToDailyView();
  };

  return (
    <div className="space-y-4">
      {/* Top Matrix Navigation & Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Month Selector */}
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => handleStepMonth(-1)}
              title="Tháng trước"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-bold text-slate-900 text-sm px-3">
              Tháng {monthNum}/{yearNum}
            </span>
            <button
              type="button"
              onClick={() => handleStepMonth(1)}
              title="Tháng sau"
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const now = new Date();
              const y = now.getFullYear();
              const m = String(now.getMonth() + 1).padStart(2, '0');
              setSelectedMonth(`${y}-${m}`);
            }}
            className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors cursor-pointer"
          >
            Tháng hiện tại
          </button>
        </div>

        {/* Member Search & Legend */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Lọc tên thành viên..."
              value={searchMember}
              onChange={(e) => setSearchMember(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
            />
          </div>

          {/* Quick Color Legend */}
          <div className="hidden lg:flex items-center gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-indigo-500 inline-block" />
              <span>Full time</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
              <span>Tăng ca (giờ)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-rose-500 inline-block" />
              <span>Báo nghỉ</span>
            </div>
          </div>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs text-slate-800">
            <thead>
              {/* Header Row: Days of Month */}
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <th className="py-2.5 px-3 sticky left-0 z-20 bg-slate-100 w-12 text-center border-r border-slate-200">
                  STT
                </th>
                <th className="py-2.5 px-4 sticky left-12 z-20 bg-slate-100 min-w-[170px] border-r border-slate-200">
                  Họ và tên
                </th>

                {daysList.map((day) => (
                  <th
                    key={day.dateIso}
                    onClick={() => handleSelectDay(day.dateIso)}
                    title={`Xem báo cáo ngày ${day.dayLabel}/${monthNum}/${yearNum} (${day.weekdayVi})`}
                    className={`py-2 px-1 text-center min-w-[42px] max-w-[48px] border-r border-slate-200 cursor-pointer transition-colors hover:bg-blue-100/70 select-none ${
                      day.isToday
                        ? 'bg-blue-50 text-blue-700 font-black ring-1 ring-inset ring-blue-400'
                        : day.isWeekend
                        ? 'bg-amber-50/60 text-amber-900'
                        : ''
                    }`}
                  >
                    <div className="text-[11px] font-bold">{day.dayLabel}</div>
                    <div
                      className={`text-[9px] font-medium ${
                        day.isSunday ? 'text-rose-600 font-bold' : 'text-slate-500'
                      }`}
                    >
                      {day.weekdayShort}
                    </div>
                  </th>
                ))}

                {/* Summary columns */}
                <th className="py-2.5 px-2 bg-slate-100 text-center w-16 border-r border-slate-200 text-[11px]">
                  Tổng giờ
                </th>
                <th className="py-2.5 px-2 bg-slate-100 text-center w-14 border-r border-slate-200 text-[11px]">
                  Full time
                </th>
                <th className="py-2.5 px-2 bg-slate-100 text-center w-14 text-[11px]">
                  Nghỉ
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200">
              {sortedMembers.map((member, idx) => {
                const isThoai = isBuiVanThoai(member.name);

                // Calculate member statistics for this month
                let memberTotalHours = 0;
                let memberFullTimeDays = 0;
                let memberLeaveDays = 0;

                return (
                  <tr
                    key={member.id}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      isThoai ? 'bg-blue-50/15' : ''
                    }`}
                  >
                    {/* STT */}
                    <td className="py-2 px-2 sticky left-0 z-10 bg-white text-center font-mono font-bold text-slate-500 border-r border-slate-200">
                      {idx + 1}
                    </td>

                    {/* Member Name */}
                    <td className="py-2 px-3 sticky left-12 z-10 bg-white border-r border-slate-200 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-semibold ${isThoai ? 'text-blue-900 font-bold' : 'text-slate-900'}`}>
                          {member.name}
                        </span>
                        {isThoai && (
                          <span className="px-1 py-0.2 text-[9px] font-bold bg-blue-100 text-blue-800 rounded">
                            QL
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Matrix Cells */}
                    {daysList.map((day) => {
                      const dayReport = reports[day.dateIso];
                      let cellContent = null;
                      let cellType: 'fulltime' | 'hours' | 'leave' | 'legacy' | 'none' = 'none';

                      if (dayReport) {
                        const mItem = dayReport.members.find((m) => m.memberId === member.id);
                        if (mItem) {
                          if (mItem.isLeave) {
                            cellType = 'leave';
                            memberLeaveDays += 1;
                          } else if (mItem.isFullTime && mItem.isAttending) {
                            cellType = 'fulltime';
                            memberFullTimeDays += 1;
                          } else if (mItem.isAttending) {
                            const effectiveHours = (!mItem.isFullTime && mItem.startTime && mItem.endTime)
                              ? calculateElapsedHours(mItem.startTime, mItem.endTime)
                              : mItem.hours;
                            if (effectiveHours > 0) {
                              cellType = 'hours';
                              memberTotalHours += effectiveHours;
                              cellContent = `${effectiveHours}h`;
                            }
                          }
                        }
                      } else {
                        // Fallback check in legacy entries
                        const legacyEntry = entries.find(
                          (e) => e.date === day.dateIso && e.memberId === member.id
                        );
                        if (legacyEntry && legacyEntry.hours > 0) {
                          cellType = 'hours';
                          memberTotalHours += legacyEntry.hours;
                          cellContent = `${legacyEntry.hours}h`;
                        }
                      }

                      return (
                        <td
                          key={day.dateIso}
                          onClick={() => handleSelectDay(day.dateIso)}
                          title={`Bấm để mở báo cáo ngày ${day.dayLabel}/${monthNum}/${yearNum}`}
                          className={`py-1.5 px-0.5 text-center border-r border-slate-200 cursor-pointer select-none transition-colors hover:bg-blue-100/60 ${
                            day.isToday
                              ? 'bg-blue-50/50'
                              : day.isWeekend
                              ? 'bg-amber-50/20'
                              : ''
                          }`}
                        >
                          {cellType === 'fulltime' && (
                            <span className="inline-block px-1 py-0.5 text-[10px] font-extrabold bg-indigo-100 text-indigo-800 rounded border border-indigo-200">
                              FT
                            </span>
                          )}

                          {cellType === 'hours' && (
                            <span className="inline-block px-1 py-0.5 text-[10px] font-bold font-mono bg-emerald-100 text-emerald-800 rounded border border-emerald-200">
                              {cellContent}
                            </span>
                          )}

                          {cellType === 'leave' && (
                            <span className="inline-block px-1 py-0.5 text-[10px] font-bold bg-rose-100 text-rose-800 rounded border border-rose-200">
                              Nghỉ
                            </span>
                          )}

                          {cellType === 'none' && (
                            <span className="text-slate-300 text-[10px]">•</span>
                          )}
                        </td>
                      );
                    })}

                    {/* Summary Total Hours */}
                    <td className="py-2 px-2 text-center font-mono font-bold text-emerald-700 bg-emerald-50/40 border-r border-slate-200">
                      {memberTotalHours > 0 ? `${memberTotalHours}h` : '—'}
                    </td>

                    {/* Summary Full Time */}
                    <td className="py-2 px-2 text-center font-mono font-bold text-indigo-700 bg-indigo-50/30 border-r border-slate-200">
                      {memberFullTimeDays > 0 ? `${memberFullTimeDays}d` : '—'}
                    </td>

                    {/* Summary Leave */}
                    <td className="py-2 px-2 text-center font-mono font-bold text-rose-700 bg-rose-50/30">
                      {memberLeaveDays > 0 ? `${memberLeaveDays}d` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Guide Note */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 text-xs text-slate-500 px-1">
        <span>* Bấm vào bất kỳ ô hoặc ngày nào trên ma trận để mở nhanh biểu mẫu chấm công của ngày đó. Ca làm &ge; 3.5h đã tự động trừ 0.5h ăn tối.</span>
        <span className="font-medium text-blue-700">FT = Full time · Nghỉ = Báo nghỉ trong ngày</span>
      </div>
    </div>
  );
}
