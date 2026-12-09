const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.bmp',
  '.svg',
  '.heic',
]);

const COMPRESSIBLE_IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

const COMPRESSIBLE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const CAD_EXTENSIONS = new Set([
  '.dwg',
  '.dxf',
  '.step',
  '.stp',
  '.iges',
  '.igs',
  '.stl',
  '.sldprt',
  '.sldasm',
  '.slddrw',
]);

const PDF_EXTENSIONS = new Set(['.pdf']);

const EXCEL_EXTENSIONS = new Set(['.xls', '.xlsx', '.xlsm', '.csv']);

const WORD_EXTENSIONS = new Set(['.doc', '.docx', '.rtf']);

const ARCHIVE_EXTENSIONS = new Set(['.zip', '.rar', '.7z', '.tar', '.gz']);

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

export const IMAGE_OPTIMIZE_THRESHOLD_BYTES = 500 * 1024; // 500KB
export const IMAGE_OPTIMIZE_MAX_WIDTH = 1600; // 1600px
export const IMAGE_OPTIMIZE_JPEG_QUALITY = 0.8;
export const IMAGE_OPTIMIZE_PROGRESS_TEXT =
  'Đang tối ưu & tải ảnh lên Drive...';

export function isArchiveFile(name: string): boolean {
  return ARCHIVE_EXTENSIONS.has(getFileExtension(name));
}

function getFileExtension(name: string): string {
  const clean = name.split('?')[0].split('#')[0].trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot) : '';
}

export function isImageFile(name: string, mimeType?: string): boolean {
  if (mimeType && mimeType.toLowerCase().startsWith('image/')) {
    return true;
  }
  return IMAGE_EXTENSIONS.has(getFileExtension(name));
}

export function isCompressibleImageFile(
  name: string,
  mimeType?: string
): boolean {
  const normalizedMime = (mimeType || '').trim().toLowerCase();
  if (normalizedMime) {
    return COMPRESSIBLE_IMAGE_MIMES.has(normalizedMime);
  }
  return COMPRESSIBLE_IMAGE_EXTENSIONS.has(getFileExtension(name));
}

export function shouldOptimizeImage(params: {
  sizeBytes: number;
  width: number;
  mimeType?: string;
  fileName?: string;
  sizeThresholdBytes?: number;
  maxWidth?: number;
  forceJpeg?: boolean;
}): boolean {
  const {
    sizeBytes,
    width,
    mimeType,
    fileName = '',
    sizeThresholdBytes = IMAGE_OPTIMIZE_THRESHOLD_BYTES,
    maxWidth = IMAGE_OPTIMIZE_MAX_WIDTH,
    forceJpeg = false,
  } = params;

  if (!isCompressibleImageFile(fileName, mimeType)) {
    return false;
  }
  if (forceJpeg) return true;
  return sizeBytes > sizeThresholdBytes || width > maxWidth;
}

export function buildOptimizedJpegFileName(originalName: string): string {
  const trimmed = originalName.trim() || `image-${Date.now()}`;
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0) {
    return `${trimmed}.jpg`;
  }
  const base = trimmed.slice(0, dotIdx);
  return `${base}.jpg`;
}

export function isCadFile(name: string): boolean {
  return CAD_EXTENSIONS.has(getFileExtension(name));
}

export function isPdfFile(name: string, mimeType?: string): boolean {
  if (mimeType && mimeType.toLowerCase() === 'application/pdf') {
    return true;
  }
  return PDF_EXTENSIONS.has(getFileExtension(name));
}

export function isExcelFile(name: string, mimeType?: string): boolean {
  if (
    mimeType &&
    (mimeType.includes('spreadsheet') ||
      mimeType.includes('excel') ||
      mimeType === 'text/csv')
  ) {
    return true;
  }
  return EXCEL_EXTENSIONS.has(getFileExtension(name));
}

export function isWordFile(name: string, mimeType?: string): boolean {
  if (
    mimeType &&
    (mimeType.includes('wordprocessingml') || mimeType === 'application/msword')
  ) {
    return true;
  }
  return WORD_EXTENSIONS.has(getFileExtension(name));
}

export interface CompressedImageResult {
  file: File;
  fileName: string;
  blob: Blob;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
  wasOptimized: boolean;
}

function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () =>
      reject(new Error('Không thể đọc dữ liệu file để tải lên.'));
    reader.readAsDataURL(blob);
  });
}

export async function fileToBase64(file: Blob): Promise<string> {
  return readBlobAsBase64(file);
}

export const CAMERA_COMPRESS_THRESHOLD_BYTES = IMAGE_OPTIMIZE_THRESHOLD_BYTES;
export const CAMERA_MAX_WIDTH = IMAGE_OPTIMIZE_MAX_WIDTH;
export const CAMERA_JPEG_QUALITY = IMAGE_OPTIMIZE_JPEG_QUALITY;

