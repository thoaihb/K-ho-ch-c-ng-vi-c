import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IMAGE_OPTIMIZE_JPEG_QUALITY,
  IMAGE_OPTIMIZE_MAX_WIDTH,
  IMAGE_OPTIMIZE_THRESHOLD_BYTES,
  buildOptimizedJpegFileName,
  computeWidthScaledDimensions,
  isCompressibleImageFile,
  shouldOptimizeImage,
} from './imageCompressor';

test('image optimization constants match required thresholds', () => {
  assert.equal(IMAGE_OPTIMIZE_THRESHOLD_BYTES, 500 * 1024);
  assert.equal(IMAGE_OPTIMIZE_MAX_WIDTH, 1600);
  assert.equal(IMAGE_OPTIMIZE_JPEG_QUALITY, 0.8);
});

test('isCompressibleImageFile accepts jpeg, png, webp and rejects svg/gif/pdf', () => {
  assert.equal(isCompressibleImageFile('photo.jpg', 'image/jpeg'), true);
  assert.equal(isCompressibleImageFile('diagram.png', 'image/png'), true);
  assert.equal(isCompressibleImageFile('part.webp', 'image/webp'), true);
  assert.equal(isCompressibleImageFile('icon.svg', 'image/svg+xml'), false);
  assert.equal(isCompressibleImageFile('anim.gif', 'image/gif'), false);
  assert.equal(isCompressibleImageFile('doc.pdf', 'application/pdf'), false);
});

test('shouldOptimizeImage triggers when size > 500KB or width > 1600px', () => {
  // Small size & narrow width -> skip
  assert.equal(
    shouldOptimizeImage({
      sizeBytes: 420 * 1024,
      width: 1200,
      mimeType: 'image/png',
      fileName: 'small.png',
    }),
    false
  );

  // Exactly at threshold -> skip
  assert.equal(
    shouldOptimizeImage({
      sizeBytes: 500 * 1024,
      width: 1600,
      mimeType: 'image/jpeg',
      fileName: 'edge.jpg',
    }),
    false
  );

  // Over 500KB even if width <= 1600 -> optimize
  assert.equal(
    shouldOptimizeImage({
      sizeBytes: 501 * 1024,
      width: 1200,
      mimeType: 'image/jpeg',
      fileName: 'heavy.jpg',
    }),
    true
  );

  // Width > 1600 even if size <= 500KB -> optimize
  assert.equal(
    shouldOptimizeImage({
      sizeBytes: 300 * 1024,
      width: 2400,
      mimeType: 'image/webp',
      fileName: 'wide.webp',
    }),
    true
  );

  // Non-compressible image (SVG) -> skip even if large
  assert.equal(
    shouldOptimizeImage({
      sizeBytes: 900 * 1024,
      width: 3000,
      mimeType: 'image/svg+xml',
      fileName: 'vector.svg',
    }),
    false
  );
});

test('computeWidthScaledDimensions preserves aspect ratio and never upscales', () => {
  assert.deepEqual(computeWidthScaledDimensions(3200, 1800, 1600), {
    width: 1600,
    height: 900,
  });
  assert.deepEqual(computeWidthScaledDimensions(1200, 800, 1600), {
    width: 1200,
    height: 800,
  });
  assert.deepEqual(computeWidthScaledDimensions(2000, 1500, 1600), {
    width: 1600,
    height: 1200,
  });
});

test('buildOptimizedJpegFileName converts png/webp extensions to .jpg', () => {
  assert.equal(buildOptimizedJpegFileName('sensor.png'), 'sensor.jpg');
  assert.equal(buildOptimizedJpegFileName('cabinet.webp'), 'cabinet.jpg');
  assert.equal(buildOptimizedJpegFileName('photo.JPEG'), 'photo.jpg');
  assert.equal(buildOptimizedJpegFileName('clipboard_image'), 'clipboard_image.jpg');
});
