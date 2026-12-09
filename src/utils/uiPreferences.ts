export type AccentColorKey =
  | 'navy'
  | 'blue'
  | 'teal'
  | 'green'
  | 'orange'
  | 'red'
  | 'purple'
  | 'slate';

export type ThemeMode = 'system' | 'light' | 'dark';

export type DataDensity = 'comfortable' | 'standard' | 'compact';

export type AppFontFamily = 'be_vietnam_pro' | 'inter' | 'roboto' | 'system';

export type HeadingWeight = '500' | '600' | '700';

export type DateFormatOption = 'DD/MM/YYYY' | 'YYYY-MM-DD';

export type TimeFormatOption = '24h' | '12h';

export interface UiPreferences {
  accentColor: AccentColorKey;
  themeMode: ThemeMode;
  density: DataDensity;
  fontFamily: AppFontFamily;
  headingWeight: HeadingWeight;
  dateFormat: DateFormatOption;
  timeFormat: TimeFormatOption;
  showWeekdayInHeader: boolean;
}

export interface AccentColorOption {
  key: AccentColorKey;
  label: string;
  hex: string;
  hoverHex: string;
  softHex: string;
  darkSoftHex: string;
  borderHex: string;
  ringHex: string;
}

export const ACCENT_COLOR_OPTIONS: readonly AccentColorOption[] = [
  {
    key: 'navy',
    label: 'Xanh Navy',
    hex: '#143A66',
    hoverHex: '#0F2D52',
    softHex: '#EEF4FA',
    darkSoftHex: 'rgba(56, 132, 214, 0.20)',
    borderHex: '#BDD4EC',
    ringHex: 'rgba(20, 58, 102, 0.30)',
  },
  {
    key: 'blue',
    label: 'Xanh Dương',
    hex: '#2563EB',
    hoverHex: '#1D4ED8',
    softHex: '#EFF6FF',
    darkSoftHex: 'rgba(37, 99, 235, 0.22)',
    borderHex: '#BFDBFE',
    ringHex: 'rgba(37, 99, 235, 0.30)',
  },
  {
    key: 'teal',
    label: 'Xanh Ngọc',
    hex: '#0D9488',
    hoverHex: '#0F766E',
    softHex: '#F0FDFA',
    darkSoftHex: 'rgba(13, 148, 136, 0.22)',
    borderHex: '#99F6E4',
    ringHex: 'rgba(13, 148, 136, 0.30)',
  },
  {
    key: 'green',
    label: 'Xanh Lá',
    hex: '#16A34A',
    hoverHex: '#15803D',
    softHex: '#F0FDF4',
    darkSoftHex: 'rgba(22, 163, 74, 0.22)',
    borderHex: '#BBF7D0',
    ringHex: 'rgba(22, 163, 74, 0.30)',
  },
  {
    key: 'orange',
    label: 'Cam Kỹ Thuật',
    hex: '#EA580C',
    hoverHex: '#C2410C',
    softHex: '#FFF7ED',
    darkSoftHex: 'rgba(234, 88, 12, 0.22)',
    borderHex: '#FED7AA',
    ringHex: 'rgba(234, 88, 12, 0.30)',
  },
  {
    key: 'red',
    label: 'Đỏ Đô',
    hex: '#DC2626',
    hoverHex: '#B91C1C',
    softHex: '#FEF2F2',
    darkSoftHex: 'rgba(220, 38, 38, 0.22)',
    borderHex: '#FECACA',
    ringHex: 'rgba(220, 38, 38, 0.30)',
  },
  {
    key: 'purple',
    label: 'Tím',
    hex: '#7C3AED',
    hoverHex: '#6D28D9',
    softHex: '#F5F3FF',
    darkSoftHex: 'rgba(124, 58, 237, 0.22)',
    borderHex: '#DDD6FE',
    ringHex: 'rgba(124, 58, 237, 0.30)',
  },
  {
    key: 'slate',
    label: 'Than Đen',
    hex: '#1E293B',
    hoverHex: '#0F172A',
    softHex: '#F1F5F9',
    darkSoftHex: 'rgba(148, 163, 184, 0.20)',
    borderHex: '#CBD5E1',
    ringHex: 'rgba(30, 41, 59, 0.28)',
  },
] as const;

