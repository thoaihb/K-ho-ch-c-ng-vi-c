import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  History,
  Package,
  Pencil,
  Plus,
  Wrench,
} from 'lucide-react';
import {
  AppSection,
  AuditLogEntry,
  IncidentEntry,
  MachineProject,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  computeDashboardMetrics,
  getLowStockSpareParts,
  getMyPrioritizedTasks,
  getPrioritizedOpenIncidents,
  MyTaskUrgencyBucket,
} from '../utils/dashboard';
import { computeMachineProfile, findMachineForRecord } from '../utils/machines';
import { getIncidentSeverity } from '../utils/operations';
import { canEditTask, getTaskAssignees, hasPermission, isUserAdmin } from '../utils/rbac';
import { findMemberForAuditLog } from '../utils/auditLog';
import { clampProgress, getTodayIsoDate } from '../utils/workplan';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayWeekdayDate,
} from '../utils/dateFormat';
import {
  buildDashboardZaloReportText,
  copyTextToClipboard,
} from '../utils/zaloReport';
import { MemberAvatar } from './MemberAvatar';

interface DashboardViewProps {
  currentUser: TeamMember;
  members: TeamMember[];
  machines: MachineProject[];
  tasks: WorkTask[];
  incidents: IncidentEntry[];
  purchaseMaterials: MaterialItem[];
  sparePartMaterials: MaterialItem[];
  overtimeEntries: OvertimeEntry[];
  auditLogs: AuditLogEntry[];
  onNavigate: (section: AppSection) => void;
  onOpenAddTask: () => void;
  onOpenAddIncident: () => void;
  onEditTask: (task: WorkTask) => void;
  onQuickCompleteTask: (task: WorkTask) => void;
  onEditIncident: (entry: IncidentEntry) => void;
  onOpenMachineDetail: (machine: MachineProject) => void;
}

const URGENCY_META: Record<
  MyTaskUrgencyBucket,
  { label: (dayDiff: number | null) => string; className: string }
> = {
  overdue: {
    label: (diff) =>
      diff !== null && diff < 0 ? `Quá ${Math.abs(diff)} ngày` : 'Quá hạn',
    className: 'text-red-700 bg-red-50 border-red-200 font-semibold',
  },
  today: {
    label: () => 'Hạn hôm nay',
    className: 'text-amber-800 bg-amber-50 border-amber-200 font-semibold',
  },
  soon: {
    label: (diff) => (diff !== null ? `Còn ${diff} ngày` : 'Sắp đến hạn'),
    className: 'text-blue-700 bg-blue-50 border-blue-200 font-semibold',
  },
  other: {
    label: () => 'Đang thực hiện',
    className: 'text-slate-600 bg-slate-100 border-slate-200 font-medium',
  },
};

