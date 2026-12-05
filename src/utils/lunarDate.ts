/**
 * Accurate Vietnamese Lunar Calendar & Date Meta Helpers
 * Implements Solar-to-Lunar conversion, ISO week number,
 * payday countdown, and Tet countdown matching the automation template.
 */

export interface LunarDateResult {
  lunarDay: number;
  lunarMonth: number;
  lunarYear: number;
  isLeapMonth: boolean;
  yearCanChi: string;
  formatted: string;
}

export interface DayReportMeta {
  solarDate: string; // YYYY-MM-DD
  solarDateVi: string; // DD/MM/YYYY
  weekdayVi: string; // Thứ Năm, Thứ Sáu...
  weeknum: string; // W49
  lunarDateVi: string; // 25/10/2026 (Bính Ngọ)
  paydayCountdown: string; // 12d
  paydayDays: number;
  tetTitle: string; // Tết Đinh Mùi
  tetCountdown: string; // 65d
  tetDays: number;
}

// Year Can Chi names
const CAN = ['Canh', 'Tân', 'Nhâm', 'Quý', 'Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ'];
const CHI = [
  'Thân',
  'Dậu',
  'Tuất',
  'Hợi',
  'Tý',
  'Sửu',
  'Dần',
  'Mão',
  'Thìn',
  'Tỵ',
  'Ngọ',
  'Mùi',
];

export function getCanChiYear(year: number): string {
  const can = CAN[year % 10];
  const chi = CHI[year % 12];
  return `${can} ${chi}`;
}

/**
 * Astronomical Julian Day calculation
 */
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
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}

function getNewMoonDay(k: number, timeZone: number): number {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = Math.PI / 180;
  let Jd1 =
    2415020.75933 +
    29.53058868 * k +
    0.0001178 * T2 -
    0.000000155 * T3;
  Jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
  let C1 =
    (0.1734 - 0.000393 * T) * Math.sin(M * dr) +
    0.0021 * Math.sin(2 * dr * M);
  C1 -= 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(2 * dr * Mpr);
  C1 -= 0.0004 * Math.sin(3 * dr * Mpr);
  C1 += 0.0104 * Math.sin(2 * dr * F) - 0.0051 * Math.sin((M + Mpr) * dr);
  C1 -= 0.0074 * Math.sin((M - Mpr) * dr) + 0.0004 * Math.sin((2 * F + M) * dr);
  C1 -= 0.0004 * Math.sin((2 * F - M) * dr) - 0.0006 * Math.sin((2 * F + Mpr) * dr);
  C1 += 0.001 * Math.sin((2 * F - Mpr) * dr) + 0.0005 * Math.sin((2 * Mpr + M) * dr);
  const deltat =
    T < -4
      ? -0.00002 + 0.000297 * T + 0.000026 * T2
      : -0.000041 + 0.00003 * T;
  const Jd = Jd1 + C1 - deltat;
  return Math.floor(Jd + 0.5 + timeZone / 24);
}

function getSunLongitude(jdn: number, timeZone: number): number {
  const T = (jdn - 2451545.0 + 0.5 - timeZone / 24) / 36525;
  const T2 = T * T;
  const dr = Math.PI / 180;
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
  let DL =
    (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M);
  let L = (L0 + DL) * dr;
  L = L - Math.PI * 2 * Math.floor(L / (Math.PI * 2));
  return Math.floor((L / Math.PI) * 6);
}

function getLunarMonth11(yy: number, timeZone: number): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

/**
 * Standard Vietnamese Lunar Date Converter (UTC+7)
 */
export function getLunarDate(
  day: number,
  month: number,
  year: number,
  timeZone = 7
): LunarDateResult {
  const currentJd = jdFromDate(day, month, year);
  const k = Math.floor((currentJd - 2415021.0769986) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > currentJd) {
    monthStart = getNewMoonDay(k, timeZone);
  }
  let a11 = getLunarMonth11(year, timeZone);
  let b11 = a11;
  let lunarYear = year;
  if (a11 >= monthStart) {
    lunarYear = year - 1;
    a11 = getLunarMonth11(year - 1, timeZone);
  } else {
    b11 = getLunarMonth11(year + 1, timeZone);
  }

  const lunarDay = currentJd - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let isLeapMonth = false;
  let lunarMonth = diff + 11;

  if (b11 - a11 > 365) {
    const leapMonthDiff = Math.floor((b11 - a11) / 29);
    let leap = -1;
    for (let i = 0; i < leapMonthDiff; i++) {
      const nm1 = getNewMoonDay(Math.floor((a11 - 2415021) / 29.530588853) + i, timeZone);
      const nm2 = getNewMoonDay(Math.floor((a11 - 2415021) / 29.530588853) + i + 1, timeZone);
      if (getSunLongitude(nm1, timeZone) === getSunLongitude(nm2, timeZone)) {
        leap = i;
        break;
      }
    }
    if (diff >= leap && leap >= 0) {
      lunarMonth = diff + 10;
      if (diff === leap) {
        isLeapMonth = true;
      }
    }
  }

  if (lunarMonth > 12) {
    lunarMonth = lunarMonth - 12;
  }
  if (lunarMonth >= 11 && diff < 4) {
    lunarYear = year - 1;
  }

  const canChi = getCanChiYear(lunarYear);
  const padDay = String(lunarDay).padStart(2, '0');
  const padMonth = String(lunarMonth).padStart(2, '0');
  const displayYear = lunarMonth <= 11 ? year : lunarYear;

  return {
    lunarDay,
    lunarMonth,
    lunarYear: displayYear,
    isLeapMonth,
    yearCanChi: canChi,
    formatted: `${padDay}/${padMonth}/${displayYear}${isLeapMonth ? ' (Nhuận)' : ''}`,
  };
}

