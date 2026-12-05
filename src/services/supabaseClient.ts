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

export function formatSupabaseError(err: unknown, context: string): string {
  const message =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : err instanceof Error
      ? err.message
      : '';
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  if (
    code === '42501' ||
    /row-level security|permission denied|violates row-level security/i.test(
      message
    )
  ) {
    return `${context}: Bảng Supabase đang bật RLS (Row Level Security) nhưng chưa có policy cho anon. Vui lòng vào Supabase -> Authentication -> Policies (hoặc SQL Editor) để cho phép quyền SELECT/INSERT/UPDATE/DELETE cho anon role.`;
  }

  if (
    code === '42P01' ||
    /relation .* does not exist|could not find the table/i.test(message)
  ) {
    return `${context}: Chưa tìm thấy bảng dữ liệu trên Supabase. Vui lòng chạy lại script SQL tạo 7 bảng trong SQL Editor.`;
  }

  if (/Failed to fetch|NetworkError|fetch failed/i.test(message)) {
    return `${context}: Không thể kết nối mạng tới Supabase URL. Vui lòng kiểm tra lại URL và đường truyền Internet.`;
  }

  return message ? `${context}: ${message}` : context;
}

