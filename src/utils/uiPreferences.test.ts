import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT_COLOR_OPTIONS,
  DEFAULT_UI_PREFERENCES,
  UiPreferences,
  formatDateWithPrefs,
  formatLiveClockWithPrefs,
  formatTimeWithPrefs,
  loadUserUiPreferences,
  normalizeUiPreferences,
  resolveEffectiveTheme,
  resolveMemberUiPreferences,
  saveUserUiPreferences,
} from './uiPreferences';
import {
  attachMemberPermMeta,
  encodeMemberRoleWithMeta,
  normalizeTeamMember,
} from './rbac';
import { mapMemberFromRow, mapMemberToRow } from '../services/supabaseSync';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

test('ACCENT_COLOR_OPTIONS exposes all 8 requested swatches with Navy default', () => {
  assert.equal(ACCENT_COLOR_OPTIONS.length, 8);
  assert.equal(ACCENT_COLOR_OPTIONS[0].key, 'navy');
  assert.equal(ACCENT_COLOR_OPTIONS[0].hex, '#143A66');
  const hexes = ACCENT_COLOR_OPTIONS.map((c) => c.hex);
  assert.deepEqual(hexes, [
    '#143A66',
    '#2563EB',
    '#0D9488',
    '#16A34A',
    '#EA580C',
    '#DC2626',
    '#7C3AED',
    '#1E293B',
  ]);
});

test('normalizeUiPreferences safely fills missing and invalid values with defaults', () => {
  assert.deepEqual(normalizeUiPreferences(null), DEFAULT_UI_PREFERENCES);
  assert.deepEqual(
    normalizeUiPreferences({
      accentColor: 'invalid',
      themeMode: 'dark',
      density: 'compact',
      fontFamily: 'roboto',
      headingWeight: 700,
      dateFormat: 'YYYY-MM-DD',
      timeFormat: '12h',
      showWeekdayInHeader: false,
    }),
    {
      accentColor: 'navy',
      themeMode: 'dark',
      density: 'compact',
      fontFamily: 'roboto',
      headingWeight: '700',
      dateFormat: 'YYYY-MM-DD',
      timeFormat: '12h',
      showWeekdayInHeader: false,
    }
  );
});

test('resolveEffectiveTheme handles system, light, and dark modes accurately', () => {
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
});

test('Date, Time, and Live Clock formatting obey user preferences', () => {
  // Wednesday, 2026-12-09 16:02:16 local time
  const sampleDate = new Date(2026, 11, 9, 16, 2, 16);

  assert.equal(
    formatDateWithPrefs(sampleDate, { dateFormat: 'DD/MM/YYYY' }),
    '09/12/2026'
  );
  assert.equal(
    formatDateWithPrefs(sampleDate, { dateFormat: 'YYYY-MM-DD' }),
    '2026-12-09'
  );
  assert.equal(
    formatTimeWithPrefs(sampleDate, { timeFormat: '24h' }),
    '16:02:16'
  );
  assert.equal(
    formatTimeWithPrefs(sampleDate, { timeFormat: '12h' }),
    '04:02:16 CH'
  );

  assert.equal(
    formatLiveClockWithPrefs(sampleDate, {
      dateFormat: 'DD/MM/YYYY',
      timeFormat: '24h',
      showWeekdayInHeader: true,
    }),
    'Thứ 4, 09/12/2026 | 16:02:16'
  );

  assert.equal(
    formatLiveClockWithPrefs(sampleDate, {
      dateFormat: 'YYYY-MM-DD',
      timeFormat: '12h',
      showWeekdayInHeader: false,
    }),
    '2026-12-09 | 04:02:16 CH'
  );
});

test('Per-user localStorage isolation prevents User A theme from leaking to User B and preserves pendingSync on reload', () => {
  const storage = createMemoryStorage();
  const userAPrefs: UiPreferences = {
    ...DEFAULT_UI_PREFERENCES,
    accentColor: 'teal',
    themeMode: 'dark',
    density: 'compact',
  };
  saveUserUiPreferences(storage, 'user-a', userAPrefs, { pendingSync: true });

  // Stored under exact ui_prefs_${userId} key
  assert.ok(storage.getItem('ui_prefs_user-a'));
  assert.deepEqual(loadUserUiPreferences(storage, 'user-a'), userAPrefs);
  assert.equal(loadUserUiPreferences(storage, 'user-b'), null);

  // Even if remote member has older preferences, pendingSync local edits win on reload
  assert.deepEqual(
    resolveMemberUiPreferences(
      { id: 'user-a', uiPreferences: DEFAULT_UI_PREFERENCES },
      storage
    ),
    userAPrefs
  );

  // Once synced (pendingSync cleared), remote preferences take precedence for cross-device sync
  saveUserUiPreferences(storage, 'user-a', userAPrefs, { pendingSync: false });
  const remoteUpdated: UiPreferences = {
    ...DEFAULT_UI_PREFERENCES,
    accentColor: 'orange',
  };
  assert.deepEqual(
    resolveMemberUiPreferences(
      { id: 'user-a', uiPreferences: remoteUpdated },
      storage
    ),
    remoteUpdated
  );

  assert.deepEqual(
    resolveMemberUiPreferences({ id: 'user-b' }, storage),
    DEFAULT_UI_PREFERENCES
  );
  assert.deepEqual(
    resolveMemberUiPreferences(null, storage),
    DEFAULT_UI_PREFERENCES
  );
});

test('Supabase TeamMember mapping preserves uiPreferences across direct column, permissions meta, and role meta fallbacks', () => {
  const customPrefs: UiPreferences = {
    accentColor: 'orange',
    themeMode: 'dark',
    density: 'comfortable',
    fontFamily: 'inter',
    headingWeight: '700',
    dateFormat: 'YYYY-MM-DD',
    timeFormat: '12h',
    showWeekdayInHeader: false,
  };

  // 1. Direct ui_preferences column round-trip
  const directRow = mapMemberToRow({
    id: 'm1',
    name: 'Nguyễn Văn A',
    role: 'Kỹ sư',
    username: 'a.nguyen',
    isAdmin: false,
    uiPreferences: customPrefs,
  });
  assert.deepEqual(directRow.ui_preferences, customPrefs);
  const restoredDirect = mapMemberFromRow(directRow, 0);
  assert.deepEqual(restoredDirect.uiPreferences, customPrefs);

  // 2. Permissions.__memberMeta fallback
  const permFallback = normalizeTeamMember({
    id: 'm2',
    name: 'Trần Văn B',
    role: 'Kỹ sư',
    permissions: attachMemberPermMeta({}, { uiPreferences: customPrefs }),
  });
  assert.ok(permFallback);
  assert.deepEqual(permFallback.uiPreferences, customPrefs);

  // 3. Role <!--MEM_META:...--> fallback
  const roleFallback = normalizeTeamMember({
    id: 'm3',
    name: 'Lê Văn C',
    role: encodeMemberRoleWithMeta('Kỹ sư', { uiPreferences: customPrefs }),
  });
  assert.ok(roleFallback);
  assert.deepEqual(roleFallback.uiPreferences, customPrefs);
});