const WEEKDAY_NAMES_VI = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

export function getWeekdayVi(date: Date): string {
  return WEEKDAY_NAMES_VI[date.getDay()] ?? 'Thứ Năm';
}

/**
 * ISO 8601 Week Number (matching Excel WEEKNUM / W49)
 */
export function getIsoWeekNumber(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function formatWeeknum(d: Date): string {
  const num = getIsoWeekNumber(d);
  return `W${String(num).padStart(2, '0')}`;
}

/**
 * Payday countdown: Payday is 15th of the month.
 * If current date is <= 15th, countdown = (15 - day)
 * If current date > 15th, countdown = days until next month's 15th
 */
export function getPaydayCountdown(d: Date): { text: string; days: number } {
  const currentDay = d.getDate();
  const currentMonth = d.getMonth();
  const currentYear = d.getFullYear();

  let targetDate: Date;
  if (currentDay <= 15) {
    targetDate = new Date(currentYear, currentMonth, 15);
  } else {
    targetDate = new Date(currentYear, currentMonth + 1, 15);
  }

  const diffTime = targetDate.getTime() - new Date(currentYear, currentMonth, currentDay).getTime();
  const diffDays = Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
  return {
    text: `${diffDays}d`,
    days: diffDays,
  };
}

/**
 * Known Tet Lunar New Year Dates (Mùng 1 Tết)
 */
const TET_DATES: Record<number, { date: string; canChi: string }> = {
  2024: { date: '2024-02-10', canChi: 'Giáp Thìn' },
  2025: { date: '2025-01-29', canChi: 'Ất Tỵ' },
  2026: { date: '2026-02-17', canChi: 'Bính Ngọ' },
  2027: { date: '2027-02-06', canChi: 'Đinh Mùi' },
  2028: { date: '2028-01-26', canChi: 'Mậu Thân' },
  2029: { date: '2029-02-13', canChi: 'Kỷ Dậu' },
  2030: { date: '2030-02-03', canChi: 'Canh Tuất' },
};

/**
 * Tet countdown matching the user's template (e.g. 03/12/2026 -> Tết Đinh Mùi: 65d)
 */
export function getTetCountdown(d: Date): {
  title: string;
  countdown: string;
  days: number;
} {
  const currentIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;

  // Find the next upcoming Tet
  let nextTetYear = d.getFullYear();
  let tetEntry = TET_DATES[nextTetYear];

  if (!tetEntry || currentIso >= tetEntry.date) {
    nextTetYear = d.getFullYear() + 1;
    tetEntry = TET_DATES[nextTetYear] ?? {
      date: `${nextTetYear}-02-06`,
      canChi: getCanChiYear(nextTetYear),
    };
  }

  const [tY, tM, tD] = tetEntry.date.split('-').map(Number);
  const tetDateObj = new Date(tY, tM - 1, tD);
  const curDateObj = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  const diffTime = tetDateObj.getTime() - curDateObj.getTime();
  const diffDays = Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

  return {
    title: `Tết ${tetEntry.canChi}`,
    countdown: `${diffDays}d`,
    days: diffDays,
  };
}

/**
 * Compute all header metadata for a given solar date string (YYYY-MM-DD)
 */
export function computeDayReportMeta(isoDate: string): DayReportMeta {
  let dateObj: Date;
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    dateObj = new Date();
  } else {
    const [y, m, d] = isoDate.split('-').map(Number);
    dateObj = new Date(y, m - 1, d);
  }

  const y = dateObj.getFullYear();
  const m = dateObj.getMonth() + 1;
  const d = dateObj.getDate();

  const padDay = String(d).padStart(2, '0');
  const padMonth = String(m).padStart(2, '0');
  const solarDateVi = `${padDay}/${padMonth}/${y}`;

  const lunar = getLunarDate(d, m, y);
  const weekdayVi = getWeekdayVi(dateObj);
  const weeknum = formatWeeknum(dateObj);
  const payday = getPaydayCountdown(dateObj);
  const tet = getTetCountdown(dateObj);

  return {
    solarDate: `${y}-${padMonth}-${padDay}`,
    solarDateVi,
    weekdayVi,
    weeknum,
    lunarDateVi: lunar.formatted,
    paydayCountdown: payday.text,
    paydayDays: payday.days,
    tetTitle: tet.title,
    tetCountdown: tet.countdown,
    tetDays: tet.days,
  };
}

