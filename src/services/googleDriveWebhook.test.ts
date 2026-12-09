import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveDownloadUrl,
  getGoogleDriveLh3ImageUrl,
  buildClipboardImageFileName,
  buildCameraImageFileName,
  createClipboardImageFile,
  createCameraCaptureFiles,
  GOOGLE_APPS_SCRIPT_TEMPLATE,
  DEFAULT_DRIVE_FOLDER_NAME,
} from './googleDriveWebhook';
import {
  CAMERA_COMPRESS_THRESHOLD_BYTES,
  CAMERA_JPEG_QUALITY,
  CAMERA_MAX_WIDTH,
  computeResizedDimensions,
  isImageFile,
  isCadFile,
  isPdfFile,
  isExcelFile,
  isWordFile,
  isArchiveFile,
  MAX_DOCUMENT_BYTES,
  shouldCompressCameraImage,
} from '../utils/imageCompressor';

test('extractGoogleDriveFileId extracts file ID from multiple Google Drive URL formats', () => {
  const fileId = '1A2b3C-4D5e6F_7G8h9I0J1K2L3M4N5O';

  // Standard /file/d/{id}/view
  assert.equal(
    extractGoogleDriveFileId(`https://drive.google.com/file/d/${fileId}/view?usp=sharing`),
    fileId
  );

  // Parameter format ?id={id}
  assert.equal(
    extractGoogleDriveFileId(`https://drive.google.com/open?id=${fileId}`),
    fileId
  );
  assert.equal(
    extractGoogleDriveFileId(`https://drive.google.com/uc?id=${fileId}&export=download`),
    fileId
  );

  // Usercontent CDN format
  assert.equal(
    extractGoogleDriveFileId(`https://lh3.googleusercontent.com/d/${fileId}`),
    fileId
  );

  // Return null on empty / invalid
  assert.equal(extractGoogleDriveFileId(''), null);
  assert.equal(extractGoogleDriveFileId(undefined), null);
});

test('getGoogleDriveDirectImageUrl, lh3Url, and downloadUrl generate correct endpoints', () => {
  const fileId = '1A2b3C-4D5e6F_7G8h9I0J1K2L3M4N5O';
  const directUrl = getGoogleDriveDirectImageUrl(fileId);
  assert.equal(
    directUrl,
    `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`
  );

  const lh3Url = getGoogleDriveLh3ImageUrl(fileId);
  assert.equal(lh3Url, `https://lh3.googleusercontent.com/d/${fileId}`);

  const downloadUrl = getGoogleDriveDownloadUrl(fileId);
  assert.equal(
    downloadUrl,
    `https://drive.google.com/uc?export=download&id=${fileId}`
  );
});

test('GOOGLE_APPS_SCRIPT_TEMPLATE contains required folder name and public sharing permissions', () => {
  assert.equal(DEFAULT_DRIVE_FOLDER_NAME, 'DU_AN_TU_DONG_HOA_FILES');
  assert.ok(GOOGLE_APPS_SCRIPT_TEMPLATE.includes('function doPost(e)'));
  assert.ok(GOOGLE_APPS_SCRIPT_TEMPLATE.includes('DU_AN_TU_DONG_HOA_FILES'));
  assert.ok(GOOGLE_APPS_SCRIPT_TEMPLATE.includes('Utilities.base64Decode'));
  assert.ok(
    GOOGLE_APPS_SCRIPT_TEMPLATE.includes('DriveApp.Access.ANYONE_WITH_LINK')
  );
  assert.ok(
    GOOGLE_APPS_SCRIPT_TEMPLATE.includes('DriveApp.Permission.VIEW')
  );
  assert.ok(GOOGLE_APPS_SCRIPT_TEMPLATE.includes('ContentService.MimeType.JSON'));
});

test('imageCompressor detects file types and enforces 25MB document limit', () => {
  assert.equal(MAX_DOCUMENT_BYTES, 25 * 1024 * 1024);

  // Images
  assert.equal(isImageFile('ban_ve.jpg'), true);
  assert.equal(isImageFile('so_do.png'), true);
  assert.equal(isImageFile('chi_tiet.webp'), true);
  assert.equal(isImageFile('file.pdf'), false);

  // CAD files
  assert.equal(isCadFile('khung_may.dwg'), true);
  assert.equal(isCadFile('ban_ve.dxf'), true);
  assert.equal(isCadFile('chi_tiet_3d.step'), true);
  assert.equal(isCadFile('tailieu.docx'), false);

  // PDF
  assert.equal(isPdfFile('huong_dan.pdf'), true);
  assert.equal(isPdfFile('tailieu.xlsx'), false);

  // Excel
  assert.equal(isExcelFile('bang_ke_vat_tu.xlsx'), true);
  assert.equal(isExcelFile('gio_cong.csv'), true);

  // Word & Archive
  assert.equal(isWordFile('bien_ban.docx'), true);
  assert.equal(isArchiveFile('backup.zip'), true);
  assert.equal(isArchiveFile('cad_pack.rar'), true);
});

test('buildClipboardImageFileName and createClipboardImageFile format timestamped names accurately', () => {
  const sampleDate = new Date(2026, 11, 8, 13, 35, 7);
  assert.equal(
    buildClipboardImageFileName('image/png', sampleDate),
    'Clipboard_20261208_133507.png'
  );
  assert.equal(
    buildClipboardImageFileName('image/jpeg', sampleDate),
    'Clipboard_20261208_133507.jpg'
  );
  assert.equal(
    buildClipboardImageFileName('image/webp', sampleDate, 1),
    'Clipboard_20261208_133507_2.webp'
  );

  const blob = new Blob(['test'], { type: 'image/png' });
  const file = createClipboardImageFile(blob, 'image/png', sampleDate);
  assert.equal(file.name, 'Clipboard_20261208_133507.png');
  assert.equal(file.type, 'image/png');
});

test('buildCameraImageFileName, createCameraCaptureFiles, and >2MB 1920px compression threshold work accurately', () => {
  const sampleDate = new Date(2026, 11, 9, 10, 15, 30);
  assert.equal(
    buildCameraImageFileName(sampleDate),
    'Camera_20261209_101530.jpg'
  );
  assert.equal(
    buildCameraImageFileName(sampleDate, 1),
    'Camera_20261209_101530_2.jpg'
  );

  const rawFile = new File(['cam-data'], 'IMG_20261209.HEIC', {
    type: 'image/jpeg',
  });
  const renamed = createCameraCaptureFiles([rawFile], sampleDate);
  assert.equal(renamed.length, 1);
  assert.equal(renamed[0].name, 'Camera_20261209_101530.jpg');

  assert.equal(CAMERA_COMPRESS_THRESHOLD_BYTES, 2 * 1024 * 1024);
  assert.equal(CAMERA_MAX_WIDTH, 1920);
  assert.equal(CAMERA_JPEG_QUALITY, 0.85);
  assert.equal(shouldCompressCameraImage(1.5 * 1024 * 1024), false);
  assert.equal(shouldCompressCameraImage(2 * 1024 * 1024), false);
  assert.equal(shouldCompressCameraImage(2 * 1024 * 1024 + 1), true);

  assert.deepEqual(
    computeResizedDimensions(4000, 3000, CAMERA_MAX_WIDTH, CAMERA_MAX_WIDTH),
    { width: 1920, height: 1440 }
  );
  assert.deepEqual(
    computeResizedDimensions(1280, 960, CAMERA_MAX_WIDTH, CAMERA_MAX_WIDTH),
    { width: 1280, height: 960 }
  );
});

