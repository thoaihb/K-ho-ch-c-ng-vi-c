import {
  DEFAULT_UI_PREFERENCES,
  DateFormatOption,
  TimeFormatOption,
  UiPreferences,
} from './uiPreferences';

export type DateFormatInput = string | number | Date | null | undefined;

export interface ActiveDateTimePreferences {
  dateFormat: DateFormatOption;
  timeFormat: TimeFormatOption;
}

export interface FormatDateTimeOptions {
  dateFormat?: DateFormatOption;
  timeFormat?: TimeFormatOption;
  includeSeconds?: boolean;
}

interface ParsedDateParts {
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
  seconds: number;
  hasTime: boolean;
  hasSeconds: boolean;
}

let activeDateTimePrefs: ActiveDateTimePreferences = {
  dateFormat: DEFAULT_UI_PREFERENCES.dateFormat,
  timeFormat: DEFAULT_UI_PREFERENCES.timeFormat,
};

const listeners = new Set<() => void>();

export function getActiveUiDateTimePreferences(): ActiveDateTimePreferences {
  return activeDateTimePrefs;
}

export function setActiveUiDateTimePreferences(
  prefs: Partial<ActiveDateTimePreferences> | null | undefined
): void {
  if (!prefs) return;
  const nextDateFormat: DateFormatOption =
    prefs.dateFormat === 'YYYY-MM-DD' || prefs.dateFormat === 'DD/MM/YYYY'
      ? prefs.dateFormat
      : activeDateTimePrefs.dateFormat;
  const nextTimeFormat: TimeFormatOption =
    prefs.timeFormat === '12h' || prefs.timeFormat === '24h'
      ? prefs.timeFormat
      : activeDateTimePrefs.timeFormat;

  if (
    nextDateFormat === activeDateTimePrefs.dateFormat &&
    nextTimeFormat === activeDateTimePrefs.timeFormat
  ) {
    return;
  }

  activeDateTimePrefs = {
    dateFormat: nextDateFormat,
    timeFormat: nextTimeFormat,
  };

  for (const listener of listeners) {
    listener();
  }
}

export function subscribeUiDateTimePreferences(
  listener: () => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 9999 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const probe = new Date(year, month - 1, day);
  return (
    probe.getFullYear() === year &&
    probe.getMonth() === month - 1 &&
    probe.getDate() === day
  );
}

function normalizeHourWithMeridiem(
  rawHours: number,
  meridiemRaw?: string
): number | null {
  if (!Number.isInteger(rawHours)) return null;
  const meridiem = meridiemRaw?.trim().toUpperCase();
  if (!meridiem) {
    if (rawHours < 0 || rawHours > 23) return null;
    return rawHours;
  }
  if (rawHours < 1 || rawHours > 12) return null;
  if (meridiem === 'AM' || meridiem === 'SA') {
    return rawHours === 12 ? 0 : rawHours;
  }
  if (meridiem === 'PM' || meridiem === 'CH') {
    return rawHours === 12 ? 12 : rawHours + 12;
  }
  return null;
}

function isValidTime(hours: number, minutes: number, seconds: number): boolean {
  return (
    Number.isInteger(hours) &&
    Number.isInteger(minutes) &&
    Number.isInteger(seconds) &&
    hours >= 0 &&
    hours <= 23 &&
    minutes >= 0 &&
    minutes <= 59 &&
    seconds >= 0 &&
    seconds <= 59
  );
}

function extractPartsFromDate(date: Date, hasTime: boolean): ParsedDateParts | null {
  if (Number.isNaN(date.getTime())) return null;
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hours: date.getHours(),
    minutes: date.getMinutes(),
    seconds: date.getSeconds(),
    hasTime,
    hasSeconds: hasTime,
  };
}

