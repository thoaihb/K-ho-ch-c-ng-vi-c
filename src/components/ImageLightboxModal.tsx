import { useEffect, useState, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
  HardDrive,
} from 'lucide-react';
import { AttachmentItem } from '../types/workplan';
import { formatFileSize } from '../utils/workplan';
import {
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveDownloadUrl,
  isDriveAttachment,
} from '../services/googleDriveWebhook';

interface ImageLightboxModalProps {
  images: AttachmentItem[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
}

export function ImageLightboxModal({
  images,
  initialIndex = 0,
  isOpen,
  onClose,
}: ImageLightboxModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(Math.max(0, Math.min(initialIndex, images.length - 1)));
      setScale(1);
      setRotation(0);
      setImageError(false);
    }
  }, [isOpen, initialIndex, images.length]);

  const currentImage = images[currentIndex];

  const handleNext = useCallback(() => {
    if (images.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % images.length);
    setScale(1);
    setRotation(0);
    setImageError(false);
  }, [images.length]);

  const handlePrev = useCallback(() => {
    if (images.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
    setScale(1);
    setRotation(0);
    setImageError(false);
  }, [images.length]);

  const handleZoomIn = () => setScale((s) => Math.min(4, s + 0.25));
  const handleZoomOut = () => setScale((s) => Math.max(0.5, s - 0.25));
  const handleResetZoom = () => {
    setScale(1);
    setRotation(0);
  };
  const handleRotate = () => setRotation((r) => (r + 90) % 360);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'ArrowLeft') handlePrev();
      else if (e.key === '+' || e.key === '=') handleZoomIn();
      else if (e.key === '-') handleZoomOut();
      else if (e.key === '0') handleResetZoom();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, handleNext, handlePrev]);

  if (!isOpen || !currentImage) return null;

  const rawUrl =
    currentImage.externalUrl || currentImage.viewUrl || currentImage.dataUrl || '';
  const fileId =
    currentImage.driveFileId || extractGoogleDriveFileId(rawUrl);

  const displaySrc = currentImage.dataUrl
    ? currentImage.dataUrl
    : currentImage.directImageUrl
    ? currentImage.directImageUrl
    : fileId
    ? getGoogleDriveDirectImageUrl(fileId, 'w1600')
    : rawUrl;

  const downloadUrl = fileId
    ? getGoogleDriveDownloadUrl(fileId)
    : currentImage.downloadUrl || rawUrl;

  const externalViewUrl =
    currentImage.viewUrl ||
    currentImage.externalUrl ||
    (fileId ? `https://drive.google.com/file/d/${fileId}/view` : '');

  const isDrive = Boolean(fileId || isDriveAttachment(currentImage));
  const hasMultiple = images.length > 1;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/92 backdrop-blur-md text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Xem trước hình ảnh đính kèm"
    >
      {/* Top Bar */}
      <header className="h-16 px-4 md:px-6 flex items-center justify-between border-b border-white/10 bg-black/40 shrink-0">
        <div className="flex items-center gap-3 min-w-0 pr-4">
          <div className="p-2 rounded-lg bg-blue-600/30 text-blue-400 shrink-0">
            <HardDrive className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm md:text-base font-semibold truncate leading-tight">
              {currentImage.name}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono mt-0.5">
              <span>{formatFileSize(currentImage.size)}</span>
              {isDrive ? (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  ✓ Google Drive
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  ⚠ Lưu tạm trình duyệt
                </span>
              )}
              {currentImage.originalSize &&
                currentImage.originalSize > currentImage.size && (
                  <span className="text-emerald-400 font-sans">
                    (Đã nén tiết kiệm{' '}
                    {Math.round(
                      (1 - currentImage.size / currentImage.originalSize) * 100
                    )}
                    %)
                  </span>
                )}
              {hasMultiple && (
                <>
                  <span className="text-slate-600">·</span>
                  <span className="text-amber-300 font-sans font-medium">
                    {currentIndex + 1} / {images.length} ảnh
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1 md:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleZoomOut}
            title="Thu nhỏ (-)"
            className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4 md:w-5 md:h-5" />
          </button>
          <button
            type="button"
            onClick={handleResetZoom}
            title="Kích thước gốc 100% (0)"
            className="px-2.5 py-1 text-xs font-mono font-semibold text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            title="Phóng to (+)"
            className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4 md:w-5 md:h-5" />
          </button>
          <button
            type="button"
            onClick={handleRotate}
            title="Xoay ảnh 90°"
            className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCw className="w-4 h-4 md:w-5 md:h-5" />
          </button>

          <div className="h-5 w-px bg-white/20 mx-1 hidden sm:block" />

          {downloadUrl && (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={currentImage.name}
              title="Tải ảnh gốc từ Google Drive"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tải ảnh gốc</span>
            </a>
          )}

          {externalViewUrl && (
            <a
              href={externalViewUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Mở trên Google Drive"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors shadow-sm"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Mở trên Google Drive</span>
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            title="Đóng xem trước (Escape)"
            className="p-2 text-slate-400 hover:text-white hover:bg-rose-600/80 rounded-lg transition-colors ml-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Preview Canvas Area */}
      <div className="relative flex-1 flex items-center justify-center p-4 overflow-hidden">
        {hasMultiple && (
          <button
            type="button"
            onClick={handlePrev}
            title="Ảnh trước (Mũi tên trái)"
            className="absolute left-4 top-1/2 -translate-y-1/2 z-20 p-3 bg-black/60 hover:bg-black/90 text-white rounded-full border border-white/20 transition-transform active:scale-95 cursor-pointer shadow-lg"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <div className="max-w-full max-h-full flex items-center justify-center overflow-auto transition-transform duration-200">
          {!imageError ? (
            <img
              src={displaySrc}
              alt={currentImage.name}
              referrerPolicy="no-referrer"
              crossOrigin="anonymous"
              onError={() => setImageError(true)}
              style={{
                transform: `scale(${scale}) rotate(${rotation}deg)`,
                transformOrigin: 'center center',
                transition: 'transform 0.15s ease-out',
              }}
              className="max-h-[82vh] max-w-[90vw] object-contain rounded shadow-2xl drop-shadow"
            />
          ) : (
            <div className="text-center p-8 bg-slate-900 border border-slate-800 rounded-2xl max-w-md">
              <p className="text-amber-400 font-semibold mb-2">
                Không thể tải trực tiếp ảnh xem trước
              </p>
              <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                Đường link Google Drive có thể yêu cầu quyền truy cập hoặc file vừa tải lên đang được xử lý.
              </p>
              {externalViewUrl && (
                <a
                  href={externalViewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-semibold"
                >
                  <ExternalLink className="w-4 h-4" />
                  Mở ảnh trực tiếp trên Google Drive
                </a>
              )}
            </div>
          )}
        </div>

        {hasMultiple && (
          <button
            type="button"
            onClick={handleNext}
            title="Ảnh tiếp theo (Mũi tên phải)"
            className="absolute right-4 top-1/2 -translate-y-1/2 z-20 p-3 bg-black/60 hover:bg-black/90 text-white rounded-full border border-white/20 transition-transform active:scale-95 cursor-pointer shadow-lg"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Bottom Thumbnail Strip (if multiple images) */}
      {hasMultiple && (
        <footer className="h-20 px-4 flex items-center justify-center gap-2 bg-black/50 border-t border-white/10 overflow-x-auto shrink-0">
          {images.map((img, idx) => {
            const isSelected = idx === currentIndex;
            const thumbSrc = img.dataUrl
              ? img.dataUrl
              : getGoogleDriveDirectImageUrl(
                  img.driveFileId || img.externalUrl || '',
                  'w200'
                );
            return (
              <button
                key={img.id || idx}
                type="button"
                onClick={() => {
                  setCurrentIndex(idx);
                  setScale(1);
                  setRotation(0);
                  setImageError(false);
                }}
                className={`relative h-14 w-14 rounded-lg overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                  isSelected
                    ? 'border-blue-500 scale-105 shadow-md shadow-blue-500/30'
                    : 'border-white/20 opacity-60 hover:opacity-100 hover:border-white/50'
                }`}
                title={img.name}
              >
                <img
                  src={thumbSrc}
                  alt={img.name}
                  referrerPolicy="no-referrer"
                  crossOrigin="anonymous"
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </footer>
      )}
    </div>
  );
}
