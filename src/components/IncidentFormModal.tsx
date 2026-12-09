import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Circle,
  Info,
  Loader2,
  MapPin,
  Minus,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AttachmentItem,
  AuditLogEntry,
  DriveAuthProps,
  INCIDENT_SEVERITIES,
  INCIDENT_SEVERITY_LABELS,
  INCIDENT_STATUSES,
  IncidentEntry,
  IncidentSeverity,
  IncidentSparePartUsage,
  IncidentStatus,
  MachineProject,
  MaterialItem,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { findMachineForRecord } from '../utils/machines';
import { normalizeIncidentSeverity } from '../utils/operations';
import { getTodayIsoDate } from '../utils/workplan';
import { canAssignAssignee } from '../utils/rbac';
import { SparePartViewItem, toSparePartViewItem } from '../utils/spareParts';
import {
  getMaxSelectableQtyForIncidentPart,
  normalizeIncidentSparePartUsages,
} from '../utils/incidentSpareParts';
import { DrivePickerModal } from './DrivePickerModal';
import {
  MachineSelectWithQuickAdd,
  QuickAddMachineInput,
} from './MachineSelectWithQuickAdd';
import {
  AttachmentSection,
  useDriveAttachmentUpload,
} from './AttachmentSection';

interface IncidentFormModalProps {
  isOpen: boolean;
  editingEntry: IncidentEntry | null;
  defaultMachineId?: string;
  members: TeamMember[];
  machines: MachineProject[];
  tasks?: WorkTask[];
  incidents?: IncidentEntry[];
  auditLogs?: AuditLogEntry[];
  sparePartMaterials?: MaterialItem[];
  currentUser?: TeamMember | null;
  driveAuth?: DriveAuthProps;
  onClose: () => void;
  onQuickCreateMachine: (data: QuickAddMachineInput) => MachineProject;
  onSave: (
    data: Omit<IncidentEntry, 'id'>,
    existingId?: string
  ) => Promise<void> | void;
  onOpenDriveWebhookModal?: () => void;
}

