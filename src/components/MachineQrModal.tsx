import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  Loader2,
  Printer,
  QrCode,
  X,
} from 'lucide-react';
import { MachineProject } from '../types/workplan';
import {
  buildMachineQrUrl,
  extractMachineLineLabel,
  renderIndustrialQrLabelPngDataUrl,
} from '../utils/machineQr';
import { copyTextToClipboard } from '../utils/zaloReport';

interface MachineQrModalProps {
  machine: MachineProject | null;
  onClose: () => void;
}

export function MachineQrModal({ machine, onClose }: MachineQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const qrUrl = useMemo(
    () => (machine ? buildMachineQrUrl(machine.id) : ''),
    [machine]
  );

  const lineLabel = useMemo(
    () => (machine ? extractMachineLineLabel(machine) : ''),
    [machine]
  );

  useEffect(() => {
    if (!machine || !qrUrl) {
      setQrDataUrl('');
      setQrError(null);
      return;
    }

    let cancelled = false;
    setQrError(null);

    QRCode.toDataURL(qrUrl, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setQrDataUrl(dataUrl);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQrError(
            err instanceof Error ? err.message : 'Không thể khởi tạo mã QR.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [machine, qrUrl]);

  useEffect(() => {
    if (!machine) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [machine, onClose]);

  if (!machine) return null;

  const handlePrintLabel = () => {
    const cleanup = () => {
      document.body.classList.remove('printing-qr-label');
      window.removeEventListener('afterprint', cleanup);
    };
    document.body.classList.add('printing-qr-label');
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 60);
  };

  const handleDownloadPng = async () => {
    if (!qrDataUrl || isDownloading) return;
    setIsDownloading(true);
    try {
      const labelPng = await renderIndustrialQrLabelPngDataUrl(
        machine,
        qrDataUrl,
        lineLabel
      );
      const safeCode = (machine.code || machine.id)
        .replace(/[^A-Za-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '');
      const a = document.createElement('a');
      a.href = labelPng;
      a.download = `Tem_QR_${safeCode || 'AUTO1'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setQrError(
        err instanceof Error
          ? err.message
          : 'Không thể xuất ảnh tem QR (.png).'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleCopyLink = async () => {
    if (!qrUrl) return;
    const ok = await copyTextToClipboard(qrUrl);
    if (ok) {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="machine-qr-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="machine-qr-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Tem QR Thiết bị
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                In dán cánh tủ điện để tra cứu nhanh ngoài xưởng
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tem QR thiết bị"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-slate-50 space-y-4">
          {/* Industrial Cabinet QR Label Card (Print Target) */}
          <div
            id="machine-qr-print-sheet"
            data-testid="machine-qr-label-card"
            className="mx-auto w-full max-w-[330px] bg-white border-2 border-slate-900 rounded-2xl overflow-hidden shadow-md"
          >
            {/* Dark Industrial Band */}
            <div className="bg-slate-900 text-white px-4 py-3 text-center">
              <div className="text-sm font-extrabold tracking-[0.14em] uppercase">
                AUTO 1 · MANAGEMENT
              </div>
              <div className="text-[10px] font-semibold tracking-wider text-blue-300 mt-0.5 uppercase">
                TEM QUẢN LÝ THIẾT BỊ · TỰ ĐỘNG HOÁ
              </div>
            </div>
            <div className="h-1.5 bg-[#2563EB]" />

            {/* QR Area */}
            <div className="p-5 flex flex-col items-center text-center space-y-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR máy ${machine.name}`}
                    className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                  />
                ) : qrError ? (
                  <div className="w-48 h-48 flex items-center justify-center text-xs text-red-700 px-3">
                    {qrError}
                  </div>
                ) : (
                  <div className="w-48 h-48 flex items-center justify-center text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin" />
                  </div>
                )}
              </div>

              {/* Machine Code / Line Badge */}
              <div className="w-full px-3 py-1.5 bg-blue-50 border border-blue-200 rounded-lg">
                <div className="text-xs font-mono font-bold text-blue-800 tracking-wide truncate">
                  {lineLabel}
                </div>
              </div>

              {/* Machine Name */}
              <div className="w-full">
                <div className="text-sm font-extrabold text-slate-900 leading-snug break-words">
                  {machine.name}
                </div>
              </div>

              <div className="w-full pt-2 border-t border-slate-200 text-[10px] font-medium text-slate-500 leading-tight">
                Quét mã QR bằng điện thoại để Báo sự cố · Tra cứu BOM · Cập nhật tiến độ
              </div>
            </div>
          </div>

          {/* Direct URL Preview & Copy */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-600">
              Đường dẫn mở nhanh trực tiếp máy này:
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={qrUrl}
                aria-label="URL mã QR thiết bị"
                className="flex-1 min-w-0 h-8 px-2.5 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
              />
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="h-8 px-2.5 inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span className="text-emerald-700">Đã copy</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handlePrintLabel}
            disabled={!qrDataUrl}
            className="flex-1 min-w-[130px] h-10 inline-flex items-center justify-center gap-2 px-4 text-xs sm:text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-4 h-4 text-slate-700" aria-hidden="true" />
            <span>In tem QR</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            disabled={!qrDataUrl || isDownloading}
            className="flex-1 min-w-[155px] h-10 inline-flex items-center justify-center gap-2 px-4 text-xs sm:text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
          >
            {isDownloading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Tải ảnh QR (.png)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
