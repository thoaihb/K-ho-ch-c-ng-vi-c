import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileSpreadsheet,
  FolderKanban,
  LayoutGrid,
  Loader2,
  Presentation,
  Printer,
  RotateCcw,
  Star,
  Table2,
  Timer,
  Wrench,
  X,
} from 'lucide-react';
import {
  IncidentEntry,
  MachineProject,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../../types/workplan';
import { formatDisplayDate } from '../../utils/dateFormat';
import {
  findMachineForRecord,
  getProductionLineBadgeClass,
} from '../../utils/machines';
import {
  loadPinnedMachineIds,
  togglePinnedMachineId,
} from '../../utils/machineSelector';
import {
  PeriodChartImages,
  captureReportElementAsPng,
  exportDailyReportPptx,
  exportPeriodReportExcelWithCharts,
  exportPeriodReportPptxWithCharts,
  waitForChartsPaint,
} from '../../utils/periodReportExport';
import { getIncidentSeverity } from '../../utils/operations';
import {
  DEFAULT_REPORT_FILTERS,
  ProjectProgressCardData,
  ReportSharedFilters,
  ReportTabMode,
  ReportTaskStatusFilter,
  ReportTeamGroupFilter,
  buildDailyReportData,
  buildPeriodReportData,
  buildProjectProgressData,
  buildZaloSummaryText,
  exportProgressReportExcel,
  formatDailyCompletedBadge,
  formatTaskTimelinessBadgeText,
  getDailyInProgressPriority,
  getMonthRange,
  getTodayVietnamIsoDate,
  getWeekRangeForDate,
  shiftIsoDate,
  shiftMonthIso,
} from '../../utils/progressReports';
import { canEditTask, getTaskAssignees } from '../../utils/rbac';
import { clampProgress } from '../../utils/workplan';
import { MemberAvatar } from '../MemberAvatar';
import { ProjectProgressDrawer } from './ProjectProgressDrawer';
import { SmartProjectSelector } from './SmartProjectSelector';

interface ReportsHubViewProps {
  tasks: WorkTask[];
  members: TeamMember[];
  machines: MachineProject[];
  overtimeEntries: OvertimeEntry[];
  materials: MaterialItem[];
  incidents: IncidentEntry[];
  currentUser?: TeamMember | null;
  onEditTask?: (task: WorkTask) => void;
  onUpdateTaskStatus?: (taskId: string, status: WorkTask['status']) => Promise<void> | void;
  onUpdateTaskProgress?: (taskId: string, progress: number) => Promise<void> | void;
  onOpenMachineDetail?: (machine: MachineProject) => void;
}

const REPORT_TABS: ReadonlyArray<{
  id: ReportTabMode;
  label: string;
  shortLabel: string;
  icon: typeof Calendar;
}> = [
  { id: 'daily', label: 'Báo cáo Hàng ngày', shortLabel: 'Hàng ngày', icon: Calendar },
  { id: 'weekly', label: 'Báo cáo Hàng tuần', shortLabel: 'Hàng tuần', icon: CalendarRange },
  { id: 'monthly', label: 'Báo cáo Hàng tháng', shortLabel: 'Hàng tháng', icon: CalendarDays },
  { id: 'project', label: 'Tiến độ theo Dự án', shortLabel: 'Theo Dự án', icon: FolderKanban },
];

function getTimelinessClasses(
  tone: 'emerald' | 'rose' | 'amber' | 'blue' | 'slate'
): string {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'rose':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'amber':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'blue':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    default:
      return 'bg-slate-50 text-slate-600 border-slate-200';
  }
}

function getStageCellStyle(progress: number): string {
  if (progress >= 100) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (progress >= 50) return 'bg-blue-100 text-blue-800 border-blue-200';
  if (progress > 0) return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-slate-100 text-slate-400 border-slate-200';
}

function getMachineBadgeClass(status: MachineProject['status']): string {
  switch (status) {
    case 'Đã bàn giao':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Chạy thử FAT/SAT':
      return 'bg-violet-50 text-violet-700 border-violet-200';
    case 'Huỷ bỏ':
      return 'bg-red-50 text-red-700 border-red-200';
    default:
      return 'bg-blue-50 text-blue-700 border-blue-200';
  }
}

