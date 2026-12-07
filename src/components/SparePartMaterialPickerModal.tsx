import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  PackagePlus,
  Search,
  X,
} from 'lucide-react';
import {
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveLh3ImageUrl,
  isGoogleDriveImageUrl,
} from '../services/googleDriveWebhook';
import { MachineProject, MaterialItem } from '../types/workplan';
import {
  findMachineForRecord,
  isRecordLinkedToMachine,
  normalizeMachineName,
} from '../utils/machines';
import {
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import {
  SparePartDuplicateMode,
  SparePartViewItem,
  toSparePartViewItem,
} from '../utils/spareParts';

export interface SparePartMaterialSelection {
  material: MaterialItem;
  quantity: number;
  minStock: number;
  location: string;
}

interface SparePartMaterialPickerModalProps {
  isOpen: boolean;
  materials: MaterialItem[];
  existingSpareParts: MaterialItem[];
  machines: MachineProject[];
  onClose: () => void;
  onConfirm: (
    selections: SparePartMaterialSelection[],
    options?: { duplicateMode?: SparePartDuplicateMode }
  ) => Promise<void>;
}

function resolveThumbSrc(raw?: string): string {
  const safe = sanitizeSafeHttpUrl(raw);
  if (!safe) return '';
  if (/lh3\.googleusercontent\.com\/d\//i.test(safe)) return safe;
  const driveId = extractGoogleDriveFileId(safe);
  return driveId ? getGoogleDriveLh3ImageUrl(driveId) : safe;
}

function normKey(val?: string): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function SparePartMaterialPickerModal({
  isOpen,
  materials,
  existingSpareParts,
  machines,
  onClose,
  onConfirm,
}: SparePartMaterialPickerModalProps) {
  const [search, setSearch] = useState('');
  const [machineFilter, setMachineFilter] = useState<string>('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<
    'all' | 'in_stock' | 'not_in_stock'
  >('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [qtyById, setQtyById] = useState<Record<string, string>>({});
  const [minStockById, setMinStockById] = useState<Record<string, string>>({});
  const [locationById, setLocationById] = useState<Record<string, string>>({});
  const [duplicateMode, setDuplicateMode] =
    useState<SparePartDuplicateMode>('add');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const existingSpareMap = useMemo(() => {
    const map = new Map<string, SparePartViewItem>();
    existingSpareParts.forEach((m, idx) => {
      const view = toSparePartViewItem(m, idx);
      const key = `${normKey(view.name)}||${normKey(view.specCode)}`;
      if (!map.has(key)) {
        map.set(key, view);
      }
    });
    return map;
  }, [existingSpareParts]);

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setMachineFilter('all');
    setStockStatusFilter('all');
    setSelectedIds(new Set());
    setDuplicateMode('add');
    setBrokenImages({});
    setSaveError(null);
    setIsSaving(false);

    const initialQty: Record<string, string> = {};
    const initialMin: Record<string, string> = {};
    const initialLoc: Record<string, string> = {};

    for (const item of materials) {
      const existing = existingSpareMap.get(
        `${normKey(item.name)}||${normKey(item.specCode)}`
      );
      initialQty[item.id] = String(item.quantity > 0 ? item.quantity : 1);
      initialMin[item.id] = String(existing?.minStock ?? 2);
      initialLoc[item.id] = existing?.location || '';
    }

    setQtyById(initialQty);
    setMinStockById(initialMin);
    setLocationById(initialLoc);
  }, [isOpen, materials, existingSpareMap]);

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

  const unlinkedProjectNames = useMemo(() => {
    const known = new Set(machines.map((m) => normalizeMachineName(m.name)));
    const extra = new Set<string>();
    for (const m of materials) {
      if (
        m.projectName.trim() &&
        !m.machineId &&
        !known.has(normalizeMachineName(m.projectName))
      ) {
        extra.add(m.projectName.trim());
      }
    }
    return Array.from(extra).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [materials, machines]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((item) => {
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

      const existing = existingSpareMap.get(
        `${normKey(item.name)}||${normKey(item.specCode)}`
      );
      if (stockStatusFilter === 'in_stock' && !existing) return false;
      if (stockStatusFilter === 'not_in_stock' && existing) return false;

      if (q) {
        const linkedMachine = findMachineForRecord(
          machines,
          item.machineId,
          item.projectName
        );
        const hay = [
          item.id,
          item.name,
          item.nameCn || '',
          item.specCode,
          item.projectName,
          item.notes,
          linkedMachine?.code || '',
          existing?.partCode || '',
          existing?.location || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [
    materials,
    machines,
    machineFilter,
    stockStatusFilter,
    search,
    existingSpareMap,
  ]);

  if (!isOpen) return null;

  const allFilteredSelected =
    filteredMaterials.length > 0 &&
    filteredMaterials.every((item) => selectedIds.has(item.id));

  const ensureSelected = (itemId: string) => {
    setSelectedIds((prev) => {
      if (prev.has(itemId)) return prev;
      const next = new Set(prev);
      next.add(itemId);
      return next;
    });
  };

  const toggleItem = (item: MaterialItem) => {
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
        for (const item of filteredMaterials) next.delete(item.id);
      } else {
        for (const item of filteredMaterials) next.add(item.id);
      }
      return next;
    });
  };

  const handleQtyChange = (itemId: string, value: string) => {
    setQtyById((prev) => ({ ...prev, [itemId]: value }));
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      ensureSelected(itemId);
    }
  };

  const handleMinStockChange = (itemId: string, value: string) => {
    setMinStockById((prev) => ({ ...prev, [itemId]: value }));
    ensureSelected(itemId);
  };

  const handleLocationChange = (itemId: string, value: string) => {
    setLocationById((prev) => ({ ...prev, [itemId]: value }));
    if (value.trim()) {
      ensureSelected(itemId);
    }
  };

  const selectedItemsList = materials.filter((item) =>
    selectedIds.has(item.id)
  );
  const selectedExistingCount = selectedItemsList.filter((item) =>
    existingSpareMap.has(`${normKey(item.name)}||${normKey(item.specCode)}`)
  ).length;
  const selectedNewCount = selectedItemsList.length - selectedExistingCount;
  const effectiveActionCount =
    duplicateMode === 'skip' ? selectedNewCount : selectedItemsList.length;

  const handleSubmit = async () => {
    if (selectedItemsList.length === 0 || effectiveActionCount === 0) return;

    const selections: SparePartMaterialSelection[] = [];
    for (const item of selectedItemsList) {
      const parsedQty = Number(qtyById[item.id] ?? item.quantity);
      const cleanQty =
        Number.isFinite(parsedQty) && parsedQty >= 0
          ? Math.round(parsedQty * 100) / 100
          : item.quantity > 0
          ? item.quantity
          : 1;

      const parsedMin = Number(minStockById[item.id] ?? 2);
      const cleanMin =
        Number.isFinite(parsedMin) && parsedMin >= 0
          ? Math.round(parsedMin * 100) / 100
          : 2;

      const cleanLoc = (locationById[item.id] || '').trim();

      selections.push({
        material: item,
        quantity: cleanQty,
        minStock: cleanMin,
        location: cleanLoc,
      });
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      await onConfirm(selections, { duplicateMode });
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Không thể thêm vật tư vào Tồn kho dự phòng.'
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
      aria-labelledby="spare-picker-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0 bg-white">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <PackagePlus className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="spare-picker-title"
                className="text-base font-bold text-slate-900 flex flex-wrap items-center gap-2"
              >
                <span>Chọn từ danh sách Vật tư &amp; Linh kiện chung</span>
                <span aria-hidden="true" className="text-slate-300 font-normal">
                  ·
                </span>
                <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums">
                  {materials.length} vật tư
                </span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Đồng bộ tự động tên Việt - Trung, quy cách, đơn vị, link mua bổ sung và{' '}
                <span className="font-semibold text-blue-700">
                  ảnh Google Drive có sẵn
                </span>{' '}
                vào Tồn kho dự phòng.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng hộp thoại chọn vật tư"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="px-5 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center gap-3 shrink-0">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên Việt/Trung, quy cách, mã vật tư, mã máy..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <label
                htmlFor="spare-picker-machine-filter"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Máy / Dự án:
              </label>
              <select
                id="spare-picker-machine-filter"
                value={machineFilter}
                onChange={(e) => setMachineFilter(e.target.value)}
                className="h-9 max-w-[210px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="all">Tất cả ({materials.length})</option>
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

            <div className="flex items-center gap-2">
              <label
                htmlFor="spare-picker-stock-filter"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Trạng thái:
              </label>
              <select
                id="spare-picker-stock-filter"
                value={stockStatusFilter}
                onChange={(e) =>
                  setStockStatusFilter(
                    e.target.value as 'all' | 'in_stock' | 'not_in_stock'
                  )
                }
                className="h-9 max-w-[180px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="all">Tất cả vật tư</option>
                <option value="not_in_stock">Chưa có trong tồn kho</option>
                <option value="in_stock">Đã có trong tồn kho</option>
              </select>
            </div>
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

        {/* Materials Table */}
        <div className="flex-1 overflow-auto p-5">
          {filteredMaterials.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-xl py-12 px-4 text-center text-xs text-slate-500">
              <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              Không tìm thấy vật tư phù hợp trong danh mục chung.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold select-none">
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
                    <th className="py-2.5 px-3 min-w-[270px]">
                      Tên vật tư (Việt - Trung)
                    </th>
                    <th className="py-2.5 px-3 min-w-[170px]">
                      Quy cách / Model
                    </th>
                    <th className="py-2.5 px-3 w-36 text-center">
                      Số lượng nhập tồn
                    </th>
                    <th className="py-2.5 px-3 w-28 text-center">
                      Định mức Min
                    </th>
                    <th className="py-2.5 px-3 min-w-[175px]">
                      Vị trí lưu kho (Tủ/Kệ)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredMaterials.map((item) => {
                    const checked = selectedIds.has(item.id);
                    const thumbSrc = resolveThumbSrc(item.imageUrl);
                    const driveId = extractGoogleDriveFileId(item.imageUrl);
                    const isImgBroken = Boolean(brokenImages[item.id]);
                    const safeSupplierLink = sanitizeSafeHttpUrl(
                      item.supplierLink
                    );
                    const existingSpare = existingSpareMap.get(
                      `${normKey(item.name)}||${normKey(item.specCode)}`
                    );
                    const linkedMachine = findMachineForRecord(
                      machines,
                      item.machineId,
                      item.projectName
                    );
                    const unitLabel = normalizeMaterialUnit(item.unit);
                    const enteredQtyNum = Number(
                      qtyById[item.id] ?? (item.quantity > 0 ? item.quantity : 1)
                    );
                    const cleanEnteredQty =
                      Number.isFinite(enteredQtyNum) && enteredQtyNum >= 0
                        ? Math.round(enteredQtyNum * 100) / 100
                        : 1;

                    return (
                      <tr
                        key={item.id}
                        className={`align-middle transition-colors ${
                          checked
                            ? 'bg-blue-50/60'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        {/* Checkbox */}
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleItem(item)}
                            aria-label={`Chọn ${item.name}`}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer"
                          />
                        </td>

                        {/* Image Thumbnail */}
                        <td className="py-2 px-2.5 text-center">
                          {thumbSrc && !isImgBroken ? (
                            <div className="relative inline-block">
                              <img
                                src={thumbSrc}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const el = e.currentTarget;
                                  if (driveId && !el.dataset.fallbackTried) {
                                    el.dataset.fallbackTried = '1';
                                    el.src =
                                      getGoogleDriveDirectImageUrl(driveId);
                                    return;
                                  }
                                  setBrokenImages((prev) => ({
                                    ...prev,
                                    [item.id]: true,
                                  }));
                                }}
                                className="w-10 h-10 object-cover rounded-md border border-slate-200 mx-auto bg-white block"
                              />
                              {isGoogleDriveImageUrl(item.imageUrl) && (
                                <span className="mt-0.5 block text-[9px] font-semibold text-emerald-700">
                                  Drive
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="w-10 h-10 rounded-md border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center mx-auto">
                              <ImageIcon
                                className="w-4 h-4 text-slate-300"
                                aria-hidden="true"
                              />
                            </div>
                          )}
                        </td>

                        {/* Name + Metadata */}
                        <td
                          className="py-2.5 px-3 cursor-pointer"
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

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-[11px]">
                            {(linkedMachine || item.projectName.trim()) && (
                              <span className="text-slate-600 font-medium">
                                {linkedMachine
                                  ? `${linkedMachine.code} · ${linkedMachine.name}`
                                  : item.projectName}
                              </span>
                            )}
                            {safeSupplierLink && (
                              <a
                                href={safeSupplierLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-0.5 text-purple-700 hover:underline font-medium"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Link mua</span>
                              </a>
                            )}
                          </div>

                          <div className="mt-1">
                            {existingSpare ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-amber-50 border border-amber-200 text-amber-800">
                                <Archive className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                                <span>
                                  Đã có trong tồn kho ({existingSpare.partCode} · Tồn:{' '}
                                  {existingSpare.quantity} {existingSpare.unit})
                                </span>
                              </span>
                            ) : (
                              <span className="text-[10px] font-medium text-sky-700">
                                Chưa có trong tồn kho
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Specs */}
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-pre-line text-[11px]">
                          {item.specCode || '—'}
                        </td>

                        {/* Tồn thực tế */}
                        <td className="py-2.5 px-3 text-center">
                          <div className="inline-flex items-center gap-1 justify-center">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={
                                qtyById[item.id] ??
                                String(item.quantity > 0 ? item.quantity : 1)
                              }
                              onChange={(e) =>
                                handleQtyChange(item.id, e.target.value)
                              }
                              aria-label={`Số lượng nhập tồn cho ${item.name}`}
                              className={`w-18 h-8 px-2 text-center font-mono tabular-nums font-semibold rounded border text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${
                                checked
                                  ? 'border-blue-400 bg-white text-blue-900'
                                  : 'border-slate-300 bg-slate-50 text-slate-700'
                              }`}
                            />
                            <span className="text-[11px] text-slate-500 font-medium">
                              {unitLabel}
                            </span>
                          </div>
                          {existingSpare && checked && (
                            <div className="text-[10px] font-mono tabular-nums mt-0.5 font-medium">
                              {duplicateMode === 'add' ? (
                                <span className="text-emerald-700">
                                  Cộng dồn →{' '}
                                  {Math.round(
                                    (existingSpare.quantity + cleanEnteredQty) *
                                      100
                                  ) / 100}{' '}
                                  {unitLabel}
                                </span>
                              ) : duplicateMode === 'overwrite' ? (
                                <span className="text-blue-700">
                                  Ghi đè → {cleanEnteredQty} {unitLabel}
                                </span>
                              ) : (
                                <span className="text-slate-500">Sẽ bỏ qua</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Định mức Min */}
                        <td className="py-2.5 px-3 text-center">
                          <div className="inline-flex items-center gap-1 justify-center">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={minStockById[item.id] ?? '2'}
                              onChange={(e) =>
                                handleMinStockChange(item.id, e.target.value)
                              }
                              aria-label={`Định mức min cho ${item.name}`}
                              className="w-16 h-8 px-2 text-center font-mono tabular-nums font-medium rounded border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                            />
                            <span className="text-[11px] text-slate-500">
                              {unitLabel}
                            </span>
                          </div>
                        </td>

                        {/* Vị trí kho */}
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            placeholder="Ví dụ: Kệ A1, Tủ Điện 02..."
                            value={locationById[item.id] ?? ''}
                            onChange={(e) =>
                              handleLocationChange(item.id, e.target.value)
                            }
                            aria-label={`Vị trí lưu kho cho ${item.name}`}
                            className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Duplicate handling bar when selected items already exist in spare_parts */}
        {selectedExistingCount > 0 && (
          <div className="px-5 py-2.5 bg-amber-50/90 border-t border-amber-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2 text-xs text-amber-950 font-medium">
              <Layers className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Có <strong className="font-mono">{selectedExistingCount}</strong>{' '}
                linh kiện đã tồn tại trong Tồn kho dự phòng (trùng tên &amp; quy cách):
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Cách xử lý linh kiện đã có trong tồn kho"
              className="flex flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                role="radio"
                aria-checked={duplicateMode === 'add'}
                onClick={() => setDuplicateMode('add')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                  duplicateMode === 'add'
                    ? 'bg-emerald-600 border-emerald-700 text-white font-semibold'
                    : 'bg-white border-amber-300 text-amber-950 hover:bg-amber-100/70'
                }`}
              >
                Cộng dồn thêm vào tồn hiện tại
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={duplicateMode === 'overwrite'}
                onClick={() => setDuplicateMode('overwrite')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                  duplicateMode === 'overwrite'
                    ? 'bg-blue-600 border-blue-700 text-white font-semibold'
                    : 'bg-white border-amber-300 text-amber-950 hover:bg-amber-100/70'
                }`}
              >
                Ghi đè số lượng mới
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={duplicateMode === 'skip'}
                onClick={() => setDuplicateMode('skip')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                  duplicateMode === 'skip'
                    ? 'bg-slate-800 border-slate-900 text-white font-semibold'
                    : 'bg-white border-amber-300 text-amber-950 hover:bg-amber-100/70'
                }`}
              >
                Bỏ qua mục đã có ({selectedNewCount} mới)
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            Đã chọn:{' '}
            <span className="font-mono font-bold text-blue-700 tabular-nums">
              {selectedItemsList.length}
            </span>{' '}
            vật tư
            {selectedExistingCount > 0 && (
              <span className="text-slate-500">
                {' '}
                · {selectedNewCount} mới, {selectedExistingCount} đã có trong kho
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={effectiveActionCount === 0 || isSaving}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <PackagePlus className="w-3.5 h-3.5" />
              )}
              <span>
                {isSaving
                  ? 'Đang lưu vào tồn kho...'
                  : `Thêm vào Tồn kho dự phòng (${effectiveActionCount})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
