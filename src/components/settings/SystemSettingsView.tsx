import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  BarChart3,
  Boxes,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardCopy,
  ClipboardList,
  Clock,
  CloudUpload,
  Code2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FileJson,
  HardDrive,
  History,
  KeyRound,
  Loader2,
  Lock,
  Package,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
  UploadCloud,
  UserCheck,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
  Wifi,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  AuditLogEntry,
  EMPLOYEE_STATUSES,
  EmployeeStatus,
  IncidentEntry,
  MachineProject,
  MaterialItem,
  ModuleKey,
  OvertimeEntry,
  PermissionAction,
  TeamMember,
  UserPermissions,
  WorkTask,
  WorkspaceBackupPayload,
} from '../../types/workplan';
import {
  ACTION_NAMES,
  MODULE_KEYS,
  MODULE_NAMES,
  RBAC_ACTIONS,
  getDefaultAdminPermissions,
  getDefaultMemberPermissions,
  getInitials,
  getPermissionsPreset,
  isUserAdmin,
  mergePermissions,
  moduleSupportsAssignAssignee,
} from '../../utils/rbac';
import { RBAC_SYSTEM_SETUP_SQL } from '../../utils/rbacSql';
import { formatDisplayDateTime } from '../../utils/dateFormat';
import { uploadFileToDrive } from '../../services/googleDrive';
import {
  DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveWebhookUrl,
  setGoogleDriveWebhookUrl,
} from '../../services/googleDriveWebhook';
import {
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  disconnectSupabase,
  getSupabaseConfig,
  restoreDefaultSupabaseConfig,
  setSupabaseConfig,
  testSupabaseConnection,
} from '../../services/supabaseClient';
import {
  IMAGE_OPTIMIZE_PROGRESS_TEXT,
  compressImageFile,
} from '../../utils/imageCompressor';
import {
  computeSystemBackupCounts,
  downloadSystemBackupJson,
  parseSystemBackupJson,
} from '../../utils/systemBackup';
import {
  DEFAULT_UI_PREFERENCES,
  UiPreferences,
} from '../../utils/uiPreferences';
import { AppearanceSettingsPanel } from './AppearanceSettingsPanel';

export type SettingsTab =
  | 'appearance'
  | 'accounts'
  | 'permissions'
  | 'modules'
  | 'audit_sql'
  | 'connections';

export const SETTINGS_TAB_LABELS: Record<SettingsTab, string> = {
  appearance: 'Giao diện & Hiển thị',
  accounts: 'Quản lý tài khoản',
  permissions: 'Ma trận phân quyền',
  modules: 'Cấu hình theo Module',
  audit_sql: 'Nhật ký & SQL Supabase',
  connections: 'Kết nối Supabase & Sao lưu',
};

interface SystemSettingsViewProps {
  currentUser: TeamMember;
  members: TeamMember[];
  machines: MachineProject[];
  tasks?: WorkTask[];
  overtimeEntries?: OvertimeEntry[];
  materials?: MaterialItem[];
  incidents?: IncidentEntry[];
  auditLogs: AuditLogEntry[];
  driveAccessToken?: string | null;
  isSupabaseConnected: boolean;
  uiPreferences?: UiPreferences;
  isSyncingUiPrefs?: boolean;
  uiPrefsSyncStatus?: string | null;
  onUpdateUiPreferences?: (nextPrefs: UiPreferences) => void;
  onResetUiPreferences?: () => void;
  onActiveTabChange?: (tab: SettingsTab) => void;
  requestedTab?: SettingsTab | null;
  onConsumeRequestedTab?: () => void;
  onSupabaseConfigSaved?: () => void;
  onRefreshWorkspace?: () => Promise<void>;
  onPushWorkspace?: () => Promise<string>;
  onRestoreBackup?: (payload: WorkspaceBackupPayload) => Promise<void> | void;
  onUpdateMembers: (
    nextMembers: TeamMember[],
    logInfo?: { action: 'create' | 'update' | 'delete'; details: string }
  ) => Promise<boolean> | void;
  onUpdatePassword?: (
    member: TeamMember,
    newPassword: string
  ) => Promise<boolean>;
  onRefreshAuditLogs?: () => void;
  onAuditLog?: (
    action: string,
    targetType: string,
    targetId: string,
    targetName: string,
    details: string
  ) => void;
}

