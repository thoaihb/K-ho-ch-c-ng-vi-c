/**
 * Dịch vụ kết nối Google Drive thông qua Google Apps Script Webhook.
 * Đảm bảo:
 * 1. Nén ảnh client-side (<=1600px, 200KB-350KB) trước khi gửi.
 * 2. Lưu trữ file trực tiếp vào thư mục DU_AN_TU_DONG_HOA_FILES trên Google Drive.
 * 3. Tuyệt đối KHÔNG lưu Base64 nặng vào Supabase hoặc LocalStorage (chỉ lưu metadata + URL).
 */

import { AttachmentItem } from '../types/workplan';
import {
  compressImageFile,
  fileToBase64,
  isImageFile,
  MAX_DOCUMENT_BYTES,
} from '../utils/imageCompressor';
import { getTodayIsoDate } from '../utils/workplan';

export const GOOGLE_DRIVE_WEBHOOK_STORAGE_KEY =
  'automation_team_google_drive_webhook_url_v1';
export const DEFAULT_DRIVE_FOLDER_NAME = 'DU_AN_TU_DONG_HOA_FILES';

export function getGoogleDriveWebhookUrl(): string {
  if (typeof window === 'undefined') return '';
  const stored = window.localStorage.getItem(GOOGLE_DRIVE_WEBHOOK_STORAGE_KEY);
  if (stored && stored.trim()) return stored.trim();

  const envUrl = (import.meta as unknown as { env?: Record<string, string> })
    ?.env?.VITE_GOOGLE_DRIVE_WEBHOOK_URL;
  if (envUrl && envUrl.trim()) return envUrl.trim();

  return '';
}

export function setGoogleDriveWebhookUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = url.trim();
  if (trimmed) {
    window.localStorage.setItem(GOOGLE_DRIVE_WEBHOOK_STORAGE_KEY, trimmed);
  } else {
    window.localStorage.removeItem(GOOGLE_DRIVE_WEBHOOK_STORAGE_KEY);
  }
}

/**
 * Trích xuất File ID từ bất kỳ đường link Google Drive nào
 */
export function extractGoogleDriveFileId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  // https://drive.google.com/file/d/{id}/view
  const match1 = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (match1) return match1[1];

  // https://drive.google.com/open?id={id} hoặc uc?id={id} hoặc thumbnail?id={id}
  const match2 = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (match2) return match2[1];

  // https://lh3.googleusercontent.com/d/{id}
  const match3 = trimmed.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  if (match3) return match3[1];

  return null;
}

/**
 * Lấy link xem trực tiếp hình ảnh (cho <img> hoặc Lightbox) từ file Google Drive công khai
 */
