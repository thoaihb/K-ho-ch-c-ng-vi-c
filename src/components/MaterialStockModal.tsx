import { FormEvent, useEffect, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Loader2, X } from 'lucide-react';
import { MaterialItem } from '../types/workplan';
import { normalizeMaterialUnit } from '../utils/materialExcel';
import { computeSteppedQuantity } from '../utils/pwa';

export type MaterialQuantityDirection = 'in' | 'out';

export interface MaterialQuantityAdjustmentPayload {
  item: MaterialItem;
  direction: MaterialQuantityDirection;
  deltaQuantity: number;
  reasonNote: string;
}

interface MaterialStockModalProps {
  isOpen: boolean;
  item: MaterialItem | null;
  direction: MaterialQuantityDirection;
  onClose: () => void;
  onConfirm: (payload: MaterialQuantityAdjustmentPayload) => Promise<void>;
}

export function MaterialStockModal({
  isOpen,
  item,
  direction,
  onClose,
  onConfirm,
}: MaterialStockModalProps) {
  const [deltaQty, setDeltaQty] = useState('1');
  const [reasonNote, setReasonNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !item) return;
    setDeltaQty('1');
    setReasonNote('');
    setError(null);
    setIsSaving(false);
  }, [isOpen, item, direction]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen || !item) return null;

  const unitLabel = normalizeMaterialUnit(item.unit);
  const numericDelta = Number(deltaQty);
  const validDelta = Number.isFinite(numericDelta) && numericDelta > 0;
  const nextQuantity = validDelta
    ? direction === 'in'
      ? Math.round((item.quantity + numericDelta) * 100) / 100
      : Math.round((item.quantity - numericDelta) * 100) / 100
    : item.quantity;
  const isInsufficient =
    direction === 'out' && validDelta && numericDelta > item.quantity;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validDelta) {
      setError('Vui lòng nhập số lượng lớn hơn 0.');
      return;
    }
    if (direction === 'out' && numericDelta > item.quantity) {
      setError(
        `Số lượng xuất (${numericDelta} ${unitLabel}) không thể vượt quá số lượng hiện tại (${item.quantity} ${unitLabel}).`
      );
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onConfirm({
        item,
        direction,
        deltaQuantity: Math.round(numericDelta * 100) / 100,
        reasonNote: reasonNote.trim(),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật số lượng vật tư lên Supabase.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="material-qty-adjust-title"
    >
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {direction === 'in' ? (
              <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                <ArrowDownCircle
                  className="w-5 h-5 text-emerald-700"
                  aria-hidden="true"
                />
              </div>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <ArrowUpCircle
                  className="w-5 h-5 text-amber-700"
                  aria-hidden="true"
                />
              </div>
            )}
            <div className="min-w-0">
              <h2
                id="material-qty-adjust-title"
                className="text-base font-bold text-slate-900 truncate"
              >
                {direction === 'in'
                  ? 'Nhập thêm số lượng vật tư'
                  : 'Xuất giảm số lượng vật tư'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Đồng bộ trực tiếp lên Supabase &amp; ghi lịch sử
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng hộp thoại nhập xuất vật tư"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
            <div className="text-sm font-bold text-slate-900 leading-snug">
              {item.name}
            </div>
            {item.nameCn && (
              <div className="text-xs text-slate-500">{item.nameCn}</div>
            )}
            {item.specCode && (
              <div className="text-xs font-mono text-slate-600">
                {item.specCode}
              </div>
            )}
            <div className="pt-2 mt-2 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                Hiện có:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {item.quantity} {unitLabel}
                </strong>
              </span>
              <span className="text-slate-600">
                Sau thao tác:{' '}
                <strong
                  className={`font-mono tabular-nums ${
                    isInsufficient
                      ? 'text-red-600'
                      : direction === 'in'
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {nextQuantity} {unitLabel}
                </strong>
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="material-delta-qty"
              className="block text-xs font-semibold text-slate-700"
            >
              {direction === 'in'
                ? `Số lượng nhập thêm (${unitLabel})`
                : `Số lượng xuất dùng (${unitLabel})`}{' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              id="material-delta-qty"
              type="number"
              min="0.01"
              step="any"
              max={direction === 'out' ? item.quantity : undefined}
              value={deltaQty}
              onChange={(e) => setDeltaQty(e.target.value)}
              autoFocus
              className="w-full h-11 px-3 text-base font-mono font-bold tabular-nums text-center bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <div
              role="group"
              aria-label="Điều chỉnh nhanh số lượng vật tư"
              className="grid grid-cols-4 gap-2"
            >
              {([-5, -1, 1, 5] as const).map((step) => {
                const isPositive = step > 0;
                return (
                  <button
                    key={step}
                    type="button"
                    onClick={() => {
                      const next = computeSteppedQuantity(
                        Number.isFinite(numericDelta) ? numericDelta : 0,
                        step,
                        {
                          min: 1,
                          max:
                            direction === 'out'
                              ? Math.max(1, item.quantity)
                              : undefined,
                        }
                      );
                      setDeltaQty(String(next));
                    }}
                    className={`min-h-[44px] rounded-xl font-mono text-sm font-bold border transition-colors cursor-pointer ${
                      isPositive
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 active:bg-emerald-200/70'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 active:bg-slate-200/70'
                    }`}
                  >
                    {isPositive ? `+${step}` : String(step)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="material-adjust-note"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Ghi chú (tùy chọn)
            </label>
            <input
              id="material-adjust-note"
              type="text"
              placeholder={
                direction === 'in'
                  ? 'Ví dụ: Nhận thêm đợt 2 từ nhà cung cấp...'
                  : 'Ví dụ: Lấy lắp cho cụm băng tải...'
              }
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-800"
            >
              {error}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving || !validDelta || isInsufficient}
              className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-xl cursor-pointer disabled:opacity-50 ${
                direction === 'in'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {isSaving
                  ? 'Đang lưu...'
                  : direction === 'in'
                  ? 'Xác nhận + Nhập'
                  : 'Xác nhận - Xuất'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