export function IncidentFormModal({
  isOpen,
  editingEntry,
  defaultMachineId,
  members,
  machines,
  tasks = [],
  incidents = [],
  auditLogs = [],
  sparePartMaterials = [],
  currentUser,
  driveAuth,
  onClose,
  onQuickCreateMachine,
  onSave,
  onOpenDriveWebhookModal,
}: IncidentFormModalProps) {
  const [occurredAt, setOccurredAt] = useState(getTodayIsoDate());
  const [repairTime, setRepairTime] = useState('');
  const [machineId, setMachineId] = useState('');
  const [machineName, setMachineName] = useState('');
  const [description, setDescription] = useState('');
  const [resolution, setResolution] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [status, setStatus] = useState<IncidentStatus>('Đang xử lý');
  const [severity, setSeverity] = useState<IncidentSeverity>('normal');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [usedSpareParts, setUsedSpareParts] = useState<IncidentSparePartUsage[]>(
    []
  );
  const [isSparePickerOpen, setIsSparePickerOpen] = useState(false);
  const [spareSearch, setSpareSearch] = useState('');
  const [isDrivePickerOpen, setIsDrivePickerOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const machinesRef = useRef(machines);
  machinesRef.current = machines;
  const membersRef = useRef(members);
  membersRef.current = members;

  const canAssign = canAssignAssignee(currentUser, 'incidents');

  const spareParts = useMemo(
    () => sparePartMaterials.map((m, idx) => toSparePartViewItem(m, idx)),
    [sparePartMaterials]
  );

  const sparePartById = useMemo(
    () => new Map(spareParts.map((sp) => [sp.id, sp])),
    [spareParts]
  );

  const initialDeductedQtyById = useMemo(() => {
    const map = new Map<string, number>();
    const existing = normalizeIncidentSparePartUsages(
      editingEntry?.usedSpareParts
    );
    for (const item of existing) {
      map.set(item.sparePartId, item.quantity);
    }
    return map;
  }, [editingEntry]);

  const filteredSpareParts = useMemo(() => {
    const q = spareSearch.trim().toLowerCase();
    if (!q) return spareParts;
    return spareParts.filter((sp) => {
      const hay = [
        sp.partCode,
        sp.name,
        sp.nameCn,
        sp.specCode,
        sp.location,
        sp.category,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [spareParts, spareSearch]);

  const {
    customFileName,
    setCustomFileName,
    fileNotice,
    isUploadingFiles,
    driveWebhookUrl,
    handleFileInputUpload,
    handleCameraInputUpload,
    handleModalPaste,
    handlePasteButtonClick,
    handleAddCustomAttachment,
    handleRemoveAttachment,
  } = useDriveAttachmentUpload({
    isOpen,
    isDrivePickerOpen,
    subFolderName: machineName.trim() || 'Nhật ký sự cố',
    onChangeAttachments: setAttachments,
  });

  useEffect(() => {
    if (!isOpen) return;
    const currentMachines = machinesRef.current;
    const currentMembers = membersRef.current;
    if (editingEntry) {
      const matched = findMachineForRecord(
        currentMachines,
        editingEntry.machineId,
        editingEntry.machineName
      );
      setOccurredAt(editingEntry.occurredAt);
      setRepairTime(editingEntry.repairTime ?? '');
      setMachineId(matched?.id ?? editingEntry.machineId ?? '');
      setMachineName(matched?.name ?? editingEntry.machineName);
      setDescription(editingEntry.description);
      setResolution(editingEntry.resolution);
      setAssigneeId(editingEntry.assigneeId);
      setStatus(editingEntry.status);
      setSeverity(normalizeIncidentSeverity(editingEntry.severity));
      setAttachments(editingEntry.attachments ?? []);
      setUsedSpareParts(
        normalizeIncidentSparePartUsages(editingEntry.usedSpareParts)
      );
    } else {
      const preselected = defaultMachineId
        ? currentMachines.find((m) => m.id === defaultMachineId)
        : undefined;
      const matchedCurrentUser = currentMembers.find(
        (m) =>
          m.id === currentUser?.id ||
          (currentUser?.username &&
            m.username.toLowerCase() === currentUser.username.toLowerCase())
      );
      const defaultAssignee =
        matchedCurrentUser?.id || currentUser?.id || currentMembers[0]?.id || '';
      setOccurredAt(getTodayIsoDate());
      setRepairTime('');
      setMachineId(preselected?.id ?? '');
      setMachineName(preselected?.name ?? '');
      setDescription('');
      setResolution('');
      setAssigneeId(defaultAssignee);
      setStatus('Đang xử lý');
      setSeverity('normal');
      setAttachments([]);
      setUsedSpareParts([]);
    }
    setIsSparePickerOpen(false);
    setSpareSearch('');
    setIsDrivePickerOpen(false);
    setIsSaving(false);
    setErrors({});
  }, [isOpen, editingEntry, defaultMachineId, currentUser]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDrivePickerOpen && !isSaving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDrivePickerOpen, isSaving, onClose]);

  if (!isOpen) return null;

  const handleSelectSparePart = (sp: SparePartViewItem) => {
    const existing = usedSpareParts.find((u) => u.sparePartId === sp.id);
    const prevDeducted = initialDeductedQtyById.get(sp.id) ?? 0;
    const maxAllowed = getMaxSelectableQtyForIncidentPart(
      sp.quantity,
      prevDeducted
    );

    if (maxAllowed <= 0) return;

    if (existing) {
      const nextQty = Math.min(
        maxAllowed,
        Math.round((existing.quantity + 1) * 100) / 100
      );
      setUsedSpareParts((prev) =>
        prev.map((u) =>
          u.sparePartId === sp.id ? { ...u, quantity: nextQty } : u
        )
      );
    } else {
      const initialQty = Math.min(1, maxAllowed);
      setUsedSpareParts((prev) => [
        ...prev,
        {
          sparePartId: sp.id,
          partCode: sp.partCode,
          name: sp.name,
          ...(sp.nameCn ? { nameCn: sp.nameCn } : {}),
          ...(sp.specCode ? { specCode: sp.specCode } : {}),
          unit: sp.unit,
          quantity: initialQty,
        },
      ]);
    }
    setErrors((prev) => {
      if (!prev.usedSpareParts) return prev;
      const next = { ...prev };
      delete next.usedSpareParts;
      return next;
    });
  };

  const handleUpdateUsageQty = (sparePartId: string, rawValue: number) => {
    if (!Number.isFinite(rawValue)) return;
    const clamped = Math.max(0.01, Math.round(rawValue * 100) / 100);
    setUsedSpareParts((prev) =>
      prev.map((u) =>
        u.sparePartId === sparePartId ? { ...u, quantity: clamped } : u
      )
    );
    setErrors((prev) => {
      if (!prev.usedSpareParts) return prev;
      const next = { ...prev };
      delete next.usedSpareParts;
      return next;
    });
  };

  const handleRemoveUsage = (sparePartId: string) => {
    setUsedSpareParts((prev) =>
      prev.filter((u) => u.sparePartId !== sparePartId)
    );
    setErrors((prev) => {
      if (!prev.usedSpareParts) return prev;
      const next = { ...prev };
      delete next.usedSpareParts;
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const nextErrors: Record<string, string> = {};

    if (!occurredAt) {
      nextErrors.occurredAt = 'Vui lòng chọn ngày gặp lỗi.';
    }
    if (!machineName.trim()) {
      nextErrors.machineName = 'Vui lòng chọn máy hoặc cụm máy từ danh mục.';
    }
    if (!description.trim()) {
      nextErrors.description = 'Vui lòng mô tả chi tiết lỗi phát sinh.';
    }
    if (!assigneeId) {
      nextErrors.assigneeId = 'Vui lòng chọn người xử lý.';
    }

    // Validate spare-part usage quantities against available stock (+ already deducted on edit)
    for (const usage of usedSpareParts) {
      if (!Number.isFinite(usage.quantity) || usage.quantity <= 0) {
        nextErrors.usedSpareParts = `Số lượng xuất của "${usage.name}" phải lớn hơn 0.`;
        break;
      }
      const sp = sparePartById.get(usage.sparePartId);
      const prevDeducted = initialDeductedQtyById.get(usage.sparePartId) ?? 0;
      const delta = Math.round((usage.quantity - prevDeducted) * 100) / 100;
      if (delta > 0) {
        if (!sp) {
          nextErrors.usedSpareParts = `Linh kiện "${usage.name}" không còn tồn tại trong Tồn kho dự phòng.`;
          break;
        }
        if (delta > sp.quantity) {
          nextErrors.usedSpareParts = `Linh kiện [${sp.partCode}] "${sp.name}" chỉ còn tồn ${sp.quantity} ${sp.unit} (tối đa được chọn: ${getMaxSelectableQtyForIncidentPart(sp.quantity, prevDeducted)} ${sp.unit}).`;
          break;
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSaving(true);
    try {
      await onSave(
        {
          occurredAt,
          repairTime: repairTime.trim(),
          ...(machineId ? { machineId } : {}),
          machineName: machineName.trim(),
          description: description.trim(),
          resolution: resolution.trim(),
          assigneeId,
          status,
          severity,
          attachments,
          ...(usedSpareParts.length > 0 ? { usedSpareParts } : {}),
        },
        editingEntry?.id
      );
    } catch (err) {
      setErrors({
        usedSpareParts:
          err instanceof Error
            ? err.message
            : 'Không thể lưu sự cố và trừ tồn kho.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="incident-modal-title"
      onPaste={handleModalPaste}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2
            id="incident-modal-title"
            className="text-base font-bold text-slate-900"
          >
            {editingEntry
              ? 'Chỉnh sửa nhật ký sự cố'
              : 'Ghi nhận sự cố & xử lý mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng biểu mẫu sự cố"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-5 sm:p-6 overflow-y-auto space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="inc-date"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Ngày gặp lỗi <span className="text-red-600">*</span>
              </label>
              <input
                id="inc-date"
                type="date"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {errors.occurredAt && (
                <p className="mt-1 text-xs text-red-600">{errors.occurredAt}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="inc-repair-time"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Thời gian sửa chữa
              </label>
              <input
                id="inc-repair-time"
                type="text"
                placeholder="08:30 - 11:00 hoặc 2.5 giờ"
                value={repairTime}
                onChange={(e) => setRepairTime(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between mb-1.5 gap-2">
                <label
                  htmlFor="inc-assignee"
                  className="block text-xs font-semibold text-slate-700 whitespace-nowrap"
                >
                  Người xử lý <span className="text-red-600">*</span>
                </label>
              </div>
              <select
                id="inc-assignee"
                disabled={!canAssign}
                value={assigneeId}
                onChange={(e) => {
                  if (!canAssign) return;
                  setAssigneeId(e.target.value);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
              >
                <option value="">-- Chọn thành viên --</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
              {!canAssign && (
                <p className="mt-1 text-[11px] text-slate-500 font-normal">
                  🔒 Bạn chưa được cấp quyền thay đổi người đảm nhận
                </p>
              )}
              {errors.assigneeId && (
                <p className="mt-1 text-xs text-red-600">{errors.assigneeId}</p>
              )}
            </div>
          </div>

          <MachineSelectWithQuickAdd
            id="inc-machine"
            label="Tên máy / Cụm máy"
            machines={machines}
            selectedMachineId={machineId}
            legacyFallbackName={machineName}
            error={errors.machineName}
            currentUser={currentUser}
            tasks={tasks}
            incidents={incidents}
            auditLogs={auditLogs}
            onChange={(sel) => {
              setMachineId(sel.machineId);
              setMachineName(sel.machineName);
            }}
            onQuickCreateMachine={onQuickCreateMachine}
          />

          <div>
            <label
              htmlFor="inc-desc"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Mô tả lỗi phát sinh <span className="text-red-600">*</span>
            </label>
            <textarea
              id="inc-desc"
              rows={3}
              placeholder="Hiện tượng lỗi, mã cảnh báo trên PLC/HMI hoặc điều kiện xảy ra..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            {errors.description && (
              <p className="mt-1 text-xs text-red-600">{errors.description}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="inc-resolution"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Cách khắc phục / Phương án xử lý
            </label>
            <textarea
              id="inc-resolution"
              rows={3}
              placeholder="Biện pháp đã thực hiện hoặc hướng kiểm tra tiếp theo..."
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {/* Spare Parts Replacement Section */}
          <section
            aria-label="Linh kiện dự phòng đã xuất thay thế"
            className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
                  <Archive className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 leading-snug">
                    Vật tư / Linh kiện dự phòng đã xuất thay thế (nếu có)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Tự động trừ tồn kho, ghi lịch sử xuất và cảnh báo mua bù khi chạm định mức
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsSparePickerOpen((prev) => !prev)}
                aria-expanded={isSparePickerOpen}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-white border border-indigo-300 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer shrink-0 shadow-2xs"
              >
                {isSparePickerOpen ? (
                  <>
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ẩn danh sách kho</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Chọn từ kho dự phòng</span>
                  </>
                )}
              </button>
            </div>

            {/* Quick Search Picker from Spare Parts Inventory */}
            {isSparePickerOpen && (
              <div className="bg-white border border-indigo-200 rounded-xl p-3 space-y-2.5 shadow-xs">
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={spareSearch}
                    onChange={(e) => setSpareSearch(e.target.value)}
                    aria-label="Tìm kiếm linh kiện dự phòng"
                    placeholder="Tìm tên Việt/Trung, mã LK, quy cách, vị trí kệ/tủ..."
                    className="w-full h-9 pl-9 pr-3 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-500"
                  />
                </div>

                {spareParts.length === 0 ? (
                  <div className="py-5 px-3 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                    Kho <strong>Tồn kho (Linh kiện dự phòng)</strong> hiện chưa có mã linh kiện nào. Hãy thêm linh kiện ở mục Tồn kho trước khi xuất thay thế.
                  </div>
                ) : filteredSpareParts.length === 0 ? (
                  <div className="py-4 text-center text-xs text-slate-500">
                    Không tìm thấy linh kiện phù hợp với &quot;{spareSearch}&quot;.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200/80 rounded-lg">
                    {filteredSpareParts.map((sp) => {
                      const alreadyPicked = usedSpareParts.find(
                        (u) => u.sparePartId === sp.id
                      );
                      const prevDeducted = initialDeductedQtyById.get(sp.id) ?? 0;
                      const maxAllowed = getMaxSelectableQtyForIncidentPart(
                        sp.quantity,
                        prevDeducted
                      );
                      const isOut = maxAllowed <= 0;
                      const stockColor =
                        sp.quantity <= 0
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : sp.quantity <= sp.minStock
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200';

                      return (
                        <div
                          key={sp.id}
                          className="p-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-slate-100 border border-slate-200 text-slate-700 rounded">
                                {sp.partCode}
                              </span>
                              <span className="text-xs font-bold text-slate-900 break-words">
                                {sp.name}
                              </span>
                              {sp.nameCn && (
                                <span className="text-[11px] text-slate-500">
                                  ({sp.nameCn})
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                              {sp.specCode && (
                                <span className="font-mono text-slate-600">
                                  QC: {sp.specCode}
                                </span>
                              )}
                              {sp.location && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-slate-400" aria-hidden="true" />
                                  {sp.location}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`px-2 py-0.5 text-[11px] font-mono font-bold rounded-md border whitespace-nowrap ${stockColor}`}
                            >
                              Tồn: {sp.quantity} {sp.unit}
                            </span>
                            <button
                              type="button"
                              disabled={isOut}
                              onClick={() => handleSelectSparePart(sp)}
                              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                                alreadyPicked
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100'
                                  : 'bg-indigo-600 text-white hover:bg-indigo-700'
                              }`}
                            >
                              {isOut
                                ? 'Hết tồn'
                                : alreadyPicked
                                ? `Đã chọn (${alreadyPicked.quantity})`
                                : 'Chọn'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Selected Spare Parts Usage List */}
            {usedSpareParts.length > 0 && (
              <div className="space-y-2">
                {usedSpareParts.map((usage) => {
                  const sp = sparePartById.get(usage.sparePartId);
                  const prevDeducted =
                    initialDeductedQtyById.get(usage.sparePartId) ?? 0;
                  const currentStock = sp?.quantity ?? 0;
                  const maxAllowed = getMaxSelectableQtyForIncidentPart(
                    currentStock,
                    prevDeducted
                  );
                  const delta =
                    Math.round((usage.quantity - prevDeducted) * 100) / 100;
                  const exceedsStock = delta > 0 && (!sp || delta > currentStock);

                  return (
                    <div
                      key={usage.sparePartId}
                      data-testid={`incident-used-part-${usage.sparePartId}`}
                      className={`bg-white border rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        exceedsStock
                          ? 'border-red-300 bg-red-50/30'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {usage.partCode && (
                            <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-slate-100 border border-slate-200 text-slate-700 rounded">
                              {usage.partCode}
                            </span>
                          )}
                          <span className="text-xs font-bold text-slate-900">
                            {usage.name}
                          </span>
                          {usage.nameCn && (
                            <span className="text-[11px] text-slate-500">
                              ({usage.nameCn})
                            </span>
                          )}
                          {(usage.deductedAt || prevDeducted > 0) && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Đã xuất kho
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                          {usage.specCode && (
                            <span className="font-mono">{usage.specCode}</span>
                          )}
                          {sp?.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-slate-400" aria-hidden="true" />
                              {sp.location}
                            </span>
                          )}
                          {sp && (
                            <span className="font-mono text-slate-600">
                              Tồn kho hiện tại: <strong>{sp.quantity}</strong> {sp.unit}
                            </span>
                          )}
                          {prevDeducted > 0 && delta !== 0 && (
                            <span
                              className={`font-mono font-semibold ${
                                delta > 0 ? 'text-amber-700' : 'text-emerald-700'
                              }`}
                            >
                              {delta > 0
                                ? `(Sẽ trừ thêm ${delta} ${usage.unit})`
                                : `(Sẽ hoàn kho +${Math.abs(delta)} ${usage.unit})`}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] font-medium text-slate-500 mr-1">
                            SL xuất:
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateUsageQty(
                                usage.sparePartId,
                                Math.max(1, usage.quantity - 1)
                              )
                            }
                            aria-label={`Giảm số lượng ${usage.name}`}
                            className="w-7 h-7 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <input
                            type="number"
                            min="0.01"
                            max={maxAllowed > 0 ? maxAllowed : undefined}
                            step="any"
                            aria-label={`Số lượng xuất dùng của ${usage.name}`}
                            value={usage.quantity}
                            onChange={(e) => {
                              const parsed = Number(e.target.value);
                              if (Number.isFinite(parsed) && parsed > 0) {
                                handleUpdateUsageQty(usage.sparePartId, parsed);
                              }
                            }}
                            className={`w-16 h-7 px-2 text-center text-xs font-mono font-bold tabular-nums rounded-lg border focus:outline-none focus:ring-2 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                              exceedsStock
                                ? 'border-red-400 text-red-700 focus:ring-red-200'
                                : 'border-slate-300 text-slate-900 focus:ring-indigo-200 focus:border-indigo-500'
                            }`}
                          />
                          <button
                            type="button"
                            disabled={maxAllowed > 0 && usage.quantity >= maxAllowed}
                            onClick={() =>
                              handleUpdateUsageQty(
                                usage.sparePartId,
                                maxAllowed > 0
                                  ? Math.min(maxAllowed, usage.quantity + 1)
                                  : usage.quantity + 1
                              )
                            }
                            aria-label={`Tăng số lượng ${usage.name}`}
                            className="w-7 h-7 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <span className="text-[11px] font-mono font-semibold text-slate-600 ml-0.5">
                            {usage.unit}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveUsage(usage.sparePartId)}
                          aria-label={`Xóa linh kiện ${usage.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {errors.usedSpareParts && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{errors.usedSpareParts}</span>
              </div>
            )}

            {usedSpareParts.length === 0 && !isSparePickerOpen && (
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <Package className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
                <span>
                  Chưa chọn linh kiện dự phòng nào (có thể bỏ qua nếu chỉ chỉnh sửa phần mềm/cơ khí không tốn vật tư).
                </span>
              </div>
            )}
          </section>

          <AttachmentSection
            idPrefix="inc"
            label="File đính kèm (Ảnh hiện trường, ảnh sau khắc phục, tài liệu...)"
            attachments={attachments}
            customFileName={customFileName}
            onChangeCustomFileName={setCustomFileName}
            fileNotice={fileNotice}
            isUploadingFiles={isUploadingFiles}
            driveWebhookUrl={driveWebhookUrl}
            driveAuth={driveAuth}
            onFileInputUpload={handleFileInputUpload}
            onCameraInputUpload={handleCameraInputUpload}
            onPasteButtonClick={() => void handlePasteButtonClick()}
            onAddCustomAttachment={handleAddCustomAttachment}
            onRemoveAttachment={handleRemoveAttachment}
            onOpenDrivePicker={() => setIsDrivePickerOpen(true)}
            onOpenDriveWebhookModal={onOpenDriveWebhookModal}
          />

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5">
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Cấp độ lỗi <span className="text-red-600">*</span>
              </span>
              <div
                role="radiogroup"
                aria-label="Chọn cấp độ lỗi"
                className="grid grid-cols-2 gap-2"
              >
                {INCIDENT_SEVERITIES.map((sev) => {
                  const selected = severity === sev;
                  const isCritical = sev === 'critical';
                  return (
                    <button
                      key={sev}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setSeverity(sev)}
                      className={`flex items-center justify-center gap-1.5 h-10 px-2.5 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? isCritical
                            ? 'bg-red-50 border-red-400 text-[#DC2626] font-semibold ring-1 ring-red-200'
                            : 'bg-amber-50 border-amber-300 text-amber-800 font-semibold'
                          : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {isCritical ? (
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 ${
                            selected ? 'text-[#DC2626]' : 'text-red-400'
                          }`}
                          aria-hidden="true"
                        />
                      ) : (
                        <Info
                          className={`w-3.5 h-3.5 shrink-0 ${
                            selected ? 'text-[#D97706]' : 'text-amber-500'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span>{INCIDENT_SEVERITY_LABELS[sev]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-7">
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Trạng thái xử lý <span className="text-red-600">*</span>
              </span>
              <div
                role="radiogroup"
                aria-label="Chọn trạng thái sự cố"
                className="grid grid-cols-3 gap-2"
              >
                {INCIDENT_STATUSES.map((opt) => {
                  const selected = status === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setStatus(opt)}
                      className={`flex items-center justify-center gap-1.5 h-10 px-2.5 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        selected
                          ? opt === 'Đã khắc phục'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold'
                            : opt === 'Theo dõi thêm'
                            ? 'bg-amber-50 border-amber-300 text-amber-800 font-semibold'
                            : 'bg-red-50 border-red-300 text-red-800 font-semibold'
                          : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {selected ? (
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                      )}
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer disabled:opacity-60"
            >
              {isSaving && (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              )}
              <span>
                {isSaving
                  ? 'Đang lưu & đồng bộ kho...'
                  : editingEntry
                  ? 'Lưu thay đổi'
                  : 'Lưu sự cố'}
              </span>
            </button>
          </div>
        </form>
      </div>

      {driveAuth && (
        <DrivePickerModal
          isOpen={isDrivePickerOpen}
          accessToken={driveAuth.accessToken}
          isSigningIn={driveAuth.isSigningIn}
          onSignIn={driveAuth.onSignIn}
          onTokenExpired={driveAuth.onTokenExpired}
          onClose={() => setIsDrivePickerOpen(false)}
          onSelectFiles={(chosen) =>
            setAttachments((prev) => [...prev, ...chosen])
          }
        />
      )}
    </div>
  );
}
