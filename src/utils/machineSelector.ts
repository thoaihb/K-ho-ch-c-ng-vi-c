import {
  AuditLogEntry,
  IncidentEntry,
  MachineProject,
  MachineStatus,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { findMachineForRecord } from './machines';

function isMemberAssignedToTask(userId: string, task: WorkTask): boolean {
  if (!userId) return false;
  if (task.assigneeId === userId) return true;
  return Array.isArray(task.assigneeIds) && task.assigneeIds.includes(userId);
}

export const MAX_RECENT_MACHINES = 5;

export type MachineOptionGroupId =
  | 'search'
  | 'pinned'
  | 'relevant'
  | 'active'
  | 'archived';

export interface MachineOptionGroup {
  id: MachineOptionGroupId;
  label: string;
  machines: MachineProject[];
}

export function getPinnedMachinesStorageKey(
  userId: string | null | undefined
): string {
  const safeId = (userId || '').trim() || 'guest';
  return `pinned_machines_${safeId}`;
}

export function getRecentMachinesStorageKey(
  userId: string | null | undefined
): string {
  const safeId = (userId || '').trim() || 'guest';
  return `recent_machines_${safeId}`;
}

/**
 * Chuẩn hóa chuỗi tiếng Việt (bỏ dấu, đổi đ -> d, chữ thường, gộp khoảng trắng)
 * để hỗ trợ tìm kiếm không dấu: "cat day" -> khớp "Máy cắt dây đồng".
 */
export function normalizeVietnameseSearch(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function loadPinnedMachineIds(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string | null | undefined
): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(getPinnedMachinesStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim() && !seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function savePinnedMachineIds(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  userId: string | null | undefined,
  ids: string[]
): void {
  if (!storage) return;
  try {
    const unique = Array.from(
      new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0))
    );
    storage.setItem(getPinnedMachinesStorageKey(userId), JSON.stringify(unique));
  } catch {
    // Ignore storage quota errors
  }
}

export function togglePinnedMachineId(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  userId: string | null | undefined,
  machineId: string
): string[] {
  const current = loadPinnedMachineIds(storage, userId);
  const exists = current.includes(machineId);
  const next = exists
    ? current.filter((id) => id !== machineId)
    : [machineId, ...current];
  savePinnedMachineIds(storage, userId, next);
  return next;
}

export function loadRecentMachineIds(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  userId: string | null | undefined,
  maxCount: number = MAX_RECENT_MACHINES
): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(getRecentMachinesStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim() && !seen.has(item)) {
        seen.add(item);
        result.push(item);
        if (result.length >= maxCount) break;
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function recordRecentMachineId(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  userId: string | null | undefined,
  machineId: string,
  maxCount: number = MAX_RECENT_MACHINES
): string[] {
  if (!machineId || !machineId.trim()) {
    return loadRecentMachineIds(storage, userId, maxCount);
  }
  const current = loadRecentMachineIds(storage, userId, maxCount);
  const next = [machineId, ...current.filter((id) => id !== machineId)].slice(
    0,
    maxCount
  );
  if (storage) {
    try {
      storage.setItem(getRecentMachinesStorageKey(userId), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function isActiveMachineStatus(status: MachineStatus): boolean {
  return status === 'Đang triển khai' || status === 'Chạy thử FAT/SAT';
}

export function matchesMachineSearchQuery(
  machine: MachineProject,
  rawQuery: string
): boolean {
  const normalizedQuery = normalizeVietnameseSearch(rawQuery);
  if (!normalizedQuery) return true;

  const compactLine = machine.line ? machine.line.replace(/[-\s_]+/g, '') : '';
  const haystack = normalizeVietnameseSearch(
    [machine.code, machine.name, machine.line, compactLine, machine.description, machine.status]
      .filter(Boolean)
      .join(' ')
  );
  const tokens = normalizedQuery.split(' ').filter(Boolean);
  return tokens.every((token) => haystack.includes(token));
}

export function computeUserRelevantMachineIds({
  currentUser,
  machines,
  tasks = [],
  incidents = [],
  auditLogs = [],
  recentIds = [],
  excludeStatuses = [],
}: {
  currentUser?: Pick<TeamMember, 'id' | 'name' | 'username'> | null;
  machines: MachineProject[];
  tasks?: WorkTask[];
  incidents?: IncidentEntry[];
  auditLogs?: AuditLogEntry[];
  recentIds?: string[];
  excludeStatuses?: readonly MachineStatus[];
}): string[] {
  const excludedSet = new Set(excludeStatuses);
  const eligibleMachines =
    excludedSet.size > 0
      ? machines.filter((m) => !excludedSet.has(m.status))
      : machines;
  const orderedIds: string[] = [];
  const seen = new Set<string>();
  const machineIdSet = new Set(eligibleMachines.map((m) => m.id));

  const addIfValid = (id: string | undefined) => {
    if (!id || !machineIdSet.has(id) || seen.has(id)) return;
    seen.add(id);
    orderedIds.push(id);
  };

  // 1. Ưu tiên tối đa 5 máy vừa thao tác gần nhất từ localStorage
  let recentCount = 0;
  for (const id of recentIds) {
    if (recentCount >= MAX_RECENT_MACHINES) break;
    if (id && machineIdSet.has(id) && !seen.has(id)) {
      addIfValid(id);
      recentCount += 1;
    }
  }

  if (!currentUser) {
    return orderedIds;
  }

  // 2. Bổ sung các máy người dùng vừa tương tác gần đây trong Audit Logs (tổng cộng tối đa 5 máy gần đây)
  const normUserName = (currentUser.name || '').trim().toLowerCase();
  const normUsername = (currentUser.username || '').trim().toLowerCase();
  for (const log of auditLogs) {
    if (recentCount >= MAX_RECENT_MACHINES) break;
    const isSameUser =
      log.userId === currentUser.id ||
      (normUsername && (log.userUsername || '').toLowerCase() === normUsername) ||
      (normUserName && (log.userName || '').trim().toLowerCase() === normUserName);
    if (!isSameUser) continue;

    let matched: MachineProject | undefined;
    if (log.targetType === 'machine' && machineIdSet.has(log.targetId)) {
      matched = eligibleMachines.find((m) => m.id === log.targetId);
    }
    if (!matched && log.machineCode) {
      const codeNorm = log.machineCode.trim().toLowerCase();
      matched = eligibleMachines.find(
        (m) => m.code.trim().toLowerCase() === codeNorm
      );
    }
    if (!matched && log.machineName) {
      matched = findMachineForRecord(eligibleMachines, undefined, log.machineName);
    }
    if (matched && !seen.has(matched.id)) {
      addIfValid(matched.id);
      recentCount += 1;
    }
  }

  // 3. Các máy đang có công việc chưa hoàn thành (hoặc máy đang triển khai/FAT-SAT) do người dùng đảm nhận
  const userTasks = tasks
    .filter((t) => isMemberAssignedToTask(currentUser.id, t))
    .sort((a, b) => {
      const aDone = a.status === 'Hoàn thành' ? 1 : 0;
      const bDone = b.status === 'Hoàn thành' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

  for (const task of userTasks) {
    const matched = findMachineForRecord(
      eligibleMachines,
      task.machineId,
      task.mainContent
    );
    if (!matched) continue;
    if (task.status !== 'Hoàn thành' || isActiveMachineStatus(matched.status)) {
      addIfValid(matched.id);
    }
  }

  // 4. Các máy có sự cố chưa xử lý xong (hoặc máy đang hoạt động) do người dùng phụ trách
  const userIncidents = incidents
    .filter((inc) => inc.assigneeId === currentUser.id)
    .sort((a, b) => (b.occurredAt || '').localeCompare(a.occurredAt || ''));

  for (const inc of userIncidents) {
    const matched = findMachineForRecord(
      eligibleMachines,
      inc.machineId,
      inc.machineName
    );
    if (!matched) continue;
    if (inc.status !== 'Đã khắc phục' || isActiveMachineStatus(matched.status)) {
      addIfValid(matched.id);
    }
  }

  return orderedIds;
}

export function buildGroupedMachineOptions({
  machines,
  searchQuery,
  pinnedIds = [],
  relevantIds = [],
  excludeStatuses = [],
}: {
  machines: MachineProject[];
  searchQuery: string;
  pinnedIds?: string[];
  relevantIds?: string[];
  excludeStatuses?: readonly MachineStatus[];
}): MachineOptionGroup[] {
  const excludedSet = new Set(excludeStatuses);
  const eligibleMachines =
    excludedSet.size > 0
      ? machines.filter((m) => !excludedSet.has(m.status))
      : machines;
  const pinnedSet = new Set(pinnedIds);
  const relevantSet = new Set(relevantIds);
  const trimmedQuery = searchQuery.trim();

  if (trimmedQuery) {
    const normQuery = normalizeVietnameseSearch(trimmedQuery);
    const matched = eligibleMachines
      .filter((m) => matchesMachineSearchQuery(m, trimmedQuery))
      .sort((a, b) => {
        const aCode = normalizeVietnameseSearch(a.code);
        const bCode = normalizeVietnameseSearch(b.code);
        const aExactCode = aCode === normQuery ? 0 : aCode.startsWith(normQuery) ? 1 : 2;
        const bExactCode = bCode === normQuery ? 0 : bCode.startsWith(normQuery) ? 1 : 2;
        if (aExactCode !== bExactCode) return aExactCode - bExactCode;

        const aPinned = pinnedSet.has(a.id) ? 0 : 1;
        const bPinned = pinnedSet.has(b.id) ? 0 : 1;
        if (aPinned !== bPinned) return aPinned - bPinned;

        const aRel = relevantSet.has(a.id) ? 0 : 1;
        const bRel = relevantSet.has(b.id) ? 0 : 1;
        if (aRel !== bRel) return aRel - bRel;

        const aActive = isActiveMachineStatus(a.status) ? 0 : 1;
        const bActive = isActiveMachineStatus(b.status) ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;

        return a.code.localeCompare(b.code, 'vi');
      });

    return matched.length > 0
      ? [{ id: 'search', label: 'Kết quả tìm kiếm', machines: matched }]
      : [];
  }

  const machineById = new Map(eligibleMachines.map((m) => [m.id, m]));
  const placed = new Set<string>();

  // Nhóm 1: ★ Đã ghim
  const pinnedGroup: MachineProject[] = [];
  for (const id of pinnedIds) {
    const m = machineById.get(id);
    if (m && !placed.has(m.id)) {
      placed.add(m.id);
      pinnedGroup.push(m);
    }
  }

  // Nhóm 2: Dự án liên quan đến bạn & Thường thao tác
  const relevantGroup: MachineProject[] = [];
  for (const id of relevantIds) {
    const m = machineById.get(id);
    if (m && !placed.has(m.id)) {
      placed.add(m.id);
      relevantGroup.push(m);
    }
  }

  // Nhóm 3: Đang triển khai / Chạy thử FAT-SAT
  const activeGroup: MachineProject[] = [];
  // Nhóm 4: Đã bàn giao / Huỷ bỏ
  const archivedGroup: MachineProject[] = [];

  for (const m of eligibleMachines) {
    if (placed.has(m.id)) continue;
    placed.add(m.id);
    if (isActiveMachineStatus(m.status)) {
      activeGroup.push(m);
    } else {
      archivedGroup.push(m);
    }
  }

  const groups: MachineOptionGroup[] = [];
  if (pinnedGroup.length > 0) {
    groups.push({
      id: 'pinned',
      label: 'Đã ghim',
      machines: pinnedGroup,
    });
  }
  if (relevantGroup.length > 0) {
    groups.push({
      id: 'relevant',
      label: 'Dự án của bạn & Gần đây',
      machines: relevantGroup,
    });
  }
  if (activeGroup.length > 0) {
    groups.push({
      id: 'active',
      label: 'Đang triển khai / Chạy thử FAT-SAT',
      machines: activeGroup,
    });
  }
  if (archivedGroup.length > 0) {
    const hasCancelled = archivedGroup.some((m) => m.status === 'Huỷ bỏ');
    groups.push({
      id: 'archived',
      label: hasCancelled ? 'Đã bàn giao / Huỷ bỏ' : 'Đã bàn giao',
      machines: archivedGroup,
    });
  }
  return groups;
}
