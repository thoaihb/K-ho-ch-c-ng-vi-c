import {
  ChangeEvent,
  ClipboardEvent as ReactClipboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Camera,
  ClipboardPaste,
  Cloud,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Loader2,
  Paperclip,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { AttachmentItem, DriveAuthProps } from '../types/workplan';
import {
  createAttachmentId,
  formatFileSize,
  getTodayIsoDate,
} from '../utils/workplan';
import {
  isCadFile,
  isExcelFile,
  isImageFile,
  isPdfFile,
  isWordFile,
} from '../utils/imageCompressor';
import {
  MATERIAL_DRIVE_FOLDER_NAME,
  createCameraCaptureFiles,
  extractClipboardImagesFromDataTransfer,
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveDownloadUrl,
  getGoogleDriveLh3ImageUrl,
  getGoogleDriveWebhookUrl,
  isDriveAttachment,
  isTouchOrSmallViewport,
  readImagesFromNavigatorClipboard,
  uploadAttachmentToGoogleDriveWebhook,
} from '../services/googleDriveWebhook';
import { ImageLightboxModal } from './ImageLightboxModal';

interface UseDriveAttachmentUploadOptions {
  isOpen: boolean;
  isDrivePickerOpen: boolean;
  subFolderName: string;
  onChangeAttachments: (
    updater: (prev: AttachmentItem[]) => AttachmentItem[]
  ) => void;
}

function resolveAttachmentThumbSrc(att: AttachmentItem): string {
  if (att.directImageUrl) return att.directImageUrl;
  if (att.dataUrl) return att.dataUrl;
  const driveId =
    att.driveFileId ||
    extractGoogleDriveFileId(att.viewUrl) ||
    extractGoogleDriveFileId(att.externalUrl);
  if (driveId) return getGoogleDriveLh3ImageUrl(driveId);
  return att.viewUrl || att.externalUrl || '';
}

function AttachmentThumbnail({
  attachment,
  onClick,
}: {
  attachment: AttachmentItem;
  onClick: () => void;
}) {
  const initialSrc = resolveAttachmentThumbSrc(attachment);
  const [src, setSrc] = useState(initialSrc);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(resolveAttachmentThumbSrc(attachment));
    setFailed(false);
  }, [attachment]);

  if (!src || failed) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-10 h-10 rounded-md border border-slate-200 bg-blue-50 flex items-center justify-center shrink-0 cursor-pointer hover:bg-blue-100"
        title={`Xem ảnh ${attachment.name}`}
      >
        <ImageIcon className="w-4 h-4 text-blue-600" aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-10 h-10 rounded-md border border-slate-200 bg-white overflow-hidden shrink-0 cursor-pointer hover:ring-2 hover:ring-blue-500/50 transition-all"
      title={`Xem phóng to ${attachment.name}`}
    >
      <img
        src={src}
        alt={attachment.name}
        referrerPolicy="no-referrer"
        onError={() => {
          const driveId =
            attachment.driveFileId ||
            extractGoogleDriveFileId(src) ||
            extractGoogleDriveFileId(attachment.viewUrl) ||
            extractGoogleDriveFileId(attachment.externalUrl);
          if (driveId) {
            const fallbackUrl = src.includes('lh3.googleusercontent.com')
              ? getGoogleDriveDirectImageUrl(driveId)
              : getGoogleDriveLh3ImageUrl(driveId);
            if (fallbackUrl !== src) {
              setSrc(fallbackUrl);
              return;
            }
          }
          setFailed(true);
        }}
        className="w-full h-full object-cover"
      />
    </button>
  );
}

