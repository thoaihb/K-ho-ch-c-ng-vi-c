import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Keyboard,
  Loader2,
  Lock,
  LogIn,
  Shield,
} from 'lucide-react';
import { TeamMember } from '../types/workplan';
import { getInitials } from '../utils/rbac';
import { isSupabaseConfigured } from '../services/supabaseClient';
import {
  DEFAULT_MEMBER_PIN,
  INVALID_PIN_ERROR_MESSAGE,
  isUsingDefaultPin,
  verifyMemberPin,
} from '../utils/pinAuth';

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
  const defaultMemberId = useMemo(() => {
    const firstUnlocked =
      members.find((m) => m.isAdmin && !m.isLocked) ||
      members.find((m) => !m.isLocked) ||
      members[0];
    return firstUnlocked?.id || '';
  }, [members]);

  const [selectedMemberId, setSelectedMemberId] = useState<string>(defaultMemberId);
  const [pinInput, setPinInput] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPin, setShowPin] = useState(false);
  const [numericKeypad, setNumericKeypad] = useState(true);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [error, setError] = useState('');

  const pinInputRef = useRef<HTMLInputElement | null>(null);

  // Đồng bộ lựa chọn mặc định khi danh sách thành viên tải từ Supabase
  useEffect(() => {
    if (
      members.length > 0 &&
      !members.some((m) => m.id === selectedMemberId)
    ) {
      setSelectedMemberId(defaultMemberId);
    }
  }, [members, selectedMemberId, defaultMemberId]);

  // Luôn tải danh sách tài khoản & mã PIN mới nhất từ Supabase khi mở màn hình Đăng nhập
  useEffect(() => {
    if (!isSupabaseConfigured() || !onRefreshMembers) return;
    void onRefreshMembers().catch(() => {
      // Lỗi kết nối sẽ hiển thị rõ khi người dùng bấm Đăng nhập
    });
  }, []);

  const selectedMember = useMemo(
    () =>
      members.find((m) => m.id === selectedMemberId) ||
      members.find((m) => !m.isLocked) ||
      members[0] ||
      null,
    [members, selectedMemberId]
  );

  const handleSelectMember = (member: TeamMember) => {
    if (member.isLocked) return;
    setSelectedMemberId(member.id);
    setPinInput('');
    setError('');
    window.setTimeout(() => {
      pinInputRef.current?.focus();
    }, 30);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedMember) {
      setError('Vui lòng chọn tài khoản thành viên để đăng nhập.');
      return;
    }

    const enteredPin = pinInput.trim();
    if (!enteredPin) {
      setError('Vui lòng nhập mã PIN / mật khẩu để tiếp tục.');
      pinInputRef.current?.focus();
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

      const matched =
        latestMembers.find((m) => m.id === selectedMember.id) ||
        latestMembers.find(
          (m) =>
            m.username?.toLowerCase() === selectedMember.username?.toLowerCase()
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

      if (!verifyMemberPin(matched, enteredPin)) {
        setError(INVALID_PIN_ERROR_MESSAGE);
        pinInputRef.current?.focus();
        pinInputRef.current?.select();
        return;
      }

      setError('');
      onLogin(matched, rememberMe);
    } finally {
      setIsAuthenticating(false);
    }
  };

  const showDefaultPinHint = !selectedMember || isUsingDefaultPin(selectedMember);

  return (
    <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-[#0F172A] px-6 py-5 border-b border-slate-800 text-center">
          <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center mx-auto mb-2.5">
            <Cpu className="w-6 h-6 text-cyan-400" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-extrabold tracking-wider text-white uppercase">
            TỰ ĐỘNG HOÁ
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            AUTO 1 · Chọn tài khoản và nhập mã PIN để truy cập hệ thống
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 sm:p-6 space-y-4">
          {/* Bước 1: Chọn tài khoản thành viên */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                1. Chọn tài khoản thành viên
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                {members.length} thành viên
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Danh sách tài khoản thành viên"
              className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-0.5"
            >
              {members.map((member) => {
                const isSelected = selectedMember?.id === member.id;
                const locked = Boolean(member.isLocked);
                return (
                  <button
                    key={member.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={locked}
                    onClick={() => handleSelectMember(member)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-blue-50/90 border-blue-500 ring-2 ring-blue-500/20 shadow-2xs'
                        : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100/90 hover:border-slate-300'
                    }`}
                  >
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.name}
                        className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <span
                        className="w-9 h-9 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0 shadow-2xs"
                        style={{ backgroundColor: member.avatarColor || '#2563EB' }}
                      >
                        {getInitials(member.name)}
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className={`text-xs font-semibold truncate ${
                            isSelected ? 'text-blue-950' : 'text-slate-900'
                          }`}
                        >
                          {member.name}
                        </span>
                        {member.isAdmin && (
                          <Shield
                            className="w-3 h-3 text-amber-600 shrink-0"
                            aria-label="Admin"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {locked ? 'Tài khoản đang bị khóa' : member.role}
                      </p>
                    </div>

                    {locked ? (
                      <Lock className="w-3.5 h-3.5 text-red-500 shrink-0" aria-hidden="true" />
                    ) : isSelected ? (
                      <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" aria-hidden="true" />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bước 2: Nhập Mã PIN / Mật khẩu */}
          {selectedMember && (
            <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="login-pin-input"
                  className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                  <span>
                    2. Mã PIN / Mật khẩu cho{' '}
                    <strong className="text-blue-700">{selectedMember.name}</strong>
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setNumericKeypad((prev) => !prev);
                    pinInputRef.current?.focus();
                  }}
                  title={
                    numericKeypad
                      ? 'Đang dùng bàn phím số (123). Bấm để chuyển bàn phím chữ'
                      : 'Đang dùng bàn phím chữ (ABC). Bấm để chuyển bàn phím số'
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <Keyboard className="w-3 h-3 text-slate-500" aria-hidden="true" />
                  <span>{numericKeypad ? '123' : 'ABC'}</span>
                </button>
              </div>

              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  ref={pinInputRef}
                  id="login-pin-input"
                  type={showPin ? 'text' : 'password'}
                  inputMode={numericKeypad ? 'numeric' : 'text'}
                  autoComplete="current-password"
                  maxLength={16}
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Nhập mã PIN (4–6 số) hoặc mật khẩu..."
                  className="w-full h-11 pl-9 pr-11 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  aria-label={showPin ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                >
                  {showPin ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              <p className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
                <span>
                  {showDefaultPinHint ? (
                    <>
                      Mã PIN mặc định lần đầu:{' '}
                      <strong className="font-mono text-slate-700">
                        {DEFAULT_MEMBER_PIN}
                      </strong>
                    </>
                  ) : (
                    <>
                      Mã PIN mặc định lần đầu:{' '}
                      <span className="font-mono">{DEFAULT_MEMBER_PIN}</span> (nếu chưa đổi)
                    </>
                  )}
                </span>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  @{selectedMember.username}
                </span>
              </p>

              {error && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-lg px-3 py-2 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between text-xs pt-0.5">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Ghi nhớ phiên đăng nhập trên thiết bị này</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isAuthenticating || !selectedMember}
            className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-xl transition-colors shadow-xs cursor-pointer disabled:opacity-60"
          >
            {isAuthenticating ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogIn className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isAuthenticating ? 'Đang xác thực mã PIN...' : 'Đăng nhập'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
