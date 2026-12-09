import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Boxes,
  Check,
  ChevronRight,
  ClipboardList,
  Layers,
  LayoutDashboard,
  Package,
  Wrench,
  X,
} from 'lucide-react';
import { AppSection, ModuleKey, TeamMember } from '../types/workplan';
import { hasPermission } from '../utils/rbac';

interface MobileBottomNavProps {
  activeSection: AppSection;
  currentUser?: TeamMember | null;
  onSelectSection: (section: AppSection) => void;
}

const SHEET_ITEMS: Array<{
  id: Extract<AppSection, 'incidents' | 'spare-parts' | 'materials'>;
  label: string;
  description: string;
  icon: typeof Wrench;
  iconBg: string;
  iconColor: string;
}> = [
  {
    id: 'incidents',
    label: 'Nhật ký sự cố & Xử lý',
    description: 'Báo lỗi máy ngoài xưởng, cập nhật khắc phục',
    icon: Wrench,
    iconBg: 'bg-rose-50 border-rose-200',
    iconColor: 'text-rose-600',
  },
  {
    id: 'spare-parts',
    label: 'Tồn kho (Linh kiện dự phòng)',
    description: 'Tra vị trí kệ/tủ, nhập xuất kho nhanh',
    icon: Archive,
    iconBg: 'bg-amber-50 border-amber-200',
    iconColor: 'text-amber-700',
  },
  {
    id: 'materials',
    label: 'Vật tư & Linh kiện',
    description: 'Theo dõi vật tư dự án, nhập xuất số lượng',
    icon: Package,
    iconBg: 'bg-emerald-50 border-emerald-200',
    iconColor: 'text-emerald-700',
  },
];

export function MobileBottomNav({
  activeSection,
  currentUser,
  onSelectSection,
}: MobileBottomNavProps) {
  const [isSheetOpen, setIsSheetOpen] = useState(false);

  const visibleSheetItems = useMemo(() => {
    return SHEET_ITEMS.filter((item) =>
      hasPermission(currentUser, item.id as ModuleKey, 'view')
    );
  }, [currentUser]);

  const canViewMachines = hasPermission(currentUser, 'machines', 'view');
  const canViewWorkplan = hasPermission(currentUser, 'workplan', 'view');

  const isOpsActive =
    activeSection === 'incidents' ||
    activeSection === 'spare-parts' ||
    activeSection === 'materials';

  useEffect(() => {
    if (!isSheetOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSheetOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSheetOpen]);

  const handleSelectDirect = (section: AppSection) => {
    setIsSheetOpen(false);
    onSelectSection(section);
  };

  return (
    <>
      <nav
        aria-label="Thanh điều hướng nhanh di động"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 shadow-[0_-2px_12px_rgba(15,23,42,0.06)] no-print-chrome pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-16 px-1">
          <button
            type="button"
            onClick={() => handleSelectDirect('dashboard')}
            aria-current={activeSection === 'dashboard' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-colors cursor-pointer ${
              activeSection === 'dashboard'
                ? 'text-blue-600'
                : 'text-slate-500 active:bg-slate-100'
            }`}
          >
            <span
              className={`p-1 rounded-lg transition-colors ${
                activeSection === 'dashboard' ? 'bg-blue-50' : ''
              }`}
            >
              <LayoutDashboard className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-semibold leading-none truncate max-w-full px-0.5">
              Tổng quan
            </span>
          </button>

          <button
            type="button"
            disabled={!canViewMachines}
            onClick={() => canViewMachines && handleSelectDirect('machines')}
            aria-current={activeSection === 'machines' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
              activeSection === 'machines'
                ? 'text-blue-600'
                : 'text-slate-500 active:bg-slate-100'
            }`}
          >
            <span
              className={`p-1 rounded-lg transition-colors ${
                activeSection === 'machines' ? 'bg-blue-50' : ''
              }`}
            >
              <Boxes className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-semibold leading-none truncate max-w-full px-0.5">
              Máy / Dự án
            </span>
          </button>

          <button
            type="button"
            disabled={!canViewWorkplan}
            onClick={() => canViewWorkplan && handleSelectDirect('workplan')}
            aria-current={activeSection === 'workplan' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
              activeSection === 'workplan'
                ? 'text-blue-600'
                : 'text-slate-500 active:bg-slate-100'
            }`}
          >
            <span
              className={`p-1 rounded-lg transition-colors ${
                activeSection === 'workplan' ? 'bg-blue-50' : ''
              }`}
            >
              <ClipboardList className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-semibold leading-none truncate max-w-full px-0.5">
              Công việc
            </span>
          </button>

          <button
            type="button"
            disabled={visibleSheetItems.length === 0}
            onClick={() => setIsSheetOpen((prev) => !prev)}
            aria-expanded={isSheetOpen}
            aria-haspopup="dialog"
            className={`flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
              isOpsActive || isSheetOpen
                ? 'text-blue-600'
                : 'text-slate-500 active:bg-slate-100'
            }`}
          >
            <span
              className={`p-1 rounded-lg transition-colors ${
                isOpsActive || isSheetOpen ? 'bg-blue-50' : ''
              }`}
            >
              <Layers className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-semibold leading-none truncate max-w-full px-0.5">
              Sự cố / Kho
            </span>
          </button>
        </div>
      </nav>

      {/* Bottom Sheet Quick Picker for Sự cố / Tồn kho / Vật tư */}
      {isSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end no-print-chrome"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-ops-sheet-title"
        >
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => setIsSheetOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-t-2xl border-t border-slate-200 shadow-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="flex justify-center pt-2.5 pb-1">
              <span className="w-10 h-1 rounded-full bg-slate-300" />
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between border-b border-slate-100">
              <div>
                <h2
                  id="mobile-ops-sheet-title"
                  className="text-sm font-bold text-slate-900"
                >
                  Sự cố & Kho vật tư
                </h2>
                <p className="text-xs text-slate-500">
                  Chọn nhanh phân mục thao tác ngoài xưởng
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSheetOpen(false)}
                aria-label="Đóng bảng chọn nhanh"
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-3 space-y-2">
              {visibleSheetItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectDirect(item.id)}
                    className={`w-full min-h-[60px] flex items-center gap-3.5 px-3.5 py-3 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-blue-50/90 border-blue-300 shadow-xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50 active:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${item.iconBg}`}
                    >
                      <Icon
                        className={`w-5 h-5 ${item.iconColor}`}
                        aria-hidden="true"
                      />
                    </span>
                    <div className="flex-1 min-w-0">
                      <div
                        className={`text-sm font-semibold truncate ${
                          active ? 'text-blue-900' : 'text-slate-900'
                        }`}
                      >
                        {item.label}
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {item.description}
                      </div>
                    </div>
                    {active ? (
                      <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    ) : (
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
