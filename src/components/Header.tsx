import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Home,
  KeyRound,
  LogOut,
  Menu,
  Palette,
  Plus,
  RefreshCw,
  StickyNote,
} from 'lucide-react';
import { AppSection, ModuleKey, TeamMember } from '../types/workplan';
import { hasPermission, isUserAdmin } from '../utils/rbac';
import {
  DEFAULT_UI_PREFERENCES,
  UiPreferences,
  formatLiveClockWithPrefs,
} from '../utils/uiPreferences';
import { MemberAvatar } from './MemberAvatar';

interface HeaderProps {
  activeSection: AppSection;
  activeSubCrumb?: string;
  isDriveConnected: boolean;
  currentUser?: TeamMember | null;
  uiPreferences?: UiPreferences;
  onNavigate?: (section: AppSection) => void;
  onOpenMobileMenu: () => void;
  onOpenProfileModal?: () => void;
  onOpenChangePinModal?: () => void;
  onOpenAppearanceSettings?: () => void;
  onOpenUserSwitchModal?: () => void;
  onLogout?: () => void;
  onQuickAdd: () => void;
  onQuickCreateTask?: () => void;
  onQuickCreateIncident?: () => void;
  onQuickCreateOvertime?: () => void;
  onOpenQuickNote?: () => void;
  isRefreshingWorkspace?: boolean;
  isRefreshCooldown?: boolean;
  onRefreshWorkspace?: () => void;
}

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: 'Tổng quan (Dashboard)',
  reports: 'Báo cáo & Tiến độ',
  machines: 'Danh mục Máy / Dự án',
  workplan: 'Kế hoạch công việc',
  overtime: 'Báo giờ tăng ca',
  notes: 'Ghi chú & Bản nháp',
  materials: 'Vật tư & Linh kiện',
  'spare-parts': 'Tồn kho (Linh kiện dự phòng)',
  loans: 'Quản lý Vay mượn Đồ & Vật tư',
  incidents: 'Nhật ký sự cố & Xử lý',
  audit: 'Lịch sử thay đổi',
  drive: 'Google Drive',
  summary: 'Tổng hợp & Xuất dữ liệu',
  settings: 'Cài đặt hệ thống',
};

const MOBILE_SHORT_TITLES: Record<AppSection, string> = {
  dashboard: 'Tổng quan',
  reports: 'Báo cáo',
  machines: 'Máy / Dự án',
  workplan: 'Công việc',
  overtime: 'Tăng ca',
  notes: 'Ghi chú',
  materials: 'Vật tư',
  'spare-parts': 'Tồn kho',
  loans: 'Vay mượn đồ',
  incidents: 'Sự cố',
  audit: 'Lịch sử',
  drive: 'Drive',
  summary: 'Tổng hợp',
  settings: 'Cài đặt',
};

const CONTEXTUAL_ADD_LABELS: Partial<Record<AppSection, string>> = {
  machines: 'Thêm Máy / Dự án mới',
  materials: 'Thêm Vật tư mới',
  'spare-parts': 'Thêm Linh kiện dự phòng',
  loans: 'Ghi nhận Vay / Cho vay',
  drive: 'Tải tệp lên Drive',
};

