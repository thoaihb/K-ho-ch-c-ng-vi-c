import { useEffect, useMemo } from 'react';
import {
  Archive,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Cloud,
  CloudOff,
  Cpu,
  FileBarChart2,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Package,
  Palette,
  ShieldCheck,
  StickyNote,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { AppSection, ModuleKey, TeamMember } from '../types/workplan';
import { hasPermission, isUserAdmin } from '../utils/rbac';
import { MemberAvatar } from './MemberAvatar';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeSection: AppSection;
  isCollapsed: boolean;
  isMobileOpen: boolean;
  memberCount: number;
  isSupabaseConnected?: boolean;
  currentUser?: TeamMember | null;
  onSelectSection: (section: AppSection) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenTeamModal: () => void;
  onOpenChangePinModal?: () => void;
  onOpenUserSwitchModal?: () => void;
  onLogout?: () => void;
}

const NAV_ITEMS: Array<{
  id: AppSection;
  label: string;
  memberLabel?: string;
  icon: typeof ClipboardList;
  memberIcon?: typeof ClipboardList;
  allowAllAuthenticated?: boolean;
}> = [
  { id: 'dashboard', label: 'Tổng quan (Dashboard)', icon: LayoutDashboard },
  { id: 'reports', label: 'Báo cáo & Tiến độ', icon: FileBarChart2 },
  { id: 'machines', label: 'Danh mục Máy / Dự án', icon: Boxes },
  { id: 'workplan', label: 'Kế hoạch công việc', icon: ClipboardList },
  { id: 'overtime', label: 'Báo giờ tăng ca', icon: Clock },
  {
    id: 'notes',
    label: 'Ghi chú & Bản nháp',
    icon: StickyNote,
    allowAllAuthenticated: true,
  },
  { id: 'materials', label: 'Vật tư & Linh kiện', icon: Package },
  { id: 'spare-parts', label: 'Tồn kho (Linh kiện dự phòng)', icon: Archive },
  {
    id: 'loans',
    label: 'Quản lý Vay mượn Đồ & Vật tư',
    icon: ArrowLeftRight,
  },
  { id: 'incidents', label: 'Nhật ký sự cố & Xử lý', icon: Wrench },
  { id: 'audit', label: 'Lịch sử thay đổi', icon: History },
  { id: 'summary', label: 'Tổng hợp & Xuất dữ liệu', icon: BarChart3 },
  {
    id: 'settings',
    label: 'Cài đặt hệ thống',
    memberLabel: 'Giao diện & Hiển thị',
    icon: ShieldCheck,
    memberIcon: Palette,
    allowAllAuthenticated: true,
  },
];

