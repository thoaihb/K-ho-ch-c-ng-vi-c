import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { MaterialItem } from '../types/workplan';
import { isLoanItem } from './loans';
import {
  expandWorksheetMerges,
  extractCellHyperlink,
  extractEmbeddedImagesFromXlsx,
  getCellText,
  isGoogleDriveOrImageHostUrl,
  normalizeExcelHeader,
  normalizeMaterialUnit,
  parseQuantityAndUnit,
  sanitizeSafeHttpUrl,
  splitBilingualMaterialName,
} from './materialExcel';

export const SPARE_PART_PROJECT_PREFIX = '[SPARE_PART]';
export const DEFAULT_SPARE_PART_PROJECT_NAME = '[SPARE_PART] Kho dự phòng';
export const SPARE_PART_META_OPEN = '[SP_META]';
export const SPARE_PART_META_CLOSE = '[/SP_META]';

export type SparePartCategory =
  | 'Điện - Cảm biến'
  | 'Khí nén - Xy lanh'
  | 'Cơ khí - Truyền động'
  | 'Linh kiện chung';

export const SPARE_PART_CATEGORIES: readonly SparePartCategory[] = [
  'Điện - Cảm biến',
  'Khí nén - Xy lanh',
  'Cơ khí - Truyền động',
  'Linh kiện chung',
] as const;

export type SparePartStockStatus = 'out' | 'low' | 'safe';
export type SparePartStatusFilter = 'all' | 'low' | 'out' | 'safe';

export interface SparePartMetadata {
  partCode: string;
  location: string;
  category: SparePartCategory;
  minStock: number;
  userNote: string;
}

export interface SparePartViewItem {
  raw: MaterialItem;
  id: string;
  partCode: string;
  name: string;
  nameCn: string;
  specCode: string;
  location: string;
  category: SparePartCategory;
  quantity: number;
  minStock: number;
  unit: string;
  supplierLink?: string;
  imageUrl?: string;
  userNote: string;
  stockStatus: SparePartStockStatus;
  updatedAt: string;
}

export interface SparePartFilter {
  status: SparePartStatusFilter;
  category: 'all' | SparePartCategory;
  search: string;
}

export interface SparePartSummaryStats {
  total: number;
  belowMinCount: number; // quantity <= minStock (bao gồm sắp hết và hết hàng)
  lowOnlyCount: number; // 0 < quantity <= minStock
  outCount: number; // quantity <= 0
  safeCount: number; // quantity > minStock
  totalUnits: number;
}

export interface ParsedSparePartDraft {
  tempId: string;
  stt: string;
  excelRowIndex?: number;
  dispImgId?: string;
  partCode: string;
  name: string;
  nameCn: string;
  specCode: string;
  category: SparePartCategory;
  location: string;
  quantity: number;
  minStock: number;
  unit: string;
  supplierLink: string;
  imageUrl: string;
  pendingImageBytes?: Uint8Array;
  pendingImageMimeType?: string;
  pendingImageName?: string;
  pendingImagePreviewUrl?: string;
  userNote: string;
  selected: boolean;
}

export interface ParsedSparePartExcelResult {
  sheetName: string;
  headerRowNumber: number;
  items: ParsedSparePartDraft[];
  totalQuantity: number;
  mergedCellsExpanded: number;
  extractedImagesCount: number;
  warnings: string[];
}

export function isSparePartProject(projectName?: string | null): boolean {
  return String(projectName || '')
    .trim()
    .toUpperCase()
    .startsWith(SPARE_PART_PROJECT_PREFIX);
}

export function isSparePartItem(
  item: Pick<MaterialItem, 'projectName'>
): boolean {
  return isSparePartProject(item.projectName);
}

export function splitMaterialsAndSpareParts(allMaterials: MaterialItem[]): {
  purchaseMaterials: MaterialItem[];
  sparePartMaterials: MaterialItem[];
} {
  const purchaseMaterials: MaterialItem[] = [];
  const sparePartMaterials: MaterialItem[] = [];

  for (const item of allMaterials) {
    if (isLoanItem(item)) {
      continue;
    }
    if (isSparePartItem(item)) {
      sparePartMaterials.push(item);
    } else {
      purchaseMaterials.push(item);
    }
  }

  return { purchaseMaterials, sparePartMaterials };
}

export function splitMaterialsByCategory(allMaterials: MaterialItem[]): {
  purchaseMaterials: MaterialItem[];
  sparePartMaterials: MaterialItem[];
  loanMaterials: MaterialItem[];
} {
  const purchaseMaterials: MaterialItem[] = [];
  const sparePartMaterials: MaterialItem[] = [];
  const loanMaterials: MaterialItem[] = [];

  for (const item of allMaterials) {
    if (isLoanItem(item)) {
      loanMaterials.push(item);
    } else if (isSparePartItem(item)) {
      sparePartMaterials.push(item);
    } else {
      purchaseMaterials.push(item);
    }
  }

  return { purchaseMaterials, sparePartMaterials, loanMaterials };
}

