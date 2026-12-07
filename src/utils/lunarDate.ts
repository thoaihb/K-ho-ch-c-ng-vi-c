import { OvertimeDayType } from '../types/workplan';

export const SUNDAY_LUNCH_BREAK_START_MIN = 12 * 60; // 12:00 (720)
export const SUNDAY_LUNCH_BREAK_END_MIN = 12 * 60 + 40; // 12:40 (760)

export interface CalculateElapsedHoursOptions {
  dayType?: OvertimeDayType;
  isSunday?: boolean;
  dateIso?: string;
}

/**
 * Parse Vietnamese/standard time strings like "07h30", "16:10", "16h", "18.5"
 * into integer minutes from 00:00.
 */
export function parseTimeToMinutes(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;

  const hmMatch = cleaned.match(/^(\d{1,2})\s*[h:]\s*(\d{0,2})$/);
  if (hmMatch) {
    const h = Number(hmMatch[1]);
    const m = hmMatch[2] ? Number(hmMatch[2]) : 0;
    if (h >= 0 && h <= 24 && m >= 0 && m < 60) {
      return h * 60 + m;
    }
  }

  const num = Number(cleaned);
  if (Number.isFinite(num) && num >= 0 && num <= 24) {
    return Math.round(num * 60);
  }

  return null;
}

/**
 * Parse Vietnamese/standard time strings like "16h10", "16:10", "16h", "18.5"
 * into decimal hours from 00:00.
 */
export function parseTimeToHours(raw: string): number | null {
  const mins = parseTimeToMinutes(raw);
  return mins === null ? null : mins / 60;
}

/**
 * Calculate overlap minutes with the fixed 12:00 - 12:40 (40 min) lunch break.
 * Supports both same-day shifts and overnight wrapped intervals (endMin > 1440).
 */
export function calculateLunchOverlapMinutes(
  startMin: number,
  endMin: number
): number {
  if (endMin <= startMin) return 0;
  const overlapDay1 = Math.max(
    0,
    Math.min(endMin, SUNDAY_LUNCH_BREAK_END_MIN) -
      Math.max(startMin, SUNDAY_LUNCH_BREAK_START_MIN)
  );
  const overlapDay2 = Math.max(
    0,
    Math.min(endMin, SUNDAY_LUNCH_BREAK_END_MIN + 1440) -
      Math.max(startMin, SUNDAY_LUNCH_BREAK_START_MIN + 1440)
  );
  return overlapDay1 + overlapDay2;
}

/**
 * Calculate overtime hours between startTime and endTime.
 * - For Sunday / Weekend (Cuối tuần): deducts exact overlap with fixed lunch break [12:00, 12:40] (40 min), no dinner deduction.
 * - For regular/weekday shifts: applies the team's 0.5h dinner-break deduction for shifts >= 3.5h.
 */
export function calculateElapsedHours(
  startTime: string,
  endTime: string,
  options?: CalculateElapsedHoursOptions
): number {
  const startMin = parseTimeToMinutes(startTime);
  const endMinRaw = parseTimeToMinutes(endTime);
  if (startMin === null || endMinRaw === null) return 0;

  let endMin = endMinRaw;
  if (endMin < startMin) {
    endMin += 24 * 60;
  }
  const rawMinutes = endMin - startMin;
  if (rawMinutes <= 0) return 0;

  const isSundayDate = Boolean(
    options?.isSunday ||
      (options?.dateIso && computeDayReportMeta(options.dateIso).isSunday)
  );
  const isWeekendOrSunday =
    options?.dayType === 'Cuối tuần' || isSundayDate;

  if (isWeekendOrSunday) {
    const lunchOverlap = calculateLunchOverlapMinutes(startMin, endMin);
    const workingMinutes = Math.max(0, rawMinutes - lunchOverlap);
    return Math.round((workingMinutes / 60) * 100) / 100;
  }

  let diffHours = rawMinutes / 60;
  if (diffHours >= 3.5) {
    diffHours -= 0.5;
  }

  return Math.round(Math.max(0, diffHours) * 100) / 100;
}

