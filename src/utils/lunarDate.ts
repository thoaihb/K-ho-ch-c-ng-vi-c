import { OvertimeDayType } from '../types/workplan';

/**
 * Parse Vietnamese/standard time strings like "16h10", "16:10", "16h", "18.5"
 * into decimal hours from 00:00.
 */
export function parseTimeToHours(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;

  // Match "16h10", "16h", "16:10", "16:30"
  const hmMatch = cleaned.match(/^(\d{1,2})\s*[h:]\s*(\d{0,2})$/);
  if (hmMatch) {
    const h = Number(hmMatch[1]);
    const m = hmMatch[2] ? Number(hmMatch[2]) : 0;
    if (h >= 0 && h <= 24 && m >= 0 && m < 60) {
      return h + m / 60;
    }
  }

  // Fallback numeric hours e.g. "16.5"
  const num = Number(cleaned);
  if (Number.isFinite(num) && num >= 0 && num <= 24) {
    return num;
  }

  return null;
}

/**
 * Calculate overtime hours between startTime and endTime.
 * Applies the team's meal-break deduction rule: shifts >= 3.5h deduct 0.5h dinner break.
 */
export function calculateElapsedHours(
  startTime: string,
  endTime: string
): number {
  const start = parseTimeToHours(startTime);
  const end = parseTimeToHours(endTime);
  if (start === null || end === null) return 0;

  let diff = end - start;
  if (diff < 0) {
    diff += 24;
  }
  if (diff <= 0) return 0;

  if (diff >= 3.5) {
    diff -= 0.5;
  }

  return Math.round(Math.max(0, diff) * 100) / 100;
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

export interface DayReportMeta {
  dateIso: string;
  weekdayVi: string;
  isWeekend: boolean;
  isSunday: boolean;
  lunarDay: number;
  lunarMonth: number;
  lunarYear: number;
  lunarDateStr: string;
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
  const weekdayVi = WEEKDAYS_VI[dayOfWeek] ?? '';
  const isSunday = dayOfWeek === 0;
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  const lunar = solarToLunar(dd, mm, yy);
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
    weekdayVi,
    isWeekend,
    isSunday,
    lunarDay: lunar.day,
    lunarMonth: lunar.month,
    lunarYear: lunar.year,
    lunarDateStr,
    isHoliday,
    holidayName,
    suggestedDayType,
  };
}