export function shouldCompressCameraImage(fileSizeBytes: number): boolean {
  return fileSizeBytes > CAMERA_COMPRESS_THRESHOLD_BYTES;
}

export function computeWidthScaledDimensions(
  width: number,
  height: number,
  maxWidth: number
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  if (width <= maxWidth) {
    return { width, height };
  }
  const ratio = maxWidth / width;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export function computeResizedDimensions(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  if (width <= maxWidth && height <= maxHeight) {
    return { width, height };
  }
  const ratio = Math.min(maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export async function compressImageFile(
  file: File,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    quality?: number;
    sizeThresholdBytes?: number;
    forceJpeg?: boolean;
  }
): Promise<CompressedImageResult> {
  const maxWidth = options?.maxWidth ?? IMAGE_OPTIMIZE_MAX_WIDTH;
  const maxHeight = options?.maxHeight;
  const quality = options?.quality ?? IMAGE_OPTIMIZE_JPEG_QUALITY;
  const sizeThresholdBytes =
    options?.sizeThresholdBytes ?? IMAGE_OPTIMIZE_THRESHOLD_BYTES;
  const forceJpeg = Boolean(options?.forceJpeg);

  if (
    typeof document === 'undefined' ||
    !isCompressibleImageFile(file.name, file.type)
  ) {
    const base64 = await readBlobAsBase64(file);
    return {
      file,
      fileName: file.name,
      blob: file,
      base64,
      mimeType: file.type || 'image/png',
      width: 0,
      height: 0,
      originalSize: file.size,
      compressedSize: file.size,
      wasOptimized: false,
    };
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const needsOptimize = shouldOptimizeImage({
          sizeBytes: file.size,
          width: img.width,
          mimeType: file.type,
          fileName: file.name,
          sizeThresholdBytes,
          maxWidth,
          forceJpeg,
        });

        if (!needsOptimize) {
          const base64 = await readBlobAsBase64(file);
          resolve({
            file,
            fileName: file.name,
            blob: file,
            base64,
            mimeType: file.type || 'image/jpeg',
            width: img.width,
            height: img.height,
            originalSize: file.size,
            compressedSize: file.size,
            wasOptimized: false,
          });
          return;
        }

        const { width, height } =
          typeof maxHeight === 'number' && maxHeight > 0
            ? computeResizedDimensions(img.width, img.height, maxWidth, maxHeight)
            : computeWidthScaledDimensions(img.width, img.height, maxWidth);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const base64 = await readBlobAsBase64(file);
          resolve({
            file,
            fileName: file.name,
            blob: file,
            base64,
            mimeType: file.type || 'image/jpeg',
            width: img.width,
            height: img.height,
            originalSize: file.size,
            compressedSize: file.size,
            wasOptimized: false,
          });
          return;
        }

        // Fill white background before drawing so transparent PNG/WebP doesn't turn black in JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const outputMime = 'image/jpeg';

        canvas.toBlob(
          async (blob) => {
            if (!blob) {
              const base64 = await readBlobAsBase64(file);
              resolve({
                file,
                fileName: file.name,
                blob: file,
                base64,
                mimeType: file.type || 'image/jpeg',
                width: img.width,
                height: img.height,
                originalSize: file.size,
                compressedSize: file.size,
                wasOptimized: false,
              });
              return;
            }

            const widthReduced = width < img.width;
            const useOptimized = widthReduced || blob.size < file.size || forceJpeg;

            if (!useOptimized) {
              const base64 = await readBlobAsBase64(file);
              resolve({
                file,
                fileName: file.name,
                blob: file,
                base64,
                mimeType: file.type || 'image/jpeg',
                width: img.width,
                height: img.height,
                originalSize: file.size,
                compressedSize: file.size,
                wasOptimized: false,
              });
              return;
            }

            const nextFileName = buildOptimizedJpegFileName(file.name);
            const optimizedFile = new File([blob], nextFileName, {
              type: outputMime,
            });
            const base64 = await readBlobAsBase64(blob);
            resolve({
              file: optimizedFile,
              fileName: nextFileName,
              blob,
              base64,
              mimeType: outputMime,
              width,
              height,
              originalSize: file.size,
              compressedSize: blob.size,
              wasOptimized: true,
            });
          },
          outputMime,
          quality
        );
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = async () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const base64 = await readBlobAsBase64(file);
        resolve({
          file,
          fileName: file.name,
          blob: file,
          base64,
          mimeType: file.type || 'application/octet-stream',
          width: 0,
          height: 0,
          originalSize: file.size,
          compressedSize: file.size,
          wasOptimized: false,
        });
      } catch (err) {
        reject(err);
      }
    };
    img.src = objectUrl;
  });
}
