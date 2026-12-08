import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  Cpu,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Shield,
  User as UserIcon,
} from 'lucide-react';
import { TeamMember } from '../types/workplan';
import { getInitials } from '../utils/rbac';
import { isSupabaseConfigured } from '../services/supabaseClient';

interface LoginViewProps {
  members: TeamMember[];
  onRefreshMembers?: () => Promise<TeamMember[]>;
  onLogin: (user: TeamMember, rememberMe: boolean) => void;
}

export function LoginView({
  members,
  onRefreshMembers,
  onLogin,
}: LoginViewProps) {
  const [usernameInput, setUsernameInput] = useState(
    members.find((m) => m.isAdmin)?.username || members[0]?.username || 'admin'
  );
  const [passwordInput, setPasswordInput] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [error, setError] = useState('');

  // Luôn tải danh sách tài khoản & mật khẩu mới nhất từ Supabase khi mở màn hình Đăng nhập
  useEffect(() => {
    if (!isSupabaseConfigured() || !onRefreshMembers) return;
    void onRefreshMembers().catch(() => {
      // Lỗi kết nối sẽ hiển thị rõ khi người dùng bấm Đăng nhập
    });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const query = usernameInput.trim().toLowerCase();
    if (!query) {
      setError('Vui lòng nhập tên đăng nhập hoặc email.');
      return;
    }

    setError('');
    setIsAuthenticating(true);
    try {
      let latestMembers = members;
      if (isSupabaseConfigured() && onRefreshMembers) {
        try {
          const remoteMembers = await onRefreshMembers();
          if (remoteMembers.length > 0) {
            latestMembers = remoteMembers;
          }
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải danh sách tài khoản từ Supabase để xác thực.'
          );
          return;
        }
      }

      const matched = latestMembers.find(
        (m) =>
          m.username?.toLowerCase() === query ||
          m.email?.toLowerCase() === query ||
          m.name.trim().toLowerCase() === query
      );

      if (!matched) {
        setError('Không tìm thấy tài khoản phù hợp trong nhóm.');
        return;
      }

      if (matched.isLocked) {
        setError(
          `Tài khoản "${matched.name}" đang bị khóa. Vui lòng liên hệ Quản trị viên.`
        );
        return;
      }

      const expectedPassword = matched.password || '123';
      if (passwordInput !== expectedPassword) {
        setError('Mật khẩu không chính xác. Vui lòng thử lại.');
        return;
      }

      setError('');
      onLogin(matched, rememberMe);
    } finally {
      setIsAuthenticating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
        <div className="bg-[#0F172A] px-6 py-6 border-b border-slate-800 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center mx-auto mb-3">
            <Cpu className="w-6 h-6 text-cyan-400" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-extrabold tracking-wider text-white uppercase">
            TỰ ĐỘNG HOÁ
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Hệ thống quản lý kế hoạch công việc, vật tư, tăng ca &amp; sự cố
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-red-800 text-xs rounded-lg px-3.5 py-2.5 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Tên đăng nhập (Username)
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="Ví dụ: admin hoặc bang.nguyen"
                className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Mật khẩu
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Nhập mật khẩu tài khoản..."
                className="w-full h-10 pl-9 pr-10 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Ghi nhớ phiên đăng nhập</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isAuthenticating}
            className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors shadow-xs cursor-pointer disabled:opacity-60"
          >
            {isAuthenticating ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogIn className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isAuthenticating
                ? 'Đang xác thực tài khoản...'
                : 'Đăng nhập hệ thống'}
            </span>
          </button>

          {members.length > 0 && (
            <div className="pt-3 border-t border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500 mb-2">
                Chọn nhanh tài khoản để điền tên đăng nhập:
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={Boolean(m.isLocked)}
                    onClick={() => {
                      setUsernameInput(m.username);
                      setError('');
                    }}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      usernameInput.toLowerCase() === m.username?.toLowerCase()
                        ? 'bg-blue-50 border-blue-400 text-blue-900 font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full text-[9px] font-bold text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: m.avatarColor || '#2563EB' }}
                    >
                      {getInitials(m.name)}
                    </span>
                    <span className="truncate max-w-[115px]">{m.name}</span>
                    {m.isAdmin && (
                      <Shield className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
