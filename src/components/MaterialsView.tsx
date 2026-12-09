import { ChangeEvent, ClipboardEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  Camera,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShoppingCart,
  Sparkles,
  Trash2,
  Truck,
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
import {
  AuditLogErrorState,
  MATERIALS_SETUP_SQL,
} from '../services/supabaseSync';
import {
  AttachmentItem,
  MATERIAL_STATUSES,
  MachineProject,
  MaterialFilter,
  MaterialItem,
  MaterialStatus,
  TeamMember,
} from '../types/workplan';
import { hasPermission } from '../utils/rbac';
import { isImageFile } from '../utils/imageCompressor';
import { findMachineForRecord, normalizeMachineName } from '../utils/machines';
import {
  ParsedMaterialExcelResult,
  downloadSampleMaterialsExcel,
  normalizeMaterialUnit,
  parseMaterialsExcelBufferWithImages,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import { computeMaterialStats, filterMaterials } from '../utils/operations';
import {
  SPARE_PART_CATEGORIES,
  SparePartCategory,
  generateNextSparePartCode,
  normalizeSparePartCategory,
  toSparePartViewItem,
} from '../utils/spareParts';
import { formatDateVi, getTodayIsoDate } from '../utils/workplan';
import { MaterialPurchaseRequestModal } from './MaterialPurchaseRequestModal';
import {
  MaterialExcelImportMode,
  MaterialsExcelImportModal,
} from './MaterialsExcelImportModal';
import {
  MaterialQuantityAdjustmentPayload,
  MaterialQuantityDirection,
  MaterialStockModal,
} from './MaterialStockModal';
import {
  ResponsiveTableScrollContainer,
  shouldHandleRowDoubleClick,
} from './ResponsiveTableScrollContainer';

export interface AddToSparePartsInput {
  partCode: string;
  location: string;
  category: SparePartCategory;
  minStock: number;
  addQuantity: number;
  userNote?: string;
}

interface MaterialsViewProps {
  items: MaterialItem[];
  existingSpareParts?: MaterialItem[];
  machines: MachineProject[];
  materialError?: AuditLogErrorState | null;
  isNormalizingPcs?: boolean;
  onDismissError?: () => void;
  onNormalizePcsUnits?: () => Promise<boolean | void>;
  onOpenAddModal: () => void;
  onEditItem: (item: MaterialItem) => void;
  onStatusChange: (id: string, status: MaterialStatus) => void;
  onAdjustQuantity?: (payload: MaterialQuantityAdjustmentPayload) => Promise<void>;
  onAddToSpareParts?: (
    item: MaterialItem,
    input: AddToSparePartsInput
  ) => Promise<void>;
  onUpdateItemImage: (item: MaterialItem, nextImageUrl: string) => Promise<void>;
  onDeleteItem: (id: string) => void;
  onImportExcelBatch: (
    items: MaterialItem[],
    mode?: MaterialExcelImportMode
  ) => Promise<void>;
  onOpenMachineDetail: (machine: MachineProject) => void;
  onOpenDriveWebhookModal?: () => void;
  onPreviewImages: (images: AttachmentItem[], initialIndex: number) => void;
  onExportPurchaseRequest?: (info: {
    requestNo: string;
    itemCount: number;
    totalQuantity: number;
    filename: string;
  }) => void;
  currentUser?: TeamMember | null;
}

function getMaterialStatusStyle(
  status: MaterialStatus,
  selected: boolean
): string {
  if (!selected) {
    return 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-transparent';
  }
  if (status === 'Đã về kho') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold';
  }
  if (status === 'Đã đặt') {
    return 'bg-blue-50 text-blue-800 border-blue-200 font-semibold';
  }
  return 'bg-amber-50 text-amber-800 border-amber-200 font-semibold';
}

function resolveMaterialImageSrc(raw?: string): string {
  if (!raw) return '';
  const safe = sanitizeSafeHttpUrl(raw);
  if (!safe) return '';
  if (/lh3\.googleusercontent\.com\/d\//i.test(safe)) return safe;
  const driveId = extractGoogleDriveFileId(safe);
  return driveId ? getGoogleDriveDirectImageUrl(driveId) : safe;
}

export function MaterialsView({
  items,
  existingSpareParts = [],
  machines,
  materialError = null,
  isNormalizingPcs = false,
  currentUser,
  onDismissError,
  onNormalizePcsUnits,
  onOpenAddModal,
  onEditItem,
  onStatusChange,
  onAdjustQuantity,
  onAddToSpareParts,
  onUpdateItemImage,
  onDeleteItem,
  onImportExcelBatch,
  onOpenMachineDetail,
  onOpenDriveWebhookModal,
  onPreviewImages,
  onExportPurchaseRequest,
}: MaterialsViewProps) {
  const canCreate = hasPermission(currentUser, 'materials', 'create');
  const canUpdate = hasPermission(currentUser, 'materials', 'update');
  const canDelete = hasPermission(currentUser, 'materials', 'delete');
  const canExport = hasPermission(currentUser, 'materials', 'export');

  const [filter, setFilter] = useState<MaterialFilter>({
    status: 'all',
    machineId: 'all',
    search: '',
  });
  const [deletingItem, setDeletingItem] = useState<MaterialItem | null>(null);
  const [qtyModalState, setQtyModalState] = useState<{
    item: MaterialItem;
    direction: MaterialQuantityDirection;
  } | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [driveWebhookUrl, setDriveWebhookUrl] = useState(() =>
    getGoogleDriveWebhookUrl()
  );
  const [uploadingImageRowId, setUploadingImageRowId] = useState<string | null>(null);
  const [activePasteRowId, setActivePasteRowId] = useState<string | null>(null);
  const [inlineImageNotice, setInlineImageNotice] = useState<{
    message: string;
    isError?: boolean;
    needsWebhook?: boolean;
  } | null>(null);

  // Excel import states
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [isParsingExcel, setIsParsingExcel] = useState(false);
  const [excelParseError, setExcelParseError] = useState<string | null>(null);
  const [excelFileName, setExcelFileName] = useState('');
  const [parsedExcel, setParsedExcel] =
    useState<ParsedMaterialExcelResult | null>(null);
  const [isExcelPreviewOpen, setIsExcelPreviewOpen] = useState(false);
  const [pendingImportMode, setPendingImportMode] =
    useState<MaterialExcelImportMode>('merge');
  const [isPurchaseRequestOpen, setIsPurchaseRequestOpen] = useState(false);
  const [isQuantitySqlModalOpen, setIsQuantitySqlModalOpen] = useState(false);
  const [spareTransferItem, setSpareTransferItem] =
    useState<MaterialItem | null>(null);
  const [transferPartCode, setTransferPartCode] = useState('');
  const [transferLocation, setTransferLocation] = useState('');
  const [transferCategory, setTransferCategory] =
    useState<SparePartCategory>('Linh kiện chung');
  const [transferMinStock, setTransferMinStock] = useState('2');
  const [transferQty, setTransferQty] = useState('1');
  const [transferNote, setTransferNote] = useState('');
  const [isTransferringSpare, setIsTransferringSpare] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);

  const spareViews = useMemo(
    () => existingSpareParts.map((sp, idx) => toSparePartViewItem(sp, idx)),
    [existingSpareParts]
  );

  const openTransferToSpareModal = (item: MaterialItem) => {
    const normName = item.name.trim().toLowerCase().replace(/\s+/g, ' ');
    const normSpec = (item.specCode || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const matched = spareViews.find(
      (sp) =>
        `${sp.name.trim().toLowerCase().replace(/\s+/g, ' ')}||${sp.specCode
          .trim()
          .toLowerCase()
          .replace(/\s+/g, ' ')}` === `${normName}||${normSpec}`
    );

    setSpareTransferItem(item);
    setTransferPartCode(
      matched ? matched.partCode : generateNextSparePartCode(spareViews)
    );
    setTransferLocation(matched ? matched.location : '');
    setTransferCategory(
      matched
        ? matched.category
        : normalizeSparePartCategory(`${item.name} ${item.specCode}`)
    );
    setTransferMinStock(matched ? String(matched.minStock) : '2');
    setTransferQty(String(item.quantity > 0 ? item.quantity : 1));
    setTransferNote(
      matched
        ? matched.userNote
        : item.projectName
        ? `Nhập từ đơn: ${item.projectName}`
        : ''
    );
    setTransferError(null);
    setIsTransferringSpare(false);
  };

  const handleSubmitTransferToSpare = async (e: FormEvent) => {
    e.preventDefault();
    if (!spareTransferItem || !onAddToSpareParts) return;
    const qtyNum = Number(transferQty);
    const minNum = Number(transferMinStock);
    if (!transferPartCode.trim()) {
      setTransferError('Vui lòng nhập mã linh kiện dự phòng.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setTransferError('Số lượng cộng vào tồn kho phải lớn hơn 0.');
      return;
    }
    if (!Number.isFinite(minNum) || minNum < 0) {
      setTransferError('Định mức tối thiểu phải >= 0.');
      return;
    }

    setTransferError(null);
    setIsTransferringSpare(true);
    try {
      await onAddToSpareParts(spareTransferItem, {
        partCode: transferPartCode.trim(),
        location: transferLocation.trim(),
        category: transferCategory,
        minStock: Math.round(minNum * 100) / 100,
        addQuantity: Math.round(qtyNum * 100) / 100,
        userNote: transferNote.trim(),
      });
      setSpareTransferItem(null);
    } catch (err) {
      setTransferError(
        err instanceof Error
          ? err.message
          : 'Không thể cộng vật tư vào Tồn kho dự phòng.'
      );
    } finally {
      setIsTransferringSpare(false);
    }
  };

  const isQuantityNumericError = Boolean(
    materialError &&
      (materialError.code?.toUpperCase() === '22P02' ||
        /invalid input syntax for type numeric/i.test(
          `${materialError.message || ''} ${materialError.details || ''}`
        ))
  );

  useEffect(() => {
    if (isQuantityNumericError) {
      setIsQuantitySqlModalOpen(true);
    }
  }, [isQuantityNumericError, materialError]);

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

  const unlinkedProjectNames = useMemo(() => {
    const machineNames = new Set(
      machines.map((m) => normalizeMachineName(m.name))
    );
    const extra = new Set<string>();
    for (const item of items) {
      if (
        item.projectName.trim() &&
        !item.machineId &&
        !machineNames.has(normalizeMachineName(item.projectName))
      ) {
        extra.add(item.projectName.trim());
      }
    }
    return Array.from(extra).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [items, machines]);

  const stats = useMemo(() => computeMaterialStats(items), [items]);
  const filteredItems = useMemo(
    () => filterMaterials(items, filter, machines),
    [items, filter, machines]
  );

  const lightboxGallery = useMemo(() => {
    const gallery: AttachmentItem[] = [];
    const indexByItemId = new Map<string, number>();
    const today = getTodayIsoDate();

    for (const item of filteredItems) {
      const src = resolveMaterialImageSrc(item.imageUrl);
      if (!src) continue;
      indexByItemId.set(item.id, gallery.length);
      gallery.push({
        id: `mat-img-${item.id}`,
        name: item.nameCn ? `${item.name} (${item.nameCn})` : item.name,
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
    filter.machineId !== 'all' ||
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

  const handleCopyMaterialsSql = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(MATERIALS_SETUP_SQL);
      } else {
        throw new Error('Clipboard unavailable');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = MATERIALS_SETUP_SQL;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 2500);
  };

  const handleExcelFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExcelParseError(null);
    setIsParsingExcel(true);
    try {
      const buffer = await file.arrayBuffer();
      const result = await parseMaterialsExcelBufferWithImages(buffer);
      setExcelFileName(file.name);
      setParsedExcel(result);
      setIsExcelPreviewOpen(true);
    } catch (err) {
      setExcelParseError(
        err instanceof Error
          ? err.message
          : 'Không thể đọc file Excel. Vui lòng kiểm tra lại định dạng .xlsx / .xls.'
      );
    } finally {
      setIsParsingExcel(false);
    }
  };

  const uploadInlineImageForItem = async (
    item: MaterialItem,
    file: File,
    isCameraCapture = false
  ) => {
    if (!isImageFile(file.name, file.type)) {
      setInlineImageNotice({
        isError: true,
        message: 'Tệp vừa dán/chọn không phải hình ảnh hợp lệ (PNG, JPG, WEBP...).',
      });
      return;
    }

    if (!getGoogleDriveWebhookUrl()) {
      setInlineImageNotice({
        isError: true,
        needsWebhook: true,
        message: `Chưa cấu hình Google Apps Script Webhook URL. Vui lòng cài đặt Drive Webhook để tải ảnh lên thư mục ${MATERIAL_DRIVE_SUBFOLDER_NAME} (hệ thống tuyệt đối không lưu Base64 vào Supabase).`,
      });
      return;
    }

    const preparedFile = isCameraCapture
      ? createCameraCaptureFiles([file])[0]
      : file;

    setUploadingImageRowId(item.id);
    setInlineImageNotice(
      isCameraCapture
        ? {
            isError: false,
            message: 'Đang tải ảnh chụp lên Google Drive...',
          }
        : null
    );

    try {
      const uploaded = await uploadMaterialImageToDrive(preparedFile, {
        fileName: preparedFile.name,
        isCameraCapture,
        onProgress: isCameraCapture
          ? (msg) => setInlineImageNotice({ isError: false, message: msg })
          : undefined,
      });
      await onUpdateItemImage(item, uploaded.directImageUrl);
      setBrokenImages((prev) => {
        if (!prev[item.id]) return prev;
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      setActivePasteRowId(null);
      setInlineImageNotice({
        isError: false,
        message: isCameraCapture
          ? `✓ Đã tải ảnh chụp (${preparedFile.name}) lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME}) và cập nhật cho "${item.name}".`
          : `✓ Đã tải ảnh lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME}) và cập nhật cho "${item.name}".`,
      });
    } catch (err) {
      setInlineImageNotice({
        isError: true,
        message: `Lỗi tải ảnh lên Google Drive: ${
          err instanceof Error ? err.message : String(err)
        } — Không lưu dữ liệu Base64 vào Supabase.`,
      });
    } finally {
      setUploadingImageRowId(null);
    }
  };

  const handleRowFileSelected = async (
    item: MaterialItem,
    e: ChangeEvent<HTMLInputElement>,
    isCameraCapture = false
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadInlineImageForItem(item, file, isCameraCapture);
  };

  const handleRowPasteImage = (
    item: MaterialItem,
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
      `vat-tu-${item.id}-${Date.now()}.${ext}`,
      { type: blob.type || 'image/png' }
    );
    void uploadInlineImageForItem(item, namedFile);
  };

  const handleOpenImageLightbox = (item: MaterialItem) => {
    const idx = lightboxGallery.indexByItemId.get(item.id);
    if (idx === undefined) return;
    onPreviewImages(lightboxGallery.gallery, idx);
  };

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5 text-blue-700" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Danh mục Vật tư & Linh kiện (Song ngữ Việt - Trung)
            </h2>
            <p className="text-xs text-slate-500">
              Nhập Excel (.xlsx) bóc tách ảnh tự động, hoặc bấm vào ô Hình ảnh rồi <kbd className="px-1 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10px] font-mono">Ctrl+V</kbd> để đẩy lên Google Drive ({MATERIAL_DRIVE_SUBFOLDER_NAME})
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
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-lg cursor-pointer ${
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
            onClick={() => void downloadSampleMaterialsExcel()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>Tải file mẫu Excel</span>
          </button>

          {canCreate && (
            <button
              type="button"
              disabled={isParsingExcel}
              onClick={() => {
                setPendingImportMode('merge');
                excelInputRef.current?.click();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {isParsingExcel ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" aria-hidden="true" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              )}
              <span>
                {isParsingExcel ? 'Đang đọc Excel & ảnh...' : 'Nhập từ Excel (.xlsx)'}
              </span>
            </button>
          )}

          {canUpdate && items.length > 0 && (
            <button
              type="button"
              disabled={isParsingExcel}
              onClick={() => {
                setPendingImportMode('overwrite_links');
                excelInputRef.current?.click();
              }}
              title="Đọc lại file Excel và chỉ cập nhật đè cột Link mua hàng (supplier_link) vào các dòng vật tư hiện có mà không tạo dòng trùng"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-purple-800 bg-purple-50 border border-purple-300 hover:bg-purple-100 rounded-lg cursor-pointer disabled:opacity-60"
            >
              <Link2 className="w-3.5 h-3.5 text-purple-700" aria-hidden="true" />
              <span>Cập nhật đè Link Excel</span>
            </button>
          )}

          {canUpdate && onNormalizePcsUnits && (
            <button
              type="button"
              disabled={items.length === 0 || isNormalizingPcs}
              onClick={() => void onNormalizePcsUnits()}
              title="Quét toàn bộ vật tư hiện có, đổi đơn vị 'cái' hoặc số thuần túy thành '... PCS' (giữ nguyên SET, m, bộ...) và cập nhật lên Supabase"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {isNormalizingPcs ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
              )}
              <span>
                {isNormalizingPcs ? 'Đang chuẩn hóa PCS...' : 'Chuẩn hóa đơn vị PCS'}
              </span>
            </button>
          )}

          {canExport && (
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => setIsPurchaseRequestOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-300 hover:bg-indigo-100 rounded-lg cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
              <span>Tạo phiếu đề nghị & Xuất Excel</span>
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>+ Thêm vật tư</span>
            </button>
          )}
        </div>
      </section>

      {inlineImageNotice && (
        <div
          role="alert"
          className={`rounded-xl px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 border ${
            inlineImageNotice.isError
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {inlineImageNotice.isError ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>{inlineImageNotice.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {inlineImageNotice.needsWebhook && onOpenDriveWebhookModal && (
              <button
                type="button"
                onClick={onOpenDriveWebhookModal}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
              >
                Cấu hình Drive Webhook
              </button>
            )}
            <button
              type="button"
              onClick={() => setInlineImageNotice(null)}
              aria-label="Đóng thông báo tải ảnh"
              className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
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
            className="p-1 text-red-500 hover:text-red-800 cursor-pointer"
            aria-label="Đóng lỗi đọc Excel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {materialError && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3.5 text-xs text-amber-950 space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1.5 min-w-0">
                <div className="font-semibold">{materialError.summary}</div>
                <div className="font-mono text-[11px] bg-white/80 border border-amber-200 rounded-lg px-3 py-1.5 text-slate-800 break-words">
                  error.code: {materialError.code || '(không có)'} | error.message:{' '}
                  {materialError.message || '(không có)'}
                  {materialError.details ? ` | error.details: ${materialError.details}` : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isQuantityNumericError && (
                <button
                  type="button"
                  onClick={() => setIsQuantitySqlModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-400 hover:bg-amber-100 rounded-lg cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Mở hướng dẫn chuyển TEXT</span>
                </button>
              )}
              {materialError.needsSqlSetup && (
                <button
                  type="button"
                  onClick={() => void handleCopyMaterialsSql()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
                >
                  {copiedSql ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Đã sao chép lệnh SQL</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Sao chép lệnh SQL chuẩn</span>
                    </>
                  )}
                </button>
              )}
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
          </div>

          {materialError.needsSqlSetup && (
            <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-48">
              {MATERIALS_SETUP_SQL}
            </pre>
          )}
        </div>
      )}

      {/* 4 Soft Gradient Tiered KPI Cards */}
      <section
        aria-label="Thống kê vật tư và linh kiện"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
      >
        {/* Thẻ 1 – Tổng danh mục */}
        <div className="bg-gradient-to-br from-slate-50 to-indigo-50/70 border border-indigo-200/70 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight">
              Tổng danh mục
            </p>
            <p
              data-testid="materials-total-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 leading-none"
            >
              {stats.total}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-500 font-medium">
              Tổng SL: <span className="font-bold text-slate-700">{stats.totalQuantity}</span>
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-indigo-100/80 border border-indigo-200/60 text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
            <Boxes className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 2 – Cần đặt mua */}
        <div className="bg-gradient-to-br from-amber-50/90 to-orange-50/70 border border-amber-200/80 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-amber-700 leading-tight">
              Cần đặt mua
            </p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-700 leading-none">
              {stats.toOrder}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-amber-600/90 font-medium">
              Chờ xử lý đặt hàng
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-100/80 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0 shadow-xs">
            <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 3 – Đã đặt hàng */}
        <div className="bg-gradient-to-br from-blue-50/90 to-sky-50/80 border border-blue-200/80 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-blue-700 leading-tight">
              Đã đặt hàng
            </p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-blue-700 leading-none">
              {stats.ordered}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-blue-600/90 font-medium">
              Đang chờ giao về kho
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-blue-100/80 border border-blue-200/70 text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
            <Truck className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>

        {/* Thẻ 4 – Đã về kho */}
        <div className="bg-gradient-to-br from-emerald-50/90 to-teal-50/70 border border-emerald-200/80 rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-emerald-700 leading-tight">
              Đã về kho
            </p>
            <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700 leading-none">
              {stats.inStock}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-emerald-600/90 font-medium">
              Sẵn sàng lắp ráp
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-100/80 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0 shadow-xs">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="Bộ lọc vật tư và linh kiện"
        className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Lọc theo trạng thái vật tư"
            className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
          >
            {(['all', ...MATERIAL_STATUSES] as const).map((st) => {
              const active = filter.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter((prev) => ({ ...prev, status: st }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'Tất cả' : st}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="mat-filter-project"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Máy / Dự án:
            </label>
            <select
              id="mat-filter-project"
              value={filter.machineId}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, machineId: e.target.value }))
              }
              className="h-9 max-w-[240px] px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="all">Tất cả máy / dự án</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
              {unlinkedProjectNames.map((proj) => (
                <option key={proj} value={`name:${proj}`}>
                  {proj}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm kiếm vật tư, tên tiếng Trung, quy cách"
              placeholder="Tìm tên Việt/Trung, quy cách..."
              value={filter.search}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, search: e.target.value }))
              }
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            Hiển thị {filteredItems.length}/{items.length}
          </span>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() =>
                setFilter({ status: 'all', machineId: 'all', search: '' })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>
      </section>

      {/* Table / Empty State */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg px-6 py-14 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            {items.length > 0
              ? 'Không tìm thấy vật tư phù hợp'
              : 'Chưa có vật tư / linh kiện nào'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            {items.length > 0
              ? 'Thử thay đổi trạng thái, dự án áp dụng hoặc từ khóa tìm kiếm.'
              : 'Nhập nhanh từ file Excel Đề nghị mua hàng (.xlsx) hoặc thêm thủ công thiết bị, cảm biến cho dự án.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {items.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setFilter({ status: 'all', machineId: 'all', search: '' })
                }
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            ) : canCreate ? (
              <>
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
                  onClick={onOpenAddModal}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Thêm vật tư đầu tiên</span>
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="md:bg-white md:border md:border-slate-200/80 md:rounded-xl md:shadow-sm md:overflow-hidden">
          {/* Desktop Table */}
          <ResponsiveTableScrollContainer>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200/90 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  <th scope="col" className="py-3 px-2.5 text-center w-11">
                    STT
                  </th>
                  <th scope="col" className="py-3 px-3 min-w-[185px] max-w-[250px]">
                    Tên hàng (Việt - Trung)
                  </th>
                  <th scope="col" className="py-3 px-3 min-w-[150px] max-w-[210px]">
                    Quy cách (Specs)
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-3 text-right w-24 whitespace-nowrap"
                  >
                    SL &amp; Đơn vị
                  </th>
                  <th scope="col" className="py-3 px-2.5 text-center w-28 whitespace-nowrap">
                    Nhà CC / Link
                  </th>
                  <th scope="col" className="py-3 px-2.5 text-center w-24 whitespace-nowrap">
                    Hình ảnh
                  </th>
                  <th scope="col" className="py-3 px-2.5 w-36">
                    Trạng thái
                  </th>
                  <th scope="col" className="py-3 px-3 min-w-[160px] max-w-[240px]">
                    Ghi chú
                  </th>
                  <th
                    scope="col"
                    className="sticky right-0 z-20 bg-slate-100 py-3 px-2.5 text-right w-[78px] whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80"
                  >
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {filteredItems.map((item, idx) => {
                  const linkedMachine = findMachineForRecord(
                    machines,
                    item.machineId,
                    item.projectName
                  );
                  const safeSupplierLink = sanitizeSafeHttpUrl(item.supplierLink);
                  const imgSrc = resolveMaterialImageSrc(item.imageUrl);
                  const isDriveImg = isGoogleDriveImageUrl(item.imageUrl);
                  const itemDriveId = extractGoogleDriveFileId(item.imageUrl);
                  const isImgBroken = Boolean(brokenImages[item.id]);
                  const isUploadingThisRow = uploadingImageRowId === item.id;
                  const isPasteActive = activePasteRowId === item.id;

                  return (
                    <tr
                      key={item.id}
                      onPaste={(e) => handleRowPasteImage(item, e)}
                      onDoubleClick={(e) => {
                        if (canUpdate && shouldHandleRowDoubleClick(e.target)) {
                          onEditItem(item);
                        }
                      }}
                      title={
                        canUpdate
                          ? 'Nhấn đúp vào dòng để chỉnh sửa nhanh'
                          : undefined
                      }
                      className="group align-top hover:bg-blue-50/40 transition-colors"
                    >
                      <td className="py-3 px-2.5 text-center font-mono tabular-nums text-xs font-semibold text-slate-500">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-3 max-w-[250px] whitespace-normal break-words">
                        {canUpdate ? (
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            title="Nhấn để chỉnh sửa vật tư"
                            className="text-left font-bold text-slate-900 hover:text-[#2563EB] hover:underline leading-snug cursor-pointer whitespace-normal break-words"
                          >
                            {item.name}
                          </button>
                        ) : (
                          <div className="font-bold text-slate-900 leading-snug whitespace-normal break-words">
                            {item.name}
                          </div>
                        )}
                        {item.nameCn && (
                          <div className="mt-1 text-xs text-slate-500 leading-relaxed whitespace-pre-line break-words">
                            {item.nameCn}
                          </div>
                        )}
                        {item.updatedAt && (
                          <div className="mt-1 text-[11px] font-mono text-slate-400">
                            Cập nhật: {formatDateVi(item.updatedAt)}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 font-mono text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words max-w-[210px]">
                        {item.specCode || '—'}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {item.quantity} {normalizeMaterialUnit(item.unit)}
                      </td>

                      <td className="py-3.5 px-3 text-center">
                        {safeSupplierLink ? (
                          <div className="inline-flex items-center justify-center gap-1">
                            <a
                              href={safeSupplierLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={safeSupplierLink}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 hover:bg-purple-100 rounded-md transition-colors"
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
                              title="Bấm để xem ảnh phóng to (hoặc nhấn Ctrl+V trên dòng để thay ảnh)"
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
                                    el.src = getGoogleDriveDirectImageUrl(itemDriveId);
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
                              title="Bấm vào ô này rồi nhấn Ctrl+V để dán ảnh trực tiếp lên Google Drive"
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
                                title="Chụp ảnh vật tư bằng Camera sau"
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

                      <td className="py-2.5 px-3">
                        {!canUpdate ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border font-medium ${getMaterialStatusStyle(
                              item.status,
                              true
                            )}`}
                          >
                            {item.status}
                          </span>
                        ) : (
                          <div
                            role="radiogroup"
                            aria-label={`Trạng thái của ${item.name}`}
                            className="flex flex-col gap-1"
                          >
                            {MATERIAL_STATUSES.map((st) => {
                              const selected = item.status === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  onClick={() => onStatusChange(item.id, st)}
                                  className={`w-full flex items-center gap-1.5 px-2 py-1 text-[11px] rounded border text-left transition-colors cursor-pointer whitespace-nowrap ${getMaterialStatusStyle(
                                    st,
                                    selected
                                  )}`}
                                >
                                  {selected ? (
                                    <Check
                                      className="w-3 h-3 shrink-0"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Circle
                                      className="w-3 h-3 shrink-0 text-slate-300"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>{st}</span>
                                </button>
                              );
                            })}
                            {item.status === 'Đã về kho' && onAddToSpareParts && (
                              <button
                                type="button"
                                onClick={() => openTransferToSpareModal(item)}
                                className="mt-1 w-full inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Archive className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>Cộng vào Tồn kho dự phòng</span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 max-w-[240px] whitespace-normal break-words">
                        <div className="space-y-1 text-xs min-w-0">
                          {linkedMachine ? (
                            <button
                              type="button"
                              onClick={() => onOpenMachineDetail(linkedMachine)}
                              className="text-left text-[#2563EB] hover:text-blue-800 hover:underline cursor-pointer font-semibold block whitespace-normal break-words"
                            >
                              {linkedMachine.name}
                            </button>
                          ) : item.projectName ? (
                            <div className="font-medium text-slate-800 whitespace-normal break-words">
                              {item.projectName}
                            </div>
                          ) : null}

                          <p className="text-slate-600 leading-relaxed whitespace-pre-line break-words">
                            {item.notes || (linkedMachine || item.projectName ? '' : '—')}
                          </p>
                        </div>
                      </td>

                      <td className="sticky right-0 z-10 bg-white group-hover:bg-[#f0f7ff] transition-colors py-3 px-2.5 text-right whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80">
                        {(canUpdate || canDelete) && (
                          <div className="inline-flex items-center justify-end gap-0.5">
                            {canUpdate && (
                              <button
                                type="button"
                                onClick={() => onEditItem(item)}
                                aria-label={`Sửa vật tư "${item.name}"`}
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeletingItem(item)}
                                aria-label={`Xóa vật tư "${item.name}"`}
                                className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        )}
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
              const safeSupplierLink = sanitizeSafeHttpUrl(item.supplierLink);
              const imgSrc = resolveMaterialImageSrc(item.imageUrl);
              const isDriveImg = isGoogleDriveImageUrl(item.imageUrl);
              const itemDriveId = extractGoogleDriveFileId(item.imageUrl);
              const isImgBroken = Boolean(brokenImages[item.id]);
              const unitLabel = normalizeMaterialUnit(item.unit);
              const linkedMachine = findMachineForRecord(
                machines,
                item.machineId,
                item.projectName
              );

              return (
                <article
                  key={item.id}
                  data-testid={`material-card-${item.id}`}
                  onPaste={(e) => handleRowPasteImage(item, e)}
                  className="rounded-2xl bg-white border border-slate-200/90 shadow-xs p-4 space-y-3"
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
                                  el.src = getGoogleDriveDirectImageUrl(itemDriveId);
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
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400">
                          <span>#{idx + 1}</span>
                          {item.updatedAt && (
                            <>
                              <span>·</span>
                              <span>{formatDateVi(item.updatedAt)}</span>
                            </>
                          )}
                        </div>
                        <h3 className="mt-1 text-[15px] font-bold text-slate-900 leading-snug break-words">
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
                      </div>
                    </div>

                    {(canUpdate || canDelete) && (
                      <div className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-1">
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            aria-label={`Sửa vật tư "${item.name}"`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-xl cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeletingItem(item)}
                            aria-label={`Xóa vật tư "${item.name}"`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-xl cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Highlighted Quantity & Project Link */}
                  <div className="grid grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                    <div>
                      <span className="text-[11px] font-medium text-slate-500 block">
                        Số lượng
                      </span>
                      <div className="mt-0.5 flex items-baseline gap-1.5">
                        <strong className="text-xl font-extrabold font-mono tabular-nums text-slate-900">
                          {item.quantity}
                        </strong>
                        <span className="text-xs font-mono font-semibold text-slate-600">
                          {unitLabel}
                        </span>
                      </div>
                    </div>

                    <div className="border-l border-slate-200 pl-2.5 flex flex-col justify-center min-w-0">
                      <span className="text-[11px] font-medium text-slate-500 block">
                        Máy / Dự án
                      </span>
                      {linkedMachine ? (
                        <button
                          type="button"
                          onClick={() => onOpenMachineDetail(linkedMachine)}
                          className="mt-0.5 text-left text-xs font-bold text-[#2563EB] hover:underline truncate cursor-pointer"
                        >
                          {linkedMachine.name}
                        </button>
                      ) : item.projectName ? (
                        <span className="mt-0.5 text-xs font-semibold text-slate-800 truncate">
                          {item.projectName}
                        </span>
                      ) : (
                        <span className="mt-0.5 text-xs text-slate-400">—</span>
                      )}
                    </div>
                  </div>

                  {/* Thumb-Friendly + Nhập / - Xuất Bar */}
                  {onAdjustQuantity && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!canUpdate}
                        onClick={() =>
                          canUpdate &&
                          setQtyModalState({ item, direction: 'in' })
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
                          setQtyModalState({ item, direction: 'out' })
                        }
                        className="min-h-[44px] px-3 py-2 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 active:bg-amber-200/70 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                      >
                        <ArrowUpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>- Xuất</span>
                      </button>
                    </div>
                  )}

                  {/* Quick Status Selector */}
                  {!canUpdate ? (
                    <div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border font-semibold ${getMaterialStatusStyle(
                          item.status,
                          true
                        )}`}
                      >
                        {item.status}
                      </span>
                    </div>
                  ) : (
                    <div
                      role="radiogroup"
                      aria-label={`Trạng thái của ${item.name}`}
                      className="grid grid-cols-3 gap-1.5"
                    >
                      {MATERIAL_STATUSES.map((st) => {
                        const selected = item.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => onStatusChange(item.id, st)}
                            className={`min-h-[38px] inline-flex items-center justify-center gap-1 px-1.5 py-1.5 text-[11px] rounded-xl border transition-colors cursor-pointer ${getMaterialStatusStyle(
                              st,
                              selected
                            )}`}
                          >
                            {selected ? (
                              <Check
                                className="w-3 h-3 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <Circle
                                className="w-3 h-3 shrink-0 text-slate-300"
                                aria-hidden="true"
                              />
                            )}
                            <span className="truncate">{st}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {(safeSupplierLink ||
                    (canUpdate &&
                      item.status === 'Đã về kho' &&
                      onAddToSpareParts)) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {canUpdate &&
                        item.status === 'Đã về kho' &&
                        onAddToSpareParts && (
                          <button
                            type="button"
                            onClick={() => openTransferToSpareModal(item)}
                            className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Cộng vào Tồn kho</span>
                          </button>
                        )}
                      {safeSupplierLink && (
                        <>
                          <a
                            href={safeSupplierLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-xl"
                          >
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Link mua</span>
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyUrl(item.id, safeSupplierLink)
                            }
                            className="min-h-[40px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-xl cursor-pointer"
                          >
                            {copiedLinkId === item.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Đã copy</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {item.notes && (
                    <p className="text-xs text-slate-600 pt-1.5 border-t border-slate-100 whitespace-pre-line">
                      <span className="font-semibold text-slate-700">Ghi chú: </span>
                      {item.notes}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Quantity Adjust Modal (+ Nhập / - Xuất) */}
      {onAdjustQuantity && (
        <MaterialStockModal
          isOpen={Boolean(qtyModalState)}
          item={qtyModalState?.item ?? null}
          direction={qtyModalState?.direction ?? 'in'}
          onClose={() => setQtyModalState(null)}
          onConfirm={onAdjustQuantity}
        />
      )}

      {/* Excel Preview Modal */}
      <MaterialsExcelImportModal
        isOpen={isExcelPreviewOpen}
        fileName={excelFileName}
        parsedResult={parsedExcel}
        machines={machines}
        existingMaterials={items}
        initialImportMode={pendingImportMode}
        errorState={materialError}
        onOpenDriveWebhookModal={onOpenDriveWebhookModal}
        onClose={() => {
          setIsExcelPreviewOpen(false);
          setParsedExcel(null);
        }}
        onConfirmImport={async (importedItems, mode) => {
          await onImportExcelBatch(importedItems, mode);
          setIsExcelPreviewOpen(false);
          setParsedExcel(null);
        }}
      />

      {/* Purchase Request Excel Export Modal */}
      <MaterialPurchaseRequestModal
        isOpen={isPurchaseRequestOpen}
        items={items}
        machines={machines}
        initialMachineFilter={filter.machineId}
        onClose={() => setIsPurchaseRequestOpen(false)}
        onExported={(info) => {
          setInlineImageNotice({
            isError: false,
            message: `✓ Đã xuất phiếu đề nghị mua hàng "${info.requestNo}" (${info.itemCount} dòng, tổng SL ${info.totalQuantity}) ra file ${info.filename}.`,
          });
          onExportPurchaseRequest?.(info);
        }}
      />

      {/* Delete Confirmation Modal */}
      {deletingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mat-delete-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h2
                id="mat-delete-title"
                className="text-base font-bold text-slate-900"
              >
                Xác nhận xóa vật tư
              </h2>
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                aria-label="Đóng xác nhận xóa vật tư"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="p-6 space-y-2">
              <p className="text-sm text-slate-700">
                Bạn có chắc chắn muốn xóa vật tư này khỏi danh sách?
              </p>
              <p className="text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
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
                  onDeleteItem(deletingItem.id);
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

      {/* Auto-opening SQL Guidance Modal for 22P02 quantity NUMERIC -> TEXT migration */}
      {isQuantitySqlModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mat-quantity-sql-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5 text-amber-700" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="mat-quantity-sql-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Cần chuyển kiểu cột quantity sang TEXT trên Supabase
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Cột <code className="font-mono font-semibold">quantity</code> hiện đang là kiểu <code className="font-mono font-semibold">NUMERIC</code> nên chưa thể lưu chuỗi kèm đơn vị (vd: <code className="font-mono">2 PCS</code>, <code className="font-mono">50 m</code>).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuantitySqlModalOpen(false)}
                aria-label="Đóng hướng dẫn SQL"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-700">
              {materialError && (
                <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 space-y-1">
                  <div className="font-semibold text-amber-950">
                    Mã lỗi gốc từ Supabase:
                  </div>
                  <div className="font-mono text-[11px] text-slate-800 break-words">
                    error.code: {materialError.code || '(không có)'} | error.message:{' '}
                    {materialError.message || '(không có)'}
                    {materialError.details ? ` | error.details: ${materialError.details}` : ''}
                  </div>
                </div>
              )}

              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>
                  Nhấn <strong>&quot;Sao chép lệnh SQL&quot;</strong> bên dưới.
                </li>
                <li>
                  Mở <strong>Supabase &rarr; SQL Editor &rarr; New query</strong>, dán lệnh và bấm <strong>Run</strong>.
                </li>
                <li>
                  Quay lại đây bấm <strong>&quot;Thử chuẩn hóa lại (Chạy UPDATE)&quot;</strong> để lưu đơn vị <code className="font-mono font-semibold">PCS</code> cho toàn bộ vật tư.
                </li>
              </ol>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    Lệnh SQL chuyển cột quantity sang TEXT (bắt buộc):
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyMaterialsSql()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
                  >
                    {copiedSql ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Đã sao chép lệnh SQL</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Sao chép lệnh SQL</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="p-3 rounded-lg bg-slate-900 text-emerald-300 text-[11px] font-mono overflow-x-auto leading-relaxed">
{`ALTER TABLE public.materials ALTER COLUMN quantity TYPE TEXT USING quantity::TEXT;
ALTER TABLE public.materials ALTER COLUMN quantity SET DEFAULT '1 PCS';
ALTER TABLE public.materials ALTER COLUMN unit SET DEFAULT 'PCS';
NOTIFY pgrst, 'reload schema';`}
                </pre>

                <details className="border border-slate-200 rounded-lg bg-slate-50">
                  <summary className="px-3 py-2 font-medium text-slate-700 cursor-pointer">
                    Xem toàn bộ Script SQL chuẩn hóa bảng materials
                  </summary>
                  <pre className="p-3 border-t border-slate-200 bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-48 leading-relaxed">
                    {MATERIALS_SETUP_SQL}
                  </pre>
                </details>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsQuantitySqlModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Đóng
              </button>
              {onNormalizePcsUnits && (
                <button
                  type="button"
                  disabled={isNormalizingPcs}
                  onClick={async () => {
                    const ok = await onNormalizePcsUnits();
                    if (ok !== false) {
                      setIsQuantitySqlModalOpen(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {isNormalizingPcs ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isNormalizingPcs
                      ? 'Đang chạy lại UPDATE...'
                      : 'Thử chuẩn hóa lại (Chạy UPDATE)'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Move/Add to Spare Parts Modal */}
      {spareTransferItem && onAddToSpareParts && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mat-to-spare-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <Archive className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="mat-to-spare-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Cộng vào Tồn kho dự phòng
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tự động cộng dồn nếu trùng mã / tên quy cách hoặc tạo mã mới
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSpareTransferItem(null)}
                disabled={isTransferringSpare}
                aria-label="Đóng hộp thoại cộng tồn kho"
                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitTransferToSpare}
              className="p-5 space-y-4"
            >
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <div className="text-sm font-bold text-slate-900">
                  {spareTransferItem.name}
                </div>
                {spareTransferItem.nameCn && (
                  <div className="text-xs text-slate-500">
                    {spareTransferItem.nameCn}
                  </div>
                )}
                {spareTransferItem.specCode && (
                  <div className="text-xs font-mono text-slate-600">
                    {spareTransferItem.specCode}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sp-transfer-code"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Mã linh kiện <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="sp-transfer-code"
                    type="text"
                    value={transferPartCode}
                    onChange={(e) => setTransferPartCode(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sp-transfer-cat"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Nhóm linh kiện
                  </label>
                  <select
                    id="sp-transfer-cat"
                    value={transferCategory}
                    onChange={(e) =>
                      setTransferCategory(e.target.value as SparePartCategory)
                    }
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {SPARE_PART_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label
                    htmlFor="sp-transfer-qty"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    SL nhập kho ({normalizeMaterialUnit(spareTransferItem.unit)})
                  </label>
                  <input
                    id="sp-transfer-qty"
                    type="number"
                    min="0.01"
                    step="any"
                    value={transferQty}
                    onChange={(e) => setTransferQty(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-1">
                  <label
                    htmlFor="sp-transfer-min"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Định mức tối thiểu
                  </label>
                  <input
                    id="sp-transfer-min"
                    type="number"
                    min="0"
                    step="any"
                    value={transferMinStock}
                    onChange={(e) => setTransferMinStock(e.target.value)}
                    className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div className="sm:col-span-1">
                  <label
                    htmlFor="sp-transfer-loc"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Vị trí lưu kho
                  </label>
                  <input
                    id="sp-transfer-loc"
                    type="text"
                    placeholder="Tủ A - Ngăn 2"
                    value={transferLocation}
                    onChange={(e) => setTransferLocation(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sp-transfer-note"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Ghi chú tồn kho
                </label>
                <input
                  id="sp-transfer-note"
                  type="text"
                  value={transferNote}
                  onChange={(e) => setTransferNote(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {transferError && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-800"
                >
                  {transferError}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSpareTransferItem(null)}
                  disabled={isTransferringSpare}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isTransferringSpare}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {isTransferringSpare && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>
                    {isTransferringSpare
                      ? 'Đang cộng kho...'
                      : 'Xác nhận cộng vào Tồn kho'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