export function DashboardView({
  currentUser,
  members,
  machines,
  tasks,
  incidents,
  purchaseMaterials,
  sparePartMaterials,
  overtimeEntries,
  auditLogs,
  onNavigate,
  onOpenAddTask,
  onOpenAddIncident,
  onEditTask,
  onQuickCompleteTask,
  onEditIncident,
  onOpenMachineDetail,
}: DashboardViewProps) {
  const [showAllMyTasks, setShowAllMyTasks] = useState(false);
  const [copiedZaloReport, setCopiedZaloReport] = useState(false);

  const todayIso = getTodayIsoDate();
  const todayLabel = formatDisplayWeekdayDate(new Date());
  const currentIsAdmin = isUserAdmin(currentUser);

  const canCreateTask = hasPermission(currentUser, 'workplan', 'create');
  const canCreateIncident = hasPermission(currentUser, 'incidents', 'create');
  const canViewOvertime = hasPermission(currentUser, 'overtime', 'view');
  const canUpdateIncident = hasPermission(currentUser, 'incidents', 'update');

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        currentUser,
        tasks,
        machines,
        incidents,
        purchaseMaterials,
        sparePartMaterials,
        overtimeEntries,
        todayIso,
      }),
    [
      currentUser,
      tasks,
      machines,
      incidents,
      purchaseMaterials,
      sparePartMaterials,
      overtimeEntries,
      todayIso,
    ]
  );

  const myPrioritizedTasks = useMemo(
    () => getMyPrioritizedTasks(tasks, currentUser.id, todayIso),
    [tasks, currentUser.id, todayIso]
  );

  const visibleMyTasks = showAllMyTasks
    ? myPrioritizedTasks
    : myPrioritizedTasks.slice(0, 8);

  const openIncidents = useMemo(
    () => getPrioritizedOpenIncidents(incidents),
    [incidents]
  );

  const lowStockParts = useMemo(
    () => getLowStockSpareParts(sparePartMaterials),
    [sparePartMaterials]
  );

  const prioritizedMachines = useMemo(() => {
    const statusOrder: Record<MachineProject['status'], number> = {
      'Đang triển khai': 0,
      'Chạy thử FAT/SAT': 1,
      'Tạm dừng': 2,
      'Đã bàn giao': 3,
    };
    return [...machines]
      .sort((a, b) => {
        const diff = statusOrder[a.status] - statusOrder[b.status];
        if (diff !== 0) return diff;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      })
      .slice(0, 5)
      .map((machine) => ({
        machine,
        profile: computeMachineProfile(
          machine,
          tasks,
          purchaseMaterials,
          incidents
        ),
      }));
  }, [machines, tasks, purchaseMaterials, incidents]);

  const recentAuditLogs = useMemo(() => auditLogs.slice(0, 5), [auditLogs]);

  const handleCopyDashboardZaloReport = async () => {
    const reportText = buildDashboardZaloReportText({
      todayIso,
      tasks,
      machines,
      incidents,
      sparePartMaterials,
      members,
    });
    const ok = await copyTextToClipboard(reportText);
    if (ok) {
      setCopiedZaloReport(true);
      window.setTimeout(() => setCopiedZaloReport(false), 2400);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Thanh chào mừng & 3 Nút thao tác nhanh */}
      <section
        aria-label="Chào mừng và thao tác nhanh"
        className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
      >
        <div className="min-w-0 space-y-1">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
            Xin chào, {currentUser.name} ·{' '}
            <span className="text-blue-700">
              {currentIsAdmin
                ? 'Admin cấp cao'
                : currentUser.role || 'Kỹ sư Tự động hóa'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{todayLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums font-medium text-slate-700">
              {metrics.activeMachinesCount}/{metrics.totalMachinesCount} máy đang
              triển khai
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums font-medium text-slate-700">
              {metrics.pendingMaterialsToOrderCount} vật tư chờ đặt
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canCreateTask && (
            <button
              type="button"
              onClick={onOpenAddTask}
              className="btn-accent h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Thêm công việc</span>
            </button>
          )}

          {canCreateIncident && (
            <button
              type="button"
              onClick={onOpenAddIncident}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 border border-amber-200/90 dark:border-amber-800/70 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>Báo sự cố mới</span>
            </button>
          )}

          {canViewOvertime && (
            <button
              type="button"
              onClick={() => onNavigate('overtime')}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-600"
            >
              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Chấm giờ tăng ca</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopyDashboardZaloReport()}
            className={`h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
              copiedZaloReport
                ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 focus-visible:outline-emerald-600'
                : 'text-indigo-800 dark:text-indigo-300 bg-indigo-50/90 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-950/80 border-indigo-200/90 dark:border-indigo-800/70 focus-visible:outline-indigo-600'
            }`}
            title="Copy nhanh báo cáo tổng hợp ngày (tiến độ, sự cố, linh kiện cần mua bù) để dán vào nhóm Zalo"
          >
            {copiedZaloReport ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Đã copy báo cáo Zalo</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <span>Copy báo cáo nhanh Zalo</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* 1b. 4 Thẻ KPI nhanh toàn hệ thống */}
      <section
        aria-label="Chỉ số tổng hợp nhanh"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
      >
        {/* KPI 1: Việc của tôi chưa xong */}
        <button
          type="button"
          onClick={() => onNavigate('workplan')}
          className="text-left bg-white dark:bg-[#111827] hover:border-blue-300 dark:hover:border-blue-700 border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-sm transition-all cursor-pointer flex items-start justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Việc của tôi chưa xong
            </p>
            <p className="mt-2 text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-slate-50 leading-none">
              {metrics.myUnfinishedCount}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono tabular-nums">
                {metrics.myInProgressCount} đang thực hiện
              </span>
              {metrics.myPausedCount > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  {metrics.myPausedCount} tạm dừng
                </span>
              )}
            </div>
          </div>
          <span className="w-11 h-11 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" aria-hidden="true" />
          </span>
        </button>

        {/* KPI 2: Công việc quá hạn toàn xưởng */}
        <button
          type="button"
          onClick={() => onNavigate('workplan')}
          className={`text-left rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-sm border transition-all cursor-pointer flex items-start justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 ${
            metrics.workshopOverdueCount > 0
              ? 'bg-white dark:bg-[#111827] border-rose-200 dark:border-rose-900/70 hover:border-rose-300 focus-visible:outline-rose-600'
              : 'bg-white dark:bg-[#111827] border-slate-200/90 dark:border-slate-800 hover:border-emerald-300 focus-visible:outline-emerald-600'
          }`}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Công việc quá hạn toàn xưởng
            </p>
            <p
              className={`mt-2 text-3xl font-extrabold font-mono tabular-nums leading-none ${
                metrics.workshopOverdueCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {metrics.workshopOverdueCount}
            </p>
            <div className="mt-2.5">
              {metrics.workshopOverdueCount > 0 ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                  Cần ưu tiên xử lý ngay
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                  Hoàn thành đúng tiến độ
                </span>
              )}
            </div>
          </div>
          <span
            className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
              metrics.workshopOverdueCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {metrics.workshopOverdueCount > 0 ? (
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            )}
          </span>
        </button>

        {/* KPI 3: Sự cố nghiêm trọng / Chờ xử lý */}
        <button
          type="button"
          onClick={() => onNavigate('incidents')}
          className={`text-left rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-sm border transition-all cursor-pointer flex items-start justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 ${
            metrics.criticalUnresolvedIncidentsCount > 0
              ? 'bg-white dark:bg-[#111827] border-rose-200 dark:border-rose-900/70 hover:border-rose-300 focus-visible:outline-rose-600'
              : 'bg-white dark:bg-[#111827] border-slate-200/90 dark:border-slate-800 hover:border-amber-300 focus-visible:outline-amber-600'
          }`}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Sự cố nghiêm trọng / Chờ xử lý
            </p>
            <p
              className={`mt-2 text-3xl font-extrabold font-mono tabular-nums leading-none ${
                metrics.criticalUnresolvedIncidentsCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : metrics.unresolvedIncidentsCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {metrics.unresolvedIncidentsCount}
            </p>
            <div className="mt-2.5">
              {metrics.criticalUnresolvedIncidentsCount > 0 ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono tabular-nums">
                  {metrics.criticalUnresolvedIncidentsCount} lỗi nghiêm trọng
                </span>
              ) : metrics.unresolvedIncidentsCount > 0 ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                  Đang xử lý / theo dõi
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                  Vận hành ổn định
                </span>
              )}
            </div>
          </div>
          <span
            className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
              metrics.criticalUnresolvedIncidentsCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
            }`}
          >
            <Wrench className="w-5 h-5" aria-hidden="true" />
          </span>
        </button>

        {/* KPI 4: Linh kiện sắp hết / Hết hàng */}
        <button
          type="button"
          onClick={() => onNavigate('spare-parts')}
          className="text-left bg-white dark:bg-[#111827] hover:border-amber-300 dark:hover:border-amber-700 border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-sm transition-all cursor-pointer flex items-start justify-between gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Linh kiện sắp hết / Hết hàng
            </p>
            <p
              className={`mt-2 text-3xl font-extrabold font-mono tabular-nums leading-none ${
                metrics.lowStockSparePartsCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {metrics.lowStockSparePartsCount}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {metrics.outOfStockSparePartsCount > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono tabular-nums">
                  {metrics.outOfStockSparePartsCount} hết hàng
                </span>
              )}
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-mono tabular-nums">
                {metrics.lowOnlySparePartsCount} sắp hết hàng
              </span>
            </div>
          </div>
          <span className="w-11 h-11 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Archive className="w-5 h-5" aria-hidden="true" />
          </span>
        </button>
      </section>

      {/* 2 & 3. Bố cục chính 60% / 40%: Việc của tôi (trái) & Cảnh báo vận hành (phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-5 items-start">
        {/* Khối 2 (60%): Việc của tôi hôm nay & Sắp đến hạn */}
        <section
          aria-label="Việc của tôi hôm nay và sắp đến hạn"
          className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden"
        >
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-3 bg-slate-50/60">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">
                Việc của tôi hôm nay &amp; Sắp đến hạn
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Ưu tiên theo thứ tự: Quá hạn → Hôm nay → 3 ngày tới → Công việc
                khác
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('workplan')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Xem tất cả</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {myPrioritizedTasks.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <CheckCircle2
                className="w-9 h-9 text-emerald-600 mx-auto"
                aria-hidden="true"
              />
              <p className="text-sm font-semibold text-slate-900">
                Bạn không còn đầu việc nào chưa hoàn thành
              </p>
              <p className="text-xs text-slate-500">
                Tất cả công việc được giao cho {currentUser.name} đã đạt 100% hoặc
                chưa có nhiệm vụ mới.
              </p>
              {canCreateTask && (
                <button
                  type="button"
                  onClick={onOpenAddTask}
                  className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tạo công việc mới</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-200/80">
                {visibleMyTasks.map(({ task, bucket, dayDiff }) => {
                  const urgency = URGENCY_META[bucket];
                  const linkedMachine = findMachineForRecord(
                    machines,
                    task.machineId,
                    task.mainContent
                  );
                  const pct = clampProgress(task.progress);
                  const editable = canEditTask(currentUser, task);
                  const taskAssignees = getTaskAssignees(task, members);

                  return (
                    <li
                      key={task.id}
                      className="px-4 sm:px-5 py-3.5 hover:bg-blue-50/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 text-[11px] rounded border whitespace-nowrap ${urgency.className}`}
                          >
                            {urgency.label(dayDiff)}
                          </span>

                          {linkedMachine ? (
                            <button
                              type="button"
                              onClick={() => onOpenMachineDetail(linkedMachine)}
                              className="text-left text-sm font-semibold text-blue-700 dark:text-sky-400 hover:text-blue-900 dark:hover:text-sky-300 hover:underline cursor-pointer truncate max-w-full"
                              title="Xem hồ sơ tổng hợp của máy"
                            >
                              {linkedMachine.name}
                            </button>
                          ) : editable ? (
                            <button
                              type="button"
                              onClick={() => onEditTask(task)}
                              className="text-left text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-sky-400 hover:underline cursor-pointer truncate max-w-full"
                            >
                              {task.mainContent}
                            </button>
                          ) : (
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate max-w-full">
                              {task.mainContent}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono tabular-nums text-slate-700">
                            Hạn: {formatDisplayDate(task.targetDate)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{task.status}</span>
                          {taskAssignees.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                                <MemberAvatar
                                  member={taskAssignees[0]}
                                  size="2xs"
                                />
                                <span className="truncate max-w-[140px]">
                                  {taskAssignees.length === 1
                                    ? taskAssignees[0].name
                                    : `${taskAssignees[0].name} +${taskAssignees.length - 1}`}
                                </span>
                              </span>
                            </>
                          )}
                          {task.detailContent && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[360px]">
                                {task.detailContent}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="w-24 space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                            <span className="text-slate-500">Tiến độ</span>
                            <span className="font-bold text-slate-900">
                              {pct}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                bucket === 'overdue' ? 'bg-rose-600' : ''
                              }`}
                              style={{
                                width: `${pct}%`,
                                ...(bucket === 'overdue'
                                  ? {}
                                  : { backgroundColor: 'var(--primary-color)' }),
                              }}
                            />
                          </div>
                        </div>

                        {editable && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onQuickCompleteTask(task)}
                              title="Đánh dấu hoàn thành 100%"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 border border-emerald-200 dark:border-emerald-800/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Xong</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditTask(task)}
                              aria-label={`Chỉnh sửa "${task.mainContent}"`}
                              title="Chỉnh sửa công việc"
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {myPrioritizedTasks.length > 8 && (
                <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200/80 bg-slate-50/60 flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-mono tabular-nums">
                    Đang hiển thị {visibleMyTasks.length}/
                    {myPrioritizedTasks.length} đầu việc
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllMyTasks((prev) => !prev)}
                    className="font-semibold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer"
                  >
                    {showAllMyTasks ? 'Thu gọn danh sách' : 'Xem toàn bộ'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Khối 3 (40%): Cảnh báo vận hành (Sự cố & Tồn kho / Vật tư) */}
        <section
          aria-label="Cảnh báo sự cố và tồn kho"
          className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden divide-y divide-slate-200/80"
        >
          {/* 3a. Sự cố đang mở */}
          <div>
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-slate-50/60">
              <h3 className="text-sm font-bold text-slate-900">
                Sự cố cần xử lý ({openIncidents.length})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('incidents')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap cursor-pointer"
              >
                <span>Nhật ký sự cố</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {openIncidents.length === 0 ? (
              <div className="px-4 sm:px-5 py-5 text-xs text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Không có sự cố đang chờ xử lý trên toàn xưởng.</span>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200/70">
                {openIncidents.slice(0, 4).map((entry) => {
                  const isCritical = getIncidentSeverity(entry) === 'critical';
                  const assignee = memberMap.get(entry.assigneeId);
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() =>
                          canUpdateIncident
                            ? onEditIncident(entry)
                            : onNavigate('incidents')
                        }
                        className={`w-full text-left px-4 sm:px-5 py-3 transition-colors cursor-pointer block ${
                          isCritical
                            ? 'bg-red-50/40 hover:bg-red-50/80'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {entry.machineName}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                              isCritical
                                ? 'bg-red-600 text-white border-red-600'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {isCritical ? 'Lỗi nghiêm trọng' : entry.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                          {entry.description}
                        </p>
                        <div className="mt-1.5 text-[11px] text-slate-500 flex items-center gap-1.5 min-w-0">
                          <span className="font-mono tabular-nums shrink-0">
                            {formatDisplayDateTime(entry.occurredAt)}
                          </span>
                          <span aria-hidden="true">·</span>
                          {assignee ? (
                            <span className="inline-flex items-center gap-1.5 min-w-0 text-slate-700 font-medium">
                              <MemberAvatar member={assignee} size="2xs" />
                              <span className="truncate">{assignee.name}</span>
                            </span>
                          ) : (
                            <span>Chưa phân công</span>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* 3b. Cảnh báo Tồn kho & Vật tư cần đặt */}
          <div>
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-slate-50/60">
              <h3 className="text-sm font-bold text-slate-900">
                Linh kiện dưới định mức ({lowStockParts.length})
              </h3>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('materials')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-700 hover:underline whitespace-nowrap cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{metrics.pendingMaterialsToOrderCount} cần đặt</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('spare-parts')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap cursor-pointer"
                >
                  <span>Kho dự phòng</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {lowStockParts.length === 0 ? (
              <div className="px-4 sm:px-5 py-5 text-xs text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Tất cả linh kiện dự phòng đều vượt định mức tối thiểu.</span>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200/70">
                {lowStockParts.slice(0, 5).map((part) => (
                  <li key={part.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate('spare-parts')}
                      className="w-full text-left px-4 sm:px-5 py-2.5 hover:bg-amber-50/50 transition-colors cursor-pointer flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          <span className="font-mono text-slate-500 mr-1.5">
                            [{part.partCode}]
                          </span>
                          {part.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {part.location
                            ? `Vị trí: ${part.location} · `
                            : ''}
                          {part.category}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <span
                          className={`text-xs font-bold ${
                            part.stockStatus === 'out'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {part.quantity}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {' '}
                          / min {part.minStock} {part.unit}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* 4. Hàng dưới (2 cột 50/50): Tiến độ Máy / Dự án & Tăng ca / Nhật ký gần đây */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* 4a. Tiến độ Máy / Dự án */}
        <section
          aria-label="Tiến độ các máy và dự án"
          className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden"
        >
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-slate-50/60">
            <div className="flex items-center gap-2 min-w-0">
              <Boxes className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900 truncate">
                Tiến độ Máy / Dự án ({machines.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('machines')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>Danh mục Máy</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {prioritizedMachines.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Chưa có máy / dự án nào được khai báo.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200/80">
              {prioritizedMachines.map(({ machine, profile }) => (
                <li key={machine.id}>
                  <button
                    type="button"
                    onClick={() => onOpenMachineDetail(machine)}
                    className="w-full text-left px-4 sm:px-5 py-3 hover:bg-blue-50/30 transition-colors cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded shrink-0">
                          {machine.code}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                          {machine.name}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                        {machine.status} · {profile.tasks.length} việc ·{' '}
                        {profile.materials.length} BOM ·{' '}
                        {profile.incidents.length} sự cố
                      </div>
                    </div>

                    <div className="w-24 shrink-0 space-y-1">
                      <div className="flex items-center justify-end text-xs font-mono tabular-nums font-bold text-slate-900">
                        {profile.averageProgress}%
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full transition-all"
                          style={{ width: `${profile.averageProgress}%` }}
                        />
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 4b. Tăng ca tháng này & Lịch sử thay đổi gần đây */}
        <section
          aria-label="Tăng ca tháng này và lịch sử thay đổi gần đây"
          className="bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden divide-y divide-slate-200/80"
        >
          {/* Tăng ca tháng hiện tại */}
          <div className="px-4 sm:px-5 py-3.5 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">
                Tổng giờ tăng ca tháng {todayIso.slice(5, 7)}/{todayIso.slice(0, 4)}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                Toàn nhóm:{' '}
                <strong className="text-slate-900">
                  {metrics.currentMonthOvertimeHours}h
                </strong>{' '}
                (quy đổi {metrics.currentMonthWeightedOvertimeHours}h) · Của bạn:{' '}
                <strong className="text-blue-700">
                  {metrics.myCurrentMonthOvertimeHours}h
                </strong>
              </p>
            </div>
            {canViewOvertime && (
              <button
                type="button"
                onClick={() => onNavigate('overtime')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap cursor-pointer"
              >
                <span>Chi tiết OT</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Hoạt động gần đây */}
          <div>
            <div className="px-4 sm:px-5 py-2.5 border-b border-slate-200/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
                <History className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Hoạt động gần đây</span>
              </div>
              {hasPermission(currentUser, 'audit', 'view') && (
                <button
                  type="button"
                  onClick={() => onNavigate('audit')}
                  className="text-xs font-semibold text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Xem lịch sử
                </button>
              )}
            </div>

            {recentAuditLogs.length === 0 ? (
              <div className="px-4 sm:px-5 py-5 text-xs text-slate-500">
                Chưa có nhật ký thay đổi gần đây.
              </div>
            ) : (
              <ul className="divide-y divide-slate-200/70">
                {recentAuditLogs.map((log) => {
                  const performer = findMemberForAuditLog(log, members);
                  return (
                    <li key={log.id} className="px-4 sm:px-5 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 min-w-0">
                          <MemberAvatar
                            member={performer}
                            name={log.userName}
                            size="2xs"
                          />
                          <span className="truncate">{log.userName}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                          {formatDisplayDateTime(log.timestamp || log.formattedTime)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-600 truncate">
                        {log.details}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
