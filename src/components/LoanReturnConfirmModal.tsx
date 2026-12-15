import { FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Loader2,
  X,
} from 'lucide-react';
import { LoanViewItem } from '../types/loan';
import { formatDisplayDate, formatDisplayDateTime } from '../utils/dateFormat';
import {
  getDefaultBorrowTimeInputValue,
} from '../utils/loans';

interface LoanReturnConfirmModalProps {
  item: LoanViewItem | null;
  onClose: () => void;
  onConfirm: (
    item: LoanViewItem,
    options: { actualReturnDate: string; returnNote: string }
  ) => Promise<void>;
}

const RETURN_NOTE_PRESETS = [
  'Đồ nguyên vẹn, đầy đủ phụ kiện',
  'Đã kiểm tra hoạt động bình thường',
  'Trả đúng số lượng đã mượn',
];

export function LoanReturnConfirmModal({
  item,
  onClose,
  onConfirm,
}: LoanReturnConfirmModalProps) {
  const [actualReturnDate, setActualReturnDate] = useState('');
  const [returnNote, setReturnNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setActualReturnDate(getDefaultBorrowTimeInputValue());
    setReturnNote('');
    setIsSubmitting(false);
    setError(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, isSubmitting, onClose]);

  if (!item) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const formattedTime = actualReturnDate.trim().replace('T', ' ');
    if (!formattedTime) {
      setError('Vui lòng chọn thời gian trả thực tế.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onConfirm(item, {
        actualReturnDate: formattedTime,
        returnNote: returnNote.trim(),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể xác nhận trả đồ. Vui lòng thử lại.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loan-return-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <CheckCircle2
                className="w-5 h-5 text-emerald-600"
                aria-hidden="true"
              />
            </div>
            <div>
              <h2
                id="loan-return-modal-title"
                className="text-base font-bold text-slate-900"
              >
                Xác nhận đã trả đồ / vật tư
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cập nhật trạng thái Đã trả và ghi nhận thời gian thực tế lên Supabase
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Đóng hộp thoại xác nhận trả đồ"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                  item.loanDirection === 'OUT'
                    ? 'bg-sky-50 text-sky-800 border-sky-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {item.loanDirection === 'OUT' ? (
                  <>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    <span>Cho nhóm khác vay</span>
                  </>
                ) : (
                  <>
                    <ArrowDownLeft className="w-3 h-3" aria-hidden="true" />
                    <span>Mình đi vay nhóm khác</span>
                  </>
                )}
              </span>

              {item.status === 'OVERDUE' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-red-50 text-red-700 border border-red-200 rounded-md">
                  <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                  <span>Quá hạn {item.overdueDays} ngày</span>
                </span>
              )}
            </div>

            <div>
              <div className="text-sm font-bold text-slate-900">
                {item.itemName}{' '}
                <span className="font-mono text-xs font-semibold text-blue-700">
                  ({item.quantity} {item.unit})
                </span>
              </div>
              {item.specs && (
                <div className="text-xs font-mono text-slate-600 mt-0.5">
                  {item.specs}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-slate-600">
              <div>
                <span className="text-slate-400">Người vay:</span>{' '}
                <strong className="text-slate-800">
                  {item.borrowerName || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Người cho vay:</span>{' '}
                <strong className="text-slate-800">
                  {item.lenderName || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Thời gian vay:</span>{' '}
                <span className="font-mono">
                  {formatDisplayDateTime(item.borrowTime)}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Hẹn trả:</span>{' '}
                <span className="font-mono">
                  {item.expectedReturnDate
                    ? formatDisplayDate(item.expectedReturnDate)
                    : 'Chưa đặt'}
                </span>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="loan-return-actual-time"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Thời gian trả thực tế <span className="text-red-500">*</span>
            </label>
            <input
              id="loan-return-actual-time"
              type="datetime-local"
              value={actualReturnDate}
              onChange={(e) => setActualReturnDate(e.target.value)}
              className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="loan-return-note"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Ghi chú tình trạng khi trả (tùy chọn)
            </label>
            <textarea
              id="loan-return-note"
              rows={2}
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              placeholder="Ví dụ: Đồ nguyên vẹn, đầy đủ phụ kiện..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {RETURN_NOTE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReturnNote(preset)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-800"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {isSubmitting ? 'Đang xác nhận...' : 'Xác nhận đã trả'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
