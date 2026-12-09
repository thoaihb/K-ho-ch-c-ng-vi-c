import { useCallback, useEffect, useState } from 'react';
import {
  isIOSUserAgent,
  PwaInstallMode,
  resolvePwaInstallMode,
} from '../utils/pwa';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __auto1DeferredInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export interface UsePWAInstallResult {
  mode: PwaInstallMode;
  isStandalone: boolean;
  isIOS: boolean;
  isInstalling: boolean;
  installApp: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone
  );
  return mediaMatch || navStandalone;
}

function detectIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isIOSUserAgent(
    navigator.userAgent || '',
    navigator.maxTouchPoints || 0
  );
}

export function usePWAInstall(): UsePWAInstallResult {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(() =>
      typeof window !== 'undefined'
        ? window.__auto1DeferredInstallPrompt ?? null
        : null
    );
  const [isStandalone, setIsStandalone] = useState<boolean>(detectStandalone);
  const [isIOS] = useState<boolean>(detectIOS);
  const [isInstalling, setIsInstalling] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      window.__auto1DeferredInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      window.__auto1DeferredInstallPrompt = null;
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    const mql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const handleDisplayModeChange = () => {
      setIsStandalone(detectStandalone());
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleDisplayModeChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(handleDisplayModeChange);
      }
    }

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (mql) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', handleDisplayModeChange);
        } else if (typeof mql.removeListener === 'function') {
          mql.removeListener(handleDisplayModeChange);
        }
      }
    };
  }, []);

  const installApp = useCallback(async () => {
    if (!deferredPrompt) {
      return 'unavailable' as const;
    }
    setIsInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        window.__auto1DeferredInstallPrompt = null;
        setDeferredPrompt(null);
      }
      return choice.outcome;
    } catch {
      return 'unavailable' as const;
    } finally {
      setIsInstalling(false);
    }
  }, [deferredPrompt]);

  const mode = resolvePwaInstallMode({
    isInstalled: isStandalone,
    hasDeferredPrompt: Boolean(deferredPrompt),
    isIOS,
  });

  return {
    mode,
    isStandalone,
    isIOS,
    isInstalling,
    installApp,
  };
}
