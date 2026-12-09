import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Circle,
  Info,
  X,
} from 'lucide-react';
import {
  AttachmentItem,
  DriveAuthProps,
  INCIDENT_SEVERITIES,
  INCIDENT_SEVERITY_LABELS,
  INCIDENT_STATUSES,
  IncidentEntry,
  IncidentSeverity,
  IncidentStatus,
  MachineProject,
  TeamMember,
} from '../types/workplan';
import { findMachineForRecord } from '../utils/machines';
import { normalizeIncidentSeverity } from '../utils/operations';
import { getTodayIsoDate } from '../utils/workplan';
import { canAssignAssignee } from '../utils/rbac';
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
  currentUser?: TeamMember | null;
  driveAuth?: DriveAuthProps;
  onClose: () => void;
  onQuickCreateMachine: (data: QuickAddMachineInput) => MachineProject;
  onSave: (data: Omit<IncidentEntry, 'id'>, existingId?: string) => void;
  onOpenDriveWebhookModal?: () => void;
}

export function IncidentFormModal({
  isOpen,
  editingEntry,
  defaultMachineId,
  members,
  machines,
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
  const [isDrivePickerOpen, setIsDrivePickerOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const machinesRef = useRef(machines);
  machinesRef.current = machines;
  const membersRef = useRef(members);
  membersRef.current = members;

  const canAssign = canAssignAssignee(currentUser, 'incidents');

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
    }
    setIsDrivePickerOpen(false);
    setErrors({});
  }, [isOpen, editingEntry, defaultMachineId, currentUser]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDrivePickerOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDrivePickerOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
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

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    onSave(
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
      },
      editingEntry?.id
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="incident-modal-title"
      onPaste={handleModalPaste}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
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
            aria-label="Đóng biểu mẫu sự cố"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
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
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              {editingEntry ? 'Lưu thay đổi' : 'Lưu sự cố'}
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