/**
 * Parse time string like '16h10', '18h10', '16:10', '18:10' into minutes from 00:00
 */
export function parseTimeToMinutes(t: string): number | null {
  if (!t) return null;
  const clean = t.trim().toLowerCase().replace(':', 'h');

  // Check format like 16h10 or 16h
  const match = clean.match(/^(\d{1,2})h(\d{1,2})?$/);
  if (match) {
    const hours = Number(match[1]);
    const minutes = match[2] ? Number(match[2]) : 0;
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return hours * 60 + minutes;
  }

  // Check format like 1610 (HHmm) or 830 (Hmm)
  const numMatch = clean.match(/^(\d{1,2})(\d{2})$/);
  if (numMatch) {
    const hours = Number(numMatch[1]);
    const minutes = Number(numMatch[2]);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return hours * 60 + minutes;
  }

  // Check single number e.g. "16" -> 16:00
  const singleNum = clean.match(/^(\d{1,2})$/);
  if (singleNum) {
    const hours = Number(singleNum[1]);
    if (hours >= 0 && hours <= 23) return hours * 60;
  }

  return null;
}

/**
 * Format minutes into display e.g. 16h10
 */
export function formatMinutesToTime(totalMins: number): string {
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (m === 0) return `${h}h00`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

/**
 * Normalize input time e.g. '16:10' -> '16h10'
 */
export function normalizeTimeString(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return '';
  const parsed = parseTimeToMinutes(trimmed);
  if (parsed === null) return trimmed;
  return formatMinutesToTime(parsed);
}

/**
 * Calculate raw elapsed hours between start and end (without dinner deduction)
 */
export function calculateRawElapsedHours(start: string, end: string): number {
  const startMins = parseTimeToMinutes(start);
  const endMins = parseTimeToMinutes(end);
  if (startMins === null || endMins === null) return 0;

  let diffMins = endMins - startMins;
  // Hỗ trợ tăng ca qua đêm (ví dụ: 22:00 đến 02:00 sáng hôm sau)
  // Nếu giờ kết thúc nhỏ hơn giờ bắt đầu, tự động cộng thêm 24 giờ (1440 phút)
  if (diffMins < 0) {
    diffMins += 24 * 60;
  }
  if (diffMins <= 0) return 0;
  if (diffMins > 24 * 60) diffMins = 24 * 60;
  const hours = diffMins / 60;
  return Number(hours.toFixed(2));
}

/**
 * Check if the 0.5h dinner deduction applies (raw hours >= 3.5)
 */
export function isDinnerDeductionApplied(rawHours: number): boolean {
  return rawHours >= 3.5;
}

/**
 * Calculate net overtime hours with dinner break deduction:
 * 1. Compute raw duration (end - start).
 * 2. If raw duration >= 3.5h: automatically deduct 0.5h for dinner break.
 *    (e.g. 16:10 -> 19:40 = 3.5h raw -> 3.0h net; 16:10 -> 20:10 = 4.0h raw -> 3.5h net; 22:00 -> 02:00 = 4.0h raw -> 3.5h net)
 * 3. If raw duration < 3.5h: keep actual hours without deduction.
 *    (e.g. 16:10 -> 18:10 = 2.0h net)
 */
export function calculateElapsedHours(start: string, end: string): number {
  const rawHours = calculateRawElapsedHours(start, end);
  if (rawHours <= 0) return 0;
  if (rawHours >= 3.5) {
    const net = Math.max(0, rawHours - 0.5);
    return Number(net.toFixed(2));
  }
  return Number(rawHours.toFixed(2));
}

/**
 * Format hours to display e.g. 2 -> '2h', 2.5 -> '2.5h'
 */
export function formatElapsedHours(hours: number): string {
  if (hours <= 0) return '—';
  if (Number.isInteger(hours)) return `${hours}h`;
  return `${hours.toFixed(1)}h`;
}
