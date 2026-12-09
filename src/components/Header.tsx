import { Menu, Plus } from 'lucide-react';
import { AppSection, ModuleKey, TeamMember } from '../types/workplan';
import { hasPermission } from '../utils/rbac';

interface HeaderProps {
  activeSection: AppSection;
  isDriveConnected: boolean;
  currentUser?: TeamMember | null;
  onOpenMobileMenu: () => void;
  onQuickAdd: () => void;
}

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: 'Tổng quan (Dashboard)',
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
  isDriveConnected,
  currentUser,
  onOpenMobileMenu,
  onQuickAdd,
}: HeaderProps) {
  const canAddCurrentModule =
    activeSection === 'dashboard'
      ? false
      : currentUser
      ? hasPermission(currentUser, activeSection as ModuleKey, 'create')
      : true;

  const showQuickAdd =
    activeSection !== 'dashboard' &&
    activeSection !== 'summary' &&
    activeSection !== 'audit' &&
    activeSection !== 'settings' &&
    (activeSection !== 'drive' || isDriveConnected) &&
    canAddCurrentModule;

  return (
    <header className="bg-white border-b border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] shrink-0 sticky top-0 z-30">
      <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Mở menu điều hướng"
            className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center -ml-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <h1 className="text-base sm:text-xl font-bold tracking-tight text-slate-900 truncate">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>

        {showQuickAdd && (
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onQuickAdd}
              className="h-9 sm:h-9 inline-flex items-center gap-1.5 px-3 sm:px-4 text-xs font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Thêm mới</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
