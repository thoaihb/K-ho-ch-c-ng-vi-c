import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Boxes,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Cog,
  Eye,
  Gauge,
  Layers,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  IncidentEntry,
  MACHINE_STATUSES,
  MachineDateSortOrder,
  MachineFilter,
  MachineLineFilter,
  MachineProject,
  MachineStatus,
  MaterialItem,
  PRODUCTION_LINES,
  ProductionLine,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  DEFAULT_MACHINE_SORT_ORDER,
  DEFAULT_MACHINE_TIME_RANGE,
  MACHINE_DATE_SORT_OPTIONS,
  computeMachineLineCounts,
  computeMachineProfile,
  computeMachineStats,
  filterMachines,
  getMachineTimeRangeOptions,
  getProductionLineBadgeClass,
} from '../utils/machines';
import { formatDisplayDate } from '../utils/dateFormat';
import { hasPermission } from '../utils/rbac';
import {
  ResponsiveTableScrollContainer,
  shouldHandleRowDoubleClick,
} from './ResponsiveTableScrollContainer';

interface MachinesViewProps {
  machines: MachineProject[];
  tasks: WorkTask[];
  materials: MaterialItem[];
  incidents: IncidentEntry[];
  currentUser?: TeamMember | null;
  onOpenAddModal: () => void;
  onEditMachine: (machine: MachineProject) => void;
  onStatusChange: (id: string, status: MachineStatus) => void;
  onDeleteMachine: (id: string) => void;
  onOpenMachineDetail: (machine: MachineProject) => void;
  onOpenMachineQr?: (machine: MachineProject) => void;
}

function getMachineStatusStyle(
  status: MachineStatus,
  selected: boolean
): string {
  if (!selected) {
    return 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-transparent';
  }
  if (status === 'Đã bàn giao') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold';
  }
  if (status === 'Chạy thử FAT/SAT') {
    return 'bg-indigo-50 text-indigo-800 border-indigo-200 font-semibold';
  }
  if (status === 'Huỷ bỏ') {
    return 'bg-red-50 text-red-700 border-red-200 font-semibold';
  }
  return 'bg-blue-50 text-blue-800 border-blue-200 font-semibold';
}