export function useDriveAttachmentUpload({
  isOpen,
  isDrivePickerOpen,
  subFolderName,
  onChangeAttachments,
}: UseDriveAttachmentUploadOptions) {
  const [customFileName, setCustomFileName] = useState('');
  const [fileNotice, setFileNotice] = useState('');
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const [driveWebhookUrl, setDriveWebhookUrl] = useState(() =>
    getGoogleDriveWebhookUrl()
  );

  const handledPasteEventsRef = useRef<WeakSet<Event>>(new WeakSet());
  const subFolderRef = useRef(subFolderName);
  subFolderRef.current = subFolderName;
  const onChangeRef = useRef(onChangeAttachments);
  onChangeRef.current = onChangeAttachments;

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
    setCustomFileName('');
    setFileNotice('');
    setIsUploadingFiles(false);
  }, [isOpen]);

  const uploadFilesToDrive = useCallback(
    async (
      files: File[],
      source: 'file' | 'clipboard' | 'camera' = 'file'
    ) => {
      if (files.length === 0) return;

      setFileNotice('');
      const webhookUrl = getGoogleDriveWebhookUrl();
      if (!webhookUrl) {
        setFileNotice(
          '⚠ Chưa cấu hình Google Drive Webhook URL! Không thể tải file lên Drive. Vui lòng bấm "Cài đặt Drive Webhook" bên dưới để nhập Webhook URL của bạn trước.'
        );
        return;
      }

      const isFromClipboard = source === 'clipboard';
      const isFromCamera = source === 'camera';
      const preparedFiles = isFromCamera
        ? createCameraCaptureFiles(files)
        : files;
      const hasAnyImage = preparedFiles.some((f) => isImageFile(f.name, f.type));

      setIsUploadingFiles(true);
      setFileNotice(
        hasAnyImage || isFromCamera || isFromClipboard
          ? 'Đang tối ưu & tải ảnh lên Google Drive...'
          : 'Đang tải file lên Google Drive...'
      );

      try {
        const uploadedItems: AttachmentItem[] = [];
        const targetSubFolder = subFolderRef.current.trim() || 'Chung';

        for (let i = 0; i < preparedFiles.length; i++) {
          const file = preparedFiles[i];
          const fileIsImage = isImageFile(file.name, file.type);
          setFileNotice(
            fileIsImage || isFromCamera || isFromClipboard
              ? preparedFiles.length > 1
                ? `Đang tối ưu & tải ảnh lên Google Drive... (${i + 1}/${preparedFiles.length})`
                : 'Đang tối ưu & tải ảnh lên Google Drive...'
              : preparedFiles.length > 1
              ? `Đang tải file lên Google Drive (${i + 1}/${preparedFiles.length}): ${file.name}...`
              : `Đang tải file lên Google Drive: ${file.name}...`
          );

          const att = await uploadAttachmentToGoogleDriveWebhook(file, {
            folderName: MATERIAL_DRIVE_FOLDER_NAME,
            subFolder: targetSubFolder,
            isCameraCapture: isFromCamera,
            onProgress: (statusMsg) =>
              setFileNotice(
                fileIsImage || isFromCamera || isFromClipboard
                  ? preparedFiles.length > 1
                    ? `${statusMsg} (${i + 1}/${preparedFiles.length})`
                    : statusMsg
                  : statusMsg
              ),
          });
          uploadedItems.push(att);
        }

        onChangeRef.current((prev) => [...prev, ...uploadedItems]);
        setFileNotice(
          isFromCamera
            ? `✓ Đã tải ảnh chụp lên Google Drive thành công (${uploadedItems
                .map((u) => u.name)
                .join(', ')})!`
            : isFromClipboard
            ? `✓ Đã tải ảnh dán lên Google Drive thành công (${uploadedItems
                .map((u) => u.name)
                .join(', ')})!`
            : `✓ Đã tải lên Google Drive thành công ${uploadedItems.length} file vào thư mục ${MATERIAL_DRIVE_FOLDER_NAME}!`
        );
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        setFileNotice(`Lỗi tải lên Google Drive: ${errorMsg}`);
      } finally {
        setIsUploadingFiles(false);
      }
    },
    []
  );

  const handleFileInputUpload = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = '';
      if (files.length === 0) return;
      await uploadFilesToDrive(files, 'file');
    },
    [uploadFilesToDrive]
  );

  const handleCameraInputUpload = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = '';
      if (files.length === 0) return;
      await uploadFilesToDrive(files, 'camera');
    },
    [uploadFilesToDrive]
  );

  const handleModalPaste = useCallback(
    (e: ReactClipboardEvent<HTMLElement>) => {
      if (isDrivePickerOpen) return;
      const files = extractClipboardImagesFromDataTransfer(e.clipboardData);
      if (files.length === 0) return;

      e.preventDefault();
      if (e.nativeEvent) {
        handledPasteEventsRef.current.add(e.nativeEvent);
      }
      void uploadFilesToDrive(files, 'clipboard');
    },
    [isDrivePickerOpen, uploadFilesToDrive]
  );

  useEffect(() => {
    if (!isOpen || isDrivePickerOpen) return;
    const handleWindowPaste = (e: globalThis.ClipboardEvent) => {
      if (handledPasteEventsRef.current.has(e)) return;
      const files = extractClipboardImagesFromDataTransfer(e.clipboardData);
      if (files.length === 0) return;

      e.preventDefault();
      handledPasteEventsRef.current.add(e);
      void uploadFilesToDrive(files, 'clipboard');
    };
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [isOpen, isDrivePickerOpen, uploadFilesToDrive]);

  const handlePasteButtonClick = useCallback(async () => {
    if (isUploadingFiles) return;
    const result = await readImagesFromNavigatorClipboard();
    if (result.status === 'ok') {
      await uploadFilesToDrive(result.files, 'clipboard');
      return;
    }
    if (result.status === 'empty') {
      setFileNotice(
        '⚠ Bộ nhớ tạm hiện chưa có ảnh. Hãy chụp màn hình (Win+Shift+S / PrintScreen) hoặc nhấn Ctrl + V để dán ảnh.'
      );
      return;
    }
    setFileNotice('Hãy bấm tổ hợp phím Ctrl + V trên bàn phím để dán ảnh');
  }, [isUploadingFiles, uploadFilesToDrive]);

  const handleAddCustomAttachment = useCallback(() => {
    const trimmed = customFileName.trim();
    if (!trimmed) return;
    const isUrl = /^https?:\/\//i.test(trimmed);
    const displayName = isUrl
      ? trimmed.split('/').filter(Boolean).pop() || trimmed
      : trimmed;
    const driveFileId = isUrl ? extractGoogleDriveFileId(trimmed) : null;

    onChangeRef.current((prev) => [
      ...prev,
      {
        id: createAttachmentId('att'),
        name: displayName,
        size: 0,
        mimeType: isUrl ? 'text/uri-list' : 'application/octet-stream',
        externalUrl: isUrl ? trimmed : undefined,
        viewUrl: isUrl ? trimmed : undefined,
        ...(driveFileId
          ? {
              driveFileId,
              directImageUrl: getGoogleDriveLh3ImageUrl(driveFileId),
              downloadUrl: getGoogleDriveDownloadUrl(driveFileId),
            }
          : {}),
        addedAt: getTodayIsoDate(),
      },
    ]);
    setCustomFileName('');
  }, [customFileName]);

  const handleRemoveAttachment = useCallback((attId: string) => {
    onChangeRef.current((prev) => prev.filter((item) => item.id !== attId));
  }, []);

  return {
    customFileName,
    setCustomFileName,
    fileNotice,
    setFileNotice,
    isUploadingFiles,
    driveWebhookUrl,
    handleFileInputUpload,
    handleCameraInputUpload,
    handleModalPaste,
    handlePasteButtonClick,
    handleAddCustomAttachment,
    handleRemoveAttachment,
  };
}

