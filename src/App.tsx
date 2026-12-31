import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { AlertCircle, AlertTriangle, CheckCircle2, RefreshCw, X } from 'lucide-react';
import { AttachmentPreviewModal } from './components/AttachmentPreviewModal';
import { AuditLogView } from './components/AuditLogView';
import {
  ChangePinActionResult,
  ChangePinModal,
} from './components/ChangePinModal';
import { DashboardView } from './components/DashboardView';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { DriveView } from './components/DriveView';
import { FilterToolbar } from './components/FilterToolbar';
import { GoogleDriveWebhookModal } from './components/GoogleDriveWebhookModal';
import { Header } from './components/Header';
import { ImageLightboxModal } from './components/ImageLightboxModal';
import { IncidentFormModal } from './components/IncidentFormModal';
import { IncidentsView } from './components/IncidentsView';
import { LoansView } from './components/LoansView';
import {
  LowStockPurchaseAlertModal,
  LowStockPurchaseSelection,
} from './components/LowStockPurchaseAlertModal';
import { MachineDetailModal } from './components/MachineDetailModal';
import { MachineFormModal } from './components/MachineFormModal';
import { MachineQrModal } from './components/MachineQrModal';
import { QuickAddMachineInput } from './components/MachineSelectWithQuickAdd';
import { MachinesView } from './components/MachinesView';
import { LoginView } from './components/LoginView';
import { MaterialFormModal } from './components/MaterialFormModal';
import { MaterialQuantityAdjustmentPayload } from './components/MaterialStockModal';
import { MaterialExcelImportMode } from './components/MaterialsExcelImportModal';
import {
  AddToSparePartsInput,
  MaterialsView,
} from './components/MaterialsView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OvertimeView } from './components/OvertimeView';
import { PersonalNotesView } from './components/PersonalNotesView';
import { ProfileAvatarModal } from './components/ProfileAvatarModal';
import { QuickNoteModal } from './components/QuickNoteModal';
import { Sidebar } from './components/Sidebar';
import { StockAdjustmentPayload } from './components/SparePartStockModal';
import { SparePartsView } from './components/SparePartsView';
import { SparePartMaterialSelection } from './components/SparePartMaterialPickerModal';
import { ReportsHubView } from './components/report/ReportsHubView';
import { SummaryExportView } from './components/SummaryExportView';
import { SummaryStrip } from './components/SummaryStrip';
import { SupabaseConfigModal } from './components/SupabaseConfigModal';
import {
  SETTINGS_TAB_LABELS,
  SettingsTab,
  SystemSettingsView,
} from './components/settings/SystemSettingsView';
import { TaskFormModal } from './components/TaskFormModal';
import { TeamModal } from './components/TeamModal';
import { UserSwitchModal } from './components/UserSwitchModal';
import { WorkplanTable } from './components/WorkplanTable';
import { isImageFile } from './utils/imageCompressor';
import {
  LowStockReplenishmentAlert,
  createReplenishmentMaterialFromAlert,
  reconcileIncidentSpareParts,
} from './utils/incidentSpareParts';
import {
  DEFAULT_MEMBER_PIN,
  buildAdminResetPinAuditMessage,
  buildSelfPinChangeAuditMessage,
} from './utils/pinAuth';
import {
  DEFAULT_UI_PREFERENCES,
  UiPreferences,
  applyUiPreferencesToDocument,
  normalizeUiPreferences,
  resolveMemberUiPreferences,
  saveUserUiPreferences,
} from './utils/uiPreferences';
import { setActiveUiDateTimePreferences } from './utils/dateFormat';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/googleAuth';
import {
  formatSupabaseError,
  isSupabaseConfigured,
} from './services/supabaseClient';
import {
  AttachmentRow,
  AuditLogErrorState,
  IncidentRow,
  MachineRow,
  MaterialRow,
  OvertimeRow,
  SupabaseRealtimeChangeEvent,
  TeamMemberRow,
  WorkTaskRow,
  applyAttachmentRealtimeToIncidents,
  applyAttachmentRealtimeToTasks,
  applyRealtimeChangeToAuditLogs,
  fetchAuditLogsPageFromSupabase,
  fetchIncidentsForPeriodFromSupabase,
  fetchMachinesFromSupabase,
  fetchMaterialsFromSupabase,
  fetchMembersFromSupabase,
  fetchOvertimeForPeriodFromSupabase,
  fetchWorkTasksForPeriodFromSupabase,
  fetchWorkspaceFromSupabase,
  getAuditCutoffIso,
  insertAuditLogToSupabase,
  mapIncidentFromRow,
  mapMachineFromRow,
  mapMaterialFromRow,
  mapMemberFromRow,
  mapOvertimeFromRow,
  mapTaskFromRow,
  mergeRecordsById,
  pushWorkspaceToSupabase,
  removeRecordById,
  subscribeToSupabaseRealtime,
  syncDeleteIncident,
  syncDeleteMachine,
  syncDeleteMaterial,
  syncDeleteAllMaterials,
  syncDeleteOvertime,
  syncDeleteOvertimeBatch,
  syncDeleteTask,
  syncNormalizeMaterialsPcsBatch,
  syncOverwriteMaterialLinksBatch,
  syncSaveAllMembers,
  syncSaveSingleMember,
  syncUpdateMemberPin,
  syncUpdateMemberUiPreferences,
  syncUpsertIncident,
  syncUpsertMachine,
  syncUpsertMaterial,
  syncUpsertMaterialBatch,
  syncUpsertOvertime,
  syncUpsertOvertimeBatch,
  syncUpsertTask,
  toAuditLogErrorState,
  toMaterialErrorState,
  upsertRecordById,
} from './services/supabaseSync';
import {
  AppSection,
  AttachmentItem,
  AuditAction,
  AuditLogEntry,
  AuditTargetType,
  DriveAuthProps,
  INCIDENT_SEVERITY_LABELS,
  IncidentEntry,
  IncidentStatus,
  MachineProject,
  MachineStageKey,
  MachineStatus,
  MaterialItem,
  MaterialStatus,
  ModuleKey,
  OvertimeEntry,
  TaskFilter,
  TaskStatus,
  TeamMember,
  WorkTask,
  WorkspaceBackupPayload,
} from './types/workplan';
import type { LoanFormPayloadInput, LoanViewItem } from './types/loan';
import type {
  PersonalNote,
  PersonalNoteInput,
  TaskPrefillDraft,
} from './types/personalNote';
import {
  buildTaskPrefillFromNote,
  createPersonalNoteId,
  deletePersonalNoteForUser,
  fetchPersonalNotesForUser,
  loadPersonalNotesFromStorage,
  savePersonalNotesToStorage,
  sortPersonalNotes,
  toPersonalNotesErrorState,
  upsertPersonalNoteForUser,
} from './services/personalNotesSync';
import {
  BomMaterialSelection,
  buildBomMaterialsForMachine,
  createMachineId,
  loadMachinesFromStorage,
} from './utils/machines';
import {
  computeSixStageAveragePct,
  extractMachineIdFromSearch,
} from './utils/machineQr';
import {
  createIncidentId,
  createMaterialId,
  getIncidentSeverity,
  loadIncidentsFromStorage,
  loadMaterialsFromStorage,
} from './utils/operations';
import {
  matchMaterialLinksFromExcelBatch,
  normalizeMaterialUnit,
  reconcileMaterialImportBatch,
  sanitizeSafeHttpUrl,
} from './utils/materialExcel';
import {
  SparePartDuplicateMode,
  SparePartViewItem,
  batchAddMaterialsToSpareParts,
  buildSparePartMaterialPayload,
  createOrMergeSparePartFromMaterial,
  createPurchaseRequestFromSparePart,
  isSparePartItem,
  parseSparePartNotes,
  reconcileSparePartImportBatch,
  splitMaterialsByCategory,
} from './utils/spareParts';
import {
  buildLoanMaterialPayload,
  buildLoanReturnPayload,
  isLoanItem,
} from './utils/loans';
import {
  SIDEBAR_COLLAPSED_KEY,
  createOvertimeId,
  loadOvertimeFromStorage,
} from './utils/overtime';
import {
  DEFAULT_TEAM_MEMBERS,
  MEMBERS_STORAGE_KEY,
  clampProgress,
  computeSummaryStats,
  createTaskId,
  deduplicateMembersById,
  diffIsoDays,
  filterTasks,
  getTodayIsoDate,
  loadMembersFromStorage,
  loadTasksFromStorage,
  resolveCompletedAtForStatus,
  resolveProgressForStatus,
  saveToStorage,
} from './utils/workplan';
import {
  ACTIVE_USER_STORAGE_KEY,
  canAssignAssignee,
  canDeleteTask,
  canEditTask,
  hasPermission,
  isUserAdmin,
} from './utils/rbac';
import {
  AUDIT_STORAGE_KEY,
  createAuditEntry,
  loadAuditLogsFromStorage,
} from './utils/auditLog';
import { DEFAULT_TIME_RANGE } from './utils/listPagination';

const INITIAL_FILTER: TaskFilter = {
  status: 'all',
  assigneeId: 'all',
  machineId: 'all',
  search: '',
  timeRange: DEFAULT_TIME_RANGE,
  includeCompletedLate: false,
};

