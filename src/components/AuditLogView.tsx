import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  History,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  AUDIT_LOGS_SETUP_SQL,
  AuditLogErrorState,
} from '../services/supabaseSync';
import {
  AuditAction,
  AuditFilter,
  AuditLogEntry,
  AuditTargetType,
  MachineProject,
  TeamMember,
} from '../types/workplan';
import {
  AUDIT_ACTION_LABELS,
  AUDIT_TARGET_LABELS,
  findMemberForAuditLog,
} from '../utils/auditLog';
import { escapeCsvCell, triggerTextDownload } from '../utils/overtime';
import { getTodayIsoDate } from '../utils/workplan';
import { formatDisplayDateTime } from '../utils/dateFormat';
import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_TIME_RANGE,
  MOBILE_LOAD_MORE_STEP,
  PageSizeOption,
  isIsoDateInTimeRange,
  paginateItems,
  sliceMobileVisibleItems,
} from '../utils/listPagination';
import { MemberAvatar } from './MemberAvatar';
import {
  DesktopPaginationBar,
  MobileLoadMoreFooter,
  TimeRangeFilterControl,
} from './TablePaginationBar';

interface AuditLogViewProps {
  logs: AuditLogEntry[];
  members: TeamMember[];
  machines: MachineProject[];
  currentUser: TeamMember | null;
  isSupabaseConnected?: boolean;
  isLoading?: boolean;
  isLoadingOlder?: boolean;
  hasMoreOlder?: boolean;
  hasLoadedAll?: boolean;
  error?: AuditLogErrorState | string | null;
  onRefresh?: () => void;
  onLoadMoreOlder?: () => void;
  onEnsureOlderRange?: (options?: { startDate?: string; includeAll?: boolean }) => void;
}

const INITIAL_AUDIT_FILTER: AuditFilter = {
  userId: 'all',
  targetType: 'all',
  machineId: 'all',
  action: 'all',
  timeRange: DEFAULT_TIME_RANGE,
  startDate: '',
  endDate: '',
  search: '',
};

