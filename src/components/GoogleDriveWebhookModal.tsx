import { useState, useEffect } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  HardDrive,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
  AlertTriangle,
} from 'lucide-react';
import {
  getGoogleDriveWebhookUrl,
  setGoogleDriveWebhookUrl,
  testGoogleDriveWebhook,
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  DEFAULT_DRIVE_FOLDER_NAME,
} from '../services/googleDriveWebhook';

interface GoogleDriveWebhookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onWebhookUpdated?: (url: string) => void;
}

export function GoogleDriveWebhookModal({
  isOpen,
  onClose,
  onWebhookUpdated,
}: GoogleDriveWebhookModalProps) {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setWebhookUrl(getGoogleDriveWebhookUrl());
      setTestResult(null);
      setIsSaved(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = () => {
    setGoogleDriveWebhookUrl(webhookUrl);
    setIsSaved(true);
    onWebhookUpdated?.(webhookUrl.trim());
    setTimeout(() => setIsSaved(false), 3000);
  };

  const handleTest = async () => {
    if (!webhookUrl.trim()) {
      setTestResult({
        success: false,
        message: 'Vui lòng nhập Google Apps Script Webhook URL trước khi kiểm tra.',
      });
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testGoogleDriveWebhook(webhookUrl.trim());
      setTestResult(res);
      if (res.success) {
        setGoogleDriveWebhookUrl(webhookUrl.trim());
        onWebhookUpdated?.(webhookUrl.trim());
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(GOOGLE_APPS_SCRIPT_TEMPLATE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-webhook-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl my-8 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-gradient-to-r from-blue-50/80 via-white to-slate-50 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="drive-webhook-modal-title"
                className="text-base font-bold text-slate-900"
              >
                Cấu hình Google Drive Webhook
              </h2>
              <p className="text-xs text-slate-500">
                Lưu trữ file đính kèm vào thư mục riêng{' '}
                <span className="font-semibold text-blue-700">
                  {DEFAULT_DRIVE_FOLDER_NAME}
                </span>{' '}
                trên Google Drive
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm text-slate-700">
          {/* Key Advantages Notice */}
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3 text-xs text-emerald-900">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-emerald-800">
                Tối ưu hoá hiệu năng & không tốn chi phí Database
              </p>
              <p className="text-emerald-700 leading-relaxed">
                Hệ thống <strong>tự động nén ảnh</strong> (chiều dài tối đa 1600px, dung lượng 200KB - 350KB) trước khi gửi. Toàn bộ file được lưu vào tài khoản Google Drive cá nhân. Supabase chỉ lưu thông tin liên kết (vài trăm byte), tuyệt đối không lưu chuỗi Base64 nặng.
              </p>
            </div>
          </div>

          {/* Webhook URL Input */}
          <div className="space-y-2">
            <label
              htmlFor="webhook-url-input"
              className="block font-semibold text-slate-900 text-xs uppercase tracking-wider"
            >
              Google Apps Script Webhook URL
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="webhook-url-input"
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs sm:text-sm font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={isTesting || !webhookUrl.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isTesting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
                  )}
                  <span>Kiểm tra kết nối</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  {isSaved ? <Check className="w-3.5 h-3.5" /> : null}
                  <span>{isSaved ? 'Đã lưu' : 'Lưu URL'}</span>
                </button>
              </div>
            </div>

            {testResult && (
              <div
                className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                  testResult.success
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-rose-50 border-rose-300 text-rose-800'
                }`}
              >
                {testResult.success ? (
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}
          </div>

          {/* 3 Step Deployment Instructions */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Info className="w-4 h-4 text-blue-600" />
              <span>Hướng dẫn 3 bước tạo Webhook trên Google Drive</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold">
                  1
                </div>
                <h4 className="font-semibold text-slate-900 text-xs">
                  Tạo Script mới
                </h4>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Mở{' '}
                  <a
                    href="https://script.google.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-600 underline font-semibold inline-flex items-center gap-0.5"
                  >
                    script.google.com
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>{' '}
                  bằng tài khoản Google của bạn, nhấn <strong>"Dự án mới"</strong> (New Project).
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold">
                  2
                </div>
                <h4 className="font-semibold text-slate-900 text-xs">
                  Dán mã nguồn Code.gs
                </h4>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Nhấn nút <strong>"Sao chép mã"</strong> ở khung bên dưới, dán đè vào file <code>Code.gs</code> rồi nhấn biểu tượng <strong>Lưu (Ctrl+S)</strong>.
                </p>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold">
                  3
                </div>
                <h4 className="font-semibold text-slate-900 text-xs">
                  Triển khai ứng dụng Web
                </h4>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Bấm <strong>Triển khai (Deploy)</strong> &gt; <strong>Tùy chọn triển khai mới</strong> &gt; Chọn loại <strong>Ứng dụng web</strong>.
                  <br />
                  - Thực thi: <strong>Tôi (Me)</strong>
                  <br />
                  - Quyền truy cập: <strong>Bất kỳ ai (Anyone)</strong>
                  <br />
                  Sao chép URL dán vào ô trên.
                </p>
              </div>
            </div>
          </div>

          {/* Script Code Viewer with One-click Copy */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Mã nguồn Google Apps Script (Code.gs)
              </span>
              <button
                type="button"
                onClick={handleCopyScript}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white rounded-lg transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Đã sao chép!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Sao chép toàn bộ mã</span>
                  </>
                )}
              </button>
            </div>

            <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-xl text-[11px] font-mono overflow-x-auto max-h-56 leading-relaxed border border-slate-800 select-all">
              {GOOGLE_APPS_SCRIPT_TEMPLATE}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
