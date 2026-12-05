import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Save,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  AuditAction,
  AuditTargetType,
  MachineProject,
  OVERTIME_DAY_TYPES,
  OVERTIME_MULTIPLIERS,
  OvertimeDayType,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  DailyOvertimeMemberEntry,
  DailyOvertimeReport,
  createEmptyDailyReport,
  getEffectiveMemberHours,
  isBuiVanThoai,
} from '../types/overtimeReport';
import { calculateElapsedHours, computeDayReportMeta } from '../utils/lunarDate';
import { copyElementImageToClipboardOrDownload } from '../utils/overtimeExport';
import { formatDateVi, getTodayIsoDate } from '../utils/workplan';

interface DailyOvertimeSheetViewProps {
  currentDate: string;
  onDateChange: (date: string) => void;
  members: TeamMember[];
  machines?: MachineProject[];
  tasks?: WorkTask[];
  reports: Record<string, DailyOvertimeReport>;
  onSaveReport: (report: DailyOvertimeReport) => Promise<void>;
  currentUser?: TeamMember | null;
  onAuditLog?: (
    action: AuditAction,
    targetType: AuditTargetType,
    targetId: string,
    targetName: string,
    details: string
  ) => void;
}

function shiftIsoDate(isoDate: string, days: number): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

export function DailyOvertimeSheetView({
  currentDate,
  onDateChange,
  members,
  machines = [],
  reports,
  onSaveReport,
  currentUser,
}: DailyOvertimeSheetViewProps) {
  const [draft, setDraft] = useState<DailyOvertimeReport>(() => {
    const existing = reports[currentDate];
    if (existing) return existing;
    return createEmptyDailyReport(currentDate, members);
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const existing = reports[currentDate];
    if (existing) {
      // Ensure all current members are represented
      const existingMap = new Map(existing.members.map((m) => [m.memberId, m]));
      const base = createEmptyDailyReport(currentDate, members);
      setDraft({
        ...existing,
        members: base.members.map((b) => existingMap.get(b.memberId) || b),
      });
    } else {
      setDraft(createEmptyDailyReport(currentDate, members));
    }
    setFeedback(null);
  }, [currentDate, reports, members]);

  const dayMeta = useMemo(() => computeDayReportMeta(currentDate), [currentDate]);

  const summary = useMemo(() => {
    const attending = draft.members.filter(
      (m) => m.isAttending && !m.isLeave && !isBuiVanThoai(m.memberName)
    );
    const leave = draft.members.filter((m) => m.isLeave);
    const totalHours = attending.reduce(
      (acc, m) => acc + getEffectiveMemberHours(m),
      0
    );
    const multiplier = OVERTIME_MULTIPLIERS[draft.dayType] ?? 1.5;
    return {
      attendingCount: attending.length,
      leaveCount: leave.length,
      totalHours: Math.round(totalHours * 100) / 100,
      weightedHours: Math.round(totalHours * multiplier * 100) / 100,
    };
  }, [draft]);

  const updateMemberRow = (
    memberId: string,
    updater: (prev: DailyOvertimeMemberEntry) => DailyOvertimeMemberEntry
  ) => {
    setDraft((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.memberId === memberId ? updater(m) : m
      ),
    }));
  };

  const handleStatusToggle = (
    memberId: string,
    mode: 'none' | 'overtime' | 'leave'
  ) => {
    updateMemberRow(memberId, (m) => {
      if (m.isFullTime) {
        if (mode === 'leave') {
          return { ...m, isAttending: false, isLeave: true, hours: 0 };
        }
        return {
          ...m,
          isAttending: mode === 'overtime',
          isLeave: false,
          hours: 0,
        };
      }
      if (mode === 'none') {
        return {
          ...m,
          isAttending: false,
          isLeave: false,
          hours: 0,
          actualHours: undefined,
        };
      }
      if (mode === 'leave') {
        return {
          ...m,
          isAttending: false,
          isLeave: true,
          hours: 0,
          actualHours: undefined,
        };
      }
      const startTime = m.startTime || '16h10';
      const endTime = m.endTime || '18h10';
      const hours = calculateElapsedHours(startTime, endTime);
      const actualHours = m.actualEndTime
        ? calculateElapsedHours(startTime, m.actualEndTime)
        : undefined;
      return {
        ...m,
        isAttending: true,
        isLeave: false,
        startTime,
        endTime,
        hours,
        actualHours,
      };
    });
  };

  const handleTimeChange = (
    memberId: string,
    field: 'startTime' | 'endTime' | 'actualEndTime',
    value: string
  ) => {
    updateMemberRow(memberId, (m) => {
      const next = { ...m, [field]: value };
      if (!next.isLeave && !next.isFullTime && next.isAttending) {
        next.hours = calculateElapsedHours(next.startTime, next.endTime);
        next.actualHours =
          next.actualEndTime && next.actualEndTime.trim()
            ? calculateElapsedHours(next.startTime, next.actualEndTime)
            : undefined;
        if (field === 'actualEndTime') {
          next.actualUpdatedAt = new Date().toISOString();
          next.actualUpdatedBy = currentUser?.name || '';
        }
      }
      return next;
    });
  };

  const handleApplyShiftAll = (startTime: string, endTime: string) => {
    const hrs = calculateElapsedHours(startTime, endTime);
    setDraft((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.isFullTime || m.isLeave) return m;
        return {
          ...m,
          isAttending: true,
          startTime,
          endTime,
          hours: hrs,
          actualHours: m.actualEndTime
            ? calculateElapsedHours(startTime, m.actualEndTime)
            : undefined,
        };
      }),
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      await onSaveReport({
        ...draft,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.name || '',
      });
      setFeedback({
        type: 'success',
        message: `Đã lưu bảng chấm công tăng ca ngày ${formatDateVi(currentDate)} (${summary.attendingCount} người tăng ca, tổng ${summary.totalHours}h).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Không thể lưu báo cáo tăng ca ngày.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCaptureImage = async () => {
    if (!sheetRef.current) return;
    setIsCapturing(true);
    setFeedback(null);
    try {
      const mode = await copyElementImageToClipboardOrDownload(
        sheetRef.current,
        `Tang-ca-${currentDate}`
      );
      setFeedback({
        type: 'success',
        message:
          mode === 'copied'
            ? '✓ Đã sao chép ảnh bảng chấm công vào clipboard để gửi Zalo!'
            : 'Đã tải xuống ảnh PNG bảng chấm công tăng ca.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Không thể chụp ảnh biểu mẫu.',
      });
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Date & Quick Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onDateChange(shiftIsoDate(currentDate, -1))}
            className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            aria-label="Ngày trước"
          >
            <ChevronLeft className="w-4 h-4 text-slate-600" />
          </button>

          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" />
            <input
              type="date"
              value={currentDate}
              onChange={(e) => e.target.value && onDateChange(e.target.value)}
              className="h-9 px-3 text-sm font-mono font-semibold bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>

          <button
            type="button"
            onClick={() => onDateChange(shiftIsoDate(currentDate, 1))}
            className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            aria-label="Ngày sau"
          >
            <ChevronRight className="w-4 h-4 text-slate-600" />
          </button>

          <button
            type="button"
            onClick={() => onDateChange(getTodayIsoDate())}
            className="px-3 h-9 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
          >
            Hôm nay
          </button>

          <div className="flex flex-wrap items-center gap-1.5 text-xs ml-1">
            <span className="px-2 py-1 rounded bg-slate-100 text-slate-700 font-semibold">
              {dayMeta.weekdayVi}
            </span>
            <span className="px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 font-mono">
              {dayMeta.lunarDateStr}
            </span>
            {dayMeta.isHoliday && (
              <span className="px-2 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                {dayMeta.holidayName}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isCapturing}
            onClick={() => void handleCaptureImage()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-50"
          >
            {isCapturing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5 text-blue-600" />
            )}
            <span>Copy ảnh Zalo</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer shadow-xs disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{isSaving ? 'Đang lưu...' : 'Lưu chấm công ngày'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {feedback.type === 'success' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Capturable Daily Overtime Sheet */}
      <div
        ref={sheetRef}
        className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4"
      >
        {/* Sheet Header & Metadata */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900 uppercase">
                BẢNG CHẤM CÔNG TĂNG CA NGÀY {formatDateVi(currentDate)}
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              {dayMeta.weekdayVi} · {dayMeta.lunarDateStr} · Quy tắc: Ca &ge; 3.5h tự động trừ 0.5h ăn tối
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg">
              <div className="text-blue-700 font-medium">Nhân sự tăng ca</div>
              <div className="text-base font-bold font-mono text-slate-900">
                {summary.attendingCount} người
              </div>
            </div>
            <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg">
              <div className="text-amber-700 font-medium">Báo nghỉ</div>
              <div className="text-base font-bold font-mono text-slate-900">
                {summary.leaveCount} người
              </div>
            </div>
            <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
              <div className="text-emerald-700 font-medium">Tổng giờ OT</div>
              <div className="text-base font-bold font-mono text-slate-900">
                {summary.totalHours}h
              </div>
            </div>
            <div className="px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg">
              <div className="text-purple-700 font-medium">Quy đổi hệ số</div>
              <div className="text-base font-bold font-mono text-slate-900">
                {summary.weightedHours}h
              </div>
            </div>
          </div>
        </div>

        {/* Reason & Day Type */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <label
              htmlFor="daily-ot-daytype"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Loại ngày tính hệ số
            </label>
            <select
              id="daily-ot-daytype"
              value={draft.dayType}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  dayType: e.target.value as OvertimeDayType,
                }))
              }
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              {OVERTIME_DAY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type} ({OVERTIME_MULTIPLIERS[type]}x)
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-6">
            <label
              htmlFor="daily-ot-reason"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Nội dung / Lý do tăng ca chung trong ngày
            </label>
            <input
              id="daily-ot-reason"
              type="text"
              value={draft.reason}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, reason: e.target.value }))
              }
              placeholder="Ví dụ: Lắp ráp & chạy thử FAT máy theo tiến độ bàn giao..."
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="daily-ot-machine"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Chọn nhanh tên máy vào nội dung
            </label>
            <select
              id="daily-ot-machine"
              value=""
              onChange={(e) => {
                if (!e.target.value) return;
                setDraft((prev) => ({
                  ...prev,
                  reason: prev.reason
                    ? `${prev.reason} — ${e.target.value}`
                    : `Triển khai máy ${e.target.value}`,
                }));
              }}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              <option value="">-- Chèn máy/dự án --</option>
              {machines.map((m) => (
                <option key={m.id} value={`${m.code} (${m.name})`}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick Shift Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-600 font-medium">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <span>Áp dụng nhanh ca tăng ca cho cả nhóm:</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleApplyShiftAll('16h10', '18h10')}
              className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer"
            >
              16h10 – 18h10 (2h)
            </button>
            <button
              type="button"
              onClick={() => handleApplyShiftAll('16h10', '20h10')}
              className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer"
            >
              16h10 – 20h10 (3.5h)
            </button>
            <button
              type="button"
              onClick={() => handleApplyShiftAll('08h00', '17h00')}
              className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer"
            >
              08h00 – 17h00 (8.5h)
            </button>
          </div>
        </div>

        {/* Member Table */}
        <div className="border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                <th className="py-2.5 px-2.5 w-10 text-center">STT</th>
                <th className="py-2.5 px-2.5 min-w-[160px]">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    Họ tên &amp; Vai trò
                  </span>
                </th>
                <th className="py-2.5 px-2.5 w-48">Trạng thái</th>
                <th className="py-2.5 px-2.5 w-24">Bắt đầu</th>
                <th className="py-2.5 px-2.5 w-24">Dự kiến kết thúc</th>
                <th className="py-2.5 px-2.5 w-20 text-right">Giờ KH</th>
                <th className="py-2.5 px-2.5 w-24">Thực tế về</th>
                <th className="py-2.5 px-2.5 w-20 text-right">Giờ tính</th>
                <th className="py-2.5 px-2.5 min-w-[160px]">
                  Ghi chú / Lý do chênh lệch
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {draft.members.map((m, idx) => {
                const effHours = getEffectiveMemberHours(m);
                const statusMode = m.isLeave
                  ? 'leave'
                  : m.isAttending
                  ? 'overtime'
                  : 'none';

                return (
                  <tr
                    key={m.memberId}
                    className={
                      m.isLeave
                        ? 'bg-amber-50/40'
                        : m.isAttending
                        ? 'bg-blue-50/20'
                        : ''
                    }
                  >
                    <td className="py-2.5 px-2.5 text-center font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="font-semibold text-slate-900">
                        {m.memberName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {m.memberRole}
                        {m.isFullTime && (
                          <span className="ml-1.5 text-[10px] px-1 py-0.2 bg-slate-100 text-slate-600 rounded border border-slate-200">
                            Quản lý (0h OT)
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden bg-white">
                        <button
                          type="button"
                          onClick={() => handleStatusToggle(m.memberId, 'none')}
                          className={`px-2 py-1 text-[11px] cursor-pointer ${
                            statusMode === 'none'
                              ? 'bg-slate-700 text-white font-semibold'
                              : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          Hành chính
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusToggle(m.memberId, 'overtime')
                          }
                          className={`px-2 py-1 text-[11px] border-l border-slate-200 cursor-pointer ${
                            statusMode === 'overtime'
                              ? 'bg-blue-600 text-white font-semibold'
                              : 'text-slate-600 hover:bg-blue-50'
                          }`}
                        >
                          Tăng ca
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleStatusToggle(m.memberId, 'leave')
                          }
                          className={`px-2 py-1 text-[11px] border-l border-slate-200 cursor-pointer ${
                            statusMode === 'leave'
                              ? 'bg-amber-600 text-white font-semibold'
                              : 'text-slate-600 hover:bg-amber-50'
                          }`}
                        >
                          Nghỉ
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        disabled={!m.isAttending || m.isLeave || m.isFullTime}
                        value={m.startTime}
                        onChange={(e) =>
                          handleTimeChange(
                            m.memberId,
                            'startTime',
                            e.target.value
                          )
                        }
                        placeholder="16h10"
                        className="w-20 h-7 px-2 font-mono text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        disabled={!m.isAttending || m.isLeave || m.isFullTime}
                        value={m.endTime}
                        onChange={(e) =>
                          handleTimeChange(
                            m.memberId,
                            'endTime',
                            e.target.value
                          )
                        }
                        placeholder="18h10"
                        className="w-20 h-7 px-2 font-mono text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-slate-600">
                      {m.hours > 0 ? `${m.hours}h` : '—'}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        disabled={!m.isAttending || m.isLeave || m.isFullTime}
                        value={m.actualEndTime || ''}
                        onChange={(e) =>
                          handleTimeChange(
                            m.memberId,
                            'actualEndTime',
                            e.target.value
                          )
                        }
                        placeholder="Giờ thực"
                        className="w-20 h-7 px-2 font-mono text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono font-bold text-blue-700">
                      {effHours > 0 ? `${effHours}h` : '0h'}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        value={m.notes}
                        onChange={(e) =>
                          updateMemberRow(m.memberId, (prev) => ({
                            ...prev,
                            notes: e.target.value,
                          }))
                        }
                        placeholder={
                          m.isLeave ? 'Lý do nghỉ phép...' : 'Công việc chi tiết...'
                        }
                        className="w-full h-7 px-2 text-xs bg-white border border-slate-300 rounded"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