export function formatElapsedHours(hours: number): string {
  if (hours <= 0) return '0h';
  const rounded = Math.round(hours * 100) / 100;
  return `${rounded}h`;
}

export function normalizeTimeString(raw: string): string {
  if (!raw) return '';
  const cleaned = raw.trim();
  if (/^\d{4}$/.test(cleaned)) {
    return `${cleaned.slice(0, 2)}h${cleaned.slice(2)}`;
  }
  const m = cleaned.match(/^(\d{1,2})\s*[:hH]\s*(\d{0,2})$/);
  if (m) {
    const h = m[1];
    const mins = m[2] ? m[2].padEnd(2, '0') : '00';
    return `${h}h${mins}`;
  }
  return cleaned;
}

const WEEKDAYS_VI = [
  'Chủ nhật',
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy',
];

const WEEKDAYS_VI_TITLE = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

const FIXED_SOLAR_HOLIDAYS: Record<string, string> = {
  '01-01': 'Tết Dương lịch',
  '04-30': 'Ngày Giải phóng miền Nam 30/4',
  '05-01': 'Ngày Quốc tế Lao động 1/5',
  '09-02': 'Ngày Quốc khánh 2/9',
  '09-03': 'Nghỉ lễ Quốc khánh',
};

// Vietnamese lunar calendar conversion (Ho Ngoc Duc algorithm for UTC+7)
function jdFromDate(dd: number, mm: number, yy: number): number {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd =
    dd +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045;
  if (jd < 2299161) {
    jd =
      dd +
      Math.floor((153 * m + 2) / 5) +
      365 * y +
      Math.floor(y / 4) -
      32083;
  }
  return jd;
}

function getNewMoonDay(k: number, timeZone: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = Math.PI / 180;
  let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
  C1 -= 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 -= 0.0004 * Math.sin(dr * 3 * Mpr);
  C1 += 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
  C1 -= 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
  C1 -= 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
  C1 += 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
  const deltat =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
  return Math.floor(Jd1 + C1 - deltat + 0.5 + timeZone / 24);
}

function getSunLongitude(jdn: number, timeZone: number): number {
  const T = (jdn - 2451545.5 - timeZone / 24) / 36525;
  const T2 = T * T;
  const dr = Math.PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L -= Math.PI * 2 * Math.floor(L / (Math.PI * 2));
  return Math.floor((L / Math.PI) * 6);
}

function getLunarMonth11(yy: number, timeZone: number): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  if (getSunLongitude(nm, timeZone) >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

function getLeapMonthOffset(a11: number, timeZone: number): number {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let last = 0;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}

export function solarToLunar(
  dd: number,
  mm: number,
  yy: number
): { day: number; month: number; year: number; isLeap: boolean } {
  const timeZone = 7;
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, timeZone);
  }
  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = true;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;

  return {
    day: lunarDay,
    month: lunarMonth,
    year: lunarYear,
    isLeap: lunarLeap,
  };
}

export function formatWeeknum(date: Date | string): string {
  const d =
    typeof date === 'string'
      ? (() => {
          const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          return m
            ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
            : new Date();
        })()
      : new Date(date);
  const temp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `W${weekNo}`;
}

const KNOWN_TET_LIST: { year: number; title: string; dateIso: string }[] = [
  { year: 2025, title: 'Tết Ất Tỵ', dateIso: '2025-01-29' },
  { year: 2026, title: 'Tết Bính Ngọ', dateIso: '2026-02-17' },
  { year: 2027, title: 'Tết Đinh Mùi', dateIso: '2027-02-06' },
  { year: 2028, title: 'Tết Mậu Thân', dateIso: '2028-01-26' },
  { year: 2029, title: 'Tết Kỷ Dậu', dateIso: '2029-02-13' },
  { year: 2030, title: 'Tết Canh Tuất', dateIso: '2030-02-03' },
];

