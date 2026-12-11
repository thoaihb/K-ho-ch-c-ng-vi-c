import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Eye,
  Image as ImageIcon,
  Info,
  Package,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
} from '../services/googleDriveWebhook';
import {
  AttachmentItem,
  INCIDENT_SEVERITY_LABELS,
  INCIDENT_STATUSES,
  IncidentEntry,
  IncidentFilter,
  IncidentStatus,
  MachineProject,
  TeamMember,
} from '../types/workplan';
import { findMachineForRecord, normalizeMachineName } from '../utils/machines';
import {
  computeIncidentStats,
  filterIncidents,
  getIncidentSeverity,
} from '../utils/operations';
import { formatFileSize } from '../utils/workplan';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayTimeRangeText,
} from '../utils/dateFormat';
import { formatUsedSparePartLabel } from '../utils/incidentSpareParts';
import { isImageFile } from '../utils/imageCompressor';
import { hasPermission } from '../utils/rbac';
import {
  buildIncidentZaloMessage,
  copyTextToClipboard,
} from '../utils/zaloReport';
import { MemberAvatar } from './MemberAvatar';
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_TIME_RANGE,
  MOBILE_LOAD_MORE_STEP,
  PageSizeOption,
  paginateItems,
  sliceMobileVisibleItems,
} from '../utils/listPagination';
import {
  DesktopPaginationBar,
  MobileLoadMoreFooter,
  TimeRangeFilterControl,
} from './TablePaginationBar';
import {
  ResponsiveTableScrollContainer,
  shouldHandleRowDoubleClick,
} from './ResponsiveTableScrollContainer';

interface IncidentsViewProps {
  entries: IncidentEntry[];
  members: TeamMember[];
  machines: MachineProject[];
  currentUser?: TeamMember | null;
  isSupabaseConnected?: boolean;
  isLoadingOlderYears?: boolean;
  hasLoadedAllYears?: boolean;
  onLoadYearData?: (target: number | 'all') => void;
  onOpenAddModal: () => void;
  onEditEntry: (entry: IncidentEntry) => void;
  onStatusChange: (id: string, status: IncidentStatus) => void;
  onDeleteEntry: (id: string) => void;
  onPreviewAttachment: (attachment: AttachmentItem) => void;
  onOpenMachineDetail: (machine: MachineProject) => void;
}

function getIncidentStatusStyle(
  status: IncidentStatus,
  selected: boolean
): string {
  if (!selected) {
    return 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-transparent';
  }
  if (status === 'Đã khắc phục') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold';
  }
  if (status === 'Theo dõi thêm') {
    return 'bg-amber-50 text-amber-800 border-amber-200 font-semibold';
  }
  return 'bg-red-50 text-red-800 border-red-200 font-semibold';
}