interface AttachmentSectionProps {
  idPrefix: string;
  label?: string;
  attachments: AttachmentItem[];
  customFileName: string;
  onChangeCustomFileName: (value: string) => void;
  fileNotice: string;
  isUploadingFiles: boolean;
  driveWebhookUrl: string;
  driveAuth?: DriveAuthProps;
  onFileInputUpload: (e: ChangeEvent<HTMLInputElement>) => void;
  onCameraInputUpload?: (e: ChangeEvent<HTMLInputElement>) => void;
  onPasteButtonClick: () => void;
  onAddCustomAttachment: () => void;
  onRemoveAttachment: (attId: string) => void;
  onOpenDrivePicker?: () => void;
  onOpenDriveWebhookModal?: () => void;
}

export function AttachmentSection({
  idPrefix,
  label = 'File đính kèm',
  attachments,
  customFileName,
  onChangeCustomFileName,
  fileNotice,
  isUploadingFiles,
  driveWebhookUrl,
  driveAuth,
  onFileInputUpload,
  onCameraInputUpload,
  onPasteButtonClick,
  onAddCustomAttachment,
  onRemoveAttachment,
  onOpenDrivePicker,
  onOpenDriveWebhookModal,
}: AttachmentSectionProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isTouchOrMobile, setIsTouchOrMobile] = useState(() =>
    isTouchOrSmallViewport()
  );

  useEffect(() => {
    const update = () => setIsTouchOrMobile(isTouchOrSmallViewport());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const imageAttachments = useMemo(
    () => attachments.filter((a) => isImageFile(a.name, a.mimeType)),
    [attachments]
  );

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="block text-xs font-semibold text-slate-700">
          {label}
        </span>
        {onOpenDriveWebhookModal && (
          <button
            type="button"
            onClick={onOpenDriveWebhookModal}
            className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
              driveWebhookUrl
                ? 'text-emerald-700 hover:text-emerald-900'
                : 'text-amber-700 hover:text-amber-900 underline'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {driveWebhookUrl
                ? '✓ Đã kết nối Google Drive'
                : '⚠ Cài đặt Drive Webhook'}
            </span>
          </button>
        )}
      </div>

      {!driveWebhookUrl && onOpenDriveWebhookModal && (
        <div className="mb-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between gap-2">
          <span>
            Chưa cấu hình Webhook URL. File tải lên cần Webhook để lưu vào
            Google Drive cá nhân.
          </span>
          <button
            type="button"
            onClick={onOpenDriveWebhookModal}
            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded shrink-0 cursor-pointer text-[11px]"
          >
            Cài đặt ngay
          </button>
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
        <label
          className={`inline-flex items-center justify-center gap-2 px-3.5 h-10 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0 ${
            isUploadingFiles ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          {isUploadingFiles ? (
            <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
          ) : (
            <Upload className="w-4 h-4 text-slate-500" aria-hidden="true" />
          )}
          <span>{isUploadingFiles ? 'Đang tải lên...' : 'Tải file lên'}</span>
          <input
            id={`${idPrefix}-file-upload`}
            type="file"
            multiple
            disabled={isUploadingFiles}
            onChange={onFileInputUpload}
            className="sr-only"
          />
        </label>

        {onCameraInputUpload && (
          <label
            title="Mở Camera sau chụp ảnh hiện trường và tải thẳng lên Google Drive"
            className={`inline-flex items-center justify-center gap-2 px-3.5 h-10 text-xs rounded-lg cursor-pointer shrink-0 border transition-colors ${
              isTouchOrMobile
                ? 'font-semibold text-white bg-emerald-600 border-emerald-700 hover:bg-emerald-700 shadow-xs'
                : 'font-semibold text-white bg-emerald-600 border-emerald-700 hover:bg-emerald-700 lg:font-medium lg:text-slate-600 lg:bg-white lg:border-slate-200 lg:hover:bg-slate-50 lg:shadow-none'
            } ${isUploadingFiles ? 'opacity-60 pointer-events-none' : ''}`}
          >
            {isUploadingFiles ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Chụp ảnh</span>
            <input
              id={`${idPrefix}-camera-capture`}
              type="file"
              accept="image/*"
              capture="environment"
              disabled={isUploadingFiles}
              onChange={onCameraInputUpload}
              className="hidden"
            />
          </label>
        )}

        {driveAuth && onOpenDrivePicker && (
          <button
            type="button"
            onClick={onOpenDrivePicker}
            className="inline-flex items-center justify-center gap-2 px-3.5 h-10 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer shrink-0"
          >
            <Cloud className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
            <span>Chọn từ Drive</span>
          </button>
        )}

        <button
          type="button"
          disabled={isUploadingFiles}
          onClick={onPasteButtonClick}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 h-10 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
          title="Đọc ảnh chụp màn hình từ Clipboard (Windows)"
        >
          {isUploadingFiles ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <ClipboardPaste className="w-4 h-4" aria-hidden="true" />
          )}
          <span>Dán ảnh (Ctrl+V)</span>
        </button>

        <div className="flex-1 min-w-[200px] flex gap-2">
          <input
            id={`${idPrefix}-custom-att`}
            type="text"
            aria-label="Hoặc nhập tên tài liệu / đường dẫn"
            placeholder="Hoặc nhập tên tài liệu / link URL Google Drive..."
            value={customFileName}
            onChange={(e) => onChangeCustomFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAddCustomAttachment();
              }
            }}
            className="flex-1 h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
          />
          <button
            type="button"
            onClick={onAddCustomAttachment}
            className="inline-flex items-center gap-1 px-3 h-10 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Gắn link</span>
          </button>
        </div>
      </div>

      {/* Dashed Quick Paste Box */}
      <button
        type="button"
        disabled={isUploadingFiles}
        onClick={onPasteButtonClick}
        className="mt-2 w-full border border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/40 bg-slate-50/60 rounded-lg px-3 py-2 text-left flex items-center gap-2 text-xs text-slate-600 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <ClipboardPaste
          className="w-4 h-4 text-indigo-600 shrink-0"
          aria-hidden="true"
        />
        <span>
          Nhấn Ctrl + V bất cứ lúc nào để dán ảnh chụp màn hình từ Windows
          (Snipping Tool, Zalo, PrintScreen...)
        </span>
      </button>

      {/* Notice / Upload Status */}
      {fileNotice && (
        <p
          role="status"
          className={`mt-2 text-xs font-medium rounded-md p-2.5 flex items-center gap-2 ${
            fileNotice.startsWith('✓')
              ? 'text-emerald-800 bg-emerald-50 border border-emerald-200'
              : fileNotice.startsWith('⚠') || fileNotice.startsWith('Lỗi')
              ? 'text-rose-800 bg-rose-50 border border-rose-200'
              : 'text-blue-700 bg-blue-50 border border-blue-200'
          }`}
        >
          {isUploadingFiles && (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          )}
          <span>{fileNotice}</span>
        </p>
      )}

      {/* Attachments List with Image Thumbnails */}
      {attachments.length > 0 && (
        <ul className="mt-2.5 divide-y divide-slate-200 border border-slate-200 rounded-lg bg-slate-50/50">
          {attachments.map((att) => {
            const isImg = isImageFile(att.name, att.mimeType);
            const isCad = isCadFile(att.name);
            const isPdf = isPdfFile(att.name, att.mimeType);
            const isXls = isExcelFile(att.name, att.mimeType);
            const isDoc = isWordFile(att.name);
            const isDrive = isDriveAttachment(att);
            const imgIndex = isImg
              ? imageAttachments.findIndex((x) => x.id === att.id)
              : -1;
            const externalHref = att.viewUrl || att.externalUrl;

            return (
              <li
                key={att.id}
                className="px-3 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {isImg ? (
                    <AttachmentThumbnail
                      attachment={att}
                      onClick={() =>
                        setLightboxIndex(imgIndex >= 0 ? imgIndex : 0)
                      }
                    />
                  ) : isCad ? (
                    <Layers className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : isPdf ? (
                    <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : isXls ? (
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : isDoc ? (
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  ) : (
                    <Paperclip className="w-4 h-4 text-slate-400 shrink-0" />
                  )}

                  <div className="min-w-0 flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isImg ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxIndex(imgIndex >= 0 ? imgIndex : 0)
                          }
                          className="font-medium text-blue-700 hover:underline truncate text-left cursor-pointer"
                        >
                          {att.name}
                        </button>
                      ) : externalHref ? (
                        <a
                          href={externalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-blue-700 hover:underline truncate"
                        >
                          {att.name}
                        </a>
                      ) : (
                        <span className="font-medium text-slate-800 truncate">
                          {att.name}
                        </span>
                      )}
                      <span className="font-mono text-slate-400 shrink-0">
                        ({formatFileSize(att.size)})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isDrive ? (
                        <span className="text-[10px] px-1.5 py-0.5 bg-emerald-100 text-emerald-800 font-semibold rounded shrink-0 border border-emerald-200">
                          Drive
                        </span>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-800 font-semibold rounded shrink-0 border border-amber-200">
                          ⚠ Lưu tạm trình duyệt
                        </span>
                      )}
                      {externalHref && (
                        <a
                          href={externalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-[10px] text-blue-600 hover:text-blue-800 hover:underline"
                        >
                          <ExternalLink className="w-2.5 h-2.5" />
                          <span>Mở Drive</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={`Gỡ file ${att.name}`}
                  title="Gỡ file đính kèm"
                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <ImageLightboxModal
        isOpen={lightboxIndex !== null}
        images={imageAttachments}
        initialIndex={lightboxIndex ?? 0}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
