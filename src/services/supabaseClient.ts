import { SupabaseClient, createClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null | undefined;
let cachedUrl = '';
let cachedKey = '';

function readEnvValue(key: string): string {
  const metaEnv = (
    import.meta as unknown as { env?: Record<string, string | undefined> }
  )?.env;
  if (!metaEnv) return '';
  const raw = metaEnv[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

export const DEFAULT_SUPABASE_URL = 'https://rwoqokaoxkqvxznrnriq.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_tlcrkCfJFay7FFHSuMJWMg_c_scoA1f';
export const SUPABASE_DISCONNECTED_STORAGE_KEY =
  'automation_supabase_disconnected_v1';

export type SupabaseConfigSource = 'disconnected' | 'custom' | 'env' | 'default';

export interface SupabaseConfigStatus {
  url: string;
  anonKey: string;
  source: SupabaseConfigSource;
  isDefault: boolean;
  isCustom: boolean;
  isDisconnected: boolean;
}

export const SUPABASE_STORAGE_KEYS = {
  url: [
    'VITE_SUPABASE_URL',
    'SUPABASE_URL',
    'supabase_url',
    'NEXT_PUBLIC_SUPABASE_URL',
  ],
  anonKey: [
    'VITE_SUPABASE_ANON_KEY',
    'SUPABASE_ANON_KEY',
    'supabase_anon_key',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ],
};

function readEnvSupabaseConfig(
  envOverride?: Record<string, string | undefined>
): { url: string; anonKey: string } {
  const read = (key: string): string => {
    if (envOverride) {
      const raw = envOverride[key];
      return typeof raw === 'string' ? raw.trim() : '';
    }
    return readEnvValue(key);
  };
  return {
    url: read('VITE_SUPABASE_URL') || read('NEXT_PUBLIC_SUPABASE_URL'),
    anonKey:
      read('VITE_SUPABASE_ANON_KEY') || read('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  };
}

export function resolveSupabaseConfig(
  storage?: Pick<Storage, 'getItem'> | null,
  envOverride?: Record<string, string | undefined>
): SupabaseConfigStatus {
  const envCfg = readEnvSupabaseConfig(envOverride);

  if (storage) {
    try {
      if (storage.getItem(SUPABASE_DISCONNECTED_STORAGE_KEY) === 'true') {
        return {
          url: '',
          anonKey: '',
          source: 'disconnected',
          isDefault: false,
          isCustom: false,
          isDisconnected: true,
        };
      }

      let storedUrl = '';
      let storedKey = '';

      for (const key of SUPABASE_STORAGE_KEYS.url) {
        const val = storage.getItem(key);
        if (val && val.trim()) {
          storedUrl = val.trim();
          break;
        }
      }
      for (const key of SUPABASE_STORAGE_KEYS.anonKey) {
        const val = storage.getItem(key);
        if (val && val.trim()) {
          storedKey = val.trim();
          break;
        }
      }

      if (storedUrl || storedKey) {
        const url = storedUrl || envCfg.url || DEFAULT_SUPABASE_URL;
        const anonKey = storedKey || envCfg.anonKey || DEFAULT_SUPABASE_ANON_KEY;
        const matchesDefault =
          url === DEFAULT_SUPABASE_URL && anonKey === DEFAULT_SUPABASE_ANON_KEY;
        return {
          url,
          anonKey,
          source: matchesDefault ? 'default' : 'custom',
          isDefault: matchesDefault,
          isCustom: !matchesDefault,
          isDisconnected: false,
        };
      }
    } catch {
      // ignore localStorage access errors
    }
  }

  if (envCfg.url && envCfg.anonKey) {
    const matchesDefault =
      envCfg.url === DEFAULT_SUPABASE_URL &&
      envCfg.anonKey === DEFAULT_SUPABASE_ANON_KEY;
    return {
      url: envCfg.url,
      anonKey: envCfg.anonKey,
      source: matchesDefault ? 'default' : 'env',
      isDefault: matchesDefault,
      isCustom: false,
      isDisconnected: false,
    };
  }

  return {
    url: envCfg.url || DEFAULT_SUPABASE_URL,
    anonKey: envCfg.anonKey || DEFAULT_SUPABASE_ANON_KEY,
    source: 'default',
    isDefault:
      (envCfg.url || DEFAULT_SUPABASE_URL) === DEFAULT_SUPABASE_URL &&
      (envCfg.anonKey || DEFAULT_SUPABASE_ANON_KEY) === DEFAULT_SUPABASE_ANON_KEY,
    isCustom: false,
    isDisconnected: false,
  };
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const storage =
    typeof window !== 'undefined' ? window.localStorage : undefined;
  return resolveSupabaseConfig(storage);
}

export function getSupabaseConfig(): { url: string; anonKey: string } {
  const { url, anonKey } = getSupabaseConfigStatus();
  return { url, anonKey };
}

export function isUsingDefaultSupabaseConfig(): boolean {
  return getSupabaseConfigStatus().isDefault;
}

export function isCustomSupabaseOverride(): boolean {
  return getSupabaseConfigStatus().isCustom;
}

export function isSupabaseDisconnected(): boolean {
  return getSupabaseConfigStatus().isDisconnected;
}

function resetCachedClient(): void {
  cachedClient = undefined;
  cachedUrl = '';
  cachedKey = '';
}

function dispatchSupabaseConfigChanged(url: string, anonKey: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('supabase-config-changed', {
      detail: { url, anonKey },
    })
  );
}

export function setSupabaseConfig(url: string, anonKey: string): void {
  if (typeof window === 'undefined') return;
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();

  try {
    if (!cleanUrl && !cleanKey) {
      window.localStorage.setItem(SUPABASE_DISCONNECTED_STORAGE_KEY, 'true');
      for (const key of SUPABASE_STORAGE_KEYS.url) {
        window.localStorage.removeItem(key);
      }
      for (const key of SUPABASE_STORAGE_KEYS.anonKey) {
        window.localStorage.removeItem(key);
      }
    } else {
      window.localStorage.removeItem(SUPABASE_DISCONNECTED_STORAGE_KEY);
      const envCfg = readEnvSupabaseConfig();
      const matchesDefault =
        cleanUrl === DEFAULT_SUPABASE_URL &&
        cleanKey === DEFAULT_SUPABASE_ANON_KEY;
      const envDiffersFromDefault =
        (envCfg.url && envCfg.url !== DEFAULT_SUPABASE_URL) ||
        (envCfg.anonKey && envCfg.anonKey !== DEFAULT_SUPABASE_ANON_KEY);

      if (matchesDefault && !envDiffersFromDefault) {
        for (const key of SUPABASE_STORAGE_KEYS.url) {
          window.localStorage.removeItem(key);
        }
        for (const key of SUPABASE_STORAGE_KEYS.anonKey) {
          window.localStorage.removeItem(key);
        }
      } else {
        for (const key of SUPABASE_STORAGE_KEYS.url) {
          if (cleanUrl) {
            window.localStorage.setItem(key, cleanUrl);
          } else {
            window.localStorage.removeItem(key);
          }
        }
        for (const key of SUPABASE_STORAGE_KEYS.anonKey) {
          if (cleanKey) {
            window.localStorage.setItem(key, cleanKey);
          } else {
            window.localStorage.removeItem(key);
          }
        }
      }
    }
  } catch {
    // ignore
  }

  resetCachedClient();
  const effective = getSupabaseConfig();
  dispatchSupabaseConfigChanged(effective.url, effective.anonKey);
}

export function disconnectSupabase(): void {
  setSupabaseConfig('', '');
}

export function restoreDefaultSupabaseConfig(): {
  url: string;
  anonKey: string;
} {
  if (typeof window !== 'undefined') {
    setSupabaseConfig(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY);
  }
  return {
    url: DEFAULT_SUPABASE_URL,
    anonKey: DEFAULT_SUPABASE_ANON_KEY,
  };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  return /^https?:\/\//i.test(url) && anonKey.length > 0;
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSupabaseConfig();
  if (!/^https?:\/\//i.test(url) || !anonKey) {
    cachedClient = null;
    return null;
  }

  if (cachedClient && cachedUrl === url && cachedKey === anonKey) {
    return cachedClient;
  }

  cachedUrl = url;
  cachedKey = anonKey;
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });

  return cachedClient;
}

export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      ok: false,
      message: 'Chưa cấu hình Supabase URL hoặc Anon Key.',
    };
  }

  try {
    // Kiểm tra kết nối nhanh bằng cách query 1 dòng từ bảng team_members
    const { error } = await client
      .from('team_members')
      .select('id', { count: 'exact', head: true });

    if (error) {
      return {
        ok: false,
        message: formatSupabaseError(error, 'Kiểm tra kết nối thất bại'),
      };
    }

    return {
      ok: true,
      message: 'Kết nối Supabase thành công! Dữ liệu đã sẵn sàng đồng bộ realtime.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Lỗi kết nối mạng đến Supabase',
    };
  }
}

export interface SupabaseRawErrorInfo {
  code: string;
  message: string;
  details: string;
  hint: string;
}

export function extractSupabaseErrorInfo(err: unknown): SupabaseRawErrorInfo {
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    return {
      code: obj.code !== undefined && obj.code !== null ? String(obj.code) : '',
      message:
        obj.message !== undefined && obj.message !== null
          ? String(obj.message)
          : err instanceof Error
          ? err.message
          : '',
      details:
        obj.details !== undefined && obj.details !== null
          ? String(obj.details)
          : '',
      hint:
        obj.hint !== undefined && obj.hint !== null ? String(obj.hint) : '',
    };
  }
  return {
    code: '',
    message: err instanceof Error ? err.message : String(err ?? ''),
    details: '',
    hint: '',
  };
}

export function formatSupabaseError(err: unknown, context: string): string {
  const { code, message, details, hint } = extractSupabaseErrorInfo(err);
  const parts: string[] = [];
  if (code) parts.push(`[${code}]`);
  if (message) parts.push(message);
  if (details) parts.push(`Details: ${details}`);
  if (hint) parts.push(`Hint: ${hint}`);

  const rawSummary = parts.join(' | ');
  return rawSummary ? `${context}: ${rawSummary}` : context;
}