export function normalizeSparePartCategory(raw?: unknown): SparePartCategory {
  if (typeof raw !== 'string' || !raw.trim()) {
    return 'Linh kiện chung';
  }
  const exact = SPARE_PART_CATEGORIES.find(
    (cat) => cat.toLowerCase() === raw.trim().toLowerCase()
  );
  if (exact) return exact;

  const norm = normalizeExcelHeader(raw);
  if (
    norm.includes('dien') ||
    norm.includes('cam bien') ||
    norm.includes('sensor') ||
    norm.includes('plc') ||
    norm.includes('relay') ||
    norm.includes('电源') ||
    norm.includes('开关') ||
    norm.includes('传感器')
  ) {
    return 'Điện - Cảm biến';
  }
  if (
    norm.includes('khi nen') ||
    norm.includes('xy lanh') ||
    norm.includes('xi lanh') ||
    norm.includes('van dien') ||
    norm.includes('pneumatic') ||
    norm.includes('气缸') ||
    norm.includes('电磁阀')
  ) {
    return 'Khí nén - Xy lanh';
  }
  if (
    norm.includes('co khi') ||
    norm.includes('truyen dong') ||
    norm.includes('servo') ||
    norm.includes('hop so') ||
    norm.includes('bac dan') ||
    norm.includes('vong bi') ||
    norm.includes('xich') ||
    norm.includes('ray') ||
    norm.includes('vit me') ||
    norm.includes('减速机') ||
    norm.includes('轴承')
  ) {
    return 'Cơ khí - Truyền động';
  }
  return 'Linh kiện chung';
}

export function encodeSparePartNotes(meta: SparePartMetadata): string {
  const cleanMin =
    Number.isFinite(meta.minStock) && meta.minStock >= 0
      ? Math.round(meta.minStock * 100) / 100
      : 0;
  const payload = {
    partCode: meta.partCode.trim(),
    location: meta.location.trim(),
    category: normalizeSparePartCategory(meta.category),
    minStock: cleanMin,
    userNote: meta.userNote.trim(),
  };
  return `${SPARE_PART_META_OPEN}${JSON.stringify(payload)}${SPARE_PART_META_CLOSE}`;
}

