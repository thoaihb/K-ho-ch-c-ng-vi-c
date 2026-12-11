import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileSpreadsheet,
  Loader2,
  Lock,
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
import { downloadOvertimeExcel } from '../utils/excelExports';
import { renderOvertimeElementToCanvas } from '../utils/overtimeExport';
import { getTodayIsoDate } from '../utils/workplan';
import { formatDisplayDate } from '../utils/dateFormat';
import { canManageOvertime } from '../utils/rbac';
import { ZaloOvertimeTable } from './ZaloOvertimeTable';
import { ClipboardFallbackModal } from './ClipboardFallbackModal';
import { MemberAvatar } from './MemberAvatar';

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

function appendMachineToReason(currentReason: string, machineLabel: string): string {
  const trimmedEnd = currentReason.replace(/\s+$/, '');
  if (!trimmedEnd) {
    return `1. Triển khai máy ${machineLabel}`;
  }
  const nonEmptyLines = trimmedEnd
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const hasNumberedLine = nonEmptyLines.some((line) => /^\d+[.)]\s*/.test(line));
  if (hasNumberedLine) {
    let maxNum = nonEmptyLines.length;
    for (const line of nonEmptyLines) {
      const m = line.match(/^(\d+)[.)]\s*/);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    return `${trimmedEnd}\n${maxNum + 1}. Triển khai máy ${machineLabel}`;
  }
  return `${trimmedEnd}\nTriển khai máy ${machineLabel}`;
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
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);
  const [showZaloPreview, setShowZaloPreview] = useState(false);
  const [fallbackModalOpen, setFallbackModalOpen] = useState(false);
  const [capturedImageUrl, setCapturedImageUrl] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const sheetRef = useRef<HTMLDivElement>(null);
  const zaloTableRef = useRef<HTMLDivElement>(null);
  const reasonTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = reasonTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 76), 240)}px`;
  }, [draft.reason]);

  const canManageDailyReport = canManageOvertime(currentUser);

  const isCurrentUserRow = (m: DailyOvertimeMemberEntry): boolean => {
    if (!currentUser) return false;
    if (currentUser.id && m.memberId === currentUser.id) return true;
    if (currentUser.username) {
      const memObj = members.find((x) => x.id === m.memberId);
      if (
        memObj &&
        memObj.username &&
        memObj.username.toLowerCase() === currentUser.username.toLowerCase()
      ) {
        return true;
      }
    }
    if (
      currentUser.name &&
      m.memberName.toLowerCase().trim() === currentUser.name.toLowerCase().trim()
    ) {
      return true;
    }
    return false;
  };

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
  const isSundayOrWeekend =
    dayMeta.isSunday || draft.dayType === 'Cuối tuần';
  const defaultStartTime = isSundayOrWeekend ? '07h30' : '16h10';
  const defaultEndTime = isSundayOrWeekend ? '16h10' : '18h10';
  const elapsedOptions = useMemo(
    () => ({
      dayType: draft.dayType,
      isSunday: dayMeta.isSunday,
      dateIso: currentDate,
    }),
    [draft.dayType, dayMeta.isSunday, currentDate]
  );

  const summary = useMemo(() => {
    const attending = draft.members.filter(
      (m) =>
        m.isAttending &&
        !m.isLeave &&
        (!isBuiVanThoai(m.memberName) || getEffectiveMemberHours(m) > 0)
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
    if (!canManageDailyReport) return;
    updateMemberRow(memberId, (m) => {
      const isThoai = isBuiVanThoai(m.memberName);
      if (mode === 'none') {
        return {
          ...m,
          isAttending: false,
          isLeave: false,
          isFullTime: isThoai,
          startTime: m.startTime || defaultStartTime,
          endTime: '',
          hours: 0,
          actualEndTime: '',
          actualHours: undefined,
        };
      }
      if (mode === 'leave') {
        return {
          ...m,
          isAttending: false,
          isLeave: true,
          isFullTime: false,
          hours: 0,
          actualEndTime: '',
          actualHours: undefined,
        };
      }
      // mode === 'overtime'
      const startTime = m.startTime || defaultStartTime;
      if (isThoai) {
        const endTime = m.endTime || '';
        const hours = endTime.trim()
          ? calculateElapsedHours(startTime, endTime, elapsedOptions)
          : 0;
        const actualHours = m.actualEndTime?.trim()
          ? calculateElapsedHours(startTime, m.actualEndTime, elapsedOptions)
          : undefined;
        const hasSpecificHours =
          hours > 0 || Boolean(endTime.trim()) || Boolean(m.actualEndTime?.trim());
        return {
          ...m,
          isAttending: true,
          isLeave: false,
          isFullTime: !hasSpecificHours,
          startTime,
          endTime,
          hours,
          actualHours,
        };
      }
      const endTime = m.endTime || defaultEndTime;
      const hours = endTime.trim()
        ? calculateElapsedHours(startTime, endTime, elapsedOptions)
        : 0;
      const actualHours = m.actualEndTime?.trim()
        ? calculateElapsedHours(startTime, m.actualEndTime, elapsedOptions)
        : undefined;
      return {
        ...m,
        isAttending: true,
        isLeave: false,
        isFullTime: false,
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
      const isThoai = isBuiVanThoai(next.memberName);
      if (!next.isLeave) {
        if (next.isAttending || field === 'actualEndTime') {
          if (field === 'actualEndTime' && value.trim()) {
            next.isAttending = true;
            next.isFullTime = false;
          }
          const effectiveStart = next.startTime?.trim() || defaultStartTime;
          next.hours =
            next.endTime && next.endTime.trim()
              ? calculateElapsedHours(effectiveStart, next.endTime, elapsedOptions)
              : 0;
          next.actualHours =
            next.actualEndTime && next.actualEndTime.trim()
              ? calculateElapsedHours(
                  effectiveStart,
                  next.actualEndTime,
                  elapsedOptions
                )
              : undefined;
          if (isThoai) {
            const hasExplicit =
              next.hours > 0 ||
              (typeof next.actualHours === 'number' && next.actualHours > 0) ||
              Boolean(next.endTime?.trim()) ||
              Boolean(next.actualEndTime?.trim());
            next.isFullTime = !next.isAttending || !hasExplicit;
          } else {
            next.isFullTime = false;
          }
          if (field === 'actualEndTime') {
            next.actualUpdatedAt = new Date().toISOString();
            next.actualUpdatedBy = currentUser?.name || '';
          }
        }
      }
      return next;
    });
  };

  const handleApplyShiftAll = (startTime: string, endTime: string) => {
    if (!canManageDailyReport) return;
    const hrs = calculateElapsedHours(startTime, endTime, elapsedOptions);
    setDraft((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if ((isBuiVanThoai(m.memberName) && !m.isAttending) || m.isLeave) {
          return m;
        }
        return {
          ...m,
          isAttending: true,
          isFullTime: false,
          startTime,
          endTime,
          hours: hrs,
          actualHours: m.actualEndTime?.trim()
            ? calculateElapsedHours(startTime, m.actualEndTime, elapsedOptions)
            : undefined,
        };
      }),
    }));
  };

  const handleSave = async () => {
    if (!canManageDailyReport) return;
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
        message: `Đã lưu bảng chấm công tăng ca ngày ${formatDisplayDate(
          currentDate
        )} (${summary.attendingCount} người tăng ca, tổng ${summary.totalHours}h).`,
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

  const handleSaveMemberActual = async (
    memberEntry: DailyOvertimeMemberEntry
  ) => {
    setSavingMemberId(memberEntry.memberId);
    setFeedback(null);
    try {
      const nowIso = new Date().toISOString();
      const updatedMembers = draft.members.map((m) => {
        if (m.memberId === memberEntry.memberId) {
          const hasActualEnd = Boolean(m.actualEndTime?.trim());
          const effectiveStart = m.startTime?.trim() || defaultStartTime;
          const computedActual = hasActualEnd
            ? calculateElapsedHours(
                effectiveStart,
                m.actualEndTime!.trim(),
                elapsedOptions
              )
            : undefined;
          const isThoai = isBuiVanThoai(m.memberName);
          return {
            ...m,
            isAttending: hasActualEnd ? true : m.isAttending,
            ...(hasActualEnd && isThoai ? { isFullTime: false } : {}),
            actualUpdatedAt: nowIso,
            actualUpdatedBy: currentUser?.name || m.memberName,
            actualHours: hasActualEnd ? computedActual : undefined,
          };
        }
        return m;
      });

      const updatedReport: DailyOvertimeReport = {
        ...draft,
        members: updatedMembers,
        updatedAt: nowIso,
        updatedBy: currentUser?.name || memberEntry.memberName,
      };

      setDraft(updatedReport);
      await onSaveReport(updatedReport);

      const target = updatedMembers.find(
        (m) => m.memberId === memberEntry.memberId
      );
      const effHours = target ? getEffectiveMemberHours(target) : 0;
      const timeStr =
        target?.actualEndTime?.trim() || target?.endTime?.trim() || '';

      setFeedback({
        type: 'success',
        message:
          effHours > 0 && timeStr
            ? `✓ Đã cập nhật giờ về thực tế (${timeStr} — ${effHours}h) cho ${memberEntry.memberName} lên hệ thống Supabase.`
            : `✓ Đã lưu trạng thái dòng cho ${memberEntry.memberName} (${
                isBuiVanThoai(memberEntry.memberName) &&
                !target?.isLeave &&
                !target?.isAttending
                  ? 'Full time · 0h'
                  : target?.isLeave
                  ? 'Nghỉ · 0h'
                  : '0h'
              }).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Không thể lưu giờ về thực tế.',
      });
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleCaptureImage = async () => {
    if (!zaloTableRef.current) return;
    setIsCapturing(true);
    setFeedback(null);
    try {
      const canvas = await renderOvertimeElementToCanvas(zaloTableRef.current);
      const dataUrl = canvas.toDataURL('image/png');
      setCapturedImageUrl(dataUrl);

      let copiedToClipboard = false;
      const blob: Blob | null = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (
        blob &&
        typeof ClipboardItem !== 'undefined' &&
        navigator?.clipboard?.write
      ) {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': blob }),
          ]);
          copiedToClipboard = true;
        } catch {
          // Iframe or permission restriction
        }
      }

      setFallbackModalOpen(true);
      setFeedback({
        type: 'success',
        message: copiedToClipboard
          ? '✓ Đã sao chép ảnh bảng chấm công vào clipboard để gửi Zalo! Bạn có thể xem trước bên dưới.'
          : 'Đã tạo ảnh bảng chấm công chuẩn Times New Roman. Bạn có thể xem trước, chuột phải copy ảnh hoặc tải PNG bên dưới.',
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

  const handleExportOvertimeExcel = async () => {
    if (isExportingExcel) return;
    setIsExportingExcel(true);
    setFeedback(null);
    try {
      const filename = await downloadOvertimeExcel({
        report: draft,
        dayMeta,
        allReports: reports,
        members,
      });
      setFeedback({
        type: 'success',
        message: `✓ Đã xuất file Excel tăng ca chuẩn biểu mẫu xưởng (2 sheet: Bảng ngày + Tổng hợp tháng): ${filename}`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? `Lỗi xuất Excel tăng ca: ${err.message}`
            : 'Không thể xuất file Excel tăng ca.',
      });
    } finally {
      setIsExportingExcel(false);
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
            title="Chụp ảnh bảng chuẩn Excel font Times New Roman gửi Zalo"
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
            disabled={isExportingExcel}
            onClick={() => void handleExportOvertimeExcel()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg cursor-pointer disabled:opacity-50"
            title="Xuất file Excel tăng ca (.xlsx) giữ nguyên header xanh #C6D9F1 và sheet tổng hợp tháng"
          >
            {isExportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            )}
            <span>
              {isExportingExcel ? 'Đang xuất Excel...' : 'Xuất Excel Tăng ca (.xlsx)'}
            </span>
          </button>

          {canManageDailyReport ? (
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
          ) : (
            <button
              type="button"
              disabled
              title="Chỉ Admin / Quản lý OT mới có quyền lưu chấm công cả ngày"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-400 bg-slate-100 border border-slate-200 rounded-lg cursor-not-allowed opacity-75"
            >
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span>Lưu chấm công ngày (Chỉ Admin)</span>
            </button>
          )}
        </div>
      </div>

      {/* Non-Admin Notice Banner */}
      {!canManageDailyReport && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-3 text-xs text-sky-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-sky-600 shrink-0" />
            <span>
              <strong>Phân quyền Thành viên thường:</strong> Chỉ Admin/Quản lý OT mới có quyền đổi trạng thái và chỉnh sửa lịch tăng ca chung. Bạn có quyền tự cập nhật <strong>Thực tế về</strong> tại dòng của mình bên dưới.
            </span>
          </div>
        </div>
      )}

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

      {/* Interactive Sheet Container */}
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
                BẢNG CHẤM CÔNG TĂNG CA NGÀY {formatDisplayDate(currentDate)}
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              {dayMeta.weekdayVi} · {dayMeta.lunarDateStr} · Tuần {dayMeta.weeknum} · Lương {dayMeta.paydayCountdown} · {dayMeta.tetTitle} {dayMeta.tetCountdown}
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
              disabled={!canManageDailyReport}
              value={draft.dayType}
              onChange={(e) => {
                const nextDayType = e.target.value as OvertimeDayType;
                const nextOptions = {
                  dayType: nextDayType,
                  isSunday: dayMeta.isSunday,
                  dateIso: currentDate,
                };
                const nextIsWeekend =
                  dayMeta.isSunday || nextDayType === 'Cuối tuần';
                const nextDefaultStart = nextIsWeekend ? '07h30' : '16h10';
                setDraft((prev) => ({
                  ...prev,
                  dayType: nextDayType,
                  members: prev.members.map((m) => {
                    if (m.isLeave) return m;
                    if (!m.isAttending) {
                      return {
                        ...m,
                        startTime:
                          nextIsWeekend && m.startTime === '16h10'
                            ? '07h30'
                            : !nextIsWeekend && m.startTime === '07h30'
                            ? '16h10'
                            : m.startTime,
                        endTime: '',
                        hours: 0,
                      };
                    }
                    const start = m.startTime || nextDefaultStart;
                    const end = m.endTime?.trim() || '';
                    return {
                      ...m,
                      hours: end
                        ? calculateElapsedHours(start, end, nextOptions)
                        : 0,
                      actualHours: m.actualEndTime?.trim()
                        ? calculateElapsedHours(
                            start,
                            m.actualEndTime,
                            nextOptions
                          )
                        : m.actualHours,
                    };
                  }),
                }));
              }}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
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
            <textarea
              ref={reasonTextareaRef}
              id="daily-ot-reason"
              rows={3}
              disabled={!canManageDailyReport}
              value={draft.reason}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, reason: e.target.value }))
              }
              placeholder={
                canManageDailyReport
                  ? 'Ví dụ:\n1. Lắp đặt máy tự động SQ2118...\n2. Chạy thử FAT & bàn giao...'
                  : '🔒 Chỉ Admin / Quản lý OT mới có quyền nhập lý do tăng ca chung'
              }
              className="w-full min-h-[76px] px-3 py-2 text-xs leading-relaxed bg-white border border-slate-300 rounded-lg text-slate-900 resize-y whitespace-pre-wrap focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Nhấn Enter để xuống dòng tách từng đầu việc; các dòng sẽ giữ nguyên khi lưu &amp; xuất ảnh Zalo.
            </p>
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
              disabled={!canManageDailyReport}
              value=""
              onChange={(e) => {
                const selectedMachine = e.target.value;
                if (!selectedMachine) return;
                setDraft((prev) => ({
                  ...prev,
                  reason: appendMachineToReason(prev.reason, selectedMachine),
                }));
                window.setTimeout(() => {
                  reasonTextareaRef.current?.focus();
                }, 0);
              }}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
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
            {isSundayOrWeekend ? (
              <>
                <button
                  type="button"
                  disabled={!canManageDailyReport}
                  onClick={() => handleApplyShiftAll('07h30', '16h10')}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  07h30 - 16h10 (8h)
                </button>
                <button
                  type="button"
                  disabled={!canManageDailyReport}
                  onClick={() => handleApplyShiftAll('07h30', '17h10')}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  07h30 - 17h10 (9h)
                </button>
                <button
                  type="button"
                  disabled={!canManageDailyReport}
                  onClick={() => handleApplyShiftAll('07h30', '18h10')}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  07h30 - 18h10 (10h)
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!canManageDailyReport}
                  onClick={() => handleApplyShiftAll('16h10', '18h10')}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  16h10 – 18h10 (2h)
                </button>
                <button
                  type="button"
                  disabled={!canManageDailyReport}
                  onClick={() => handleApplyShiftAll('16h10', '20h10')}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  16h10 – 20h10 (3.5h)
                </button>
                <button
                  type="button"
                  disabled={!canManageDailyReport}
                  onClick={() => handleApplyShiftAll('08h00', '17h00')}
                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-blue-50 hover:border-blue-300 rounded font-mono cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  08h00 – 17h00 (8.5h)
                </button>
              </>
            )}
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
                <th className="py-2.5 px-2.5 w-28 text-center">Thao tác</th>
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

                const isMyRow = isCurrentUserRow(m);
                const canEditStatus = canManageDailyReport;
                const canEditPlannedTimes = canManageDailyReport;
                const canEditActual = canManageDailyReport || isMyRow;
                const canEditNotes = canManageDailyReport || isMyRow;

                return (
                  <tr
                    key={m.memberId}
                    className={
                      isMyRow
                        ? 'bg-blue-50/40 ring-1 ring-blue-300 ring-inset'
                        : m.isLeave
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
                      <div className="flex items-center gap-2 min-w-0">
                        <MemberAvatar
                          member={members.find((mem) => mem.id === m.memberId)}
                          name={m.memberName}
                          size="xs"
                          ringClassName="ring-1 ring-slate-200"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900 truncate">
                              {m.memberName}
                            </span>
                            {isMyRow && (
                              <span className="text-[10px] px-1.5 py-0.5 bg-blue-100 text-blue-700 font-bold rounded">
                                Bạn
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {m.memberRole}
                            {isBuiVanThoai(m.memberName) && m.isFullTime && (
                              <span className="ml-1.5 text-[10px] px-1 py-0.2 bg-slate-100 text-slate-600 rounded border border-slate-200">
                                Quản lý (0h OT)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden bg-white">
                        <button
                          type="button"
                          disabled={!canEditStatus}
                          onClick={() => handleStatusToggle(m.memberId, 'none')}
                          className={`px-2 py-1 text-[11px] ${
                            !canEditStatus
                              ? 'cursor-not-allowed opacity-60'
                              : 'cursor-pointer'
                          } ${
                            statusMode === 'none'
                              ? 'bg-slate-700 text-white font-semibold'
                              : 'text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          Hành chính
                        </button>
                        <button
                          type="button"
                          disabled={!canEditStatus}
                          onClick={() =>
                            handleStatusToggle(m.memberId, 'overtime')
                          }
                          className={`px-2 py-1 text-[11px] border-l border-slate-200 ${
                            !canEditStatus
                              ? 'cursor-not-allowed opacity-60'
                              : 'cursor-pointer'
                          } ${
                            statusMode === 'overtime'
                              ? 'bg-blue-600 text-white font-semibold'
                              : 'text-slate-600 hover:bg-blue-50'
                          }`}
                        >
                          Tăng ca
                        </button>
                        <button
                          type="button"
                          disabled={!canEditStatus}
                          onClick={() =>
                            handleStatusToggle(m.memberId, 'leave')
                          }
                          className={`px-2 py-1 text-[11px] border-l border-slate-200 ${
                            !canEditStatus
                              ? 'cursor-not-allowed opacity-60'
                              : 'cursor-pointer'
                          } ${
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
                        disabled={
                          !canEditPlannedTimes || !m.isAttending || m.isLeave
                        }
                        value={m.startTime}
                        onChange={(e) =>
                          handleTimeChange(
                            m.memberId,
                            'startTime',
                            e.target.value
                          )
                        }
                        placeholder={defaultStartTime}
                        className="w-20 h-7 px-2 font-mono text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        disabled={
                          !canEditPlannedTimes || !m.isAttending || m.isLeave
                        }
                        value={m.endTime}
                        onChange={(e) =>
                          handleTimeChange(
                            m.memberId,
                            'endTime',
                            e.target.value
                          )
                        }
                        placeholder={
                          isBuiVanThoai(m.memberName) && !m.isAttending
                            ? 'Full time'
                            : m.isAttending
                            ? defaultEndTime
                            : '—'
                        }
                        className="w-20 h-7 px-2 font-mono text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono text-slate-600">
                      {m.hours > 0 ? `${m.hours}h` : '-'}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        disabled={
                          !canEditActual ||
                          m.isLeave ||
                          (isBuiVanThoai(m.memberName) && !m.isAttending)
                        }
                        value={m.actualEndTime || ''}
                        onChange={(e) =>
                          handleTimeChange(
                            m.memberId,
                            'actualEndTime',
                            e.target.value
                          )
                        }
                        placeholder="Giờ thực"
                        className="w-20 h-7 px-2 font-mono text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono font-bold text-blue-700">
                      {effHours > 0
                        ? `${effHours}h`
                        : isBuiVanThoai(m.memberName) &&
                          !m.isLeave &&
                          !m.isAttending
                        ? '0h'
                        : '-'}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <input
                        type="text"
                        disabled={!canEditNotes}
                        value={m.notes}
                        onChange={(e) =>
                          updateMemberRow(m.memberId, (prev) => ({
                            ...prev,
                            notes: e.target.value,
                          }))
                        }
                        placeholder={
                          m.isLeave
                            ? 'Lý do nghỉ phép...'
                            : isMyRow
                            ? 'Ghi chú / lý do về sớm/muộn...'
                            : 'Công việc chi tiết...'
                        }
                        className="w-full h-7 px-2 text-xs bg-white border border-slate-300 rounded disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                      />
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      {isMyRow && !canManageDailyReport ? (
                        <button
                          type="button"
                          disabled={
                            savingMemberId === m.memberId ||
                            m.isLeave ||
                            (isBuiVanThoai(m.memberName) && !m.isAttending)
                          }
                          onClick={() => void handleSaveMemberActual(m)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                          title="Lưu giờ về thực tế của bạn lên Supabase"
                        >
                          {savingMemberId === m.memberId ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Save className="w-3 h-3" />
                          )}
                          <span>Cập nhật</span>
                        </button>
                      ) : canManageDailyReport ? (
                        <button
                          type="button"
                          disabled={savingMemberId === m.memberId}
                          onClick={() => void handleSaveMemberActual(m)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:text-blue-700 hover:bg-blue-50 border border-slate-300 rounded transition-colors cursor-pointer"
                          title="Lưu dòng nhân sự này"
                        >
                          {savingMemberId === m.memberId ? (
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          ) : (
                            <Save className="w-2.5 h-2.5" />
                          )}
                          <span>Lưu dòng</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">
                          🔒 Khóa
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inline Preview of Zalo Excel Table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-blue-600" />
            <h4 className="text-xs sm:text-sm font-bold text-slate-800">
              Khung xem trước bảng ảnh Zalo (Chuẩn Excel · Times New Roman · Nền xanh #C6D9F1)
            </h4>
          </div>
          <button
            type="button"
            onClick={() => setShowZaloPreview((prev) => !prev)}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
          >
            {showZaloPreview ? 'Thu gọn xem trước' : 'Mở rộng xem trước'}
          </button>
        </div>

        {showZaloPreview && (
          <div className="overflow-x-auto border border-slate-300 rounded-xl bg-slate-100 p-3 flex justify-center">
            <div className="shadow-md rounded bg-white">
              <ZaloOvertimeTable report={draft} dayMeta={dayMeta} />
            </div>
          </div>
        )}
      </div>

      {/* Hidden Capturable Element for Zalo Image (Export Target) */}
      <div
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          width: '1100px',
          pointerEvents: 'none',
          zIndex: -50,
        }}
        aria-hidden="true"
      >
        <div ref={zaloTableRef} style={{ width: '1100px', backgroundColor: '#ffffff' }}>
          <ZaloOvertimeTable report={draft} dayMeta={dayMeta} />
        </div>
      </div>

      {/* Clipboard Fallback & Preview Modal */}
      <ClipboardFallbackModal
        isOpen={fallbackModalOpen}
        onClose={() => setFallbackModalOpen(false)}
        imageUrl={capturedImageUrl}
        filename={`Bao_cao_tang_ca_${currentDate}.png`}
      />
    </div>
  );
}
