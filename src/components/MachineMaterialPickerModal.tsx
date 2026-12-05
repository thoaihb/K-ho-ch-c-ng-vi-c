import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Image as ImageIcon,
  Loader2,
  Package,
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
import {
  SPARE_PART_CATEGORIES,
  SparePartCategory,
  splitMaterialsAndSpareParts,
  toSparePartViewItem,
} from '../utils/spareParts';

export type BomPickerSourceTab = 'purchase' | 'spare_parts';

interface MachineMaterialPickerModalProps {
  isOpen: boolean;
  machine: MachineProject | null;
  allMaterials: MaterialItem[];
  machines: MachineProject[];
  initialSource?: BomPickerSourceTab;
  onClose: () => void;
  onConfirm: (
    selections: BomMaterialSelection[],
    options?: { deductFromSpareStock?: boolean }
  ) => Promise<void>;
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
  initialSource = 'purchase',
  onClose,
  onConfirm,
}: MachineMaterialPickerModalProps) {
  const [sourceTab, setSourceTab] = useState<BomPickerSourceTab>(initialSource);
  const [search, setSearch] = useState('');
  const [machineFilter, setMachineFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | SparePartCategory>(
    'all'
  );
  const [deductFromSpareStock, setDeductFromSpareStock] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [qtyById, setQtyById] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const { purchaseMaterials, sparePartMaterials } = useMemo(
    () => splitMaterialsAndSpareParts(allMaterials),
    [allMaterials]
  );

  const spareViewById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof toSparePartViewItem>>();
    sparePartMaterials.forEach((m, idx) => {
      map.set(m.id, toSparePartViewItem(m, idx));
    });
    return map;
  }, [sparePartMaterials]);

  useEffect(() => {
    if (!isOpen) return;
    setSourceTab(initialSource);
    setSearch('');
    setMachineFilter('all');
    setCategoryFilter('all');
    setDeductFromSpareStock(true);
    setSelectedIds(new Set());
    const initialQty: Record<string, string> = {};
    for (const item of purchaseMaterials) {
      initialQty[item.id] = String(item.quantity || 1);
    }
    for (const item of sparePartMaterials) {
      initialQty[item.id] = item.quantity > 0 ? '1' : '0';
    }
    setQtyById(initialQty);
    setSaveError(null);
    setIsSaving(false);
  }, [isOpen, machine?.id, initialSource, purchaseMaterials, sparePartMaterials]);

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
    for (const m of purchaseMaterials) {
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
  }, [machine, purchaseMaterials]);

  const unlinkedProjectNames = useMemo(() => {
    const known = new Set(machines.map((m) => normalizeMachineName(m.name)));
    const extra = new Set<string>();
    for (const m of purchaseMaterials) {
      if (
        m.projectName.trim() &&
        !m.machineId &&
        !known.has(normalizeMachineName(m.projectName))
      ) {
        extra.add(m.projectName.trim());
      }
    }
    return Array.from(extra).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [purchaseMaterials, machines]);

  const activeSourceList =
    sourceTab === 'spare_parts' ? sparePartMaterials : purchaseMaterials;

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeSourceList.filter((item) => {
      if (sourceTab === 'purchase') {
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
      } else if (categoryFilter !== 'all') {
        const sp = spareViewById.get(item.id);
        if (!sp || sp.category !== categoryFilter) return false;
      }

      if (q) {
        const sp = spareViewById.get(item.id);
        const hay = [
          sp?.partCode || '',
          sp?.location || '',
          item.name,
          item.nameCn || '',
          item.specCode,
          item.projectName,
          sp?.userNote || item.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    activeSourceList,
    sourceTab,
    machines,
    machineFilter,
    categoryFilter,
    spareViewById,
    search,
  ]);

  if (!isOpen || !machine) return null;

  const selectableFiltered = filteredMaterials.filter(
    (item) => !(sourceTab === 'spare_parts' && deductFromSpareStock && item.quantity <= 0)
  );

  const allFilteredSelected =
    selectableFiltered.length > 0 &&
    selectableFiltered.every((item) => selectedIds.has(item.id));

  const toggleItem = (item: MaterialItem) => {
    if (sourceTab === 'spare_parts' && deductFromSpareStock && item.quantity <= 0) {
      return;
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };

  const toggleAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const item of selectableFiltered) next.delete(item.id);
      } else {
        for (const item of selectableFiltered) next.add(item.id);
      }
      return next;
    });
  };

  const handleQtyChange = (item: MaterialItem, value: string) => {
    setQtyById((prev) => ({ ...prev, [item.id]: value }));
    const parsed = Number(value);
    if (
      Number.isFinite(parsed) &&
      parsed > 0 &&
      !(sourceTab === 'spare_parts' && deductFromSpareStock && item.quantity <= 0)
    ) {
      setSelectedIds((prev) => {
        if (prev.has(item.id)) return prev;
        const next = new Set(prev);
        next.add(item.id);
        return next;
      });
    }
  };

  const selectedItemsList = activeSourceList.filter((item) =>
    selectedIds.has(item.id)
  );

  const handleTabSwitch = (tab: BomPickerSourceTab) => {
    setSourceTab(tab);
    setSelectedIds(new Set());
    setSaveError(null);
  };

  const handleSubmit = async () => {
    if (selectedItemsList.length === 0) return;

    const selections: BomMaterialSelection[] = [];
    for (const item of selectedItemsList) {
      const parsedQty = Number(qtyById[item.id] ?? item.quantity);
      const cleanQty =
        Number.isFinite(parsedQty) && parsedQty > 0
          ? Math.round(parsedQty * 100) / 100
          : item.quantity > 0
          ? item.quantity
          : 1;

      if (sourceTab === 'spare_parts' && deductFromSpareStock) {
        if (cleanQty > item.quantity) {
          const sp = spareViewById.get(item.id);
          setSaveError(
            `Linh kiện [${sp?.partCode || ''}] "${item.name}" chỉ còn tồn ${item.quantity} ${normalizeMaterialUnit(item.unit)} (không đủ xuất ${cleanQty}).`
          );
          return;
        }
      }

      selections.push({
        sourceItem: item,
        quantity: cleanQty,
      });
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      await onConfirm(selections, {
        deductFromSpareStock:
          sourceTab === 'spare_parts' ? deductFromSpareStock : false,
      });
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
                {sourceTab === 'spare_parts'
                  ? 'Lấy linh kiện từ Tồn kho dự phòng vào BOM máy'
                  : 'Chọn vật tư từ danh sách chung vào BOM'}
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

        {/* Source Tabs */}
        <div className="px-5 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleTabSwitch('purchase')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                sourceTab === 'purchase'
                  ? 'border-[#2563EB] text-[#2563EB]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Package className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Vật tư đặt mua ({purchaseMaterials.length})</span>
            </button>

            <button
              type="button"
              onClick={() => handleTabSwitch('spare_parts')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                sourceTab === 'spare_parts'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tồn kho dự phòng ({sparePartMaterials.length})</span>
            </button>
          </div>

          {sourceTab === 'spare_parts' && (
            <label className="inline-flex items-center gap-2 pb-2 text-xs font-medium text-emerald-900 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deductFromSpareStock}
                onChange={(e) => setDeductFromSpareStock(e.target.checked)}
                className="w-4 h-4 rounded border-emerald-400 text-emerald-600 cursor-pointer"
              />
              <span>Tự động trừ số lượng Tồn kho dự phòng khi lưu BOM</span>
            </label>
          )}
        </div>

        {/* Search & Filter Toolbar */}
        <div className="px-5 py-3 bg-slate-50/60 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                sourceTab === 'spare_parts'
                  ? 'Tìm mã LK, tên Việt/Trung, quy cách, vị trí tủ/kệ...'
                  : 'Tìm theo tên tiếng Việt, tên tiếng Trung, quy cách...'
              }
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {sourceTab === 'purchase' ? (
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
                <option value="all">
                  Tất cả vật tư ({purchaseMaterials.length})
                </option>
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
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="bom-picker-category-filter"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Nhóm linh kiện:
              </label>
              <select
                id="bom-picker-category-filter"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as 'all' | SparePartCategory)
                }
                className="h-9 max-w-[220px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="all">Tất cả nhóm</option>
                {SPARE_PART_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          )}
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
              {sourceTab === 'spare_parts'
                ? 'Không tìm thấy linh kiện phù hợp trong Tồn kho dự phòng.'
                : 'Không tìm thấy vật tư phù hợp trong danh sách chung.'}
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
                    <th className="py-2.5 px-3 min-w-[140px]">
                      {sourceTab === 'spare_parts'
                        ? 'Mã & Vị trí kho'
                        : 'Máy hiện tại'}
                    </th>
                    <th className="py-2.5 px-3 w-24 text-center">
                      {sourceTab === 'spare_parts' ? 'Tồn sẵn có' : 'SL gốc'}
                    </th>
                    <th className="py-2.5 px-3 w-36 text-center">
                      {sourceTab === 'spare_parts'
                        ? 'SL xuất cho máy'
                        : 'SL cần dùng cho máy'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredMaterials.map((item) => {
                    const checked = selectedIds.has(item.id);
                    const thumbSrc = resolveThumbSrc(item.imageUrl);
                    const spareInfo =
                      sourceTab === 'spare_parts'
                        ? spareViewById.get(item.id)
                        : undefined;
                    const outOfSpareStock =
                      sourceTab === 'spare_parts' &&
                      deductFromSpareStock &&
                      item.quantity <= 0;
                    const linkedMachine =
                      sourceTab === 'purchase'
                        ? findMachineForRecord(
                            machines,
                            item.machineId,
                            item.projectName
                          )
                        : undefined;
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
                          outOfSpareStock
                            ? 'bg-slate-50/70 opacity-60'
                            : checked
                            ? 'bg-blue-50/50'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={outOfSpareStock}
                            onChange={() => toggleItem(item)}
                            aria-label={`Chọn ${item.name}`}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt={item.name}
                              referrerPolicy="no-referrer"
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
                          className={`py-2.5 px-3 ${
                            outOfSpareStock ? 'cursor-not-allowed' : 'cursor-pointer'
                          }`}
                          onClick={() => toggleItem(item)}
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
                              {sourceTab === 'spare_parts'
                                ? 'Đã có trong BOM (sẽ cộng thêm SL)'
                                : 'Đã có trong BOM máy này (sẽ cập nhật SL)'}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-pre-line">
                          {item.specCode || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {sourceTab === 'spare_parts' && spareInfo ? (
                            <div className="space-y-0.5">
                              <span className="inline-block px-1.5 py-0.5 font-mono font-bold text-[11px] rounded bg-slate-100 border border-slate-200 text-slate-800">
                                {spareInfo.partCode}
                              </span>
                              <div className="text-[11px] text-slate-600">
                                {spareInfo.location || 'Chưa ghi tủ/kệ'}
                              </div>
                            </div>
                          ) : linkedMachine ? (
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
                        <td className="py-2.5 px-3 text-center font-mono whitespace-nowrap">
                          {sourceTab === 'spare_parts' ? (
                            <span
                              className={`font-bold ${
                                item.quantity <= 0
                                  ? 'text-red-600'
                                  : item.quantity <= (spareInfo?.minStock ?? 0)
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {item.quantity} {normalizeMaterialUnit(item.unit)}
                            </span>
                          ) : (
                            <span className="text-slate-700">
                              {item.quantity} {normalizeMaterialUnit(item.unit)}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              disabled={outOfSpareStock}
                              max={
                                sourceTab === 'spare_parts' && deductFromSpareStock
                                  ? item.quantity
                                  : undefined
                              }
                              value={qtyById[item.id] ?? String(item.quantity)}
                              onChange={(e) => handleQtyChange(item, e.target.value)}
                              aria-label={`Số lượng cần dùng cho ${item.name}`}
                              className={`w-20 h-8 px-2 text-center font-mono font-semibold rounded border text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:opacity-50 ${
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
            {sourceTab === 'spare_parts' ? 'linh kiện từ Tồn kho dự phòng' : 'vật tư'} để đưa vào BOM của{' '}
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
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50 ${
                sourceTab === 'spare_parts'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-[#2563EB] hover:bg-blue-700'
              }`}
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PackagePlus className="w-3.5 h-3.5" />
              )}
              <span>
                {isSaving
                  ? 'Đang lưu BOM...'
                  : sourceTab === 'spare_parts' && deductFromSpareStock
                  ? 'Xuất kho & Thêm vào BOM'
                  : 'Thêm vào BOM của máy'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
