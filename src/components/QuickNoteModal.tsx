import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Boxes,
  Check,
  ClipboardCheck,
  ClipboardList,
  Copy,
  Lock,
  Pin,
  Plus,
  StickyNote,
  X,
} from 'lucide-react';
import {
  loadPersonalNoteDraftFromStorage,
  savePersonalNoteDraftToStorage,
  sortPersonalNotes,
} from '../services/personalNotesSync';
import {
  PERSONAL_NOTE_COLORS,
  PERSONAL_NOTE_LABELS,
  PersonalNote,
  PersonalNoteColor,
  PersonalNoteInput,
  PersonalNoteLabel,
  getPersonalNoteColorMeta,
} from '../types/personalNote';
import { MachineProject, TeamMember } from '../types/workplan';
import { formatDisplayDateTime } from '../utils/dateFormat';

interface QuickNoteModalProps {
  isOpen: boolean;
  notes: PersonalNote[];
  machines: MachineProject[];
  currentUser: TeamMember;
  isLoading: boolean;
  isSaving: boolean;
  canConvertToTask: boolean;
  onClose: () => void;
  onOpenFullNotes: () => void;
  onCreateNote: (input: PersonalNoteInput) => Promise<PersonalNote | null>;
  onTogglePin: (note: PersonalNote) => Promise<void>;
  onConvertToTask: (note: PersonalNote) => void;
}

