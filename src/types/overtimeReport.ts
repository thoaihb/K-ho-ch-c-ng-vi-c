import { OvertimeDayType, TeamMember } from './workplan';
import { computeDayReportMeta } from '../utils/lunarDate';

export interface DailyOvertimeMemberEntry {
  memberId: string;
  memberName: string;
  memberRole: string;
  isAttending: boolean;
  isLeave: boolean;
  isFullTime: boolean;
  startTime: string;
  endTime: string;
  hours: number;
  actualEndTime?: string;
  actualHours?: number;
  actualVarianceReason?: string;
  planCompletion?: string;
  notes: string;
  actualUpdatedAt?: string;
  actualUpdatedBy?: string;
}

export type DailyOvertimeMemberItem = DailyOvertimeMemberEntry;

export interface DailyOvertimeReport {
  date: string; // YYYY-MM-DD
  dayType: OvertimeDayType;
  reason: string;
  machineName?: string;
  location?: string;
  updatedAt?: string;
  updatedBy?: string;
  members: DailyOvertimeMemberEntry[];
}

export interface DecodedOvertimeNotesV2 {
  v: 2;
  isAttending: boolean;
  isLeave: boolean;
  isFullTime: boolean;
  startTime: string;
  endTime: string;
  hours: number;
  actualEndTime?: string;
  actualHours?: number;
  actualVarianceReason?: string;
  planCompletion?: string;
  notes: string;
  actualUpdatedAt?: string;
  actualUpdatedBy?: string;
  dayMembersSummary?: Array<{
    memberId: string;
    isAttending: boolean;
    isLeave: boolean;
    isFullTime: boolean;
    startTime: string;
    endTime: string;
    hours: number;
    actualEndTime?: string;
    actualHours?: number;
    actualVarianceReason?: string;
    planCompletion?: string;
    notes: string;
  }>;
}

export function isBuiVanThoai(name: string): boolean {
  if (!name) return false;
  const normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
  return (
    normalized.includes('bui van thoai') ||
    normalized === 'thoai' ||
    normalized.startsWith('thoai ')
  );
}

export function getEffectiveMemberHours(
  entry: DailyOvertimeMemberEntry
): number {
  if (entry.isLeave || !entry.isAttending) {
    return 0;
  }
  if (isBuiVanThoai(entry.memberName) && entry.isFullTime) {
    return 0;
  }
  const value =
    typeof entry.actualHours === 'number' && Number.isFinite(entry.actualHours)
      ? entry.actualHours
      : entry.hours;
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : 0;
}

export interface OvertimeRowDisplayInfo {
  isThoai: boolean;
  isLeave: boolean;
  isFullTimeDisplay: boolean;
  startTimeDisplay: string;
  endTimeDisplay: string;
  effectiveHours: number;
  totalHoursDisplay: string;
}

export function resolveOvertimeRowDisplay(
  m: DailyOvertimeMemberEntry,
  fallbackStart: string
): OvertimeRowDisplayInfo {
  const isThoai = isBuiVanThoai(m.memberName);
  const isLeave = Boolean(m.isLeave);

  if (isLeave) {
    return {
      isThoai,
      isLeave: true,
      isFullTimeDisplay: false,
      startTimeDisplay: '—',
      endTimeDisplay: 'Nghỉ',
      effectiveHours: 0,
      totalHoursDisplay: '—',
    };
  }

  const effHours = getEffectiveMemberHours(m);
  const actualEnd = m.actualEndTime?.trim() || '';
  const plannedEnd = m.endTime?.trim() || '';
  const rawEnd = actualEnd || plannedEnd;
  const startTimeDisplay = m.startTime?.trim() || fallbackStart;

  if (isThoai) {
    const hasExplicitThoaiOvertime =
      Boolean(m.isAttending) &&
      (effHours > 0 || m.hours > 0 || Boolean(actualEnd) || Boolean(plannedEnd));
    if (!hasExplicitThoaiOvertime) {
      return {
        isThoai: true,
        isLeave: false,
        isFullTimeDisplay: true,
        startTimeDisplay,
        endTimeDisplay: 'Full time',
        effectiveHours: 0,
        totalHoursDisplay: '0h',
      };
    }
    const displayHours = effHours > 0 ? effHours : m.hours > 0 ? m.hours : 0;
    return {
      isThoai: true,
      isLeave: false,
      isFullTimeDisplay: false,
      startTimeDisplay,
      endTimeDisplay: rawEnd,
      effectiveHours: displayHours,
      totalHoursDisplay: displayHours > 0 ? `${displayHours}h` : '—',
    };
  }

  // Tất cả nhân sự còn lại: KHÔNG BAO GIỜ hiển thị "Full time" hay gộp cột
  if (!m.isAttending && !actualEnd && effHours <= 0) {
    return {
      isThoai: false,
      isLeave: false,
      isFullTimeDisplay: false,
      startTimeDisplay,
      endTimeDisplay: '',
      effectiveHours: 0,
      totalHoursDisplay: '—',
    };
  }

  const endTimeDisplay = actualEnd || (m.isAttending ? plannedEnd : '');
  const displayHours =
    effHours > 0
      ? effHours
      : m.isAttending && m.hours > 0 && Boolean(endTimeDisplay)
      ? m.hours
      : 0;

  return {
    isThoai: false,
    isLeave: false,
    isFullTimeDisplay: false,
    startTimeDisplay,
    endTimeDisplay,
    effectiveHours: displayHours,
    totalHoursDisplay: displayHours > 0 ? `${displayHours}h` : '—',
  };
}

