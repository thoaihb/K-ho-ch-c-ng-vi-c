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
  Boxes,
  Camera,
  Check,
  ChevronDown,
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
  MATERIAL_DRIVE_FOLDER_NAME,
  MATERIAL_DRIVE_SUBFOLDER_NAME,
  createCameraCaptureFiles,
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveLh3ImageUrl,
  getGoogleDriveWebhookUrl,
  isGoogleDriveImageUrl,
  isTouchOrSmallViewport,
  uploadMaterialImageToDrive,
} from '../services/googleDriveWebhook';
import { MaterialItem } from '../types/workplan';
import { isImageFile } from '../utils/imageCompressor';
import {
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import {
  SPARE_PART_CATEGORIES,
  SparePartCategory,
  SparePartViewItem,
  buildSparePartMaterialPayload,
  generateNextSparePartCode,
  normalizeSparePartCategory,
} from '../utils/spareParts';
import { getTodayIsoDate } from '../utils/workplan';

interface SparePartFormModalProps {
  isOpen: boolean;
  editingItem: SparePartViewItem | null;
  existingItems: SparePartViewItem[];
  purchaseMaterials?: MaterialItem[];
  onClose: () => void;
  onSave: (
    payload: Omit<MaterialItem, 'id' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void> | void;
  onOpenDriveWebhookModal?: () => void;
  onOpenMaterialPicker?: () => void;
}

const UNIT_PRESETS = ['PCS', 'SET', 'm', 'bộ', 'cuộn', 'hộp'];

export function SparePartFormModal({
  isOpen,
  editingItem,
  existingItems,
  purchaseMaterials = [],
  onClose,
  onSave,
  onOpenDriveWebhookModal,
  onOpenMaterialPicker,
}: SparePartFormModalProps) {
  const [partCode, setPartCode] = useState('');
  const [category, setCategory] = useState<SparePartCategory>('Linh kiện chung');
  const [name, setName] = useState('');
  const [nameCn, setNameCn] = useState('');
  const [specCode, setSpecCode] = useState('');
  const [location, setLocation] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [minStock, setMinStock] = useState('2');
  const [unit, setUnit] = useState('PCS');
  const [supplierLink, setSupplierLink] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [userNote, setUserNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [driveWebhookUrl, setDriveWebhookUrl] = useState(() =>
    getGoogleDriveWebhookUrl()
  );
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageNotice, setImageNotice] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [quickSearchText, setQuickSearchText] = useState('');
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState(false);
  const [selectedMaterialHint, setSelectedMaterialHint] = useState<string | null>(null);
  const [matchedExistingItem, setMatchedExistingItem] =
    useState<SparePartViewItem | null>(null);
  const [mergeWithExisting, setMergeWithExisting] = useState(true);

  const [isTouchOrMobile, setIsTouchOrMobile] = useState(() =>
    isTouchOrSmallViewport()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const locationInputRef = useRef<HTMLInputElement | null>(null);
  const quickSearchContainerRef = useRef<HTMLDivElement | null>(null);
  const existingRef = useRef(existingItems);
  existingRef.current = existingItems;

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
      setPartCode(editingItem.partCode);
      setCategory(editingItem.category);
      setName(editingItem.name);
      setNameCn(editingItem.nameCn || '');
      setSpecCode(editingItem.specCode);
      setLocation(editingItem.location);
      setQuantity(String(editingItem.quantity));
      setMinStock(String(editingItem.minStock));
      setUnit(normalizeMaterialUnit(editingItem.unit));
      setSupplierLink(editingItem.supplierLink || '');
      setImageUrl(editingItem.imageUrl || '');
      setUserNote(editingItem.userNote || '');
    } else {
      setPartCode(generateNextSparePartCode(existingRef.current));
      setCategory('Linh kiện chung');
      setName('');
      setNameCn('');
      setSpecCode('');
      setLocation('');
      setQuantity('1');
      setMinStock('2');
      setUnit('PCS');
      setSupplierLink('');
      setImageUrl('');
      setUserNote('');
    }
    setImageNotice('');
    setIsUploadingImage(false);
    setIsSaving(false);
    setQuickSearchText('');
    setIsQuickSearchOpen(false);
    setSelectedMaterialHint(null);
    setMatchedExistingItem(null);
    setMergeWithExisting(true);
    setErrors({});
  }, [isOpen, editingItem]);

  useEffect(() => {
    if (!isQuickSearchOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        quickSearchContainerRef.current &&
        !quickSearchContainerRef.current.contains(e.target as Node)
      ) {
        setIsQuickSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isQuickSearchOpen]);

  const matchingMaterials = useMemo(() => {
    const q = quickSearchText.trim().toLowerCase();
    if (!q) return purchaseMaterials.slice(0, 30);
    return purchaseMaterials
      .filter((mat) => {
        const hay = [
          mat.id,
          mat.name,
          mat.nameCn || '',
          mat.specCode || '',
          mat.projectName || '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 30);
  }, [purchaseMaterials, quickSearchText]);

  const handleSelectMaterial = (mat: MaterialItem) => {
    setName(mat.name);
    setNameCn(mat.nameCn || '');
    setSpecCode(mat.specCode || '');
    setUnit(normalizeMaterialUnit(mat.unit || 'PCS'));
    setSupplierLink(mat.supplierLink || '');
    setImageUrl(mat.imageUrl || '');
    setCategory(normalizeSparePartCategory(`${mat.name} ${mat.specCode || ''}`));
    setQuantity(String(mat.quantity > 0 ? mat.quantity : 1));

    if (mat.imageUrl && isGoogleDriveImageUrl(mat.imageUrl)) {
      setImageNotice(
        '✓ Đã đồng bộ nguyên link ảnh Google Drive từ Vật tư chung (không tải lại).'
      );
    } else {
      setImageNotice('');
    }

    const normName = mat.name.trim().toLowerCase();
    const normSpec = (mat.specCode || '').trim().toLowerCase();
    const existing = existingItems.find(
      (sp) =>
        sp.name.trim().toLowerCase() === normName &&
        (sp.specCode || '').trim().toLowerCase() === normSpec
    );

    if (existing) {
      setMatchedExistingItem(existing);
      setMergeWithExisting(true);
      setPartCode(existing.partCode);
      if (existing.location) setLocation(existing.location);
      if (Number.isFinite(existing.minStock)) {
        setMinStock(String(existing.minStock));
      }
      if (existing.category) setCategory(existing.category);
    } else {
      setMatchedExistingItem(null);
      setMergeWithExisting(true);
      setPartCode(generateNextSparePartCode(existingItems));
    }

    setErrors({});
    setSelectedMaterialHint(mat.name);
    setQuickSearchText(mat.name);
    setIsQuickSearchOpen(false);
    window.setTimeout(() => {
      locationInputRef.current?.focus();
    }, 30);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const processImageFile = async (file: File, isCameraCapture = false) => {
    if (!isImageFile(file.name, file.type)) {
      setImageNotice('Lỗi: Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WEBP...).');
      return;
    }

    if (!getGoogleDriveWebhookUrl()) {
      setImageNotice(
        `⚠ Chưa cấu hình Google Apps Script Webhook URL để tải ảnh lên thư mục ${MATERIAL_DRIVE_SUBFOLDER_NAME}.`
      );
      return;
    }

    const preparedFile = isCameraCapture
      ? createCameraCaptureFiles([file])[0]
      : file;

    setIsUploadingImage(true);
    setImageNotice(
      isCameraCapture
        ? 'Đang tải ảnh chụp lên Google Drive...'
        : `Đang tải ảnh "${preparedFile.name}" lên thư mục ${MATERIAL_DRIVE_FOLDER_NAME}/${MATERIAL_DRIVE_SUBFOLDER_NAME}...`
    );

    try {
      const uploaded = await uploadMaterialImageToDrive(preparedFile, {
        fileName: preparedFile.name,
        isCameraCapture,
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
          ? `✓ Đã tải ảnh chụp (${preparedFile.name}) lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME}) thành công!`
          : `✓ Đã tải ảnh lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME}) thành công!`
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
    const clipItems = Array.from(e.clipboardData?.items ?? []);
    const imageItem = clipItems.find((item) => item.type.startsWith('image/'));
    if (!imageItem) return;

    const blob = imageItem.getAsFile();
    if (!blob) return;

    e.preventDefault();
    const ext = blob.type.split('/')[1] || 'png';
    const namedFile = new File(
      [blob],
      `ton-kho-${partCode || 'lk'}-${Date.now()}.${ext}`,
      { type: blob.type || 'image/png' }
    );
    void processImageFile(namedFile);
  };

  const resolveDisplayImageUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed || /^data:/i.test(trimmed)) return '';
    const safe = sanitizeSafeHttpUrl(trimmed);
    if (!safe) return '';
    const driveId = extractGoogleDriveFileId(safe);
    return driveId ? getGoogleDriveLh3ImageUrl(driveId) : safe;
  };

  const normalizedSupplierLink = sanitizeSafeHttpUrl(supplierLink);
  const previewImgSrc = resolveDisplayImageUrl(imageUrl);
  const previewDriveId = extractGoogleDriveFileId(previewImgSrc);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    const parsedQty = Number(quantity);
    const parsedMin = Number(minStock);

    if (!partCode.trim()) {
      nextErrors.partCode = 'Vui lòng nhập mã linh kiện (ví dụ: LK-001).';
    }
    if (!name.trim()) {
      nextErrors.name = 'Vui lòng nhập tên linh kiện tiếng Việt.';
    }
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      nextErrors.quantity = 'Số lượng tồn thực tế phải >= 0.';
    }
    if (!Number.isFinite(parsedMin) || parsedMin < 0) {
      nextErrors.minStock = 'Định mức tối thiểu phải >= 0.';
    }
    if (supplierLink.trim() && !sanitizeSafeHttpUrl(supplierLink)) {
      nextErrors.supplierLink =
        'Link mua bổ sung phải bắt đầu bằng http://, https:// hoặc tên miền Taobao/1688.';
    }
    if (/^data:/i.test(imageUrl.trim())) {
      nextErrors.imageUrl =
        'Không lưu chuỗi Base64 vào Supabase. Vui lòng tải ảnh qua Google Drive Webhook.';
    } else if (imageUrl.trim() && !sanitizeSafeHttpUrl(imageUrl)) {
      nextErrors.imageUrl =
        'URL hình ảnh phải là đường dẫn http:// hoặc https:// hợp lệ.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSaving(true);
    try {
      const cleanImage = resolveDisplayImageUrl(imageUrl);
      const isMergingExisting = Boolean(
        !editingItem && matchedExistingItem && mergeWithExisting
      );
      const effectiveQty = isMergingExisting && matchedExistingItem
        ? Math.round((matchedExistingItem.quantity + parsedQty) * 100) / 100
        : parsedQty;
      const targetExistingId = editingItem?.id ?? (isMergingExisting ? matchedExistingItem?.id : undefined);

      const payload = buildSparePartMaterialPayload({
        partCode: partCode.trim(),
        category,
        name: name.trim(),
        nameCn: nameCn.trim(),
        specCode: specCode.trim(),
        location: location.trim(),
        quantity: effectiveQty,
        minStock: parsedMin,
        unit: normalizeMaterialUnit(unit),
        supplierLink: normalizedSupplierLink,
        imageUrl: cleanImage,
        userNote: userNote.trim(),
        projectName:
          editingItem?.raw.projectName ??
          (isMergingExisting ? matchedExistingItem?.raw.projectName : undefined),
      });
      await onSave(payload, targetExistingId);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spare-part-modal-title"
      onPaste={handleModalPaste}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2
              id="spare-part-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {editingItem
                ? 'Chỉnh sửa linh kiện tồn kho dự phòng'
                : 'Thêm linh kiện vào Tồn kho dự phòng'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Lưu trữ song ngữ Việt - Trung, vị trí tủ/kệ, định mức tối thiểu và ảnh Google Drive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu linh kiện dự phòng"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Nút Chọn từ Vật tư & Linh kiện chung ở đầu Form thêm mới */}
        {onOpenMaterialPicker && !editingItem && (
          <div className="px-6 py-2.5 bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 border-b border-sky-200/80 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs text-sky-950 font-medium">
              <Boxes className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Đã có danh sách vật tư chung trên hệ thống?</span>
            </div>
            <button
              type="button"
              onClick={onOpenMaterialPicker}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 rounded-lg shadow-xs cursor-pointer transition-all shrink-0"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>+ Chọn từ Vật tư & Linh kiện chung</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {/* Điền nhanh từ danh sách Vật tư chung */}
          {!editingItem && (
            <div
              ref={quickSearchContainerRef}
              className="relative bg-sky-50/80 border border-sky-200 rounded-xl p-3.5 transition-all"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="sp-quick-material-search"
                  className="text-xs font-bold text-sky-950 flex items-center gap-1.5"
                >
                  <Search className="w-3.5 h-3.5 text-sky-700" />
                  <span>Điền nhanh từ danh sách Vật tư chung...</span>
                </label>
                {selectedMaterialHint && (
                  <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span>Đã điền tự động</span>
                  </span>
                )}
              </div>

              <div className="relative flex items-center">
                <input
                  id="sp-quick-material-search"
                  type="text"
                  role="combobox"
                  aria-expanded={isQuickSearchOpen}
                  aria-autocomplete="list"
                  value={quickSearchText}
                  onChange={(e) => {
                    setQuickSearchText(e.target.value);
                    setIsQuickSearchOpen(true);
                  }}
                  onFocus={() => setIsQuickSearchOpen(true)}
                  onClick={() => setIsQuickSearchOpen(true)}
                  placeholder={
                    purchaseMaterials.length > 0
                      ? 'Chọn hoặc gõ tên Việt, tiếng Trung, quy cách / model...'
                      : 'Chưa có vật tư nào trong mục Vật tư & Linh kiện chung'
                  }
                  className="w-full h-9 pl-3 pr-14 text-xs bg-white border border-sky-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                  {quickSearchText && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickSearchText('');
                        setSelectedMaterialHint(null);
                        setMatchedExistingItem(null);
                        setPartCode(generateNextSparePartCode(existingItems));
                        setIsQuickSearchOpen(true);
                      }}
                      aria-label="Xóa tìm kiếm nhanh"
                      className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsQuickSearchOpen((prev) => !prev)}
                    aria-label="Mở danh sách chọn nhanh vật tư chung"
                    className="text-slate-500 hover:text-blue-700 p-1 cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        isQuickSearchOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>

                {/* Dropdown Results */}
                {isQuickSearchOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-2xl max-h-64 overflow-y-auto z-40 divide-y divide-slate-100">
                    {purchaseMaterials.length === 0 ? (
                      <div className="px-3.5 py-4 text-xs text-slate-500 text-center">
                        Chưa có vật tư nào trong mục Vật tư &amp; Linh kiện chung.
                      </div>
                    ) : matchingMaterials.length === 0 ? (
                      <div className="px-3.5 py-3 text-xs text-slate-500 text-center">
                        Không tìm thấy vật tư nào khớp với &quot;{quickSearchText}&quot;
                      </div>
                    ) : (
                      matchingMaterials.map((mat) => {
                        const thumb = resolveDisplayImageUrl(mat.imageUrl || '');
                        const matDriveId = extractGoogleDriveFileId(
                          mat.imageUrl || ''
                        );
                        const alreadyInSpare = existingItems.find(
                          (sp) =>
                            sp.name.trim().toLowerCase() ===
                              mat.name.trim().toLowerCase() &&
                            (sp.specCode || '').trim().toLowerCase() ===
                              (mat.specCode || '').trim().toLowerCase()
                        );
                        return (
                          <div
                            key={mat.id}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectMaterial(mat);
                            }}
                            className="px-3.5 py-2.5 hover:bg-sky-50/80 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={mat.name}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    const el = e.currentTarget;
                                    if (matDriveId && !el.dataset.fallbackTried) {
                                      el.dataset.fallbackTried = '1';
                                      el.src =
                                        getGoogleDriveDirectImageUrl(matDriveId);
                                    } else {
                                      el.style.display = 'none';
                                    }
                                  }}
                                  className="w-8 h-8 rounded object-cover border border-slate-200 bg-white shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-3.5 h-3.5 text-slate-300" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {mat.name}
                                </div>
                                {mat.nameCn && (
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {mat.nameCn}
                                  </div>
                                )}
                                <div className="text-[11px] font-mono text-slate-600 truncate">
                                  {mat.specCode || '—'}
                                  {mat.projectName ? ` · ${mat.projectName}` : ''}
                                  {alreadyInSpare
                                    ? ` · Đã có [${alreadyInSpare.partCode}: ${alreadyInSpare.quantity} ${alreadyInSpare.unit}]`
                                    : ''}
                                </div>
                              </div>
                            </div>
                            <span className="text-[11px] text-blue-700 font-semibold px-2 py-1 rounded bg-blue-50 border border-blue-200 shrink-0">
                              Điền vào form →
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {matchedExistingItem && (
                <div className="mt-2.5 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950 space-y-1.5">
                  <div className="font-semibold">
                    Linh kiện này đã có trong Tồn kho dự phòng ([{matchedExistingItem.partCode}] · Tồn hiện tại:{' '}
                    <span className="font-mono">
                      {matchedExistingItem.quantity} {matchedExistingItem.unit}
                    </span>
                    ).
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMergeWithExisting(true);
                        setPartCode(matchedExistingItem.partCode);
                      }}
                      className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                        mergeWithExisting
                          ? 'bg-emerald-600 border-emerald-700 text-white font-semibold'
                          : 'bg-white border-amber-300 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      Cộng dồn vào [{matchedExistingItem.partCode}] (Sau lưu:{' '}
                      {Math.round(
                        (matchedExistingItem.quantity +
                          (Number(quantity) || 0)) *
                          100
                      ) / 100}{' '}
                      {normalizeMaterialUnit(unit)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMergeWithExisting(false);
                        setPartCode(generateNextSparePartCode(existingItems));
                      }}
                      className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                        !mergeWithExisting
                          ? 'bg-slate-800 border-slate-900 text-white font-semibold'
                          : 'bg-white border-amber-300 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      Tạo mã mới ({generateNextSparePartCode(existingItems)})
                    </button>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-sky-800/80 mt-1.5">
                Chọn vật tư để tự động điền Tên Việt/Trung, Quy cách, Đơn vị, Link mua và Ảnh Google Drive; sau đó nhập Vị trí lưu kho rồi bấm Lưu.
              </p>
            </div>
          )}

          {/* Mã linh kiện & Nhóm linh kiện */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="sp-part-code"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Mã linh kiện <span className="text-red-600">*</span>
              </label>
              <input
                id="sp-part-code"
                type="text"
                placeholder="Ví dụ: LK-001, CB-M12"
                value={partCode}
                onChange={(e) => setPartCode(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.partCode && (
                <p className="mt-1 text-xs text-red-600">{errors.partCode}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="sp-category"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Nhóm linh kiện
              </label>
              <select
                id="sp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as SparePartCategory)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {SPARE_PART_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Tên Việt & Tên Trung */}
          <div className="grid grid-cols-1 gap-3.5">
            <div>
              <label
                htmlFor="sp-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Tên linh kiện (Tiếng Việt) <span className="text-red-600">*</span>
              </label>
              <input
                id="sp-name"
                type="text"
                placeholder="Ví dụ: Cảm biến tiệm cận M12 NPN NO"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.name && (
                <p className="mt-1 text-xs text-red-600">{errors.name}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="sp-name-cn"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Tên tiếng Trung (tùy chọn)
              </label>
              <input
                id="sp-name-cn"
                type="text"
                placeholder="Ví dụ: 电感式接近开关 M12 NPN 常开"
                value={nameCn}
                onChange={(e) => setNameCn(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          {/* Quy cách & Vị trí lưu kho */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="sp-spec"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Quy cách / Thông số
              </label>
              <textarea
                id="sp-spec"
                rows={2}
                placeholder="Ví dụ: Omron E2E-X3D1-N 24VDC"
                value={specCode}
                onChange={(e) => setSpecCode(e.target.value)}
                className="w-full p-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="sp-location"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Vị trí lưu kho (Tủ / Kệ / Ngăn)
              </label>
              <input
                ref={locationInputRef}
                id="sp-location"
                type="text"
                placeholder="Ví dụ: Tủ A - Ngăn 2, Kệ điện 01..."
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          {/* Tồn thực tế, Định mức tối thiểu & Đơn vị */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="sp-qty"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Tồn thực tế <span className="text-red-600">*</span>
              </label>
              <input
                id="sp-qty"
                type="number"
                min="0"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.quantity && (
                <p className="mt-1 text-xs text-red-600">{errors.quantity}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="sp-min-stock"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Định mức tối thiểu <span className="text-red-600">*</span>
              </label>
              <input
                id="sp-min-stock"
                type="number"
                min="0"
                step="any"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.minStock && (
                <p className="mt-1 text-xs text-red-600">{errors.minStock}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="sp-unit"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Đơn vị tính
              </label>
              <input
                id="sp-unit"
                type="text"
                placeholder="PCS, SET, m..."
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {UNIT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setUnit(preset)}
                    className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer transition-colors ${
                      unit.trim().toLowerCase() === preset.toLowerCase()
                        ? 'bg-blue-50 border-blue-300 text-blue-700 font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Link mua bổ sung */}
          <div>
            <label
              htmlFor="sp-supplier-link"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Link mua bổ sung (Taobao / 1688 / NCC)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="sp-supplier-link"
                type="text"
                placeholder="https://item.taobao.com/item.htm?id=..."
                value={supplierLink}
                onChange={(e) => setSupplierLink(e.target.value)}
                className="flex-1 h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {normalizedSupplierLink && (
                <a
                  href={normalizedSupplierLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 hover:bg-purple-100 rounded-lg shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mở Link</span>
                </a>
              )}
            </div>
            {errors.supplierLink && (
              <p className="mt-1 text-xs text-red-600">{errors.supplierLink}</p>
            )}
          </div>

          {/* Hình ảnh linh kiện -> Google Drive */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-semibold text-slate-700">
                Hình ảnh linh kiện (Tự động lưu lên Google Drive /{' '}
                {MATERIAL_DRIVE_SUBFOLDER_NAME})
              </span>
              {onOpenDriveWebhookModal && (
                <button
                  type="button"
                  onClick={onOpenDriveWebhookModal}
                  className={`inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer ${
                    driveWebhookUrl
                      ? 'text-emerald-700 hover:text-emerald-900'
                      : 'text-amber-700 hover:text-amber-900 font-semibold'
                  }`}
                >
                  <Settings className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {driveWebhookUrl
                      ? 'Đã kết nối Drive Webhook'
                      : 'Cài đặt Drive Webhook'}
                  </span>
                </button>
              )}
            </div>

            <div className="border border-dashed border-slate-300 rounded-xl p-3.5 bg-slate-50/70 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                {previewImgSrc ? (
                  <div className="relative w-20 h-20 rounded-lg border border-slate-200 bg-white overflow-hidden shrink-0">
                    <img
                      src={previewImgSrc}
                      alt={name || 'Ảnh linh kiện'}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (previewDriveId && !target.dataset.fallbackTried) {
                          target.dataset.fallbackTried = '1';
                          target.src = getGoogleDriveDirectImageUrl(previewDriveId);
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                    {isGoogleDriveImageUrl(previewImgSrc) && (
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[9px] font-bold bg-emerald-600 text-white rounded-sm">
                        Drive
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setImageUrl('');
                        setImageNotice('');
                      }}
                      aria-label="Xóa ảnh linh kiện"
                      className="absolute top-1 right-1 p-1 bg-slate-900/75 hover:bg-red-600 text-white rounded cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="w-20 h-20 rounded-lg border border-slate-200 bg-white flex flex-col items-center justify-center text-slate-400 shrink-0">
                    <ImagePlus className="w-6 h-6" aria-hidden="true" />
                    <span className="text-[10px] mt-1">Chưa có ảnh</span>
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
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
                    <button
                      type="button"
                      disabled={isUploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {isUploadingImage ? 'Đang tải lên Drive...' : 'Chọn ảnh từ máy'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isUploadingImage}
                      onClick={() => cameraInputRef.current?.click()}
                      title="Mở Camera sau chụp ảnh linh kiện và tải thẳng lên Google Drive"
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border cursor-pointer disabled:opacity-50 transition-colors ${
                        isTouchOrMobile
                          ? 'font-semibold text-white bg-emerald-600 border-emerald-700 hover:bg-emerald-700 shadow-xs'
                          : 'font-semibold text-white bg-emerald-600 border-emerald-700 hover:bg-emerald-700 lg:font-medium lg:text-slate-600 lg:bg-white lg:border-slate-300 lg:hover:bg-slate-50 lg:shadow-none'
                      }`}
                    >
                      {isUploadingImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Chụp ảnh</span>
                    </button>
                    <span className="text-[11px] text-slate-500">
                      hoặc <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[10px] font-mono">Ctrl+V</kbd> để dán ảnh
                    </span>
                  </div>

                  <input
                    type="text"
                    aria-label="URL ảnh linh kiện"
                    placeholder="https://lh3.googleusercontent.com/d/... hoặc link ảnh công khai"
                    value={imageUrl.startsWith('data:') ? '' : imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    className="w-full h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  {errors.imageUrl && (
                    <p className="text-xs text-red-600">{errors.imageUrl}</p>
                  )}
                </div>
              </div>

              {imageNotice && (
                <p
                  className={`text-xs ${
                    imageNotice.startsWith('✓')
                      ? 'text-emerald-700 font-medium'
                      : imageNotice.startsWith('⚠')
                      ? 'text-amber-800 font-medium'
                      : imageNotice.startsWith('Lỗi')
                      ? 'text-red-600 font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  {imageNotice}
                </p>
              )}
            </div>
          </div>

          {/* Ghi chú */}
          <div>
            <label
              htmlFor="sp-notes"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Ghi chú bảo trì / lưu ý kỹ thuật
            </label>
            <textarea
              id="sp-notes"
              rows={2}
              placeholder="Ví dụ: Dùng thay thế cho các trạm cấp phôi hoặc cụm hàn..."
              value={userNote}
              onChange={(e) => setUserNote(e.target.value)}
              className="w-full p-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs font-mono text-slate-400">
              Cập nhật: {getTodayIsoDate()}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSaving || isUploadingImage}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer disabled:opacity-50"
              >
                {isSaving
                  ? 'Đang lưu...'
                  : editingItem
                  ? 'Lưu thay đổi'
                  : 'Lưu vào Tồn kho'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
