import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AttachmentItem } from '../types/workplan';
import { formatFileSize } from '../utils/workplan';

interface ImageLightboxModalProps {
  isOpen: boolean;
  images: AttachmentItem[];
  initialIndex: number;
  onClose: () => void;
}

function resolveImageSource(att: AttachmentItem): string {
  return (
    att.directImageUrl ||
    att.dataUrl ||
    att.externalUrl ||
    att.viewUrl ||
    ''
  );
}

export function ImageLightboxModal({
  isOpen,
  images,
  initialIndex,
  onClose,
}: ImageLightboxModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentIndex(
      Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1)))
    );
    setZoom(1);
  }, [isOpen, initialIndex, images.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
        setZoom(1);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % images.length);
        setZoom(1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, images.length, onClose]);

  if (!isOpen || images.length === 0) return null;

  const activeImage = images[currentIndex] || images[0];
  const src = resolveImageSource(activeImage);
  const downloadHref =
    activeImage.downloadUrl ||
    activeImage.dataUrl ||
    activeImage.externalUrl ||
    activeImage.viewUrl;

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-slate-950/90 text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Trình xem ảnh phóng to"
    >
      {/* Top Toolbar */}
      <div className="px-4 sm:px-6 py-3 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate">
            {activeImage.name}
          </div>
          <div className="text-xs text-slate-400 font-mono">
            {currentIndex + 1}/{images.length} · {formatFileSize(activeImage.size)}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            aria-label="Thu nhỏ"
            className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono w-12 text-center text-slate-300">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            aria-label="Phóng to"
            className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          {downloadHref && (
            <a
              href={downloadHref}
              target="_blank"
              rel="noopener noreferrer"
              download={activeImage.name}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg ml-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tải về</span>
            </a>
          )}

          {(activeImage.viewUrl || activeImage.externalUrl) && (
            <a
              href={activeImage.viewUrl || activeImage.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg"
              title="Mở trong tab mới"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng xem ảnh"
            className="p-2 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer ml-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Canvas */}
      <div className="flex-1 relative flex items-center justify-center overflow-auto p-4">
        {images.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
              setZoom(1);
            }}
            aria-label="Ảnh trước"
            className="absolute left-3 sm:left-5 z-10 p-2.5 rounded-full bg-slate-900/70 hover:bg-slate-800 text-white border border-slate-700 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {src ? (
          <img
            src={src}
            alt={activeImage.name}
            referrerPolicy="no-referrer"
            style={{ transform: `scale(${zoom})` }}
            className="max-w-full max-h-full object-contain transition-transform duration-150 select-none rounded"
          />
        ) : (
          <div className="text-center text-sm text-slate-400">
            Không có nguồn xem trước cho ảnh này.
          </div>
        )}

        {images.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setCurrentIndex((prev) => (prev + 1) % images.length);
              setZoom(1);
            }}
            aria-label="Ảnh tiếp theo"
            className="absolute right-3 sm:right-5 z-10 p-2.5 rounded-full bg-slate-900/70 hover:bg-slate-800 text-white border border-slate-700 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Thumbnail Strip */}
      {images.length > 1 && (
        <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-center gap-2 overflow-x-auto shrink-0">
          {images.map((img, idx) => {
            const thumbSrc = resolveImageSource(img);
            const active = idx === currentIndex;
            return (
              <button
                key={img.id}
                type="button"
                onClick={() => {
                  setCurrentIndex(idx);
                  setZoom(1);
                }}
                className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                  active
                    ? 'border-blue-500 ring-2 ring-blue-500/40'
                    : 'border-slate-700 opacity-60 hover:opacity-100'
                }`}
              >
                {thumbSrc ? (
                  <img
                    src={thumbSrc}
                    alt={img.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-slate-800 flex items-center justify-center text-[10px]">
                    Ảnh
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