export default function App() {
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const COMPACT_SIDEBAR_BREAKPOINT = 1280;
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      if (
        typeof window !== 'undefined' &&
        window.innerWidth < COMPACT_SIDEBAR_BREAKPOINT
      ) {
        return true;
      }
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const prevViewportWidthRef = useRef<number>(
    typeof window !== 'undefined' ? window.innerWidth : COMPACT_SIDEBAR_BREAKPOINT
  );
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const configured = isSupabaseConfigured();
  const [tasks, setTasks] = useState<WorkTask[]>(() =>
    configured ? [] : loadTasksFromStorage(window.localStorage)
  );
  const [machines, setMachines] = useState<MachineProject[]>(() =>
    configured
      ? []
      : loadMachinesFromStorage(
          window.localStorage,
          loadTasksFromStorage(window.localStorage)
        )
  );
  const [members, setMembers] = useState<TeamMember[]>(() =>
    configured ? [] : loadMembersFromStorage(window.localStorage)
  );
  const [overtimeEntries, setOvertimeEntries] = useState<OvertimeEntry[]>(() =>
    configured ? [] : loadOvertimeFromStorage(window.localStorage)
  );
  const [materials, setMaterials] = useState<MaterialItem[]>(() =>
    configured ? [] : loadMaterialsFromStorage(window.localStorage)
  );
  const [incidents, setIncidents] = useState<IncidentEntry[]>(() =>
    configured ? [] : loadIncidentsFromStorage(window.localStorage)
  );

  const [filter, setFilter] = useState<TaskFilter>(INITIAL_FILTER);
  const [storageError, setStorageError] = useState<string | null>(null);

  const [isMachineModalOpen, setIsMachineModalOpen] = useState(false);
  const [editingMachine, setEditingMachine] = useState<MachineProject | null>(
    null
  );
  const [detailMachineId, setDetailMachineId] = useState<string | null>(null);
  const [qrMachine, setQrMachine] = useState<MachineProject | null>(null);
  const PENDING_QR_MACHINE_KEY = 'auto1_pending_qr_machine_id';
  const [pendingQrMachineId, setPendingQrMachineId] = useState<string | null>(() => {
    try {
      const fromUrl = extractMachineIdFromSearch(window.location.search);
      if (fromUrl) {
        window.sessionStorage.setItem(PENDING_QR_MACHINE_KEY, fromUrl);
        return fromUrl;
      }
      return window.sessionStorage.getItem(PENDING_QR_MACHINE_KEY);
    } catch {
      return null;
    }
  });

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkTask | null>(null);
  const [taskDefaultMachineId, setTaskDefaultMachineId] = useState<
    string | undefined
  >(undefined);
  const [taskPrefillDraft, setTaskPrefillDraft] =
    useState<TaskPrefillDraft | null>(null);

  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<MaterialItem | null>(
    null
  );
  const [materialDefaultMachineId, setMaterialDefaultMachineId] = useState<
    string | undefined
  >(undefined);

  const [isIncidentModalOpen, setIsIncidentModalOpen] = useState(false);
  const [editingIncident, setEditingIncident] = useState<IncidentEntry | null>(
    null
  );
  const [incidentDefaultMachineId, setIncidentDefaultMachineId] = useState<
    string | undefined
  >(undefined);
  const [lowStockAlerts, setLowStockAlerts] = useState<
    LowStockReplenishmentAlert[]
  >([]);

  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [isChangePinModalOpen, setIsChangePinModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [deletingTask, setDeletingTask] = useState<WorkTask | null>(null);
  const [previewAttachment, setPreviewAttachment] =
    useState<AttachmentItem | null>(null);
  const [isDriveWebhookModalOpen, setIsDriveWebhookModalOpen] = useState(false);
  const [lightboxImages, setLightboxImages] = useState<AttachmentItem[]>([]);
  const [lightboxInitialIndex, setLightboxInitialIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState(false);
  const [isSupabaseConnected, setIsSupabaseConnected] = useState<boolean>(configured);
  const [isSupabaseLoading, setIsSupabaseLoading] = useState<boolean>(configured);
  const [isSupabaseSyncing, setIsSupabaseSyncing] = useState<boolean>(false);
  const [supabaseError, setSupabaseError] = useState<string | null>(null);

  const AUTH_SESSION_KEY = 'automation_auth_session_user_id_v2';

  const [currentUser, setCurrentUser] = useState<TeamMember | null>(() => {
    try {
      const sessionUserId =
        window.sessionStorage.getItem(AUTH_SESSION_KEY) ||
        window.localStorage.getItem(AUTH_SESSION_KEY);
      if (!sessionUserId) {
        return null;
      }
      if (configured) {
        // Khi có Supabase: chỉ dùng cache nếu đã từng đồng bộ từ Supabase, không ghi đè bằng mật khẩu mặc định
        const cachedRaw = window.localStorage.getItem(MEMBERS_STORAGE_KEY);
        if (!cachedRaw) return null;
      }
      const loaded = loadMembersFromStorage(window.localStorage);
      const found = loaded.find((m) => m.id === sessionUserId);
      if (found && !found.isLocked) {
        return found;
      }
    } catch {
      // ignore
    }
    // Bắt buộc đăng nhập: Chưa có session thì hiển thị màn hình Login
    return null;
  });

  const [isUserSwitchModalOpen, setIsUserSwitchModalOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() =>
    configured ? [] : loadAuditLogsFromStorage(window.localStorage)
  );
  const [isAuditLoading, setIsAuditLoading] = useState(false);
  const [isLoadingOlderAudit, setIsLoadingOlderAudit] = useState(false);
  const [hasMoreAuditLogs, setHasMoreAuditLogs] = useState(false);
  const [hasLoadedAllAudit, setHasLoadedAllAudit] = useState(false);
  const auditOldestTimestampRef = useRef<string | null>(null);
  const [auditError, setAuditError] = useState<AuditLogErrorState | null>(null);

  const [loadedTaskYears, setLoadedTaskYears] = useState<Set<number>>(
    () => new Set([new Date().getFullYear()])
  );
  const [hasLoadedAllTaskYears, setHasLoadedAllTaskYears] = useState(false);
  const [isLoadingOlderTasks, setIsLoadingOlderTasks] = useState(false);

  const [loadedIncidentYears, setLoadedIncidentYears] = useState<Set<number>>(
    () => new Set([new Date().getFullYear()])
  );
  const [hasLoadedAllIncidentYears, setHasLoadedAllIncidentYears] = useState(false);
  const [isLoadingOlderIncidents, setIsLoadingOlderIncidents] = useState(false);

  const [loadedOvertimeYears, setLoadedOvertimeYears] = useState<Set<number>>(
    () => new Set([new Date().getFullYear()])
  );
  const [hasLoadedAllOvertimeYears, setHasLoadedAllOvertimeYears] = useState(false);
  const [isLoadingOlderOvertime, setIsLoadingOlderOvertime] = useState(false);

  const workspaceInFlightRef = useRef<Promise<void> | null>(null);
  const auditInFlightRef = useRef<Promise<void> | null>(null);

  const [materialError, setMaterialError] = useState<AuditLogErrorState | null>(null);
  const [spareError, setSpareError] = useState<AuditLogErrorState | null>(null);
  const [loanError, setLoanError] = useState<AuditLogErrorState | null>(null);
  const currentUserRef = useRef<TeamMember | null>(currentUser);
  currentUserRef.current = currentUser;
  const membersRef = useRef<TeamMember[]>(members);
  membersRef.current = members;
  const recentAuditSignatureRef = useRef<{ sig: string; at: number } | null>(
    null
  );

  const [isNormalizingPcs, setIsNormalizingPcs] = useState(false);
  const [settingsRequestedTab, setSettingsRequestedTab] =
    useState<SettingsTab | null>(null);
  const [activeSettingsTab, setActiveSettingsTab] =
    useState<SettingsTab>('appearance');
  const [uiPreferences, setUiPreferences] = useState<UiPreferences>(() =>
    resolveMemberUiPreferences(currentUser, window.localStorage)
  );
  const [isSyncingUiPrefs, setIsSyncingUiPrefs] = useState(false);
  const [uiPrefsSyncStatus, setUiPrefsSyncStatus] = useState<string | null>(null);
  const uiPrefsSyncCounterRef = useRef(0);

  const [pushToast, setPushToast] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [isRefreshCooldown, setIsRefreshCooldown] = useState(false);
  const [refreshToast, setRefreshToast] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const refreshCooldownTimerRef = useRef<number | null>(null);
  const refreshToastTimerRef = useRef<number | null>(null);
  const hasCompletedInitialLoadRef = useRef(false);
  const swrInFlightRef = useRef<Set<string>>(new Set());
  const swrLastRunAtRef = useRef<Record<string, number>>({});

  useEffect(() => {
    return () => {
      if (refreshCooldownTimerRef.current !== null) {
        window.clearTimeout(refreshCooldownTimerRef.current);
      }
      if (refreshToastTimerRef.current !== null) {
        window.clearTimeout(refreshToastTimerRef.current);
      }
    };
  }, []);

  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(null);
  const [isDriveSigningIn, setIsDriveSigningIn] = useState(false);
  const [driveAuthError, setDriveAuthError] = useState<string | null>(null);
  const [driveUploadTrigger, setDriveUploadTrigger] = useState(0);
  const [spareQuickAddTrigger, setSpareQuickAddTrigger] = useState(0);
  const [loanQuickAddTrigger, setLoanQuickAddTrigger] = useState(0);

  // Ghi chú & Bản nháp cá nhân (tách biệt tuyệt đối theo currentUser.id, chỉ lazy-load khi mở)
  const [personalNotes, setPersonalNotes] = useState<PersonalNote[]>([]);
  const [notesLoadedForUserId, setNotesLoadedForUserId] = useState<string | null>(
    null
  );
  const [isNotesLoading, setIsNotesLoading] = useState(false);
  const [isNotesSaving, setIsNotesSaving] = useState(false);
  const [notesError, setNotesError] = useState<AuditLogErrorState | null>(null);
  const [isQuickNoteOpen, setIsQuickNoteOpen] = useState(false);
  const notesFetchSeqRef = useRef(0);

  // Đồng bộ định dạng ngày/giờ dùng chung ngay trong quá trình render để mọi bảng/thẻ luôn nhận giá trị mới nhất
  setActiveUiDateTimePreferences(uiPreferences);

  // Reset sync banner only when switching accounts
  useEffect(() => {
    setUiPrefsSyncStatus(null);
  }, [currentUser?.id]);

  // Sync per-user UI preferences whenever logged-in user or their remote preferences change
  useEffect(() => {
    const resolved = resolveMemberUiPreferences(
      currentUser,
      window.localStorage
    );
    setActiveUiDateTimePreferences(resolved);
    setUiPreferences(resolved);
    applyUiPreferencesToDocument(resolved);
  }, [currentUser?.id, currentUser?.uiPreferences]);

  // Apply UI preferences live to document and listen to OS theme changes in 'system' mode
  useEffect(() => {
    setActiveUiDateTimePreferences(uiPreferences);
    applyUiPreferencesToDocument(uiPreferences);
    if (
      uiPreferences.themeMode !== 'system' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => applyUiPreferencesToDocument(uiPreferences);
    media.addEventListener('change', handleMediaChange);
    return () => media.removeEventListener('change', handleMediaChange);
  }, [uiPreferences]);

  const handleUpdateUiPreferences = (nextRaw: UiPreferences) => {
    const normalized = normalizeUiPreferences(nextRaw);
    setActiveUiDateTimePreferences(normalized);
    setUiPreferences(normalized);
    applyUiPreferencesToDocument(normalized);

    const activeUser = currentUserRef.current;
    if (!activeUser) return;

    saveUserUiPreferences(window.localStorage, activeUser.id, normalized, {
      pendingSync: true,
    });

    const updatedUser: TeamMember = {
      ...activeUser,
      uiPreferences: normalized,
    };
    setCurrentUser(updatedUser);
    setMembers((prev) =>
      prev.map((m) => (m.id === activeUser.id ? updatedUser : m))
    );

    const reqId = ++uiPrefsSyncCounterRef.current;
    if (!isSupabaseConfigured()) {
      setUiPrefsSyncStatus('Đã lưu cục bộ trên trình duyệt');
      return;
    }

    setIsSyncingUiPrefs(true);
    setUiPrefsSyncStatus('Đang đồng bộ lên Supabase...');
    void syncUpdateMemberUiPreferences(updatedUser, normalized)
      .then(() => {
        saveUserUiPreferences(window.localStorage, activeUser.id, normalized, {
          pendingSync: false,
        });
        if (uiPrefsSyncCounterRef.current === reqId) {
          setUiPrefsSyncStatus('Đã đồng bộ Cloud (Supabase)');
        }
      })
      .catch(() => {
        if (uiPrefsSyncCounterRef.current === reqId) {
          setUiPrefsSyncStatus('Đã lưu riêng trên trình duyệt');
        }
      })
      .finally(() => {
        if (uiPrefsSyncCounterRef.current === reqId) {
          setIsSyncingUiPrefs(false);
        }
      });
  };

  const handleResetUiPreferences = () => {
    handleUpdateUiPreferences({ ...DEFAULT_UI_PREFERENCES });
  };

  const { purchaseMaterials, sparePartMaterials, loanMaterials } = useMemo(
    () => splitMaterialsByCategory(materials),
    [materials]
  );

  // Auto-redirect nếu thành viên không có quyền xem phân mục hiện tại (riêng dashboard, notes & settings hiển thị cá nhân luôn mở cho mọi tài khoản)
  useEffect(() => {
    if (!currentUser) return;
    const isAllowed =
      activeSection === 'dashboard' ||
      activeSection === 'notes' ||
      activeSection === 'settings'
        ? true
        : hasPermission(currentUser, activeSection as ModuleKey, 'view');
    if (!isAllowed) {
      setActiveSection('dashboard');
    }
  }, [currentUser, activeSection]);

  // Xóa sạch state ghi chú cũ khi đổi tài khoản hoặc đăng xuất để chống rò rỉ dữ liệu giữa các user
  useEffect(() => {
    notesFetchSeqRef.current += 1;
    setPersonalNotes([]);
    setNotesLoadedForUserId(null);
    setNotesError(null);
    setIsNotesLoading(false);
    if (!currentUser?.id) {
      setIsQuickNoteOpen(false);
    }
  }, [currentUser?.id]);

  const loadPersonalNotesIfNeeded = async (forceRefresh = false) => {
    const activeUserId = currentUserRef.current?.id?.trim();
    if (!activeUserId) return;
    if (!forceRefresh && notesLoadedForUserId === activeUserId) return;

    const cachedLocal = loadPersonalNotesFromStorage(
      window.localStorage,
      activeUserId
    );
    if (cachedLocal.length > 0) {
      setPersonalNotes((prev) => (prev.length > 0 ? prev : cachedLocal));
    }

    if (!isSupabaseConfigured()) {
      setPersonalNotes(cachedLocal);
      setNotesLoadedForUserId(activeUserId);
      setNotesError(null);
      return;
    }

    const seq = ++notesFetchSeqRef.current;
    setIsNotesLoading(true);
    try {
      const remoteNotes = await fetchPersonalNotesForUser(activeUserId);
      if (
        seq !== notesFetchSeqRef.current ||
        currentUserRef.current?.id?.trim() !== activeUserId
      ) {
        return;
      }
      const finalNotes = remoteNotes ?? cachedLocal;
      setPersonalNotes(finalNotes);
      savePersonalNotesToStorage(window.localStorage, activeUserId, finalNotes);
      setNotesLoadedForUserId(activeUserId);
      setNotesError(null);
    } catch (err) {
      if (
        seq !== notesFetchSeqRef.current ||
        currentUserRef.current?.id?.trim() !== activeUserId
      ) {
        return;
      }
      setPersonalNotes(cachedLocal);
      setNotesLoadedForUserId(activeUserId);
      setNotesError(toPersonalNotesErrorState(err));
    } finally {
      if (seq === notesFetchSeqRef.current) {
        setIsNotesLoading(false);
      }
    }
  };

  // Lazy-load ghi chú cá nhân CHỈ KHI người dùng mở phân mục Ghi chú hoặc bấm Ghi chú nhanh
  useEffect(() => {
    if (!currentUser?.id) return;
    if (activeSection !== 'notes' && !isQuickNoteOpen) return;
    if (notesLoadedForUserId === currentUser.id) return;
    void loadPersonalNotesIfNeeded(false);
  }, [currentUser?.id, activeSection, isQuickNoteOpen, notesLoadedForUserId]);

  const refreshAuditLogs = async (memberList: TeamMember[] = membersRef.current) => {
    if (!isSupabaseConfigured()) {
      setAuditError(null);
      return;
    }
    if (auditInFlightRef.current) {
      return auditInFlightRef.current;
    }

    const job = (async () => {
      setIsAuditLoading(true);
      try {
        const page = await fetchAuditLogsPageFromSupabase(memberList, {
          includeAll: true,
          limit: 200,
        });
        if (page) {
          setAuditLogs(page.logs);
          setHasMoreAuditLogs(page.hasMore);
          setHasLoadedAllAudit(!page.hasMore && page.includeAll);
          auditOldestTimestampRef.current = page.oldestTimestamp;
        }
        setAuditError(null);
      } catch (err) {
        setAuditError(
          toAuditLogErrorState(
            err,
            'Không thể tải lịch sử thay đổi (audit_logs) từ Supabase'
          )
        );
      } finally {
        setIsAuditLoading(false);
        auditInFlightRef.current = null;
      }
    })();

    auditInFlightRef.current = job;
    return job;
  };

  const handleLoadMoreOlderAuditLogs = async () => {
    if (!isSupabaseConfigured() || isLoadingOlderAudit || hasLoadedAllAudit) {
      return;
    }
    setIsLoadingOlderAudit(true);
    try {
      const oldestTs = auditOldestTimestampRef.current;
      const page = await fetchAuditLogsPageFromSupabase(
        membersRef.current,
        oldestTs
          ? { beforeTimestamp: oldestTs, limit: 200, includeAll: true }
          : { includeAll: true, limit: 200 }
      );
      if (page) {
        setAuditLogs((prev) =>
          mergeRecordsById(prev, page.logs, 'end').sort((a, b) =>
            b.timestamp.localeCompare(a.timestamp)
          )
        );
        setHasMoreAuditLogs(page.hasMore);
        if (!page.hasMore) {
          setHasLoadedAllAudit(true);
        }
        if (page.oldestTimestamp) {
          auditOldestTimestampRef.current = page.oldestTimestamp;
        }
      }
      setAuditError(null);
    } catch (err) {
      setAuditError(
        toAuditLogErrorState(
          err,
          'Không thể tải thêm lịch sử cũ từ Supabase (audit_logs)'
        )
      );
    } finally {
      setIsLoadingOlderAudit(false);
    }
  };

  const handleEnsureOlderAuditRange = async (options?: {
    startDate?: string;
    includeAll?: boolean;
  }) => {
    if (!isSupabaseConfigured() || isLoadingOlderAudit || hasLoadedAllAudit) {
      return;
    }
    const cutoffDateOnly = getAuditCutoffIso(90).slice(0, 10);
    const needsOlder =
      Boolean(options?.includeAll) ||
      Boolean(options?.startDate && options.startDate < cutoffDateOnly);
    if (!needsOlder) return;

    setIsLoadingOlderAudit(true);
    try {
      const page = await fetchAuditLogsPageFromSupabase(membersRef.current, {
        startDate: options?.startDate,
        includeAll: Boolean(options?.includeAll),
        limit: options?.includeAll ? 500 : 200,
      });
      if (page) {
        setAuditLogs((prev) =>
          mergeRecordsById(prev, page.logs, 'end').sort((a, b) =>
            b.timestamp.localeCompare(a.timestamp)
          )
        );
        if (options?.includeAll) {
          setHasMoreAuditLogs(page.hasMore);
          if (!page.hasMore) {
            setHasLoadedAllAudit(true);
          }
        }
        if (
          page.oldestTimestamp &&
          (!auditOldestTimestampRef.current ||
            page.oldestTimestamp < auditOldestTimestampRef.current)
        ) {
          auditOldestTimestampRef.current = page.oldestTimestamp;
        }
      }
      setAuditError(null);
    } catch (err) {
      setAuditError(
        toAuditLogErrorState(
          err,
          'Không thể tải lịch sử theo khoảng ngày từ Supabase (audit_logs)'
        )
      );
    } finally {
      setIsLoadingOlderAudit(false);
    }
  };

  const handleLoadOlderTaskYear = async (target: number | 'all') => {
    if (!isSupabaseConfigured() || isLoadingOlderTasks || hasLoadedAllTaskYears) {
      return;
    }
    const currentYear = new Date().getFullYear();
    if (typeof target === 'number' && loadedTaskYears.has(target)) {
      return;
    }
    setIsLoadingOlderTasks(true);
    try {
      const olderTasks = await fetchWorkTasksForPeriodFromSupabase(
        target === 'all' ? { beforeYear: currentYear } : { year: target }
      );
      if (olderTasks) {
        setTasks((prev) => mergeRecordsById(prev, olderTasks, 'end'));
        if (target === 'all') {
          setHasLoadedAllTaskYears(true);
        } else {
          setLoadedTaskYears((prev) => new Set(prev).add(target));
        }
      }
      setSupabaseError(null);
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Không thể tải kế hoạch công việc các năm trước')
      );
    } finally {
      setIsLoadingOlderTasks(false);
    }
  };

  const handleLoadOlderIncidentYear = async (target: number | 'all') => {
    if (
      !isSupabaseConfigured() ||
      isLoadingOlderIncidents ||
      hasLoadedAllIncidentYears
    ) {
      return;
    }
    const currentYear = new Date().getFullYear();
    if (typeof target === 'number' && loadedIncidentYears.has(target)) {
      return;
    }
    setIsLoadingOlderIncidents(true);
    try {
      const olderIncidents = await fetchIncidentsForPeriodFromSupabase(
        target === 'all' ? { beforeYear: currentYear } : { year: target }
      );
      if (olderIncidents) {
        setIncidents((prev) => mergeRecordsById(prev, olderIncidents, 'end'));
        if (target === 'all') {
          setHasLoadedAllIncidentYears(true);
        } else {
          setLoadedIncidentYears((prev) => new Set(prev).add(target));
        }
      }
      setSupabaseError(null);
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Không thể tải nhật ký sự cố các năm trước')
      );
    } finally {
      setIsLoadingOlderIncidents(false);
    }
  };

  const handleLoadOlderOvertimeYear = async (target: number | 'all') => {
    if (
      !isSupabaseConfigured() ||
      isLoadingOlderOvertime ||
      hasLoadedAllOvertimeYears
    ) {
      return;
    }
    const currentYear = new Date().getFullYear();
    if (typeof target === 'number' && loadedOvertimeYears.has(target)) {
      return;
    }
    setIsLoadingOlderOvertime(true);
    try {
      const olderEntries = await fetchOvertimeForPeriodFromSupabase(
        target === 'all' ? { beforeYear: currentYear } : { year: target }
      );
      if (olderEntries) {
        setOvertimeEntries((prev) => mergeRecordsById(prev, olderEntries, 'end'));
        if (target === 'all') {
          setHasLoadedAllOvertimeYears(true);
        } else {
          setLoadedOvertimeYears((prev) => new Set(prev).add(target));
        }
      }
      setSupabaseError(null);
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Không thể tải dữ liệu tăng ca các năm trước')
      );
    } finally {
      setIsLoadingOlderOvertime(false);
    }
  };

  const logAudit = (
    action: AuditAction,
    targetType: AuditTargetType,
    targetId: string,
    targetName: string,
    details: string,
    machineCode?: string,
    machineName?: string,
    performerOverride?: TeamMember
  ) => {
    const activeActor = performerOverride ?? currentUserRef.current ?? currentUser;
    const performer = activeActor
      ? {
          id: activeActor.id,
          name: activeActor.name,
          username: activeActor.username,
          role: activeActor.role,
        }
      : {
          id: 'system',
          name: 'Hệ thống',
          username: 'system',
          role: 'Hệ thống',
        };

    const sig = `${performer.id}|${performer.name}|${action}|${targetType}|${targetId}|${details}`;
    const nowMs = Date.now();
    if (
      recentAuditSignatureRef.current &&
      recentAuditSignatureRef.current.sig === sig &&
      nowMs - recentAuditSignatureRef.current.at < 1200
    ) {
      return;
    }
    recentAuditSignatureRef.current = { sig, at: nowMs };

    const entry = createAuditEntry(
      performer,
      action,
      targetType,
      targetId,
      targetName,
      details,
      machineCode,
      machineName
    );
    setAuditLogs((prev) => [entry, ...prev].slice(0, 500));

    if (isSupabaseConfigured()) {
      void insertAuditLogToSupabase(entry, membersRef.current)
        .then((saved) => {
          setAuditError(null);
          if (!saved) return;
          setAuditLogs((prev) => {
            const withoutDupes = prev.filter(
              (item) => item.id !== entry.id && item.id !== saved.id
            );
            return [saved, ...withoutDupes]
              .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
              .slice(0, 500);
          });
        })
        .catch((err) => {
          setAuditError(
            toAuditLogErrorState(
              err,
              'Không thể ghi lịch sử thao tác lên Supabase (audit_logs)'
            )
          );
        });
    }
  };

  const handleLoginSuccess = (user: TeamMember, rememberMe: boolean) => {
    currentUserRef.current = user;
    setCurrentUser(user);
    setActiveSection('dashboard');
    try {
      if (rememberMe) {
        window.localStorage.setItem(AUTH_SESSION_KEY, user.id);
        window.sessionStorage.removeItem(AUTH_SESSION_KEY);
      } else {
        window.sessionStorage.setItem(AUTH_SESSION_KEY, user.id);
        window.localStorage.removeItem(AUTH_SESSION_KEY);
      }
      window.localStorage.setItem(ACTIVE_USER_STORAGE_KEY, user.id);
    } catch {
      // ignore
    }
    logAudit(
      'login',
      'member',
      user.id,
      user.name,
      `Đăng nhập thành công vào hệ thống (@${user.username}) - ${
        user.isAdmin ? 'Admin cấp cao' : user.role || 'Kỹ sư'
      }`,
      undefined,
      undefined,
      user
    );
  };

  const handleLogout = () => {
    const actor = currentUserRef.current ?? currentUser;
    if (actor) {
      logAudit(
        'login',
        'member',
        actor.id,
        actor.name,
        `Đăng xuất khỏi hệ thống (@${actor.username})`,
        undefined,
        undefined,
        actor
      );
    }
    try {
      window.sessionStorage.removeItem(AUTH_SESSION_KEY);
      window.localStorage.removeItem(AUTH_SESSION_KEY);
    } catch {
      // ignore
    }
    currentUserRef.current = null;
    setCurrentUser(null);
  };

  const refreshWorkspace = async (
    isBackground = false
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isSupabaseConfigured()) {
      setIsSupabaseConnected(false);
      setIsSupabaseLoading(false);
      setIsSupabaseSyncing(false);
      return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
    }

    if (workspaceInFlightRef.current) {
      await workspaceInFlightRef.current;
      return { ok: true };
    }

    let result: { ok: boolean; error?: string } = { ok: true };

    const job = (async () => {
      if (!isBackground) {
        setIsSupabaseSyncing(true);
      }

      try {
        const currentYear = new Date().getFullYear();
        const hadMembersBeforeFetch = membersRef.current.length > 0;
        const [res] = await Promise.all([
          fetchWorkspaceFromSupabase({ includeAllYears: true }),
          refreshAuditLogs(membersRef.current),
        ]);
        if (!res) {
          setIsSupabaseConnected(false);
          result = {
            ok: false,
            error: 'Không thể kết nối tới Supabase để tải dữ liệu.',
          };
          return;
        }

        setIsSupabaseConnected(true);
        setSupabaseError(null);

        // Cập nhật members trực tiếp từ Supabase (không ghi đè bằng mật khẩu mặc định)
        let resolvedMembers = membersRef.current;
        if (res.data.members.length > 0) {
          const uniqueMembers = deduplicateMembersById(res.data.members);
          resolvedMembers = uniqueMembers;
          membersRef.current = uniqueMembers;
          setMembers(uniqueMembers);
          saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, uniqueMembers);
          // Đồng bộ session user hiện tại
          try {
            const sessionUserId =
              window.sessionStorage.getItem(AUTH_SESSION_KEY) ||
              window.localStorage.getItem(AUTH_SESSION_KEY);
            if (sessionUserId) {
              const found = uniqueMembers.find((m) => m.id === sessionUserId);
              if (found && !found.isLocked) {
                currentUserRef.current = found;
                setCurrentUser(found);
              }
            }
          } catch {
            // ignore
          }
        } else {
          // Nếu DB chưa có user nào, dùng danh sách mặc định để có thể khởi tạo đăng nhập lần đầu
          resolvedMembers =
            membersRef.current.length > 0 ? membersRef.current : DEFAULT_TEAM_MEMBERS;
          setMembers((prev) => (prev.length > 0 ? prev : DEFAULT_TEAM_MEMBERS));
        }

        // SSOT: Nạp đầy đủ toàn bộ dữ liệu các bảng chính (không cắt theo năm/90 ngày)
        setMachines(res.data.machines);
        setTasks(res.data.tasks);
        setOvertimeEntries(res.data.overtimeEntries);
        setMaterials(res.data.materials);
        setIncidents(res.data.incidents);

        setLoadedTaskYears(new Set([currentYear]));
        setHasLoadedAllTaskYears(Boolean(res.includeAllYears));
        setLoadedIncidentYears(new Set([currentYear]));
        setHasLoadedAllIncidentYears(Boolean(res.includeAllYears));
        setLoadedOvertimeYears(new Set([currentYear]));
        setHasLoadedAllOvertimeYears(Boolean(res.includeAllYears));

        // Nếu lúc mở trang chưa có danh sách thành viên để map tên cho audit_logs thì đồng bộ lại ngầm
        if (!hadMembersBeforeFetch && resolvedMembers.length > 0) {
          void refreshAuditLogs(resolvedMembers);
        }

        hasCompletedInitialLoadRef.current = true;
        result = { ok: true };
      } catch (err) {
        setIsSupabaseConnected(false);
        const errMsg = formatSupabaseError(err, 'Lỗi kết nối dữ liệu Supabase');
        setSupabaseError(errMsg);
        result = { ok: false, error: errMsg };
      } finally {
        setIsSupabaseLoading(false);
        setIsSupabaseSyncing(false);
        workspaceInFlightRef.current = null;
      }
    })();

    workspaceInFlightRef.current = job;
    await job;
    return result;
  };

  const handleManualRefreshWorkspace = async () => {
    if (isManualRefreshing || isRefreshCooldown) return;
    setIsManualRefreshing(true);
    setIsRefreshCooldown(true);
    if (refreshCooldownTimerRef.current !== null) {
      window.clearTimeout(refreshCooldownTimerRef.current);
    }
    refreshCooldownTimerRef.current = window.setTimeout(() => {
      setIsRefreshCooldown(false);
      refreshCooldownTimerRef.current = null;
    }, 2000);

    try {
      const res = await refreshWorkspace(false);
      if (refreshToastTimerRef.current !== null) {
        window.clearTimeout(refreshToastTimerRef.current);
      }
      if (res.ok) {
        setRefreshToast({
          message: 'Đã cập nhật dữ liệu mới nhất',
          isError: false,
        });
        refreshToastTimerRef.current = window.setTimeout(() => {
          setRefreshToast(null);
          refreshToastTimerRef.current = null;
        }, 3000);
      } else {
        setRefreshToast({
          message: res.error || 'Không thể tải lại dữ liệu từ Supabase.',
          isError: true,
        });
        refreshToastTimerRef.current = window.setTimeout(() => {
          setRefreshToast(null);
          refreshToastTimerRef.current = null;
        }, 5000);
      }
    } finally {
      setIsManualRefreshing(false);
    }
  };

  useEffect(() => {
    void refreshWorkspace(false);

    // Lắng nghe thay đổi thời gian thực (Supabase Realtime) bằng cập nhật Delta từng bản ghi
    // Tuyệt đối KHÔNG gọi refreshWorkspace(true) hay refreshAuditLogs() để triệt tiêu Egress thừa
    const handleRealtimeChangeEvent = (event: SupabaseRealtimeChangeEvent) => {
      const upperEvent = String(event.eventType || '').toUpperCase();
      const oldId = event.oldRow?.id ? String(event.oldRow.id) : '';

      switch (event.table) {
        case 'audit_logs': {
          setAuditLogs((prev) =>
            applyRealtimeChangeToAuditLogs(prev, event, membersRef.current)
          );
          break;
        }
        case 'machines': {
          if (upperEvent === 'DELETE') {
            if (oldId) {
              setMachines((prev) => removeRecordById(prev, oldId));
            }
          } else if (event.newRow) {
            const mapped = mapMachineFromRow(event.newRow as unknown as MachineRow);
            setMachines((prev) => upsertRecordById(prev, mapped, 'start'));
          }
          break;
        }
        case 'work_tasks': {
          if (upperEvent === 'DELETE') {
            if (oldId) {
              setTasks((prev) => removeRecordById(prev, oldId));
            }
          } else if (event.newRow) {
            const row = event.newRow as unknown as WorkTaskRow;
            setTasks((prev) => {
              const existing = prev.find((t) => t.id === row.id);
              const mapped = mapTaskFromRow(row, existing?.attachments ?? []);
              const merged: WorkTask =
                existing?.assigneeIds &&
                existing.assigneeIds.length > 0 &&
                mapped.assigneeId === existing.assigneeId
                  ? { ...mapped, assigneeIds: existing.assigneeIds }
                  : mapped;
              return upsertRecordById(prev, merged, 'start');
            });
          }
          break;
        }
        case 'overtime_entries': {
          if (upperEvent === 'DELETE') {
            if (oldId) {
              setOvertimeEntries((prev) => removeRecordById(prev, oldId));
            }
          } else if (event.newRow) {
            const mapped = mapOvertimeFromRow(
              event.newRow as unknown as OvertimeRow
            );
            setOvertimeEntries((prev) => upsertRecordById(prev, mapped, 'start'));
          }
          break;
        }
        case 'materials': {
          if (upperEvent === 'DELETE') {
            if (oldId) {
              setMaterials((prev) => removeRecordById(prev, oldId));
            }
          } else if (event.newRow) {
            const mapped = mapMaterialFromRow(
              event.newRow as unknown as MaterialRow
            );
            setMaterials((prev) => upsertRecordById(prev, mapped, 'start'));
          }
          break;
        }
        case 'incidents': {
          if (upperEvent === 'DELETE') {
            if (oldId) {
              setIncidents((prev) => removeRecordById(prev, oldId));
            }
          } else if (event.newRow) {
            const row = event.newRow as unknown as IncidentRow;
            setIncidents((prev) => {
              const existing = prev.find((inc) => inc.id === row.id);
              const mapped = mapIncidentFromRow(
                row,
                existing?.attachments ?? []
              );
              return upsertRecordById(prev, mapped, 'start');
            });
          }
          break;
        }
        case 'attachments': {
          const newAtt = event.newRow as Partial<AttachmentRow> | null;
          const oldAtt = event.oldRow as Partial<AttachmentRow> | null;
          setTasks((prev) =>
            applyAttachmentRealtimeToTasks(prev, upperEvent, newAtt, oldAtt)
          );
          setIncidents((prev) =>
            applyAttachmentRealtimeToIncidents(prev, upperEvent, newAtt, oldAtt)
          );
          break;
        }
        case 'team_members': {
          setMembers((prev) => {
            let next: TeamMember[];
            if (upperEvent === 'DELETE') {
              if (!oldId) return prev;
              next = removeRecordById(prev, oldId);
            } else if (event.newRow) {
              const mapped = mapMemberFromRow(
                event.newRow as unknown as TeamMemberRow,
                prev.length
              );
              next = deduplicateMembersById(
                upsertRecordById(prev, mapped, 'end')
              );
            } else {
              return prev;
            }
            membersRef.current = next;
            saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, next);
            const active = currentUserRef.current;
            if (active) {
              const updatedSelf = next.find((m) => m.id === active.id);
              if (updatedSelf && !updatedSelf.isLocked) {
                currentUserRef.current = updatedSelf;
                setCurrentUser(updatedSelf);
              }
            }
            return next;
          });
          break;
        }
        default:
          break;
      }
    };

    let unsubscribeRealtime = subscribeToSupabaseRealtime(
      handleRealtimeChangeEvent
    );

    const handleConfigChange = () => {
      const configuredNow = isSupabaseConfigured();
      setIsSupabaseConnected(configuredNow);
      setIsSupabaseLoading(configuredNow);
      unsubscribeRealtime();
      unsubscribeRealtime = configuredNow
        ? subscribeToSupabaseRealtime(handleRealtimeChangeEvent)
        : () => {};
      void refreshWorkspace(false);
    };

    window.addEventListener('supabase-config-changed', handleConfigChange);

    return () => {
      window.removeEventListener('supabase-config-changed', handleConfigChange);
      unsubscribeRealtime();
    };
  }, []);

  // Stale-While-Revalidate: hiển thị ngay dữ liệu đang có trong bộ nhớ và âm thầm tải mới từ Supabase khi chuyển tab
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    if (!hasCompletedInitialLoadRef.current) return;
    if (workspaceInFlightRef.current) return;

    const section = activeSection;
    if (
      section !== 'machines' &&
      section !== 'workplan' &&
      section !== 'overtime' &&
      section !== 'incidents' &&
      section !== 'materials' &&
      section !== 'spare-parts' &&
      section !== 'loans' &&
      section !== 'dashboard' &&
      section !== 'reports' &&
      section !== 'summary'
    ) {
      return;
    }

    const now = Date.now();
    const lastRunAt = swrLastRunAtRef.current[section] ?? 0;
    if (swrInFlightRef.current.has(section) || now - lastRunAt < 1200) {
      return;
    }

    swrInFlightRef.current.add(section);
    swrLastRunAtRef.current[section] = now;

    const revalidate = async () => {
      try {
        if (section === 'machines') {
          const [freshMachines, freshTasks, freshMaterials, freshIncidents] =
            await Promise.all([
              fetchMachinesFromSupabase(),
              fetchWorkTasksForPeriodFromSupabase({}),
              fetchMaterialsFromSupabase(),
              fetchIncidentsForPeriodFromSupabase({}),
            ]);
          if (freshMachines) setMachines(freshMachines);
          if (freshTasks) {
            setTasks(freshTasks);
            setHasLoadedAllTaskYears(true);
          }
          if (freshMaterials) setMaterials(freshMaterials);
          if (freshIncidents) {
            setIncidents(freshIncidents);
            setHasLoadedAllIncidentYears(true);
          }
        } else if (section === 'workplan') {
          const [freshTasks, freshMachines] = await Promise.all([
            fetchWorkTasksForPeriodFromSupabase({}),
            fetchMachinesFromSupabase(),
          ]);
          if (freshTasks) {
            setTasks(freshTasks);
            setHasLoadedAllTaskYears(true);
          }
          if (freshMachines) setMachines(freshMachines);
        } else if (section === 'overtime') {
          const freshOvertime = await fetchOvertimeForPeriodFromSupabase({});
          if (freshOvertime) {
            setOvertimeEntries(freshOvertime);
            setHasLoadedAllOvertimeYears(true);
          }
        } else if (section === 'incidents') {
          const freshIncidents = await fetchIncidentsForPeriodFromSupabase({});
          if (freshIncidents) {
            setIncidents(freshIncidents);
            setHasLoadedAllIncidentYears(true);
          }
        } else if (
          section === 'materials' ||
          section === 'spare-parts' ||
          section === 'loans'
        ) {
          const freshMaterials = await fetchMaterialsFromSupabase();
          if (freshMaterials) setMaterials(freshMaterials);
        } else if (
          section === 'dashboard' ||
          section === 'reports' ||
          section === 'summary'
        ) {
          await refreshWorkspace(true);
        }
      } catch {
        // Giữ nguyên dữ liệu hiện có nếu lỗi mạng thoáng qua khi đồng bộ nền
      } finally {
        swrInFlightRef.current.delete(section);
      }
    };

    void revalidate();
  }, [activeSection]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveAccessToken(token);
        setDriveAuthError(null);
      },
      (user) => {
        setDriveUser(user);
        setDriveAccessToken(null);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const res = saveToStorage(
      window.localStorage,
      AUDIT_STORAGE_KEY,
      auditLogs
    );
    if (!res.ok) {
      setStorageError(res.error ?? null);
    }
  }, [auditLogs]);

  useEffect(() => {
    if (!currentUser) return;
    try {
      window.localStorage.setItem(ACTIVE_USER_STORAGE_KEY, currentUser.id);
    } catch {
      // ignore
    }
    const latest = members.find((m) => m.id === currentUser.id);
    if (latest && JSON.stringify(latest) !== JSON.stringify(currentUser)) {
      setCurrentUser(latest);
    }
  }, [currentUser, members]);

  useEffect(() => {
    try {
      if (
        typeof window !== 'undefined' &&
        window.innerWidth >= COMPACT_SIDEBAR_BREAKPOINT
      ) {
        window.localStorage.setItem(
          SIDEBAR_COLLAPSED_KEY,
          String(isSidebarCollapsed)
        );
      }
    } catch {
      // Ignore storage error for UI layout preference
    }
  }, [isSidebarCollapsed]);

  useEffect(() => {
    const handleResize = () => {
      const prevWidth = prevViewportWidthRef.current;
      const nextWidth = window.innerWidth;
      prevViewportWidthRef.current = nextWidth;

      if (
        prevWidth >= COMPACT_SIDEBAR_BREAKPOINT &&
        nextWidth < COMPACT_SIDEBAR_BREAKPOINT
      ) {
        setIsSidebarCollapsed(true);
      } else if (
        prevWidth < COMPACT_SIDEBAR_BREAKPOINT &&
        nextWidth >= COMPACT_SIDEBAR_BREAKPOINT
      ) {
        try {
          setIsSidebarCollapsed(
            window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
          );
        } catch {
          setIsSidebarCollapsed(false);
        }
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const filteredTasks = useMemo(
    () => filterTasks(tasks, filter, members, machines),
    [tasks, filter, members, machines]
  );

  const stats = useMemo(() => computeSummaryStats(tasks), [tasks]);

  const detailMachine = useMemo(
    () =>
      detailMachineId
        ? machines.find((m) => m.id === detailMachineId) ?? null
        : null,
    [detailMachineId, machines]
  );

  // Auto-open machine detail when accessed via QR code URL (?machineId=...)
  useEffect(() => {
    if (!currentUser || !pendingQrMachineId || machines.length === 0) return;
    const normalizedTarget = pendingQrMachineId.trim().toLowerCase();
    const matched = machines.find(
      (m) =>
        m.id === pendingQrMachineId ||
        m.id.toLowerCase() === normalizedTarget ||
        m.code.toLowerCase() === normalizedTarget
    );
    if (matched) {
      setActiveSection('machines');
      setDetailMachineId(matched.id);
      setPendingQrMachineId(null);
      try {
        window.sessionStorage.removeItem(PENDING_QR_MACHINE_KEY);
      } catch {
        // ignore storage restrictions
      }
    }
  }, [currentUser, pendingQrMachineId, machines]);

  const handleCloseMachineDetail = () => {
    setDetailMachineId(null);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('machineId')) {
        url.searchParams.delete('machineId');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // ignore history restrictions
    }
  };

  const handleUpdateMachineStages = async (
    machine: MachineProject,
    nextStageProgress: Record<MachineStageKey, number>
  ) => {
    if (!hasPermission(currentUser, 'machines', 'update')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền cập nhật tiến độ máy / dự án.',
      });
      return;
    }
    const today = getTodayIsoDate();
    const updatedMachine: MachineProject = {
      ...machine,
      stageProgress: nextStageProgress,
      updatedAt: today,
    };
    const avgPct = computeSixStageAveragePct(nextStageProgress);
    setMachines((prev) =>
      prev.map((m) => (m.id === machine.id ? updatedMachine : m))
    );
    try {
      const savedMachine = await syncUpsertMachine(updatedMachine);
      setMachines((prev) => upsertRecordById(prev, savedMachine, 'start'));
      setSupabaseError(null);
      logAudit(
        'progress_change',
        'machine',
        machine.id,
        machine.name,
        `Cập nhật tiến độ 6 giai đoạn máy "${machine.name}" (${machine.code}): GĐ1 ${nextStageProgress.stage1}% · GĐ2 ${nextStageProgress.stage2}% · GĐ3 ${nextStageProgress.stage3}% · GĐ4 ${nextStageProgress.stage4}% · GĐ5 ${nextStageProgress.stage5}% · GĐ6 ${nextStageProgress.stage6}% (TB ${avgPct}%)`,
        machine.code,
        machine.name
      );
      setPushToast({
        isError: false,
        message: `Đã lưu tiến độ 6 giai đoạn (${avgPct}%) cho ${machine.name}.`,
      });
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(
          err,
          `Lỗi cập nhật tiến độ 6 giai đoạn cho máy "${machine.name}"`
        )
      );
      setPushToast({
        isError: true,
        message: 'Không thể đồng bộ tiến độ 6 giai đoạn lên Supabase.',
      });
    }
  };

  const handleQuickCreateMachine = (
    data: QuickAddMachineInput
  ): MachineProject => {
    const created: MachineProject = {
      ...data,
      id: createMachineId(),
      updatedAt: getTodayIsoDate(),
    };
    setMachines((prev) => upsertRecordById(prev, created, 'start'));
    logAudit(
      'create',
      'machine',
      created.id,
      created.name,
      `Tạo nhanh máy/dự án mới: "${created.name}" (Mã: ${created.code})`,
      created.code,
      created.name
    );
    void (async () => {
      try {
        const saved = await syncUpsertMachine(created);
        setMachines((prev) => upsertRecordById(prev, saved, 'start'));
        setSupabaseError(null);
      } catch (err) {
        setSupabaseError(
          formatSupabaseError(err, `Lỗi tạo máy "${created.name}" trên Supabase`)
        );
      }
    })();
    return created;
  };

  const handleSaveMachine = async (
    data: Omit<MachineProject, 'id' | 'updatedAt'>,
    existingId?: string
  ) => {
    const requiredAction = existingId ? 'update' : 'create';
    if (!hasPermission(currentUser, 'machines', requiredAction)) {
      setPushToast({
        isError: true,
        message: `Bạn không có quyền ${existingId ? 'chỉnh sửa' : 'thêm mới'} máy / cụm máy.`,
      });
      return;
    }
    const today = getTodayIsoDate();
    try {
      if (existingId) {
        const previous = machines.find((m) => m.id === existingId);
        const updatedMachine: MachineProject = {
          ...data,
          stageProgress: data.stageProgress ?? previous?.stageProgress,
          id: existingId,
          updatedAt: today,
        };

        const savedMachine = await syncUpsertMachine(updatedMachine);

        if (previous && previous.name !== data.name) {
          const renamedTasks = tasks
            .filter(
              (t) =>
                t.machineId === existingId || t.mainContent === previous.name
            )
            .map((t) => ({ ...t, machineId: existingId, mainContent: data.name }));
          const renamedMaterials = materials
            .filter(
              (mat) =>
                mat.machineId === existingId || mat.projectName === previous.name
            )
            .map((mat) => ({
              ...mat,
              machineId: existingId,
              projectName: data.name,
            }));
          const renamedIncidents = incidents
            .filter(
              (inc) =>
                inc.machineId === existingId || inc.machineName === previous.name
            )
            .map((inc) => ({
              ...inc,
              machineId: existingId,
              machineName: data.name,
            }));

          const savedRenamedTasks: WorkTask[] = [];
          for (const t of renamedTasks) savedRenamedTasks.push(await syncUpsertTask(t));
          const savedRenamedMaterials: MaterialItem[] = [];
          for (const m of renamedMaterials) {
            const mRes = await syncUpsertMaterial(m);
            savedRenamedMaterials.push(mRes.items?.[0] ?? m);
          }
          const savedRenamedIncidents: IncidentEntry[] = [];
          for (const inc of renamedIncidents) savedRenamedIncidents.push(await syncUpsertIncident(inc));

          setTasks((prev) => mergeRecordsById(prev, savedRenamedTasks, 'start'));
          setMaterials((prev) => mergeRecordsById(prev, savedRenamedMaterials, 'start'));
          setIncidents((prev) => mergeRecordsById(prev, savedRenamedIncidents, 'start'));
        }

        setMachines((prev) => upsertRecordById(prev, savedMachine, 'start'));
        setSupabaseError(null);
        logAudit(
          'update',
          'machine',
          existingId,
          data.name,
          `Cập nhật thông tin máy "${data.name}": Mã ${data.code}, Trạng thái: ${data.status}`,
          data.code,
          data.name
        );
      } else {
        const created: MachineProject = {
          ...data,
          id: createMachineId(),
          updatedAt: today,
        };
        const savedMachine = await syncUpsertMachine(created);
        setMachines((prev) => upsertRecordById(prev, savedMachine, 'start'));
        setSupabaseError(null);
        logAudit(
          'create',
          'machine',
          savedMachine.id,
          savedMachine.name,
          `Thêm mới máy "${savedMachine.name}" (Mã: ${savedMachine.code}, Trạng thái: ${savedMachine.status})`,
          savedMachine.code,
          savedMachine.name
        );
      }
      setIsMachineModalOpen(false);
      setEditingMachine(null);
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu thông tin máy lên Supabase')
      );
    }
  };

  const handleMachineStatusChange = async (
    id: string,
    status: MachineStatus
  ) => {
    if (!hasPermission(currentUser, 'machines', 'update')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền cập nhật trạng thái máy.',
      });
      return;
    }
    const today = getTodayIsoDate();
    const target = machines.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, status, updatedAt: today };
    try {
      const savedMachine = await syncUpsertMachine(updated);
      setMachines((prev) => upsertRecordById(prev, savedMachine, 'start'));
      setSupabaseError(null);
      logAudit(
        'status_change',
        'machine',
        target.id,
        target.name,
        `Chuyển trạng thái máy từ "${target.status}" -> "${status}"`,
        target.code,
        target.name
      );
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật trạng thái máy trên Supabase')
      );
    }
  };

  const handleDeleteMachine = async (id: string) => {
    if (!hasPermission(currentUser, 'machines', 'delete')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền xóa máy / cụm máy.',
      });
      return;
    }
    const target = machines.find((m) => m.id === id);
    try {
      await syncDeleteMachine(id);
      setMachines((prev) => prev.filter((m) => m.id !== id));
      if (detailMachineId === id) {
        setDetailMachineId(null);
      }
      if (filter.machineId === id) {
        setFilter((prev) => ({ ...prev, machineId: 'all' }));
      }
      setSupabaseError(null);
      if (target) {
        logAudit(
          'delete',
          'machine',
          target.id,
          target.name,
          `Xóa máy "${target.name}" khỏi danh mục`,
          target.code,
          target.name
        );
      }
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xóa máy trên Supabase')
      );
    }
  };

  const handleOpenAddModal = (defaultMachine?: MachineProject) => {
    setEditingTask(null);
    setTaskPrefillDraft(null);
    setTaskDefaultMachineId(defaultMachine?.id);
    setIsTaskModalOpen(true);
  };

  const handleOpenEditModal = (task: WorkTask) => {
    setEditingTask(task);
    setTaskPrefillDraft(null);
    setTaskDefaultMachineId(undefined);
    setIsTaskModalOpen(true);
  };

  const handleCreatePersonalNote = async (
    input: PersonalNoteInput
  ): Promise<PersonalNote | null> => {
    const activeUser = currentUserRef.current;
    if (!activeUser?.id) return null;
    const nowIso = new Date().toISOString();
    const draft: PersonalNote = {
      id: createPersonalNoteId(),
      userId: activeUser.id,
      title: input.title,
      content: input.content,
      label: input.label,
      color: input.color,
      ...(input.machineId ? { machineId: input.machineId } : {}),
      ...(input.machineName ? { machineName: input.machineName } : {}),
      isPinned: Boolean(input.isPinned),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    setIsNotesSaving(true);
    try {
      const saved = await upsertPersonalNoteForUser(draft, activeUser.id);
      setPersonalNotes((prev) => {
        const next = sortPersonalNotes([
          saved,
          ...prev.filter((n) => n.id !== saved.id && n.userId === activeUser.id),
        ]);
        savePersonalNotesToStorage(window.localStorage, activeUser.id, next);
        return next;
      });
      setNotesError(null);
      return saved;
    } catch (err) {
      setNotesError(toPersonalNotesErrorState(err));
      setPersonalNotes((prev) => {
        const next = sortPersonalNotes([
          draft,
          ...prev.filter((n) => n.id !== draft.id && n.userId === activeUser.id),
        ]);
        savePersonalNotesToStorage(window.localStorage, activeUser.id, next);
        return next;
      });
      return draft;
    } finally {
      setIsNotesSaving(false);
    }
  };

  const handleUpdatePersonalNote = async (
    noteId: string,
    patch: Partial<PersonalNoteInput>
  ): Promise<PersonalNote | null> => {
    const activeUser = currentUserRef.current;
    if (!activeUser?.id) return null;
    const existing = personalNotes.find(
      (n) => n.id === noteId && n.userId === activeUser.id
    );
    if (!existing) return null;

    const nextMachineId =
      patch.machineId !== undefined ? patch.machineId : existing.machineId;
    const nextMachineName =
      patch.machineName !== undefined
        ? patch.machineName
        : existing.machineName;

    const candidate: PersonalNote = {
      ...existing,
      userId: activeUser.id,
      title: patch.title !== undefined ? patch.title : existing.title,
      content: patch.content !== undefined ? patch.content : existing.content,
      label: patch.label !== undefined ? patch.label : existing.label,
      color: patch.color !== undefined ? patch.color : existing.color,
      isPinned:
        patch.isPinned !== undefined ? patch.isPinned : existing.isPinned,
      machineId: nextMachineId?.trim() ? nextMachineId.trim() : undefined,
      machineName: nextMachineName?.trim()
        ? nextMachineName.trim()
        : undefined,
      updatedAt: new Date().toISOString(),
    };

    setIsNotesSaving(true);
    try {
      const saved = await upsertPersonalNoteForUser(candidate, activeUser.id);
      setPersonalNotes((prev) => {
        const next = sortPersonalNotes(
          prev.map((item) => (item.id === saved.id ? saved : item))
        );
        savePersonalNotesToStorage(window.localStorage, activeUser.id, next);
        return next;
      });
      setNotesError(null);
      return saved;
    } catch (err) {
      setNotesError(toPersonalNotesErrorState(err));
      setPersonalNotes((prev) => {
        const next = sortPersonalNotes(
          prev.map((item) => (item.id === candidate.id ? candidate : item))
        );
        savePersonalNotesToStorage(window.localStorage, activeUser.id, next);
        return next;
      });
      return candidate;
    } finally {
      setIsNotesSaving(false);
    }
  };

  const handleDeletePersonalNote = async (noteId: string): Promise<boolean> => {
    const activeUser = currentUserRef.current;
    if (!activeUser?.id) return false;
    const existing = personalNotes.find(
      (n) => n.id === noteId && n.userId === activeUser.id
    );
    if (!existing) return false;

    try {
      await deletePersonalNoteForUser(noteId, activeUser.id);
      setPersonalNotes((prev) => {
        const next = prev.filter((item) => item.id !== noteId);
        savePersonalNotesToStorage(window.localStorage, activeUser.id, next);
        return next;
      });
      setNotesError(null);
      return true;
    } catch (err) {
      setNotesError(toPersonalNotesErrorState(err));
      return false;
    }
  };

  const handleConvertNoteToTask = (note: PersonalNote) => {
    if (!hasPermission(currentUser, 'workplan', 'create')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền thêm hạng mục công việc mới.',
      });
      return;
    }
    const prefill = buildTaskPrefillFromNote(note, machines);
    setEditingTask(null);
    setTaskDefaultMachineId(prefill.machineId || undefined);
    setTaskPrefillDraft(prefill);
    setIsTaskModalOpen(true);
  };

  const handleDriveSignIn = async () => {
    setIsDriveSigningIn(true);
    setDriveAuthError(null);
    try {
      const { user, accessToken } = await googleSignIn();
      setDriveUser(user);
      setDriveAccessToken(accessToken);
    } catch (err) {
      setDriveAuthError(
        err instanceof Error
          ? err.message
          : 'Đăng nhập Google thất bại. Vui lòng thử lại.'
      );
    } finally {
      setIsDriveSigningIn(false);
    }
  };

  const handleDriveSignOut = async () => {
    await logout();
    setDriveUser(null);
    setDriveAccessToken(null);
    setDriveAuthError(null);
  };

  const handleDriveTokenExpired = () => {
    clearAccessToken();
    setDriveAccessToken(null);
  };

  const driveAuth: DriveAuthProps = {
    userEmail: driveUser?.email ?? null,
    accessToken: driveAccessToken,
    isSigningIn: isDriveSigningIn,
    onSignIn: handleDriveSignIn,
    onTokenExpired: handleDriveTokenExpired,
  };

  const handleQuickAdd = () => {
    if (activeSection === 'machines') {
      setEditingMachine(null);
      setIsMachineModalOpen(true);
    } else if (activeSection === 'workplan') {
      handleOpenAddModal();
    } else if (activeSection === 'materials') {
      setEditingMaterial(null);
      setMaterialDefaultMachineId(undefined);
      setIsMaterialModalOpen(true);
    } else if (activeSection === 'spare-parts') {
      setSpareQuickAddTrigger((prev) => prev + 1);
    } else if (activeSection === 'loans') {
      setLoanQuickAddTrigger((prev) => prev + 1);
    } else if (activeSection === 'incidents') {
      setEditingIncident(null);
      setIncidentDefaultMachineId(undefined);
      setIsIncidentModalOpen(true);
    } else if (activeSection === 'overtime') {
      const input = document.getElementById('ot-content');
      input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input?.focus();
    } else if (activeSection === 'drive') {
      if (driveAccessToken) {
        setDriveUploadTrigger((prev) => prev + 1);
      } else {
        void handleDriveSignIn();
      }
    }
  };

  const handleSaveTask = async (
    taskData: Omit<WorkTask, 'id'>,
    existingId?: string
  ) => {
    if (existingId) {
      const previous = tasks.find((t) => t.id === existingId);
      if (previous && !canEditTask(currentUser, previous)) {
        setPushToast({
          isError: true,
          message: 'Bạn không có quyền chỉnh sửa công việc này.',
        });
        return;
      }
    } else {
      if (!hasPermission(currentUser, 'workplan', 'create')) {
        setPushToast({
          isError: true,
          message: 'Bạn không có quyền tạo công việc mới.',
        });
        return;
      }
    }
    const canAssignWorkplan = canAssignAssignee(currentUser, 'workplan');
    const machine = machines.find(
      (m) => m.id === taskData.machineId || m.name === taskData.mainContent
    );
    try {
      if (existingId) {
        const previous = tasks.find((t) => t.id === existingId);
        const safeTaskData: Omit<WorkTask, 'id'> =
          !canAssignWorkplan && previous
            ? {
                ...taskData,
                assigneeId: previous.assigneeId,
                assigneeIds: previous.assigneeIds,
              }
            : taskData;
        const updated: WorkTask = { ...safeTaskData, id: existingId };
        const savedTask = await syncUpsertTask(updated);
        setTasks((prev) => upsertRecordById(prev, savedTask, 'start'));
        setSupabaseError(null);

        const diffs: string[] = [];
        if (previous) {
          if (previous.status !== taskData.status) {
            diffs.push(`Trạng thái: "${previous.status}" -> "${taskData.status}"`);
          }
          if (previous.progress !== taskData.progress) {
            diffs.push(`Tiến độ: ${previous.progress}% -> ${taskData.progress}%`);
          }
          if (previous.targetDate !== taskData.targetDate) {
            diffs.push(`Kế hoạch: ${previous.targetDate} -> ${taskData.targetDate}`);
          }
          const prevAssignees = previous.assigneeIds || (previous.assigneeId ? [previous.assigneeId] : []);
          const nextAssignees = safeTaskData.assigneeIds || (safeTaskData.assigneeId ? [safeTaskData.assigneeId] : []);
          if (JSON.stringify(prevAssignees) !== JSON.stringify(nextAssignees)) {
            diffs.push(`Phân công: ${nextAssignees.length} thành viên phụ trách`);
          }
        }
        const details =
          diffs.length > 0
            ? `Công việc "${taskData.mainContent}": ${diffs.join(', ')}`
            : `Cập nhật nội dung chi tiết công việc "${taskData.mainContent}"`;

        logAudit(
          'update',
          'task',
          existingId,
          taskData.mainContent,
          details,
          machine?.code,
          machine?.name
        );
      } else {
        const safeNewTaskData: Omit<WorkTask, 'id'> =
          !canAssignWorkplan && currentUser
            ? {
                ...taskData,
                assigneeId: currentUser.id,
                assigneeIds: [currentUser.id],
              }
            : taskData;
        const created: WorkTask = {
          ...safeNewTaskData,
          id: createTaskId(),
        };
        const savedTask = await syncUpsertTask(created);
        setTasks((prev) => upsertRecordById(prev, savedTask, 'start'));
        setSupabaseError(null);
        logAudit(
          'create',
          'task',
          savedTask.id,
          savedTask.mainContent,
          `Tạo công việc mới: "${savedTask.mainContent}" (Hạn: ${savedTask.targetDate}, Tiến độ: ${savedTask.progress}%)`,
          machine?.code,
          machine?.name
        );
      }
      setIsTaskModalOpen(false);
      setEditingTask(null);
      setTaskDefaultMachineId(undefined);
      setTaskPrefillDraft(null);
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu công việc lên Supabase')
      );
    }
  };

  const handleInlineStatusChange = async (taskId: string, status: TaskStatus) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    if (!canEditTask(currentUser, target)) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền cập nhật trạng thái công việc này.',
      });
      return;
    }
    const nextCompletedAt = resolveCompletedAtForStatus(
      target.status,
      target.completedAt,
      status,
      getTodayIsoDate()
    );
    const updated: WorkTask = {
      ...target,
      status,
      progress: resolveProgressForStatus(target.progress, status),
      completedAt: nextCompletedAt,
    };
    try {
      const savedTask = await syncUpsertTask(updated);
      setTasks((prev) => upsertRecordById(prev, savedTask, 'start'));
      setSupabaseError(null);
      const machine = machines.find(
        (m) => m.id === target.machineId || m.name === target.mainContent
      );
      let completionNote = '';
      if (status === 'Hoàn thành' && nextCompletedAt && target.targetDate) {
        const lateDays = diffIsoDays(target.targetDate, nextCompletedAt);
        completionNote =
          lateDays !== null && lateDays > 0
            ? ` (Hoàn thành trễ ${lateDays} ngày, ngày xong: ${nextCompletedAt})`
            : ` (Hoàn thành đúng hạn, ngày xong: ${nextCompletedAt})`;
      }
      logAudit(
        'status_change',
        'task',
        target.id,
        target.mainContent,
        `Công việc "${target.mainContent}": Đổi trạng thái từ "${target.status}" -> "${status}"${completionNote}`,
        machine?.code,
        machine?.name
      );
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật trạng thái công việc trên Supabase')
      );
    }
  };

  const handleInlineProgressChange = async (taskId: string, progress: number) => {
    const clamped = clampProgress(progress);
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    if (!canEditTask(currentUser, target)) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền cập nhật tiến độ công việc này.',
      });
      return;
    }
    const updated = { ...target, progress: clamped };
    try {
      const savedTask = await syncUpsertTask(updated);
      setTasks((prev) => upsertRecordById(prev, savedTask, 'start'));
      setSupabaseError(null);
      const machine = machines.find(
        (m) => m.id === target.machineId || m.name === target.mainContent
      );
      logAudit(
        'progress_update',
        'task',
        target.id,
        target.mainContent,
        `Công việc "${target.mainContent}": Cập nhật tiến độ từ ${target.progress}% -> ${clamped}%`,
        machine?.code,
        machine?.name
      );
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật tiến độ công việc trên Supabase')
      );
    }
  };

  const handleConfirmDelete = async (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (target && !canDeleteTask(currentUser, target)) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền xóa công việc này.',
      });
      setDeletingTask(null);
      return;
    }
    try {
      await syncDeleteTask(taskId);
      setTasks((prev) => prev.filter((task) => task.id !== taskId));
      setDeletingTask(null);
      setSupabaseError(null);
      if (target) {
        const machine = machines.find(
          (m) => m.id === target.machineId || m.name === target.mainContent
        );
        logAudit(
          'delete',
          'task',
          target.id,
          target.mainContent,
          `Xóa công việc "${target.mainContent}"`,
          machine?.code,
          machine?.name
        );
      }
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xóa công việc trên Supabase')
      );
    }
  };

  const handlePreviewImageGroup = (
    images: AttachmentItem[],
    initialIndex = 0
  ) => {
    setLightboxImages(images);
    setLightboxInitialIndex(initialIndex);
    setIsLightboxOpen(true);
  };

  const handleOpenAttachment = (attachment: AttachmentItem) => {
    if (isImageFile(attachment.name, attachment.mimeType)) {
      setLightboxImages([attachment]);
      setLightboxInitialIndex(0);
      setIsLightboxOpen(true);
    } else if (attachment.viewUrl || attachment.externalUrl) {
      window.open(
        attachment.viewUrl || attachment.externalUrl,
        '_blank',
        'noopener,noreferrer'
      );
    } else {
      setPreviewAttachment(attachment);
    }
  };

  const handleDeleteTaskAttachment = async (taskId: string, attachmentId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const deletedAtt = target.attachments.find((a) => a.id === attachmentId);
    const updatedTask: WorkTask = {
      ...target,
      attachments: target.attachments.filter((a) => a.id !== attachmentId),
    };
    try {
      const savedTask = await syncUpsertTask(updatedTask);
      setTasks((prev) => upsertRecordById(prev, savedTask, 'start'));
      setSupabaseError(null);
      const machine = machines.find(
        (m) => m.id === target.machineId || m.name === target.mainContent
      );
      logAudit(
        'delete',
        'task',
        taskId,
        target.mainContent,
        `Xoá file đính kèm "${deletedAtt?.name || attachmentId}" khỏi công việc "${target.mainContent}"`,
        machine?.code,
        machine?.name
      );
      setPushToast({
        isError: false,
        message: `Đã xoá file đính kèm "${deletedAtt?.name || 'file'}" khỏi công việc.`,
      });
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xoá file đính kèm trên Supabase')
      );
    }
  };

  const handleRefreshMembersForLogin = async (): Promise<TeamMember[]> => {
    const remoteMembers = await fetchMembersFromSupabase();
    if (remoteMembers && remoteMembers.length > 0) {
      const uniqueMembers = deduplicateMembersById(remoteMembers);
      membersRef.current = uniqueMembers;
      setMembers(uniqueMembers);
      saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, uniqueMembers);
      return uniqueMembers;
    }
    return membersRef.current.length > 0
      ? membersRef.current
      : DEFAULT_TEAM_MEMBERS;
  };

  const handleUpdateMemberPinInternal = async (
    targetMember: TeamMember,
    newPin: string,
    isSelfChange: boolean
  ): Promise<ChangePinActionResult> => {
    const cleanPin = newPin.trim();
    if (!cleanPin) {
      return { ok: false, error: 'Mã PIN mới không được để trống.' };
    }

    const activeActor = currentUserRef.current ?? currentUser;
    if (!isSelfChange && !isUserAdmin(activeActor)) {
      return {
        ok: false,
        error: 'Chỉ Quản trị viên (Admin) mới có quyền đặt lại mã PIN cho người khác.',
      };
    }

    const previousMembers = membersRef.current;
    const nowIso = new Date().toISOString();
    const updatedList = deduplicateMembersById(
      previousMembers.map((m) =>
        m.id === targetMember.id
          ? {
              ...m,
              pin: cleanPin,
              password: cleanPin,
              hasCustomPin: true,
              updatedAt: nowIso,
            }
          : m
      )
    );
    membersRef.current = updatedList;
    setMembers(updatedList);
    saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, updatedList);

    const activeUser = currentUserRef.current;
    if (activeUser && activeUser.id === targetMember.id) {
      const updatedSelf = updatedList.find((m) => m.id === activeUser.id);
      if (updatedSelf) {
        currentUserRef.current = updatedSelf;
        setCurrentUser(updatedSelf);
      }
    }

    try {
      const syncResult = await syncUpdateMemberPin(targetMember, cleanPin);
      setSupabaseError(null);
      const auditDetails = isSelfChange
        ? buildSelfPinChangeAuditMessage()
        : buildAdminResetPinAuditMessage(
            targetMember,
            cleanPin === DEFAULT_MEMBER_PIN
          );
      logAudit(
        'update',
        'member',
        targetMember.id,
        targetMember.name,
        auditDetails
      );
      return {
        ok: true,
        missingPinColumn: syncResult.missingPinColumn,
        sqlHelper: syncResult.sqlHelper,
      };
    } catch (err) {
      membersRef.current = previousMembers;
      setMembers(previousMembers);
      saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, previousMembers);
      if (activeUser && activeUser.id === targetMember.id) {
        const revertedSelf = previousMembers.find((m) => m.id === activeUser.id);
        if (revertedSelf) {
          currentUserRef.current = revertedSelf;
          setCurrentUser(revertedSelf);
        }
      }
      const errMsg = formatSupabaseError(
        err,
        'Lỗi cập nhật mã PIN mới lên Supabase'
      );
      setSupabaseError(errMsg);
      return { ok: false, error: errMsg };
    }
  };

  const handleSelfChangePin = async (
    newPin: string
  ): Promise<ChangePinActionResult> => {
    const activeUser = currentUserRef.current ?? currentUser;
    if (!activeUser) {
      return { ok: false, error: 'Chưa xác định tài khoản đang đăng nhập.' };
    }
    return handleUpdateMemberPinInternal(activeUser, newPin, true);
  };

  const handleAdminResetMemberPin = async (
    targetMember: TeamMember,
    newPin: string
  ): Promise<ChangePinActionResult> => {
    return handleUpdateMemberPinInternal(targetMember, newPin, false);
  };

  const handleUpdateMemberPassword = async (
    targetMember: TeamMember,
    newPassword: string
  ): Promise<boolean> => {
    const res = await handleUpdateMemberPinInternal(
      targetMember,
      newPassword,
      Boolean(currentUserRef.current && currentUserRef.current.id === targetMember.id)
    );
    return res.ok;
  };

  const handleUpdateMembers = async (
    nextMembers: TeamMember[],
    logInfo?: { action: 'create' | 'update' | 'delete'; details: string }
  ): Promise<boolean> => {
    const previousMembers = membersRef.current;
    const deduplicated = deduplicateMembersById(nextMembers);
    membersRef.current = deduplicated;
    setMembers(deduplicated);
    saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, deduplicated);

    const activeUser = currentUserRef.current;
    if (activeUser) {
      const updatedSelf = deduplicated.find((m) => m.id === activeUser.id);
      if (updatedSelf) {
        currentUserRef.current = updatedSelf;
        setCurrentUser(updatedSelf);
      }
    }

    try {
      await syncSaveAllMembers(deduplicated, previousMembers);
      setSupabaseError(null);
      logAudit(
        logInfo?.action ?? 'permission_change',
        'member',
        'team-update',
        'Thành viên & Phân quyền',
        logInfo?.details ??
          `Cập nhật danh sách tài khoản và ma trận phân quyền (${deduplicated.length} thành viên)`
      );
      const validIds = new Set(deduplicated.map((m) => m.id));
      if (filter.assigneeId !== 'all' && !validIds.has(filter.assigneeId)) {
        setFilter((prev) => ({ ...prev, assigneeId: 'all' }));
      }
      return true;
    } catch (err) {
      membersRef.current = previousMembers;
      setMembers(previousMembers);
      saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, previousMembers);
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật danh sách thành viên trên Supabase')
      );
      return false;
    }
  };

  const handleUpdateMemberAvatar = async (
    memberId: string,
    nextAvatarUrl: string | undefined
  ): Promise<boolean> => {
    const previousMembers = membersRef.current;
    const target = previousMembers.find((m) => m.id === memberId);
    if (!target) return false;

    const cleanAvatar =
      typeof nextAvatarUrl === 'string' &&
      /^https?:\/\//i.test(nextAvatarUrl.trim())
        ? nextAvatarUrl.trim()
        : undefined;

    const updatedMember: TeamMember = {
      ...target,
      avatarUrl: cleanAvatar,
      updatedAt: new Date().toISOString(),
    };
    const nextMembers = previousMembers.map((m) =>
      m.id === memberId ? updatedMember : m
    );

    membersRef.current = nextMembers;
    setMembers(nextMembers);
    saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, nextMembers);

    const activeUser = currentUserRef.current;
    if (activeUser && activeUser.id === memberId) {
      currentUserRef.current = updatedMember;
      setCurrentUser(updatedMember);
    }

    try {
      await syncSaveSingleMember(updatedMember);
      setSupabaseError(null);
      logAudit(
        'update',
        'member',
        updatedMember.id,
        updatedMember.name,
        cleanAvatar
          ? `Cập nhật ảnh đại diện thành viên ${updatedMember.name} lên Google Drive (AVATARS)`
          : `Gỡ ảnh đại diện thành viên ${updatedMember.name}`
      );
      setPushToast({
        isError: false,
        message: cleanAvatar
          ? `Đã đồng bộ ảnh đại diện của ${updatedMember.name} lên Google Drive & Supabase.`
          : `Đã gỡ ảnh đại diện của ${updatedMember.name}.`,
      });
      return true;
    } catch (err) {
      membersRef.current = previousMembers;
      setMembers(previousMembers);
      saveToStorage(window.localStorage, MEMBERS_STORAGE_KEY, previousMembers);
      if (activeUser && activeUser.id === memberId) {
        currentUserRef.current = target;
        setCurrentUser(target);
      }
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi đồng bộ ảnh đại diện lên Supabase')
      );
      return false;
    }
  };

  const handleResetFilter = () => {
    setFilter(INITIAL_FILTER);
  };

  const handleFilterOverdueTasks = () => {
    setFilter((prev) => ({
      ...prev,
      status: 'overdue',
      assigneeId: 'all',
      machineId: 'all',
      search: '',
      timeRange: 'all',
      includeCompletedLate: false,
    }));
    const toolbarEl = document.getElementById('workplan-filter-toolbar');
    if (toolbarEl) {
      toolbarEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleAddOvertime = async (
    data: Omit<OvertimeEntry, 'id' | 'createdAt'>
  ) => {
    if (!hasPermission(currentUser, 'overtime', 'create')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền thêm báo giờ tăng ca.',
      });
      return;
    }
    const created: OvertimeEntry = {
      ...data,
      id: createOvertimeId(),
      createdAt: getTodayIsoDate(),
    };
    try {
      const savedEntry = await syncUpsertOvertime(created);
      setOvertimeEntries((prev) => upsertRecordById(prev, savedEntry, 'start'));
      setSupabaseError(null);
      logAudit(
        'create',
        'overtime',
        savedEntry.id,
        savedEntry.content,
        `Báo giờ tăng ca ngày ${savedEntry.date}: ${savedEntry.hours}h (${savedEntry.dayType}) - ${savedEntry.content}`
      );
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu báo giờ tăng ca lên Supabase')
      );
    }
  };

  const handleUpdateOvertime = async (
    id: string,
    data: Omit<OvertimeEntry, 'id' | 'createdAt'>
  ) => {
    if (!hasPermission(currentUser, 'overtime', 'update')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền sửa báo giờ tăng ca.',
      });
      return;
    }
    const existing = overtimeEntries.find((e) => e.id === id);
    if (!existing) return;
    const updated = { ...existing, ...data };
    try {
      const savedEntry = await syncUpsertOvertime(updated);
      setOvertimeEntries((prev) => upsertRecordById(prev, savedEntry, 'start'));
      setSupabaseError(null);
      logAudit(
        'update',
        'overtime',
        id,
        data.content,
        `Cập nhật giờ tăng ca: ${data.hours}h (${data.dayType}) - ${data.content}`
      );
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật giờ tăng ca trên Supabase')
      );
    }
  };

  const handleDeleteOvertime = async (id: string) => {
    if (!hasPermission(currentUser, 'overtime', 'delete')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền xóa báo giờ tăng ca.',
      });
      return;
    }
    const target = overtimeEntries.find((e) => e.id === id);
    try {
      await syncDeleteOvertime(id);
      setOvertimeEntries((prev) => removeRecordById(prev, id));
      setSupabaseError(null);
      if (target) {
        logAudit(
          'delete',
          'overtime',
          id,
          target.content,
          `Xóa bản ghi tăng ca ngày ${target.date} (${target.hours}h)`
        );
      }
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xóa báo giờ tăng ca trên Supabase')
      );
    }
  };

  const handleSaveOvertimeBatch = async (
    entriesToUpsert: OvertimeEntry[]
  ): Promise<void> => {
    if (entriesToUpsert.length === 0) return;
    if (
      !hasPermission(currentUser, 'overtime', 'create') &&
      !hasPermission(currentUser, 'overtime', 'update')
    ) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền lưu danh sách báo giờ tăng ca.',
      });
      return;
    }
    try {
      const savedBatch = await syncUpsertOvertimeBatch(entriesToUpsert);
      setOvertimeEntries((prev) => mergeRecordsById(prev, savedBatch, 'start'));
      setSupabaseError(null);
    } catch (err) {
      const errMsg = formatSupabaseError(
        err,
        'Lỗi lưu dữ liệu tăng ca lên Supabase'
      );
      setSupabaseError(errMsg);
      throw err;
    }
  };

  const handleDeleteOvertimeBatch = async (ids: string[]): Promise<void> => {
    if (ids.length === 0) return;
    if (!hasPermission(currentUser, 'overtime', 'delete')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền xóa danh sách báo giờ tăng ca.',
      });
      return;
    }
    try {
      await syncDeleteOvertimeBatch(ids);
      const idSet = new Set(ids);
      setOvertimeEntries((prev) => prev.filter((entry) => !idSet.has(entry.id)));
      setSupabaseError(null);
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xóa các bản ghi tăng ca cũ trên Supabase')
      );
      throw err;
    }
  };

  const buildMissingMaterialColumnsWarning = (
    droppedCols: string[],
    prefix: string
  ) => ({
    summary: `${prefix} Tuy nhiên, bảng materials trên Supabase hiện thiếu cột: ${droppedCols.join(
      ', '
    )}.`,
    code: 'PGRST204',
    message: `Could not find the '${droppedCols[0]}' column of 'materials' in the schema cache`,
    details: `Các cột tạm thời chưa lưu được vào DB: ${droppedCols.join(', ')}`,
    hint: 'Nhấn "Sao chép lệnh SQL chuẩn" và chạy trong Supabase SQL Editor (đã kèm NOTIFY pgrst, \'reload schema\') để lưu đầy đủ tên tiếng Trung, link mua hàng và ảnh Google Drive.',
    needsSqlSetup: true,
  });

  const handleSaveMaterial = async (
    data: Omit<MaterialItem, 'id' | 'updatedAt'>,
    existingId?: string
  ) => {
    const requiredAction = existingId ? 'update' : 'create';
    if (!hasPermission(currentUser, 'materials', requiredAction)) {
      setPushToast({
        isError: true,
        message: `Bạn không có quyền ${existingId ? 'sửa' : 'thêm mới'} vật tư.`,
      });
      return;
    }
    const today = getTodayIsoDate();
    const machine = machines.find(
      (m) => m.id === data.machineId || m.name === data.projectName
    );
    const machineName = machine?.name || data.projectName || undefined;
    const safeImageUrl = sanitizeSafeHttpUrl(data.imageUrl);
    const sanitizedData: Omit<MaterialItem, 'id' | 'updatedAt'> = {
      ...data,
      ...(safeImageUrl ? { imageUrl: safeImageUrl } : { imageUrl: undefined }),
    };

    try {
      let droppedCols: string[] = [];
      if (existingId) {
        const updated: MaterialItem = {
          ...sanitizedData,
          id: existingId,
          updatedAt: today,
        };
        const upsertRes = await syncUpsertMaterial(updated);
        droppedCols = upsertRes.droppedNonEmptyColumns;
        const savedItem = upsertRes.items?.[0] ?? updated;
        setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
        setSupabaseError(null);
        logAudit(
          'update',
          'material',
          existingId,
          sanitizedData.name,
          `Cập nhật vật tư "${sanitizedData.name}" (${sanitizedData.specCode || 'N/A'}): SL ${sanitizedData.quantity} ${sanitizedData.unit}, Trạng thái: ${sanitizedData.status}`,
          machine?.code,
          machineName
        );
      } else {
        const created: MaterialItem = {
          ...sanitizedData,
          id: createMaterialId(),
          updatedAt: today,
        };
        const upsertRes = await syncUpsertMaterial(created);
        droppedCols = upsertRes.droppedNonEmptyColumns;
        const savedItem = upsertRes.items?.[0] ?? created;
        setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
        setSupabaseError(null);
        logAudit(
          'create',
          'material',
          savedItem.id,
          savedItem.name,
          `Thêm vật tư mới "${savedItem.name}" (${savedItem.specCode || 'N/A'}): SL ${savedItem.quantity} ${savedItem.unit}`,
          machine?.code,
          machineName
        );
      }

      if (droppedCols.length > 0) {
        setMaterialError(
          buildMissingMaterialColumnsWarning(
            droppedCols,
            `Đã lưu thông tin cơ bản của vật tư "${sanitizedData.name}" lên Supabase.`
          )
        );
        setPushToast({
          isError: true,
          message: `Đã lưu vật tư nhưng Supabase chưa có cột ${droppedCols.join(
            ', '
          )}. Vui lòng chạy SQL chuẩn trong mục Vật tư.`,
        });
      } else {
        setMaterialError(null);
      }

      setIsMaterialModalOpen(false);
      setEditingMaterial(null);
      setMaterialDefaultMachineId(undefined);
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(err, 'Lỗi lưu thông tin vật tư lên Supabase (materials)')
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu thông tin vật tư lên Supabase')
      );
    }
  };

  const handleImportMaterialBatch = async (
    importedItems: MaterialItem[],
    mode: MaterialExcelImportMode = 'merge'
  ) => {
    if (importedItems.length === 0) return;
    try {
      const sanitizedIncoming = importedItems.map((item) => {
        const safeImg = sanitizeSafeHttpUrl(item.imageUrl);
        const safeLink = sanitizeSafeHttpUrl(item.supplierLink);
        return {
          ...item,
          ...(safeLink ? { supplierLink: safeLink } : { supplierLink: undefined }),
          ...(safeImg ? { imageUrl: safeImg } : { imageUrl: undefined }),
        };
      });

      if (mode === 'overwrite_links') {
        const matchedResult = matchMaterialLinksFromExcelBatch(
          sanitizedIncoming,
          purchaseMaterials
        );
        if (matchedResult.updates.length === 0) {
          const msg =
            matchedResult.totalWithLinks === 0
              ? 'File Excel vừa chọn không có đường link mua hàng hợp lệ nào.'
              : 'Không tìm thấy dòng vật tư nào khớp Tên hàng + Quy cách với dữ liệu hiện tại để cập nhật Link.';
          setPushToast({ isError: true, message: msg });
          return;
        }

        const overwriteRes = await syncOverwriteMaterialLinksBatch(
          matchedResult.updates.map((u) => ({
            id: u.existingItem.id,
            supplierLink: u.supplierLink,
          }))
        );

        const linkMap = new Map(
          matchedResult.updates.map((u) => [u.existingItem.id, u.supplierLink])
        );
        const today = getTodayIsoDate();
        setMaterials((prev) =>
          prev.map((item) => {
            const nextLink = linkMap.get(item.id);
            return nextLink
              ? { ...item, supplierLink: nextLink, updatedAt: today }
              : item;
          })
        );
        setSupabaseError(null);
        setMaterialError(null);

        logAudit(
          'update',
          'material',
          'excel-overwrite-links',
          'Cập nhật đè Link vật tư từ Excel',
          `Cập nhật đè Link mua hàng (supplier_link) cho ${overwriteRes.updatedCount}/${matchedResult.totalWithLinks} dòng khớp từ file Excel (không tạo dòng trùng).`
        );

        setPushToast({
          isError: false,
          message: `Đã cập nhật đè Link mua hàng cho ${overwriteRes.updatedCount} dòng vật tư khớp trên Supabase!`,
        });
        return;
      }

      if (mode === 'replace_all') {
        const oldCount = purchaseMaterials.length;
        await syncDeleteAllMaterials();

        const { reconciledItems } = reconcileMaterialImportBatch(
          sanitizedIncoming,
          [],
          (idx) => `${createMaterialId()}-${idx}`
        );

        const combinedToSync = [...reconciledItems, ...sparePartMaterials];
        const upsertRes = await syncUpsertMaterialBatch(combinedToSync);
        setMaterials(combinedToSync);
        setSupabaseError(null);

        const withLinkCount = reconciledItems.filter((i) =>
          Boolean(i.supplierLink)
        ).length;

        logAudit(
          'import',
          'material',
          'excel-replace-all',
          'Xóa cũ & Import lại vật tư từ Excel',
          `Đã xóa ${oldCount} dòng vật tư đặt mua cũ và nhập lại sạch sẽ ${reconciledItems.length} dòng mới từ Excel (${withLinkCount} dòng có Link mua hàng).`
        );

        if (upsertRes.droppedNonEmptyColumns.length > 0) {
          setMaterialError(
            buildMissingMaterialColumnsWarning(
              upsertRes.droppedNonEmptyColumns,
              `Đã xóa ${oldCount} dòng cũ và nhập lại ${reconciledItems.length} dòng từ Excel.`
            )
          );
          setPushToast({
            isError: true,
            message: `Đã nhập lại ${reconciledItems.length} dòng, nhưng bảng materials chưa có cột ${upsertRes.droppedNonEmptyColumns.join(
              ', '
            )} (nhấn "Sao chép lệnh SQL chuẩn" để bổ sung).`,
          });
        } else {
          setMaterialError(null);
          setPushToast({
            isError: false,
            message: `Đã xóa ${oldCount} dòng cũ và nhập lại ${reconciledItems.length} dòng vật tư mới (${withLinkCount} dòng có Link)!`,
          });
        }
        return;
      }

      const { reconciledItems, insertedCount, updatedCount } =
        reconcileMaterialImportBatch(
          sanitizedIncoming,
          purchaseMaterials,
          (idx) => `${createMaterialId()}-${idx}`
        );

      const upsertRes = await syncUpsertMaterialBatch(reconciledItems);
      const savedBatch = upsertRes.items ?? reconciledItems;

      setMaterials((prev) => mergeRecordsById(prev, savedBatch, 'start'));
      setSupabaseError(null);

      logAudit(
        'import',
        'material',
        'excel-import',
        'Nhập vật tư từ Excel',
        `Nhập hàng loạt ${reconciledItems.length} vật tư/linh kiện từ Excel (.xlsx) lên Supabase (Thêm mới: ${insertedCount}, Cập nhật trùng Tên + Quy cách: ${updatedCount})`
      );

      if (upsertRes.droppedNonEmptyColumns.length > 0) {
        setMaterialError(
          buildMissingMaterialColumnsWarning(
            upsertRes.droppedNonEmptyColumns,
            `Đã lưu thành công ${reconciledItems.length} dòng vật tư từ Excel lên Supabase (Thêm mới ${insertedCount}, cập nhật ${updatedCount}).`
          )
        );
        setPushToast({
          isError: true,
          message: `Đã lưu ${reconciledItems.length} dòng vật tư, nhưng bảng materials chưa có cột ${upsertRes.droppedNonEmptyColumns.join(
            ', '
          )} (nhấn "Sao chép lệnh SQL chuẩn" để bổ sung).`,
        });
      } else {
        setMaterialError(null);
        setPushToast({
          isError: false,
          message: `Đã lưu thành công ${reconciledItems.length} dòng vật tư từ Excel lên Supabase (Thêm mới ${insertedCount}, cập nhật ${updatedCount})!`,
        });
      }
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(
          err,
          'Lỗi lưu hàng loạt vật tư từ Excel lên Supabase (materials)'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu hàng loạt vật tư từ Excel lên Supabase')
      );
      throw err;
    }
  };

  const handleAddMaterialsToMachineBom = async (
    machine: MachineProject,
    selections: BomMaterialSelection[],
    options?: { deductFromSpareStock?: boolean }
  ) => {
    if (selections.length === 0) return;
    try {
      const {
        itemsToUpsert,
        spareStockUpdates,
        spareDeductions,
        updatedCount,
        attachedUnassignedCount,
        clonedCount,
      } = buildBomMaterialsForMachine(
        machine,
        selections,
        materials,
        (idx) => `${createMaterialId()}-${idx}`,
        getTodayIsoDate(),
        options
      );

      const batchToSync = [...itemsToUpsert, ...spareStockUpdates];
      const upsertRes = await syncUpsertMaterialBatch(batchToSync);
      const savedBatch = upsertRes.items ?? batchToSync;

      setMaterials((prev) => mergeRecordsById(prev, savedBatch, 'start'));
      setSupabaseError(null);

      const deductionNote =
        spareDeductions.length > 0
          ? ` | Trừ Tồn kho dự phòng: ${spareDeductions
              .map(
                (d) =>
                  `[${d.partCode}] -${d.deductedQuantity} ${d.unit} (còn ${d.nextQuantity})`
              )
              .join('; ')}`
          : '';

      logAudit(
        'update',
        'material',
        machine.id,
        machine.name,
        `Thêm ${itemsToUpsert.length} vật tư vào BOM máy "${machine.name}" (Gắn mới: ${
          attachedUnassignedCount + clonedCount
        }, Cập nhật SL: ${updatedCount})${deductionNote}`,
        machine.code,
        machine.name
      );

      if (upsertRes.droppedNonEmptyColumns.length > 0) {
        setMaterialError(
          buildMissingMaterialColumnsWarning(
            upsertRes.droppedNonEmptyColumns,
            `Đã thêm ${itemsToUpsert.length} vật tư vào BOM máy "${machine.name}".`
          )
        );
      } else {
        setMaterialError(null);
      }

      setPushToast({
        isError: false,
        message:
          spareDeductions.length > 0
            ? `Đã xuất ${spareDeductions.length} mã linh kiện từ Tồn kho dự phòng và thêm vào BOM "${machine.name}"!`
            : `Đã thêm ${itemsToUpsert.length} vật tư vào BOM của "${machine.name}"!`,
      });
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(err, 'Lỗi thêm vật tư vào BOM máy trên Supabase (materials)')
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi thêm vật tư vào BOM máy trên Supabase')
      );
      throw err;
    }
  };

  const handleSaveSparePart = async (
    payload: Omit<MaterialItem, 'id' | 'updatedAt'>,
    existingId?: string
  ) => {
    const today = getTodayIsoDate();
    const safeImg = sanitizeSafeHttpUrl(payload.imageUrl);
    const cleanPayload: Omit<MaterialItem, 'id' | 'updatedAt'> = {
      ...payload,
      ...(safeImg ? { imageUrl: safeImg } : { imageUrl: undefined }),
    };
    const meta = parseSparePartNotes(cleanPayload.notes);

    try {
      if (existingId) {
        const updated: MaterialItem = {
          ...cleanPayload,
          id: existingId,
          updatedAt: today,
        };
        const upsertRes = await syncUpsertMaterial(updated);
        const savedItem = upsertRes.items?.[0] ?? updated;
        setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
        setSpareError(null);
        setSupabaseError(null);
        logAudit(
          'update',
          'material',
          existingId,
          savedItem.name,
          `Cập nhật linh kiện dự phòng [${meta.partCode || 'LK'}] "${savedItem.name}": Tồn ${savedItem.quantity} ${savedItem.unit}, Định mức min ${meta.minStock}, Vị trí: ${meta.location || 'Chưa ghi'}`
        );
        setPushToast({
          isError: false,
          message: `Đã cập nhật linh kiện dự phòng [${meta.partCode}] "${savedItem.name}".`,
        });
      } else {
        const created: MaterialItem = {
          ...cleanPayload,
          id: createMaterialId(),
          updatedAt: today,
        };
        const upsertRes = await syncUpsertMaterial(created);
        const savedItem = upsertRes.items?.[0] ?? created;
        setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
        setSpareError(null);
        setSupabaseError(null);
        logAudit(
          'create',
          'material',
          savedItem.id,
          savedItem.name,
          `Thêm linh kiện dự phòng mới [${meta.partCode || 'LK'}] "${savedItem.name}": Tồn ${savedItem.quantity} ${savedItem.unit}, Định mức min ${meta.minStock}, Vị trí: ${meta.location || 'Chưa ghi'}`
        );
        setPushToast({
          isError: false,
          message: `Đã thêm [${meta.partCode}] "${savedItem.name}" vào Tồn kho dự phòng!`,
        });
      }
    } catch (err) {
      setSpareError(
        toMaterialErrorState(err, 'Lỗi lưu linh kiện dự phòng lên Supabase (materials)')
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu linh kiện dự phòng lên Supabase')
      );
      throw err;
    }
  };

  const handleAdjustSparePartStock = async (payload: StockAdjustmentPayload) => {
    const { item, direction, deltaQuantity, machineName, actorName, reasonNote } =
      payload;
    const today = getTodayIsoDate();
    const prevQty = item.quantity;
    const nextQty =
      direction === 'in'
        ? Math.round((prevQty + deltaQuantity) * 100) / 100
        : Math.max(0, Math.round((prevQty - deltaQuantity) * 100) / 100);

    const updatedPayload = buildSparePartMaterialPayload({
      partCode: item.partCode,
      name: item.name,
      nameCn: item.nameCn,
      specCode: item.specCode,
      location: item.location,
      category: item.category,
      quantity: nextQty,
      minStock: item.minStock,
      unit: item.unit,
      supplierLink: item.supplierLink,
      imageUrl: item.imageUrl,
      userNote: item.userNote,
      projectName: item.raw.projectName,
    });

    const updated: MaterialItem = {
      ...updatedPayload,
      id: item.id,
      updatedAt: today,
    };

    try {
      const upsertRes = await syncUpsertMaterial(updated);
      const savedItem = upsertRes.items?.[0] ?? updated;
      setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
      setSpareError(null);
      setSupabaseError(null);

      const linkedMachine = machineName
        ? machines.find((m) => m.name === machineName)
        : undefined;
      const actionVerb = direction === 'in' ? 'Nhập kho' : 'Xuất kho';
      const signedDelta = direction === 'in' ? `+${deltaQuantity}` : `-${deltaQuantity}`;
      const detailParts = [
        `${actionVerb} [${item.partCode}] "${item.name}": ${signedDelta} ${item.unit} (Tồn: ${prevQty} -> ${nextQty} ${item.unit})`,
        actorName ? `Người thực hiện: ${actorName}` : '',
        machineName ? `Máy/Nguồn: ${machineName}` : '',
        reasonNote ? `Ghi chú: ${reasonNote}` : '',
      ].filter(Boolean);

      logAudit(
        'update',
        'material',
        item.id,
        item.name,
        detailParts.join(' · '),
        linkedMachine?.code,
        machineName || undefined
      );

      setPushToast({
        isError: false,
        message: `${actionVerb} thành công [${item.partCode}] "${item.name}": ${prevQty} → ${nextQty} ${item.unit}.`,
      });
    } catch (err) {
      setSpareError(
        toMaterialErrorState(
          err,
          `Lỗi ${direction === 'in' ? 'nhập' : 'xuất'} kho trên Supabase (materials)`
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật tồn kho trên Supabase')
      );
      throw err;
    }
  };

  const handleAdjustMaterialQuantity = async (
    payload: MaterialQuantityAdjustmentPayload
  ) => {
    if (!hasPermission(currentUser, 'materials', 'update')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền điều chỉnh số lượng vật tư.',
      });
      return;
    }

    const { item, direction, deltaQuantity, reasonNote } = payload;
    const today = getTodayIsoDate();
    const prevQty = item.quantity;
    const nextQty =
      direction === 'in'
        ? Math.round((prevQty + deltaQuantity) * 100) / 100
        : Math.max(0, Math.round((prevQty - deltaQuantity) * 100) / 100);

    const updated: MaterialItem = {
      ...item,
      quantity: nextQty,
      updatedAt: today,
    };

    try {
      const upsertRes = await syncUpsertMaterial(updated);
      const savedItem = upsertRes.items?.[0] ?? updated;
      setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
      setMaterialError(null);
      setSupabaseError(null);

      const linkedMachine = machines.find(
        (m) => m.id === item.machineId || m.name === item.projectName
      );
      const actionVerb = direction === 'in' ? 'Nhập vật tư' : 'Xuất vật tư';
      const signedDelta =
        direction === 'in' ? `+${deltaQuantity}` : `-${deltaQuantity}`;
      const detailParts = [
        `${actionVerb} "${item.name}": ${signedDelta} ${item.unit} (SL: ${prevQty} -> ${nextQty} ${item.unit})`,
        reasonNote ? `Ghi chú: ${reasonNote}` : '',
      ].filter(Boolean);

      logAudit(
        'update',
        'material',
        item.id,
        item.name,
        detailParts.join(' · '),
        linkedMachine?.code,
        linkedMachine?.name || item.projectName || undefined
      );

      setPushToast({
        isError: false,
        message: `${actionVerb} thành công "${item.name}": ${prevQty} → ${nextQty} ${item.unit}.`,
      });
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(
          err,
          `Lỗi ${direction === 'in' ? 'nhập' : 'xuất'} số lượng vật tư trên Supabase (materials)`
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật số lượng vật tư trên Supabase')
      );
      throw err;
    }
  };

  const handleImportSparePartsBatch = async (importedItems: MaterialItem[]) => {
    if (importedItems.length === 0) return;
    try {
      const sanitizedIncoming = importedItems.map((item) => {
        const safeImg = sanitizeSafeHttpUrl(item.imageUrl);
        const safeLink = sanitizeSafeHttpUrl(item.supplierLink);
        return {
          ...item,
          ...(safeLink ? { supplierLink: safeLink } : { supplierLink: undefined }),
          ...(safeImg ? { imageUrl: safeImg } : { imageUrl: undefined }),
        };
      });

      const { reconciledItems, insertedCount, updatedCount } =
        reconcileSparePartImportBatch(
          sanitizedIncoming,
          sparePartMaterials,
          (idx) => `${createMaterialId()}-${idx}`
        );

      const upsertRes = await syncUpsertMaterialBatch(reconciledItems);
      const savedBatch = upsertRes.items ?? reconciledItems;

      setMaterials((prev) => mergeRecordsById(prev, savedBatch, 'start'));
      setSpareError(null);
      setSupabaseError(null);

      logAudit(
        'import',
        'material',
        'spare-parts-excel-import',
        'Nhập Tồn kho dự phòng từ Excel',
        `Nhập hàng loạt ${reconciledItems.length} mã linh kiện dự phòng từ Excel lên Supabase (Thêm mới: ${insertedCount}, Cập nhật: ${updatedCount})`
      );

      setPushToast({
        isError: false,
        message: `Đã nhập thành công ${reconciledItems.length} mã linh kiện vào Tồn kho dự phòng (Thêm mới ${insertedCount}, cập nhật ${updatedCount})!`,
      });
    } catch (err) {
      setSpareError(
        toMaterialErrorState(
          err,
          'Lỗi lưu danh sách Tồn kho dự phòng từ Excel lên Supabase'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi nhập Excel tồn kho lên Supabase')
      );
      throw err;
    }
  };

  const handlePushSparePartToPurchase = async (
    spare: SparePartViewItem,
    orderQuantity: number,
    options: { machineId?: string; projectName?: string; extraNote?: string }
  ) => {
    const today = getTodayIsoDate();
    const purchaseItem = createPurchaseRequestFromSparePart(spare, orderQuantity, {
      id: createMaterialId(),
      todayIso: today,
      machineId: options.machineId,
      projectName: options.projectName,
      extraNote: options.extraNote,
    });

    try {
      const upsertRes = await syncUpsertMaterial(purchaseItem);
      const savedItem = upsertRes.items?.[0] ?? purchaseItem;
      setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
      setSpareError(null);
      setSupabaseError(null);

      const linkedMachine = options.machineId
        ? machines.find((m) => m.id === options.machineId)
        : undefined;

      logAudit(
        'create',
        'material',
        savedItem.id,
        savedItem.name,
        `Đẩy từ Tồn kho [${spare.partCode}] "${spare.name}" sang danh sách Cần đặt mua: ${orderQuantity} ${spare.unit}`,
        linkedMachine?.code,
        savedItem.projectName
      );

      setPushToast({
        isError: false,
        message: `Đã đẩy [${spare.partCode}] "${spare.name}" (${orderQuantity} ${spare.unit}) vào mục Cần đặt mua trong Vật tư & Linh kiện!`,
      });
    } catch (err) {
      setSpareError(
        toMaterialErrorState(err, 'Lỗi tạo yêu cầu đặt mua trên Supabase (materials)')
      );
      throw err;
    }
  };

  const handleMovePurchasedMaterialToSpareParts = async (
    purchasedItem: MaterialItem,
    input: AddToSparePartsInput
  ) => {
    const today = getTodayIsoDate();
    const { itemToSave, isMerged, previousQuantity } =
      createOrMergeSparePartFromMaterial(
        purchasedItem,
        input,
        sparePartMaterials,
        {
          newId: createMaterialId(),
          todayIso: today,
        }
      );

    try {
      const upsertRes = await syncUpsertMaterial(itemToSave);
      const savedItem = upsertRes.items?.[0] ?? itemToSave;
      setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
      setMaterialError(null);
      setSupabaseError(null);

      const meta = parseSparePartNotes(savedItem.notes);
      logAudit(
        isMerged ? 'update' : 'create',
        'material',
        savedItem.id,
        savedItem.name,
        isMerged
          ? `Cộng ${input.addQuantity} ${savedItem.unit} từ Vật tư đã về kho vào Tồn kho dự phòng [${meta.partCode}] (Tồn: ${previousQuantity} -> ${savedItem.quantity} ${savedItem.unit})`
          : `Nhập mới [${meta.partCode}] "${savedItem.name}" (${savedItem.quantity} ${savedItem.unit}) từ Vật tư đã về kho vào Tồn kho dự phòng`
      );

      setPushToast({
        isError: false,
        message: isMerged
          ? `Đã cộng thêm ${input.addQuantity} ${savedItem.unit} vào mã [${meta.partCode}] trong Tồn kho dự phòng (Tồn mới: ${savedItem.quantity} ${savedItem.unit})!`
          : `Đã thêm [${meta.partCode}] "${savedItem.name}" (${savedItem.quantity} ${savedItem.unit}) vào Tồn kho dự phòng!`,
      });
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(err, 'Lỗi cộng vật tư vào Tồn kho dự phòng trên Supabase')
      );
      throw err;
    }
  };

  const handleBatchAddMaterialsToSpareParts = async (
    selections: SparePartMaterialSelection[],
    options?: { duplicateMode?: SparePartDuplicateMode }
  ) => {
    if (selections.length === 0) return;
    const today = getTodayIsoDate();
    const {
      itemsToSync,
      createdCount,
      mergedCount,
      overwrittenCount,
      skippedCount,
      auditDetails,
    } = batchAddMaterialsToSpareParts(selections, sparePartMaterials, {
      duplicateMode: options?.duplicateMode ?? 'add',
      createId: (idx) => `${createMaterialId()}-${idx}`,
      todayIso: today,
    });

    if (itemsToSync.length === 0) {
      setPushToast({
        isError: false,
        message: `Đã bỏ qua ${skippedCount} linh kiện đã có sẵn trong Tồn kho dự phòng (không có mục mới nào được thêm).`,
      });
      return;
    }

    try {
      const upsertRes = await syncUpsertMaterialBatch(itemsToSync);
      const savedBatch = upsertRes.items ?? itemsToSync;

      setMaterials((prev) => mergeRecordsById(prev, savedBatch, 'start'));

      setSpareError(null);
      setSupabaseError(null);

      const summaryParts = [
        createdCount > 0 ? `${createdCount} mới` : '',
        mergedCount > 0 ? `${mergedCount} cộng dồn tồn` : '',
        overwrittenCount > 0 ? `${overwrittenCount} cập nhật tồn` : '',
        skippedCount > 0 ? `${skippedCount} bỏ qua` : '',
      ].filter(Boolean);

      logAudit(
        createdCount > 0 ? 'create' : 'update',
        'material',
        itemsToSync[0]?.id || 'spare-batch',
        `Tồn kho dự phòng (${itemsToSync.length} linh kiện)`,
        `Thêm từ danh mục vật tư chung vào Tồn kho (${summaryParts.join(', ')}). Chi tiết: ${auditDetails.slice(0, 5).join('; ')}${auditDetails.length > 5 ? ` và ${auditDetails.length - 5} mục khác...` : ''}`
      );

      setPushToast({
        isError: false,
        message: `Đã cập nhật thành công ${itemsToSync.length} linh kiện vào Tồn kho dự phòng (${summaryParts.join(', ')})!`,
      });
    } catch (err) {
      setSpareError(
        toMaterialErrorState(
          err,
          'Lỗi thêm vật tư từ danh mục chung vào Tồn kho dự phòng trên Supabase'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu linh kiện vào Tồn kho dự phòng')
      );
      throw err;
    }
  };

  const handleMaterialStatusChange = async (id: string, status: MaterialStatus) => {
    const today = getTodayIsoDate();
    const target = materials.find((item) => item.id === id);
    if (!target) return;
    const machine = machines.find(
      (m) => m.id === target.machineId || m.name === target.projectName
    );
    const machineName = machine?.name || target.projectName || undefined;
    const updated = { ...target, status, updatedAt: today };
    try {
      const upsertRes = await syncUpsertMaterial(updated);
      const savedItem = upsertRes.items?.[0] ?? updated;
      setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
      setSupabaseError(null);
      setMaterialError(null);
      logAudit(
        'status_change',
        'material',
        target.id,
        target.name,
        `Đổi trạng thái vật tư "${target.name}" từ "${target.status}" -> "${status}"`,
        machine?.code,
        machineName
      );
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(
          err,
          'Lỗi cập nhật trạng thái vật tư trên Supabase (materials)'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật trạng thái vật tư trên Supabase')
      );
    }
  };

  const handleUpdateMaterialImage = async (
    item: MaterialItem,
    nextImageUrl: string
  ) => {
    const safeUrl = sanitizeSafeHttpUrl(nextImageUrl);
    if (!safeUrl) {
      throw new Error(
        'Đường dẫn ảnh không hợp lệ hoặc là chuỗi Base64. Chỉ chấp nhận link Google Drive HTTPS.'
      );
    }
    const today = getTodayIsoDate();
    const machine = machines.find(
      (m) => m.id === item.machineId || m.name === item.projectName
    );
    const machineName = machine?.name || item.projectName || undefined;
    const updated: MaterialItem = {
      ...item,
      imageUrl: safeUrl,
      updatedAt: today,
    };
    try {
      const upsertRes = await syncUpsertMaterial(updated);
      const savedItem = upsertRes.items?.[0] ?? updated;
      setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
      setSupabaseError(null);
      if (upsertRes.droppedNonEmptyColumns.includes('image_url')) {
        setMaterialError(
          buildMissingMaterialColumnsWarning(
            upsertRes.droppedNonEmptyColumns,
            `Đã tải ảnh lên Google Drive cho "${item.name}".`
          )
        );
        setPushToast({
          isError: true,
          message:
            'Đã tải ảnh lên Google Drive, nhưng bảng materials trên Supabase chưa có cột image_url. Hãy chạy lệnh SQL chuẩn để lưu link ảnh.',
        });
      } else {
        setMaterialError(null);
      }
      logAudit(
        'update',
        'material',
        item.id,
        item.name,
        `Cập nhật hình ảnh Google Drive cho vật tư "${item.name}"`,
        machine?.code,
        machineName
      );
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(
          err,
          'Lỗi cập nhật hình ảnh vật tư lên Supabase (materials)'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật hình ảnh vật tư lên Supabase')
      );
      throw err;
    }
  };

  const handleSaveLoan = async (
    payload: LoanFormPayloadInput,
    existingId?: string
  ) => {
    const permAction: 'create' | 'update' = existingId ? 'update' : 'create';
    if (!hasPermission(currentUser, 'loans', permAction)) {
      const msg = existingId
        ? 'Bạn không có quyền chỉnh sửa phiếu vay mượn.'
        : 'Bạn không có quyền tạo phiếu vay mượn mới.';
      setPushToast({ isError: true, message: msg });
      throw new Error(msg);
    }

    const today = getTodayIsoDate();
    const builtPayload = buildLoanMaterialPayload(payload, today);

    try {
      if (existingId) {
        const updated: MaterialItem = {
          ...builtPayload,
          id: existingId,
          updatedAt: today,
        };
        const upsertRes = await syncUpsertMaterial(updated);
        const savedItem = upsertRes.items?.[0] ?? updated;
        setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
        setLoanError(null);
        setSupabaseError(null);
        const dirText = payload.loanDirection === 'OUT' ? 'Cho vay' : 'Đi vay';
        logAudit(
          'update',
          'material',
          existingId,
          payload.itemName,
          `Cập nhật phiếu ${dirText} "${payload.itemName}" (${payload.quantity} ${payload.unit}) · Người vay: ${payload.borrowerName} · Người cho vay: ${payload.lenderName}`
        );
        setPushToast({
          isError: false,
          message: `Đã cập nhật phiếu vay mượn "${payload.itemName}".`,
        });
      } else {
        const created: MaterialItem = {
          ...builtPayload,
          id: createMaterialId(),
          updatedAt: today,
        };
        const upsertRes = await syncUpsertMaterial(created);
        const savedItem = upsertRes.items?.[0] ?? created;
        setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
        setLoanError(null);
        setSupabaseError(null);
        const dirText = payload.loanDirection === 'OUT' ? 'Cho vay' : 'Đi vay';
        logAudit(
          'create',
          'material',
          savedItem.id,
          payload.itemName,
          `Ghi nhận phiếu ${dirText} "${payload.itemName}" (${payload.quantity} ${payload.unit}) · Người vay: ${payload.borrowerName} · Người cho vay: ${payload.lenderName}`
        );
        setPushToast({
          isError: false,
          message: `Đã lưu phiếu ${dirText} "${payload.itemName}" (${payload.quantity} ${payload.unit})!`,
        });
      }
    } catch (err) {
      setLoanError(
        toMaterialErrorState(
          err,
          'Lỗi lưu phiếu Vay mượn Đồ & Vật tư lên Supabase (materials)'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu phiếu vay mượn lên Supabase')
      );
      throw err;
    }
  };

  const handleConfirmLoanReturn = async (
    item: LoanViewItem,
    options: { actualReturnDate: string; returnNote: string }
  ) => {
    if (!hasPermission(currentUser, 'loans', 'update')) {
      const msg = 'Bạn không có quyền xác nhận trả đồ vay mượn.';
      setPushToast({ isError: true, message: msg });
      throw new Error(msg);
    }

    const today = getTodayIsoDate();
    const returnedPayload = buildLoanReturnPayload(item, options);
    const updated: MaterialItem = {
      ...returnedPayload,
      id: item.id,
      updatedAt: today,
    };

    try {
      const upsertRes = await syncUpsertMaterial(updated);
      const savedItem = upsertRes.items?.[0] ?? updated;
      setMaterials((prev) => upsertRecordById(prev, savedItem, 'start'));
      setLoanError(null);
      setSupabaseError(null);

      const dirText = item.loanDirection === 'OUT' ? 'Cho vay' : 'Đi vay';
      logAudit(
        'status_change',
        'material',
        item.id,
        item.itemName,
        `Xác nhận ĐÃ TRẢ (${dirText}) "${item.itemName}" (${item.quantity} ${item.unit}) lúc ${options.actualReturnDate}${
          options.returnNote ? ` · Ghi chú trả: ${options.returnNote}` : ''
        }`
      );
      setPushToast({
        isError: false,
        message: `✓ Đã xác nhận trả "${item.itemName}" (${item.quantity} ${item.unit})!`,
      });
    } catch (err) {
      setLoanError(
        toMaterialErrorState(
          err,
          'Lỗi xác nhận trả đồ trên Supabase (materials)'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xác nhận trả đồ trên Supabase')
      );
      throw err;
    }
  };

  const handleDeleteLoan = async (item: LoanViewItem) => {
    if (!hasPermission(currentUser, 'loans', 'delete')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền xóa phiếu vay mượn.',
      });
      return;
    }
    try {
      await syncDeleteMaterial(item.id);
      setMaterials((prev) => prev.filter((m) => m.id !== item.id));
      setLoanError(null);
      setSupabaseError(null);
      const dirText = item.loanDirection === 'OUT' ? 'Cho vay' : 'Đi vay';
      logAudit(
        'delete',
        'material',
        item.id,
        item.itemName,
        `Xóa phiếu ${dirText} "${item.itemName}" (${item.quantity} ${item.unit})`
      );
      setPushToast({
        isError: false,
        message: `Đã xóa phiếu vay mượn "${item.itemName}".`,
      });
    } catch (err) {
      setLoanError(
        toMaterialErrorState(err, 'Lỗi xóa phiếu vay mượn trên Supabase')
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xóa phiếu vay mượn trên Supabase')
      );
      throw err;
    }
  };

  const handleDeleteMaterial = async (id: string) => {
    const target = materials.find((item) => item.id === id);
    const isLoan = Boolean(target && isLoanItem(target));
    const isSparePart = Boolean(target && !isLoan && isSparePartItem(target));
    const permModule: ModuleKey = isLoan
      ? 'loans'
      : isSparePart
      ? 'spare-parts'
      : 'materials';
    if (!hasPermission(currentUser, permModule, 'delete')) {
      setPushToast({
        isError: true,
        message: isLoan
          ? 'Bạn không có quyền xóa phiếu vay mượn.'
          : isSparePart
          ? 'Bạn không có quyền xóa linh kiện dự phòng.'
          : 'Bạn không có quyền xóa vật tư.',
      });
      return;
    }
    const machine = target
      ? machines.find(
          (m) => m.id === target.machineId || m.name === target.projectName
        )
      : undefined;
    const machineName = machine?.name || target?.projectName || undefined;
    try {
      await syncDeleteMaterial(id);
      setMaterials((prev) => prev.filter((item) => item.id !== id));
      setSupabaseError(null);
      setMaterialError(null);
      if (target) {
        logAudit(
          'delete',
          'material',
          id,
          target.name,
          `Xóa vật tư "${target.name}" khỏi danh sách BOM`,
          machine?.code,
          machineName
        );
      }
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(err, 'Lỗi xóa vật tư trên Supabase (materials)')
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xóa vật tư trên Supabase')
      );
    }
  };

  const handleNormalizeMaterialsPcs = async (): Promise<boolean> => {
    if (materials.length === 0) return true;
    setIsNormalizingPcs(true);
    try {
      const today = getTodayIsoDate();
      const { updatedCount, convertedToPcsCount } =
        await syncNormalizeMaterialsPcsBatch(materials);

      setMaterials((prev) =>
        prev.map((item) => {
          const nextUnit = normalizeMaterialUnit(item.unit);
          if (nextUnit === item.unit) return item;
          return {
            ...item,
            unit: nextUnit,
            updatedAt: today,
          };
        })
      );
      setMaterialError(null);
      setSupabaseError(null);

      logAudit(
        'update',
        'material',
        'normalize-pcs',
        'Chuẩn hóa đơn vị PCS',
        `Chuẩn hóa đơn vị ${updatedCount} vật tư trên Supabase (${convertedToPcsCount} mục chuyển sang PCS, giữ nguyên các đơn vị SET/m/bộ...)`
      );

      setPushToast({
        isError: false,
        message: `Đã chuẩn hóa xong ${updatedCount} vật tư lên Supabase (${convertedToPcsCount} mục chuyển sang PCS, giữ nguyên SET/m/bộ...).`,
      });
      return true;
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(
          err,
          'Lỗi chuẩn hóa đơn vị PCS trên Supabase (materials)'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi chuẩn hóa đơn vị PCS trên Supabase')
      );
      return false;
    } finally {
      setIsNormalizingPcs(false);
    }
  };

  const handleSaveIncident = async (
    data: Omit<IncidentEntry, 'id'>,
    existingId?: string
  ) => {
    const requiredAction = existingId ? 'update' : 'create';
    if (!hasPermission(currentUser, 'incidents', requiredAction)) {
      setPushToast({
        isError: true,
        message: `Bạn không có quyền ${existingId ? 'sửa' : 'báo'} sự cố.`,
      });
      return;
    }
    const canAssignIncident = canAssignAssignee(currentUser, 'incidents');
    const machine = machines.find(
      (m) => m.id === data.machineId || m.name === data.machineName
    );
    const machineName = machine?.name || data.machineName || undefined;
    const today = getTodayIsoDate();

    const previousIncident = existingId
      ? incidents.find((entry) => entry.id === existingId)
      : undefined;

    // 1. Reconcile spare-part usage deltas (anti-double-deduction on edit)
    const reconciled = reconcileIncidentSpareParts(
      previousIncident?.usedSpareParts,
      data.usedSpareParts,
      sparePartMaterials,
      {
        machineId: machine?.id ?? data.machineId,
        machineName: data.machineName,
        todayIso: today,
      }
    );

    const dataWithNormalizedParts: Omit<IncidentEntry, 'id'> = {
      ...data,
      ...(reconciled.normalizedUsages.length > 0
        ? { usedSpareParts: reconciled.normalizedUsages }
        : { usedSpareParts: undefined }),
    };

    try {
      if (existingId) {
        const safeIncidentData: Omit<IncidentEntry, 'id'> =
          !canAssignIncident && previousIncident
            ? {
                ...dataWithNormalizedParts,
                assigneeId: previousIncident.assigneeId,
              }
            : dataWithNormalizedParts;
        const updated: IncidentEntry = { ...safeIncidentData, id: existingId };
        const savedIncident = await syncUpsertIncident(updated);
        setIncidents((prev) => upsertRecordById(prev, savedIncident, 'start'));
        setSupabaseError(null);
        const severityLabel =
          INCIDENT_SEVERITY_LABELS[getIncidentSeverity(savedIncident)];
        logAudit(
          'update',
          'incident',
          existingId,
          data.machineName,
          `Cập nhật sự cố máy "${data.machineName}" (${severityLabel}): Trạng thái ${data.status}`,
          machine?.code,
          machineName
        );
      } else {
        const safeNewIncidentData: Omit<IncidentEntry, 'id'> =
          !canAssignIncident && currentUser
            ? { ...dataWithNormalizedParts, assigneeId: currentUser.id }
            : dataWithNormalizedParts;
        const created: IncidentEntry = {
          ...safeNewIncidentData,
          id: createIncidentId(),
        };
        const savedIncident = await syncUpsertIncident(created);
        setIncidents((prev) => upsertRecordById(prev, savedIncident, 'start'));
        setSupabaseError(null);
        const severityLabel =
          INCIDENT_SEVERITY_LABELS[getIncidentSeverity(savedIncident)];
        logAudit(
          'create',
          'incident',
          savedIncident.id,
          savedIncident.machineName,
          `Báo cáo sự cố mới máy "${savedIncident.machineName}" (${severityLabel}): ${savedIncident.description}`,
          machine?.code,
          machineName
        );
      }

      // 2. Automatically deduct/reconcile spare parts in Supabase & log audit trail
      if (reconciled.updatedSpareMaterials.length > 0) {
        const spareRes = await syncUpsertMaterialBatch(
          reconciled.updatedSpareMaterials
        );
        const savedSpareBatch =
          spareRes.items ?? reconciled.updatedSpareMaterials;
        setMaterials((prev) => mergeRecordsById(prev, savedSpareBatch, 'start'));
        setSpareError(null);

        for (const rec of reconciled.auditRecords) {
          logAudit(
            'update',
            'material',
            rec.sparePartId,
            rec.partName,
            rec.details,
            machine?.code,
            machineName
          );
        }
      }

      setIsIncidentModalOpen(false);
      setEditingIncident(null);
      setIncidentDefaultMachineId(undefined);

      // 3. Trigger low-stock replenishment modal if any deducted part hit min_stock
      if (reconciled.lowStockAlerts.length > 0) {
        setLowStockAlerts(reconciled.lowStockAlerts);
      } else if (reconciled.auditRecords.length > 0) {
        const summaryText = reconciled.auditRecords
          .map((r) =>
            r.deltaQuantity > 0
              ? `[${r.partCode}] -${r.deltaQuantity} ${r.unit}`
              : `[${r.partCode}] +${Math.abs(r.deltaQuantity)} ${r.unit}`
          )
          .join(', ');
        setPushToast({
          isError: false,
          message: `Đã lưu sự cố và tự động cập nhật tồn kho dự phòng: ${summaryText}.`,
        });
      }
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi lưu thông tin sự cố lên Supabase')
      );
      throw err;
    }
  };

  const handleConfirmLowStockPurchase = async (
    selections: LowStockPurchaseSelection[]
  ) => {
    if (selections.length === 0) return;
    const today = getTodayIsoDate();
    const newMaterials: MaterialItem[] = selections.map((sel, idx) =>
      createReplenishmentMaterialFromAlert(sel.alert, sel.orderQuantity, {
        id: `${createMaterialId()}-rep-${idx}`,
        todayIso: today,
      })
    );

    try {
      const upsertRes = await syncUpsertMaterialBatch(newMaterials);
      const savedBatch = upsertRes.items ?? newMaterials;
      setMaterials((prev) => mergeRecordsById(prev, savedBatch, 'start'));
      setMaterialError(null);
      setSpareError(null);
      setSupabaseError(null);

      selections.forEach((sel, idx) => {
        const created = newMaterials[idx];
        const linkedMachine = sel.alert.machineId
          ? machines.find((m) => m.id === sel.alert.machineId)
          : machines.find((m) => m.name === sel.alert.machineName);
        logAudit(
          'create',
          'material',
          created.id,
          created.name,
          `Đẩy mua bù tồn kho dự phòng [${sel.alert.partCode}] "${sel.alert.name}": ${sel.orderQuantity} ${sel.alert.unit} (Xuất sửa sự cố máy ${sel.alert.machineName})`,
          linkedMachine?.code,
          sel.alert.machineName
        );
      });

      setPushToast({
        isError: false,
        message:
          selections.length === 1
            ? `Đã đẩy "${selections[0].alert.name}" (${selections[0].orderQuantity} ${selections[0].alert.unit}) sang Vật tư & Linh kiện (Cần đặt)!`
            : `Đã đẩy ${selections.length} linh kiện cần mua bù sang mục Vật tư & Linh kiện (Cần đặt)!`,
      });
    } catch (err) {
      setMaterialError(
        toMaterialErrorState(
          err,
          'Lỗi đẩy đề nghị mua bù lên Supabase (materials)'
        )
      );
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi đẩy đề nghị mua bù sang Vật tư & Linh kiện')
      );
      throw err;
    }
  };

  const handleIncidentStatusChange = async (id: string, status: IncidentStatus) => {
    if (!hasPermission(currentUser, 'incidents', 'update')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền thay đổi trạng thái sự cố.',
      });
      return;
    }
    const target = incidents.find((entry) => entry.id === id);
    if (!target) return;
    const machine = machines.find(
      (m) => m.id === target.machineId || m.name === target.machineName
    );
    const machineName = machine?.name || target.machineName || undefined;
    const updated = { ...target, status };
    try {
      const savedIncident = await syncUpsertIncident(updated);
      setIncidents((prev) => upsertRecordById(prev, savedIncident, 'start'));
      setSupabaseError(null);
      logAudit(
        'status_change',
        'incident',
        target.id,
        target.machineName,
        `Đổi trạng thái sự cố máy "${target.machineName}" từ "${target.status}" -> "${status}"`,
        machine?.code,
        machineName
      );
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi cập nhật trạng thái sự cố trên Supabase')
      );
    }
  };

  const handleDeleteIncident = async (id: string) => {
    if (!hasPermission(currentUser, 'incidents', 'delete')) {
      setPushToast({
        isError: true,
        message: 'Bạn không có quyền xóa sự cố.',
      });
      return;
    }
    const target = incidents.find((entry) => entry.id === id);
    const machine = target
      ? machines.find(
          (m) => m.id === target.machineId || m.name === target.machineName
        )
      : undefined;
    const machineName = machine?.name || target?.machineName || undefined;
    try {
      await syncDeleteIncident(id);
      setIncidents((prev) => prev.filter((entry) => entry.id !== id));
      setSupabaseError(null);
      if (target) {
        logAudit(
          'delete',
          'incident',
          id,
          target.machineName,
          `Xóa nhật ký sự cố máy "${target.machineName}"`,
          machine?.code,
          machineName
        );
      }
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi xóa sự cố trên Supabase')
      );
    }
  };

  const handleRestoreBackup = async (payload: WorkspaceBackupPayload) => {
    const nextMachines = payload.machines ?? machines;
    const nextMaterials = payload.materials ?? materials;
    const nextIncidents = payload.incidents ?? incidents;

    setMembers(deduplicateMembersById(payload.members));
    setTasks(payload.tasks);
    setOvertimeEntries(payload.overtimeEntries);
    if (payload.machines) {
      setMachines(payload.machines);
    }
    if (payload.materials) {
      setMaterials(payload.materials);
    }
    if (payload.incidents) {
      setIncidents(payload.incidents);
    }
    if (payload.auditLogs) {
      setAuditLogs(payload.auditLogs);
    }
    setDetailMachineId(null);
    setFilter(INITIAL_FILTER);

    logAudit(
      'import',
      'system',
      'backup-restore',
      'Phục hồi dữ liệu',
      `Khôi phục không gian làm việc từ bản sao lưu (${payload.tasks.length} công việc, ${nextMachines.length} máy)`
    );

    try {
      await pushWorkspaceToSupabase({
        members: payload.members,
        machines: nextMachines,
        tasks: payload.tasks,
        overtimeEntries: payload.overtimeEntries,
        materials: nextMaterials,
        incidents: nextIncidents,
      });
      setSupabaseError(null);
    } catch (err) {
      setSupabaseError(
        formatSupabaseError(err, 'Lỗi khôi phục sao lưu lên Supabase')
      );
    }
  };

  const handlePullSupabase = async (): Promise<string> => {
    const res = await fetchWorkspaceFromSupabase({ includeAllYears: true });
    if (!res || res.isEmpty) {
      return 'Cơ sở dữ liệu Supabase hiện đang trống. Hãy bấm "Đẩy dữ liệu lên Supabase" để đồng bộ dự án hiện tại.';
    }
    if (res.data.members.length > 0) {
      setMembers(deduplicateMembersById(res.data.members));
    }
    setMachines(res.data.machines);
    setTasks(res.data.tasks);
    setOvertimeEntries(res.data.overtimeEntries);
    setMaterials(res.data.materials);
    setIncidents(res.data.incidents);
    setHasLoadedAllTaskYears(true);
    setHasLoadedAllIncidentYears(true);
    setHasLoadedAllOvertimeYears(true);
    setSupabaseError(null);
    return `Đã tải từ Supabase: ${res.data.machines.length} máy, ${res.data.tasks.length} công việc, ${res.data.overtimeEntries.length} tăng ca, ${res.data.materials.length} vật tư, ${res.data.incidents.length} sự cố.`;
  };

  const handlePushSupabase = async (): Promise<string> => {
    const res = await pushWorkspaceToSupabase({
      members,
      machines,
      tasks,
      overtimeEntries,
      materials,
      incidents,
    });
    setSupabaseError(null);
    logAudit(
      'export',
      'system',
      'supabase-push',
      'Đồng bộ Supabase',
      `Đẩy toàn bộ ${res.totalCount} bản ghi thực tế lên Supabase (${res.machinesCount} máy, ${res.tasksCount} task, ${res.materialsCount} vật tư, ${res.incidentsCount} sự cố, ${res.overtimeCount} tăng ca, ${res.membersCount} user, ${res.attachmentsCount} file)`
    );
    return `Đã đồng bộ toàn bộ ${res.totalCount} bản ghi lên Supabase (${res.machinesCount} máy, ${res.tasksCount} công việc, ${res.materialsCount} vật tư, ${res.incidentsCount} sự cố, ${res.overtimeCount} tăng ca, ${res.membersCount} thành viên, ${res.attachmentsCount} file).`;
  };

  if (isSupabaseLoading && members.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">
        <div className="flex flex-col items-center gap-3 p-6 text-center max-w-sm">
          <div className="w-10 h-10 border-3 border-emerald-400 border-t-transparent rounded-full animate-spin" />
          <h3 className="font-semibold text-base text-slate-100">Đang đồng bộ dữ liệu Supabase...</h3>
          <p className="text-xs text-slate-400">
            Ứng dụng đang nạp dữ liệu trực tiếp từ Supabase để đảm bảo mọi thiết bị hiển thị dữ liệu giống hệt nhau.
          </p>
        </div>
      </div>
    );
  }

  const activeMemberList = members.length > 0 ? members : DEFAULT_TEAM_MEMBERS;

  if (!currentUser) {
    return (
      <LoginView
        members={activeMemberList}
        onRefreshMembers={handleRefreshMembersForLogin}
        onLogin={handleLoginSuccess}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F4F7FA] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 transition-colors">
      <Sidebar
        activeSection={activeSection}
        isCollapsed={isSidebarCollapsed}
        isMobileOpen={isMobileMenuOpen}
        memberCount={members.length}
        isSupabaseConnected={isSupabaseConnected}
        currentUser={currentUser}
        onSelectSection={setActiveSection}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onOpenTeamModal={() => setIsTeamModalOpen(true)}
        onOpenChangePinModal={() => setIsChangePinModalOpen(true)}
        onOpenUserSwitchModal={() => setIsUserSwitchModalOpen(true)}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header
          activeSection={activeSection}
          activeSubCrumb={
            activeSection === 'settings' && isUserAdmin(currentUser)
              ? SETTINGS_TAB_LABELS[activeSettingsTab]
              : undefined
          }
          isDriveConnected={Boolean(driveAccessToken)}
          currentUser={currentUser}
          uiPreferences={uiPreferences}
          onNavigate={setActiveSection}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          onOpenProfileModal={() => setIsProfileModalOpen(true)}
          onOpenChangePinModal={() => setIsChangePinModalOpen(true)}
          onOpenAppearanceSettings={() => {
            setSettingsRequestedTab('appearance');
            setActiveSection('settings');
          }}
          onOpenUserSwitchModal={() => setIsUserSwitchModalOpen(true)}
          onLogout={handleLogout}
          onQuickAdd={handleQuickAdd}
          onQuickCreateTask={() => handleOpenAddModal()}
          onQuickCreateIncident={() => {
            setEditingIncident(null);
            setIncidentDefaultMachineId(undefined);
            setIsIncidentModalOpen(true);
          }}
          onQuickCreateOvertime={() => setActiveSection('overtime')}
          onOpenQuickNote={() => setIsQuickNoteOpen(true)}
          isRefreshingWorkspace={isManualRefreshing || isSupabaseSyncing}
          isRefreshCooldown={isRefreshCooldown}
          onRefreshWorkspace={() => void handleManualRefreshWorkspace()}
        />

        {refreshToast && (
          <div
            role={refreshToast.isError ? 'alert' : 'status'}
            aria-live="polite"
            data-testid="refresh-corner-toast"
            className={`fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm rounded-xl px-4 py-3 text-xs sm:text-sm font-medium shadow-lg border flex items-center gap-2.5 transition-all ${
              refreshToast.isError
                ? 'bg-rose-50 border-rose-300 text-rose-800 dark:bg-rose-950/95 dark:border-rose-800 dark:text-rose-200'
                : 'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950/95 dark:border-emerald-800 dark:text-emerald-200'
            }`}
          >
            {refreshToast.isError ? (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            )}
            <span className="flex-1 min-w-0">{refreshToast.message}</span>
            <button
              type="button"
              onClick={() => setRefreshToast(null)}
              aria-label="Đóng thông báo cập nhật"
              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 py-4 md:py-6 pb-24 md:pb-6 space-y-4 md:space-y-5">
          {pushToast && (
            <div
              role="alert"
              className={`rounded-lg px-4 py-3 text-sm flex items-start justify-between gap-3 shadow-xs ${
                pushToast.isError
                  ? 'bg-red-50 border border-red-200 text-red-900'
                  : 'bg-emerald-50 border border-emerald-300 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {!pushToast.isError && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                )}
                <span>{pushToast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setPushToast(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                aria-label="Đóng thông báo"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {storageError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-800"
            >
              {storageError}
            </div>
          )}

          {supabaseError && (
            <div
              role="alert"
              className="bg-red-50 border-2 border-red-300 rounded-xl p-4 text-sm text-red-900 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in"
            >
              <div className="flex items-start gap-3">
                <div className="p-1.5 bg-red-100 rounded-lg text-red-700 shrink-0 mt-0.5">
                  <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h4 className="font-semibold text-red-950">Lỗi kết nối / đồng bộ Supabase</h4>
                  <p className="text-red-800 text-xs sm:text-sm mt-0.5">{supabaseError}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={() => void refreshWorkspace(false)}
                  className="px-3 py-1.5 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Thử lại</span>
                </button>
                {isUserAdmin(currentUser) && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('settings');
                      setSettingsRequestedTab('connections');
                    }}
                    className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-red-50 text-red-700 border border-red-300 rounded-lg transition-colors cursor-pointer"
                  >
                    Kiểm tra cấu hình
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSupabaseError(null)}
                  className="p-1 text-red-400 hover:text-red-700 cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardView
              currentUser={currentUser}
              members={members}
              machines={machines}
              tasks={tasks}
              incidents={incidents}
              purchaseMaterials={purchaseMaterials}
              sparePartMaterials={sparePartMaterials}
              overtimeEntries={overtimeEntries}
              auditLogs={auditLogs}
              onNavigate={setActiveSection}
              onOpenAddTask={() => handleOpenAddModal()}
              onOpenAddIncident={() => {
                setEditingIncident(null);
                setIncidentDefaultMachineId(undefined);
                setIsIncidentModalOpen(true);
              }}
              onEditTask={handleOpenEditModal}
              onQuickCompleteTask={(task) => {
                void handleInlineStatusChange(task.id, 'Hoàn thành');
              }}
              onEditIncident={(entry) => {
                setEditingIncident(entry);
                setIncidentDefaultMachineId(undefined);
                setIsIncidentModalOpen(true);
              }}
              onOpenMachineDetail={(machine) => setDetailMachineId(machine.id)}
            />
          )}

          {activeSection === 'machines' && (
            <MachinesView
              machines={machines}
              tasks={tasks}
              materials={materials}
              incidents={incidents}
              currentUser={currentUser}
              onOpenAddModal={() => {
                setEditingMachine(null);
                setIsMachineModalOpen(true);
              }}
              onEditMachine={(machine) => {
                setEditingMachine(machine);
                setIsMachineModalOpen(true);
              }}
              onStatusChange={handleMachineStatusChange}
              onDeleteMachine={handleDeleteMachine}
              onOpenMachineDetail={(machine) => setDetailMachineId(machine.id)}
              onOpenMachineQr={(machine) => setQrMachine(machine)}
            />
          )}

          {activeSection === 'workplan' && (
            <>
              <SummaryStrip
                stats={stats}
                isOverdueFilterActive={filter.status === 'overdue'}
                onFilterOverdue={handleFilterOverdueTasks}
              />

              <FilterToolbar
                filter={filter}
                members={members}
                machines={machines}
                totalCount={tasks.length}
                filteredCount={filteredTasks.length}
                overdueCount={stats.overdue}
                completedLateCount={stats.completedLate ?? 0}
                isSupabaseConnected={isSupabaseConnected}
                isLoadingOlderYears={isLoadingOlderTasks}
                hasLoadedAllYears={hasLoadedAllTaskYears}
                onLoadYearData={(target) => void handleLoadOlderTaskYear(target)}
                onChangeFilter={setFilter}
                onResetFilter={handleResetFilter}
              />

              <WorkplanTable
                tasks={filteredTasks}
                totalTaskCount={tasks.length}
                members={members}
                machines={machines}
                currentUser={currentUser}
                onStatusChange={handleInlineStatusChange}
                onProgressChange={handleInlineProgressChange}
                onEditTask={handleOpenEditModal}
                onDeleteTask={setDeletingTask}
                onPreviewAttachment={handleOpenAttachment}
                onPreviewImageGroup={handlePreviewImageGroup}
                onDeleteAttachment={handleDeleteTaskAttachment}
                onOpenMachineDetail={(machine) => setDetailMachineId(machine.id)}
                onOpenAddModal={() => handleOpenAddModal()}
                onResetFilter={handleResetFilter}
              />
            </>
          )}

          {activeSection === 'overtime' && (
            <OvertimeView
              entries={overtimeEntries}
              members={members}
              machines={machines}
              tasks={tasks}
              currentUser={currentUser}
              isSupabaseConnected={isSupabaseConnected}
              isLoadingOlderYears={isLoadingOlderOvertime}
              hasLoadedAllYears={hasLoadedAllOvertimeYears}
              onLoadYearData={(target) => void handleLoadOlderOvertimeYear(target)}
              onAddEntry={handleAddOvertime}
              onUpdateEntry={handleUpdateOvertime}
              onDeleteEntry={handleDeleteOvertime}
              onSaveBatch={handleSaveOvertimeBatch}
              onDeleteBatch={handleDeleteOvertimeBatch}
              onAuditLog={(action, targetType, targetId, targetName, details) => {
                logAudit(action, targetType, targetId, targetName, details);
              }}
            />
          )}

          {activeSection === 'notes' && (
            <PersonalNotesView
              notes={personalNotes}
              machines={machines}
              currentUser={currentUser}
              isSupabaseConnected={isSupabaseConnected}
              isLoading={isNotesLoading}
              isSaving={isNotesSaving}
              error={notesError}
              canConvertToTask={hasPermission(currentUser, 'workplan', 'create')}
              onDismissError={() => setNotesError(null)}
              onRefresh={() => void loadPersonalNotesIfNeeded(true)}
              onCreateNote={handleCreatePersonalNote}
              onUpdateNote={handleUpdatePersonalNote}
              onDeleteNote={handleDeletePersonalNote}
              onConvertToTask={handleConvertNoteToTask}
            />
          )}

          {activeSection === 'materials' && (
            <MaterialsView
              items={purchaseMaterials}
              existingSpareParts={sparePartMaterials}
              machines={machines}
              currentUser={currentUser}
              materialError={materialError}
              isNormalizingPcs={isNormalizingPcs}
              onDismissError={() => setMaterialError(null)}
              onNormalizePcsUnits={handleNormalizeMaterialsPcs}
              onOpenAddModal={() => {
                setMaterialError(null);
                setEditingMaterial(null);
                setMaterialDefaultMachineId(undefined);
                setIsMaterialModalOpen(true);
              }}
              onEditItem={(item) => {
                setMaterialError(null);
                setEditingMaterial(item);
                setMaterialDefaultMachineId(undefined);
                setIsMaterialModalOpen(true);
              }}
              onStatusChange={handleMaterialStatusChange}
              onAdjustQuantity={handleAdjustMaterialQuantity}
              onAddToSpareParts={handleMovePurchasedMaterialToSpareParts}
              onUpdateItemImage={handleUpdateMaterialImage}
              onDeleteItem={handleDeleteMaterial}
              onImportExcelBatch={handleImportMaterialBatch}
              onOpenMachineDetail={(machine) => setDetailMachineId(machine.id)}
              onOpenDriveWebhookModal={
                isUserAdmin(currentUser)
                  ? () => setIsDriveWebhookModalOpen(true)
                  : undefined
              }
              onPreviewImages={handlePreviewImageGroup}
              onExportPurchaseRequest={(info) => {
                logAudit(
                  'export',
                  'material',
                  info.requestNo,
                  info.filename,
                  `Xuất phiếu Đề nghị mua hàng "${info.requestNo}" (${info.itemCount} dòng vật tư, tổng SL ${info.totalQuantity}) ra file ${info.filename}`
                );
              }}
            />
          )}

          {activeSection === 'spare-parts' && (
            <SparePartsView
              rawItems={sparePartMaterials}
              machines={machines}
              currentUser={currentUser}
              purchaseMaterials={purchaseMaterials}
              spareError={spareError}
              quickAddTrigger={spareQuickAddTrigger}
              onDismissError={() => setSpareError(null)}
              onSaveSparePart={handleSaveSparePart}
              onAdjustStock={handleAdjustSparePartStock}
              onDeleteSparePart={handleDeleteMaterial}
              onUpdateItemImage={handleUpdateMaterialImage}
              onImportExcelBatch={handleImportSparePartsBatch}
              onBatchAddMaterialsToSpareParts={handleBatchAddMaterialsToSpareParts}
              onPushToPurchase={handlePushSparePartToPurchase}
              onOpenDriveWebhookModal={
                isUserAdmin(currentUser)
                  ? () => setIsDriveWebhookModalOpen(true)
                  : undefined
              }
              onPreviewImages={handlePreviewImageGroup}
            />
          )}

          {activeSection === 'loans' && (
            <LoansView
              rawItems={loanMaterials}
              purchaseMaterials={purchaseMaterials}
              sparePartMaterials={sparePartMaterials}
              currentUser={currentUser}
              loanError={loanError}
              quickAddTrigger={loanQuickAddTrigger}
              onDismissError={() => setLoanError(null)}
              onSaveLoan={handleSaveLoan}
              onConfirmReturn={handleConfirmLoanReturn}
              onDeleteLoan={handleDeleteLoan}
              onUpdateItemImage={handleUpdateMaterialImage}
              onOpenDriveWebhookModal={
                isUserAdmin(currentUser)
                  ? () => setIsDriveWebhookModalOpen(true)
                  : undefined
              }
              onPreviewImages={handlePreviewImageGroup}
            />
          )}

          {activeSection === 'incidents' && (
            <IncidentsView
              entries={incidents}
              members={members}
              machines={machines}
              currentUser={currentUser}
              isSupabaseConnected={isSupabaseConnected}
              isLoadingOlderYears={isLoadingOlderIncidents}
              hasLoadedAllYears={hasLoadedAllIncidentYears}
              onLoadYearData={(target) => void handleLoadOlderIncidentYear(target)}
              onOpenAddModal={() => {
                setEditingIncident(null);
                setIncidentDefaultMachineId(undefined);
                setIsIncidentModalOpen(true);
              }}
              onEditEntry={(entry) => {
                setEditingIncident(entry);
                setIncidentDefaultMachineId(undefined);
                setIsIncidentModalOpen(true);
              }}
              onStatusChange={handleIncidentStatusChange}
              onDeleteEntry={handleDeleteIncident}
              onPreviewAttachment={handleOpenAttachment}
              onOpenMachineDetail={(machine) => setDetailMachineId(machine.id)}
            />
          )}

          {activeSection === 'audit' && (
            <AuditLogView
              logs={auditLogs}
              members={members}
              machines={machines}
              currentUser={currentUser}
              isSupabaseConnected={isSupabaseConnected}
              isLoading={isAuditLoading}
              isLoadingOlder={isLoadingOlderAudit}
              hasMoreOlder={hasMoreAuditLogs}
              hasLoadedAll={hasLoadedAllAudit}
              error={auditError}
              onRefresh={() => void refreshAuditLogs()}
              onLoadMoreOlder={() => void handleLoadMoreOlderAuditLogs()}
              onEnsureOlderRange={(opts) => void handleEnsureOlderAuditRange(opts)}
            />
          )}

          {activeSection === 'drive' && (
            <DriveView
              user={driveUser}
              accessToken={driveAccessToken}
              isSigningIn={isDriveSigningIn}
              authError={driveAuthError}
              onSignIn={handleDriveSignIn}
              onSignOut={handleDriveSignOut}
              onTokenExpired={handleDriveTokenExpired}
              tasks={tasks}
              members={members}
              machines={machines}
              overtimeEntries={overtimeEntries}
              materials={materials}
              incidents={incidents}
              onRestoreBackup={handleRestoreBackup}
              openUploadTrigger={driveUploadTrigger}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsHubView
              tasks={tasks}
              members={members}
              machines={machines}
              overtimeEntries={overtimeEntries}
              materials={materials}
              incidents={incidents}
              currentUser={currentUser}
              onEditTask={handleOpenEditModal}
              onUpdateTaskStatus={handleInlineStatusChange}
              onUpdateTaskProgress={handleInlineProgressChange}
              onOpenMachineDetail={(machine) => setDetailMachineId(machine.id)}
            />
          )}

          {activeSection === 'summary' && (
            <SummaryExportView
              tasks={tasks}
              members={members}
              machines={machines}
              overtimeEntries={overtimeEntries}
              materials={materials}
              incidents={incidents}
              currentUser={currentUser}
              driveAuth={driveAuth}
              onOpenDriveTab={() => setActiveSection('drive')}
              onPullSupabase={isUserAdmin(currentUser) ? handlePullSupabase : undefined}
              onPushSupabase={isUserAdmin(currentUser) ? handlePushSupabase : undefined}
              onRestoreBackup={handleRestoreBackup}
            />
          )}

          {activeSection === 'settings' && (
            <SystemSettingsView
              currentUser={currentUser}
              members={members}
              machines={machines}
              tasks={tasks}
              overtimeEntries={overtimeEntries}
              materials={materials}
              incidents={incidents}
              auditLogs={auditLogs}
              driveAccessToken={driveAccessToken}
              isSupabaseConnected={isSupabaseConnected}
              uiPreferences={uiPreferences}
              isSyncingUiPrefs={isSyncingUiPrefs}
              uiPrefsSyncStatus={uiPrefsSyncStatus}
              onUpdateUiPreferences={handleUpdateUiPreferences}
              onResetUiPreferences={handleResetUiPreferences}
              onActiveTabChange={setActiveSettingsTab}
              requestedTab={settingsRequestedTab}
              onConsumeRequestedTab={() => setSettingsRequestedTab(null)}
              onSupabaseConfigSaved={() => {
                setIsSupabaseConnected(true);
                void refreshWorkspace(false);
              }}
              onRefreshWorkspace={async () => {
                await refreshWorkspace(false);
              }}
              onPushWorkspace={handlePushSupabase}
              onRestoreBackup={handleRestoreBackup}
              onUpdateMembers={handleUpdateMembers}
              onUpdatePassword={handleUpdateMemberPassword}
              onRefreshAuditLogs={() => void refreshAuditLogs()}
              onAuditLog={(action, targetType, targetId, targetName, details) => {
                logAudit(
                  action as AuditAction,
                  targetType as AuditTargetType,
                  targetId,
                  targetName,
                  details
                );
              }}
            />
          )}
        </main>
      </div>

      <MachineDetailModal
        machine={detailMachine}
        allMachines={machines}
        tasks={tasks}
        materials={materials}
        incidents={incidents}
        members={members}
        auditLogs={auditLogs}
        onClose={handleCloseMachineDetail}
        onEditMachine={(machine) => {
          setEditingMachine(machine);
          setIsMachineModalOpen(true);
        }}
        onQuickAddTask={(machine) => handleOpenAddModal(machine)}
        onQuickAddMaterial={(machine) => {
          setEditingMaterial(null);
          setMaterialDefaultMachineId(machine.id);
          setIsMaterialModalOpen(true);
        }}
        onAddMaterialsToBom={handleAddMaterialsToMachineBom}
        onQuickAddIncident={(machine) => {
          setEditingIncident(null);
          setIncidentDefaultMachineId(machine.id);
          setIsIncidentModalOpen(true);
        }}
        onPreviewAttachment={handleOpenAttachment}
        onOpenMachineQr={(machine) => setQrMachine(machine)}
        onUpdateMachineStages={handleUpdateMachineStages}
        canEditStages={hasPermission(currentUser, 'machines', 'update')}
      />

      <MachineQrModal
        machine={qrMachine}
        onClose={() => setQrMachine(null)}
      />

      <MachineFormModal
        isOpen={isMachineModalOpen}
        editingMachine={editingMachine}
        existingMachines={machines}
        driveAuth={driveAuth}
        onClose={() => {
          setIsMachineModalOpen(false);
          setEditingMachine(null);
        }}
        onSave={handleSaveMachine}
        onOpenDriveWebhookModal={
          isUserAdmin(currentUser) ? () => setIsDriveWebhookModalOpen(true) : undefined
        }
      />

      <TaskFormModal
        isOpen={isTaskModalOpen}
        editingTask={editingTask}
        defaultMachineId={taskDefaultMachineId}
        prefillDraft={taskPrefillDraft}
        members={members}
        machines={machines}
        tasks={tasks}
        incidents={incidents}
        auditLogs={auditLogs}
        driveAuth={driveAuth}
        currentUser={currentUser}
        onClose={() => {
          setIsTaskModalOpen(false);
          setEditingTask(null);
          setTaskDefaultMachineId(undefined);
          setTaskPrefillDraft(null);
        }}
        onQuickCreateMachine={handleQuickCreateMachine}
        onSave={handleSaveTask}
        onOpenDriveWebhookModal={
          isUserAdmin(currentUser) ? () => setIsDriveWebhookModalOpen(true) : undefined
        }
      />

      <QuickNoteModal
        isOpen={isQuickNoteOpen}
        notes={personalNotes}
        machines={machines}
        currentUser={currentUser}
        isLoading={isNotesLoading}
        isSaving={isNotesSaving}
        canConvertToTask={hasPermission(currentUser, 'workplan', 'create')}
        onClose={() => setIsQuickNoteOpen(false)}
        onOpenFullNotes={() => {
          setIsQuickNoteOpen(false);
          setActiveSection('notes');
        }}
        onCreateNote={handleCreatePersonalNote}
        onTogglePin={async (note) => {
          await handleUpdatePersonalNote(note.id, { isPinned: !note.isPinned });
        }}
        onConvertToTask={handleConvertNoteToTask}
      />

      <MaterialFormModal
        isOpen={isMaterialModalOpen}
        editingItem={editingMaterial}
        defaultMachineId={materialDefaultMachineId}
        machines={machines}
        currentUser={currentUser}
        tasks={tasks}
        incidents={incidents}
        auditLogs={auditLogs}
        onClose={() => {
          setIsMaterialModalOpen(false);
          setEditingMaterial(null);
          setMaterialDefaultMachineId(undefined);
        }}
        onQuickCreateMachine={handleQuickCreateMachine}
        onSave={handleSaveMaterial}
        onOpenDriveWebhookModal={
          isUserAdmin(currentUser) ? () => setIsDriveWebhookModalOpen(true) : undefined
        }
      />

      <IncidentFormModal
        isOpen={isIncidentModalOpen}
        editingEntry={editingIncident}
        defaultMachineId={incidentDefaultMachineId}
        members={members}
        machines={machines}
        tasks={tasks}
        incidents={incidents}
        auditLogs={auditLogs}
        sparePartMaterials={sparePartMaterials}
        driveAuth={driveAuth}
        currentUser={currentUser}
        onClose={() => {
          setIsIncidentModalOpen(false);
          setEditingIncident(null);
          setIncidentDefaultMachineId(undefined);
        }}
        onQuickCreateMachine={handleQuickCreateMachine}
        onSave={handleSaveIncident}
        onOpenDriveWebhookModal={
          isUserAdmin(currentUser) ? () => setIsDriveWebhookModalOpen(true) : undefined
        }
      />

      <LowStockPurchaseAlertModal
        alerts={lowStockAlerts}
        onClose={() => setLowStockAlerts([])}
        onConfirmPushToPurchase={handleConfirmLowStockPurchase}
      />

      <TeamModal
        isOpen={isTeamModalOpen}
        currentUser={currentUser}
        members={members}
        onClose={() => setIsTeamModalOpen(false)}
        onUpdateMembers={handleUpdateMembers}
        onUpdateMemberAvatar={handleUpdateMemberAvatar}
        onUpdatePassword={handleUpdateMemberPassword}
        onUpdatePin={handleAdminResetMemberPin}
      />

      <ProfileAvatarModal
        isOpen={isProfileModalOpen}
        currentUser={currentUser}
        onClose={() => setIsProfileModalOpen(false)}
        onSaveAvatar={async (nextAvatarUrl) => {
          if (!currentUser) return false;
          return handleUpdateMemberAvatar(currentUser.id, nextAvatarUrl);
        }}
      />

      <ChangePinModal
        isOpen={isChangePinModalOpen}
        currentUser={currentUser}
        onClose={() => setIsChangePinModalOpen(false)}
        onSubmitNewPin={handleSelfChangePin}
      />

      <DeleteConfirmModal
        task={deletingTask}
        onCancel={() => setDeletingTask(null)}
        onConfirm={handleConfirmDelete}
      />

      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />

      <ImageLightboxModal
        isOpen={isLightboxOpen}
        images={lightboxImages}
        initialIndex={lightboxInitialIndex}
        onClose={() => setIsLightboxOpen(false)}
      />

      {isUserAdmin(currentUser) && (
        <>
          <GoogleDriveWebhookModal
            isOpen={isDriveWebhookModalOpen}
            onClose={() => setIsDriveWebhookModalOpen(false)}
            onWebhookUpdated={() =>
              setPushToast({
                isError: false,
                message: 'Đã lưu và kết nối cấu hình Google Drive Webhook thành công!',
              })
            }
          />

          <SupabaseConfigModal
            isOpen={isSupabaseModalOpen}
            onClose={() => setIsSupabaseModalOpen(false)}
            onConfigSaved={() => {
              setIsSupabaseConnected(true);
              void refreshWorkspace(false);
            }}
          />
        </>
      )}

      <UserSwitchModal
        isOpen={isUserSwitchModalOpen}
        currentUser={currentUser}
        members={members}
        onClose={() => setIsUserSwitchModalOpen(false)}
        onLogout={handleLogout}
        onSelectUser={(user) => {
          currentUserRef.current = user;
          setCurrentUser(user);
          try {
            window.localStorage.setItem(AUTH_SESSION_KEY, user.id);
            window.localStorage.setItem(ACTIVE_USER_STORAGE_KEY, user.id);
          } catch {
            // ignore
          }
          logAudit(
            'login',
            'member',
            user.id,
            user.name,
            `Đăng nhập/chuyển sang tài khoản ${user.name} (@${user.username}) - ${
              user.isAdmin ? 'Admin cấp cao' : user.role || 'Kỹ sư'
            }`,
            undefined,
            undefined,
            user
          );
        }}
      />
      <MobileBottomNav
        activeSection={activeSection}
        currentUser={currentUser}
        onSelectSection={setActiveSection}
      />
    </div>
  );
}
