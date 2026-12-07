import {
  CloudUpload,
  Database,
  HardDrive,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import { AppSection, ModuleKey, TeamMember } from '../types/workplan';
import { getInitials, hasPermission } from '../utils/rbac';

interface HeaderProps {
  activeSection: AppSection;
  memberCount: number;
  isDriveConnected: boolean;
  currentUser?: TeamMember | null;
  isPushingSupabase?: boolean;
  isSupabaseConnected?: boolean;
  isSupabaseSyncing?: boolean;
  onOpenMobileMenu: () => void;
  onOpenTeamModal: () => void;
  onOpenUserSwitchModal?: () => void;
  onOpenDriveWebhookModal?: () => void;
  onOpenSupabaseModal?: () => void;
  onManualRefreshSupabase?: () => void;
  onManualPushSupabase?: () => void;
  onQuickAdd: () => void;
  onLogout?: () => void;
}

const SECTION_TITLES: Record<AppSection, string> = {
  machines: 'Danh mục Máy / Dự án',
  workplan: 'Kế hoạch công việc',
  overtime: 'Báo giờ tăng ca',
  materials: 'Vật tư & Linh kiện',
  'spare-parts': 'Tồn kho (Linh kiện dự phòng)',
  incidents: 'Nhật ký sự cố & Xử lý',
  audit: 'Lịch sử thay đổi (Audit Log)',
  drive: 'Google Drive',
  summary: 'Tổng hợp & Xuất dữ liệu',
  settings: 'Cài đặt hệ thống & Quản lý phân quyền (RBAC)',
};

export function Header({
  activeSection,
  memberCount,
  isDriveConnected,
  currentUser,
  isPushingSupabase,
  isSupabaseConnected = false,
  isSupabaseSyncing = false,
  onOpenMobileMenu,
  onOpenTeamModal,
  onOpenUserSwitchModal,
  onOpenDriveWebhookModal,
  onOpenSupabaseModal,
  onManualRefreshSupabase,
  onManualPushSupabase,
  onQuickAdd,
  onLogout,
}: HeaderProps) {
  const canAddCurrentModule = currentUser
    ? hasPermission(currentUser, activeSection as ModuleKey, 'create')
    : true;

  const showQuickAdd =
    activeSection !== 'summary' &&
    activeSection !== 'audit' &&
    activeSection !== 'settings' &&
    (activeSection !== 'drive' || isDriveConnected) &&
    canAddCurrentModule;

  return (
    <header className="bg-white border-b border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] shrink-0 sticky top-0 z-30">
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Mở menu điều hướng"
            className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Nút Đồng bộ / Tải lại từ Supabase kèm trạng thái kết nối */}
          {isSupabaseConnected ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onManualRefreshSupabase}
                disabled={isSupabaseSyncing}
                title="Đã kết nối Supabase — Bấm để đồng bộ/tải lại dữ liệu mới nhất"
                className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-emerald-800 bg-emerald-50/90 border border-emerald-300/80 rounded-lg sm:rounded-xl hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-2xs"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-600 shrink-0 ${
                    isSupabaseSyncing ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span className="hidden md:inline">
                  {isSupabaseSyncing ? 'Đang đồng bộ...' : 'Đã đồng bộ Supabase'}
                </span>
                <span className="md:hidden">
                  {isSupabaseSyncing ? 'Đang tải' : 'Supabase'}
                </span>
              </button>

              {onOpenSupabaseModal && (
                <button
                  type="button"
                  onClick={onOpenSupabaseModal}
                  title="Xem / Chỉnh sửa cấu hình kết nối Supabase"
                  className="h-9 w-9 flex items-center justify-center text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg sm:rounded-xl border border-transparent hover:border-emerald-200 transition-colors cursor-pointer shrink-0"
                >
                  <Database className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            onOpenSupabaseModal && (
              <button
                type="button"
                onClick={onOpenSupabaseModal}
                title="Chưa kết nối Supabase — Bấm để cấu hình kết nối"
                className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-300 rounded-lg sm:rounded-xl hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
              >
                <span className="inline-block w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
                <Database className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Chưa kết nối Supabase</span>
                <span className="sm:hidden">Supabase</span>
              </button>
            )
          )}

          {onManualPushSupabase && (
            <button
              type="button"
              onClick={onManualPushSupabase}
              disabled={isPushingSupabase}
              title="Đẩy toàn bộ dữ liệu hiện tại lên 7 bảng Supabase"
              className="hidden xl:inline-flex h-9 items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg sm:rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-2xs"
            >
              <CloudUpload
                className={`w-3.5 h-3.5 text-slate-600 shrink-0 ${
                  isPushingSupabase ? 'animate-bounce' : ''
                }`}
                aria-hidden="true"
              />
              <span>{isPushingSupabase ? 'Đang đẩy...' : 'Đẩy lên Supabase'}</span>
            </button>
          )}

          {onOpenDriveWebhookModal && (
            <button
              type="button"
              onClick={onOpenDriveWebhookModal}
              title="Cấu hình Google Drive Webhook để lưu trữ file đính kèm"
              className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-blue-700 bg-blue-50/90 border border-blue-200 rounded-lg sm:rounded-xl hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
            >
              <HardDrive className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">Drive Webhook</span>
              <span className="md:hidden">Drive</span>
            </button>
          )}

          {currentUser && onOpenUserSwitchModal && (
            <button
              type="button"
              onClick={onOpenUserSwitchModal}
              title={`Đang đăng nhập: ${currentUser.name} (${
                currentUser.isAdmin ? 'Quản trị viên' : 'Thành viên'
              }) - Bấm để chuyển tài khoản`}
              className="h-9 inline-flex items-center gap-2 px-3 text-xs font-medium text-slate-700 bg-slate-100/90 hover:bg-slate-200/80 border border-slate-200 rounded-lg sm:rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
            >
              <span
                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 shadow-xs"
                style={{ backgroundColor: currentUser.avatarColor || '#2563EB' }}
              >
                {getInitials(currentUser.name)}
              </span>
              <span className="hidden sm:inline font-semibold text-slate-800 max-w-[120px] truncate">
                {currentUser.name}
              </span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-medium ${
                  currentUser.isAdmin
                    ? 'bg-purple-100 text-purple-800 border border-purple-200'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {currentUser.isAdmin ? 'Admin' : 'Kỹ sư'}
              </span>
            </button>
          )}

          {currentUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Đăng xuất khỏi hệ thống"
              aria-label="Đăng xuất khỏi hệ thống"
              className="h-9 w-9 flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-lg sm:rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenTeamModal}
            className="hidden sm:inline-flex h-9 items-center gap-1.5 sm:gap-2 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg sm:rounded-xl hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
          >
            <Users className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>Thành viên</span>
            <span className="font-mono tabular-nums text-slate-500 font-bold">
              ({memberCount})
            </span>
          </button>

          {showQuickAdd && (
            <button
              type="button"
              onClick={onQuickAdd}
              className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 rounded-lg sm:rounded-xl hover:bg-blue-700 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Thêm mới</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
