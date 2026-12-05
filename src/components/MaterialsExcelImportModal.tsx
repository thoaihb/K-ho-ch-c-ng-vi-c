import { ChangeEvent, ClipboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  ImagePlus,
  Link2,
  Loader2,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  MATERIAL_DRIVE_SUBFOLDER_NAME,
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveLh3ImageUrl,
  getGoogleDriveWebhookUrl,
  isGoogleDriveImageUrl,
  uploadMaterialImageToDrive,
} from '../services/googleDriveWebhook';
import {
  AuditLogErrorState,
  MATERIALS_SETUP_SQL,
} from '../services/supabaseSync';
import { MachineProject, MaterialItem } from '../types/workplan';
import { isImageFile } from '../utils/imageCompressor';
import { findMachineForRecord } from '../utils/machines';
import {
  ParsedMaterialDraft,
  ParsedMaterialExcelResult,
  matchMaterialLinksFromExcelBatch,
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import { createMaterialId } from '../utils/operations';
import { getTodayIsoDate } from '../utils/workplan';

export type MaterialExcelImportMode = 'merge' | 'overwrite_links' | 'replace_all';

interface MaterialsExcelImportModalProps {
  isOpen: boolean;
  fileName: string;
  parsedResult: ParsedMaterialExcelResult | null;
  machines: MachineProject[];
  existingMaterials?: MaterialItem[];
  initialImportMode?: MaterialExcelImportMode;
  onClose: () => void;
  onConfirmImport: (
    items: MaterialItem[],
    mode: MaterialExcelImportMode
  ) => Promise<void>;
  onOpenDriveWebhookModal?: () => void;
  errorState: AuditLogErrorState | null;
}

export function MaterialsExcelImportModal({
  isOpen,
  fileName,
  parsedResult,
  machines,
  existingMaterials = [],
  initialImportMode = 'merge',
  onClose,
  onConfirmImport,
  onOpenDriveWebhookModal,
  errorState,
}: MaterialsExcelImportModalProps) {
  const [drafts, setDrafts] = useState<ParsedMaterialDraft[]>([]);
  const [batchMachineId, setBatchMachineId] = useState('');
  const [importMode, setImportMode] = useState<MaterialExcelImportMode>(initialImportMode);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingRowId, setUploadingRowId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [rowNotice, setRowNotice] = useState<{
    message: string;
    isError?: boolean;
    needsWebhook?: boolean;
  } | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [driveWebhookUrl, setDriveWebhookUrl] = useState(() =>
    getGoogleDriveWebhookUrl()
  );

  const createdObjectUrlsRef = useRef<string[]>([]);

  const revokeAllPreviewUrls = () => {
    for (const url of createdObjectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    createdObjectUrlsRef.current = [];
  };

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
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !parsedResult) {
      revokeAllPreviewUrls();
      return;
    }

    revokeAllPreviewUrls();
    const nextUrls: string[] = [];

    setDrafts(
      parsedResult.items.map((item) => {
        const matched = item.projectName
          ? findMachineForRecord(machines, item.machineId, item.projectName)
          : undefined;
        let previewUrl = item.pendingImagePreviewUrl;
        if (!previewUrl && item.pendingImageBytes && item.pendingImageBytes.length > 0) {
          const blob = new Blob([Uint8Array.from(item.pendingImageBytes)], {
            type: item.pendingImageMimeType || 'image/png',
          });
          previewUrl = URL.createObjectURL(blob);
          nextUrls.push(previewUrl);
        }
        return {
          ...item,
          ...(previewUrl ? { pendingImagePreviewUrl: previewUrl } : {}),
          ...(matched ? { machineId: matched.id, projectName: matched.name } : {}),
        };
      })
    );
    createdObjectUrlsRef.current = nextUrls;

    setBatchMachineId('');
    setImportMode(initialImportMode || 'merge');
    setIsSaving(false);
    setUploadingRowId(null);
    setUploadProgress(null);
    setRowNotice(null);
    setCopiedSql(false);

    return () => {
      revokeAllPreviewUrls();
    };
  }, [isOpen, parsedResult, machines, initialImportMode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  const selectedDrafts = useMemo(
    () => drafts.filter((d) => d.selected && d.name.trim().length > 0),
    [drafts]
  );

  const parsedWithLinksCount = useMemo(
    () => drafts.filter((d) => Boolean(sanitizeSafeHttpUrl(d.supplierLink))).length,
    [drafts]
  );

  const linkMatchSummary = useMemo(
    () => matchMaterialLinksFromExcelBatch(selectedDrafts, existingMaterials),
    [selectedDrafts, existingMaterials]
  );

  if (!isOpen || !parsedResult) return null;

  const pendingImagesCount = selectedDrafts.filter(
    (d) => !d.imageUrl && d.pendingImageBytes && d.pendingImageBytes.length > 0
  ).length;

  const handleApplyBatchMachine = (selectedId: string) => {
    setBatchMachineId(selectedId);
    const machine = machines.find((m) => m.id === selectedId);
    setDrafts((prev) =>
      prev.map((d) => ({
        ...d,
        machineId: machine?.id,
        projectName: machine?.name || '',
      }))
    );
  };

  const updateDraft = (
    tempId: string,
    patch: Partial<ParsedMaterialDraft>
  ) => {
    setDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d))
    );
  };

  const uploadSingleDraftImage = async (tempId: string, file: File) => {
    if (!isImageFile(file.name, file.type)) return;
    const target = drafts.find((d) => d.tempId === tempId);
    const webhookUrl = getGoogleDriveWebhookUrl();

    if (!webhookUrl) {
      setRowNotice({
        isError: true,
        needsWebhook: true,
        message: `Chưa cấu hình Google Apps Script Webhook URL. Vui lòng thiết lập Drive Webhook trước khi tải ảnh lên thư mục ${MATERIAL_DRIVE_SUBFOLDER_NAME} (không lưu Base64 vào Supabase).`,
      });
      return;
    }

    setUploadingRowId(tempId);
    setRowNotice(null);

    try {
      const uploaded = await uploadMaterialImageToDrive(file, {
        fileName: file.name,
      });
      updateDraft(tempId, {
        imageUrl: uploaded.directImageUrl,
        pendingImageBytes: undefined,
        pendingImageMimeType: undefined,
        pendingImageName: undefined,
        pendingImagePreviewUrl: undefined,
      });
      setRowNotice({
        isError: false,
        message: `✓ Đã tải ảnh lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME}) cho "${target?.name || 'vật tư'}".`,
      });
    } catch (err) {
      setRowNotice({
        isError: true,
        message: `Lỗi tải ảnh lên Google Drive: ${
          err instanceof Error ? err.message : String(err)
        } — Hệ thống không lưu Base64 vào Supabase.`,
      });
    } finally {
      setUploadingRowId(null);
    }
  };

  const handleRowImageUpload = async (
    tempId: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadSingleDraftImage(tempId, file);
  };

  const handleRowImagePaste = (
    tempId: string,
    e: ClipboardEvent<HTMLTableRowElement>
  ) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (!imageItem) return;
    const blob = imageItem.getAsFile();
    if (!blob) return;
    e.preventDefault();
    const ext = blob.type.split('/')[1] || 'png';
    const file = new File([blob], `vat-tu-excel-${Date.now()}.${ext}`, {
      type: blob.type || 'image/png',
    });
    void uploadSingleDraftImage(tempId, file);
  };

  const handleConfirm = async () => {
    if (selectedDrafts.length === 0) return;

    if (importMode === 'overwrite_links' && linkMatchSummary.updates.length === 0) {
      setRowNotice({
        isError: true,
        message:
          linkMatchSummary.totalWithLinks === 0
            ? 'Không có dòng nào được chọn có Link mua hàng hợp lệ trong file Excel để cập nhật đè.'
            : `Đã tìm thấy ${linkMatchSummary.totalWithLinks} Link nhưng chưa khớp được với tên vật tư + quy cách nào hiện có trên Supabase. Hãy dùng chế độ "Xóa dữ liệu cũ & Import lại sạch sẽ" để nạp mới đồng bộ.`,
      });
      return;
    }

    const rowsNeedingDriveUpload =
      importMode === 'overwrite_links'
        ? []
        : selectedDrafts.filter(
            (d) =>
              !sanitizeSafeHttpUrl(d.imageUrl) &&
              d.pendingImageBytes &&
              d.pendingImageBytes.length > 0
          );

    if (rowsNeedingDriveUpload.length > 0 && !getGoogleDriveWebhookUrl()) {
      setRowNotice({
        isError: true,
        needsWebhook: true,
        message: `Phát hiện ${rowsNeedingDriveUpload.length} hình ảnh trích xuất từ file Excel nhưng chưa cấu hình Google Apps Script Webhook URL. Vui lòng cấu hình Drive Webhook trước khi lưu lên Supabase (không lưu chuỗi Base64).`,
      });
      return;
    }

    setIsSaving(true);
    setRowNotice(null);
    setUploadProgress(null);

    const today = getTodayIsoDate();
    const uploadedUrlByTempId = new Map<string, string>();

    try {
      if (rowsNeedingDriveUpload.length > 0) {
        const total = rowsNeedingDriveUpload.length;
        for (let i = 0; i < total; i++) {
          const row = rowsNeedingDriveUpload[i];
          setUploadProgress({
            current: i + 1,
            total,
            label: `Đang tải ảnh ${i + 1}/${total} lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME})...`,
          });

          const rawBytes = row.pendingImageBytes!;
          const mimeType = row.pendingImageMimeType || 'image/png';
          const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
          const cleanName =
            row.pendingImageName || `vat-tu-${i + 1}-${Date.now()}.${ext}`;
          const file = new File([Uint8Array.from(rawBytes)], cleanName, {
            type: mimeType,
          });

          try {
            const uploaded = await uploadMaterialImageToDrive(file, {
              fileName: cleanName,
            });
            uploadedUrlByTempId.set(row.tempId, uploaded.directImageUrl);
            updateDraft(row.tempId, {
              imageUrl: uploaded.directImageUrl,
              pendingImageBytes: undefined,
              pendingImageMimeType: undefined,
              pendingImageName: undefined,
              pendingImagePreviewUrl: undefined,
            });
          } catch (uploadErr) {
            const detail =
              uploadErr instanceof Error ? uploadErr.message : String(uploadErr);
            setRowNotice({
              isError: true,
              message: `Lỗi tải ảnh ${i + 1}/${total} ("${row.name}") lên Google Drive: ${detail}. Quá trình lưu đã dừng và không lưu Base64 lên Supabase.`,
            });
            return;
          }
        }
      }

      setUploadProgress(null);

      const itemsToSave: MaterialItem[] = selectedDrafts.map((d, idx) => {
        const matched = d.projectName
          ? findMachineForRecord(machines, d.machineId, d.projectName)
          : undefined;
        const safeLink = sanitizeSafeHttpUrl(d.supplierLink);
        const rawImage =
          uploadedUrlByTempId.get(d.tempId) || sanitizeSafeHttpUrl(d.imageUrl) || '';
        const driveId = rawImage ? extractGoogleDriveFileId(rawImage) : null;
        const resolvedImg = driveId
          ? getGoogleDriveLh3ImageUrl(driveId)
          : sanitizeSafeHttpUrl(rawImage) || '';

        return {
          id: `${createMaterialId()}-${idx}`,
          name: d.name.trim(),
          ...(d.nameCn.trim() ? { nameCn: d.nameCn.trim() } : {}),
          specCode: d.specCode.trim(),
          quantity:
            Number.isFinite(Number(d.quantity)) && Number(d.quantity) > 0
              ? Math.round(Number(d.quantity) * 100) / 100
              : 1,
          unit: normalizeMaterialUnit(d.unit),
          ...(safeLink ? { supplierLink: safeLink } : {}),
          ...(resolvedImg ? { imageUrl: resolvedImg } : {}),
          ...(matched?.id
            ? { machineId: matched.id }
            : d.machineId
            ? { machineId: d.machineId }
            : {}),
          projectName: matched?.name || d.projectName.trim(),
          status: d.status,
          notes: d.notes.trim(),
          updatedAt: today,
        };
      });

      try {
        await onConfirmImport(itemsToSave, importMode);
      } catch (saveErr) {
        setRowNotice({
          isError: true,
          message:
            saveErr instanceof Error
              ? saveErr.message
              : 'Lỗi lưu danh sách vật tư lên Supabase.',
        });
      }
    } finally {
      setUploadProgress(null);
      setIsSaving(false);
    }
  };

  const handleCopySql = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(MATERIALS_SETUP_SQL);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = MATERIALS_SETUP_SQL;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    }
  };

  const allSelected = drafts.length > 0 && drafts.every((d) => d.selected);
  const totalParsedQuantity =
    Math.round(
      drafts.reduce(
        (sum, d) =>
          sum + (Number.isFinite(Number(d.quantity)) ? Number(d.quantity) : 0),
        0
      ) * 100
    ) / 100;
  const selectedQuantity =
    Math.round(
      selectedDrafts.reduce(
        (sum, d) =>
          sum + (Number.isFinite(Number(d.quantity)) ? Number(d.quantity) : 0),
        0
      ) * 100
    ) / 100;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[1360px] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2
                id="excel-import-title"
                className="text-base font-bold text-slate-900"
              >
                Xem trước dữ liệu vật tư từ Excel ({fileName})
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold">
                  Đã đọc {drafts.length} dòng vật tư
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border font-semibold ${
                    parsedWithLinksCount > 0
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-amber-50 border-amber-300 text-amber-900'
                  }`}
                >
                  <Link2 className="w-3 h-3" aria-hidden="true" />
                  <span>
                    Có link mua hàng: {parsedWithLinksCount}/{drafts.length} dòng
                  </span>
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-900 font-semibold font-mono tabular-nums">
                  Tổng cộng số lượng: {totalParsedQuantity}
                </span>
                {parsedResult.mergedCellsExpanded > 0 && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-purple-50 border border-purple-200 text-purple-900 font-medium">
                    Đã giải mã {parsedResult.mergedCellsExpanded} ô gộp dọc (Merged Cells)
                  </span>
                )}
                {parsedResult.extractedImagesCount > 0 && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                    Trích xuất {parsedResult.extractedImagesCount} ảnh nhúng trong Excel
                  </span>
                )}
                <span className="text-slate-500">
                  Sheet:{' '}
                  <span className="font-semibold text-slate-700">
                    {parsedResult.sheetName}
                  </span>{' '}
                  · Tiêu đề dòng{' '}
                  <span className="font-mono font-semibold">
                    {parsedResult.headerRowNumber}
                  </span>
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng xem trước Excel"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Batch Machine Toolbar & Notices */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="excel-batch-machine"
              className="text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              Gán nhanh Máy / Dự án cho tất cả dòng:
            </label>
            <select
              id="excel-batch-machine"
              value={batchMachineId}
              onChange={(e) => handleApplyBatchMachine(e.target.value)}
              className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800"
            >
              <option value="">-- Giữ nguyên theo từng dòng --</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>

            {onOpenDriveWebhookModal && (
              <button
                type="button"
                onClick={onOpenDriveWebhookModal}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border cursor-pointer ${
                  driveWebhookUrl
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-300 text-amber-900 font-semibold'
                }`}
              >
                <Settings className="w-3 h-3" aria-hidden="true" />
                <span>
                  {driveWebhookUrl
                    ? `Drive: ${MATERIAL_DRIVE_SUBFOLDER_NAME}`
                    : 'Cài đặt Drive Webhook'}
                </span>
              </button>
            )}
          </div>

          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-3">
            <span>
              Đang chọn lưu:{' '}
              <span className="font-mono font-bold text-blue-700">
                {selectedDrafts.length}/{drafts.length} dòng
              </span>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              Tổng SL lưu:{' '}
              <span className="font-mono font-bold text-emerald-700">
                {selectedQuantity}
              </span>
            </span>
          </div>
        </div>

        {/* Import Mode Selector when existing items are present */}
        {existingMaterials.length > 0 && (
          <div className="px-5 py-2.5 bg-white border-b border-slate-200 flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-700 mr-1">
                Chế độ đồng bộ Supabase ({existingMaterials.length} vật tư hiện có):
              </span>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setImportMode('merge')}
                className={`px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                  importMode === 'merge'
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Thêm mới &amp; Cập nhật trùng
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setImportMode('overwrite_links')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                  importMode === 'overwrite_links'
                    ? 'bg-blue-50 border-blue-500 text-blue-900 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Cập nhật đè Link từ file Excel ({linkMatchSummary.updates.length}/{linkMatchSummary.totalWithLinks} dòng khớp)
                </span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setImportMode('replace_all')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                  importMode === 'replace_all'
                    ? 'bg-red-50 border-red-400 text-red-900 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Xóa {existingMaterials.length} dòng cũ &amp; Import lại sạch sẽ
                </span>
              </button>
            </div>
            {importMode === 'overwrite_links' && (
              <p className="text-[11px] text-blue-800 bg-blue-50/70 border border-blue-200 rounded-md px-3 py-1.5">
                Chế độ này giữ nguyên toàn bộ trạng thái, hình ảnh và số lượng cũ; chỉ cập nhật đè cột{' '}
                <code className="font-mono font-semibold">supplier_link</code> cho{' '}
                <strong>{linkMatchSummary.updates.length}</strong> vật tư khớp Tên + Quy cách (không tạo dòng trùng lặp).
              </p>
            )}
            {importMode === 'replace_all' && (
              <p className="text-[11px] text-red-800 bg-red-50/80 border border-red-200 rounded-md px-3 py-1.5">
                Cảnh báo: Khi bấm xác nhận, hệ thống sẽ xóa sạch toàn bộ{' '}
                <strong>{existingMaterials.length} dòng vật tư cũ</strong> trên Supabase rồi nhập mới{' '}
                <strong>{selectedDrafts.length} dòng chuẩn</strong> từ file Excel này để loại bỏ hoàn toàn dữ liệu trùng lặp.
              </p>
            )}
          </div>
        )}

        {/* Upload Progress Bar + Errors / Warnings */}
        {(uploadProgress ||
          errorState ||
          parsedResult.warnings.length > 0 ||
          rowNotice ||
          (pendingImagesCount > 0 && !driveWebhookUrl)) && (
          <div className="px-5 pt-3 space-y-2 shrink-0">
            {uploadProgress && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span>{uploadProgress.label}</span>
                  </span>
                  <span className="font-mono tabular-nums">
                    {Math.round(
                      (uploadProgress.current / Math.max(1, uploadProgress.total)) *
                        100
                    )}
                    %
                  </span>
                </div>
                <div className="w-full h-2 bg-blue-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-200"
                    style={{
                      width: `${Math.round(
                        (uploadProgress.current /
                          Math.max(1, uploadProgress.total)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {pendingImagesCount > 0 && !driveWebhookUrl && !rowNotice?.needsWebhook && (
              <div
                role="alert"
                className="bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Có <strong>{pendingImagesCount} hình ảnh</strong> được bóc tách từ file Excel. Vui lòng cấu hình <strong>Google Apps Script Webhook URL</strong> để tự động tải lên thư mục{' '}
                    <span className="font-mono font-semibold">{MATERIAL_DRIVE_SUBFOLDER_NAME}</span> trước khi lưu (không lưu Base64 vào Supabase).
                  </span>
                </div>
                {onOpenDriveWebhookModal && (
                  <button
                    type="button"
                    onClick={onOpenDriveWebhookModal}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
                  >
                    Cấu hình Drive Webhook
                  </button>
                )}
              </div>
            )}

            {errorState && (
              <div
                role="alert"
                className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-950 space-y-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-semibold">{errorState.summary}</div>
                      <div className="font-mono text-[11px] text-slate-800">
                        error.code: {errorState.code || '(không có)'} · error.message:{' '}
                        {errorState.message}
                        {errorState.details ? ` · error.details: ${errorState.details}` : ''}
                      </div>
                    </div>
                  </div>
                  {errorState.needsSqlSetup && (
                    <button
                      type="button"
                      onClick={() => void handleCopySql()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg shrink-0 cursor-pointer"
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
                </div>
                {errorState.needsSqlSetup && (
                  <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-36">
                    {MATERIALS_SETUP_SQL}
                  </pre>
                )}
              </div>
            )}

            {parsedResult.warnings.map((w, idx) => (
              <div
                key={idx}
                className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-900"
              >
                {w}
              </div>
            ))}

            {rowNotice && (
              <div
                role="alert"
                className={`rounded-lg px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border ${
                  rowNotice.isError
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  {rowNotice.isError && (
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  )}
                  <span>{rowNotice.message}</span>
                </div>
                {rowNotice.needsWebhook && onOpenDriveWebhookModal && (
                  <button
                    type="button"
                    onClick={onOpenDriveWebhookModal}
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded cursor-pointer"
                  >
                    Cấu hình Drive Webhook
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Preview Table */}
        <div className="flex-1 overflow-auto p-4 sm:p-5">
          {drafts.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Không tìm thấy dòng vật tư nào trong file Excel. Vui lòng kiểm tra lại cấu trúc cột (STT, Tên hàng, Quy cách, Số lượng, Nhà CC).
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="py-2.5 px-2.5 text-center w-10">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        aria-label="Chọn tất cả vật tư"
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setDrafts((prev) =>
                            prev.map((d) => ({ ...d, selected: checked }))
                          );
                        }}
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-2 text-center w-12">STT</th>
                    <th className="py-2.5 px-2.5 min-w-[260px]">
                      Tên hàng (Việt / Trung)
                    </th>
                    <th className="py-2.5 px-2.5 min-w-[210px]">Quy cách (Specs)</th>
                    <th className="py-2.5 px-2.5 w-32">SL &amp; Đơn vị</th>
                    <th className="py-2.5 px-2.5 min-w-[220px]">
                      Nhà CC / Link
                    </th>
                    <th className="py-2.5 px-2.5 w-28">Hình ảnh</th>
                    <th className="py-2.5 px-2.5 min-w-[180px]">
                      Máy &amp; Ghi chú
                    </th>
                    <th className="py-2.5 px-2 text-center w-12">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {drafts.map((row, idx) => {
                    const safeLink = sanitizeSafeHttpUrl(row.supplierLink);
                    const previewSrc =
                      sanitizeSafeHttpUrl(row.imageUrl) || row.pendingImagePreviewUrl || '';
                    const isUploadedToDrive = isGoogleDriveImageUrl(row.imageUrl);
                    const isPendingExcelImg =
                      !row.imageUrl && Boolean(row.pendingImagePreviewUrl);
                    const rowDriveId = extractGoogleDriveFileId(previewSrc);

                    return (
                      <tr
                        key={row.tempId}
                        onPaste={(e) => handleRowImagePaste(row.tempId, e)}
                        className={`align-top ${
                          row.selected ? 'bg-white' : 'bg-slate-50/70 opacity-60'
                        }`}
                      >
                        <td className="py-3 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            aria-label={`Chọn dòng ${idx + 1}`}
                            onChange={(e) =>
                              updateDraft(row.tempId, {
                                selected: e.target.checked,
                              })
                            }
                            className="rounded border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-2 text-center font-mono font-semibold text-slate-600">
                          <div>{idx + 1}</div>
                          {row.stt && row.stt !== String(idx + 1) && (
                            <div className="text-[10px] font-normal text-slate-400">
                              Excel: {row.stt}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5 space-y-1.5">
                          <input
                            type="text"
                            value={row.name}
                            placeholder="Tên tiếng Việt *"
                            onChange={(e) =>
                              updateDraft(row.tempId, { name: e.target.value })
                            }
                            className="w-full h-8 px-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                          />
                          <input
                            type="text"
                            value={row.nameCn}
                            placeholder="Tên tiếng Trung (nếu có)"
                            onChange={(e) =>
                              updateDraft(row.tempId, { nameCn: e.target.value })
                            }
                            className="w-full h-7 px-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2.5 px-2.5">
                          <textarea
                            rows={2}
                            value={row.specCode}
                            placeholder="Quy cách / thông số..."
                            onChange={(e) =>
                              updateDraft(row.tempId, { specCode: e.target.value })
                            }
                            className="w-full p-1.5 text-[11px] font-mono text-slate-800 bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 space-y-1.5">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={row.quantity}
                            onChange={(e) =>
                              updateDraft(row.tempId, {
                                quantity: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full h-8 px-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded"
                          />
                          <input
                            type="text"
                            value={row.unit}
                            placeholder="PCS, SET, m..."
                            onChange={(e) =>
                              updateDraft(row.tempId, { unit: e.target.value })
                            }
                            className="w-full h-7 px-2 text-[11px] bg-white border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 space-y-1.5">
                          <input
                            type="url"
                            value={row.supplierLink}
                            placeholder="https://item.taobao.com/..."
                            onChange={(e) =>
                              updateDraft(row.tempId, {
                                supplierLink: e.target.value,
                              })
                            }
                            className="w-full h-8 px-2 text-[11px] font-mono bg-white border border-slate-300 rounded"
                          />
                          {safeLink ? (
                            <div className="flex items-center gap-1.5">
                              <a
                                href={safeLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={safeLink}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded hover:bg-emerald-100"
                              >
                                <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                                <span>Có link</span>
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            </div>
                          ) : (
                            <span className="inline-block text-[10px] text-slate-400">
                              Chưa có link
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2.5">
                          <div className="flex flex-col items-center gap-1">
                            {previewSrc ? (
                              <>
                                <div className="relative w-12 h-12 rounded border border-slate-200 overflow-hidden bg-white">
                                  <img
                                    src={previewSrc}
                                    alt={row.name}
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      const target = e.currentTarget;
                                      if (rowDriveId && !target.dataset.fallbackTried) {
                                        target.dataset.fallbackTried = '1';
                                        target.src = getGoogleDriveDirectImageUrl(rowDriveId);
                                      }
                                    }}
                                    className="w-full h-full object-cover"
                                  />
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      updateDraft(row.tempId, {
                                        imageUrl: '',
                                        pendingImageBytes: undefined,
                                        pendingImageMimeType: undefined,
                                        pendingImageName: undefined,
                                        pendingImagePreviewUrl: undefined,
                                      })
                                    }
                                    aria-label="Xóa ảnh dòng"
                                    className="absolute top-0 right-0 p-0.5 bg-slate-900/70 text-white rounded-bl cursor-pointer"
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                                {isUploadedToDrive ? (
                                  <span className="px-1.5 py-0.5 text-[9px] font-bold bg-emerald-600 text-white rounded-sm">
                                    Drive
                                  </span>
                                ) : isPendingExcelImg ? (
                                  <span className="px-1.5 py-0.5 text-[9px] font-semibold bg-amber-100 text-amber-900 border border-amber-300 rounded-sm whitespace-nowrap">
                                    Chờ lên Drive
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <label
                                title="Chọn ảnh hoặc bấm Ctrl+V trên dòng này"
                                className="w-full h-12 border border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center text-[10px] text-slate-500 hover:border-blue-400 hover:text-blue-700 cursor-pointer bg-slate-50"
                              >
                                {uploadingRowId === row.tempId ? (
                                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                                ) : (
                                  <>
                                    <ImagePlus className="w-3.5 h-3.5" />
                                    <span>Thêm / Ctrl+V</span>
                                  </>
                                )}
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) =>
                                    void handleRowImageUpload(row.tempId, e)
                                  }
                                />
                              </label>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 space-y-1.5">
                          <select
                            value={row.machineId || ''}
                            onChange={(e) => {
                              const found = machines.find(
                                (m) => m.id === e.target.value
                              );
                              updateDraft(row.tempId, {
                                machineId: found?.id,
                                projectName: found?.name || '',
                              });
                            }}
                            className="w-full h-8 px-2 text-[11px] bg-white border border-slate-300 rounded"
                          >
                            <option value="">
                              {row.projectName
                                ? `${row.projectName}`
                                : '-- Chọn máy sử dụng --'}
                            </option>
                            {machines.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.code} — {m.name}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={row.notes}
                            placeholder="Ghi chú thêm..."
                            onChange={(e) =>
                              updateDraft(row.tempId, { notes: e.target.value })
                            }
                            className="w-full h-7 px-2 text-[11px] bg-white border border-slate-200 rounded"
                          />
                        </td>
                        <td className="py-3 px-2 text-center">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() =>
                              setDrafts((prev) =>
                                prev.filter((d) => d.tempId !== row.tempId)
                              )
                            }
                            aria-label="Xóa dòng xem trước"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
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
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Mọi hình ảnh trích xuất hoặc thêm mới sẽ được đẩy lên Google Drive (
            <span className="font-mono font-semibold text-slate-700">
              {MATERIAL_DRIVE_SUBFOLDER_NAME}
            </span>
            ), tuyệt đối không lưu Base64 vào Supabase.
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={isSaving || selectedDrafts.length === 0}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>
                    {uploadProgress
                      ? `Đang tải ảnh ${uploadProgress.current}/${uploadProgress.total} lên Drive...`
                      : 'Đang lưu lên Supabase...'}
                  </span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {importMode === 'overwrite_links'
                      ? `Cập nhật đè ${linkMatchSummary.updates.length} Link lên Supabase`
                      : importMode === 'replace_all'
                      ? `Xóa ${existingMaterials.length} dòng cũ & Lưu ${selectedDrafts.length} vật tư`
                      : `Xác nhận lưu ${selectedDrafts.length} vật tư lên Supabase`}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