export function IncidentsView({
  entries,
  members,
  machines,
  currentUser,
  isSupabaseConnected = false,
  isLoadingOlderYears = false,
  hasLoadedAllYears = false,
  onLoadYearData,
  onOpenAddModal,
  onEditEntry,
  onStatusChange,
  onDeleteEntry,
  onPreviewAttachment,
  onOpenMachineDetail,
}: IncidentsViewProps) {
  const canCreate = hasPermission(currentUser, 'incidents', 'create');
  const canUpdate = hasPermission(currentUser, 'incidents', 'update');
  const canDelete = hasPermission(currentUser, 'incidents', 'delete');
  const currentYear = new Date().getFullYear();
  const isEarlyYear = new Date().getMonth() <= 2;

  const [filter, setFilter] = useState<IncidentFilter>({
    status: 'all',
    severity: 'all',
    assigneeId: 'all',
    machineId: 'all',
    search: '',
    timeRange: DEFAULT_TIME_RANGE,
  });
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(DEFAULT_PAGE_SIZE);
  const [mobileVisibleCount, setMobileVisibleCount] = useState<number>(
    MOBILE_LOAD_MORE_STEP
  );
  const [deletingEntry, setDeletingEntry] = useState<IncidentEntry | null>(
    null
  );
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [copiedIncidentId, setCopiedIncidentId] = useState<string | null>(null);

  const handleCopyIncidentZalo = async (
    entry: IncidentEntry,
    assigneeName?: string
  ) => {
    const message = buildIncidentZaloMessage(entry, { assigneeName });
    const ok = await copyTextToClipboard(message);
    if (ok) {
      setCopiedIncidentId(entry.id);
      window.setTimeout(() => {
        setCopiedIncidentId((cur) => (cur === entry.id ? null : cur));
      }, 2000);
    }
  };

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const unlinkedMachineNames = useMemo(() => {
    const knownNames = new Set(
      machines.map((m) => normalizeMachineName(m.name))
    );
    const seen = new Set<string>();
    const names: string[] = [];
    for (const entry of entries) {
      const trimmed = entry.machineName.trim();
      if (!trimmed) continue;
      const norm = normalizeMachineName(trimmed);
      if (knownNames.has(norm) || seen.has(norm)) continue;
      seen.add(norm);
      names.push(trimmed);
    }
    return names;
  }, [entries, machines]);

  const stats = useMemo(() => computeIncidentStats(entries), [entries]);
  const filteredEntries = useMemo(
    () => filterIncidents(entries, filter, members, machines),
    [entries, filter, members, machines]
  );

  const activeTimeRange = filter.timeRange ?? DEFAULT_TIME_RANGE;

  useEffect(() => {
    setPage(1);
    setMobileVisibleCount(MOBILE_LOAD_MORE_STEP);
  }, [
    filter.status,
    filter.severity,
    filter.assigneeId,
    filter.machineId,
    filter.search,
    activeTimeRange,
  ]);

  const desktopPage = useMemo(
    () => paginateItems(filteredEntries, page, pageSize),
    [filteredEntries, page, pageSize]
  );

  const mobileSlice = useMemo(
    () => sliceMobileVisibleItems(filteredEntries, mobileVisibleCount),
    [filteredEntries, mobileVisibleCount]
  );

  const hasActiveFilter =
    filter.status !== 'all' ||
    (filter.severity && filter.severity !== 'all') ||
    filter.assigneeId !== 'all' ||
    filter.machineId !== 'all' ||
    activeTimeRange !== DEFAULT_TIME_RANGE ||
    filter.search.trim().length > 0;

  return (
    <div className="space-y-5">
      {/* 5 Soft Gradient Tiered KPI Cards */}
      <section
        aria-label="Thống kê sự cố kỹ thuật"
        className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3.5"
      >
        {/* Thẻ 1 – Tổng số sự cố */}
        <div className="col-span-2 lg:col-span-1 bg-gradient-to-br from-slate-50 to-indigo-50/70 border border-indigo-200/70 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight">
              Tổng số sự cố
            </p>
            <p
              data-testid="incidents-total-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 leading-none"
            >
              {stats.total}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-slate-500 font-medium">
              Đã ghi nhận trong nhật ký
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-indigo-100/80 border border-indigo-200/60 text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
            <Wrench className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 2 – Lỗi nghiêm trọng */}
        <div className="bg-gradient-to-br from-rose-50 to-red-100/60 border border-red-300/80 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-[#DC2626] leading-tight">
              Lỗi nghiêm trọng
            </p>
            <p
              data-testid="incidents-critical-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#DC2626] leading-none"
            >
              {stats.critical}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-red-700/90 font-medium">
              Dừng chuyền / mất an toàn
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ShieldAlert className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 3 – Đang xử lý */}
        <div className="bg-gradient-to-br from-red-50/90 to-rose-50/70 border border-red-200/80 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-red-700 leading-tight">
              Đang xử lý
            </p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-red-700 leading-none">
              {stats.inProgress}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-red-600/90 font-medium">
              Cần ưu tiên khắc phục
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-red-100/80 border border-red-200/70 text-red-700 flex items-center justify-center shrink-0 shadow-xs">
            <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 4 – Theo dõi thêm */}
        <div className="bg-gradient-to-br from-amber-50/90 to-orange-50/70 border border-amber-200/80 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-amber-700 leading-tight">
              Theo dõi thêm
            </p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-700 leading-none">
              {stats.monitoring}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-amber-600/90 font-medium">
              Kiểm tra độ ổn định
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-100/80 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0 shadow-xs">
            <Eye className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 5 – Đã khắc phục */}
        <div className="bg-gradient-to-br from-emerald-50/90 to-teal-50/70 border border-emerald-200/80 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-emerald-700 leading-tight">
              Đã khắc phục
            </p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700 leading-none">
              {stats.resolved}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-emerald-600/90 font-medium">
              Vận hành bình thường
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-100/80 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="Bộ lọc nhật ký sự cố"
        className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Lọc theo trạng thái sự cố"
            className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
          >
            {(['all', ...INCIDENT_STATUSES] as const).map((st) => {
              const active = filter.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter((prev) => ({ ...prev, status: st }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'Tất cả' : st}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Lọc theo cấp độ lỗi"
            className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
          >
            {(
              [
                { value: 'all', label: 'Tất cả mức độ' },
                { value: 'critical', label: 'Lỗi nghiêm trọng' },
                { value: 'normal', label: 'Bình thường' },
              ] as const
            ).map((opt) => {
              const active = (filter.severity ?? 'all') === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setFilter((prev) => ({ ...prev, severity: opt.value }))
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? opt.value === 'critical'
                        ? 'bg-red-600 text-white shadow-xs font-semibold'
                        : 'bg-white text-slate-900 shadow-xs font-semibold'
                      : opt.value === 'critical'
                      ? 'text-red-700 hover:bg-red-50'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.value === 'critical' && (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="inc-filter-machine"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Máy / Cụm máy:
            </label>
            <select
              id="inc-filter-machine"
              value={filter.machineId}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, machineId: e.target.value }))
              }
              className="h-9 max-w-[230px] px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="all">Tất cả máy</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
              {unlinkedMachineNames.map((name) => (
                <option key={name} value={`name:${name}`}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="inc-filter-assignee"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Người xử lý:
            </label>
            <select
              id="inc-filter-assignee"
              value={filter.assigneeId}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, assigneeId: e.target.value }))
              }
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="all">Tất cả thành viên</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-60 sm:flex-initial">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm kiếm sự cố, tên máy"
              placeholder="Tìm cụm máy, mô tả lỗi..."
              value={filter.search}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, search: e.target.value }))
              }
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            Hiển thị {filteredEntries.length}/{entries.length}
          </span>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() =>
                setFilter({
                  status: 'all',
                  severity: 'all',
                  assigneeId: 'all',
                  machineId: 'all',
                  search: '',
                  timeRange: DEFAULT_TIME_RANGE,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer shadow-2xs ml-auto"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>+ Báo sự cố</span>
            </button>
          )}
        </div>
        </div>

        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <TimeRangeFilterControl
            id="incidents-time-range"
            ariaLabel="Lọc nhật ký sự cố theo thời gian"
            value={activeTimeRange}
            onChange={(timeRange) => {
              setFilter((prev) => ({ ...prev, timeRange }));
              if (isSupabaseConnected && onLoadYearData && !hasLoadedAllYears) {
                if (timeRange === 'all') {
                  onLoadYearData('all');
                } else if (timeRange === 'last_3_months' && isEarlyYear) {
                  onLoadYearData(currentYear - 1);
                }
              }
            }}
          />

          {isSupabaseConnected && onLoadYearData && !hasLoadedAllYears && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>
                {isLoadingOlderYears
                  ? 'Đang tải sự cố năm cũ...'
                  : `Đang tải năm ${currentYear} (+ sự cố đang mở)`}
              </span>
              <button
                type="button"
                disabled={isLoadingOlderYears}
                onClick={() => {
                  onLoadYearData('all');
                  setFilter((prev) => ({ ...prev, timeRange: 'all' }));
                }}
                className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md cursor-pointer disabled:opacity-50"
              >
                Tải thêm năm cũ
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Table / Empty State */}
      {filteredEntries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            {entries.length > 0
              ? 'Không tìm thấy sự cố phù hợp'
              : 'Chưa có nhật ký sự cố nào'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            {entries.length > 0
              ? 'Thử thay đổi bộ lọc trạng thái, cấp độ lỗi, người xử lý hoặc từ khóa.'
              : 'Ghi nhận lỗi phát sinh và phương án khắc phục trong quá trình lắp ráp, chạy thử.'}
          </p>
          <div className="mt-5">
            {entries.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setFilter({
                    status: 'all',
                    severity: 'all',
                    assigneeId: 'all',
                    machineId: 'all',
                    search: '',
                    timeRange: 'all',
                  })
                }
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            ) : canCreate ? (
              <button
                type="button"
                onClick={onOpenAddModal}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Ghi nhận sự cố đầu tiên</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="md:bg-white md:border md:border-slate-200/80 md:rounded-xl md:shadow-sm md:overflow-hidden">
          {/* Desktop Table */}
          <ResponsiveTableScrollContainer>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200/90 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  <th scope="col" className="py-3 px-2 text-center w-11">
                    STT
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-24 whitespace-nowrap">
                    Ngày gặp lỗi
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-24 whitespace-nowrap">
                    Thời gian sửa chữa
                  </th>
                  <th scope="col" className="py-3 px-2.5 min-w-[135px] max-w-[180px]">
                    Tên máy / Cụm máy
                  </th>
                  <th scope="col" className="py-3 px-2.5 min-w-[165px] max-w-[230px]">
                    Mô tả lỗi
                  </th>
                  <th scope="col" className="py-3 px-2.5 min-w-[165px] max-w-[230px]">
                    Cách khắc phục
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-28">
                    Người xử lý
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-28 whitespace-nowrap">
                    Cấp độ lỗi
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-32">
                    Trạng thái
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-32">
                    File đính kèm
                  </th>
                  <th
                    scope="col"
                    className="sticky right-0 z-20 bg-slate-100 py-3 px-2.5 text-right w-[186px] whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80"
                  >
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {desktopPage.items.map((entry, idx) => {
                  const member = memberMap.get(entry.assigneeId);
                  const linkedMachine = findMachineForRecord(
                    machines,
                    entry.machineId,
                    entry.machineName
                  );
                  const attachments = entry.attachments ?? [];
                  const severity = getIncidentSeverity(entry);
                  const isCritical = severity === 'critical';
                  const isUnresolvedCritical =
                    isCritical && entry.status !== 'Đã khắc phục';
                  return (
                    <tr
                      key={entry.id}
                      onDoubleClick={(e) => {
                        if (canUpdate && shouldHandleRowDoubleClick(e.target)) {
                          onEditEntry(entry);
                        }
                      }}
                      title={
                        canUpdate
                          ? 'Nhấn đúp vào dòng để chỉnh sửa nhanh'
                          : undefined
                      }
                      className={`group align-top transition-colors ${
                        isUnresolvedCritical
                          ? 'bg-red-50/45 hover:bg-red-50/75'
                          : isCritical
                          ? 'bg-red-50/20 hover:bg-red-50/45'
                          : 'hover:bg-blue-50/40'
                      }`}
                    >
                      <td
                        className={`py-3 px-2 text-center font-mono tabular-nums text-xs font-semibold ${
                          isCritical
                            ? 'border-l-4 border-l-[#DC2626] text-red-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {desktopPage.offset + idx + 1}
                      </td>
                      <td className="py-3 px-2.5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatDisplayDateTime(entry.occurredAt)}
                      </td>
                      <td className="py-3 px-2.5 font-mono tabular-nums text-xs whitespace-nowrap">
                        {entry.repairTime ? (
                          <span className="text-slate-800 font-medium">
                            {formatDisplayTimeRangeText(entry.repairTime)}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-2.5 font-semibold leading-snug text-[13px] max-w-[180px] whitespace-normal break-words">
                        {linkedMachine ? (
                          <button
                            type="button"
                            onClick={() => onOpenMachineDetail(linkedMachine)}
                            className="text-left text-[#2563EB] hover:text-blue-800 hover:underline cursor-pointer whitespace-normal break-words"
                          >
                            {linkedMachine.name}
                          </button>
                        ) : canUpdate ? (
                          <button
                            type="button"
                            onClick={() => onEditEntry(entry)}
                            title="Nhấn để chỉnh sửa sự cố"
                            className="text-left text-slate-900 hover:text-[#2563EB] hover:underline cursor-pointer whitespace-normal break-words"
                          >
                            {entry.machineName}
                          </button>
                        ) : (
                          <span className="text-slate-900 whitespace-normal break-words">
                            {entry.machineName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-2.5 text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words max-w-[230px]">
                        {entry.description}
                      </td>
                      <td className="py-3 px-2.5 text-xs text-slate-600 leading-relaxed whitespace-pre-line break-words max-w-[230px]">
                        <div>{entry.resolution || '—'}</div>
                        {(entry.usedSpareParts ?? []).length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {(entry.usedSpareParts ?? []).map((sp) => (
                              <span
                                key={sp.sparePartId}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200/80 whitespace-normal"
                              >
                                <Package
                                  className="w-3 h-3 shrink-0 text-indigo-600"
                                  aria-hidden="true"
                                />
                                <span>
                                  Đã thay: {formatUsedSparePartLabel(sp)}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2.5 whitespace-normal break-words">
                        {member ? (
                          <div className="flex items-center gap-2 min-w-0">
                            <MemberAvatar
                              member={member}
                              size="xs"
                              ringClassName="ring-1 ring-slate-200"
                            />
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-slate-900 leading-snug truncate">
                                {member.name}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                                {member.role}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Chưa phân công
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-2.5 whitespace-nowrap">
                        {isCritical ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded-md bg-[#DC2626] text-white shadow-2xs whitespace-nowrap">
                            <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{INCIDENT_SEVERITY_LABELS.critical}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                            <Info className="w-3 h-3 shrink-0 text-blue-600" aria-hidden="true" />
                            <span>{INCIDENT_SEVERITY_LABELS.normal}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5">
                        {!canUpdate ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border font-medium ${getIncidentStatusStyle(
                              entry.status,
                              true
                            )}`}
                          >
                            {entry.status}
                          </span>
                        ) : (
                          <div
                            role="radiogroup"
                            aria-label={`Trạng thái sự cố ${entry.machineName}`}
                            className="flex flex-col gap-1"
                          >
                            {INCIDENT_STATUSES.map((st) => {
                              const selected = entry.status === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  onClick={() => onStatusChange(entry.id, st)}
                                  className={`w-full flex items-center gap-1.5 px-2 py-1 text-[11px] rounded border text-left transition-colors cursor-pointer whitespace-nowrap ${getIncidentStatusStyle(
                                    st,
                                    selected
                                  )}`}
                                >
                                  {selected ? (
                                    <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <Circle className="w-3 h-3 shrink-0 text-slate-300" aria-hidden="true" />
                                  )}
                                  <span>{st}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2.5">
                        {attachments.length === 0 ? (
                          <span className="text-xs text-slate-400">
                            Không có
                          </span>
                        ) : (
                          <ul className="space-y-1.5">
                            {attachments.map((att) => (
                              <li key={att.id}>
                                <button
                                  type="button"
                                  onClick={() => onPreviewAttachment(att)}
                                  className="w-full text-left inline-flex items-start gap-1 text-xs text-blue-700 hover:text-blue-900 hover:underline cursor-pointer"
                                  title={`${att.name} (${formatFileSize(att.size)})`}
                                >
                                  <Paperclip
                                    className="w-3 h-3 mt-0.5 shrink-0 text-slate-400"
                                    aria-hidden="true"
                                  />
                                  <span className="min-w-0 flex flex-col">
                                    <span className="break-all leading-snug">
                                      {att.name}
                                    </span>
                                    <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                                      {formatFileSize(att.size)}
                                    </span>
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td
                        className={`sticky right-0 z-10 transition-colors py-3 px-2.5 text-right whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80 ${
                          isUnresolvedCritical
                            ? 'bg-[#fef2f2] group-hover:bg-[#fee2e2]'
                            : isCritical
                            ? 'bg-[#fff8f8] group-hover:bg-[#fef2f2]'
                            : 'bg-white group-hover:bg-[#f0f7ff]'
                        }`}
                      >
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyIncidentZalo(entry, member?.name)
                            }
                            aria-label={`Copy tin báo Zalo sự cố "${entry.machineName}"`}
                            title="Copy nhanh tin báo sự cố để dán gửi nhóm Zalo"
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                              copiedIncidentId === entry.id
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                            }`}
                          >
                            {copiedIncidentId === entry.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                                <span>Đã copy</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                <span>Copy Zalo</span>
                              </>
                            )}
                          </button>
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => onEditEntry(entry)}
                              aria-label={`Sửa sự cố "${entry.machineName}"`}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeletingEntry(entry)}
                              aria-label={`Xóa sự cố "${entry.machineName}"`}
                              className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ResponsiveTableScrollContainer>

          <DesktopPaginationBar
            page={desktopPage.page}
            pageSize={pageSize}
            totalItems={desktopPage.totalItems}
            totalPages={desktopPage.totalPages}
            startIndex={desktopPage.startIndex}
            endIndex={desktopPage.endIndex}
            itemLabel="sự cố"
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />

          {/* Mobile Card View (< 768px) */}
          <div className="md:hidden space-y-3">
            {mobileSlice.items.map((entry, idx) => {
              const member = memberMap.get(entry.assigneeId);
              const linkedMachine = findMachineForRecord(
                machines,
                entry.machineId,
                entry.machineName
              );
              const severity = getIncidentSeverity(entry);
              const isCritical = severity === 'critical';
              const attachments = entry.attachments ?? [];
              const imageAttachments = attachments.filter((att) =>
                isImageFile(att.name, att.mimeType)
              );
              const otherAttachments = attachments.filter(
                (att) => !isImageFile(att.name, att.mimeType)
              );

              return (
                <article
                  key={entry.id}
                  data-testid={`incident-card-${entry.id}`}
                  className={`rounded-2xl border shadow-xs p-4 space-y-3 ${
                    isCritical
                      ? 'bg-red-50/40 border-red-300 ring-1 ring-red-100'
                      : 'bg-white border-slate-200/90'
                  }`}
                >
                  {/* Top Row: Severity Badge + Date + Delete */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-500">
                          #{idx + 1}
                        </span>
                        {isCritical ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-md bg-[#DC2626] text-white shadow-2xs">
                            <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{INCIDENT_SEVERITY_LABELS.critical}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            <Info className="w-3 h-3 text-blue-600 shrink-0" aria-hidden="true" />
                            <span>{INCIDENT_SEVERITY_LABELS.normal}</span>
                          </span>
                        )}
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {formatDisplayDateTime(entry.occurredAt)}
                        </span>
                      </div>

                      <h3 className="text-[15px] font-bold text-slate-900 leading-snug break-words">
                        {linkedMachine ? (
                          <button
                            type="button"
                            onClick={() => onOpenMachineDetail(linkedMachine)}
                            className="text-left text-[#2563EB] hover:underline cursor-pointer"
                          >
                            {linkedMachine.name}
                          </button>
                        ) : (
                          entry.machineName
                        )}
                      </h3>
                    </div>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeletingEntry(entry)}
                        aria-label={`Xóa sự cố "${entry.machineName}"`}
                        className="min-w-[36px] min-h-[36px] -mr-1 -mt-1 flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-xl cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {/* Description & Resolution */}
                  <div className="space-y-1.5 text-xs leading-relaxed">
                    <p className="text-slate-800 whitespace-pre-line break-words">
                      <span className="font-bold text-slate-900">Mô tả lỗi: </span>
                      {entry.description}
                    </p>
                    {entry.resolution && (
                      <p className="text-slate-600 bg-white/80 border border-slate-200/80 rounded-xl px-3 py-2 whitespace-pre-line break-words">
                        <span className="font-semibold text-emerald-800">
                          Khắc phục:{' '}
                        </span>
                        {entry.resolution}
                      </p>
                    )}
                    {(entry.usedSpareParts ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {(entry.usedSpareParts ?? []).map((sp) => (
                          <span
                            key={sp.sparePartId}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200/80"
                          >
                            <Package
                              className="w-3 h-3 shrink-0 text-indigo-600"
                              aria-hidden="true"
                            />
                            <span>
                              Đã thay: {formatUsedSparePartLabel(sp)}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Image Thumbnails Strip */}
                  {imageAttachments.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pb-0.5">
                      {imageAttachments.map((att) => {
                        const driveId = extractGoogleDriveFileId(
                          att.directImageUrl ||
                            att.viewUrl ||
                            att.externalUrl ||
                            ''
                        );
                        const thumbUrl =
                          att.directImageUrl ||
                          att.dataUrl ||
                          (driveId ? getGoogleDriveDirectImageUrl(driveId) : '');
                        const isBroken = Boolean(brokenThumbs[att.id]);

                        if (!thumbUrl || isBroken) {
                          return (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => onPreviewAttachment(att)}
                              aria-label={`Xem ảnh ${att.name}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-700 font-medium hover:bg-blue-100 cursor-pointer"
                            >
                              <ImageIcon
                                className="w-3.5 h-3.5 shrink-0 text-blue-600"
                                aria-hidden="true"
                              />
                              <span className="truncate max-w-[170px]">
                                {att.name}
                              </span>
                            </button>
                          );
                        }

                        return (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => onPreviewAttachment(att)}
                            aria-label={`Xem ảnh ${att.name}`}
                            className="relative w-16 h-16 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden shrink-0 cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all"
                          >
                            <img
                              src={thumbUrl}
                              alt={att.name}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenThumbs((prev) => ({
                                  ...prev,
                                  [att.id]: true,
                                }))
                              }
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {otherAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {otherAttachments.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => onPreviewAttachment(att)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-blue-700 cursor-pointer"
                        >
                          <Paperclip className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate max-w-[160px] font-medium">
                            {att.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Meta Row: Assignee & Repair Time */}
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 text-xs">
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-500 block">
                        Người xử lý
                      </span>
                      {member ? (
                        <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                          <MemberAvatar member={member} size="2xs" />
                          <span className="font-semibold text-slate-900 truncate">
                            {member.name}
                          </span>
                        </div>
                      ) : (
                        <span className="font-semibold text-slate-400 truncate block mt-0.5">
                          Chưa phân công
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-500 block">
                        Thời gian sửa
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                        <Clock className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                        <span>
                          {entry.repairTime
                            ? formatDisplayTimeRangeText(entry.repairTime)
                            : '-'}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Quick Status Pills */}
                  {!canUpdate ? (
                    <div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border font-semibold ${getIncidentStatusStyle(
                          entry.status,
                          true
                        )}`}
                      >
                        {entry.status}
                      </span>
                    </div>
                  ) : (
                    <div
                      role="radiogroup"
                      aria-label={`Trạng thái sự cố ${entry.machineName}`}
                      className="grid grid-cols-3 gap-1.5"
                    >
                      {INCIDENT_STATUSES.map((st) => {
                        const selected = entry.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => onStatusChange(entry.id, st)}
                            className={`min-h-[38px] inline-flex items-center justify-center gap-1 px-1.5 py-1.5 text-[11px] rounded-xl border transition-colors cursor-pointer ${getIncidentStatusStyle(
                              st,
                              selected
                            )}`}
                          >
                            {selected ? (
                              <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <Circle className="w-3 h-3 shrink-0 text-slate-300" aria-hidden="true" />
                            )}
                            <span className="truncate">{st}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Thumb-Friendly Primary Actions */}
                  <div className="flex items-center gap-2">
                    {canUpdate && (
                      <button
                        type="button"
                        onClick={() => onEditEntry(entry)}
                        className={`flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                          isCritical && entry.status !== 'Đã khắc phục'
                            ? 'bg-[#DC2626] hover:bg-red-700 text-white shadow-xs'
                            : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'
                        }`}
                      >
                        <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Cập nhật xử lý</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyIncidentZalo(entry, member?.name)
                      }
                      aria-label={`Copy tin báo Zalo sự cố "${entry.machineName}"`}
                      className={`${
                        canUpdate ? 'shrink-0' : 'flex-1'
                      } min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        copiedIncidentId === entry.id
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                      }`}
                    >
                      {copiedIncidentId === entry.id ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                          <span>Đã copy</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Copy tin báo Zalo</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}

            <MobileLoadMoreFooter
              visibleCount={mobileSlice.visibleCount}
              totalItems={filteredEntries.length}
              remainingCount={mobileSlice.remainingCount}
              itemLabel="sự cố"
              onLoadMore={() =>
                setMobileVisibleCount((prev) => prev + MOBILE_LOAD_MORE_STEP)
              }
            />
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inc-delete-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h2
                id="inc-delete-title"
                className="text-base font-bold text-slate-900"
              >
                Xác nhận xóa nhật ký sự cố
              </h2>
              <button
                type="button"
                onClick={() => setDeletingEntry(null)}
                aria-label="Đóng xác nhận xóa sự cố"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-6 space-y-2">
              <p className="text-sm text-slate-700">
                Bạn có chắc chắn muốn xóa bản ghi sự cố này không?
              </p>
              <p className="text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                {formatDisplayDate(deletingEntry.occurredAt)} —{' '}
                {deletingEntry.machineName}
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
  );
}
