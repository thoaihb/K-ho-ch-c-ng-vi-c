import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserX,
} from 'lucide-react';
import {
  AuditAction,
  AuditTargetType,
  MachineProject,
  OvertimeDayType,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  DAILY_OVERTIME_REPORTS_STORAGE_KEY,
  DEFAULT_OVERTIME_REASON,
  DailyOvertimeMemberItem,
  DailyOvertimeReport,
  createEmptyDailyReport,
  getEffectiveMemberHours,
  isBuiVanThoai,
} from '../types/overtimeReport';
import {
  calculateElapsedHours,
  calculateRawElapsedHours,
  computeDayReportMeta,
  formatElapsedHours,
  normalizeTimeString,
} from '../utils/lunarDate';
import {
  copyOvertimeImageToClipboard,
  downloadOvertimeImage,
  exportOvertimeToExcel,
} from '../utils/overtimeExport';
import { ClipboardFallbackModal } from './ClipboardFallbackModal';

interface DailyOvertimeSheetViewProps {
  currentDate: string;
  onDateChange: (date: string) => void;
  members: TeamMember[];
  machines: MachineProject[];
  tasks: WorkTask[];
  reports: Record<string, DailyOvertimeReport>;
  onSaveReport: (report: DailyOvertimeReport) => Promise<void> | void;
  currentUser?: TeamMember | null;
  onAuditLog?: (
    action: AuditAction,
    targetType: AuditTargetType,
    targetId: string,
    targetName: string,
    details: string
  ) => void;
}

