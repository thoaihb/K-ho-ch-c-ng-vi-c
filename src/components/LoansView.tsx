import {
  ChangeEvent,
  ClipboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  LOAN_DRIVE_SUBFOLDER_NAME,
  createCameraCaptureFiles,
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveWebhookUrl,
  isGoogleDriveImageUrl,
  uploadMaterialImageToDrive,
} from '../services/googleDriveWebhook';
import { AuditLogErrorState } from '../services/supabaseSync';
import {
  LoanDirectionFilter,
  LoanFilter,
  LoanFormPayloadInput,
  LoanStatusFilter,
  LoanViewItem,
} from '../types/loan';
import {
  AttachmentItem,
  MaterialItem,
  TeamMember,
} from '../types/workplan';
import {
  formatDisplayDate,
  formatDisplayDateTime,
} from '../utils/dateFormat';
import { isImageFile } from '../utils/imageCompressor';
import {
  buildLoanZaloMessage,
  computeLoanSummaryStats,
  filterLoanItems,
  toLoanViewItem,
} from '../utils/loans';
import { sanitizeSafeHttpUrl } from '../utils/materialExcel';
import { hasPermission } from '../utils/rbac';
import { getTodayIsoDate } from '../utils/workplan';
import { LoanFormModal } from './LoanFormModal';
import { LoanReturnConfirmModal } from './LoanReturnConfirmModal';
import {
  ResponsiveTableScrollContainer,
  shouldHandleRowDoubleClick,
} from './ResponsiveTableScrollContainer';

interface LoansViewProps {
  rawItems: MaterialItem[];
  purchaseMaterials: MaterialItem[];
  sparePartMaterials: MaterialItem[];
  currentUser: TeamMember | null;
  loanError?: AuditLogErrorState | null;
  quickAddTrigger?: number;
  onDismissError?: () => void;
  onSaveLoan: (
    payload: LoanFormPayloadInput,
    existingId?: string
  ) => Promise<void>;
  onConfirmReturn: (
    item: LoanViewItem,
    options: { actualReturnDate: string; returnNote: string }
  ) => Promise<void>;
  onDeleteLoan: (item: LoanViewItem) => Promise<void>;
  onUpdateItemImage: (
    item: MaterialItem,
    nextImageUrl: string
  ) => Promise<void>;
  onOpenDriveWebhookModal?: () => void;
  onPreviewImages: (images: AttachmentItem[], initialIndex: number) => void;
}

