import {
  PERSONAL_NOTE_COLORS,
  PERSONAL_NOTE_LABELS,
  PersonalNote,
  PersonalNoteColor,
  PersonalNoteFilter,
  PersonalNoteInput,
  PersonalNoteLabel,
  TaskPrefillDraft,
} from '../types/personalNote';
import { MachineProject } from '../types/workplan';
import {
  extractSupabaseErrorInfo,
  formatSupabaseError,
  getSupabaseClient,
} from './supabaseClient';
import { AuditLogErrorState } from './supabaseSync';

export const PERSONAL_NOTES_SETUP_SQL = `-- Tạo bảng personal_notes lưu ghi chú & bản nháp riêng tư theo từng tài khoản
CREATE TABLE IF NOT EXISTS public.personal_notes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  label TEXT NOT NULL DEFAULT 'Bản nháp',
  color TEXT NOT NULL DEFAULT 'default',
  machine_id TEXT,
  machine_name TEXT,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bổ sung cột còn thiếu nếu bảng đã tồn tại từ trước
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS title TEXT DEFAULT '';
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS content TEXT DEFAULT '';
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS label TEXT DEFAULT 'Bản nháp';
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS color TEXT DEFAULT 'default';
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS machine_id TEXT;
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS machine_name TEXT;
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT false;
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.personal_notes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_personal_notes_user_pinned_updated
  ON public.personal_notes (user_id, is_pinned DESC, updated_at DESC);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE public.personal_notes TO anon, authenticated;

ALTER TABLE public.personal_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon full access on personal_notes" ON public.personal_notes;
CREATE POLICY "Allow anon full access on personal_notes"
  ON public.personal_notes
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';`;

export interface PersonalNoteRow {
  id: string;
  user_id: string;
  title?: string | null;
  content?: string | null;
  label?: string | null;
  color?: string | null;
  machine_id?: string | null;
  machine_name?: string | null;
  is_pinned?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
}

const PERSONAL_NOTE_SELECT_COLS =
  'id, user_id, title, content, label, color, machine_id, machine_name, is_pinned, created_at, updated_at';

export function normalizePersonalNoteLabel(raw?: unknown): PersonalNoteLabel {
  if (
    typeof raw === 'string' &&
    (PERSONAL_NOTE_LABELS as readonly string[]).includes(raw)
  ) {
    return raw as PersonalNoteLabel;
  }
  return 'Bản nháp';
}

export function normalizePersonalNoteColor(raw?: unknown): PersonalNoteColor {
  if (
    typeof raw === 'string' &&
    PERSONAL_NOTE_COLORS.some((item) => item.id === raw)
  ) {
    return raw as PersonalNoteColor;
  }
  return 'default';
}

export function createPersonalNoteId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `note-${crypto.randomUUID()}`;
  }
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function mapPersonalNoteFromRow(row: PersonalNoteRow): PersonalNote {
  const nowIso = new Date().toISOString();
  const createdAt =
    typeof row.created_at === 'string' && row.created_at.trim()
      ? row.created_at.trim()
      : nowIso;
  const updatedAt =
    typeof row.updated_at === 'string' && row.updated_at.trim()
      ? row.updated_at.trim()
      : createdAt;

  return {
    id: String(row.id),
    userId: String(row.user_id ?? '').trim(),
    title: typeof row.title === 'string' ? row.title : '',
    content: typeof row.content === 'string' ? row.content : '',
    label: normalizePersonalNoteLabel(row.label),
    color: normalizePersonalNoteColor(row.color),
    ...(typeof row.machine_id === 'string' && row.machine_id.trim()
      ? { machineId: row.machine_id.trim() }
      : {}),
    ...(typeof row.machine_name === 'string' && row.machine_name.trim()
      ? { machineName: row.machine_name.trim() }
      : {}),
    isPinned: Boolean(row.is_pinned),
    createdAt,
    updatedAt,
  };
}

export function buildPersonalNoteRowPayload(
  note: PersonalNote,
  enforcedUserId: string
): PersonalNoteRow {
  const cleanUserId = enforcedUserId.trim();
  if (!cleanUserId) {
    throw new Error('Thiếu mã tài khoản người dùng cho ghi chú cá nhân.');
  }
  return {
    id: note.id,
    user_id: cleanUserId,
    title: note.title,
    content: note.content,
    label: normalizePersonalNoteLabel(note.label),
    color: normalizePersonalNoteColor(note.color),
    machine_id: note.machineId?.trim() || null,
    machine_name: note.machineName?.trim() || null,
    is_pinned: Boolean(note.isPinned),
    created_at: note.createdAt,
    updated_at: note.updatedAt,
  };
}

export function sortPersonalNotes(notes: readonly PersonalNote[]): PersonalNote[] {
  return [...notes].sort((a, b) => {
    if (a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }
    const aTime = a.updatedAt || a.createdAt || '';
    const bTime = b.updatedAt || b.createdAt || '';
    return bTime.localeCompare(aTime);
  });
}

