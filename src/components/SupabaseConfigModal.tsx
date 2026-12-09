import { FormEvent, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Loader2,
  RotateCcw,
  Trash2,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  disconnectSupabase,
  getSupabaseConfig,
  restoreDefaultSupabaseConfig,
  setSupabaseConfig,
  testSupabaseConnection,
} from '../services/supabaseClient';

interface SupabaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigSaved: () => void;
}

export function SupabaseConfigModal({
  isOpen,
  onClose,
  onConfigSaved,
}: SupabaseConfigModalProps) {
  const [url, setUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const cfg = getSupabaseConfig();
    setUrl(cfg.url);
    setAnonKey(cfg.anonKey);
    setTestResult(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isUsingDefault =
    url.trim() === DEFAULT_SUPABASE_URL &&
    anonKey.trim() === DEFAULT_SUPABASE_ANON_KEY;

  const handleTest = async () => {
    setSupabaseConfig(url.trim(), anonKey.trim());
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testSupabaseConnection();
      setTestResult(res);
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const cleanUrl = url.trim();
    const cleanKey = anonKey.trim();
    if (!cleanUrl || !cleanKey) {
      setTestResult({
        ok: false,
        message: 'Vui lòng nhập đầy đủ Supabase URL và Anon Public Key.',
      });
      return;
    }
    setSupabaseConfig(cleanUrl, cleanKey);
    onConfigSaved();
    onClose();
  };

  const handleRestoreDefault = () => {
    const defaults = restoreDefaultSupabaseConfig();
    setUrl(defaults.url);
    setAnonKey(defaults.anonKey);
    onConfigSaved();
    setTestResult({
      ok: true,
      message:
        'Đã khôi phục cấu hình Supabase mặc định của hệ thống và kết nối lại.',
    });
  };

  const handleDisconnect = () => {
    setUrl('');
    setAnonKey('');
    disconnectSupabase();
    setTestResult(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supabase-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center">
              <Database className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="supabase-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Cấu hình kết nối Supabase
                </h2>
                {isUsingDefault ? (
                  <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800">
                    URL mặc định hệ thống
                  </span>
                ) : url.trim() || anonKey.trim() ? (
                  <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md bg-blue-50 border border-blue-200 text-blue-800">
                    URL tùy chỉnh
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-slate-500">
                Đồng bộ dữ liệu realtime 8 bảng giữa các thiết bị
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cấu hình Supabase"
            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-4">
          <div>
            <label
              htmlFor="sb-url"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Supabase Project URL
            </label>
            <input
              id="sb-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={DEFAULT_SUPABASE_URL}
              className="w-full h-10 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div>
            <label
              htmlFor="sb-anon-key"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Supabase Anon / Publishable Key
            </label>
            <textarea
              id="sb-anon-key"
              rows={3}
              value={anonKey}
              onChange={(e) => setAnonKey(e.target.value)}
              placeholder={DEFAULT_SUPABASE_ANON_KEY}
              className="w-full p-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          {testResult && (
            <div
              className={`rounded-lg px-3.5 py-2.5 text-xs border flex items-start gap-2 ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isTesting}
                onClick={() => void handleTest()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {isTesting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wifi className="w-3.5 h-3.5 text-emerald-700" />
                )}
                <span>Kiểm tra kết nối</span>
              </button>

              <button
                type="button"
                onClick={handleRestoreDefault}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 hover:bg-slate-200 rounded-lg cursor-pointer"
                title="Khôi phục về dự án Supabase mặc định của hệ thống"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Khôi phục mặc định</span>
              </button>

              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                title="Ngắt kết nối Supabase tạm thời trên trình duyệt này"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ngắt kết nối</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
              >
                Lưu &amp; Đồng bộ
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