export function createEmptyDailyReport(
  date: string,
  members: TeamMember[],
  reason = ''
): DailyOvertimeReport {
  const meta = computeDayReportMeta(date);
  const isWeekendMode = meta.isSunday || meta.suggestedDayType === 'Cuối tuần';
  const defaultStartTime = isWeekendMode ? '07h30' : '16h10';
  const seenIds = new Set<string>();
  const uniqueMembers: TeamMember[] = [];
  for (const m of members) {
    const id = m.id?.trim();
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    uniqueMembers.push(m);
  }
  return {
    date,
    dayType: meta.suggestedDayType,
    reason,
    members: uniqueMembers.map((m) => {
      const fullTime = isBuiVanThoai(m.name);
      return {
        memberId: m.id,
        memberName: m.name,
        memberRole: m.role,
        isAttending: false,
        isLeave: false,
        isFullTime: fullTime,
        startTime: defaultStartTime,
        endTime: '',
        hours: 0,
        actualEndTime: '',
        actualHours: undefined,
        actualVarianceReason: '',
        planCompletion: '',
        notes: '',
      };
    }),
  };
}

export function encodeOvertimeNotes(
  memberEntry: DailyOvertimeMemberEntry,
  allDayMembers?: DailyOvertimeMemberEntry[]
): string {
  const payload: DecodedOvertimeNotesV2 = {
    v: 2,
    isAttending: Boolean(memberEntry.isAttending),
    isLeave: Boolean(memberEntry.isLeave),
    isFullTime: Boolean(memberEntry.isFullTime),
    startTime: memberEntry.startTime || '',
    endTime: memberEntry.endTime || '',
    hours: Number(memberEntry.hours) || 0,
    ...(memberEntry.actualEndTime
      ? { actualEndTime: memberEntry.actualEndTime }
      : {}),
    ...(typeof memberEntry.actualHours === 'number'
      ? { actualHours: memberEntry.actualHours }
      : {}),
    ...(memberEntry.actualVarianceReason
      ? { actualVarianceReason: memberEntry.actualVarianceReason }
      : {}),
    ...(memberEntry.planCompletion
      ? { planCompletion: memberEntry.planCompletion }
      : {}),
    notes: memberEntry.notes || '',
    ...(memberEntry.actualUpdatedAt
      ? { actualUpdatedAt: memberEntry.actualUpdatedAt }
      : {}),
    ...(memberEntry.actualUpdatedBy
      ? { actualUpdatedBy: memberEntry.actualUpdatedBy }
      : {}),
    ...(Array.isArray(allDayMembers)
      ? {
          dayMembersSummary: allDayMembers.map((m) => ({
            memberId: m.memberId,
            isAttending: Boolean(m.isAttending),
            isLeave: Boolean(m.isLeave),
            isFullTime: Boolean(m.isFullTime),
            startTime: m.startTime || '',
            endTime: m.endTime || '',
            hours: Number(m.hours) || 0,
            ...(m.actualEndTime ? { actualEndTime: m.actualEndTime } : {}),
            ...(typeof m.actualHours === 'number'
              ? { actualHours: m.actualHours }
              : {}),
            ...(m.actualVarianceReason
              ? { actualVarianceReason: m.actualVarianceReason }
              : {}),
            ...(m.planCompletion ? { planCompletion: m.planCompletion } : {}),
            notes: m.notes || '',
          })),
        }
      : {}),
  };

  return JSON.stringify(payload);
}

export function decodeOvertimeNotes(
  notes?: string | null
): DecodedOvertimeNotesV2 | null {
  if (!notes) return null;
  const trimmed = notes.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<DecodedOvertimeNotesV2>;
    if (parsed && parsed.v === 2) {
      return parsed as DecodedOvertimeNotesV2;
    }
    return null;
  } catch {
    return null;
  }
}
