import { FormEvent, useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  HardDrive,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL,
  getGoogleDriveWebhookUrl,
  setGoogleDriveWebhookUrl,
} from '../services/googleDriveWebhook';

interface GoogleDriveWebhookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWebhookUpdated: () => void;
}

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var rootName = payload.folderName || 'DU_AN_TU_DONG_HOA_FILES';
    var rootIter = DriveApp.getFoldersByName(rootName);
    var rootFolder = rootIter.hasNext() ? rootIter.next() : DriveApp.createFolder(rootName);

    var targetFolder = rootFolder;
    if (payload.subFolder) {
      var subIter = rootFolder.getFoldersByName(payload.subFolder);
      targetFolder = subIter.hasNext() ? subIter.next() : rootFolder.createFolder(payload.subFolder);
    }

    var bytes = Utilities.base64Decode(payload.base64 || payload.data);
    var blob = Utilities.newBlob(bytes, payload.mimeType || 'application/octet-stream', payload.fileName);
    var file = targetFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      fileId: file.getId(),
      fileName: file.getName(),
      viewUrl: file.getUrl(),
      directImageUrl: 'https://lh3.googleusercontent.com/d/' + file.getId(),
      downloadUrl: 'https://drive.google.com/uc?export=download&id=' + file.getId()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

export function GoogleDriveWebhookModal({
  isOpen,
  onClose,
  onWebhookUpdated,
}: GoogleDriveWebhookModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [error, setError] = useState('');
  const [showScript, setShowScript] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setUrlInput(getGoogleDriveWebhookUrl());
    setError('');
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (trimmed && !/^https:\/\/script\.google\.com\//i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
      setError('Vui lòng nhập URL hợp lệ bắt đầu bằng https://');
      return;
    }
    setGoogleDriveWebhookUrl(trimmed);
    onWebhookUpdated();
    onClose();
  };

  const handleRestoreDefault = () => {
    setUrlInput(DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL);
    setGoogleDriveWebhookUrl('');
    onWebhookUpdated();
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-webhook-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center">
              <HardDrive className="w-4 h-4 text-blue-600" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="drive-webhook-title"
                className="text-base font-bold text-slate-900"
              >
                Cấu hình Google Drive Webhook
              </h2>
              <p className="text-xs text-slate-500">
                Tải file bản vẽ, ảnh linh kiện trực tiếp lên Google Drive qua Apps Script
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cấu hình Drive Webhook"
            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg">
              {error}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="drive-webhook-url"
                className="block text-xs font-semibold text-slate-700"
              >
                Google Apps Script Web App URL
              </label>
              <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                {urlInput.trim() === DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL || !urlInput.trim()
                  ? 'Đang dùng URL mặc định hệ thống'
                  : 'Đang dùng URL tùy chỉnh'}
              </span>
            </div>
            <input
              id="drive-webhook-url"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL}
              className="w-full h-10 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
              Hệ thống đã tích hợp sẵn URL Webhook mặc định để mọi máy tính đều có thể upload/dán ảnh ngay vào thư mục <span className="font-mono font-semibold text-slate-700">DU_AN_TU_DONG_HOA_FILES / VAT_TU_LINH_KIEN</span>. Bạn vẫn có thể thay bằng URL riêng nếu muốn.
            </p>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowScript((prev) => !prev)}
              className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Code2 className="w-4 h-4 text-blue-600" />
                <span>Mã mẫu Google Apps Script (Triển khai dưới dạng Web App)</span>
              </span>
              <span>{showScript ? 'Ẩn' : 'Xem mã'}</span>
            </button>

            {showScript && (
              <div className="p-3 bg-slate-950 text-slate-100 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Quyền truy cập khi Deploy: Anyone (Bất kỳ ai)</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyScript()}
                    className="inline-flex items-center gap-1 px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
                  >
                    {copiedScript ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedScript ? 'Đã chép' : 'Sao chép mã'}</span>
                  </button>
                </div>
                <pre className="text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {APPS_SCRIPT_SNIPPET}
                </pre>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleRestoreDefault}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Khôi phục URL mặc định</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                Lưu cấu hình Webhook
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
