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
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  PackagePlus,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  LOAN_DRIVE_SUBFOLDER_NAME,
  MATERIAL_DRIVE_FOLDER_NAME,
  createCameraCaptureFiles,
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveLh3ImageUrl,
  getGoogleDriveWebhookUrl,
  isGoogleDriveImageUrl,
  isTouchOrSmallViewport,
  uploadMaterialImageToDrive,
} from '../services/googleDriveWebhook';
import {
  LoanDirection,
  LoanFormPayloadInput,
  LoanRawStatus,
  LoanViewItem,
} from '../types/loan';
import { MaterialItem, TeamMember } from '../types/workplan';
import { isImageFile } from '../utils/imageCompressor';
import {
  QUICK_GROUP_SUGGESTIONS,
  QUICK_LOAN_ITEM_SUGGESTIONS,
  getDefaultBorrowTimeInputValue,
  toDatetimeLocalInputValue,
} from '../utils/loans';
import {
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import { getTodayIsoDate } from '../utils/workplan';

interface LoanFormModalProps {
  isOpen: boolean;
  editingItem: LoanViewItem | null;
  currentUser: TeamMember | null;
  purchaseMaterials: MaterialItem[];
  sparePartMaterials: MaterialItem[];
  onClose: () => void;
  onSave: (
    payload: LoanFormPayloadInput,
    existingId?: string
  ) => Promise<void> | void;
  onOpenDriveWebhookModal?: () => void;
}

const UNIT_PRESETS = ['PCS', 'SET', 'cái', 'tấm', 'bộ', 'm', 'cuộn'];

function addDaysToIsoDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function LoanFormModal({
  isOpen,
  editingItem,
  currentUser,
  purchaseMaterials,
  sparePartMaterials,
  onClose,
  onSave,
  onOpenDriveWebhookModal,
}: LoanFormModalProps) {
  const selfActorLabel = currentUser?.name?.trim()
    ? `${currentUser.name.trim()} - AUTO 1`
    : 'Nhóm AUTO 1';

  const [loanDirection, setLoanDirection] = useState<LoanDirection>('OUT');
  const [itemName, setItemName] = useState('');
  const [specs, setSpecs] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('PCS');
  const [borrowerName, setBorrowerName] = useState('');
  const [lenderName, setLenderName] = useState('');
  const [borrowTime, setBorrowTime] = useState(() =>
    getDefaultBorrowTimeInputValue()
  );
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [status, setStatus] = useState<LoanRawStatus>('BORROWING');
  const [actualReturnDate, setActualReturnDate] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [userNote, setUserNote] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  // Inventory / Material Picker state
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState<
    'all' | 'spare' | 'purchase'
  >('all');

  // Drive Image Upload state
  const [driveWebhookUrl, setDriveWebhookUrl] = useState(() =>
    getGoogleDriveWebhookUrl()
  );
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageNotice, setImageNotice] = useState('');
  const [isTouchOrMobile, setIsTouchOrMobile] = useState(() =>
    isTouchOrSmallViewport()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const update = () => setIsTouchOrMobile(isTouchOrSmallViewport());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    setDriveWebhookUrl(getGoogleDriveWebhookUrl());
    const handleUrlChange = () => {
      setDriveWebhookUrl(getGoogleDriveWebhookUrl());
    };
    window.addEventListener('drive-webhook-url-changed', handleUrlChange);
    return () =>
      window.removeEventListener('drive-webhook-url-changed', handleUrlChange);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setLoanDirection(editingItem.loanDirection);
      setItemName(editingItem.itemName);
      setSpecs(editingItem.specs);
      setQuantity(String(editingItem.quantity));
      setUnit(normalizeMaterialUnit(editingItem.unit));
      setBorrowerName(editingItem.borrowerName);
      setLenderName(editingItem.lenderName);
      setBorrowTime(toDatetimeLocalInputValue(editingItem.borrowTime));
      setExpectedReturnDate(editingItem.expectedReturnDate || '');
      const rawSt: LoanRawStatus =
        editingItem.status === 'RETURNED' ? 'RETURNED' : 'BORROWING';
      setStatus(rawSt);
      setActualReturnDate(
        editingItem.actualReturnDate
          ? toDatetimeLocalInputValue(editingItem.actualReturnDate)
          : getDefaultBorrowTimeInputValue()
      );
      setImageUrl(editingItem.imageUrl || '');
      setUserNote(editingItem.userNote || '');
    } else {
      setLoanDirection('OUT');
      setItemName('');
      setSpecs('');
      setQuantity('1');
      setUnit('PCS');
      setLenderName(selfActorLabel);
      setBorrowerName('');
      setBorrowTime(getDefaultBorrowTimeInputValue());
      setExpectedReturnDate(addDaysToIsoDate(3));
      setStatus('BORROWING');
      setActualReturnDate(getDefaultBorrowTimeInputValue());
      setImageUrl('');
      setUserNote('');
    }
    setErrors({});
    setIsSaving(false);
    setIsPickerOpen(false);
    setPickerSearch('');
    setPickerCategory('all');
    setIsUploadingImage(false);
    setImageNotice('');
  }, [isOpen, editingItem, selfActorLabel]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  const combinedCatalog = useMemo(() => {
    const spareEntries = sparePartMaterials.map((m) => ({
      source: 'spare' as const,
      sourceLabel: 'Tồn kho',
      item: m,
    }));
    const purchaseEntries = purchaseMaterials.map((m) => ({
      source: 'purchase' as const,
      sourceLabel: 'Vật tư',
      item: m,
    }));
    const all = [...spareEntries, ...purchaseEntries];
    const filteredByCat =
      pickerCategory === 'all'
        ? all
        : all.filter((entry) => entry.source === pickerCategory);

    const needle = pickerSearch.trim().toLowerCase();
    if (!needle) return filteredByCat.slice(0, 35);

    return filteredByCat
      .filter(({ item }) => {
        const hay = [
          item.name,
          item.nameCn || '',
          item.specCode || '',
          item.projectName || '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(needle);
      })
      .slice(0, 35);
  }, [sparePartMaterials, purchaseMaterials, pickerCategory, pickerSearch]);

  if (!isOpen) return null;

  const handleDirectionChange = (nextDir: LoanDirection) => {
    if (nextDir === loanDirection) return;
    setLoanDirection(nextDir);

    if (nextDir === 'OUT') {
      // If switching from IN -> OUT, move auto-filled self to lender
      if (
        borrowerName.trim() === selfActorLabel ||
        borrowerName.trim() === ''
      ) {
        setBorrowerName(
          lenderName.trim() !== selfActorLabel ? lenderName.trim() : ''
        );
      }
      setLenderName(selfActorLabel);
    } else {
      // Switching OUT -> IN, move auto-filled self to borrower
      if (lenderName.trim() === selfActorLabel || lenderName.trim() === '') {
        setLenderName(
          borrowerName.trim() !== selfActorLabel ? borrowerName.trim() : ''
        );
      }
      setBorrowerName(selfActorLabel);
    }
    setErrors((prev) => {
      const next = { ...prev };
      delete next.borrowerName;
      delete next.lenderName;
      return next;
    });
  };

  const handleSelectCatalogItem = (mat: MaterialItem) => {
    setItemName(mat.name);
    setSpecs(mat.specCode || '');
    setUnit(normalizeMaterialUnit(mat.unit || 'PCS'));
    if (mat.imageUrl && sanitizeSafeHttpUrl(mat.imageUrl)) {
      setImageUrl(mat.imageUrl);
      if (isGoogleDriveImageUrl(mat.imageUrl)) {
        setImageNotice(
          '✓ Đã tự động gắn link ảnh Google Drive từ vật tư có sẵn.'
        );
      }
    }
    setIsPickerOpen(false);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.itemName;
      return next;
    });
  };

  const processImageFile = async (file: File, isCameraCapture = false) => {
    if (!isImageFile(file.name, file.type)) {
      setImageNotice(
        'Lỗi: Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WEBP...).'
      );
      return;
    }

    if (!getGoogleDriveWebhookUrl()) {
      setImageNotice(
        `⚠ Chưa cấu hình Google Apps Script Webhook URL để tải ảnh lên thư mục ${LOAN_DRIVE_SUBFOLDER_NAME}.`
      );
      return;
    }

    const preparedFile = isCameraCapture
      ? createCameraCaptureFiles([file])[0]
      : file;

    setIsUploadingImage(true);
    setImageNotice(
      `Đang tối ưu & tải ảnh lên Drive (${LOAN_DRIVE_SUBFOLDER_NAME})...`
    );

    try {
      const uploaded = await uploadMaterialImageToDrive(preparedFile, {
        fileName: preparedFile.name,
        isCameraCapture,
        subFolder: LOAN_DRIVE_SUBFOLDER_NAME,
        onProgress: (msg) => setImageNotice(msg),
      });
      setImageUrl(uploaded.directImageUrl);
      setErrors((prev) => {
        if (!prev.imageUrl) return prev;
        const { imageUrl: _removed, ...rest } = prev;
        return rest;
      });
      setImageNotice(
        isCameraCapture
          ? `✓ Đã tải ảnh chụp (${preparedFile.name}) lên Google Drive (${LOAN_DRIVE_SUBFOLDER_NAME})!`
          : `✓ Đã tải ảnh bàn giao lên Google Drive (${LOAN_DRIVE_SUBFOLDER_NAME})!`
      );
    } catch (err) {
      setImageNotice(
        `Lỗi tải ảnh lên Google Drive: ${
          err instanceof Error ? err.message : String(err)
        } — Không lưu Base64 vào Supabase.`
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImageFile(file, false);
  };

  const handleCameraFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processImageFile(file, true);
  };

  const handleModalPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (!imageItem) return;

    const blob = imageItem.getAsFile();
    if (!blob) return;

    e.preventDefault();
    const ext = blob.type.split('/')[1] || 'png';
    const namedFile = new File(
      [blob],
      `vay-muon-${Date.now()}.${ext}`,
      { type: blob.type || 'image/png' }
    );
    void processImageFile(namedFile, false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!itemName.trim()) {
      nextErrors.itemName = 'Vui lòng nhập tên đồ / vật tư vay mượn.';
    }
    const parsedQty = Number(quantity);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      nextErrors.quantity = 'Số lượng phải lớn hơn 0.';
    }
    if (!borrowerName.trim()) {
      nextErrors.borrowerName = 'Vui lòng nhập tên người vay hoặc nhóm vay.';
    }
    if (!lenderName.trim()) {
      nextErrors.lenderName =
        'Vui lòng nhập tên người cho vay hoặc nhóm cho vay.';
    }
    if (!borrowTime.trim()) {
      nextErrors.borrowTime = 'Vui lòng chọn thời gian vay.';
    }
    if (imageUrl.trim().startsWith('data:')) {
      nextErrors.imageUrl =
        'Không lưu chuỗi Base64 vào Supabase. Vui lòng tải ảnh qua Google Drive.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSaving(true);
    try {
      const formattedBorrowTime = borrowTime.trim().replace('T', ' ');
      const formattedActualReturn =
        status === 'RETURNED'
          ? (actualReturnDate.trim() || getDefaultBorrowTimeInputValue()).replace(
              'T',
              ' '
            )
          : undefined;

      await onSave(
        {
          loanDirection,
          itemName: itemName.trim(),
          specs: specs.trim(),
          quantity: Math.round(parsedQty * 100) / 100,
          unit: normalizeMaterialUnit(unit),
          borrowTime: formattedBorrowTime,
          expectedReturnDate: expectedReturnDate.trim(),
          ...(formattedActualReturn
            ? { actualReturnDate: formattedActualReturn }
            : {}),
          borrowerName: borrowerName.trim(),
          lenderName: lenderName.trim(),
          status,
          imageUrl: sanitizeSafeHttpUrl(imageUrl),
          userNote: userNote.trim(),
        },
        editingItem?.id
      );
      onClose();
    } catch (err) {
      setErrors({
        submit:
          err instanceof Error
            ? err.message
            : 'Không thể lưu phiếu vay mượn. Vui lòng thử lại.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const safePreviewImage = sanitizeSafeHttpUrl(imageUrl);
  const driveFileId = extractGoogleDriveFileId(safePreviewImage);
  const displayPreviewSrc = driveFileId
    ? getGoogleDriveLh3ImageUrl(driveFileId)
    : safePreviewImage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="loan-form-modal-title"
      onPaste={handleModalPaste}
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="loan-form-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {editingItem
                ? 'Cập nhật phiếu Vay / Cho vay'
                : 'Ghi nhận Vay / Cho vay Đồ & Vật tư'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dán ảnh trực tiếp bằng <kbd className="px-1 py-0.5 bg-slate-100 border border-slate-300 rounded text-[10px] font-mono">Ctrl+V</kbd> để tải ảnh đối chiếu lên Drive ({LOAN_DRIVE_SUBFOLDER_NAME})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng hộp thoại ghi nhận vay mượn"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {/* 1. Chiều giao dịch */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-2">
              1. Chiều giao dịch <span className="text-red-500">*</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleDirectionChange('OUT')}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  loanDirection === 'OUT'
                    ? 'bg-sky-50 border-sky-500 ring-2 ring-sky-200'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    loanDirection === 'OUT'
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900">
                    Cho nhóm khác vay (Đồ của mình)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Tự động điền người cho vay là bạn ({selfActorLabel})
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleDirectionChange('IN')}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  loanDirection === 'IN'
                    ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-200'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    loanDirection === 'IN'
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900">
                    Mình đi vay nhóm khác (Đồ nhóm khác)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Tự động điền người vay là bạn ({selfActorLabel})
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Nội dung đồ vay mượn + Chọn từ Tồn kho/Vật tư */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="loan-item-name"
                className="text-xs font-semibold text-slate-700"
              >
                2. Nội dung đồ / vật tư vay mượn{' '}
                <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => setIsPickerOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
              >
                <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>+ Chọn từ Tồn kho / Vật tư có sẵn</span>
                {isPickerOpen ? (
                  <ChevronUp className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            </div>

            {isPickerOpen && (
              <div className="bg-slate-50 border border-blue-200 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Tìm theo tên vật tư, mã quy cách, tồn kho..."
                      className="w-full h-8 pl-8 pr-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                  <div className="inline-flex bg-white border border-slate-200 rounded-lg p-0.5 text-[11px] shrink-0">
                    {(
                      [
                        { id: 'all', label: 'Tất cả' },
                        { id: 'spare', label: 'Tồn kho' },
                        { id: 'purchase', label: 'Vật tư' },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setPickerCategory(cat.id)}
                        className={`px-2 py-1 rounded-md font-medium cursor-pointer ${
                          pickerCategory === cat.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-44 overflow-y-auto divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                  {combinedCatalog.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-400">
                      Không tìm thấy vật tư / tồn kho phù hợp.
                    </div>
                  ) : (
                    combinedCatalog.map(({ source, sourceLabel, item }) => (
                      <button
                        key={`${source}-${item.id}`}
                        type="button"
                        onClick={() => handleSelectCatalogItem(item)}
                        className="w-full px-3 py-2 text-left hover:bg-blue-50/70 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border shrink-0 ${
                                source === 'spare'
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {sourceLabel}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {item.name}
                            </span>
                          </div>
                          {item.specCode && (
                            <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                              {item.specCode}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          {item.quantity} {normalizeMaterialUnit(item.unit)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <input
              id="loan-item-name"
              type="text"
              value={itemName}
              onChange={(e) => {
                setItemName(e.target.value);
                if (errors.itemName) {
                  setErrors((prev) => {
                    const next = { ...prev };
                    delete next.itemName;
                    return next;
                  });
                }
              }}
              placeholder="Ví dụ: Phôi Bakelite, Máy cắt cầm tay, Đồng hồ so..."
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            {errors.itemName && (
              <p className="text-xs text-red-600">{errors.itemName}</p>
            )}

            {/* Quick suggestions */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-slate-400 mr-0.5">
                Gợi ý nhanh:
              </span>
              {QUICK_LOAN_ITEM_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    setItemName(suggestion);
                    setErrors((prev) => {
                      const next = { ...prev };
                      delete next.itemName;
                      return next;
                    });
                  }}
                  className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 rounded-md transition-colors cursor-pointer"
                >
                  + {suggestion}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Quy cách + Số lượng + Đơn vị */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label
                htmlFor="loan-specs"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Quy cách / Mã hiệu / Kích thước
              </label>
              <input
                id="loan-specs"
                type="text"
                value={specs}
                onChange={(e) => setSpecs(e.target.value)}
                placeholder="VD: Dày 10mm - 300x400, Makita..."
                className="w-full h-9 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="loan-quantity"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Số lượng <span className="text-red-500">*</span>
              </label>
              <input
                id="loan-quantity"
                type="number"
                step="0.01"
                min="0.01"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.quantity && (
                <p className="text-xs text-red-600 mt-0.5">{errors.quantity}</p>
              )}
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="loan-unit"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Đơn vị
              </label>
              <input
                id="loan-unit"
                type="text"
                list="loan-unit-presets"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <datalist id="loan-unit-presets">
                {UNIT_PRESETS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </div>

          {/* 4. Người vay & Người cho vay */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
            <div>
              <label
                htmlFor="loan-borrower"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Người vay / Nhóm mượn <span className="text-red-500">*</span>
                {loanDirection === 'IN' && (
                  <span className="ml-1 text-[10px] font-normal text-amber-700">
                    (Nhóm mình)
                  </span>
                )}
              </label>
              <input
                id="loan-borrower"
                type="text"
                value={borrowerName}
                onChange={(e) => {
                  setBorrowerName(e.target.value);
                  if (errors.borrowerName) {
                    setErrors((prev) => {
                      const next = { ...prev };
                      delete next.borrowerName;
                      return next;
                    });
                  }
                }}
                placeholder={
                  loanDirection === 'OUT'
                    ? 'VD: Anh Hùng - Nhóm JIG'
                    : selfActorLabel
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.borrowerName && (
                <p className="text-xs text-red-600 mt-0.5">
                  {errors.borrowerName}
                </p>
              )}
              {loanDirection === 'OUT' && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {QUICK_GROUP_SUGGESTIONS.map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => {
                        setBorrowerName((prev) => {
                          const cur = prev.trim();
                          if (!cur) return grp;
                          if (cur.includes(grp)) return cur;
                          return `${cur} - ${grp}`;
                        });
                      }}
                      className="px-1.5 py-0.5 text-[10px] font-medium text-slate-600 bg-white hover:bg-sky-50 hover:text-sky-800 border border-slate-200 rounded cursor-pointer"
                    >
                      + {grp}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="loan-lender"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Người cho vay / Nhóm giao đồ{' '}
                <span className="text-red-500">*</span>
                {loanDirection === 'OUT' && (
                  <span className="ml-1 text-[10px] font-normal text-sky-700">
                    (Nhóm mình)
                  </span>
                )}
              </label>
              <input
                id="loan-lender"
                type="text"
                value={lenderName}
                onChange={(e) => {
                  setLenderName(e.target.value);
                  if (errors.lenderName) {
                    setErrors((prev) => {
                      const next = { ...prev };
                      delete next.lenderName;
                      return next;
                    });
                  }
                }}
                placeholder={
                  loanDirection === 'IN'
                    ? 'VD: Anh Tuấn - Bảo trì'
                    : selfActorLabel
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.lenderName && (
                <p className="text-xs text-red-600 mt-0.5">
                  {errors.lenderName}
                </p>
              )}
              {loanDirection === 'IN' && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {QUICK_GROUP_SUGGESTIONS.map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => {
                        setLenderName((prev) => {
                          const cur = prev.trim();
                          if (!cur) return grp;
                          if (cur.includes(grp)) return cur;
                          return `${cur} - ${grp}`;
                        });
                      }}
                      className="px-1.5 py-0.5 text-[10px] font-medium text-slate-600 bg-white hover:bg-amber-50 hover:text-amber-800 border border-slate-200 rounded cursor-pointer"
                    >
                      + {grp}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 5. Thời gian vay, Ngày hẹn trả & Tình trạng */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="loan-borrow-time"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Thời gian vay <span className="text-red-500">*</span>
              </label>
              <input
                id="loan-borrow-time"
                type="datetime-local"
                value={borrowTime}
                onChange={(e) => setBorrowTime(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.borrowTime && (
                <p className="text-xs text-red-600 mt-0.5">
                  {errors.borrowTime}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="loan-expected-return"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Ngày hẹn trả
              </label>
              <input
                id="loan-expected-return"
                type="date"
                value={expectedReturnDate}
                onChange={(e) => setExpectedReturnDate(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <div className="mt-1 flex flex-wrap gap-1">
                {[
                  { label: 'Hôm nay', days: 0 },
                  { label: '+1 ngày', days: 1 },
                  { label: '+3 ngày', days: 3 },
                  { label: '+7 ngày', days: 7 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      setExpectedReturnDate(
                        opt.days === 0
                          ? getTodayIsoDate()
                          : addDaysToIsoDate(opt.days)
                      )
                    }
                    className="px-1.5 py-0.5 text-[10px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="loan-status"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Tình trạng
              </label>
              <select
                id="loan-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as LoanRawStatus)}
                className="w-full h-9 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="BORROWING">Chưa trả (Đang mượn)</option>
                <option value="RETURNED">Đã trả</option>
              </select>
            </div>
          </div>

          {status === 'RETURNED' && (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
              <label
                htmlFor="loan-actual-return"
                className="block text-xs font-semibold text-emerald-900 mb-1"
              >
                Thời gian trả thực tế
              </label>
              <input
                id="loan-actual-return"
                type="datetime-local"
                value={actualReturnDate}
                onChange={(e) => setActualReturnDate(e.target.value)}
                className="w-full sm:w-64 h-9 px-2.5 text-xs font-mono bg-white border border-emerald-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
          )}

          {/* 6. Hình ảnh bàn giao (Google Drive: VAY_MUON_DO) */}
          <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5 bg-slate-50/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <ImageIcon className="w-4 h-4 text-blue-600" aria-hidden="true" />
                <span>
                  Hình ảnh đối chiếu lúc bàn giao (Lưu Drive/{MATERIAL_DRIVE_FOLDER_NAME}/{LOAN_DRIVE_SUBFOLDER_NAME})
                </span>
              </div>
              {onOpenDriveWebhookModal && (
                <button
                  type="button"
                  onClick={onOpenDriveWebhookModal}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                    driveWebhookUrl
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                      : 'text-amber-900 bg-amber-50 border-amber-300 hover:bg-amber-100'
                  }`}
                >
                  <Settings className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {driveWebhookUrl ? 'Đã kết nối Drive' : 'Cài đặt Drive Webhook'}
                  </span>
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleImageFileChange(e)}
              className="hidden"
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handleCameraFileChange(e)}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isUploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {isUploadingImage ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Chọn ảnh từ máy</span>
              </button>

              <button
                type="button"
                disabled={isUploadingImage}
                onClick={() => cameraInputRef.current?.click()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-60 ${
                  isTouchOrMobile
                    ? 'text-white bg-emerald-600 hover:bg-emerald-700'
                    : 'text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Chụp ảnh bằng Camera</span>
              </button>

              <span className="text-[11px] text-slate-500">
                Hoặc nhấn <kbd className="px-1 py-0.5 bg-white border border-slate-300 rounded font-mono text-[10px]">Ctrl+V</kbd> để dán ảnh
              </span>
            </div>

            {imageNotice && (
              <div
                className={`text-xs px-2.5 py-1.5 rounded-lg border ${
                  imageNotice.startsWith('Lỗi') || imageNotice.startsWith('⚠')
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : imageNotice.startsWith('✓')
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}
              >
                {imageNotice}
              </div>
            )}

            {safePreviewImage && (
              <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-lg p-2.5">
                <img
                  src={displayPreviewSrc}
                  alt="Ảnh bàn giao vay mượn"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (driveFileId && !el.dataset.fallbackTried) {
                      el.dataset.fallbackTried = '1';
                      el.src = getGoogleDriveDirectImageUrl(driveFileId);
                    }
                  }}
                  className="w-14 h-14 object-cover rounded-lg border border-slate-200 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <Check
                      className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      Ảnh đã lưu trên Google Drive
                    </span>
                  </div>
                  <a
                    href={safePreviewImage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline truncate max-w-full"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{safePreviewImage}</span>
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImageUrl('');
                    setImageNotice('');
                  }}
                  aria-label="Xóa ảnh bàn giao"
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {!safePreviewImage && (
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <ImagePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Chưa có ảnh bàn giao (có thể bỏ qua và bổ sung sau ngay trên bảng)
                </span>
              </div>
            )}

            {errors.imageUrl && (
              <p className="text-xs text-red-600">{errors.imageUrl}</p>
            )}
          </div>

          {/* 7. Ghi chú */}
          <div>
            <label
              htmlFor="loan-user-note"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Ghi chú thêm (tình trạng máy, vị trí sử dụng, lý do mượn...)
            </label>
            <textarea
              id="loan-user-note"
              rows={2}
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              placeholder="Ví dụ: Mượn gá lắp trên máy Line 2, kèm 2 viên pin và sạc..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {errors.submit && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-800"
            >
              {errors.submit}
            </div>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving || isUploadingImage}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {isSaving && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>
                {isSaving
                  ? 'Đang lưu...'
                  : editingItem
                  ? 'Lưu thay đổi'
                  : 'Lưu phiếu vay mượn'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
