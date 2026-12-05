import { useState, useEffect } from 'react';
import {
  Check,
  Database,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
  AlertTriangle,
  Server,
  Zap,
} from 'lucide-react';
import {
  getSupabaseConfig,
  setSupabaseConfig,
  testSupabaseConnection,
  isSupabaseConfigured,
} from '../services/supabaseClient';

interface SupabaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigSaved?: () => void;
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
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const cfg = getSupabaseConfig();
      setUrl(cfg.url);
      setAnonKey(cfg.anonKey);
      setTestResult(null);
      setIsSaved(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTest = async () => {
    const cleanUrl = url.trim();
    const cleanKey = anonKey.trim();
    if (!cleanUrl || !cleanKey) {
      setTestResult({
        ok: false,
        message: 'Vui lòng nhập cả Supabase Project URL và Anon Public Key.',
      });
      return;
    }

    setIsTesting(true);
    setTestResult(null);

    // Lưu tạm thời để testSupabaseConnection dùng client mới
    setSupabaseConfig(cleanUrl, cleanKey);
    try {
      const res = await testSupabaseConnection();
      setTestResult(res);
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async () => {
    const cleanUrl = url.trim();
    const cleanKey = anonKey.trim();
    setSupabaseConfig(cleanUrl, cleanKey);
    setIsSaved(true);
    onConfigSaved?.();
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 1200);
  };

  const isCurrentlyConfigured = isSupabaseConfigured();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supabase-config-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl my-8 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-gradient-to-r from-emerald-50/80 via-white to-slate-50 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Database className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="supabase-config-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900"
              >
                Cấu hình kết nối Supabase (Single Source of Truth)
              </h2>
              <p className="text-xs text-slate-500">
                Đồng bộ thời gian thực (Realtime) giữa Vercel, Google AI Studio và điện thoại
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
            title="Đóng cửa sổ"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm text-slate-700">
          {/* Status Banner */}
          <div
            className={`p-4 rounded-xl border flex items-start gap-3 ${
              isCurrentlyConfigured
                ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
                : 'bg-amber-50/90 border-amber-300 text-amber-950'
            }`}
          >
            {isCurrentlyConfigured ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 text-xs sm:text-sm">
              <p className="font-bold">
                {isCurrentlyConfigured
                  ? 'Supabase đã được kết nối làm nguồn dữ liệu chuẩn!'
                  : 'Chưa cấu hình Supabase — Ứng dụng đang tạm thời dùng bộ nhớ tạm!'}
              </p>
              <p className="leading-relaxed opacity-90">
                {isCurrentlyConfigured
                  ? 'Mọi thay đổi từ Vercel (https://tudonghoa-six.vercel.app/) hoặc AI Studio sẽ tự động ghi thẳng vào Supabase và cập nhật tức thì trên mọi thiết bị.'
                  : 'Hãy dán Supabase Project URL và Anon Key phía dưới để đồng bộ dữ liệu xuyên suốt giữa các nền tảng.'}
              </p>
            </div>
          </div>

          {/* Form Fields */}
          <div className="space-y-4">
            <div>
              <label
                htmlFor="supabase-url-input"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5"
              >
                Supabase Project URL (VITE_SUPABASE_URL) <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="supabase-url-input"
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://xyzcompany.supabase.co"
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-hidden bg-slate-50/50"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Tìm trong Supabase Dashboard &rarr; Project Settings &rarr; Data API &rarr; Project URL
              </p>
            </div>

            <div>
              <label
                htmlFor="supabase-anon-key-input"
                className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5"
              >
                Supabase Anon Public Key (VITE_SUPABASE_ANON_KEY) <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <textarea
                  id="supabase-anon-key-input"
                  rows={2}
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                  className="w-full px-3.5 py-2 text-xs font-mono border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-hidden bg-slate-50/50 resize-none"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Khóa công khai (anon / public key). Tuyệt đối KHÔNG dùng khóa bí mật (service_role secret key).
              </p>
            </div>
          </div>

          {/* Test connection result */}
          {testResult && (
            <div
              className={`p-3.5 rounded-xl border flex items-start gap-2.5 text-xs ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              {testResult.ok ? (
                <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed font-medium">
                {testResult.message}
              </span>
            </div>
          )}

          {/* Vercel Environment Instructions */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <Zap className="w-4 h-4 text-amber-600" />
              <span>Hướng dẫn cấu hình biến môi trường trên Vercel</span>
            </div>
            <p className="leading-relaxed">
              Để bản triển khai Vercel (<strong>https://tudonghoa-six.vercel.app/</strong>) tự động kết nối mà không cần nhập lại:
            </p>
            <ol className="list-decimal list-inside space-y-1 font-mono text-[11px] text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200">
              <li>Mở Vercel Dashboard &rarr; Chọn dự án <strong>tudonghoa-six</strong></li>
              <li>Vào <strong>Settings</strong> &rarr; <strong>Environment Variables</strong></li>
              <li>Thêm 2 biến: <strong>VITE_SUPABASE_URL</strong> và <strong>VITE_SUPABASE_ANON_KEY</strong></li>
              <li>Bấm <strong>Deployments</strong> &rarr; <strong>Redeploy</strong> bản mới nhất</li>
            </ol>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleTest}
            disabled={isTesting || !url.trim() || !anonKey.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {isTesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
            )}
            <span>{isTesting ? 'Đang kiểm tra...' : 'Kiểm tra kết nối'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!url.trim() || !anonKey.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSaved ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Đã lưu thành công!</span>
                </>
              ) : (
                <>
                  <Server className="w-4 h-4" />
                  <span>Lưu &amp; Đồng bộ ngay</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
