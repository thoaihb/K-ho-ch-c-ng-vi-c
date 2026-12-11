import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERSONAL_NOTES_SETUP_SQL,
  buildPersonalNoteRowPayload,
  buildTaskPrefillFromNote,
  filterPersonalNotes,
  isPersonalNotesSetupError,
  loadPersonalNoteDraftFromStorage,
  loadPersonalNotesFromStorage,
  mapPersonalNoteFromRow,
  savePersonalNoteDraftToStorage,
  savePersonalNotesToStorage,
  splitPinnedAndOtherNotes,
} from './personalNotesSync';
import { PersonalNote } from '../types/personalNote';
import { MachineProject } from '../types/workplan';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test('per-user localStorage isolation prevents cross-user note or draft leakage', () => {
  const storage = createMemoryStorage();
  const noteA: PersonalNote = {
    id: 'note-a1',
    userId: 'user-a',
    title: 'Ghi chú riêng của A',
    content: 'Dòng 1\nDòng 2',
    label: 'Bản nháp',
    color: 'yellow',
    isPinned: true,
    createdAt: '2026-06-01T08:00:00.000Z',
    updatedAt: '2026-06-01T09:00:00.000Z',
  };
  const noteB: PersonalNote = {
    id: 'note-b1',
    userId: 'user-b',
    title: 'Ghi chú riêng của B',
    content: 'Thông số trục X',
    label: 'Thông số máy',
    color: 'sky',
    isPinned: false,
    createdAt: '2026-06-01T08:00:00.000Z',
    updatedAt: '2026-06-01T10:00:00.000Z',
  };

  // Even if noteB is passed alongside noteA when saving for user-a, only user-a notes are stored
  savePersonalNotesToStorage(storage, 'user-a', [noteA, noteB]);
  savePersonalNotesToStorage(storage, 'user-b', [noteB]);

  const loadedA = loadPersonalNotesFromStorage(storage, 'user-a');
  const loadedB = loadPersonalNotesFromStorage(storage, 'user-b');
  assert.equal(loadedA.length, 1);
  assert.equal(loadedA[0].id, 'note-a1');
  assert.equal(loadedB.length, 1);
  assert.equal(loadedB[0].id, 'note-b1');

  // Draft storage is strictly separated per userId
  savePersonalNoteDraftToStorage(storage, 'user-a', {
    title: 'Nháp của A',
    content: 'Chi tiết nháp A',
    label: 'Việc cần nhớ',
    color: 'mint',
  });
  assert.equal(loadPersonalNoteDraftFromStorage(storage, 'user-b'), null);
  assert.equal(
    loadPersonalNoteDraftFromStorage(storage, 'user-a')?.title,
    'Nháp của A'
  );
});

test('buildPersonalNoteRowPayload enforces current userId and mapPersonalNoteFromRow preserves multiline content', () => {
  const note: PersonalNote = {
    id: 'note-100',
    userId: 'user-1',
    title: 'Kiểm tra PLC',
    content: 'I0.0: Cảm biến đầu vào\nQ0.2: Van khí nén',
    label: 'Ý tưởng kỹ thuật',
    color: 'mint',
    machineId: 'm-1',
    machineName: 'Máy dán tem tự động',
    isPinned: true,
    createdAt: '2026-06-10T07:00:00.000Z',
    updatedAt: '2026-06-10T07:30:00.000Z',
  };

  const payload = buildPersonalNoteRowPayload(note, 'user-1');
  assert.equal(payload.user_id, 'user-1');
  assert.equal(payload.machine_id, 'm-1');
  assert.equal(payload.is_pinned, true);

  assert.throws(() => buildPersonalNoteRowPayload(note, '   '), /Thiếu mã tài khoản/);

  const restored = mapPersonalNoteFromRow(payload);
  assert.deepEqual(restored, note);
});