export function splitPinnedAndOtherNotes(notes: readonly PersonalNote[]): {
  pinned: PersonalNote[];
  others: PersonalNote[];
} {
  const sorted = sortPersonalNotes(notes);
  return {
    pinned: sorted.filter((n) => n.isPinned),
    others: sorted.filter((n) => !n.isPinned),
  };
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function filterPersonalNotes(
  notes: readonly PersonalNote[],
  filter: PersonalNoteFilter
): PersonalNote[] {
  const needle = normalizeSearchText(filter.search || '');
  return sortPersonalNotes(notes).filter((note) => {
    if (filter.label !== 'all' && note.label !== filter.label) {
      return false;
    }
    if (filter.machineId === 'none') {
      if (note.machineId || note.machineName) return false;
    } else if (filter.machineId !== 'all') {
      if (note.machineId !== filter.machineId) return false;
    }
    if (needle) {
      const hayTitle = normalizeSearchText(note.title || '');
      const hayContent = normalizeSearchText(note.content || '');
      const hayMachine = normalizeSearchText(note.machineName || '');
      if (
        !hayTitle.includes(needle) &&
        !hayContent.includes(needle) &&
        !hayMachine.includes(needle)
      ) {
        return false;
      }
    }
    return true;
  });
}

export function buildTaskPrefillFromNote(
  note: PersonalNote,
  machines: readonly MachineProject[]
): TaskPrefillDraft {
  const matchedMachine =
    (note.machineId
      ? machines.find((m) => m.id === note.machineId)
      : undefined) ||
    (note.machineName
      ? machines.find(
          (m) =>
            m.name.trim().toLowerCase() ===
            note.machineName!.trim().toLowerCase()
        )
      : undefined);

  const cleanTitle = note.title.trim();
  const cleanContent = note.content.trim();
  const combinedDetail =
    cleanTitle && cleanContent
      ? `${cleanTitle}\n${cleanContent}`
      : cleanTitle || cleanContent;

  return {
    machineId: matchedMachine?.id ?? note.machineId ?? '',
    mainContent: matchedMachine?.name ?? note.machineName ?? '',
    detailContent: combinedDetail,
    notes: `Chuyển từ ghi chú cá nhân (${note.label})`,
  };
}

export function getPersonalNotesStorageKey(userId: string): string {
  const clean = userId.trim();
  return `auto1_personal_notes_v1_${encodeURIComponent(clean)}`;
}

export function getPersonalNoteDraftStorageKey(userId: string): string {
  const clean = userId.trim();
  return `auto1_personal_note_draft_v1_${encodeURIComponent(clean)}`;
}

export function loadPersonalNotesFromStorage(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string
): PersonalNote[] {
  const cleanUserId = userId.trim();
  if (!storage || !cleanUserId) return [];
  try {
    const raw = storage.getItem(getPersonalNotesStorageKey(cleanUserId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .filter(
        (item): item is PersonalNote =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.userId === 'string' &&
          item.userId.trim() === cleanUserId
      )
      .map((item) => ({
        ...item,
        userId: cleanUserId,
        title: typeof item.title === 'string' ? item.title : '',
        content: typeof item.content === 'string' ? item.content : '',
        label: normalizePersonalNoteLabel(item.label),
        color: normalizePersonalNoteColor(item.color),
        isPinned: Boolean(item.isPinned),
      }));
    return sortPersonalNotes(valid);
  } catch {
    return [];
  }
}

export function savePersonalNotesToStorage(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  userId: string,
  notes: readonly PersonalNote[]
): void {
  const cleanUserId = userId.trim();
  if (!storage || !cleanUserId) return;
  try {
    const scoped = sortPersonalNotes(
      notes.filter((n) => n.userId.trim() === cleanUserId)
    );
    storage.setItem(
      getPersonalNotesStorageKey(cleanUserId),
      JSON.stringify(scoped)
    );
  } catch {
    // ignore storage quota errors gracefully
  }
}

export function loadPersonalNoteDraftFromStorage(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string
): Partial<PersonalNoteInput> | null {
  const cleanUserId = userId.trim();
  if (!storage || !cleanUserId) return null;
  try {
    const raw = storage.getItem(getPersonalNoteDraftStorageKey(cleanUserId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      content: typeof parsed.content === 'string' ? parsed.content : '',
      label: normalizePersonalNoteLabel(parsed.label),
      color: normalizePersonalNoteColor(parsed.color),
      machineId:
        typeof parsed.machineId === 'string' ? parsed.machineId : '',
      machineName:
        typeof parsed.machineName === 'string' ? parsed.machineName : '',
      isPinned: Boolean(parsed.isPinned),
    };
  } catch {
    return null;
  }
}

export function savePersonalNoteDraftToStorage(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined,
  userId: string,
  draft: Partial<PersonalNoteInput> | null
): void {
  const cleanUserId = userId.trim();
  if (!storage || !cleanUserId) return;
  const key = getPersonalNoteDraftStorageKey(cleanUserId);
  try {
    const hasContent =
      Boolean(draft?.title?.trim()) || Boolean(draft?.content?.trim());
    if (!draft || !hasContent) {
      storage.removeItem(key);
      return;
    }
    storage.setItem(key, JSON.stringify(draft));
  } catch {
    // ignore
  }
}

export function isPersonalNotesSetupError(err: unknown): boolean {
  const info = extractSupabaseErrorInfo(err);
  const code = info.code.toUpperCase();
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === '42501'
  ) {
    return true;
  }
  return /does not exist|could not find the table|could not find the .* column|permission denied|row-level security|schema cache/i.test(
    `${info.message} ${info.details} ${info.hint}`
  );
}

export function toPersonalNotesErrorState(
  err: unknown,
  fallbackSummary = 'Không thể đồng bộ ghi chú cá nhân với Supabase'
): AuditLogErrorState {
  const info = extractSupabaseErrorInfo(err);
  return {
    summary: formatSupabaseError(err, fallbackSummary),
    code: info.code,
    message: info.message,
    details: info.details,
    hint: info.hint,
    needsSqlSetup: isPersonalNotesSetupError(err),
  };
}

export async function fetchPersonalNotesForUser(
  userId: string
): Promise<PersonalNote[] | null> {
  const cleanUserId = userId.trim();
  if (!cleanUserId) {
    throw new Error('Thiếu thông tin tài khoản để tải ghi chú cá nhân.');
  }

  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client
    .from('personal_notes')
    .select(PERSONAL_NOTE_SELECT_COLS)
    .eq('user_id', cleanUserId)
    .order('is_pinned', { ascending: false })
    .order('updated_at', { ascending: false });

  if (error) {
    throw error;
  }

  const rows = (data ?? []) as unknown as PersonalNoteRow[];
  return sortPersonalNotes(
    rows
      .map(mapPersonalNoteFromRow)
      .filter((note) => note.userId === cleanUserId)
  );
}

export async function upsertPersonalNoteForUser(
  note: PersonalNote,
  enforcedUserId: string
): Promise<PersonalNote> {
  const cleanUserId = enforcedUserId.trim();
  if (!cleanUserId) {
    throw new Error('Thiếu thông tin tài khoản để lưu ghi chú cá nhân.');
  }
  if (note.userId && note.userId.trim() !== cleanUserId) {
    throw new Error('Không có quyền chỉnh sửa ghi chú của tài khoản khác.');
  }

  const scopedNote: PersonalNote = {
    ...note,
    userId: cleanUserId,
  };

  const client = getSupabaseClient();
  if (!client) {
    return scopedNote;
  }

  const payload = buildPersonalNoteRowPayload(scopedNote, cleanUserId);

  // Attempt strict owner-scoped update first if the note may already exist
  const { data: updatedRows, error: updateError } = await client
    .from('personal_notes')
    .update({
      title: payload.title,
      content: payload.content,
      label: payload.label,
      color: payload.color,
      machine_id: payload.machine_id,
      machine_name: payload.machine_name,
      is_pinned: payload.is_pinned,
      updated_at: payload.updated_at,
    })
    .eq('id', scopedNote.id)
    .eq('user_id', cleanUserId)
    .select(PERSONAL_NOTE_SELECT_COLS);

  if (updateError) {
    throw updateError;
  }

  if (Array.isArray(updatedRows) && updatedRows.length > 0) {
    return mapPersonalNoteFromRow(updatedRows[0] as unknown as PersonalNoteRow);
  }

  // Verify the ID is not owned by another user before inserting
  const { data: existingOwnerCheck, error: checkError } = await client
    .from('personal_notes')
    .select('id, user_id')
    .eq('id', scopedNote.id)
    .maybeSingle();

  if (checkError) {
    throw checkError;
  }

  if (
    existingOwnerCheck &&
    String((existingOwnerCheck as { user_id?: string }).user_id ?? '').trim() !==
      cleanUserId
  ) {
    throw new Error('Không có quyền ghi đè ghi chú của tài khoản khác.');
  }

  const { data: insertedRow, error: insertError } = await client
    .from('personal_notes')
    .insert(payload)
    .select(PERSONAL_NOTE_SELECT_COLS)
    .single();

  if (insertError) {
    throw insertError;
  }

  return mapPersonalNoteFromRow(insertedRow as unknown as PersonalNoteRow);
}

export async function deletePersonalNoteForUser(
  noteId: string,
  enforcedUserId: string
): Promise<void> {
  const cleanNoteId = noteId.trim();
  const cleanUserId = enforcedUserId.trim();
  if (!cleanNoteId || !cleanUserId) {
    throw new Error('Thiếu thông tin để xóa ghi chú cá nhân.');
  }

  const client = getSupabaseClient();
  if (!client) return;

  const { error } = await client
    .from('personal_notes')
    .delete()
    .eq('id', cleanNoteId)
    .eq('user_id', cleanUserId);

  if (error) {
    throw error;
  }
}