export function Header({
  activeSection,
  activeSubCrumb,
  isDriveConnected,
  currentUser,
  uiPreferences = DEFAULT_UI_PREFERENCES,
  onNavigate,
  onOpenMobileMenu,
  onOpenProfileModal,
  onOpenChangePinModal,
  onOpenAppearanceSettings,
  onOpenUserSwitchModal,
  onLogout,
  onQuickAdd,
  onQuickCreateTask,
  onQuickCreateIncident,
  onQuickCreateOvertime,
  onOpenQuickNote,
  isRefreshingWorkspace = false,
  isRefreshCooldown = false,
  onRefreshWorkspace,
}: HeaderProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [isQuickMenuOpen, setIsQuickMenuOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

  const quickMenuRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Live clock updating every second
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Close dropdown menus on outside click or Escape
  useEffect(() => {
    if (!isQuickMenuOpen && !isProfileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        isQuickMenuOpen &&
        quickMenuRef.current &&
        !quickMenuRef.current.contains(target)
      ) {
        setIsQuickMenuOpen(false);
      }
      if (
        isProfileMenuOpen &&
        profileMenuRef.current &&
        !profileMenuRef.current.contains(target)
      ) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsQuickMenuOpen(false);
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isQuickMenuOpen, isProfileMenuOpen]);

  const currentIsAdmin = isUserAdmin(currentUser);

  const canCreateTask = hasPermission(currentUser, 'workplan', 'create');
  const canCreateIncident = hasPermission(currentUser, 'incidents', 'create');
  const canOpenOvertime =
    hasPermission(currentUser, 'overtime', 'create') ||
    hasPermission(currentUser, 'overtime', 'view');

  const contextualAddLabel = CONTEXTUAL_ADD_LABELS[activeSection];
  const canContextualAdd =
    Boolean(contextualAddLabel) &&
    (activeSection !== 'drive' || isDriveConnected) &&
    hasPermission(currentUser, activeSection as ModuleKey, 'create');

  const hasAnyQuickCreate =
    canCreateTask || canCreateIncident || canOpenOvertime || canContextualAdd;

  const liveClockLabel = formatLiveClockWithPrefs(now, uiPreferences);
  const sectionLabel =
    activeSection === 'settings' && !currentIsAdmin
      ? 'Giao diện & Hiển thị'
      : SECTION_TITLES[activeSection];

  return (
    <header className="bg-white dark:bg-[#0F172A] border-b border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] shrink-0 sticky top-0 z-30 transition-colors">
      <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Mobile menu toggle + Enterprise Breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Mở menu điều hướng"
            className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center -ml-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer shrink-0 transition-colors"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          <nav
            aria-label="Đường dẫn trang hiện tại"
            className="flex items-center gap-1.5 min-w-0"
          >
            <button
              type="button"
              onClick={() => onNavigate?.('dashboard')}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <Home className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Trang chủ</span>
            </button>
            <ChevronRight
              className="hidden sm:block w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
              aria-hidden="true"
            />
            <h1 className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              <span className="sm:hidden">
                {activeSection === 'settings' && !currentIsAdmin
                  ? 'Hiển thị'
                  : MOBILE_SHORT_TITLES[activeSection]}
              </span>
              <span className="hidden sm:inline">{sectionLabel}</span>
            </h1>
            {activeSubCrumb && (
              <>
                <ChevronRight
                  className="hidden md:block w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                  aria-hidden="true"
                />
                <span className="hidden md:inline-block text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                  {activeSubCrumb}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Right: Quick Create + Live Clock + User Profile Dropdown */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Live Clock */}
          <div
            data-testid="topbar-live-clock"
            aria-label="Đồng hồ thời gian thực"
            className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Clock
              className="w-3.5 h-3.5 text-slate-400 dark:text-slate-400 shrink-0"
              aria-hidden="true"
            />
            <span>{liveClockLabel}</span>
          </div>

          {/* Tải lại dữ liệu từ Supabase */}
          {onRefreshWorkspace && (
            <button
              type="button"
              data-testid="topbar-refresh-button"
              onClick={() => {
                if (isRefreshingWorkspace || isRefreshCooldown) return;
                setIsQuickMenuOpen(false);
                setIsProfileMenuOpen(false);
                onRefreshWorkspace();
              }}
              disabled={isRefreshingWorkspace || isRefreshCooldown}
              aria-label="Tải lại dữ liệu mới nhất từ Supabase"
              aria-busy={isRefreshingWorkspace}
              title="Tải lại dữ liệu mới nhất từ Supabase"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 transition-colors shrink-0 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${
                  isRefreshingWorkspace ? 'animate-spin text-blue-600 dark:text-blue-400' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          )}

          {/* Ghi chú nhanh */}
          {onOpenQuickNote && (
            <button
              type="button"
              onClick={() => {
                setIsQuickMenuOpen(false);
                setIsProfileMenuOpen(false);
                onOpenQuickNote();
              }}
              aria-label="Mở Ghi chú nhanh"
              title="Ghi chú nhanh riêng tư"
              className="h-9 inline-flex items-center gap-1.5 px-2.5 sm:px-3 text-xs font-semibold rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <StickyNote className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Ghi chú nhanh</span>
            </button>
          )}

          {/* + Tạo nhanh Dropdown */}
          {hasAnyQuickCreate && (
            <div ref={quickMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsQuickMenuOpen((prev) => !prev);
                  setIsProfileMenuOpen(false);
                }}
                aria-haspopup="menu"
                aria-expanded={isQuickMenuOpen}
                className="btn-accent h-9 inline-flex items-center gap-1.5 px-3 sm:px-3.5 text-xs font-semibold rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Tạo nhanh</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 opacity-85 transition-transform ${
                    isQuickMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isQuickMenuOpen && (
                <div
                  role="menu"
                  aria-label="Menu tạo nhanh"
                  className="absolute right-0 mt-2 w-60 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-50"
                >
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Thao tác nhanh
                  </div>
                  {canCreateTask && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onQuickCreateTask?.();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-left transition-colors"
                    >
                      <span className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                        <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          Công việc mới
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Thêm hạng mục vào kế hoạch
                        </div>
                      </div>
                    </button>
                  )}

                  {canCreateIncident && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onQuickCreateIncident?.();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-left transition-colors"
                    >
                      <span className="w-7 h-7 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          Báo sự cố
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Ghi nhận lỗi máy &amp; xử lý
                        </div>
                      </div>
                    </button>
                  )}

                  {canOpenOvertime && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsQuickMenuOpen(false);
                        onQuickCreateOvertime?.();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-left transition-colors"
                    >
                      <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          Chấm tăng ca
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Mở bảng báo giờ tăng ca
                        </div>
                      </div>
                    </button>
                  )}

                  {canContextualAdd && contextualAddLabel && (
                    <>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsQuickMenuOpen(false);
                          onQuickAdd();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-left transition-colors"
                      >
                        <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                        <span>{contextualAddLabel}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* User Profile Menu */}
          {currentUser && (
            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsProfileMenuOpen((prev) => !prev);
                  setIsQuickMenuOpen(false);
                }}
                aria-haspopup="menu"
                aria-expanded={isProfileMenuOpen}
                aria-label={`Tài khoản ${currentUser.name}`}
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <MemberAvatar
                  member={currentUser}
                  size="sm"
                  ringClassName="border border-slate-200 dark:border-slate-700"
                />
                <div className="hidden sm:flex flex-col text-left leading-tight max-w-[130px]">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {currentUser.name}
                  </span>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                    {currentIsAdmin ? 'Admin' : currentUser.role || 'Thành viên'}
                  </span>
                </div>
                <ChevronDown
                  className={`hidden sm:block w-3.5 h-3.5 text-slate-400 transition-transform ${
                    isProfileMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isProfileMenuOpen && (
                <div
                  role="menu"
                  aria-label="Menu tài khoản cá nhân"
                  className="absolute right-0 mt-2 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg py-1.5 z-50"
                >
                  <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
                    <MemberAvatar
                      member={currentUser}
                      size="md"
                      ringClassName="ring-1 ring-slate-200 dark:ring-slate-700"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {currentUser.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        @{currentUser.username} ·{' '}
                        {currentIsAdmin ? 'Quản trị viên' : currentUser.role}
                      </div>
                      <div className="xl:hidden mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {liveClockLabel}
                      </div>
                    </div>
                  </div>

                  {onOpenProfileModal && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenProfileModal();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-left transition-colors"
                    >
                      <Camera
                        className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Hồ sơ &amp; Ảnh đại diện</span>
                    </button>
                  )}

                  {onOpenAppearanceSettings && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenAppearanceSettings();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-left transition-colors"
                    >
                      <Palette
                        className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Giao diện &amp; Hiển thị</span>
                    </button>
                  )}

                  {onOpenChangePinModal && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenChangePinModal();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-left transition-colors"
                    >
                      <KeyRound
                        className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Đổi mã PIN</span>
                    </button>
                  )}

                  {onOpenUserSwitchModal && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenUserSwitchModal();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-left transition-colors"
                    >
                      <RefreshCw
                        className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Đổi tài khoản</span>
                    </button>
                  )}

                  {onLogout && (
                    <>
                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onLogout();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer text-left transition-colors"
                      >
                        <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Đăng xuất</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