export function getGoogleDriveDirectImageUrl(
  fileIdOrUrl: string,
  size = 'w1600'
): string {
  if (!fileIdOrUrl) return '';
  const fileId = extractGoogleDriveFileId(fileIdOrUrl) || fileIdOrUrl;
  if (/^[a-zA-Z0-9_-]{20,}$/.test(fileId)) {
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=${size}`;
  }
  return fileIdOrUrl;
}

/**
 * Lấy link tải xuống trực tiếp từ Google Drive
 */
export function getGoogleDriveDownloadUrl(fileIdOrUrl: string): string {
  if (!fileIdOrUrl) return '';
  const fileId = extractGoogleDriveFileId(fileIdOrUrl) || fileIdOrUrl;
  if (/^[a-zA-Z0-9_-]{20,}$/.test(fileId)) {
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }
  return fileIdOrUrl;
}

export interface GoogleDriveWebhookUploadResponse {
  success: boolean;
  fileId?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  viewUrl?: string;
  downloadUrl?: string;
  directImageUrl?: string;
  folderName?: string;
  error?: string;
}

/**
 * Kiểm tra kết nối tới Google Apps Script Webhook
 */
export async function testGoogleDriveWebhook(
  targetUrl?: string
): Promise<{ success: boolean; message: string }> {
  const url = (targetUrl || getGoogleDriveWebhookUrl()).trim();
  if (!url) {
    return {
      success: false,
      message: 'Chưa nhập Webhook URL của Google Apps Script.',
    };
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      body: JSON.stringify({ action: 'ping' }),
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
    });

    if (!res.ok) {
      return {
        success: false,
        message: `HTTP ${res.status}: ${res.statusText}`,
      };
    }

    const data = (await res.json()) as GoogleDriveWebhookUploadResponse;
    if (data.success) {
      return {
        success: true,
        message:
          data.error ||
          'Kết nối Google Apps Script thành công! Thư mục Google Drive đã sẵn sàng nhận file.',
      };
    }
    return {
      success: false,
      message: data.error || 'Google Apps Script trả về lỗi không xác định.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      message: `Không thể kết nối đến Webhook: ${msg}. Hãy kiểm tra xem Script đã được cấp quyền "Anyone" (Bất kỳ ai) chưa.`,
    };
  }
}

/**
 * Nén và tải file lên Google Drive qua Google Apps Script Webhook
 */
export async function uploadFileToGoogleDriveWebhook(
  file: File,
  options?: {
    folderName?: string;
    subFolder?: string;
    onProgress?: (status: string) => void;
  }
): Promise<AttachmentItem> {
  const webhookUrl = getGoogleDriveWebhookUrl();
  if (!webhookUrl) {
    throw new Error(
      'Chưa cấu hình GOOGLE_DRIVE_WEBHOOK_URL. Vui lòng mở "Cài đặt Google Drive Webhook" để thiết lập đường link kết nối.'
    );
  }

  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error(
      `File "${file.name}" dung lượng (${(file.size / 1024 / 1024).toFixed(
        1
      )}MB) vượt quá giới hạn tối đa 25MB.`
    );
  }

  let base64Payload = '';
  let finalFileName = file.name;
  let finalMimeType = file.type || 'application/octet-stream';
  let compressedSize = file.size;
  const originalSize = file.size;

  if (isImageFile(file)) {
    options?.onProgress?.('Đang nén ảnh (tối đa 1600px, 200KB-350KB)...');
    try {
      const comp = await compressImageFile(file);
      base64Payload = comp.base64;
      finalFileName = comp.file.name;
      finalMimeType = comp.mimeType;
      compressedSize = comp.compressedSize;
    } catch {
      // Fallback nén thất bại thì gửi nguyên bản
      base64Payload = await fileToBase64(file);
    }
  } else {
    options?.onProgress?.('Đang chuẩn bị file tài liệu...');
    base64Payload = await fileToBase64(file);
  }

  options?.onProgress?.('Đang tải lên Google Drive qua Webhook...');

  const requestBody = {
    action: 'upload',
    fileName: finalFileName,
    mimeType: finalMimeType,
    base64: base64Payload,
    folderName: options?.folderName || DEFAULT_DRIVE_FOLDER_NAME,
    subFolder: options?.subFolder || '',
  };

  const response = await fetch(webhookUrl, {
    method: 'POST',
    body: JSON.stringify(requestBody),
    headers: {
      'Content-Type': 'text/plain;charset=utf-8', // Tránh CORS preflight OPTIONS trên Apps Script
    },
  });

  if (!response.ok) {
    throw new Error(
      `Lỗi kết nối Webhook (${response.status}): ${response.statusText}`
    );
  }

  const result = (await response.json()) as GoogleDriveWebhookUploadResponse;
  if (!result.success) {
    throw new Error(
      result.error || 'Google Apps Script không thể lưu file vào Google Drive.'
    );
  }

  const fileId = result.fileId || '';
  const viewUrl =
    result.viewUrl ||
    (fileId ? `https://drive.google.com/file/d/${fileId}/view` : '');
  const downloadUrl =
    result.downloadUrl ||
    (fileId
      ? `https://drive.google.com/uc?export=download&id=${fileId}`
      : viewUrl);

  const finalSizeBytes = result.fileSize || compressedSize;

  options?.onProgress?.('Đã lưu thành công lên Google Drive!');

  return {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: result.fileName || finalFileName,
    size: finalSizeBytes,
    mimeType: result.mimeType || finalMimeType,
    externalUrl: viewUrl,
    viewUrl,
    downloadUrl,
    driveFileId: fileId,
    addedAt: getTodayIsoDate(),
    originalSize,
    compressedSize: finalSizeBytes,
    // TUYỆT ĐỐI dataUrl: undefined (không lưu Base64 vào Database)
  };
}

/**
 * Toàn bộ mã nguồn Google Apps Script hoàn chỉnh (Code.gs)
 * Người dùng chỉ cần sao chép dán vào script.google.com và triển khai.
 */
export const GOOGLE_APPS_SCRIPT_TEMPLATE = `/**
 * ============================================================================
 * GOOGLE APPS SCRIPT WEBHOOK - HỆ THỐNG QUẢN LÝ DỰ ÁN TỰ ĐỘNG HOÁ
 * Chức năng: Tiếp nhận file từ Web App, nén và lưu trữ vào Google Drive,
 * cấp quyền xem công khai (Anyone with link - Viewer) và trả về URL tải/xem.
 * ============================================================================
 */

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonResponse({
        success: false,
        error: "Không nhận được dữ liệu (Empty payload)"
      });
    }

    var data = JSON.parse(e.postData.contents);

    // 1. Kiểm tra kết nối (Ping / Test)
    if (data.action === "ping") {
      return createJsonResponse({
        success: true,
        message: "Kết nối Google Apps Script thành công! Thư mục Drive đã sẵn sàng.",
        timestamp: new Date().toISOString()
      });
    }

    var fileName = data.fileName || ("file_" + new Date().getTime());
    var mimeType = data.mimeType || "application/octet-stream";
    var base64Data = data.base64;
    var targetFolderName = data.folderName || "DU_AN_TU_DONG_HOA_FILES";
    var subFolderName = data.subFolder || "";

    if (!base64Data) {
      return createJsonResponse({
        success: false,
        error: "Dữ liệu file Base64 bị trống."
      });
    }

    // 2. Tìm hoặc tạo thư mục gốc "DU_AN_TU_DONG_HOA_FILES"
    var targetFolder = getOrCreateFolder(targetFolderName);

    // 3. Tạo thư mục con nếu có (theo Dự án / Máy hoặc Năm-Tháng)
    if (subFolderName && subFolderName.trim() !== "") {
      targetFolder = getOrCreateSubFolder(targetFolder, subFolderName.trim());
    }

    // 4. Giải mã Base64 và tạo file trên Google Drive
    var decodedBytes = Utilities.base64Decode(base64Data);
    var blob = Utilities.newBlob(decodedBytes, mimeType, fileName);
    var file = targetFolder.createFile(blob);

    // 5. Cấp quyền: Bất kỳ ai có đường link đều có thể xem (Anyone with link - Viewer)
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (sharingError) {
      Logger.log("Sharing error: " + sharingError);
    }

    var fileId = file.getId();
    var fileSize = file.getSize();
    var viewUrl = file.getUrl();
    var downloadUrl = "https://drive.google.com/uc?export=download&id=" + fileId;
    var directImageUrl = "https://lh3.googleusercontent.com/d/" + fileId;

    return createJsonResponse({
      success: true,
      fileId: fileId,
      fileName: fileName,
      fileSize: fileSize,
      mimeType: mimeType,
      viewUrl: viewUrl,
      downloadUrl: downloadUrl,
      directImageUrl: directImageUrl,
      folderName: targetFolder.getName()
    });

  } catch (error) {
    return createJsonResponse({
      success: false,
      error: error.toString()
    });
  }
}

function doGet(e) {
  return createJsonResponse({
    success: true,
    message: "Google Apps Script Webhook cho Dự án TỰ ĐỘNG HOÁ đang hoạt động bình thường.",
    usage: "Gửi yêu cầu HTTP POST để tải file lên Google Drive."
  });
}

function getOrCreateFolder(folderName) {
  var folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(folderName);
}

function getOrCreateSubFolder(parentFolder, subFolderName) {
  var folders = parentFolder.getFoldersByName(subFolderName);
  if (folders.hasNext()) {
    return folders.next();
  }
  return parentFolder.createFolder(subFolderName);
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
