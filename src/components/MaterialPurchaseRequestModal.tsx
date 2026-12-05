import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import {
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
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
  PurchaseRequestLineInput,
  exportPurchaseRequestExcel,
} from '../utils/purchaseRequestExcel';
import { getTodayIsoDate } from '../utils/workplan';

interface MaterialPurchaseRequestModalProps {
  isOpen: boolean;
  items: MaterialItem[];
  machines: MachineProject[];
  initialMachineFilter?: string;
  onClose: () => void;
  onExported?: (info: {
    requestNo: string;
    itemCount: number;
    totalQuantity: number;
    filename: string;
  }) => void;
}

function resolveThumbSrc(raw?: string): string {
  const safe = sanitizeSafeHttpUrl(raw);
  if (!safe) return '';
  if (/lh3\.googleusercontent\.com\/d\//i.test(safe)) return safe;
  const driveId = extractGoogleDriveFileId(safe);
  return driveId ? getGoogleDriveDirectImageUrl(driveId) : safe;
}

function buildDefaultRequestNo(): string {
  const compact = getTodayIsoDate().replace(/-/g, '');
  return `PR-${compact}-01`;
}

export function MaterialPurchaseRequestModal({
  isOpen,
  items,
  machines,
  initialMachineFilter = 'all',
  onClose,
  onExported,
}: MaterialPurchaseRequestModalProps) {
  const [requestNo, setRequestNo] = useState(buildDefaultRequestNo);
  const [defaultDepartment, setDefaultDepartment] = useState('KTSX');
  const [machineFilter, setMachineFilter] = useState<string>(initialMachineFilter);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [qtyById, setQtyById] = useState<Record<string, string>>({});
  const [partNoById, setPartNoById] = useState<Record<string, string>>({});
  const [deptById, setDeptById] = useState<Record<string, string>>({});
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setRequestNo(buildDefaultRequestNo());
    setDefaultDepartment('KTSX');
    setMachineFilter(initialMachineFilter || 'all');
    setSearch('');
    setExportError(null);
    setIsExporting(false);

    const nextQty: Record<string, string> = {};
    const nextDept: Record<string, string> = {};
    const preselected = new Set<string>();

    for (const item of items) {
      nextQty[item.id] = String(item.quantity || 1);
      const linked = findMachineForRecord(
        machines,
        item.machineId,
        item.projectName
      );
      nextDept[item.id] = linked
        ? `${linked.code} (${linked.name})`
        : item.projectName.trim() || 'KTSX';
      if (item.status === 'Cần đặt') {
        preselected.add(item.id);
      }
    }

    setQtyById(nextQty);
    setDeptById(nextDept);
    setPartNoById({});
    setSelectedIds(preselected);
  }, [isOpen, initialMachineFilter, items, machines]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isExporting, onClose]);

  const unlinkedProjectNames = useMemo(() => {
    const known = new Set(machines.map((m) => normalizeMachineName(m.name)));
    const extra = new Set<string>();
    for (const item of items) {
      if (
        item.projectName.trim() &&
        !item.machineId &&
        !known.has(normalizeMachineName(item.projectName))
      ) {
        extra.add(item.projectName.trim());
      }
    }
    return Array.from(extra).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [items, machines]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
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
  }, [items, machines, machineFilter, search]);

  if (!isOpen) return null;

  const allFilteredSelected =
    filteredItems.length > 0 &&
    filteredItems.every((item) => selectedIds.has(item.id));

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
        for (const item of filteredItems) next.delete(item.id);
      } else {
        for (const item of filteredItems) next.add(item.id);
      }
      return next;
    });
  };

  const handleQtyChange = (id: string, val: string) => {
    setQtyById((prev) => ({ ...prev, [id]: val }));
    const num = Number(val);
    if (Number.isFinite(num) && num > 0) {
      setSelectedIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
      });
    }
  };

  const selectedList = items.filter((item) => selectedIds.has(item.id));
  const totalOrderQuantity =
    Math.round(
      selectedList.reduce((sum, item) => {
        const num = Number(qtyById[item.id] ?? item.quantity);
        return sum + (Number.isFinite(num) && num > 0 ? num : item.quantity || 1);
      }, 0) * 100
    ) / 100;

  const handleExport = async () => {
    if (selectedList.length === 0) return;
    if (!requestNo.trim()) {
      setExportError('Vui lòng nhập Số đề nghị / 申请 NO trước khi xuất file Excel.');
      return;
    }

    setIsExporting(true);
    setExportError(null);
    try {
      const lines: PurchaseRequestLineInput[] = selectedList.map((item) => {
        const parsedQty = Number(qtyById[item.id] ?? item.quantity);
        const cleanQty =
          Number.isFinite(parsedQty) && parsedQty > 0
            ? Math.round(parsedQty * 100) / 100
            : item.quantity || 1;
        return {
          partNumber: (partNoById[item.id] || '').trim(),
          name: item.name,
          nameCn: item.nameCn,
          specCode: item.specCode,
          departmentOrProject:
            (deptById[item.id] || '').trim() || defaultDepartment.trim() || 'KTSX',
          quantity: cleanQty,
          unit: normalizeMaterialUnit(item.unit),
          supplierLink: item.supplierLink,
          imageUrl: item.imageUrl,
          notes: item.notes,
        };
      });

      const filename = await exportPurchaseRequestExcel({
        requestNo: requestNo.trim(),
        requestDate: getTodayIsoDate(),
        defaultDepartment: defaultDepartment.trim(),
        items: lines,
      });

      onExported?.({
        requestNo: requestNo.trim(),
        itemCount: lines.length,
        totalQuantity: totalOrderQuantity,
        filename,
      });
      onClose();
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Không thể tạo file Excel phiếu đề nghị mua hàng.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-request-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[1280px] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <FileSpreadsheet
                className="w-5 h-5 text-emerald-700"
                aria-hidden="true"
              />
            </div>
            <div>
              <h2
                id="purchase-request-modal-title"
                className="text-base font-bold text-slate-900"
              >
                Tạo phiếu Đề nghị / Xác nhận mua hàng & Xuất Excel (.xlsx)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Xuất file chuẩn 16 cột song ngữ Việt - Trung (Kèm khung ký duyệt KTSX / Thu mua / Phê duyệt, Số lượng in đỏ và Hyperlink Link NCC)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            aria-label="Đóng hộp thoại tạo phiếu đề nghị"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Form Controls: Request No, Department, Filter, Search */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
          <div>
            <label
              htmlFor="pr-request-no"
              className="block text-[11px] font-semibold text-slate-700 mb-1"
            >
              Số đề nghị (申请 NO) *
            </label>
            <input
              id="pr-request-no"
              type="text"
              value={requestNo}
              onChange={(e) => setRequestNo(e.target.value)}
              placeholder="Ví dụ: PR-20261205-01"
              className="w-full h-9 px-3 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg text-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="pr-default-dept"
              className="block text-[11px] font-semibold text-slate-700 mb-1"
            >
              BP yêu cầu mặc định (申请部门)
            </label>
            <input
              id="pr-default-dept"
              type="text"
              value={defaultDepartment}
              onChange={(e) => setDefaultDepartment(e.target.value)}
              placeholder="KTSX"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="pr-machine-filter"
              className="block text-[11px] font-semibold text-slate-700 mb-1"
            >
              Lọc theo Máy / Dự án
            </label>
            <select
              id="pr-machine-filter"
              value={machineFilter}
              onChange={(e) => setMachineFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="all">Tất cả máy / dự án ({items.length})</option>
              <option value="unassigned">Chưa gắn máy nào</option>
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

          <div>
            <label
              htmlFor="pr-search"
              className="block text-[11px] font-semibold text-slate-700 mb-1"
            >
              Tìm nhanh vật tư
            </label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="pr-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tên Việt / Trung / quy cách..."
                className="w-full h-9 pl-8 pr-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        </div>

        {exportError && (
          <div
            role="alert"
            className="mx-5 mt-3 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-900 flex items-center gap-2 shrink-0"
          >
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{exportError}</span>
          </div>
        )}

        {/* Table */}
        <div className="flex-1 overflow-auto p-5">
          {filteredItems.length === 0 ? (
            <div className="border border-dashed border-slate-300 rounded-xl py-10 px-4 text-center text-xs text-slate-500">
              Không có vật tư nào phù hợp bộ lọc hiện tại.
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
                        aria-label="Chọn tất cả vật tư đang lọc"
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-2 w-12 text-center">Ảnh</th>
                    <th className="py-2.5 px-2.5 w-28">Mã VT (PN)</th>
                    <th className="py-2.5 px-3 min-w-[230px]">
                      Tên hàng (Việt - Trung)
                    </th>
                    <th className="py-2.5 px-3 min-w-[150px]">Quy cách</th>
                    <th className="py-2.5 px-2.5 min-w-[150px]">
                      BP yêu cầu / Máy
                    </th>
                    <th className="py-2.5 px-3 w-28 text-center">
                      SL đặt mua
                    </th>
                    <th className="py-2.5 px-2.5 w-20 text-center">Nhà CC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredItems.map((item) => {
                    const checked = selectedIds.has(item.id);
                    const thumbSrc = resolveThumbSrc(item.imageUrl);
                    const safeLink = sanitizeSafeHttpUrl(item.supplierLink);

                    return (
                      <tr
                        key={item.id}
                        className={`align-middle transition-colors ${
                          checked ? 'bg-emerald-50/45' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleItem(item.id)}
                            aria-label={`Chọn xuất ${item.name}`}
                            className="w-4 h-4 rounded border-slate-300 text-emerald-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-2 text-center">
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt={item.name}
                              className="w-9 h-9 object-cover rounded border border-slate-200 mx-auto bg-white"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center mx-auto">
                              <ImageIcon
                                className="w-3.5 h-3.5 text-slate-300"
                                aria-hidden="true"
                              />
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5">
                          <input
                            type="text"
                            value={partNoById[item.id] ?? ''}
                            onChange={(e) =>
                              setPartNoById((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            placeholder="PN..."
                            className="w-full h-8 px-2 text-xs font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-500"
                          />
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
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-pre-line">
                          {item.specCode || '—'}
                        </td>
                        <td className="py-2 px-2.5">
                          <input
                            type="text"
                            value={deptById[item.id] ?? ''}
                            onChange={(e) =>
                              setDeptById((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="w-full h-8 px-2 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-500"
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={qtyById[item.id] ?? String(item.quantity)}
                              onChange={(e) =>
                                handleQtyChange(item.id, e.target.value)
                              }
                              aria-label={`Số lượng đặt mua ${item.name}`}
                              className={`w-18 h-8 px-2 text-center font-mono font-bold rounded border text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/20 ${
                                checked
                                  ? 'border-red-300 bg-white text-red-600'
                                  : 'border-slate-300 bg-slate-50 text-slate-700'
                              }`}
                            />
                            <span className="text-[11px] text-slate-500">
                              {normalizeMaterialUnit(item.unit)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-2.5 text-center">
                          {safeLink ? (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-blue-600 underline font-semibold hover:text-blue-800"
                            >
                              <span>Link</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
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
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
            <span>
              Số dòng xuất phiếu:{' '}
              <span className="font-mono font-bold text-emerald-700">
                {selectedList.length}
              </span>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Tổng số lượng đặt:{' '}
              <span className="font-mono font-bold text-red-600">
                {totalOrderQuantity}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isExporting}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={selectedList.length === 0 || isExporting}
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>
                {isExporting
                  ? 'Đang tạo file Excel...'
                  : 'Xuất file Excel (.xlsx)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
