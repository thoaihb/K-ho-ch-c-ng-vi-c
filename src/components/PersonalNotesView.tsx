import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardList,
  Copy,
  Database,
  Lock,
  Palette,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  PERSONAL_NOTES_SETUP_SQL,
  filterPersonalNotes,
  loadPersonalNoteDraftFromStorage,
  savePersonalNoteDraftToStorage,
  splitPinnedAndOtherNotes,
} from '../services/personalNotesSync';
import { AuditLogErrorState } from '../services/supabaseSync';
import {
  PERSONAL_NOTE_COLORS,
  PERSONAL_NOTE_LABELS,
  PersonalNote,
  PersonalNoteColor,
  PersonalNoteFilter,
  PersonalNoteInput,
  PersonalNoteLabel,
  getPersonalNoteColorMeta,
} from '../types/personalNote';
import { MachineProject, TeamMember } from '../types/workplan';
import { formatDisplayDateTime } from '../utils/dateFormat';

interface PersonalNotesViewProps {
  notes: PersonalNote[];
  machines: MachineProject[];
  currentUser: TeamMember;
  isSupabaseConnected: boolean;
  isLoading: boolean;
  isSaving: boolean;
  error: AuditLogErrorState | null;
  canConvertToTask: boolean;
  onDismissError: () => void;
  onRefresh: () => void;
  onCreateNote: (input: PersonalNoteInput) => Promise<PersonalNote | null>;
  onUpdateNote: (
    noteId: string,
    patch: Partial<PersonalNoteInput>
  ) => Promise<PersonalNote | null>;
  onDeleteNote: (noteId: string) => Promise<boolean>;
  onConvertToTask: (note: PersonalNote) => void;
}

const INITIAL_FILTER: PersonalNoteFilter = {
  search: '',
  label: 'all',
  machineId: 'all',
};

function copyTextFallback(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => legacyCopy(text));
  }
  return Promise.resolve(legacyCopy(text));
}

