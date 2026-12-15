import {
  LoanComputedStatus,
  LoanDirection,
  LoanFilter,
  LoanFormPayloadInput,
  LoanMetadata,
  LoanRawStatus,
  LoanSummaryStats,
  LoanViewItem,
} from '../types/loan';
import { MaterialItem } from '../types/workplan';
import { formatDisplayDate, formatDisplayDateTime } from './dateFormat';
import { normalizeMaterialUnit, sanitizeSafeHttpUrl } from './materialExcel';
import { getTodayIsoDate } from './workplan';

export const LOAN_OUT_PROJECT_PREFIX = '[LOAN_OUT]';
export const LOAN_IN_PROJECT_PREFIX = '[LOAN_IN]';
export const DEFAULT_LOAN_OUT_PROJECT_NAME = '[LOAN_OUT] Cho nhóm khác vay';
export const DEFAULT_LOAN_IN_PROJECT_NAME = '[LOAN_IN] Nhóm mình đi vay';
export const LOAN_META_OPEN = '[LOAN_META]';
export const LOAN_META_CLOSE = '[/LOAN_META]';

export const QUICK_LOAN_ITEM_SUGGESTIONS: readonly string[] = [
  'Phôi Bakelite',
  'Máy cắt cầm tay',
  'Máy cưa',
  'Máy khoan pin',
  'Đồng hồ so',
  'Thước cặp điện tử',
  'Bộ lục giác',
  'Mỏ hàn nhiệt',
  'Cáp lập trình / Nguồn 24V',
] as const;

export const QUICK_GROUP_SUGGESTIONS: readonly string[] = [
  'Nhóm JIG',
  'Nhóm AUTO 2',
  'Nhóm AUTO 3',
  'Phòng Bảo trì',
  'Tổ Sản xuất',
  'KCS / QA',
] as const;

export function isLoanProject(projectName?: string | null): boolean {
  const upper = String(projectName || '')
    .trim()
    .toUpperCase();
  return (
    upper.startsWith(LOAN_OUT_PROJECT_PREFIX) ||
    upper.startsWith(LOAN_IN_PROJECT_PREFIX)
  );
}

export function isLoanItem(item: Pick<MaterialItem, 'projectName'>): boolean {
  return isLoanProject(item.projectName);
}

export function inferLoanDirectionFromProject(
  projectName?: string | null
): LoanDirection {
  const upper = String(projectName || '')
    .trim()
    .toUpperCase();
  if (upper.startsWith(LOAN_IN_PROJECT_PREFIX)) {
    return 'IN';
  }
  return 'OUT';
}

export function normalizeLoanDirection(
  raw?: unknown,
  projectName?: string | null
): LoanDirection {
  if (raw === 'IN' || raw === 'OUT') {
    return raw;
  }
  return inferLoanDirectionFromProject(projectName);
}

export function normalizeLoanRawStatus(raw?: unknown): LoanRawStatus {
  if (raw === 'RETURNED') return 'RETURNED';
  return 'BORROWING';
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function parseDateOnlyMs(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }
  return Date.UTC(year, month - 1, day);
}

export function computeLoanOverdueDays(
  expectedReturnDate?: string | null,
  todayIso: string = getTodayIsoDate()
): number {
  const expectedMs = parseDateOnlyMs(expectedReturnDate);
  const todayMs = parseDateOnlyMs(todayIso);
  if (expectedMs === null || todayMs === null) return 0;
  if (todayMs <= expectedMs) return 0;
  return Math.floor((todayMs - expectedMs) / (24 * 60 * 60 * 1000));
}

export function computeEffectiveLoanStatus(
  rawStatus: LoanRawStatus | LoanComputedStatus,
  expectedReturnDate?: string | null,
  todayIso: string = getTodayIsoDate()
): LoanComputedStatus {
  if (rawStatus === 'RETURNED') return 'RETURNED';
  const overdueDays = computeLoanOverdueDays(expectedReturnDate, todayIso);
  return overdueDays > 0 ? 'OVERDUE' : 'BORROWING';
}

export function getDefaultBorrowTimeInputValue(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function getCurrentLocalDateTimeString(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function toDatetimeLocalInputValue(raw?: string | null): string {
  if (!raw || !raw.trim()) {
    return getDefaultBorrowTimeInputValue();
  }
  const trimmed = raw.trim();
  const matchLocal = trimmed.match(
    /^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/
  );
  if (matchLocal) {
    // If ISO string with Z or offset, convert to local wall clock
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        return getDefaultBorrowTimeInputValue(parsed);
      }
    }
    return `${matchLocal[1]}T${matchLocal[2]}`;
  }
  const dateOnlyMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (dateOnlyMatch) {
    return `${dateOnlyMatch[1]}T08:00`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getDefaultBorrowTimeInputValue(parsed);
  }
  return getDefaultBorrowTimeInputValue();
}

