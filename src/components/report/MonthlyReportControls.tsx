import {
  Calendar,
  FileDown,
  Loader2,
  Presentation,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { TeamMember } from '../../types/workplan';

interface MonthlyReportControlsProps {
  monthIso: string;
  departmentName: string;
  reporterName: string;
  periodStart: string;
  periodEnd: string;
  preparedDate: string;
  excludeJig: boolean;
  excludedJigCount: number;
  members: TeamMember[];
  isExportingPptx: boolean;
  onChangeMonth: (nextMonthIso: string) => void;
  onChangeDepartment: (val: string) => void;
  onChangeReporter: (val: string) => void;
  onChangePeriodStart: (val: string) => void;
  onChangePeriodEnd: (val: string) => void;
  onChangePreparedDate: (val: string) => void;
  onToggleExcludeJig: (checked: boolean) => void;
  onExportPptx: () => void;
  onOpenPrintPreview: () => void;
  onResetMonthNarratives: () => void;
  onJumpToSlide: (slideIndex: number) => void;
}

const SLIDE_TABS = [
  { num: 1, label: '1. Tổ chức' },
  { num: 2, label: '2. KPI Tháng' },
  { num: 3, label: '3. Phân loại' },
  { num: 4, label: '4. Theo tuần' },
  { num: 5, label: '5. Việc tồn' },
  { num: 6, label: '6. Ma trận 6 GĐ' },
  { num: 7, label: '7. Chi tiết máy' },
  { num: 8, label: '8. Vật tư & KH' },
];

export function MonthlyReportControls({
  monthIso,
  departmentName,
  reporterName,
  periodStart,
  periodEnd,
  preparedDate,
  excludeJig,
  excludedJigCount,
  members,
  isExportingPptx,
  onChangeMonth,
  onChangeDepartment,
  onChangeReporter,
  onChangePeriodStart,
  onChangePeriodEnd,
  onChangePreparedDate,
  onToggleExcludeJig,
  onExportPptx,
  onOpenPrintPreview,
  onResetMonthNarratives,
  onJumpToSlide,
}: MonthlyReportControlsProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4 no-print-chrome">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0D9488] uppercase tracking-wider">
            <Presentation className="w-4 h-4" />
            <span>Báo cáo Công việc Tháng · Song ngữ Việt - Hàn</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">
            Hệ thống Tạo & Xuất Báo cáo Nhóm AUTO 1 (AUTO 1팀 월간 업무 보고)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng hợp tự động 8 slide tiêu chuẩn từ dữ liệu Kế hoạch, Máy/Dự án, Vật tư, Tăng ca & Sự cố thực tế.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onExportPptx}
            disabled={isExportingPptx}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-blue-900 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            {isExportingPptx ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileDown className="w-4 h-4" />
            )}
            Xuất PowerPoint (.pptx)
          </button>
          <button
            type="button"
            onClick={onOpenPrintPreview}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Xem trước & Xuất PDF / In báo cáo
          </button>
        </div>
      </div>

      {/* Period & Report Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Tháng / Năm báo cáo
          </label>
          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="month"
              value={monthIso}
              onChange={(e) => onChangeMonth(e.target.value)}
              className="w-full pl-8 pr-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Bộ phận (부서)
          </label>
          <input
            type="text"
            value={departmentName}
            onChange={(e) => onChangeDepartment(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Người báo cáo (보고자)
          </label>
          <input
            type="text"
            list="auto1-reporters-list"
            value={reporterName}
            onChange={(e) => onChangeReporter(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
          />
          <datalist id="auto1-reporters-list">
            {members.map((m) => (
              <option key={m.id} value={m.name} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Kỳ báo cáo (Từ – Đến)
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              value={periodStart}
              onChange={(e) => onChangePeriodStart(e.target.value)}
              className="w-full px-2 py-2 text-[11px] font-mono border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => onChangePeriodEnd(e.target.value)}
              className="w-full px-2 py-2 text-[11px] font-mono border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Ngày lập (작성일)
          </label>
          <input
            type="date"
            value={preparedDate}
            onChange={(e) => onChangePreparedDate(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
          />
        </div>
      </div>

      {/* Scope & Quick Slide Jump Strip */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={excludeJig}
              onChange={(e) => onToggleExcludeJig(e.target.checked)}
              className="rounded border-slate-300 text-[#1E3A8A] focus:ring-blue-500"
            />
            <span className="font-medium">
              Chỉ tổng hợp Nhóm AUTO 1 (loại trừ gia công JIG)
            </span>
          </label>
          {excludeJig && excludedJigCount > 0 && (
            <span className="text-[11px] text-slate-500 font-mono">
              Đã lọc bỏ {excludedJigCount} mục JIG
            </span>
          )}
          <button
            type="button"
            onClick={onResetMonthNarratives}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700 px-2 py-1 rounded hover:bg-slate-100"
            title="Tạo lại toàn bộ nhận xét và kế hoạch tự động từ dữ liệu hiện tại"
          >
            <RotateCcw className="w-3 h-3" />
            Làm mới nhận xét từ dữ liệu
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
          {SLIDE_TABS.map((t) => (
            <button
              key={t.num}
              type="button"
              onClick={() => onJumpToSlide(t.num)}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:text-[#1E3A8A] hover:bg-blue-50 border border-slate-200 rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