export function Sidebar({
  activeSection,
  isCollapsed,
  isMobileOpen,
  memberCount,
  isSupabaseConnected = false,
  currentUser,
  onSelectSection,
  onToggleCollapse,
  onCloseMobile,
  onOpenTeamModal,
  onOpenChangePinModal,
  onOpenUserSwitchModal,
  onLogout,
}: SidebarProps) {
  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const handleNavClick = (section: AppSection) => {
    onSelectSection(section);
    onCloseMobile();
  };

  const currentIsAdmin = isUserAdmin(currentUser);

  const visibleNavItems = useMemo(() => {
    return NAV_ITEMS.filter((item) => {
      if (item.id === 'dashboard') return true;
      if (item.id === 'reports') {
        return hasPermission(currentUser, 'summary', 'view');
      }
      if (item.allowAllAuthenticated && currentUser && !currentUser.isLocked) {
        return true;
      }
      return hasPermission(currentUser, item.id as ModuleKey, 'view');
    });
  }, [currentUser]);

  const cloudStatusLabel = isSupabaseConnected
    ? 'Trạng thái Cloud · Đã kết nối'
    : 'Chế độ cục bộ · Ngoại tuyến';

  return (
    <>
      {/* Desktop Deep Navy Enterprise Sidebar */}
      <aside
        aria-label="Thanh điều hướng bên trái"
        className={`hidden lg:flex flex-col shrink-0 bg-gradient-to-b from-[#143A66] via-[#11335A] to-[#0F2D52] text-white border-r border-white/10 shadow-[2px_0_16px_rgba(15,23,42,0.14)] transition-[width] duration-200 ease-out sticky top-0 h-screen z-20 ${
          isCollapsed ? 'w-[74px]' : 'w-[258px]'
        }`}
      >
        <div
          className={`h-16 border-b border-white/12 flex items-center shrink-0 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!isCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-white/14 border border-white/20 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Cpu className="w-5 h-5 text-sky-200" aria-hidden="true" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-[14px] font-bold tracking-wide text-white uppercase whitespace-nowrap truncate leading-tight">
                  TỰ ĐỘNG HOÁ
                </span>
                <span className="text-[10px] font-semibold text-sky-200/85 tracking-wider uppercase leading-none mt-1">
                  AUTO 1 · MANAGEMENT
                </span>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={
              isCollapsed
                ? 'Mở rộng thanh điều hướng'
                : 'Thu gọn thanh điều hướng'
            }
            aria-expanded={!isCollapsed}
            title={
              isCollapsed
                ? 'Mở rộng thanh điều hướng'
                : 'Thu gọn thanh điều hướng'
            }
            className="p-2 text-sky-200/90 hover:text-white hover:bg-white/12 rounded-xl transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-300"
          >
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav
          aria-label="Danh mục chức năng"
          className="flex-1 p-3 space-y-1 overflow-y-auto"
        >
          {visibleNavItems.map((item) => {
            const useMemberVariant = !currentIsAdmin && Boolean(item.memberLabel);
            const Icon =
              useMemberVariant && item.memberIcon ? item.memberIcon : item.icon;
            const label =
              useMemberVariant && item.memberLabel
                ? item.memberLabel
                : item.label;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-label={isCollapsed ? label : undefined}
                title={isCollapsed ? label : undefined}
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 text-[13px] cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-300 transition-all ${
                  isCollapsed
                    ? 'justify-center px-2 py-2.5 rounded-xl'
                    : 'px-3 py-2.5 rounded-xl'
                } ${
                  active
                    ? 'bg-white text-[#143A66] font-semibold shadow-sm'
                    : 'text-slate-100/90 hover:bg-white/10 hover:text-white font-medium'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    active ? 'text-[#143A66]' : 'text-sky-200/85'
                  }`}
                  aria-hidden="true"
                />
                {!isCollapsed && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/12 shrink-0 space-y-2 bg-[#0D2747]/55">
          {/* Cloud Sync Status Strip */}
          <div
            title={cloudStatusLabel}
            className={`flex items-center gap-2 rounded-xl border border-white/10 bg-white/6 text-[11px] font-medium text-sky-100/95 ${
              isCollapsed ? 'justify-center p-2' : 'px-2.5 py-2'
            }`}
          >
            {isSupabaseConnected ? (
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
            ) : (
              <span className="inline-flex rounded-full h-2 w-2 bg-amber-400 shrink-0" />
            )}
            {isCollapsed ? (
              isSupabaseConnected ? (
                <Cloud className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              )
            ) : (
              <span className="truncate">{cloudStatusLabel}</span>
            )}
          </div>

          {currentUser ? (
            <div
              className={`flex items-center gap-1.5 ${
                isCollapsed ? 'flex-col' : ''
              }`}
            >
              <button
                type="button"
                onClick={onOpenUserSwitchModal}
                title={
                  isCollapsed
                    ? `${currentUser.name} (${currentIsAdmin ? 'Admin' : 'Thành viên'}) - Bấm để đổi tài khoản`
                    : 'Bấm để đổi tài khoản / đăng nhập'
                }
                className={`flex items-center gap-2.5 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/16 text-white border border-white/15 transition-all cursor-pointer whitespace-nowrap min-w-0 ${
                  isCollapsed ? 'w-full justify-center p-2' : 'flex-1 px-2.5 py-2'
                }`}
              >
                <MemberAvatar
                  member={currentUser}
                  size="sm"
                  ringClassName="ring-2 ring-white/25"
                />
                {!isCollapsed && (
                  <div className="flex-1 text-left min-w-0">
                    <div className="font-semibold text-white truncate text-xs leading-tight">
                      {currentUser.name}
                    </div>
                    <div className="text-[10px] text-sky-200/85 font-medium truncate mt-0.5">
                      {currentIsAdmin
                        ? 'Quản trị viên (Admin)'
                        : `@${currentUser.username || 'member'}`}
                    </div>
                  </div>
                )}
              </button>
              <PWAInstallButton isCollapsed={isCollapsed} compact />
            </div>
          ) : (
            <PWAInstallButton isCollapsed={isCollapsed} />
          )}

          <button
            type="button"
            onClick={onOpenTeamModal}
            aria-label={
              isCollapsed ? `Thành viên nhóm (${memberCount})` : undefined
            }
            title={
              isCollapsed ? `Thành viên nhóm (${memberCount})` : undefined
            }
            className={`w-full flex items-center gap-2.5 rounded-xl text-xs font-medium text-sky-100/90 hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap ${
              isCollapsed ? 'justify-center px-2 py-2' : 'px-3 py-2'
            }`}
          >
            <Users
              className="w-4 h-4 text-sky-200/85 shrink-0"
              aria-hidden="true"
            />
            {!isCollapsed && (
              <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
                <span className="truncate">Thành viên nhóm</span>
                <span className="font-mono tabular-nums text-white font-semibold shrink-0 bg-white/15 px-1.5 py-0.5 rounded-md text-[11px]">
                  {memberCount}
                </span>
              </span>
            )}
          </button>

          {currentUser && onOpenChangePinModal && (
            <button
              type="button"
              onClick={onOpenChangePinModal}
              aria-label={isCollapsed ? 'Đổi mã PIN' : undefined}
              title={isCollapsed ? 'Đổi mã PIN đăng nhập' : undefined}
              className={`w-full flex items-center gap-2.5 rounded-xl text-xs font-medium text-sky-100/90 hover:bg-white/10 hover:text-white transition-colors cursor-pointer whitespace-nowrap ${
                isCollapsed ? 'justify-center px-2 py-2' : 'px-3 py-2'
              }`}
            >
              <KeyRound
                className="w-4 h-4 text-sky-200/85 shrink-0"
                aria-hidden="true"
              />
              {!isCollapsed && <span>Đổi mã PIN</span>}
            </button>
          )}

          {currentUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={isCollapsed ? 'Đăng xuất khỏi hệ thống' : undefined}
              className={`w-full flex items-center gap-2.5 rounded-xl text-xs font-medium text-rose-200 hover:text-white hover:bg-rose-500/25 transition-colors cursor-pointer whitespace-nowrap ${
                isCollapsed ? 'justify-center p-2' : 'px-3 py-2'
              }`}
            >
              <LogOut
                className="w-3.5 h-3.5 text-rose-300 shrink-0"
                aria-hidden="true"
              />
              {!isCollapsed && <span>Đăng xuất</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Deep Navy Slide-Over Drawer */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng di động"
        >
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-gradient-to-b from-[#143A66] via-[#11335A] to-[#0F2D52] text-white h-full border-r border-white/12 flex flex-col shadow-2xl">
            <div className="h-16 px-4 border-b border-white/12 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-white/14 border border-white/20 text-white flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5 text-sky-200" aria-hidden="true" />
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="text-[14px] font-bold tracking-wide text-white uppercase whitespace-nowrap leading-tight">
                    TỰ ĐỘNG HOÁ
                  </span>
                  <span className="text-[10px] font-semibold text-sky-200/85 tracking-wider uppercase leading-none mt-1">
                    AUTO 1 · MANAGEMENT
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Đóng menu điều hướng"
                className="p-1.5 text-sky-200 hover:text-white hover:bg-white/12 rounded-xl cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <nav
              aria-label="Danh mục chức năng di động"
              className="flex-1 p-3 space-y-1 overflow-y-auto"
            >
              {visibleNavItems.map((item) => {
                const useMemberVariant =
                  !currentIsAdmin && Boolean(item.memberLabel);
                const Icon =
                  useMemberVariant && item.memberIcon
                    ? item.memberIcon
                    : item.icon;
                const label =
                  useMemberVariant && item.memberLabel
                    ? item.memberLabel
                    : item.label;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm cursor-pointer whitespace-nowrap transition-all ${
                      active
                        ? 'bg-white text-[#143A66] font-semibold shadow-sm'
                        : 'text-slate-100/90 hover:bg-white/10 hover:text-white font-medium'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#143A66]' : 'text-sky-200/85'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-white/12 space-y-2 bg-[#0D2747]/55 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/6 px-2.5 py-2 text-[11px] font-medium text-sky-100/95">
                <span
                  className={`inline-flex rounded-full h-2 w-2 shrink-0 ${
                    isSupabaseConnected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span className="truncate">{cloudStatusLabel}</span>
              </div>

              {currentUser ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobile();
                      onOpenUserSwitchModal?.();
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/16 rounded-xl border border-white/15 cursor-pointer transition-all"
                  >
                    <MemberAvatar
                      member={currentUser}
                      size="sm"
                      ringClassName="ring-2 ring-white/25"
                    />
                    <div className="flex-1 text-left min-w-0">
                      <div className="font-semibold text-white truncate text-xs">
                        {currentUser.name}
                      </div>
                      <div className="text-[10px] text-sky-200/85 font-medium truncate mt-0.5">
                        {currentIsAdmin
                          ? 'Quản trị viên (Admin)'
                          : `@${currentUser.username || 'member'}`}
                      </div>
                    </div>
                  </button>
                  <PWAInstallButton compact onTriggerComplete={onCloseMobile} />
                </div>
              ) : (
                <PWAInstallButton onTriggerComplete={onCloseMobile} />
              )}

              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onOpenTeamModal();
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-sky-100 bg-white/8 hover:bg-white/14 rounded-xl border border-white/12 cursor-pointer transition-all"
              >
                <span className="inline-flex items-center gap-2">
                  <Users
                    className="w-4 h-4 text-sky-200"
                    aria-hidden="true"
                  />
                  <span>Thành viên nhóm</span>
                </span>
                <span className="font-mono tabular-nums text-white font-semibold bg-white/15 px-1.5 py-0.5 rounded-md text-[11px]">
                  {memberCount}
                </span>
              </button>

              {currentUser && onOpenChangePinModal && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onOpenChangePinModal();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 text-xs font-medium text-sky-100 bg-white/8 hover:bg-white/14 rounded-xl border border-white/12 cursor-pointer transition-all"
                >
                  <KeyRound
                    className="w-4 h-4 text-sky-200"
                    aria-hidden="true"
                  />
                  <span>Đổi mã PIN</span>
                </button>
              )}

              {currentUser && onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onLogout();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-rose-200 bg-rose-500/20 hover:bg-rose-500/30 rounded-xl border border-rose-400/25 cursor-pointer transition-colors"
                >
                  <LogOut
                    className="w-3.5 h-3.5 text-rose-300"
                    aria-hidden="true"
                  />
                  <span>Đăng xuất khỏi hệ thống</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
