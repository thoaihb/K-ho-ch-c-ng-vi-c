import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeSteppedQuantity,
  isIOSUserAgent,
  resolvePwaInstallMode,
  shouldBypassServiceWorkerCache,
} from './pwa';

describe('shouldBypassServiceWorkerCache', () => {
  const origin = 'https://auto1.factory.local';

  it('always bypasses Supabase REST, Realtime, and Auth requests', () => {
    assert.equal(
      shouldBypassServiceWorkerCache(
        'https://rwoqokaoxkqvxznrnriq.supabase.co/rest/v1/work_tasks?select=*',
        'GET',
        origin
      ),
      true
    );
    assert.equal(
      shouldBypassServiceWorkerCache(
        'https://rwoqokaoxkqvxznrnriq.supabase.co/realtime/v1/websocket',
        'GET',
        origin
      ),
      true
    );
    assert.equal(
      shouldBypassServiceWorkerCache(
        'https://auto1.factory.local/rest/v1/materials',
        'GET',
        origin
      ),
      true
    );
    assert.equal(
      shouldBypassServiceWorkerCache(
        'https://auto1.factory.local/api/health',
        'GET',
        origin
      ),
      true
    );
  });

  it('always bypasses Google Drive Webhook and Google API requests', () => {
    assert.equal(
      shouldBypassServiceWorkerCache(
        'https://script.google.com/macros/s/AKfycb123/exec',
        'POST',
        origin
      ),
      true
    );
    assert.equal(
      shouldBypassServiceWorkerCache(
        'https://script.googleusercontent.com/macros/echo?user_content_key=abc',
        'GET',
        origin
      ),
      true
    );
    assert.equal(
      shouldBypassServiceWorkerCache(
        'https://www.googleapis.com/drive/v3/files',
        'GET',
        origin
      ),
      true
    );
  });

  it('always bypasses non-GET mutations and cross-origin requests', () => {
    assert.equal(
      shouldBypassServiceWorkerCache(`${origin}/index.html`, 'POST', origin),
      true
    );
    assert.equal(
      shouldBypassServiceWorkerCache('https://cdn.example.com/lib.js', 'GET', origin),
      true
    );
  });

  it('allows same-origin static app shell GET requests', () => {
    assert.equal(shouldBypassServiceWorkerCache(`${origin}/`, 'GET', origin), false);
    assert.equal(
      shouldBypassServiceWorkerCache(`${origin}/manifest.json`, 'GET', origin),
      false
    );
    assert.equal(
      shouldBypassServiceWorkerCache(`${origin}/icon.svg`, 'GET', origin),
      false
    );
    assert.equal(
      shouldBypassServiceWorkerCache(`${origin}/assets/index-abc.js`, 'GET', origin),
      false
    );
  });
});

describe('resolvePwaInstallMode', () => {
  it('hides install button when app is already running standalone', () => {
    assert.equal(
      resolvePwaInstallMode({
        isInstalled: true,
        hasDeferredPrompt: true,
        isIOS: false,
      }),
      'hidden'
    );
  });

  it('uses native prompt mode when beforeinstallprompt event is available', () => {
    assert.equal(
      resolvePwaInstallMode({
        isInstalled: false,
        hasDeferredPrompt: true,
        isIOS: false,
      }),
      'prompt'
    );
  });

  it('falls back to ios instructions on iPhone/iPad Safari', () => {
    assert.equal(
      resolvePwaInstallMode({
        isInstalled: false,
        hasDeferredPrompt: false,
        isIOS: true,
      }),
      'ios'
    );
  });

  it('uses manual browser instructions when neither prompt nor iOS applies', () => {
    assert.equal(
      resolvePwaInstallMode({
        isInstalled: false,
        hasDeferredPrompt: false,
        isIOS: false,
      }),
      'manual'
    );
  });
});

describe('isIOSUserAgent', () => {
  it('detects iPhone, iPad, and desktop-mode iPadOS Safari', () => {
    assert.equal(
      isIOSUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15'
      ),
      true
    );
    assert.equal(
      isIOSUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
        5
      ),
      true
    );
  });

  it('returns false on Android Chrome and Desktop macOS/Windows', () => {
    assert.equal(
      isIOSUserAgent(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36',
        5
      ),
      false
    );
    assert.equal(
      isIOSUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0',
        0
      ),
      false
    );
  });
});

describe('computeSteppedQuantity', () => {
  it('increments and decrements with min=1 default floor', () => {
    assert.equal(computeSteppedQuantity(1, 5), 6);
    assert.equal(computeSteppedQuantity(6, -1), 5);
    assert.equal(computeSteppedQuantity(2, -5), 1);
    assert.equal(computeSteppedQuantity('invalid', 1), 1);
  });

  it('clamps to max when exporting from stock', () => {
    assert.equal(computeSteppedQuantity(2, 5, { min: 1, max: 4 }), 4);
    assert.equal(computeSteppedQuantity(4, -5, { min: 1, max: 4 }), 1);
  });
});
