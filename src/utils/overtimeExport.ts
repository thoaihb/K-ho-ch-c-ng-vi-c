import { toCanvas } from 'html-to-image';
import html2canvas from 'html2canvas';

/**
 * Render an HTMLElement to a high-DPI HTMLCanvasElement.
 * Uses html-to-image first (supports Tailwind v4 oklch colors natively via SVG foreignObject),
 * with html2canvas fallback if foreignObject rendering fails.
 */
export async function renderOvertimeElementToCanvas(
  element: HTMLElement
): Promise<HTMLCanvasElement> {
  try {
    const canvas = await toCanvas(element, {
      backgroundColor: '#ffffff',
      pixelRatio: Math.min(2, window.devicePixelRatio || 1.5),
      skipFonts: true,
      fontEmbedCSS: '',
      cacheBust: true,
    });
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      return canvas;
    }
  } catch (err) {
    console.warn('html-to-image toCanvas fallback to html2canvas:', err);
  }

  return await html2canvas(element, {
    backgroundColor: '#ffffff',
    scale: Math.min(2, window.devicePixelRatio || 1.5),
    useCORS: true,
    logging: false,
  });
}

export async function copyElementImageToClipboardOrDownload(
  element: HTMLElement,
  filename: string
): Promise<'copied' | 'downloaded'> {
  const canvas = await renderOvertimeElementToCanvas(element);
  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) {
    throw new Error('Không thể tạo ảnh PNG từ bảng báo cáo.');
  }

  if (typeof ClipboardItem !== 'undefined' && navigator?.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ]);
      return 'copied';
    } catch {
      // Clipboard blocked in iframe or insecure context
    }
  }

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return 'downloaded';
}