test('splitPinnedAndOtherNotes separates pinned notes on top and sorts by updatedAt descending', () => {
  const notes: PersonalNote[] = [
    {
      id: 'n1',
      userId: 'u1',
      title: 'Thường cũ',
      content: '',
      label: 'Khác',
      color: 'default',
      isPinned: false,
      createdAt: '2026-06-01T08:00:00.000Z',
      updatedAt: '2026-06-01T08:00:00.000Z',
    },
    {
      id: 'n2',
      userId: 'u1',
      title: 'Ghim cũ',
      content: '',
      label: 'Bản nháp',
      color: 'yellow',
      isPinned: true,
      createdAt: '2026-06-01T08:00:00.000Z',
      updatedAt: '2026-06-02T08:00:00.000Z',
    },
    {
      id: 'n3',
      userId: 'u1',
      title: 'Thường mới',
      content: '',
      label: 'Việc cần nhớ',
      color: 'peach',
      isPinned: false,
      createdAt: '2026-06-01T08:00:00.000Z',
      updatedAt: '2026-06-04T08:00:00.000Z',
    },
    {
      id: 'n4',
      userId: 'u1',
      title: 'Ghim mới',
      content: '',
      label: 'Thông số máy',
      color: 'sky',
      isPinned: true,
      createdAt: '2026-06-01T08:00:00.000Z',
      updatedAt: '2026-06-05T08:00:00.000Z',
    },
  ];

  const { pinned, others } = splitPinnedAndOtherNotes(notes);
  assert.deepEqual(
    pinned.map((n) => n.id),
    ['n4', 'n2']
  );
  assert.deepEqual(
    others.map((n) => n.id),
    ['n3', 'n1']
  );
});

test('filterPersonalNotes supports instant accent-folded search, label, and machine filters', () => {
  const notes: PersonalNote[] = [
    {
      id: 'f1',
      userId: 'u1',
      title: 'Thông số động cơ Servo',
      content: 'Tỷ số truyền 1:10',
      label: 'Thông số máy',
      color: 'sky',
      machineId: 'm1',
      machineName: 'Máy lắp ráp A1',
      isPinned: false,
      createdAt: '2026-06-01T08:00:00.000Z',
      updatedAt: '2026-06-01T08:00:00.000Z',
    },
    {
      id: 'f2',
      userId: 'u1',
      title: 'Nháp báo cáo tuần',
      content: 'Hoàn thiện dây nguồn tủ điện',
      label: 'Bản nháp',
      color: 'default',
      isPinned: false,
      createdAt: '2026-06-01T08:00:00.000Z',
      updatedAt: '2026-06-02T08:00:00.000Z',
    },
  ];

  const byText = filterPersonalNotes(notes, {
    search: 'dong co servo',
    label: 'all',
    machineId: 'all',
  });
  assert.deepEqual(
    byText.map((n) => n.id),
    ['f1']
  );

  const byNoMachine = filterPersonalNotes(notes, {
    search: '',
    label: 'all',
    machineId: 'none',
  });
  assert.deepEqual(
    byNoMachine.map((n) => n.id),
    ['f2']
  );

  const byLabel = filterPersonalNotes(notes, {
    search: '',
    label: 'Bản nháp',
    machineId: 'all',
  });
  assert.deepEqual(
    byLabel.map((n) => n.id),
    ['f2']
  );
});

test('buildTaskPrefillFromNote maps linked machine and merges title + content into task detail', () => {
  const machines: MachineProject[] = [
    {
      id: 'm-10',
      code: 'AT-10',
      name: 'Máy kiểm tra ngoại quan',
      description: '',
      startDate: '2026-01-10',
      status: 'Đang triển khai',
      updatedAt: '2026-06-01',
    },
  ];

  const noteWithMachine: PersonalNote = {
    id: 'n-10',
    userId: 'u1',
    title: 'Thay cảm biến quang',
    content: 'Kiểm tra khoảng cách bắt phôi 15mm',
    label: 'Việc cần nhớ',
    color: 'yellow',
    machineId: 'm-10',
    machineName: 'Máy kiểm tra ngoại quan',
    isPinned: false,
    createdAt: '2026-06-01T08:00:00.000Z',
    updatedAt: '2026-06-01T08:00:00.000Z',
  };

  const prefill = buildTaskPrefillFromNote(noteWithMachine, machines);
  assert.equal(prefill.machineId, 'm-10');
  assert.equal(prefill.mainContent, 'Máy kiểm tra ngoại quan');
  assert.equal(
    prefill.detailContent,
    'Thay cảm biến quang\nKiểm tra khoảng cách bắt phôi 15mm'
  );
  assert.match(prefill.notes ?? '', /Việc cần nhớ/);
});

test('PERSONAL_NOTES_SETUP_SQL and error detector cover table setup errors', () => {
  assert.ok(
    PERSONAL_NOTES_SETUP_SQL.includes(
      'CREATE TABLE IF NOT EXISTS public.personal_notes'
    )
  );
  assert.ok(
    PERSONAL_NOTES_SETUP_SQL.includes(
      'GRANT ALL ON TABLE public.personal_notes TO anon, authenticated;'
    )
  );
  assert.equal(isPersonalNotesSetupError({ code: '42P01', message: '' }), true);
  assert.equal(
    isPersonalNotesSetupError({ code: 'PGRST205', message: '' }),
    true
  );
  assert.equal(
    isPersonalNotesSetupError({ code: '500', message: 'Network error' }),
    false
  );
});