export const FONT_FAMILY_OPTIONS: ReadonlyArray<{
  key: AppFontFamily;
  label: string;
  description: string;
  cssValue: string;
}> = [
  {
    key: 'be_vietnam_pro',
    label: 'Be Vietnam Pro',
    description: 'Tối ưu dấu tiếng Việt sắc nét, hiện đại',
    cssValue: '"Be Vietnam Pro", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  },
  {
    key: 'inter',
    label: 'Inter',
    description: 'Chuẩn giao diện quản trị doanh nghiệp gọn gàng',
    cssValue: '"Inter", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  },
  {
    key: 'roboto',
    label: 'Roboto',
    description: 'Độ đọc cao cho bảng số liệu & thiết bị công nghiệp',
    cssValue: '"Roboto", system-ui, -apple-system, sans-serif',
  },
  {
    key: 'system',
    label: 'Hệ thống mặc định',
    description: 'Sử dụng phông chữ gốc của Windows / macOS / Mobile',
    cssValue: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
] as const;

export const DENSITY_OPTIONS: ReadonlyArray<{
  key: DataDensity;
  label: string;
  sublabel: string;
  samplePx: string;
}> = [
  {
    key: 'comfortable',
    label: 'Rộng rãi (14px)',
    sublabel: 'Khoảng thoáng lớn, dễ đọc lâu',
    samplePx: '14px',
  },
  {
    key: 'standard',
    label: 'Tiêu chuẩn (12px)',
    sublabel: 'Cân bằng giữa mật độ & độ thoáng',
    samplePx: '12px',
  },
  {
    key: 'compact',
    label: 'Thu gọn (10px)',
    sublabel: 'Hiển thị nhiều dòng dữ liệu nhất',
    samplePx: '10px',
  },
] as const;

export const HEADING_WEIGHT_OPTIONS: ReadonlyArray<{
  key: HeadingWeight;
  label: string;
  numeric: number;
}> = [
  { key: '500', label: 'Trung bình', numeric: 500 },
  { key: '600', label: 'Đậm vừa', numeric: 600 },
  { key: '700', label: 'Đậm', numeric: 700 },
] as const;

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  accentColor: 'navy',
  themeMode: 'light',
  density: 'standard',
  fontFamily: 'be_vietnam_pro',
  headingWeight: '600',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '24h',
  showWeekdayInHeader: true,
};

export const TEAM_MEMBERS_UI_PREFS_SQL =
  "ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS ui_preferences jsonb DEFAULT '{}'::jsonb;";

const VALID_ACCENT_KEYS = new Set<string>(ACCENT_COLOR_OPTIONS.map((o) => o.key));
const VALID_THEME_MODES = new Set<string>(['system', 'light', 'dark']);
const VALID_DENSITIES = new Set<string>(['comfortable', 'standard', 'compact']);
const VALID_FONTS = new Set<string>(FONT_FAMILY_OPTIONS.map((o) => o.key));
const VALID_WEIGHTS = new Set<string>(['500', '600', '700']);
const VALID_DATE_FORMATS = new Set<string>(['DD/MM/YYYY', 'YYYY-MM-DD']);
const VALID_TIME_FORMATS = new Set<string>(['24h', '12h']);

export function normalizeUiPreferences(raw: unknown): UiPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_UI_PREFERENCES };
  }
  const source = raw as Record<string, unknown>;

  const accentColor: AccentColorKey =
    typeof source.accentColor === 'string' && VALID_ACCENT_KEYS.has(source.accentColor)
      ? (source.accentColor as AccentColorKey)
      : DEFAULT_UI_PREFERENCES.accentColor;

  const themeMode: ThemeMode =
    typeof source.themeMode === 'string' && VALID_THEME_MODES.has(source.themeMode)
      ? (source.themeMode as ThemeMode)
      : DEFAULT_UI_PREFERENCES.themeMode;

  const density: DataDensity =
    typeof source.density === 'string' && VALID_DENSITIES.has(source.density)
      ? (source.density as DataDensity)
      : DEFAULT_UI_PREFERENCES.density;

  const fontFamily: AppFontFamily =
    typeof source.fontFamily === 'string' && VALID_FONTS.has(source.fontFamily)
      ? (source.fontFamily as AppFontFamily)
      : DEFAULT_UI_PREFERENCES.fontFamily;

  const weightStr =
    typeof source.headingWeight === 'number'
      ? String(source.headingWeight)
      : typeof source.headingWeight === 'string'
      ? source.headingWeight
      : '';
  const headingWeight: HeadingWeight = VALID_WEIGHTS.has(weightStr)
    ? (weightStr as HeadingWeight)
    : DEFAULT_UI_PREFERENCES.headingWeight;

  const dateFormat: DateFormatOption =
    typeof source.dateFormat === 'string' && VALID_DATE_FORMATS.has(source.dateFormat)
      ? (source.dateFormat as DateFormatOption)
      : DEFAULT_UI_PREFERENCES.dateFormat;

  const timeFormat: TimeFormatOption =
    typeof source.timeFormat === 'string' && VALID_TIME_FORMATS.has(source.timeFormat)
      ? (source.timeFormat as TimeFormatOption)
      : DEFAULT_UI_PREFERENCES.timeFormat;

  const showWeekdayInHeader =
    typeof source.showWeekdayInHeader === 'boolean'
      ? source.showWeekdayInHeader
      : DEFAULT_UI_PREFERENCES.showWeekdayInHeader;

  return {
    accentColor,
    themeMode,
    density,
    fontFamily,
    headingWeight,
    dateFormat,
    timeFormat,
    showWeekdayInHeader,
  };
}

