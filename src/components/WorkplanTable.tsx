import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Circle,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import {
  AttachmentItem,
  MachineProject,
  TASK_STATUSES,
  TaskStatus,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import { findMachineForRecord } from '../utils/machines';
import { formatDateVi, formatFileSize, isTaskOverdue } from '../utils/workplan';
import {
  canDeleteTask,
  canEditTask,
  getInitials,
  getTaskAssignees,
} from '../utils/rbac';
import {
  isCadFile,
  isExcelFile,
  isImageFile,
  isPdfFile,
  isWordFile,
} from '../utils/imageCompressor';
import { isDriveAttachment } from '../services/googleDriveWebhook';
import { ProgressControl } from './ProgressControl';
import {
  ResponsiveTableScrollContainer,
  shouldHandleRowDoubleClick,
} from './ResponsiveTableScrollContainer';

interface WorkplanTableProps {
  tasks: WorkTask[];
  totalTaskCount: number;
  members: TeamMember[];
  machines: MachineProject[];
  currentUser?: TeamMember | null;
  onStatusChange: (taskId: string, status: TaskStatus) => void;
  onProgressChange: (taskId: string, progress: number) => void;
  onEditTask: (task: WorkTask) => void;
  onDeleteTask: (task: WorkTask) => void;
  onPreviewAttachment: (attachment: AttachmentItem) => void;
  onPreviewImageGroup?: (images: AttachmentItem[], initialIndex: number) => void;
  onDeleteAttachment?: (taskId: string, attachmentId: string) => void;
  onOpenMachineDetail: (machine: MachineProject) => void;
  onOpenAddModal: () => void;
  onResetFilter: () => void;
}

function getStatusOptionStyle(status: TaskStatus, selected: boolean): string {
  if (!selected) {
    return 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-transparent';
  }
  if (status === 'Đang thực hiện') {
    return 'bg-blue-50 text-blue-800 border-blue-200 font-semibold';
  }
  if (status === 'Hoàn thành') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold';
  }
  return 'bg-amber-50 text-amber-800 border-amber-200 font-semibold';
}