function parseFlexibleDateInput(input: DateFormatInput): ParsedDateParts | null {
  if (input === null || input === undefined) return null;

  if (input instanceof Date) {
    return extractPartsFromDate(input, true);
  }

  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return extractPartsFromDate(new Date(input), true);
  }

  if (typeof input !== 'string') return null;

  const trimmed = input.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—') return null;

  // 1. Pure ISO date: YYYY-MM-DD (avoid UTC midnight shift)
  const isoDateOnly = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1]);
    const month = Number(isoDateOnly[2]);
    const day = Number(isoDateOnly[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    return {
      year,
      month,
      day,
      hours: 0,
      minutes: 0,
      seconds: 0,
      hasTime: false,
      hasSeconds: false,
    };
  }

  // 2. Slash YYYY/MM/DD (date-only)
  const slashIsoDateOnly = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(trimmed);
  if (slashIsoDateOnly) {
    const year = Number(slashIsoDateOnly[1]);
    const month = Number(slashIsoDateOnly[2]);
    const day = Number(slashIsoDateOnly[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    return {
      year,
      month,
      day,
      hours: 0,
      minutes: 0,
      seconds: 0,
      hasTime: false,
      hasSeconds: false,
    };
  }

  // 3. Vietnamese DD/MM/YYYY or D/M/YYYY (date-only)
  const dmyDateOnly = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (dmyDateOnly) {
    const day = Number(dmyDateOnly[1]);
    const month = Number(dmyDateOnly[2]);
    const year = Number(dmyDateOnly[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    return {
      year,
      month,
      day,
      hours: 0,
      minutes: 0,
      seconds: 0,
      hasTime: false,
      hasSeconds: false,
    };
  }

  // 4. Vietnamese DD/MM/YYYY HH:mm(:ss)? (SA|CH|AM|PM)?
  const dmyDateTime =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(SA|CH|AM|PM))?$/i.exec(
      trimmed
    );
  if (dmyDateTime) {
    const day = Number(dmyDateTime[1]);
    const month = Number(dmyDateTime[2]);
    const year = Number(dmyDateTime[3]);
    const hours = normalizeHourWithMeridiem(
      Number(dmyDateTime[4]),
      dmyDateTime[7]
    );
    const minutes = Number(dmyDateTime[5]);
    const seconds = dmyDateTime[6] !== undefined ? Number(dmyDateTime[6]) : 0;
    if (
      !isValidCalendarDate(year, month, day) ||
      hours === null ||
      !isValidTime(hours, minutes, seconds)
    ) {
      return null;
    }
    return {
      year,
      month,
      day,
      hours,
      minutes,
      seconds,
      hasTime: true,
      hasSeconds: dmyDateTime[6] !== undefined,
    };
  }

  // 5. vi-VN toLocaleString format: "HH:mm(:ss)? DD/MM/YYYY"
  const timeFirstDmy =
    /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(SA|CH|AM|PM))?[,\s]+(\d{1,2})\/(\d{1,2})\/(\d{4})$/i.exec(
      trimmed
    );
  if (timeFirstDmy) {
    const hours = normalizeHourWithMeridiem(
      Number(timeFirstDmy[1]),
      timeFirstDmy[4]
    );
    const minutes = Number(timeFirstDmy[2]);
    const seconds = timeFirstDmy[3] !== undefined ? Number(timeFirstDmy[3]) : 0;
    const day = Number(timeFirstDmy[5]);
    const month = Number(timeFirstDmy[6]);
    const year = Number(timeFirstDmy[7]);
    if (
      !isValidCalendarDate(year, month, day) ||
      hours === null ||
      !isValidTime(hours, minutes, seconds)
    ) {
      return null;
    }
    return {
      year,
      month,
      day,
      hours,
      minutes,
      seconds,
      hasTime: true,
      hasSeconds: timeFirstDmy[3] !== undefined,
    };
  }

  // 6. Local ISO datetime WITHOUT timezone suffix: YYYY-MM-DD[T ]HH:mm(:ss(.sss)?)? (SA|CH|AM|PM)?
  const isoLocalDateTime =
    /^(\d{4})-(\d{1,2})-(\d{1,2})[T\s](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:\s*(SA|CH|AM|PM))?$/i.exec(
      trimmed
    );
  if (isoLocalDateTime) {
    const year = Number(isoLocalDateTime[1]);
    const month = Number(isoLocalDateTime[2]);
    const day = Number(isoLocalDateTime[3]);
    const hours = normalizeHourWithMeridiem(
      Number(isoLocalDateTime[4]),
      isoLocalDateTime[7]
    );
    const minutes = Number(isoLocalDateTime[5]);
    const seconds =
      isoLocalDateTime[6] !== undefined ? Number(isoLocalDateTime[6]) : 0;
    if (
      !isValidCalendarDate(year, month, day) ||
      hours === null ||
      !isValidTime(hours, minutes, seconds)
    ) {
      return null;
    }
    return {
      year,
      month,
      day,
      hours,
      minutes,
      seconds,
      hasTime: true,
      hasSeconds: isoLocalDateTime[6] !== undefined,
    };
  }

  // 7. Full ISO timestamp WITH timezone (e.g. 2026-12-08T16:35:00Z or +07:00) or JS Date string
  const parsedDate = new Date(trimmed);
  if (!Number.isNaN(parsedDate.getTime())) {
    const looksLikeHasTime =
      trimmed.includes(':') || /T\d{2}/i.test(trimmed);
    return extractPartsFromDate(parsedDate, looksLikeHasTime);
  }

  return null;
}

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

export function parseCalendarDateParts(
  input: DateFormatInput
): CalendarDateParts | null {
  const parts = parseFlexibleDateInput(input);
  if (parts) {
    return {
      year: parts.year,
      month: parts.month,
      day: parts.day,
    };
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const dmyDash = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(trimmed);
    if (dmyDash) {
      const day = Number(dmyDash[1]);
      const month = Number(dmyDash[2]);
      const year = Number(dmyDash[3]);
      if (isValidCalendarDate(year, month, day)) {
        return { year, month, day };
      }
    }
  }
  return null;
}

function formatDateParts(
  year: number,
  month: number,
  day: number,
  dateFormat: DateFormatOption
): string {
  const yyyy = String(year).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  if (dateFormat === 'YYYY-MM-DD') {
    return `${yyyy}-${mm}-${dd}`;
  }
  return `${dd}/${mm}/${yyyy}`;
}

function formatTimeParts(
  hours24: number,
  minutes: number,
  seconds: number,
  timeFormat: TimeFormatOption,
  includeSeconds: boolean
): string {
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (timeFormat === '12h') {
    const period = hours24 >= 12 ? 'CH' : 'SA';
    const hours12 = hours24 % 12 || 12;
    const hh12 = String(hours12).padStart(2, '0');
    return includeSeconds
      ? `${hh12}:${mm}:${ss} ${period}`
      : `${hh12}:${mm} ${period}`;
  }
  const hh24 = String(hours24).padStart(2, '0');
  return includeSeconds ? `${hh24}:${mm}:${ss}` : `${hh24}:${mm}`;
}

/**
 * Định dạng hiển thị NGÀY chuẩn dùng chung theo cấu hình ui_preferences hiện tại.
 * Hỗ trợ an toàn ISO YYYY-MM-DD, ISO timestamp, DD/MM/YYYY, Date object.
 * Trả về '-' nếu trống hoặc không hợp lệ.
 */
export function formatDisplayDate(
  dateInput: DateFormatInput,
  prefsOverride?: Partial<Pick<UiPreferences, 'dateFormat'>>
): string {
  const parts = parseFlexibleDateInput(dateInput);
  if (!parts) return '-';
  const dateFormat = prefsOverride?.dateFormat ?? activeDateTimePrefs.dateFormat;
  return formatDateParts(parts.year, parts.month, parts.day, dateFormat);
}

/**
 * Định dạng hiển thị GIỜ theo cấu hình timeFormat ('24h' | '12h').
 * Hỗ trợ chuỗi '16:35', '16:35:00', ISO timestamp hoặc Date.
 */
export function formatDisplayTime(
  timeInput: DateFormatInput,
  prefsOverride?: Partial<Pick<UiPreferences, 'timeFormat'>> & {
    includeSeconds?: boolean;
  }
): string {
  if (timeInput === null || timeInput === undefined) return '-';
  const timeFormat = prefsOverride?.timeFormat ?? activeDateTimePrefs.timeFormat;
  const includeSeconds = Boolean(prefsOverride?.includeSeconds);

  if (typeof timeInput === 'string') {
    const trimmed = timeInput.trim();
    const timeOnly =
      /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(SA|CH|AM|PM))?$/i.exec(trimmed);
    if (timeOnly) {
      const hours = normalizeHourWithMeridiem(Number(timeOnly[1]), timeOnly[4]);
      const minutes = Number(timeOnly[2]);
      const seconds = timeOnly[3] !== undefined ? Number(timeOnly[3]) : 0;
      if (hours === null || !isValidTime(hours, minutes, seconds)) return '-';
      return formatTimeParts(hours, minutes, seconds, timeFormat, includeSeconds);
    }
  }

  const parts = parseFlexibleDateInput(timeInput);
  if (!parts || !parts.hasTime) return '-';
  return formatTimeParts(
    parts.hours,
    parts.minutes,
    parts.seconds,
    timeFormat,
    includeSeconds
  );
}

/**
 * Định dạng hiển thị NGÀY & GIỜ chuẩn dùng chung theo cấu hình ui_preferences hiện tại.
 * Nếu dữ liệu đầu vào chỉ có ngày (không có giờ), tự động hiển thị phần ngày sạch sẽ.
 * Trả về '-' nếu trống hoặc không hợp lệ.
 */
export function formatDisplayDateTime(
  dateInput: DateFormatInput,
  prefsOverride?: FormatDateTimeOptions
): string {
  const parts = parseFlexibleDateInput(dateInput);
  if (!parts) return '-';

  const dateFormat = prefsOverride?.dateFormat ?? activeDateTimePrefs.dateFormat;
  const timeFormat = prefsOverride?.timeFormat ?? activeDateTimePrefs.timeFormat;
  const includeSeconds = Boolean(prefsOverride?.includeSeconds);

  const dateStr = formatDateParts(parts.year, parts.month, parts.day, dateFormat);
  if (!parts.hasTime) {
    return dateStr;
  }

  const timeStr = formatTimeParts(
    parts.hours,
    parts.minutes,
    parts.seconds,
    timeFormat,
    includeSeconds
  );
  return `${dateStr} ${timeStr}`;
}

/**
 * Định dạng thông minh các chuỗi thời gian sửa chữa tự do như "08:30 - 16:35" hoặc "16:35"
 * theo tùy chọn 24h / 12h, đồng thời giữ nguyên các chuỗi thời lượng như "2.5 giờ" hay "45 phút".
 */
export function formatDisplayTimeRangeText(
  rawText: string | null | undefined,
  prefsOverride?: FormatDateTimeOptions
): string {
  if (!rawText) return '-';
  const trimmed = rawText.trim();
  if (!trimmed || trimmed === '-' || trimmed === '—') return '-';

  // Nếu là ngày hoặc timestamp đầy đủ -> định dạng bằng formatDisplayDateTime
  const fullParsed = parseFlexibleDateInput(trimmed);
  if (fullParsed) {
    return formatDisplayDateTime(trimmed, prefsOverride);
  }

  const timeFormat = prefsOverride?.timeFormat ?? activeDateTimePrefs.timeFormat;
  const clockRegex = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(SA|CH|AM|PM))?\b/gi;
  if (!clockRegex.test(trimmed)) {
    return trimmed;
  }

  return trimmed.replace(
    /\b(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(SA|CH|AM|PM))?\b/gi,
    (match, hStr: string, mStr: string, sStr: string | undefined, mer: string | undefined) => {
      const hours = normalizeHourWithMeridiem(Number(hStr), mer);
      const minutes = Number(mStr);
      const seconds = sStr !== undefined ? Number(sStr) : 0;
      if (hours === null || !isValidTime(hours, minutes, seconds)) {
        return match;
      }
      return formatTimeParts(
        hours,
        minutes,
        seconds,
        timeFormat,
        sStr !== undefined && Boolean(prefsOverride?.includeSeconds)
      );
    }
  );
}

const VIETNAMESE_FULL_WEEKDAYS = [
  'Chủ nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
] as const;

export function formatDisplayWeekdayDate(
  dateInput: DateFormatInput = new Date(),
  prefsOverride?: Partial<Pick<UiPreferences, 'dateFormat'>>
): string {
  const parts = parseFlexibleDateInput(dateInput);
  if (!parts) return '-';
  const localDate = new Date(parts.year, parts.month - 1, parts.day);
  const weekday = VIETNAMESE_FULL_WEEKDAYS[localDate.getDay()] ?? '';
  const dateFormat = prefsOverride?.dateFormat ?? activeDateTimePrefs.dateFormat;
  const formattedDate = formatDateParts(
    parts.year,
    parts.month,
    parts.day,
    dateFormat
  );
  return weekday ? `${weekday}, ${formattedDate}` : formattedDate;
}
