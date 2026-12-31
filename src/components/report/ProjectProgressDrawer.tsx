import { useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Pencil,
  Wrench,
  X,
} from 'lucide-react';
import { MachineProject, TeamMember, WorkTask } from '../../types/workplan';
import { formatDisplayDate } from '../../utils/dateFormat';
import { getIncidentSeverity } from '../../utils/operations';
import {
  ProjectProgressCardData,
  formatTaskTimelinessBadgeText,
} from '../../utils/progressReports';
import { getTaskAssignees } from '../../utils/rbac';
import { MemberAvatar } from '../MemberAvatar';

interface ProjectProgressDrawerProps {
  project: ProjectProgressCardData | null;
  members: TeamMember[];
  refDateIso: string;
  onClose: () => void;
  onEditTask?: (task: WorkTask) => void;
  onOpenMachineDetail?: (machine: MachineProject) => void;
}

function getMachineStatusClass(status: MachineProject['status']): string {
  switch (status) {
    case 'Đã bàn giao':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Chạy thử FAT/SAT':
      return 'bg-violet-50 text-violet-700 border-violet-200';
    case 'Huỷ bỏ':
      return 'bg-red-50 text-red-700 border-red-200';
    default:
      return 'bg-blue-50 text-blue-700 border-blue-200';
  }
}

function getStageColorClass(progress: number): string {
  if (progress >= 100) return 'bg-emerald-500';
  if (progress > 0) return 'bg-blue-500';
  return 'bg-slate-200';
}

function getTimelinessPillClass(tone: 'emerald' | 'rose' | 'amber' | 'blue' | 'slate'): string {
  switch (tone) {
    case 'emerald':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'rose':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'amber':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'blue':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    default:
      return 'bg-slate-50 text-slate-600 border-slate-200';
  }
}

