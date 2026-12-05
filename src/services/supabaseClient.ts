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

export function getSupabaseConfig(): { url: string; anonKey: string } {
  let url =
    readEnvValue('VITE_SUPABASE_URL') ||
    readEnvValue('NEXT_PUBLIC_SUPABASE_URL');
  let anonKey =
    readEnvValue('VITE_SUPABASE_ANON_KEY') ||
    readEnvValue('NEXT_PUBLIC_SUPABASE_ANON_KEY');

  if (typeof window !== 'undefined') {
    try {
      if (!url) {
        for (const key of SUPABASE_STORAGE_KEYS.url) {
          const val = window.localStorage.getItem(key);
          if (val && val.trim()) {
            url = val.trim();
            break;
          }
        }
      }
      if (!anonKey) {
        for (const key of SUPABASE_STORAGE_KEYS.anonKey) {
          const val = window.localStorage.getItem(key);
          if (val && val.trim()) {
            anonKey = val.trim();
            break;
          }
        }
      }
    } catch {
      // ignore localStorage access errors
    }
  }

  return { url: url.trim(), anonKey: anonKey.trim() };
}

export function setSupabaseConfig(url: string, anonKey: string): void {
  if (typeof window === 'undefined') return;
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();

  try {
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
  } catch {
    // ignore
  }

  cachedClient = undefined;
  cachedUrl = '';
  cachedKey = '';

  window.dispatchEvent(
    new CustomEvent('supabase-config-changed', {
      detail: { url: cleanUrl, anonKey: cleanKey },
    })
  );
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