function getActionBadgeClass(action: AuditAction): string {
  switch (action) {
    case 'create':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'delete':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'status_change':
    case 'progress_change':
    case 'progress_update':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'permission_change':
      return 'bg-purple-50 text-purple-800 border-purple-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function AuditLogView({
  logs,
  members,
  machines,
  isSupabaseConnected = false,
  isLoading = false,
  isLoadingOlder = false,
  hasMoreOlder = false,
  hasLoadedAll = false,
  error = null,
  onRefresh,
  onLoadMoreOlder,
  onEnsureOlderRange,
}: AuditLogViewProps) {
  const [filter, setFilter] = useState<AuditFilter>(INITIAL_AUDIT_FILTER);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(DEFAULT_PAGE_SIZE);
  const [mobileVisibleCount, setMobileVisibleCount] = useState<number>(
    MOBILE_LOAD_MORE_STEP
  );
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSqlPreview, setShowSqlPreview] = useState(true);

  const normalizedError = useMemo<AuditLogErrorState | null>(() => {
    if (!error) return null;
    if (typeof error === 'string') {
      return {
        summary: error,
        code: '',
        message: error,
        details: '',
        hint: '',
        needsSqlSetup:
          /42P01|PGRST205|42703|PGRST204|42501|does not exist|could not find|permission denied|schema cache/i.test(
            error
          ),
      };
    }
    return error;
  }, [error]);

  const handleCopyStandardSql = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(AUDIT_LOGS_SETUP_SQL);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = AUDIT_LOGS_SETUP_SQL;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        setCopiedSql(true);
        window.setTimeout(() => setCopiedSql(false), 2500);
      } catch {
        setShowSqlPreview(true);
      }
    }
  };

  const performerOptions = useMemo(() => {
    const seenNames = new Set<string>();
    const options: Array<{ value: string; label: string }> = [];

    for (const m of members) {
      const name = m.name.trim();
      if (!name) continue;
      const norm = name.toLowerCase();
      if (seenNames.has(norm)) continue;
      seenNames.add(norm);
      options.push({
        value: name,
        label: m.role ? `${name} (${m.role})` : name,
      });
    }

    for (const log of logs) {
      const name = log.userName.trim();
      if (!name) continue;
      const norm = name.toLowerCase();
      if (seenNames.has(norm)) continue;
      seenNames.add(norm);
      options.push({
        value: name,
        label: log.userRole ? `${name} (${log.userRole})` : name,
      });
    }

    return options;
  }, [members, logs]);

  const selectedMachine = useMemo(
    () =>
      filter.machineId !== 'all'
        ? machines.find((m) => m.id === filter.machineId)
        : undefined,
    [filter.machineId, machines]
  );

  const filteredLogs = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    const selectedUserNorm =
      filter.userId !== 'all' ? filter.userId.trim().toLowerCase() : '';
    const selectedMemberByName = selectedUserNorm
      ? members.find((m) => m.name.trim().toLowerCase() === selectedUserNorm)
      : undefined;

    return logs.filter((log) => {
      if (filter.userId !== 'all') {
        const logNameNorm = log.userName.trim().toLowerCase();
        const matchesName = logNameNorm === selectedUserNorm;
        const matchesId =
          log.userId === filter.userId ||
          (selectedMemberByName && log.userId === selectedMemberByName.id);
        if (!matchesName && !matchesId) return false;
      }

      if (filter.targetType !== 'all' && log.targetType !== filter.targetType)
        return false;
      if (filter.action !== 'all' && log.action !== filter.action) return false;

      if (selectedMachine) {
        const matchMachine =
          log.targetId === selectedMachine.id ||
          log.machineCode === selectedMachine.code ||
          log.machineName === selectedMachine.name ||
          log.targetName === selectedMachine.name;
        if (!matchMachine) return false;
      }

      const logDate = log.timestamp.slice(0, 10);
      const activeRange = filter.timeRange ?? DEFAULT_TIME_RANGE;
      if (
        !filter.startDate &&
        !filter.endDate &&
        activeRange !== 'all' &&
        !isIsoDateInTimeRange(logDate, activeRange)
      ) {
        return false;
      }
      if (filter.startDate && logDate < filter.startDate) return false;
      if (filter.endDate && logDate > filter.endDate) return false;

      if (q) {
        const haystack = [
          log.userName,
          log.userRole || '',
          log.userUsername,
          log.targetName,
          log.details,
          log.machineCode || '',
          log.machineName || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [logs, filter, selectedMachine, members]);

  const activeTimeRange = filter.timeRange ?? DEFAULT_TIME_RANGE;

  useEffect(() => {
    setPage(1);
    setMobileVisibleCount(MOBILE_LOAD_MORE_STEP);
  }, [
    filter.userId,
    filter.targetType,
    filter.machineId,
    filter.action,
    activeTimeRange,
    filter.startDate,
    filter.endDate,
    filter.search,
  ]);

  const desktopPage = useMemo(
    () => paginateItems(filteredLogs, page, pageSize),
    [filteredLogs, page, pageSize]
  );

  const mobileSlice = useMemo(
    () => sliceMobileVisibleItems(filteredLogs, mobileVisibleCount),
    [filteredLogs, mobileVisibleCount]
  );

  const hasActiveFilter =
    filter.userId !== 'all' ||
    filter.targetType !== 'all' ||
    filter.machineId !== 'all' ||
    filter.action !== 'all' ||
    activeTimeRange !== DEFAULT_TIME_RANGE ||
    filter.startDate !== '' ||
    filter.endDate !== '' ||
    filter.search.trim() !== '';

  const handleExportCsv = () => {
    const headers = [
      'Thời gian',
      'Người thực hiện',
      'Vai trò',
      'Hành động',
      'Phân hệ',
      'Đối tượng',
      'Máy/Dự án',
      'Chi tiết thay đổi',
    ];
    const rows = filteredLogs.map((l) => [
      formatDisplayDateTime(l.timestamp || l.formattedTime),
      l.userName,
      l.userRole || '',
      AUDIT_ACTION_LABELS[l.action] ?? l.action,
      AUDIT_TARGET_LABELS[l.targetType] ?? l.targetType,
      l.targetName,
      l.machineName || l.machineCode || '',
      l.details,
    ]);
    const csv = `\uFEFF${[headers, ...rows]
      .map((r) => r.map(escapeCsvCell).join(','))
      .join('\r\n')}`;
    triggerTextDownload(
      `lich-su-thay-doi-${getTodayIsoDate()}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-purple-50 border border-purple-200 flex items-center justify-center shrink-0">
            <History className="w-5 h-5 text-purple-700" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Nhật ký thay đổi hệ thống (Audit Log)
            </h2>
            <p className="text-xs text-slate-500">
              Hiển thị {filteredLogs.length}/{logs.length} bản ghi
              {isSupabaseConnected
                ? hasLoadedAll
                  ? ' · Đã tải toàn bộ lịch sử · Đồng bộ Realtime'
                  : ' · Mặc định 90 ngày gần nhất (tối đa 200 dòng) · Đồng bộ Realtime'
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSupabaseConnected && onLoadMoreOlder && hasMoreOlder && !hasLoadedAll && (
            <button
              type="button"
              onClick={onLoadMoreOlder}
              disabled={isLoadingOlder || isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 hover:bg-purple-100 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <History
                className={`w-3.5 h-3.5 ${isLoadingOlder ? 'animate-spin' : ''}`}
              />
              <span>
                {isLoadingOlder ? 'Đang tải thêm...' : 'Tải thêm lịch sử cũ'}
              </span>
            </button>
          )}

          {isSupabaseConnected && onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-emerald-600 ${
                  isLoading ? 'animate-spin' : ''
                }`}
              />
              <span>{isLoading ? 'Đang tải...' : 'Làm mới'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Xuất CSV Audit Log</span>
          </button>
        </div>
      </section>

      {normalizedError && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3.5 text-xs text-amber-950 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1.5 min-w-0">
                <div className="font-semibold text-amber-950">
                  {normalizedError.summary}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono bg-white/80 border border-amber-200 rounded-lg px-3 py-2 text-slate-800 break-words">
                  <div>
                    <span className="font-semibold text-slate-600">error.code: </span>
                    <span>{normalizedError.code || '(không có)'}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-600">error.message: </span>
                    <span>{normalizedError.message || '(không có)'}</span>
                  </div>
                  {normalizedError.details && (
                    <div className="sm:col-span-2">
                      <span className="font-semibold text-slate-600">error.details: </span>
                      <span>{normalizedError.details}</span>
                    </div>
                  )}
                  {normalizedError.hint && (
                    <div className="sm:col-span-2">
                      <span className="font-semibold text-slate-600">error.hint: </span>
                      <span>{normalizedError.hint}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {normalizedError.needsSqlSetup && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyStandardSql()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer shadow-2xs"
                >
                  {copiedSql ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Đã sao chép lệnh SQL</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Sao chép lệnh SQL chuẩn</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSqlPreview((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-lg cursor-pointer"
                >
                  <span>{showSqlPreview ? 'Ẩn SQL' : 'Xem SQL'}</span>
                  {showSqlPreview ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>

          {normalizedError.needsSqlSetup && showSqlPreview && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-amber-900">
                Chạy đoạn SQL dưới đây trong <strong>Supabase → SQL Editor → Run</strong> để tạo bảng, bổ sung cột còn thiếu và cấp quyền <code>anon</code>:
              </p>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-56">
                {AUDIT_LOGS_SETUP_SQL}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            aria-label="Lọc theo người thực hiện"
            value={filter.userId}
            onChange={(e) =>
              setFilter((prev) => ({ ...prev, userId: e.target.value }))
            }
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            <option value="all">Tất cả thành viên</option>
            {performerOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo phân hệ"
            value={filter.targetType}
            onChange={(e) =>
              setFilter((prev) => ({
                ...prev,
                targetType: e.target.value as 'all' | AuditTargetType,
              }))
            }
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            <option value="all">Tất cả phân hệ</option>
            {(Object.keys(AUDIT_TARGET_LABELS) as AuditTargetType[]).map(
              (key) => (
                <option key={key} value={key}>
                  {AUDIT_TARGET_LABELS[key]}
                </option>
              )
            )}
          </select>

          <select
            aria-label="Lọc theo hành động"
            value={filter.action}
            onChange={(e) =>
              setFilter((prev) => ({
                ...prev,
                action: e.target.value as 'all' | AuditAction,
              }))
            }
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            <option value="all">Tất cả hành động</option>
            {(Object.keys(AUDIT_ACTION_LABELS) as AuditAction[]).map((act) => (
              <option key={act} value={act}>
                {AUDIT_ACTION_LABELS[act]}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo máy hoặc dự án"
            value={filter.machineId}
            onChange={(e) =>
              setFilter((prev) => ({ ...prev, machineId: e.target.value }))
            }
            className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            <option value="all">Tất cả Máy / Dự án</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Tìm nội dung thay đổi..."
              value={filter.search}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, search: e.target.value }))
              }
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <TimeRangeFilterControl
            id="audit-time-range"
            ariaLabel="Lọc lịch sử thay đổi theo thời gian"
            value={activeTimeRange}
            onChange={(timeRange) => {
              setFilter((prev) => ({
                ...prev,
                timeRange,
                startDate: '',
                endDate: '',
              }));
              if (timeRange === 'all' && onEnsureOlderRange && !hasLoadedAll) {
                onEnsureOlderRange({ includeAll: true });
              }
            }}
          />

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>Từ ngày:</span>
            <input
              type="date"
              value={filter.startDate}
              onChange={(e) => {
                const nextStart = e.target.value;
                setFilter((prev) => ({
                  ...prev,
                  startDate: nextStart,
                  timeRange: nextStart ? 'all' : prev.timeRange,
                }));
                if (nextStart && onEnsureOlderRange && !hasLoadedAll) {
                  onEnsureOlderRange({ startDate: nextStart });
                }
              }}
              className="h-8 px-2 text-xs font-mono border border-slate-300 rounded-md"
            />
            <span>Đến ngày:</span>
            <input
              type="date"
              value={filter.endDate}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  endDate: e.target.value,
                  timeRange: e.target.value ? 'all' : prev.timeRange,
                }))
              }
              className="h-8 px-2 text-xs font-mono border border-slate-300 rounded-md"
            />

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => setFilter(INITIAL_AUDIT_FILTER)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Xóa bộ lọc</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Log List */}
      {filteredLogs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center">
          <h3 className="text-sm font-semibold text-slate-900">
            {isLoading || isLoadingOlder
              ? 'Đang tải lịch sử thay đổi từ Supabase...'
              : 'Chưa có bản ghi lịch sử phù hợp'}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Mọi thao tác thêm, sửa, xóa, đổi trạng thái hoặc đồng bộ sẽ tự động được ghi nhận tại đây.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {logs.length > 0 && activeTimeRange !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setFilter((prev) => ({
                    ...prev,
                    timeRange: 'all',
                    startDate: '',
                    endDate: '',
                  }));
                  if (onEnsureOlderRange && !hasLoadedAll) {
                    onEnsureOlderRange({ includeAll: true });
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
              >
                Xem tất cả thời gian ({logs.length} bản ghi)
              </button>
            )}
            {isSupabaseConnected && onLoadMoreOlder && hasMoreOlder && !hasLoadedAll && (
              <button
                type="button"
                onClick={onLoadMoreOlder}
                disabled={isLoadingOlder}
                className="px-3.5 py-2 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {isLoadingOlder ? 'Đang tải lịch sử cũ...' : 'Tải thêm lịch sử cũ'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="md:bg-white md:border md:border-slate-200 md:rounded-xl md:overflow-hidden md:shadow-2xs">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-3 w-40 whitespace-nowrap">Thời gian</th>
                  <th className="py-3 px-3 w-48">Người thực hiện</th>
                  <th className="py-3 px-3 w-32 whitespace-nowrap">Hành động</th>
                  <th className="py-3 px-3 w-36 whitespace-nowrap">Phân hệ</th>
                  <th className="py-3 px-3 min-w-[160px]">Đối tượng / Máy</th>
                  <th className="py-3 px-3 min-w-[260px]">Chi tiết thay đổi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {desktopPage.items.map((log) => {
                  const performer = findMemberForAuditLog(log, members);
                  return (
                    <tr key={log.id} className="align-top hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {formatDisplayDateTime(log.timestamp || log.formattedTime)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <MemberAvatar
                            member={performer}
                            name={log.userName}
                            size="xs"
                            ringClassName="ring-1 ring-slate-200"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {log.userName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {log.userRole || `@${log.userUsername}`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border ${getActionBadgeClass(
                            log.action
                          )}`}
                        >
                          {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {AUDIT_TARGET_LABELS[log.targetType] ?? log.targetType}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-800">
                        <span>{log.targetName}</span>
                        {log.machineName && log.machineName !== log.targetName && (
                          <div className="text-[11px] text-blue-700 mt-0.5">
                            Máy: {log.machineName}
                          </div>
                        )}
                        {log.machineCode && (
                          <span className="ml-1.5 text-[10px] font-mono text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                            {log.machineCode}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-700 leading-relaxed">
                        {log.details}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <DesktopPaginationBar
            page={desktopPage.page}
            pageSize={pageSize}
            totalItems={desktopPage.totalItems}
            totalPages={desktopPage.totalPages}
            startIndex={desktopPage.startIndex}
            endIndex={desktopPage.endIndex}
            itemLabel="nhật ký"
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />

          {/* Mobile Card List (< 768px) */}
          <div className="md:hidden space-y-2.5">
            {mobileSlice.items.map((log) => {
              const performer = findMemberForAuditLog(log, members);
              return (
                <article
                  key={log.id}
                  data-testid={`audit-card-${log.id}`}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border ${getActionBadgeClass(
                          log.action
                        )}`}
                      >
                        {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                      </span>
                      <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                        {AUDIT_TARGET_LABELS[log.targetType] ?? log.targetType}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">
                      {formatDisplayDateTime(log.timestamp || log.formattedTime)}
                    </span>
                  </div>

                  <div className="text-xs font-semibold text-slate-900 break-words">
                    {log.targetName}
                    {log.machineCode && (
                      <span className="ml-1.5 text-[10px] font-mono text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                        {log.machineCode}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed break-words">
                    {log.details}
                  </p>

                  <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 min-w-0">
                      <MemberAvatar
                        member={performer}
                        name={log.userName}
                        size="2xs"
                      />
                      <span className="truncate">{log.userName}</span>
                    </span>
                    <span className="truncate">{log.userRole || `@${log.userUsername}`}</span>
                  </div>
                </article>
              );
            })}

            <MobileLoadMoreFooter
              visibleCount={mobileSlice.visibleCount}
              totalItems={filteredLogs.length}
              remainingCount={mobileSlice.remainingCount}
              itemLabel="nhật ký"
              onLoadMore={() =>
                setMobileVisibleCount((prev) => prev + MOBILE_LOAD_MORE_STEP)
              }
            />
          </div>

          {isSupabaseConnected && onLoadMoreOlder && hasMoreOlder && !hasLoadedAll && (
            <div className="px-4 py-3 bg-purple-50/60 border-t border-purple-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-purple-900">
                Đang hiển thị dữ liệu 90 ngày gần nhất / đã tải {logs.length} dòng. Còn lịch sử cũ hơn trên Supabase.
              </span>
              <button
                type="button"
                onClick={onLoadMoreOlder}
                disabled={isLoadingOlder || isLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-purple-800 bg-white border border-purple-300 hover:bg-purple-50 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <History
                  className={`w-3.5 h-3.5 ${isLoadingOlder ? 'animate-spin' : ''}`}
                />
                <span>
                  {isLoadingOlder ? 'Đang tải thêm...' : 'Tải thêm lịch sử cũ'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
