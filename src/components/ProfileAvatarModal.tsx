import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Loader2,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { TeamMember } from '../types/workplan';
import {
  isTouchOrSmallViewport,
  uploadMemberAvatarToDrive,
} from '../services/googleDriveWebhook';
import { resolveMemberAvatarUrl } from '../utils/rbac';
import { MemberAvatar } from './MemberAvatar';

interface ProfileAvatarModalProps {
  isOpen: boolean;
  currentUser: TeamMember | null;
  onClose: () => void;
  onSaveAvatar: (avatarUrl: string | undefined) => Promise<boolean>;
}

export const ProfileAvatarModal: React.FC<ProfileAvatarModalProps> = ({
  isOpen,
  currentUser,
  onClose,
  onSaveAvatar,
}) => {
  const [draftAvatarUrl, setDraftAvatarUrl] = useState<string | undefined>(
    undefined
  );
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCameraButton, setShowCameraButton] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen || !currentUser) return;
    setDraftAvatarUrl(resolveMemberAvatarUrl(currentUser));
    setUploadStatus(null);
    setErrorMsg(null);
    setIsUploading(false);
    setIsSaving(false);
  }, [isOpen, currentUser]);

  useEffect(() => {
    const syncViewport = () => setShowCameraButton(isTouchOrSmallViewport());
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  if (!isOpen || !currentUser) return null;

  const currentSavedUrl = resolveMemberAvatarUrl(currentUser);
  const hasChanges = (draftAvatarUrl || '') !== (currentSavedUrl || '');

  const handleUploadFile = async (file?: File) => {
    if (!file) return;
    setErrorMsg(null);
    setIsUploading(true);
    setUploadStatus('Đang nén ảnh (300x300) & tải lên Google Drive...');
    try {
      const uploaded = await uploadMemberAvatarToDrive(file, {
        memberId: currentUser.id,
        memberName: currentUser.name,
        onProgress: (msg) => setUploadStatus(msg),
      });
      setDraftAvatarUrl(uploaded.avatarUrl);
      setUploadStatus(
        'Đã tải ảnh lên Google Drive (AVATARS). Nhấn Lưu để đồng bộ.'
      );
    } catch (err) {
      setUploadStatus(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể tải ảnh đại diện lên Google Drive.'
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void handleUploadFile(file);
    }
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setIsSaving(true);
    try {
      const ok = await onSaveAvatar(draftAvatarUrl);
      if (ok) {
        onClose();
      } else {
        setErrorMsg('Không thể đồng bộ ảnh đại diện lên Supabase.');
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Lỗi khi lưu ảnh đại diện.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-avatar-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="profile-avatar-modal-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                Hồ sơ cá nhân &amp; Ảnh đại diện
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Lưu trực tiếp trên Google Drive (AVATARS) và đồng bộ tức thì
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading || isSaving}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-4">
            <MemberAvatar
              member={{ ...currentUser, avatarUrl: draftAvatarUrl }}
              size="2xl"
              ringClassName="ring-2 ring-slate-200 dark:ring-slate-700"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {currentUser.name}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                @{currentUser.username} ·{' '}
                {currentUser.employeeCode || 'Chưa có mã NV'}
              </div>
              <div className="text-xs font-medium text-blue-600 dark:text-blue-400 truncate">
                {currentUser.isAdmin ? 'Admin · ' : ''}
                {currentUser.role || 'Kỹ sư Tự động hóa'}
              </div>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="user"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isUploading || isSaving}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isUploading ? 'Đang tải...' : 'Tải ảnh đại diện'}</span>
            </button>

            {showCameraButton && (
              <button
                type="button"
                disabled={isUploading || isSaving}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-xl cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Chụp ảnh</span>
              </button>
            )}

            {draftAvatarUrl && (
              <button
                type="button"
                disabled={isUploading || isSaving}
                onClick={() => {
                  setDraftAvatarUrl(undefined);
                  setUploadStatus('Đã gỡ ảnh đại diện (nhấn Lưu để áp dụng).');
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl border border-rose-200 dark:border-rose-900 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Xóa ảnh</span>
              </button>
            )}
          </div>

          {uploadStatus && !errorMsg && (
            <div className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl px-3 py-2">
              {uploadStatus}
            </div>
          )}

          {errorMsg && (
            <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl px-3 py-2">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Email
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 truncate mt-0.5">
                {currentUser.email || '—'}
              </div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Số điện thoại
              </div>
              <div className="font-medium text-slate-700 dark:text-slate-200 truncate mt-0.5">
                {currentUser.phone || '—'}
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading || isSaving}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl cursor-pointer disabled:opacity-50"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isUploading || isSaving || !hasChanges}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{isSaving ? 'Đang lưu...' : 'Lưu ảnh đại diện'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