export function DailyOvertimeSheetView({
  currentDate,
  onDateChange,
  members,
  machines,
  tasks,
  reports,
  onSaveReport,
  currentUser,
  onAuditLog,
}: DailyOvertimeSheetViewProps) {
  const exportCardRef = useRef<HTMLDivElement>(null);

  // Determine if current user has Admin privileges
  const isAdmin = Boolean(
    currentUser?.isAdmin ||
      currentUser?.role?.toLowerCase().includes('admin') ||
      isBuiVanThoai(currentUser?.name || '')
  );

  // Load existing report for currentDate or initialize a clean one, ensuring hours follow dinner deduction rule
  const initialReport = useMemo(() => {
    const existing = reports[currentDate];
    if (existing) {
      return {
        ...existing,
        meta: computeDayReportMeta(currentDate),
        members: existing.members.map((m) => {
          if (!m.isFullTime && !m.isLeave && m.startTime && m.endTime && m.isAttending) {
            const recomputedHours = calculateElapsedHours(m.startTime, m.endTime);
            const recomputedActualHours =
              m.actualEndTime && m.actualEndTime.trim().length > 0
                ? calculateElapsedHours(m.startTime, m.actualEndTime)
                : m.actualHours;
            return {
              ...m,
              hours: recomputedHours,
              actualHours: recomputedActualHours,
            };
          }
          return m;
        }),
      };
    }
    return createEmptyDailyReport(currentDate, members);
  }, [currentDate, reports, members]);

  // Working editable state
  const [report, setReport] = useState<DailyOvertimeReport>(initialReport);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isCopyingImage, setIsCopyingImage] = useState(false);
  const [showDirectTemplate, setShowDirectTemplate] = useState(true);
  const [templateDisplayMode, setTemplateDisplayMode] = useState<'actual' | 'registered'>('actual');
  const [clipboardFallbackImageUrl, setClipboardFallbackImageUrl] = useState<string | null>(null);
  const [showSqlGuide, setShowSqlGuide] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);

  const reportRef = useRef(report);
  reportRef.current = report;

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveCounterRef = useRef(0);
  const isTypingRef = useRef(false);
  const lastLoadedDateRef = useRef(currentDate);

  // Helper validation: Kiểm tra tất cả nhân sự tham gia tăng ca phải có số giờ hợp lệ (> 0 và <= 24)
  const validateReportHours = (rpt: DailyOvertimeReport): string | null => {
    for (const m of rpt.members) {
      if (m.isAttending && !m.isLeave && !isBuiVanThoai(m.memberName)) {
        const hours = getEffectiveMemberHours(m);
        if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
          return `Số giờ tăng ca của ${m.memberName} phải lớn hơn 0 và không quá 24 giờ`;
        }
      }
    }
    return null;
  };

  // Sync state when currentDate changes
  useEffect(() => {
    if (lastLoadedDateRef.current !== currentDate) {
      lastLoadedDateRef.current = currentDate;
      setReport(initialReport);
      setSaveStatus('idle');
      setLastSavedTime(null);
      setSaveError(null);
    }
  }, [currentDate, initialReport]);

  // Sync from remote reports if not actively typing and date is same
  useEffect(() => {
    if (!isTypingRef.current && reports[currentDate]) {
      setReport(initialReport);
    }
  }, [reports, currentDate, initialReport]);

  // Comprehensive triggerSave function handling immediate or debounced sync to Supabase
  const triggerSave = useCallback(
    (updatedReport: DailyOvertimeReport, immediate = false) => {
      setReport(updatedReport);
      reportRef.current = updatedReport;

      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const doSave = async () => {
        isTypingRef.current = false;
        const reqId = ++saveCounterRef.current;

        // Validation: Nếu có nhân viên được chọn tham gia tăng ca nhưng số giờ <= 0 hoặc > 24, chặn lại
        const valErr = validateReportHours(reportRef.current);
        if (valErr) {
          if (saveCounterRef.current === reqId) {
            setSaveStatus('error');
            setSaveError(valErr);
            setToastMessage({ text: valErr, isError: true });
          }
          return;
        }

        setSaveStatus('saving');
        setSaveError(null);

        try {
          const toSave: DailyOvertimeReport = {
            ...reportRef.current,
            meta: computeDayReportMeta(reportRef.current.date),
            updatedAt: new Date().toISOString(),
            updatedBy: currentUser?.name || 'Người dùng',
          };
          await onSaveReport(toSave);
          if (saveCounterRef.current === reqId) {
            setSaveStatus('saved');
            const now = new Date();
            const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
              now.getMinutes()
            ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
            setLastSavedTime(timeStr);
          }
        } catch (err) {
          if (saveCounterRef.current === reqId) {
            setSaveStatus('error');
            const msg =
              err instanceof Error
                ? err.message
                : 'Không thể lưu dữ liệu tăng ca lên Supabase';
            setSaveError(msg);
            setToastMessage({ text: msg, isError: true });
          }
        }
      };

      if (immediate) {
        void doSave();
      } else {
        isTypingRef.current = true;
        saveTimerRef.current = setTimeout(() => {
          void doSave();
        }, 500);
      }
    },
    [onSaveReport, currentUser]
  );

  const meta = report.meta || computeDayReportMeta(report.date);

  // Handle date step (-1 day, +1 day, today)
  const handleStepDay = (deltaDays: number) => {
    const [y, m, d] = report.date.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d + deltaDays);
    const nextIso = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(dateObj.getDate()).padStart(2, '0')}`;
    onDateChange(nextIso);
  };

  const handleSetToday = () => {
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(today.getDate()).padStart(2, '0')}`;
    onDateChange(todayIso);
  };

  // Admin-only: Attendance checkbox toggle
  const handleToggleAttendance = (memberId: string) => {
    if (!isAdmin) {
      setToastMessage({
        text: 'Chỉ Quản trị viên (Admin) mới có quyền thay đổi danh sách tăng ca.',
        isError: true,
      });
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    const updatedMembers = report.members.map((m) => {
      if (m.memberId === memberId) {
        const nextAttending = !m.isAttending;
        const isThoai = isBuiVanThoai(m.memberName);
        const effectiveHours = nextAttending && !m.isLeave
          ? isThoai
            ? 0
            : calculateElapsedHours(m.startTime || '16h10', m.endTime || '18h10')
          : 0;

        return {
          ...m,
          isAttending: nextAttending,
          // Đảm bảo tách biệt checkbox và trạng thái Nghỉ:
          // Không được tự động chuyển Nghỉ thành Đi làm khi bật/tắt checkbox
          isFullTime: nextAttending && isThoai ? true : m.isFullTime,
          hours: effectiveHours,
        };
      }
      return m;
    });

    triggerSave({ ...report, members: updatedMembers }, true);
  };

  // Admin-only: Leave toggle (Nghỉ / Đi làm)
  const handleToggleLeave = (memberId: string) => {
    if (!isAdmin) {
      setToastMessage({
        text: 'Chỉ Quản trị viên (Admin) mới có quyền đánh dấu nghỉ làm việc.',
        isError: true,
      });
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    const updatedMembers = report.members.map((m) => {
      if (m.memberId === memberId) {
        const nextLeave = !m.isLeave;
        const isThoai = isBuiVanThoai(m.memberName);
        const recomputedHours = !nextLeave && m.isAttending && !isThoai
          ? calculateElapsedHours(m.startTime || '16h10', m.endTime || '18h10')
          : 0;

        return {
          ...m,
          isLeave: nextLeave,
          isFullTime: nextLeave ? false : isThoai,
          // Giữ nguyên checkbox isAttending riêng biệt, không nhầm lẫn
          hours: recomputedHours,
          actualHours: nextLeave ? 0 : m.actualHours,
          notes: nextLeave ? (m.notes ? m.notes : 'Nghỉ') : m.notes === 'Nghỉ' ? '' : m.notes,
        };
      }
      return m;
    });

    triggerSave({ ...report, members: updatedMembers }, true);
  };

  // Admin-only: Update registered times
  const handleUpdateRegisteredTime = (
    memberId: string,
    field: 'startTime' | 'endTime',
    value: string,
    immediate = false
  ) => {
    if (!isAdmin) return;

    const updatedMembers = report.members.map((m) => {
      if (m.memberId === memberId) {
        const updated = {
          ...m,
          [field]: value,
        };
        if (!m.isFullTime && !m.isLeave && m.isAttending) {
          const start = field === 'startTime' ? value : m.startTime;
          const end = field === 'endTime' ? value : m.endTime;
          updated.hours = calculateElapsedHours(start, end);
        }
        return updated;
      }
      return m;
    });

    triggerSave({ ...report, members: updatedMembers }, immediate);
  };

  // Update actual end time (Allowed for Admin OR the member themselves)
  const handleUpdateActualEndTime = (
    memberId: string,
    value: string,
    immediate = false
  ) => {
    const updatedMembers = report.members.map((m) => {
      if (m.memberId === memberId) {
        const raw = value;
        const normalized = normalizeTimeString(raw);
        const computedActualHours = raw.trim() && !m.isLeave
          ? calculateElapsedHours(m.startTime || '16h10', normalized || raw)
          : undefined;

        return {
          ...m,
          actualEndTime: raw,
          actualHours: computedActualHours,
          actualUpdatedAt: new Date().toISOString(),
          actualUpdatedBy: currentUser?.name || 'Thành viên',
        };
      }
      return m;
    });

    triggerSave({ ...report, members: updatedMembers }, immediate);
  };

  // Update actual variance reason (Allowed for Admin OR the member themselves)
  const handleUpdateActualVarianceReason = (
    memberId: string,
    value: string
  ) => {
    const updatedMembers = report.members.map((m) =>
      m.memberId === memberId
        ? {
            ...m,
            actualVarianceReason: value,
            actualUpdatedAt: new Date().toISOString(),
            actualUpdatedBy: currentUser?.name || 'Thành viên',
          }
        : m
    );

    triggerSave({ ...report, members: updatedMembers }, false);
  };

  // Quick preset button for actual time
  const handleApplyActualPreset = (
    memberId: string,
    preset: 'ontime' | 'early30' | 'late60' | 'late120'
  ) => {
    const target = report.members.find((m) => m.memberId === memberId);
    if (!target) return;

    let targetEndTime = target.endTime || '18h10';
    let defaultReason = 'Đúng giờ đăng ký';

    if (preset === 'early30') {
      targetEndTime = '17h40';
      defaultReason = 'Về sớm 30 phút';
    } else if (preset === 'late60') {
      targetEndTime = '19h10';
      defaultReason = 'Làm thêm 1 giờ';
    } else if (preset === 'late120') {
      targetEndTime = '20h10';
      defaultReason = 'Làm thêm 2 giờ';
    }

    const computedHours = calculateElapsedHours(target.startTime || '16h10', targetEndTime);

    const updatedMembers = report.members.map((m) =>
      m.memberId === memberId
        ? {
            ...m,
            actualEndTime: targetEndTime,
            actualHours: computedHours,
            actualVarianceReason: m.actualVarianceReason || defaultReason,
            actualUpdatedAt: new Date().toISOString(),
            actualUpdatedBy: currentUser?.name || 'Thành viên',
          }
        : m
    );

    triggerSave({ ...report, members: updatedMembers }, true);
  };

  // Save single member's actual overtime (Used by Member or Admin)
  const handleSaveMemberActualOvertime = (memberId: string) => {
    const target = report.members.find((m) => m.memberId === memberId);
    if (!target) return;

    // Normalize end time
    const normalizedActualEndTime = target.actualEndTime
      ? normalizeTimeString(target.actualEndTime)
      : '';
    const finalActualHours = normalizedActualEndTime && !target.isLeave
      ? calculateElapsedHours(target.startTime || '16h10', normalizedActualEndTime)
      : target.actualHours;

    const updatedMembers = report.members.map((m) =>
      m.memberId === memberId
        ? {
            ...m,
            actualEndTime: normalizedActualEndTime,
            actualHours: finalActualHours,
            actualUpdatedAt: new Date().toISOString(),
            actualUpdatedBy: currentUser?.name || 'Thành viên',
          }
        : m
    );

    const updatedReport: DailyOvertimeReport = {
      ...report,
      meta: computeDayReportMeta(report.date),
      members: updatedMembers,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Thành viên',
    };

    triggerSave(updatedReport, true);

    // Audit log
    const variance =
      finalActualHours !== undefined && target.hours > 0
        ? finalActualHours - target.hours
        : 0;
    const varianceLabel =
      variance !== 0
        ? ` (Chênh lệch: ${variance > 0 ? '+' : ''}${variance.toFixed(1)}h)`
        : ' (Đúng giờ)';
    const reasonPart = target.actualVarianceReason
      ? ` - Lý do: ${target.actualVarianceReason}`
      : '';

    onAuditLog?.(
      'update',
      'overtime',
      `${report.date}-${memberId}`,
      `Giờ thực tế ngày ${report.date} (${target.memberName})`,
      `${currentUser?.name || 'Thành viên'} cập nhật giờ tăng ca thực tế ngày ${meta.solarDateVi} cho ${target.memberName}: Đăng ký ${target.hours}h -> Thực tế ${finalActualHours !== undefined ? finalActualHours + 'h' : 'Chưa nhập'}${varianceLabel}${reasonPart}`
    );

    setToastMessage({
      text: `Đã lưu giờ thực tế của ${target.memberName} (${finalActualHours ?? target.hours}h) lên Supabase!`,
      isError: false,
    });
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleUpdateField = (
    memberId: string,
    field: 'planCompletion' | 'notes',
    value: string
  ) => {
    const updatedMembers = report.members.map((m) =>
      m.memberId === memberId ? { ...m, [field]: value } : m
    );

    triggerSave({ ...report, members: updatedMembers }, false);
  };

  // Quick insert machine or task name into reason (Admin only)
  const handleAppendReason = (text: string) => {
    if (!isAdmin) return;
    const current = report.reason.trim();
    const nextReason = current ? `${current}\n- ${text}` : `1. ${text}`;
    triggerSave({ ...report, reason: nextReason }, true);
  };

  // Save report (Admin or overall)
  const handleSave = () => {
    const valErr = validateReportHours(report);
    if (valErr) {
      setSaveStatus('error');
      setSaveError(valErr);
      setToastMessage({ text: valErr, isError: true });
      return;
    }

    const toSave: DailyOvertimeReport = {
      ...report,
      meta: computeDayReportMeta(report.date),
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Người dùng',
    };
    triggerSave(toSave, true);

    onAuditLog?.(
      'update',
      'overtime',
      report.date,
      `Báo cáo tăng ca ngày ${report.date}`,
      `${currentUser?.name || 'Admin'} lưu toàn bộ báo cáo tăng ca ngày ${meta.solarDateVi} (${toSave.members.filter((m) => m.isAttending).length} thành viên)`
    );

    setToastMessage({
      text: `Đã lưu báo cáo tăng ca ngày ${meta.solarDateVi} thành công lên Supabase!`,
      isError: false,
    });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Export to Excel
  const handleExportExcel = async () => {
    try {
      setIsExportingExcel(true);
      await exportOvertimeToExcel(report);
      setToastMessage({
        text: `Đã xuất file Excel biểu mẫu ngày ${meta.solarDateVi} thành công!`,
        isError: false,
      });
      setTimeout(() => setToastMessage(null), 4000);
    } catch {
      setToastMessage({
        text: 'Có lỗi khi tạo file Excel. Vui lòng thử lại.',
        isError: true,
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  // Export to Image
  const handleExportImage = async () => {
    if (!exportCardRef.current) {
      setToastMessage({
        text: 'Không tìm thấy phần tử bảng biểu mẫu để tạo ảnh.',
        isError: true,
      });
      setTimeout(() => setToastMessage(null), 5000);
      return;
    }
    try {
      setIsExportingImage(true);
      await downloadOvertimeImage(
        exportCardRef.current,
        `Bao_cao_tang_ca_${meta.solarDate.replace(/-/g, '_')}.png`
      );
      setToastMessage({
        text: 'Đã tải ảnh thành công',
        isError: false,
      });
      setTimeout(() => setToastMessage(null), 4000);
    } catch (err: unknown) {
      console.error('Lỗi khi tải ảnh PNG:', err);
      const errMsg = err instanceof Error ? err.message : String(err);
      setToastMessage({
        text: `Không thể tạo ảnh biểu mẫu: ${errMsg}`,
        isError: true,
      });
      setTimeout(() => setToastMessage(null), 6000);
    } finally {
      setIsExportingImage(false);
    }
  };

  // Copy Image to Clipboard
  const handleCopyImage = async () => {
    if (!exportCardRef.current) {
      setToastMessage({
        text: 'Không tìm thấy phần tử bảng biểu mẫu để tạo ảnh.',
        isError: true,
      });
      setTimeout(() => setToastMessage(null), 5000);
      return;
    }
    try {
      setIsCopyingImage(true);
      const filename = `Bao_cao_tang_ca_${meta.solarDate.replace(/-/g, '_')}.png`;
      const res = await copyOvertimeImageToClipboard(exportCardRef.current, filename);

      if (res.success) {
        setToastMessage({
          text: 'Đã copy ảnh vào bộ nhớ tạm!',
          isError: false,
        });
        setTimeout(() => setToastMessage(null), 4000);
      } else {
        // Trình duyệt / iframe chặn clipboard write -> tự động tải ảnh về máy
        if (res.dataUrl) {
          const a = document.createElement('a');
          a.href = res.dataUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            if (document.body.contains(a)) document.body.removeChild(a);
          }, 100);

          setToastMessage({
            text: 'Khung Preview đang chặn copy tự động — hệ thống đã tự động tải ảnh về máy để bạn gửi Zalo.',
            isError: false,
          });
          setTimeout(() => setToastMessage(null), 6000);
        } else {
          console.error('Lỗi khi sao chép ảnh tăng ca:', res.error);
          setToastMessage({
            text: `Không thể tạo ảnh biểu mẫu: ${res.error || 'Lỗi không xác định'}`,
            isError: true,
          });
          setTimeout(() => setToastMessage(null), 6000);
        }
      }
    } catch (err: unknown) {
      console.error('Lỗi khi copy ảnh Zalo:', err);
      const errMsg = err instanceof Error ? err.message : String(err);
      setToastMessage({
        text: `Không thể copy ảnh: ${errMsg}`,
        isError: true,
      });
      setTimeout(() => setToastMessage(null), 6000);
    } finally {
      setIsExportingImage(false);
    }
  };

  // Active members for calculation
  const attendingMembers = report.members.filter((m) => m.isAttending && !m.isLeave);
  const leaveMembers = report.members.filter((m) => m.isLeave);

  const totalRegisteredOvertimeHours = attendingMembers.reduce(
    (sum, m) => sum + (m.isFullTime ? 0 : m.hours),
    0
  );

  const totalActualOvertimeHours = attendingMembers.reduce(
    (sum, m) => sum + (m.isFullTime ? 0 : getEffectiveMemberHours(m)),
    0
  );

  const totalVarianceHours = totalActualOvertimeHours - totalRegisteredOvertimeHours;

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          role="alert"
          className={`p-4 rounded-xl border flex items-center justify-between gap-3 shadow-md animate-in fade-in transition-all ${
            toastMessage.isError
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-emerald-50 border-emerald-300 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            {toastMessage.isError ? (
              <Info className="w-5 h-5 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-xs underline font-medium cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* RBAC Notice Banner */}
      {isAdmin ? (
        <div className="p-3.5 bg-emerald-50/90 border border-emerald-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-900 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded font-bold bg-emerald-200 text-emerald-900 text-[11px] shrink-0 inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Admin: {currentUser?.name || 'Bùi Văn Thoại'}
            </span>
            <span>
              <strong>Toàn quyền quản trị (Full Access):</strong> Bạn có quyền duyệt danh sách tăng ca/nghỉ, điều chỉnh giờ đăng ký, lý do chung, và chỉnh sửa <strong>Thời gian tăng ca thực tế</strong> cho toàn bộ nhân sự.
            </span>
          </div>
          <span className="text-[11px] text-emerald-700 font-semibold whitespace-nowrap self-start sm:self-auto">
            Quyền Quản trị viên
          </span>
        </div>
      ) : (
        <div className="p-3.5 bg-blue-50/90 border border-blue-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-blue-900 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 rounded font-bold bg-blue-200 text-blue-900 text-[11px] shrink-0 inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" />
              Thành viên: {currentUser?.name || 'Kỹ sư'}
            </span>
            <span>
              Bạn chỉ có quyền cập nhật <strong>Thời gian tăng ca thực tế</strong> trên <strong>dòng tên của chính mình</strong> (hàng viền xanh nổi bật). Kế hoạch đăng ký và danh sách do Admin quản lý.
            </span>
          </div>
          <span className="text-[11px] text-blue-700 font-semibold whitespace-nowrap self-start sm:self-auto">
            Quyền Thành viên
          </span>
        </div>
      )}

      {/* Top Controls & Action Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        {/* Date Navigator */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => handleStepDay(-1)}
              title="Lùi 1 ngày"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={report.date}
              onChange={(e) => onDateChange(e.target.value)}
              className="bg-transparent border-0 font-bold text-slate-900 text-sm px-2.5 py-1 focus:ring-0 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => handleStepDay(1)}
              title="Tiến 1 ngày"
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleSetToday}
            className="px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors cursor-pointer"
          >
            Hôm nay
          </button>

          {/* Quick Date Chips */}
          <div className="hidden sm:flex items-center gap-2 text-xs font-medium">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200">
              {meta.weekdayVi}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-bold border border-indigo-200 font-mono">
              {meta.weeknum}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
              Lương: <strong className="font-mono">{meta.paydayCountdown}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 font-semibold border border-amber-200">
              {meta.tetTitle}: <strong className="font-mono">{meta.tetCountdown}</strong>
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Supabase Auto-save Status Indicator */}
          <div className="flex items-center gap-1.5 mr-1">
            {saveStatus === 'saving' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl shadow-2xs">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                <span>Đang lưu Supabase...</span>
              </span>
            )}
            {saveStatus === 'saved' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-xl shadow-2xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Đã lưu Supabase{lastSavedTime ? ` (${lastSavedTime})` : ''}</span>
              </span>
            )}
            {saveStatus === 'error' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-300 rounded-xl shadow-2xs">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                <span title={saveError || 'Lỗi lưu dữ liệu'}>Lỗi lưu Supabase</span>
                <button
                  type="button"
                  onClick={() => triggerSave(reportRef.current, true)}
                  className="underline text-rose-900 font-bold hover:text-rose-950 cursor-pointer ml-1"
                >
                  Thử lại
                </button>
                <button
                  type="button"
                  onClick={() => setShowSqlGuide(true)}
                  className="underline text-rose-900 font-bold hover:text-rose-950 cursor-pointer ml-1"
                  title="Xem hướng dẫn câu lệnh SQL sửa ràng buộc Supabase"
                >
                  Sửa SQL
                </button>
              </span>
            )}
          </div>

          {/* Supabase SQL Constraint Button */}
          <button
            type="button"
            onClick={() => setShowSqlGuide(!showSqlGuide)}
            className="px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            title="Xem hướng dẫn câu lệnh SQL cập nhật ràng buộc Supabase (hours >= 0 AND hours <= 24)"
          >
            <Info className="w-4 h-4 text-slate-600" />
            <span>Lệnh SQL Supabase</span>
          </button>

          {/* Save Button (Admin can save full day report) */}
          {isAdmin && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saveStatus === 'saving'}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-xl shadow-xs transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              title="Lưu toàn bộ báo cáo tăng ca ngày lên Supabase"
            >
              {saveStatus === 'saving' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saveStatus === 'saving' ? 'Đang lưu...' : 'Lưu báo cáo ngày'}</span>
            </button>
          )}

          {/* Export Excel Button */}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExportingExcel}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            title="Xuất file Excel đúng chuẩn biểu mẫu và màu sắc"
          >
            {isExportingExcel ? (
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            )}
            <span>Xuất Excel (.xlsx)</span>
          </button>

          {/* Export PNG Image Button */}
          <button
            type="button"
            onClick={handleExportImage}
            disabled={isExportingImage}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-cyan-800 bg-cyan-50 hover:bg-cyan-100 border border-cyan-300 rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            title="Tải ảnh biểu mẫu sắc nét gửi lên Zalo"
          >
            {isExportingImage ? (
              <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
            ) : (
              <ImageIcon className="w-4 h-4 text-cyan-600" />
            )}
            <span>Tải ảnh PNG</span>
          </button>

          {/* Copy Image to Clipboard */}
          <button
            type="button"
            onClick={handleCopyImage}
            disabled={isCopyingImage}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-purple-800 bg-purple-50 hover:bg-purple-100 border border-purple-300 rounded-xl transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            title="Copy ảnh trực tiếp vào Clipboard để dán Ctrl+V vào Zalo"
          >
            {isCopyingImage ? (
              <Loader2 className="w-4 h-4 animate-spin text-purple-600" />
            ) : (
              <Copy className="w-4 h-4 text-purple-600" />
            )}
            <span>{isCopyingImage ? 'Đang tạo ảnh...' : 'Copy ảnh Zalo'}</span>
          </button>
        </div>
      </div>

      {/* Supabase CHECK Constraint SQL Guide Card */}
      {showSqlGuide && (
        <div className="bg-slate-900 text-slate-100 rounded-2xl p-5 border border-slate-800 shadow-md space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-bold text-white">
                Hướng dẫn câu lệnh SQL cập nhật ràng buộc Supabase
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowSqlGuide(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer px-2 py-1 rounded hover:bg-slate-800"
            >
              Đóng ✕
            </button>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Nếu cơ sở dữ liệu Supabase của bạn có ràng buộc <code className="text-amber-300 font-mono">overtime_entries_hours_check CHECK (hours &gt; 0)</code>, hệ thống đã tự động lọc an toàn các dòng trống/báo nghỉ để không vi phạm. Để cho phép lưu cả các bản ghi 0 giờ công trực tiếp vào PostgreSQL, hãy sao chép lệnh sau và chạy trong <strong>Supabase Dashboard &rarr; SQL Editor &rarr; Run</strong>:
          </p>
          <div className="relative">
            <pre className="bg-slate-950 p-3.5 rounded-xl text-xs font-mono text-emerald-400 overflow-x-auto border border-slate-800 leading-relaxed">
{`-- 1. Xóa ràng buộc cũ (nếu có ràng buộc CHECK hours > 0)
ALTER TABLE public.overtime_entries 
  DROP CONSTRAINT IF EXISTS overtime_entries_hours_check;

-- 2. Thêm ràng buộc mới cho phép số giờ từ 0 đến 24 giờ
ALTER TABLE public.overtime_entries 
  ADD CONSTRAINT overtime_entries_hours_check 
  CHECK (hours >= 0 AND hours <= 24);`}
            </pre>
            <button
              type="button"
              onClick={() => {
                const sql = `-- 1. Xóa ràng buộc cũ (nếu có ràng buộc CHECK hours > 0)
ALTER TABLE public.overtime_entries 
  DROP CONSTRAINT IF EXISTS overtime_entries_hours_check;

-- 2. Thêm ràng buộc mới cho phép số giờ từ 0 đến 24 giờ
ALTER TABLE public.overtime_entries 
  ADD CONSTRAINT overtime_entries_hours_check 
  CHECK (hours >= 0 AND hours <= 24);`;
                navigator.clipboard.writeText(sql);
                setSqlCopied(true);
                setTimeout(() => setSqlCopied(false), 3000);
              }}
              className="absolute top-2.5 right-2.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              {sqlCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-white" />
                  <span>Đã sao chép!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-white" />
                  <span>Sao chép lệnh SQL</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Overview Stat Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium">Người tăng ca</div>
          <div className="text-2xl font-black text-blue-700 mt-1">
            {attendingMembers.length} <span className="text-xs font-normal text-slate-400">người</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium flex items-center justify-between">
            <span>Giờ thực tế (Ưu tiên)</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">
            {totalActualOvertimeHours} <span className="text-xs font-normal text-slate-400">giờ</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium">Giờ đăng ký ban đầu</div>
          <div className="text-2xl font-black text-slate-700 mt-1">
            {totalRegisteredOvertimeHours} <span className="text-xs font-normal text-slate-400">giờ</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium">Chênh lệch giờ công</div>
          <div
            className={`text-2xl font-black mt-1 ${
              totalVarianceHours > 0
                ? 'text-blue-700'
                : totalVarianceHours < 0
                ? 'text-amber-700'
                : 'text-slate-700'
            }`}
          >
            {totalVarianceHours > 0 ? `+${totalVarianceHours.toFixed(1)}` : totalVarianceHours.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-400">giờ</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-xs text-slate-500 font-medium">Báo nghỉ trong ngày</div>
          <div className="text-2xl font-black text-rose-700 mt-1">
            {leaveMembers.length} <span className="text-xs font-normal text-slate-400">người</span>
          </div>
        </div>
      </div>

      {/* Interactive Form Section */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-6">
        {/* Section Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-5 h-5 text-blue-600" />
              <span>Chấm công &amp; Điểm danh Tăng ca ngày {meta.solarDateVi}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Admin quản lý kế hoạch đăng ký ban đầu; Thành viên tự cập nhật giờ kết thúc thực tế và lý do chênh lệch
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowDirectTemplate(!showDirectTemplate)}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 underline cursor-pointer self-start sm:self-auto"
            >
              {showDirectTemplate ? 'Ẩn biểu mẫu xuất' : 'Hiện biểu mẫu xuất chuẩn'}
            </button>
          </div>
        </div>

        {/* Reason for overtime input (Admin editable; Member read-only) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 uppercase tracking-wide">
              <span>Lý do phát sinh giờ công (Chung cả nhóm):</span>
              {!isAdmin && (
                <span className="text-[11px] text-amber-700 font-normal lowercase bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  (Chỉ xem - Admin quản lý)
                </span>
              )}
            </label>
            <span className="text-[11px] text-slate-400">
              Gộp chung cột Lý do trong biểu mẫu xuất
            </span>
          </div>

          <textarea
            rows={3}
            value={report.reason}
            onChange={(e) => triggerSave({ ...report, reason: e.target.value }, false)}
            onBlur={() => triggerSave(reportRef.current, true)}
            readOnly={!isAdmin}
            placeholder="Ví dụ: 1. Lắp ráp máy tự động SQ2118&#10;   - Máy hàn tự động.&#10;   - Máy kiểm tra.&#10;   Máy nhỏ keo Epoxy."
            className={`w-full p-3 text-sm rounded-xl font-mono leading-relaxed transition-colors ${
              isAdmin
                ? 'bg-slate-50 border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white'
                : 'bg-slate-100/70 border border-slate-200 text-slate-700 cursor-not-allowed'
            }`}
          />

          {/* Quick Suggestions from Projects / Tasks (Admin only) */}
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-slate-500 font-medium flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                Gợi ý nhanh từ Máy &amp; Task:
              </span>
              {machines.slice(0, 4).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleAppendReason(m.name)}
                  className="px-2 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 rounded-lg border border-slate-200 transition-colors text-xs cursor-pointer"
                  title={`Thêm ${m.name}`}
                >
                  + {m.name}
                </button>
              ))}
              {tasks.slice(0, 2).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleAppendReason(t.mainContent)}
                  className="px-2 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 rounded-lg border border-slate-200 transition-colors text-xs cursor-pointer truncate max-w-[200px]"
                  title={`Thêm ${t.mainContent}`}
                >
                  + {t.mainContent}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Member Table with Registered vs Actual Overtime */}
        <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                {/* Two-level header row 1 */}
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                  <th colSpan={4} className="py-2 px-3 text-center border-r border-slate-200 bg-slate-100 uppercase tracking-wider">
                    Nhân sự
                  </th>
                  <th colSpan={3} className="py-2 px-3 text-center border-r border-slate-200 bg-blue-50/70 text-blue-900 uppercase tracking-wider">
                    Đăng ký ban đầu (Admin duyệt)
                  </th>
                  <th colSpan={4} className="py-2 px-3 text-center border-r border-slate-200 bg-emerald-50 text-emerald-900 uppercase tracking-wider">
                    Thời gian thực tế (Thành viên cập nhật)
                  </th>
                  <th colSpan={2} className="py-2 px-3 text-center border-r border-slate-200 bg-slate-100 uppercase tracking-wider">
                    Kế hoạch &amp; Ghi chú
                  </th>
                  <th className="py-2 px-3 text-center bg-slate-100 uppercase tracking-wider">
                    Thao tác
                  </th>
                </tr>

                {/* Two-level header row 2 */}
                <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-xs">
                  <th className="py-2.5 px-2 w-10 text-center">Tăng ca</th>
                  <th className="py-2.5 px-2 w-10 text-center">STT</th>
                  <th className="py-2.5 px-3 min-w-[160px]">Danh sách nhân sự</th>
                  <th className="py-2.5 px-2 text-center w-16 border-r border-slate-200">Trạng thái</th>

                  {/* Registered */}
                  <th className="py-2.5 px-2 w-20 text-center bg-blue-50/30">Từ</th>
                  <th className="py-2.5 px-2 w-20 text-center bg-blue-50/30">Đến (ĐK)</th>
                  <th className="py-2.5 px-2 w-20 text-center border-r border-slate-200 bg-blue-50/30">Giờ ĐK</th>

                  {/* Actual */}
                  <th className="py-2.5 px-2 w-24 text-center bg-emerald-50/40">Về thực tế</th>
                  <th className="py-2.5 px-2 w-24 text-center bg-emerald-50/40">Giờ thực tế</th>
                  <th className="py-2.5 px-2 w-20 text-center bg-emerald-50/40">Chênh lệch</th>
                  <th className="py-2.5 px-3 min-w-[170px] border-r border-slate-200 bg-emerald-50/40">Lý do chênh lệch</th>

                  {/* Plan & notes */}
                  <th className="py-2.5 px-3 min-w-[140px]">Kế hoạch hoàn thành</th>
                  <th className="py-2.5 px-3 min-w-[140px] border-r border-slate-200">Ghi chú</th>
                  <th className="py-2.5 px-2 text-center w-20">Lưu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {report.members.map((member, idx) => {
                  const isThoai = isBuiVanThoai(member.memberName);
                  const isSelf = Boolean(
                    currentUser &&
                      (currentUser.id === member.memberId ||
                        currentUser.name.trim().toLowerCase() === member.memberName.trim().toLowerCase())
                  );

                  // Permission flags
                  const canEditRegistered = isAdmin;
                  const canEditActual = (isAdmin || isSelf) && member.isAttending && !member.isLeave && !isThoai;

                  // Actual calculations
                  const isParticipating = member.isAttending && !member.isLeave && !isThoai;
                  const effectiveHours = getEffectiveMemberHours(member);
                  const hasHoursError = isParticipating && (!Number.isFinite(effectiveHours) || effectiveHours <= 0 || effectiveHours > 24);
                  const hasActualInput = Boolean(member.actualEndTime && member.actualEndTime.trim().length > 0);
                  const variance = hasActualInput && member.hours > 0 ? (member.actualHours ?? member.hours) - member.hours : 0;
                  const rawActualHours = member.actualEndTime ? calculateRawElapsedHours(member.startTime || '16h10', member.actualEndTime) : 0;

                  return (
                    <tr
                      key={member.memberId}
                      className={`transition-colors ${
                        hasHoursError
                          ? 'bg-rose-50/70 ring-2 ring-inset ring-rose-400'
                          : isSelf
                          ? 'bg-blue-50/60 ring-2 ring-inset ring-blue-500 font-medium'
                          : member.isLeave
                          ? 'bg-red-50/30'
                          : member.isAttending
                          ? 'bg-white hover:bg-slate-50/80'
                          : 'opacity-70 bg-slate-50/40'
                      }`}
                    >
                      {/* Checkbox (Admin only) */}
                      <td className="py-2.5 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={member.isAttending}
                          onChange={() => handleToggleAttendance(member.memberId)}
                          disabled={!isAdmin || member.isLeave}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                          title={isAdmin ? 'Tích chọn tham gia tăng ca' : 'Chỉ Admin mới có quyền đổi người tham gia'}
                        />
                      </td>

                      {/* STT */}
                      <td className="py-2.5 px-2 text-center font-bold font-mono text-slate-600">
                        {idx + 1}
                      </td>

                      {/* Member Name */}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`font-semibold ${
                              isSelf ? 'text-blue-900 font-extrabold' : isThoai ? 'text-blue-900 font-bold' : 'text-slate-900'
                            }`}
                          >
                            {member.memberName}
                          </span>
                          {isSelf && (
                            <span className="px-1.5 py-0.2 text-[10px] font-bold bg-blue-600 text-white rounded">
                              Bạn
                            </span>
                          )}
                          {isThoai && (
                            <span className="px-1.5 py-0.2 text-[10px] font-bold bg-blue-100 text-blue-800 rounded border border-blue-200">
                              Quản lý
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Leave / Nghỉ Toggle (Admin only) */}
                      <td className="py-2.5 px-2 text-center border-r border-slate-200">
                        <button
                          type="button"
                          onClick={() => handleToggleLeave(member.memberId)}
                          disabled={!isAdmin}
                          className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                            member.isLeave
                              ? 'bg-red-600 text-white shadow-2xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          } ${!isAdmin ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                          title={isAdmin ? (member.isLeave ? 'Đang báo nghỉ (Bấm để hủy)' : 'Bấm để đánh dấu nghỉ') : 'Chỉ Admin mới có quyền đổi trạng thái nghỉ'}
                        >
                          {member.isLeave ? 'Nghỉ' : 'Đi làm'}
                        </button>
                      </td>

                      {/* REGISTERED SECTION */}
                      {/* Start Time */}
                      <td className="py-2.5 px-2 text-center bg-blue-50/20">
                        {member.isLeave ? (
                          <span className="text-slate-400">—</span>
                        ) : !canEditRegistered ? (
                          <span className="font-mono text-xs text-slate-700">{member.startTime || '16h10'}</span>
                        ) : (
                          <input
                            type="text"
                            value={member.startTime}
                            onChange={(e) =>
                              handleUpdateRegisteredTime(member.memberId, 'startTime', e.target.value)
                            }
                            onBlur={(e) =>
                              handleUpdateRegisteredTime(
                                member.memberId,
                                'startTime',
                                normalizeTimeString(e.target.value)
                              )
                            }
                            disabled={!member.isAttending}
                            placeholder="16h10"
                            className="w-18 text-center py-1 px-1 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-600 disabled:bg-slate-100 disabled:opacity-50"
                          />
                        )}
                      </td>

                      {/* Registered End Time */}
                      <td className="py-2.5 px-2 text-center bg-blue-50/20">
                        {member.isLeave ? (
                          <span className="text-slate-400">—</span>
                        ) : isThoai ? (
                          <span className="px-2 py-0.5 font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded text-xs">
                            Full time
                          </span>
                        ) : !canEditRegistered ? (
                          <span className="font-mono text-xs text-slate-700">{member.endTime || '18h10'}</span>
                        ) : (
                          <input
                            type="text"
                            value={member.endTime}
                            onChange={(e) =>
                              handleUpdateRegisteredTime(member.memberId, 'endTime', e.target.value)
                            }
                            onBlur={(e) =>
                              handleUpdateRegisteredTime(
                                member.memberId,
                                'endTime',
                                normalizeTimeString(e.target.value)
                              )
                            }
                            disabled={!member.isAttending}
                            placeholder="18h10"
                            className="w-18 text-center py-1 px-1 border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-blue-600 disabled:bg-slate-100 disabled:opacity-50"
                          />
                        )}
                      </td>

                      {/* Registered Hours */}
                      <td className="py-2.5 px-2 text-center font-bold border-r border-slate-200 bg-blue-50/20">
                        {member.isLeave ? (
                          <span className="text-red-600 font-semibold text-xs">Nghỉ</span>
                        ) : isThoai ? (
                          <span className="text-indigo-700 font-bold text-xs">Full time</span>
                        ) : member.isAttending ? (
                          <div className="flex flex-col items-center justify-center">
                            <span
                              className={`font-mono text-xs px-1.5 py-0.5 rounded border ${
                                hasHoursError
                                  ? 'text-red-700 bg-red-100 border-red-300 font-bold'
                                  : 'text-slate-700 bg-slate-100 border-slate-200'
                              }`}
                            >
                              {formatElapsedHours(member.hours)}
                            </span>
                            {hasHoursError && (
                              <p className="text-[10px] text-red-600 font-bold mt-1 max-w-[130px] leading-tight text-center">
                                Số giờ tăng ca phải lớn hơn 0 và không quá 24 giờ
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* ACTUAL OVERTIME SECTION */}
                      {/* Actual End Time */}
                      <td className="py-2.5 px-2 text-center bg-emerald-50/30">
                        {member.isLeave ? (
                          <span className="text-slate-400">—</span>
                        ) : isThoai ? (
                          <span className="text-slate-500 font-medium text-xs">Full time</span>
                        ) : !canEditActual ? (
                          <div className="flex items-center justify-center gap-1">
                            <span className="font-mono text-xs font-semibold text-slate-800">
                              {member.actualEndTime || member.endTime || '—'}
                            </span>
                            {!isAdmin && !isSelf && (
                              <span title="Chỉ chủ tài khoản hoặc Admin mới có quyền sửa" className="inline-flex items-center">
                                <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-1">
                            <input
                              type="text"
                              value={member.actualEndTime ?? ''}
                              onChange={(e) => handleUpdateActualEndTime(member.memberId, e.target.value)}
                              onBlur={(e) =>
                                handleUpdateActualEndTime(member.memberId, normalizeTimeString(e.target.value))
                              }
                              placeholder={member.endTime || '18h10'}
                              className={`w-20 text-center py-1 px-1 border bg-white rounded font-mono text-xs font-bold text-slate-900 shadow-2xs ${
                                hasHoursError
                                  ? 'border-red-500 focus:ring-2 focus:ring-red-500'
                                  : 'border-emerald-300 focus:ring-2 focus:ring-emerald-500'
                              }`}
                              title="Nhập giờ kết thúc thực tế"
                            />
                            {/* Preset Buttons for easy mobile/desktop entry */}
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleApplyActualPreset(member.memberId, 'ontime')}
                                className="px-1 py-0.2 text-[9px] bg-slate-100 hover:bg-emerald-100 text-slate-700 rounded transition-colors cursor-pointer"
                                title="Đúng giờ (18h10)"
                              >
                                Đúng giờ
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApplyActualPreset(member.memberId, 'early30')}
                                className="px-1 py-0.2 text-[9px] bg-amber-50 hover:bg-amber-100 text-amber-800 rounded transition-colors cursor-pointer"
                                title="Về sớm 30 phút (17h40)"
                              >
                                -30p
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApplyActualPreset(member.memberId, 'late60')}
                                className="px-1 py-0.2 text-[9px] bg-blue-50 hover:bg-blue-100 text-blue-800 rounded transition-colors cursor-pointer"
                                title="Làm thêm 1 giờ (19h10)"
                              >
                                +1h
                              </button>
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Actual Hours */}
                      <td className="py-2.5 px-2 text-center bg-emerald-50/30">
                        {member.isLeave ? (
                          <span className="text-red-600 font-semibold text-xs">Nghỉ</span>
                        ) : isThoai ? (
                          <span className="text-indigo-700 font-bold text-xs">Full time</span>
                        ) : member.isAttending ? (
                          <div className="flex flex-col items-center justify-center">
                            <span
                              className={`font-mono text-xs font-bold px-2 py-0.5 rounded border shadow-2xs ${
                                hasHoursError
                                  ? 'text-red-700 bg-red-100 border-red-300'
                                  : 'text-emerald-800 bg-emerald-100/80 border-emerald-300'
                              }`}
                            >
                              {formatElapsedHours(effectiveHours)}
                            </span>
                            {rawActualHours >= 3.5 && !hasHoursError && (
                              <span
                                title={`Thời gian thô: ${rawActualHours}h, tự động trừ 0.5h ăn tối`}
                                className="text-[9px] text-amber-700 font-medium mt-0.5 whitespace-nowrap"
                              >
                                (-0.5h ăn tối)
                              </span>
                            )}
                            {hasHoursError && (
                              <p className="text-[10px] text-red-600 font-bold mt-1 max-w-[130px] leading-tight text-center">
                                Số giờ tăng ca phải lớn hơn 0 và không quá 24 giờ
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Variance (+/-) */}
                      <td className="py-2.5 px-2 text-center bg-emerald-50/30 font-mono">
                        {member.isLeave || isThoai || !member.isAttending ? (
                          <span className="text-slate-400">—</span>
                        ) : hasActualInput ? (
                          variance === 0 ? (
                            <span className="text-slate-600 font-semibold text-xs">0h</span>
                          ) : variance > 0 ? (
                            <span className="text-blue-700 font-bold text-xs bg-blue-100/70 px-1.5 py-0.5 rounded border border-blue-200 whitespace-nowrap">
                              +{variance.toFixed(1)}h
                            </span>
                          ) : (
                            <span className="text-amber-800 font-bold text-xs bg-amber-100/80 px-1.5 py-0.5 rounded border border-amber-200 whitespace-nowrap">
                              {variance.toFixed(1)}h
                            </span>
                          )
                        ) : (
                          <span className="text-slate-400 text-xs">—</span>
                        )}
                      </td>

                      {/* Variance Reason */}
                      <td className="py-2.5 px-3 border-r border-slate-200 bg-emerald-50/30">
                        {member.isLeave || isThoai ? (
                          <span className="text-slate-400">—</span>
                        ) : !canEditActual ? (
                          <span className="text-slate-700 text-xs">
                            {member.actualVarianceReason || '—'}
                          </span>
                        ) : (
                          <input
                            type="text"
                            value={member.actualVarianceReason ?? ''}
                            onChange={(e) => handleUpdateActualVarianceReason(member.memberId, e.target.value)}
                            onBlur={() => triggerSave(reportRef.current, true)}
                            placeholder="VD: Về sớm việc gia đình / hỗ trợ FAT..."
                            className="w-full py-1 px-2 border border-emerald-300 bg-white rounded text-xs focus:ring-1 focus:ring-emerald-600 shadow-2xs"
                          />
                        )}
                      </td>

                      {/* Plan Completion */}
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          value={member.planCompletion}
                          onChange={(e) =>
                            handleUpdateField(member.memberId, 'planCompletion', e.target.value)
                          }
                          onBlur={() => triggerSave(reportRef.current, true)}
                          disabled={(!isAdmin && !isSelf) || (!member.isAttending && !member.isLeave)}
                          placeholder="Kế hoạch hoàn thành..."
                          className="w-full py-1 px-2 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-600 disabled:bg-slate-100 disabled:opacity-50"
                        />
                      </td>

                      {/* Notes */}
                      <td className="py-2.5 px-3 border-r border-slate-200">
                        <input
                          type="text"
                          value={member.notes}
                          onChange={(e) =>
                            handleUpdateField(member.memberId, 'notes', e.target.value)
                          }
                          onBlur={() => triggerSave(reportRef.current, true)}
                          disabled={!isAdmin && !isSelf}
                          placeholder="Ghi chú thêm..."
                          className="w-full py-1 px-2 border border-slate-300 rounded text-xs focus:ring-1 focus:ring-blue-600 disabled:bg-slate-100 disabled:opacity-50"
                        />
                      </td>

                      {/* Action (Save actual for member or admin) */}
                      <td className="py-2.5 px-2 text-center">
                        {canEditActual ? (
                          <button
                            type="button"
                            onClick={() => handleSaveMemberActualOvertime(member.memberId)}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-colors inline-flex items-center gap-1 cursor-pointer"
                            title="Lưu giờ thực tế và ghi vào Audit Log"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Lưu</span>
                          </button>
                        ) : (
                          <span className="text-slate-300 text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Calculation Rule Note */}
        <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Quy tắc tính giờ:</strong> Chênh lệch thô <strong>&ge; 3.5 giờ</strong> tự động trừ <strong>0.5 giờ</strong> ăn tối (Ví dụ: 16h10 &rarr; 19h40: 3h; 16h10 &rarr; 20h10: 3.5h). Dưới 3.5 giờ giữ nguyên số giờ thực tế.
            </span>
          </div>
          <span className="text-[11px] text-amber-700 font-medium whitespace-nowrap">
            * Bùi Văn Thoại: Full time
          </span>
        </div>
      </div>

      {/* Visual Template Render (Matches attachment strictly for viewing and high-res export) */}
      {showDirectTemplate && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Biểu mẫu Báo cáo Tăng ca chuẩn (Xem trước &amp; Kết xuất trực tiếp)</span>
            </h3>

            {/* Template Display Mode Switch */}
            <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
              <span className="text-slate-500 font-medium pl-1">Hiển thị theo:</span>
              <button
                type="button"
                onClick={() => setTemplateDisplayMode('actual')}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  templateDisplayMode === 'actual'
                    ? 'bg-white text-emerald-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Giờ thực tế (Ưu tiên)
              </button>
              <button
                type="button"
                onClick={() => setTemplateDisplayMode('registered')}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  templateDisplayMode === 'registered'
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Giờ đăng ký ban đầu
              </button>
            </div>
          </div>

          <div className="overflow-x-auto bg-slate-100 p-4 sm:p-6 rounded-2xl border border-slate-300">
            {/* The exact printable / exportable card node */}
            <div
              ref={exportCardRef}
              id="daily-overtime-export-card"
              className="bg-white mx-auto shadow-md border border-black min-w-[920px] max-w-[1080px] p-0 font-serif text-black"
              style={{
                fontFamily: '"Times New Roman", Times, serif',
                letterSpacing: 'normal',
                lineHeight: '1.35',
                fontVariantLigatures: 'none',
              }}
            >
              <table
                className="w-full border-collapse text-xs text-black"
                style={{
                  borderSpacing: 0,
                  fontFamily: '"Times New Roman", Times, serif',
                  letterSpacing: 'normal',
                  lineHeight: '1.35',
                  fontVariantLigatures: 'none',
                }}
              >
                <tbody>
                  {/* TOP ROW 1 */}
                  <tr>
                    {/* Nhóm */}
                    <td
                      className="border border-black font-bold text-center px-3 py-2.5 w-[140px]"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      Nhóm
                    </td>
                    {/* TỰ ĐỘNG HOÁ */}
                    <td
                      className="border border-black font-extrabold text-center px-3 py-2.5 text-sm"
                      style={{ backgroundColor: '#B4C6E7', color: '#C00000' }}
                    >
                      TỰ ĐỘNG HOÁ
                    </td>
                    {/* WEEKDAY (Merged row 1-2) */}
                    <td
                      rowSpan={2}
                      className="border border-black font-bold text-center px-2 py-2.5 w-[100px]"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      WEEKDAY
                    </td>
                    {/* WEEKNUM (Merged row 1-2) */}
                    <td
                      rowSpan={2}
                      className="border border-black font-bold text-center px-2 py-2.5 w-[100px]"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      WEEKNUM
                    </td>
                    {/* Lương (Merged row 1-2) */}
                    <td
                      rowSpan={2}
                      className="border border-black font-bold text-center px-2 py-2.5 w-[90px]"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      Lương
                    </td>
                    {/* Blank spacing col (Merged row 1-2) */}
                    <td
                      rowSpan={2}
                      className="border border-black text-center px-1 py-2.5 w-[40px]"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      &nbsp;
                    </td>
                    {/* Tết (Merged row 1-2, cols 7-8) */}
                    <td
                      rowSpan={2}
                      colSpan={2}
                      className="border border-black font-bold text-center px-3 py-2.5"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      {meta.tetTitle}
                    </td>
                  </tr>

                  {/* TOP ROW 2 */}
                  <tr>
                    {/* Dương lịch */}
                    <td
                      className="border border-black font-bold text-center px-3 py-2.5"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      Dương lịch
                    </td>
                    {/* Solar Date e.g. 03/12/2026 */}
                    <td
                      className="border border-black font-extrabold text-center px-3 py-2.5 text-sm"
                      style={{ backgroundColor: '#B4C6E7', color: '#C00000' }}
                    >
                      {meta.solarDateVi}
                    </td>
                  </tr>

                  {/* TOP ROW 3 */}
                  <tr>
                    {/* Âm Lịch */}
                    <td
                      className="border border-black font-bold text-center px-3 py-2.5"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      Âm Lịch
                    </td>
                    {/* Lunar Date e.g. 25/10/2026 */}
                    <td
                      className="border border-black text-center px-3 py-2.5 font-medium"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      {meta.lunarDateVi}
                    </td>
                    {/* Thứ Năm */}
                    <td
                      className="border border-black font-bold text-center px-2 py-2.5"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      {meta.weekdayVi}
                    </td>
                    {/* W49 */}
                    <td
                      className="border border-black font-bold text-center px-2 py-2.5"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      {meta.weeknum}
                    </td>
                    {/* 12d */}
                    <td
                      className="border border-black font-bold text-center px-2 py-2.5"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      {meta.paydayCountdown}
                    </td>
                    {/* Blank */}
                    <td
                      className="border border-black text-center px-1 py-2.5"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      &nbsp;
                    </td>
                    {/* 65d */}
                    <td
                      colSpan={2}
                      className="border border-black font-bold text-center px-3 py-2.5"
                      style={{ backgroundColor: '#B4C6E7' }}
                    >
                      {meta.tetCountdown}
                    </td>
                  </tr>

                  {/* TABLE HEADER ROW 4 */}
                  <tr className="font-bold text-center">
                    <td className="border border-black px-2 py-3 w-[45px]">STT</td>
                    <td className="border border-black px-3 py-3 w-[220px]">
                      Danh sách phát sinh giờ công
                    </td>
                    <td className="border border-black px-3 py-3 w-[260px]">
                      Lý do phát sinh giờ công
                    </td>
                    <td className="border border-black px-2 py-3 w-[100px]">Phát sinh từ</td>
                    <td className="border border-black px-2 py-3 w-[110px]">
                      Kết thúc phát sinh
                    </td>
                    <td className="border border-black px-2 py-3 w-[110px]">
                      Tổng giờ phát sinh
                    </td>
                    <td className="border border-black px-3 py-3 w-[150px]">
                      Kế hoạch hoàn thành
                    </td>
                    <td className="border border-black px-3 py-3 w-[140px]">Ghi chú</td>
                  </tr>

                  {/* DATA ROWS */}
                  {(() => {
                    const activeRows = report.members.filter(
                      (m) => m.isAttending || m.isLeave
                    );
                    const rowsToRender =
                      activeRows.length > 0
                        ? activeRows
                        : report.members.slice(0, 1);

                    return rowsToRender.map((m, idx) => {
                      const displayEndTime =
                        templateDisplayMode === 'actual' && m.actualEndTime
                          ? m.actualEndTime
                          : m.endTime || '18h10';

                      const displayHours =
                        templateDisplayMode === 'actual'
                          ? getEffectiveMemberHours(m)
                          : m.hours;

                      const displayNotes = [
                        m.notes,
                        templateDisplayMode === 'actual' && m.actualVarianceReason
                          ? `TT: ${m.actualVarianceReason}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' | ');

                      return (
                        <tr key={m.memberId} className="text-center align-middle">
                          {/* STT */}
                          <td className="border border-black px-2 py-3 font-semibold">
                            {idx + 1}
                          </td>

                          {/* Name */}
                          <td className="border border-black px-3 py-3 font-semibold text-center">
                            {m.memberName}
                          </td>

                          {/* Reason (Merged across all active rows) */}
                          {idx === 0 && (
                            <td
                              rowSpan={rowsToRender.length}
                              className="border border-black px-4 py-3 text-left whitespace-pre-line leading-relaxed font-normal align-middle"
                            >
                              {report.reason || DEFAULT_OVERTIME_REASON}
                            </td>
                          )}

                          {/* Start time */}
                          <td className="border border-black px-2 py-3 font-normal">
                            {m.isLeave ? '—' : m.startTime || '16h10'}
                          </td>

                          {/* End time & Total hours */}
                          {m.isLeave ? (
                            <>
                              <td
                                className="border border-black px-2 py-3 font-bold"
                                style={{ color: '#DC2626' }}
                              >
                                Nghỉ
                              </td>
                              <td
                                className="border border-black px-2 py-3 font-normal"
                                style={{ color: '#6B7280' }}
                              >
                                —
                              </td>
                            </>
                          ) : m.isFullTime ? (
                            <td
                              colSpan={2}
                              className="border border-black px-2 py-3 font-normal text-center"
                            >
                              Full time
                            </td>
                          ) : (
                            <>
                              <td className="border border-black px-2 py-3 font-normal">
                                {displayEndTime}
                              </td>
                              <td className="border border-black px-2 py-3 font-bold">
                                {displayHours > 0 ? `${displayHours}h` : '—'}
                              </td>
                            </>
                          )}

                          {/* Plan */}
                          <td className="border border-black px-3 py-3 text-left font-normal">
                            {m.planCompletion || ''}
                          </td>

                          {/* Notes */}
                          <td className="border border-black px-3 py-3 text-left font-normal">
                            {displayNotes || (m.isLeave ? 'Nghỉ' : '')}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ClipboardFallbackModal
        isOpen={Boolean(clipboardFallbackImageUrl)}
        imageUrl={clipboardFallbackImageUrl || ''}
        filename={`Bao_cao_tang_ca_${meta.solarDate.replace(/-/g, '_')}.png`}
        onClose={() => setClipboardFallbackImageUrl(null)}
      />
    </div>
  );
}
