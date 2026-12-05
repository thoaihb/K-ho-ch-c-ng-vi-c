import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { MachineProject, TeamMember } from '../../types/workplan';
import {
  DateFilterBasis,
  PeriodRange,
  PeriodType,
  buildCustomPeriod,
  getCurrentPeriod,
  shiftPeriod,
} from '../../utils/dashboardPeriod';

interface PeriodSelectorProps {
  period: PeriodRange;
  onPeriodChange: (next: PeriodRange) => void;
  selectedMachineId: string;
  onMachineChange: (id: string) => void;
  selectedAssigneeId: string;
  onAssigneeChange: (id: string) => void;
  dateBasis: DateFilterBasis;
  onDateBasisChange: (basis: DateFilterBasis) => void;
  machines: MachineProject[];
  members: TeamMember[];
  onResetFilters: () => void;
}

const PERIOD_TABS: Array<{ type: PeriodType; label: string }> = [
  { type: 'week', label: 'Tuần' },
  { type: 'month', label: 'Tháng' },
  { type: 'year', label: 'Năm' },
  { type: 'custom', label: 'Tùy chọn' },
];

export function PeriodSelector({
  period,
  onPeriodChange,
  selectedMachineId,
  onMachineChange,
  selectedAssigneeId,
  onAssigneeChange,
  dateBasis,
  onDateBasisChange,
  machines,
  members,
  onResetFilters,
}: PeriodSelectorProps) {
  const hasSecondaryFilter =
    selectedMachineId !== 'all' ||
    selectedAssigneeId !== 'all' ||
    dateBasis !== 'either';

  return (
    <section
      aria-label="Bộ lọc chu kỳ báo cáo"
      className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Period Type Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-lg w-fit">
          {PERIOD_TABS.map((tab) => {
            const active = period.type === tab.type;
            return (
              <button
                key={tab.type}
                type="button"
                onClick={() => onPeriodChange(getCurrentPeriod(tab.type))}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Period Navigation / Custom Range */}
        {period.type === 'custom' ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-600 font-medium">Từ:</span>
            <input
              type="date"
              value={period.startIso}
              onChange={(e) =>
                e.target.value &&
                onPeriodChange(buildCustomPeriod(e.target.value, period.endIso))
              }
              className="h-9 px-2.5 font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
            />
            <span className="text-slate-600 font-medium">Đến:</span>
            <input
              type="date"
              value={period.endIso}
              onChange={(e) =>
                e.target.value &&
                onPeriodChange(
                  buildCustomPeriod(period.startIso, e.target.value)
                )
              }
              className="h-9 px-2.5 font-mono border border-slate-300 rounded-lg bg-white text-slate-900"
            />
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPeriodChange(shiftPeriod(period, -1))}
              className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              aria-label="Kỳ trước"
            >
              <ChevronLeft className="w-4 h-4 text-slate-600" />
            </button>

            <div className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span className="font-bold text-slate-900">{period.label}</span>
              <span className="hidden sm:inline font-mono text-slate-500">
                ({period.subLabel})
              </span>
            </div>

            <button
              type="button"
              onClick={() => onPeriodChange(shiftPeriod(period, 1))}
              className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              aria-label="Kỳ sau"
            >
              <ChevronRight className="w-4 h-4 text-slate-600" />
            </button>

            <button
              type="button"
              onClick={() => onPeriodChange(getCurrentPeriod(period.type))}
              className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              Hiện tại
            </button>
          </div>
        )}
      </div>

      {/* Secondary Filters */}
      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            aria-label="Lọc theo máy / dự án"
            value={selectedMachineId}
            onChange={(e) => onMachineChange(e.target.value)}
            className="h-9 px-3 bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            <option value="all">Tất cả Máy / Dự án</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc theo thành viên"
            value={selectedAssigneeId}
            onChange={(e) => onAssigneeChange(e.target.value)}
            className="h-9 px-3 bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            <option value="all">Tất cả thành viên</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Tiêu chí ngày lọc"
            value={dateBasis}
            onChange={(e) =>
              onDateBasisChange(e.target.value as DateFilterBasis)
            }
            className="h-9 px-3 bg-white border border-slate-300 rounded-lg text-slate-800"
          >
            <option value="either">Ngày tạo hoặc Hạn HT</option>
            <option value="created">Chỉ theo Ngày tạo</option>
            <option value="target">Chỉ theo Hạn hoàn thành</option>
          </select>
        </div>

        {hasSecondaryFilter && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Đặt lại bộ lọc</span>
          </button>
        )}
      </div>
    </section>
  );
}
