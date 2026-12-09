import { useEffect, useState } from 'react';
import {
  Check,
  Lock,
  LogOut,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { TeamMember } from '../types/workplan';
import { getInitials } from '../utils/rbac';
import { INVALID_PIN_ERROR_MESSAGE, verifyMemberPin } from '../utils/pinAuth';

interface UserSwitchModalProps {
  isOpen: boolean;
  currentUser: TeamMember | null;
  members: TeamMember[];
  onClose: () => void;
  onLogout: () => void;
  onSelectUser: (user: TeamMember) => void;
}

export function UserSwitchModal({
  isOpen,
  currentUser,
  members,
  onClose,
  onLogout,
  onSelectUser,
}: UserSwitchModalProps) {
  const [pendingUser, setPendingUser] = useState<TeamMember | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setPendingUser(null);
    setPassword('');
    setError('');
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

  const handleConfirmSwitch = () => {
    if (!pendingUser) return;
    if (!currentUser?.isAdmin && !verifyMemberPin(pendingUser, password.trim())) {
      setError(INVALID_PIN_ERROR_MESSAGE);
      return;
    }
    onSelectUser(pendingUser);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-switch-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center">
              <Users className="w-4 h-4 text-blue-600" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="user-switch-title"
                className="text-base font-bold text-slate-900"
              >
                Chuyển đổi tài khoản làm việc
              </h2>
              <p className="text-xs text-slate-500">
                Hiện tại: <strong>{currentUser?.name || 'Chưa đăng nhập'}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chuyển tài khoản"
            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3 flex-1">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg">
              {error}
            </div>
          )}

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {members.map((m) => {
              const isCurrent = currentUser?.id === m.id;
              const isSelected = pendingUser?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={Boolean(m.isLocked)}
                  onClick={() => {
                    if (isCurrent) return;
                    if (currentUser?.isAdmin) {
                      onSelectUser(m);
                      onClose();
                    } else {
                      setPendingUser(m);
                      setPassword('');
                      setError('');
                    }
                  }}
                  className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                    m.isLocked
                      ? 'bg-slate-50 opacity-50 cursor-not-allowed'
                      : isCurrent
                      ? 'bg-blue-50/70 cursor-default'
                      : isSelected
                      ? 'bg-blue-50 cursor-pointer'
                      : 'hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                      style={{ backgroundColor: m.avatarColor || '#2563EB' }}
                    >
                      {getInitials(m.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate flex items-center gap-1.5">
                        <span>{m.name}</span>
                        {m.isAdmin && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded">
                            <Shield className="w-2.5 h-2.5" />
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        @{m.username} · {m.role}
                      </div>
                    </div>
                  </div>

                  {m.isLocked ? (
                    <span className="inline-flex items-center gap-1 text-xs text-red-600 font-medium shrink-0">
                      <Lock className="w-3.5 h-3.5" />
                      Đã khóa
                    </span>
                  ) : isCurrent ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      Đang dùng
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-blue-600 shrink-0">
                      Chọn
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {pendingUser && !currentUser?.isAdmin && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
              <label
                htmlFor="switch-user-pwd"
                className="block text-xs font-semibold text-slate-700"
              >
                Nhập mã PIN / mật khẩu cho <strong>{pendingUser.name}</strong>:
              </label>
              <div className="flex gap-2">
                <input
                  id="switch-user-pwd"
                  type="password"
                  inputMode="numeric"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmSwitch();
                  }}
                  placeholder="Nhập mã PIN (mặc định: 1234)..."
                  className="flex-1 h-9 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={handleConfirmSwitch}
                  className="px-4 h-9 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  Xác nhận
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đăng xuất hoàn toàn</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
