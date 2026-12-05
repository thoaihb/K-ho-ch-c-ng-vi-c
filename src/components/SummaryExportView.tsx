import { ChangeEvent, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Database,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  Loader2,
  Printer,
  RefreshCw,
  Share2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  DriveAuthProps,
  IncidentEntry,
  MachineProject,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
  WorkspaceBackupPayload,
} from '../types/workplan';
import {
  APP_DRIVE_FOLDER_NAME,
  DriveApiError,
  DriveFile,
  findFileInFolderByName,
  findOrCreateAppDriveFolder,
  updateDriveFileContent,
  uploadFileToDrive,
} from '../services/googleDrive';
import { GoogleSignInButton } from './GoogleSignInButton';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { buildSupabaseInsertSql } from '../services/supabaseSync';
import {
  buildBackupJson,
  buildOvertimeCsv,
  buildWorkplanCsv,
  parseAndValidateBackupJson,
  triggerTextDownload,
} from '../utils/overtime';
import { buildMachinesCsv } from '../utils/machines';
import { buildIncidentsCsv, buildMaterialsCsv } from '../utils/operations';
import { formatDateVi, getTodayIsoDate } from '../utils/workplan';
import {
  DateFilterBasis,
  PeriodRange,
  buildMachinePerformanceList,
  buildMemberPerformanceList,
  buildTimeSeriesData,
  computeKpiMetrics,
  exportDashboardExcel,
  filterTasksInPeriod,
  getCurrentPeriod,
} from '../utils/dashboardPeriod';
import { PeriodSelector } from './dashboard/PeriodSelector';
import { KpiCards } from './dashboard/KpiCards';
import { DashboardCharts } from './dashboard/DashboardCharts';
import { DetailedTasksTable } from './dashboard/DetailedTasksTable';
import { renderOvertimeElementToCanvas } from '../utils/overtimeExport';

interface SummaryExportViewProps {
  tasks: WorkTask[];
  members: TeamMember[];
  machines: MachineProject[];
  overtimeEntries: OvertimeEntry[];
  materials: MaterialItem[];
  incidents: IncidentEntry[];
  driveAuth?: DriveAuthProps;
  onOpenDriveTab?: () => void;
  onPullSupabase?: () => Promise<string>;
  onPushSupabase?: () => Promise<string>;
  onRestoreBackup: (payload: WorkspaceBackupPayload) => void;
}

