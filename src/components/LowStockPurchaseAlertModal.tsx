import { FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShoppingCart,
  X,
} from 'lucide-react';
import { LowStockReplenishmentAlert } from '../utils/incidentSpareParts';

export interface LowStockPurchaseSelection {
  alert: LowStockReplenishmentAlert;
  orderQuantity: number;
}

interface LowStockPurchaseAlertModalProps {
  alerts: LowStockReplenishmentAlert[];
  onClose: () => void;
  onConfirmPushToPurchase: (
    selections: LowStockPurchaseSelection[]
  ) => Promise<void>;
}

export function LowStockPurchaseAlertModal({
  alerts,
  onClose,
  onConfirmPushToPurchase,
}: LowStockPurchaseAlertModalProps) {
  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>({});
  const [qtyMap, setQtyMap] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (alerts.length === 0) return;
    const nextSelected: Record<string, boolean> = {};
    const nextQty: Record<string, string> = {};
    for (const alert of alerts) {
      nextSelected[alert.sparePartId] = true;
      nextQty[alert.sparePartId] = String(alert.suggestedOrderQty);
    }
    setSelectedMap(nextSelected);
    setQtyMap(nextQty);
    setError(null);
    setIsSubmitting(false);
  }, [alerts]);

  useEffect(() => {
    if (alerts.length === 0) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [alerts.length, isSubmitting, onClose]);

  if (alerts.length === 0) return null;

  const selectedAlerts = alerts.filter((a) => selectedMap[a.sparePartId]);

  const handleStepQty = (sparePartId: string, delta: number) => {
    const cur = Number(qtyMap[sparePartId]) || 1;
    const next = Math.max(1, Math.round((cur + delta) * 100) / 100);
    setQtyMap((prev) => ({ ...prev, [sparePartId]: String(next) }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (selectedAlerts.length === 0) {
      setError('Vui lòng chọn ít nhất 1 linh kiện để đẩy sang danh sách cần mua.');
      return;
    }

    const selections: LowStockPurchaseSelection[] = [];
    for (const alert of selectedAlerts) {
      const parsed = Number(qtyMap[alert.sparePartId]);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError(`Số lượng đặt bù của "${alert.name}" phải lớn hơn 0.`);
        return;
      }
      selections.push({
        alert,
        orderQuantity: Math.round(parsed * 100) / 100,
      });
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onConfirmPushToPurchase(selections);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đẩy yêu cầu mua bù sang Vật tư & Linh kiện.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/55 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="low-stock-alert-title"
    >
      <div className="bg-white border border-amber-300 rounded-t-2xl sm:rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-amber-50 to-orange-50 border-b border-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="low-stock-alert-title"
                className="text-base font-bold text-slate-900"
              >
                Cảnh báo tồn kho chạm định mức tối thiểu
              </h2>
              <p className="text-xs text-amber-900/90 mt-0.5">
                Đã tự động trừ kho cho sự cố máy{' '}
                <strong>{alerts[0].machineName}</strong>. {alerts.length} linh
                kiện cần bổ sung dự phòng:
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Đóng cảnh báo tồn kho"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-amber-100/80 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-col flex-1 min-h-0"
        >
          <div className="p-5 overflow-y-auto space-y-3">
            {alerts.map((alert) => {
              const checked = Boolean(selectedMap[alert.sparePartId]);
              const isOut = alert.newStock <= 0;

              return (
                <div
                  key={alert.sparePartId}
                  data-testid={`low-stock-alert-item-${alert.sparePartId}`}
                  className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                    checked
                      ? isOut
                        ? 'bg-red-50/45 border-red-300'
                        : 'bg-amber-50/45 border-amber-300'
                      : 'bg-slate-50 border-slate-200 opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {alerts.length > 1 && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedMap((prev) => ({
                            ...prev,
                            [alert.sparePartId]: e.target.checked,
                          }))
                        }
                        aria-label={`Chọn đẩy mua bù ${alert.name}`}
                        className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-white border border-slate-200 text-slate-800 rounded">
                          {alert.partCode}
                        </span>
                        {isOut ? (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-600 text-white rounded">
                            HẾT HÀNG (0 {alert.unit})
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-600 text-white rounded">
                            SẮP HẾT
                          </span>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                        Linh kiện{' '}
                        <strong className="text-slate-950">{alert.name}</strong>{' '}
                        chỉ còn{' '}
                        <strong
                          className={`font-mono ${
                            isOut ? 'text-red-700' : 'text-amber-800'
                          }`}
                        >
                          {alert.newStock} {alert.unit}
                        </strong>{' '}
                        (dưới định mức{' '}
                        <strong className="font-mono">
                          {alert.minStock} {alert.unit}
                        </strong>
                        ). Bạn có muốn đẩy ngay vào danh sách cần mua bù không?
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                        {alert.specCode && (
                          <span className="font-mono">{alert.specCode}</span>
                        )}
                        {alert.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" aria-hidden="true" />
                            {alert.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Order Quantity Control */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                    <label
                      htmlFor={`replenish-qty-${alert.sparePartId}`}
                      className="text-xs font-semibold text-slate-700"
                    >
                      Số lượng đề nghị mua bù ({alert.unit}):
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!checked || isSubmitting}
                        onClick={() => handleStepQty(alert.sparePartId, -1)}
                        aria-label={`Giảm số lượng đặt bù ${alert.name}`}
                        className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <input
                        id={`replenish-qty-${alert.sparePartId}`}
                        type="number"
                        min="0.01"
                        step="any"
                        disabled={!checked || isSubmitting}
                        value={qtyMap[alert.sparePartId] ?? ''}
                        onChange={(e) =>
                          setQtyMap((prev) => ({
                            ...prev,
                            [alert.sparePartId]: e.target.value,
                          }))
                        }
                        className="w-20 h-8 px-2 text-center text-sm font-mono font-bold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-100"
                      />
                      <button
                        type="button"
                        disabled={!checked || isSubmitting}
                        onClick={() => handleStepQty(alert.sparePartId, 1)}
                        aria-label={`Tăng số lượng đặt bù ${alert.name}`}
                        className="w-8 h-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {error && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-700"
              >
                {error}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Để sau
            </button>
            <button
              type="submit"
              disabled={isSubmitting || selectedAlerts.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShoppingCart className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {isSubmitting
                  ? 'Đang đẩy sang Vật tư...'
                  : 'Đẩy sang Vật tư cần mua'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
