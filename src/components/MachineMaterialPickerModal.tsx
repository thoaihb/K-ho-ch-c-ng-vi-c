import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Image as ImageIcon,
  Loader2,
  PackagePlus,
  Search,
  X,
} from 'lucide-react';
import {
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
} from '../services/googleDriveWebhook';
import { MachineProject, MaterialItem } from '../types/workplan';
import {
  BomMaterialSelection,
  findMachineForRecord,
  isRecordLinkedToMachine,
  normalizeMachineName,
} from '../utils/machines';
import {
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';

interface MachineMaterialPickerModalProps {
  isOpen: boolean;
  machine: MachineProject | null;
  allMaterials: MaterialItem[];
  machines: MachineProject[];
  onClose: () => void;
  onConfirm: (selections: BomMaterialSelection[]) => Promise<void>;
}

function resolveThumbSrc(raw?: string): string {
  const safe = sanitizeSafeHttpUrl(raw);
  if (!safe) return '';
  if (/lh3\.googleusercontent\.com\/d\//i.test(safe)) return safe;
  const driveId = extractGoogleDriveFileId(safe);
  return driveId ? getGoogleDriveDirectImageUrl(driveId) : safe;
}

export function MachineMaterialPickerModal({
  isOpen,
  machine,
  allMaterials,
  machines,
  onClose,
  onConfirm,
}: MachineMaterialPickerModalProps) {
  const [search, setSearch] = useState('');
  const [machineFilter, setMachineFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [qtyById, setQtyById] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setMachineFilter('all');
    setSelectedIds(new Set());
    const initialQty: Record<string, string> = {};
    for (const item of allMaterials) {
      initialQty[item.id] = String(item.quantity || 1);
    }
    setQtyById(initialQty);
    setSaveError(null);
    setIsSaving(false);
  }, [isOpen, machine?.id, allMaterials]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  const currentMachineBomKeys = useMemo(() => {
    if (!machine) return new Set<string>();
    const keys = new Set<string>();
    for (const m of allMaterials) {
      if (isRecordLinkedToMachine(machine, m.machineId, m.projectName)) {
        keys.add(m.id);
        keys.add(
          `${normalizeMachineName(m.name)}||${normalizeMachineName(
            m.specCode || ''
          )}`
        );
      }
    }
    return keys;
  }, [machine, allMaterials]);

  const unlinkedProjectNames = useMemo(() => {
    const known = new Set(machines.map((m) => normalizeMachineName(m.name)));
    const extra = new Set<string>();
    for (const m of allMaterials) {
      if (
        m.projectName.trim() &&
        !m.machineId &&
        !known.has(normalizeMachineName(m.projectName))
      ) {
        extra.add(m.projectName.trim());
      }
    }
    return Array.from(extra).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [allMaterials, machines]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allMaterials.filter((item) => {
      if (machineFilter === 'unassigned') {
        if (item.machineId || item.projectName.trim()) return false;
      } else if (machineFilter.startsWith('name:')) {
        const target = normalizeMachineName(machineFilter.slice(5));
        if (normalizeMachineName(item.projectName) !== target) return false;
      } else if (machineFilter !== 'all') {
        const targetMachine = machines.find((m) => m.id === machineFilter);
        if (targetMachine) {
          if (
            !isRecordLinkedToMachine(
              targetMachine,
              item.machineId,
              item.projectName
            )
          ) {
            return false;
          }
        } else if (item.machineId !== machineFilter) {
          return false;
        }
      }

      if (q) {
        const hay = [
          item.name,
          item.nameCn || '',
          item.specCode,
          item.projectName,
          item.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allMaterials, machines, machineFilter, search]);

  if (!isOpen || !machine) return null;

  const allFilteredSelected =
    filteredMaterials.length > 0 &&
    filteredMaterials.every((item) => selectedIds.has(item.id));

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const item of filteredMaterials) next.delete(item.id);
      } else {
        for (const item of filteredMaterials) next.add(item.id);
      }
      return next;
    });
  };

  const handleQtyChange = (id: string, value: string) => {
    setQtyById((prev) => ({ ...prev, [id]: value }));
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      setSelectedIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    }
  };

  const selectedItemsList = allMaterials.filter((item) =>
    selectedIds.has(item.id)
  );

  const handleSubmit = async () => {
    if (selectedItemsList.length === 0) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const selections: BomMaterialSelection[] = selectedItemsList.map(
        (item) => {
          const parsedQty = Number(qtyById[item.id] ?? item.quantity);
          return {
            sourceItem: item,
            quantity:
              Number.isFinite(parsedQty) && parsedQty > 0
                ? Math.round(parsedQty * 100) / 100
                : item.quantity || 1,
          };
        }
      );
      await onConfirm(selections);
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Không thể thêm vật tư vào BOM của máy.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bom-picker-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <PackagePlus className="w-5 h-5 text-blue-700" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="bom-picker-title"
                className="text-base font-bold text-slate-900"
              >
                Chọn vật tư từ danh sách chung vào BOM
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Máy / Dự án đích:{' '}
                <span className="font-mono font-semibold text-slate-800">
                  {machine.code}
                </span>{' '}
                — <span className="font-semibold text-blue-700">{machine.name}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng hộp thoại chọn vật tư"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Search & Machine Filter Toolbar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên tiếng Việt, tên tiếng Trung, quy cách..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label
              htmlFor="bom-picker-machine-filter"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Lọc theo máy:
            </label>
            <select
              id="bom-picker-machine-filter"
              value={machineFilter}
              onChange={(e) => setMachineFilter(e.target.value)}
              className="h-9 max-w-[240px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="all">Tất cả vật tư ({allMaterials.length})</option>
              <option value="unassigned">Chưa gán máy nào</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
              {unlinkedProjectNames.map((name) => (
                <option key={`name:${name}`} value={`name:${name}`}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {saveError && (
          <div
            role="alert"
            className="mx-5 mt-3 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-900 flex items-center gap-2 shrink-0"
          >
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {/* Materials List Table */}
        <div className="flex-1 overflow-auto p-5">
          {filteredMaterials.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-xl py-10 px-4 text-center text-xs text-slate-500">
              Không tìm thấy vật tư phù hợp trong danh sách chung.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleAllFiltered}
                        aria-label="Chọn tất cả vật tư đang hiển thị"
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-2.5 w-14 text-center">Ảnh</th>
                    <th className="py-2.5 px-3 min-w-[230px]">
                      Tên vật tư (Việt - Trung)
                    </th>
                    <th className="py-2.5 px-3 min-w-[150px]">Quy cách</th>
                    <th className="py-2.5 px-3 min-w-[140px]">Máy hiện tại</th>
                    <th className="py-2.5 px-3 w-20 text-center">SL gốc</th>
                    <th className="py-2.5 px-3 w-36 text-center">
                      SL cần dùng cho máy
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredMaterials.map((item) => {
                    const checked = selectedIds.has(item.id);
                    const thumbSrc = resolveThumbSrc(item.imageUrl);
                    const linkedMachine = findMachineForRecord(
                      machines,
                      item.machineId,
                      item.projectName
                    );
                    const isAlreadyInTarget =
                      currentMachineBomKeys.has(item.id) ||
                      currentMachineBomKeys.has(
                        `${normalizeMachineName(item.name)}||${normalizeMachineName(
                          item.specCode || ''
                        )}`
                      );

                    return (
                      <tr
                        key={item.id}
                        className={`align-middle transition-colors ${
                          checked ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleItem(item.id)}
                            aria-label={`Chọn ${item.name}`}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt={item.name}
                              className="w-10 h-10 object-cover rounded border border-slate-200 mx-auto bg-white"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center mx-auto">
                              <ImageIcon
                                className="w-4 h-4 text-slate-300"
                                aria-hidden="true"
                              />
                            </div>
                          )}
                        </td>
                        <td
                          className="py-2.5 px-3 cursor-pointer"
                          onClick={() => toggleItem(item.id)}
                        >
                          <div className="font-semibold text-slate-900 leading-snug">
                            {item.name}
                          </div>
                          {item.nameCn && (
                            <div className="text-[11px] text-slate-500 mt-0.5 leading-snug whitespace-pre-line">
                              {item.nameCn}
                            </div>
                          )}
                          {isAlreadyInTarget && (
                            <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 border border-emerald-200 text-emerald-700">
                              <Check className="w-2.5 h-2.5" />
                              Đã có trong BOM máy này (sẽ cập nhật SL)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-pre-line">
                          {item.specCode || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {linkedMachine ? (
                            <span className="inline-block px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 border border-slate-200 text-slate-700">
                              {linkedMachine.code} — {linkedMachine.name}
                            </span>
                          ) : item.projectName.trim() ? (
                            <span className="text-[11px] text-slate-700">
                              {item.projectName}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">
                              Chưa gán máy
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono text-slate-700 whitespace-nowrap">
                          {item.quantity} {normalizeMaterialUnit(item.unit)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={qtyById[item.id] ?? String(item.quantity)}
                              onChange={(e) =>
                                handleQtyChange(item.id, e.target.value)
                              }
                              aria-label={`Số lượng cần dùng cho ${item.name}`}
                              className={`w-20 h-8 px-2 text-center font-mono font-semibold rounded border text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                                checked
                                  ? 'border-blue-400 bg-white text-blue-900'
                                  : 'border-slate-300 bg-slate-50 text-slate-700'
                              }`}
                            />
                            <span className="text-[11px] text-slate-500">
                              {normalizeMaterialUnit(item.unit)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            Đã chọn:{' '}
            <span className="font-mono font-bold text-blue-700">
              {selectedItemsList.length}
            </span>{' '}
            vật tư để đưa vào BOM của{' '}
            <span className="font-semibold text-slate-900">{machine.name}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={selectedItemsList.length === 0 || isSaving}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PackagePlus className="w-3.5 h-3.5" />
              )}
              <span>
                {isSaving ? 'Đang lưu BOM...' : 'Thêm vào BOM của máy'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
