import { useEffect } from 'react';
import { FileDown, Printer, X } from 'lucide-react';
import { MonthlyReportData } from '../../utils/monthlyReport';
import { MonthlyReportSlides } from './MonthlyReportSlides';

interface MonthlyReportPrintModalProps {
  isOpen: boolean;
  report: MonthlyReportData;
  isExportingPptx: boolean;
  onClose: () => void;
  onExportPptx: () => void;
}

export function MonthlyReportPrintModal({
  isOpen,
  report,
  isExportingPptx,
  onClose,
  onExportPptx,
}: MonthlyReportPrintModalProps) {
  useEffect(() => {
    if (!isOpen) {
      document.body.classList.remove('printing-auto1-report');
      return;
    }
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-auto1-report');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-auto1-report');
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTriggerPrint = () => {
    document.body.classList.add('printing-auto1-report');
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 overflow-y-auto">
      {/* Top Preview Toolbar (hidden when printing) */}
      <div className="sticky top-0 z-20 bg-slate-950 text-white border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print-chrome">
        <div>
          <h3 className="text-sm font-bold">
            Xem trước & Xuất PDF / In 16:9 Ngang — Tháng{' '}
            {report.metadata.monthLabelVi}
          </h3>
          <p className="text-[11px] text-slate-400">
            8 Slide tiêu chuẩn · Khổ ngang 16:9 · Chọn &quot;Save as PDF / Lưu thành PDF&quot; (Khổ ngang Landscape, bật Background graphics).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportPptx}
            disabled={isExportingPptx}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E3A8A] hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            Xuất .pptx
          </button>
          <button
            type="button"
            onClick={handleTriggerPrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            In / Lưu PDF (16:9 Ngang)
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
          >
            <X className="w-4 h-4" />
            Đóng
          </button>
        </div>
      </div>

      {/* Slide Stack Print Container */}
      <div
        id="monthly-report-print-root"
        className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6"
      >
        <MonthlyReportSlides report={report} interactive={false} />
      </div>
    </div>
  );
}
