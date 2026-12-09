export type PwaInstallMode = 'hidden' | 'prompt' | 'ios' | 'manual';

export interface PwaInstallStateInput {
  isInstalled: boolean;
  hasDeferredPrompt: boolean;
  isIOS: boolean;
}

const SW_BYPASS_HOST_PATTERNS: RegExp[] = [
  /(^|\.)supabase\.co$/i,
  /(^|\.)supabase\.in$/i,
  /(^|\.)script\.google\.com$/i,
  /(^|\.)script\.googleusercontent\.com$/i,
  /(^|\.)googleapis\.com$/i,
  /(^|\.)drive\.google\.com$/i,
  /(^|\.)lh3\.googleusercontent\.com$/i,
  /(^|\.)firebaseapp\.com$/i,
  /(^|\.)firebaseio\.com$/i,
];

/**
 * Pure mirror of public/sw.js cache-bypass logic so unit tests guarantee
 * Supabase Realtime/REST and Google Drive Webhook requests are never cached.
 */
export function shouldBypassServiceWorkerCache(
  requestUrl: string,
  method = 'GET',
  appOrigin = 'https://app.local'
): boolean {
  if (method.toUpperCase() !== 'GET') return true;
  let parsed: URL;
  try {
    parsed = new URL(requestUrl, appOrigin);
  } catch {
    return true;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return true;
  }

  for (const pattern of SW_BYPASS_HOST_PATTERNS) {
    if (pattern.test(parsed.hostname)) {
      return true;
    }
  }

  try {
    const base = new URL(appOrigin);
    if (parsed.origin !== base.origin) {
      return true;
    }
  } catch {
    return true;
  }

  if (
    parsed.pathname.startsWith('/api/') ||
    parsed.pathname.startsWith('/rest/v1/') ||
    parsed.pathname.startsWith('/realtime/v1/') ||
    parsed.pathname.startsWith('/auth/v1/')
  ) {
    return true;
  }

  return false;
}

export function resolvePwaInstallMode({
  isInstalled,
  hasDeferredPrompt,
  isIOS,
}: PwaInstallStateInput): PwaInstallMode {
  if (isInstalled) return 'hidden';
  if (hasDeferredPrompt) return 'prompt';
  if (isIOS) return 'ios';
  return 'manual';
}

export function isIOSUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return true;
  // iPadOS desktop Safari reports Macintosh with touch points > 1
  if (ua.includes('macintosh') && maxTouchPoints > 1) return true;
  return false;
}

export function computeSteppedQuantity(
  currentValue: number | string,
  delta: number,
  options?: { min?: number; max?: number }
): number {
  const min = options?.min ?? 1;
  const max = options?.max;
  const parsed = Number(currentValue);
  const base = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  let next = Math.round((base + delta) * 100) / 100;
  if (next < min) next = min;
  if (max !== undefined && Number.isFinite(max) && next > max) {
    next = Math.max(min, Math.round(max * 100) / 100);
  }
  return next;
}
