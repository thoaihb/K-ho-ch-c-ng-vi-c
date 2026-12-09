import {
  ChangeEvent,
  ClipboardEvent,
  FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  MapPin,
  PackagePlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  MATERIAL_DRIVE_SUBFOLDER_NAME,
  createCameraCaptureFiles,
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveWebhookUrl,
  isGoogleDriveImageUrl,
  uploadMaterialImageToDrive,
} from '../services/googleDriveWebhook';
import { AuditLogErrorState } from '../services/supabaseSync';
import {
  AttachmentItem,
  MachineProject,
  MaterialItem,
  TeamMember,
} from '../types/workplan';
import { isImageFile } from '../utils/imageCompressor';
import {
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import {
  ParsedSparePartExcelResult,
  SPARE_PART_CATEGORIES,
  SparePartCategory,
  SparePartDuplicateMode,
  SparePartFilter,
  SparePartStatusFilter,
  SparePartViewItem,
  computeSparePartStats,
  downloadSampleSparePartsExcel,
  filterSpareParts,
  parseSparePartsExcelBufferWithImages,
  toSparePartViewItem,
} from '../utils/spareParts';
import { getTodayIsoDate } from '../utils/workplan';
import { formatDisplayDate } from '../utils/dateFormat';
import { downloadSparePartsInventoryExcel } from '../utils/excelExports';
import { hasPermission } from '../utils/rbac';
import { SparePartExcelImportModal } from './SparePartExcelImportModal';
import { SparePartFormModal } from './SparePartFormModal';
import {
  SparePartMaterialPickerModal,
  SparePartMaterialSelection,
} from './SparePartMaterialPickerModal';
import {
  SparePartStockModal,
  StockAdjustDirection,
  StockAdjustmentPayload,
} from './SparePartStockModal';
import {
  ResponsiveTableScrollContainer,
  shouldHandleRowDoubleClick,
} from './ResponsiveTableScrollContainer';

interface SparePartsViewProps {
  rawItems: MaterialItem[];
  machines: MachineProject[];
  currentUser: TeamMember | null;
  purchaseMaterials?: MaterialItem[];
  spareError?: AuditLogErrorState | null;
  quickAddTrigger?: number;
  onDismissError?: () => void;
  onSaveSparePart: (
    payload: Omit<MaterialItem, 'id' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onAdjustStock: (payload: StockAdjustmentPayload) => Promise<void>;
  onDeleteSparePart: (id: string) => Promise<void> | void;
  onUpdateItemImage: (item: MaterialItem, nextImageUrl: string) => Promise<void>;
  onImportExcelBatch: (items: MaterialItem[]) => Promise<void>;
  onBatchAddMaterialsToSpareParts?: (
    selections: SparePartMaterialSelection[],
    options?: { duplicateMode?: SparePartDuplicateMode }
  ) => Promise<void>;
  onPushToPurchase: (
    item: SparePartViewItem,
    orderQuantity: number,
    options: { machineId?: string; projectName?: string; extraNote?: string }
  ) => Promise<void>;
  onOpenDriveWebhookModal?: () => void;
  onPreviewImages: (images: AttachmentItem[], initialIndex: number) => void;
}

function resolveSpareImageSrc(raw?: string): string {
  if (!raw) return '';
  const safe = sanitizeSafeHttpUrl(raw);
  if (!safe) return '';
  if (/lh3\.googleusercontent\.com\/d\//i.test(safe)) return safe;
  const driveId = extractGoogleDriveFileId(safe);
  return driveId ? getGoogleDriveDirectImageUrl(driveId) : safe;
}

function getStockStatusBadge(item: SparePartViewItem): {
  label: string;
  className: string;
} {
  if (item.stockStatus === 'out') {
    return {
      label: 'Hết hàng',
      className: 'bg-red-50 text-red-700 border-red-200',
    };
  }
  if (item.stockStatus === 'low') {
    return {
      label: 'Sắp hết',
      className: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  return {
    label: 'Đủ tồn',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
}

interface PushToPurchaseModalProps {
  item: SparePartViewItem | null;
  machines: MachineProject[];
  onClose: () => void;
  onConfirm: (
    item: SparePartViewItem,
    orderQuantity: number,
    options: { machineId?: string; projectName?: string; extraNote?: string }
  ) => Promise<void>;
}

function PushToPurchaseModal({
  item,
  machines,
  onClose,
  onConfirm,
}: PushToPurchaseModalProps) {
  const [orderQty, setOrderQty] = useState('1');
  const [selectedMachineId, setSelectedMachineId] = useState('');
  const [extraNote, setExtraNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    const suggested = Math.max(
      Math.ceil(item.minStock * 2 - item.quantity),
      item.minStock > 0 ? Math.ceil(item.minStock) : 1,
      1
    );
    setOrderQty(String(suggested));
    setSelectedMachineId('');
    setExtraNote('');
    setError(null);
    setIsSaving(false);
  }, [item]);

  if (!item) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedQty = Number(orderQty);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setError('Vui lòng nhập số lượng cần đặt mua > 0.');
      return;
    }

    const pickedMachine = machines.find((m) => m.id === selectedMachineId);
    setError(null);
    setIsSaving(true);
    try {
      await onConfirm(item, Math.round(parsedQty * 100) / 100, {
        machineId: pickedMachine?.id,
        projectName: pickedMachine?.name || 'Bổ sung tồn kho dự phòng',
        extraNote: extraNote.trim(),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đẩy yêu cầu đặt mua sang mục Vật tư & Linh kiện.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="push-purchase-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4 text-blue-700" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="push-purchase-title"
                className="text-base font-bold text-slate-900"
              >
                Đẩy vào danh sách cần mua
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tạo phiếu &quot;Cần đặt&quot; sang phân mục Vật tư &amp; Linh kiện
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng hộp thoại đẩy cần mua"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-bold text-slate-800">
                {item.partCode}
              </span>
              <span className="font-mono text-amber-700 font-semibold">
                Tồn: {item.quantity} / Định mức: {item.minStock} {item.unit}
              </span>
            </div>
            <div className="text-sm font-bold text-slate-900">{item.name}</div>
            {item.nameCn && (
              <div className="text-xs text-slate-500 whitespace-pre-line">
                {item.nameCn}
              </div>
            )}
            {item.specCode && (
              <div className="text-xs font-mono text-slate-600">{item.specCode}</div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="push-order-qty"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Số lượng đề nghị đặt ({item.unit}) <span className="text-red-600">*</span>
              </label>
              <input
                id="push-order-qty"
                type="number"
                min="0.01"
                step="any"
                value={orderQty}
                onChange={(e) => setOrderQty(e.target.value)}
                autoFocus
                className="w-full h-10 px-3 text-sm font-mono font-bold tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="push-machine"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Gắn dự án / máy (tùy chọn)
              </label>
              <select
                id="push-machine"
                value={selectedMachineId}
                onChange={(e) => setSelectedMachineId(e.target.value)}
                className="w-full h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="">Bổ sung tồn kho dự phòng</option>
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="push-note"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Ghi chú đặt hàng (tùy chọn)
            </label>
            <input
              id="push-note"
              type="text"
              placeholder="Ví dụ: Cần gấp để bù định mức tủ điện..."
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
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

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSaving ? 'Đang tạo đơn...' : 'Tạo mục Cần đặt mua'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SparePartsView({
  rawItems,
  machines,
  currentUser,
  purchaseMaterials = [],
  spareError = null,
  quickAddTrigger = 0,
  onDismissError,
  onSaveSparePart,
  onAdjustStock,
  onDeleteSparePart,
  onUpdateItemImage,
  onImportExcelBatch,
  onBatchAddMaterialsToSpareParts,
  onPushToPurchase,
  onOpenDriveWebhookModal,
  onPreviewImages,
}: SparePartsViewProps) {
  const canUpdate = hasPermission(currentUser, 'spare-parts', 'update');
  const canDelete = hasPermission(currentUser, 'spare-parts', 'delete');

  const [filter, setFilter] = useState<SparePartFilter>({
    status: 'all',
    category: 'all',
    search: '',
  });
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isMaterialPickerOpen, setIsMaterialPickerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SparePartViewItem | null>(null);
  const [stockModalState, setStockModalState] = useState<{
    item: SparePartViewItem;
    direction: StockAdjustDirection;
  } | null>(null);
  const [pushModalItem, setPushModalItem] = useState<SparePartViewItem | null>(
    null
  );
  const [deletingItem, setDeletingItem] = useState<SparePartViewItem | null>(
    null
  );

  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [uploadingImageRowId, setUploadingImageRowId] = useState<string | null>(
    null
  );
  const [activePasteRowId, setActivePasteRowId] = useState<string | null>(null);
  const [inlineNotice, setInlineNotice] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const [driveWebhookUrl, setDriveWebhookUrl] = useState(() =>
    getGoogleDriveWebhookUrl()
  );

  // Excel import & export states
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [excelParseError, setExcelParseError] = useState<string | null>(null);
  const [excelFileName, setExcelFileName] = useState('');
  const [parsedExcel, setParsedExcel] =
    useState<ParsedSparePartExcelResult | null>(null);
  const [isExcelPreviewOpen, setIsExcelPreviewOpen] = useState(false);

  const lastQuickAddTriggerRef = useRef(quickAddTrigger);
  useEffect(() => {
    if (quickAddTrigger > lastQuickAddTriggerRef.current) {
      lastQuickAddTriggerRef.current = quickAddTrigger;
      setEditingItem(null);
      setIsFormModalOpen(true);
    }
  }, [quickAddTrigger]);

  useEffect(() => {
    setDriveWebhookUrl(getGoogleDriveWebhookUrl());
    const handleWebhookChange = () => {
      setDriveWebhookUrl(getGoogleDriveWebhookUrl());
    };
    window.addEventListener('drive-webhook-url-changed', handleWebhookChange);
    return () => {
      window.removeEventListener(
        'drive-webhook-url-changed',
        handleWebhookChange
      );
    };
  }, []);

  const spareItems = useMemo(
    () => rawItems.map((m, idx) => toSparePartViewItem(m, idx)),
    [rawItems]
  );

  const stats = useMemo(() => computeSparePartStats(spareItems), [spareItems]);

  const filteredItems = useMemo(
    () => filterSpareParts(spareItems, filter),
    [spareItems, filter]
  );

  const lightboxGallery = useMemo(() => {
    const gallery: AttachmentItem[] = [];
    const indexByItemId = new Map<string, number>();
    const today = getTodayIsoDate();

    for (const item of filteredItems) {
      const src = resolveSpareImageSrc(item.imageUrl);
      if (!src) continue;
      indexByItemId.set(item.id, gallery.length);
      gallery.push({
        id: `sp-img-${item.id}`,
        name: `[${item.partCode}] ${item.name}${item.nameCn ? ` (${item.nameCn})` : ''}`,
        size: 0,
        mimeType: 'image/png',
        directImageUrl: src,
        externalUrl: src,
        viewUrl: src,
        addedAt: item.updatedAt || today,
      });
    }
    return { gallery, indexByItemId };
  }, [filteredItems]);

  const hasActiveFilter =
    filter.status !== 'all' ||
    filter.category !== 'all' ||
    filter.search.trim().length > 0;

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        throw new Error('Clipboard unavailable');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedLinkId(id);
    window.setTimeout(() => {
      setCopiedLinkId((cur) => (cur === id ? null : cur));
    }, 1800);
  };

  const handleExcelFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExcelParseError(null);
    setIsParsingExcel(true);
    try {
      const buffer = await file.arrayBuffer();
      const result = await parseSparePartsExcelBufferWithImages(buffer);
      setExcelFileName(file.name);
      setParsedExcel(result);
      setIsExcelPreviewOpen(true);
    } catch (err) {
      setExcelParseError(
        err instanceof Error
          ? err.message
          : 'Không thể đọc file Excel tồn kho. Vui lòng kiểm tra lại định dạng .xlsx / .xls.'
      );
    } finally {
      setIsParsingExcel(false);
    }
  };

  const handleExportInventoryExcel = async () => {
    if (isExportingExcel) return;
    setIsExportingExcel(true);
    setInlineNotice(null);
    try {
      const targetItems = filteredItems.length > 0 ? filteredItems : spareItems;
      const filename = await downloadSparePartsInventoryExcel(targetItems);
      setInlineNotice({
        isError: false,
        message: `✓ Đã xuất file Excel kiểm kê tồn kho (${targetItems.length} mã linh kiện): ${filename}`,
      });
    } catch (err) {
      setInlineNotice({
        isError: true,
        message:
          err instanceof Error
            ? `Lỗi xuất file Excel tồn kho: ${err.message}`
            : 'Không thể xuất file Excel tồn kho.',
      });
    } finally {
      setIsExportingExcel(false);
    }
  };

  const uploadInlineImageForItem = async (
    item: SparePartViewItem,
    file: File,
    isCameraCapture = false
  ) => {
    if (!isImageFile(file.name, file.type)) {
      setInlineNotice({
        isError: true,
        message: 'Tệp vừa dán/chọn không phải hình ảnh hợp lệ (PNG, JPG, WEBP...).',
      });
      return;
    }

    if (!getGoogleDriveWebhookUrl()) {
      setInlineNotice({
        isError: true,
        message: `Chưa cấu hình Google Apps Script Webhook URL để tải ảnh lên thư mục ${MATERIAL_DRIVE_SUBFOLDER_NAME}.`,
      });
      return;
    }

    const preparedFile = isCameraCapture
      ? createCameraCaptureFiles([file])[0]
      : file;

    setUploadingImageRowId(item.id);
    setInlineNotice({
      isError: false,
      message: 'Đang tối ưu & tải ảnh lên Drive...',
    });
    try {
      const uploaded = await uploadMaterialImageToDrive(preparedFile, {
        fileName: isCameraCapture
          ? preparedFile.name
          : `${item.partCode}-${preparedFile.name}`,
        isCameraCapture,
        onProgress: (msg) => setInlineNotice({ isError: false, message: msg }),
      });
      await onUpdateItemImage(item.raw, uploaded.directImageUrl);
      setBrokenImages((prev) => {
        if (!prev[item.id]) return prev;
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setActivePasteRowId(null);
      setInlineNotice({
        isError: false,
        message: isCameraCapture
          ? `✓ Đã tải ảnh chụp (${preparedFile.name}) lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME}) cho [${item.partCode}] ${item.name}.`
          : `✓ Đã tải ảnh lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME}) cho [${item.partCode}] ${item.name}.`,
      });
    } catch (err) {
      setInlineNotice({
        isError: true,
        message: `Lỗi tải ảnh lên Google Drive: ${
          err instanceof Error ? err.message : String(err)
        }`,
      });
    } finally {
      setUploadingImageRowId(null);
    }
  };

  const handleRowFileSelected = async (
    item: SparePartViewItem,
    e: ChangeEvent<HTMLInputElement>,
    isCameraCapture = false
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadInlineImageForItem(item, file, isCameraCapture);
  };

  const handleRowPasteImage = (
    item: SparePartViewItem,
    e: ClipboardEvent<HTMLElement>
  ) => {
    const clipItems = Array.from(e.clipboardData?.items ?? []);
    const imageItem = clipItems.find((ci) => ci.type.startsWith('image/'));
    if (!imageItem) return;
    const blob = imageItem.getAsFile();
    if (!blob) return;

    e.preventDefault();
    e.stopPropagation();
    const ext = blob.type.split('/')[1] || 'png';
    const namedFile = new File(
      [blob],
      `ton-kho-${item.partCode}-${Date.now()}.${ext}`,
      { type: blob.type || 'image/png' }
    );
    void uploadInlineImageForItem(item, namedFile);
  };

  const handleOpenImageLightbox = (item: SparePartViewItem) => {
    const idx = lightboxGallery.indexByItemId.get(item.id);
    if (idx === undefined) return;
    onPreviewImages(lightboxGallery.gallery, idx);
  };

  const statusTabs: Array<{ id: SparePartStatusFilter; label: string }> = [
    { id: 'all', label: 'Tất cả' },
    { id: 'low', label: 'Sắp hết hàng' },
    { id: 'out', label: 'Hết hàng' },
    { id: 'safe', label: 'Đủ tồn' },
  ];

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
            <Archive className="w-5 h-5 text-slate-700" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Tồn kho Linh kiện Dự phòng (Song ngữ Việt - Trung)
            </h2>
            <p className="text-xs text-slate-500">
              Quản lý tủ/kệ, xuất nhập nhanh, cảnh báo định mức tối thiểu và đẩy đề nghị mua hàng tự động. Dán <kbd className="px-1 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10px] font-mono">Ctrl+V</kbd> để lưu ảnh lên Drive ({MATERIAL_DRIVE_SUBFOLDER_NAME}).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={(e) => void handleExcelFileSelected(e)}
            className="hidden"
          />

          {onOpenDriveWebhookModal && (
            <button
              type="button"
              onClick={onOpenDriveWebhookModal}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-lg cursor-pointer whitespace-nowrap shrink-0 ${
                driveWebhookUrl
                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                  : 'text-amber-900 bg-amber-50 border-amber-300 hover:bg-amber-100'
              }`}
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {driveWebhookUrl
                  ? `Drive: ${MATERIAL_DRIVE_SUBFOLDER_NAME}`
                  : 'Cài đặt Drive Webhook'}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={isExportingExcel}
            onClick={() => void handleExportInventoryExcel()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-900 bg-indigo-50 border border-indigo-300 hover:bg-indigo-100 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            title="Xuất bảng kiểm kê tồn kho linh kiện dự phòng chuẩn Times New Roman (.xlsx)"
          >
            {isExportingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-700" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
            )}
            <span>
              {isExportingExcel ? 'Đang xuất Excel...' : 'Xuất Excel Tồn kho (.xlsx)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void downloadSampleSparePartsExcel()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>Tải file mẫu Excel</span>
          </button>

          <button
            type="button"
            disabled={isParsingExcel}
            onClick={() => excelInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isParsingExcel ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" aria-hidden="true" />
            ) : (
              <Upload className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            )}
            <span>
              {isParsingExcel ? 'Đang đọc Excel...' : 'Nhập từ Excel (.xlsx)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsMaterialPickerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-950 bg-gradient-to-r from-sky-100 to-blue-100 border border-sky-300 hover:from-sky-200 hover:to-blue-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0 transition-all shadow-xs"
          >
            <PackagePlus className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
            <span>+ Chọn từ Vật tư & Linh kiện chung</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setIsFormModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Thêm linh kiện</span>
          </button>
        </div>
      </section>

      {inlineNotice && (
        <div
          role="alert"
          className={`rounded-xl px-4 py-3 text-xs flex items-center justify-between gap-3 border ${
            inlineNotice.isError
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {inlineNotice.isError ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>{inlineNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setInlineNotice(null)}
            aria-label="Đóng thông báo"
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {excelParseError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-900 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{excelParseError}</span>
          </div>
          <button
            type="button"
            onClick={() => setExcelParseError(null)}
            aria-label="Đóng lỗi đọc Excel"
            className="p-1 text-red-500 hover:text-red-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {spareError && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-xs text-amber-950 flex items-start justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="font-semibold">{spareError.summary}</div>
            <div className="font-mono text-[11px] bg-white/80 border border-amber-200 rounded px-2.5 py-1 text-slate-800">
              {spareError.code || 'ERR'} | {spareError.message}
            </div>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              aria-label="Đóng thông báo lỗi"
              className="p-1 text-amber-700 hover:text-amber-950 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* 4 Soft Gradient Tiered KPI Cards */}
      <section
        aria-label="Thống kê tồn kho linh kiện dự phòng"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
      >
        {/* Thẻ 1 – Tổng mã linh kiện */}
        <button
          type="button"
          onClick={() => setFilter((prev) => ({ ...prev, status: 'all' }))}
          className={`text-left bg-gradient-to-br from-slate-50 to-indigo-50/70 border rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all cursor-pointer flex items-start justify-between gap-2 ${
            filter.status === 'all'
              ? 'border-indigo-400 ring-2 ring-indigo-200'
              : 'border-indigo-200/70'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight">
              Tổng mã linh kiện
            </p>
            <p
              data-testid="spare-total-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 leading-none"
            >
              {stats.total}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-500 font-medium">
              Tổng tồn: <span className="font-bold text-slate-700">{stats.totalUnits}</span>
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-indigo-100/80 border border-indigo-200/60 text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
            <Archive className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </button>

        {/* Thẻ 2 – Sắp hết hàng */}
        <button
          type="button"
          onClick={() => setFilter((prev) => ({ ...prev, status: 'low' }))}
          className={`text-left bg-gradient-to-br from-amber-50/90 to-orange-50/70 border rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all cursor-pointer flex items-start justify-between gap-2 ${
            filter.status === 'low'
              ? 'border-amber-400 ring-2 ring-amber-200'
              : 'border-amber-200/80'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-amber-700 leading-tight">
              Sắp hết / Dưới định mức
            </p>
            <p
              data-testid="spare-below-min-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-700 leading-none"
            >
              {stats.belowMinCount}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-amber-600/90 font-medium">
              {stats.lowOnlyCount} mã cần chú ý
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-100/80 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0 shadow-xs">
            <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </button>

        {/* Thẻ 3 – Hết hàng */}
        <button
          type="button"
          onClick={() => setFilter((prev) => ({ ...prev, status: 'out' }))}
          className={`text-left bg-gradient-to-br from-red-50/90 to-rose-50/70 border rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all cursor-pointer flex items-start justify-between gap-2 ${
            filter.status === 'out'
              ? 'border-red-400 ring-2 ring-red-200'
              : 'border-red-200/80'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-red-700 leading-tight">
              Hết hàng (Tồn = 0)
            </p>
            <p
              data-testid="spare-out-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-red-700 leading-none"
            >
              {stats.outCount}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-red-600/90 font-medium">
              Cần đặt mua ngay
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-red-100/80 border border-red-200/70 text-red-700 flex items-center justify-center shrink-0 shadow-xs">
            <ShieldAlert className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </button>

        {/* Thẻ 4 – Đủ tồn an toàn */}
        <button
          type="button"
          onClick={() => setFilter((prev) => ({ ...prev, status: 'safe' }))}
          className={`text-left bg-gradient-to-br from-emerald-50/90 to-teal-50/70 border rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all cursor-pointer flex items-start justify-between gap-2 ${
            filter.status === 'safe'
              ? 'border-emerald-400 ring-2 ring-emerald-200'
              : 'border-emerald-200/80'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-emerald-700 leading-tight">
              Đủ tồn an toàn
            </p>
            <p
              data-testid="spare-safe-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700 leading-none"
            >
              {stats.safeCount}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-emerald-600/90 font-medium">
              Tồn &gt; định mức min
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-100/80 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </button>
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="Bộ lọc tồn kho linh kiện"
        className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Lọc theo mức tồn kho"
            className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
          >
            {statusTabs.map((tab) => {
              const active = filter.status === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setFilter((prev) => ({ ...prev, status: tab.id }))
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="sp-filter-category"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Nhóm:
            </label>
            <select
              id="sp-filter-category"
              value={filter.category}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  category: e.target.value as 'all' | SparePartCategory,
                }))
              }
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="all">Tất cả nhóm</option>
              {SPARE_PART_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-72 sm:flex-initial">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm kiếm mã, tên Việt/Trung, quy cách, vị trí"
              placeholder="Tìm mã LK, tên Việt/Trung, quy cách, vị trí..."
              value={filter.search}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, search: e.target.value }))
              }
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            Hiển thị {filteredItems.length}/{spareItems.length}
          </span>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() =>
                setFilter({ status: 'all', category: 'all', search: '' })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>
      </section>

      {/* Inventory Table / Empty State */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            {spareItems.length > 0
              ? 'Không tìm thấy linh kiện phù hợp'
              : 'Chưa có linh kiện dự phòng nào trong kho'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            {spareItems.length > 0
              ? 'Thử thay đổi trạng thái tồn kho, nhóm linh kiện hoặc từ khóa tìm kiếm.'
              : 'Thêm thủ công cảm biến, xy lanh, khớp nối hoặc nhập hàng loạt từ file Excel để theo dõi vị trí tủ/kệ và định mức an toàn.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {spareItems.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setFilter({ status: 'all', category: 'all', search: '' })
                }
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            ) : (
              <>
                {purchaseMaterials.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setIsMaterialPickerOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-sky-950 bg-sky-100 border border-sky-300 rounded-lg hover:bg-sky-200 cursor-pointer"
                  >
                    <PackagePlus className="w-4 h-4 text-sky-700" aria-hidden="true" />
                    <span>+ Chọn từ Vật tư &amp; Linh kiện chung</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => excelInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 cursor-pointer"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Nhập từ Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setIsFormModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Thêm linh kiện đầu tiên</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="md:bg-white md:border md:border-slate-200/80 md:rounded-xl md:shadow-sm md:overflow-hidden">
          {/* Desktop 9-Column Table */}
          <ResponsiveTableScrollContainer>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200/90 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  <th scope="col" className="py-3 px-3 w-24 whitespace-nowrap">
                    STT &amp; Mã LK
                  </th>
                  <th scope="col" className="py-3 px-3 min-w-[180px] max-w-[245px]">
                    Tên linh kiện (Việt - Trung)
                  </th>
                  <th scope="col" className="py-3 px-3 min-w-[140px] max-w-[200px]">
                    Quy cách
                  </th>
                  <th scope="col" className="py-3 px-3 min-w-[120px] max-w-[170px]">
                    Vị trí lưu kho
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-3 text-right w-28 whitespace-nowrap"
                  >
                    Tồn thực tế
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-3 text-right w-24 whitespace-nowrap"
                  >
                    Định mức min
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-2.5 text-center w-28 whitespace-nowrap"
                  >
                    Link mua bổ sung
                  </th>
                  <th scope="col" className="py-3 px-2.5 text-center w-24 whitespace-nowrap">
                    Hình ảnh
                  </th>
                  <th
                    scope="col"
                    className="sticky right-0 z-20 bg-slate-100 py-3 px-2.5 w-[186px] whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80"
                  >
                    Thao tác nhanh
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {filteredItems.map((item, idx) => {
                  const badge = getStockStatusBadge(item);
                  const safeSupplierLink = sanitizeSafeHttpUrl(
                    item.supplierLink
                  );
                  const imgSrc = resolveSpareImageSrc(item.imageUrl);
                  const isDriveImg = isGoogleDriveImageUrl(item.imageUrl);
                  const itemDriveId = extractGoogleDriveFileId(item.imageUrl);
                  const isImgBroken = Boolean(brokenImages[item.id]);
                  const isUploadingThisRow = uploadingImageRowId === item.id;
                  const isPasteActive = activePasteRowId === item.id;
                  const needsReorder =
                    item.stockStatus === 'low' || item.stockStatus === 'out';

                  return (
                    <tr
                      key={item.id}
                      onPaste={(e) => handleRowPasteImage(item, e)}
                      onDoubleClick={(e) => {
                        if (shouldHandleRowDoubleClick(e.target)) {
                          setEditingItem(item);
                          setIsFormModalOpen(true);
                        }
                      }}
                      title="Nhấn đúp vào dòng để chỉnh sửa nhanh"
                      className="group align-top hover:bg-blue-50/40 transition-colors"
                    >
                      {/* 1. STT & Mã LK */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-[11px] text-slate-400">
                          #{idx + 1}
                        </div>
                        <div className="mt-0.5 inline-block px-1.5 py-0.5 text-xs font-mono font-bold text-slate-800 bg-slate-100 border border-slate-200 rounded">
                          {item.partCode}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 whitespace-normal">
                          {item.category}
                        </div>
                      </td>

                      {/* 2. Tên linh kiện Song ngữ Việt - Trung */}
                      <td className="py-3 px-3 max-w-[245px] whitespace-normal break-words">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
                            setIsFormModalOpen(true);
                          }}
                          title="Nhấn để chỉnh sửa linh kiện"
                          className="text-left font-bold text-slate-900 hover:text-[#2563EB] hover:underline leading-snug cursor-pointer whitespace-normal break-words"
                        >
                          {item.name}
                        </button>
                        {item.nameCn && (
                          <div className="mt-1 text-xs text-slate-500 leading-relaxed whitespace-pre-line break-words">
                            {item.nameCn}
                          </div>
                        )}
                        {item.userNote && (
                          <div className="mt-1 text-[11px] text-slate-600 whitespace-pre-line break-words">
                            {item.userNote}
                          </div>
                        )}
                        {item.updatedAt && (
                          <div className="mt-1 text-[11px] font-mono text-slate-400">
                            Cập nhật: {formatDisplayDate(item.updatedAt)}
                          </div>
                        )}
                      </td>

                      {/* 3. Quy cách */}
                      <td className="py-3 px-3 font-mono text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words max-w-[200px]">
                        {item.specCode || '—'}
                      </td>

                      {/* 4. Vị trí lưu kho */}
                      <td className="py-3 px-3 text-xs text-slate-700 max-w-[170px] whitespace-normal break-words">
                        {item.location ? (
                          <span className="inline-flex items-start gap-1">
                            <MapPin
                              className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span className="break-words">{item.location}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* 5. Tồn thực tế */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-sm font-bold text-slate-900">
                          {item.quantity} {normalizeMaterialUnit(item.unit)}
                        </div>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 text-[11px] font-semibold border rounded ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      {/* 6. Định mức tối thiểu */}
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-600 whitespace-nowrap">
                        {item.minStock} {normalizeMaterialUnit(item.unit)}
                      </td>

                      {/* 7. Link mua bổ sung */}
                      <td className="py-3.5 px-3 text-center">
                        {safeSupplierLink ? (
                          <div className="inline-flex items-center justify-center gap-1">
                            <a
                              href={safeSupplierLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={safeSupplierLink}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 hover:bg-purple-100 rounded-md transition-colors whitespace-nowrap"
                            >
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              <span>Link</span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyUrl(item.id, safeSupplierLink)
                              }
                              title="Sao chép đường dẫn mua hàng"
                              aria-label={`Sao chép link mua hàng của ${item.name}`}
                              className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 border border-slate-200 rounded-md transition-colors cursor-pointer"
                            >
                              {copiedLinkId === item.id ? (
                                <Check
                                  className="w-3.5 h-3.5 text-emerald-600"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      {/* 8. Hình ảnh */}
                      <td className="py-2.5 px-3 text-center">
                        {isUploadingThisRow ? (
                          <div className="inline-flex flex-col items-center justify-center w-16 h-14 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 gap-1">
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            <span className="text-[9px] font-semibold">Lên Drive...</span>
                          </div>
                        ) : imgSrc && !isImgBroken ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenImageLightbox(item)}
                              title="Bấm để xem ảnh phóng to (hoặc Ctrl+V trên dòng để thay ảnh)"
                              aria-label={`Xem ảnh phóng to của ${item.name}`}
                              className="group relative inline-flex w-14 h-14 rounded-lg border border-slate-200 overflow-hidden bg-slate-50 cursor-pointer"
                            >
                              <img
                                src={imgSrc}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const el = e.currentTarget;
                                  if (itemDriveId && !el.dataset.fallbackTried) {
                                    el.dataset.fallbackTried = '1';
                                    el.src =
                                      getGoogleDriveDirectImageUrl(itemDriveId);
                                    return;
                                  }
                                  setBrokenImages((prev) => ({
                                    ...prev,
                                    [item.id]: true,
                                  }));
                                }}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                <ZoomIn
                                  className="w-4 h-4 text-white"
                                  aria-hidden="true"
                                />
                              </span>
                            </button>
                            {isDriveImg && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold bg-emerald-600 text-white rounded-sm">
                                Drive
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-1">
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.currentTarget.focus();
                                setActivePasteRowId(item.id);
                              }}
                              onBlur={() =>
                                setActivePasteRowId((cur) =>
                                  cur === item.id ? null : cur
                                )
                              }
                              title="Bấm vào ô này rồi nhấn Ctrl+V để dán ảnh lên Google Drive"
                              className={`w-16 h-11 rounded-lg border border-dashed flex flex-col items-center justify-center text-[10px] cursor-pointer transition-colors outline-none ${
                                isPasteActive
                                  ? 'border-blue-600 bg-blue-50 text-blue-700 ring-2 ring-blue-600/20 font-semibold'
                                  : 'border-slate-300 bg-slate-50 text-slate-400 hover:border-blue-400 hover:text-blue-600'
                              }`}
                            >
                              <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="text-[9px] mt-0.5">
                                {isPasteActive ? 'Nhấn Ctrl+V' : 'Ctrl+V'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <label className="text-[10px] font-medium text-blue-600 hover:text-blue-800 hover:underline cursor-pointer">
                                Chọn ảnh
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => void handleRowFileSelected(item, e)}
                                />
                              </label>
                              <label
                                title="Chụp ảnh linh kiện bằng Camera sau"
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 lg:font-medium lg:text-slate-500 hover:text-emerald-800 hover:underline cursor-pointer"
                              >
                                <Camera className="w-3 h-3" aria-hidden="true" />
                                <span>Chụp ảnh</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  className="hidden"
                                  onChange={(e) =>
                                    void handleRowFileSelected(item, e, true)
                                  }
                                />
                              </label>
                            </div>
                          </div>
                        )}
                      </td>

                      {/* 9. Thao tác nhanh */}
                      <td className="sticky right-0 z-10 bg-white group-hover:bg-[#f0f7ff] transition-colors py-3 px-2.5 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setStockModalState({ item, direction: 'in' })
                                }
                                title="Nhập kho"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md cursor-pointer whitespace-nowrap shrink-0"
                              >
                                <ArrowDownCircle
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>+ Nhập</span>
                              </button>

                              <button
                                type="button"
                                disabled={item.quantity <= 0}
                                onClick={() =>
                                  setStockModalState({ item, direction: 'out' })
                                }
                                title="Xuất kho"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-md cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                              >
                                <ArrowUpCircle
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span>- Xuất</span>
                              </button>
                            </div>

                            <div className="inline-flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingItem(item);
                                  setIsFormModalOpen(true);
                                }}
                                aria-label={`Sửa linh kiện "${item.name}"`}
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                onClick={() => setDeletingItem(item)}
                                aria-label={`Xóa linh kiện "${item.name}"`}
                                className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {needsReorder && (
                            <button
                              type="button"
                              onClick={() => setPushModalItem(item)}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md cursor-pointer whitespace-nowrap"
                            >
                              <ShoppingCart
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Đẩy cần mua</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ResponsiveTableScrollContainer>

          {/* Mobile Card View (< 768px) */}
          <div className="md:hidden space-y-3">
            {filteredItems.map((item, idx) => {
              const badge = getStockStatusBadge(item);
              const safeSupplierLink = sanitizeSafeHttpUrl(item.supplierLink);
              const imgSrc = resolveSpareImageSrc(item.imageUrl);
              const isDriveImg = isGoogleDriveImageUrl(item.imageUrl);
              const itemDriveId = extractGoogleDriveFileId(item.imageUrl);
              const isImgBroken = Boolean(brokenImages[item.id]);
              const needsReorder =
                item.stockStatus === 'low' || item.stockStatus === 'out';
              const unitLabel = normalizeMaterialUnit(item.unit);

              return (
                <article
                  key={item.id}
                  data-testid={`spare-card-${item.id}`}
                  onPaste={(e) => handleRowPasteImage(item, e)}
                  className={`rounded-2xl bg-white border shadow-xs p-4 space-y-3 ${
                    item.stockStatus === 'out'
                      ? 'border-red-300 ring-1 ring-red-100'
                      : item.stockStatus === 'low'
                      ? 'border-amber-300'
                      : 'border-slate-200/90'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {imgSrc && !isImgBroken ? (
                        <div className="flex flex-col items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenImageLightbox(item)}
                            className="w-16 h-16 rounded-xl border border-slate-200 overflow-hidden bg-slate-50 cursor-pointer"
                          >
                            <img
                              src={imgSrc}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const el = e.currentTarget;
                                if (itemDriveId && !el.dataset.fallbackTried) {
                                  el.dataset.fallbackTried = '1';
                                  el.src =
                                    getGoogleDriveDirectImageUrl(itemDriveId);
                                  return;
                                }
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [item.id]: true,
                                }));
                              }}
                              className="w-full h-full object-cover"
                            />
                          </button>
                          {isDriveImg && (
                            <span className="px-1.5 py-0.5 text-[9px] font-bold bg-emerald-600 text-white rounded-sm">
                              Drive
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 shrink-0">
                          <label className="w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-[10px] text-slate-400 cursor-pointer">
                            {uploadingImageRowId === item.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                            ) : (
                              <>
                                <ImagePlus className="w-4 h-4" />
                                <span className="text-[9px] mt-0.5">Chọn ảnh</span>
                              </>
                            )}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => void handleRowFileSelected(item, e)}
                            />
                          </label>
                          <label className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[10px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs cursor-pointer">
                            <Camera className="w-3 h-3" aria-hidden="true" />
                            <span>Chụp</span>
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              onChange={(e) =>
                                void handleRowFileSelected(item, e, true)
                              }
                            />
                          </label>
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-mono text-[11px] text-slate-400">
                            #{idx + 1}
                          </span>
                          <span className="font-mono font-bold px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded-md text-slate-800 text-[11px]">
                            {item.partCode}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold border rounded-md ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-[15px] font-bold text-slate-900 leading-snug break-words">
                          {item.name}
                        </h3>
                        {item.nameCn && (
                          <p className="text-xs text-slate-500 mt-0.5 whitespace-pre-line break-words">
                            {item.nameCn}
                          </p>
                        )}
                        {item.specCode && (
                          <p className="text-xs font-mono text-slate-600 mt-1 whitespace-pre-line break-words">
                            {item.specCode}
                          </p>
                        )}
                        {item.updatedAt && (
                          <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                            Cập nhật: {formatDisplayDate(item.updatedAt)}
                          </p>
                        )}
                      </div>
                    </div>

                    {(canUpdate || canDelete) && (
                      <div className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-1">
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(item);
                              setIsFormModalOpen(true);
                            }}
                            aria-label={`Sửa linh kiện "${item.name}"`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-xl cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeletingItem(item)}
                            aria-label={`Xóa linh kiện "${item.name}"`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-xl cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Highlighted Stock & Shelf Location */}
                  <div className="grid grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                    <div>
                      <span className="text-[11px] font-medium text-slate-500 block">
                        Tồn thực tế
                      </span>
                      <div className="mt-0.5 flex items-baseline gap-1.5">
                        <strong
                          className={`text-xl font-extrabold font-mono tabular-nums ${
                            item.stockStatus === 'out'
                              ? 'text-red-700'
                              : item.stockStatus === 'low'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {item.quantity}
                        </strong>
                        <span className="text-xs font-mono font-semibold text-slate-600">
                          {unitLabel}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        Min: {item.minStock} {unitLabel}
                      </span>
                    </div>

                    <div className="border-l border-slate-200 pl-2.5 flex flex-col justify-center">
                      <span className="text-[11px] font-medium text-slate-500 inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-blue-600 shrink-0" aria-hidden="true" />
                        <span>Vị trí kệ / tủ</span>
                      </span>
                      <span className="mt-1 text-sm font-bold text-slate-900 break-words">
                        {item.location || 'Chưa gắn vị trí'}
                      </span>
                    </div>
                  </div>

                  {/* Primary Thumb-Friendly + Nhập / - Xuất Bar */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!canUpdate}
                      onClick={() =>
                        canUpdate &&
                        setStockModalState({ item, direction: 'in' })
                      }
                      className="min-h-[44px] px-3 py-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 active:bg-emerald-200/70 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                    >
                      <ArrowDownCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>+ Nhập</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canUpdate || item.quantity <= 0}
                      onClick={() =>
                        canUpdate &&
                        setStockModalState({ item, direction: 'out' })
                      }
                      className="min-h-[44px] px-3 py-2 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 active:bg-amber-200/70 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                    >
                      <ArrowUpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>- Xuất</span>
                    </button>
                  </div>

                  {(needsReorder || safeSupplierLink) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {needsReorder && canUpdate && (
                        <button
                          type="button"
                          onClick={() => setPushModalItem(item)}
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl cursor-pointer"
                        >
                          <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                          <span>Đẩy cần mua</span>
                        </button>
                      )}
                      {safeSupplierLink && (
                        <a
                          href={safeSupplierLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-xl"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span>Link mua</span>
                        </a>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Add / Edit Spare Part Modal */}
      <SparePartFormModal
        isOpen={isFormModalOpen}
        editingItem={editingItem}
        existingItems={spareItems}
        purchaseMaterials={purchaseMaterials}
        onOpenMaterialPicker={() => {
          setIsFormModalOpen(false);
          setIsMaterialPickerOpen(true);
        }}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingItem(null);
        }}
        onSave={async (payload, existingId) => {
          await onSaveSparePart(payload, existingId);
          setIsFormModalOpen(false);
          setEditingItem(null);
        }}
        onOpenDriveWebhookModal={onOpenDriveWebhookModal}
      />

      {/* Select Materials from General Catalog Modal */}
      <SparePartMaterialPickerModal
        isOpen={isMaterialPickerOpen}
        materials={purchaseMaterials}
        existingSpareParts={rawItems}
        machines={machines}
        onClose={() => setIsMaterialPickerOpen(false)}
        onConfirm={async (selections, options) => {
          if (onBatchAddMaterialsToSpareParts) {
            await onBatchAddMaterialsToSpareParts(selections, options);
          }
          setIsMaterialPickerOpen(false);
        }}
      />

      {/* Fast Stock In/Out Modal */}
      <SparePartStockModal
        isOpen={Boolean(stockModalState)}
        item={stockModalState?.item ?? null}
        direction={stockModalState?.direction ?? 'in'}
        machines={machines}
        currentUser={currentUser}
        onClose={() => setStockModalState(null)}
        onConfirm={onAdjustStock}
      />

      {/* Push to Purchase List Modal */}
      <PushToPurchaseModal
        item={pushModalItem}
        machines={machines}
        onClose={() => setPushModalItem(null)}
        onConfirm={onPushToPurchase}
      />

      {/* Excel Batch Import Preview Modal */}
      <SparePartExcelImportModal
        isOpen={isExcelPreviewOpen}
        fileName={excelFileName}
        parsedResult={parsedExcel}
        onOpenDriveWebhookModal={onOpenDriveWebhookModal}
        onClose={() => {
          setIsExcelPreviewOpen(false);
          setParsedExcel(null);
        }}
        onConfirmImport={async (importedItems) => {
          await onImportExcelBatch(importedItems);
          setIsExcelPreviewOpen(false);
          setParsedExcel(null);
        }}
      />

      {/* Delete Confirmation Modal */}
      {deletingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sp-delete-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h2
                id="sp-delete-title"
                className="text-base font-bold text-slate-900"
              >
                Xác nhận xóa linh kiện dự phòng
              </h2>
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                aria-label="Đóng xác nhận xóa linh kiện"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-6 space-y-2">
              <p className="text-sm text-slate-700">
                Bạn có chắc chắn muốn xóa linh kiện này khỏi Tồn kho dự phòng?
              </p>
              <p className="text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <span className="font-mono text-slate-600 mr-1.5">
                  [{deletingItem.partCode}]
                </span>
                {deletingItem.name}
                {deletingItem.specCode ? ` (${deletingItem.specCode})` : ''}
              </p>
            </div>
            <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  void onDeleteSparePart(deletingItem.id);
                  setDeletingItem(null);
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
