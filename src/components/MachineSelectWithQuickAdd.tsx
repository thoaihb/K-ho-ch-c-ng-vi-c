import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  Clock,
  Cpu,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  AuditLogEntry,
  IncidentEntry,
  MACHINE_STATUSES,
  MachineProject,
  MachineStatus,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { generateNextMachineCode } from '../utils/machines';
import {
  MachineOptionGroupId,
  buildGroupedMachineOptions,
  computeUserRelevantMachineIds,
  loadPinnedMachineIds,
  loadRecentMachineIds,
  recordRecentMachineId,
  togglePinnedMachineId,
} from '../utils/machineSelector';
import { getTodayIsoDate } from '../utils/workplan';

export interface QuickAddMachineInput {
  code: string;
  name: string;
  description: string;
  startDate: string;
  status: MachineStatus;
}

interface MachineSelectWithQuickAddProps {
  id: string;
  label: string;
  required?: boolean;
  machines: MachineProject[];
  selectedMachineId: string;
  legacyFallbackName?: string;
  error?: string;
  currentUser?: TeamMember | null;
  tasks?: WorkTask[];
  incidents?: IncidentEntry[];
  auditLogs?: AuditLogEntry[];
  excludeStatuses?: readonly MachineStatus[];
  onChange: (selection: { machineId: string; machineName: string }) => void;
  onQuickCreateMachine: (data: QuickAddMachineInput) => MachineProject;
}

function getCompactStatusBadge(status: MachineStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'Đang triển khai':
      return {
        label: 'Đang triển khai',
        className:
          'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
      };
    case 'Chạy thử FAT/SAT':
      return {
        label: 'Chạy thử',
        className:
          'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70',
      };
    case 'Đã bàn giao':
      return {
        label: 'Đã bàn giao',
        className:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
      };
    case 'Huỷ bỏ':
      return {
        label: 'Huỷ bỏ',
        className:
          'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/70',
      };
  }
}

function renderGroupIcon(groupId: MachineOptionGroupId) {
  switch (groupId) {
    case 'pinned':
      return (
        <Star
          className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0"
          aria-hidden="true"
        />
      );
    case 'relevant':
      return <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />;
    case 'active':
      return <Cpu className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />;
    case 'archived':
      return <Archive className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
    default:
      return <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />;
  }
}

