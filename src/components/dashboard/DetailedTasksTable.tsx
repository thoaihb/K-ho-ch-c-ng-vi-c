import { MachineProject, TeamMember, WorkTask } from '../../types/workplan';
import { getTaskAssignees } from '../../utils/rbac';
import { clampProgress } from '../../utils/workplan';
import { formatDisplayDate } from '../../utils/dateFormat';

interface DetailedTasksTableProps {
  tasks: WorkTask[];
  members: TeamMember[];
  machines: MachineProject[];
}

export function DetailedTasksTable({
  tasks,
  members,
  machines,
}: DetailedTasksTableProps) {
  const machineMap = new Map(machines.map((m) => [m.id, m]));

  return (
    <section
      aria-label="Bảng chi tiết công việc trong kỳ"
      className="space-y-2 font-['Times_New_Roman',_Times,_serif]"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900 uppercase">
          Danh sách chi tiết công việc ({tasks.length})
        </h3>
      </div>

      {tasks.length === 0 ? (
        <div className="border border-slate-200 rounded-lg py-8 text-center text-xs text-slate-500">
          Không có công việc nào trong chu kỳ báo cáo đã chọn.
        </div>
      ) : (
        <div className="border border-slate-300 rounded-lg overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-slate-900 font-bold">
                <th className="py-2 px-2.5 text-center border-r border-slate-200 w-10">
                  STT
                </th>
                <th className="py-2 px-2.5 border-r border-slate-200 w-24 whitespace-nowrap">
                  Ngày tạo
                </th>
                <th className="py-2 px-2.5 border-r border-slate-200 min-w-[150px]">
                  Máy / Dự án
                </th>
                <th className="py-2 px-2.5 border-r border-slate-200 min-w-[200px]">
                  Nội dung chi tiết
                </th>
                <th className="py-2 px-2.5 border-r border-slate-200 w-36">
                  Người phụ trách
                </th>
                <th className="py-2 px-2.5 border-r border-slate-200 w-24 whitespace-nowrap">
                  Hạn HT
                </th>
                <th className="py-2 px-2.5 border-r border-slate-200 w-28 whitespace-nowrap">
                  Trạng thái
                </th>
                <th className="py-2 px-2.5 border-r border-slate-200 w-16 text-center">
                  Tiến độ
                </th>
                <th className="py-2 px-2.5 min-w-[130px]">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {tasks.map((task, idx) => {
                const machine = task.machineId
                  ? machineMap.get(task.machineId)
                  : undefined;
                const assignees = getTaskAssignees(task, members)
                  .map((m) => m.name)
                  .join(', ');
                const pct = clampProgress(task.progress);

                return (
                  <tr key={task.id} className="align-top hover:bg-slate-50/60">
                    <td className="py-2 px-2.5 text-center border-r border-slate-200 font-semibold">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">
                      {formatDisplayDate(task.createdAt)}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 font-bold text-slate-900">
                      {machine ? `${machine.code} — ${machine.name}` : task.mainContent}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 whitespace-pre-line text-slate-800">
                      {task.detailContent || '—'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-slate-900">
                      {assignees || 'Chưa phân công'}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap">
                      {formatDisplayDate(task.targetDate)}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 whitespace-nowrap font-semibold">
                      {task.status}
                    </td>
                    <td className="py-2 px-2.5 border-r border-slate-200 text-center font-bold">
                      {pct}%
                    </td>
                    <td className="py-2 px-2.5 text-slate-700 whitespace-pre-line">
                      {task.notes || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
