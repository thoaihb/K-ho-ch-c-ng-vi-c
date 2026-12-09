import { useEffect, useMemo } from 'react';
import {
  Archive,
  BarChart3,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Cpu,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  ShieldCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { AppSection, ModuleKey, TeamMember } from '../types/workplan';
import { getInitials, hasPermission, isUserAdmin } from '../utils/rbac';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeSection: AppSection;
  isCollapsed: boolean;
  isMobileOpen: boolean;
  memberCount: number;
  currentUser?: TeamMember | null;
  onSelectSection: (section: AppSection) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenTeamModal: () => void;
  onOpenUserSwitchModal?: () => void;
  onLogout?: () => void;
}

const NAV_ITEMS: Array<{
  id: AppSection;
  label: string;
  icon: typeof ClipboardList;
  adminOnly?: boolean;
}> = [
  { id: 'dashboard', label: 'Tổng quan (Dashboard)', icon: LayoutDashboard },
  { id: 'machines', label: 'Danh mục Máy / Dự án', icon: Boxes },
  { id: 'workplan', label: 'Kế hoạch công việc', icon: ClipboardList },
  { id: 'overtime', label: 'Báo giờ tăng ca', icon: Clock },
  { id: 'materials', label: 'Vật tư & Linh kiện', icon: Package },
  { id: 'spare-parts', label: 'Tồn kho (Linh kiện dự phòng)', icon: Archive },
  { id: 'incidents', label: 'Nhật ký sự cố & Xử lý', icon: Wrench },
  { id: 'audit', label: 'Lịch sử thay đổi', icon: History },
  { id: 'summary', label: 'Tổng hợp & Xuất dữ liệu', icon: BarChart3 },
  { id: 'settings', label: 'Cài đặt hệ thống', icon: ShieldCheck, adminOnly: true },
];

