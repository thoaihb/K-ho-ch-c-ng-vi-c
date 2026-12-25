import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Circle, X } from 'lucide-react';
import {
  AttachmentItem,
  AuditLogEntry,
  DriveAuthProps,
  IncidentEntry,
  MachineProject,
  MachineStatus,
  TASK_STATUSES,
  TaskStatus,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import type { TaskPrefillDraft } from '../types/personalNote';
import { findMachineForRecord } from '../utils/machines';
import {
  clampProgress,
  diffIsoDays,
  getTodayIsoDate,
  resolveCompletedAtForStatus,
  resolveProgressForStatus,
} from '../utils/workplan';
import { DrivePickerModal } from './DrivePickerModal';
import {
  MachineSelectWithQuickAdd,
  QuickAddMachineInput,
} from './MachineSelectWithQuickAdd';
import { canAssignAssignee } from '../utils/rbac';
import {
  AttachmentSection,
  useDriveAttachmentUpload,
} from './AttachmentSection';
import { MemberAvatar } from './MemberAvatar';

const HIDDEN_TASK_MACHINE_STATUSES: readonly MachineStatus[] = ['Huỷ bỏ'];

interface TaskFormModalProps {
  isOpen: boolean;
  editingTask: WorkTask | null;
  defaultMachineId?: string;
  prefillDraft?: TaskPrefillDraft | null;
  members: TeamMember[];
  machines: MachineProject[];
  tasks?: WorkTask[];
  incidents?: IncidentEntry[];
  auditLogs?: AuditLogEntry[];
  currentUser?: TeamMember | null;
  driveAuth?: DriveAuthProps;
  onClose: () => void;
  onQuickCreateMachine: (data: QuickAddMachineInput) => MachineProject;
  onSave: (taskData: Omit<WorkTask, 'id'>, existingId?: string) => void;
  onOpenDriveWebhookModal?: () => void;
}

const MAX_INLINE_FILE_BYTES = 512 * 1024; // 512 KB per file for safe localStorage persistence

export function TaskFormModal({
  isOpen,
  editingTask,
  defaultMachineId,
  prefillDraft,
  members,
  machines,
  tasks = [],
  incidents = [],
  auditLogs = [],
  currentUser,
  driveAuth,
  onClose,
  onQuickCreateMachine,
  onSave,
  onOpenDriveWebhookModal,
}: TaskFormModalProps) {
  const [createdAt, setCreatedAt] = useState(getTodayIsoDate());
  const [machineId, setMachineId] = useState('');
  const [mainContent, setMainContent] = useState('');
  const [detailContent, setDetailContent] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [status, setStatus] = useState<TaskStatus>('Đang thực hiện');
  const [completedAt, setCompletedAt] = useState<string>('');
  const [progress, setProgress] = useState<number>(0);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [notes, setNotes] = useState('');
  const [isDrivePickerOpen, setIsDrivePickerOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const machinesRef = useRef(machines);
  machinesRef.current = machines;
  const membersRef = useRef(members);
  membersRef.current = members;

  const canAssign = canAssignAssignee(currentUser, 'workplan');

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
    subFolderName: mainContent.trim() || 'Kế hoạch công việc',
    onChangeAttachments: setAttachments,
  });

  useEffect(() => {
    if (!isOpen) return;
    const currentMachines = machinesRef.current;
    const currentMembers = membersRef.current;
    if (editingTask) {
      const matched = findMachineForRecord(
        currentMachines,
        editingTask.machineId,
        editingTask.mainContent
      );
      const initialAssignees =
        editingTask.assigneeIds && editingTask.assigneeIds.length > 0
          ? editingTask.assigneeIds
          : editingTask.assigneeId
          ? [editingTask.assigneeId]
          : [];
      setCreatedAt(editingTask.createdAt);
      setMachineId(matched?.id ?? editingTask.machineId ?? '');
      setMainContent(matched?.name ?? editingTask.mainContent);
      setDetailContent(editingTask.detailContent);
      setTargetDate(editingTask.targetDate);
      setAssigneeId(initialAssignees[0] ?? editingTask.assigneeId ?? '');
      setAssigneeIds(initialAssignees);
      setStatus(editingTask.status);
      setCompletedAt(editingTask.completedAt ?? '');
      setProgress(clampProgress(editingTask.progress));
      setAttachments(editingTask.attachments);
      setNotes(editingTask.notes);
    } else {
      const targetMachineId = prefillDraft?.machineId || defaultMachineId;
      const preselected =
        (targetMachineId
          ? currentMachines.find((m) => m.id === targetMachineId)
          : undefined) ||
        (prefillDraft?.mainContent
          ? currentMachines.find(
              (m) =>
                m.name.trim().toLowerCase() ===
                prefillDraft.mainContent!.trim().toLowerCase()
            )
          : undefined);
      // Tự động tìm tài khoản đang đăng nhập trong danh sách thành viên
      const matchedCurrentUser = currentMembers.find(
        (m) =>
          m.id === currentUser?.id ||
          (currentUser?.username && m.username.toLowerCase() === currentUser.username.toLowerCase())
      );
      const initialMemberId =
        matchedCurrentUser?.id || currentUser?.id || currentMembers[0]?.id || '';
      const initialAssignees = initialMemberId ? [initialMemberId] : [];
      setCreatedAt(getTodayIsoDate());
      setMachineId(preselected?.id ?? prefillDraft?.machineId ?? '');
      setMainContent(preselected?.name ?? prefillDraft?.mainContent ?? '');
      setDetailContent(prefillDraft?.detailContent ?? '');
      setTargetDate('');
      setAssigneeId(initialMemberId);
      setAssigneeIds(initialAssignees);
      setStatus('Đang thực hiện');
      setCompletedAt('');
      setProgress(0);
      setAttachments([]);
      setNotes(prefillDraft?.notes ?? '');
    }
    setIsDrivePickerOpen(false);
    setErrors({});
  }, [isOpen, editingTask, defaultMachineId, prefillDraft, currentUser]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!createdAt) {
      nextErrors.createdAt = 'Vui lòng chọn ngày tạo.';
    }
    if (!mainContent.trim()) {
      nextErrors.mainContent = 'Vui lòng chọn máy / dự án từ danh mục.';
    }
    if (!targetDate) {
      nextErrors.targetDate = 'Vui lòng chọn ngày kế hoạch hoàn thành.';
    }
    if (assigneeIds.length === 0 && !assigneeId) {
      nextErrors.assigneeId = 'Vui lòng chọn ít nhất một người đảm nhận.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const effectiveAssignees =
      assigneeIds.length > 0
        ? assigneeIds
        : assigneeId
        ? [assigneeId]
        : [];

    const nextCompletedAt =
      status === 'Hoàn thành'
        ? completedAt ||
          resolveCompletedAtForStatus(
            editingTask?.status,
            editingTask?.completedAt,
            status,
            getTodayIsoDate()
          )
        : undefined;

    onSave(
      {
        createdAt,
        ...(machineId ? { machineId } : {}),
        mainContent: mainContent.trim(),
        detailContent: detailContent.trim(),
        targetDate,
        ...(nextCompletedAt ? { completedAt: nextCompletedAt } : {}),
        assigneeId: effectiveAssignees[0] ?? '',
        assigneeIds: effectiveAssignees,
        status,
        progress: clampProgress(progress),
        attachments,
        notes: notes.trim(),
      },
      editingTask?.id
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      onPaste={handleModalPaste}
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2
            id="task-modal-title"
            className="text-base font-bold text-slate-900"
          >
            {editingTask ? 'Chỉnh sửa hạng mục công việc' : 'Thêm hạng mục mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng biểu mẫu"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="task-created-at"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Ngày tạo <span className="text-red-600">*</span>
              </label>
              <input
                id="task-created-at"
                type="date"
                value={createdAt}
                onChange={(e) => setCreatedAt(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
              {errors.createdAt && (
                <p className="mt-1 text-xs text-red-600">{errors.createdAt}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="task-target-date"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Kế hoạch hoàn thành <span className="text-red-600">*</span>
              </label>
              <input
                id="task-target-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
              {errors.targetDate && (
                <p className="mt-1 text-xs text-red-600">{errors.targetDate}</p>
              )}
            </div>
          </div>

          <MachineSelectWithQuickAdd
            id="task-main-content"
            label="Nội dung chính (Máy / Dự án)"
            machines={machines}
            selectedMachineId={machineId}
            legacyFallbackName={mainContent}
            error={errors.mainContent}
            currentUser={currentUser}
            tasks={tasks}
            incidents={incidents}
            auditLogs={auditLogs}
            excludeStatuses={HIDDEN_TASK_MACHINE_STATUSES}
            onChange={(sel) => {
              setMachineId(sel.machineId);
              setMainContent(sel.machineName);
            }}
            onQuickCreateMachine={onQuickCreateMachine}
          />

          <div>
            <label
              htmlFor="task-detail-content"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Nội dung chi tiết
            </label>
            <textarea
              id="task-detail-content"
              rows={3}
              placeholder="Mô tả thông số kỹ thuật, phạm vi công việc hoặc tiêu chuẩn nghiệm thu..."
              value={detailContent}
              onChange={(e) => setDetailContent(e.target.value)}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-6">
              <div className="flex flex-wrap items-center justify-between mb-1.5 gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="block text-xs font-semibold text-slate-700 whitespace-nowrap">
                    Người đảm nhận ({assigneeIds.length}) <span className="text-red-600">*</span>
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!canAssign}
                    onClick={() => {
                      if (!canAssign) return;
                      const allIds = members.map((m) => m.id);
                      setAssigneeIds(allIds);
                      setAssigneeId(allIds[0] ?? '');
                      if (errors.assigneeId) {
                        setErrors((prev) => {
                          const next = { ...prev };
                          delete next.assigneeId;
                          return next;
                        });
                      }
                    }}
                    className="text-[11px] text-blue-700 hover:underline cursor-pointer font-medium disabled:text-slate-400 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    Tất cả
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    disabled={!canAssign}
                    onClick={() => {
                      if (!canAssign) return;
                      setAssigneeIds([]);
                      setAssigneeId('');
                    }}
                    className="text-[11px] text-slate-500 hover:text-slate-700 hover:underline cursor-pointer disabled:text-slate-400 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>
              {!canAssign && (
                <p className="mb-1.5 text-[11px] text-slate-500 font-normal">
                  🔒 Bạn chưa được cấp quyền thay đổi người đảm nhận
                </p>
              )}
              <div
                tabIndex={0}
                aria-label="Danh sách thành viên đảm nhận công việc"
                className={`border border-slate-300 rounded-lg p-2 max-h-44 overflow-y-auto space-y-1 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 ${
                  !canAssign ? 'bg-slate-100/70 cursor-not-allowed' : 'bg-slate-50/50'
                }`}
              >
                {members.map((m) => {
                  const isChecked = assigneeIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors text-xs select-none ${
                        !canAssign ? 'cursor-not-allowed' : 'cursor-pointer'
                      } ${
                        isChecked
                          ? 'bg-blue-50 text-blue-900 font-medium'
                          : 'hover:bg-slate-100 text-slate-700'
                      } ${!canAssign && !isChecked ? 'opacity-40' : ''}`}
                    >
                      <input
                        type="checkbox"
                        disabled={!canAssign}
                        checked={isChecked}
                        onChange={() => {
                          if (!canAssign) return;
                          setAssigneeIds((prev) => {
                            const next = prev.includes(m.id)
                              ? prev.filter((id) => id !== m.id)
                              : [...prev, m.id];
                            setAssigneeId(next[0] ?? '');
                            return next;
                          });
                          if (errors.assigneeId) {
                            setErrors((prev) => {
                              const next = { ...prev };
                              delete next.assigneeId;
                              return next;
                            });
                          }
                        }}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer disabled:cursor-not-allowed disabled:opacity-75"
                      />
                      <MemberAvatar member={m} size="2xs" />
                      <span className="truncate">{m.name}</span>
                      <span className="text-[11px] text-slate-400 font-normal truncate">
                        ({m.role})
                      </span>
                    </label>
                  );
                })}
              </div>
              {errors.assigneeId && (
                <p className="mt-1 text-xs text-red-600">{errors.assigneeId}</p>
              )}
            </div>

            <div className="sm:col-span-6 flex flex-col justify-between">
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Trạng thái <span className="text-red-600">*</span>
                </span>
                <div
                  role="radiogroup"
                  aria-label="Chọn trạng thái công việc"
                  className="grid grid-cols-1 gap-1.5"
                >
                  {TASK_STATUSES.map((option) => {
                    const selected = status === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setCompletedAt((prevCompleted) =>
                            resolveCompletedAtForStatus(
                              status,
                              prevCompleted || undefined,
                              option,
                              getTodayIsoDate()
                            ) ?? ''
                          );
                          setStatus(option);
                          setProgress((prev) =>
                            resolveProgressForStatus(prev, option)
                          );
                        }}
                        className={`h-9 px-3 flex items-center gap-2 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'bg-blue-50 border-blue-600 text-blue-800 font-semibold'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {selected ? (
                          <Check className="w-3.5 h-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                        )}
                        <span>{option}</span>
                      </button>
                    );
                  })}
                </div>

                {status === 'Hoàn thành' && (
                  <div className="mt-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50/80 space-y-1.5">
                    <label
                      htmlFor="task-completed-at"
                      className="block text-[11px] font-semibold text-slate-700"
                    >
                      Ngày hoàn thành thực tế
                    </label>
                    <input
                      id="task-completed-at"
                      type="date"
                      value={completedAt || getTodayIsoDate()}
                      onChange={(e) => setCompletedAt(e.target.value)}
                      className="w-full h-8 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                    />
                    {targetDate && completedAt && (() => {
                      const delta = diffIsoDays(targetDate, completedAt);
                      if (delta === null) return null;
                      return delta > 0 ? (
                        <p className="text-[11px] font-medium text-rose-700">
                          Hoàn thành trễ {delta} ngày so với kế hoạch.
                        </p>
                      ) : (
                        <p className="text-[11px] font-medium text-emerald-700">
                          Hoàn thành đúng hạn.
                        </p>
                      );
                    })()}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="task-progress-range"
                className="text-xs font-semibold text-slate-700"
              >
                Tiến độ hoàn thành (%)
              </label>
              <span className="text-xs font-mono tabular-nums font-semibold text-blue-700">
                {progress}%
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                id="task-progress-range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={progress}
                onChange={(e) => setProgress(clampProgress(Number(e.target.value)))}
                className="flex-1 h-2 accent-blue-700 cursor-pointer"
              />
              <div className="flex items-center gap-1 shrink-0">
                <input
                  id="task-progress-number"
                  type="number"
                  aria-label="Nhập phần trăm tiến độ"
                  min={0}
                  max={100}
                  value={progress}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      setProgress(0);
                      return;
                    }
                    setProgress(clampProgress(Number(raw)));
                  }}
                  className="w-16 h-9 px-2 text-sm font-mono tabular-nums text-right bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
                />
                <span className="text-xs font-mono text-slate-500">%</span>
              </div>
            </div>
          </div>

          <AttachmentSection
            idPrefix="task"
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

          <div>
            <label
              htmlFor="task-notes"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Ghi chú
            </label>
            <textarea
              id="task-notes"
              rows={2}
              placeholder="Lưu ý phối hợp, phụ thuộc thiết bị hoặc phản hồi kiểm thử..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              {editingTask ? 'Lưu thay đổi' : 'Lưu hạng mục'}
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