export function getAccentOption(key: AccentColorKey): AccentColorOption {
  return (
    ACCENT_COLOR_OPTIONS.find((item) => item.key === key) ||
    ACCENT_COLOR_OPTIONS[0]
  );
}

export function getFontCssValue(key: AppFontFamily): string {
  return (
    FONT_FAMILY_OPTIONS.find((item) => item.key === key)?.cssValue ||
    FONT_FAMILY_OPTIONS[0].cssValue
  );
}

export function resolveEffectiveTheme(
  mode: ThemeMode,
  prefersDarkSystem: boolean
): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return prefersDarkSystem ? 'dark' : 'light';
}

const VIETNAMESE_WEEKDAYS = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
] as const;

export function formatDateWithPrefs(
  date: Date,
  prefs: Pick<UiPreferences, 'dateFormat'>
): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  if (prefs.dateFormat === 'YYYY-MM-DD') {
    return `${year}-${month}-${day}`;
  }
  return `${day}/${month}/${year}`;
}

export function formatTimeWithPrefs(
  date: Date,
  prefs: Pick<UiPreferences, 'timeFormat'>
): string {
  const hours24 = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  if (prefs.timeFormat === '12h') {
    const period = hours24 >= 12 ? 'CH' : 'SA';
    const hours12 = hours24 % 12 || 12;
    return `${String(hours12).padStart(2, '0')}:${minutes}:${seconds} ${period}`;
  }

  return `${String(hours24).padStart(2, '0')}:${minutes}:${seconds}`;
}