export function parseSparePartNotes(rawNotes?: string | null): SparePartMetadata {
  const fallback: SparePartMetadata = {
    partCode: '',
    location: '',
    category: 'Linh kiện chung',
    minStock: 2,
    userNote: typeof rawNotes === 'string' ? rawNotes.trim() : '',
  };

  if (!rawNotes || typeof rawNotes !== 'string') {
    return fallback;
  }

  const trimmed = rawNotes.trim();
  if (!trimmed) return fallback;

  const openIdx = trimmed.indexOf(SPARE_PART_META_OPEN);
  const closeIdx = trimmed.indexOf(SPARE_PART_META_CLOSE);
  if (openIdx !== -1 && closeIdx > openIdx) {
    const jsonChunk = trimmed
      .slice(openIdx + SPARE_PART_META_OPEN.length, closeIdx)
      .trim();
    const trailingNote = trimmed
      .slice(closeIdx + SPARE_PART_META_CLOSE.length)
      .trim();
    try {
      const parsed = JSON.parse(jsonChunk) as Record<string, unknown>;
      const parsedMin = Number(parsed.minStock);
      return {
        partCode:
          typeof parsed.partCode === 'string' ? parsed.partCode.trim() : '',
        location:
          typeof parsed.location === 'string' ? parsed.location.trim() : '',
        category: normalizeSparePartCategory(parsed.category),
        minStock:
          Number.isFinite(parsedMin) && parsedMin >= 0
            ? Math.round(parsedMin * 100) / 100
            : 2,
        userNote:
          (typeof parsed.userNote === 'string' && parsed.userNote.trim()) ||
          trailingNote,
      };
    } catch {
      return fallback;
    }
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const parsedMin = Number(parsed.minStock);
      return {
        partCode:
          typeof parsed.partCode === 'string' ? parsed.partCode.trim() : '',
        location:
          typeof parsed.location === 'string' ? parsed.location.trim() : '',
        category: normalizeSparePartCategory(parsed.category),
        minStock:
          Number.isFinite(parsedMin) && parsedMin >= 0
            ? Math.round(parsedMin * 100) / 100
            : 2,
        userNote:
          typeof parsed.userNote === 'string' ? parsed.userNote.trim() : '',
      };
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export function getSparePartStockStatus(
  quantity: number,
  minStock: number
): SparePartStockStatus {
  const qty = Number.isFinite(quantity) ? quantity : 0;
  const min = Number.isFinite(minStock) && minStock >= 0 ? minStock : 0;
  if (qty <= 0) return 'out';
  if (qty <= min) return 'low';
  return 'safe';
}

export function toSparePartViewItem(
  item: MaterialItem,
  fallbackIndex = 0
): SparePartViewItem {
  const meta = parseSparePartNotes(item.notes);
  const quantity =
    Number.isFinite(item.quantity) && item.quantity >= 0
      ? Math.round(item.quantity * 100) / 100
      : 0;
  const minStock =
    Number.isFinite(meta.minStock) && meta.minStock >= 0 ? meta.minStock : 0;

  return {
    raw: item,
    id: item.id,
    partCode:
      meta.partCode || `LK-${String(fallbackIndex + 1).padStart(3, '0')}`,
    name: item.name,
    nameCn: item.nameCn || '',
    specCode: item.specCode || '',
    location: meta.location,
    category: meta.category,
    quantity,
    minStock,
    unit: normalizeMaterialUnit(item.unit),
    supplierLink: item.supplierLink,
    imageUrl: item.imageUrl,
    userNote: meta.userNote,
    stockStatus: getSparePartStockStatus(quantity, minStock),
    updatedAt: item.updatedAt,
  };
}

export function buildSparePartMaterialPayload(
  input: {
    partCode: string;
    name: string;
    nameCn?: string;
    specCode: string;
    location: string;
    category: SparePartCategory;
    quantity: number;
    minStock: number;
    unit: string;
    supplierLink?: string;
    imageUrl?: string;
    userNote?: string;
    projectName?: string;
  }
): Omit<MaterialItem, 'id' | 'updatedAt'> {
  const cleanQty =
    Number.isFinite(input.quantity) && input.quantity >= 0
      ? Math.round(input.quantity * 100) / 100
      : 0;
  const cleanMin =
    Number.isFinite(input.minStock) && input.minStock >= 0
      ? Math.round(input.minStock * 100) / 100
      : 0;
  const safeSupplier = sanitizeSafeHttpUrl(input.supplierLink);
  const safeImage = sanitizeSafeHttpUrl(input.imageUrl);

  const normalizedProject =
    input.projectName && isSparePartProject(input.projectName)
      ? input.projectName.trim()
      : DEFAULT_SPARE_PART_PROJECT_NAME;

  return {
    name: input.name.trim(),
    ...(input.nameCn?.trim() ? { nameCn: input.nameCn.trim() } : {}),
    specCode: input.specCode.trim(),
    quantity: cleanQty,
    unit: normalizeMaterialUnit(input.unit),
    ...(safeSupplier ? { supplierLink: safeSupplier } : {}),
    ...(safeImage ? { imageUrl: safeImage } : {}),
    projectName: normalizedProject,
    status: 'Đã về kho',
    notes: encodeSparePartNotes({
      partCode: input.partCode.trim(),
      location: input.location.trim(),
      category: normalizeSparePartCategory(input.category),
      minStock: cleanMin,
      userNote: (input.userNote || '').trim(),
    }),
  };
}

export function generateNextSparePartCode(
  existing: Pick<SparePartViewItem, 'partCode'>[]
): string {
  const used = new Set<string>();
  let maxNumber = 0;

  for (const item of existing) {
    const code = item.partCode.trim().toUpperCase();
    if (!code) continue;
    used.add(code);
    const match = code.match(/^LK-(\d+)$/i);
    if (match) {
      const num = Number(match[1]);
      if (Number.isFinite(num) && num > maxNumber) {
        maxNumber = num;
      }
    }
  }

  let idx = Math.max(existing.length, maxNumber) + 1;
  while (used.has(`LK-${String(idx).padStart(3, '0')}`)) {
    idx += 1;
  }
  return `LK-${String(idx).padStart(3, '0')}`;
}

export function computeSparePartStats(
  items: SparePartViewItem[]
): SparePartSummaryStats {
  let outCount = 0;
  let lowOnlyCount = 0;
  let safeCount = 0;
  let totalUnits = 0;

  for (const item of items) {
    if (item.stockStatus === 'out') outCount += 1;
    else if (item.stockStatus === 'low') lowOnlyCount += 1;
    else safeCount += 1;
    totalUnits += Number.isFinite(item.quantity) ? item.quantity : 0;
  }

  return {
    total: items.length,
    belowMinCount: outCount + lowOnlyCount,
    lowOnlyCount,
    outCount,
    safeCount,
    totalUnits: Math.round(totalUnits * 100) / 100,
  };
}

export function filterSpareParts(
  items: SparePartViewItem[],
  filter: SparePartFilter
): SparePartViewItem[] {
  const query = filter.search.trim().toLowerCase();
  return items.filter((item) => {
    if (filter.status === 'out' && item.stockStatus !== 'out') {
      return false;
    }
    if (
      filter.status === 'low' &&
      item.stockStatus !== 'low' &&
      item.stockStatus !== 'out'
    ) {
      return false;
    }
    if (filter.status === 'safe' && item.stockStatus !== 'safe') {
      return false;
    }
    if (filter.category !== 'all' && item.category !== filter.category) {
      return false;
    }
    if (query) {
      const hay = [
        item.partCode,
        item.name,
        item.nameCn,
        item.specCode,
        item.location,
        item.category,
        item.userNote,
        item.supplierLink || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export function createPurchaseRequestFromSparePart(
  spare: SparePartViewItem,
  orderQuantity: number,
  options: {
    id: string;
    todayIso: string;
    projectName?: string;
    machineId?: string;
    extraNote?: string;
  }
): MaterialItem {
  const cleanOrderQty =
    Number.isFinite(orderQuantity) && orderQuantity > 0
      ? Math.round(orderQuantity * 100) / 100
      : 1;
  const projectLabel =
    options.projectName?.trim() && !isSparePartProject(options.projectName)
      ? options.projectName.trim()
      : 'Bổ sung tồn kho dự phòng';

  const noteParts = [
    `Bổ sung từ Tồn kho [${spare.partCode}]`,
    spare.location ? `Vị trí: ${spare.location}` : '',
    `Tồn lúc đề nghị: ${spare.quantity}/${spare.minStock} ${spare.unit}`,
    options.extraNote?.trim() || '',
  ].filter(Boolean);

  return {
    id: options.id,
    name: spare.name,
    ...(spare.nameCn ? { nameCn: spare.nameCn } : {}),
    specCode: spare.specCode,
    quantity: cleanOrderQty,
    unit: normalizeMaterialUnit(spare.unit),
    ...(spare.supplierLink ? { supplierLink: spare.supplierLink } : {}),
    ...(spare.imageUrl ? { imageUrl: spare.imageUrl } : {}),
    ...(options.machineId ? { machineId: options.machineId } : {}),
    projectName: projectLabel,
    status: 'Cần đặt',
    notes: noteParts.join(' · '),
    updatedAt: options.todayIso,
  };
}

function normMatchKey(val?: string): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export type SparePartDuplicateMode = 'add' | 'overwrite' | 'skip';

export interface BatchSparePartSelectionInput {
  material: MaterialItem;
  quantity: number;
  minStock: number;
  location: string;
}

export function createOrMergeSparePartFromMaterial(
  purchasedItem: MaterialItem,
  input: {
    partCode: string;
    location: string;
    category: SparePartCategory;
    minStock: number;
    addQuantity: number;
    userNote?: string;
    duplicateMode?: SparePartDuplicateMode;
  },
  existingSpareMaterials: MaterialItem[],
  options: {
    newId: string;
    todayIso: string;
  }
): {
  itemToSave: MaterialItem;
  isMerged: boolean;
  isOverwritten: boolean;
  isSkipped: boolean;
  previousQuantity: number;
} {
  const mode: SparePartDuplicateMode = input.duplicateMode ?? 'add';
  const hasValidNonNegative =
    Number.isFinite(input.addQuantity) && input.addQuantity >= 0;
  const addQty =
    Number.isFinite(input.addQuantity) && input.addQuantity > 0
      ? Math.round(input.addQuantity * 100) / 100
      : purchasedItem.quantity > 0
      ? purchasedItem.quantity
      : 1;
  const overwriteQty = hasValidNonNegative
    ? Math.round(input.addQuantity * 100) / 100
    : addQty;

  const existingViews = existingSpareMaterials.map((m, idx) =>
    toSparePartViewItem(m, idx)
  );
  const targetCodeNorm = normMatchKey(input.partCode);
  const targetNameSpec = `${normMatchKey(purchasedItem.name)}||${normMatchKey(
    purchasedItem.specCode
  )}`;

  const matched =
    (targetCodeNorm
      ? existingViews.find((sp) => normMatchKey(sp.partCode) === targetCodeNorm)
      : undefined) ||
    existingViews.find(
      (sp) =>
        `${normMatchKey(sp.name)}||${normMatchKey(sp.specCode)}` ===
        targetNameSpec
    );

  if (matched) {
    if (mode === 'skip') {
      return {
        itemToSave: matched.raw,
        isMerged: false,
        isOverwritten: false,
        isSkipped: true,
        previousQuantity: matched.quantity,
      };
    }

    const nextQty =
      mode === 'overwrite'
        ? overwriteQty
        : Math.round((matched.quantity + addQty) * 100) / 100;

    const mergedPayload = buildSparePartMaterialPayload({
      partCode: input.partCode.trim() || matched.partCode,
      name: matched.name,
      nameCn: matched.nameCn || purchasedItem.nameCn,
      specCode: matched.specCode || purchasedItem.specCode,
      location: input.location.trim() || matched.location,
      category: input.category || matched.category,
      quantity: nextQty,
      minStock:
        Number.isFinite(input.minStock) && input.minStock >= 0
          ? input.minStock
          : matched.minStock,
      unit: matched.unit || purchasedItem.unit,
      supplierLink: matched.supplierLink || purchasedItem.supplierLink,
      imageUrl: matched.imageUrl || purchasedItem.imageUrl,
      userNote: input.userNote?.trim() || matched.userNote,
      projectName: matched.raw.projectName,
    });

    return {
      itemToSave: {
        ...mergedPayload,
        id: matched.id,
        updatedAt: options.todayIso,
      },
      isMerged: mode === 'add',
      isOverwritten: mode === 'overwrite',
      isSkipped: false,
      previousQuantity: matched.quantity,
    };
  }

  const createdQty = mode === 'overwrite' ? overwriteQty : addQty;
  const createdPayload = buildSparePartMaterialPayload({
    partCode:
      input.partCode.trim() || generateNextSparePartCode(existingViews),
    name: purchasedItem.name,
    nameCn: purchasedItem.nameCn,
    specCode: purchasedItem.specCode,
    location: input.location.trim(),
    category: input.category,
    quantity: createdQty,
    minStock: input.minStock,
    unit: purchasedItem.unit,
    supplierLink: purchasedItem.supplierLink,
    imageUrl: purchasedItem.imageUrl,
    userNote:
      input.userNote?.trim() ||
      (purchasedItem.projectName
        ? `Nhập từ đơn: ${purchasedItem.projectName}`
        : ''),
  });

  return {
    itemToSave: {
      ...createdPayload,
      id: options.newId,
      updatedAt: options.todayIso,
    },
    isMerged: false,
    isOverwritten: false,
    isSkipped: false,
    previousQuantity: 0,
  };
}

export function batchAddMaterialsToSpareParts(
  selections: BatchSparePartSelectionInput[],
  existingSpareMaterials: MaterialItem[],
  options: {
    duplicateMode?: SparePartDuplicateMode;
    createId: (index: number) => string;
    todayIso: string;
  }
): {
  itemsToSync: MaterialItem[];
  createdCount: number;
  mergedCount: number;
  overwrittenCount: number;
  skippedCount: number;
  auditDetails: string[];
} {
  const mode: SparePartDuplicateMode = options.duplicateMode ?? 'add';
  let currentSpareList = [...existingSpareMaterials];
  const itemsToSyncMap = new Map<string, MaterialItem>();
  const auditDetails: string[] = [];
  let createdCount = 0;
  let mergedCount = 0;
  let overwrittenCount = 0;
  let skippedCount = 0;

  selections.forEach((sel, idx) => {
    const res = createOrMergeSparePartFromMaterial(
      sel.material,
      {
        partCode: '',
        location: sel.location,
        category: normalizeSparePartCategory(
          `${sel.material.name} ${sel.material.specCode || ''}`
        ),
        minStock: sel.minStock,
        addQuantity: sel.quantity,
        userNote: sel.material.projectName
          ? `Nhập từ vật tư chung: ${sel.material.projectName}`
          : '',
        duplicateMode: mode,
      },
      currentSpareList,
      {
        newId: options.createId(idx),
        todayIso: options.todayIso,
      }
    );

    if (res.isSkipped) {
      skippedCount += 1;
      return;
    }

    const { itemToSave, isMerged, isOverwritten, previousQuantity } = res;
    const meta = parseSparePartNotes(itemToSave.notes);

    if (isMerged) {
      mergedCount += 1;
      currentSpareList = currentSpareList.map((m) =>
        m.id === itemToSave.id ? itemToSave : m
      );
      auditDetails.push(
        `Cộng ${sel.quantity} ${itemToSave.unit} vào mã [${meta.partCode}] "${itemToSave.name}" (Tồn: ${previousQuantity} -> ${itemToSave.quantity} ${itemToSave.unit})`
      );
    } else if (isOverwritten) {
      overwrittenCount += 1;
      currentSpareList = currentSpareList.map((m) =>
        m.id === itemToSave.id ? itemToSave : m
      );
      auditDetails.push(
        `Cập nhật tồn [${meta.partCode}] "${itemToSave.name}": ${previousQuantity} -> ${itemToSave.quantity} ${itemToSave.unit}`
      );
    } else {
      createdCount += 1;
      currentSpareList = [itemToSave, ...currentSpareList];
      auditDetails.push(
        `Thêm mới [${meta.partCode}] "${itemToSave.name}" (Tồn: ${itemToSave.quantity} ${itemToSave.unit}, Vị trí: ${meta.location || 'Chưa ghi'})`
      );
    }

    itemsToSyncMap.set(itemToSave.id, itemToSave);
  });

  return {
    itemsToSync: Array.from(itemsToSyncMap.values()),
    createdCount,
    mergedCount,
    overwrittenCount,
    skippedCount,
    auditDetails,
  };
}

export function reconcileSparePartImportBatch(
  incomingItems: MaterialItem[],
  existingSpareMaterials: MaterialItem[],
  createUniqueId: (index: number) => string
): {
  reconciledItems: MaterialItem[];
  insertedCount: number;
  updatedCount: number;
} {
  const byCode = new Map<string, MaterialItem>();
  const byNameSpec = new Map<string, MaterialItem>();

  for (const existing of existingSpareMaterials) {
    const meta = parseSparePartNotes(existing.notes);
    if (meta.partCode) {
      byCode.set(normMatchKey(meta.partCode), existing);
    }
    const key = `${normMatchKey(existing.name)}||${normMatchKey(
      existing.specCode
    )}`;
    if (!byNameSpec.has(key)) {
      byNameSpec.set(key, existing);
    }
  }

  const reconciledItems: MaterialItem[] = [];
  let insertedCount = 0;
  let updatedCount = 0;

  incomingItems.forEach((incoming, idx) => {
    const meta = parseSparePartNotes(incoming.notes);
    const codeKey = meta.partCode ? normMatchKey(meta.partCode) : '';
    const nameSpecKey = `${normMatchKey(incoming.name)}||${normMatchKey(
      incoming.specCode
    )}`;

    const matched =
      (codeKey ? byCode.get(codeKey) : undefined) || byNameSpec.get(nameSpecKey);

    if (matched) {
      updatedCount += 1;
      reconciledItems.push({
        ...incoming,
        id: matched.id,
        projectName: matched.projectName || DEFAULT_SPARE_PART_PROJECT_NAME,
        status: 'Đã về kho',
        imageUrl: incoming.imageUrl || matched.imageUrl,
        supplierLink: incoming.supplierLink || matched.supplierLink,
      });
    } else {
      insertedCount += 1;
      reconciledItems.push({
        ...incoming,
        id: createUniqueId(idx),
        projectName: isSparePartProject(incoming.projectName)
          ? incoming.projectName
          : DEFAULT_SPARE_PART_PROJECT_NAME,
        status: 'Đã về kho',
      });
    }
  });

  return { reconciledItems, insertedCount, updatedCount };
}

interface DetectedSpareColumns {
  headerRow: number;
  sttCol: number;
  partCodeCol: number;
  nameCol: number;
  nameCnCol: number;
  specCol: number;
  categoryCol: number;
  locationCol: number;
  qtyCol: number;
  minStockCol: number;
  unitCol: number;
  supplierCol: number;
  imageCol: number;
  notesCol: number;
}

function detectSpareColumnsInSheet(
  sheet: XLSX.WorkSheet,
  range: XLSX.Range
): DetectedSpareColumns | null {
  const maxScanRow = Math.min(range.e.r, range.s.r + 25);

  for (let r = range.s.r; r <= maxScanRow; r++) {
    let sttCol = -1;
    let partCodeCol = -1;
    let nameCol = -1;
    let nameCnCol = -1;
    let specCol = -1;
    let categoryCol = -1;
    let locationCol = -1;
    let qtyCol = -1;
    let minStockCol = -1;
    let unitCol = -1;
    let supplierCol = -1;
    let imageCol = -1;
    let notesCol = -1;
    let score = 0;

    for (let c = range.s.c; c <= range.e.c; c++) {
      const text = normalizeExcelHeader(
        getCellText(sheet[XLSX.utils.encode_cell({ r, c })])
      );
      if (!text) continue;

      if (
        sttCol === -1 &&
        (text === 'stt' || text === 'no' || text === 'tt' || text.startsWith('stt '))
      ) {
        sttCol = c;
        score += 1;
      } else if (
        partCodeCol === -1 &&
        (text.includes('ma linh kien') ||
          text.includes('ma vat tu') ||
          text.includes('part code') ||
          text === 'ma lk' ||
          text === 'ma')
      ) {
        partCodeCol = c;
        score += 1;
      } else if (
        nameCnCol === -1 &&
        (text.includes('tieng trung') || text.includes('ten trung') || text === 'cn')
      ) {
        nameCnCol = c;
        score += 1;
      } else if (
        nameCol === -1 &&
        (text.includes('ten linh kien') ||
          text.includes('ten hang') ||
          text.includes('ten vat tu') ||
          text.includes('品名') ||
          text === 'ten')
      ) {
        nameCol = c;
        score += 2;
      } else if (
        specCol === -1 &&
        (text.includes('quy cach') ||
          text.includes('thong so') ||
          text.includes('ma hieu') ||
          text.includes('spec') ||
          text.includes('model') ||
          text.includes('规格'))
      ) {
        specCol = c;
        score += 2;
      } else if (
        categoryCol === -1 &&
        (text.includes('nhom') || text.includes('phan loai') || text.includes('category'))
      ) {
        categoryCol = c;
        score += 1;
      } else if (
        locationCol === -1 &&
        (text.includes('vi tri') ||
          text.includes('tu/ke') ||
          text.includes('ke/tu') ||
          text.includes('ngan') ||
          text.includes('location') ||
          text.includes('kho'))
      ) {
        locationCol = c;
        score += 1;
      } else if (
        minStockCol === -1 &&
        (text.includes('dinh muc') ||
          text.includes('toi thieu') ||
          text.includes('min stock') ||
          text === 'min')
      ) {
        minStockCol = c;
        score += 1;
      } else if (
        qtyCol === -1 &&
        (text.includes('ton thuc te') ||
          text.includes('ton kho') ||
          text.includes('so luong') ||
          text === 'ton' ||
          text === 'sl' ||
          text === 'qty' ||
          text.includes('数量'))
      ) {
        qtyCol = c;
        score += 2;
      } else if (
        unitCol === -1 &&
        (text === 'don vi' ||
          text === 'dvt' ||
          text.includes('don vi tinh') ||
          text === 'unit' ||
          text.includes('单位'))
      ) {
        unitCol = c;
        score += 1;
      } else if (
        supplierCol === -1 &&
        (text.includes('nha cc') ||
          text.includes('link') ||
          text.includes('taobao') ||
          text.includes('1688') ||
          text.includes('供货商') ||
          text.includes('链接') ||
          text.includes('supplier'))
      ) {
        supplierCol = c;
        score += 1;
      } else if (
        imageCol === -1 &&
        (text.includes('hinh anh') || text === 'anh' || text.includes('image') || text.includes('图片'))
      ) {
        imageCol = c;
        score += 1;
      } else if (
        notesCol === -1 &&
        (text.includes('ghi chu') || text.includes('note') || text.includes('备注'))
      ) {
        notesCol = c;
        score += 1;
      }
    }

    if (nameCol !== -1 && score >= 3) {
      return {
        headerRow: r,
        sttCol,
        partCodeCol,
        nameCol,
        nameCnCol,
        specCol,
        categoryCol,
        locationCol,
        qtyCol,
        minStockCol,
        unitCol,
        supplierCol,
        imageCol,
        notesCol,
      };
    }
  }

  return null;
}

function hashBytes(bytes: Uint8Array): string {
  let h1 = 2166136261;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 16777619);
    h2 ^= bytes[i] + i;
    h2 = Math.imul(h2, 2246822507);
  }
  return `${bytes.length}-${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`;
}

export async function parseSparePartsExcelBufferWithImages(
  buffer: ArrayBuffer
): Promise<ParsedSparePartExcelResult> {
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellFormula: true,
    cellHTML: true,
  });
  const warnings: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) continue;

    const mergedCellsExpanded = expandWorksheetMerges(sheet);
    const range = XLSX.utils.decode_range(sheet['!ref']);
    const cols = detectSpareColumnsInSheet(sheet, range);
    if (!cols) continue;

    const headerNameNorm = normalizeExcelHeader(
      getCellText(sheet[XLSX.utils.encode_cell({ r: cols.headerRow, c: cols.nameCol })])
    );

    const items: ParsedSparePartDraft[] = [];
    let lastValidName = '';
    let lastValidNameCn = '';
    let lastValidSupplierLink = '';

    for (let r = cols.headerRow + 1; r <= range.e.r; r++) {
      const getAt = (c: number) =>
        c !== -1 ? (sheet[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined) : undefined;

      const rawName = getCellText(getAt(cols.nameCol));
      const rawNameCn = getCellText(getAt(cols.nameCnCol));
      const specCode = getCellText(getAt(cols.specCol));
      const partCodeRaw = getCellText(getAt(cols.partCodeCol));
      const locationRaw = getCellText(getAt(cols.locationCol));
      const categoryRaw = getCellText(getAt(cols.categoryCol));
      const qtyCell = getAt(cols.qtyCol);
      const qtyRaw = getCellText(qtyCell);
      const minCell = getAt(cols.minStockCol);
      const minRaw = getCellText(minCell);
      const unitRaw = getCellText(getAt(cols.unitCol));
      const stt = getCellText(getAt(cols.sttCol));
      const notesRaw = getCellText(getAt(cols.notesCol));

      if (
        r === cols.headerRow + 1 &&
        rawName &&
        normalizeExcelHeader(rawName) === headerNameNorm
      ) {
        continue;
      }

      // Tìm link mua hàng (cột supplier hoặc quét lân cận)
      let rawSupplierLink = extractCellHyperlink(getAt(cols.supplierCol)) || '';
      if (!rawSupplierLink) {
        for (let c = range.s.c; c <= range.e.c; c++) {
          if (c === cols.imageCol || c === cols.notesCol) continue;
          const found = extractCellHyperlink(getAt(c));
          if (found && !isGoogleDriveOrImageHostUrl(found)) {
            rawSupplierLink = found;
            break;
          }
        }
      }

      const imageUrl = extractCellHyperlink(getAt(cols.imageCol)) || '';

      if (
        !rawName &&
        !rawNameCn &&
        !specCode &&
        !qtyRaw &&
        !partCodeRaw &&
        !rawSupplierLink
      ) {
        continue;
      }

      const split = splitBilingualMaterialName(rawName);
      let finalName = split.name || rawNameCn;
      let finalNameCn = [split.nameCn, rawNameCn]
        .filter((s, idx, arr) => s && arr.indexOf(s) === idx)
        .join('\n');

      const hasSubSignal = Boolean(specCode || qtyRaw || partCodeRaw || /^\d+$/.test(stt));
      if (finalName) {
        const sameAbove =
          lastValidName &&
          finalName.trim().toLowerCase() === lastValidName.trim().toLowerCase();
        lastValidName = finalName;
        lastValidNameCn = finalNameCn;
        if (rawSupplierLink || !sameAbove) {
          lastValidSupplierLink = rawSupplierLink;
        }
      } else if (hasSubSignal && lastValidName) {
        finalName = lastValidName;
        if (!finalNameCn) finalNameCn = lastValidNameCn;
      } else if (!finalName && specCode) {
        finalName = specCode;
      }

      if (!finalName) continue;

      const supplierLink =
        rawSupplierLink || (hasSubSignal ? lastValidSupplierLink : '');

      const parsedQty = qtyRaw
        ? parseQuantityAndUnit(qtyCell?.v ?? qtyRaw, unitRaw, { allowZero: true })
        : { quantity: 0, unit: normalizeMaterialUnit(unitRaw) };

      const parsedMin = minRaw
        ? parseQuantityAndUnit(minCell?.v ?? minRaw, unitRaw, { allowZero: true })
        : { quantity: 2, unit: parsedQty.unit };

      const partCode =
        partCodeRaw || `LK-${String(items.length + 1).padStart(3, '0')}`;

      items.push({
        tempId: `sp-xls-${r}-${items.length}-${Math.random().toString(36).slice(2, 6)}`,
        stt: stt || String(items.length + 1),
        excelRowIndex: r,
        partCode,
        name: finalName,
        nameCn: finalNameCn,
        specCode,
        category: normalizeSparePartCategory(
          categoryRaw || `${finalName} ${specCode}`
        ),
        location: locationRaw,
        quantity: parsedQty.quantity,
        minStock: parsedMin.quantity,
        unit: parsedQty.unit,
        supplierLink,
        imageUrl,
        userNote: notesRaw && !/^=?DISPIMG\s*\(/i.test(notesRaw) ? notesRaw : '',
        selected: true,
      });
    }

    if (items.length === 0) {
      warnings.push(
        `Sheet "${sheetName}" tìm thấy tiêu đề nhưng chưa có dòng dữ liệu linh kiện tồn kho nào.`
      );
      continue;
    }

    // Trích xuất ảnh nhúng + OOXML hyperlinks fallback
    const { drawingImages, dispImgMap, rowHyperlinks } =
      await extractEmbeddedImagesFromXlsx(buffer, sheetName);

    const byRowImages = new Map<number, typeof drawingImages>();
    for (const img of drawingImages) {
      const list = byRowImages.get(img.rowIndex) ?? [];
      list.push(img);
      byRowImages.set(img.rowIndex, list);
    }

    let extractedImagesCount = 0;
    const seenHashes = new Set<string>();

    for (const draft of items) {
      if (draft.excelRowIndex !== undefined) {
        if (!draft.supplierLink) {
          const rowLinks = rowHyperlinks.get(draft.excelRowIndex);
          if (rowLinks && rowLinks.length > 0) {
            draft.supplierLink = rowLinks[0];
          }
        }

        let matchedImg = draft.dispImgId
          ? dispImgMap.get(draft.dispImgId)
          : undefined;
        if (!matchedImg) {
          const rowImgs = byRowImages.get(draft.excelRowIndex);
          if (rowImgs && rowImgs.length > 0) {
            matchedImg = rowImgs[0];
          }
        }

        if (matchedImg) {
          const byteHash = hashBytes(matchedImg.bytes);
          if (!seenHashes.has(byteHash)) {
            seenHashes.add(byteHash);
            draft.pendingImageBytes = matchedImg.bytes;
            draft.pendingImageMimeType = matchedImg.mimeType;
            draft.pendingImageName = `${draft.partCode || 'spare'}-${matchedImg.fileName}`;
            extractedImagesCount += 1;
          }
        }
      }
    }

    const totalQuantity = items.reduce((sum, i) => sum + i.quantity, 0);

    return {
      sheetName,
      headerRowNumber: cols.headerRow + 1,
      items,
      totalQuantity: Math.round(totalQuantity * 100) / 100,
      mergedCellsExpanded,
      extractedImagesCount,
      warnings,
    };
  }

  throw new Error(
    'Không tìm thấy bảng Tồn kho linh kiện hợp lệ trong file Excel. Vui lòng đảm bảo có cột Tên linh kiện (hoặc Tên hàng) và Quy cách / Số lượng tồn.'
  );
}

export async function downloadSampleSparePartsExcel(): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Ton_kho_du_phong');

  sheet.mergeCells('A1:K1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = 'DANH MỤC TỒN KHO LINH KIỆN DỰ PHÒNG XƯỞNG TỰ ĐỘNG HÓA';
  titleCell.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 28;

  sheet.mergeCells('A2:K2');
  const subCell = sheet.getCell('A2');
  subCell.value =
    'Hướng dẫn: Dòng trên cột Tên linh kiện ghi tiếng Việt, nhấn Alt+Enter xuống dòng ghi tiếng Trung. Cột Link mua bổ sung gắn Hyperlink Taobao/1688.';
  subCell.font = { italic: true, size: 10, color: { argb: 'FF475569' } };
  subCell.alignment = { horizontal: 'left', vertical: 'middle' };
  sheet.getRow(2).height = 20;

  const headers = [
    'STT',
    'Mã linh kiện',
    'Tên linh kiện',
    'Quy cách',
    'Nhóm linh kiện',
    'Vị trí lưu kho',
    'Tồn thực tế',
    'Đơn vị',
    'Định mức tối thiểu',
    'Link mua bổ sung',
    'Ghi chú',
  ];
  const headerRow = sheet.addRow(headers);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  const sampleRows = [
    {
      stt: 1,
      partCode: 'LK-001',
      name: 'Cảm biến tiệm cận M12 NPN NO\n电感式接近开关 M12 NPN 常开',
      spec: 'Omron E2E-X3D1-N 24VDC',
      category: 'Điện - Cảm biến',
      location: 'Tủ Điện 01 - Ngăn A2',
      qty: 12,
      unit: 'PCS',
      minStock: 5,
      link: 'https://item.taobao.com/item.htm?id=100000000011',
      notes: 'Dùng thay thế nhanh cho các trạm cấp phôi',
    },
    {
      stt: 2,
      partCode: 'LK-002',
      name: 'Xy lanh khí nén dẫn hướng\n导杆气缸',
      spec: 'SMC MGPM20-50Z',
      category: 'Khí nén - Xy lanh',
      location: 'Kệ Khí nén 02 - Tầng 1',
      qty: 2,
      unit: 'PCS',
      minStock: 3,
      link: 'https://item.taobao.com/item.htm?id=100000000012',
      notes: 'Gắn kèm đầu nối nhanh PT 1/8 phi 6',
    },
    {
      stt: 3,
      partCode: 'LK-003',
      name: 'Khớp nối mềm trục Servo\n伺服电机梅花弹性联轴器',
      spec: 'D30 L40 Lỗ 10x14',
      category: 'Cơ khí - Truyền động',
      location: 'Tủ Cơ khí B - Ngăn 4',
      qty: 0,
      unit: 'PCS',
      minStock: 4,
      link: 'https://detail.1688.com/offer/100000000013.html',
      notes: 'Cần đặt bổ sung ngay',
    },
  ];

  for (const r of sampleRows) {
    const row = sheet.addRow([
      r.stt,
      r.partCode,
      r.name,
      r.spec,
      r.category,
      r.location,
      r.qty,
      r.unit,
      r.minStock,
      { text: 'Link', hyperlink: r.link },
      r.notes,
    ]);
    row.height = 38;
    row.eachCell((cell, colNumber) => {
      cell.alignment = {
        wrapText: true,
        vertical: 'middle',
        horizontal:
          colNumber === 1 || colNumber === 2 || colNumber === 7 || colNumber === 8 || colNumber === 9 || colNumber === 10
            ? 'center'
            : 'left',
      };
      if (colNumber === 10) {
        cell.font = { color: { argb: 'FF2563EB' }, underline: true, bold: true };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  }

  sheet.columns = [
    { width: 7 },
    { width: 14 },
    { width: 42 },
    { width: 28 },
    { width: 22 },
    { width: 24 },
    { width: 13 },
    { width: 10 },
    { width: 16 },
    { width: 16 },
    { width: 28 },
  ];

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'Mau_Ton_Kho_Linh_Kien_Du_Phong.xlsx';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
