import { OvertimeDayType, TeamMember } from './workplan';
import { DayReportMeta, calculateElapsedHours, computeDayReportMeta } from '../utils/lunarDate';

export interface DailyOvertimeMemberItem {
  memberId: string;
  memberName: string;
  isAttending: boolean;
  isLeave: boolean;
  isFullTime: boolean;
  startTime: string; // e.g. '16h10'
  endTime: string; // e.g. '18h10'
  hours: number; // e.g. 2
  planCompletion: string; // Kế hoạch hoàn thành
  notes: string; // Ghi chú
}

export interface DailyOvertimeReport {
  date: string; // YYYY-MM-DD
  reason: string; // Lý do phát sinh giờ công chung
  dayType: OvertimeDayType;
  members: DailyOvertimeMemberItem[];
  meta?: DayReportMeta;
  updatedAt?: string;
  updatedBy?: string;
}

export const DAILY_OVERTIME_REPORTS_STORAGE_KEY =
  'automation_team_daily_overtime_reports_v2';

export function isBuiVanThoai(name: string): boolean {
  if (!name) return false;
  const clean = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return clean.includes('bui van thoai') || clean === 'thoai' || clean.includes('van thoai');
}

export const DEFAULT_OVERTIME_REASON = `1. Lắp ráp máy tự động SQ2118
   - Máy hàn tự động.
   - Máy kiểm tra.
   Máy nhỏ keo Epoxy.`;

/**
 * Creates or normalizes a daily overtime report for a specified date and team members
 */
export function createEmptyDailyReport(
  date: string,
  members: TeamMember[],
  savedReason?: string
): DailyOvertimeReport {
  const meta = computeDayReportMeta(date);

  // Sort members: Bùi Văn Thoại ALWAYS at index 0 (STT 1)
  const sortedMembers = [...members].sort((a, b) => {
    const isAThoai = isBuiVanThoai(a.name);
    const isBThoai = isBuiVanThoai(b.name);
    if (isAThoai && !isBThoai) return -1;
    if (!isAThoai && isBThoai) return 1;
    return a.name.localeCompare(b.name, 'vi');
  });

  // Default active sample members matching image if first time
  const sampleCheckedNames = [
    'bui van thoai',
    'nguyen van bang',
    'le manh chien',
    'nguyen van hoang',
    'du truong nam',
  ];

  const memberItems: DailyOvertimeMemberItem[] = sortedMembers.map((m) => {
    const isThoai = isBuiVanThoai(m.name);
    const cleanName = m.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const isSampleChecked = isThoai || sampleCheckedNames.some((n) => cleanName.includes(n));

    return {
      memberId: m.id,
      memberName: m.name,
      isAttending: isSampleChecked,
      isLeave: false,
      isFullTime: isThoai,
      startTime: '16h10',
      endTime: isThoai ? '' : '18h10',
      hours: isThoai ? 0 : calculateElapsedHours('16h10', '18h10'),
      planCompletion: '',
      notes: '',
    };
  });

  const dayType: OvertimeDayType =
    meta.weekdayVi === 'Chủ Nhật' || meta.weekdayVi === 'Thứ Bảy'
      ? 'Cuối tuần'
      : 'Ngày thường';

  return {
    date,
    reason: savedReason || DEFAULT_OVERTIME_REASON,
    dayType,
    members: memberItems,
    meta,
  };
}

/**
 * Load all stored daily reports from LocalStorage
 */
export function loadDailyReportsFromStorage(
  storage: Storage
): Record<string, DailyOvertimeReport> {
  try {
    const raw = storage.getItem(DAILY_OVERTIME_REPORTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    return parsed as Record<string, DailyOvertimeReport>;
  } catch {
    return {};
  }
}

/**
 * Save all daily reports to LocalStorage
 */
export function saveDailyReportsToStorage(
  storage: Storage,
  reports: Record<string, DailyOvertimeReport>
): boolean {
  try {
    storage.setItem(
      DAILY_OVERTIME_REPORTS_STORAGE_KEY,
      JSON.stringify(reports)
    );
    return true;
  } catch {
    return false;
  }
}
