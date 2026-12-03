/**
 * Tiện ích nén ảnh phía client (Client-side Compression) và xử lý file đính kèm.
 * Quy chuẩn:
 * - Ảnh: Tối đa 1600px (giữ nguyên tỷ lệ), nén xuống khoảng 200KB - 350KB (chất lượng 0.75 - 0.8)
 * - File khác (.dwg, .pdf, .xlsx...): Giữ nguyên file gốc, giới hạn tối đa 25MB
 */

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // 25 MB
export const TARGET_MAX_IMAGE_DIMENSION = 1600; // 1600px
export const TARGET_MIN_IMAGE_BYTES = 180 * 1024; // ~180 KB
export const TARGET_MAX_IMAGE_BYTES = 360 * 1024; // ~360 KB

export interface CompressionResult {
  file: File;
  blob: Blob;
  base64: string; // Clean base64 string without data: URL prefix
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  mimeType: string;
  isCompressed: boolean;
}

export function isImageFile(
  fileOrName: File | string,
  mimeType?: string
): boolean {
  const name = typeof fileOrName === 'string' ? fileOrName : fileOrName.name;
  const mime = typeof fileOrName === 'string' ? mimeType : fileOrName.type;
  if (mime && mime.startsWith('image/')) {
    return true;
  }
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'svg'].includes(ext);
}

export function isCadFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['dwg', 'dxf', 'step', 'stp', 'iges', 'igs', 'sldprt', 'sldasm'].includes(ext);
}

export function isPdfFile(name: string, mime?: string): boolean {
  if (mime === 'application/pdf') return true;
  return name.toLowerCase().endsWith('.pdf');
}

export function isExcelFile(name: string, mime?: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['xlsx', 'xls', 'csv'].includes(ext);
}

export function isWordFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['docx', 'doc'].includes(ext);
}

export function isArchiveFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext);
}

/**
 * Nén ảnh trên trình duyệt bằng Canvas API
 */
export async function compressImageFile(
  file: File,
  options?: {
    maxDimension?: number;
    initialQuality?: number;
  }
): Promise<CompressionResult> {
  const maxDim = options?.maxDimension || TARGET_MAX_IMAGE_DIMENSION;
  const initialQuality = options?.initialQuality || 0.78;

  // Nếu môi trường không hỗ trợ Image / Canvas (ví dụ test unit node), chuyển đổi đơn giản
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    const rawBase64 = await fileToBase64(file);
    return {
      file,
      blob: file,
      base64: rawBase64,
      originalSize: file.size,
      compressedSize: file.size,
      width: 0,
      height: 0,
      mimeType: file.type || 'image/jpeg',
      isCompressed: false,
    };
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = async () => {
      URL.revokeObjectURL(objectUrl);
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        // Tính tỷ lệ co giãn giữ nguyên aspect ratio
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Không thể khởi tạo Canvas 2D context để nén ảnh.');
        }

        // Vẽ nền trắng để phòng trường hợp PNG trong suốt chuyển sang JPEG không bị đen nền
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // Nén lần 1 với chất lượng tiêu chuẩn
        let quality = initialQuality;
        let blob = await canvasToBlob(canvas, 'image/jpeg', quality);

        // Nếu dung lượng vẫn > 360KB và chất lượng còn cao, nén tiếp lần 2
        if (blob.size > TARGET_MAX_IMAGE_BYTES && quality > 0.65) {
          quality = 0.68;
          blob = await canvasToBlob(canvas, 'image/jpeg', quality);
        }

        const base64 = await blobToBase64(blob);
        const newFileName = file.name.replace(/\.[^/.]+$/, '') + '.jpg';
        const compressedFile = new File([blob], newFileName, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        });

        resolve({
          file: compressedFile,
          blob,
          base64,
          originalSize: file.size,
          compressedSize: blob.size,
          width,
          height,
          mimeType: 'image/jpeg',
          isCompressed: blob.size < file.size || width !== (img.naturalWidth || img.width),
        });
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Không thể đọc định dạng hình ảnh "${file.name}".`));
    };

    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas export sang Blob thất bại.'));
      },
      mimeType,
      quality
    );
  });
}

/**
 * Đọc File hoặc Blob thành chuỗi Base64 sạch (không kèm tiền tố data:...)
 */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const parts = reader.result.split(',');
        resolve(parts.length > 1 ? parts[1] : reader.result);
      } else {
        reject(new Error('FileReader không trả về chuỗi.'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Lỗi đọc file.'));
    reader.readAsDataURL(blob);
  });
}

export function fileToBase64(file: File): Promise<string> {
  return blobToBase64(file);
}