export function MachineSelectWithQuickAdd({
  id,
  label,
  required = true,
  machines,
  selectedMachineId,
  legacyFallbackName = '',
  error,
  currentUser = null,
  tasks = [],
  incidents = [],
  auditLogs = [],
  excludeStatuses = [],
  onChange,
  onQuickCreateMachine,
}: MachineSelectWithQuickAddProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const [pinnedIds, setPinnedIds] = useState<string[]>(() =>
    loadPinnedMachineIds(
      typeof window !== 'undefined' ? window.localStorage : null,
      currentUser?.id
    )
  );
  const [recentIds, setRecentIds] = useState<string[]>(() =>
    loadRecentMachineIds(
      typeof window !== 'undefined' ? window.localStorage : null,
      currentUser?.id
    )
  );

  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newStatus, setNewStatus] = useState<MachineStatus>('Đang triển khai');
  const [quickError, setQuickError] = useState('');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // Tải lại danh sách đã ghim & gần đây khi đổi tài khoản đăng nhập hoặc mở dropdown
  useEffect(() => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    setPinnedIds(loadPinnedMachineIds(storage, currentUser?.id));
    setRecentIds(loadRecentMachineIds(storage, currentUser?.id));
  }, [currentUser?.id, isOpen]);

  // Tự động focus thanh tìm kiếm khi mở dropdown
  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIndex(0);
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Đóng dropdown khi bấm ra ngoài
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const excludedSet = useMemo(
    () => new Set(excludeStatuses),
    [excludeStatuses]
  );

  const selectableMachines = useMemo(
    () =>
      excludedSet.size > 0
        ? machines.filter((m) => !excludedSet.has(m.status))
        : machines,
    [machines, excludedSet]
  );

  const hiddenExcludedCount = machines.length - selectableMachines.length;

  const selectedMachine = useMemo(
    () =>
      selectedMachineId
        ? machines.find((m) => m.id === selectedMachineId) ?? null
        : null,
    [machines, selectedMachineId]
  );

  const showLegacyOption =
    !selectedMachine && legacyFallbackName.trim().length > 0;

  const relevantIds = useMemo(
    () =>
      computeUserRelevantMachineIds({
        currentUser,
        machines: selectableMachines,
        tasks,
        incidents,
        auditLogs,
        recentIds,
        excludeStatuses,
      }),
    [
      currentUser,
      selectableMachines,
      tasks,
      incidents,
      auditLogs,
      recentIds,
      excludeStatuses,
    ]
  );

  const groupedOptions = useMemo(
    () =>
      buildGroupedMachineOptions({
        machines: selectableMachines,
        searchQuery,
        pinnedIds,
        relevantIds,
        excludeStatuses,
      }),
    [selectableMachines, searchQuery, pinnedIds, relevantIds, excludeStatuses]
  );

  const flatMachines = useMemo(
    () => groupedOptions.flatMap((group) => group.machines),
    [groupedOptions]
  );

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  useEffect(() => {
    if (highlightedIndex >= flatMachines.length) {
      setHighlightedIndex(Math.max(0, flatMachines.length - 1));
    }
  }, [flatMachines.length, highlightedIndex]);

  const handleSelectMachine = (machine: MachineProject) => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    const nextRecents = recordRecentMachineId(storage, currentUser?.id, machine.id);
    setRecentIds(nextRecents);
    onChange({ machineId: machine.id, machineName: machine.name });
    setSearchQuery('');
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleClearSelection = () => {
    onChange({ machineId: '', machineName: '' });
    setSearchQuery('');
    setIsOpen(false);
  };

  const handleTogglePin = (machineId: string) => {
    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    const nextPinned = togglePinnedMachineId(storage, currentUser?.id, machineId);
    setPinnedIds(nextPinned);
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatMachines.length === 0) return;
      setHighlightedIndex((prev) => (prev + 1) % flatMachines.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatMachines.length === 0) return;
      setHighlightedIndex(
        (prev) => (prev - 1 + flatMachines.length) % flatMachines.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatMachines[highlightedIndex];
      if (target) {
        handleSelectMachine(target);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  };

  const handleOpenQuickAdd = (prefillName = '') => {
    setIsOpen(false);
    setNewCode(generateNextMachineCode(machines));
    setNewName(prefillName);
    setNewStatus('Đang triển khai');
    setQuickError('');
    setIsQuickAdding(true);
  };

  const handleConfirmQuickAdd = () => {
    const trimmedName = newName.trim();
    if (!trimmedName) {
      setQuickError('Vui lòng nhập tên máy / dự án.');
      return;
    }
    const existing = machines.find(
      (m) => m.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (existing) {
      handleSelectMachine(existing);
      setIsQuickAdding(false);
      return;
    }

    const created = onQuickCreateMachine({
      code: newCode.trim().toUpperCase() || generateNextMachineCode(machines),
      name: trimmedName,
      description: '',
      startDate: getTodayIsoDate(),
      status: newStatus,
    });
    const storage = typeof window !== 'undefined' ? window.localStorage : null;
    setRecentIds(recordRecentMachineId(storage, currentUser?.id, created.id));
    onChange({ machineId: created.id, machineName: created.name });
    setSearchQuery('');
    setIsQuickAdding(false);
  };

  const selectedBadge = selectedMachine
    ? getCompactStatusBadge(selectedMachine.status)
    : null;

  let runningFlatIndex = -1;

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label
          id={`${id}-label`}
          htmlFor={id}
          className="block text-xs font-semibold text-slate-700"
        >
          {label} {required && <span className="text-red-600">*</span>}
        </label>
        {!isQuickAdding && (
          <button
            type="button"
            onClick={() => handleOpenQuickAdd('')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-blue-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Thêm nhanh máy mới</span>
          </button>
        )}
      </div>

      {/* Combobox Trigger Button */}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={`${id}-listbox`}
        aria-labelledby={`${id}-label`}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            if (!isOpen) {
              e.preventDefault();
              setIsOpen(true);
            }
          } else if (e.key === 'Escape' && isOpen) {
            e.preventDefault();
            setIsOpen(false);
          }
        }}
        className={`w-full min-h-[42px] px-3 py-2 text-left text-sm bg-white border rounded-lg flex items-center justify-between gap-2 transition-all cursor-pointer focus:outline-none focus:ring-2 ${
          error
            ? 'border-red-400 focus:ring-red-500/20 focus:border-red-500'
            : isOpen
            ? 'border-[#2563EB] ring-2 ring-blue-600/20'
            : 'border-slate-300 hover:border-slate-400 focus:ring-blue-600/20 focus:border-blue-600'
        }`}
      >
        <div className="min-w-0 flex-1 flex items-center gap-2">
          {selectedMachine ? (
            <>
              <span className="px-1.5 py-0.5 text-[11px] font-mono font-bold bg-slate-100 text-slate-800 border border-slate-200 rounded shrink-0">
                {selectedMachine.code}
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {selectedMachine.name}
              </span>
              {selectedBadge && (
                <span
                  className={`hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-semibold border rounded shrink-0 ${selectedBadge.className}`}
                >
                  {selectedBadge.label}
                </span>
              )}
            </>
          ) : showLegacyOption ? (
            <span className="font-medium text-slate-800 truncate">
              {legacyFallbackName}{' '}
              <span className="text-xs text-slate-400 font-normal">
                (Chưa gán mã danh mục)
              </span>
            </span>
          ) : (
            <span className="text-slate-400 truncate">
              -- Chọn máy / dự án từ danh mục --
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedMachine && pinnedSet.has(selectedMachine.id) && (
            <Star
              className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0"
              aria-hidden="true"
            />
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${
              isOpen ? 'rotate-180 text-[#2563EB]' : ''
            }`}
            aria-hidden="true"
          />
        </div>
      </button>

      {/* Searchable Grouped Dropdown Popover */}
      {isOpen && (
        <div
          id={`${id}-listbox`}
          role="listbox"
          aria-label={`Danh sách ${label}`}
          className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
        >
          {/* Sticky Instant Search Header */}
          <div className="p-2.5 border-b border-slate-200 bg-slate-50/90">
            <div className="relative flex items-center">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHighlightedIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
                aria-label="Tìm kiếm mã máy hoặc tên dự án"
                placeholder="Gõ mã máy hoặc tên dự án để tìm nhanh..."
                className="w-full h-9 pl-9 pr-8 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setHighlightedIndex(0);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {!required && (selectedMachine || showLegacyOption) && !searchQuery && (
              <div className="mt-1.5 flex items-center justify-between text-[11px]">
                <span className="text-slate-500">
                  Mẹo: Bấm biểu tượng ★ để ghim máy hay dùng lên đầu
                </span>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="text-slate-500 hover:text-red-600 font-medium cursor-pointer"
                >
                  Bỏ chọn máy
                </button>
              </div>
            )}
          </div>

          {/* Scrollable Grouped Options */}
          <div ref={listRef} className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {groupedOptions.length === 0 ? (
              <div className="px-4 py-6 text-center space-y-2.5">
                <p className="text-xs text-slate-500">
                  {searchQuery.trim()
                    ? `Không tìm thấy máy / dự án phù hợp với "${searchQuery.trim()}".`
                    : 'Chưa có máy / dự án nào trong danh mục.'}
                </p>
                <button
                  type="button"
                  onClick={() => handleOpenQuickAdd(searchQuery.trim())}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {searchQuery.trim()
                      ? `Thêm nhanh "${searchQuery.trim()}"`
                      : 'Thêm nhanh máy mới'}
                  </span>
                </button>
              </div>
            ) : (
              groupedOptions.map((group) => (
                <div key={group.id} className="py-1">
                  <div className="px-3 py-1.5 flex items-center justify-between gap-2 bg-slate-50/80 sticky top-0 z-10">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      {renderGroupIcon(group.id)}
                      <span>{group.label}</span>
                    </div>
                    <span className="text-[10px] font-mono font-semibold text-slate-400">
                      {group.machines.length}
                    </span>
                  </div>

                  <div className="py-0.5">
                    {group.machines.map((machine) => {
                      runningFlatIndex += 1;
                      const currentFlatIdx = runningFlatIndex;
                      const isSelected = selectedMachine?.id === machine.id;
                      const isPinned = pinnedSet.has(machine.id);
                      const isHighlighted = highlightedIndex === currentFlatIdx;
                      const badge = getCompactStatusBadge(machine.status);

                      return (
                        <div
                          key={`${group.id}-${machine.id}`}
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setHighlightedIndex(currentFlatIdx)}
                          className={`flex items-center gap-1.5 px-2 py-1 mx-1 rounded-lg transition-colors ${
                            isSelected
                              ? 'bg-blue-50/90 dark:bg-blue-950/50'
                              : isHighlighted
                              ? 'bg-slate-100/90 dark:bg-slate-800/80'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectMachine(machine)}
                            className="flex-1 min-w-0 flex items-center gap-2 py-1 px-1 text-left cursor-pointer"
                          >
                            <span
                              className={`px-1.5 py-0.5 text-[11px] font-mono font-bold border rounded shrink-0 ${
                                isSelected
                                  ? 'bg-[#143A66] text-white border-[#143A66]'
                                  : 'bg-slate-100 text-slate-800 border-slate-200'
                              }`}
                            >
                              {machine.code}
                            </span>

                            <span
                              className={`text-xs sm:text-[13px] truncate flex-1 ${
                                isSelected
                                  ? 'font-bold text-[#143A66]'
                                  : 'font-medium text-slate-800'
                              }`}
                              title={`${machine.code} — ${machine.name}`}
                            >
                              {machine.name}
                            </span>

                            <span
                              className={`hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-semibold border rounded whitespace-nowrap shrink-0 ${badge.className}`}
                            >
                              {badge.label}
                            </span>

                            {isSelected && (
                              <Check
                                className="w-3.5 h-3.5 text-[#2563EB] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleTogglePin(machine.id);
                            }}
                            aria-label={
                              isPinned
                                ? `Bỏ ghim ${machine.name}`
                                : `Ghim ${machine.name} lên đầu danh sách`
                            }
                            aria-pressed={isPinned}
                            title={
                              isPinned
                                ? 'Bỏ ghim khỏi đầu danh sách'
                                : 'Ghim lên đầu danh sách (★ Đã ghim)'
                            }
                            className={`p-1.5 rounded-md transition-colors shrink-0 cursor-pointer ${
                              isPinned
                                ? 'text-amber-500 hover:bg-amber-50'
                                : 'text-slate-300 hover:text-amber-500 hover:bg-amber-50/70'
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                isPinned ? 'fill-amber-400' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Subtle Footer Hint */}
          {groupedOptions.length > 0 && (
            <div className="px-3 py-1.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Hiển thị {flatMachines.length}/{selectableMachines.length}{' '}
                máy/dự án
                {hiddenExcludedCount > 0
                  ? ` (đã ẩn ${hiddenExcludedCount} dự án Huỷ bỏ)`
                  : ''}
              </span>
              <span className="hidden sm:inline">
                Bấm ★ để ghim máy dùng thường xuyên
              </span>
            </div>
          )}
        </div>
      )}

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

      {isQuickAdding && (
        <div className="mt-2.5 p-3.5 bg-slate-50 border border-blue-200 rounded-lg space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800">
              Thêm nhanh vào Danh mục Máy / Dự án
            </span>
            <button
              type="button"
              onClick={() => setIsQuickAdding(false)}
              aria-label="Đóng thêm nhanh máy"
              className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              aria-label="Mã máy mới"
              placeholder="Mã máy (VD: EOL-02)"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              className="h-9 px-2.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <input
              type="text"
              aria-label="Tên máy / dự án mới"
              placeholder="Tên máy / cụm máy..."
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setQuickError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleConfirmQuickAdd();
                }
              }}
              className="sm:col-span-2 h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            <select
              aria-label="Trạng thái máy mới"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as MachineStatus)}
              className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              {MACHINE_STATUSES.filter((st) => !excludedSet.has(st)).map(
                (st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                )
              )}
            </select>
          </div>

          {quickError && <p className="text-xs text-red-600">{quickError}</p>}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsQuickAdding(false)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleConfirmQuickAdd}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] rounded-md hover:bg-blue-700 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lưu & chọn máy</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
