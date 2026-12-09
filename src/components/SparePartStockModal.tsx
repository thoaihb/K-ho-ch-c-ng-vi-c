import { FormEvent, useEffect, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Loader2, X } from 'lucide-react';
import { MachineProject, TeamMember } from '../types/workplan';
import { computeSteppedQuantity } from '../utils/pwa';
import { SparePartViewItem } from '../utils/spareParts';

export type StockAdjustDirection = 'in' | 'out';

export interface StockAdjustmentPayload {
  item: SparePartViewItem;
  direction: StockAdjustDirection;
  deltaQuantity: number;
  machineName: string;
  actorName: string;
  reasonNote: string;
}

interface SparePartStockModalProps {
  isOpen: boolean;
  item: SparePartViewItem | null;
  direction: StockAdjustDirection;
  machines: MachineProject[];
  currentUser: TeamMember | null;
  onClose: () => void;
  onConfirm: (payload: StockAdjustmentPayload) => Promise<void>;
}

export function SparePartStockModal({
  isOpen,
  item,
  direction,
  machines,
  currentUser,
  onClose,
  onConfirm,
}: SparePartStockModalProps) {
  const [deltaQty, setDeltaQty] = useState('1');
  const [selectedMachineId, setSelectedMachineId] = useState('');
  const [customMachineName, setCustomMachineName] = useState('');
  const [actorName, setActorName] = useState('');
  const [reasonNote, setReasonNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !item) return;
    setDeltaQty('1');
    setSelectedMachineId('');
    setCustomMachineName('');
    setActorName(currentUser?.name || '');
    setReasonNote('');
    setError(null);
    setIsSaving(false);
  }, [isOpen, item, direction, currentUser?.name]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen || !item) return null;

  const numericDelta = Number(deltaQty);
  const validDelta = Number.isFinite(numericDelta) && numericDelta > 0;
  const nextQuantity = validDelta
    ? direction === 'in'
      ? Math.round((item.quantity + numericDelta) * 100) / 100
      : Math.round((item.quantity - numericDelta) * 100) / 100
    : item.quantity;

  const isInsufficient = direction === 'out' && validDelta && numericDelta > item.quantity;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validDelta) {
      setError('Vui lòng nhập số lượng lớn hơn 0.');
      return;
    }
    if (direction === 'out' && numericDelta > item.quantity) {
      setError(
        `Số lượng xuất (${numericDelta} ${item.unit}) không thể vượt quá tồn thực tế (${item.quantity} ${item.unit}).`
      );
      return;
    }

    const pickedMachine = machines.find((m) => m.id === selectedMachineId);
    const resolvedMachine =
      pickedMachine?.name || customMachineName.trim() || '';

    setError(null);
    setIsSaving(true);
    try {
      await onConfirm({
        item,
        direction,
        deltaQuantity: Math.round(numericDelta * 100) / 100,
        machineName: resolvedMachine,
        actorName: actorName.trim() || currentUser?.name || 'Kỹ sư',
        reasonNote: reasonNote.trim(),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật số lượng tồn kho lên Supabase.'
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
      aria-labelledby="stock-adjust-title"
    >
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {direction === 'in' ? (
              <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                <ArrowDownCircle className="w-5 h-5 text-emerald-700" aria-hidden="true" />
              </div>
            ) : (
              <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                <ArrowUpCircle className="w-5 h-5 text-amber-700" aria-hidden="true" />
              </div>
            )}
            <div>
              <h2
                id="stock-adjust-title"
                className="text-base font-bold text-slate-900"
              >
                {direction === 'in'
                  ? 'Nhập kho linh kiện dự phòng'
                  : 'Xuất kho linh kiện dự phòng'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tự động cập nhật tồn thực tế lên Supabase và ghi vào Lịch sử thay đổi
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng hộp thoại nhập xuất kho"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Thông tin linh kiện */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono font-bold text-slate-800">
                {item.partCode}
              </span>
              {item.location && (
                <span className="text-slate-500">Vị trí: {item.location}</span>
              )}
            </div>
            <div className="text-sm font-bold text-slate-900">{item.name}</div>
            {item.specCode && (
              <div className="text-xs font-mono text-slate-600">{item.specCode}</div>
            )}
            <div className="pt-2 mt-2 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                Tồn hiện tại:{' '}
                <strong className="font-mono tabular-nums text-slate-900">
                  {item.quantity} {item.unit}
                </strong>
              </span>
              <span className="text-slate-600">
                Sau thao tác:{' '}
                <strong
                  className={`font-mono tabular-nums ${
                    isInsufficient
                      ? 'text-red-600'
                      : nextQuantity <= item.minStock
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {nextQuantity} {item.unit}
                </strong>
              </span>
            </div>
          </div>

          {/* Số lượng nhập/xuất kèm nút cộng trừ nhanh */}
          <div className="space-y-2">
            <label
              htmlFor="stock-delta-qty"
              className="block text-xs font-semibold text-slate-700"
            >
              {direction === 'in'
                ? `Số lượng nhập thêm (${item.unit})`
                : `Số lượng xuất kho (${item.unit})`}{' '}
              <span className="text-red-600">*</span>
            </label>
            <input
              id="stock-delta-qty"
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
              aria-label="Điều chỉnh nhanh số lượng"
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

          {/* Máy sử dụng / Nguồn nhập */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="stock-machine-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {direction === 'out'
                  ? 'Xuất lắp cho Máy / Dự án'
                  : 'Máy / Nguồn nhập (tùy chọn)'}
              </label>
              <select
                id="stock-machine-select"
                value={selectedMachineId}
                onChange={(e) => setSelectedMachineId(e.target.value)}
                className="w-full h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="">-- Chọn hoặc nhập tên bên cạnh --</option>
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="stock-actor"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {direction === 'out' ? 'Người nhận / Kỹ sư' : 'Người nhập kho'}
              </label>
              <input
                id="stock-actor"
                type="text"
                placeholder="Tên kỹ sư thực hiện..."
                value={actorName}
                onChange={(e) => setActorName(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          {!selectedMachineId && (
            <div>
              <label
                htmlFor="stock-custom-machine"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Hoặc nhập tên máy / cụm lắp đặt / nhà cung cấp
              </label>
              <input
                id="stock-custom-machine"
                type="text"
                placeholder={
                  direction === 'out'
                    ? 'Ví dụ: Line kiểm tra camera, sửa tủ điện số 2...'
                    : 'Ví dụ: Nhập hàng Taobao về kho, thu hồi từ máy cũ...'
                }
                value={customMachineName}
                onChange={(e) => setCustomMachineName(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="stock-reason"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Ghi chú giao dịch (tùy chọn)
            </label>
            <input
              id="stock-reason"
              type="text"
              placeholder="Ví dụ: Thay cảm biến hỏng trong ca chiều..."
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-800"
            >
              {error}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5">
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
                  ? 'Xác nhận Nhập kho'
                  : 'Xác nhận Xuất kho'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
