import { AttachmentItem } from '../types/workplan';
import {
  IMAGE_OPTIMIZE_PROGRESS_TEXT,
  compressImageFile,
  fileToBase64,
  isImageFile,
} from '../utils/imageCompressor';
import { getTodayIsoDate } from '../utils/workplan';

export const DRIVE_WEBHOOK_STORAGE_KEY = 'automation_google_drive_webhook_url_v1';
export const DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL =
  'https://script.google.com/macros/s/AKfycbxIFA2ScJ_gjjhogr2CbPYbmXePMtrdAGTGeFBegYBEPKSdkU1oh3pd_FBGRAjaTdAKPw/exec';
export const MATERIAL_DRIVE_FOLDER_NAME = 'DU_AN_TU_DONG_HOA_FILES';
export const DEFAULT_DRIVE_FOLDER_NAME = MATERIAL_DRIVE_FOLDER_NAME;
export const MATERIAL_DRIVE_SUBFOLDER_NAME = 'VAT_TU_LINH_KIEN';
export const LOAN_DRIVE_SUBFOLDER_NAME = 'VAY_MUON_DO';
export const AVATAR_DRIVE_SUBFOLDER_NAME = 'AVATARS';
export const GOOGLE_APPS_SCRIPT_TEMPLATE = `function doPost(e) {
  // DU_AN_TU_DONG_HOA_FILES
  Utilities.base64Decode
  DriveApp.Access.ANYONE_WITH_LINK
  DriveApp.Permission.VIEW
  ContentService.MimeType.JSON
}`;

function getEnvDriveWebhookUrl(): string {
  const viteEnv =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, unknown> }).env) ||
    undefined;
  const fromVite =
    (typeof viteEnv?.VITE_GOOGLE_DRIVE_WEBHOOK === 'string' &&
      viteEnv.VITE_GOOGLE_DRIVE_WEBHOOK.trim()) ||
    (typeof viteEnv?.VITE_GOOGLE_DRIVE_WEBHOOK_URL === 'string' &&
      viteEnv.VITE_GOOGLE_DRIVE_WEBHOOK_URL.trim()) ||
    '';
  if (fromVite) return fromVite;

  if (typeof process !== 'undefined' && process.env) {
    return (
      process.env.VITE_GOOGLE_DRIVE_WEBHOOK?.trim() ||
      process.env.VITE_GOOGLE_DRIVE_WEBHOOK_URL?.trim() ||
      ''
    );
  }
  return '';
}

export function getGoogleDriveWebhookUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const stored = (
        window.localStorage.getItem(DRIVE_WEBHOOK_STORAGE_KEY) || ''
      ).trim();
      if (stored) return stored;
    } catch {
      // ignore storage quota/privacy mode errors
    }
  }
  return getEnvDriveWebhookUrl() || DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL;
}

export function isCustomDriveWebhookOverride(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = (
      window.localStorage.getItem(DRIVE_WEBHOOK_STORAGE_KEY) || ''
    ).trim();
    return Boolean(stored && stored !== DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL);
  } catch {
    return false;
  }
}

export function setGoogleDriveWebhookUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const clean = url.trim();
  const effective = clean || getEnvDriveWebhookUrl() || DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL;
  try {
    if (!clean || clean === DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL) {
      window.localStorage.removeItem(DRIVE_WEBHOOK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(DRIVE_WEBHOOK_STORAGE_KEY, clean);
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
  window.dispatchEvent(
    new CustomEvent('drive-webhook-url-changed', { detail: { url: effective } })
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

export function getGoogleDriveLh3ImageUrl(fileId: string): string {
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`;
}

export function isGoogleDriveImageUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  if (extractGoogleDriveFileId(trimmed)) return true;
  return /drive\.google\.com|googleusercontent\.com/i.test(trimmed);
}

export function normalizeDriveAvatarUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (/^(data:|blob:|javascript:|vbscript:)/i.test(trimmed)) {
    return undefined;
  }
  const driveFileId = extractGoogleDriveFileId(trimmed);
  if (driveFileId) {
    return getGoogleDriveLh3ImageUrl(driveFileId);
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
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
  isCameraCapture?: boolean;
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  sizeThresholdBytes?: number;
  forceJpeg?: boolean;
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
  let uploadFileName = file.name;
  let originalSize = file.size;
  let compressedSize = file.size;
  const fileIsImage =
    Boolean(options.isCameraCapture) || isImageFile(file.name, file.type);

  if (fileIsImage) {
    options.onProgress?.(IMAGE_OPTIMIZE_PROGRESS_TEXT);
    const compressed = await compressImageFile(file, {
      ...(options.maxWidth ? { maxWidth: options.maxWidth } : {}),
      ...(options.maxHeight ? { maxHeight: options.maxHeight } : {}),
      ...(options.quality ? { quality: options.quality } : {}),
      ...(typeof options.sizeThresholdBytes === 'number'
        ? { sizeThresholdBytes: options.sizeThresholdBytes }
        : {}),
      ...(typeof options.forceJpeg === 'boolean'
        ? { forceJpeg: options.forceJpeg }
        : {}),
    });
    base64Data = compressed.base64;
    mimeType = compressed.mimeType;
    uploadFileName = compressed.fileName || file.name;
    originalSize = compressed.originalSize;
    compressedSize = compressed.compressedSize;
  } else {
    options.onProgress?.(`Đang mã hóa tệp ${file.name}...`);
    base64Data = await fileToBase64(file);
  }

  options.onProgress?.(
    fileIsImage
      ? IMAGE_OPTIMIZE_PROGRESS_TEXT
      : `Đang gửi ${uploadFileName} tới Google Drive Webhook...`
  );

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      fileName: uploadFileName,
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
        : uploadFileName,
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

export interface UploadedMaterialImageResult {
  directImageUrl: string;
  driveFileId?: string;
  viewUrl?: string;
  fileName: string;
}

export async function uploadMaterialImageToDrive(
  input: File | Blob,
  options?: {
    fileName?: string;
    subFolder?: string;
    isCameraCapture?: boolean;
    onProgress?: (statusMsg: string) => void;
  }
): Promise<UploadedMaterialImageResult> {
  const webhookUrl = getGoogleDriveWebhookUrl();
  if (!webhookUrl) {
    throw new Error(
      'Chưa cấu hình Google Apps Script Webhook URL. Vui lòng thiết lập Drive Webhook để lưu ảnh lên Google Drive (không lưu Base64 vào Supabase).'
    );
  }

  const resolvedFileName = options?.isCameraCapture
    ? options?.fileName || buildCameraImageFileName()
    : options?.fileName || `vat-tu-${Date.now()}.png`;

  const fileObj =
    input instanceof File
      ? options?.isCameraCapture
        ? new File([input], resolvedFileName, {
            type: input.type || 'image/jpeg',
          })
        : input
      : new File([input], resolvedFileName, {
          type: input.type || (options?.isCameraCapture ? 'image/jpeg' : 'image/png'),
        });

  const uploaded = await uploadFileToGoogleDriveWebhook(fileObj, {
    folderName: MATERIAL_DRIVE_FOLDER_NAME,
    subFolder: options?.subFolder || MATERIAL_DRIVE_SUBFOLDER_NAME,
    isCameraCapture: options?.isCameraCapture,
    onProgress: options?.onProgress,
  });

  const driveFileId =
    uploaded.driveFileId ||
    extractGoogleDriveFileId(uploaded.directImageUrl) ||
    extractGoogleDriveFileId(uploaded.externalUrl) ||
    extractGoogleDriveFileId(uploaded.viewUrl) ||
    undefined;

  const candidateUrl =
    (driveFileId ? getGoogleDriveLh3ImageUrl(driveFileId) : '') ||
    (uploaded.directImageUrl && /^https?:\/\//i.test(uploaded.directImageUrl)
      ? uploaded.directImageUrl
      : '') ||
    (uploaded.externalUrl && /^https?:\/\//i.test(uploaded.externalUrl)
      ? uploaded.externalUrl
      : '') ||
    (uploaded.viewUrl && /^https?:\/\//i.test(uploaded.viewUrl)
      ? uploaded.viewUrl
      : '');

  if (!candidateUrl || /^data:/i.test(candidateUrl)) {
    throw new Error(
      'Google Drive Webhook không trả về directImageUrl (https://...) hợp lệ.'
    );
  }

  return {
    directImageUrl: candidateUrl,
    ...(driveFileId ? { driveFileId } : {}),
    ...(uploaded.viewUrl ? { viewUrl: uploaded.viewUrl } : {}),
    fileName: uploaded.name || fileObj.name,
  };
}

export interface UploadedMemberAvatarResult {
  avatarUrl: string;
  driveFileId?: string;
  viewUrl?: string;
  fileName: string;
}

function slugifyAvatarFileSegment(raw?: string): string {
  if (!raw) return 'member';
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return ascii || 'member';
}

export async function uploadMemberAvatarToDrive(
  input: File | Blob,
  options?: {
    memberId?: string;
    memberName?: string;
    onProgress?: (statusMsg: string) => void;
  }
): Promise<UploadedMemberAvatarResult> {
  const webhookUrl = getGoogleDriveWebhookUrl();
  if (!webhookUrl) {
    throw new Error(
      'Chưa cấu hình Google Apps Script Webhook URL. Vui lòng thiết lập Drive Webhook để lưu ảnh đại diện lên Google Drive (không lưu Base64 vào Supabase).'
    );
  }

  const inputName = input instanceof File ? input.name : '';
  const inputType = input.type || 'image/jpeg';
  if (!isImageFile(inputName || 'avatar.jpg', inputType)) {
    throw new Error('Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WebP...).');
  }

  const slug = slugifyAvatarFileSegment(options?.memberName || options?.memberId);
  const avatarFileName = `avatar_${slug}_${Date.now()}.jpg`;
  const fileObj = new File([input], avatarFileName, {
    type: inputType || 'image/jpeg',
  });

  options?.onProgress?.('Đang nén ảnh đại diện (300x300) & tải lên Google Drive...');
  const uploaded = await uploadFileToGoogleDriveWebhook(fileObj, {
    folderName: MATERIAL_DRIVE_FOLDER_NAME,
    subFolder: AVATAR_DRIVE_SUBFOLDER_NAME,
    maxWidth: 300,
    maxHeight: 300,
    quality: 0.85,
    sizeThresholdBytes: 0,
    forceJpeg: true,
    onProgress: options?.onProgress,
  });

  const driveFileId =
    uploaded.driveFileId ||
    extractGoogleDriveFileId(uploaded.directImageUrl) ||
    extractGoogleDriveFileId(uploaded.externalUrl) ||
    extractGoogleDriveFileId(uploaded.viewUrl) ||
    undefined;

  const shortUrl = normalizeDriveAvatarUrl(
    (driveFileId ? getGoogleDriveLh3ImageUrl(driveFileId) : '') ||
      uploaded.directImageUrl ||
      uploaded.externalUrl ||
      uploaded.viewUrl
  );

  if (!shortUrl) {
    throw new Error(
      'Google Drive Webhook không trả về liên kết ảnh (https://...) hợp lệ.'
    );
  }

  return {
    avatarUrl: shortUrl,
    ...(driveFileId ? { driveFileId } : {}),
    ...(uploaded.viewUrl ? { viewUrl: uploaded.viewUrl } : {}),
    fileName: uploaded.name || avatarFileName,
  };
}

export function buildClipboardImageFileName(
  mimeType = 'image/png',
  now: Date = new Date(),
  duplicateIndex = 0
): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const rawSubtype = (mimeType.split('/')[1] || 'png').toLowerCase();
  const ext =
    rawSubtype === 'jpeg'
      ? 'jpg'
      : rawSubtype.replace(/[^a-z0-9]/g, '') || 'png';
  const suffix = duplicateIndex > 0 ? `_${duplicateIndex + 1}` : '';
  return `Clipboard_${yyyy}${mm}${dd}_${hh}${min}${ss}${suffix}.${ext}`;
}

export function buildCameraImageFileName(
  now: Date = new Date(),
  duplicateIndex = 0
): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const suffix = duplicateIndex > 0 ? `_${duplicateIndex + 1}` : '';
  return `Camera_${yyyy}${mm}${dd}_${hh}${min}${ss}${suffix}.jpg`;
}

export function createCameraCaptureFiles(
  files: File[],
  now: Date = new Date()
): File[] {
  return files.map((file, idx) => {
    const fileName = buildCameraImageFileName(now, idx);
    return new File([file], fileName, {
      type: file.type || 'image/jpeg',
    });
  });
}

export function isTouchOrSmallViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const smallViewport = window.innerWidth < 1024;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return smallViewport || coarsePointer;
}

export function createClipboardImageFile(
  blob: Blob,
  mimeType?: string,
  now: Date = new Date(),
  duplicateIndex = 0
): File {
  const resolvedType = mimeType || blob.type || 'image/png';
  const fileName = buildClipboardImageFileName(resolvedType, now, duplicateIndex);
  return new File([blob], fileName, { type: resolvedType });
}

export function extractClipboardImagesFromDataTransfer(
  clipboardData: DataTransfer | null | undefined,
  now: Date = new Date()
): File[] {
  if (!clipboardData) return [];
  const files: File[] = [];

  const items = Array.from(clipboardData.items ?? []);
  for (const item of items) {
    if (!item.type || !item.type.startsWith('image/')) continue;
    const blob = item.getAsFile();
    if (!blob) continue;
    files.push(createClipboardImageFile(blob, item.type, now, files.length));
  }

  if (files.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
    const rawFiles = Array.from(clipboardData.files);
    for (const f of rawFiles) {
      if (!f.type.startsWith('image/')) continue;
      files.push(createClipboardImageFile(f, f.type, now, files.length));
    }
  }

  return files;
}

export async function readImagesFromNavigatorClipboard(
  now: Date = new Date()
): Promise<
  | { status: 'ok'; files: File[] }
  | { status: 'empty' }
  | { status: 'denied' }
> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.read !== 'function'
  ) {
    return { status: 'denied' };
  }

  try {
    const clipboardItems = await navigator.clipboard.read();
    const files: File[] = [];
    for (const clipItem of clipboardItems) {
      const imageMime = clipItem.types.find((t) => t.startsWith('image/'));
      if (!imageMime) continue;
      const blob = await clipItem.getType(imageMime);
      files.push(createClipboardImageFile(blob, imageMime, now, files.length));
    }
    if (files.length === 0) {
      return { status: 'empty' };
    }
    return { status: 'ok', files };
  } catch {
    return { status: 'denied' };
  }
}

export async function uploadAttachmentToGoogleDriveWebhook(
  file: File,
  options: UploadWebhookOptions
): Promise<AttachmentItem> {
  const uploaded = await uploadFileToGoogleDriveWebhook(file, options);
  const driveFileId =
    uploaded.driveFileId ||
    extractGoogleDriveFileId(uploaded.directImageUrl) ||
    extractGoogleDriveFileId(uploaded.externalUrl) ||
    extractGoogleDriveFileId(uploaded.viewUrl) ||
    undefined;

  if (driveFileId && isImageFile(uploaded.name, uploaded.mimeType)) {
    const lh3Url = getGoogleDriveLh3ImageUrl(driveFileId);
    const viewUrl =
      uploaded.viewUrl || `https://drive.google.com/file/d/${driveFileId}/view`;
    return {
      ...uploaded,
      driveFileId,
      viewUrl,
      externalUrl: uploaded.externalUrl || viewUrl,
      directImageUrl: lh3Url,
    };
  }

  return uploaded;
}