const DRIVE_APPS_SCRIPT_SNIPPET = `function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var rootName = payload.folderName || 'DU_AN_TU_DONG_HOA_FILES';
    var rootIter = DriveApp.getFoldersByName(rootName);
    var rootFolder = rootIter.hasNext() ? rootIter.next() : DriveApp.createFolder(rootName);

    var targetFolder = rootFolder;
    if (payload.subFolder) {
      var subIter = rootFolder.getFoldersByName(payload.subFolder);
      targetFolder = subIter.hasNext() ? subIter.next() : rootFolder.createFolder(payload.subFolder);
    }

    var bytes = Utilities.base64Decode(payload.base64 || payload.data);
    var blob = Utilities.newBlob(bytes, payload.mimeType || 'application/octet-stream', payload.fileName);
    var file = targetFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      fileId: file.getId(),
      fileName: file.getName(),
      viewUrl: file.getUrl(),
      directImageUrl: 'https://lh3.googleusercontent.com/d/' + file.getId(),
      downloadUrl: 'https://drive.google.com/uc?export=download&id=' + file.getId()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;

const MODULE_ICONS: Record<ModuleKey, typeof ClipboardList> = {
  machines: Boxes,
  workplan: ClipboardList,
  overtime: Clock,
  materials: Package,
  'spare-parts': Archive,
  incidents: Wrench,
  audit: History,
  summary: BarChart3,
  drive: HardDrive,
  settings: ShieldCheck,
};

export function SystemSettingsView({
  currentUser,
  members,
  machines,
  tasks = [],
  overtimeEntries = [],
  materials = [],
  incidents = [],
  auditLogs,
  driveAccessToken,
  isSupabaseConnected,
  uiPreferences = DEFAULT_UI_PREFERENCES,
  isSyncingUiPrefs = false,
  uiPrefsSyncStatus = null,
  onUpdateUiPreferences,
  onResetUiPreferences,
  onActiveTabChange,
  requestedTab,
  onConsumeRequestedTab,
  onSupabaseConfigSaved,
  onRefreshWorkspace,
  onPushWorkspace,
  onRestoreBackup,
  onUpdateMembers,
  onUpdatePassword,
  onRefreshAuditLogs,
  onAuditLog,
}: SystemSettingsViewProps) {
  const currentIsAdmin = isUserAdmin(currentUser);
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    if (!currentIsAdmin) return 'appearance';
    return requestedTab || 'appearance';
  });

  // Supabase & Drive Webhook config states (Tab 5 - Admin Only)
  const [sbUrl, setSbUrl] = useState(() => getSupabaseConfig().url);
  const [sbAnonKey, setSbAnonKey] = useState(() => getSupabaseConfig().anonKey);
  const [isTestingSb, setIsTestingSb] = useState(false);
  const [isSyncingAllSb, setIsSyncingAllSb] = useState(false);
  const [sbTestResult, setSbTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [driveWebhookInput, setDriveWebhookInput] = useState(() =>
    getGoogleDriveWebhookUrl()
  );
  const [driveWebhookError, setDriveWebhookError] = useState('');
  const [showAppsScript, setShowAppsScript] = useState(false);
  const [copiedAppsScript, setCopiedAppsScript] = useState(false);

  // Full-system JSON Backup & Restore states (Admin Only)
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [lastBackupInfo, setLastBackupInfo] = useState<{
    filename: string;
    totalRecords: number;
    timeLabel: string;
  } | null>(null);
  const [pendingRestorePayload, setPendingRestorePayload] =
    useState<WorkspaceBackupPayload | null>(null);
  const [pendingRestoreFileName, setPendingRestoreFileName] = useState('');
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [backupRestoreError, setBackupRestoreError] = useState('');

  const backupCounts = useMemo(
    () =>
      computeSystemBackupCounts({
        machines,
        tasks,
        overtimeEntries,
        materials,
        incidents,
        members,
        auditLogs,
      }),
    [machines, tasks, overtimeEntries, materials, incidents, members, auditLogs]
  );

  useEffect(() => {
    const syncSbConfig = () => {
      const cfg = getSupabaseConfig();
      setSbUrl(cfg.url);
      setSbAnonKey(cfg.anonKey);
    };
    window.addEventListener('supabase-config-changed', syncSbConfig);
    return () => {
      window.removeEventListener('supabase-config-changed', syncSbConfig);
    };
  }, []);

  useEffect(() => {
    if (!currentIsAdmin) {
      setActiveTab('appearance');
    }
  }, [currentUser.id, currentIsAdmin]);

  useEffect(() => {
    onActiveTabChange?.(currentIsAdmin ? activeTab : 'appearance');
  }, [activeTab, currentIsAdmin, onActiveTabChange]);

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab);
      onConsumeRequestedTab?.();
    }
  }, [requestedTab, onConsumeRequestedTab]);

  // Filters for Accounts Tab
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'member'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | EmployeeStatus>('all');

  // Add / Edit Member Modal state
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formRole, setFormRole] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('123');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formAvatarUrl, setFormAvatarUrl] = useState('');
  const [formStatus, setFormStatus] = useState<EmployeeStatus>('Đang làm việc');
  const [formIsAdmin, setFormIsAdmin] = useState(false);
  const [formError, setFormError] = useState('');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Reset Password Modal
  const [resetPwdMember, setResetPwdMember] = useState<TeamMember | null>(null);
  const [newPasswordVal, setNewPasswordVal] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [isSavingResetPwd, setIsSavingResetPwd] = useState(false);
  const [isSavingAccount, setIsSavingAccount] = useState(false);
  const [resetError, setResetError] = useState('');

  // Delete Member Modal
  const [deletingMember, setDeletingMember] = useState<TeamMember | null>(null);

  // Copy Permissions Modal
  const [isCopyPermsOpen, setIsCopyPermsOpen] = useState(false);
  const [copySourceMemberId, setCopySourceMemberId] = useState('');

  // Selected Member for Permission Matrix
  const [selectedPermMemberId, setSelectedPermMemberId] = useState<string>(() => {
    return members.find((m) => !m.isAdmin)?.id || members[0]?.id || '';
  });

  // Toast notification
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const selectedPermMember = useMemo(
    () => members.find((m) => m.id === selectedPermMemberId) || members[0] || null,
    [members, selectedPermMemberId]
  );

  // Filtered members list
  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter === 'admin' && !m.isAdmin) return false;
      if (roleFilter === 'member' && m.isAdmin) return false;
      if (statusFilter !== 'all' && (m.status || 'Đang làm việc') !== statusFilter) return false;

      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.username || '').toLowerCase().includes(q) ||
        (m.employeeCode || '').toLowerCase().includes(q) ||
        (m.phone || '').includes(q) ||
        (m.email || '').toLowerCase().includes(q) ||
        (m.role || '').toLowerCase().includes(q)
      );
    });
  }, [members, searchTerm, roleFilter, statusFilter]);

  // Member stats
  const stats = useMemo(() => {
    const total = members.length;
    const working = members.filter((m) => (m.status || 'Đang làm việc') === 'Đang làm việc').length;
    const admins = members.filter((m) => m.isAdmin).length;
    const inactive = members.filter((m) => m.isLocked || (m.status && m.status !== 'Đang làm việc')).length;
    return { total, working, admins, inactive };
  }, [members]);

  // Account creation / edit handlers
  const handleOpenAddModal = () => {
    setEditingMember(null);
    setFormName('');
    const nextCodeNum = members.length + 1;
    setFormCode(`AT-${String(nextCodeNum).padStart(3, '0')}`);
    setFormRole('Kỹ sư Tự động hóa');
    setFormUsername('');
    setFormPassword('123');
    setFormEmail('');
    setFormPhone('');
    setFormAddress('');
    setFormAvatarUrl('');
    setFormStatus('Đang làm việc');
    setFormIsAdmin(false);
    setFormError('');
    setIsAccountModalOpen(true);
  };

  const handleOpenEditModal = (member: TeamMember) => {
    setEditingMember(member);
    setFormName(member.name);
    setFormCode(member.employeeCode || '');
    setFormRole(member.role);
    setFormUsername(member.username || '');
    setFormPassword(member.password || '123');
    setFormEmail(member.email || '');
    setFormPhone(member.phone || '');
    setFormAddress(member.address || '');
    setFormAvatarUrl(member.avatarUrl || '');
    setFormStatus(member.status || 'Đang làm việc');
    setFormIsAdmin(Boolean(member.isAdmin));
    setFormError('');
    setIsAccountModalOpen(true);
  };

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingAvatar(true);
    setFormError('');

    try {
      const compressed = await compressImageFile(file);
      const optimizedFile = compressed.file;
      const dataUrl = `data:${compressed.mimeType};base64,${compressed.base64}`;

      if (driveAccessToken) {
        const uploaded = await uploadFileToDrive(driveAccessToken, {
          fileName: `avatar_${Date.now()}_${optimizedFile.name}`,
          mimeType: compressed.mimeType,
          content: optimizedFile,
        });
        const directUrl =
          getGoogleDriveDirectImageUrl(uploaded.id) ||
          uploaded.webViewLink ||
          '';
        setFormAvatarUrl(directUrl || dataUrl);
        showToast('Đã tối ưu và tải ảnh lên Google Drive thành công!');
      } else {
        setFormAvatarUrl(dataUrl);
        showToast(
          'Đã tối ưu ảnh đại diện (kết nối Google Drive để lưu trên Cloud).'
        );
      }
    } catch (err) {
      console.error('Lỗi tải ảnh:', err);
      setFormError(
        err instanceof Error
          ? err.message
          : 'Không thể tối ưu hoặc tải ảnh đại diện.'
      );
      showToast('Không thể xử lý ảnh đại diện.', 'error');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleDownloadSystemBackup = () => {
    setIsExportingBackup(true);
    setBackupRestoreError('');
    try {
      const { filename, payload } = downloadSystemBackupJson({
        machines,
        tasks,
        overtimeEntries,
        materials,
        incidents,
        members,
        auditLogs,
        exportedBy: `${currentUser.name} (@${currentUser.username})`,
      });
      const timeLabel = formatDisplayDateTime(new Date());
      setLastBackupInfo({
        filename,
        totalRecords: payload.counts.totalRecords,
        timeLabel,
      });
      onAuditLog?.(
        'export',
        'system',
        'full-system-backup',
        filename,
        `Tải bản sao lưu toàn hệ thống (${filename}) gồm ${payload.counts.machines} máy, ${payload.counts.tasks} công việc, ${payload.counts.overtimeEntries} tăng ca, ${payload.counts.purchaseMaterials} vật tư, ${payload.counts.spareParts} linh kiện dự phòng, ${payload.counts.incidents} sự cố, ${payload.counts.members} nhân sự.`
      );
      showToast(`Đã tải xuống bản sao lưu ${filename} thành công!`);
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Lỗi tạo file sao lưu: ${err.message}`
          : 'Không thể tạo bản sao lưu hệ thống.',
        'error'
      );
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleRestoreFileSelected = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupRestoreError('');
    try {
      const text = await file.text();
      const parsed = parseSystemBackupJson(text);
      setPendingRestorePayload(parsed);
      setPendingRestoreFileName(file.name);
    } catch (err) {
      setPendingRestorePayload(null);
      setPendingRestoreFileName('');
      setBackupRestoreError(
        err instanceof Error
          ? err.message
          : 'File sao lưu không hợp lệ hoặc bị hỏng.'
      );
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!pendingRestorePayload || !onRestoreBackup) return;
    setIsRestoringBackup(true);
    setBackupRestoreError('');
    try {
      await onRestoreBackup(pendingRestorePayload);
      onAuditLog?.(
        'import',
        'system',
        'full-system-restore',
        pendingRestoreFileName || 'backup.json',
        `Khôi phục dữ liệu toàn hệ thống từ file sao lưu "${pendingRestoreFileName}".`
      );
      showToast(
        `Đã khôi phục dữ liệu thành công từ "${pendingRestoreFileName}"!`
      );
      setPendingRestorePayload(null);
      setPendingRestoreFileName('');
    } catch (err) {
      setBackupRestoreError(
        err instanceof Error
          ? err.message
          : 'Lỗi khi khôi phục dữ liệu từ file sao lưu.'
      );
    } finally {
      setIsRestoringBackup(false);
    }
  };

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = formName.trim();
    const trimmedCode = formCode.trim();
    const trimmedUser = formUsername.trim().toLowerCase();

    if (!trimmedName) {
      setFormError('Vui lòng nhập họ và tên nhân viên.');
      return;
    }
    if (!trimmedCode) {
      setFormError('Vui lòng nhập mã nhân viên (duy nhất).');
      return;
    }
    if (!trimmedUser) {
      setFormError('Vui lòng nhập tên đăng nhập (username).');
      return;
    }

    // Check duplicate code
    const duplicateCode = members.some(
      (m) => (!editingMember || m.id !== editingMember.id) && m.employeeCode?.toLowerCase() === trimmedCode.toLowerCase()
    );
    if (duplicateCode) {
      setFormError(`Mã nhân viên "${trimmedCode}" đã được sử dụng.`);
      return;
    }

    // Check duplicate username
    const duplicateUser = members.some(
      (m) => (!editingMember || m.id !== editingMember.id) && (m.username || '').toLowerCase() === trimmedUser
    );
    if (duplicateUser) {
      setFormError(`Tên đăng nhập "${trimmedUser}" đã tồn tại trong hệ thống.`);
      return;
    }

    setIsSavingAccount(true);
    setFormError('');
    try {
      if (editingMember) {
        const nextPwd = formPassword.trim() || '123';
        const updatedMembers = members.map((m) => {
          if (m.id !== editingMember.id) return m;
          return {
            ...m,
            name: trimmedName,
            employeeCode: trimmedCode,
            role: formRole.trim() || 'Kỹ sư Tự động hóa',
            username: trimmedUser,
            password: nextPwd,
            email: formEmail.trim() || `${trimmedUser}@automation.vn`,
            phone: formPhone.trim(),
            address: formAddress.trim(),
            avatarUrl: formAvatarUrl.trim() || undefined,
            status: formStatus,
            isAdmin: formIsAdmin,
            updatedAt: new Date().toISOString(),
            permissions: formIsAdmin ? getDefaultAdminPermissions() : m.permissions,
          };
        });

        const res = await onUpdateMembers(updatedMembers, {
          action: 'update',
          details: `Cập nhật thông tin tài khoản "${trimmedName}" (${trimmedCode}) - Vai trò: ${formIsAdmin ? 'Admin' : 'Thành viên'}`,
        });
        if (res === false) {
          setFormError('Không thể lưu thông tin tài khoản lên Supabase. Vui lòng thử lại.');
          return;
        }
        if (onUpdatePassword && nextPwd !== (editingMember.password || '123')) {
          const updatedTarget = updatedMembers.find((m) => m.id === editingMember.id);
          if (updatedTarget) {
            await onUpdatePassword(updatedTarget, nextPwd);
          }
        }

        showToast(
          nextPwd !== (editingMember.password || '123')
            ? 'Đã lưu mật khẩu mới lên hệ thống!'
            : `Đã cập nhật thông tin tài khoản "${trimmedName}" thành công!`
        );
      } else {
        const newId = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newMember: TeamMember = {
          id: newId,
          name: trimmedName,
          employeeCode: trimmedCode,
          role: formRole.trim() || 'Kỹ sư Tự động hóa',
          username: trimmedUser,
          password: formPassword.trim() || '123',
          email: formEmail.trim() || `${trimmedUser}@automation.vn`,
          phone: formPhone.trim(),
          address: formAddress.trim(),
          avatarUrl: formAvatarUrl.trim() || undefined,
          status: formStatus,
          isAdmin: formIsAdmin,
          isLocked: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          permissions: formIsAdmin ? getDefaultAdminPermissions() : getDefaultMemberPermissions(),
        };

        const res = await onUpdateMembers([...members, newMember], {
          action: 'create',
          details: `Thêm tài khoản mới "${trimmedName}" (${trimmedCode}) - Vai trò: ${formIsAdmin ? 'Admin' : 'Thành viên'}`,
        });
        if (res === false) {
          setFormError('Không thể tạo tài khoản mới trên Supabase. Vui lòng thử lại.');
          return;
        }

        showToast(`Đã thêm tài khoản "${trimmedName}" thành công!`);
      }

      setIsAccountModalOpen(false);
    } finally {
      setIsSavingAccount(false);
    }
  };

  const handleToggleLock = (member: TeamMember) => {
    if (member.id === currentUser.id) {
      showToast('Bạn không thể tự khóa tài khoản của chính mình.', 'error');
      return;
    }

    const willLock = !member.isLocked;
    const updated = members.map((m) =>
      m.id === member.id ? { ...m, isLocked: willLock, updatedAt: new Date().toISOString() } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `${willLock ? 'Khóa' : 'Mở khóa'} tài khoản: "${member.name}" (@${member.username})`,
    });

    showToast(`${willLock ? 'Đã khóa' : 'Đã mở khóa'} tài khoản "${member.name}".`);
  };

  const handleToggleAdminRole = (member: TeamMember) => {
    if (member.id === currentUser.id) {
      showToast('Không thể tự hạ quyền Admin của chính mình.', 'error');
      return;
    }

    const willAdmin = !member.isAdmin;
    const updated = members.map((m) => {
      if (m.id !== member.id) return m;
      return {
        ...m,
        isAdmin: willAdmin,
        permissions: willAdmin ? getDefaultAdminPermissions() : getDefaultMemberPermissions(),
        updatedAt: new Date().toISOString(),
      };
    });

    onUpdateMembers(updated, {
      action: 'update',
      details: `Đổi vai trò tài khoản "${member.name}": ${willAdmin ? 'Thành viên -> Admin' : 'Admin -> Thành viên'}`,
    });

    showToast(`Đã chuyển vai trò tài khoản "${member.name}" sang ${willAdmin ? 'Quản trị viên (Admin)' : 'Thành viên'}.`);
  };

  const handleSaveResetPassword = async () => {
    if (!resetPwdMember) return;
    const pwd = newPasswordVal.trim();
    if (!pwd) {
      setResetError('Vui lòng nhập mật khẩu mới.');
      return;
    }

    setIsSavingResetPwd(true);
    setResetError('');
    try {
      let ok = true;
      if (onUpdatePassword) {
        ok = await onUpdatePassword(resetPwdMember, pwd);
      } else {
        const updated = members.map((m) =>
          m.id === resetPwdMember.id
            ? { ...m, password: pwd, updatedAt: new Date().toISOString() }
            : m
        );
        const res = await onUpdateMembers(updated, {
          action: 'update',
          details: `Đặt lại mật khẩu cho tài khoản "${resetPwdMember.name}" (@${resetPwdMember.username})`,
        });
        ok = res !== false;
      }

      if (!ok) {
        setResetError('Không thể lưu mật khẩu mới lên Supabase. Vui lòng kiểm tra kết nối và thử lại.');
        return;
      }

      showToast('Đã lưu mật khẩu mới lên hệ thống!');
      setResetPwdMember(null);
      setNewPasswordVal('');
      setShowResetPwd(false);
      setResetError('');
    } finally {
      setIsSavingResetPwd(false);
    }
  };

  const handleDeleteMemberConfirm = () => {
    if (!deletingMember) return;
    if (deletingMember.id === currentUser.id) {
      showToast('Không thể xóa tài khoản hiện đang đăng nhập.', 'error');
      return;
    }
    if (deletingMember.isAdmin && members.filter((m) => m.isAdmin).length <= 1) {
      showToast('Không thể xóa Quản trị viên (Admin) duy nhất của hệ thống.', 'error');
      return;
    }

    onUpdateMembers(
      members.filter((m) => m.id !== deletingMember.id),
      {
        action: 'delete',
        details: `Xóa tài khoản nhân viên: "${deletingMember.name}" (${deletingMember.employeeCode})`,
      }
    );

    showToast(`Đã xóa tài khoản "${deletingMember.name}".`);
    setDeletingMember(null);
  };

  // Permission Matrix toggles
  const handleToggleCell = (
    moduleKey: ModuleKey,
    action: PermissionAction
  ) => {
    if (!selectedPermMember) return;
    if (selectedPermMember.isAdmin) {
      showToast('Quản trị viên (Admin) mặc định có toàn bộ quyền trong hệ thống.', 'error');
      return;
    }
    if (action === 'assign_assignee' && !moduleSupportsAssignAssignee(moduleKey)) {
      return;
    }

    const currentPerms: UserPermissions = mergePermissions(
      selectedPermMember.permissions,
      false
    );
    const modRule = currentPerms[moduleKey];

    // Resolve action
    let effectiveAction:
      | 'view'
      | 'create'
      | 'update'
      | 'assign_assignee'
      | 'delete'
      | 'export';
    if (action === 'add' || action === 'create') effectiveAction = 'create';
    else if (action === 'edit' || action === 'update') effectiveAction = 'update';
    else {
      effectiveAction = action as
        | 'view'
        | 'assign_assignee'
        | 'delete'
        | 'export';
    }

    const nextVal = !Boolean(modRule[effectiveAction]);

    const nextPerms: UserPermissions = {
      ...currentPerms,
      [moduleKey]: {
        ...modRule,
        [effectiveAction]: nextVal,
        add: effectiveAction === 'create' ? nextVal : modRule.create,
        edit: effectiveAction === 'update' ? nextVal : modRule.update,
      },
    };

    const updated = members.map((m) =>
      m.id === selectedPermMember.id
        ? { ...m, permissions: nextPerms, updatedAt: new Date().toISOString() }
        : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `Phân quyền "${selectedPermMember.name}" (@${selectedPermMember.username}): [${MODULE_NAMES[moduleKey]}] -> ${ACTION_NAMES[action]}: ${nextVal ? 'Cho phép' : 'Chặn'}`,
    });

    showToast(`Đã cập nhật quyền ${ACTION_NAMES[action]} cho module ${MODULE_NAMES[moduleKey]}.`);
  };

  // Toggle entire row (all supported actions for a module)
  const handleToggleRow = (moduleKey: ModuleKey) => {
    if (!selectedPermMember || selectedPermMember.isAdmin) return;
    const currentPerms: UserPermissions = mergePermissions(
      selectedPermMember.permissions,
      false
    );
    const modRule = currentPerms[moduleKey];
    const supportsAssign = moduleSupportsAssignAssignee(moduleKey);
    const isAllActive =
      modRule.view &&
      modRule.create &&
      modRule.update &&
      modRule.delete &&
      modRule.export &&
      (!supportsAssign || Boolean(modRule.assign_assignee));
    const nextVal = !isAllActive;

    const nextPerms: UserPermissions = {
      ...currentPerms,
      [moduleKey]: {
        view: nextVal,
        create: nextVal,
        update: nextVal,
        assign_assignee: supportsAssign ? nextVal : false,
        delete: nextVal,
        export: nextVal,
        add: nextVal,
        edit: nextVal,
      },
    };

    const updated = members.map((m) =>
      m.id === selectedPermMember.id ? { ...m, permissions: nextPerms, updatedAt: new Date().toISOString() } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `${nextVal ? 'Bật tất cả' : 'Tắt tất cả'} quyền module [${MODULE_NAMES[moduleKey]}] cho "${selectedPermMember.name}"`,
    });

    showToast(`${nextVal ? 'Đã bật' : 'Đã tắt'} toàn bộ quyền của module ${MODULE_NAMES[moduleKey]}.`);
  };

  // Toggle entire column (action across applicable modules)
  const handleToggleColumn = (
    action: 'view' | 'create' | 'update' | 'assign_assignee' | 'delete' | 'export'
  ) => {
    if (!selectedPermMember || selectedPermMember.isAdmin) return;
    const currentPerms = mergePermissions(selectedPermMember.permissions, false);
    const targetModules = MODULE_KEYS.filter(
      (k) =>
        k !== 'settings' &&
        (action !== 'assign_assignee' || moduleSupportsAssignAssignee(k))
    );
    const isAllActive = targetModules.every((k) => Boolean(currentPerms[k]?.[action]));
    const nextVal = !isAllActive;

    const nextPerms = { ...currentPerms } as UserPermissions;
    for (const k of targetModules) {
      nextPerms[k] = {
        ...nextPerms[k],
        [action]: nextVal,
        add: action === 'create' ? nextVal : nextPerms[k].create,
        edit: action === 'update' ? nextVal : nextPerms[k].update,
      };
    }

    const updated = members.map((m) =>
      m.id === selectedPermMember.id ? { ...m, permissions: nextPerms, updatedAt: new Date().toISOString() } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `${nextVal ? 'Cấp' : 'Thu hồi'} quyền "${ACTION_NAMES[action]}" trên toàn bộ module cho "${selectedPermMember.name}"`,
    });

    showToast(`${nextVal ? 'Đã cấp' : 'Đã thu hồi'} quyền ${ACTION_NAMES[action]} trên tất cả module.`);
  };

  const handleGrantAll = () => {
    if (!selectedPermMember || selectedPermMember.isAdmin) return;
    const all = getDefaultAdminPermissions();
    for (const k of MODULE_KEYS) {
      if (!moduleSupportsAssignAssignee(k)) {
        all[k] = { ...all[k], assign_assignee: false };
      }
    }
    // Non-admin can't access settings
    all.settings = {
      view: false,
      create: false,
      update: false,
      assign_assignee: false,
      delete: false,
      export: false,
      add: false,
      edit: false,
    };

    const updated = members.map((m) =>
      m.id === selectedPermMember.id ? { ...m, permissions: all, updatedAt: new Date().toISOString() } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `Cấp toàn bộ quyền tác nghiệp cho tài khoản "${selectedPermMember.name}"`,
    });

    showToast(`Đã cấp toàn bộ quyền cho "${selectedPermMember.name}".`);
  };

  const handleRevokeAll = () => {
    if (!selectedPermMember || selectedPermMember.isAdmin) return;
    const blank = getPermissionsPreset('readonly');
    for (const k of MODULE_KEYS) {
      blank[k] = {
        view: false,
        create: false,
        update: false,
        assign_assignee: false,
        delete: false,
        export: false,
        add: false,
        edit: false,
      };
    }

    const updated = members.map((m) =>
      m.id === selectedPermMember.id ? { ...m, permissions: blank, updatedAt: new Date().toISOString() } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `Thu hồi toàn bộ quyền của tài khoản "${selectedPermMember.name}"`,
    });

    showToast(`Đã thu hồi tất cả quyền của "${selectedPermMember.name}".`);
  };

  const handleApplyPreset = (preset: 'admin' | 'standard' | 'supervisor' | 'readonly') => {
    if (!selectedPermMember || selectedPermMember.isAdmin) return;
    const nextPerms = getPermissionsPreset(preset);

    const updated = members.map((m) =>
      m.id === selectedPermMember.id ? { ...m, permissions: nextPerms, updatedAt: new Date().toISOString() } : m
    );

    const presetLabels = {
      admin: 'Toàn quyền (Admin)',
      standard: 'Kỹ sư Tiêu chuẩn (Xem, Thêm, Sửa, Xuất)',
      supervisor: 'Giám sát / Kiểm toán (Chỉ xem và Xuất)',
      readonly: 'Chỉ xem (Read-only)',
    };

    onUpdateMembers(updated, {
      action: 'update',
      details: `Áp dụng mẫu phân quyền "${presetLabels[preset]}" cho tài khoản "${selectedPermMember.name}"`,
    });

    showToast(`Đã áp dụng mẫu phân quyền "${presetLabels[preset]}".`);
  };

  const handleCopyPermissions = () => {
    if (!selectedPermMember || !copySourceMemberId) return;
    const source = members.find((m) => m.id === copySourceMemberId);
    if (!source) return;

    const sourcePerms = source.isAdmin
      ? getDefaultAdminPermissions()
      : mergePermissions(source.permissions, false);

    const copiedPerms = mergePermissions(sourcePerms, false);
    copiedPerms.settings = {
      view: false,
      create: false,
      update: false,
      assign_assignee: false,
      delete: false,
      export: false,
      add: false,
      edit: false,
    };

    const updated = members.map((m) =>
      m.id === selectedPermMember.id ? { ...m, permissions: copiedPerms, updatedAt: new Date().toISOString() } : m
    );

    onUpdateMembers(updated, {
      action: 'update',
      details: `Sao chép toàn bộ bảng quyền từ "${source.name}" sang "${selectedPermMember.name}"`,
    });

    showToast(`Đã sao chép quyền từ "${source.name}" sang "${selectedPermMember.name}" thành công!`);
    setIsCopyPermsOpen(false);
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(RBAC_SYSTEM_SETUP_SQL);
    setCopiedSql(true);
    showToast('Đã sao chép mã SQL Migration vào Clipboard!');
    setTimeout(() => setCopiedSql(false), 3000);
  };

  const handleTestSupabase = async () => {
    setSupabaseConfig(sbUrl.trim(), sbAnonKey.trim());
    setIsTestingSb(true);
    setSbTestResult(null);
    try {
      const res = await testSupabaseConnection();
      setSbTestResult(res);
      if (res.ok) {
        onSupabaseConfigSaved?.();
      }
    } finally {
      setIsTestingSb(false);
    }
  };

  const handleSaveSupabase = (e: FormEvent) => {
    e.preventDefault();
    const cleanUrl = sbUrl.trim();
    const cleanKey = sbAnonKey.trim();
    if (!cleanUrl || !cleanKey) {
      setSbTestResult({
        ok: false,
        message: 'Vui lòng nhập đầy đủ Supabase Project URL và Anon / Publishable Key.',
      });
      return;
    }
    setSupabaseConfig(cleanUrl, cleanKey);
    onSupabaseConfigSaved?.();
    setSbTestResult({
      ok: true,
      message: 'Đã lưu cấu hình kết nối Supabase và kích hoạt đồng bộ Realtime.',
    });
    showToast('Đã lưu cấu hình kết nối Supabase!');
    onAuditLog?.(
      'update',
      'system',
      'supabase-config',
      'Cấu hình Supabase',
      'Admin cập nhật cấu hình kết nối Supabase Project URL & Key'
    );
  };

  const handleDisconnectSupabase = () => {
    setSbUrl('');
    setSbAnonKey('');
    disconnectSupabase();
    setSbTestResult({
      ok: false,
      message:
        'Đã ngắt kết nối Supabase trên trình duyệt này. Bạn có thể bấm "Khôi phục mặc định" để kết nối lại ngay.',
    });
    showToast('Đã ngắt kết nối Supabase cục bộ.', 'error');
  };

  const handleRestoreDefaultSupabase = () => {
    const defaults = restoreDefaultSupabaseConfig();
    setSbUrl(defaults.url);
    setSbAnonKey(defaults.anonKey);
    onSupabaseConfigSaved?.();
    setSbTestResult({
      ok: true,
      message:
        'Đã khôi phục cấu hình Supabase mặc định của hệ thống và kết nối lại đồng bộ Realtime.',
    });
    showToast('Đã khôi phục cấu hình Supabase mặc định của hệ thống.');
    onAuditLog?.(
      'update',
      'system',
      'supabase-config',
      'Cấu hình Supabase',
      'Admin khôi phục cấu hình kết nối Supabase về mặc định hệ thống'
    );
  };

  const handleSaveDriveWebhook = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = driveWebhookInput.trim();
    if (
      trimmed &&
      !/^https:\/\/script\.google\.com\//i.test(trimmed) &&
      !/^https?:\/\//i.test(trimmed)
    ) {
      setDriveWebhookError('Vui lòng nhập URL hợp lệ bắt đầu bằng https://');
      return;
    }
    setDriveWebhookError('');
    setGoogleDriveWebhookUrl(trimmed);
    showToast('Đã lưu và kết nối cấu hình Google Drive Webhook thành công!');
    onAuditLog?.(
      'update',
      'system',
      'drive-webhook-config',
      'Google Drive Webhook',
      trimmed
        ? 'Admin cập nhật Google Apps Script Webhook URL tùy chỉnh'
        : 'Admin đặt lại Google Drive Webhook về URL mặc định hệ thống'
    );
  };

  const handleRestoreDefaultDriveWebhook = () => {
    setDriveWebhookInput(DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL);
    setDriveWebhookError('');
    setGoogleDriveWebhookUrl('');
    showToast('Đã khôi phục Google Drive Webhook về URL mặc định của hệ thống.');
  };

  const handleCopyAppsScript = async () => {
    try {
      await navigator.clipboard.writeText(DRIVE_APPS_SCRIPT_SNIPPET);
      setCopiedAppsScript(true);
      showToast('Đã sao chép mã Google Apps Script!');
      setTimeout(() => setCopiedAppsScript(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border text-sm font-medium animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            toastMessage.type === 'success'
              ? 'bg-emerald-600 text-white border-emerald-500 shadow-emerald-500/20'
              : 'bg-rose-600 text-white border-rose-500 shadow-rose-500/20'
          }`}
        >
          {toastMessage.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Header Banner - Enterprise Deep Navy Palette */}
      <div className="bg-gradient-to-r from-[#143A66] via-[#12355D] to-[#0F2D52] rounded-2xl p-6 text-white shadow-sm relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 opacity-10 pointer-events-none flex items-center pr-10">
          {currentIsAdmin ? (
            <Shield className="w-72 h-72 text-white" />
          ) : (
            <Palette className="w-72 h-72 text-white" />
          )}
        </div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="w-12 h-12 rounded-xl bg-white/15 backdrop-blur-md flex items-center justify-center shrink-0 border border-white/25 shadow-inner">
              {currentIsAdmin ? (
                <ShieldCheck className="w-7 h-7 text-white" aria-hidden="true" />
              ) : (
                <Palette className="w-7 h-7 text-white" aria-hidden="true" />
              )}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg md:text-xl font-bold tracking-wide uppercase">
                  {currentIsAdmin
                    ? 'CÀI ĐẶT HỆ THỐNG & HIỂN THỊ'
                    : 'GIAO DIỆN & HIỂN THỊ CÁ NHÂN'}
                </h1>
                <span className="bg-white/15 backdrop-blur-sm text-sky-100 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-white/20">
                  {currentIsAdmin ? 'Quản trị viên' : 'Tùy chỉnh cá nhân'}
                </span>
              </div>
              <p className="text-xs md:text-sm text-sky-100/90 mt-1">
                {currentIsAdmin
                  ? 'Tùy biến giao diện cá nhân, quản lý hồ sơ nhân viên, phân quyền đa tầng RBAC, kết nối Supabase Realtime và sao lưu hệ thống'
                  : 'Cá nhân hóa màu chủ đạo, chế độ Sáng/Tối, mật độ bảng dữ liệu, phông chữ và định dạng đồng hồ riêng cho tài khoản của bạn'}
              </p>
            </div>
          </div>

          {currentIsAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('connections');
                  window.setTimeout(() => {
                    document
                      .getElementById('system-backup-card')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 60);
                }}
                className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/20 text-xs font-semibold text-white transition-colors cursor-pointer"
                title="Đi tới mục Sao lưu dữ liệu định kỳ (.json)"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sao lưu (.json)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('connections')}
                className="flex items-center gap-2 bg-white/15 hover:bg-white/25 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/20 text-xs transition-colors cursor-pointer"
                title="Mở cấu hình kết nối Supabase & Google Drive"
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    isSupabaseConnected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span className="font-medium text-sky-50">
                  {isSupabaseConnected
                    ? 'Supabase: Đã kết nối Realtime'
                    : 'Supabase: Chưa kết nối'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Tab Navigation — hiển thị thanh chuyển tab cho Quản trị viên */}
        {currentIsAdmin && (
          <div
            role="tablist"
            aria-label="Danh mục cài đặt"
            className="flex flex-wrap items-center gap-1.5 mt-5 border-t border-white/15 pt-4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'appearance'}
              onClick={() => setActiveTab('appearance')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'appearance'
                  ? 'bg-white/95 text-[#143A66] shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Giao diện &amp; Hiển thị</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'accounts'}
              onClick={() => setActiveTab('accounts')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'accounts'
                  ? 'bg-white/95 text-[#143A66] shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Tài khoản ({members.length})</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'permissions'}
              onClick={() => setActiveTab('permissions')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'permissions'
                  ? 'bg-white/95 text-[#143A66] shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Phân quyền (RBAC)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'modules'}
              onClick={() => setActiveTab('modules')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'modules'
                  ? 'bg-white/95 text-[#143A66] shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" />
              <span>Module (10)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'audit_sql'}
              onClick={() => setActiveTab('audit_sql')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'audit_sql'
                  ? 'bg-white/95 text-[#143A66] shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Nhật ký &amp; SQL</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'connections'}
              onClick={() => setActiveTab('connections')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'connections'
                  ? 'bg-white/95 text-[#143A66] shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Supabase, Drive &amp; Sao lưu</span>
            </button>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* TAB 0: GIAO DIỆN & HIỂN THỊ (OPEN FOR ALL AUTHENTICATED USERS) */}
      {/* ========================================================================= */}
      {activeTab === 'appearance' && (
        <AppearanceSettingsPanel
          currentUser={currentUser}
          preferences={uiPreferences}
          isSyncing={isSyncingUiPrefs}
          syncStatusMessage={uiPrefsSyncStatus}
          onChangePreferences={(next) => onUpdateUiPreferences?.(next)}
          onResetDefaults={() => onResetUiPreferences?.()}
        />
      )}

      {/* ========================================================================= */}
      {/* ADMIN-ONLY GUARD: ONLY WHEN NON-ADMIN ATTEMPTS TO OPEN SYSTEM ADMIN TABS */}
      {/* ========================================================================= */}
      {!currentIsAdmin && activeTab !== 'appearance' && (
        <div className="p-4 sm:p-6 max-w-xl mx-auto">
          <div className="bg-white dark:bg-[#111827] border border-rose-200 dark:border-rose-900/70 rounded-2xl p-6 text-center space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto border border-rose-200 dark:border-rose-800/70">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Khu vực dành riêng cho Quản trị viên (Admin)
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Bạn không có quyền truy cập vào Cài đặt hệ thống, Phân quyền (RBAC), cấu hình Supabase / Google Drive Webhook hoặc Sao lưu dữ liệu.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('appearance')}
                className="btn-accent h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold rounded-lg cursor-pointer transition-colors"
              >
                <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Quay lại Giao diện &amp; Hiển thị</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: QUẢN LÝ TÀI KHOẢN (ACCOUNT MANAGEMENT - ADMIN ONLY) */}
      {/* ========================================================================= */}
      {currentIsAdmin && activeTab === 'accounts' && (
        <div className="space-y-6">
          {/* Stats Ribbon */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <div className="bg-gradient-to-br from-sky-50 to-blue-50/60 border border-sky-200/80 p-4 rounded-xl shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-sky-900">Tổng nhân viên</span>
                <span className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-black text-sky-950 mt-2 font-mono">{stats.total}</div>
              <div className="text-[11px] text-sky-700 mt-0.5">Tài khoản trong nhóm AUTO 1</div>
            </div>

            <div className="bg-gradient-to-br from-emerald-50 to-teal-50/60 border border-emerald-200/80 p-4 rounded-xl shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-900">Đang làm việc</span>
                <span className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <UserCheck className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-black text-emerald-950 mt-2 font-mono">{stats.working}</div>
              <div className="text-[11px] text-emerald-700 mt-0.5">Trạng thái sẵn sàng tác nghiệp</div>
            </div>

            <div className="bg-gradient-to-br from-indigo-50 to-blue-50/60 border border-indigo-200/80 p-4 rounded-xl shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-indigo-900">Quản trị viên (Admin)</span>
                <span className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-black text-indigo-950 mt-2 font-mono">{stats.admins}</div>
              <div className="text-[11px] text-indigo-700 mt-0.5">Toàn quyền hệ thống &amp; RBAC</div>
            </div>

            <div className="bg-gradient-to-br from-amber-50 to-orange-50/60 border border-amber-200/80 p-4 rounded-xl shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-900">Tạm nghỉ / Đã khóa</span>
                <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-black text-amber-950 mt-2 font-mono">{stats.inactive}</div>
              <div className="text-[11px] text-amber-700 mt-0.5">Không thể đăng nhập</div>
            </div>
          </div>

          {/* Filter Bar & Add Button */}
          <div className="bg-white p-4 rounded-xl border border-sky-200/80 shadow-2xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-4 h-4 text-sky-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Tìm theo tên, mã NV, username, SĐT..."
                  className="w-full h-9 pl-9 pr-3 text-xs bg-sky-50/50 border border-sky-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | 'admin' | 'member')}
                className="h-9 px-3 text-xs bg-white border border-sky-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer"
              >
                <option value="all">Tất cả vai trò</option>
                <option value="admin">Quản trị viên (Admin)</option>
                <option value="member">Thành viên thường</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | EmployeeStatus)}
                className="h-9 px-3 text-xs bg-white border border-sky-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer"
              >
                <option value="all">Tất cả trạng thái</option>
                {EMPLOYEE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              {(searchTerm || roleFilter !== 'all' || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setRoleFilter('all');
                    setStatusFilter('all');
                  }}
                  className="h-9 px-3 text-xs text-sky-700 hover:bg-sky-50 rounded-lg border border-sky-200 transition-colors cursor-pointer"
                >
                  Xóa lọc
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleOpenAddModal}
              className="h-9 px-4 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Thêm nhân viên mới</span>
            </button>
          </div>

          {/* Accounts Table */}
          <div className="bg-white rounded-xl border border-sky-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-sky-100/90 via-sky-50 to-blue-50/60 border-b border-sky-200 text-sky-950 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-3.5">Mã NV</th>
                    <th className="py-3 px-3.5">Nhân viên</th>
                    <th className="py-3 px-3.5">Tên đăng nhập</th>
                    <th className="py-3 px-3.5">Liên hệ &amp; Địa chỉ</th>
                    <th className="py-3 px-3.5">Vai trò</th>
                    <th className="py-3 px-3.5">Trạng thái</th>
                    <th className="py-3 px-3.5 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-100/70">
                  {filteredMembers.map((member) => (
                    <tr
                      key={member.id}
                      className={`hover:bg-sky-50/40 transition-colors ${
                        member.isLocked ? 'bg-slate-50/70 opacity-70' : ''
                      }`}
                    >
                      {/* Mã NV */}
                      <td className="py-3 px-3.5 whitespace-nowrap font-mono font-bold text-sky-900">
                        <span className="bg-sky-100 text-sky-800 px-2 py-0.5 rounded-md border border-sky-200/80">
                          {member.employeeCode || 'AT-000'}
                        </span>
                      </td>

                      {/* Thông tin nhân viên */}
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-2.5">
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.name}
                              className="w-8 h-8 rounded-full object-cover border border-sky-200 shrink-0 shadow-2xs"
                              onError={(e) => {
                                // fallback to initials if image link breaks
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          ) : (
                            <span
                              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 shadow-2xs"
                              style={{ backgroundColor: member.avatarColor || '#0ea5e9' }}
                            >
                              {getInitials(member.name)}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                              <span>{member.name}</span>
                              {member.id === currentUser.id && (
                                <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-1.5 py-0.2 rounded">
                                  Bạn
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{member.role}</div>
                          </div>
                        </div>
                      </td>

                      {/* Username */}
                      <td className="py-3 px-3.5 font-mono text-slate-700 whitespace-nowrap">
                        <span className="text-sky-700 font-semibold">@{member.username || 'member'}</span>
                        <div className="text-[11px] text-slate-400 truncate max-w-[150px]">{member.email}</div>
                      </td>

                      {/* Liên hệ */}
                      <td className="py-3 px-3.5 text-slate-600 whitespace-nowrap">
                        <div className="font-mono text-slate-800">{member.phone || 'Chưa cập nhật'}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                          {member.address || 'Chưa có địa chỉ'}
                        </div>
                      </td>

                      {/* Vai trò */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {member.isAdmin ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Quản trị viên</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                            <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                            <span>Thành viên</span>
                          </span>
                        )}
                      </td>

                      {/* Trạng thái */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        {member.isLocked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            <Lock className="w-3 h-3 text-rose-600" />
                            <span>Đã khóa</span>
                          </span>
                        ) : (member.status || 'Đang làm việc') === 'Đang làm việc' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            <span>Đang làm việc</span>
                          </span>
                        ) : (member.status || 'Đang làm việc') === 'Nghỉ phép' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                            <span>Nghỉ phép</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                            <span>{member.status}</span>
                          </span>
                        )}
                      </td>

                      {/* Thao tác */}
                      <td className="py-3 px-3.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(member)}
                            title="Chỉnh sửa thông tin"
                            className="p-1.5 text-sky-700 hover:text-sky-950 hover:bg-sky-100 rounded-lg transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPermMemberId(member.id);
                              setActiveTab('permissions');
                            }}
                            title="Cấu hình phân quyền (RBAC)"
                            className="p-1.5 text-indigo-700 hover:text-indigo-950 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setResetPwdMember(member);
                              setNewPasswordVal('');
                              setShowResetPwd(false);
                              setResetError('');
                            }}
                            title="Đặt lại mã PIN / mật khẩu tài khoản"
                            className="px-2 py-1 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Đặt lại PIN</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleLock(member)}
                            disabled={member.id === currentUser.id}
                            title={member.isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {member.isLocked ? (
                              <Unlock className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Lock className="w-4 h-4 text-rose-500" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleAdminRole(member)}
                            disabled={member.id === currentUser.id}
                            title={member.isAdmin ? 'Hạ quyền xuống Thành viên' : 'Nâng quyền lên Admin'}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <UserCog className="w-4 h-4 text-indigo-600" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingMember(member)}
                            disabled={member.id === currentUser.id || (member.isAdmin && members.filter((m) => m.isAdmin).length <= 1)}
                            title="Xóa tài khoản"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {filteredMembers.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                        Không tìm thấy tài khoản nhân viên nào khớp với bộ lọc.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: MA TRẬN PHÂN QUYỀN (RBAC MATRIX) */}
      {/* ========================================================================= */}
      {currentIsAdmin && activeTab === 'permissions' && (
        <div className="space-y-6">
          {/* Member Selector Bar */}
          <div className="bg-white p-4 rounded-xl border border-sky-200/80 shadow-2xs space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-sky-950 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-sky-600" />
                  <span>Chọn tài khoản để phân quyền:</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Phân quyền độc lập theo từng Module: Xem, Thêm mới, Sửa, Sửa người đảm nhận, Xóa và Xuất dữ liệu
                </p>
              </div>

              {selectedPermMember && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCopyPermsOpen(true)}
                    className="h-8 px-3 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-600" />
                    <span>Sao chép quyền từ...</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleGrantAll}
                    disabled={selectedPermMember.isAdmin}
                    className="h-8 px-3 rounded-lg text-xs font-semibold text-sky-700 bg-sky-100 hover:bg-sky-200 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    Chọn tất cả
                  </button>

                  <button
                    type="button"
                    onClick={handleRevokeAll}
                    disabled={selectedPermMember.isAdmin}
                    className="h-8 px-3 rounded-lg text-xs font-semibold text-rose-700 bg-rose-100 hover:bg-rose-200 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    Bỏ tất cả
                  </button>
                </div>
              )}
            </div>

            {/* Member horizontal chips */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 no-scrollbar">
              {members.map((m) => {
                const isSelected = m.id === selectedPermMemberId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedPermMemberId(m.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white border-transparent shadow-sm'
                        : 'bg-white hover:bg-sky-50/70 text-slate-700 border-sky-200'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                        isSelected ? 'bg-white text-sky-700' : 'text-white'
                      }`}
                      style={{ backgroundColor: isSelected ? undefined : m.avatarColor || '#0ea5e9' }}
                    >
                      {getInitials(m.name)}
                    </span>
                    <span className="font-semibold">{m.name}</span>
                    {m.isAdmin && (
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-800'
                        }`}
                      >
                        Admin
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Presets Row */}
            {selectedPermMember && !selectedPermMember.isAdmin && (
              <div className="pt-2 border-t border-sky-100 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">Cấp quyền theo mẫu (Presets):</span>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('standard')}
                  className="px-2.5 py-1 rounded-md bg-sky-50 text-sky-800 hover:bg-sky-100 border border-sky-200 font-medium cursor-pointer"
                >
                  Kỹ sư tiêu chuẩn (Xem, Thêm, Sửa, Xuất)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('supervisor')}
                  className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border border-indigo-200 font-medium cursor-pointer"
                >
                  Giám sát / Kiểm toán (Chỉ xem &amp; Xuất)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('readonly')}
                  className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 font-medium cursor-pointer"
                >
                  Chỉ xem (Read-only)
                </button>
              </div>
            )}
          </div>

          {/* Matrix Card */}
          {selectedPermMember && (
            <div className="bg-white rounded-xl border border-sky-200/80 shadow-2xs overflow-hidden">
              <div className="p-4 border-b border-sky-200/80 flex items-center justify-between bg-sky-50/50">
                <div className="flex items-center gap-3">
                  <span
                    className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white shadow-2xs"
                    style={{ backgroundColor: selectedPermMember.avatarColor || '#0ea5e9' }}
                  >
                    {getInitials(selectedPermMember.name)}
                  </span>
                  <div>
                    <div className="font-bold text-sky-950 text-sm flex items-center gap-2">
                      <span>{selectedPermMember.name}</span>
                      <span className="font-mono text-xs text-sky-700">(@{selectedPermMember.username})</span>
                      {selectedPermMember.isAdmin ? (
                        <span className="bg-indigo-100 text-indigo-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                          Quản trị viên (Toàn quyền)
                        </span>
                      ) : (
                        <span className="bg-slate-100 text-slate-700 text-[10px] font-medium px-2 py-0.5 rounded-full">
                          Thành viên thường
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Mã NV: <span className="font-mono font-semibold text-slate-700">{selectedPermMember.employeeCode}</span> · Chức danh: {selectedPermMember.role}
                    </div>
                  </div>
                </div>

                {selectedPermMember.isAdmin && (
                  <div className="text-xs text-indigo-700 font-medium bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    <span>Tài khoản Quản trị viên tự động sở hữu mọi quyền hạn trong toàn bộ hệ thống</span>
                  </div>
                )}
              </div>

              {/* Matrix Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-gradient-to-r from-sky-100/90 via-sky-50 to-blue-50/60 border-b border-sky-200 text-sky-950 font-bold uppercase tracking-wider text-[11px]">
                      <th className="py-3 px-4 min-w-[200px]">Phân mục / Module</th>

                      {/* Column header with quick toggle */}
                      {RBAC_ACTIONS.map((action) => (
                        <th key={action} className="py-3 px-3 text-center min-w-[110px]">
                          <button
                            type="button"
                            onClick={() => handleToggleColumn(action)}
                            disabled={selectedPermMember.isAdmin}
                            title={`Bật/tắt quyền ${ACTION_NAMES[action]} cho toàn bộ module phù hợp`}
                            className="inline-flex items-center gap-1 hover:text-sky-700 transition-colors cursor-pointer disabled:cursor-default"
                          >
                            <span>{ACTION_NAMES[action]}</span>
                          </button>
                        </th>
                      ))}

                      <th className="py-3 px-3 text-center min-w-[100px]">Thao tác dòng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-100/70">
                    {MODULE_KEYS.map((modKey) => {
                      const Icon = MODULE_ICONS[modKey] || ClipboardList;
                      const isSettings = modKey === 'settings';
                      const supportsAssign = moduleSupportsAssignAssignee(modKey);
                      const currentPerms = selectedPermMember.permissions || getDefaultMemberPermissions();
                      const modRule = currentPerms[modKey] || getDefaultMemberPermissions()[modKey];

                      return (
                        <tr
                          key={modKey}
                          className={`hover:bg-sky-50/40 transition-colors ${
                            isSettings ? 'bg-amber-50/30' : ''
                          }`}
                        >
                          {/* Module info */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                                <Icon className="w-4 h-4" />
                              </span>
                              <div>
                                <div className="font-semibold text-slate-900 text-xs flex items-center gap-1.5">
                                  <span>{MODULE_NAMES[modKey]}</span>
                                  {isSettings && (
                                    <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.2 rounded">
                                      Admin Only
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] font-mono text-slate-400">{modKey}</div>
                              </div>
                            </div>
                          </td>

                          {/* 6 Permission Checkboxes */}
                          {RBAC_ACTIONS.map((action) => {
                            if (action === 'assign_assignee' && !supportsAssign) {
                              return (
                                <td key={action} className="py-3 px-3 text-center">
                                  <span
                                    className="text-slate-300 font-semibold select-none"
                                    title="Phân mục này không có trường người đảm nhận / xử lý"
                                  >
                                    —
                                  </span>
                                </td>
                              );
                            }

                            const isGranted = Boolean(
                              selectedPermMember.isAdmin
                                ? true
                                : isSettings
                                ? false
                                : modRule[action] ??
                                  (action === 'create'
                                    ? modRule.add
                                    : action === 'update'
                                    ? modRule.edit
                                    : false)
                            );

                            return (
                              <td key={action} className="py-3 px-3 text-center">
                                <label className="inline-flex items-center justify-center cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={isGranted}
                                    disabled={selectedPermMember.isAdmin || isSettings}
                                    onChange={() => handleToggleCell(modKey, action)}
                                    aria-label={`${ACTION_NAMES[action]} - ${MODULE_NAMES[modKey]}`}
                                    className="w-4 h-4 rounded border-sky-300 text-sky-600 focus:ring-sky-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                                  />
                                </label>
                              </td>
                            );
                          })}

                          {/* Row quick toggle */}
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleRow(modKey)}
                              disabled={selectedPermMember.isAdmin || isSettings}
                              className="px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100 rounded-md border border-sky-200 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              Đổi tất cả
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="p-4 bg-sky-50/60 border-t border-sky-200 text-xs text-slate-600 flex flex-col md:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Quyền hạn được lưu tức thì và đồng bộ thời gian thực (Realtime) với cơ sở dữ liệu Supabase.</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  Lưu ý: Quyền <b>Xem (View)</b> là điều kiện tiên quyết để hiển thị module trên Sidebar.
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: CẤU HÌNH THEO MODULE (MODULE CONFIGURATION) */}
      {/* ========================================================================= */}
      {currentIsAdmin && activeTab === 'modules' && (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-xl border border-sky-200/80 shadow-2xs">
            <h2 className="text-sm font-bold text-sky-950 flex items-center gap-2">
              <Boxes className="w-4 h-4 text-sky-600" />
              <span>Tổng quan phân quyền theo từng Module</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kiểm tra nhanh số lượng thành viên có quyền Xem, Thêm mới, Sửa, Sửa người đảm nhận, Xóa và Xuất báo cáo trên từng phân mục
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {MODULE_KEYS.map((modKey) => {
              const Icon = MODULE_ICONS[modKey] || ClipboardList;
              const isSettings = modKey === 'settings';
              const supportsAssign = moduleSupportsAssignAssignee(modKey);

              // Counts
              const viewCount = members.filter((m) => m.isAdmin || (!isSettings && (m.permissions?.[modKey]?.view ?? getDefaultMemberPermissions()[modKey].view))).length;
              const createCount = members.filter((m) => m.isAdmin || (!isSettings && (m.permissions?.[modKey]?.create ?? m.permissions?.[modKey]?.add ?? getDefaultMemberPermissions()[modKey].create))).length;
              const updateCount = members.filter((m) => m.isAdmin || (!isSettings && (m.permissions?.[modKey]?.update ?? m.permissions?.[modKey]?.edit ?? getDefaultMemberPermissions()[modKey].update))).length;
              const assignCount = members.filter((m) => m.isAdmin || (supportsAssign && Boolean(m.permissions?.[modKey]?.assign_assignee))).length;
              const deleteCount = members.filter((m) => m.isAdmin || (!isSettings && (m.permissions?.[modKey]?.delete ?? getDefaultMemberPermissions()[modKey].delete))).length;
              const exportCount = members.filter((m) => m.isAdmin || (!isSettings && (m.permissions?.[modKey]?.export ?? getDefaultMemberPermissions()[modKey].export))).length;

              return (
                <div
                  key={modKey}
                  className="bg-white rounded-xl border border-sky-200/80 p-4 shadow-2xs hover:shadow-sm transition-all space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-100 to-blue-100 text-sky-700 flex items-center justify-center shrink-0 border border-sky-200/70">
                        <Icon className="w-5 h-5 text-sky-700" />
                      </span>
                      <div>
                        <h3 className="font-bold text-slate-900 text-xs">{MODULE_NAMES[modKey]}</h3>
                        <span className="text-[10px] font-mono text-slate-400">{modKey}</span>
                      </div>
                    </div>
                    {isSettings && (
                      <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded">
                        Admin Only
                      </span>
                    )}
                  </div>

                  <div className={`grid ${supportsAssign ? 'grid-cols-6' : 'grid-cols-5'} gap-1 pt-2 border-t border-sky-100 text-center`}>
                    <div className="p-1 rounded bg-sky-50 border border-sky-200/60">
                      <div className="text-[10px] text-slate-500 font-medium">Xem</div>
                      <div className="font-mono font-bold text-sky-900 text-xs mt-0.5">{viewCount}</div>
                    </div>
                    <div className="p-1 rounded bg-emerald-50 border border-emerald-200/60">
                      <div className="text-[10px] text-slate-500 font-medium">Thêm</div>
                      <div className="font-mono font-bold text-emerald-900 text-xs mt-0.5">{createCount}</div>
                    </div>
                    <div className="p-1 rounded bg-indigo-50 border border-indigo-200/60">
                      <div className="text-[10px] text-slate-500 font-medium">Sửa</div>
                      <div className="font-mono font-bold text-indigo-900 text-xs mt-0.5">{updateCount}</div>
                    </div>
                    {supportsAssign && (
                      <div className="p-1 rounded bg-purple-50 border border-purple-200/60">
                        <div className="text-[10px] text-slate-500 font-medium">Gán</div>
                        <div className="font-mono font-bold text-purple-900 text-xs mt-0.5">{assignCount}</div>
                      </div>
                    )}
                    <div className="p-1 rounded bg-rose-50 border border-rose-200/60">
                      <div className="text-[10px] text-slate-500 font-medium">Xóa</div>
                      <div className="font-mono font-bold text-rose-900 text-xs mt-0.5">{deleteCount}</div>
                    </div>
                    <div className="p-1 rounded bg-amber-50 border border-amber-200/60">
                      <div className="text-[10px] text-slate-500 font-medium">Xuất</div>
                      <div className="font-mono font-bold text-amber-900 text-xs mt-0.5">{exportCount}</div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('permissions');
                    }}
                    className="w-full py-1.5 rounded-lg text-xs font-semibold text-sky-700 hover:bg-sky-50 border border-sky-200 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Cấu hình quyền cho module này</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: NHẬT KÝ & SQL SUPABASE (AUDIT LOG & SQL MIGRATION) */}
      {/* ========================================================================= */}
      {currentIsAdmin && activeTab === 'audit_sql' && (
        <div className="space-y-6">
          {/* SQL Setup Migration Box */}
          <div className="bg-slate-900 text-slate-100 rounded-2xl p-5 border border-slate-800 shadow-xl space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 flex items-center justify-center">
                  <HardDrive className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-bold text-white text-sm">
                    Mã SQL Migration: Nâng cấp Bảng Profiles &amp; RBAC trên Supabase
                  </h3>
                  <p className="text-xs text-slate-400">
                    Bổ sung các bảng <code className="text-sky-300">profiles</code>, <code className="text-sky-300">user_permissions</code>, <code className="text-sky-300">modules</code>, <code className="text-sky-300">permissions</code> và mở rộng <code className="text-sky-300">team_members</code>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopySql}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-md shrink-0"
              >
                {copiedSql ? <Check className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />}
                <span>{copiedSql ? 'Đã sao chép SQL!' : 'Sao chép mã SQL'}</span>
              </button>
            </div>

            <div className="text-xs text-slate-300 space-y-1">
              <p className="font-semibold text-sky-300">Cách áp dụng trên Supabase Console:</p>
              <ol className="list-decimal list-inside space-y-0.5 text-slate-400">
                <li>Bấm nút <b>"Sao chép mã SQL"</b> ở trên.</li>
                <li>Mở trang quản trị dự án Supabase của bạn -&gt; Chọn mục <b>SQL Editor</b>.</li>
                <li>Dán toàn bộ mã vào trình soạn thảo và bấm <b>Run (Chạy)</b>.</li>
              </ol>
            </div>

            <div className="relative">
              <pre className="bg-slate-950 text-slate-300 p-4 rounded-xl text-xs font-mono max-h-64 overflow-y-auto border border-slate-800 select-all">
                {RBAC_SYSTEM_SETUP_SQL}
              </pre>
            </div>
          </div>

          {/* Audit Logs Table for RBAC */}
          <div className="bg-white rounded-xl border border-sky-200/80 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <History className="w-4 h-4 text-sky-600" />
                  <span>Nhật ký thay đổi tài khoản &amp; phân quyền (Audit Log)</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Lịch sử mọi thao tác thêm tài khoản, đổi mật khẩu, phân quyền và khóa tài khoản
                </p>
              </div>

              {onRefreshAuditLogs && (
                <button
                  type="button"
                  onClick={onRefreshAuditLogs}
                  className="px-3 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg border border-sky-200 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Làm mới</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-sky-50 border-b border-sky-200 text-sky-950 font-bold uppercase text-[11px]">
                    <th className="py-2.5 px-3">Thời gian</th>
                    <th className="py-2.5 px-3">Người thực hiện</th>
                    <th className="py-2.5 px-3">Hành động</th>
                    <th className="py-2.5 px-3">Chi tiết thay đổi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-100">
                  {auditLogs
                    .filter((l) =>
                      l.targetType === 'member' ||
                      l.targetType === 'system' ||
                      l.action.includes('account') ||
                      l.action.includes('permission') ||
                      l.details.toLowerCase().includes('tài khoản') ||
                      l.details.toLowerCase().includes('quyền')
                    )
                    .slice(0, 50)
                    .map((log) => (
                      <tr key={log.id} className="hover:bg-sky-50/30">
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-500 text-[11px]">
                          {formatDisplayDateTime(log.timestamp || log.formattedTime)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-slate-800">
                          {log.userName}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="bg-sky-100 text-sky-800 font-bold px-2 py-0.5 rounded text-[10px]">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 font-medium">
                          {log.details}
                        </td>
                      </tr>
                    ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400 text-xs">
                        Chưa có nhật ký thay đổi tài khoản hoặc phân quyền nào.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: KẾT NỐI SUPABASE & GOOGLE DRIVE WEBHOOK (ADMIN ONLY) */}
      {/* ========================================================================= */}
      {currentIsAdmin && activeTab === 'connections' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: Supabase Connection & Auto-Sync */}
          <div className="bg-white rounded-2xl border border-sky-200/80 shadow-xs overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <Database className="w-4 h-4 text-emerald-700" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">
                    Cấu hình kết nối Supabase
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Tự động đồng bộ tức thì và cập nhật Realtime toàn bộ 8 bảng dữ liệu
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                    isSupabaseConnected
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isSupabaseConnected ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                  {isSupabaseConnected ? 'Đã kết nối · Realtime bật' : 'Chưa kết nối'}
                </span>
                {sbUrl.trim() === DEFAULT_SUPABASE_URL &&
                sbAnonKey.trim() === DEFAULT_SUPABASE_ANON_KEY ? (
                  <span className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 whitespace-nowrap">
                    URL mặc định hệ thống
                  </span>
                ) : sbUrl.trim() || sbAnonKey.trim() ? (
                  <span className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium rounded-lg bg-blue-50 border border-blue-200 text-blue-800 whitespace-nowrap">
                    URL tùy chỉnh
                  </span>
                ) : null}
              </div>
            </div>

            <form onSubmit={handleSaveSupabase} className="p-5 space-y-4 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-900 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Mọi thao tác thêm, sửa, xóa, đổi trạng thái, cập nhật tiến độ, điều chỉnh tồn kho hoặc phân quyền đều tự động đẩy thẳng lên Supabase ngay lập tức và đồng bộ chéo sang thiết bị khác.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="settings-sb-url"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Supabase Project URL
                  </label>
                  <input
                    id="settings-sb-url"
                    type="url"
                    value={sbUrl}
                    onChange={(e) => setSbUrl(e.target.value)}
                    placeholder={DEFAULT_SUPABASE_URL}
                    className="w-full h-10 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="settings-sb-key"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Supabase Anon / Publishable Key
                  </label>
                  <textarea
                    id="settings-sb-key"
                    rows={3}
                    value={sbAnonKey}
                    onChange={(e) => setSbAnonKey(e.target.value)}
                    placeholder={DEFAULT_SUPABASE_ANON_KEY}
                    className="w-full p-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
                    Hệ thống đã tích hợp sẵn thông tin dự án Supabase mặc định (<span className="font-mono font-semibold text-slate-700">rwoqokaoxkqvxznrnriq.supabase.co</span>) để mọi thiết bị hoặc trình duyệt mới tự động kết nối và đồng bộ ngay. Chỉ thay đổi nếu bạn chuyển sang dự án Supabase riêng.
                  </p>
                </div>

                {sbTestResult && (
                  <div
                    className={`rounded-lg px-3.5 py-2.5 text-xs border flex items-start gap-2 ${
                      sbTestResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {sbTestResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    )}
                    <span>{sbTestResult.message}</span>
                  </div>
                )}

                {(onRefreshWorkspace || onPushWorkspace) && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-500 mr-1">
                      Công cụ đồng bộ Admin:
                    </span>
                    {onRefreshWorkspace && (
                      <button
                        type="button"
                        disabled={isSyncingAllSb}
                        onClick={async () => {
                          setIsSyncingAllSb(true);
                          try {
                            await onRefreshWorkspace();
                            showToast('Đã tải lại dữ liệu mới nhất từ Supabase!');
                          } catch (err) {
                            showToast(
                              err instanceof Error ? err.message : 'Lỗi tải dữ liệu từ Supabase.',
                              'error'
                            );
                          } finally {
                            setIsSyncingAllSb(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncingAllSb ? 'animate-spin' : ''}`} />
                        <span>Tải lại từ Supabase</span>
                      </button>
                    )}
                    {onPushWorkspace && (
                      <button
                        type="button"
                        disabled={isSyncingAllSb}
                        onClick={async () => {
                          setIsSyncingAllSb(true);
                          try {
                            const msg = await onPushWorkspace();
                            showToast(msg);
                          } catch (err) {
                            showToast(
                              err instanceof Error ? err.message : 'Lỗi đồng bộ toàn bộ lên Supabase.',
                              'error'
                            );
                          } finally {
                            setIsSyncingAllSb(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        <CloudUpload className="w-3.5 h-3.5" />
                        <span>Đồng bộ toàn bộ lên Supabase</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isTestingSb}
                    onClick={() => void handleTestSupabase()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isTestingSb ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wifi className="w-3.5 h-3.5 text-emerald-700" />
                    )}
                    <span>Kiểm tra kết nối</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRestoreDefaultSupabase}
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                    title="Khôi phục về dự án Supabase mặc định của hệ thống và kết nối lại ngay"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Khôi phục mặc định</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDisconnectSupabase}
                    className="inline-flex items-center gap-1 px-2 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer whitespace-nowrap"
                    title="Ngắt kết nối Supabase tạm thời trên trình duyệt này"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Ngắt kết nối</span>
                  </button>
                </div>

                <button
                  type="submit"
                  className="ml-auto px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer shadow-xs whitespace-nowrap"
                >
                  Lưu &amp; Kết nối
                </button>
              </div>
            </form>
          </div>

          {/* Card 2: Google Drive Webhook Config */}
          <div className="bg-white rounded-2xl border border-sky-200/80 shadow-xs overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                  <HardDrive className="w-4 h-4 text-blue-600" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Cấu hình Google Drive Webhook
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Tải file bản vẽ, dán ảnh Ctrl+V và lưu ảnh linh kiện qua Apps Script
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center px-2.5 py-1 text-[11px] font-medium rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 whitespace-nowrap shrink-0">
                {driveWebhookInput.trim() === DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL || !driveWebhookInput.trim()
                  ? 'URL mặc định hệ thống'
                  : 'URL tùy chỉnh'}
              </span>
            </div>

            <form onSubmit={handleSaveDriveWebhook} className="p-5 space-y-4 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                {driveWebhookError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg">
                    {driveWebhookError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="settings-drive-webhook-url"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Google Apps Script Web App URL
                  </label>
                  <input
                    id="settings-drive-webhook-url"
                    type="url"
                    value={driveWebhookInput}
                    onChange={(e) => setDriveWebhookInput(e.target.value)}
                    placeholder={DEFAULT_GOOGLE_DRIVE_WEBHOOK_URL}
                    className="w-full h-10 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
                    Hệ thống đã tích hợp sẵn URL Webhook mặc định để mọi máy tính upload/dán ảnh vào thư mục <span className="font-mono font-semibold text-slate-700">DU_AN_TU_DONG_HOA_FILES</span>. Chỉ thay đổi nếu bạn triển khai Apps Script riêng.
                  </p>
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAppsScript((prev) => !prev)}
                    className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Code2 className="w-4 h-4 text-blue-600" />
                      <span>Mã mẫu Google Apps Script (Web App)</span>
                    </span>
                    <span>{showAppsScript ? 'Ẩn mã' : 'Xem mã'}</span>
                  </button>

                  {showAppsScript && (
                    <div className="p-3 bg-slate-950 text-slate-100 space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Quyền truy cập khi Deploy: Anyone (Bất kỳ ai)</span>
                        <button
                          type="button"
                          onClick={() => void handleCopyAppsScript()}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
                        >
                          {copiedAppsScript ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedAppsScript ? 'Đã chép' : 'Sao chép mã'}</span>
                        </button>
                      </div>
                      <pre className="text-[11px] font-mono overflow-x-auto max-h-56 leading-relaxed">
                        {DRIVE_APPS_SCRIPT_SNIPPET}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleRestoreDefaultDriveWebhook}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Khôi phục URL mặc định</span>
                </button>

                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer shadow-xs"
                >
                  Lưu cấu hình Webhook
                </button>
              </div>
            </form>
          </div>

          {/* Card 3: Sao lưu dữ liệu định kỳ (Backup) - Admin Only */}
          <section
            id="system-backup-card"
            data-testid="system-backup-card"
            aria-label="Sao lưu dữ liệu định kỳ (Backup)"
            className="lg:col-span-2 bg-white rounded-2xl border border-sky-200/80 shadow-xs overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
                  <FileJson className="w-4 h-4 text-indigo-700" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900">
                    Sao lưu dữ liệu định kỳ (Backup)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Đóng gói toàn bộ dữ liệu vận hành hiện tại thành 1 file JSON chuẩn để lưu trữ an toàn trên máy tính hoặc USB
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 whitespace-nowrap shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Chỉ dành cho Quản trị viên (Admin)</span>
              </span>
            </div>

            <div className="p-5 space-y-4">
              {/* Record Counts Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {[
                  { label: 'Máy / Dự án', value: backupCounts.machines },
                  { label: 'Kế hoạch công việc', value: backupCounts.tasks },
                  { label: 'Tăng ca (OT)', value: backupCounts.overtimeEntries },
                  { label: 'Vật tư mua hàng', value: backupCounts.purchaseMaterials },
                  { label: 'Kho dự phòng', value: backupCounts.spareParts },
                  { label: 'Nhật ký sự cố', value: backupCounts.incidents },
                  { label: 'Thành viên & RBAC', value: backupCounts.members },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5"
                  >
                    <p className="text-[11px] font-medium text-slate-500 truncate">
                      {stat.label}
                    </p>
                    <p className="mt-1 text-lg font-extrabold font-mono tabular-nums text-slate-900">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {lastBackupInfo && (
                <div
                  role="status"
                  className="rounded-xl px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Đã tạo và tải xuống{' '}
                    <strong className="font-mono">{lastBackupInfo.filename}</strong> (
                    {lastBackupInfo.totalRecords} bản ghi) lúc {lastBackupInfo.timeLabel}.
                  </span>
                </div>
              )}

              {backupRestoreError && (
                <div
                  role="alert"
                  className="rounded-xl px-3.5 py-2.5 bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{backupRestoreError}</span>
                </div>
              )}

              {pendingRestorePayload && (
                <div className="rounded-xl p-3.5 bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold">
                        Xác nhận khôi phục từ file{' '}
                        <span className="font-mono">{pendingRestoreFileName}</span>
                      </p>
                      <p className="text-amber-900">
                        File chứa {pendingRestorePayload.machines?.length ?? 0} máy/dự án,{' '}
                        {pendingRestorePayload.tasks.length} công việc,{' '}
                        {pendingRestorePayload.overtimeEntries.length} bản ghi tăng ca,{' '}
                        {pendingRestorePayload.materials?.length ?? 0} vật tư &amp; linh kiện,{' '}
                        {pendingRestorePayload.incidents?.length ?? 0} sự cố và{' '}
                        {pendingRestorePayload.members.length} thành viên. Thao tác này sẽ ghi đè dữ liệu hiện tại.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={isRestoringBackup}
                      onClick={() => {
                        setPendingRestorePayload(null);
                        setPendingRestoreFileName('');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={isRestoringBackup}
                      onClick={() => void handleConfirmRestoreBackup()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 cursor-pointer disabled:opacity-50"
                    >
                      {isRestoringBackup && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>
                        {isRestoringBackup
                          ? 'Đang khôi phục...'
                          : 'Xác nhận khôi phục dữ liệu'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Khuyến nghị tải bản sao lưu định kỳ mỗi tuần hoặc cuối tháng. Định dạng tên file:{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]">
                    AUTO1_Backup_YYYY-MM-DD.json
                  </code>
                </p>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onRestoreBackup && (
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
                      <UploadCloud className="w-4 h-4 text-slate-500" aria-hidden="true" />
                      <span>Khôi phục từ file .json</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={(e) => void handleRestoreFileSelected(e)}
                        className="sr-only"
                      />
                    </label>
                  )}

                  <button
                    type="button"
                    disabled={isExportingBackup}
                    onClick={handleDownloadSystemBackup}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isExportingBackup ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Tải bản sao lưu toàn hệ thống (.json)</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: THÊM / SỬA TÀI KHOẢN (ADD / EDIT ACCOUNT MODAL) */}
      {/* ========================================================================= */}
      {isAccountModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-sky-200 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 bg-gradient-to-r from-sky-500 to-blue-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
                  <UserPlus className="w-4 h-4 text-white" />
                </span>
                <h3 className="text-base font-bold">
                  {editingMember ? 'Chỉnh sửa thông tin nhân viên' : 'Thêm tài khoản nhân viên mới'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Avatar section */}
              <div className="flex items-center gap-4 p-3 bg-sky-50/60 rounded-xl border border-sky-100">
                <div className="relative shrink-0">
                  {formAvatarUrl ? (
                    <img
                      src={formAvatarUrl}
                      alt="Avatar Preview"
                      className="w-16 h-16 rounded-full object-cover border-2 border-sky-300 shadow-sm"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-sky-500 text-white flex items-center justify-center text-lg font-bold shadow-sm">
                      {formName ? getInitials(formName) : 'NV'}
                    </div>
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <label className="block text-xs font-bold text-sky-950">
                    Ảnh đại diện nhân viên (Google Drive / Upload)
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-sky-100 text-sky-700 border border-sky-300 transition-colors cursor-pointer inline-flex items-center gap-1.5">
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>
                        {isUploadingAvatar
                          ? IMAGE_OPTIMIZE_PROGRESS_TEXT
                          : 'Tải ảnh lên'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFileChange}
                        disabled={isUploadingAvatar}
                        className="hidden"
                      />
                    </label>
                    {formAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setFormAvatarUrl('')}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                      >
                        Gỡ ảnh
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    {driveAccessToken
                      ? 'Đã kết nối Google Drive: ảnh sẽ được upload trực tiếp lên Drive của nhóm.'
                      : 'Chưa kết nối Drive: ảnh sẽ được tối ưu và lưu cục bộ.'}
                  </p>
                </div>
              </div>

              {/* Basic Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Họ và tên <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ví dụ: Nguyễn Văn A"
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mã nhân viên (duy nhất) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="Ví dụ: AT-001"
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên đăng nhập (Username) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    placeholder="Ví dụ: a.nguyen"
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mật khẩu <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder="Mặc định: 123"
                      className="w-full h-9 pl-3 pr-8 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Chức danh / Vị trí
                  </label>
                  <input
                    type="text"
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                    placeholder="Ví dụ: Kỹ sư Lắp ráp & Cơ khí"
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Trạng thái làm việc
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as EmployeeStatus)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer"
                  >
                    {EMPLOYEE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="Ví dụ: 0912345678"
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="Ví dụ: member@automation.vn"
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Địa chỉ thường trú
                </label>
                <input
                  type="text"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Ví dụ: Hà Nội / Bắc Ninh / Thái Nguyên"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                />
              </div>

              {/* Role Checkbox */}
              <div className="p-3 bg-indigo-50/70 rounded-xl border border-indigo-200 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    <span>Cấp vai trò Quản trị viên (Admin)</span>
                  </div>
                  <p className="text-[11px] text-indigo-700 mt-0.5">
                    Admin có toàn quyền truy cập mục Cài đặt hệ thống và toàn bộ 10 module tác nghiệp.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsAdmin}
                    onChange={(e) => setFormIsAdmin(e.target.checked)}
                    className="w-5 h-5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                </label>
              </div>

              {/* Modal Buttons */}
              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSavingAccount}
                  onClick={() => setIsAccountModalOpen(false)}
                  className="h-9 px-4 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSavingAccount}
                  className="h-9 px-5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 transition-all shadow-sm cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isSavingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isSavingAccount
                      ? 'Đang lưu...'
                      : editingMember
                      ? 'Lưu thay đổi'
                      : 'Tạo tài khoản'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ĐỔI MẬT KHẨU (RESET PASSWORD MODAL) */}
      {/* ========================================================================= */}
      {resetPwdMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-sky-200 rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4" />
                <h3 className="text-sm font-bold">Đổi mật khẩu tài khoản</h3>
              </div>
              <button
                type="button"
                disabled={isSavingResetPwd}
                onClick={() => setResetPwdMember(null)}
                className="p-1 rounded-md text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveResetPassword();
              }}
              className="p-5 space-y-4 text-xs"
            >
              <p className="text-slate-600">
                Nhập mật khẩu mới cho tài khoản{' '}
                <b className="text-slate-900">{resetPwdMember.name}</b> (@{resetPwdMember.username}):
              </p>

              {resetError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                  {resetError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Mật khẩu mới</label>
                <div className="relative">
                  <input
                    type={showResetPwd ? 'text' : 'password'}
                    value={newPasswordVal}
                    onChange={(e) => setNewPasswordVal(e.target.value)}
                    placeholder="Nhập mật khẩu mới..."
                    autoFocus
                    className="w-full h-9 pl-3 pr-9 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPwd((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title={showResetPwd ? 'Ẩn mật khẩu' : 'Xem trước mật khẩu'}
                  >
                    {showResetPwd ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={isSavingResetPwd}
                  onClick={() => setResetPwdMember(null)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 bg-slate-100 hover:bg-slate-200 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingResetPwd}
                  className="px-4 py-1.5 rounded-lg text-white font-bold bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isSavingResetPwd ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>{isSavingResetPwd ? 'Đang lưu...' : 'Lưu MK'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SAO CHÉP PHÂN QUYỀN (COPY PERMISSIONS MODAL) */}
      {/* ========================================================================= */}
      {isCopyPermsOpen && selectedPermMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-sky-200 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-gradient-to-r from-sky-500 to-blue-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Copy className="w-4 h-4" />
                <h3 className="text-sm font-bold">Sao chép quyền từ tài khoản khác</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCopyPermsOpen(false)}
                className="p-1 rounded-md text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600">
                Chọn tài khoản nguồn để sao chép toàn bộ bảng phân quyền sang{' '}
                <b className="text-sky-950">{selectedPermMember.name}</b>:
              </p>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tài khoản nguồn:</label>
                <select
                  value={copySourceMemberId}
                  onChange={(e) => setCopySourceMemberId(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 cursor-pointer"
                >
                  <option value="">-- Chọn tài khoản mẫu --</option>
                  {members
                    .filter((m) => m.id !== selectedPermMember.id)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.employeeCode} - {m.isAdmin ? 'Admin' : 'Thành viên'})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsCopyPermsOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={!copySourceMemberId}
                  onClick={handleCopyPermissions}
                  className="px-4 py-1.5 rounded-lg text-white font-bold bg-sky-600 hover:bg-sky-700 transition-colors shadow-xs cursor-pointer disabled:opacity-40"
                >
                  Xác nhận sao chép
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: XÁC NHẬN XÓA TÀI KHOẢN (DELETE CONFIRMATION MODAL) */}
      {/* ========================================================================= */}
      {deletingMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-rose-200 rounded-2xl w-full max-w-sm overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-gradient-to-r from-rose-500 to-red-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-white" />
                <h3 className="text-sm font-bold">Xác nhận xóa tài khoản</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingMember(null)}
                className="p-1 rounded-md text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-700 leading-relaxed">
                Bạn có chắc chắn muốn xóa tài khoản nhân viên{' '}
                <b className="text-rose-600">{deletingMember.name}</b> (Mã NV:{' '}
                {deletingMember.employeeCode})?
              </p>
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px]">
                Hành động này sẽ xóa vĩnh viễn tài khoản khỏi hệ thống và đồng bộ lên cơ sở dữ liệu Supabase.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setDeletingMember(null)}
                  className="px-3 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={handleDeleteMemberConfirm}
                  className="px-4 py-1.5 rounded-lg text-white font-bold bg-rose-600 hover:bg-rose-700 transition-colors shadow-xs cursor-pointer"
                >
                  Xác nhận xóa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