function legacyCopy(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function PersonalNotesView({
  notes,
  machines,
  currentUser,
  isSupabaseConnected,
  isLoading,
  isSaving,
  error,
  canConvertToTask,
  onDismissError,
  onRefresh,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onConvertToTask,
}: PersonalNotesViewProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [label, setLabel] = useState<PersonalNoteLabel>('Bản nháp');
  const [color, setColor] = useState<PersonalNoteColor>('default');
  const [machineId, setMachineId] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isComposerExpanded, setIsComposerExpanded] = useState(true);
  const [draftSavedHint, setDraftSavedHint] = useState<string | null>(null);

  const [filter, setFilter] = useState<PersonalNoteFilter>(INITIAL_FILTER);

  const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);
  const [colorPopoverNoteId, setColorPopoverNoteId] = useState<string | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [editingNote, setEditingNote] = useState<PersonalNote | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editLabel, setEditLabel] = useState<PersonalNoteLabel>('Bản nháp');
  const [editColor, setEditColor] = useState<PersonalNoteColor>('default');
  const [editMachineId, setEditMachineId] = useState('');
  const [editIsPinned, setEditIsPinned] = useState(false);
  const [editAutoSaveHint, setEditAutoSaveHint] = useState<string | null>(null);

  const [copiedSql, setCopiedSql] = useState(false);
  const [showSqlPreview, setShowSqlPreview] = useState(false);

  const draftReadyRef = useRef(false);

  // Restore per-user composer draft when switching users
  useEffect(() => {
    draftReadyRef.current = false;
    const saved = loadPersonalNoteDraftFromStorage(
      window.localStorage,
      currentUser.id
    );
    if (saved) {
      setTitle(saved.title ?? '');
      setContent(saved.content ?? '');
      setLabel(saved.label ?? 'Bản nháp');
      setColor(saved.color ?? 'default');
      setMachineId(saved.machineId ?? '');
      setIsPinned(Boolean(saved.isPinned));
      setIsComposerExpanded(true);
      setDraftSavedHint('Đã khôi phục bản nháp chưa lưu');
    } else {
      setTitle('');
      setContent('');
      setLabel('Bản nháp');
      setColor('default');
      setMachineId('');
      setIsPinned(false);
      setDraftSavedHint(null);
    }
    setEditingNote(null);
    setConfirmDeleteId(null);
    setColorPopoverNoteId(null);
    setFilter(INITIAL_FILTER);
    draftReadyRef.current = true;
  }, [currentUser.id]);

  // Debounced auto-save for composer draft (scoped per userId)
  useEffect(() => {
    if (!draftReadyRef.current) return;
    const selectedMachine = machines.find((m) => m.id === machineId);
    const timer = window.setTimeout(() => {
      savePersonalNoteDraftToStorage(window.localStorage, currentUser.id, {
        title,
        content,
        label,
        color,
        machineId,
        machineName: selectedMachine?.name ?? '',
        isPinned,
      });
      if (title.trim() || content.trim()) {
        setDraftSavedHint('Đã tự động lưu nháp');
      } else {
        setDraftSavedHint(null);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [title, content, label, color, machineId, isPinned, currentUser.id, machines]);

  // Close color popover when clicking outside
  useEffect(() => {
    if (!colorPopoverNoteId) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-color-popover-root="true"]')) return;
      setColorPopoverNoteId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setColorPopoverNoteId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [colorPopoverNoteId]);

  const machineMap = useMemo(
    () => new Map(machines.map((m) => [m.id, m])),
    [machines]
  );

  const filteredNotes = useMemo(
    () => filterPersonalNotes(notes, filter),
    [notes, filter]
  );

  const { pinned, others } = useMemo(
    () => splitPinnedAndOtherNotes(filteredNotes),
    [filteredNotes]
  );

  const totalPinnedCount = useMemo(
    () => notes.filter((n) => n.isPinned).length,
    [notes]
  );

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    const selectedMachine = machineId ? machineMap.get(machineId) : undefined;
    const created = await onCreateNote({
      title: title.trim(),
      content: content.trimEnd(),
      label,
      color,
      machineId: selectedMachine?.id,
      machineName: selectedMachine?.name,
      isPinned,
    });
    if (created) {
      setTitle('');
      setContent('');
      setLabel('Bản nháp');
      setColor('default');
      setMachineId('');
      setIsPinned(false);
      setDraftSavedHint(null);
      savePersonalNoteDraftToStorage(window.localStorage, currentUser.id, null);
    }
  };

  const openEditModal = (note: PersonalNote) => {
    setEditingNote(note);
    setEditTitle(note.title);
    setEditContent(note.content);
    setEditLabel(note.label);
    setEditColor(note.color);
    setEditMachineId(note.machineId ?? '');
    setEditIsPinned(note.isPinned);
    setEditAutoSaveHint(null);
    setColorPopoverNoteId(null);
    setConfirmDeleteId(null);
  };

  // Debounced auto-save when editing an existing note inside Edit modal
  useEffect(() => {
    if (!editingNote) return;
    const matchedMachine = editMachineId
      ? machineMap.get(editMachineId)
      : undefined;
    const hasChanged =
      editTitle !== editingNote.title ||
      editContent !== editingNote.content ||
      editLabel !== editingNote.label ||
      editColor !== editingNote.color ||
      (editMachineId || '') !== (editingNote.machineId || '') ||
      editIsPinned !== editingNote.isPinned;

    if (!hasChanged) return;
    if (!editTitle.trim() && !editContent.trim()) return;

    const timer = window.setTimeout(() => {
      void onUpdateNote(editingNote.id, {
        title: editTitle.trim(),
        content: editContent,
        label: editLabel,
        color: editColor,
        machineId: matchedMachine?.id ?? '',
        machineName: matchedMachine?.name ?? '',
        isPinned: editIsPinned,
      }).then((updated) => {
        if (updated) {
          setEditingNote(updated);
          setEditAutoSaveHint('Đã tự động lưu');
        }
      });
    }, 900);

    return () => window.clearTimeout(timer);
  }, [
    editingNote,
    editTitle,
    editContent,
    editLabel,
    editColor,
    editMachineId,
    editIsPinned,
    machineMap,
    onUpdateNote,
  ]);

  const handleSaveEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingNote) return;
    if (!editTitle.trim() && !editContent.trim()) return;
    const matchedMachine = editMachineId
      ? machineMap.get(editMachineId)
      : undefined;
    const updated = await onUpdateNote(editingNote.id, {
      title: editTitle.trim(),
      content: editContent.trimEnd(),
      label: editLabel,
      color: editColor,
      machineId: matchedMachine?.id ?? '',
      machineName: matchedMachine?.name ?? '',
      isPinned: editIsPinned,
    });
    if (updated) {
      setEditingNote(null);
    }
  };

  const handleCopyNote = async (note: PersonalNote) => {
    const text = [note.title.trim(), note.content.trim()]
      .filter(Boolean)
      .join('\n\n');
    const ok = await copyTextFallback(text || note.label);
    if (ok) {
      setCopiedNoteId(note.id);
      window.setTimeout(() => {
        setCopiedNoteId((prev) => (prev === note.id ? null : prev));
      }, 1800);
    }
  };

  const handleCopySql = async () => {
    const ok = await copyTextFallback(PERSONAL_NOTES_SETUP_SQL);
    if (ok) {
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2200);
    }
  };

  const composerColorMeta = getPersonalNoteColorMeta(color);
  const hasActiveFilter =
    filter.search.trim() !== '' ||
    filter.label !== 'all' ||
    filter.machineId !== 'all';

  const renderNoteCard = (note: PersonalNote) => {
    const colorMeta = getPersonalNoteColorMeta(note.color);
    const linkedMachine = note.machineId
      ? machineMap.get(note.machineId)
      : undefined;
    const machineLabel = linkedMachine
      ? `${linkedMachine.code} · ${linkedMachine.name}`
      : note.machineName;
    const isCopied = copiedNoteId === note.id;
    const isColorMenuOpen = colorPopoverNoteId === note.id;
    const isConfirmingDelete = confirmDeleteId === note.id;

    return (
      <article
        key={note.id}
        data-testid={`personal-note-card-${note.id}`}
        className={`rounded-xl border transition-all flex flex-col justify-between shadow-2xs hover:shadow-sm ${colorMeta.cardClass}`}
      >
        <div className="p-3.5 sm:p-4 space-y-2.5 flex-1 min-w-0">
          {/* Top metadata row: Label + Pin toggle */}
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-900/5 dark:bg-white/10 text-slate-700 dark:text-slate-200 truncate">
              {note.label}
            </span>

            <button
              type="button"
              onClick={() =>
                void onUpdateNote(note.id, { isPinned: !note.isPinned })
              }
              aria-label={note.isPinned ? 'Bỏ ghim ghi chú' : 'Ghim ghi chú'}
              title={note.isPinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                note.isPinned
                  ? 'text-amber-600 dark:text-amber-400 bg-amber-500/15'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10'
              }`}
            >
              <Pin
                className={`w-3.5 h-3.5 ${note.isPinned ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Clickable body to open editor */}
          <div
            onClick={() => openEditModal(note)}
            className="cursor-pointer space-y-1.5 min-w-0"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openEditModal(note);
              }
            }}
          >
            {note.title.trim() && (
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
                {note.title}
              </h3>
            )}
            {note.content.trim() && (
              <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed max-h-52 overflow-y-auto">
                {note.content}
              </p>
            )}
          </div>

          {/* Optional Machine link + Timestamp */}
          <div className="pt-1 space-y-1.5">
            {machineLabel && (
              <div className="inline-flex items-center gap-1.5 max-w-full px-2 py-0.5 rounded-md bg-slate-900/5 dark:bg-white/10 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                <Boxes className="w-3 h-3 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span className="truncate">{machineLabel}</span>
              </div>
            )}
            <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Cập nhật: {formatDisplayDateTime(note.updatedAt || note.createdAt)}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div
          className={`px-3 py-2 border-t ${colorMeta.footerBorderClass} flex flex-wrap items-center justify-between gap-1.5`}
        >
          {isConfirmingDelete ? (
            <div className="w-full flex items-center justify-between gap-2 py-0.5">
              <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                Xóa ghi chú này?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 rounded cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteId(null);
                    void onDeleteNote(note.id);
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
                >
                  Xóa
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-0.5 relative" data-color-popover-root="true">
                <button
                  type="button"
                  onClick={() =>
                    setColorPopoverNoteId((prev) =>
                      prev === note.id ? null : note.id
                    )
                  }
                  aria-label="Đổi màu thẻ"
                  title="Đổi màu thẻ"
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {isColorMenuOpen && (
                  <div
                    role="dialog"
                    aria-label="Chọn màu nền thẻ"
                    className="absolute left-0 bottom-9 z-30 flex items-center gap-1.5 p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg"
                  >
                    {PERSONAL_NOTE_COLORS.map((swatch) => {
                      const active = note.color === swatch.id;
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          title={swatch.label}
                          aria-label={`Chọn màu ${swatch.label}`}
                          onClick={() => {
                            setColorPopoverNoteId(null);
                            void onUpdateNote(note.id, { color: swatch.id });
                          }}
                          className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${swatch.swatchClass} ${
                            active ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                          }`}
                        >
                          {active && (
                            <Check
                              className="w-3 h-3 text-slate-800 dark:text-white"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyNote(note)}
                  aria-label="Sao chép nội dung"
                  title="Sao chép nội dung"
                  className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                    isCopied
                      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15'
                      : 'text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10'
                  }`}
                >
                  {isCopied ? (
                    <>
                      <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => openEditModal(note)}
                  aria-label="Chỉnh sửa ghi chú"
                  title="Chỉnh sửa"
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(note.id)}
                  aria-label="Xóa ghi chú"
                  title="Xóa"
                  className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                disabled={!canConvertToTask}
                onClick={() => onConvertToTask(note)}
                title={
                  canConvertToTask
                    ? 'Chuyển ghi chú này thành công việc trong Kế hoạch công việc'
                    : 'Bạn chưa được cấp quyền thêm công việc'
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-600/10 hover:bg-blue-600/20 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors whitespace-nowrap"
              >
                <ClipboardList className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Chuyển thành công việc</span>
              </button>
            </>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4">
      {/* Privacy & Sync Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Sổ tay riêng tư của {currentUser.name}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Dữ liệu tách biệt tuyệt đối theo tài khoản (@{currentUser.username}) ·{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {notes.length}
              </span>{' '}
              ghi chú (
              <span className="font-mono tabular-nums">{totalPinnedCount}</span>{' '}
              đã ghim)
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer disabled:opacity-50 transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isSupabaseConnected ? 'Đồng bộ lại' : 'Làm mới'}</span>
          </button>
        </div>
      </section>

      {/* Supabase Setup / Error Notice */}
      {error && (
        <div
          role="alert"
          className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-4 text-xs text-amber-950 dark:text-amber-200 space-y-2.5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Database className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5 min-w-0">
                <div className="font-bold">
                  Chưa thể đồng bộ bảng personal_notes trên Supabase (đang lưu cục bộ riêng theo tài khoản)
                </div>
                <p className="text-amber-800 dark:text-amber-300 break-words">
                  {error.summary}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {error.needsSqlSetup && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopySql()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg cursor-pointer"
                  >
                    {copiedSql ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Đã chép SQL</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sao chép lệnh SQL</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSqlPreview((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-amber-100 dark:bg-amber-900/60 hover:bg-amber-200 text-amber-900 dark:text-amber-100 rounded-lg cursor-pointer"
                  >
                    <span>{showSqlPreview ? 'Ẩn SQL' : 'Xem SQL'}</span>
                    {showSqlPreview ? (
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Đóng thông báo lỗi"
                className="p-1 text-amber-700 dark:text-amber-300 hover:bg-amber-200/50 rounded cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {error.needsSqlSetup && showSqlPreview && (
            <div className="space-y-1.5">
              <p className="text-[11px]">
                Chạy đoạn SQL sau trong <strong>Supabase → SQL Editor → Run</strong> để khởi tạo bảng <code>personal_notes</code>:
              </p>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-56">
                {PERSONAL_NOTES_SETUP_SQL}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Keep-style Quick Note Composer */}
      <section
        className={`rounded-xl border transition-colors shadow-2xs ${composerColorMeta.cardClass}`}
      >
        <form onSubmit={handleCreateSubmit} className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <StickyNote
                className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Tạo ghi chú / bản nháp mới
              </span>
              {draftSavedHint && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                  · {draftSavedHint}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsPinned((prev) => !prev)}
                aria-pressed={isPinned}
                title={isPinned ? 'Bỏ ghim khi lưu' : 'Ghim ghi chú lên đầu'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                  isPinned
                    ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-900/5 dark:hover:bg-white/10'
                }`}
              >
                <Pin
                  className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span>{isPinned ? 'Sẽ ghim' : 'Ghim'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsComposerExpanded((prev) => !prev)}
                aria-label={isComposerExpanded ? 'Thu gọn khung tạo' : 'Mở rộng khung tạo'}
                className="p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg cursor-pointer"
              >
                {isComposerExpanded ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <input
            type="text"
            aria-label="Tiêu đề ghi chú"
            placeholder="Tiêu đề (ví dụ: Thông số cảm biến máy dán tem, Việc cần kiểm tra sáng mai...)"
            value={title}
            onFocus={() => setIsComposerExpanded(true)}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full h-9 px-3 text-sm font-semibold bg-white/80 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />

          {isComposerExpanded && (
            <>
              <textarea
                rows={3}
                aria-label="Nội dung ghi chú"
                placeholder="Nhập nội dung nhiều dòng, thông số PLC/I-O, bản nháp báo cáo hoặc danh sách việc cần nhớ..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="w-full p-3 text-sm bg-white/80 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    aria-label="Nhãn phân loại"
                    value={label}
                    onChange={(e) =>
                      setLabel(e.target.value as PersonalNoteLabel)
                    }
                    className="h-9 px-2.5 text-xs font-medium bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                  >
                    {PERSONAL_NOTE_LABELS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Gắn Máy / Dự án (tùy chọn)"
                    value={machineId}
                    onChange={(e) => setMachineId(e.target.value)}
                    className="h-9 px-2.5 text-xs font-medium bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 max-w-[240px]"
                  >
                    <option value="">-- Gắn Máy / Dự án (tùy chọn) --</option>
                    {machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} - {m.name}
                      </option>
                    ))}
                  </select>

                  <div
                    className="flex items-center gap-1.5 pl-1"
                    role="group"
                    aria-label="Chọn màu nền thẻ"
                  >
                    {PERSONAL_NOTE_COLORS.map((swatch) => {
                      const active = color === swatch.id;
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          onClick={() => setColor(swatch.id)}
                          title={swatch.label}
                          aria-label={`Màu ${swatch.label}`}
                          className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${swatch.swatchClass} ${
                            active ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                          }`}
                        >
                          {active && (
                            <Check
                              className="w-3 h-3 text-slate-800 dark:text-white"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  {(title.trim() || content.trim()) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTitle('');
                        setContent('');
                        setLabel('Bản nháp');
                        setColor('default');
                        setMachineId('');
                        setIsPinned(false);
                        setDraftSavedHint(null);
                        savePersonalNoteDraftToStorage(
                          window.localStorage,
                          currentUser.id,
                          null
                        );
                      }}
                      className="h-9 px-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 rounded-lg cursor-pointer"
                    >
                      Xóa nháp
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={isSaving || (!title.trim() && !content.trim())}
                    className="btn-accent h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold rounded-lg shadow-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{isSaving ? 'Đang lưu...' : 'Lưu ghi chú'}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </form>
      </section>

      {/* Search & Filter Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-6 relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm kiếm ghi chú"
              placeholder="Tìm nhanh theo tiêu đề, nội dung hoặc tên máy..."
              value={filter.search}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, search: e.target.value }))
              }
              className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Lọc theo Máy / Dự án"
              value={filter.machineId}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, machineId: e.target.value }))
              }
              className="w-full h-9 px-3 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
            >
              <option value="all">Tất cả Máy / Dự án</option>
              <option value="none">Ghi chú chung (không gắn máy)</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} - {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex items-center justify-end gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => setFilter(INITIAL_FILTER)}
                className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Đặt lại</span>
              </button>
            )}
          </div>
        </div>

        {/* Label Filter Tabs */}
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Lọc theo nhãn phân loại"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter.label === 'all'}
            onClick={() => setFilter((prev) => ({ ...prev, label: 'all' }))}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              filter.label === 'all'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            Tất cả ({notes.length})
          </button>

          {PERSONAL_NOTE_LABELS.map((itemLabel) => {
            const count = notes.filter((n) => n.label === itemLabel).length;
            const active = filter.label === itemLabel;
            return (
              <button
                key={itemLabel}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() =>
                  setFilter((prev) => ({ ...prev, label: itemLabel }))
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {itemLabel} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* Loading Skeleton */}
      {isLoading && notes.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 animate-pulse space-y-3"
            >
              <div className="h-4 w-20 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-14 w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
            </div>
          ))}
        </div>
      ) : filteredNotes.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
            <StickyNote className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {hasActiveFilter
                ? 'Không tìm thấy ghi chú phù hợp'
                : 'Chưa có ghi chú cá nhân nào'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {hasActiveFilter
                ? 'Thử thay đổi từ khóa tìm kiếm, nhãn phân loại hoặc bỏ chọn máy đang lọc.'
                : 'Ghi nhanh thông số máy, ý tưởng cải tiến, việc cần nhớ hoặc bản nháp báo cáo ở khung phía trên.'}
            </p>
          </div>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => setFilter(INITIAL_FILTER)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xem tất cả ghi chú</span>
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {/* Pinned section */}
          {pinned.length > 0 && (
            <section className="space-y-2.5" aria-label="Ghi chú đã ghim">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-0.5">
                <Pin className="w-3.5 h-3.5 text-amber-600 fill-current" aria-hidden="true" />
                <span>Đã ghim ({pinned.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 items-start">
                {pinned.map(renderNoteCard)}
              </div>
            </section>
          )}

          {/* Other notes section */}
          {others.length > 0 && (
            <section className="space-y-2.5" aria-label="Ghi chú khác">
              {pinned.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-0.5">
                  <StickyNote className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Ghi chú khác ({others.length})</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 items-start">
                {others.map(renderNoteCard)}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Edit Note Modal */}
      {editingNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-note-modal-title"
        >
          <div
            className={`border rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl ${
              getPersonalNoteColorMeta(editColor).cardClass
            }`}
          >
            <div className="px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <h2
                  id="edit-note-modal-title"
                  className="text-sm font-bold text-slate-900 dark:text-slate-100"
                >
                  Chỉnh sửa ghi chú
                </h2>
                {editAutoSaveHint && (
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    · {editAutoSaveHint}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEditIsPinned((prev) => !prev)}
                  title={editIsPinned ? 'Bỏ ghim' : 'Ghim ghi chú'}
                  className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
                    editIsPinned
                      ? 'text-amber-600 bg-amber-500/20'
                      : 'text-slate-500 hover:bg-slate-900/5'
                  }`}
                >
                  <Pin
                    className={`w-4 h-4 ${editIsPinned ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingNote(null)}
                  aria-label="Đóng chỉnh sửa ghi chú"
                  className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSaveEditSubmit}
              className="p-5 overflow-y-auto space-y-3.5"
            >
              <input
                type="text"
                aria-label="Tiêu đề ghi chú"
                placeholder="Tiêu đề ghi chú..."
                value={editTitle}
                onChange={(e) => {
                  setEditTitle(e.target.value);
                  setEditAutoSaveHint(null);
                }}
                className="w-full h-10 px-3 text-sm font-semibold bg-white/90 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />

              <textarea
                rows={7}
                aria-label="Nội dung ghi chú"
                placeholder="Nội dung chi tiết..."
                value={editContent}
                onChange={(e) => {
                  setEditContent(e.target.value);
                  setEditAutoSaveHint(null);
                }}
                className="w-full p-3 text-sm bg-white/90 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Nhãn phân loại
                  </label>
                  <select
                    value={editLabel}
                    onChange={(e) => {
                      setEditLabel(e.target.value as PersonalNoteLabel);
                      setEditAutoSaveHint(null);
                    }}
                    className="w-full h-9 px-2.5 text-xs bg-white/90 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                  >
                    {PERSONAL_NOTE_LABELS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Máy / Dự án liên quan
                  </label>
                  <select
                    value={editMachineId}
                    onChange={(e) => {
                      setEditMachineId(e.target.value);
                      setEditAutoSaveHint(null);
                    }}
                    className="w-full h-9 px-2.5 text-xs bg-white/90 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                  >
                    <option value="">-- Không gắn máy --</option>
                    {machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} - {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mr-1">
                    Màu thẻ:
                  </span>
                  {PERSONAL_NOTE_COLORS.map((swatch) => {
                    const active = editColor === swatch.id;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        onClick={() => {
                          setEditColor(swatch.id);
                          setEditAutoSaveHint(null);
                        }}
                        title={swatch.label}
                        aria-label={`Chọn màu ${swatch.label}`}
                        className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-transform hover:scale-110 ${swatch.swatchClass} ${
                          active ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                        }`}
                      >
                        {active && (
                          <Check
                            className="w-3 h-3 text-slate-800 dark:text-white"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={!canConvertToTask}
                  onClick={() => {
                    const matchedMachine = editMachineId
                      ? machineMap.get(editMachineId)
                      : undefined;
                    const draftNote: PersonalNote = {
                      ...editingNote,
                      title: editTitle.trim(),
                      content: editContent.trimEnd(),
                      label: editLabel,
                      color: editColor,
                      machineId: matchedMachine?.id,
                      machineName: matchedMachine?.name,
                      isPinned: editIsPinned,
                    };
                    setEditingNote(null);
                    onConvertToTask(draftNote);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-600/10 hover:bg-blue-600/20 rounded-lg cursor-pointer disabled:opacity-45"
                >
                  <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Chuyển thành công việc</span>
                </button>
              </div>

              <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingNote(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white/90 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={isSaving || (!editTitle.trim() && !editContent.trim())}
                  className="btn-accent px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? 'Đang lưu...' : 'Lưu ghi chú'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
