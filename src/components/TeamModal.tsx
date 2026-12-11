import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  MAX_TEAM_MEMBERS,
  ModuleKey,
  PermissionAction,
  TeamMember,
  UserPermissions,
} from '../types/workplan';
import {
  ACTION_NAMES,
  MODULE_KEYS,
  MODULE_NAMES,
  getDefaultAdminPermissions,
  getDefaultMemberPermissions,
  getPermissionsPreset,
  isUserAdmin,
  moduleSupportsAssignAssignee,
} from '../utils/rbac';
import { addTeamMember } from '../utils/workplan';
import {
  DEFAULT_MEMBER_PIN,
  TEAM_MEMBERS_PIN_SQL,
  resolveEffectiveMemberPin,
  validateNewPinFormat,
} from '../utils/pinAuth';
import { uploadMemberAvatarToDrive } from '../services/googleDriveWebhook';
import { ChangePinActionResult } from './ChangePinModal';
import { MemberAvatar } from './MemberAvatar';

interface TeamModalProps {
  isOpen: boolean;
  currentUser?: TeamMember | null;
  members: TeamMember[];
  onClose: () => void;
  onUpdateMembers: (
    nextMembers: TeamMember[],
    logInfo?: { action: 'create' | 'update' | 'delete'; details: string }
  ) => Promise<boolean> | void;
  onUpdateMemberAvatar?: (
    memberId: string,
    nextAvatarUrl: string | undefined
  ) => Promise<boolean>;
  onUpdatePassword?: (
    member: TeamMember,
    newPassword: string
  ) => Promise<boolean>;
  onUpdatePin?: (
    member: TeamMember,
    newPin: string
  ) => Promise<ChangePinActionResult>;
}

type ModalTab = 'accounts' | 'permissions';

