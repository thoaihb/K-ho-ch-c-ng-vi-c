import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CalendarDays,
  Clock,
  FileSpreadsheet,
  FileText,
  Filter,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  AuditAction,
  AuditTargetType,
  MachineProject,
  OVERTIME_DAY_TYPES,
  OVERTIME_MULTIPLIERS,
  OvertimeDayType,
  OvertimeEntry,
  OvertimeFilter,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  DailyOvertimeReport,
  createEmptyDailyReport,
  encodeOvertimeNotes,
  getEffectiveMemberHours,
  isBuiVanThoai,
} from '../types/overtimeReport';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { buildDailyReportsFromEntries } from '../services/supabaseSync';
import {
  calculateWeightedHours,
  computeOvertimeStats,
  createOvertimeId,
  filterOvertimeEntries,
  formatHours,
  formatMonthVi,
  getMonthKey,
  getOvertimeMultiplier,
  roundHours,
} from '../utils/overtime';
import { getTodayIsoDate } from '../utils/workplan';
import { formatDisplayDate } from '../utils/dateFormat';
import { calculateElapsedHours, computeDayReportMeta } from '../utils/lunarDate';
import { canManageOvertime, isUserAdmin } from '../utils/rbac';
import { DailyOvertimeSheetView } from './DailyOvertimeSheetView';
import { MemberAvatar } from './MemberAvatar';
import { OvertimeCalendarMatrix } from './OvertimeCalendarMatrix';
import { OvertimeStatsDashboard } from './OvertimeStatsDashboard';

export type OvertimeTabKey = 'daily_sheet' | 'calendar_matrix' | 'stats' | 'all_entries';

interface OvertimeViewProps {
  entries: OvertimeEntry[];
  members: TeamMember[];
  machines?: MachineProject[];
  tasks?: WorkTask[];
  currentUser?: TeamMember | null;
  isSupabaseConnected?: boolean;
  isLoadingOlderYears?: boolean;
  hasLoadedAllYears?: boolean;
  onLoadYearData?: (target: number | 'all') => void;
  onAddEntry: (data: Omit<OvertimeEntry, 'id' | 'createdAt'>) => void;
  onUpdateEntry: (
    id: string,
    data: Omit<OvertimeEntry, 'id' | 'createdAt'>
  ) => void;
  onDeleteEntry: (id: string) => void;
  onSaveBatch?: (entries: OvertimeEntry[]) => Promise<void>;
  onDeleteBatch?: (ids: string[]) => Promise<void>;
  onAuditLog?: (
    action: AuditAction,
    targetType: AuditTargetType,
    targetId: string,
    targetName: string,
    details: string
  ) => void;
}

const DAILY_REPORTS_STORAGE_KEY = 'auto1_daily_overtime_reports_v1';

function loadDailyReportsFromStorage(): Record<string, DailyOvertimeReport> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DAILY_REPORTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, DailyOvertimeReport>)
      : {};
  } catch {
    return {};
  }
}

