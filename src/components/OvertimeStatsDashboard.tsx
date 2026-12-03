import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Filter,
  Search,
  Sparkles,
  TrendingUp,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { OvertimeDayType, OvertimeEntry, TeamMember } from '../types/workplan';
import {
  DailyOvertimeReport,
  getEffectiveMemberHours,
  isBuiVanThoai,
} from '../types/overtimeReport';
import {
  calculateElapsedHours,
  formatWeeknum,
  getIsoWeekNumber,
  getWeekdayVi,
} from '../utils/lunarDate';
import {
  calculateWeightedHours,
  formatHours,
  getOvertimeMultiplier,
  roundHours,
  triggerTextDownload,
} from '../utils/overtime';

interface OvertimeStatsDashboardProps {
  members: TeamMember[];
  reports: Record<string, DailyOvertimeReport>;
  entries: OvertimeEntry[];
  currentDate: string;
  onSelectDate: (date: string) => void;
  onSwitchToDailyView: () => void;
}

export function OvertimeStatsDashboard({
  members,
  reports,
  entries,
  currentDate,
  onSelectDate,
  onSwitchToDailyView,
}: OvertimeStatsDashboardProps) {
  // Period filter mode: 'month' | 'week'
  const [filterMode, setFilterMode] = useState<'month' | 'week'>('month');

  // Month filter (YYYY-MM)
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    return currentDate ? currentDate.slice(0, 7) : new Date().toISOString().slice(0, 7);
  });

  // Week filter (YYYY-Www)
  const [selectedWeek, setSelectedWeek] = useState<string>(() => {
    const d = currentDate ? new Date(currentDate) : new Date();
    const y = d.getFullYear();
    const w = String(getIsoWeekNumber(d)).padStart(2, '0');
    return `${y}-W${w}`;
  });

  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Available months from both reports and entries
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    Object.keys(reports).forEach((d) => set.add(d.slice(0, 7)));
    entries.forEach((e) => set.add(e.date.slice(0, 7)));
    set.add(new Date().toISOString().slice(0, 7));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [reports, entries]);

  // Available weeks from both reports and entries
  const availableWeeks = useMemo(() => {
    const set = new Set<string>();
    const processDate = (iso: string) => {
      const d = new Date(iso);
      if (!isNaN(d.getTime())) {
        const y = d.getFullYear();
        const w = String(getIsoWeekNumber(d)).padStart(2, '0');
        set.add(`${y}-W${w}`);
      }
    };
    Object.keys(reports).forEach(processDate);
    entries.forEach((e) => processDate(e.date));

    // current week
    const now = new Date();
    set.add(`${now.getFullYear()}-W${String(getIsoWeekNumber(now)).padStart(2, '0')}`);

    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [reports, entries]);

  // Map of member id to member object
  const memberMap = useMemo(() => {
    return new Map(members.map((m) => [m.id, m]));
  }, [members]);

  // Unified items list within selected period
  interface UnifiedOvertimeItem {
    id: string;
    date: string;
    memberId: string;
    memberName: string;
    isLeave: boolean;
    isFullTime: boolean;
    registeredHours: number; // Giờ đăng ký ban đầu
    actualHours: number; // Giờ thực tế (hoặc fallback đăng ký)
    hasActualUpdated: boolean;
    variance: number; // actualHours - registeredHours
    actualEndTime?: string;
    actualVarianceReason?: string;
    weightedHours: number;
    dayType: OvertimeDayType;
    content: string;
    notes: string;
    source: 'daily_report' | 'legacy_entry';
  }

  const periodItems = useMemo(() => {
    const items: UnifiedOvertimeItem[] = [];
    const processedDays = new Set<string>();

    // 1. Process daily reports
    Object.values(reports).forEach((rep) => {
      // Check date match
      let matches = false;
      if (filterMode === 'month') {
        matches = rep.date.startsWith(selectedMonth);
      } else {
        const d = new Date(rep.date);
        const wStr = `${d.getFullYear()}-W${String(getIsoWeekNumber(d)).padStart(2, '0')}`;
        matches = wStr === selectedWeek;
      }

      if (!matches) return;
      processedDays.add(rep.date);

      rep.members.forEach((mItem) => {
        if (!mItem.isAttending && !mItem.isLeave) return;

        // Registered hours
        const regHours = (!mItem.isFullTime && !mItem.isLeave && mItem.startTime && mItem.endTime)
          ? calculateElapsedHours(mItem.startTime, mItem.endTime)
          : mItem.hours;

        // Has actual been updated?
        const hasActual = Boolean(
          !mItem.isFullTime &&
            !mItem.isLeave &&
            mItem.actualEndTime &&
            mItem.actualEndTime.trim().length > 0 &&
            typeof mItem.actualHours === 'number'
        );

        // Effective actual hours
        const actHours = mItem.isLeave || mItem.isFullTime
          ? 0
          : hasActual
          ? mItem.actualHours!
          : regHours;

        const variance = hasActual ? actHours - regHours : 0;

        const weighted = mItem.isLeave || mItem.isFullTime
          ? 0
          : calculateWeightedHours(actHours, rep.dayType);

        items.push({
          id: `rep-${rep.date}-${mItem.memberId}`,
          date: rep.date,
          memberId: mItem.memberId,
          memberName: mItem.memberName,
          isLeave: mItem.isLeave,
          isFullTime: mItem.isFullTime,
          registeredHours: mItem.isLeave || mItem.isFullTime ? 0 : regHours,
          actualHours: actHours,
          hasActualUpdated: hasActual,
          variance,
          actualEndTime: mItem.actualEndTime,
          actualVarianceReason: mItem.actualVarianceReason,
          weightedHours: weighted,
          dayType: rep.dayType,
          content: rep.reason || 'Báo cáo tăng ca ngày',
          notes: mItem.notes || (mItem.isLeave ? 'Nghỉ' : ''),
          source: 'daily_report',
        });
      });
    });

    // 2. Process legacy entries for dates NOT covered by daily reports
    entries.forEach((e) => {
      if (processedDays.has(e.date)) return;

      let matches = false;
      if (filterMode === 'month') {
        matches = e.date.startsWith(selectedMonth);
      } else {
        const d = new Date(e.date);
        const wStr = `${d.getFullYear()}-W${String(getIsoWeekNumber(d)).padStart(2, '0')}`;
        matches = wStr === selectedWeek;
      }

      if (!matches) return;

      const member = memberMap.get(e.memberId);
      const isThoai = member ? isBuiVanThoai(member.name) : false;
      const weighted = isThoai ? 0 : calculateWeightedHours(e.hours, e.dayType);

      items.push({
        id: e.id,
        date: e.date,
        memberId: e.memberId,
        memberName: member ? member.name : 'Không xác định',
        isLeave: false,
        isFullTime: isThoai,
        registeredHours: isThoai ? 0 : e.hours,
        actualHours: isThoai ? 0 : e.hours,
        hasActualUpdated: false,
        variance: 0,
        weightedHours: weighted,
        dayType: e.dayType,
        content: e.content,
        notes: e.notes,
        source: 'legacy_entry',
      });
    });

    // Sort descending by date
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [reports, entries, filterMode, selectedMonth, selectedWeek, memberMap]);

  // Filter items by member and search query
  const filteredItems = useMemo(() => {
    return periodItems.filter((item) => {
      if (selectedMemberId !== 'all' && item.memberId !== selectedMemberId) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const text = `${item.memberName} ${item.content} ${item.notes} ${item.date} ${item.actualVarianceReason || ''}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [periodItems, selectedMemberId, searchQuery]);

  // Aggregate KPI stats
  const kpiStats = useMemo(() => {
    let totalActualHours = 0;
    let totalRegisteredHours = 0;
    let totalWeightedHours = 0;
    let shiftsCount = 0;
    let fullTimeDays = 0;
    let leaveDays = 0;

    filteredItems.forEach((item) => {
      if (item.isLeave) {
        leaveDays += 1;
      } else if (item.isFullTime) {
        fullTimeDays += 1;
        shiftsCount += 1;
      } else {
        totalActualHours += item.actualHours;
        totalRegisteredHours += item.registeredHours;
        totalWeightedHours += item.weightedHours;
        if (item.actualHours > 0 || item.registeredHours > 0) {
          shiftsCount += 1;
        }
      }
    });

    const totalVariance = totalActualHours - totalRegisteredHours;

    return {
      totalActualHours: roundHours(totalActualHours),
      totalRegisteredHours: roundHours(totalRegisteredHours),
      totalVariance: roundHours(totalVariance),
      totalWeightedHours: roundHours(totalWeightedHours),
      shiftsCount,
      fullTimeDays,
      leaveDays,
    };
  }, [filteredItems]);

  // Member breakdown summary
  const memberBreakdown = useMemo(() => {
    // Sort members with Bùi Văn Thoại first
    const sorted = [...members].sort((a, b) => {
      const isA = isBuiVanThoai(a.name);
      const isB = isBuiVanThoai(b.name);
      if (isA && !isB) return -1;
      if (!isA && isB) return 1;
      return a.name.localeCompare(b.name, 'vi');
    });

    return sorted.map((member) => {
      const isThoai = isBuiVanThoai(member.name);
      const mItems = periodItems.filter((i) => i.memberId === member.id);

      let totalActualHours = 0;
      let totalRegisteredHours = 0;
      let weightedHours = 0;
      let shifts = 0;
      let ftDays = 0;
      let leaveDays = 0;

      mItems.forEach((i) => {
        if (i.isLeave) {
          leaveDays += 1;
        } else if (i.isFullTime) {
          ftDays += 1;
          shifts += 1;
        } else {
          totalActualHours += i.actualHours;
          totalRegisteredHours += i.registeredHours;
          weightedHours += i.weightedHours;
          if (i.actualHours > 0 || i.registeredHours > 0) {
            shifts += 1;
          }
        }
      });

      const variance = roundHours(totalActualHours - totalRegisteredHours);

      return {
        member,
        isThoai,
        totalActualHours: roundHours(totalActualHours),
        totalRegisteredHours: roundHours(totalRegisteredHours),
        variance,
        weightedHours: roundHours(weightedHours),
        shifts,
        ftDays,
        leaveDays,
      };
    });
  }, [members, periodItems]);

  // Export CSV summary with registered vs actual comparison
  const handleExportSummaryCsv = () => {
    const periodLabel =
      filterMode === 'month' ? `Thang_${selectedMonth}` : `Tuan_${selectedWeek}`;
    const headers = [
      'STT',
      'Thành viên',
      'Vai trò',
      'Số ca tăng ca',
      'Giờ đăng ký (h)',
      'Giờ thực tế (h)',
      'Chênh lệch (+/-)',
      'Giờ quy đổi (h)',
      'Số ngày Full time',
      'Số ngày nghỉ',
    ];

    const rows = memberBreakdown.map((row, idx) => [
      idx + 1,
      `"${row.member.name}"`,
      `"${row.member.role}"`,
      row.shifts,
      row.totalRegisteredHours,
      row.totalActualHours,
      row.variance > 0 ? `+${row.variance}` : row.variance,
      row.weightedHours,
      row.ftDays,
      row.leaveDays,
    ]);

    const csvContent =
      '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');

    triggerTextDownload(
      `Tong_hop_tang_ca_thuc_te_${periodLabel}.csv`,
      csvContent,
      'text/csv;charset=utf-8;'
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Filter & Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        {/* Period Selector */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Mode switch (Month / Week) */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setFilterMode('month')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filterMode === 'month'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Theo Tháng
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('week')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filterMode === 'week'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Theo Tuần (Weeknum)
            </button>
          </div>

          {/* Value dropdown */}
          {filterMode === 'month' ? (
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">Tháng:</label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-9 px-3 text-xs sm:text-sm font-semibold bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
              >
                {availableMonths.map((m) => {
                  const [y, mm] = m.split('-');
                  return (
                    <option key={m} value={m}>
                      Tháng {mm}/{y}
                    </option>
                  );
                })}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-600">Tuần:</label>
              <select
                value={selectedWeek}
                onChange={(e) => setSelectedWeek(e.target.value)}
                className="h-9 px-3 text-xs sm:text-sm font-semibold bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 font-mono"
              >
                {availableWeeks.map((w) => {
                  const [y, weekPart] = w.split('-W');
                  return (
                    <option key={w} value={w}>
                      Tuần W{weekPart} ({y})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Member Filter */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600">Nhân sự:</label>
            <select
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
              className="h-9 px-3 text-xs sm:text-sm font-semibold bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
            >
              <option value="all">Toàn bộ thành viên</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Action Button: Export Summary CSV */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportSummaryCsv}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer shadow-2xs"
            title="Xuất bảng đối chiếu giờ đăng ký & thực tế ra CSV"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>Xuất đối chiếu (.csv)</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Total Actual Overtime Hours (Priority) */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
            <span>Tổng giờ thực tế</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-emerald-700 font-mono">
            {formatHours(kpiStats.totalActualHours)}
          </div>
          <div className="mt-1 text-[11px] text-emerald-700 font-medium">
            Ưu tiên thực tế (Đã trừ 0.5h ăn tối nếu &ge; 3.5h)
          </div>
        </div>

        {/* Total Registered Overtime Hours */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Tổng giờ đăng ký</span>
            <Calendar className="w-4 h-4 text-slate-500" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-slate-700 font-mono">
            {formatHours(kpiStats.totalRegisteredHours)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Kế hoạch Admin duyệt ban đầu
          </div>
        </div>

        {/* Variance (+/-) */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Chênh lệch giờ công</span>
            {kpiStats.totalVariance > 0 ? (
              <ArrowUpRight className="w-4 h-4 text-blue-600" />
            ) : kpiStats.totalVariance < 0 ? (
              <ArrowDownRight className="w-4 h-4 text-amber-600" />
            ) : (
              <TrendingUp className="w-4 h-4 text-slate-400" />
            )}
          </div>
          <div
            className={`mt-2 text-2xl sm:text-3xl font-black font-mono ${
              kpiStats.totalVariance > 0
                ? 'text-blue-700'
                : kpiStats.totalVariance < 0
                ? 'text-amber-700'
                : 'text-slate-700'
            }`}
          >
            {kpiStats.totalVariance > 0 ? `+${kpiStats.totalVariance}` : kpiStats.totalVariance}h
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {kpiStats.totalVariance > 0 ? 'Làm thêm so với đăng ký' : kpiStats.totalVariance < 0 ? 'Về sớm so với đăng ký' : 'Khớp đúng đăng ký'}
          </div>
        </div>

        {/* Total Weighted Hours */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Giờ quy đổi (Hệ số)</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-blue-700 font-mono">
            {formatHours(kpiStats.totalWeightedHours)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Tính trên giờ thực tế (1.5x / 2.0x / 3.0x)
          </div>
        </div>

        {/* Total Shifts / Full Time / Leave */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Ca làm &amp; Nghỉ</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-xl sm:text-2xl font-black text-slate-900 font-mono flex items-baseline gap-2">
            <span className="text-indigo-700">{kpiStats.shiftsCount} <span className="text-xs font-normal text-slate-500">ca</span></span>
            <span className="text-slate-300">/</span>
            <span className="text-rose-600">{kpiStats.leaveDays} <span className="text-xs font-normal text-slate-500">nghỉ</span></span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            FT: {kpiStats.fullTimeDays} ngày Full time
          </div>
        </div>
      </div>

      {/* Member Breakdown Table with Both Registered & Actual Columns */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600" />
              <span>Bảng đối chiếu Giờ đăng ký vs Giờ thực tế theo nhân sự ({memberBreakdown.length} thành viên)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Hệ thống ưu tiên giờ thực tế để thanh toán; hiển thị chi tiết chênh lệch để kiểm soát
            </p>
          </div>
          <span className="text-xs text-slate-500 font-semibold bg-slate-100 px-3 py-1 rounded-lg self-start sm:self-auto">
            Kỳ: {filterMode === 'month' ? `Tháng ${selectedMonth}` : `Tuần ${selectedWeek}`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <th className="py-3 px-3 w-12 text-center">STT</th>
                <th className="py-3 px-4 min-w-[180px]">Thành viên</th>
                <th className="py-3 px-3 text-center w-28">Chức vụ</th>
                <th className="py-3 px-3 text-center w-20">Số ca</th>
                <th className="py-3 px-3 text-right w-24 bg-slate-200/50">Giờ ĐK</th>
                <th className="py-3 px-3 text-right w-28 bg-emerald-50 text-emerald-900">Giờ thực tế</th>
                <th className="py-3 px-3 text-center w-24">Chênh lệch</th>
                <th className="py-3 px-3 text-right w-24">Giờ quy đổi</th>
                <th className="py-3 px-3 text-center w-20">Full time</th>
                <th className="py-3 px-3 text-center w-20">Nghỉ</th>
                <th className="py-3 px-4 min-w-[150px]">Đánh giá / Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {memberBreakdown.map((row, idx) => (
                <tr
                  key={row.member.id}
                  className={`hover:bg-slate-50/80 transition-colors ${
                    row.isThoai ? 'bg-blue-50/15' : ''
                  }`}
                >
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-500">
                    {idx + 1}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      <span className={`font-semibold ${row.isThoai ? 'text-blue-900 font-bold' : 'text-slate-900'}`}>
                        {row.member.name}
                      </span>
                      {row.isThoai && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-100 text-blue-800 rounded border border-blue-200">
                          Quản lý
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-center text-slate-600">
                    {row.member.role || 'Kỹ sư'}
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-slate-800">
                    {row.shifts} ca
                  </td>

                  {/* Registered Hours */}
                  <td className="py-3 px-3 text-right font-mono font-semibold text-slate-600 bg-slate-50/60">
                    {row.isThoai ? '—' : formatHours(row.totalRegisteredHours)}
                  </td>

                  {/* Actual Hours (Priority) */}
                  <td className="py-3 px-3 text-right font-mono font-extrabold text-emerald-700 bg-emerald-50/30">
                    {row.isThoai && row.totalActualHours === 0 ? (
                      <span className="text-indigo-700 font-semibold text-xs">Full time</span>
                    ) : (
                      formatHours(row.totalActualHours)
                    )}
                  </td>

                  {/* Variance (+/-) */}
                  <td className="py-3 px-3 text-center font-mono">
                    {row.isThoai ? (
                      <span className="text-slate-400">—</span>
                    ) : row.variance === 0 ? (
                      <span className="text-slate-500 font-semibold text-xs">0h</span>
                    ) : row.variance > 0 ? (
                      <span className="text-blue-700 font-bold text-xs bg-blue-100/70 px-1.5 py-0.5 rounded border border-blue-200">
                        +{row.variance.toFixed(1)}h
                      </span>
                    ) : (
                      <span className="text-amber-800 font-bold text-xs bg-amber-100/80 px-1.5 py-0.5 rounded border border-amber-200">
                        {row.variance.toFixed(1)}h
                      </span>
                    )}
                  </td>

                  {/* Weighted Hours */}
                  <td className="py-3 px-3 text-right font-mono font-bold text-blue-700">
                    {row.isThoai ? '—' : formatHours(row.weightedHours)}
                  </td>

                  <td className="py-3 px-3 text-center font-mono font-bold text-indigo-700">
                    {row.ftDays > 0 ? `${row.ftDays}d` : '—'}
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-rose-700">
                    {row.leaveDays > 0 ? `${row.leaveDays}d` : '—'}
                  </td>

                  <td className="py-3 px-4">
                    {row.isThoai ? (
                      <span className="text-indigo-700 text-xs font-semibold">
                        Theo dõi toàn thời gian
                      </span>
                    ) : row.variance < 0 ? (
                      <span className="text-amber-700 text-xs font-medium inline-flex items-center gap-1">
                        Có ca về sớm (-{Math.abs(row.variance).toFixed(1)}h)
                      </span>
                    ) : row.variance > 0 ? (
                      <span className="text-blue-700 text-xs font-semibold inline-flex items-center gap-1">
                        Làm thêm (+{row.variance.toFixed(1)}h)
                      </span>
                    ) : row.shifts > 0 ? (
                      <span className="text-emerald-700 text-xs font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Khớp chuẩn đăng ký
                      </span>
                    ) : row.leaveDays > 0 ? (
                      <span className="text-rose-600 text-xs font-medium">Báo nghỉ phép</span>
                    ) : (
                      <span className="text-slate-400 text-xs">Chưa phát sinh</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detailed Shifts List with Both Registered & Actual Values */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>Chi tiết các lượt tăng ca &amp; điểm danh trong kỳ ({filteredItems.length} bản ghi)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Bấm vào hàng để mở biểu mẫu và xem chi tiết ca làm việc của ngày đó
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm kiếm công việc, nhân sự..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
            />
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="py-12 text-center text-slate-500 text-xs">
            Không tìm thấy bản ghi tăng ca nào trong kỳ đã chọn.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <th className="py-3 px-3 w-12 text-center">STT</th>
                  <th className="py-3 px-3 w-28">Ngày</th>
                  <th className="py-3 px-4 min-w-[150px]">Thành viên</th>
                  <th className="py-3 px-3 w-24 text-center">Loại ngày</th>
                  <th className="py-3 px-3 text-right w-20">Giờ ĐK</th>
                  <th className="py-3 px-3 text-right w-24 bg-emerald-50 text-emerald-900">Giờ thực tế</th>
                  <th className="py-3 px-3 text-center w-20">Chênh lệch</th>
                  <th className="py-3 px-3 text-right w-20">Giờ quy đổi</th>
                  <th className="py-3 px-4 min-w-[200px]">Nội dung / Lý do tăng ca</th>
                  <th className="py-3 px-4 min-w-[170px]">Lý do chênh lệch / Ghi chú</th>
                  <th className="py-3 px-3 w-20 text-center">Nguồn</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredItems.map((item, idx) => (
                  <tr
                    key={item.id}
                    onClick={() => {
                      onSelectDate(item.date);
                      onSwitchToDailyView();
                    }}
                    title="Bấm để xem và sửa biểu mẫu ngày này"
                    className="hover:bg-blue-50/40 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-3 text-center font-mono font-bold text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3 font-mono font-medium text-slate-800 whitespace-nowrap">
                      {item.date}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {item.memberName}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          item.dayType === 'Ngày lễ'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : item.dayType === 'Cuối tuần'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.dayType}
                      </span>
                    </td>

                    {/* Registered hours */}
                    <td className="py-3 px-3 text-right font-mono font-semibold text-slate-600">
                      {item.isLeave ? '—' : item.isFullTime ? 'FT' : `${item.registeredHours}h`}
                    </td>

                    {/* Actual hours */}
                    <td className="py-3 px-3 text-right font-mono font-extrabold bg-emerald-50/40">
                      {item.isLeave ? (
                        <span className="text-rose-600 font-bold">Nghỉ</span>
                      ) : item.isFullTime ? (
                        <span className="text-indigo-700 font-bold">Full time</span>
                      ) : (
                        <span className="text-emerald-700">{formatHours(item.actualHours)}</span>
                      )}
                    </td>

                    {/* Variance */}
                    <td className="py-3 px-3 text-center font-mono">
                      {item.isLeave || item.isFullTime ? (
                        <span className="text-slate-400">—</span>
                      ) : item.hasActualUpdated && item.variance !== 0 ? (
                        item.variance > 0 ? (
                          <span className="text-blue-700 font-bold text-[11px] bg-blue-100 px-1 py-0.5 rounded">
                            +{item.variance.toFixed(1)}h
                          </span>
                        ) : (
                          <span className="text-amber-800 font-bold text-[11px] bg-amber-100 px-1 py-0.5 rounded">
                            {item.variance.toFixed(1)}h
                          </span>
                        )
                      ) : (
                        <span className="text-slate-400 text-xs">—</span>
                      )}
                    </td>

                    {/* Weighted */}
                    <td className="py-3 px-3 text-right font-mono font-bold text-blue-700">
                      {item.isLeave || item.isFullTime ? '—' : formatHours(item.weightedHours)}
                    </td>

                    {/* Content */}
                    <td className="py-3 px-4 text-slate-700 whitespace-pre-line max-w-xs truncate">
                      {item.content}
                    </td>

                    {/* Notes & Variance reason */}
                    <td className="py-3 px-4 text-xs">
                      {item.actualVarianceReason ? (
                        <div>
                          <span className="font-semibold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                            TT: {item.actualVarianceReason}
                          </span>
                          {item.notes && <div className="text-slate-500 mt-0.5">{item.notes}</div>}
                        </div>
                      ) : (
                        <span className="text-slate-500">{item.notes || '—'}</span>
                      )}
                    </td>

                    {/* Source */}
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                          item.source === 'daily_report'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.source === 'daily_report' ? 'Biểu mẫu ngày' : 'Bản ghi'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
