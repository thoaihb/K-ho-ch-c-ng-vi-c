import {
  IncidentEntry,
  MachineProject,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { getIncidentSeverity } from './operations';
import { calculateWeightedHours } from './overtime';
import {
  SparePartViewItem,
  computeSparePartStats,
  toSparePartViewItem,
} from './spareParts';
import { clampProgress, getTodayIsoDate, isTaskOverdue } from './workplan';

export type MyTaskUrgencyBucket = 'overdue' | 'today' | 'soon' | 'other';

export interface PrioritizedDashboardTask {
  task: WorkTask;
  bucket: MyTaskUrgencyBucket;
  dayDiff: number | null;
}

export interface DashboardMetrics {
  myUnfinishedCount: number;
  myInProgressCount: number;
  myPausedCount: number;
  workshopOverdueCount: number;
  unresolvedIncidentsCount: number;
  criticalUnresolvedIncidentsCount: number;
  lowStockSparePartsCount: number;
  outOfStockSparePartsCount: number;
  lowOnlySparePartsCount: number;
  pendingMaterialsToOrderCount: number;
  activeMachinesCount: number;
  totalMachinesCount: number;
  currentMonthOvertimeHours: number;
  currentMonthWeightedOvertimeHours: number;
  myCurrentMonthOvertimeHours: number;
}

const BUCKET_RANK: Record<MyTaskUrgencyBucket, number> = {
  overdue: 0,
  today: 1,
  soon: 2,
  other: 3,
};

export function parseIsoDateDiffDays(
  targetIso: string,
  baseIso: string
): number | null {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(targetIso) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(baseIso)
  ) {
    return null;
  }
  const [ty, tm, td] = targetIso.split('-').map(Number);
  const [by, bm, bd] = baseIso.split('-').map(Number);
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const baseUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((targetUtc - baseUtc) / 86_400_000);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function isUserAssignedToWorkTask(
  userId: string | undefined | null,
  task: Pick<WorkTask, 'assigneeId' | 'assigneeIds'>
): boolean {
  if (!userId) return false;
  if (Array.isArray(task.assigneeIds) && task.assigneeIds.length > 0) {
    return task.assigneeIds.includes(userId);
  }
  return task.assigneeId === userId;
}

export function getMyTaskPriorityBucket(
  task: Pick<WorkTask, 'targetDate' | 'status'>,
  todayIso: string = getTodayIsoDate()
): { bucket: MyTaskUrgencyBucket; dayDiff: number | null } {
  const dayDiff = parseIsoDateDiffDays(task.targetDate, todayIso);
  if (isTaskOverdue(task, todayIso) || (dayDiff !== null && dayDiff < 0)) {
    return { bucket: 'overdue', dayDiff };
  }
  if (dayDiff === 0) {
    return { bucket: 'today', dayDiff };
  }
  if (dayDiff !== null && dayDiff > 0 && dayDiff <= 3) {
    return { bucket: 'soon', dayDiff };
  }
  return { bucket: 'other', dayDiff };
}

export function getMyPrioritizedTasks(
  tasks: WorkTask[],
  userId: string | undefined | null,
  todayIso: string = getTodayIsoDate()
): PrioritizedDashboardTask[] {
  if (!userId) return [];

  return tasks
    .filter((task) => {
      if (!isUserAssignedToWorkTask(userId, task)) return false;
      if (task.status === 'Hoàn thành') return false;
      if (clampProgress(task.progress) >= 100) return false;
      return true;
    })
    .map((task) => {
      const { bucket, dayDiff } = getMyTaskPriorityBucket(task, todayIso);
      return { task, bucket, dayDiff };
    })
    .sort((a, b) => {
      const rankDiff = BUCKET_RANK[a.bucket] - BUCKET_RANK[b.bucket];
      if (rankDiff !== 0) return rankDiff;

      const dateA = a.task.targetDate || '9999-12-31';
      const dateB = b.task.targetDate || '9999-12-31';
      if (dateA !== dateB) return dateA.localeCompare(dateB);

      return a.task.createdAt.localeCompare(b.task.createdAt);
    });
}

export function getPrioritizedOpenIncidents(
  entries: IncidentEntry[]
): IncidentEntry[] {
  return entries
    .filter((entry) => entry.status !== 'Đã khắc phục')
    .sort((a, b) => {
      const sevA = getIncidentSeverity(a) === 'critical' ? 0 : 1;
      const sevB = getIncidentSeverity(b) === 'critical' ? 0 : 1;
      if (sevA !== sevB) return sevA - sevB;

      const statusRankA = a.status === 'Đang xử lý' ? 0 : 1;
      const statusRankB = b.status === 'Đang xử lý' ? 0 : 1;
      if (statusRankA !== statusRankB) return statusRankA - statusRankB;

      return (b.occurredAt || '').localeCompare(a.occurredAt || '');
    });
}

export function getLowStockSpareParts(
  sparePartMaterials: MaterialItem[]
): SparePartViewItem[] {
  return sparePartMaterials
    .map(toSparePartViewItem)
    .filter((item) => item.stockStatus === 'out' || item.stockStatus === 'low')
    .sort((a, b) => {
      if (a.stockStatus !== b.stockStatus) {
        return a.stockStatus === 'out' ? -1 : 1;
      }
      return a.quantity - b.quantity;
    });
}

export function computeDashboardMetrics({
  currentUser,
  tasks,
  machines,
  incidents,
  purchaseMaterials,
  sparePartMaterials,
  overtimeEntries,
  todayIso = getTodayIsoDate(),
}: {
  currentUser?: TeamMember | null;
  tasks: WorkTask[];
  machines: MachineProject[];
  incidents: IncidentEntry[];
  purchaseMaterials: MaterialItem[];
  sparePartMaterials: MaterialItem[];
  overtimeEntries: OvertimeEntry[];
  todayIso?: string;
}): DashboardMetrics {
  let myUnfinishedCount = 0;
  let myInProgressCount = 0;
  let myPausedCount = 0;
  let workshopOverdueCount = 0;

  for (const task of tasks) {
    if (isTaskOverdue(task, todayIso)) {
      workshopOverdueCount += 1;
    }
    if (
      currentUser &&
      isUserAssignedToWorkTask(currentUser.id, task) &&
      (task.status === 'Đang thực hiện' || task.status === 'Tạm dừng')
    ) {
      myUnfinishedCount += 1;
      if (task.status === 'Đang thực hiện') myInProgressCount += 1;
      else myPausedCount += 1;
    }
  }

  let unresolvedIncidentsCount = 0;
  let criticalUnresolvedIncidentsCount = 0;
  for (const inc of incidents) {
    if (inc.status !== 'Đã khắc phục') {
      unresolvedIncidentsCount += 1;
      if (getIncidentSeverity(inc) === 'critical') {
        criticalUnresolvedIncidentsCount += 1;
      }
    }
  }

  const spareStats = computeSparePartStats(
    sparePartMaterials.map(toSparePartViewItem)
  );

  const pendingMaterialsToOrderCount = purchaseMaterials.filter(
    (m) => m.status === 'Cần đặt'
  ).length;

  const activeMachinesCount = machines.filter(
    (m) => m.status === 'Đang triển khai' || m.status === 'Chạy thử FAT/SAT'
  ).length;

  const currentMonth = todayIso.slice(0, 7);
  let currentMonthOvertimeHours = 0;
  let currentMonthWeightedOvertimeHours = 0;
  let myCurrentMonthOvertimeHours = 0;

  for (const entry of overtimeEntries) {
    if (!entry.date || !entry.date.startsWith(currentMonth)) continue;
    const hrs = Number.isFinite(entry.hours) ? entry.hours : 0;
    currentMonthOvertimeHours += hrs;
    currentMonthWeightedOvertimeHours += calculateWeightedHours(
      hrs,
      entry.dayType
    );
    if (currentUser && entry.memberId === currentUser.id) {
      myCurrentMonthOvertimeHours += hrs;
    }
  }

  return {
    myUnfinishedCount,
    myInProgressCount,
    myPausedCount,
    workshopOverdueCount,
    unresolvedIncidentsCount,
    criticalUnresolvedIncidentsCount,
    lowStockSparePartsCount: spareStats.belowMinCount,
    outOfStockSparePartsCount: spareStats.outCount,
    lowOnlySparePartsCount: spareStats.lowOnlyCount,
    pendingMaterialsToOrderCount,
    activeMachinesCount,
    totalMachinesCount: machines.length,
    currentMonthOvertimeHours: Math.round(currentMonthOvertimeHours * 100) / 100,
    currentMonthWeightedOvertimeHours:
      Math.round(currentMonthWeightedOvertimeHours * 100) / 100,
    myCurrentMonthOvertimeHours:
      Math.round(myCurrentMonthOvertimeHours * 100) / 100,
  };
}

export function formatVietnameseTodayLabel(now: Date = new Date()): string {
  try {
    const raw = new Intl.DateTimeFormat('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(now);
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  } catch {
    return getTodayIsoDate(now);
  }
}
