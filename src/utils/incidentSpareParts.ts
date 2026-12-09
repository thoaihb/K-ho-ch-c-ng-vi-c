import { IncidentSparePartUsage, MaterialItem } from '../types/workplan';
import { normalizeMaterialUnit } from './materialExcel';
import {
  SparePartViewItem,
  buildSparePartMaterialPayload,
  toSparePartViewItem,
} from './spareParts';

export interface LowStockReplenishmentAlert {
  sparePartId: string;
  partCode: string;
  name: string;
  nameCn?: string;
  specCode: string;
  location: string;
  unit: string;
  supplierLink?: string;
  imageUrl?: string;
  previousStock: number;
  newStock: number;
  minStock: number;
  usedQuantity: number;
  suggestedOrderQty: number;
  machineId?: string;
  machineName: string;
}

export interface IncidentStockAuditRecord {
  sparePartId: string;
  partCode: string;
  partName: string;
  deltaQuantity: number; // > 0 deducted, < 0 returned
  previousStock: number;
  newStock: number;
  unit: string;
  details: string;
}

export interface ReconcileIncidentSparePartsResult {
  normalizedUsages: IncidentSparePartUsage[];
  updatedSpareMaterials: MaterialItem[];
  auditRecords: IncidentStockAuditRecord[];
  lowStockAlerts: LowStockReplenishmentAlert[];
}

function roundQty(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeIncidentSparePartUsages(
  raw: unknown
): IncidentSparePartUsage[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, IncidentSparePartUsage>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const sparePartId =
      typeof c.sparePartId === 'string' ? c.sparePartId.trim() : '';
    const name = typeof c.name === 'string' ? c.name.trim() : '';
    const qty = Number(c.quantity);
    if (!sparePartId || !name || !Number.isFinite(qty) || qty <= 0) {
      continue;
    }

    const cleanQty = roundQty(qty);
    const existing = merged.get(sparePartId);
    if (existing) {
      existing.quantity = roundQty(existing.quantity + cleanQty);
      if (!existing.deductedAt && typeof c.deductedAt === 'string' && c.deductedAt.trim()) {
        existing.deductedAt = c.deductedAt.trim();
      }
      continue;
    }

    merged.set(sparePartId, {
      sparePartId,
      partCode: typeof c.partCode === 'string' ? c.partCode.trim() : '',
      name,
      ...(typeof c.nameCn === 'string' && c.nameCn.trim()
        ? { nameCn: c.nameCn.trim() }
        : {}),
      ...(typeof c.specCode === 'string' && c.specCode.trim()
        ? { specCode: c.specCode.trim() }
        : {}),
      unit: normalizeMaterialUnit(typeof c.unit === 'string' ? c.unit : 'PCS'),
      quantity: cleanQty,
      ...(typeof c.deductedAt === 'string' && c.deductedAt.trim()
        ? { deductedAt: c.deductedAt.trim() }
        : {}),
    });
  }

  return Array.from(merged.values());
}

export function getMaxSelectableQtyForIncidentPart(
  currentStock: number,
  previouslyDeductedQty = 0
): number {
  const safeStock = Number.isFinite(currentStock) && currentStock > 0 ? currentStock : 0;
  const safePrev =
    Number.isFinite(previouslyDeductedQty) && previouslyDeductedQty > 0
      ? previouslyDeductedQty
      : 0;
  return roundQty(safeStock + safePrev);
}

export function calculateReplenishmentOrderQty(
  newStock: number,
  minStock: number
): number {
  const safeStock = Number.isFinite(newStock) ? Math.max(0, newStock) : 0;
  const safeMin = Number.isFinite(minStock) ? Math.max(0, minStock) : 0;
  const raw = Math.ceil(safeMin * 2 - safeStock);
  return Math.max(1, raw);
}

export function formatUsedSparePartLabel(
  usage: Pick<IncidentSparePartUsage, 'name' | 'quantity' | 'unit'>
): string {
  const qtyText = Number.isFinite(usage.quantity)
    ? String(roundQty(usage.quantity))
    : '1';
  return `${usage.name} (x${qtyText})`;
}

