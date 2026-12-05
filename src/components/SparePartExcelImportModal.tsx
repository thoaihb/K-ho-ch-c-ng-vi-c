import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import {
  MATERIAL_DRIVE_SUBFOLDER_NAME,
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveLh3ImageUrl,
  getGoogleDriveWebhookUrl,
  uploadMaterialImageToDrive,
} from '../services/googleDriveWebhook';
import { MaterialItem } from '../types/workplan';
import {
  normalizeMaterialUnit,
  sanitizeSafeHttpUrl,
} from '../utils/materialExcel';
import {
  ParsedSparePartDraft,
  ParsedSparePartExcelResult,
  SPARE_PART_CATEGORIES,
  SparePartCategory,
  buildSparePartMaterialPayload,
} from '../utils/spareParts';
import { createMaterialId } from '../utils/operations';
import { getTodayIsoDate } from '../utils/workplan';

interface SparePartExcelImportModalProps {
  isOpen: boolean;
  fileName: string;
  parsedResult: ParsedSparePartExcelResult | null;
  onClose: () => void;
  onConfirmImport: (items: MaterialItem[]) => Promise<void>;
  onOpenDriveWebhookModal?: () => void;
}

export function SparePartExcelImportModal({
  isOpen,
  fileName,
  parsedResult,
  onClose,
  onConfirmImport,
  onOpenDriveWebhookModal,
}: SparePartExcelImportModalProps) {
  const [drafts, setDrafts] = useState<ParsedSparePartDraft[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const createdUrlsRef = useRef<string[]>([]);

  const revokeUrls = () => {
    for (const u of createdUrlsRef.current) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // ignore
      }
    }
    createdUrlsRef.current = [];
  };

  useEffect(() => {
    revokeUrls();
    if (!isOpen || !parsedResult) {
      setDrafts([]);
      return;
    }

    const withPreviews = parsedResult.items.map((item) => {
      let previewUrl = '';
      if (item.pendingImageBytes && item.pendingImageBytes.length > 0) {
        const blob = new Blob([Uint8Array.from(item.pendingImageBytes)], {
          type: item.pendingImageMimeType || 'image/png',
        });
        previewUrl = URL.createObjectURL(blob);
        createdUrlsRef.current.push(previewUrl);
      }
      return {
        ...item,
        pendingImagePreviewUrl: previewUrl,
      };
    });

    setDrafts(withPreviews);
    setErrorMsg(null);
    setUploadStatus('');
    setIsSaving(false);
    return () => revokeUrls();
  }, [isOpen, parsedResult]);

  const selectedCount = useMemo(
    () => drafts.filter((d) => d.selected).length,
    [drafts]
  );

  const linkCount = useMemo(
    () => drafts.filter((d) => Boolean(sanitizeSafeHttpUrl(d.supplierLink))).length,
    [drafts]
  );

  if (!isOpen || !parsedResult) return null;

  const updateDraft = (tempId: string, patch: Partial<ParsedSparePartDraft>) => {
    setDrafts((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d))
    );
  };

  const handleConfirm = async () => {
    const selectedDrafts = drafts.filter(
      (d) => d.selected && d.name.trim().length > 0
    );
    if (selectedDrafts.length === 0) {
      setErrorMsg('Vui lòng chọn ít nhất 1 dòng linh kiện hợp lệ.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);

    try {
      const pendingImages = selectedDrafts.filter(
        (d) =>
          !sanitizeSafeHttpUrl(d.imageUrl) &&
          d.pendingImageBytes &&
          d.pendingImageBytes.length > 0
      );

      const uploadedUrlByTempId = new Map<string, string>();
      if (pendingImages.length > 0 && getGoogleDriveWebhookUrl()) {
        for (let i = 0; i < pendingImages.length; i++) {
          const item = pendingImages[i];
          setUploadStatus(
            `Đang tải ảnh ${i + 1}/${pendingImages.length} lên Google Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME})...`
          );
          try {
            const bytes = item.pendingImageBytes!;
            const mime = item.pendingImageMimeType || 'image/png';
            const file = new File(
              [Uint8Array.from(bytes)],
              item.pendingImageName || `${item.partCode || 'spare'}.png`,
              { type: mime }
            );
            const res = await uploadMaterialImageToDrive(file, {
              fileName: file.name,
            });
            uploadedUrlByTempId.set(item.tempId, res.directImageUrl);
          } catch {
            // Tiếp tục import các dòng còn lại nếu 1 ảnh lỗi Drive
          }
        }
      }

      setUploadStatus('Đang lưu danh sách tồn kho lên Supabase...');
      const today = getTodayIsoDate();
      const materialItems: MaterialItem[] = selectedDrafts.map((d, idx) => {
        const finalImg =
          uploadedUrlByTempId.get(d.tempId) ||
          sanitizeSafeHttpUrl(d.imageUrl) ||
          '';
        const payload = buildSparePartMaterialPayload({
          partCode: d.partCode.trim() || `LK-${String(idx + 1).padStart(3, '0')}`,
          category: d.category,
          name: d.name.trim(),
          nameCn: d.nameCn.trim(),
          specCode: d.specCode.trim(),
          location: d.location.trim(),
          quantity: d.quantity,
          minStock: d.minStock,
          unit: normalizeMaterialUnit(d.unit),
          supplierLink: d.supplierLink,
          imageUrl: finalImg,
          userNote: d.userNote.trim(),
        });
        return {
          ...payload,
          id: `${createMaterialId()}-${idx}`,
          updatedAt: today,
        };
      });

      await onConfirmImport(materialItems);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể lưu danh sách tồn kho từ Excel lên Supabase.'
      );
    } finally {
      setIsSaving(false);
      setUploadStatus('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sp-excel-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="sp-excel-modal-title"
                className="text-base font-bold text-slate-900"
              >
                Xem trước Nhập Tồn kho từ Excel: {fileName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sheet: <strong className="text-slate-700">{parsedResult.sheetName}</strong> ·{' '}
                {drafts.length} mã linh kiện · Có link mua: {linkCount}/{drafts.length}
                {parsedResult.extractedImagesCount > 0 &&
                  ` · ${parsedResult.extractedImagesCount} ảnh sẽ đẩy lên Drive (${MATERIAL_DRIVE_SUBFOLDER_NAME})`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenDriveWebhookModal && (
              <button
                type="button"
                onClick={onOpenDriveWebhookModal}
                className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
              >
                Drive Webhook
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              aria-label="Đóng xem trước Excel tồn kho"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mx-5 mt-3 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-900 flex items-center gap-2 shrink-0"
          >
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex-1 overflow-auto p-5">
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-2.5 w-9 text-center">Chọn</th>
                  <th className="py-2.5 px-2.5 w-24">Mã LK</th>
                  <th className="py-2.5 px-2.5 min-w-[210px]">
                    Tên linh kiện (Việt - Trung)
                  </th>
                  <th className="py-2.5 px-2.5 min-w-[140px]">Quy cách</th>
                  <th className="py-2.5 px-2.5 w-36">Nhóm</th>
                  <th className="py-2.5 px-2.5 w-36">Vị trí tủ/kệ</th>
                  <th className="py-2.5 px-2.5 w-20 text-center">Tồn TT</th>
                  <th className="py-2.5 px-2.5 w-20 text-center">ĐM min</th>
                  <th className="py-2.5 px-2.5 w-16 text-center">ĐVT</th>
                  <th className="py-2.5 px-2.5 w-24 text-center">Link mua</th>
                  <th className="py-2.5 px-2.5 w-14 text-center">Ảnh</th>
                  <th className="py-2.5 px-2.5 w-10 text-center">Xóa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {drafts.map((row) => {
                  const safeLink = sanitizeSafeHttpUrl(row.supplierLink);
                  const driveId = extractGoogleDriveFileId(row.imageUrl);
                  const thumbSrc =
                    row.pendingImagePreviewUrl ||
                    (driveId
                      ? getGoogleDriveLh3ImageUrl(driveId)
                      : sanitizeSafeHttpUrl(row.imageUrl) || '');

                  return (
                    <tr
                      key={row.tempId}
                      className={row.selected ? 'bg-white' : 'bg-slate-50/70 opacity-60'}
                    >
                      <td className="py-2 px-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            updateDraft(row.tempId, { selected: e.target.checked })
                          }
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={row.partCode}
                          onChange={(e) =>
                            updateDraft(row.tempId, { partCode: e.target.value })
                          }
                          className="w-22 h-8 px-2 font-mono font-semibold border border-slate-300 rounded text-xs"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <div className="font-semibold text-slate-900">{row.name}</div>
                        {row.nameCn && (
                          <div className="text-[11px] text-slate-500 whitespace-pre-line">
                            {row.nameCn}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2.5 font-mono text-slate-700 whitespace-pre-line">
                        {row.specCode || '—'}
                      </td>
                      <td className="py-2 px-2.5">
                        <select
                          value={row.category}
                          onChange={(e) =>
                            updateDraft(row.tempId, {
                              category: e.target.value as SparePartCategory,
                            })
                          }
                          className="w-full h-8 px-1.5 border border-slate-300 rounded text-[11px] bg-white"
                        >
                          {SPARE_PART_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          placeholder="Tủ/Kệ..."
                          value={row.location}
                          onChange={(e) =>
                            updateDraft(row.tempId, { location: e.target.value })
                          }
                          className="w-full h-8 px-2 border border-slate-300 rounded text-xs"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.quantity}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            updateDraft(row.tempId, {
                              quantity: Number.isFinite(n) && n >= 0 ? n : 0,
                            });
                          }}
                          className="w-16 h-8 px-1.5 text-center font-mono font-bold border border-slate-300 rounded text-xs"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.minStock}
                          onChange={(e) => {
                            const n = Number(e.target.value);
                            updateDraft(row.tempId, {
                              minStock: Number.isFinite(n) && n >= 0 ? n : 0,
                            });
                          }}
                          className="w-16 h-8 px-1.5 text-center font-mono border border-slate-300 rounded text-xs"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        <input
                          type="text"
                          value={row.unit}
                          onChange={(e) =>
                            updateDraft(row.tempId, { unit: e.target.value })
                          }
                          className="w-14 h-8 px-1.5 text-center border border-slate-300 rounded text-xs"
                        />
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        {safeLink ? (
                          <a
                            href={safeLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={safeLink}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                          >
                            <span>Có link</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt={row.name}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              if (driveId && !e.currentTarget.dataset.fallback) {
                                e.currentTarget.dataset.fallback = '1';
                                e.currentTarget.src =
                                  getGoogleDriveDirectImageUrl(driveId);
                              }
                            }}
                            className="w-9 h-9 rounded object-cover border border-slate-200 mx-auto"
                          />
                        ) : (
                          <ImagePlus
                            className="w-4 h-4 text-slate-300 mx-auto"
                            aria-hidden="true"
                          />
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setDrafts((prev) =>
                              prev.filter((item) => item.tempId !== row.tempId)
                            )
                          }
                          aria-label={`Bỏ dòng ${row.name}`}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            {uploadStatus ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-blue-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{uploadStatus}</span>
              </span>
            ) : (
              <span>
                Đã chọn <strong className="font-mono text-slate-900">{selectedCount}</strong>/{drafts.length} mã linh kiện để nhập vào Tồn kho dự phòng.
              </span>
            )}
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
              disabled={isSaving || selectedCount === 0}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {isSaving
                  ? 'Đang nhập kho...'
                  : `Xác nhận nhập ${selectedCount} mã linh kiện`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