export function QuickNoteModal({
  isOpen,
  notes,
  machines,
  currentUser,
  isLoading,
  isSaving,
  canConvertToTask,
  onClose,
  onOpenFullNotes,
  onCreateNote,
  onTogglePin,
  onConvertToTask,
}: QuickNoteModalProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [label, setLabel] = useState<PersonalNoteLabel>('Bản nháp');
  const [color, setColor] = useState<PersonalNoteColor>('yellow');
  const [machineId, setMachineId] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const draftLoadedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    draftLoadedRef.current = false;
    const draft = loadPersonalNoteDraftFromStorage(
      window.localStorage,
      currentUser.id
    );
    if (draft) {
      setTitle(draft.title ?? '');
      setContent(draft.content ?? '');
      setLabel(draft.label ?? 'Bản nháp');
      setColor(draft.color ?? 'yellow');
      setMachineId(draft.machineId ?? '');
      setIsPinned(Boolean(draft.isPinned));
    } else {
      setTitle('');
      setContent('');
      setLabel('Bản nháp');
      setColor('yellow');
      setMachineId('');
      setIsPinned(false);
    }
    draftLoadedRef.current = true;
  }, [isOpen, currentUser.id]);

  useEffect(() => {
    if (!isOpen || !draftLoadedRef.current) return;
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
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    title,
    content,
    label,
    color,
    machineId,
    isPinned,
    currentUser.id,
    machines,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const recentNotes = useMemo(
    () => sortPersonalNotes(notes).slice(0, 8),
    [notes]
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    const selectedMachine = machines.find((m) => m.id === machineId);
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
      setMachineId('');
      setIsPinned(false);
      savePersonalNoteDraftToStorage(window.localStorage, currentUser.id, null);
    }
  };

  const handleCopy = async (note: PersonalNote) => {
    const text = [note.title.trim(), note.content.trim()]
      .filter(Boolean)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text || note.label);
      setCopiedId(note.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === note.id ? null : prev));
      }, 1600);
    } catch {
      // ignore clipboard errors gracefully
    }
  };

  const activeColorMeta = getPersonalNoteColorMeta(color);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-note-drawer-title"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <StickyNote className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="quick-note-drawer-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                Ghi chú nhanh
              </h2>
              <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span className="truncate">Riêng tư · {currentUser.name}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng Ghi chú nhanh"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Quick Capture Form */}
          <form
            onSubmit={handleSubmit}
            className={`rounded-xl border p-3.5 space-y-2.5 ${activeColorMeta.cardClass}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Viết nhanh (tự động lưu nháp)
              </span>
              <button
                type="button"
                onClick={() => setIsPinned((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                  isPinned
                    ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                    : 'text-slate-500 hover:bg-slate-900/5'
                }`}
              >
                <Pin
                  className={`w-3 h-3 ${isPinned ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span>Ghim</span>
              </button>
            </div>

            <input
              type="text"
              aria-label="Tiêu đề ghi chú nhanh"
              placeholder="Tiêu đề ngắn..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-9 px-3 text-xs font-semibold bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:font-normal"
            />

            <textarea
              rows={3}
              aria-label="Nội dung ghi chú nhanh"
              placeholder="Ghi nhanh ý tưởng, thông số, việc cần nhớ..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full p-2.5 text-xs bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Nhãn ghi chú nhanh"
                value={label}
                onChange={(e) => setLabel(e.target.value as PersonalNoteLabel)}
                className="h-8 px-2 text-xs bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
              >
                {PERSONAL_NOTE_LABELS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                aria-label="Gắn Máy / Dự án"
                value={machineId}
                onChange={(e) => setMachineId(e.target.value)}
                className="h-8 px-2 text-xs bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
              >
                <option value="">-- Máy / Dự án --</option>
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} - {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                {PERSONAL_NOTE_COLORS.map((swatch) => {
                  const active = color === swatch.id;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      title={swatch.label}
                      aria-label={`Màu ${swatch.label}`}
                      onClick={() => setColor(swatch.id)}
                      className={`w-5 h-5 rounded-full border flex items-center justify-center cursor-pointer ${swatch.swatchClass} ${
                        active ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                      }`}
                    >
                      {active && (
                        <Check
                          className="w-2.5 h-2.5 text-slate-800 dark:text-white"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={isSaving || (!title.trim() && !content.trim())}
                className="btn-accent h-8 inline-flex items-center gap-1 px-3 text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSaving ? 'Đang lưu...' : 'Lưu ghi chú'}</span>
              </button>
            </div>
          </form>

          {/* Recent Notes List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Ghi chú gần đây ({notes.length})
              </h3>
              <button
                type="button"
                onClick={onOpenFullNotes}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <span>Mở toàn bộ sổ tay</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {isLoading && notes.length === 0 ? (
              <div className="space-y-2">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 animate-pulse"
                  />
                ))}
              </div>
            ) : recentNotes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Chưa có ghi chú nào. Hãy lưu ghi chú đầu tiên ở khung phía trên.
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentNotes.map((note) => {
                  const cardColor = getPersonalNoteColorMeta(note.color);
                  return (
                    <div
                      key={note.id}
                      className={`rounded-xl border p-3 space-y-2 ${cardColor.cardClass}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-900/5 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                          {note.label}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void onTogglePin(note)}
                            aria-label={note.isPinned ? 'Bỏ ghim' : 'Ghim'}
                            className={`p-1 rounded cursor-pointer ${
                              note.isPinned
                                ? 'text-amber-600'
                                : 'text-slate-400 hover:text-slate-700'
                            }`}
                          >
                            <Pin
                              className={`w-3.5 h-3.5 ${
                                note.isPinned ? 'fill-current' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopy(note)}
                            aria-label="Sao chép"
                            className="p-1 rounded text-slate-500 hover:text-slate-900 cursor-pointer"
                          >
                            {copiedId === note.id ? (
                              <ClipboardCheck
                                className="w-3.5 h-3.5 text-emerald-600"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      {note.title.trim() && (
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {note.title}
                        </div>
                      )}
                      {note.content.trim() && (
                        <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words line-clamp-4">
                          {note.content}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {note.machineName && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-700 dark:text-blue-300 truncate max-w-[160px]">
                              <Boxes className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{note.machineName}</span>
                            </span>
                          )}
                          <span className="text-[10px] font-mono tabular-nums text-slate-500">
                            {formatDisplayDateTime(note.updatedAt || note.createdAt)}
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={!canConvertToTask}
                          onClick={() => {
                            onClose();
                            onConvertToTask(note);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-600/10 hover:bg-blue-600/20 disabled:opacity-45 cursor-pointer"
                        >
                          <ClipboardList className="w-3 h-3" aria-hidden="true" />
                          <span>Tạo việc</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Drawer Footer */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={onOpenFullNotes}
            className="btn-accent inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
          >
            <span>Mở trang Ghi chú &amp; Bản nháp</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </aside>
    </div>
  );
}
