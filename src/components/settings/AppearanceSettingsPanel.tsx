import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  CloudCheck,
  Loader2,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  Type,
} from 'lucide-react';
import { TeamMember } from '../../types/workplan';
import {
  ACCENT_COLOR_OPTIONS,
  DENSITY_OPTIONS,
  DEFAULT_UI_PREFERENCES,
  FONT_FAMILY_OPTIONS,
  HEADING_WEIGHT_OPTIONS,
  UiPreferences,
  formatDateWithPrefs,
  formatLiveClockWithPrefs,
  formatTimeWithPrefs,
} from '../../utils/uiPreferences';

interface AppearanceSettingsPanelProps {
  currentUser: TeamMember;
  preferences: UiPreferences;
  isSyncing?: boolean;
  syncStatusMessage?: string | null;
  onChangePreferences: (nextPrefs: UiPreferences) => void;
  onResetDefaults: () => void;
}

const SECTION_LINKS = [
  {
    id: 'appearance-section-theme',
    label: 'Giao diện & Mật độ',
    description: 'Màu chủ đạo, Sáng/Tối, mật độ bảng',
    icon: Palette,
  },
  {
    id: 'appearance-section-typography',
    label: 'Phông chữ & Tiêu đề',
    description: 'Kiểu chữ ứng dụng & độ đậm bảng',
    icon: Type,
  },
  {
    id: 'appearance-section-datetime',
    label: 'Định dạng Ngày & Giờ',
    description: 'Kiểu ngày, 24h/12h & đồng hồ tiêu đề',
    icon: Clock,
  },
] as const;