export function WorkplanTable({
  tasks,
  totalTaskCount,
  members,
  machines,
  currentUser,
  onStatusChange,
  onProgressChange,
  onEditTask,
  onDeleteTask,
  onPreviewAttachment,
  onPreviewImageGroup,
  onDeleteAttachment,
  onOpenMachineDetail,
  onOpenAddModal,
  onResetFilter,
}: WorkplanTableProps) {
  const [openProgressTaskId, setOpenProgressTaskId] = useState<string | null>(
    null
  );
  const memberMap = new Map(members.map((m) => [m.id, m]));

  if (tasks.length === 0) {
    const isFilteredEmpty = totalTaskCount > 0;
    return (
      <div className="bg-white border border-slate-200 rounded-lg px-6 py-14 text-center">
        <h2 className="text-base font-semibold text-slate-900">
          {isFilteredEmpty
            ? 'Không tìm thấy hạng mục phù hợp'
            : 'Chưa có hạng mục công việc nào'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-500 max-w-md mx-auto">
          {isFilteredEmpty
            ? 'Thử thay đổi điều kiện lọc theo trạng thái, người đảm nhận hoặc từ khóa tìm kiếm.'
            : 'Bắt đầu thêm kế hoạch công việc đầu tiên cho nhóm tự động hóa để theo dõi tiến độ.'}
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          {isFilteredEmpty ? (
            <button
              type="button"
              onClick={onResetFilter}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Thêm hạng mục đầu tiên</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl shadow-sm overflow-hidden">
      {/* Desktop & Tablet Table View */}
      <ResponsiveTableScrollContainer>
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="bg-slate-100 border-b border-slate-200/90 text-xs font-semibold text-slate-700 uppercase tracking-wider">
              <th scope="col" className="py-3 px-2 text-center w-11">
                STT
              </th>
              <th scope="col" className="py-3 px-2.5 w-24 whitespace-nowrap">
                Ngày tạo
              </th>
              <th scope="col" className="py-3 px-2.5 min-w-[140px] max-w-[190px]">
                Nội dung chính
              </th>
              <th scope="col" className="py-3 px-2.5 min-w-[160px] max-w-[230px]">
                Nội dung chi tiết
              </th>
              <th scope="col" className="py-3 px-2 w-24">
                Kế hoạch hoàn thành
              </th>
              <th scope="col" className="py-3 px-2.5 w-[124px]">
                Người đảm nhận
              </th>
              <th scope="col" className="py-3 px-2 w-[122px]">
                Trạng thái
              </th>
              <th scope="col" className="py-3 px-2 w-24 whitespace-nowrap">
                Tiến độ (%)
              </th>
              <th scope="col" className="py-3 px-2 w-[130px]">
                File đính kèm
              </th>
              <th scope="col" className="py-3 px-2.5 min-w-[130px] max-w-[200px]">
                Ghi chú
              </th>
              <th
                scope="col"
                className="sticky right-0 z-20 bg-slate-100 py-3 px-2.5 text-right w-[74px] whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80"
              >
                Thao tác
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80">
            {tasks.map((task, index) => {
              const assignees = getTaskAssignees(task, members);
              const canEdit = canEditTask(currentUser, task);
              const canDelete = canDeleteTask(currentUser, task);
              const linkedMachine = findMachineForRecord(
                machines,
                task.machineId,
                task.mainContent
              );
              const overdue = isTaskOverdue(task);
              const rowNumber = index + 1;

              return (
                <tr
                  key={task.id}
                  data-testid={`task-row-${task.id}`}
                  onDoubleClick={(e) => {
                    if (canEdit && shouldHandleRowDoubleClick(e.target)) {
                      onEditTask(task);
                    }
                  }}
                  title={
                    canEdit ? 'Nhấn đúp vào dòng để chỉnh sửa nhanh' : undefined
                  }
                  className="group align-top hover:bg-blue-50/40 transition-colors"
                >
                  <td className="py-3 px-2 text-center font-mono tabular-nums text-xs font-semibold text-slate-500">
                    {rowNumber}
                  </td>

                  <td className="py-3 px-2.5 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                    {formatDateVi(task.createdAt)}
                  </td>

                  <td className="py-3 px-2.5 text-[13px] font-semibold leading-snug max-w-[190px] whitespace-normal break-words">
                    {linkedMachine ? (
                      <button
                        type="button"
                        onClick={() => onOpenMachineDetail(linkedMachine)}
                        className="text-left text-[#2563EB] hover:text-blue-800 hover:underline cursor-pointer whitespace-normal break-words"
                        title="Xem hồ sơ tổng hợp của máy"
                      >
                        {linkedMachine.name}
                      </button>
                    ) : canEdit ? (
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        title="Nhấn để chỉnh sửa hạng mục"
                        className="text-left text-slate-900 hover:text-[#2563EB] hover:underline cursor-pointer whitespace-normal break-words"
                      >
                        {task.mainContent}
                      </button>
                    ) : (
                      <span className="text-slate-900 whitespace-normal break-words">
                        {task.mainContent}
                      </span>
                    )}
                  </td>

                  <td className="py-3 px-2.5 text-slate-600 text-xs leading-relaxed whitespace-pre-line break-words max-w-[230px]">
                    {task.detailContent || '—'}
                  </td>

                  <td className="py-3 px-2 whitespace-nowrap">
                    <div className="font-mono tabular-nums text-xs text-slate-800">
                      {formatDateVi(task.targetDate)}
                    </div>
                    {overdue && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-red-700">
                        <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Quá hạn</span>
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-2">
                    {assignees.length === 0 ? (
                      <span className="text-xs text-slate-400">Chưa phân công</span>
                    ) : assignees.length === 1 ? (
                      <div className="flex items-center gap-2">
                        <span
                          className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 shadow-xs"
                          style={{ backgroundColor: assignees[0].avatarColor || '#2563EB' }}
                          title={`${assignees[0].name} (${assignees[0].role})`}
                        >
                          {getInitials(assignees[0].name)}
                        </span>
                        <div className="min-w-0">
                          <div
                            className="text-[13px] font-medium text-slate-900 leading-snug truncate"
                            title={assignees[0].name}
                          >
                            {assignees[0].name}
                          </div>
                          <div className="text-[11px] text-slate-500 leading-snug truncate">
                            {assignees[0].role}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center -space-x-1 mb-1">
                          {assignees.slice(0, 3).map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex w-5 h-5 rounded-full ring-2 ring-white items-center justify-center text-[9px] font-bold text-white shrink-0 shadow-xs"
                              style={{ backgroundColor: m.avatarColor || '#2563EB' }}
                              title={`${m.name} (${m.role})`}
                            >
                              {getInitials(m.name)}
                            </span>
                          ))}
                          {assignees.length > 3 && (
                            <span className="inline-flex w-5 h-5 rounded-full ring-2 ring-white bg-slate-200 text-slate-700 text-[9px] font-bold items-center justify-center shrink-0">
                              +{assignees.length - 3}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-[12px] font-medium text-slate-900 leading-tight truncate"
                          title={assignees.map((m) => `${m.name} (${m.role})`).join(', ')}
                        >
                          {assignees.map((m) => m.name).join(', ')}
                        </div>
                        <div className="text-[10px] text-blue-600 font-semibold mt-0.5">
                          {assignees.length} người phụ trách
                        </div>
                      </div>
                    )}
                  </td>

                  <td className="py-2.5 px-2">
                    <div
                      role="radiogroup"
                      aria-label={`Trạng thái của ${task.mainContent}`}
                      className="flex flex-col gap-1"
                    >
                      {TASK_STATUSES.map((status) => {
                        const selected = task.status === status;
                        return (
                          <button
                            key={status}
                            type="button"
                            role="radio"
                            disabled={!canEdit}
                            aria-checked={selected}
                            title={
                              !canEdit
                                ? 'Chỉ thành viên được phân công hoặc Quản trị viên mới được đổi trạng thái'
                                : undefined
                            }
                            onClick={() => canEdit && onStatusChange(task.id, status)}
                            className={`w-full flex items-center gap-1 px-1.5 py-1 text-[11px] rounded border text-left transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700 ${
                              !canEdit ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                            } ${getStatusOptionStyle(status, selected)}`}
                          >
                            {selected ? (
                              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <Circle className="w-3.5 h-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                            )}
                            <span>{status}</span>
                          </button>
                        );
                      })}
                    </div>
                  </td>

                  <td className="py-3 px-2">
                    <ProgressControl
                      taskId={task.id}
                      taskName={task.mainContent}
                      status={task.status}
                      progress={task.progress}
                      disabled={!canEdit}
                      isOpen={openProgressTaskId === `desktop-${task.id}`}
                      onToggleOpen={(id) =>
                        setOpenProgressTaskId(id ? `desktop-${id}` : null)
                      }
                      onChangeProgress={onProgressChange}
                    />
                  </td>

                  <td className="py-3 px-2">
                    {task.attachments.length === 0 ? (
                      <span className="text-xs text-slate-400">Không có</span>
                    ) : (
                      <ul className="space-y-1.5">
                        {task.attachments.map((att) => {
                          const isImg = isImageFile(att.name, att.mimeType);
                          const isCad = isCadFile(att.name);
                          const isPdf = isPdfFile(att.name, att.mimeType);
                          const isXls = isExcelFile(att.name, att.mimeType);
                          const isDoc = isWordFile(att.name);
                          const driveLink = att.externalUrl || att.viewUrl;

                          const imgList = task.attachments.filter((a) =>
                            isImageFile(a.name, a.mimeType)
                          );
                          const imgIdx = imgList.findIndex((a) => a.id === att.id);

                          return (
                            <li
                              key={att.id}
                              className="group flex items-center justify-between gap-1 p-1 -mx-1 rounded-md hover:bg-slate-100/80 transition-colors"
                            >
                              {isImg ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onPreviewImageGroup
                                      ? onPreviewImageGroup(imgList, Math.max(0, imgIdx))
                                      : onPreviewAttachment(att)
                                  }
                                  className="min-w-0 flex-1 text-left inline-flex items-start gap-1.5 text-xs text-blue-700 hover:text-blue-900 cursor-pointer"
                                  title={`${att.name} (${formatFileSize(att.size)}) - Nhấn để xem trước phóng to`}
                                >
                                  <ImageIcon
                                    className="w-3.5 h-3.5 mt-0.5 shrink-0 text-blue-600"
                                    aria-hidden="true"
                                  />
                                  <span className="min-w-0 flex flex-col">
                                    <span className="truncate max-w-[130px] font-medium leading-tight">
                                      {att.name}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-500 flex flex-wrap items-center gap-1">
                                      {formatFileSize(att.size)}
                                      {isDriveAttachment(att) ? (
                                        <span className="px-1 py-0.2 bg-emerald-50 text-emerald-700 font-sans font-semibold rounded text-[9px] border border-emerald-200">
                                          ✓ Drive
                                        </span>
                                      ) : (
                                        <span className="px-1 py-0.2 bg-amber-50 text-amber-700 font-sans font-semibold rounded text-[9px] border border-amber-200">
                                          ⚠ Tạm
                                        </span>
                                      )}
                                      <span className="px-1 py-0.2 bg-blue-50 text-blue-700 font-sans font-semibold rounded text-[9px]">
                                        Ảnh
                                      </span>
                                    </span>
                                  </span>
                                </button>
                              ) : (
                                <a
                                  href={driveLink || '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-w-0 flex-1 text-left inline-flex items-start gap-1.5 text-xs text-slate-700 hover:text-blue-700 cursor-pointer"
                                  title={`${att.name} (${formatFileSize(att.size)}) - Mở trên Google Drive`}
                                >
                                  {isCad ? (
                                    <Layers className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
                                  ) : isPdf ? (
                                    <FileText className="w-3.5 h-3.5 mt-0.5 shrink-0 text-rose-600" />
                                  ) : isXls ? (
                                    <FileSpreadsheet className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-600" />
                                  ) : isDoc ? (
                                    <FileText className="w-3.5 h-3.5 mt-0.5 shrink-0 text-blue-600" />
                                  ) : (
                                    <Paperclip className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-500" />
                                  )}
                                  <span className="min-w-0 flex flex-col">
                                    <span className="truncate max-w-[130px] font-medium leading-tight">
                                      {att.name}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-500 flex flex-wrap items-center gap-1">
                                      {formatFileSize(att.size)}
                                      {isDriveAttachment(att) ? (
                                        <span className="px-1 py-0.2 bg-emerald-50 text-emerald-700 font-sans font-semibold rounded text-[9px] border border-emerald-200">
                                          ✓ Drive
                                        </span>
                                      ) : (
                                        <span className="px-1 py-0.2 bg-amber-50 text-amber-700 font-sans font-semibold rounded text-[9px] border border-amber-200">
                                          ⚠ Tạm
                                        </span>
                                      )}
                                      {isCad && (
                                        <span className="px-1 py-0.2 bg-amber-50 text-amber-700 font-sans font-semibold rounded text-[9px]">
                                          CAD
                                        </span>
                                      )}
                                      {isPdf && (
                                        <span className="px-1 py-0.2 bg-rose-50 text-rose-700 font-sans font-semibold rounded text-[9px]">
                                          PDF
                                        </span>
                                      )}
                                      {isXls && (
                                        <span className="px-1 py-0.2 bg-emerald-50 text-emerald-700 font-sans font-semibold rounded text-[9px]">
                                          Excel
                                        </span>
                                      )}
                                    </span>
                                  </span>
                                </a>
                              )}

                              {canEdit && onDeleteAttachment && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (
                                      window.confirm(
                                        `Bạn có chắc muốn xoá file "${att.name}" khỏi hạng mục này?`
                                      )
                                    ) {
                                      onDeleteAttachment(task.id, att.id);
                                    }
                                  }}
                                  title={`Xoá file "${att.name}"`}
                                  className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-all cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </td>

                  <td className="py-3 px-2.5 text-xs text-slate-600 leading-relaxed whitespace-pre-line break-words max-w-[200px]">
                    {task.notes || '—'}
                  </td>

                  <td className="sticky right-0 z-10 bg-white group-hover:bg-[#f0f7ff] transition-colors py-2.5 px-2.5 text-right whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.06)] border-l border-slate-200/80">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => canEdit && onEditTask(task)}
                        title={
                          !canEdit
                            ? 'Chỉ thành viên được phân công hoặc Quản trị viên mới có quyền sửa'
                            : `Sửa "${task.mainContent}"`
                        }
                        aria-label={`Sửa "${task.mainContent}"`}
                        className={`p-1.5 rounded-md transition-colors ${
                          !canEdit
                            ? 'text-slate-300 cursor-not-allowed'
                            : 'text-slate-600 hover:text-blue-700 hover:bg-blue-50 cursor-pointer'
                        }`}
                      >
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={!canDelete}
                        onClick={() => canDelete && onDeleteTask(task)}
                        title={
                          !canDelete
                            ? 'Chỉ thành viên được phân công hoặc Quản trị viên mới có quyền xóa'
                            : `Xóa "${task.mainContent}"`
                        }
                        aria-label={`Xóa "${task.mainContent}"`}
                        className={`p-1.5 rounded-md transition-colors ${
                          !canDelete
                            ? 'text-slate-300 cursor-not-allowed'
                            : 'text-slate-600 hover:text-red-700 hover:bg-red-50 cursor-pointer'
                        }`}
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ResponsiveTableScrollContainer>

      {/* Mobile List View (< 768px) */}
      <div className="md:hidden divide-y divide-slate-200">
        {tasks.map((task, index) => {
          const assignees = getTaskAssignees(task, members);
          const canEdit = canEditTask(currentUser, task);
          const canDelete = canDeleteTask(currentUser, task);
          const linkedMachine = findMachineForRecord(
            machines,
            task.machineId,
            task.mainContent
          );
          const overdue = isTaskOverdue(task);
          const rowNumber = index + 1;

          return (
            <article key={task.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
                    <span>STT #{rowNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span>Tạo: {formatDateVi(task.createdAt)}</span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-slate-900">
                    {linkedMachine ? (
                      <button
                        type="button"
                        onClick={() => onOpenMachineDetail(linkedMachine)}
                        className="text-left text-[#2563EB] underline"
                      >
                        {linkedMachine.name}
                      </button>
                    ) : (
                      task.mainContent
                    )}
                  </h3>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => canEdit && onEditTask(task)}
                    title={
                      !canEdit
                        ? 'Chỉ thành viên được phân công hoặc Quản trị viên mới có quyền sửa'
                        : `Sửa "${task.mainContent}"`
                    }
                    aria-label={`Sửa "${task.mainContent}"`}
                    className={`p-2 rounded-md ${
                      !canEdit
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-slate-600 hover:text-blue-700 hover:bg-blue-50 cursor-pointer'
                    }`}
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!canDelete}
                    onClick={() => canDelete && onDeleteTask(task)}
                    title={
                      !canDelete
                        ? 'Chỉ thành viên được phân công hoặc Quản trị viên mới có quyền xóa'
                        : `Xóa "${task.mainContent}"`
                    }
                    aria-label={`Xóa "${task.mainContent}"`}
                    className={`p-2 rounded-md ${
                      !canDelete
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-slate-600 hover:text-red-700 hover:bg-red-50 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {task.detailContent && (
                <p className="text-xs text-slate-600 leading-relaxed">
                  {task.detailContent}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-slate-500 block">Kế hoạch hoàn thành</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatDateVi(task.targetDate)}
                  </span>
                  {overdue && (
                    <span className="ml-1.5 text-red-700 font-medium">
                      (Quá hạn)
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500 block">Người đảm nhận</span>
                  {assignees.length === 0 ? (
                    <span className="text-slate-400">Chưa phân công</span>
                  ) : assignees.length === 1 ? (
                    <span className="font-medium text-slate-900">
                      {assignees[0].name}
                    </span>
                  ) : (
                    <div className="min-w-0">
                      <span className="font-medium text-slate-900 truncate block">
                        {assignees.map((m) => m.name).join(', ')}
                      </span>
                      <span className="text-[10px] text-blue-600 font-medium">
                        ({assignees.length} người)
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <span className="text-xs text-slate-500 block mb-1.5">
                  Trạng thái
                </span>
                <div
                  role="radiogroup"
                  aria-label={`Trạng thái của ${task.mainContent}`}
                  className="flex flex-wrap gap-1.5"
                >
                  {TASK_STATUSES.map((status) => {
                    const selected = task.status === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        role="radio"
                        disabled={!canEdit}
                        aria-checked={selected}
                        title={
                          !canEdit
                            ? 'Chỉ thành viên được phân công hoặc Quản trị viên mới được đổi trạng thái'
                            : undefined
                        }
                        onClick={() => canEdit && onStatusChange(task.id, status)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs rounded border transition-colors whitespace-nowrap ${
                          !canEdit ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                        } ${getStatusOptionStyle(status, selected)}`}
                      >
                        {selected ? (
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 shrink-0 text-slate-300" aria-hidden="true" />
                        )}
                        <span>{status}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="text-xs text-slate-500 block mb-1.5">
                  Tiến độ (%)
                </span>
                <ProgressControl
                  taskId={task.id}
                  taskName={task.mainContent}
                  status={task.status}
                  progress={task.progress}
                  disabled={!canEdit}
                  isOpen={openProgressTaskId === `mobile-${task.id}`}
                  onToggleOpen={(id) =>
                    setOpenProgressTaskId(id ? `mobile-${id}` : null)
                  }
                  onChangeProgress={onProgressChange}
                />
              </div>

              {task.attachments.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <span className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                    <Paperclip className="w-3 h-3" />
                    <span>File đính kèm ({task.attachments.length})</span>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {task.attachments.map((att) => {
                      const isImg = isImageFile(att.name, att.mimeType);
                      const isDrive = isDriveAttachment(att);
                      const driveLink = att.externalUrl || att.viewUrl;
                      const imgList = task.attachments.filter((a) =>
                        isImageFile(a.name, a.mimeType)
                      );
                      const imgIdx = imgList.findIndex((a) => a.id === att.id);

                      if (isImg) {
                        return (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() =>
                              onPreviewImageGroup
                                ? onPreviewImageGroup(imgList, Math.max(0, imgIdx))
                                : onPreviewAttachment(att)
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-50 border border-blue-200 text-blue-800 rounded-lg text-xs hover:bg-blue-100 transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span className="truncate max-w-[120px] font-medium">
                              {att.name}
                            </span>
                            <span className="text-[10px] text-blue-600 font-mono">
                              ({formatFileSize(att.size)})
                            </span>
                            {isDrive ? (
                              <span className="text-[9px] px-1 py-0.2 bg-emerald-100 text-emerald-800 font-semibold rounded border border-emerald-200">
                                ✓ Drive
                              </span>
                            ) : (
                              <span className="text-[9px] px-1 py-0.2 bg-amber-100 text-amber-800 font-semibold rounded border border-amber-200">
                                ⚠ Tạm
                              </span>
                            )}
                          </button>
                        );
                      }

                      return (
                        <a
                          key={att.id}
                          href={driveLink || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 border border-slate-200 text-slate-800 rounded-lg text-xs hover:bg-slate-200 transition-colors cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span className="truncate max-w-[120px] font-medium">
                            {att.name}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            ({formatFileSize(att.size)})
                          </span>
                          {isDrive ? (
                            <span className="text-[9px] px-1 py-0.2 bg-emerald-100 text-emerald-800 font-semibold rounded border border-emerald-200">
                              ✓ Drive
                            </span>
                          ) : (
                            <span className="text-[9px] px-1 py-0.2 bg-amber-100 text-amber-800 font-semibold rounded border border-amber-200">
                              ⚠ Tạm
                            </span>
                          )}
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {task.notes && (
                <div className="text-xs text-slate-600 pt-1 border-t border-slate-100">
                  <span className="font-medium text-slate-700">Ghi chú: </span>
                  {task.notes}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