export function MachinesView({
  machines,
  tasks,
  materials,
  incidents,
  currentUser,
  onOpenAddModal,
  onEditMachine,
  onStatusChange,
  onDeleteMachine,
  onOpenMachineDetail,
  onOpenMachineQr,
}: MachinesViewProps) {
  const canCreate = hasPermission(currentUser, 'machines', 'create');
  const canUpdate = hasPermission(currentUser, 'machines', 'update');
  const canDelete = hasPermission(currentUser, 'machines', 'delete');

  const [filter, setFilter] = useState<MachineFilter>({
    status: 'all',
    line: 'all',
    search: '',
    timeRange: DEFAULT_MACHINE_TIME_RANGE,
    sortOrder: DEFAULT_MACHINE_SORT_ORDER,
  });
  const [groupByLine, setGroupByLine] = useState(false);
  const [deletingMachine, setDeletingMachine] = useState<MachineProject | null>(
    null
  );

  const activeTimeRange = filter.timeRange ?? DEFAULT_MACHINE_TIME_RANGE;
  const activeSortOrder = filter.sortOrder ?? DEFAULT_MACHINE_SORT_ORDER;
  const activeLineFilter: MachineLineFilter = filter.line ?? 'all';
  const timeRangeOptions = useMemo(() => getMachineTimeRangeOptions(), []);

  const stats = useMemo(() => computeMachineStats(machines), [machines]);
  const lineCounts = useMemo(() => computeMachineLineCounts(machines), [machines]);
  const filteredMachines = useMemo(
    () =>
      filterMachines(machines, {
        ...filter,
        line: activeLineFilter,
        timeRange: activeTimeRange,
        sortOrder: activeSortOrder,
      }),
    [machines, filter, activeLineFilter, activeTimeRange, activeSortOrder]
  );

  const profileMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeMachineProfile>>();
    for (const machine of machines) {
      map.set(
        machine.id,
        computeMachineProfile(machine, tasks, materials, incidents)
      );
    }
    return map;
  }, [machines, tasks, materials, incidents]);

  const groupedMachines = useMemo(() => {
    if (!groupByLine) return [];
    const order: Array<ProductionLine | 'unassigned'> =
      activeSortOrder === 'line_desc'
        ? ['unassigned', ...[...PRODUCTION_LINES].reverse()]
        : [...PRODUCTION_LINES, 'unassigned'];
    const map = new Map<ProductionLine | 'unassigned', MachineProject[]>();
    for (const key of order) map.set(key, []);
    for (const m of filteredMachines) {
      const key = m.line && PRODUCTION_LINES.includes(m.line) ? m.line : 'unassigned';
      map.get(key)!.push(m);
    }
    return order
      .map((key) => {
        const items = map.get(key) ?? [];
        const avgProgress =
          items.length > 0
            ? Math.round(
                items.reduce(
                  (sum, m) => sum + (profileMap.get(m.id)?.averageProgress ?? 0),
                  0
                ) / items.length
              )
            : 0;
        return { key, items, avgProgress };
      })
      .filter((g) => g.items.length > 0);
  }, [groupByLine, filteredMachines, activeSortOrder, profileMap]);

  const hasActiveFilter =
    filter.status !== 'all' ||
    activeLineFilter !== 'all' ||
    filter.search.trim().length > 0 ||
    activeTimeRange !== DEFAULT_MACHINE_TIME_RANGE;

  const handleResetFilters = () => {
    setFilter((prev) => ({
      status: 'all',
      line: 'all',
      search: '',
      timeRange: DEFAULT_MACHINE_TIME_RANGE,
      sortOrder: prev.sortOrder ?? DEFAULT_MACHINE_SORT_ORDER,
    }));
  };

  const handleToggleDateSort = () => {
    setFilter((prev) => {
      const current = prev.sortOrder ?? DEFAULT_MACHINE_SORT_ORDER;
      const next: MachineDateSortOrder =
        current === 'newest' ? 'oldest' : 'newest';
      return { ...prev, sortOrder: next };
    });
  };

  const handleToggleLineSort = () => {
    setFilter((prev) => {
      const current = prev.sortOrder ?? DEFAULT_MACHINE_SORT_ORDER;
      const next: MachineDateSortOrder =
        current === 'line_asc' ? 'line_desc' : 'line_asc';
      return { ...prev, sortOrder: next };
    });
  };

  return (
    <div className="space-y-5">
      {/* 4 Soft Gradient Tiered KPI Cards */}
      <section
        aria-label="Thống kê danh mục máy và dự án"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
      >
        {/* Thẻ 1 – Tổng số máy / dự án */}
        <div className="bg-gradient-to-br from-slate-50 to-indigo-50/70 border border-indigo-200/70 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-600">Tổng số máy / dự án</p>
            <p
              data-testid="machines-total-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900"
            >
              {stats.total}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 font-medium">
              Huỷ bỏ:{' '}
              <span className="font-semibold text-red-700">{stats.paused}</span>
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-100/80 border border-indigo-200/60 text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
            <Boxes className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 2 – Đang triển khai */}
        <div className="bg-gradient-to-br from-blue-50/90 to-sky-50/80 border border-blue-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-blue-700">Đang triển khai</p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-blue-700">
              {stats.inProgress}
            </p>
            <p className="mt-1.5 text-xs text-blue-600/90 font-medium">Thiết kế & lắp ráp</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-100/80 border border-blue-200/70 text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
            <Cog className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 3 – Chạy thử FAT/SAT */}
        <div className="bg-gradient-to-br from-amber-50/90 to-orange-50/70 border border-amber-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-amber-700">Chạy thử FAT/SAT</p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-700">
              {stats.testing}
            </p>
            <p className="mt-1.5 text-xs text-amber-600/90 font-medium">Kiểm thử & hiệu chỉnh</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-100/80 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0 shadow-xs">
            <Gauge className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 4 – Đã bàn giao */}
        <div className="bg-gradient-to-br from-emerald-50/90 to-teal-50/70 border border-emerald-200/80 rounded-xl p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-emerald-700">Đã bàn giao</p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700">
              {stats.delivered}
            </p>
            <p className="mt-1.5 text-xs text-emerald-600/90 font-medium">Nghiệm thu hoàn chỉnh</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-100/80 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="Bộ lọc danh mục máy"
        className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Lọc theo trạng thái máy"
            className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
          >
            {(['all', ...MACHINE_STATUSES] as const).map((st) => {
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

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-64 sm:flex-initial">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Tìm kiếm mã máy, tên máy"
                placeholder="Tìm mã máy, tên dự án..."
                value={filter.search}
                onChange={(e) =>
                  setFilter((prev) => ({ ...prev, search: e.target.value }))
                }
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Xóa bộ lọc</span>
              </button>
            )}
          </div>
        </div>

        {/* Time Range Filter & Chronological Sort Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>Ngày bắt đầu:</span>
            </span>

            <div
              role="group"
              aria-label="Lọc nhanh theo mốc thời gian ngày bắt đầu"
              className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
            >
              {timeRangeOptions.map((option) => {
                const active = activeTimeRange === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setFilter((prev) => ({ ...prev, timeRange: option.value }))
                    }
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#2563EB] shadow-xs font-semibold ring-1 ring-blue-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <span
              data-testid="machines-filtered-count"
              className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap"
            >
              Hiển thị {filteredMachines.length} / {machines.length} máy
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start xl:self-auto">
            <button
              type="button"
              aria-pressed={groupByLine}
              onClick={() => {
                setGroupByLine((prev) => {
                  const next = !prev;
                  if (
                    next &&
                    activeSortOrder !== 'line_asc' &&
                    activeSortOrder !== 'line_desc'
                  ) {
                    setFilter((f) => ({ ...f, sortOrder: 'line_asc' }));
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                groupByLine
                  ? 'bg-[#143A66] text-white border-[#143A66] shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
              title="Bật/tắt gom nhóm các dự án theo từng LINE sản xuất"
            >
              <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Gom nhóm theo LINE</span>
            </button>

            <label
              htmlFor="machines-date-sort"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>Sắp xếp:</span>
            </label>
            <select
              id="machines-date-sort"
              aria-label="Sắp xếp danh mục máy"
              value={activeSortOrder}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  sortOrder: e.target.value as MachineDateSortOrder,
                }))
              }
              className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
            >
              {MACHINE_DATE_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Production LINE Filter Pills */}
        <div
          role="group"
          aria-label="Lọc nhanh theo LINE sản xuất"
          className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5"
        >
          <span className="text-xs font-semibold text-slate-600 mr-1 whitespace-nowrap">
            LINE:
          </span>
          <button
            type="button"
            aria-pressed={activeLineFilter === 'all'}
            onClick={() => setFilter((prev) => ({ ...prev, line: 'all' }))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full border transition-all cursor-pointer whitespace-nowrap ${
              activeLineFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900 font-semibold shadow-2xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 font-medium'
            }`}
          >
            <span>Tất cả LINE</span>
            <span
              className={`font-mono text-[11px] ${
                activeLineFilter === 'all' ? 'text-slate-200' : 'text-slate-400'
              }`}
            >
              ({lineCounts.all})
            </span>
          </button>

          {PRODUCTION_LINES.map((ln) => {
            const active = activeLineFilter === ln;
            const badgeClass = getProductionLineBadgeClass(ln);
            return (
              <button
                key={ln}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setFilter((prev) => ({
                    ...prev,
                    line: prev.line === ln ? 'all' : ln,
                  }))
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full border transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? `${badgeClass} font-bold ring-2 ring-offset-1 ring-current/25 shadow-2xs`
                    : `${badgeClass} opacity-80 hover:opacity-100 font-medium`
                }`}
              >
                <span>{ln}</span>
                <span className="font-mono text-[11px] opacity-80">
                  ({lineCounts[ln]})
                </span>
              </button>
            );
          })}

          {lineCounts.unassigned > 0 && (
            <button
              type="button"
              aria-pressed={activeLineFilter === 'unassigned'}
              onClick={() =>
                setFilter((prev) => ({
                  ...prev,
                  line: prev.line === 'unassigned' ? 'all' : 'unassigned',
                }))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full border transition-all cursor-pointer whitespace-nowrap ${
                activeLineFilter === 'unassigned'
                  ? 'bg-slate-200 text-slate-900 border-slate-400 font-bold'
                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 font-medium'
              }`}
            >
              <span>Chưa phân loại</span>
              <span className="font-mono text-[11px] opacity-80">
                ({lineCounts.unassigned})
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Table / Empty State */}
      {filteredMachines.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            {machines.length > 0
              ? 'Không tìm thấy máy / dự án phù hợp'
              : 'Chưa có máy / dự án nào'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            {machines.length > 0
              ? 'Thử thay đổi bộ lọc trạng thái, mốc thời gian hoặc từ khóa tìm kiếm.'
              : 'Tạo danh mục máy chuẩn để liên kết xuyên suốt Kế hoạch công việc, BOM vật tư và Nhật ký sự cố.'}
          </p>
          <div className="mt-5">
            {machines.length > 0 ? (
              <button
                type="button"
                onClick={handleResetFilters}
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
                <span>Thêm máy / dự án đầu tiên</span>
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
                  <th scope="col" className="py-3 px-2.5 text-center w-11">
                    STT
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-24 whitespace-nowrap">
                    Mã máy
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-28 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={handleToggleLineSort}
                      title={
                        activeSortOrder === 'line_asc'
                          ? 'Đang sắp xếp theo LINE (S → U → C → 2IN1 → E → FAN MOTOR → M) — Nhấn để đảo chiều'
                          : activeSortOrder === 'line_desc'
                            ? 'Đang sắp xếp theo LINE (đảo ngược) — Nhấn để đổi về S → U → C → 2IN1 → E → FAN MOTOR → M'
                            : 'Nhấn để sắp xếp & nhóm theo LINE sản xuất'
                      }
                      aria-label="Sắp xếp theo LINE sản xuất"
                      className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold cursor-pointer rounded px-1 -mx-1 py-0.5 transition-colors ${
                        activeSortOrder === 'line_asc' || activeSortOrder === 'line_desc'
                          ? 'text-[#2563EB] hover:bg-blue-50'
                          : 'text-slate-700 hover:text-slate-900 hover:bg-slate-200/60'
                      }`}
                    >
                      <span>LINE</span>
                      {activeSortOrder === 'line_asc' ? (
                        <ArrowDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : activeSortOrder === 'line_desc' ? (
                        <ArrowUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
                      )}
                    </button>
                  </th>
                  <th scope="col" className="py-3 px-3 min-w-[195px] max-w-[260px]">
                    Tên máy / Dự án (Nhấn để xem hồ sơ)
                  </th>
                  <th scope="col" className="py-3 px-3 min-w-[180px] max-w-[260px]">
                    Mô tả tổng quan
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-32 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={handleToggleDateSort}
                      title={
                        activeSortOrder === 'newest'
                          ? 'Đang sắp xếp mới nhất trước — Nhấn để đổi sang cũ nhất trước'
                          : activeSortOrder === 'oldest'
                            ? 'Đang sắp xếp cũ nhất trước — Nhấn để đổi sang mới nhất trước'
                            : 'Nhấn để sắp xếp theo Ngày bắt đầu (mới nhất trước)'
                      }
                      aria-label="Sắp xếp theo Ngày bắt đầu"
                      className={`inline-flex items-center gap-1 uppercase tracking-wider font-semibold cursor-pointer rounded px-1 -mx-1 py-0.5 transition-colors ${
                        activeSortOrder === 'newest' || activeSortOrder === 'oldest'
                          ? 'text-[#2563EB] hover:bg-blue-50'
                          : 'text-slate-700 hover:text-slate-900 hover:bg-slate-200/60'
                      }`}
                    >
                      <span>Ngày bắt đầu</span>
                      {activeSortOrder === 'newest' ? (
                        <ArrowDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : activeSortOrder === 'oldest' ? (
                        <ArrowUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
                      )}
                    </button>
                  </th>
                  <th scope="col" className="py-3 px-2.5 min-w-[158px] whitespace-nowrap">
                    Trạng thái chung
                  </th>
                  <th scope="col" className="py-3 px-2.5 min-w-[175px] whitespace-nowrap">
                    Hồ sơ liên kết
                  </th>
                  <th
                    scope="col"
                    className="sticky right-0 z-20 bg-slate-100 py-3 px-2.5 text-right w-[150px] whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80"
                  >
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {(() => {
                  let runningIdx = 0;
                  const renderRow = (machine: MachineProject) => {
                    runningIdx += 1;
                    const rowNumber = runningIdx;
                    const profile = profileMap.get(machine.id);
                    const avgProgress = profile?.averageProgress ?? 0;
                    return (
                      <tr
                        key={machine.id}
                        onDoubleClick={(e) => {
                          if (canUpdate && shouldHandleRowDoubleClick(e.target)) {
                            onEditMachine(machine);
                          }
                        }}
                        title={
                          canUpdate
                            ? 'Nhấn đúp vào dòng để chỉnh sửa nhanh'
                            : undefined
                        }
                        className="group align-top hover:bg-blue-50/40 transition-colors"
                      >
                        <td className="py-3 px-2.5 text-center font-mono tabular-nums text-xs font-semibold text-slate-500">
                          {rowNumber}
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap">
                          <span className="inline-block px-2 py-1 text-xs font-mono font-semibold text-slate-800 bg-slate-100/90 border border-slate-200/80 rounded-md">
                            {machine.code}
                          </span>
                        </td>
                        <td className="py-3 px-2.5 whitespace-nowrap">
                          {machine.line ? (
                            <span
                              className={`inline-block px-2 py-1 text-[11px] font-bold border rounded-full ${getProductionLineBadgeClass(
                                machine.line
                              )}`}
                            >
                              {machine.line}
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-1 text-[11px] font-medium border rounded-full bg-slate-50 text-slate-400 border-slate-200">
                              Chưa phân loại
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-[260px] whitespace-normal break-words">
                          <button
                            type="button"
                            onClick={() => onOpenMachineDetail(machine)}
                            className="text-left font-semibold text-[#2563EB] hover:text-blue-800 hover:underline leading-snug cursor-pointer whitespace-normal break-words"
                          >
                            {machine.name}
                          </button>
                        </td>
                      <td className="py-3 px-3 text-xs text-slate-600 leading-relaxed whitespace-pre-line break-words max-w-[260px]">
                        {machine.description || '—'}
                      </td>
                      <td className="py-3 px-2.5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatDisplayDate(machine.startDate)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div
                          role="radiogroup"
                          aria-label={`Trạng thái chung của ${machine.name}`}
                          className="grid grid-cols-1 gap-1"
                        >
                          {MACHINE_STATUSES.map((st) => {
                            const selected = machine.status === st;
                            return (
                              <button
                                key={st}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => onStatusChange(machine.id, st)}
                                className={`w-full flex items-center gap-1.5 px-2 py-1 text-[11px] rounded border text-left transition-colors cursor-pointer whitespace-nowrap ${getMachineStatusStyle(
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
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenMachineDetail(machine)}
                          className="w-full text-left space-y-1.5 group cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                            <span className="text-slate-600 font-medium">Tiến độ TB</span>
                            <span className="font-bold text-slate-900 group-hover:text-[#2563EB]">
                              {avgProgress}%
                            </span>
                          </div>
                          <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 rounded-full transition-all"
                              style={{ width: `${avgProgress}%` }}
                            />
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 font-medium">
                            {profile?.tasks.length ?? 0} việc ·{' '}
                            {profile?.materials.length ?? 0} BOM ·{' '}
                            {profile?.incidents.length ?? 0} sự cố
                            {(machine.attachments?.length ?? 0) > 0
                              ? ` · ${machine.attachments!.length} file`
                              : ''}
                          </div>
                        </button>
                      </td>
                      <td className="sticky right-0 z-10 bg-white group-hover:bg-[#f0f7ff] transition-colors py-3 px-2.5 text-right whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80">
                        <div className="inline-flex items-center justify-end gap-1">
                          {onOpenMachineQr && (
                            <button
                              type="button"
                              onClick={() => onOpenMachineQr(machine)}
                              aria-label={`Mã QR máy "${machine.name}"`}
                              title="Tạo & In tem mã QR dán tủ điện"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-md transition-colors cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Mã QR</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenMachineDetail(machine)}
                            aria-label={`Xem hồ sơ máy "${machine.name}"`}
                            title="Xem hồ sơ máy"
                            className="p-1.5 text-slate-600 hover:text-[#2563EB] hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          </button>
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => onEditMachine(machine)}
                              aria-label={`Sửa máy "${machine.name}"`}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeletingMachine(machine)}
                              aria-label={`Xóa máy "${machine.name}"`}
                              className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  };

                  if (!groupByLine) {
                    return filteredMachines.map((m) => renderRow(m));
                  }

                  return groupedMachines.flatMap((group) => [
                    <tr
                      key={`line-hdr-${group.key}`}
                      className="bg-slate-50/95 border-y border-slate-200"
                    >
                      <td colSpan={9} className="px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 text-xs font-bold border rounded-full ${
                                group.key === 'unassigned'
                                  ? 'bg-slate-100 text-slate-600 border-slate-300'
                                  : getProductionLineBadgeClass(group.key)
                              }`}
                            >
                              {group.key === 'unassigned' ? 'Chưa phân loại' : group.key}
                            </span>
                            <span className="text-xs font-semibold text-slate-700">
                              {group.items.length} máy / dự án
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-600">
                            <span>Tiến độ TB:</span>
                            <div className="w-24 h-2 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 rounded-full"
                                style={{ width: `${group.avgProgress}%` }}
                              />
                            </div>
                            <span className="font-mono font-bold text-slate-900">
                              {group.avgProgress}%
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>,
                    ...group.items.map((m) => renderRow(m)),
                  ]);
                })()}
              </tbody>
            </table>
          </ResponsiveTableScrollContainer>

          {/* Mobile Card View (< 768px) */}
          <div className="md:hidden space-y-3">
            {(() => {
              let mobileIdx = 0;
              const renderMobileCard = (machine: MachineProject) => {
                mobileIdx += 1;
                const cardNumber = mobileIdx;
                const profile = profileMap.get(machine.id);
                const avgProgress = profile?.averageProgress ?? 0;
                return (
                  <article
                    key={machine.id}
                    data-testid={`machine-card-${machine.id}`}
                    className="rounded-2xl bg-white border border-slate-200/90 shadow-xs p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-slate-500">
                          <span className="font-semibold">#{cardNumber}</span>
                          <span className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded-md text-slate-800 font-bold">
                            {machine.code}
                          </span>
                          {machine.line && (
                            <span
                              className={`px-2 py-0.5 text-[10px] font-sans font-bold border rounded-full ${getProductionLineBadgeClass(
                                machine.line
                              )}`}
                            >
                              {machine.line}
                            </span>
                          )}
                          <span className="tabular-nums text-[11px]">
                            {formatDisplayDate(machine.startDate)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenMachineDetail(machine)}
                          className="mt-1.5 text-left text-[15px] font-bold text-slate-900 hover:text-[#2563EB] leading-snug cursor-pointer break-words"
                        >
                          {machine.name}
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-1">
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => onEditMachine(machine)}
                            aria-label={`Sửa máy "${machine.name}"`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-xl cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeletingMachine(machine)}
                            aria-label={`Xóa máy "${machine.name}"`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-xl cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {machine.description && (
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                        {machine.description}
                      </p>
                    )}

                    {/* Progress & Linked Records Summary */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono tabular-nums text-slate-600 font-medium">
                          {profile?.tasks.length ?? 0} việc ·{' '}
                          {profile?.materials.length ?? 0} BOM ·{' '}
                          {profile?.incidents.length ?? 0} sự cố
                          {(machine.attachments?.length ?? 0) > 0
                            ? ` · ${machine.attachments!.length} file`
                            : ''}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900">
                          {avgProgress}%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-600 to-indigo-600 rounded-full transition-all"
                          style={{ width: `${avgProgress}%` }}
                        />
                      </div>
                    </div>

                    {/* Quick Status Selector */}
                    <div
                      role="radiogroup"
                      aria-label={`Trạng thái chung của ${machine.name}`}
                      className="grid grid-cols-2 gap-1.5"
                    >
                      {MACHINE_STATUSES.map((st) => {
                        const selected = machine.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            role="radio"
                            disabled={!canUpdate}
                            aria-checked={selected}
                            onClick={() => canUpdate && onStatusChange(machine.id, st)}
                            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs rounded-xl border transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${getMachineStatusStyle(
                              st,
                              selected
                            )}`}
                          >
                            {selected ? (
                              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <Circle className="w-3.5 h-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                            )}
                            <span className="truncate">{st}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Primary Thumb-Friendly Actions */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenMachineDetail(machine)}
                        className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 active:bg-blue-200/70 text-blue-700 border border-blue-200 text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Xem hồ sơ máy</span>
                        </span>
                        <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </button>
                      {onOpenMachineQr && (
                        <button
                          type="button"
                          onClick={() => onOpenMachineQr(machine)}
                          aria-label={`Mã QR máy "${machine.name}"`}
                          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        >
                          <QrCode className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
                          <span>Mã QR</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              };

              if (!groupByLine) {
                return filteredMachines.map((m) => renderMobileCard(m));
              }

              return groupedMachines.flatMap((group) => [
                <div
                  key={`m-line-hdr-${group.key}`}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100 border border-slate-200"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 text-[11px] font-bold border rounded-full ${
                        group.key === 'unassigned'
                          ? 'bg-white text-slate-600 border-slate-300'
                          : getProductionLineBadgeClass(group.key)
                      }`}
                    >
                      {group.key === 'unassigned' ? 'Chưa phân loại' : group.key}
                    </span>
                    <span className="text-xs font-semibold text-slate-700">
                      {group.items.length} máy
                    </span>
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-900">
                    TB {group.avgProgress}%
                  </span>
                </div>,
                ...group.items.map((m) => renderMobileCard(m)),
              ]);
            })()}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingMachine && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mac-delete-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h2
                id="mac-delete-title"
                className="text-base font-bold text-slate-900"
              >
                Xác nhận xóa Máy / Dự án
              </h2>
              <button
                type="button"
                onClick={() => setDeletingMachine(null)}
                aria-label="Đóng xác nhận xóa máy"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-6 space-y-2">
              <p className="text-sm text-slate-700">
                Bạn có chắc chắn muốn xóa máy này khỏi danh mục chuẩn không? Các
                công việc, vật tư và sự cố đã ghi nhận trước đó vẫn được giữ
                nguyên dữ liệu.
              </p>
              <p className="text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                {deletingMachine.code} — {deletingMachine.name}
              </p>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingMachine(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteMachine(deletingMachine.id);
                  setDeletingMachine(null);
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
