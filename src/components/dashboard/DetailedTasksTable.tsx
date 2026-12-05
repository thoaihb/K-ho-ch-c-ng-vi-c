import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Paperclip,
  PauseCircle,
  Search,
} from 'lucide-react';
import { MachineProject, TaskStatus, TeamMember, WorkTask } from '../../types/workplan';
import { formatDateVi, isTaskOverdue, getTodayIsoDate } from '../../utils/workplan';

interface DetailedTasksTableProps {
  tasks: WorkTask[];
  members: TeamMember[];
  machines: MachineProject[];
}

export function DetailedTasksTable({ tasks, members, machines }: DetailedTasksTableProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus | 'overdue'>('all');

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const machineMap = useMemo(() => new Map(machines.map((m) => [m.id, m])), [machines]);
  const todayIso = getTodayIsoDate();

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      // Status filter
      if (statusFilter === 'overdue') {
        if (!isTaskOverdue(t, todayIso)) return false;
      } else if (statusFilter !== 'all') {
        if (t.status !== statusFilter) return false;
      }

      // Search term
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const main = t.mainContent?.toLowerCase() || '';
        const detail = t.detailContent?.toLowerCase() || '';
        const notes = t.notes?.toLowerCase() || '';
        const mac = t.machineId ? machineMap.get(t.machineId)?.name.toLowerCase() || '' : '';
        const code = t.machineId ? machineMap.get(t.machineId)?.code.toLowerCase() || '' : '';
        return main.includes(q) || detail.includes(q) || notes.includes(q) || mac.includes(q) || code.includes(q);
      }

      return true;
    });
  }, [tasks, statusFilter, searchTerm, machineMap, todayIso]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      {/* Header bar with Search and Status Filter */}
      <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5 font-['Times_New_Roman',_Times,_serif]">
            <FileText className="w-4 h-4 text-blue-600" />
            <span>Bảng tổng hợp chi tiết công việc trong kỳ ({filteredTasks.length}/{tasks.length})</span>
          </h3>
          <p className="text-xs text-slate-500 font-['Times_New_Roman',_Times,_serif]">
            Danh mục công việc phát sinh hoặc có kế hoạch hoàn thành trong chu kỳ báo cáo
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick status pills */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({tasks.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('Hoàn thành')}
              className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                statusFilter === 'Hoàn thành'
                  ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              Hoàn thành ({tasks.filter((t) => t.status === 'Hoàn thành').length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('Đang thực hiện')}
              className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                statusFilter === 'Đang thực hiện'
                  ? 'bg-blue-600 text-white shadow-xs font-semibold'
                  : 'text-blue-700 hover:bg-blue-50'
              }`}
            >
              Đang làm ({tasks.filter((t) => t.status === 'Đang thực hiện').length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('overdue')}
              className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                statusFilter === 'overdue'
                  ? 'bg-rose-600 text-white shadow-xs font-semibold'
                  : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              Trễ hạn ({tasks.filter((t) => isTaskOverdue(t, todayIso)).length})
            </button>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm theo nội dung, máy..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-8 pl-8 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 w-44 md:w-56"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-left text-xs font-['Times_New_Roman',_Times,_serif]">
          <thead>
            <tr className="bg-slate-100/90 border-b border-slate-300 text-slate-800 font-bold uppercase tracking-wider text-[11px]">
              <th scope="col" className="py-3 px-3 text-center w-10 border-r border-slate-200">
                STT
              </th>
              <th scope="col" className="py-3 px-3 w-44 border-r border-slate-200">
                Máy / Dự án
              </th>
              <th scope="col" className="py-3 px-3 border-r border-slate-200">
                Hạng mục công việc &amp; Chi tiết
              </th>
              <th scope="col" className="py-3 px-3 w-36 border-r border-slate-200">
                Người phụ trách
              </th>
              <th scope="col" className="py-3 px-3 text-center w-28 border-r border-slate-200 whitespace-nowrap">
                Kế hoạch
              </th>
              <th scope="col" className="py-3 px-3 text-center w-28 border-r border-slate-200 whitespace-nowrap">
                Trạng thái
              </th>
              <th scope="col" className="py-3 px-3 text-center w-28 border-r border-slate-200 whitespace-nowrap">
                Tiến độ
              </th>
              <th scope="col" className="py-3 px-3 w-40">
                Ghi chú / File
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {filteredTasks.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-slate-400">
                  Không tìm thấy hạng mục công việc nào trong chu kỳ đã chọn.
                </td>
              </tr>
            ) : (
              filteredTasks.map((task, idx) => {
                const machine = task.machineId ? machineMap.get(task.machineId) : null;
                const assignees = task.assigneeIds || (task.assigneeId ? [task.assigneeId] : []);
                const isOverdue = isTaskOverdue(task, todayIso);

                return (
                  <tr key={task.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* STT */}
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-500 border-r border-slate-200">
                      {idx + 1}
                    </td>

                    {/* Máy / Dự án */}
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      {machine ? (
                        <div>
                          {machine.code && (
                            <span className="inline-block px-1.5 py-0.2 bg-blue-50 text-blue-800 font-mono text-[10px] font-bold rounded border border-blue-200 mr-1">
                              {machine.code}
                            </span>
                          )}
                          <span className="font-semibold text-slate-900">{machine.name}</span>
                        </div>
                      ) : (
                        <span className="text-slate-600 font-medium">{task.mainContent}</span>
                      )}
                    </td>

                    {/* Hạng mục công việc & Chi tiết */}
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      <p className="font-semibold text-slate-900 text-sm">{task.mainContent}</p>
                      {task.detailContent && (
                        <p className="text-slate-600 text-xs mt-0.5 line-clamp-2">{task.detailContent}</p>
                      )}
                    </td>

                    {/* Người phụ trách */}
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      {assignees.length === 0 ? (
                        <span className="text-slate-400 italic">Chưa giao</span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          {assignees.map((id) => {
                            const mem = memberMap.get(id);
                            return (
                              <span key={id} className="text-slate-800 font-medium">
                                • {mem ? mem.name : id}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>

                    {/* Kế hoạch hoàn thành */}
                    <td className="py-2.5 px-3 text-center border-r border-slate-200 font-mono whitespace-nowrap">
                      <span className={isOverdue ? 'text-rose-600 font-bold' : 'text-slate-800'}>
                        {formatDateVi(task.targetDate)}
                      </span>
                      {isOverdue && (
                        <span className="block text-[10px] font-sans font-semibold text-rose-500">
                          (Quá hạn)
                        </span>
                      )}
                    </td>

                    {/* Trạng thái */}
                    <td className="py-2.5 px-3 text-center border-r border-slate-200 whitespace-nowrap">
                      {task.status === 'Hoàn thành' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Hoàn thành</span>
                        </span>
                      )}
                      {task.status === 'Đang thực hiện' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                          <Clock className="w-3 h-3 text-blue-600" />
                          <span>Đang làm</span>
                        </span>
                      )}
                      {task.status === 'Tạm dừng' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                          <PauseCircle className="w-3 h-3 text-amber-600" />
                          <span>Tạm dừng</span>
                        </span>
                      )}
                    </td>

                    {/* Tiến độ */}
                    <td className="py-2.5 px-3 text-center border-r border-slate-200 whitespace-nowrap">
                      <div className="w-20 mx-auto space-y-1">
                        <span className="font-mono font-bold text-slate-800 text-[11px]">
                          {task.progress}%
                        </span>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              task.progress >= 100
                                ? 'bg-emerald-500'
                                : task.progress >= 50
                                ? 'bg-blue-600'
                                : 'bg-amber-500'
                            }`}
                            style={{ width: `${task.progress}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* Ghi chú / File */}
                    <td className="py-2.5 px-3 text-slate-600">
                      <div className="space-y-0.5">
                        {task.notes && <p className="line-clamp-2">{task.notes}</p>}
                        {task.attachments && task.attachments.length > 0 && (
                          <div className="flex items-center gap-1 text-[11px] text-blue-700 font-medium">
                            <Paperclip className="w-3 h-3 shrink-0" />
                            <span>{task.attachments.length} file đính kèm</span>
                          </div>
                        )}
                        {!task.notes && (!task.attachments || task.attachments.length === 0) && (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