export function ProjectProgressDrawer({
  project,
  members,
  refDateIso,
  onClose,
  onEditTask,
  onOpenMachineDetail,
}: ProjectProgressDrawerProps) {
  useEffect(() => {
    if (!project) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [project, onClose]);

  if (!project) return null;

  const { machine, overallProgress, stages, tasks, incidents, primaryOwners, stats } =
    project;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px] no-print-chrome"
      role="dialog"
      aria-modal="true"
      aria-label={`Chi tiết tiến độ ${machine.code}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-full bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#143A66] to-[#1E4E86] text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white/15 border border-white/25">
                {machine.code}
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${getMachineStatusClass(machine.status)}`}
              >
                {machine.status}
              </span>
              {project.groupTag && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-400/20 text-amber-100 border border-amber-300/35">
                  {project.groupTag}
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-bold leading-snug">
              {machine.name}
            </h3>
            {machine.startDate && (
              <p className="text-xs text-sky-100/85">
                Ngày bắt đầu: {formatDisplayDate(machine.startDate)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenMachineDetail && (
              <button
                type="button"
                onClick={() => onOpenMachineDetail(machine)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium cursor-pointer"
                title="Mở hồ sơ chi tiết máy"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Hồ sơ máy</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/25 text-white cursor-pointer"
              aria-label="Đóng khung chi tiết"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-slate-50/40">
          {/* Overall Progress + Owners */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Tiến độ tổng thể (6 giai đoạn)
                </p>
                <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
                  {overallProgress}%
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Phụ trách chính:</span>
                {primaryOwners.length === 0 ? (
                  <span className="text-xs text-slate-400 italic">Chưa phân công</span>
                ) : (
                  <div className="flex -space-x-2">
                    {primaryOwners.map((owner) => (
                      <div key={owner.id} title={owner.name}>
                        <MemberAvatar
                          member={owner}
                          size="sm"
                          className="ring-2 ring-white"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  overallProgress >= 100
                    ? 'bg-emerald-500'
                    : stats.activeOverdue > 0
                      ? 'bg-amber-500'
                      : 'bg-blue-600'
                }`}
                style={{ width: `${overallProgress}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
              {stages.map((st) => (
                <div
                  key={st.key}
                  className="p-2.5 rounded-lg border border-slate-200/80 bg-slate-50/70 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-700">{st.code}</span>
                    <span className="font-mono font-bold text-slate-900">
                      {st.progress}%
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">{st.shortLabel}</p>
                  <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${getStageColorClass(st.progress)}`}
                      style={{ width: `${st.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Quick task counts */}
            <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100 text-center">
              <div>
                <p className="text-lg font-bold text-slate-900 tabular-nums">{stats.totalTasks}</p>
                <p className="text-[11px] text-slate-500">Tổng việc</p>
              </div>
              <div>
                <p className="text-lg font-bold text-emerald-600 tabular-nums">
                  {stats.completedOnTime}
                </p>
                <p className="text-[11px] text-slate-500">Đúng hạn</p>
              </div>
              <div>
                <p className="text-lg font-bold text-rose-600 tabular-nums">
                  {stats.activeOverdue}
                </p>
                <p className="text-[11px] text-slate-500">Quá hạn</p>
              </div>
              <div>
                <p className="text-lg font-bold text-amber-600 tabular-nums">
                  {stats.incidentsCount}
                </p>
                <p className="text-[11px] text-slate-500">Sự cố</p>
              </div>
            </div>
          </section>

          {/* Task List */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-blue-600" />
                Hạng mục công việc ({tasks.length})
              </h4>
            </div>

            {tasks.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-200 rounded-xl p-6 text-center text-xs text-slate-400">
                Chưa có hạng mục công việc liên kết với dự án này.
              </div>
            ) : (
              <div className="space-y-2">
                {tasks.map((task) => {
                  const badge = formatTaskTimelinessBadgeText(task, refDateIso);
                  const assignees = getTaskAssignees(task, members);
                  return (
                    <div
                      key={task.id}
                      className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs hover:border-slate-300 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1 flex-1">
                          <p className="text-sm font-semibold text-slate-900 leading-snug">
                            {task.mainContent}
                          </p>
                          {task.detailContent && (
                            <p className="text-xs text-slate-500 line-clamp-2">
                              {task.detailContent}
                            </p>
                          )}
                        </div>
                        {onEditTask && (
                          <button
                            type="button"
                            onClick={() => onEditTask(task)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer shrink-0"
                            title="Chỉnh sửa công việc"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-semibold ${getTimelinessPillClass(badge.tone)}`}
                          >
                            {badge.tone === 'emerald' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : badge.tone === 'rose' ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : null}
                            {badge.label}
                          </span>
                          {task.targetDate && (
                            <span>Hạn: {formatDisplayDate(task.targetDate)}</span>
                          )}
                        </div>
                        {assignees.length > 0 && (
                          <span className="text-[11px] text-slate-600 font-medium">
                            {assignees.map((m) => m.name).join(', ')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Incident History */}
          <section className="space-y-3">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-rose-600" />
              Lịch sử sự cố ({incidents.length})
            </h4>

            {incidents.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-200 rounded-xl p-5 text-center text-xs text-slate-400">
                Chưa có sự cố nào được ghi nhận cho máy này.
              </div>
            ) : (
              <div className="space-y-2">
                {incidents.map((inc) => {
                  const sev = getIncidentSeverity(inc);
                  return (
                    <div
                      key={inc.id}
                      className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {inc.description}
                        </p>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
                            inc.status === 'Đã khắc phục'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : sev === 'critical'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {inc.status}
                        </span>
                      </div>
                      {inc.resolution && (
                        <p className="text-xs text-slate-600 line-clamp-2">
                          Xử lý: {inc.resolution}
                        </p>
                      )}
                      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                        <span>{formatDisplayDate(inc.occurredAt)}</span>
                        {sev === 'critical' && (
                          <span className="text-rose-600 font-semibold">Nghiêm trọng</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
