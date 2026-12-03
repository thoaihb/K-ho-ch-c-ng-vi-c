import { useMemo, useState } from 'react';
import {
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
    hours: number;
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

        const effectiveHours = (!mItem.isFullTime && !mItem.isLeave && mItem.startTime && mItem.endTime)
          ? calculateElapsedHours(mItem.startTime, mItem.endTime)
          : mItem.hours;

        const weighted = mItem.isLeave || mItem.isFullTime
          ? 0
          : calculateWeightedHours(effectiveHours, rep.dayType);

        items.push({
          id: `rep-${rep.date}-${mItem.memberId}`,
          date: rep.date,
          memberId: mItem.memberId,
          memberName: mItem.memberName,
          isLeave: mItem.isLeave,
          isFullTime: mItem.isFullTime,
          hours: effectiveHours,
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
        hours: isThoai ? 0 : e.hours,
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
        const text = `${item.memberName} ${item.content} ${item.notes} ${item.date}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [periodItems, selectedMemberId, searchQuery]);

  // Aggregate KPI stats
  const kpiStats = useMemo(() => {
    let totalHours = 0;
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
      } else if (item.hours > 0) {
        totalHours += item.hours;
        totalWeightedHours += item.weightedHours;
        shiftsCount += 1;
      }
    });

    return {
      totalHours: roundHours(totalHours),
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

      let totalHours = 0;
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
        } else if (i.hours > 0) {
          totalHours += i.hours;
          weightedHours += i.weightedHours;
          shifts += 1;
        }
      });

      return {
        member,
        isThoai,
        totalHours: roundHours(totalHours),
        weightedHours: roundHours(weightedHours),
        shifts,
        ftDays,
        leaveDays,
      };
    });
  }, [members, periodItems]);

  // Export CSV summary
  const handleExportSummaryCsv = () => {
    const periodLabel =
      filterMode === 'month' ? `Thang_${selectedMonth}` : `Tuan_${selectedWeek}`;
    const headers = [
      'STT',
      'Thành viên',
      'Vai trò',
      'Số ca tăng ca',
      'Giờ thực tế',
      'Giờ quy đổi',
      'Số ngày Full time',
      'Số ngày nghỉ',
    ];

    const rows = memberBreakdown.map((row, idx) => [
      idx + 1,
      `"${row.member.name}"`,
      `"${row.member.role}"`,
      row.shifts,
      row.totalHours,
      row.weightedHours,
      row.ftDays,
      row.leaveDays,
    ]);

    const csvContent =
      '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');

    triggerTextDownload(
      `Tong_hop_tang_ca_${periodLabel}.csv`,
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
            title="Xuất bảng tổng hợp số liệu nhân sự ra file CSV"
          >
            <Download className="w-4 h-4 text-slate-600" />
            <span>Xuất báo cáo tổng hợp (.csv)</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        {/* Total Overtime Hours */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Tổng giờ thực tế</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-emerald-700 font-mono">
            {formatHours(kpiStats.totalHours)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Đã trừ 0.5h ăn tối nếu ca &ge; 3.5h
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
            Theo hệ số 1.5x / 2.0x / 3.0x
          </div>
        </div>

        {/* Total Shifts */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Tổng lượt tăng ca</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-indigo-700 font-mono">
            {kpiStats.shiftsCount} <span className="text-xs font-normal text-slate-400">lượt</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Bao gồm cả Full time
          </div>
        </div>

        {/* Full-Time Days */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Số ngày Full time</span>
            <UserCheck className="w-4 h-4 text-purple-600" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-purple-700 font-mono">
            {kpiStats.fullTimeDays} <span className="text-xs font-normal text-slate-400">ngày</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Trạng thái quản lý theo ca
          </div>
        </div>

        {/* Leave Days */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-2xs col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Báo nghỉ trong kỳ</span>
            <UserX className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black text-rose-700 font-mono">
            {kpiStats.leaveDays} <span className="text-xs font-normal text-slate-400">ngày</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Số ngày ghi nhận nghỉ phép
          </div>
        </div>
      </div>

      {/* Member Breakdown Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            <span>Bảng tổng hợp chi tiết theo từng nhân sự ({memberBreakdown.length} thành viên)</span>
          </h3>
          <span className="text-xs text-slate-500 font-medium">
            Kỳ: {filterMode === 'month' ? `Tháng ${selectedMonth}` : `Tuần ${selectedWeek}`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <th className="py-3 px-3 w-12 text-center">STT</th>
                <th className="py-3 px-4 min-w-[180px]">Thành viên</th>
                <th className="py-3 px-3 text-center w-28">Chức vụ / Vai trò</th>
                <th className="py-3 px-3 text-center w-24">Số ca làm</th>
                <th className="py-3 px-3 text-right w-28">Giờ thực tế</th>
                <th className="py-3 px-3 text-right w-28">Giờ quy đổi</th>
                <th className="py-3 px-3 text-center w-24">Full time</th>
                <th className="py-3 px-3 text-center w-24">Báo nghỉ</th>
                <th className="py-3 px-4 min-w-[160px]">Tỷ lệ / Trạng thái</th>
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
                  <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                    {row.isThoai && row.totalHours === 0 ? (
                      <span className="text-indigo-700 font-semibold text-xs">Full time</span>
                    ) : (
                      formatHours(row.totalHours)
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-blue-700">
                    {row.isThoai ? '—' : formatHours(row.weightedHours)}
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-indigo-700">
                    {row.ftDays > 0 ? `${row.ftDays} ngày` : '—'}
                  </td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-rose-700">
                    {row.leaveDays > 0 ? `${row.leaveDays} ngày` : '—'}
                  </td>
                  <td className="py-3 px-4">
                    {row.isThoai ? (
                      <span className="text-indigo-700 text-xs font-semibold">
                        Theo dõi toàn thời gian
                      </span>
                    ) : row.shifts > 0 ? (
                      <span className="text-emerald-700 text-xs font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Đang hoạt động tích cực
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

      {/* Detailed Shifts List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              <span>Chi tiết các lượt tăng ca &amp; điểm danh trong kỳ ({filteredItems.length} bản ghi)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Bấm vào hàng để nhảy nhanh đến biểu mẫu ngày tương ứng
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
                  <th className="py-3 px-4 min-w-[160px]">Thành viên</th>
                  <th className="py-3 px-3 w-28 text-center">Loại ngày</th>
                  <th className="py-3 px-3 text-right w-24">Số giờ</th>
                  <th className="py-3 px-3 text-right w-24">Giờ quy đổi</th>
                  <th className="py-3 px-4 min-w-[240px]">Nội dung / Lý do tăng ca</th>
                  <th className="py-3 px-4 min-w-[140px]">Ghi chú</th>
                  <th className="py-3 px-3 w-24 text-center">Nguồn</th>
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
                    <td className="py-3 px-3 text-right font-mono font-bold">
                      {item.isLeave ? (
                        <span className="text-rose-600 font-bold">Nghỉ</span>
                      ) : item.isFullTime ? (
                        <span className="text-indigo-700 font-bold">Full time</span>
                      ) : (
                        <span className="text-emerald-700">{formatHours(item.hours)}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-blue-700">
                      {item.isLeave || item.isFullTime ? '—' : formatHours(item.weightedHours)}
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-pre-line max-w-sm truncate">
                      {item.content}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {item.notes || '—'}
                    </td>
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