export function ReportsHubView({
  tasks,
  members,
  machines,
  overtimeEntries,
  materials,
  incidents,
  currentUser,
  onEditTask,
  onUpdateTaskStatus,
  onUpdateTaskProgress,
  onOpenMachineDetail,
}: ReportsHubViewProps) {
  const todayIso = useMemo(() => getTodayVietnamIsoDate(), []);
  const [activeTab, setActiveTab] = useState<ReportTabMode>('daily');
  const [draftProgressMap, setDraftProgressMap] = useState<Record<string, number>>({});
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);

  // Date cursors
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedWeekAnchor, setSelectedWeekAnchor] = useState<string>(todayIso);
  const [selectedMonthIso, setSelectedMonthIso] = useState<string>(todayIso.slice(0, 7));

  // Shared filters
  const [filters, setFilters] = useState<ReportSharedFilters>(DEFAULT_REPORT_FILTERS);
  const [projectViewMode, setProjectViewMode] = useState<'cards' | 'matrix'>('cards');

  // Pinned projects (synced with user localStorage)
  const [pinnedIds, setPinnedIds] = useState<string[]>(() =>
    loadPinnedMachineIds(
      typeof window !== 'undefined' ? window.localStorage : null,
      currentUser?.id
    )
  );
  useEffect(() => {
    setPinnedIds(
      loadPinnedMachineIds(
        typeof window !== 'undefined' ? window.localStorage : null,
        currentUser?.id
      )
    );
  }, [currentUser?.id]);

  const handleTogglePin = (machineId: string) => {
    const next = togglePinnedMachineId(window.localStorage, currentUser?.id, machineId);
    setPinnedIds(next);
  };

  // Drawer for Project Detail
  const [drawerMachineId, setDrawerMachineId] = useState<string | null>(null);

  // Export & clipboard state
  const [zaloCopied, setZaloCopied] = useState(false);
  const [clipboardFallbackText, setClipboardFallbackText] = useState<string | null>(null);
  const [dailyIncludeAssignee, setDailyIncludeAssignee] = useState(false);
  const [includeAssignee, setIncludeAssignee] = useState(true);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPptx, setIsExportingPptx] = useState(false);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);

  // Refs for crisp Weekly/Monthly chart captures into Excel & PowerPoint
  const kpiRowRef = useRef<HTMLElement | null>(null);
  const plannedChartRef = useRef<HTMLDivElement | null>(null);
  const donutChartRef = useRef<HTMLDivElement | null>(null);
  const memberChartRef = useRef<HTMLDivElement | null>(null);

  const showToast = (message: string, isError = false) => {
    setToast({ message, isError });
    window.setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    const cleanup = () => document.body.classList.remove('printing-progress-hub');
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const weekRange = useMemo(
    () => getWeekRangeForDate(selectedWeekAnchor),
    [selectedWeekAnchor]
  );
  const monthRange = useMemo(
    () => getMonthRange(selectedMonthIso),
    [selectedMonthIso]
  );

  // Computed data sets
  const dailyData = useMemo(
    () =>
      buildDailyReportData({
        dateIso: selectedDate,
        tasks,
        machines,
        incidents,
        overtimeEntries,
        filters,
        todayIso,
      }),
    [selectedDate, tasks, machines, incidents, overtimeEntries, filters, todayIso]
  );

  const weeklyData = useMemo(
    () =>
      buildPeriodReportData({
        mode: 'weekly',
        startIso: weekRange.startIso,
        endIso: weekRange.endIso,
        label: weekRange.label,
        tasks,
        machines,
        incidents,
        overtimeEntries,
        members,
        filters,
        todayIso,
      }),
    [weekRange, tasks, machines, incidents, overtimeEntries, members, filters, todayIso]
  );

  const monthlyData = useMemo(
    () =>
      buildPeriodReportData({
        mode: 'monthly',
        startIso: monthRange.startIso,
        endIso: monthRange.endIso,
        label: monthRange.label,
        tasks,
        machines,
        incidents,
        overtimeEntries,
        members,
        filters,
        todayIso,
      }),
    [monthRange, tasks, machines, incidents, overtimeEntries, members, filters, todayIso]
  );

  const projectRows = useMemo(
    () =>
      buildProjectProgressData({
        machines,
        tasks,
        incidents,
        materials,
        members,
        filters,
        todayIso,
      }),
    [machines, tasks, incidents, materials, members, filters, todayIso]
  );

  const drawerProject: ProjectProgressCardData | null = useMemo(
    () =>
      drawerMachineId
        ? projectRows.find((p) => p.machine.id === drawerMachineId) ?? null
        : null,
    [drawerMachineId, projectRows]
  );

  const hasActiveFilters =
    filters.teamGroup !== 'all' ||
    filters.assigneeId !== 'all' ||
    filters.status !== 'all' ||
    filters.projectId !== 'all';

  const activePeriodData = activeTab === 'weekly' ? weeklyData : monthlyData;
  const activePeriodTitle = useMemo(() => {
    if (activeTab === 'daily') return `Báo cáo Ngày ${formatDisplayDate(selectedDate)}`;
    if (activeTab === 'weekly') return `Báo cáo ${weekRange.label}`;
    if (activeTab === 'monthly') return `Báo cáo ${monthRange.label}`;
    return `Tiến độ theo Dự án (${formatDisplayDate(todayIso)})`;
  }, [activeTab, selectedDate, weekRange.label, monthRange.label, todayIso]);

  // Export Handlers
  const activeIncludeAssignee =
    activeTab === 'daily' ? dailyIncludeAssignee : includeAssignee;

  const handleSetActiveIncludeAssignee = (checked: boolean) => {
    if (activeTab === 'daily') {
      setDailyIncludeAssignee(checked);
    } else {
      setIncludeAssignee(checked);
    }
  };

  const handleCopyZalo = async () => {
    const text = buildZaloSummaryText({
      mode: activeTab,
      daily: dailyData,
      period: activePeriodData,
      projects: projectRows,
      members,
      machines,
      filters,
      todayIso,
      includeAssignee: activeIncludeAssignee,
    });
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setZaloCopied(true);
        showToast('Đã copy báo cáo gọn gàng để dán vào Zalo!');
        window.setTimeout(() => setZaloCopied(false), 2400);
        return;
      }
      setClipboardFallbackText(text);
    } catch {
      setClipboardFallbackText(text);
    }
  };

  const capturePeriodCharts = async (
    shouldIncludeMemberChart: boolean
  ): Promise<PeriodChartImages> => {
    await waitForChartsPaint(140);
    const [kpiRow, plannedVsCompleted, statusDonut, memberWorkload] =
      await Promise.all([
        captureReportElementAsPng(kpiRowRef.current),
        captureReportElementAsPng(plannedChartRef.current),
        captureReportElementAsPng(donutChartRef.current),
        shouldIncludeMemberChart
          ? captureReportElementAsPng(memberChartRef.current)
          : Promise.resolve(undefined),
      ]);
    return {
      kpiRow,
      plannedVsCompleted,
      statusDonut,
      memberWorkload,
    };
  };

  const handleExportExcel = async () => {
    if (isExportingExcel) return;
    setIsExportingExcel(true);
    try {
      if (activeTab === 'weekly' || activeTab === 'monthly') {
        const charts = await capturePeriodCharts(includeAssignee);
        const filename = await exportPeriodReportExcelWithCharts({
          period: activePeriodData,
          machines,
          members,
          filters,
          includeAssignee,
          charts,
          todayIso,
        });
        showToast(`Đã xuất file Excel kèm biểu đồ: ${filename}`);
        return;
      }
      const filename = await exportProgressReportExcel({
        mode: activeTab,
        daily: dailyData,
        period: activePeriodData,
        projects: projectRows,
        members,
        machines,
        filters,
        todayIso,
        includeAssignee: activeIncludeAssignee,
      });
      showToast(`Đã xuất file Excel: ${filename}`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xuất file Excel.',
        true
      );
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handlePrintPdf = () => {
    document.body.classList.add('printing-progress-hub');
    window.setTimeout(() => {
      window.print();
    }, 90);
  };

  const handleExportPeriodPptx = async () => {
    if (
      isExportingPptx ||
      (activeTab !== 'daily' && activeTab !== 'weekly' && activeTab !== 'monthly')
    ) {
      return;
    }
    setIsExportingPptx(true);
    try {
      if (activeTab === 'daily') {
        const filename = await exportDailyReportPptx({
          daily: dailyData,
          machines,
          members,
          filters,
          includeAssignee: dailyIncludeAssignee,
          todayIso,
        });
        showToast(`Đã xuất PowerPoint báo cáo ngày: ${filename}`);
        return;
      }
      const charts = await capturePeriodCharts(includeAssignee);
      const filename = await exportPeriodReportPptxWithCharts({
        period: activePeriodData,
        machines,
        members,
        filters,
        includeAssignee,
        charts,
        todayIso,
      });
      showToast(`Đã xuất PowerPoint kèm biểu đồ: ${filename}`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xuất file PowerPoint (.pptx).',
        true
      );
    } finally {
      setIsExportingPptx(false);
    }
  };

  const handleQuickCompleteTask = async (task: WorkTask) => {
    if (!onUpdateTaskStatus || completingTaskId) return;
    setCompletingTaskId(task.id);
    try {
      await onUpdateTaskStatus(task.id, 'Hoàn thành');
      setDraftProgressMap((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
      if (selectedDate !== todayIso) {
        setSelectedDate(todayIso);
      }
      showToast(`Đã tích hoàn thành 100%: "${task.mainContent}"`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không thể cập nhật hoàn thành công việc.',
        true
      );
    } finally {
      setCompletingTaskId(null);
    }
  };

  const commitQuickProgress = async (task: WorkTask, nextValue: number) => {
    if (!onUpdateTaskProgress) return;
    const clamped = clampProgress(nextValue);
    setDraftProgressMap((prev) => {
      const next = { ...prev };
      delete next[task.id];
      return next;
    });
    if (clamped === clampProgress(task.progress)) return;
    if (clamped >= 100 && onUpdateTaskStatus) {
      await handleQuickCompleteTask(task);
      return;
    }
    try {
      await onUpdateTaskProgress(task.id, clamped);
      showToast(`Đã cập nhật tiến độ ${clamped}% cho "${task.mainContent}"`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không thể cập nhật tiến độ công việc.',
        true
      );
    }
  };

  const renderTaskRow = (task: WorkTask, refDateIso: string) => {
    const machine = findMachineForRecord(machines, task.machineId, '');
    const assignees = getTaskAssignees(task, members);
    const badge = formatTaskTimelinessBadgeText(task, refDateIso);
    return (
      <tr
        key={task.id}
        className="hover:bg-slate-50/90 transition-colors border-b border-slate-100 last:border-b-0"
      >
        <td className="px-3 py-2.5 text-xs font-mono font-semibold text-slate-700 whitespace-nowrap">
          {machine ? (
            <button
              type="button"
              onClick={() => setDrawerMachineId(machine.id)}
              className="hover:text-blue-700 hover:underline cursor-pointer text-left"
              title={machine.name}
            >
              {machine.code}
            </button>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
        <td className="px-3 py-2.5 min-w-[200px]">
          <button
            type="button"
            onClick={() => onEditTask?.(task)}
            className="text-left group cursor-pointer"
          >
            <p className="text-xs sm:text-[13px] font-semibold text-slate-900 group-hover:text-blue-700 leading-snug">
              {task.mainContent}
            </p>
            {task.detailContent && (
              <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                {task.detailContent}
              </p>
            )}
          </button>
        </td>
        <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
          {assignees.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <MemberAvatar member={assignees[0]} size="xs" />
              <span className="truncate max-w-[130px]">
                {assignees.map((m) => m.name).join(', ')}
              </span>
            </div>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
        <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap tabular-nums">
          {task.targetDate ? formatDisplayDate(task.targetDate) : '—'}
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          <div className="flex items-center gap-2 min-w-[82px]">
            <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  task.status === 'Hoàn thành'
                    ? 'bg-emerald-500'
                    : badge.tone === 'rose'
                      ? 'bg-rose-500'
                      : 'bg-blue-500'
                }`}
                style={{ width: `${clampProgress(task.progress)}%` }}
              />
            </div>
            <span className="text-[11px] font-mono font-semibold text-slate-700 w-8 text-right">
              {clampProgress(task.progress)}%
            </span>
          </div>
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border ${getTimelinessClasses(badge.tone)}`}
          >
            {badge.label}
          </span>
        </td>
      </tr>
    );
  };

  return (
    <div id="progress-hub-print-root" className="space-y-5">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 no-print-chrome ${
            toast.isError
              ? 'bg-rose-600 text-white border-rose-700'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.isError ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Print-only Header */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-[#143A66] pb-3 mb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#143A66]">
            TỰ ĐỘNG HOÁ · AUTO 1 MANAGEMENT
          </p>
          <h1 className="text-xl font-extrabold text-slate-900">{activePeriodTitle}</h1>
        </div>
        <div className="text-right text-xs text-slate-600">
          <p>Ngày xuất: {formatDisplayDate(todayIso)}</p>
          <p>
            Nhóm: {filters.teamGroup === 'all' ? 'Tất cả' : filters.teamGroup} | Trạng thái:{' '}
            {filters.status === 'all' ? 'Tất cả' : filters.status}
          </p>
        </div>
      </div>

      {/* Top Bar: 4 Report Mode Tabs + Export Actions */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-3 sm:p-4 space-y-3.5 no-print-chrome">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* 4 Tabs */}
          <div
            role="tablist"
            aria-label="Chế độ báo cáo"
            className="flex flex-wrap items-center gap-1.5 bg-slate-100/90 p-1 rounded-xl border border-slate-200/70"
          >
            {REPORT_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  type="button"
                  onClick={() => {
                    if (tab.id === 'daily') {
                      setDailyIncludeAssignee(false);
                    }
                    setActiveTab(tab.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#143A66] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Export Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {(activeTab === 'daily' || activeTab === 'weekly' || activeTab === 'monthly') && (
              <label
                className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer select-none transition-colors whitespace-nowrap ${
                  activeIncludeAssignee
                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                    : 'bg-slate-50 text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
                title={
                  activeTab === 'daily'
                    ? 'Bật để hiển thị cột Người đảm nhận trên bảng, Copy Zalo, Excel và PowerPoint'
                    : 'Bật để xuất kèm cột Người đảm nhận và biểu đồ khối lượng theo thành viên'
                }
              >
                <input
                  type="checkbox"
                  checked={activeIncludeAssignee}
                  onChange={(e) => handleSetActiveIncludeAssignee(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#1E3A8A] cursor-pointer"
                />
                <span>Kèm người đảm nhận</span>
              </label>
            )}

            <button
              type="button"
              onClick={() => void handleCopyZalo()}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                zaloCopied
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                  : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200'
              }`}
            >
              {zaloCopied ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{zaloCopied ? 'Đã copy Zalo!' : 'Copy Zalo'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={isExportingExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isExportingExcel ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>
                {isExportingExcel
                  ? activeTab === 'weekly' || activeTab === 'monthly'
                    ? 'Đang tạo biểu đồ & xuất file...'
                    : 'Đang xuất Excel...'
                  : 'Xuất Excel'}
              </span>
            </button>

            {(activeTab === 'daily' || activeTab === 'weekly' || activeTab === 'monthly') && (
              <button
                type="button"
                onClick={() => void handleExportPeriodPptx()}
                disabled={isExportingPptx}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#1E3A8A] hover:bg-blue-900 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {isExportingPptx ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Presentation className="w-3.5 h-3.5" />
                )}
                <span>
                  {isExportingPptx
                    ? activeTab === 'daily'
                      ? 'Đang xuất PowerPoint...'
                      : 'Đang tạo biểu đồ & xuất file...'
                    : 'Xuất PowerPoint (.pptx)'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>In / PDF (A4 ngang)</span>
            </button>
          </div>
        </div>

        {/* Sub-toolbar: Period Navigator (Left) + Shared Filters (Right) */}
        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Period Navigator */}
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'daily' && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Hôm qua
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  aria-label="Chọn ngày báo cáo"
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Ngày mai
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {selectedDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayIso)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                  >
                    Hôm nay
                  </button>
                )}
              </>
            )}

            {activeTab === 'weekly' && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedWeekAnchor((d) => shiftIsoDate(d, -7))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Tuần trước
                </button>
                <div className="px-3 py-1.5 text-xs font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg tabular-nums">
                  {weekRange.label}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedWeekAnchor((d) => shiftIsoDate(d, 7))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Tuần sau
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {getWeekRangeForDate(todayIso).startIso !== weekRange.startIso && (
                  <button
                    type="button"
                    onClick={() => setSelectedWeekAnchor(todayIso)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                  >
                    Tuần này
                  </button>
                )}
              </>
            )}

            {activeTab === 'monthly' && (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedMonthIso((m) => shiftMonthIso(m, -1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Tháng trước
                </button>
                <input
                  type="month"
                  value={selectedMonthIso}
                  onChange={(e) => {
                    if (e.target.value) setSelectedMonthIso(e.target.value);
                  }}
                  aria-label="Chọn tháng báo cáo"
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
                <button
                  type="button"
                  onClick={() => setSelectedMonthIso((m) => shiftMonthIso(m, 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Tháng sau
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {selectedMonthIso !== todayIso.slice(0, 7) && (
                  <button
                    type="button"
                    onClick={() => setSelectedMonthIso(todayIso.slice(0, 7))}
                    className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                  >
                    Tháng này
                  </button>
                )}
              </>
            )}

            {activeTab === 'project' && (
              <>
                <SmartProjectSelector
                  machines={machines}
                  selectedId={filters.projectId}
                  pinnedIds={pinnedIds}
                  onChange={(projectId) =>
                    setFilters((prev) => ({ ...prev, projectId }))
                  }
                  onTogglePin={handleTogglePin}
                />
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setProjectViewMode('cards')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      projectViewMode === 'cards'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Lưới thẻ
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectViewMode('matrix')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      projectViewMode === 'matrix'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    Ma trận 6 GĐ
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Shared Filters: Nhóm / Người đảm nhận / Trạng thái */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filters.teamGroup}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  teamGroup: e.target.value as ReportTeamGroupFilter,
                }))
              }
              aria-label="Lọc theo nhóm"
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
            >
              <option value="all">Nhóm: Tất cả</option>
              <option value="JIG">Nhóm: JIG</option>
              <option value="AUTO 2">Nhóm: AUTO 2</option>
            </select>

            <select
              value={filters.assigneeId}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, assigneeId: e.target.value }))
              }
              aria-label="Lọc theo người đảm nhận"
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer max-w-[180px]"
            >
              <option value="all">Người làm: Tất cả</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>

            <select
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value as ReportTaskStatusFilter,
                }))
              }
              aria-label="Lọc theo trạng thái"
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer"
            >
              <option value="all">Trạng thái: Tất cả</option>
              <option value="Đang thực hiện">Đang thực hiện</option>
              <option value="Hoàn thành">Hoàn thành</option>
              <option value="Quá hạn">Quá hạn</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_REPORT_FILTERS)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                title="Đặt lại bộ lọc"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Xóa lọc</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* =================================================================== */}
      {/* TAB 1: DAILY REPORT                                                 */}
      {/* =================================================================== */}
      {activeTab === 'daily' && (
        <div className="space-y-5">
          {/* 4 KPI Cards */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-emerald-200/80 rounded-xl p-4 shadow-2xs flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-emerald-700">
                  Hoàn thành trong ngày
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums mt-1">
                  {dailyData.kpi.completedToday}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Khối 1 · Ngày {formatDisplayDate(dailyData.dateIso)}
                </p>
              </div>
              <span className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white border border-blue-200/80 rounded-xl p-4 shadow-2xs flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-blue-700">
                  Đang thực hiện
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums mt-1">
                  {dailyData.kpi.inProgress}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Khối 2 · Chưa hoàn thành
                </p>
              </div>
              <span className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
                <Clock className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white border border-rose-200/80 rounded-xl p-4 shadow-2xs flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-rose-700">
                  Trong đó quá hạn
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-rose-700 tabular-nums mt-1">
                  {dailyData.kpi.overdueInProgress}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Việc đang làm bị trễ hạn
                </p>
              </div>
              <span className="p-2.5 rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white border border-amber-200/80 rounded-xl p-4 shadow-2xs flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-amber-800">
                  Sự cố / Giờ tăng ca
                </p>
                <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums mt-1">
                  {dailyData.kpi.incidentsToday}{' '}
                  <span className="text-base font-semibold text-slate-400">/</span>{' '}
                  <span className="text-xl text-amber-700">
                    {dailyData.kpi.overtimeHoursToday}h
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {dailyData.overtimeInDay.length} lượt chấm tăng ca
                </p>
              </div>
              <span className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
                <Timer className="w-5 h-5" />
              </span>
            </div>
          </section>

          {/* 2 Full-width Blocks: Completed Today & In Progress */}
          <div className="space-y-4">
            {/* Block 1: Completed Today */}
            <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-emerald-50/80 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    1. Công việc hoàn thành trong ngày ({dailyData.completedTodayList.length})
                  </span>
                </h2>
                <span className="text-[11px] font-semibold text-emerald-700">
                  Ngày thực hiện: {formatDisplayDate(dailyData.dateIso)} (Giờ VN)
                </span>
              </div>

              {dailyData.completedTodayList.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-400">
                  Chưa có đầu việc nào được tích hoàn thành trong ngày {formatDisplayDate(dailyData.dateIso)}.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5">Máy / Dự án</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">LINE</th>
                        <th className="px-3 py-2.5 min-w-[220px]">Nội dung công việc</th>
                        {dailyIncludeAssignee && (
                          <th className="px-3 py-2.5 whitespace-nowrap">Người đảm nhận</th>
                        )}
                        <th className="px-3 py-2.5 whitespace-nowrap">Trạng thái hoàn thành</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dailyData.completedTodayList.map((task) => {
                        const machine = findMachineForRecord(machines, task.machineId, '');
                        const assignees = getTaskAssignees(task, members);
                        const badge = formatDailyCompletedBadge(task, dailyData.dateIso);
                        return (
                          <tr
                            key={task.id}
                            className="hover:bg-slate-50/90 transition-colors border-b border-slate-100 last:border-b-0"
                          >
                            <td className="px-3 py-2.5 text-xs min-w-[160px] max-w-[220px]">
                              {machine ? (
                                <button
                                  type="button"
                                  onClick={() => setDrawerMachineId(machine.id)}
                                  className="text-left hover:text-blue-700 cursor-pointer group"
                                >
                                  <span className="font-mono font-bold text-slate-800 group-hover:text-blue-700 block">
                                    {machine.code}
                                  </span>
                                  <span className="text-[11px] text-slate-500 line-clamp-1">
                                    {machine.name}
                                  </span>
                                </button>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {machine?.line ? (
                                <span
                                  className={`inline-block px-2 py-0.5 text-[11px] font-bold border rounded-full ${getProductionLineBadgeClass(
                                    machine.line
                                  )}`}
                                >
                                  {machine.line}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 min-w-[220px]">
                              <button
                                type="button"
                                onClick={() => onEditTask?.(task)}
                                className="text-left group cursor-pointer"
                              >
                                <p className="text-xs sm:text-[13px] font-semibold text-slate-900 group-hover:text-blue-700 leading-snug">
                                  {task.mainContent}
                                </p>
                                {task.detailContent && (
                                  <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                                    {task.detailContent}
                                  </p>
                                )}
                              </button>
                            </td>
                            {dailyIncludeAssignee && (
                              <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                                {assignees.length > 0 ? (
                                  <div className="flex items-center gap-1.5">
                                    <MemberAvatar member={assignees[0]} size="xs" />
                                    <span className="truncate max-w-[150px]">
                                      {assignees.map((m) => m.name).join(', ')}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            )}
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-full border ${getTimelinessClasses(
                                  badge.tone
                                )}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Block 2: In Progress */}
            <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-blue-50/70 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    2. Công việc đang thực hiện ({dailyData.inProgressList.length})
                  </span>
                </h2>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  {dailyData.kpi.overdueInProgress > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                      {dailyData.kpi.overdueInProgress} việc quá hạn
                    </span>
                  )}
                  <span className="text-blue-700">
                    Ưu tiên: Quá hạn → Hạn hôm nay → Sắp đến hạn
                  </span>
                </div>
              </div>

              {dailyData.inProgressList.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-400">
                  Không có công việc nào đang thực hiện tính đến ngày {formatDisplayDate(dailyData.dateIso)}.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5">Máy / Dự án</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">LINE</th>
                        <th className="px-3 py-2.5 min-w-[210px]">Nội dung công việc</th>
                        {dailyIncludeAssignee && (
                          <th className="px-3 py-2.5 whitespace-nowrap">Người đảm nhận</th>
                        )}
                        <th className="px-3 py-2.5 whitespace-nowrap">Hạn hoàn thành</th>
                        <th className="px-3 py-2.5 min-w-[160px]">Tiến độ (%)</th>
                        <th className="px-3 py-2.5 whitespace-nowrap text-right no-print-chrome">
                          Thao tác nhanh
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {dailyData.inProgressList.map((task) => {
                        const machine = findMachineForRecord(machines, task.machineId, '');
                        const assignees = getTaskAssignees(task, members);
                        const priority = getDailyInProgressPriority(task, dailyData.dateIso);
                        const isOverdueRow = priority.kind === 'overdue';
                        const canEdit =
                          Boolean(onUpdateTaskStatus || onUpdateTaskProgress) &&
                          canEditTask(currentUser ?? null, task);
                        const currentProgress =
                          draftProgressMap[task.id] !== undefined
                            ? draftProgressMap[task.id]
                            : clampProgress(task.progress);
                        const isCompleting = completingTaskId === task.id;
                        return (
                          <tr
                            key={task.id}
                            className={`transition-colors border-b border-slate-100 last:border-b-0 ${
                              isOverdueRow
                                ? 'bg-rose-50/25 hover:bg-rose-50/50'
                                : 'hover:bg-slate-50/90'
                            }`}
                          >
                            <td className="px-3 py-2.5 text-xs min-w-[155px] max-w-[210px]">
                              {machine ? (
                                <button
                                  type="button"
                                  onClick={() => setDrawerMachineId(machine.id)}
                                  className="text-left hover:text-blue-700 cursor-pointer group"
                                >
                                  <span className="font-mono font-bold text-slate-800 group-hover:text-blue-700 block">
                                    {machine.code}
                                  </span>
                                  <span className="text-[11px] text-slate-500 line-clamp-1">
                                    {machine.name}
                                  </span>
                                </button>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {machine?.line ? (
                                <span
                                  className={`inline-block px-2 py-0.5 text-[11px] font-bold border rounded-full ${getProductionLineBadgeClass(
                                    machine.line
                                  )}`}
                                >
                                  {machine.line}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 min-w-[210px]">
                              <button
                                type="button"
                                onClick={() => onEditTask?.(task)}
                                className="text-left group cursor-pointer"
                              >
                                <p className="text-xs sm:text-[13px] font-semibold text-slate-900 group-hover:text-blue-700 leading-snug">
                                  {task.mainContent}
                                </p>
                                {task.detailContent && (
                                  <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                                    {task.detailContent}
                                  </p>
                                )}
                              </button>
                            </td>
                            {dailyIncludeAssignee && (
                              <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                                {assignees.length > 0 ? (
                                  <div className="flex items-center gap-1.5">
                                    <MemberAvatar member={assignees[0]} size="xs" />
                                    <span className="truncate max-w-[140px]">
                                      {assignees.map((m) => m.name).join(', ')}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                            )}
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="space-y-1">
                                <span className="text-xs text-slate-700 font-medium tabular-nums block">
                                  {task.targetDate ? formatDisplayDate(task.targetDate) : '—'}
                                </span>
                                {priority.kind === 'overdue' && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                    Quá hạn {priority.daysDelta} ngày
                                  </span>
                                )}
                                {priority.kind === 'due_today' && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                    Hạn hôm nay
                                  </span>
                                )}
                                {priority.kind === 'due_soon' && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                    Còn {priority.daysDelta} ngày
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 min-w-[160px]">
                              {canEdit && onUpdateTaskProgress ? (
                                <div className="flex items-center gap-2 no-print-chrome">
                                  <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={currentProgress}
                                    onChange={(e) =>
                                      setDraftProgressMap((prev) => ({
                                        ...prev,
                                        [task.id]: Number(e.target.value),
                                      }))
                                    }
                                    onMouseUp={(e) =>
                                      void commitQuickProgress(
                                        task,
                                        Number((e.target as HTMLInputElement).value)
                                      )
                                    }
                                    onTouchEnd={(e) =>
                                      void commitQuickProgress(
                                        task,
                                        Number((e.target as HTMLInputElement).value)
                                      )
                                    }
                                    onKeyUp={(e) => {
                                      if (
                                        e.key === 'ArrowLeft' ||
                                        e.key === 'ArrowRight' ||
                                        e.key === 'Enter'
                                      ) {
                                        void commitQuickProgress(
                                          task,
                                          Number((e.target as HTMLInputElement).value)
                                        );
                                      }
                                    }}
                                    aria-label={`Tiến độ ${task.mainContent}`}
                                    className={`w-24 h-1.5 rounded-lg cursor-pointer ${
                                      isOverdueRow ? 'accent-rose-600' : 'accent-blue-600'
                                    }`}
                                  />
                                  <span
                                    className={`text-xs font-mono font-bold w-9 text-right ${
                                      isOverdueRow ? 'text-rose-700' : 'text-slate-700'
                                    }`}
                                  >
                                    {currentProgress}%
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        isOverdueRow ? 'bg-rose-500' : 'bg-blue-500'
                                      }`}
                                      style={{ width: `${clampProgress(task.progress)}%` }}
                                    />
                                  </div>
                                  <span className="text-xs font-mono font-semibold text-slate-700 w-9 text-right">
                                    {clampProgress(task.progress)}%
                                  </span>
                                </div>
                              )}
                              <div className="hidden print:flex items-center gap-2">
                                <span className="text-xs font-mono font-semibold">
                                  {clampProgress(task.progress)}%
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-right no-print-chrome">
                              {canEdit && onUpdateTaskStatus ? (
                                <button
                                  type="button"
                                  disabled={isCompleting}
                                  onClick={() => void handleQuickCompleteTask(task)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                                  title="Tích hoàn thành 100% và chuyển lên Khối 1"
                                >
                                  {isCompleting ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>Hoàn thành 100%</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* Daily Incidents & Overtime Strip */}
          {(dailyData.incidentsInDay.length > 0 || dailyData.overtimeInDay.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {dailyData.incidentsInDay.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5" />
                    Sự cố phát sinh trong ngày ({dailyData.incidentsInDay.length})
                  </h3>
                  <div className="space-y-2">
                    {dailyData.incidentsInDay.map((inc) => (
                      <div
                        key={inc.id}
                        className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">
                            {getIncidentSeverity(inc) === 'critical' && (
                              <span className="text-rose-600 mr-1">[Nghiêm trọng]</span>
                            )}
                            {inc.description}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {inc.machineName || 'Chưa rõ máy'}
                            {inc.resolution ? ` · ${inc.resolution}` : ''}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white border border-slate-200 text-slate-700 shrink-0">
                          {inc.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {dailyData.overtimeInDay.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Chấm giờ tăng ca trong ngày ({dailyData.kpi.overtimeHoursToday}h)
                  </h3>
                  <div className="space-y-2">
                    {dailyData.overtimeInDay.map((ot) => {
                      const mem = members.find((m) => m.id === ot.memberId);
                      return (
                        <div
                          key={ot.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-50/40 border border-amber-100 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {mem && <MemberAvatar member={mem} size="xs" />}
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {mem?.name || 'Thành viên'}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {ot.content || 'Tăng ca theo phân công'}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono font-bold text-amber-800 shrink-0">
                            {ot.hours}h
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2 & 3: WEEKLY & MONTHLY REPORTS (WITH RECHARTS)                 */}
      {/* =================================================================== */}
      {(activeTab === 'weekly' || activeTab === 'monthly') && (
        <div className="space-y-5">
          {/* 4 KPI Cards */}
          <section
            ref={kpiRowRef}
            id="report-period-kpi-row"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3.5"
          >
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <p className="text-xs font-semibold text-slate-600">
                Tổng hạng mục phát sinh
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums mt-1">
                {activePeriodData.kpi.totalTasks}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {activePeriodData.kpi.completedTasks} đã hoàn thành
              </p>
            </div>

            <div className="bg-white border border-emerald-200/80 rounded-xl p-4 shadow-2xs">
              <p className="text-xs font-semibold text-emerald-700">
                Tỷ lệ hoàn thành đúng hạn
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-emerald-700 tabular-nums mt-1">
                {activePeriodData.kpi.onTimeRatePct}%
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {activePeriodData.kpi.onTimeCompleted}/{activePeriodData.kpi.completedTasks} việc xong đúng hạn
              </p>
            </div>

            <div className="bg-white border border-rose-200/80 rounded-xl p-4 shadow-2xs">
              <p className="text-xs font-semibold text-rose-700">
                Trễ hạn / Hoàn thành trễ
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-rose-700 tabular-nums mt-1">
                {activePeriodData.kpi.lateOrOverdueTotal}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {activePeriodData.kpi.activeOverdueCount} đang trễ ·{' '}
                {activePeriodData.kpi.completedLateCount} xong trễ
              </p>
            </div>

            <div className="bg-white border border-amber-200/80 rounded-xl p-4 shadow-2xs">
              <p className="text-xs font-semibold text-amber-800">
                Tổng giờ tăng ca & Sự cố
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums mt-1">
                {activePeriodData.kpi.totalOvertimeHours}h{' '}
                <span className="text-base font-semibold text-slate-400">/</span>{' '}
                <span className="text-xl text-rose-600">
                  {activePeriodData.kpi.totalIncidents}
                </span>
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {activePeriodData.overtimeInPeriod.length} lượt OT ·{' '}
                {activePeriodData.kpi.totalIncidents} sự cố
              </p>
            </div>
          </section>

          {/* 3 Recharts Charts */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* BarChart: Kế hoạch vs Hoàn thành */}
            <div
              ref={plannedChartRef}
              id="report-chart-planned-vs-completed"
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 shadow-2xs"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Kế hoạch vs Hoàn thành ({activeTab === 'weekly' ? 'Theo ngày' : 'Theo tuần'})
                </h3>
              </div>
              <div className="w-full h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={activePeriodData.trendSeries}
                    margin={{ top: 8, right: 8, left: -20, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: '#475569' }}
                      interval={0}
                      angle={activeTab === 'monthly' ? -15 : 0}
                      textAnchor={activeTab === 'monthly' ? 'end' : 'middle'}
                      height={activeTab === 'monthly' ? 44 : 28}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '10px',
                        borderColor: '#CBD5E1',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="planned"
                      name="Kế hoạch"
                      fill="#2563EB"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="completed"
                      name="Hoàn thành"
                      fill="#16A34A"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Donut PieChart: Tỷ trọng trạng thái */}
            <div
              ref={donutChartRef}
              id="report-chart-status-donut"
              className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex flex-col"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-3">
                Tỷ trọng trạng thái
              </h3>
              {activePeriodData.kpi.totalTasks === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                  Không có dữ liệu trong kỳ
                </div>
              ) : (
                <div className="flex-1 flex flex-col">
                  <div className="w-full h-[185px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={activePeriodData.statusDonut.filter((s) => s.value > 0)}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={44}
                          outerRadius={72}
                          paddingAngle={2}
                          isAnimationActive={false}
                        >
                          {activePeriodData.statusDonut
                            .filter((s) => s.value > 0)
                            .map((slice) => (
                              <Cell key={slice.key} fill={slice.color} />
                            ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            fontSize: '12px',
                            borderRadius: '10px',
                            borderColor: '#CBD5E1',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-2 text-[11px]">
                    {activePeriodData.statusDonut.map((slice) => (
                      <div key={slice.key} className="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded bg-slate-50">
                        <span className="inline-flex items-center gap-1.5 truncate text-slate-700">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: slice.color }}
                          />
                          {slice.name}
                        </span>
                        <span className="font-mono font-bold text-slate-900">
                          {slice.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Horizontal BarChart: Khối lượng việc theo thành viên */}
            <div
              ref={memberChartRef}
              id="report-chart-member-workload"
              className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 shadow-2xs"
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 mb-3">
                Khối lượng việc theo thành viên
              </h3>
              {activePeriodData.memberWorkload.length === 0 ? (
                <div className="h-[230px] flex items-center justify-center text-xs text-slate-400">
                  Chưa có phân công trong kỳ
                </div>
              ) : (
                <div className="w-full h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={activePeriodData.memberWorkload.slice(0, 8)}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#475569' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="shortName"
                        width={88}
                        tick={{ fontSize: 11, fill: '#0F172A' }}
                      />
                      <Tooltip
                        contentStyle={{
                          fontSize: '12px',
                          borderRadius: '10px',
                          borderColor: '#CBD5E1',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="completed"
                        name="Hoàn thành"
                        stackId="a"
                        fill="#16A34A"
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="inProgress"
                        name="Đang làm"
                        stackId="a"
                        fill="#2563EB"
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="overdue"
                        name="Quá hạn"
                        stackId="a"
                        fill="#DC2626"
                        isAnimationActive={false}
                      />
                      <Bar
                        dataKey="paused"
                        name="Tạm dừng"
                        stackId="a"
                        fill="#EA580C"
                        radius={[0, 4, 4, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </section>

          {/* Detailed Tasks in Period */}
          <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Danh sách công việc trong kỳ — {activePeriodData.label} ({activePeriodData.tasksInPeriod.length})
              </h2>
            </div>

            {activePeriodData.tasksInPeriod.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">
                Không có hạng mục công việc nào trong khoảng thời gian này.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50/70 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Máy</th>
                      <th className="px-3 py-2">Hạng mục công việc</th>
                      <th className="px-3 py-2">Người đảm nhận</th>
                      <th className="px-3 py-2">Hạn HT</th>
                      <th className="px-3 py-2">Tiến độ</th>
                      <th className="px-3 py-2">Trạng thái / Lịch sử hạn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activePeriodData.tasksInPeriod.map((t) =>
                      renderTaskRow(t, todayIso)
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Carry-over Tasks to Next Period */}
          <section className="bg-white border border-rose-200/80 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-rose-50/60 border-b border-rose-100 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-rose-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Danh sách việc tồn chuyển sang kỳ sau ({activePeriodData.carryOverTasks.length})
              </h2>
            </div>

            {activePeriodData.carryOverTasks.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">
                Tuyệt vời! Không có công việc tồn đọng nào chuyển sang kỳ sau.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50/70 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2">Máy</th>
                      <th className="px-3 py-2">Hạng mục công việc</th>
                      <th className="px-3 py-2">Người đảm nhận</th>
                      <th className="px-3 py-2">Hạn HT</th>
                      <th className="px-3 py-2">Tiến độ</th>
                      <th className="px-3 py-2">Đánh giá</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activePeriodData.carryOverTasks.map((t) =>
                      renderTaskRow(t, todayIso)
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: BY PROJECT (CARDS GRID & 6-STAGE MATRIX)                     */}
      {/* =================================================================== */}
      {activeTab === 'project' && (
        <div className="space-y-4">
          {projectRows.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center text-sm text-slate-500">
              Không có Máy / Dự án nào khớp bộ lọc hiện tại.
            </div>
          ) : projectViewMode === 'cards' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {projectRows.map((proj) => {
                const isPinned = pinnedIds.includes(proj.machine.id);
                return (
                  <article
                    key={proj.machine.id}
                    onClick={() => setDrawerMachineId(proj.machine.id)}
                    className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs hover:border-blue-400 hover:shadow-md transition-all cursor-pointer flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-900 border border-slate-200">
                            {proj.machine.code}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getMachineBadgeClass(proj.machine.status)}`}
                          >
                            {proj.machine.status}
                          </span>
                          {proj.groupTag && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              {proj.groupTag}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                          {proj.machine.name}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTogglePin(proj.machine.id);
                        }}
                        className={`p-1 rounded hover:bg-amber-50 shrink-0 cursor-pointer ${
                          isPinned ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'
                        }`}
                        title={isPinned ? 'Bỏ ghim' : 'Ghim dự án'}
                      >
                        <Star className={`w-4 h-4 ${isPinned ? 'fill-amber-400' : ''}`} />
                      </button>
                    </div>

                    {/* Progress bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 font-medium">Tiến độ tổng thể</span>
                        <span className="font-mono font-extrabold text-slate-900">
                          {proj.overallProgress}%
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            proj.overallProgress >= 100
                              ? 'bg-emerald-500'
                              : proj.stats.activeOverdue > 0
                                ? 'bg-amber-500'
                                : 'bg-blue-600'
                          }`}
                          style={{ width: `${proj.overallProgress}%` }}
                        />
                      </div>
                      {/* Mini 6-stage pills */}
                      <div className="grid grid-cols-6 gap-1 pt-0.5">
                        {proj.stages.map((st) => (
                          <div
                            key={st.key}
                            title={`${st.code} ${st.labelVi}: ${st.progress}%`}
                            className={`text-center py-0.5 rounded border text-[9px] font-mono font-bold ${getStageCellStyle(st.progress)}`}
                          >
                            {st.code.replace('GĐ', '')}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bottom summary row */}
                    <div className="mt-auto pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2.5">
                        <span className="text-slate-600">
                          <strong className="text-emerald-700">{proj.stats.completedOnTime + proj.stats.completedLate}</strong>/{proj.stats.totalTasks} xong
                        </span>
                        {proj.stats.activeOverdue > 0 && (
                          <span className="font-semibold text-rose-600">
                            {proj.stats.activeOverdue} trễ
                          </span>
                        )}
                        {proj.stats.openIncidentsCount > 0 && (
                          <span className="font-semibold text-amber-700">
                            {proj.stats.openIncidentsCount} sự cố
                          </span>
                        )}
                      </div>

                      {proj.primaryOwners.length > 0 && (
                        <div className="flex -space-x-1.5">
                          {proj.primaryOwners.map((owner) => (
                            <div key={owner.id} title={owner.name}>
                              <MemberAvatar
                                member={owner}
                                size="xs"
                                className="ring-2 ring-white"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* 6-Stage Matrix Table */
            <section className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#143A66] text-white text-[11px] uppercase tracking-wider">
                    <tr>
                      <th className="px-3 py-3 sticky left-0 bg-[#143A66] z-10 min-w-[230px]">
                        Máy / Dự án
                      </th>
                      <th className="px-2 py-3 text-center whitespace-nowrap">GĐ1 Concept</th>
                      <th className="px-2 py-3 text-center whitespace-nowrap">GĐ2 Thiết kế</th>
                      <th className="px-2 py-3 text-center whitespace-nowrap">GĐ3 Gia công·VT</th>
                      <th className="px-2 py-3 text-center whitespace-nowrap">GĐ4 Lắp ráp·PLC</th>
                      <th className="px-2 py-3 text-center whitespace-nowrap">GĐ5 Chạy thử</th>
                      <th className="px-2 py-3 text-center whitespace-nowrap">GĐ6 Bàn giao</th>
                      <th className="px-3 py-3 text-center whitespace-nowrap">Tổng %</th>
                      <th className="px-3 py-3 text-center whitespace-nowrap">Quá hạn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {projectRows.map((proj) => (
                      <tr
                        key={proj.machine.id}
                        onClick={() => setDrawerMachineId(proj.machine.id)}
                        className="hover:bg-blue-50/40 transition-colors cursor-pointer"
                      >
                        <td className="px-3 py-2.5 sticky left-0 bg-white">
                          <div className="flex items-center gap-2 min-w-0">
                            {pinnedIds.includes(proj.machine.id) && (
                              <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs font-bold text-slate-900">
                                  {proj.machine.code}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${getMachineBadgeClass(proj.machine.status)}`}
                                >
                                  {proj.machine.status}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 truncate max-w-[220px]">
                                {proj.machine.name}
                              </p>
                            </div>
                          </div>
                        </td>
                        {proj.stages.map((st) => (
                          <td key={st.key} className="px-2 py-2 text-center">
                            <span
                              className={`inline-block min-w-[46px] px-2 py-1 rounded-md border font-mono text-[11px] font-bold ${getStageCellStyle(st.progress)}`}
                            >
                              {st.progress}%
                            </span>
                          </td>
                        ))}
                        <td className="px-3 py-2.5 text-center font-mono text-xs font-extrabold text-slate-900">
                          {proj.overallProgress}%
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {proj.stats.activeOverdue > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                              {proj.stats.activeOverdue}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-300">0</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Right-side Project Detail Drawer */}
      <ProjectProgressDrawer
        project={drawerProject}
        members={members}
        refDateIso={todayIso}
        onClose={() => setDrawerMachineId(null)}
        onEditTask={onEditTask}
        onOpenMachineDetail={onOpenMachineDetail}
      />

      {/* Clipboard Fallback Modal (if iframe blocks navigator.clipboard) */}
      {clipboardFallbackText !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 no-print-chrome"
          role="dialog"
          aria-modal="true"
          onClick={() => setClipboardFallbackText(null)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Sao chép nội dung báo cáo Zalo
              </h3>
              <button
                type="button"
                onClick={() => setClipboardFallbackText(null)}
                className="p-1 rounded hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-slate-600">
                Nhấn <strong>Ctrl+A</strong> rồi <strong>Ctrl+C</strong> để sao chép và dán vào nhóm Zalo:
              </p>
              <textarea
                readOnly
                value={clipboardFallbackText}
                rows={12}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