export function AppearanceSettingsPanel({
  currentUser,
  preferences,
  isSyncing = false,
  syncStatusMessage,
  onChangePreferences,
  onResetDefaults,
}: AppearanceSettingsPanelProps) {
  const [activeJumpId, setActiveJumpId] = useState<string>(SECTION_LINKS[0].id);
  const [previewNow, setPreviewNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setPreviewNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const updateField = <K extends keyof UiPreferences>(
    key: K,
    value: UiPreferences[K]
  ) => {
    onChangePreferences({
      ...preferences,
      [key]: value,
    });
  };

  const handleJumpTo = (sectionId: string) => {
    setActiveJumpId(sectionId);
    document
      .getElementById(sectionId)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const isAtDefault =
    JSON.stringify(preferences) === JSON.stringify(DEFAULT_UI_PREFERENCES);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-5 items-start">
      {/* Left Column: Quick Jump Navigation & Reset */}
      <aside className="lg:sticky lg:top-20 space-y-3">
        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Mục tùy chỉnh nhanh
          </div>
          <nav aria-label="Danh mục cài đặt hiển thị" className="mt-1 space-y-1">
            {SECTION_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive = activeJumpId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleJumpTo(item.id)}
                  className={`w-full flex items-start gap-2.5 px-2.5 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--primary-color)',
                            color: '#ffffff',
                          }
                        : undefined
                    }
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        isActive ? 'text-white' : 'text-slate-500 dark:text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account persistence status + Reset button */}
        <div className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-3">
          <div className="flex items-start gap-2.5">
            <span className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              {isSyncing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <CloudCheck className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Lưu riêng theo tài khoản
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Tùy chỉnh của{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {currentUser.name}
                </span>{' '}
                áp dụng ngay và đồng bộ Supabase.
              </p>
              {syncStatusMessage && (
                <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 mt-1">
                  {syncStatusMessage}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onResetDefaults}
            disabled={isAtDefault}
            className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Khôi phục mặc định</span>
          </button>
        </div>
      </aside>

      {/* Right Column: Setting Cards */}
      <div className="space-y-5 min-w-0">
        {/* Group 1: Giao diện & Mật độ */}
        <section
          id="appearance-section-theme"
          aria-labelledby="appearance-theme-heading"
          className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden scroll-mt-24"
        >
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
              style={{ backgroundColor: 'var(--primary-color)' }}
            >
              <Palette className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="appearance-theme-heading"
                className="text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                Giao diện &amp; Mật độ
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Chọn tông màu chủ đạo, chế độ Sáng/Tối và độ thoáng của bảng dữ liệu
              </p>
            </div>
          </div>

          <div className="p-5 space-y-6">
            {/* Accent Color Swatches (8 colors) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Màu chủ đạo (Accent Color)
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {
                    ACCENT_COLOR_OPTIONS.find(
                      (c) => c.key === preferences.accentColor
                    )?.hex
                  }
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {ACCENT_COLOR_OPTIONS.map((swatch) => {
                  const selected = preferences.accentColor === swatch.key;
                  return (
                    <button
                      key={swatch.key}
                      type="button"
                      onClick={() => updateField('accentColor', swatch.key)}
                      aria-pressed={selected}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'accent-ring-active bg-slate-50/90 dark:bg-slate-800/80'
                          : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900/50'
                      }`}
                    >
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 shadow-xs ring-2 ring-white dark:ring-slate-900"
                        style={{ backgroundColor: swatch.hex }}
                      >
                        {selected && (
                          <Check className="w-3.5 h-3.5 text-white stroke-[3]" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {swatch.label}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {swatch.hex}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Theme Mode */}
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                Chế độ hiển thị (Theme Mode)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      key: 'system',
                      label: 'Hệ thống',
                      desc: 'Tự động theo thiết bị',
                      icon: Monitor,
                    },
                    {
                      key: 'light',
                      label: 'Sáng',
                      desc: 'Nền sáng rõ nét ngoài xưởng',
                      icon: Sun,
                    },
                    {
                      key: 'dark',
                      label: 'Tối (Dark Mode)',
                      desc: 'Dịu mắt khi làm việc ban đêm',
                      icon: Moon,
                    },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const selected = preferences.themeMode === mode.key;
                  return (
                    <button
                      key={mode.key}
                      type="button"
                      onClick={() => updateField('themeMode', mode.key)}
                      aria-pressed={selected}
                      className={`flex items-start gap-3 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'accent-ring-active bg-slate-50/90 dark:bg-slate-800/80'
                          : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900/50'
                      }`}
                    >
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={
                          selected
                            ? {
                                backgroundColor: 'var(--primary-color)',
                                color: '#ffffff',
                              }
                            : undefined
                        }
                      >
                        <Icon
                          className={`w-4 h-4 ${
                            selected
                              ? 'text-white'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {mode.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {mode.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Data Density */}
            <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                Mật độ dữ liệu (Data Density)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {DENSITY_OPTIONS.map((opt) => {
                  const selected = preferences.density === opt.key;
                  const barGap =
                    opt.key === 'comfortable'
                      ? 'space-y-2'
                      : opt.key === 'standard'
                      ? 'space-y-1.5'
                      : 'space-y-1';
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => updateField('density', opt.key)}
                      aria-pressed={selected}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'accent-ring-active bg-slate-50/90 dark:bg-slate-800/80'
                          : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </span>
                        {selected && (
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--primary-color)' }}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {opt.sublabel}
                      </p>
                      <div
                        className={`mt-2.5 p-2 rounded-lg bg-slate-100/80 dark:bg-slate-800/80 ${barGap}`}
                        aria-hidden="true"
                      >
                        <div className="h-1.5 w-3/4 rounded bg-slate-300 dark:bg-slate-600" />
                        <div className="h-1.5 w-full rounded bg-slate-200 dark:bg-slate-700" />
                        <div className="h-1.5 w-5/6 rounded bg-slate-200 dark:bg-slate-700" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Group 2: Phông chữ & Độ đậm tiêu đề */}
        <section
          id="appearance-section-typography"
          aria-labelledby="appearance-typography-heading"
          className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden scroll-mt-24"
        >
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
              style={{ backgroundColor: 'var(--primary-color)' }}
            >
              <Type className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="appearance-typography-heading"
                className="text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                Phông chữ &amp; Độ đậm tiêu đề
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tùy chỉnh phông chữ hiển thị toàn ứng dụng và độ đậm tiêu đề cột bảng, thẻ dữ liệu
              </p>
            </div>
          </div>

          <div className="p-5 space-y-6">
            <div>
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                Phông chữ ứng dụng
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FONT_FAMILY_OPTIONS.map((font) => {
                  const selected = preferences.fontFamily === font.key;
                  return (
                    <button
                      key={font.key}
                      type="button"
                      onClick={() => updateField('fontFamily', font.key)}
                      aria-pressed={selected}
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'accent-ring-active bg-slate-50/90 dark:bg-slate-800/80'
                          : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                          style={{ fontFamily: font.cssValue }}
                        >
                          {font.label}
                        </span>
                        {selected && (
                          <Check
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--primary-color)' }}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {font.description}
                      </p>
                      <div
                        className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300"
                        style={{ fontFamily: font.cssValue }}
                      >
                        Tự động hóa AUTO 1 · 0123456789
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-3">
                Độ đậm tiêu đề bảng &amp; thẻ
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {HEADING_WEIGHT_OPTIONS.map((opt) => {
                  const selected = preferences.headingWeight === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => updateField('headingWeight', opt.key)}
                      aria-pressed={selected}
                      className={`px-3 py-3 rounded-xl border text-center transition-all cursor-pointer ${
                        selected
                          ? 'accent-ring-active bg-slate-50/90 dark:bg-slate-800/80'
                          : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900/50'
                      }`}
                    >
                      <div
                        className="text-sm text-slate-900 dark:text-slate-100"
                        style={{ fontWeight: opt.numeric }}
                      >
                        {opt.label}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        Weight {opt.key}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Group 3: Định dạng Ngày & Giờ */}
        <section
          id="appearance-section-datetime"
          aria-labelledby="appearance-datetime-heading"
          className="bg-white dark:bg-[#111827] border border-slate-200/90 dark:border-slate-800 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden scroll-mt-24"
        >
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
              style={{ backgroundColor: 'var(--primary-color)' }}
            >
              <Clock className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="appearance-datetime-heading"
                className="text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                Định dạng Ngày &amp; Giờ
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Cấu hình đồng hồ thời gian thực trên thanh tiêu đề (Topbar)
              </p>
            </div>
          </div>

          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Date Format */}
              <div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5">
                  Định dạng ngày
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['DD/MM/YYYY', 'YYYY-MM-DD'] as const).map((fmt) => {
                    const selected = preferences.dateFormat === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => updateField('dateFormat', fmt)}
                        aria-pressed={selected}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'accent-ring-active bg-slate-50/90 dark:bg-slate-800/80'
                            : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900/50'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {fmt}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                          {formatDateWithPrefs(previewNow, { dateFormat: fmt })}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time Format */}
              <div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-2.5">
                  Định dạng giờ
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { key: '24h', label: '24 giờ' },
                      { key: '12h', label: '12 giờ' },
                    ] as const
                  ).map((opt) => {
                    const selected = preferences.timeFormat === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => updateField('timeFormat', opt.key)}
                        aria-pressed={selected}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          selected
                            ? 'accent-ring-active bg-slate-50/90 dark:bg-slate-800/80'
                            : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900/50'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {opt.label}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                          {formatTimeWithPrefs(previewNow, {
                            timeFormat: opt.key,
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Weekday Toggle + Live Preview */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Hiển thị thứ trong tuần trên thanh tiêu đề
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Bật để hiển thị dạng &ldquo;Thứ 4, 09/12/2026 | 16:02:16&rdquo; ở thanh trên cùng
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.showWeekdayInHeader}
                aria-label="Hiển thị thứ trong tuần trên thanh tiêu đề"
                onClick={() =>
                  updateField(
                    'showWeekdayInHeader',
                    !preferences.showWeekdayInHeader
                  )
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  preferences.showWeekdayInHeader
                    ? ''
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
                style={
                  preferences.showWeekdayInHeader
                    ? { backgroundColor: 'var(--primary-color)' }
                    : undefined
                }
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    preferences.showWeekdayInHeader
                      ? 'translate-x-6'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Live Preview Strip */}
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Xem trước trực tiếp (Live Preview)
                </div>
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums font-medium text-slate-800 dark:text-slate-100">
                  <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>{formatLiveClockWithPrefs(previewNow, preferences)}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                  Hoàn thành
                </span>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                  Đang thực hiện
                </span>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                  Lỗi nghiêm trọng
                </span>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                  Sắp hết hàng
                </span>
                <span
                  className="px-3 py-1 rounded-lg text-[11px] font-semibold text-white"
                  style={{ backgroundColor: 'var(--primary-color)' }}
                >
                  Nút chính
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
