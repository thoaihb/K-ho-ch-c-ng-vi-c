import { AttachmentItem } from '../types/workplan';
import {
  compressImageFile,
  fileToBase64,
  isImageFile,
} from '../utils/imageCompressor';
import { getTodayIsoDate } from '../utils/workplan';

export const DRIVE_WEBHOOK_STORAGE_KEY = 'automation_google_drive_webhook_url_v1';

export function getGoogleDriveWebhookUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(DRIVE_WEBHOOK_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setGoogleDriveWebhookUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const clean = url.trim();
  try {
    if (clean) {
      window.localStorage.setItem(DRIVE_WEBHOOK_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(DRIVE_WEBHOOK_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
  window.dispatchEvent(
    new CustomEvent('drive-webhook-url-changed', { detail: { url: clean } })
  );
}

export function extractGoogleDriveFileId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /\/d\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
    /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/,
  ];

  for (const re of patterns) {
    const match = trimmed.match(re);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function getGoogleDriveDirectImageUrl(fileId: string): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`;
}

export function getGoogleDriveDownloadUrl(fileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
}

export function isDriveAttachment(att: AttachmentItem): boolean {
  if (att.driveFileId && att.driveFileId.trim().length > 0) return true;
  const url = att.externalUrl || att.viewUrl || att.directImageUrl || '';
  return /drive\.google\.com|docs\.google\.com|googleusercontent\.com/i.test(url);
}

export interface UploadWebhookOptions {
  folderName: string;
  subFolder?: string;
  onProgress?: (statusMsg: string) => void;
}

export async function uploadFileToGoogleDriveWebhook(
  file: File,
  options: UploadWebhookOptions
): Promise<AttachmentItem> {
  const webhookUrl = getGoogleDriveWebhookUrl();
  if (!webhookUrl) {
    throw new Error('Chưa cấu hình Google Drive Webhook URL.');
  }

  let base64Data = '';
  let mimeType = file.type || 'application/octet-stream';
  let originalSize = file.size;
  let compressedSize = file.size;

  if (isImageFile(file.name, file.type)) {
    options.onProgress?.(`Đang nén ảnh ${file.name} trước khi tải lên...`);
    const compressed = await compressImageFile(file);
    base64Data = compressed.base64;
    mimeType = compressed.mimeType;
    originalSize = compressed.originalSize;
    compressedSize = compressed.compressedSize;
  } else {
    options.onProgress?.(`Đang mã hóa tệp ${file.name}...`);
    base64Data = await fileToBase64(file);
  }

  options.onProgress?.(`Đang gửi ${file.name} tới Google Drive Webhook...`);

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      fileName: file.name,
      mimeType,
      folderName: options.folderName,
      subFolder: options.subFolder || '',
      data: base64Data,
      base64: base64Data,
    }),
  });

  if (!response.ok) {
    throw new Error(
      `Webhook trả về lỗi HTTP ${response.status} ${response.statusText}`
    );
  }

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(
      'Phản hồi từ Apps Script Webhook không đúng định dạng JSON.'
    );
  }

  if (parsed.ok === false || parsed.error) {
    throw new Error(
      String(parsed.error || parsed.message || 'Tải file lên Drive thất bại.')
    );
  }

  const rawViewUrl =
    typeof parsed.viewUrl === 'string'
      ? parsed.viewUrl
      : typeof parsed.url === 'string'
      ? parsed.url
      : typeof parsed.webViewLink === 'string'
      ? parsed.webViewLink
      : '';

  const driveFileId =
    (typeof parsed.fileId === 'string' && parsed.fileId) ||
    (typeof parsed.id === 'string' && parsed.id) ||
    extractGoogleDriveFileId(rawViewUrl) ||
    undefined;

  const viewUrl =
    rawViewUrl ||
    (driveFileId
      ? `https://drive.google.com/file/d/${driveFileId}/view`
      : undefined);

  const downloadUrl =
    (typeof parsed.downloadUrl === 'string' && parsed.downloadUrl) ||
    (driveFileId ? getGoogleDriveDownloadUrl(driveFileId) : viewUrl);

  const directImageUrl =
    (typeof parsed.directImageUrl === 'string' && parsed.directImageUrl) ||
    (driveFileId ? getGoogleDriveDirectImageUrl(driveFileId) : undefined);

  return {
    id: `drv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name:
      typeof parsed.fileName === 'string' && parsed.fileName
        ? parsed.fileName
        : file.name,
    size: compressedSize,
    originalSize,
    compressedSize,
    mimeType,
    externalUrl: viewUrl,
    viewUrl,
    downloadUrl,
    ...(directImageUrl ? { directImageUrl } : {}),
    ...(driveFileId ? { driveFileId } : {}),
    addedAt: getTodayIsoDate(),
  };
}
