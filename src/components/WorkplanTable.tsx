import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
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
import {
  formatFileSize,
  getTaskCompletionTimeliness,
  isTaskOverdue,
} from '../utils/workplan';
import { formatDisplayDate } from '../utils/dateFormat';
import {
  canDeleteTask,
  canEditTask,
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
import { MemberAvatar } from './MemberAvatar';
import { ProgressControl } from './ProgressControl';
import {
  DEFAULT_PAGE_SIZE,
  MOBILE_LOAD_MORE_STEP,
  PageSizeOption,
  paginateItems,
  sliceMobileVisibleItems,
} from '../utils/listPagination';
import {
  DesktopPaginationBar,
  MobileLoadMoreFooter,
} from './TablePaginationBar';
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
  const [mobileProgressTask, setMobileProgressTask] =
    useState<WorkTask | null>(null);
  const [mobileDraftProgress, setMobileDraftProgress] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(DEFAULT_PAGE_SIZE);
  const [mobileVisibleCount, setMobileVisibleCount] = useState<number>(
    MOBILE_LOAD_MORE_STEP
  );

  const tasksKey = `${tasks.length}:${tasks[0]?.id ?? ''}:${tasks[tasks.length - 1]?.id ?? ''}`;
  useEffect(() => {
    setPage(1);
    setMobileVisibleCount(MOBILE_LOAD_MORE_STEP);
  }, [tasksKey]);

  const desktopPage = useMemo(
    () => paginateItems(tasks, page, pageSize),
    [tasks, page, pageSize]
  );

  const mobileSlice = useMemo(
    () => sliceMobileVisibleItems(tasks, mobileVisibleCount),
    [tasks, mobileVisibleCount]
  );

  const openMobileProgressSheet = (task: WorkTask) => {
    setMobileProgressTask(task);
    setMobileDraftProgress(task.progress);
  };

  const handleSaveMobileProgress = () => {
    if (!mobileProgressTask) return;
    onProgressChange(mobileProgressTask.id, mobileDraftProgress);
    setMobileProgressTask(null);
  };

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
    <div className="md:bg-white md:border md:border-slate-200/80 md:rounded-xl md:shadow-sm md:overflow-hidden">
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
              <th scope="col" className="py-3 px-2 min-w-[136px]">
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
            {desktopPage.items.map((task, index) => {
              const assignees = getTaskAssignees(task, members);
              const canEdit = canEditTask(currentUser, task);
              const canDelete = canDeleteTask(currentUser, task);
              const linkedMachine = findMachineForRecord(
                machines,
                task.machineId,
                task.mainContent
              );
              const overdue = isTaskOverdue(task);
              const timeliness = getTaskCompletionTimeliness(task);
              const rowNumber = desktopPage.offset + index + 1;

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
                    {formatDisplayDate(task.createdAt)}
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

                  <td className="py-3 px-2">
                    <div className="font-mono tabular-nums text-xs text-slate-800 whitespace-nowrap">
                      {formatDisplayDate(task.targetDate)}
                    </div>
                    {timeliness.kind === 'overdue_active' && (
                      <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-[10.5px] font-semibold text-red-700 leading-tight whitespace-nowrap">
                        <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>
                          {timeliness.overdueDays > 0
                            ? `Quá hạn ${timeliness.overdueDays} ngày`
                            : 'Quá hạn'}
                        </span>
                      </div>
                    )}
                    {timeliness.kind === 'completed_late' && (
                      <div
                        data-testid={`task-late-badge-${task.id}`}
                        className="mt-1 inline-flex items-start gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-[10.5px] font-semibold text-rose-700 leading-tight max-w-[155px]"
                      >
                        <AlertCircle className="w-3 h-3 shrink-0 mt-0.5 text-amber-600" aria-hidden="true" />
                        <span>
                          Quá hạn {timeliness.lateDays} ngày · Xong:{' '}
                          <span className="font-mono tabular-nums whitespace-nowrap">
                            {formatDisplayDate(timeliness.completedAt)}
                          </span>
                        </span>
                      </div>
                    )}
                    {timeliness.kind === 'completed_on_time' && (
                      <div
                        data-testid={`task-ontime-badge-${task.id}`}
                        className="mt-1 inline-flex items-start gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10.5px] font-semibold text-emerald-700 leading-tight max-w-[155px]"
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          Đúng hạn · Xong:{' '}
                          <span className="font-mono tabular-nums whitespace-nowrap">
                            {formatDisplayDate(timeliness.completedAt)}
                          </span>
                        </span>
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-2">
                    {assignees.length === 0 ? (
                      <span className="text-xs text-slate-400">Chưa phân công</span>
                    ) : assignees.length === 1 ? (
                      <div className="flex items-center gap-2">
                        <MemberAvatar
                          member={assignees[0]}
                          size="xs"
                          title={`${assignees[0].name} (${assignees[0].role})`}
                          ringClassName="shadow-xs ring-1 ring-slate-200"
                        />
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
                            <MemberAvatar
                              key={m.id}
                              member={m}
                              size="2xs"
                              title={`${m.name} (${m.role})`}
                              ringClassName="ring-2 ring-white shadow-xs"
                            />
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

      <DesktopPaginationBar
        page={desktopPage.page}
        pageSize={pageSize}
        totalItems={desktopPage.totalItems}
        totalPages={desktopPage.totalPages}
        startIndex={desktopPage.startIndex}
        endIndex={desktopPage.endIndex}
        itemLabel="công việc"
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />

      {/* Mobile Card View (< 768px) */}
      <div className="md:hidden space-y-3">
        {mobileSlice.items.map((task, index) => {
          const assignees = getTaskAssignees(task, members);
          const canEdit = canEditTask(currentUser, task);
          const canDelete = canDeleteTask(currentUser, task);
          const linkedMachine = findMachineForRecord(
            machines,
            task.machineId,
            task.mainContent
          );
          const overdue = isTaskOverdue(task);
          const timeliness = getTaskCompletionTimeliness(task);
          const rowNumber = index + 1;
          const isCompleted = task.status === 'Hoàn thành';

          const progressBarColor =
            isCompleted || task.progress >= 100
              ? 'bg-emerald-500'
              : task.progress > 0
              ? 'bg-blue-600'
              : 'bg-amber-400';

          const statusBadgeClass =
            task.status === 'Hoàn thành'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : task.status === 'Đang thực hiện'
              ? 'bg-blue-50 text-blue-800 border-blue-200'
              : 'bg-amber-50 text-amber-800 border-amber-200';

          return (
            <article
              key={task.id}
              data-testid={`task-card-${task.id}`}
              className={`rounded-2xl bg-white border shadow-xs p-4 space-y-3 ${
                overdue
                  ? 'border-red-300 ring-1 ring-red-100'
                  : 'border-slate-200/90'
              }`}
            >
              {/* Header: Machine/Project & Status + Edit/Delete */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-500">
                      #{rowNumber}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded-md border ${statusBadgeClass}`}
                    >
                      {task.status}
                    </span>
                    {timeliness.kind === 'overdue_active' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-red-50 text-red-700 border border-red-200">
                        <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>
                          {timeliness.overdueDays > 0
                            ? `Quá hạn ${timeliness.overdueDays} ngày`
                            : 'Quá hạn'}
                        </span>
                      </span>
                    )}
                    {timeliness.kind === 'completed_late' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-amber-50 text-rose-700 border border-amber-300">
                        <AlertCircle className="w-3 h-3 shrink-0 text-amber-600" aria-hidden="true" />
                        <span>
                          Quá hạn {timeliness.lateDays} ngày · Xong:{' '}
                          {formatDisplayDate(timeliness.completedAt)}
                        </span>
                      </span>
                    )}
                    {timeliness.kind === 'completed_on_time' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>
                          Đúng hạn · Xong:{' '}
                          {formatDisplayDate(timeliness.completedAt)}
                        </span>
                      </span>
                    )}
                  </div>

                  {linkedMachine ? (
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenMachineDetail(linkedMachine)}
                        className="text-left text-[15px] font-bold text-[#2563EB] hover:underline leading-snug cursor-pointer break-words"
                      >
                        {linkedMachine.name}
                      </button>
                      {task.mainContent &&
                        task.mainContent.trim() !== linkedMachine.name.trim() && (
                          <p className="text-sm font-semibold text-slate-900 leading-snug break-words">
                            {task.mainContent}
                          </p>
                        )}
                    </div>
                  ) : (
                    <h3 className="text-[15px] font-bold text-slate-900 leading-snug break-words">
                      {task.mainContent}
                    </h3>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0 -mr-1 -mt-1">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => canEdit && onEditTask(task)}
                    aria-label={`Sửa "${task.mainContent}"`}
                    className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl transition-colors ${
                      !canEdit
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-slate-500 hover:text-blue-700 hover:bg-blue-50 cursor-pointer'
                    }`}
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!canDelete}
                    onClick={() => canDelete && onDeleteTask(task)}
                    aria-label={`Xóa "${task.mainContent}"`}
                    className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl transition-colors ${
                      !canDelete
                        ? 'text-slate-300 cursor-not-allowed'
                        : 'text-slate-500 hover:text-red-700 hover:bg-red-50 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Detail Content */}
              {task.detailContent && (
                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line break-words">
                  {task.detailContent}
                </p>
              )}

              {/* Assignee & Deadline */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 text-xs">
                <div className="min-w-0">
                  <span className="text-[11px] text-slate-500 block mb-1">
                    Người đảm nhận
                  </span>
                  {assignees.length === 0 ? (
                    <span className="text-slate-400">Chưa phân công</span>
                  ) : (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MemberAvatar
                        member={assignees[0]}
                        size="xs"
                        ringClassName="ring-1 ring-slate-200"
                      />
                      <span className="font-semibold text-slate-900 truncate">
                        {assignees.length === 1
                          ? assignees[0].name
                          : `${assignees[0].name} +${assignees.length - 1}`}
                      </span>
                    </div>
                  )}
                </div>

                <div className="min-w-0">
                  <span className="text-[11px] text-slate-500 block mb-1">
                    Hạn hoàn thành
                  </span>
                  <div
                    className={`inline-flex items-center gap-1 font-mono tabular-nums font-semibold ${
                      overdue ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{formatDisplayDate(task.targetDate)}</span>
                  </div>
                  {task.createdAt && (
                    <div className="mt-0.5 text-[10px] font-mono tabular-nums text-slate-400">
                      Bắt đầu: {formatDisplayDate(task.createdAt)}
                    </div>
                  )}
                  {task.status === 'Hoàn thành' && task.completedAt && (
                    <div
                      className={`mt-0.5 text-[10px] font-mono tabular-nums font-medium ${
                        timeliness.kind === 'completed_late'
                          ? 'text-rose-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      Xong: {formatDisplayDate(task.completedAt)}
                    </div>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">Tiến độ thực hiện</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {task.progress}%
                  </span>
                </div>
                <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${progressBarColor}`}
                    style={{ width: `${Math.min(100, Math.max(0, task.progress))}%` }}
                  />
                </div>
              </div>

              {/* Attachments */}
              {task.attachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {task.attachments.map((att) => {
                    const isImg = isImageFile(att.name, att.mimeType);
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
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-50 border border-blue-200 text-blue-800 rounded-lg text-xs cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span className="truncate max-w-[130px] font-medium">
                            {att.name}
                          </span>
                        </button>
                      );
                    }

                    return (
                      <a
                        key={att.id}
                        href={driveLink || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 border border-slate-200 text-slate-700 rounded-lg text-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="truncate max-w-[130px] font-medium">
                          {att.name}
                        </span>
                      </a>
                    );
                  })}
                </div>
              )}

              {task.notes && (
                <p className="text-xs text-slate-500 bg-slate-50 rounded-lg px-2.5 py-2 leading-relaxed">
                  <span className="font-semibold text-slate-700">Ghi chú: </span>
                  {task.notes}
                </p>
              )}

              {/* Thumb-Friendly Primary Action Bar */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() => canEdit && openMobileProgressSheet(task)}
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 active:bg-blue-200/70 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Cập nhật %</span>
                </button>

                <button
                  type="button"
                  disabled={!canEdit}
                  onClick={() =>
                    canEdit &&
                    onStatusChange(
                      task.id,
                      isCompleted ? 'Đang thực hiện' : 'Hoàn thành'
                    )
                  }
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isCompleted
                      ? 'bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700 active:bg-emerald-800 shadow-xs'
                  }`}
                >
                  {isCompleted ? (
                    <>
                      <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Mở lại</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Hoàn thành</span>
                    </>
                  )}
                </button>
              </div>
            </article>
          );
        })}

        <MobileLoadMoreFooter
          visibleCount={mobileSlice.visibleCount}
          totalItems={tasks.length}
          remainingCount={mobileSlice.remainingCount}
          itemLabel="công việc"
          onLoadMore={() =>
            setMobileVisibleCount((prev) => prev + MOBILE_LOAD_MORE_STEP)
          }
        />
      </div>

      {/* Mobile Progress Quick Sheet */}
      {mobileProgressTask && (
        <div
          className="md:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-progress-title"
        >
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => setMobileProgressTask(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white rounded-t-2xl border-t border-slate-200 shadow-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="mobile-progress-title"
                  className="text-base font-bold text-slate-900"
                >
                  Cập nhật tiến độ công việc
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {mobileProgressTask.mainContent}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileProgressTask(null)}
                aria-label="Đóng cập nhật tiến độ"
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  Mức hoàn thành hiện tại
                </span>
                <span className="text-2xl font-extrabold font-mono tabular-nums text-blue-700">
                  {mobileDraftProgress}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={mobileDraftProgress}
                onChange={(e) => setMobileDraftProgress(Number(e.target.value))}
                aria-label="Thanh trượt tiến độ phần trăm"
                className="w-full h-3 accent-blue-600 cursor-pointer"
              />
              <div className="grid grid-cols-5 gap-1.5">
                {[0, 25, 50, 75, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMobileDraftProgress(preset)}
                    className={`min-h-[44px] rounded-xl text-xs font-mono font-bold transition-colors cursor-pointer ${
                      mobileDraftProgress === preset
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setMobileProgressTask(null)}
                className="min-h-[48px] rounded-xl text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveMobileProgress}
                className="min-h-[48px] rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 shadow-xs cursor-pointer"
              >
                Lưu {mobileDraftProgress}%
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
