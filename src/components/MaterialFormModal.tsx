import {
  ChangeEvent,
  ClipboardEvent,
  FormEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Camera,
  Check,
  Circle,
  ExternalLink,
  ImagePlus,
  Loader2,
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
import {
  AuditLogEntry,
  IncidentEntry,
  MATERIAL_STATUSES,
  MachineProject,
  MaterialItem,
  MaterialStatus,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { isImageFile } from '../utils/imageCompressor';
import { findMachineForRecord } from '../utils/machines';
import {
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import { getTodayIsoDate } from '../utils/workplan';
import {
  MachineSelectWithQuickAdd,
  QuickAddMachineInput,
} from './MachineSelectWithQuickAdd';

interface MaterialFormModalProps {
  isOpen: boolean;
  editingItem: MaterialItem | null;
  defaultMachineId?: string;
  machines: MachineProject[];
  currentUser?: TeamMember | null;
  tasks?: WorkTask[];
  incidents?: IncidentEntry[];
  auditLogs?: AuditLogEntry[];
  onClose: () => void;
  onQuickCreateMachine: (data: QuickAddMachineInput) => MachineProject;
  onSave: (
    data: Omit<MaterialItem, 'id' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void> | void;
  onOpenDriveWebhookModal?: () => void;
}

const UNIT_PRESETS = ['PCS', 'SET', 'm', 'bộ', 'cuộn', 'hộp'];

export function MaterialFormModal({
  isOpen,
  editingItem,
  defaultMachineId,
  machines,
  currentUser = null,
  tasks = [],
  incidents = [],
  auditLogs = [],
  onClose,
  onQuickCreateMachine,
  onSave,
  onOpenDriveWebhookModal,
}: MaterialFormModalProps) {
  const [name, setName] = useState('');
  const [nameCn, setNameCn] = useState('');
  const [specCode, setSpecCode] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('PCS');
  const [supplierLink, setSupplierLink] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [machineId, setMachineId] = useState('');
  const [projectName, setProjectName] = useState('');
  const [status, setStatus] = useState<MaterialStatus>('Cần đặt');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [driveWebhookUrl, setDriveWebhookUrl] = useState(() =>
    getGoogleDriveWebhookUrl()
  );
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageNotice, setImageNotice] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [isTouchOrMobile, setIsTouchOrMobile] = useState(() =>
    isTouchOrSmallViewport()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const machinesRef = useRef(machines);
  machinesRef.current = machines;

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
    const currentMachines = machinesRef.current;
    if (editingItem) {
      const matched = findMachineForRecord(
        currentMachines,
        editingItem.machineId,
        editingItem.projectName
      );
      setName(editingItem.name);
      setNameCn(editingItem.nameCn || '');
      setSpecCode(editingItem.specCode);
      setQuantity(String(editingItem.quantity));
      setUnit(normalizeMaterialUnit(editingItem.unit));
      setSupplierLink(editingItem.supplierLink || '');
      setImageUrl(editingItem.imageUrl || '');
      setMachineId(matched?.id ?? editingItem.machineId ?? '');
      setProjectName(matched?.name ?? editingItem.projectName);
      setStatus(editingItem.status);
      setNotes(editingItem.notes);
    } else {
      const preselected = defaultMachineId
        ? currentMachines.find((m) => m.id === defaultMachineId)
        : undefined;
      setName('');
      setNameCn('');
      setSpecCode('');
      setQuantity('1');
      setUnit('PCS');
      setSupplierLink('');
      setImageUrl('');
      setMachineId(preselected?.id ?? '');
      setProjectName(preselected?.name ?? '');
      setStatus('Cần đặt');
      setNotes('');
    }
    setImageNotice('');
    setIsUploadingImage(false);
    setIsSaving(false);
    setErrors({});
  }, [isOpen, editingItem, defaultMachineId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const processImageFile = async (file: File, isCameraCapture = false) => {
    if (!isImageFile(file.name, file.type)) {
      setImageNotice('Lỗi: Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WEBP...).');
      return;
    }

    const webhookUrl = getGoogleDriveWebhookUrl();
    if (!webhookUrl) {
      setImageNotice(
        `⚠ Chưa cấu hình Google Apps Script Webhook URL. Vui lòng bấm "Cài đặt Drive Webhook" để kết nối trước khi tải ảnh lên thư mục ${MATERIAL_DRIVE_SUBFOLDER_NAME} (tuyệt đối không lưu Base64 vào Supabase).`
      );
      return;
    }

    const preparedFile = isCameraCapture
      ? createCameraCaptureFiles([file])[0]
      : file;

    setIsUploadingImage(true);
    setImageNotice('Đang tối ưu & tải ảnh lên Drive...');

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
      const msg = err instanceof Error ? err.message : String(err);
      setImageNotice(
        `Lỗi tải ảnh lên Google Drive: ${msg} — Hệ thống không lưu Base64 vào Supabase.`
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
      `vat-tu-${Date.now()}.${ext}`,
      { type: blob.type || 'image/png' }
    );
    void processImageFile(namedFile);
  };

  const normalizedSupplierLink = sanitizeSafeHttpUrl(supplierLink);

  const resolveDisplayImageUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^data:/i.test(trimmed)) return '';
    const safe = sanitizeSafeHttpUrl(trimmed);
    if (!safe) return '';
    const driveId = extractGoogleDriveFileId(safe);
    if (driveId) {
      return getGoogleDriveLh3ImageUrl(driveId);
    }
    return safe;
  };

  const previewImgSrc = resolveDisplayImageUrl(imageUrl);
  const previewDriveId = extractGoogleDriveFileId(previewImgSrc);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    const parsedQty = Number(quantity);

    if (!name.trim()) {
      nextErrors.name = 'Vui lòng nhập tên vật tư tiếng Việt.';
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      nextErrors.quantity = 'Số lượng phải lớn hơn 0.';
    }
    if (supplierLink.trim() && !sanitizeSafeHttpUrl(supplierLink)) {
      nextErrors.supplierLink =
        'Link mua hàng phải bắt đầu bằng http:// hoặc https://.';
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
      await onSave(
        {
          name: name.trim(),
          ...(nameCn.trim() ? { nameCn: nameCn.trim() } : {}),
          specCode: specCode.trim(),
          quantity: Math.round(parsedQty * 100) / 100,
          unit: normalizeMaterialUnit(unit),
          ...(normalizedSupplierLink
            ? { supplierLink: normalizedSupplierLink }
            : {}),
          ...(cleanImage ? { imageUrl: cleanImage } : {}),
          ...(machineId ? { machineId } : {}),
          projectName: projectName.trim(),
          status,
          notes: notes.trim(),
        },
        editingItem?.id
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="material-modal-title"
      onPaste={handleModalPaste}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2
              id="material-modal-title"
              className="text-base font-bold text-slate-900"
            >
              {editingItem
                ? 'Chỉnh sửa vật tư & linh kiện'
                : 'Thêm vật tư & linh kiện mới'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hỗ trợ song ngữ Việt - Trung, link Taobao/1688 và dán ảnh nhanh bằng Ctrl+V
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu vật tư"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {/* Tên tiếng Việt & Tên tiếng Trung */}
          <div className="grid grid-cols-1 gap-3.5">
            <div>
              <label
                htmlFor="mat-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Tên tiếng Việt <span className="text-red-600">*</span>
              </label>
              <input
                id="mat-name"
                type="text"
                placeholder="Ví dụ: Hộp số Servo chữ T 400W"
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
                htmlFor="mat-name-cn"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Tên tiếng Trung (tùy chọn)
              </label>
              <input
                id="mat-name-cn"
                type="text"
                placeholder="Ví dụ: T型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机"
                value={nameCn}
                onChange={(e) => setNameCn(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          {/* Quy cách (multi-line) */}
          <div>
            <label
              htmlFor="mat-spec"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Quy cách / Thông số kỹ thuật (Specs)
            </label>
            <textarea
              id="mat-spec"
              rows={3}
              placeholder="Ví dụ:&#10;60伺服二级速比 1:60&#10;PLF042-10-S2-P2 减速比 1:10 P.C.D Φ46"
              value={specCode}
              onChange={(e) => setSpecCode(e.target.value)}
              className="w-full p-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {/* Số lượng & Đơn vị */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="mat-qty"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Số lượng <span className="text-red-600">*</span>
              </label>
              <input
                id="mat-qty"
                type="number"
                min="0.01"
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
                htmlFor="mat-unit"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Đơn vị tính
              </label>
              <input
                id="mat-unit"
                type="text"
                placeholder="PCS, SET, m, bộ..."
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

          {/* Link mua hàng */}
          <div>
            <label
              htmlFor="mat-supplier-link"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Link mua hàng (Taobao / 1688 / NCC)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="mat-supplier-link"
                type="url"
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

          {/* Hình ảnh linh kiện */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-semibold text-slate-700">
                Hình ảnh linh kiện (Tự động tải lên Google Drive / {MATERIAL_DRIVE_SUBFOLDER_NAME})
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
              {!driveWebhookUrl && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                  <span>
                    Chưa cấu hình Google Apps Script Webhook URL. Hãy cấu hình trước khi tải hoặc dán ảnh (không lưu Base64 vào Supabase).
                  </span>
                  {onOpenDriveWebhookModal && (
                    <button
                      type="button"
                      onClick={onOpenDriveWebhookModal}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded shrink-0 cursor-pointer"
                    >
                      Cài đặt ngay
                    </button>
                  )}
                </div>
              )}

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
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[9px] font-bold bg-emerald-600 text-white rounded-sm shadow-xs">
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
                      hoặc bấm <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[10px] font-mono">Ctrl+V</kbd> để dán ảnh và tải lên Google Drive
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

          {/* Máy / Dự án sử dụng */}
          <MachineSelectWithQuickAdd
            id="mat-project"
            label="Máy / Dự án sử dụng (tùy chọn)"
            required={false}
            machines={machines}
            selectedMachineId={machineId}
            legacyFallbackName={projectName}
            error={errors.projectName}
            currentUser={currentUser}
            tasks={tasks}
            incidents={incidents}
            auditLogs={auditLogs}
            onChange={(sel) => {
              setMachineId(sel.machineId);
              setProjectName(sel.machineName);
            }}
            onQuickCreateMachine={onQuickCreateMachine}
          />

          {/* Trạng thái vật tư */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              Trạng thái đặt hàng
            </span>
            <div
              role="radiogroup"
              aria-label="Chọn trạng thái vật tư"
              className="grid grid-cols-3 gap-2"
            >
              {MATERIAL_STATUSES.map((opt) => {
                const selected = status === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setStatus(opt)}
                    className={`flex items-center justify-center gap-1.5 h-9 px-2.5 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? opt === 'Đã về kho'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold'
                          : opt === 'Đã đặt'
                          ? 'bg-blue-50 border-blue-300 text-blue-800 font-semibold'
                          : 'bg-amber-50 border-amber-300 text-amber-800 font-semibold'
                        : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {selected ? (
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                    )}
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ghi chú */}
          <div>
            <label
              htmlFor="mat-notes"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Ghi chú bổ sung (mã vật tư, thời gian giao, lưu ý kỹ thuật...)
            </label>
            <textarea
              id="mat-notes"
              rows={2}
              placeholder="Ví dụ: Giao về xưởng cơ khí, ưu tiên chạy test máy..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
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
                  : 'Lưu vật tư'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