export function encodeLoanNotes(meta: LoanMetadata): string {
  const cleanQty =
    Number.isFinite(meta.quantity) && meta.quantity > 0
      ? Math.round(meta.quantity * 100) / 100
      : 1;
  const payload: LoanMetadata = {
    loanDirection: normalizeLoanDirection(meta.loanDirection),
    itemName: meta.itemName.trim(),
    specs: meta.specs.trim(),
    quantity: cleanQty,
    unit: normalizeMaterialUnit(meta.unit),
    borrowTime: meta.borrowTime.trim(),
    expectedReturnDate: meta.expectedReturnDate.trim(),
    ...(meta.actualReturnDate?.trim()
      ? { actualReturnDate: meta.actualReturnDate.trim() }
      : {}),
    borrowerName: meta.borrowerName.trim(),
    lenderName: meta.lenderName.trim(),
    status: meta.status,
    userNote: meta.userNote.trim(),
  };
  return `${LOAN_META_OPEN}${JSON.stringify(payload)}${LOAN_META_CLOSE}`;
}

export function parseLoanNotes(
  rawNotes?: string | null,
  fallbackItem?: Partial<MaterialItem>
): LoanMetadata {
  const fallbackDirection = inferLoanDirectionFromProject(
    fallbackItem?.projectName
  );
  const fallback: LoanMetadata = {
    loanDirection: fallbackDirection,
    itemName: fallbackItem?.name?.trim() || '',
    specs: fallbackItem?.specCode?.trim() || '',
    quantity:
      typeof fallbackItem?.quantity === 'number' &&
      Number.isFinite(fallbackItem.quantity) &&
      fallbackItem.quantity > 0
        ? fallbackItem.quantity
        : 1,
    unit: normalizeMaterialUnit(fallbackItem?.unit || 'PCS'),
    borrowTime: fallbackItem?.updatedAt
      ? `${fallbackItem.updatedAt} 08:00`
      : getCurrentLocalDateTimeString(),
    expectedReturnDate: '',
    borrowerName: '',
    lenderName: '',
    status: fallbackItem?.status === 'Đã về kho' ? 'RETURNED' : 'BORROWING',
    userNote: typeof rawNotes === 'string' ? rawNotes.trim() : '',
  };

  if (!rawNotes || typeof rawNotes !== 'string') {
    return fallback;
  }

  const trimmed = rawNotes.trim();
  if (!trimmed) return fallback;

  const openIdx = trimmed.indexOf(LOAN_META_OPEN);
  const closeIdx = trimmed.indexOf(LOAN_META_CLOSE);
  if (openIdx !== -1 && closeIdx > openIdx) {
    const jsonChunk = trimmed
      .slice(openIdx + LOAN_META_OPEN.length, closeIdx)
      .trim();
    const trailingNote = trimmed
      .slice(closeIdx + LOAN_META_CLOSE.length)
      .trim();
    try {
      const parsed = JSON.parse(jsonChunk) as Record<string, unknown>;
      const parsedQty = Number(parsed.quantity);
      const rawStatus =
        parsed.status === 'RETURNED' ? 'RETURNED' : 'BORROWING';
      const expectedReturnDate =
        typeof parsed.expectedReturnDate === 'string'
          ? parsed.expectedReturnDate.trim()
          : '';

      return {
        loanDirection: normalizeLoanDirection(
          parsed.loanDirection,
          fallbackItem?.projectName
        ),
        itemName:
          typeof parsed.itemName === 'string' && parsed.itemName.trim()
            ? parsed.itemName.trim()
            : fallback.itemName,
        specs:
          typeof parsed.specs === 'string'
            ? parsed.specs.trim()
            : fallback.specs,
        quantity:
          Number.isFinite(parsedQty) && parsedQty > 0
            ? Math.round(parsedQty * 100) / 100
            : fallback.quantity,
        unit: normalizeMaterialUnit(
          typeof parsed.unit === 'string' ? parsed.unit : fallback.unit
        ),
        borrowTime:
          typeof parsed.borrowTime === 'string' && parsed.borrowTime.trim()
            ? parsed.borrowTime.trim()
            : fallback.borrowTime,
        expectedReturnDate,
        ...(typeof parsed.actualReturnDate === 'string' &&
        parsed.actualReturnDate.trim()
          ? { actualReturnDate: parsed.actualReturnDate.trim() }
          : {}),
        borrowerName:
          typeof parsed.borrowerName === 'string'
            ? parsed.borrowerName.trim()
            : '',
        lenderName:
          typeof parsed.lenderName === 'string' ? parsed.lenderName.trim() : '',
        status:
          parsed.status === 'OVERDUE'
            ? 'OVERDUE'
            : computeEffectiveLoanStatus(rawStatus, expectedReturnDate),
        userNote:
          (typeof parsed.userNote === 'string' && parsed.userNote.trim()) ||
          trailingNote,
      };
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export function toLoanViewItem(
  item: MaterialItem,
  todayIso: string = getTodayIsoDate()
): LoanViewItem {
  const meta = parseLoanNotes(item.notes, item);
  const rawStatus: LoanRawStatus =
    meta.status === 'RETURNED' || item.status === 'Đã về kho'
      ? 'RETURNED'
      : 'BORROWING';
  const overdueDays =
    rawStatus === 'RETURNED'
      ? 0
      : computeLoanOverdueDays(meta.expectedReturnDate, todayIso);
  const effectiveStatus = computeEffectiveLoanStatus(
    rawStatus,
    meta.expectedReturnDate,
    todayIso
  );

  return {
    raw: item,
    id: item.id,
    loanDirection: meta.loanDirection,
    itemName: meta.itemName || item.name,
    specs: meta.specs || item.specCode || '',
    quantity:
      Number.isFinite(meta.quantity) && meta.quantity > 0
        ? meta.quantity
        : item.quantity > 0
        ? item.quantity
        : 1,
    unit: normalizeMaterialUnit(meta.unit || item.unit || 'PCS'),
    borrowTime: meta.borrowTime,
    expectedReturnDate: meta.expectedReturnDate,
    ...(meta.actualReturnDate
      ? { actualReturnDate: meta.actualReturnDate }
      : {}),
    borrowerName: meta.borrowerName,
    lenderName: meta.lenderName,
    status: effectiveStatus,
    overdueDays,
    imageUrl: sanitizeSafeHttpUrl(item.imageUrl),
    userNote: meta.userNote,
    updatedAt: item.updatedAt,
  };
}

export function buildLoanMaterialPayload(
  input: LoanFormPayloadInput,
  todayIso: string = getTodayIsoDate()
): Omit<MaterialItem, 'id' | 'updatedAt'> {
  const cleanQty =
    Number.isFinite(input.quantity) && input.quantity > 0
      ? Math.round(input.quantity * 100) / 100
      : 1;
  const cleanUnit = normalizeMaterialUnit(input.unit);
  const cleanImage = sanitizeSafeHttpUrl(input.imageUrl);
  const rawStatus = normalizeLoanRawStatus(input.status);
  const effectiveStatus = computeEffectiveLoanStatus(
    rawStatus,
    input.expectedReturnDate,
    todayIso
  );
  const actualReturnDate =
    rawStatus === 'RETURNED'
      ? input.actualReturnDate?.trim() || getCurrentLocalDateTimeString()
      : undefined;

  const projectName =
    input.loanDirection === 'IN'
      ? DEFAULT_LOAN_IN_PROJECT_NAME
      : DEFAULT_LOAN_OUT_PROJECT_NAME;

  const encodedNotes = encodeLoanNotes({
    loanDirection: input.loanDirection,
    itemName: input.itemName.trim(),
    specs: input.specs.trim(),
    quantity: cleanQty,
    unit: cleanUnit,
    borrowTime: input.borrowTime.trim() || getCurrentLocalDateTimeString(),
    expectedReturnDate: input.expectedReturnDate.trim(),
    ...(actualReturnDate ? { actualReturnDate } : {}),
    borrowerName: input.borrowerName.trim(),
    lenderName: input.lenderName.trim(),
    status: effectiveStatus,
    userNote: input.userNote.trim(),
  });

  return {
    name: input.itemName.trim(),
    specCode: input.specs.trim(),
    quantity: cleanQty,
    unit: cleanUnit,
    ...(cleanImage ? { imageUrl: cleanImage } : {}),
    projectName,
    status: rawStatus === 'RETURNED' ? 'Đã về kho' : 'Cần đặt',
    notes: encodedNotes,
  };
}

export function buildLoanReturnPayload(
  item: LoanViewItem,
  options?: {
    actualReturnDate?: string;
    returnNote?: string;
  }
): Omit<MaterialItem, 'id' | 'updatedAt'> {
  const actualReturnDate =
    options?.actualReturnDate?.trim() || getCurrentLocalDateTimeString();
  const cleanReturnNote = options?.returnNote?.trim() || '';
  const mergedNote = cleanReturnNote
    ? item.userNote.trim()
      ? `${item.userNote.trim()}\n[Trả đồ] ${cleanReturnNote}`
      : `[Trả đồ] ${cleanReturnNote}`
    : item.userNote.trim();

  return buildLoanMaterialPayload({
    loanDirection: item.loanDirection,
    itemName: item.itemName,
    specs: item.specs,
    quantity: item.quantity,
    unit: item.unit,
    borrowTime: item.borrowTime,
    expectedReturnDate: item.expectedReturnDate,
    actualReturnDate,
    borrowerName: item.borrowerName,
    lenderName: item.lenderName,
    status: 'RETURNED',
    imageUrl: item.imageUrl,
    userNote: mergedNote,
  });
}

export function computeLoanSummaryStats(
  items: readonly LoanViewItem[]
): LoanSummaryStats {
  let outBorrowing = 0;
  let inBorrowing = 0;
  let overdue = 0;
  let returned = 0;

  for (const item of items) {
    if (item.status === 'RETURNED') {
      returned += 1;
      continue;
    }
    if (item.loanDirection === 'OUT') {
      outBorrowing += 1;
    } else {
      inBorrowing += 1;
    }
    if (item.status === 'OVERDUE') {
      overdue += 1;
    }
  }

  return {
    total: items.length,
    outBorrowing,
    inBorrowing,
    overdue,
    returned,
  };
}

export function sortLoanItems(
  items: readonly LoanViewItem[]
): LoanViewItem[] {
  const statusWeight: Record<LoanComputedStatus, number> = {
    OVERDUE: 0,
    BORROWING: 1,
    RETURNED: 2,
  };
  return [...items].sort((a, b) => {
    const wa = statusWeight[a.status];
    const wb = statusWeight[b.status];
    if (wa !== wb) return wa - wb;
    if (a.status === 'OVERDUE' && b.status === 'OVERDUE') {
      if (a.overdueDays !== b.overdueDays) {
        return b.overdueDays - a.overdueDays;
      }
    }
    const timeA = a.borrowTime || a.updatedAt || '';
    const timeB = b.borrowTime || b.updatedAt || '';
    return timeB.localeCompare(timeA);
  });
}

export function filterLoanItems(
  items: readonly LoanViewItem[],
  filter: LoanFilter
): LoanViewItem[] {
  const needle = normalizeSearchText(filter.search || '');
  const filtered = items.filter((item) => {
    if (filter.direction !== 'all' && item.loanDirection !== filter.direction) {
      return false;
    }
    if (filter.status === 'UNRETURNED') {
      if (item.status === 'RETURNED') return false;
    } else if (filter.status !== 'all' && item.status !== filter.status) {
      return false;
    }
    if (needle) {
      const hay = normalizeSearchText(
        [
          item.itemName,
          item.specs,
          item.borrowerName,
          item.lenderName,
          item.userNote,
        ].join(' ')
      );
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
  return sortLoanItems(filtered);
}

export function buildLoanZaloMessage(item: LoanViewItem): string {
  const dirLabel =
    item.loanDirection === 'OUT'
      ? '[CHO VAY ĐỒ - AUTO 1]'
      : '[ĐI VAY ĐỒ - AUTO 1]';
  const statusLabel =
    item.status === 'RETURNED'
      ? `Đã trả (${formatDisplayDateTime(item.actualReturnDate || item.updatedAt)})`
      : item.status === 'OVERDUE'
      ? `Quá hạn ${item.overdueDays} ngày (Hẹn trả: ${formatDisplayDate(item.expectedReturnDate)})`
      : item.expectedReturnDate
      ? `Chưa trả (Hẹn trả: ${formatDisplayDate(item.expectedReturnDate)})`
      : 'Chưa trả';

  const lines = [
    dirLabel,
    `- Đồ / Vật tư: ${item.itemName}${item.specs ? ` (${item.specs})` : ''}`,
    `- Số lượng: ${item.quantity} ${item.unit}`,
    `- Người vay: ${item.borrowerName || 'Chưa rõ'}`,
    `- Người cho vay: ${item.lenderName || 'Chưa rõ'}`,
    `- Thời gian vay: ${formatDisplayDateTime(item.borrowTime)}`,
    `- Tình trạng: ${statusLabel}`,
  ];
  if (item.userNote.trim()) {
    lines.push(`- Ghi chú: ${item.userNote.trim()}`);
  }
  return lines.join('\n');
}
