import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Star, X } from 'lucide-react';
import { MachineProject } from '../../types/workplan';
import { matchesMachineSearchQuery } from '../../utils/machineSelector';
import { getProductionLineBadgeClass } from '../../utils/machines';

interface SmartProjectSelectorProps {
  machines: MachineProject[];
  selectedId: string; // 'all' or machine.id
  pinnedIds: string[];
  onChange: (projectId: string) => void;
  onTogglePin: (machineId: string) => void;
}

export function SmartProjectSelector({
  machines,
  selectedId,
  pinnedIds,
  onChange,
  onTogglePin,
}: SmartProjectSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const selectedMachine = useMemo(
    () => (selectedId === 'all' ? null : machines.find((m) => m.id === selectedId) ?? null),
    [machines, selectedId]
  );

  useEffect(() => {
    if (!isOpen) return;
    window.setTimeout(() => inputRef.current?.focus(), 20);
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const { pinnedList, otherList } = useMemo(() => {
    const trimmed = query.trim();
    const matched = trimmed
      ? machines.filter((m) => matchesMachineSearchQuery(m, trimmed))
      : machines;

    const pinned: MachineProject[] = [];
    const others: MachineProject[] = [];

    for (const m of matched) {
      if (pinnedSet.has(m.id)) pinned.push(m);
      else others.push(m);
    }

    const sortByCode = (a: MachineProject, b: MachineProject) => {
      const rank = (s: MachineProject['status']) =>
        s === 'Đang triển khai' ? 0 : s === 'Chạy thử FAT/SAT' ? 1 : s === 'Đã bàn giao' ? 2 : 3;
      return rank(a.status) - rank(b.status) || a.code.localeCompare(b.code, 'vi');
    };
    pinned.sort(sortByCode);
    others.sort(sortByCode);
    return { pinnedList: pinned, otherList: others };
  }, [machines, pinnedSet, query]);

  const renderItem = (machine: MachineProject) => {
    const isSelected = selectedId === machine.id;
    const isPinned = pinnedSet.has(machine.id);
    return (
      <div
        key={machine.id}
        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
          isSelected
            ? 'bg-blue-50 text-blue-800 font-semibold'
            : 'text-slate-700 hover:bg-slate-50'
        }`}
        onClick={() => {
          onChange(machine.id);
          setIsOpen(false);
          setQuery('');
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin(machine.id);
          }}
          title={isPinned ? 'Bỏ ghim dự án' : 'Ghim dự án ưu tiên'}
          className={`p-0.5 rounded hover:bg-amber-50 shrink-0 cursor-pointer ${
            isPinned ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-amber-400' : ''}`} />
        </button>
        <span className="font-mono font-semibold text-slate-900 shrink-0">
          {machine.code}
        </span>
        <span className="truncate flex-1">{machine.name}</span>
        {machine.line && (
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full border font-semibold whitespace-nowrap shrink-0 ${getProductionLineBadgeClass(
              machine.line
            )}`}
          >
            {machine.line}
          </span>
        )}
        {machine.status === 'Huỷ bỏ' && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 shrink-0">
            Huỷ bỏ
          </span>
        )}
        {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="relative min-w-[240px] max-w-full sm:w-[300px]">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 cursor-pointer shadow-2xs"
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          {selectedMachine ? (
            <span className="truncate">
              {pinnedSet.has(selectedMachine.id) && (
                <Star className="w-3 h-3 text-amber-400 fill-amber-400 inline mr-1 -mt-0.5" />
              )}
              <strong className="font-mono">{selectedMachine.code}</strong> — {selectedMachine.name}
            </span>
          ) : (
            <span className="text-slate-600 font-medium">Tất cả Máy / Dự án ({machines.length})</span>
          )}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {selectedMachine && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('all');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('all');
                }
              }}
              className="p-0.5 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700"
              title="Xem tất cả dự án"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </span>
      </button>

      {isOpen && (
        <div className="absolute left-0 top-full mt-1.5 w-full min-w-[290px] sm:w-[360px] bg-white border border-slate-200 rounded-xl shadow-xl z-40 overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm theo mã máy, tên dự án hoặc LINE..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto p-1.5 space-y-1">
            <button
              type="button"
              onClick={() => {
                onChange('all');
                setIsOpen(false);
                setQuery('');
              }}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-colors ${
                selectedId === 'all'
                  ? 'bg-blue-50 text-blue-800 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>Tất cả Máy / Dự án ({machines.length})</span>
              {selectedId === 'all' && <Check className="w-3.5 h-3.5 text-blue-600" />}
            </button>

            {pinnedList.length > 0 && (
              <div className="pt-1">
                <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-600">
                  ★ Đã ghim ({pinnedList.length})
                </p>
                {pinnedList.map(renderItem)}
              </div>
            )}

            {otherList.length > 0 && (
              <div className="pt-1">
                <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {pinnedList.length > 0 ? 'Các dự án khác' : 'Danh sách Máy / Dự án'}
                </p>
                {otherList.map(renderItem)}
              </div>
            )}

            {pinnedList.length === 0 && otherList.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-400">
                Không tìm thấy Máy / Dự án phù hợp.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