function resolveLoanImageSrc(raw?: string): string {
  if (!raw) return '';
  const safe = sanitizeSafeHttpUrl(raw);
  if (!safe) return '';
  if (/lh3\.googleusercontent\.com\/d\//i.test(safe)) return safe;
  const driveId = extractGoogleDriveFileId(safe);
  return driveId ? getGoogleDriveDirectImageUrl(driveId) : safe;
}

function getLoanStatusBadge(item: LoanViewItem): {
  label: string;
  className: string;
} {
  if (item.status === 'RETURNED') {
    return {
      label: 'Đã trả',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (item.status === 'OVERDUE') {
    return {
      label: `Quá hạn ${item.overdueDays} ngày`,
      className: 'bg-red-50 text-red-700 border-red-200 font-bold',
    };
  }
  return {
    label: 'Chưa trả (Đang mượn)',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

export function LoansView({
  rawItems,
  purchaseMaterials,
  sparePartMaterials,
  currentUser,
  loanError,
  quickAddTrigger = 0,
  onDismissError,
  onSaveLoan,
  onConfirmReturn,
  onDeleteLoan,
  onUpdateItemImage,
  onOpenDriveWebhookModal,
  onPreviewImages,
}: LoansViewProps) {
  const canCreate = hasPermission(currentUser, 'loans', 'create');
  const canUpdate = hasPermission(currentUser, 'loans', 'update');
  const canDelete = hasPermission(currentUser, 'loans', 'delete');

  const [filter, setFilter] = useState<LoanFilter>({
    direction: 'all',
    status: 'all',
    search: '',
  });
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<LoanViewItem | null>(null);
  const [returningItem, setReturningItem] = useState<LoanViewItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<LoanViewItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [copiedZaloId, setCopiedZaloId] = useState<string | null>(null);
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

  const lastQuickAddTriggerRef = useRef(quickAddTrigger);
  useEffect(() => {
    if (quickAddTrigger > lastQuickAddTriggerRef.current) {
      lastQuickAddTriggerRef.current = quickAddTrigger;
      if (canCreate) {
        setEditingItem(null);
        setIsFormModalOpen(true);
      }
    }
  }, [quickAddTrigger, canCreate]);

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

  const todayIso = getTodayIsoDate();
  const loanItems = useMemo(
    () => rawItems.map((m) => toLoanViewItem(m, todayIso)),
    [rawItems, todayIso]
  );

  const stats = useMemo(() => computeLoanSummaryStats(loanItems), [loanItems]);

  const filteredItems = useMemo(
    () => filterLoanItems(loanItems, filter),
    [loanItems, filter]
  );

  const lightboxGallery = useMemo(() => {
    const gallery: AttachmentItem[] = [];
    const indexByItemId = new Map<string, number>();

    for (const item of filteredItems) {
      const src = resolveLoanImageSrc(item.imageUrl);
      if (!src) continue;
      indexByItemId.set(item.id, gallery.length);
      gallery.push({
        id: `loan-img-${item.id}`,
        name: `${
          item.loanDirection === 'OUT' ? '[Cho vay]' : '[Đi vay]'
        } ${item.itemName} (${item.quantity} ${item.unit})`,
        size: 0,
        mimeType: 'image/png',
        directImageUrl: src,
        externalUrl: src,
        viewUrl: src,
        addedAt: item.updatedAt || todayIso,
      });
    }
    return { gallery, indexByItemId };
  }, [filteredItems, todayIso]);

  const hasActiveFilter =
    filter.direction !== 'all' ||
    filter.status !== 'all' ||
    filter.search.trim().length > 0;

  const handleCopyZaloMessage = async (item: LoanViewItem) => {
    const text = buildLoanZaloMessage(item);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('Clipboard unavailable');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedZaloId(item.id);
    setInlineNotice({
      isError: false,
      message: `✓ Đã sao chép tin nhắn nhắc vay/trả "${item.itemName}" — dán trực tiếp vào Zalo để gửi.`,
    });
    window.setTimeout(() => {
      setCopiedZaloId((cur) => (cur === item.id ? null : cur));
    }, 2000);
  };

  const uploadInlineImageForItem = async (
    item: LoanViewItem,
    file: File,
    isCameraCapture = false
  ) => {
    if (!canUpdate) {
      setInlineNotice({
        isError: true,
        message: 'Bạn chưa có quyền chỉnh sửa ảnh trong mục Vay mượn Đồ & Vật tư.',
      });
      return;
    }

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
        message: `Chưa cấu hình Google Apps Script Webhook URL để tải ảnh lên thư mục ${LOAN_DRIVE_SUBFOLDER_NAME}.`,
      });
      return;
    }

    const preparedFile = isCameraCapture
      ? createCameraCaptureFiles([file])[0]
      : file;

    setUploadingImageRowId(item.id);
    setInlineNotice({
      isError: false,
      message: `Đang tối ưu & tải ảnh lên Drive (${LOAN_DRIVE_SUBFOLDER_NAME})...`,
    });

    try {
      const uploaded = await uploadMaterialImageToDrive(preparedFile, {
        fileName: isCameraCapture
          ? preparedFile.name
          : `vay-muon-${preparedFile.name}`,
        isCameraCapture,
        subFolder: LOAN_DRIVE_SUBFOLDER_NAME,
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
          ? `✓ Đã tải ảnh chụp (${preparedFile.name}) lên Google Drive (${LOAN_DRIVE_SUBFOLDER_NAME}) cho "${item.itemName}".`
          : `✓ Đã tải ảnh bàn giao lên Google Drive (${LOAN_DRIVE_SUBFOLDER_NAME}) cho "${item.itemName}".`,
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
    item: LoanViewItem,
    e: ChangeEvent<HTMLInputElement>,
    isCameraCapture = false
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadInlineImageForItem(item, file, isCameraCapture);
  };

  const handleRowPasteImage = (
    item: LoanViewItem,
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
      `vay-muon-${Date.now()}.${ext}`,
      { type: blob.type || 'image/png' }
    );
    void uploadInlineImageForItem(item, namedFile);
  };

  const handleOpenImageLightbox = (item: LoanViewItem) => {
    const idx = lightboxGallery.indexByItemId.get(item.id);
    if (idx === undefined) return;
    onPreviewImages(lightboxGallery.gallery, idx);
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem || isDeleting) return;
    setIsDeleting(true);
    try {
      await onDeleteLoan(deletingItem);
      setDeletingItem(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const directionTabs: Array<{
    id: LoanDirectionFilter;
    label: string;
  }> = [
    { id: 'all', label: 'Tất cả' },
    { id: 'OUT', label: 'Cho nhóm khác vay (Đồ của mình)' },
    { id: 'IN', label: 'Mình đi vay (Đồ nhóm khác)' },
  ];

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
            <ArrowLeftRight
              className="w-5 h-5 text-blue-700"
              aria-hidden="true"
            />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Quản lý Vay mượn Đồ &amp; Vật tư giữa các Nhóm / Bộ phận
            </h2>
            <p className="text-xs text-slate-500">
              Theo dõi 2 chiều cho vay &amp; đi vay, cảnh báo quá hạn tự động, xác nhận đã trả 1 chạm và lưu ảnh đối chiếu lên Drive ({LOAN_DRIVE_SUBFOLDER_NAME}).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
                  ? `Drive: ${LOAN_DRIVE_SUBFOLDER_NAME}`
                  : 'Cài đặt Drive Webhook'}
              </span>
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setIsFormModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>+ Ghi nhận Vay / Cho vay</span>
            </button>
          )}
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

      {loanError && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-xs text-amber-950 flex items-start justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="font-semibold">{loanError.summary}</div>
            <div className="font-mono text-[11px] bg-white/80 border border-amber-200 rounded px-2.5 py-1 text-slate-800">
              {loanError.code || 'ERR'} | {loanError.message}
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

      {/* 4 Interactive KPI Cards */}
      <section
        aria-label="Thống kê giao dịch vay mượn đồ và vật tư"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5"
      >
        {/* KPI 1 – Tổng lượt giao dịch */}
        <button
          type="button"
          onClick={() =>
            setFilter((prev) => ({ ...prev, direction: 'all', status: 'all' }))
          }
          className={`text-left bg-gradient-to-br from-slate-50 to-indigo-50/70 border rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all cursor-pointer flex items-start justify-between gap-2 ${
            filter.direction === 'all' && filter.status === 'all'
              ? 'border-indigo-400 ring-2 ring-indigo-200'
              : 'border-indigo-200/70'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-tight">
              Tổng lượt giao dịch vay mượn
            </p>
            <p
              data-testid="loan-total-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 leading-none"
            >
              {stats.total}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs font-mono tabular-nums text-slate-500 font-medium">
              Đã hoàn tất:{' '}
              <span className="font-bold text-emerald-700">{stats.returned}</span>
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-indigo-100/80 border border-indigo-200/60 text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
            <ArrowLeftRight className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </button>

        {/* KPI 2 – Cho nhóm khác vay (Chưa trả) */}
        <button
          type="button"
          onClick={() =>
            setFilter((prev) => ({
              ...prev,
              direction: 'OUT',
              status: 'UNRETURNED',
            }))
          }
          className={`text-left bg-gradient-to-br from-sky-50/90 to-blue-50/70 border rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all cursor-pointer flex items-start justify-between gap-2 ${
            filter.direction === 'OUT' && filter.status === 'UNRETURNED'
              ? 'border-sky-500 ring-2 ring-sky-200'
              : 'border-sky-200/80'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-sky-800 leading-tight">
              Cho nhóm khác vay (Chưa trả)
            </p>
            <p
              data-testid="loan-out-borrowing-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-sky-700 leading-none"
            >
              {stats.outBorrowing}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-sky-700/85 font-medium">
              Đồ của nhóm mình đang cho mượn
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-sky-100/80 border border-sky-200/70 text-sky-700 flex items-center justify-center shrink-0 shadow-xs">
            <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </button>

        {/* KPI 3 – Mình đi vay nhóm khác (Chưa trả) */}
        <button
          type="button"
          onClick={() =>
            setFilter((prev) => ({
              ...prev,
              direction: 'IN',
              status: 'UNRETURNED',
            }))
          }
          className={`text-left bg-gradient-to-br from-amber-50/90 to-orange-50/70 border rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all cursor-pointer flex items-start justify-between gap-2 ${
            filter.direction === 'IN' && filter.status === 'UNRETURNED'
              ? 'border-amber-500 ring-2 ring-amber-200'
              : 'border-amber-200/80'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-amber-800 leading-tight">
              Mình đi vay nhóm khác (Chưa trả)
            </p>
            <p
              data-testid="loan-in-borrowing-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-700 leading-none"
            >
              {stats.inBorrowing}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-amber-700/90 font-medium">
              Cần theo dõi để hoàn trả
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-100/80 border border-amber-200/70 text-amber-700 flex items-center justify-center shrink-0 shadow-xs">
            <ArrowDownLeft className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </button>

        {/* KPI 4 – Quá hạn hẹn trả */}
        <button
          type="button"
          onClick={() =>
            setFilter((prev) => ({
              ...prev,
              direction: 'all',
              status: 'OVERDUE',
            }))
          }
          className={`text-left bg-gradient-to-br from-red-50/95 to-rose-50/80 border rounded-xl p-3 sm:p-4 shadow-sm hover:shadow-md transition-all cursor-pointer flex items-start justify-between gap-2 ${
            filter.status === 'OVERDUE'
              ? 'border-red-500 ring-2 ring-red-200'
              : stats.overdue > 0
              ? 'border-red-300'
              : 'border-red-200/80'
          }`}
        >
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-red-700 leading-tight">
              Quá hạn hẹn trả
            </p>
            <p
              data-testid="loan-overdue-count"
              className="mt-1.5 text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-red-700 leading-none"
            >
              {stats.overdue}
            </p>
            <p className="mt-1.5 text-[11px] sm:text-xs text-red-600/90 font-medium">
              {stats.overdue > 0 ? 'Cần nhắc / thu hồi ngay' : 'Không có phiếu quá hạn'}
            </p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-red-100/80 border border-red-200/70 text-red-700 flex items-center justify-center shrink-0 shadow-xs">
            <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
          </div>
        </button>
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="Bộ lọc quản lý vay mượn"
        className="bg-white border border-slate-200/80 rounded-xl shadow-sm p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          {/* Direction tabs */}
          <div
            role="group"
            aria-label="Phân loại chiều vay mượn"
            className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg"
          >
            {directionTabs.map((tab) => {
              const active = filter.direction === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setFilter((prev) => ({ ...prev, direction: tab.id }))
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

          {/* Status dropdown */}
          <div className="flex items-center gap-2">
            <label
              htmlFor="loan-filter-status"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Trạng thái:
            </label>
            <select
              id="loan-filter-status"
              value={filter.status}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  status: e.target.value as LoanStatusFilter,
                }))
              }
              className="h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="UNRETURNED">Chưa trả (Gồm quá hạn)</option>
              <option value="BORROWING">Chưa trả (Trong hạn)</option>
              <option value="OVERDUE">Quá hạn trả</option>
              <option value="RETURNED">Đã trả</option>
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
              aria-label="Tìm tên đồ, người vay, người cho vay, quy cách"
              placeholder="Tìm tên đồ, người vay, người cho vay..."
              value={filter.search}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, search: e.target.value }))
              }
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            Hiển thị {filteredItems.length}/{loanItems.length}
          </span>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() =>
                setFilter({ direction: 'all', status: 'all', search: '' })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
          )}
        </div>
      </section>

      {/* Main Content: Empty State or Table + Mobile Cards */}
      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl px-6 py-14 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 mb-3">
            <ArrowLeftRight className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            {loanItems.length > 0
              ? 'Không tìm thấy phiếu vay mượn phù hợp'
              : 'Chưa có phiếu vay mượn đồ / vật tư nào'}
          </h3>
          <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
            {loanItems.length > 0
              ? 'Thử thay đổi bộ lọc chiều giao dịch, trạng thái hoặc từ khóa tìm kiếm.'
              : 'Ghi nhận các giao dịch cho nhóm khác mượn hoặc nhóm mình đi mượn đồ, vật tư, dụng cụ kèm hình ảnh đối chiếu và ngày hẹn trả.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {loanItems.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  setFilter({ direction: 'all', status: 'all', search: '' })
                }
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            ) : (
              canCreate && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setIsFormModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Ghi nhận Vay / Cho vay đầu tiên</span>
                </button>
              )
            )}
          </div>
        </div>
      ) : (
        <div className="md:bg-white md:border md:border-slate-200/80 md:rounded-xl md:shadow-sm md:overflow-hidden">
          {/* Desktop Table */}
          <ResponsiveTableScrollContainer>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200/90 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  <th scope="col" className="py-3 px-3 w-40 whitespace-nowrap">
                    STT &amp; Phân loại
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-3 min-w-[210px] max-w-[270px]"
                  >
                    Nội dung đồ vay mượn
                  </th>
                  <th scope="col" className="py-3 px-3 w-44 whitespace-nowrap">
                    Thời gian vay &amp; Hẹn trả
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-3 min-w-[180px] max-w-[240px]"
                  >
                    Người vay &amp; Cho vay
                  </th>
                  <th
                    scope="col"
                    className="py-3 px-2.5 text-center w-28 whitespace-nowrap"
                  >
                    Hình ảnh đối chiếu
                  </th>
                  <th scope="col" className="py-3 px-3 w-40 whitespace-nowrap">
                    Tình trạng
                  </th>
                  <th
                    scope="col"
                    className="sticky right-0 z-20 bg-slate-100 py-3 px-3 w-[210px] whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80"
                  >
                    Thao tác nhanh
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200/80">
                {filteredItems.map((item, idx) => {
                  const statusBadge = getLoanStatusBadge(item);
                  const imgSrc = resolveLoanImageSrc(item.imageUrl);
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
                          setEditingItem(item);
                          setIsFormModalOpen(true);
                        }
                      }}
                      title={
                        canUpdate ? 'Nhấn đúp vào dòng để chỉnh sửa' : undefined
                      }
                      className={`group align-top transition-colors ${
                        item.status === 'OVERDUE'
                          ? 'bg-red-50/25 hover:bg-red-50/45'
                          : 'hover:bg-blue-50/40'
                      }`}
                    >
                      {/* 1. STT & Phân loại chiều */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-[11px] text-slate-400">
                          #{idx + 1}
                        </div>
                        <span
                          className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border ${
                            item.loanDirection === 'OUT'
                              ? 'bg-sky-50 text-sky-800 border-sky-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {item.loanDirection === 'OUT' ? (
                            <>
                              <ArrowUpRight
                                className="w-3 h-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Cho vay</span>
                            </>
                          ) : (
                            <>
                              <ArrowDownLeft
                                className="w-3 h-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Đi vay</span>
                            </>
                          )}
                        </span>
                        <div className="mt-1 text-[11px] text-slate-500 whitespace-normal">
                          {item.loanDirection === 'OUT'
                            ? 'Nhóm khác mượn'
                            : 'Mình mượn'}
                        </div>
                      </td>

                      {/* 2. Nội dung đồ vay mượn */}
                      <td className="py-3 px-3 max-w-[270px] whitespace-normal break-words">
                        <button
                          type="button"
                          onClick={() => {
                            if (!canUpdate) return;
                            setEditingItem(item);
                            setIsFormModalOpen(true);
                          }}
                          className={`text-left font-bold text-slate-900 leading-snug whitespace-normal break-words ${
                            canUpdate
                              ? 'hover:text-[#2563EB] hover:underline cursor-pointer'
                              : 'cursor-default'
                          }`}
                        >
                          {item.itemName}
                        </button>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono tabular-nums font-bold bg-slate-100 text-slate-800 border border-slate-200 rounded">
                            {item.quantity} {item.unit}
                          </span>
                          {item.specs && (
                            <span className="text-xs font-mono text-slate-600 break-words">
                              {item.specs}
                            </span>
                          )}
                        </div>

                        {item.userNote && (
                          <p className="mt-1.5 text-[11px] text-slate-600 whitespace-pre-line break-words bg-slate-50/90 border border-slate-200/70 rounded px-2 py-1">
                            {item.userNote}
                          </p>
                        )}
                      </td>

                      {/* 3. Thời gian vay & Ngày hẹn trả */}
                      <td className="py-3 px-3 whitespace-nowrap text-xs">
                        <div className="flex items-center gap-1 text-slate-700">
                          <Clock
                            className="w-3.5 h-3.5 text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="font-mono tabular-nums">
                            {formatDisplayDateTime(item.borrowTime)}
                          </span>
                        </div>

                        <div className="mt-1.5 text-[11px]">
                          <span className="text-slate-400">Hẹn trả: </span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              item.status === 'OVERDUE'
                                ? 'text-red-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {item.expectedReturnDate
                              ? formatDisplayDate(item.expectedReturnDate)
                              : 'Chưa hẹn'}
                          </span>
                        </div>

                        {item.status === 'OVERDUE' && (
                          <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold bg-red-100 text-red-800 rounded">
                            <AlertTriangle
                              className="w-3 h-3 shrink-0"
                              aria-hidden="true"
                            />
                            <span>Quá hạn {item.overdueDays} ngày</span>
                          </div>
                        )}
                      </td>

                      {/* 4. Người vay & Người cho vay */}
                      <td className="py-3 px-3 max-w-[240px] whitespace-normal break-words text-xs space-y-1.5">
                        <div>
                          <span className="text-[11px] text-slate-400 block">
                            Người vay:
                          </span>
                          <span className="font-semibold text-slate-900">
                            {item.borrowerName || '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-slate-400 block">
                            Người cho vay:
                          </span>
                          <span className="font-medium text-slate-700">
                            {item.lenderName || '—'}
                          </span>
                        </div>
                      </td>

                      {/* 5. Hình ảnh đối chiếu */}
                      <td className="py-2.5 px-3 text-center">
                        {isUploadingThisRow ? (
                          <div className="inline-flex flex-col items-center justify-center w-16 h-14 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 gap-1">
                            <Loader2
                              className="w-4 h-4 animate-spin"
                              aria-hidden="true"
                            />
                            <span className="text-[9px] font-semibold">
                              Lên Drive...
                            </span>
                          </div>
                        ) : imgSrc && !isImgBroken ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenImageLightbox(item)}
                              title="Bấm để xem ảnh phóng to (hoặc Ctrl+V trên dòng để thay ảnh)"
                              aria-label={`Xem ảnh đối chiếu của ${item.itemName}`}
                              className="group/img relative inline-flex w-14 h-14 rounded-lg border border-slate-200 overflow-hidden bg-slate-50 cursor-pointer"
                            >
                              <img
                                src={imgSrc}
                                alt={item.itemName}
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
                              <span className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center">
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
                        ) : canUpdate ? (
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
                              <ImageIcon
                                className="w-3.5 h-3.5"
                                aria-hidden="true"
                              />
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
                                  onChange={(e) =>
                                    void handleRowFileSelected(item, e)
                                  }
                                />
                              </label>
                              <label
                                title="Chụp ảnh bàn giao bằng Camera"
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                              >
                                <Camera
                                  className="w-3 h-3"
                                  aria-hidden="true"
                                />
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
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      {/* 6. Tình trạng */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold border rounded-md ${statusBadge.className}`}
                        >
                          {item.status === 'RETURNED' && (
                            <CheckCircle2
                              className="w-3 h-3 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{statusBadge.label}</span>
                        </span>
                        {item.status === 'RETURNED' && item.actualReturnDate && (
                          <div className="mt-1.5 text-[11px] font-mono tabular-nums text-emerald-700">
                            Trả lúc: {formatDisplayDateTime(item.actualReturnDate)}
                          </div>
                        )}
                      </td>

                      {/* 7. Sticky Right Thao tác nhanh */}
                      <td
                        className={`sticky right-0 z-10 transition-colors py-3 px-3 shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80 ${
                          item.status === 'OVERDUE'
                            ? 'bg-red-50/75 group-hover:bg-red-50'
                            : 'bg-white group-hover:bg-[#f0f7ff]'
                        }`}
                      >
                        <div className="flex flex-col gap-1.5">
                          {item.status !== 'RETURNED' && canUpdate && (
                            <button
                              type="button"
                              onClick={() => setReturningItem(item)}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer whitespace-nowrap shadow-xs"
                            >
                              <CheckCircle2
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Xác nhận đã trả</span>
                            </button>
                          )}

                          <div className="flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => void handleCopyZaloMessage(item)}
                              title="Sao chép tin nhắn nhắc vay/trả gửi Zalo"
                              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold border rounded-md cursor-pointer whitespace-nowrap ${
                                copiedZaloId === item.id
                                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                                  : 'text-blue-700 bg-blue-50 border-blue-200 hover:bg-blue-100'
                              }`}
                            >
                              {copiedZaloId === item.id ? (
                                <>
                                  <Check
                                    className="w-3 h-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <MessageSquareText
                                    className="w-3 h-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>Copy Zalo</span>
                                </>
                              )}
                            </button>

                            <div className="inline-flex items-center gap-0.5 shrink-0">
                              {canUpdate && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingItem(item);
                                    setIsFormModalOpen(true);
                                  }}
                                  aria-label={`Sửa phiếu "${item.itemName}"`}
                                  className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                                >
                                  <Pencil
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              )}

                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingItem(item)}
                                  aria-label={`Xóa phiếu "${item.itemName}"`}
                                  className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                >
                                  <Trash2
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              )}
                            </div>
                          </div>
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
              const statusBadge = getLoanStatusBadge(item);
              const imgSrc = resolveLoanImageSrc(item.imageUrl);
              const isDriveImg = isGoogleDriveImageUrl(item.imageUrl);
              const itemDriveId = extractGoogleDriveFileId(item.imageUrl);
              const isImgBroken = Boolean(brokenImages[item.id]);

              return (
                <article
                  key={item.id}
                  data-testid={`loan-card-${item.id}`}
                  onPaste={(e) => handleRowPasteImage(item, e)}
                  className={`rounded-2xl bg-white border shadow-xs p-4 space-y-3 ${
                    item.status === 'OVERDUE'
                      ? 'border-red-300 ring-1 ring-red-100'
                      : item.status === 'RETURNED'
                      ? 'border-emerald-200'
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
                              alt={item.itemName}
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
                      ) : canUpdate ? (
                        <div className="flex flex-col items-center gap-1.5 shrink-0">
                          <label className="w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-[10px] text-slate-400 cursor-pointer">
                            {uploadingImageRowId === item.id ? (
                              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                            ) : (
                              <>
                                <ImagePlus className="w-4 h-4" />
                                <span className="text-[9px] mt-0.5">
                                  Chọn ảnh
                                </span>
                              </>
                            )}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                void handleRowFileSelected(item, e)
                              }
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
                      ) : null}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-slate-400">
                            #{idx + 1}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md border ${
                              item.loanDirection === 'OUT'
                                ? 'bg-sky-50 text-sky-800 border-sky-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {item.loanDirection === 'OUT'
                              ? 'Cho vay'
                              : 'Đi vay'}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold border rounded-md ${statusBadge.className}`}
                          >
                            {statusBadge.label}
                          </span>
                        </div>

                        <h3 className="mt-1.5 text-[15px] font-bold text-slate-900 leading-snug break-words">
                          {item.itemName}{' '}
                          <span className="font-mono text-xs font-bold text-blue-700">
                            ({item.quantity} {item.unit})
                          </span>
                        </h3>
                        {item.specs && (
                          <p className="text-xs font-mono text-slate-600 mt-0.5 break-words">
                            {item.specs}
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
                            aria-label={`Sửa phiếu "${item.itemName}"`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-xl cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeletingItem(item)}
                            aria-label={`Xóa phiếu "${item.itemName}"`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-xl cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-400 block">
                        Người vay
                      </span>
                      <span className="font-semibold text-slate-900 break-words">
                        {item.borrowerName || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">
                        Người cho vay
                      </span>
                      <span className="font-semibold text-slate-900 break-words">
                        {item.lenderName || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">
                        Thời gian vay
                      </span>
                      <span className="font-mono text-slate-700">
                        {formatDisplayDateTime(item.borrowTime)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 block">
                        Ngày hẹn trả
                      </span>
                      <span
                        className={`font-mono font-semibold ${
                          item.status === 'OVERDUE'
                            ? 'text-red-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {item.expectedReturnDate
                          ? formatDisplayDate(item.expectedReturnDate)
                          : 'Chưa hẹn'}
                      </span>
                    </div>
                  </div>

                  {item.userNote && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/70 rounded-lg px-3 py-2 whitespace-pre-line">
                      {item.userNote}
                    </p>
                  )}

                  {item.status === 'RETURNED' && item.actualReturnDate && (
                    <div className="text-xs font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                      Đã trả lúc: {formatDisplayDateTime(item.actualReturnDate)}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {item.status !== 'RETURNED' && canUpdate && (
                      <button
                        type="button"
                        onClick={() => setReturningItem(item)}
                        className="flex-1 min-h-[42px] px-3 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2
                          className="w-4 h-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Xác nhận đã trả</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCopyZaloMessage(item)}
                      className="min-h-[42px] px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {copiedZaloId === item.id ? (
                        <>
                          <Check className="w-4 h-4" aria-hidden="true" />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <MessageSquareText
                            className="w-4 h-4"
                            aria-hidden="true"
                          />
                          <span>Copy Zalo</span>
                        </>
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      <LoanFormModal
        isOpen={isFormModalOpen}
        editingItem={editingItem}
        currentUser={currentUser}
        purchaseMaterials={purchaseMaterials}
        sparePartMaterials={sparePartMaterials}
        onClose={() => {
          setIsFormModalOpen(false);
          setEditingItem(null);
        }}
        onSave={onSaveLoan}
        onOpenDriveWebhookModal={onOpenDriveWebhookModal}
      />

      {/* 1-Tap Return Confirmation Modal */}
      <LoanReturnConfirmModal
        item={returningItem}
        onClose={() => setReturningItem(null)}
        onConfirm={onConfirmReturn}
      />

      {/* Delete Confirmation Modal */}
      {deletingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="loan-delete-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="loan-delete-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Xóa phiếu vay mượn?
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Bạn có chắc chắn muốn xóa phiếu{' '}
                  <strong className="text-slate-900">
                    {deletingItem.itemName} ({deletingItem.quantity}{' '}
                    {deletingItem.unit})
                  </strong>
                  ? Thao tác này sẽ xóa đồng bộ trên Supabase và ghi nhận vào nhật ký.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingItem(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {isDeleting && (
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span>{isDeleting ? 'Đang xóa...' : 'Xác nhận xóa'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
