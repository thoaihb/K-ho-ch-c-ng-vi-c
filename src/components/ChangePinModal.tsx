import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  X,
} from 'lucide-react';
import { TeamMember } from '../types/workplan';
import {
  DEFAULT_MEMBER_PIN,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  TEAM_MEMBERS_PIN_SQL,
  isUsingDefaultPin,
  validateSelfPinChange,
} from '../utils/pinAuth';

export interface ChangePinActionResult {
  ok: boolean;
  error?: string;
  missingPinColumn?: boolean;
  sqlHelper?: string;
}

interface ChangePinModalProps {
  isOpen: boolean;
  currentUser: TeamMember | null;
  onClose: () => void;
  onSubmitNewPin: (newPin: string) => Promise<ChangePinActionResult>;
}

export function ChangePinModal({
  isOpen,
  currentUser,
  onClose,
  onSubmitNewPin,
}: ChangePinModalProps) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [missingColSql, setMissingColSql] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setShowCurrent(false);
    setShowNew(false);
    setShowConfirm(false);
    setError('');
    setSuccessMsg('');
    setMissingColSql(null);
    setCopiedSql(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen || !currentUser) return null;

  const usingDefault = isUsingDefaultPin(currentUser);

  const handleCopySql = async () => {
    const sqlText = missingColSql || TEAM_MEMBERS_PIN_SQL;
    try {
      await navigator.clipboard.writeText(sqlText);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      setCopiedSql(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const validation = validateSelfPinChange({
      member: currentUser,
      currentPin,
      newPin,
      confirmPin,
    });

    if (!validation.ok || !validation.normalizedPin) {
      setError(validation.error || 'Thông tin mã PIN không hợp lệ.');
      return;
    }

    setIsSaving(true);
    try {
      const result = await onSubmitNewPin(validation.normalizedPin);
      if (!result.ok) {
        setError(
          result.error || 'Không thể lưu mã PIN mới lên Supabase. Vui lòng thử lại.'
        );
        return;
      }

      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setSuccessMsg('Đã cập nhật mã PIN mới và đồng bộ lên Supabase thành công!');
      if (result.missingPinColumn) {
        setMissingColSql(result.sqlHelper || TEAM_MEMBERS_PIN_SQL);
      } else {
        setMissingColSql(null);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-pin-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <KeyRound className="w-4.5 h-4.5 text-blue-600" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="change-pin-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                Đổi mã PIN / Mật khẩu
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Tài khoản: <strong className="text-slate-700">{currentUser.name}</strong> (@{currentUser.username})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng hộp thoại đổi mã PIN"
            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-200/60 rounded-lg cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-red-700 text-xs font-medium rounded-lg px-3.5 py-2.5 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-lg px-3.5 py-2.5 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {missingColSql && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2 text-xs text-amber-900">
              <div className="flex items-start gap-2">
                <Database className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  Mã PIN mới đã được lưu an toàn. Tuy nhiên bảng{' '}
                  <code className="font-mono font-semibold">team_members</code> trên Supabase chưa có cột{' '}
                  <code className="font-mono font-semibold">pin</code>. Hãy chạy lệnh SQL sau 1 lần trong Supabase SQL Editor:
                </p>
              </div>
              <pre className="bg-slate-900 text-emerald-300 text-[11px] font-mono p-2.5 rounded-lg overflow-x-auto select-all whitespace-pre-wrap break-all">
                {missingColSql}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopySql()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Đã sao chép lệnh SQL</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sao chép lệnh SQL</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Field 1: Current PIN */}
          <div>
            <label
              htmlFor="change-pin-current"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Mã PIN hiện tại <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <input
                id="change-pin-current"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                value={currentPin}
                onChange={(e) => {
                  setCurrentPin(e.target.value);
                  if (error) setError('');
                }}
                placeholder={
                  usingDefault
                    ? `Nhập mã PIN hiện tại (mặc định: ${DEFAULT_MEMBER_PIN})`
                    : 'Nhập mã PIN đang sử dụng...'
                }
                className="w-full h-10 pl-3 pr-10 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? 'Ẩn mã PIN hiện tại' : 'Hiện mã PIN hiện tại'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showCurrent ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {usingDefault && (
              <p className="text-[11px] text-slate-500 mt-1">
                Mã PIN mặc định lần đầu là <strong className="font-mono text-slate-700">{DEFAULT_MEMBER_PIN}</strong>.
              </p>
            )}
          </div>

          {/* Field 2: New PIN */}
          <div>
            <label
              htmlFor="change-pin-new"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Mã PIN mới <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <input
                id="change-pin-new"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                maxLength={PIN_MAX_LENGTH}
                value={newPin}
                onChange={(e) => {
                  setNewPin(e.target.value);
                  if (error) setError('');
                }}
                placeholder={`Từ ${PIN_MIN_LENGTH} đến ${PIN_MAX_LENGTH} ký tự số hoặc chữ`}
                className="w-full h-10 pl-3 pr-10 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? 'Ẩn mã PIN mới' : 'Hiện mã PIN mới'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showNew ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Cho phép {PIN_MIN_LENGTH}–{PIN_MAX_LENGTH} ký tự số hoặc chữ cái không dấu (không có khoảng trắng).
            </p>
          </div>

          {/* Field 3: Confirm New PIN */}
          <div>
            <label
              htmlFor="change-pin-confirm"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Xác nhận mã PIN mới <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <input
                id="change-pin-confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                maxLength={PIN_MAX_LENGTH}
                value={confirmPin}
                onChange={(e) => {
                  setConfirmPin(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Nhập lại mã PIN mới để xác nhận..."
                className="w-full h-10 pl-3 pr-10 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={
                  showConfirm
                    ? 'Ẩn xác nhận mã PIN mới'
                    : 'Hiện xác nhận mã PIN mới'
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showConfirm ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="h-10 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl cursor-pointer disabled:opacity-50"
            >
              {successMsg ? 'Đóng' : 'Hủy'}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isSaving ? 'Đang lưu...' : 'Lưu mã PIN mới'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