export function getPaydayCountdown(dateIso: string): string {
  const match = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '0d';
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  const curr = new Date(y, m, d);

  let payday: Date;
  if (d <= 15) {
    payday = new Date(y, m, 15);
  } else {
    payday = new Date(y, m + 1, 15);
  }
  const diffDays = Math.max(
    0,
    Math.round((payday.getTime() - curr.getTime()) / 86400000)
  );
  return `${diffDays}d`;
}

export function getTetCountdown(dateIso: string): {
  tetTitle: string;
  tetCountdown: string;
} {
  const match = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { tetTitle: 'Tết Đinh Mùi', tetCountdown: '0d' };
  const curr = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3])
  );

  const nextTet =
    KNOWN_TET_LIST.find((t) => t.dateIso >= dateIso) ||
    KNOWN_TET_LIST[KNOWN_TET_LIST.length - 1];
  const tetDate = new Date(
    Number(nextTet.dateIso.slice(0, 4)),
    Number(nextTet.dateIso.slice(5, 7)) - 1,
    Number(nextTet.dateIso.slice(8, 10))
  );
  const diffDays = Math.max(
    0,
    Math.round((tetDate.getTime() - curr.getTime()) / 86400000)
  );
  return {
    tetTitle: nextTet.title,
    tetCountdown: `${diffDays}d`,
  };
}

export interface DayReportMeta {
  dateIso: string;
  solarDateVi: string;
  weekdayVi: string;
  weeknum: string;
  paydayCountdown: string;
  tetTitle: string;
  tetCountdown: string;
  isWeekend: boolean;
  isSunday: boolean;
  lunarDay: number;
  lunarMonth: number;
  lunarYear: number;
  lunarDateStr: string;
  lunarDateVi: string;
  isHoliday: boolean;
  holidayName: string;
  suggestedDayType: OvertimeDayType;
}

export function computeDayReportMeta(dateIso: string): DayReportMeta {
  const match = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const now = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();

  const yy = now.getFullYear();
  const mm = now.getMonth() + 1;
  const dd = now.getDate();
  const dayOfWeek = now.getDay();
  const weekdayVi = WEEKDAYS_VI_TITLE[dayOfWeek] ?? '';
  const isSunday = dayOfWeek === 0;
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  const solarDateVi = `${String(dd).padStart(2, '0')}/${String(mm).padStart(
    2,
    '0'
  )}/${yy}`;
  const weeknum = formatWeeknum(now);
  const paydayCountdown = getPaydayCountdown(dateIso);
  const { tetTitle, tetCountdown } = getTetCountdown(dateIso);

  const lunar = solarToLunar(dd, mm, yy);
  const lunarDateVi = `${String(lunar.day).padStart(2, '0')}/${String(
    lunar.month
  ).padStart(2, '0')}/${lunar.year}`;
  const lunarDateStr = `${String(lunar.day).padStart(2, '0')}/${String(
    lunar.month
  ).padStart(2, '0')}${lunar.isLeap ? ' (Nhuận)' : ''} ÂL`;

  const mmdd = `${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  let holidayName = FIXED_SOLAR_HOLIDAYS[mmdd] || '';

  if (!holidayName && lunar.month === 1 && lunar.day >= 1 && lunar.day <= 5) {
    holidayName = 'Tết Nguyên Đán';
  } else if (!holidayName && lunar.month === 3 && lunar.day === 10) {
    holidayName = 'Giỗ Tổ Hùng Vương (10/3 ÂL)';
  }

  const isHoliday = Boolean(holidayName);
  const suggestedDayType: OvertimeDayType = isHoliday
    ? 'Ngày lễ'
    : isWeekend
    ? 'Cuối tuần'
    : 'Ngày thường';

  return {
    dateIso,
    solarDateVi,
    weekdayVi,
    weeknum,
    paydayCountdown,
    tetTitle,
    tetCountdown,
    isWeekend,
    isSunday,
    lunarDay: lunar.day,
    lunarMonth: lunar.month,
    lunarYear: lunar.year,
    lunarDateStr,
    lunarDateVi,
    isHoliday,
    holidayName,
    suggestedDayType,
  };
}
