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
  blob: Blob;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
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

export const CAMERA_COMPRESS_THRESHOLD_BYTES = 2 * 1024 * 1024; // 2MB
export const CAMERA_MAX_WIDTH = 1920;
export const CAMERA_JPEG_QUALITY = 0.85;

export function shouldCompressCameraImage(fileSizeBytes: number): boolean {
  return fileSizeBytes > CAMERA_COMPRESS_THRESHOLD_BYTES;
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
    forceJpeg?: boolean;
  }
): Promise<CompressedImageResult> {
  const maxWidth = options?.maxWidth ?? 1600;
  const maxHeight = options?.maxHeight ?? 1600;
  const quality = options?.quality ?? 0.82;
  const forceJpeg = Boolean(options?.forceJpeg);

  if (
    typeof document === 'undefined' ||
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif'
  ) {
    const base64 = await readBlobAsBase64(file);
    return {
      blob: file,
      base64,
      mimeType: file.type || 'image/png',
      width: 0,
      height: 0,
      originalSize: file.size,
      compressedSize: file.size,
    };
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const { width, height } = computeResizedDimensions(
          img.width,
          img.height,
          maxWidth,
          maxHeight
        );

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const base64 = await readBlobAsBase64(file);
          resolve({
            blob: file,
            base64,
            mimeType: file.type || 'image/jpeg',
            width: img.width,
            height: img.height,
            originalSize: file.size,
            compressedSize: file.size,
          });
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        const outputMime = forceJpeg
          ? 'image/jpeg'
          : file.type === 'image/png' && file.size < 350 * 1024
          ? 'image/png'
          : 'image/jpeg';

        canvas.toBlob(
          async (blob) => {
            if (!blob) {
              const base64 = await readBlobAsBase64(file);
              resolve({
                blob: file,
                base64,
                mimeType: file.type || 'image/jpeg',
                width,
                height,
                originalSize: file.size,
                compressedSize: file.size,
              });
              return;
            }

            const chosenBlob = blob.size <= file.size ? blob : file;
            const base64 = await readBlobAsBase64(chosenBlob);
            resolve({
              blob: chosenBlob,
              base64,
              mimeType: chosenBlob.type || outputMime,
              width,
              height,
              originalSize: file.size,
              compressedSize: chosenBlob.size,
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
          blob: file,
          base64,
          mimeType: file.type || 'application/octet-stream',
          width: 0,
          height: 0,
          originalSize: file.size,
          compressedSize: file.size,
        });
      } catch (err) {
        reject(err);
      }
    };
    img.src = objectUrl;
  });
}