export function formatLiveClockWithPrefs(
  date: Date,
  prefs: Pick<UiPreferences, 'dateFormat' | 'timeFormat' | 'showWeekdayInHeader'>
): string {
  const datePart = formatDateWithPrefs(date, prefs);
  const timePart = formatTimeWithPrefs(date, prefs);
  if (prefs.showWeekdayInHeader) {
    const weekday = VIETNAMESE_WEEKDAYS[date.getDay()] ?? '';
    return `${weekday}, ${datePart} | ${timePart}`;
  }
  return `${datePart} | ${timePart}`;
}

export function getUiPreferencesStorageKey(userId: string): string {
  return `ui_prefs_${userId.trim() || 'guest'}`;
}

function getLegacyUiPreferencesStorageKey(userId: string): string {
  return `auto1_ui_prefs_v1_${userId.trim() || 'guest'}`;
}

function readStoredUiPrefsRecord(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string | null | undefined
): { prefs: UiPreferences; pendingSync: boolean } | null {
  if (!storage || !userId) return null;
  try {
    const raw =
      storage.getItem(getUiPreferencesStorageKey(userId)) ??
      storage.getItem(getLegacyUiPreferencesStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      prefs: normalizeUiPreferences(parsed),
      pendingSync: Boolean(parsed && parsed.__pendingSync === true),
    };
  } catch {
    return null;
  }
}

export function loadUserUiPreferences(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string | null | undefined
): UiPreferences | null {
  return readStoredUiPrefsRecord(storage, userId)?.prefs ?? null;
}

export function saveUserUiPreferences(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  userId: string | null | undefined,
  prefs: UiPreferences,
  options?: { pendingSync?: boolean }
): void {
  if (!storage || !userId) return;
  try {
    const payload = {
      ...normalizeUiPreferences(prefs),
      ...(options?.pendingSync ? { __pendingSync: true } : {}),
    };
    storage.setItem(
      getUiPreferencesStorageKey(userId),
      JSON.stringify(payload)
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resolveMemberUiPreferences(
  member: { id: string; uiPreferences?: UiPreferences } | null | undefined,
  storage?: Pick<Storage, 'getItem'> | null
): UiPreferences {
  if (!member) {
    return { ...DEFAULT_UI_PREFERENCES };
  }
  const localRecord = readStoredUiPrefsRecord(storage, member.id);
  if (localRecord?.pendingSync) {
    return localRecord.prefs;
  }
  if (member.uiPreferences) {
    return normalizeUiPreferences(member.uiPreferences);
  }
  if (localRecord) {
    return localRecord.prefs;
  }
  return { ...DEFAULT_UI_PREFERENCES };
}

export function applyUiPreferencesToDocument(
  prefs: UiPreferences,
  doc: Document | null = typeof document !== 'undefined' ? document : null
): void {
  const normalized = normalizeUiPreferences(prefs);
  if (!doc) return;
  const root = doc.documentElement;
  const accent = getAccentOption(normalized.accentColor);
  const fontCss = getFontCssValue(normalized.fontFamily);
  const prefersDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effectiveTheme = resolveEffectiveTheme(normalized.themeMode, prefersDark);

  root.classList.toggle('dark', effectiveTheme === 'dark');
  root.setAttribute('data-theme', effectiveTheme);
  root.setAttribute('data-accent', normalized.accentColor);
  root.setAttribute('data-density', normalized.density);
  root.setAttribute('data-heading-weight', normalized.headingWeight);
  root.setAttribute('data-font', normalized.fontFamily);

  root.style.setProperty('--primary-color', accent.hex);
  root.style.setProperty('--primary-hover', accent.hoverHex);
  root.style.setProperty(
    '--primary-soft',
    effectiveTheme === 'dark' ? accent.darkSoftHex : accent.softHex
  );
  root.style.setProperty('--primary-border', accent.borderHex);
  root.style.setProperty('--primary-ring', accent.ringHex);
  root.style.setProperty('--app-font-family', fontCss);
  root.style.setProperty('--heading-weight', normalized.headingWeight);
}