export function reconcileIncidentSpareParts(
  previousUsagesRaw: IncidentSparePartUsage[] | undefined,
  nextUsagesRaw: IncidentSparePartUsage[] | undefined,
  sparePartMaterials: MaterialItem[],
  options: {
    machineId?: string;
    machineName: string;
    todayIso: string;
  }
): ReconcileIncidentSparePartsResult {
  const prevUsages = normalizeIncidentSparePartUsages(previousUsagesRaw);
  const nextUsages = normalizeIncidentSparePartUsages(nextUsagesRaw);
  const machineLabel = options.machineName.trim() || 'Máy chưa rõ tên';

  const prevById = new Map(prevUsages.map((u) => [u.sparePartId, u]));
  const nextById = new Map(nextUsages.map((u) => [u.sparePartId, u]));
  const spareViewById = new Map<string, SparePartViewItem>();
  sparePartMaterials.forEach((item, idx) => {
    spareViewById.set(item.id, toSparePartViewItem(item, idx));
  });

  const allPartIds = new Set<string>([
    ...prevById.keys(),
    ...nextById.keys(),
  ]);

  const updatedSpareMaterials: MaterialItem[] = [];
  const auditRecords: IncidentStockAuditRecord[] = [];
  const lowStockAlerts: LowStockReplenishmentAlert[] = [];

  for (const partId of allPartIds) {
    const prevUsage = prevById.get(partId);
    const nextUsage = nextById.get(partId);
    const prevQty = prevUsage?.quantity ?? 0;
    const nextQty = nextUsage?.quantity ?? 0;
    const delta = roundQty(nextQty - prevQty);

    if (delta === 0) {
      continue;
    }

    const spareView = spareViewById.get(partId);
    if (!spareView) {
      if (delta > 0) {
        const label = nextUsage?.name || partId;
        throw new Error(
          `Linh kiện "${label}" không còn tồn tại trong Tồn kho dự phòng nên không thể xuất thêm.`
        );
      }
      // If a previously linked spare part was deleted from warehouse, skip returning stock silently
      continue;
    }

    if (delta > 0 && delta > spareView.quantity) {
      throw new Error(
        `Linh kiện [${spareView.partCode}] "${spareView.name}" chỉ còn tồn ${spareView.quantity} ${spareView.unit}, không đủ để xuất thêm ${delta} ${spareView.unit}.`
      );
    }

    const previousStock = spareView.quantity;
    const newStock = Math.max(0, roundQty(previousStock - delta));

    const payload = buildSparePartMaterialPayload({
      partCode: spareView.partCode,
      name: spareView.name,
      nameCn: spareView.nameCn,
      specCode: spareView.specCode,
      location: spareView.location,
      category: spareView.category,
      quantity: newStock,
      minStock: spareView.minStock,
      unit: spareView.unit,
      supplierLink: spareView.supplierLink,
      imageUrl: spareView.imageUrl,
      userNote: spareView.userNote,
      projectName: spareView.raw.projectName,
    });

    updatedSpareMaterials.push({
      ...payload,
      id: spareView.id,
      updatedAt: options.todayIso,
    });

    if (delta > 0) {
      auditRecords.push({
        sparePartId: spareView.id,
        partCode: spareView.partCode,
        partName: spareView.name,
        deltaQuantity: delta,
        previousStock,
        newStock,
        unit: spareView.unit,
        details: `Xuất kho thay thế cho sự cố máy ${machineLabel} - Số lượng: ${delta} ${spareView.unit} ([${spareView.partCode}] ${spareView.name}, Tồn: ${previousStock} -> ${newStock} ${spareView.unit})`,
      });

      if (newStock <= spareView.minStock) {
        lowStockAlerts.push({
          sparePartId: spareView.id,
          partCode: spareView.partCode,
          name: spareView.name,
          ...(spareView.nameCn ? { nameCn: spareView.nameCn } : {}),
          specCode: spareView.specCode,
          location: spareView.location,
          unit: spareView.unit,
          ...(spareView.supplierLink ? { supplierLink: spareView.supplierLink } : {}),
          ...(spareView.imageUrl ? { imageUrl: spareView.imageUrl } : {}),
          previousStock,
          newStock,
          minStock: spareView.minStock,
          usedQuantity: delta,
          suggestedOrderQty: calculateReplenishmentOrderQty(
            newStock,
            spareView.minStock
          ),
          ...(options.machineId ? { machineId: options.machineId } : {}),
          machineName: machineLabel,
        });
      }
    } else {
      const returnedQty = Math.abs(delta);
      auditRecords.push({
        sparePartId: spareView.id,
        partCode: spareView.partCode,
        partName: spareView.name,
        deltaQuantity: delta,
        previousStock,
        newStock,
        unit: spareView.unit,
        details: `Hoàn trả kho do chỉnh sửa sự cố máy ${machineLabel} - Số lượng: +${returnedQty} ${spareView.unit} ([${spareView.partCode}] ${spareView.name}, Tồn: ${previousStock} -> ${newStock} ${spareView.unit})`,
      });
    }
  }

  // Mark every remaining usage with deductedAt so re-opening edit knows it was already deducted
  const normalizedUsages: IncidentSparePartUsage[] = nextUsages.map((u) => {
    const prev = prevById.get(u.sparePartId);
    const spareView = spareViewById.get(u.sparePartId);
    return {
      ...u,
      partCode: u.partCode || spareView?.partCode || '',
      unit: normalizeMaterialUnit(u.unit || spareView?.unit || 'PCS'),
      deductedAt: prev?.deductedAt || u.deductedAt || options.todayIso,
    };
  });

  return {
    normalizedUsages,
    updatedSpareMaterials,
    auditRecords,
    lowStockAlerts,
  };
}

export function createReplenishmentMaterialFromAlert(
  alert: LowStockReplenishmentAlert,
  orderQuantity: number,
  options: {
    id: string;
    todayIso: string;
  }
): MaterialItem {
  const cleanQty =
    Number.isFinite(orderQuantity) && orderQuantity > 0
      ? roundQty(orderQuantity)
      : alert.suggestedOrderQty;

  const noteParts = [
    `Mua bù tồn kho dự phòng (Xuất sửa sự cố máy ${alert.machineName})`,
    alert.partCode ? `Mã LK: ${alert.partCode}` : '',
    alert.location ? `Vị trí: ${alert.location}` : '',
    `Tồn hiện tại: ${alert.newStock}/${alert.minStock} ${alert.unit}`,
  ].filter(Boolean);

  return {
    id: options.id,
    name: alert.name,
    ...(alert.nameCn ? { nameCn: alert.nameCn } : {}),
    specCode: alert.specCode,
    quantity: cleanQty,
    unit: normalizeMaterialUnit(alert.unit),
    ...(alert.supplierLink ? { supplierLink: alert.supplierLink } : {}),
    ...(alert.imageUrl ? { imageUrl: alert.imageUrl } : {}),
    ...(alert.machineId ? { machineId: alert.machineId } : {}),
    projectName: 'Bổ sung tồn kho dự phòng',
    status: 'Cần đặt',
    notes: noteParts.join(' · '),
    updatedAt: options.todayIso,
  };
}