function saveDailyReportsToStorage(reports: Record<string, DailyOvertimeReport>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DAILY_REPORTS_STORAGE_KEY, JSON.stringify(reports));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function OvertimeView({
  entries,
  members,
  machines = [],
  tasks = [],
  currentUser,
  isSupabaseConnected = false,
  isLoadingOlderYears = false,
  hasLoadedAllYears = false,
  onLoadYearData,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onSaveBatch,
  onDeleteBatch,
  onAuditLog,
}: OvertimeViewProps) {
  // Active Tab
  const [activeTab, setActiveTab] = useState<OvertimeTabKey>('daily_sheet');

  // Currently focused date for the daily report (defaults to today)
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    return getTodayIsoDate();
  });

  // Daily reports dictionary (keyed by YYYY-MM-DD)
  // Ưu tiên nạp và đồng bộ trực tiếp từ các bản ghi Supabase (overtime_entries), kết hợp cache nội bộ cho các ngày 0h
  const [dailyReports, setDailyReports] = useState<Record<string, DailyOvertimeReport>>(() => {
    const cached = loadDailyReportsFromStorage();
    if (entries.length > 0) {
      return {
        ...cached,
        ...buildDailyReportsFromEntries(entries, members),
      };
    }
    return cached;
  });

  // Tự động đồng bộ cấu trúc DailyOvertimeReport khi danh sách entries từ Supabase cập nhật (Realtime / Fetch)
  useEffect(() => {
    if (entries.length > 0) {
      const fromEntries = buildDailyReportsFromEntries(entries, members);
      setDailyReports((prev) => {
        const merged = {
          ...prev,
          ...fromEntries,
        };
        saveDailyReportsToStorage(merged);
        return merged;
      });
    }
  }, [entries, members]);

  // Handler for saving a daily report
  const handleSaveDailyReport = async (report: DailyOvertimeReport): Promise<void> => {
    // 1. Kiểm tra validation: chỉ chặn nếu giờ công vượt quá 24h hoặc không hợp lệ; cho phép 0h (Hành chính / Full time / chưa nhập giờ kết thúc)
    const invalidOverMax = report.members.find((m) => {
      if (m.isLeave || !m.isAttending) return false;
      const h = getEffectiveMemberHours(m);
      return !Number.isFinite(h) || h < 0 || h > 24;
    });

    if (invalidOverMax) {
      throw new Error(
        `Số giờ tăng ca của ${invalidOverMax.memberName} không hợp lệ (tối đa 24 giờ)`
      );
    }

    // 2. Cập nhật state giao diện tức thời & lưu cache cục bộ (giữ nguyên trạng thái ngày kể cả khi mọi nhân sự đều 0h)
    const nextReports = {
      ...dailyReports,
      [report.date]: report,
    };
    setDailyReports(nextReports);
    saveDailyReportsToStorage(nextReports);

    // 3. Chuẩn bị danh sách bản ghi OvertimeEntry:
    // Đính kèm report.members làm allDayMembers để mã hoá snapshot trạng thái toàn bộ nhân viên (kể cả nghỉ, hành chính, 0h)
    const entriesToSave: OvertimeEntry[] = report.members.map((mItem) => {
      const existingEntry = entries.find(
        (e) => e.date === report.date && e.memberId === mItem.memberId
      );
      const effectiveHours = getEffectiveMemberHours(mItem);
      const encodedNotes = encodeOvertimeNotes(mItem, report.members);

      return {
        id: existingEntry?.id || `ot-${report.date}-${mItem.memberId}`,
        date: report.date,
        memberId: mItem.memberId,
        hours: Number(effectiveHours.toFixed(2)),
        dayType: report.dayType,
        content: report.reason || (mItem.isLeave ? 'Báo nghỉ' : 'Báo cáo tăng ca ngày'),
        notes: encodedNotes,
        createdAt: existingEntry?.createdAt || getTodayIsoDate(),
      };
    });

    // 4. Lọc chỉ lấy các bản ghi có hours > 0 và <= 24 gửi lên bảng overtime_entries Supabase
    // Bỏ qua an toàn giá trị 0h (trường hợp Bùi Văn Thoại Full time / Hành chính hoặc nhân sự chưa nhập giờ kết thúc) để tuân thủ CHECK (hours > 0)
    const validEntriesToSave = entriesToSave.filter(
      (e) => Boolean(e.memberId?.trim()) && Number.isFinite(e.hours) && e.hours > 0 && e.hours <= 24
    );

    // Xóa các bản ghi cũ của ngày này nếu thành viên đó hiện tại không còn tăng ca (>0h) hoặc đã chuyển sang hành chính/nghỉ
    const validIds = new Set(validEntriesToSave.map((e) => e.id));
    const entriesToDelete = entries.filter(
      (e) => e.date === report.date && !validIds.has(e.id)
    );
    if (entriesToDelete.length > 0) {
      if (onDeleteBatch) {
        try {
          await onDeleteBatch(entriesToDelete.map((e) => e.id));
        } catch {
          // bỏ qua lỗi nếu bản ghi chưa tồn tại trên remote
        }
      } else {
        for (const oldEntry of entriesToDelete) {
          try {
            await onDeleteEntry(oldEntry.id);
          } catch {
            // bỏ qua lỗi nếu bản ghi chưa tồn tại trên remote
          }
        }
      }
    }

    // 5. Đồng bộ lên Supabase bằng Batch Upsert (chỉ chạy khi có ít nhất 1 dòng hours > 0)
    if (validEntriesToSave.length > 0) {
      if (onSaveBatch) {
        await onSaveBatch(validEntriesToSave);
      } else {
        for (const entry of validEntriesToSave) {
          const existingEntry = entries.find((e) => e.id === entry.id);
          if (existingEntry) {
            onUpdateEntry(entry.id, entry);
          } else {
            onAddEntry(entry);
          }
        }
      }
    }

    // 6. Ghi duy nhất 1 bản ghi Audit Log tổng hợp cho thao tác lưu bảng tăng ca ngày
    const activeMembers = report.members.filter(
      (m) => m.isAttending && !m.isLeave && getEffectiveMemberHours(m) > 0
    );
    const leaveMembers = report.members.filter((m) => m.isLeave);
    const totalHours = Math.round(
      activeMembers.reduce((sum, m) => sum + getEffectiveMemberHours(m), 0) * 100
    ) / 100;
    const memberSummary = activeMembers
      .map((m) => `${m.memberName} (${getEffectiveMemberHours(m)}h)`)
      .join(', ');
    const reasonText = report.reason?.trim() ? ` — Lý do: ${report.reason.trim()}` : '';
    const detailSummary = [
      `Lưu chấm công tăng ca ngày ${formatDisplayDate(report.date)}: ${activeMembers.length} người tăng ca (tổng ${totalHours}h), ${leaveMembers.length} người nghỉ`,
      memberSummary ? `Chi tiết: ${memberSummary}` : '',
    ]
      .filter(Boolean)
      .join('. ') + reasonText;

    onAuditLog?.(
      'update',
      'overtime',
      report.date,
      `Báo cáo tăng ca ngày ${formatDisplayDate(report.date)}`,
      detailSummary
    );
  };

  const isAdmin = isUserAdmin(currentUser);
  const canManage = canManageOvertime(currentUser);

  // State for manual Entry Form & Table tab
  const [manualDate, setManualDate] = useState(getTodayIsoDate());
  const [manualMemberId, setManualMemberId] = useState(() => {
    const matched = members.find(
      (m) =>
        m.id === currentUser?.id ||
        (currentUser?.username && m.username.toLowerCase() === currentUser.username.toLowerCase())
    );
    return matched?.id || currentUser?.id || members[0]?.id || '';
  });
  const [manualHoursInput, setManualHoursInput] = useState('2');
  const [manualDayType, setManualDayType] = useState<OvertimeDayType>('Ngày thường');
  const [manualContent, setManualContent] = useState('');
  const [manualNotes, setManualNotes] = useState('');
  const [manualErrors, setManualErrors] = useState<Record<string, string>>({});
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<OvertimeEntry | null>(null);

  const [filter, setFilter] = useState<OvertimeFilter>({
    memberId: 'all',
    month: '',
    search: '',
  });

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const entry of entries) {
      const m = getMonthKey(entry.date);
      if (m) set.add(m);
    }
    const currentMonth = getMonthKey(getTodayIsoDate());
    if (currentMonth) set.add(currentMonth);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const filteredEntries = useMemo(
    () => filterOvertimeEntries(entries, filter, members),
    [entries, filter, members]
  );

  const stats = useMemo(
    () => computeOvertimeStats(filteredEntries),
    [filteredEntries]
  );

  const parsedHours = Number(manualHoursInput);
  const previewWeightedHours =
    Number.isFinite(parsedHours) && parsedHours > 0
      ? calculateWeightedHours(parsedHours, manualDayType)
      : 0;

  const resetManualForm = () => {
    setManualDate(getTodayIsoDate());
    const matched = members.find(
      (m) =>
        m.id === currentUser?.id ||
        (currentUser?.username && m.username.toLowerCase() === currentUser.username.toLowerCase())
    );
    setManualMemberId(matched?.id || currentUser?.id || members[0]?.id || '');
    setManualHoursInput('2');
    setManualDayType('Ngày thường');
    setManualContent('');
    setManualNotes('');
    setManualErrors({});
    setEditingEntryId(null);
  };

  const handleStartEdit = (entry: OvertimeEntry) => {
    setEditingEntryId(entry.id);
    setManualDate(entry.date);
    setManualMemberId(entry.memberId);
    setManualHoursInput(String(entry.hours));
    setManualDayType(entry.dayType);
    setManualContent(entry.content);
    setManualNotes(entry.notes);
    setManualErrors({});
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    const h = Number(manualHoursInput);

    if (!manualDate) {
      nextErrors.date = 'Vui lòng chọn ngày tăng ca.';
    }
    if (!manualMemberId) {
      nextErrors.memberId = 'Vui lòng chọn người thực hiện.';
    }
    if (!Number.isFinite(h) || h <= 0 || h > 24) {
      nextErrors.hours = 'Số giờ tăng ca phải lớn hơn 0 và không quá 24 giờ';
    }
    if (!manualContent.trim()) {
      nextErrors.content = 'Vui lòng nhập nội dung công việc tăng ca.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setManualErrors(nextErrors);
      return;
    }

    const payload = {
      date: manualDate,
      memberId: manualMemberId,
      hours: roundHours(h),
      dayType: manualDayType,
      content: manualContent.trim(),
      notes: manualNotes.trim(),
    };

    if (editingEntryId) {
      onUpdateEntry(editingEntryId, payload);
    } else {
      onAddEntry(payload);
    }
    resetManualForm();
  };

  const hasActiveFilter =
    filter.memberId !== 'all' ||
    filter.month !== '' ||
    filter.search.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* Top Header Tabs Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-2 sm:p-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Tab 1: Daily Sheet View (Biểu mẫu chuẩn) */}
          <button
            type="button"
            onClick={() => setActiveTab('daily_sheet')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'daily_sheet'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Chấm công theo Ngày (Biểu mẫu)</span>
          </button>

          {/* Tab 2: Monthly Calendar Matrix */}
          <button
            type="button"
            onClick={() => setActiveTab('calendar_matrix')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'calendar_matrix'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            <span>Lịch tăng ca (Ma trận tháng)</span>
          </button>

          {/* Tab 3: Statistics Dashboard */}
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'stats'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Thống kê &amp; Tổng hợp</span>
          </button>

          {/* Tab 4: Manual / Direct Entries list */}
          <button
            type="button"
            onClick={() => setActiveTab('all_entries')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all inline-flex items-center gap-2 cursor-pointer ${
              activeTab === 'all_entries'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Danh sách bản ghi ({entries.length})</span>
          </button>
        </div>

        {/* Status indicator & lazy year loader */}
        <div className="flex flex-wrap items-center gap-2 pr-1 text-xs text-slate-500 font-medium">
          {isSupabaseConnected && onLoadYearData && !hasLoadedAllYears && (
            <button
              type="button"
              disabled={isLoadingOlderYears}
              onClick={() => onLoadYearData('all')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>
                {isLoadingOlderYears
                  ? 'Đang tải năm cũ...'
                  : 'Tải dữ liệu năm cũ'}
              </span>
            </button>
          )}
          <div className="hidden md:flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Hệ thống Tăng ca TỰ ĐỘNG HOÁ</span>
          </div>
        </div>
      </div>

      {/* TAB 1: DAILY OVERTIME SHEET VIEW */}
      {activeTab === 'daily_sheet' && (
        <DailyOvertimeSheetView
          currentDate={selectedDate}
          onDateChange={setSelectedDate}
          members={members}
          machines={machines}
          tasks={tasks}
          reports={dailyReports}
          onSaveReport={handleSaveDailyReport}
          currentUser={currentUser}
          onAuditLog={onAuditLog}
        />
      )}

      {/* TAB 2: CALENDAR MATRIX VIEW */}
      {activeTab === 'calendar_matrix' && (
        <OvertimeCalendarMatrix
          members={members}
          reports={dailyReports}
          entries={entries}
          currentDate={selectedDate}
          onSelectDate={setSelectedDate}
          onSwitchToDailyView={() => setActiveTab('daily_sheet')}
        />
      )}

      {/* TAB 3: STATS DASHBOARD */}
      {activeTab === 'stats' && (
        <OvertimeStatsDashboard
          members={members}
          reports={dailyReports}
          entries={entries}
          currentDate={selectedDate}
          onSelectDate={setSelectedDate}
          onSwitchToDailyView={() => setActiveTab('daily_sheet')}
        />
      )}

      {/* TAB 4: MANUAL DIRECT ENTRIES CRUD (LEGACY & INDIVIDUAL OVERTIME) */}
      {activeTab === 'all_entries' && (
        <div className="space-y-5">
          {/* 4 Soft Gradient Tiered Overtime KPI Cards */}
          <section
            aria-label="Thống kê giờ tăng ca"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
          >
            {/* Thẻ 1 – Tổng số lượt */}
            <div className="bg-gradient-to-br from-slate-50 to-indigo-50/70 border border-indigo-200/70 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-600">Tổng số lượt</p>
                <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900">
                  {stats.count}
                </p>
                <p className="mt-1.5 text-xs text-slate-500 font-medium">
                  {hasActiveFilter ? 'Theo bộ lọc hiện tại' : 'Toàn bộ bản ghi'}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-100/80 border border-indigo-200/60 text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
                <Users className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            {/* Thẻ 2 – Tổng giờ thực tế */}
            <div className="bg-gradient-to-br from-blue-50/90 to-sky-50/80 border border-blue-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-blue-700">Tổng giờ thực tế</p>
                <p
                  data-testid="overtime-total-hours"
                  className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-blue-700"
                >
                  {formatHours(stats.totalHours)}
                </p>
                <p className="mt-1.5 text-xs font-mono tabular-nums text-blue-600/90 font-medium">
                  Thường: {formatHours(stats.regularHours)}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-100/80 border border-blue-200/70 text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            {/* Thẻ 3 – Cuối tuần & Ngày lễ */}
            <div className="bg-gradient-to-br from-amber-50/90 to-orange-50/70 border border-amber-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-amber-700">
                  Cuối tuần &amp; Ngày lễ
                </p>
                <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-700">
                  {formatHours(stats.weekendHours + stats.holidayHours)}
                </p>
                <p className="mt-1.5 text-xs font-mono tabular-nums text-amber-600/90 font-medium">
                  CT: {formatHours(stats.weekendHours)} · Lễ: {formatHours(stats.holidayHours)}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-100/80 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0 shadow-xs">
                <CalendarDays className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>

            {/* Thẻ 4 – Tổng giờ quy đổi */}
            <div className="bg-gradient-to-br from-emerald-50/90 to-teal-50/70 border border-emerald-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold text-emerald-700">
                  Tổng giờ quy đổi
                </p>
                <p
                  data-testid="overtime-weighted-hours"
                  className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700"
                >
                  {formatHours(stats.totalWeightedHours)}
                </p>
                <p className="mt-1.5 text-xs text-emerald-600/90 font-medium">
                  Hệ số 1.5x / 2.0x / 3.0x
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-100/80 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
                <TrendingUp className="w-5 h-5" aria-hidden="true" />
              </div>
            </div>
          </section>

          {/* Inline Add / Edit Overtime Form */}
          <section
            aria-label={
              editingEntryId
                ? 'Chỉnh sửa bản ghi tăng ca'
                : 'Ghi nhận giờ tăng ca mới'
            }
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">
                {editingEntryId
                  ? 'Chỉnh sửa bản ghi tăng ca'
                  : 'Ghi nhận giờ tăng ca mới (Thủ công)'}
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                Quy đổi dự kiến:{' '}
                <strong className="text-blue-700">
                  {formatHours(previewWeightedHours)}
                </strong>{' '}
                ({getOvertimeMultiplier(manualDayType)}x)
              </span>
            </div>

            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label
                    htmlFor="ot-date"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Ngày tăng ca <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="ot-date"
                    type="date"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  />
                  {manualErrors.date && (
                    <p className="mt-1 text-xs text-red-600">{manualErrors.date}</p>
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between mb-1 gap-1">
                    <label
                      htmlFor="ot-member"
                      className="block text-xs font-semibold text-slate-700 whitespace-nowrap"
                    >
                      Người thực hiện <span className="text-red-600">*</span>
                    </label>
                    {!canManage && (
                      <span className="text-[11px] text-slate-500 font-normal">
                        🔒 Bạn chưa được cấp quyền thay đổi người đảm nhận
                      </span>
                    )}
                  </div>
                  <select
                    id="ot-member"
                    disabled={!canManage}
                    value={manualMemberId}
                    onChange={(e) => {
                      if (!canManage) return;
                      setManualMemberId(e.target.value);
                    }}
                    className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                  >
                    <option value="">-- Chọn thành viên --</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  {manualErrors.memberId && (
                    <p className="mt-1 text-xs text-red-600">{manualErrors.memberId}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="ot-hours"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Số giờ (giờ) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="ot-hours"
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="24"
                    placeholder="1.5"
                    value={manualHoursInput}
                    onChange={(e) => setManualHoursInput(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  />
                  <p className="mt-1 text-[10px] text-slate-500">
                    * Ca &ge; 3.5h đã trừ 0.5h ăn tối (VD: 3.5h &rarr; 3h).
                  </p>
                  {manualErrors.hours && (
                    <p className="mt-0.5 text-xs text-red-600">{manualErrors.hours}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="ot-day-type"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Loại ngày <span className="text-red-600">*</span>
                  </label>
                  <select
                    id="ot-day-type"
                    value={manualDayType}
                    onChange={(e) => setManualDayType(e.target.value as OvertimeDayType)}
                    className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  >
                    {OVERTIME_DAY_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type} ({OVERTIME_MULTIPLIERS[type]}x)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="ot-content"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nội dung công việc tăng ca <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="ot-content"
                    rows={2}
                    placeholder="Ví dụ: Chạy thử liên động PLC S7-1500 sau giờ hành chính"
                    value={manualContent}
                    onChange={(e) => setManualContent(e.target.value)}
                    className="w-full min-h-[60px] px-3 py-2 text-sm leading-relaxed bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 resize-y whitespace-pre-wrap focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  />
                  {manualErrors.content && (
                    <p className="mt-1 text-xs text-red-600">{manualErrors.content}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="ot-notes"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Ghi chú
                  </label>
                  <input
                    id="ot-notes"
                    type="text"
                    placeholder="Thông tin ca trực, kết quả nghiệm thu hoặc hỗ trợ..."
                    value={manualNotes}
                    onChange={(e) => setManualNotes(e.target.value)}
                    className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                {editingEntryId && (
                  <button
                    type="button"
                    onClick={resetManualForm}
                    className="px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Hủy sửa
                  </button>
                )}
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>{editingEntryId ? 'Cập nhật tăng ca' : 'Lưu tăng ca'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Filter Toolbar */}
          <section
            aria-label="Bộ lọc báo giờ tăng ca"
            className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-2xs"
          >
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="ot-filter-member"
                  className="text-xs font-medium text-slate-600 whitespace-nowrap"
                >
                  Người thực hiện:
                </label>
                <select
                  id="ot-filter-member"
                  value={filter.memberId}
                  onChange={(e) =>
                    setFilter((prev) => ({ ...prev, memberId: e.target.value }))
                  }
                  className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                >
                  <option value="all">Tất cả thành viên</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label
                  htmlFor="ot-filter-month"
                  className="text-xs font-medium text-slate-600 whitespace-nowrap"
                >
                  Tháng:
                </label>
                <select
                  id="ot-filter-month"
                  value={filter.month}
                  onChange={(e) =>
                    setFilter((prev) => ({ ...prev, month: e.target.value }))
                  }
                  className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                >
                  <option value="">Tất cả các tháng</option>
                  {availableMonths.map((monthKey) => (
                    <option key={monthKey} value={monthKey}>
                      {formatMonthVi(monthKey)}
                    </option>
                  ))}
                </select>

                {isSupabaseConnected && onLoadYearData && !hasLoadedAllYears && (
                  <button
                    type="button"
                    disabled={isLoadingOlderYears}
                    onClick={() => onLoadYearData('all')}
                    className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isLoadingOlderYears ? 'Đang tải...' : '+ Năm cũ'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 sm:w-64 sm:flex-initial">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Tìm kiếm nội dung tăng ca"
                  placeholder="Tìm nội dung, ghi chú..."
                  value={filter.search}
                  onChange={(e) =>
                    setFilter((prev) => ({ ...prev, search: e.target.value }))
                  }
                  className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
              </div>

              <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                Hiển thị {filteredEntries.length}/{entries.length}
              </span>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() =>
                    setFilter({ memberId: 'all', month: '', search: '' })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Xóa bộ lọc</span>
                </button>
              )}
            </div>
          </section>

          {/* Table */}
          {filteredEntries.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl px-6 py-12 text-center">
              <h3 className="text-base font-semibold text-slate-900">
                {entries.length > 0
                  ? 'Không có bản ghi tăng ca phù hợp'
                  : 'Chưa có dữ liệu báo giờ tăng ca'}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {entries.length > 0
                  ? 'Thử thay đổi bộ lọc thành viên, tháng hoặc từ khóa tìm kiếm.'
                  : 'Sử dụng biểu mẫu phía trên hoặc chuyển sang tab "Chấm công theo Ngày" để ghi nhận.'}
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-sm">
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="bg-slate-100/80 border-b border-slate-200/90 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                      <th scope="col" className="py-3.5 px-4 text-center w-12">
                        STT
                      </th>
                      <th scope="col" className="py-3.5 px-4 w-28 whitespace-nowrap">
                        Ngày tăng ca
                      </th>
                      <th scope="col" className="py-3.5 px-4 w-44">
                        Người thực hiện
                      </th>
                      <th scope="col" className="py-3.5 px-4 w-36 whitespace-nowrap">
                        Loại ngày
                      </th>
                      <th
                        scope="col"
                        className="py-3.5 px-4 text-right w-24 whitespace-nowrap"
                      >
                        Số giờ
                      </th>
                      <th
                        scope="col"
                        className="py-3.5 px-4 text-right w-28 whitespace-nowrap"
                      >
                        Giờ quy đổi
                      </th>
                      <th scope="col" className="py-3.5 px-4 min-w-[200px]">
                        Nội dung công việc tăng ca
                      </th>
                      <th scope="col" className="py-3.5 px-4 min-w-[160px]">
                        Ghi chú
                      </th>
                      <th scope="col" className="py-3.5 px-4 text-right w-20">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80">
                    {filteredEntries.map((entry, idx) => {
                      const member = memberMap.get(entry.memberId);
                      const multiplier = getOvertimeMultiplier(entry.dayType);
                      const weighted = calculateWeightedHours(
                        entry.hours,
                        entry.dayType
                      );

                      return (
                        <tr
                          key={entry.id}
                          className="align-top hover:bg-blue-50/30 transition-colors"
                        >
                          <td className="py-3.5 px-4 text-center font-mono tabular-nums text-xs font-semibold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                            {formatDisplayDate(entry.date)}
                          </td>
                          <td className="py-3.5 px-3">
                            {member ? (
                              <div className="flex items-center gap-2 min-w-0">
                                <MemberAvatar
                                  member={member}
                                  size="xs"
                                  ringClassName="ring-1 ring-slate-200"
                                />
                                <div className="min-w-0">
                                  <div className="font-medium text-slate-900 truncate">
                                    {member.name}
                                  </div>
                                  <div className="text-xs text-slate-500 truncate">
                                    {member.role}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                Không xác định
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap text-xs">
                            <span
                              className={`font-medium ${
                                entry.dayType === 'Ngày lễ'
                                  ? 'text-red-700'
                                  : entry.dayType === 'Cuối tuần'
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                              }`}
                            >
                              {entry.dayType}
                            </span>
                            <span className="ml-1.5 font-mono text-slate-400">
                              · {multiplier}x
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                            {formatHours(entry.hours)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-blue-700 whitespace-nowrap">
                            {formatHours(weighted)}
                          </td>
                          <td className="py-3.5 px-3 text-slate-800 text-xs leading-relaxed whitespace-pre-line">
                            {entry.content}
                          </td>
                          <td className="py-3.5 px-3 text-slate-600 text-xs leading-relaxed whitespace-pre-line">
                            {entry.notes || '—'}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(entry)}
                                aria-label={`Sửa tăng ca "${entry.content}"`}
                                className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingEntry(entry)}
                                aria-label={`Xóa tăng ca "${entry.content}"`}
                                className="p-2 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Delete Confirmation Modal */}
          {deletingEntry && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="ot-delete-title"
            >
              <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                  <h2
                    id="ot-delete-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Xác nhận xóa bản ghi tăng ca
                  </h2>
                  <button
                    type="button"
                    onClick={() => setDeletingEntry(null)}
                    aria-label="Đóng xác nhận xóa tăng ca"
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                <div className="p-6 space-y-2">
                  <p className="text-sm text-slate-700">
                    Bạn có chắc chắn muốn xóa bản ghi giờ tăng ca này không?
                  </p>
                  <p className="text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    {formatDisplayDate(deletingEntry.date)} —{' '}
                    {formatHours(deletingEntry.hours)} ({deletingEntry.content})
                  </p>
                </div>

                <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setDeletingEntry(null)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteEntry(deletingEntry.id);
                      if (editingEntryId === deletingEntry.id) {
                        resetManualForm();
                      }
                      setDeletingEntry(null);
                    }}
                    className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                  >
                    Xác nhận xóa
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