export function Sidebar({
  activeSection,
  isCollapsed,
  isMobileOpen,
  memberCount,
  currentUser,
  onSelectSection,
  onToggleCollapse,
  onCloseMobile,
  onOpenTeamModal,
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
      if (item.adminOnly && !currentIsAdmin) return false;
      return hasPermission(currentUser, item.id as ModuleKey, 'view');
    });
  }, [currentUser, currentIsAdmin]);

  return (
    <>
      {/* Desktop Sky Blue Sidebar */}
      <aside
        aria-label="Thanh điều hướng bên trái"
        className={`hidden lg:flex flex-col shrink-0 bg-gradient-to-b from-sky-100 via-sky-50 to-blue-100/80 text-slate-800 border-r border-sky-200/90 shadow-[1px_0_4px_rgba(14,165,233,0.06)] transition-[width] duration-200 ease-out sticky top-0 h-screen z-20 ${
          isCollapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <div
          className={`h-16 border-b border-sky-200/80 flex items-center shrink-0 ${
            isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!isCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Cpu className="w-5 h-5 text-white" aria-hidden="true" />
              </span>
              <div className="flex flex-col min-w-0">
                <span className="text-[14px] font-bold tracking-wide text-sky-950 uppercase whitespace-nowrap truncate leading-tight">
                  TỰ ĐỘNG HOÁ
                </span>
                <span className="text-[10px] font-semibold text-sky-700 tracking-wider uppercase leading-none mt-0.5">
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
            className="p-2 text-sky-700 hover:text-sky-950 hover:bg-sky-200/60 rounded-xl transition-colors cursor-pointer shrink-0"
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
          className="flex-1 p-3 space-y-1.5 overflow-y-auto"
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-label={isCollapsed ? item.label : undefined}
                title={isCollapsed ? item.label : undefined}
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 text-sm cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-500 transition-all ${
                  isCollapsed ? 'justify-center px-2 py-2.5 rounded-xl' : 'px-3 py-2.5 rounded-xl'
                } ${
                  active
                    ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white font-semibold shadow-sm'
                    : 'text-slate-700 hover:bg-sky-200/60 hover:text-sky-950 font-medium'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    active ? 'text-white' : 'text-sky-600'
                  }`}
                  aria-hidden="true"
                />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-sky-200/80 shrink-0 space-y-2">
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
                    ? `${currentUser.name} (${currentUser.isAdmin ? 'Admin' : 'Thành viên'}) - Bấm để đổi tài khoản`
                    : 'Bấm để đổi tài khoản / đăng nhập'
                }
                className={`flex items-center gap-2 rounded-xl text-xs font-medium bg-white/85 backdrop-blur-sm hover:bg-white text-slate-800 border border-sky-200 shadow-sm transition-all cursor-pointer whitespace-nowrap min-w-0 ${
                  isCollapsed ? 'w-full justify-center p-2' : 'flex-1 px-2.5 py-2'
                }`}
              >
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0 shadow-xs"
                  style={{ backgroundColor: currentUser.avatarColor || '#0ea5e9' }}
                >
                  {getInitials(currentUser.name)}
                </span>
                {!isCollapsed && (
                  <div className="flex-1 text-left min-w-0">
                    <div className="font-semibold text-sky-950 truncate text-xs">
                      {currentUser.name}
                    </div>
                    <div className="text-[10px] text-sky-700 font-semibold truncate inline-flex items-center gap-1 mt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500 inline-block"></span>
                      {currentIsAdmin ? 'Admin' : `@${currentUser.username || 'member'}`}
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
            className={`w-full flex items-center gap-2.5 rounded-xl text-xs font-medium text-slate-700 hover:bg-sky-200/60 hover:text-sky-950 transition-colors cursor-pointer whitespace-nowrap ${
              isCollapsed ? 'justify-center px-2 py-2.5' : 'px-3 py-2.5'
            }`}
          >
            <Users
              className="w-4 h-4 text-sky-600 shrink-0"
              aria-hidden="true"
            />
            {!isCollapsed && (
              <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
                <span className="truncate">Thành viên nhóm</span>
                <span className="font-mono tabular-nums text-sky-800 font-bold shrink-0 bg-sky-200/70 px-1.5 py-0.5 rounded-md text-[11px]">
                  {memberCount}
                </span>
              </span>
            )}
          </button>

          {currentUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={isCollapsed ? 'Đăng xuất khỏi hệ thống' : undefined}
              className={`w-full flex items-center gap-2.5 rounded-xl text-xs font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50/80 transition-colors cursor-pointer whitespace-nowrap ${
                isCollapsed ? 'justify-center p-2' : 'px-3 py-2'
              }`}
            >
              <LogOut className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-hidden="true" />
              {!isCollapsed && <span>Đăng xuất</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Sky Blue Slide-Over Drawer */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng di động"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-gradient-to-b from-sky-100 via-sky-50 to-blue-100/80 text-slate-800 h-full border-r border-sky-200/90 flex flex-col shadow-2xl">
            <div className="h-16 px-4 border-b border-sky-200/80 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Cpu className="w-5 h-5 text-white" aria-hidden="true" />
                </span>
                <div className="flex flex-col min-w-0">
                  <span className="text-[14px] font-bold tracking-wide text-sky-950 uppercase whitespace-nowrap leading-tight">
                    TỰ ĐỘNG HOÁ
                  </span>
                  <span className="text-[10px] font-semibold text-sky-700 tracking-wider uppercase leading-none mt-0.5">
                    AUTO 1 · MANAGEMENT
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Đóng menu điều hướng"
                className="p-1.5 text-sky-700 hover:text-sky-950 hover:bg-sky-200/60 rounded-xl cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <nav
              aria-label="Danh mục chức năng di động"
              className="flex-1 p-3 space-y-1.5 overflow-y-auto"
            >
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm cursor-pointer whitespace-nowrap transition-all ${
                      active
                        ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white font-semibold shadow-sm'
                        : 'text-slate-700 hover:bg-sky-200/60 hover:text-sky-950 font-medium'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-white' : 'text-sky-600'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-sky-200/80 space-y-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              {currentUser ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onCloseMobile();
                      onOpenUserSwitchModal?.();
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-slate-800 bg-white/85 backdrop-blur-sm hover:bg-white rounded-xl border border-sky-200 cursor-pointer shadow-sm transition-all"
                  >
                    <span
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0 shadow-xs"
                      style={{ backgroundColor: currentUser.avatarColor || '#0ea5e9' }}
                    >
                      {getInitials(currentUser.name)}
                    </span>
                    <div className="flex-1 text-left min-w-0">
                      <div className="font-semibold text-sky-950 truncate text-xs">
                        {currentUser.name}
                      </div>
                      <div className="text-[10px] text-sky-700 font-semibold truncate inline-flex items-center gap-1 mt-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500 inline-block"></span>
                        {currentIsAdmin ? 'Admin' : `@${currentUser.username || 'member'}`}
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
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-medium text-slate-700 bg-white/60 hover:bg-white/90 rounded-xl border border-sky-200/70 cursor-pointer transition-all"
              >
                <span className="inline-flex items-center gap-2">
                  <Users
                    className="w-4 h-4 text-sky-600"
                    aria-hidden="true"
                  />
                  <span>Thành viên nhóm</span>
                </span>
                <span className="font-mono tabular-nums text-sky-800 font-bold bg-sky-200/70 px-1.5 py-0.5 rounded-md text-[11px]">
                  ({memberCount})
                </span>
              </button>

              {currentUser && onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onLogout();
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-rose-600 bg-rose-50/80 hover:bg-rose-100 rounded-xl border border-rose-200/80 cursor-pointer transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-500" aria-hidden="true" />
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
