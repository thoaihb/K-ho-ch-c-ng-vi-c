import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  MonitorSmartphone,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  isCollapsed?: boolean;
  compact?: boolean;
  onTriggerComplete?: () => void;
}

export function PWAInstallButton({
  isCollapsed = false,
  compact = false,
  onTriggerComplete,
}: PWAInstallButtonProps) {
  const { mode, isInstalling, installApp } = usePWAInstall();
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  useEffect(() => {
    if (!isGuideOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsGuideOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isGuideOpen]);

  if (mode === 'hidden') {
    return null;
  }

  const handleClick = async () => {
    if (mode === 'prompt') {
      const outcome = await installApp();
      if (outcome === 'accepted') {
        onTriggerComplete?.();
      } else if (outcome === 'unavailable') {
        setIsGuideOpen(true);
      }
      return;
    }
    setIsGuideOpen(true);
  };

  const buttonTitle =
    mode === 'ios'
      ? 'Hướng dẫn cài App trên iPhone / iPad'
      : 'Cài TỰ ĐỘNG HOÁ thành ứng dụng độc lập';

  const modal =
    isGuideOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
          >
            <div
              className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
              onClick={() => setIsGuideOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-gradient-to-r from-blue-50 to-sky-50">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/icon.svg"
                    alt=""
                    className="w-10 h-10 rounded-xl shadow-xs shrink-0"
                  />
                  <div className="min-w-0">
                    <h3
                      id="pwa-install-guide-title"
                      className="text-sm font-bold text-slate-900 truncate"
                    >
                      Cài đặt ứng dụng TỰ ĐỘNG HOÁ
                    </h3>
                    <p className="text-xs text-slate-600 truncate">
                      Mở toàn màn hình độc lập như phần mềm riêng
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  aria-label="Đóng hướng dẫn cài App"
                  className="p-2 text-slate-400 hover:text-slate-700 hover:bg-white rounded-xl transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {mode === 'ios' ? (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-blue-50/80 border border-blue-200/80 px-3.5 py-2.5 text-xs font-medium text-blue-900">
                      Trên Safari (iPhone / iPad), thực hiện nhanh 2 bước sau:
                    </div>
                    <ol className="space-y-2.5 text-sm text-slate-700">
                      <li className="flex items-start gap-3">
                        <span className="w-7 h-7 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                          1
                        </span>
                        <div className="leading-relaxed">
                          Bấm nút{' '}
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded-md">
                            <Share className="w-3.5 h-3.5 text-blue-600" />
                            Chia sẻ (↑)
                          </span>{' '}
                          ở thanh công cụ trình duyệt Safari.
                        </div>
                      </li>
                      <li className="flex items-start gap-3">
                        <span className="w-7 h-7 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                          2
                        </span>
                        <div className="leading-relaxed">
                          Cuộn xuống và chọn{' '}
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded-md">
                            <PlusSquare className="w-3.5 h-3.5 text-blue-600" />
                            Thêm vào Màn hình chính
                          </span>
                          , sau đó bấm <strong>Thêm</strong>.
                        </div>
                      </li>
                    </ol>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs text-slate-700 leading-relaxed">
                      <div className="flex items-center gap-2 font-semibold text-slate-900">
                        <MonitorSmartphone className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Trên máy tính (Chrome / Edge):</span>
                      </div>
                      <p>
                        Bấm biểu tượng <strong>Cài đặt ứng dụng</strong> ở góc phải thanh địa chỉ trình duyệt, hoặc vào menu <strong>⋮ → Lưu và chia sẻ → Cài đặt trang dưới dạng ứng dụng</strong>.
                      </p>
                    </div>
                    <div className="rounded-xl bg-blue-50/70 border border-blue-200/70 p-3.5 space-y-2 text-xs text-slate-700 leading-relaxed">
                      <div className="flex items-center gap-2 font-semibold text-blue-950">
                        <Smartphone className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Trên điện thoại (Android / iOS):</span>
                      </div>
                      <p>
                        <strong>Android (Chrome):</strong> Bấm menu <strong>⋮ → Cài đặt ứng dụng / Thêm vào màn hình chính</strong>.<br />
                        <strong>iPhone / iPad (Safari):</strong> Bấm <strong>Chia sẻ (↑) → Thêm vào Màn hình chính</strong>.
                      </p>
                    </div>
                  </div>
                )}

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIsGuideOpen(false)}
                    className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Đã hiểu
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  if (isCollapsed) {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          disabled={isInstalling}
          aria-label="Cài App"
          title={buttonTitle}
          className="w-full flex items-center justify-center p-2 rounded-xl text-xs font-semibold text-blue-700 bg-blue-50/90 hover:bg-blue-600 hover:text-white border border-blue-200 transition-colors cursor-pointer disabled:opacity-60"
        >
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
        {modal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={isInstalling}
        title={buttonTitle}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold text-blue-700 bg-white/90 hover:bg-blue-600 hover:text-white border border-blue-200/90 shadow-xs transition-all cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
          compact
            ? 'px-2.5 py-2 text-[11px] min-h-[40px]'
            : 'px-3 py-2 text-xs min-h-[40px]'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{isInstalling ? 'Đang cài...' : 'Cài App'}</span>
      </button>
      {modal}
    </>
  );
}
