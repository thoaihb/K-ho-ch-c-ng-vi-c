import { useEffect, useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, X } from 'lucide-react';

interface ClipboardFallbackModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  filename?: string;
}

export function ClipboardFallbackModal({
  isOpen,
  onClose,
  imageUrl,
  filename = 'bao-cao-tang-ca.png',
}: ClipboardFallbackModalProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'blocked'>(
    'idle'
  );

  useEffect(() => {
    if (!isOpen) return;
    setCopyStatus('idle');

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyAgain = async () => {
    if (!imageUrl) return;
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      if (
        typeof ClipboardItem !== 'undefined' &&
        navigator?.clipboard?.write
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({ [blob.type || 'image/png']: blob }),
        ]);
        setCopyStatus('copied');
        return;
      }
      setCopyStatus('blocked');
    } catch {
      setCopyStatus('blocked');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clipboard-fallback-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <ImageIcon className="w-4 h-4 text-blue-600 shrink-0" />
            <h3
              id="clipboard-fallback-modal-title"
              className="text-sm sm:text-base font-semibold text-slate-900 truncate"
            >
              Xem trước & Gửi ảnh bảng chấm công Zalo
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer shrink-0"
            aria-label="Đóng cửa sổ"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Instructions */}
        <div className="px-5 py-3 bg-blue-50/60 border-b border-blue-100 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="leading-relaxed">
            Nhấn <strong>Copy vào Clipboard</strong> hoặc{' '}
            <strong>chuột phải vào ảnh → Sao chép hình ảnh</strong> rồi dán (
            <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded font-mono text-[11px]">
              Ctrl+V
            </kbd>
            ) trực tiếp vào nhóm Zalo.
          </p>
          {copyStatus === 'copied' && (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold whitespace-nowrap shrink-0">
              <Check className="w-3.5 h-3.5" />
              Đã sao chép ảnh
            </span>
          )}
          {copyStatus === 'blocked' && (
            <span className="text-amber-700 font-medium whitespace-nowrap shrink-0">
              Trình duyệt hạn chế copy tự động — hãy chuột phải vào ảnh để sao chép
            </span>
          )}
        </div>

        {/* Image Preview */}
        <div className="p-5 overflow-auto bg-slate-100 flex-1 flex items-start justify-center">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt="Ảnh bảng chấm công tăng ca Zalo"
              className="max-w-full h-auto bg-white border border-slate-200 rounded-lg shadow-xs block"
            />
          ) : (
            <div className="py-12 text-center text-sm text-slate-500">
              Chưa có dữ liệu hình ảnh để hiển thị.
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => void handleCopyAgain()}
            disabled={!imageUrl}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {copyStatus === 'copied' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-blue-600" />
            )}
            <span>Copy vào Clipboard</span>
          </button>

          {imageUrl && (
            <a
              href={imageUrl}
              download={filename}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-2xs whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải ảnh PNG</span>
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
