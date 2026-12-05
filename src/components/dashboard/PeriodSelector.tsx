import { useState } from 'react';
import {
  Calendar,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Filter,
  RotateCcw,
  User,
} from 'lucide-react';
import { MachineProject, TeamMember } from '../../types/workplan';
import {
  DateFilterBasis,
  PeriodRange,
  PeriodType,
  getAllWeeksForYear,
  getCustomPeriod,
  getMonthPeriod,
  getWeekPeriod,
  getYearPeriod,
} from '../../utils/dashboardPeriod';

interface PeriodSelectorProps {
  period: PeriodRange;
  onPeriodChange: (nextPeriod: PeriodRange) => void;
  selectedMachineId: string;
  onMachineChange: (machineId: string) => void;
  selectedAssigneeId: string;
  onAssigneeChange: (assigneeId: string) => void;
  dateBasis: DateFilterBasis;
  onDateBasisChange: (basis: DateFilterBasis) => void;
  machines: MachineProject[];
  members: TeamMember[];
  onResetFilters: () => void;
}

export function PeriodSelector({
  period,
  onPeriodChange,
  selectedMachineId,
  onMachineChange,
  selectedAssigneeId,
  onAssigneeChange,
  dateBasis,
  onDateBasisChange,
  machines,
  members,
  onResetFilters,
}: PeriodSelectorProps) {
  const [customStart, setCustomStart] = useState(period.startIso);
  const [customEnd, setCustomEnd] = useState(period.endIso);

  const availableYears = [2024, 2025, 2026, 2027, 2028];
  const allWeeks = getAllWeeksForYear(period.year);

  // Chuyển loại chu kỳ
  const handleSelectType = (type: PeriodType) => {
    if (type === period.type) return;
    const now = new Date();
    const curYear = now.getFullYear();

    if (type === 'week') {
      const curWeek = period.weekNum || 49;
      onPeriodChange(getWeekPeriod(period.year, curWeek));
    } else if (type === 'month') {
      const curMonth = period.month || now.getMonth() + 1;
      onPeriodChange(getMonthPeriod(period.year, curMonth));
    } else if (type === 'year') {
      onPeriodChange(getYearPeriod(period.year || curYear));
    } else {
      onPeriodChange(getCustomPeriod(customStart, customEnd));
    }
  };

  // Điều hướng Tuần trước / sau
  const handlePrevWeek = () => {
    if (!period.weekNum) return;
    const prevWeek = period.weekNum - 1;
    if (prevWeek < 1) {
      onPeriodChange(getWeekPeriod(period.year - 1, 52));
    } else {
      onPeriodChange(getWeekPeriod(period.year, prevWeek));
    }
  };

  const handleNextWeek = () => {
    if (!period.weekNum) return;
    const nextWeek = period.weekNum + 1;
    const maxWeeks = allWeeks.length;
    if (nextWeek > maxWeeks) {
      onPeriodChange(getWeekPeriod(period.year + 1, 1));
    } else {
      onPeriodChange(getWeekPeriod(period.year, nextWeek));
    }
  };

  // Điều hướng Tháng trước / sau
  const handlePrevMonth = () => {
    if (!period.month) return;
    const prevMonth = period.month - 1;
    if (prevMonth < 1) {
      onPeriodChange(getMonthPeriod(period.year - 1, 12));
    } else {
      onPeriodChange(getMonthPeriod(period.year, prevMonth));
    }
  };

  const handleNextMonth = () => {
    if (!period.month) return;
    const nextMonth = period.month + 1;
    if (nextMonth > 12) {
      onPeriodChange(getMonthPeriod(period.year + 1, 1));
    } else {
      onPeriodChange(getMonthPeriod(period.year, nextMonth));
    }
  };

  // Điều hướng Năm trước / sau
  const handlePrevYear = () => {
    onPeriodChange(getYearPeriod(period.year - 1));
  };

  const handleNextYear = () => {
    onPeriodChange(getYearPeriod(period.year + 1));
  };

  const handleApplyCustom = () => {
    if (!customStart || !customEnd) return;
    if (customStart > customEnd) {
      onPeriodChange(getCustomPeriod(customEnd, customStart));
    } else {
      onPeriodChange(getCustomPeriod(customStart, customEnd));
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      {/* Tab Switcher & Navigation Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-50/50">
        {/* Quick Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-200/80 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => handleSelectType('week')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              period.type === 'week'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Báo cáo Tuần</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectType('month')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              period.type === 'month'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Báo cáo Tháng</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectType('year')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              period.type === 'year'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Báo cáo Năm</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectType('custom')}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
              period.type === 'custom'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarRange className="w-3.5 h-3.5" />
            <span>Tùy chọn</span>
          </button>
        </div>

        {/* Dynamic Controls based on Period Type */}
        <div className="flex flex-wrap items-center gap-2">
          {period.type === 'week' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevWeek}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                title="Tuần trước"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Tuần trước</span>
              </button>

              <select
                aria-label="Chọn tuần trong năm"
                value={period.weekNum || 1}
                onChange={(e) => onPeriodChange(getWeekPeriod(period.year, Number(e.target.value)))}
                className="h-8 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
              >
                {allWeeks.map((w) => (
                  <option key={w.week} value={w.week}>
                    {w.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Chọn năm"
                value={period.year}
                onChange={(e) => onPeriodChange(getWeekPeriod(Number(e.target.value), period.weekNum || 1))}
                className="h-8 px-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleNextWeek}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                title="Tuần sau"
              >
                <span className="hidden sm:inline">Tuần sau</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {period.type === 'month' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                title="Tháng trước"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Tháng trước</span>
              </button>

              <select
                aria-label="Chọn tháng"
                value={period.month || 1}
                onChange={(e) => onPeriodChange(getMonthPeriod(period.year, Number(e.target.value)))}
                className="h-8 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    Tháng {m}
                  </option>
                ))}
              </select>

              <select
                aria-label="Chọn năm"
                value={period.year}
                onChange={(e) => onPeriodChange(getMonthPeriod(Number(e.target.value), period.month || 1))}
                className="h-8 px-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleNextMonth}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                title="Tháng sau"
              >
                <span className="hidden sm:inline">Tháng sau</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {period.type === 'year' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrevYear}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                title="Năm trước"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Năm trước</span>
              </button>

              <select
                aria-label="Chọn năm"
                value={period.year}
                onChange={(e) => onPeriodChange(getYearPeriod(Number(e.target.value)))}
                className="h-8 px-3 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Năm {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleNextYear}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                title="Năm sau"
              >
                <span className="hidden sm:inline">Năm sau</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {period.type === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 text-xs text-slate-600">
                <span>Từ:</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-600">
                <span>Đến:</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 px-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyCustom}
                className="h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
              >
                Áp dụng
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Secondary Filters Bar */}
      <div className="p-3 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span className="font-medium text-slate-700">Bộ lọc chi tiết:</span>
          </div>

          {/* Machine Filter */}
          <div className="flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-indigo-500" />
            <select
              aria-label="Lọc theo máy hoặc dự án"
              value={selectedMachineId}
              onChange={(e) => onMachineChange(e.target.value)}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 max-w-[200px] truncate cursor-pointer"
            >
              <option value="all">Tất cả Máy / Dự án ({machines.length})</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code ? `[${m.code}] ` : ''}{m.name}
                </option>
              ))}
            </select>
          </div>

          {/* Assignee Filter */}
          <div className="flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-teal-600" />
            <select
              aria-label="Lọc theo người đảm nhận"
              value={selectedAssigneeId}
              onChange={(e) => onAssigneeChange(e.target.value)}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 max-w-[180px] truncate cursor-pointer"
            >
              <option value="all">Tất cả Thành viên ({members.length})</option>
              {members.map((mem) => (
                <option key={mem.id} value={mem.id}>
                  {mem.name} ({mem.role})
                </option>
              ))}
            </select>
          </div>

          {/* Date Basis Filter */}
          <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
            <span className="text-slate-500">Căn cứ ngày:</span>
            <select
              aria-label="Căn cứ tính ngày"
              value={dateBasis}
              onChange={(e) => onDateBasisChange(e.target.value as DateFilterBasis)}
              className="h-8 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
            >
              <option value="either">Kế hoạch hoặc Ngày tạo</option>
              <option value="target">Chỉ theo Kế hoạch hoàn thành</option>
              <option value="created">Chỉ theo Ngày tạo công việc</option>
            </select>
          </div>
        </div>

        {/* Reset button & Current Period Label Display */}
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 border border-blue-200 rounded-md text-blue-900 font-semibold">
            <span>{period.label}:</span>
            <span className="font-mono text-[11px] text-blue-700 font-normal">
              {period.subLabel}
            </span>
          </div>

          {(selectedMachineId !== 'all' || selectedAssigneeId !== 'all' || dateBasis !== 'either') && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
              title="Đặt lại bộ lọc"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Đặt lại</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
