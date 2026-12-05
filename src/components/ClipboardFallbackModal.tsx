import { Download, ExternalLink, Info, X } from 'lucide-react';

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
  filename = 'Bao_cao_tang_ca.png',
}: ClipboardFallbackModalProps) {
  if (!isOpen || !imageUrl) return null;

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = imageUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (document.body.contains(a)) {
        document.body.removeChild(a);
      }
    }, 100);
  };

  const handleOpenNewTab = () => {
    window.open(window.location.href, '_blank');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clipboard-fallback-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl overflow-hidden shadow-2xl my-6 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="clipboard-fallback-title"
                className="text-sm sm:text-base font-bold text-slate-900"
              >
                Sao chép &amp; Xem trước ảnh báo cáo tăng ca
              </h2>
              <p className="text-xs text-slate-500">
                Ảnh đã được chụp chuẩn Times New Roman với bố cục đầy đủ 100% các cột
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors"
            title="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs sm:text-sm text-slate-700">
          {/* AI Studio Iframe Notice */}
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
            <p className="font-semibold text-amber-800 flex items-center gap-1.5">
              <span>Trình duyệt / Khung xem trước đang hạn chế quyền Clipboard tự động</span>
            </p>
            <p className="text-amber-700 leading-relaxed">
              Bạn có thể dễ dàng sao chép ảnh nhanh chóng bằng cách làm theo hướng dẫn dưới đây hoặc tải trực tiếp file ảnh PNG về máy.
            </p>
          </div>

          {/* Image Display (Centered, Crisp) */}
          <div className="border border-slate-300 rounded-xl bg-slate-100 p-2 sm:p-3 overflow-auto max-h-[50vh] flex justify-center">
            <img
              src={imageUrl}
              alt="Báo cáo tăng ca"
              className="max-w-none shadow-md border border-slate-300 rounded bg-white"
            />
          </div>

          {/* Prominent Instruction Banner */}
          <div className="p-3.5 bg-emerald-50 border-2 border-emerald-300 rounded-xl text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-start sm:items-center gap-2.5">
              <span className="text-base sm:text-lg shrink-0">📋</span>
              <p className="text-xs sm:text-sm font-semibold leading-relaxed">
                Chuột phải vào ảnh phía trên &rarr; Chọn <strong className="text-emerald-800 underline decoration-emerald-500">&quot;Sao chép hình ảnh&quot; (Copy image)</strong>, sau đó sang Zalo bấm <strong className="text-emerald-800 font-mono">Ctrl+V</strong> để dán.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownload}
              className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-colors shrink-0 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải ảnh PNG</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenNewTab}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors cursor-pointer"
            title="Mở ứng dụng ở tab trình duyệt riêng"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Mở tab riêng để Copy 1 chạm</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải ảnh PNG</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