export function TeamModal({
  isOpen,
  currentUser,
  members,
  onClose,
  onUpdateMembers,
  onUpdateMemberAvatar,
  onUpdatePassword,
  onUpdatePin,
}: TeamModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('accounts');

  // Add Account form state
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState(DEFAULT_MEMBER_PIN);
  const [newIsAdmin, setNewIsAdmin] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [missingPinSql, setMissingPinSql] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  // Edit Account state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editUsername, setEditUsername] = useState('');

  // Password visibility map (memberId -> boolean)
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});

  // Reset PIN state
  const [resetPwdMemberId, setResetPwdMemberId] = useState<string | null>(null);
  const [newCustomPwd, setNewCustomPwd] = useState('');
  const [showNewCustomPwd, setShowNewCustomPwd] = useState(false);
  const [isSavingPwd, setIsSavingPwd] = useState(false);
  const [uploadingAvatarMemberId, setUploadingAvatarMemberId] = useState<string | null>(null);

  // Selected member for permissions matrix tab
  const [selectedPermMemberId, setSelectedPermMemberId] = useState<string>(
    members.find((m) => !m.isAdmin)?.id || members[0]?.id || ''
  );

  const selectedPermMember = useMemo(
    () =>
      members.find((m) => m.id === selectedPermMemberId) ||
      members[0] ||
      null,
    [members, selectedPermMemberId]
  );

  if (!isOpen) return null;

  const isAtLimit = members.length >= MAX_TEAM_MEMBERS;
  const isAdmin = currentUser ? isUserAdmin(currentUser) : true;

  const togglePasswordVisibility = (id: string) => {
    setVisiblePasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(missingPinSql || TEAM_MEMBERS_PIN_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      setCopiedSql(false);
    }
  };

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      setError('Chỉ Quản trị viên (Admin) mới có quyền thêm tài khoản.');
      return;
    }

    const initialPin = newPassword.trim() || DEFAULT_MEMBER_PIN;
    const pinCheck = validateNewPinFormat(initialPin);
    if (!pinCheck.ok || !pinCheck.normalizedPin) {
      setError(pinCheck.error || 'Mã PIN khởi tạo phải từ 4 đến 8 ký tự.');
      return;
    }

    const res = addTeamMember(
      members,
      newName,
      newRole,
      undefined,
      {
        username: newUsername.trim(),
        pin: pinCheck.normalizedPin,
        password: pinCheck.normalizedPin,
        isAdmin: newIsAdmin,
      }
    );

    if (!res.ok) {
      setError(res.error ?? 'Không thể thêm thành viên.');
      return;
    }

    onUpdateMembers(res.members, {
      action: 'create',
      details: `Thêm tài khoản mới: "${newName.trim()}" (@${newUsername.trim() || 'auto'}) - Vai trò: ${newRole.trim()} (${newIsAdmin ? 'Admin' : 'Thành viên'})`,
    });

    setNewName('');
    setNewRole('');
    setNewUsername('');
    setNewPassword(DEFAULT_MEMBER_PIN);
    setNewIsAdmin(false);
    setError('');
  };

  const handleStartEdit = (member: TeamMember) => {
    setEditingId(member.id);
    setEditName(member.name);
    setEditRole(member.role);
    setEditUsername(member.username);
    setError('');
  };

  const handleSaveEdit = (id: string) => {
    const trimmedName = editName.trim();
    const trimmedUsername = editUsername.trim().toLowerCase();
    if (!trimmedName) {
      setError('Tên thành viên không được để trống.');
      return;
    }
    if (!trimmedUsername) {
      setError('Tên đăng nhập không được để trống.');
      return;
    }

    const dupName = members.some(
      (m) =>
        m.id !== id && m.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (dupName) {
      setError('Tên thành viên bị trùng với người khác trong nhóm.');
      return;
    }

    const dupUser = members.some(
      (m) =>
        m.id !== id &&
        (m.username || '').trim().toLowerCase() === trimmedUsername
    );
    if (dupUser) {
      setError('Tên đăng nhập bị trùng với tài khoản khác.');
      return;
    }

    const updated = members.map((m) =>
      m.id === id
        ? {
            ...m,
            name: trimmedName,
            role: editRole.trim() || 'Kỹ sư Tự động hóa',
            username: trimmedUsername,
          }
        : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `Chỉnh sửa thông tin tài khoản "${trimmedName}" (@${trimmedUsername}) - Vai trò: ${editRole.trim()}`,
    });

    setEditingId(null);
    setError('');
  };

  const handleQuickAvatarChange = async (
    member: TeamMember,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setSuccessMsg('');
    setUploadingAvatarMemberId(member.id);
    try {
      const uploaded = await uploadMemberAvatarToDrive(file, {
        memberId: member.id,
        memberName: member.name,
      });
      if (onUpdateMemberAvatar) {
        const ok = await onUpdateMemberAvatar(member.id, uploaded.avatarUrl);
        if (!ok) {
          setError('Không thể đồng bộ ảnh đại diện mới lên Supabase.');
          return;
        }
      } else {
        const updated = members.map((m) =>
          m.id === member.id
            ? { ...m, avatarUrl: uploaded.avatarUrl, updatedAt: new Date().toISOString() }
            : m
        );
        await onUpdateMembers(updated, {
          action: 'update',
          details: `Cập nhật ảnh đại diện thành viên ${member.name} lên Google Drive (AVATARS)`,
        });
      }
      setSuccessMsg(
        `Đã cập nhật ảnh đại diện cho ${member.name} lên Google Drive (AVATARS) & đồng bộ Supabase.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải ảnh đại diện lên Google Drive.'
      );
    } finally {
      setUploadingAvatarMemberId(null);
    }
  };

  const handleToggleLock = (member: TeamMember) => {
    if (!isAdmin) return;
    if (currentUser?.id && member.id === currentUser.id) {
      setError('Bạn không thể tự khóa tài khoản đang đăng nhập của chính mình.');
      return;
    }

    const willLock = !member.isLocked;
    const updated = members.map((m) =>
      m.id === member.id ? { ...m, isLocked: willLock } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `${willLock ? 'Khóa' : 'Mở khóa'} tài khoản người dùng: "${member.name}" (@${member.username})`,
    });
    setError('');
  };

  const handleSaveResetPassword = async (id: string, overridePin?: string) => {
    const rawCandidate = overridePin !== undefined ? overridePin : newCustomPwd;
    const pinCheck = validateNewPinFormat(rawCandidate);
    if (!pinCheck.ok || !pinCheck.normalizedPin) {
      setError(pinCheck.error || 'Mã PIN mới phải có từ 4 đến 8 ký tự số/chữ.');
      return;
    }
    const trimmedPin = pinCheck.normalizedPin;

    const target = members.find((m) => m.id === id);
    if (!target) return;

    setIsSavingPwd(true);
    setError('');
    setSuccessMsg('');
    setMissingPinSql(null);
    try {
      let ok = true;
      let missingColSql: string | undefined;
      if (onUpdatePin) {
        const res = await onUpdatePin(target, trimmedPin);
        ok = res.ok;
        if (res.missingPinColumn) {
          missingColSql = res.sqlHelper || TEAM_MEMBERS_PIN_SQL;
        }
        if (!ok && res.error) {
          setError(res.error);
          return;
        }
      } else if (onUpdatePassword) {
        ok = await onUpdatePassword(target, trimmedPin);
      } else {
        const updated = members.map((m) =>
          m.id === id
            ? {
                ...m,
                pin: trimmedPin,
                password: trimmedPin,
                hasCustomPin: true,
                updatedAt: new Date().toISOString(),
              }
            : m
        );
        const res = await onUpdateMembers(updated, {
          action: 'update',
          details: `Quản trị viên đã đặt lại mã PIN đăng nhập cho "${target.name}" (@${target.username})`,
        });
        ok = res !== false;
      }

      if (!ok) {
        setError('Không thể lưu mã PIN mới lên Supabase. Vui lòng thử lại.');
        return;
      }

      setResetPwdMemberId(null);
      setNewCustomPwd('');
      setShowNewCustomPwd(false);
      if (missingColSql) {
        setMissingPinSql(missingColSql);
      }
      setSuccessMsg(
        trimmedPin === DEFAULT_MEMBER_PIN
          ? `Đã đặt lại mã PIN mặc định (${DEFAULT_MEMBER_PIN}) cho "${target.name}" và đồng bộ lên Supabase!`
          : `Đã cấp mã PIN mới cho "${target.name}" và đồng bộ lên Supabase!`
      );
      window.setTimeout(() => setSuccessMsg(''), 5000);
    } finally {
      setIsSavingPwd(false);
    }
  };

  const handleDeleteMember = (member: TeamMember) => {
    if (!isAdmin) {
      setError('Chỉ Quản trị viên mới có quyền xóa tài khoản.');
      return;
    }
    if (members.length <= 1) {
      setError('Hệ thống cần có ít nhất 1 tài khoản.');
      return;
    }
    if (currentUser?.id && member.id === currentUser.id) {
      setError('Bạn không thể xóa tài khoản hiện đang đăng nhập.');
      return;
    }
    if (member.isAdmin && members.filter((m) => m.isAdmin).length <= 1) {
      setError('Không thể xóa Quản trị viên (Admin) duy nhất của hệ thống.');
      return;
    }

    onUpdateMembers(
      members.filter((m) => m.id !== member.id),
      {
        action: 'delete',
        details: `Xóa tài khoản thành viên: "${member.name}" (@${member.username})`,
      }
    );
    setError('');
  };

  // Permission Matrix toggles
  const handleTogglePermission = (
    memberId: string,
    module: ModuleKey,
    action: PermissionAction
  ) => {
    if (!isAdmin) return;
    const target = members.find((m) => m.id === memberId);
    if (!target || target.isAdmin) return; // Admin has all permissions automatically

    if (
      action === 'assign_assignee' &&
      !moduleSupportsAssignAssignee(module)
    ) {
      return;
    }

    const currentPerms =
      target.permissions || getDefaultMemberPermissions();
    const currentModulePerm =
      currentPerms[module] || getDefaultMemberPermissions()[module];
    const nextVal = !currentModulePerm[action];

    const nextPerms: Partial<UserPermissions> = {
      ...currentPerms,
      [module]: {
        ...currentModulePerm,
        [action]: nextVal,
      },
    };

    const updated = members.map((m) =>
      m.id === memberId ? { ...m, permissions: nextPerms } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `Cập nhật quyền của "${target.name}" (@${target.username}): ${MODULE_NAMES[module]} -> ${ACTION_NAMES[action]}: ${nextVal ? 'Cho phép' : 'Chặn'}`,
    });
  };

  const handleApplyPreset = (
    memberId: string,
    preset: 'readonly' | 'standard' | 'lead'
  ) => {
    if (!isAdmin) return;
    const target = members.find((m) => m.id === memberId);
    if (!target || target.isAdmin) return;

    let nextPerms: UserPermissions;
    let presetLabel = '';

    if (preset === 'readonly') {
      presetLabel = 'Chỉ xem (Read-only)';
      nextPerms = getPermissionsPreset('readonly');
    } else if (preset === 'lead') {
      presetLabel = 'Trưởng module (Toàn quyền tác nghiệp)';
      nextPerms = {
        ...getDefaultAdminPermissions(),
        settings: { view: false, create: false, update: false, assign_assignee: false, delete: false, export: false, add: false, edit: false },
      };
    } else {
      presetLabel = 'Kỹ sư tiêu chuẩn';
      nextPerms = getDefaultMemberPermissions();
    }

    const updated = members.map((m) =>
      m.id === memberId ? { ...m, permissions: nextPerms } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `Áp dụng mẫu phân quyền "${presetLabel}" cho "${target.name}" (@${target.username})`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="team-modal-title"
                className="text-base font-bold text-slate-900 flex items-center gap-2"
              >
                <span>Quản lý Tài khoản &amp; Phân quyền (RBAC)</span>
                {isAdmin ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                    <Shield className="w-3 h-3" aria-hidden="true" />
                    Admin
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                    Chế độ xem
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAdmin
                  ? `Quản lý ${members.length}/${MAX_TEAM_MEMBERS} tài khoản, mật khẩu và ma trận phân quyền chi tiết từng module.`
                  : 'Xem danh sách thành viên nhóm và phân công chuyên môn.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng quản lý nhóm"
            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="px-6 border-b border-slate-200 bg-slate-50/50 flex gap-4 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('accounts')}
            className={`py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === 'accounts'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" aria-hidden="true" />
            <span>Tài khoản &amp; Người dùng ({members.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('permissions')}
            className={`py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === 'permissions'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Shield className="w-4 h-4" aria-hidden="true" />
            <span>Ma trận Phân quyền (RBAC)</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {successMsg && (
            <div
              role="status"
              className="bg-emerald-50 border border-emerald-300 text-xs font-semibold text-emerald-800 px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-2"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{successMsg}</span>
              </span>
              <button
                type="button"
                onClick={() => setSuccessMsg('')}
                className="text-emerald-600 hover:text-emerald-800 cursor-pointer font-bold"
              >
                ×
              </button>
            </div>
          )}

          {missingPinSql && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2 text-xs text-amber-900">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Database className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <p>
                    Bảng <code className="font-mono font-semibold">team_members</code> trên Supabase chưa có cột{' '}
                    <code className="font-mono font-semibold">pin</code> (mã PIN vẫn đã được lưu an toàn qua trường dự phòng). Hãy chạy lệnh SQL sau 1 lần trên Supabase:
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMissingPinSql(null)}
                  className="text-amber-700 hover:text-amber-900 font-bold cursor-pointer"
                  aria-label="Đóng thông báo SQL"
                >
                  ×
                </button>
              </div>
              <pre className="bg-slate-900 text-emerald-300 text-[11px] font-mono p-2 rounded-md overflow-x-auto select-all whitespace-pre-wrap break-all">
                {missingPinSql}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopySql()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Đã sao chép SQL</span>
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

          {error && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-xs text-red-700 px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-2"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError('')}
                className="text-red-500 hover:text-red-700 cursor-pointer font-bold"
              >
                ×
              </button>
            </div>
          )}

          {/* TAB 1: ACCOUNTS */}
          {activeTab === 'accounts' && (
            <div className="space-y-5">
              {/* Add form (Admin only) */}
              {isAdmin && (
                <form
                  onSubmit={handleAdd}
                  className="bg-slate-50/70 border border-slate-200 rounded-lg p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      + Thêm tài khoản mới
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      Còn lại: {MAX_TEAM_MEMBERS - members.length}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div>
                      <label
                        htmlFor="new-member-name"
                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                      >
                        Họ và tên <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="new-member-name"
                        type="text"
                        placeholder="Ví dụ: Hoàng Tuấn Kiệt"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        disabled={isAtLimit}
                        className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="new-member-role"
                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                      >
                        Vai trò chuyên môn
                      </label>
                      <input
                        id="new-member-role"
                        type="text"
                        placeholder="Ví dụ: Kỹ sư PLC / SCADA"
                        value={newRole}
                        onChange={(e) => setNewRole(e.target.value)}
                        disabled={isAtLimit}
                        className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="new-member-username"
                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                      >
                        Tên đăng nhập (Username)
                      </label>
                      <input
                        id="new-member-username"
                        type="text"
                        placeholder="Ví dụ: kiet.hoang"
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        disabled={isAtLimit}
                        className="w-full h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="new-member-pwd"
                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                      >
                        Mã PIN khởi tạo (4–8 ký tự)
                      </label>
                      <input
                        id="new-member-pwd"
                        type="text"
                        maxLength={8}
                        placeholder={`Mặc định: ${DEFAULT_MEMBER_PIN}`}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        disabled={isAtLimit}
                        className="w-full h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={newIsAdmin}
                        onChange={(e) => setNewIsAdmin(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="font-semibold text-slate-800">
                        Cấp quyền Quản trị viên (Admin Toàn quyền)
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={isAtLimit}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tạo tài khoản</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Members List */}
              <div className="border border-slate-200 rounded-lg overflow-hidden divide-y divide-slate-100">
                <div className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-600 grid grid-cols-12 gap-2 items-center">
                  <span className="col-span-4 sm:col-span-3">Thành viên &amp; Vai trò</span>
                  <span className="col-span-3 sm:col-span-2">Tên đăng nhập</span>
                  <span className="col-span-3 sm:col-span-3">Mã PIN / Mật khẩu</span>
                  <span className="col-span-2 sm:col-span-2 text-center">Trạng thái</span>
                  <span className="hidden sm:block sm:col-span-2 text-right">Thao tác</span>
                </div>

                {members.map((member) => {
                  const isEditing = editingId === member.id;
                  const isResettingPwd = resetPwdMemberId === member.id;
                  const showPwd = visiblePasswords[member.id];
                  const isCurrent = currentUser?.id === member.id;
                  const canEditMemberAvatar = isAdmin || isCurrent;
                  const isUploadingThisAvatar = uploadingAvatarMemberId === member.id;

                  return (
                    <div
                      key={member.id}
                      className={`px-4 py-3 grid grid-cols-12 gap-2 items-center hover:bg-slate-50/60 transition-colors ${
                        member.isLocked ? 'bg-red-50/20' : ''
                      }`}
                    >
                      {/* Name & Role */}
                      <div className="col-span-4 sm:col-span-3 flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0 group">
                          <MemberAvatar
                            member={member}
                            size="md"
                            ringClassName="ring-1 ring-slate-200"
                          />
                          {canEditMemberAvatar && (
                            <label
                              title={`Đổi ảnh đại diện của ${member.name} (Google Drive AVATARS)`}
                              className="absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full bg-white border border-slate-300 shadow-xs flex items-center justify-center text-slate-600 hover:text-blue-600 hover:border-blue-400 cursor-pointer transition-colors"
                            >
                              {isUploadingThisAvatar ? (
                                <Loader2 className="w-2.5 h-2.5 animate-spin text-blue-600" aria-hidden="true" />
                              ) : (
                                <Camera className="w-2.5 h-2.5" aria-hidden="true" />
                              )}
                              <input
                                type="file"
                                accept="image/*"
                                disabled={Boolean(uploadingAvatarMemberId)}
                                onChange={(e) => void handleQuickAvatarChange(member, e)}
                                className="hidden"
                              />
                            </label>
                          )}
                        </div>
                        {isEditing ? (
                          <div className="min-w-0 space-y-1">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="h-7 px-2 text-xs border border-slate-300 rounded w-full"
                            />
                            <input
                              type="text"
                              value={editRole}
                              onChange={(e) => setEditRole(e.target.value)}
                              className="h-7 px-2 text-xs border border-slate-300 rounded w-full"
                            />
                          </div>
                        ) : (
                          <div className="min-w-0">
                            <div className="font-semibold text-xs text-slate-900 truncate flex items-center gap-1.5">
                              <span>{member.name}</span>
                              {isCurrent && (
                                <span className="text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1 rounded">
                                  Tôi
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {member.role}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Username */}
                      <div className="col-span-3 sm:col-span-2 font-mono text-xs text-slate-700 min-w-0">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editUsername}
                            onChange={(e) => setEditUsername(e.target.value)}
                            className="h-7 px-2 text-xs border border-slate-300 rounded w-full"
                          />
                        ) : (
                          <span className="truncate block">@{member.username}</span>
                        )}
                      </div>

                      {/* PIN / Password (Admin Reset PIN) */}
                      <div className="col-span-3 sm:col-span-3">
                        {isResettingPwd ? (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <div className="relative">
                                <input
                                  type={showNewCustomPwd ? 'text' : 'password'}
                                  inputMode="numeric"
                                  maxLength={8}
                                  placeholder="PIN mới (4–8 ký tự)..."
                                  value={newCustomPwd}
                                  onChange={(e) => setNewCustomPwd(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleSaveResetPassword(member.id);
                                    } else if (e.key === 'Escape') {
                                      setResetPwdMemberId(null);
                                      setNewCustomPwd('');
                                      setShowNewCustomPwd(false);
                                    }
                                  }}
                                  autoFocus
                                  className="h-7 pl-2 pr-6 text-xs border border-emerald-400 rounded w-32 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowNewCustomPwd((prev) => !prev)}
                                  className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  aria-label={showNewCustomPwd ? 'Ẩn mã PIN' : 'Xem trước mã PIN'}
                                  title={showNewCustomPwd ? 'Ẩn mã PIN' : 'Xem trước mã PIN'}
                                >
                                  {showNewCustomPwd ? (
                                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                              <button
                                type="button"
                                disabled={isSavingPwd}
                                onClick={() => void handleSaveResetPassword(member.id)}
                                className="h-7 px-2 bg-emerald-600 text-white rounded hover:bg-emerald-700 cursor-pointer inline-flex items-center gap-1 text-[11px] font-semibold disabled:opacity-60"
                                title="Lưu mã PIN mới lên Supabase"
                              >
                                {isSavingPwd ? (
                                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                )}
                                <span>Lưu PIN</span>
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isSavingPwd}
                                onClick={() =>
                                  void handleSaveResetPassword(
                                    member.id,
                                    DEFAULT_MEMBER_PIN
                                  )
                                }
                                className="h-6 px-2 text-[10px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                title={`Đặt lại về mã PIN mặc định ${DEFAULT_MEMBER_PIN}`}
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                <span>Về mặc định ({DEFAULT_MEMBER_PIN})</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSavingPwd}
                                onClick={() => {
                                  setResetPwdMemberId(null);
                                  setNewCustomPwd('');
                                  setShowNewCustomPwd(false);
                                }}
                                className="h-6 px-2 text-[10px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-700">
                            {isAdmin ? (
                              <>
                                <span className="font-semibold select-all">
                                  {showPwd
                                    ? resolveEffectiveMemberPin(member)
                                    : '••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => togglePasswordVisibility(member.id)}
                                  className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                                  aria-label={
                                    showPwd
                                      ? `Ẩn mã PIN của ${member.name}`
                                      : `Hiển thị mã PIN của ${member.name}`
                                  }
                                  title={showPwd ? 'Ẩn mã PIN' : 'Hiển thị mã PIN'}
                                >
                                  {showPwd ? (
                                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetPwdMemberId(member.id);
                                    setNewCustomPwd('');
                                    setShowNewCustomPwd(false);
                                    setError('');
                                  }}
                                  aria-label={`Đặt lại PIN cho ${member.name}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-sans font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <KeyRound className="w-3 h-3" aria-hidden="true" />
                                  <span>Đặt lại PIN</span>
                                </button>
                              </>
                            ) : (
                              <span className="text-slate-400">••••</span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Role & Locked Status */}
                      <div className="col-span-2 sm:col-span-2 flex flex-col items-center gap-1">
                        {member.isAdmin ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-50 text-amber-800 border border-amber-200">
                            <Shield className="w-3 h-3" aria-hidden="true" />
                            Admin
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 text-slate-700 border border-slate-200">
                            Thành viên
                          </span>
                        )}

                        {member.isLocked ? (
                          <span className="text-[10px] text-red-700 font-semibold flex items-center gap-0.5">
                            <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                            Đã khóa
                          </span>
                        ) : (
                          <span className="text-[10px] text-emerald-700 flex items-center gap-0.5">
                            <UserCheck className="w-2.5 h-2.5" aria-hidden="true" />
                            Hoạt động
                          </span>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="col-span-12 sm:col-span-2 flex items-center justify-end gap-1">
                        {isAdmin ? (
                          <>
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSaveEdit(member.id)}
                                  className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                                  title="Lưu thay đổi"
                                >
                                  <Check className="w-4 h-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="p-1 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
                                  title="Hủy sửa"
                                >
                                  <X className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </>
                            ) : (
                              <>
                                {/* Lock/Unlock button */}
                                <button
                                  type="button"
                                  onClick={() => handleToggleLock(member)}
                                  disabled={Boolean(currentUser?.id && member.id === currentUser.id)}
                                  className={`p-1.5 rounded cursor-pointer disabled:opacity-40 ${
                                    member.isLocked
                                      ? 'text-red-700 hover:bg-red-50'
                                      : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                                  }`}
                                  title={
                                    member.isLocked
                                      ? 'Mở khóa tài khoản'
                                      : 'Khóa tài khoản'
                                  }
                                >
                                  {member.isLocked ? (
                                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(member)}
                                  className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                                  title="Sửa thông tin"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteMember(member)}
                                  disabled={
                                    Boolean(currentUser?.id && member.id === currentUser.id) ||
                                    (member.isAdmin &&
                                      members.filter((m) => m.isAdmin).length <= 1)
                                  }
                                  className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer disabled:opacity-30"
                                  title="Xóa tài khoản"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </>
                            )}
                          </>
                        ) : (
                          <span className="text-xs text-slate-400 italic">
                            Chỉ xem
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: RBAC PERMISSION MATRIX */}
          {activeTab === 'permissions' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="perm-member-select"
                    className="text-xs font-semibold text-slate-700 whitespace-nowrap"
                  >
                    Cấu hình quyền cho thành viên:
                  </label>
                  <select
                    id="perm-member-select"
                    value={selectedPermMemberId}
                    onChange={(e) => setSelectedPermMemberId(e.target.value)}
                    className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 font-semibold focus:outline-none focus:ring-1 focus:ring-blue-600"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} (@{m.username}) {m.isAdmin ? '— [Admin Toàn quyền]' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {isAdmin && selectedPermMember && !selectedPermMember.isAdmin && (
                  <div className="flex items-center gap-1.5 text-xs shrink-0">
                    <span className="text-slate-500 text-[11px] font-medium">Mẫu nhanh:</span>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset(selectedPermMember.id, 'readonly')}
                      className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                    >
                      Chỉ xem
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset(selectedPermMember.id, 'standard')}
                      className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer"
                    >
                      Kỹ sư chuẩn
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset(selectedPermMember.id, 'lead')}
                      className="px-2 py-1 text-[11px] font-medium text-purple-700 bg-purple-50 border border-purple-200 rounded hover:bg-purple-100 cursor-pointer"
                    >
                      Trưởng module
                    </button>
                  </div>
                )}
              </div>

              {selectedPermMember?.isAdmin ? (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-xs text-amber-800 space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-sm">
                    <Shield className="w-4 h-4 text-amber-700" aria-hidden="true" />
                    Tài khoản Quản trị viên cấp cao (Admin)
                  </p>
                  <p>
                    Tài khoản này có <strong>Toàn quyền (Full Access)</strong>: Xem, Thêm, Sửa, Xóa trên tất cả các Module và phê duyệt phân công công việc. Không bị giới hạn quyền.
                  </p>
                </div>
              ) : selectedPermMember?.isLocked ? (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-xs text-red-800 space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-sm">
                    <Lock className="w-4 h-4 text-red-700" aria-hidden="true" />
                    Tài khoản đã bị khóa
                  </p>
                  <p>
                    Tài khoản này đang bị vô hiệu hóa mọi quyền truy cập và không thể đăng nhập cho đến khi Quản trị viên mở khóa.
                  </p>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                        <th scope="col" className="py-2.5 px-3 min-w-[200px]">
                          Phân hệ Module
                        </th>
                        <th scope="col" className="py-2.5 px-3 text-center w-20">
                          Xem (View)
                        </th>
                        <th scope="col" className="py-2.5 px-3 text-center w-20">
                          Thêm (Add)
                        </th>
                        <th scope="col" className="py-2.5 px-3 text-center w-20">
                          Sửa (Edit)
                        </th>
                        <th scope="col" className="py-2.5 px-3 text-center w-28">
                          Sửa người đảm nhận (Assign)
                        </th>
                        <th scope="col" className="py-2.5 px-3 text-center w-20">
                          Xóa (Delete)
                        </th>
                        <th scope="col" className="py-2.5 px-3 min-w-[220px]">
                          Quy tắc đặc thù
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {MODULE_KEYS.map((modKey) => {
                        const perms =
                          selectedPermMember?.permissions?.[modKey] ||
                          getDefaultMemberPermissions()[modKey];
                        const supportsAssign = moduleSupportsAssignAssignee(modKey);

                        return (
                          <tr key={modKey} className="hover:bg-slate-50/60">
                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                              {MODULE_NAMES[modKey]}
                            </td>

                            {(['view', 'add', 'edit', 'assign_assignee', 'delete'] as const).map((action) => {
                              if (action === 'assign_assignee' && !supportsAssign) {
                                return (
                                  <td key={action} className="py-2.5 px-3 text-center text-slate-300 font-semibold">
                                    —
                                  </td>
                                );
                              }
                              const checked = Boolean(perms[action]);
                              return (
                                <td key={action} className="py-2.5 px-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={!isAdmin || modKey === 'settings'}
                                    onChange={() =>
                                      selectedPermMember &&
                                      handleTogglePermission(
                                        selectedPermMember.id,
                                        modKey,
                                        action
                                      )
                                    }
                                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed"
                                  />
                                </td>
                              );
                            })}

                            <td className="py-2.5 px-3 text-slate-500 text-[11px] leading-relaxed">
                              {modKey === 'workplan' && (
                                <span className="text-blue-700 font-medium">
                                  Chỉ sửa/tiến độ được các Task được phân công.
                                </span>
                              )}
                              {modKey === 'machines' && (
                                <span>Xem thông số &amp; tiến độ máy.</span>
                              )}
                              {modKey === 'audit' && (
                                <span>Tra cứu lưu vết lịch sử hệ thống.</span>
                              )}
                              {modKey === 'summary' && (
                                <span>Bảng thống kê và xuất báo cáo.</span>
                              )}
                              {modKey === 'drive' && (
                                <span>Lưu trữ file tài liệu Drive.</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-between gap-3 bg-slate-50/50">
          <div className="text-xs text-slate-500">
            {isAdmin ? (
              <span className="text-emerald-700 font-medium flex items-center gap-1">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Mọi thay đổi phân quyền được cập nhật tức thời vào hệ thống.
              </span>
            ) : (
              <span>Chỉ xem thông tin phân quyền.</span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer shadow-xs"
          >
            Đóng cửa sổ
          </button>
        </div>
      </div>
    </div>
  );
}