export function SummaryExportView({
  tasks,
  members,
  machines,
  overtimeEntries,
  materials,
  incidents,
  driveAuth,
  onOpenDriveTab,
  onPullSupabase,
  onPushSupabase,
  onRestoreBackup,
}: SummaryExportViewProps) {
  // -------------------------------------------------------------------------
  // Period & Filter State
  // -------------------------------------------------------------------------
  const [period, setPeriod] = useState<PeriodRange>(() => getCurrentPeriod('week'));
  const [selectedMachineId, setSelectedMachineId] = useState<string>('all');
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<string>('all');
  const [dateBasis, setDateBasis] = useState<DateFilterBasis>('either');

  // UI state
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isCapturingImage, setIsCapturingImage] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [showBackupTools, setShowBackupTools] = useState(false);

  // Backup & sync modal state
  const [pendingRestore, setPendingRestore] = useState<WorkspaceBackupPayload | null>(null);
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [isSyncingDb, setIsSyncingDb] = useState(false);
  const [supabaseSqlPreview, setSupabaseSqlPreview] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [driveOverwritePrompt, setDriveOverwritePrompt] = useState<{
    existingFile: DriveFile;
    fileName: string;
    content: string;
    parentId: string;
    folderName: string;
  } | null>(null);

  const reportContainerRef = useRef<HTMLDivElement>(null);

  // -------------------------------------------------------------------------
  // Calculations & Filtering
  // -------------------------------------------------------------------------
  // Tasks in current selected period
  const tasksInPeriod = useMemo(() => {
    return filterTasksInPeriod(
      tasks,
      period.startIso,
      period.endIso,
      dateBasis,
      selectedMachineId,
      selectedAssigneeId
    );
  }, [tasks, period, dateBasis, selectedMachineId, selectedAssigneeId]);

  // Tasks in previous period (for % delta comparison)
  const prevTasksInPeriod = useMemo(() => {
    return filterTasksInPeriod(
      tasks,
      period.prevRange.startIso,
      period.prevRange.endIso,
      dateBasis,
      selectedMachineId,
      selectedAssigneeId
    );
  }, [tasks, period.prevRange, dateBasis, selectedMachineId, selectedAssigneeId]);

  // KPI Metrics
  const kpi = useMemo(() => {
    return computeKpiMetrics(
      tasksInPeriod,
      prevTasksInPeriod,
      overtimeEntries,
      incidents,
      period,
      selectedMachineId,
      selectedAssigneeId
    );
  }, [
    tasksInPeriod,
    prevTasksInPeriod,
    overtimeEntries,
    incidents,
    period,
    selectedMachineId,
    selectedAssigneeId,
  ]);

  // Time-series points for Chart 1
  const timeSeries = useMemo(() => {
    return buildTimeSeriesData(
      tasks,
      overtimeEntries,
      period,
      dateBasis,
      selectedMachineId,
      selectedAssigneeId
    );
  }, [tasks, overtimeEntries, period, dateBasis, selectedMachineId, selectedAssigneeId]);

  // Member Performance for Chart 3
  const memberPerf = useMemo(() => {
    return buildMemberPerformanceList(members, tasksInPeriod, overtimeEntries, period);
  }, [members, tasksInPeriod, overtimeEntries, period]);

  // Machine Performance for Chart 3
  const machinePerf = useMemo(() => {
    return buildMachinePerformanceList(machines, tasksInPeriod, incidents, period);
  }, [machines, tasksInPeriod, incidents, period]);

  // Reset secondary filters
  const handleResetFilters = () => {
    setSelectedMachineId('all');
    setSelectedAssigneeId('all');
    setDateBasis('either');
  };

  // -------------------------------------------------------------------------
  // Export Actions
  // -------------------------------------------------------------------------
  // 1. Xuất Excel (.xlsx)
  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    setFeedback(null);
    try {
      await exportDashboardExcel(
        period,
        kpi,
        tasksInPeriod,
        members,
        machines,
        memberPerf,
        machinePerf
      );
      setFeedback({
        type: 'success',
        message: `Đã xuất báo cáo Excel (.xlsx) chu kỳ ${period.label} thành công (${tasksInPeriod.length} hạng mục).`,
      });
    } catch (err) {
      console.error('Excel export error:', err);
      setFeedback({
        type: 'error',
        message: 'Không thể tạo tệp Excel. Vui lòng thử lại hoặc tải tệp CSV thay thế.',
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  // 2. Xuất CSV (.csv)
  const handleExportCsv = () => {
    const csv = buildWorkplanCsv(tasksInPeriod, members);
    triggerTextDownload(
      `bao-cao-cong-viec-${period.label.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${getTodayIsoDate()}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    setFeedback({
      type: 'success',
      message: `Đã xuất file CSV cho chu kỳ ${period.label} (${tasksInPeriod.length} hạng mục).`,
    });
  };

  // 3. Xuất báo cáo PDF / In ấn (A4 Landscape)
  const handlePrintPdf = () => {
    window.print();
  };

  // 4. Copy ảnh báo cáo (Zalo)
  const handleCopyZaloImage = async () => {
    if (!reportContainerRef.current) return;
    setIsCapturingImage(true);
    setFeedback(null);

    try {
      const canvas = await renderOvertimeElementToCanvas(reportContainerRef.current);
      const dataUrl = canvas.toDataURL('image/png');

      const blob: Blob | null = await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/png');
      });

      if (!blob) {
        throw new Error('Không tạo được Blob ảnh từ canvas');
      }

      // Try clipboard write
      let copiedToClipboard = false;
      if (typeof ClipboardItem !== 'undefined' && navigator?.clipboard?.write) {
        try {
          const item = new ClipboardItem({ 'image/png': blob });
          await navigator.clipboard.write([item]);
          copiedToClipboard = true;
        } catch (clipErr) {
          console.warn('Clipboard write blocked by iframe or browser permissions:', clipErr);
        }
      }

      if (copiedToClipboard) {
        setFeedback({
          type: 'success',
          message:
            '✓ Đã sao chép ảnh báo cáo vào bộ nhớ tạm! Bạn có thể dán (Ctrl + V) trực tiếp vào khung chat Zalo.',
        });
      } else {
        // Fallback: download PNG automatically
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `Bao-cao-KPI-${period.label.replace(/[^a-zA-Z0-9]/g, '-')}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setFeedback({
          type: 'success',
          message:
            'Đã tải ảnh báo cáo PNG về máy (do trình duyệt/iframe chặn copy trực tiếp). Bạn có thể gửi ảnh này vào Zalo!',
        });
      }
    } catch (err) {
      console.error('Image capture error:', err);
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Không thể chụp ảnh báo cáo.',
      });
    } finally {
      setIsCapturingImage(false);
    }
  };

  // -------------------------------------------------------------------------
  // Legacy / Advanced Backup & Sync Handlers
  // -------------------------------------------------------------------------
  const handleDownloadBackupJson = () => {
    const json = buildBackupJson(
      members,
      tasks,
      overtimeEntries,
      getTodayIsoDate(),
      materials,
      incidents,
      machines
    );
    triggerTextDownload(
      `sao-luu-tu-dong-hoa-${getTodayIsoDate()}.json`,
      json,
      'application/json;charset=utf-8;'
    );
    setFeedback({
      type: 'success',
      message: 'Đã tải xuống tệp sao lưu JSON toàn bộ dữ liệu.',
    });
  };

  const handleSelectRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const text = await file.text();
    const res = parseAndValidateBackupJson(text);
    if (!res.ok || !res.data) {
      setFeedback({
        type: 'error',
        message: res.error ?? 'Tệp sao lưu JSON không hợp lệ.',
      });
      return;
    }
    setFeedback(null);
    setPendingRestore(res.data);
  };

  const handleConfirmRestore = () => {
    if (!pendingRestore) return;
    onRestoreBackup(pendingRestore);
    setFeedback({
      type: 'success',
      message: `Đã khôi phục thành công ${pendingRestore.tasks.length} công việc và dữ liệu liên quan.`,
    });
    setPendingRestore(null);
  };

  const handleQuickBackupToDrive = async () => {
    if (!driveAuth?.accessToken) return;
    setIsSyncingDrive(true);
    setFeedback(null);
    try {
      const folder = await findOrCreateAppDriveFolder(driveAuth.accessToken);
      const today = getTodayIsoDate();
      const fileName = `sao-luu-tu-dong-hoa-${today}.json`;
      const content = buildBackupJson(
        members,
        tasks,
        overtimeEntries,
        today,
        materials,
        incidents,
        machines
      );

      const existing = await findFileInFolderByName(
        driveAuth.accessToken,
        fileName,
        folder.id
      );

      if (existing) {
        setDriveOverwritePrompt({
          existingFile: existing,
          fileName,
          content,
          parentId: folder.id,
          folderName: folder.name,
        });
        setIsSyncingDrive(false);
        return;
      }

      await uploadFileToDrive(driveAuth.accessToken, {
        fileName,
        mimeType: 'application/json',
        content,
        parentId: folder.id,
      });
      setFeedback({
        type: 'success',
        message: `Đã lưu bản sao lưu "${fileName}" lên Google Drive (thư mục "${folder.name}").`,
      });
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        driveAuth.onTokenExpired();
        setFeedback({
          type: 'error',
          message: 'Phiên Google Drive đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Không thể lưu bản sao lưu lên Google Drive.',
        });
      }
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const handleConfirmDriveOverwrite = async (mode: 'overwrite' | 'new') => {
    if (!driveOverwritePrompt || !driveAuth?.accessToken) return;
    setIsSyncingDrive(true);
    try {
      if (mode === 'overwrite') {
        await updateDriveFileContent(
          driveAuth.accessToken,
          driveOverwritePrompt.existingFile.id,
          {
            fileName: driveOverwritePrompt.fileName,
            mimeType: 'application/json',
            content: driveOverwritePrompt.content,
          }
        );
        setFeedback({
          type: 'success',
          message: `Đã cập nhật (ghi đè) tệp "${driveOverwritePrompt.fileName}" trong "${driveOverwritePrompt.folderName}" trên Google Drive.`,
        });
      } else {
        const tsName = driveOverwritePrompt.fileName.replace(
          '.json',
          `-${new Date().toTimeString().slice(0, 5).replace(':', '')}.json`
        );
        await uploadFileToDrive(driveAuth.accessToken, {
          fileName: tsName,
          mimeType: 'application/json',
          content: driveOverwritePrompt.content,
          parentId: driveOverwritePrompt.parentId,
        });
        setFeedback({
          type: 'success',
          message: `Đã lưu bản sao lưu mới "${tsName}" vào "${driveOverwritePrompt.folderName}" trên Google Drive.`,
        });
      }
      setDriveOverwritePrompt(null);
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 401) {
        driveAuth.onTokenExpired();
        setFeedback({
          type: 'error',
          message: 'Phiên Google Drive đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'Không thể cập nhật tệp trên Google Drive.',
        });
      }
    } finally {
      setIsSyncingDrive(false);
    }
  };

  const generateCurrentSql = () =>
    buildSupabaseInsertSql({
      members,
      machines,
      tasks,
      overtimeEntries,
      materials,
      incidents,
    });

  const handleOpenSqlPreview = () => {
    const sql = generateCurrentSql();
    setSupabaseSqlPreview(sql);
    setSqlCopied(false);
  };

  const handleDownloadSupabaseSql = () => {
    const sql = generateCurrentSql();
    triggerTextDownload(
      `supabase-data-${getTodayIsoDate()}.sql`,
      sql,
      'application/sql;charset=utf-8;'
    );
  };

  const handleCopySqlPreview = async () => {
    if (!supabaseSqlPreview) return;
    try {
      await navigator.clipboard.writeText(supabaseSqlPreview);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2000);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Không thể tự động sao chép. Vui lòng chọn và nhấn Ctrl+C thủ công.',
      });
    }
  };

  return (
    <div className="space-y-5 print:space-y-4">
      {/* Print CSS Rules */}
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 10mm;
          }
          body {
            background-color: #ffffff !important;
            color: #000000 !important;
            font-family: "Times New Roman", Times, serif !important;
          }
          header, nav, aside, .no-print {
            display: none !important;
          }
          .print-full-width {
            width: 100% !important;
            max-width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
          }
        }
      `}</style>

      {/* Top Banner: Title & Primary Action Buttons */}
      <section
        aria-label="Thanh điều khiển xuất dữ liệu"
        className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 no-print"
      >
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Bảng điều khiển tổng hợp &amp; Báo cáo hoạt động
            </h2>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              <Sparkles className="w-3 h-3 text-blue-600" />
              <span>Chu kỳ {period.type === 'week' ? 'Tuần' : period.type === 'month' ? 'Tháng' : period.type === 'year' ? 'Năm' : 'Tùy chọn'}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Phân tích chuyên sâu chỉ số KPI, tiến độ thực hiện và xuất báo cáo biểu mẫu phục vụ họp giao ban &amp; gửi Zalo
          </p>
        </div>

        {/* 4 Professional Export Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Copy ảnh báo cáo Zalo */}
          <button
            type="button"
            disabled={isCapturingImage}
            onClick={() => void handleCopyZaloImage()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer shadow-xs disabled:opacity-50 whitespace-nowrap"
            title="Chụp ảnh biểu đồ và KPI để dán (Ctrl+V) gửi vào Zalo"
          >
            {isCapturingImage ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Camera className="w-4 h-4 text-blue-100" />
            )}
            <span>{isCapturingImage ? 'Đang tạo ảnh...' : 'Copy ảnh Zalo'}</span>
          </button>

          {/* Xuất báo cáo PDF / In ấn */}
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer shadow-xs whitespace-nowrap"
            title="In báo cáo hoặc lưu thành file PDF (A4 ngang)"
          >
            <Printer className="w-4 h-4 text-slate-600" />
            <span>Xuất PDF / In ấn</span>
          </button>

          {/* Xuất Excel (.xlsx) */}
          <button
            type="button"
            disabled={isExportingExcel}
            onClick={() => void handleExportExcel()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer shadow-xs disabled:opacity-50 whitespace-nowrap"
            title="Xuất file Excel (.xlsx) gồm Sheet Tổng quan KPI và Sheet Chi tiết công việc"
          >
            {isExportingExcel ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-emerald-100" />
            )}
            <span>{isExportingExcel ? 'Đang tạo Excel...' : 'Xuất Excel (.xlsx)'}</span>
          </button>

          {/* Xuất CSV */}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            title="Xuất dữ liệu công việc dạng file CSV UTF-8"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>CSV</span>
          </button>
        </div>
      </section>

      {/* Feedback Toast */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`border rounded-lg px-4 py-3 text-sm flex items-center justify-between gap-3 shadow-xs animate-in fade-in no-print ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-300 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Flexible Period Selector Component */}
      <div className="no-print">
        <PeriodSelector
          period={period}
          onPeriodChange={setPeriod}
          selectedMachineId={selectedMachineId}
          onMachineChange={setSelectedMachineId}
          selectedAssigneeId={selectedAssigneeId}
          onAssigneeChange={setSelectedAssigneeId}
          dateBasis={dateBasis}
          onDateBasisChange={setDateBasis}
          machines={machines}
          members={members}
          onResetFilters={handleResetFilters}
        />
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* CAPTURABLE & PRINTABLE REPORT AREA (#dashboard-report-content)      */}
      {/* ------------------------------------------------------------------ */}
      <div
        id="dashboard-report-content"
        ref={reportContainerRef}
        className="space-y-4 bg-white p-3 sm:p-5 rounded-2xl border border-slate-200 shadow-xs print:border-none print:shadow-none print:p-0 print-full-width"
      >
        {/* Printable / Snapshot Header Banner */}
        <div className="pb-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-['Times_New_Roman',_Times,_serif]">
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-950 uppercase tracking-wide">
              BÁO CÁO TIẾN ĐỘ &amp; CHỈ SỐ KPI HOẠT ĐỘNG
            </h1>
            <p className="text-xs text-slate-600 font-serif">
              Chu kỳ: <strong className="text-slate-900 font-bold">{period.label}</strong> ({period.subLabel}) · Cập nhật:{' '}
              {formatDateVi(getTodayIsoDate())}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {selectedMachineId !== 'all' && (
              <span className="px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 rounded font-medium">
                Máy: {machines.find((m) => m.id === selectedMachineId)?.name || selectedMachineId}
              </span>
            )}
            {selectedAssigneeId !== 'all' && (
              <span className="px-2 py-0.5 bg-teal-50 text-teal-800 border border-teal-200 rounded font-medium">
                Phụ trách: {members.find((m) => m.id === selectedAssigneeId)?.name || selectedAssigneeId}
              </span>
            )}
            <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded font-mono font-medium">
              {tasksInPeriod.length} công việc
            </span>
          </div>
        </div>

        {/* 2. Full 5 KPI Cards System */}
        <KpiCards kpi={kpi} period={period} />

        {/* 3. Visual SVG Charts (Timeline, Donut, Horizontal Breakdown) */}
        <DashboardCharts
          period={period}
          kpi={kpi}
          timeSeries={timeSeries}
          memberPerf={memberPerf}
          machinePerf={machinePerf}
        />

        {/* 4. Detailed Tasks Table (Styled in Times New Roman) */}
        <DetailedTasksTable
          tasks={tasksInPeriod}
          members={members}
          machines={machines}
        />
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Collapsible Section: Sao lưu dữ liệu & Công cụ hệ thống           */}
      {/* ------------------------------------------------------------------ */}
      <section
        aria-label="Sao lưu dữ liệu và đồng bộ hệ thống"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs no-print"
      >
        <button
          type="button"
          onClick={() => setShowBackupTools((prev) => !prev)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-slate-100 rounded-lg text-slate-700">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Công cụ sao lưu toàn diện &amp; Đồng bộ Supabase / Google Drive
              </h3>
              <p className="text-xs text-slate-500">
                Xuất tệp JSON sao lưu toàn bộ, lưu trữ đám mây Google Drive và đồng bộ SQL 7 bảng Supabase
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <span>{showBackupTools ? 'Thu gọn' : 'Mở rộng'}</span>
            {showBackupTools ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {showBackupTools && (
          <div className="p-5 border-t border-slate-200 space-y-4 bg-slate-50/50">
            {/* Quick CSV & JSON backup buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => {
                  const csv = buildMachinesCsv(machines, tasks, materials, incidents);
                  triggerTextDownload(`danh-muc-may-${getTodayIsoDate()}.csv`, csv, 'text/csv;charset=utf-8;');
                  setFeedback({ type: 'success', message: 'Đã xuất file CSV Danh mục Máy / Dự án.' });
                }}
                className="flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                <span>Xuất CSV Danh mục Máy</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const csv = buildOvertimeCsv(overtimeEntries, members);
                  triggerTextDownload(`bao-cao-tang-ca-toan-bo-${getTodayIsoDate()}.csv`, csv, 'text/csv;charset=utf-8;');
                  setFeedback({ type: 'success', message: 'Đã xuất file CSV Báo giờ tăng ca toàn bộ.' });
                }}
                className="flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-purple-600" />
                <span>Xuất CSV Báo giờ tăng ca</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadBackupJson}
                className="flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <FileJson className="w-4 h-4 text-amber-600" />
                <span>Sao lưu toàn bộ (JSON)</span>
              </button>

              <label className="flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer">
                <Upload className="w-4 h-4 text-emerald-600" />
                <span>Khôi phục từ file JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleSelectRestoreFile}
                  className="sr-only"
                />
              </label>
            </div>

            {/* Google Drive Quick Backup */}
            {driveAuth && (
              <div className="pt-3 border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 mt-0.5">
                    <Cloud className="w-4 h-4 text-blue-600" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Google Drive Backup</h4>
                    <p className="text-[11px] text-slate-500">
                      {driveAuth.accessToken
                        ? `Đang kết nối: ${driveAuth.userEmail || 'Tài khoản Google'}. Lưu bản sao lưu vào thư mục "${APP_DRIVE_FOLDER_NAME}".`
                        : 'Đăng nhập Google Drive để lưu bản sao lưu JSON tự động.'}
                    </p>
                  </div>
                </div>

                {!driveAuth.accessToken ? (
                  <GoogleSignInButton
                    onClick={() => void driveAuth.onSignIn()}
                    isLoading={driveAuth.isSigningIn}
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSyncingDrive}
                      onClick={() => void handleQuickBackupToDrive()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isSyncingDrive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cloud className="w-3.5 h-3.5" />}
                      <span>Lưu JSON lên Drive</span>
                    </button>
                    {onOpenDriveTab && (
                      <button
                        type="button"
                        onClick={onOpenDriveTab}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <span>Mở Drive</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Supabase SQL & Push/Pull */}
            <div className="pt-3 border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
                  <Database className="w-4 h-4 text-emerald-700" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">Supabase Sync &amp; SQL</h4>
                  <p className="text-[11px] text-slate-500">
                    {isSupabaseConfigured()
                      ? 'Dữ liệu được cập nhật tức thì với Supabase. Bạn có thể xuất file SQL hoặc đẩy toàn bộ dữ liệu.'
                      : 'Xuất câu lệnh SQL INSERT để chạy trong Supabase SQL Editor cho 7 bảng.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenSqlPreview}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Xem SQL</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSupabaseSql}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-slate-500" />
                  <span>Tải .SQL</span>
                </button>

                {isSupabaseConfigured() && onPullSupabase && onPushSupabase && (
                  <>
                    <button
                      type="button"
                      disabled={isSyncingDb}
                      onClick={async () => {
                        setIsSyncingDb(true);
                        setFeedback(null);
                        try {
                          const msg = await onPullSupabase();
                          setFeedback({ type: 'success', message: msg });
                        } catch (err) {
                          setFeedback({
                            type: 'error',
                            message: err instanceof Error ? err.message : 'Không thể tải dữ liệu từ Supabase.',
                          });
                        } finally {
                          setIsSyncingDb(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingDb ? 'animate-spin' : ''}`} />
                      <span>Tải từ Supabase</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSyncingDb}
                      onClick={async () => {
                        setIsSyncingDb(true);
                        setFeedback(null);
                        try {
                          const msg = await onPushSupabase();
                          setFeedback({ type: 'success', message: msg });
                        } catch (err) {
                          setFeedback({
                            type: 'error',
                            message: err instanceof Error ? err.message : 'Không thể đẩy dữ liệu lên Supabase.',
                          });
                        } finally {
                          setIsSyncingDb(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {isSyncingDb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>Đẩy lên Supabase</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------------ */}
      {/* MODALS                                                             */}
      {/* ------------------------------------------------------------------ */}
      {/* Restore JSON Confirmation Modal */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 id="restore-modal-title" className="text-base font-bold text-slate-900">
                Xác nhận khôi phục dữ liệu
              </h2>
            </div>
            <div className="p-6 space-y-2 text-sm text-slate-700">
              <p>
                Dữ liệu hiện tại sẽ được thay thế bằng bản sao lưu từ ngày{' '}
                <strong className="font-mono">{pendingRestore.exportedAt}</strong>:
              </p>
              <ul className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-xs font-mono text-slate-800">
                <li>• Thành viên nhóm: {pendingRestore.members.length}</li>
                {pendingRestore.machines && <li>• Danh mục Máy / Dự án: {pendingRestore.machines.length}</li>}
                <li>• Hạng mục công việc: {pendingRestore.tasks.length}</li>
                <li>• Bản ghi tăng ca: {pendingRestore.overtimeEntries.length}</li>
                {pendingRestore.materials && <li>• Vật tư &amp; linh kiện: {pendingRestore.materials.length}</li>}
                {pendingRestore.incidents && <li>• Nhật ký sự cố: {pendingRestore.incidents.length}</li>}
              </ul>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                Xác nhận khôi phục
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drive Overwrite Prompt Modal */}
      {driveOverwritePrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="summary-drive-overwrite-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 id="summary-drive-overwrite-title" className="text-base font-bold text-slate-900">
                Bản sao lưu hôm nay đã tồn tại trên Drive
              </h2>
            </div>
            <div className="p-6 text-sm text-slate-700 space-y-2">
              <p>
                Thư mục <strong className="text-slate-900">{driveOverwritePrompt.folderName}</strong> đã có tệp{' '}
                <strong className="font-mono text-slate-900">{driveOverwritePrompt.fileName}</strong>. Bạn muốn ghi đè
                bản cũ hay lưu thành tệp mới?
              </p>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDriveOverwritePrompt(null)}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isSyncingDrive}
                onClick={() => void handleConfirmDriveOverwrite('new')}
                className="px-3.5 py-2 text-sm font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                Lưu tệp mới
              </button>
              <button
                type="button"
                disabled={isSyncingDrive}
                onClick={() => void handleConfirmDriveOverwrite('overwrite')}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                Ghi đè
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Supabase SQL Preview Modal */}
      {supabaseSqlPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="supabase-sql-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 id="supabase-sql-modal-title" className="text-base font-bold text-slate-900">
                  Câu lệnh SQL INSERT cho 7 bảng Supabase
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Được tạo trực tiếp từ dữ liệu hiện có trong ứng dụng
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSupabaseSqlPreview(null)}
                aria-label="Đóng hộp thoại SQL"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 flex-1 overflow-hidden flex flex-col">
              <textarea
                readOnly
                value={supabaseSqlPreview}
                aria-label="Nội dung script SQL Supabase"
                className="w-full flex-1 min-h-[360px] p-3 text-xs font-mono bg-slate-950 text-slate-100 rounded-lg border border-slate-800 focus:outline-none resize-none"
              />
            </div>

            <div className="px-6 py-3.5 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSupabaseSqlPreview(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={handleDownloadSupabaseSql}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Tải tệp .SQL</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopySqlPreview()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                {sqlCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{sqlCopied ? 'Đã sao chép' : 'Sao chép SQL'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
