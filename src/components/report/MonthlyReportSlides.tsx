import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  Package,
  Pencil,
  RotateCcw,
  Users,
  Wrench,
} from 'lucide-react';
import {
  MachineReportOverride,
  MonthlyReportData,
  MonthlyReportTextsOverride,
  OrgMemberNode,
  SIX_STAGE_DEFS,
  StageKey,
  StageState,
} from '../../utils/monthlyReport';
import { clampProgress } from '../../utils/workplan';
import { formatDisplayDate } from '../../utils/dateFormat';

interface MonthlyReportSlidesProps {
  report: MonthlyReportData;
  interactive?: boolean;
  onEditOrgMember?: (member: OrgMemberNode) => void;
  onUpdateMachineOverride?: (
    machineId: string,
    patch: Partial<MachineReportOverride>
  ) => void;
  onUpdateStageState?: (
    machineId: string,
    stageKey: StageKey,
    nextState: StageState
  ) => void;
  onUpdateMonthlyTexts?: (patch: Partial<MonthlyReportTextsOverride>) => void;
  onResetSingleText?: (key: keyof MonthlyReportTextsOverride) => void;
}

function SlideHeaderBar({
  titleVi,
  titleKr,
  metaLabel,
}: {
  titleVi: string;
  titleKr: string;
  metaLabel: string;
}) {
  return (
    <div className="bg-[#1E3A8A] text-white px-5 py-3 flex items-center justify-between border-b-4 border-[#0D9488]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h3 className="text-sm sm:text-base font-bold tracking-tight">
            {titleVi}
          </h3>
          <span className="text-xs text-blue-200 font-medium">| {titleKr}</span>
        </div>
      </div>
      <span className="text-[11px] font-semibold text-blue-100 whitespace-nowrap shrink-0 ml-3 font-mono">
        {metaLabel}
      </span>
    </div>
  );
}

function SlideFooterBar({ slideNumber }: { slideNumber: number }) {
  return (
    <div className="px-5 py-2 border-t border-slate-200 bg-white flex items-center justify-between text-[11px] text-slate-500">
      <span>NHÓM TỰ ĐỘNG HÓA AUTO 1 · AUTO 1팀 월간 업무 보고</span>
      <span className="font-mono font-bold text-[#1E3A8A]">
        {slideNumber} / 8
      </span>
    </div>
  );
}

export function MonthlyReportSlides({
  report,
  interactive = true,
  onEditOrgMember,
  onUpdateMachineOverride,
  onUpdateStageState,
  onUpdateMonthlyTexts,
  onResetSingleText,
}: MonthlyReportSlidesProps) {
  const [editingTextKey, setEditingTextKey] = useState<
    keyof MonthlyReportTextsOverride | null
  >(null);
  const [editingStageCell, setEditingStageCell] = useState<{
    machineId: string;
    stageKey: StageKey;
    progress: number;
  } | null>(null);
  const [editingMachineMetaId, setEditingMachineMetaId] = useState<
    string | null
  >(null);

  const metaShort = `${
    report.metadata.departmentName.split('·').pop()?.trim() || 'AUTO 1팀'
  } · ${report.metadata.monthLabelVi}`;

  const leads = report.orgNodes.filter((n) => n.tier === 'lead');
  const seniors = report.orgNodes.filter((n) => n.tier === 'senior');
  const staffs = report.orgNodes.filter((n) => n.tier === 'staff');
  const tier2 = seniors.length > 0 ? seniors : staffs.slice(0, 3);
  const tier3 = seniors.length > 0 ? staffs : staffs.slice(3);

  const maxWeeklyTasks = Math.max(
    1,
    ...report.weeklyTrend.map((w) => w.taskCount)
  );
  const maxCategoryCount = Math.max(
    1,
    ...report.categories.map((c) => c.count)
  );

  const renderMemberCard = (node: OrgMemberNode, headerClass: string) => {
    const initials = node.name
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase();

    return (
      <div
        key={node.memberId}
        onClick={() => interactive && onEditOrgMember?.(node)}
        className={`bg-white border border-slate-200 rounded-lg overflow-hidden transition-colors ${
          interactive
            ? 'cursor-pointer hover:border-blue-400 group'
            : ''
        }`}
      >
        <div
          className={`${headerClass} text-white px-2.5 py-1 flex items-center justify-between gap-2`}
        >
          <span className="text-[11px] font-bold truncate">
            {node.rankKr} · {node.name}
          </span>
          {interactive && (
            <Pencil className="w-3 h-3 opacity-70 group-hover:opacity-100 shrink-0 no-print-chrome" />
          )}
        </div>
        <div className="p-2.5 flex items-start gap-2.5">
          {node.photoUrl ? (
            <img
              src={node.photoUrl}
              alt={node.name}
              className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
              style={{ backgroundColor: node.avatarColor }}
            >
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1 text-[11px] leading-snug space-y-0.5">
            <p className="font-semibold text-slate-800 truncate">
              {node.roleVi}
            </p>
            {node.phone && (
              <p className="text-slate-500 font-mono truncate">
                Tel: {node.phone}
              </p>
            )}
            {node.email && (
              <p className="text-slate-500 truncate">{node.email}</p>
            )}
            {node.joinDate && (
              <p className="text-slate-500 font-mono">
                입사일: {formatDisplayDate(node.joinDate)}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* =================================================================== */}
      {/* SLIDE 1: Bìa báo cáo & 1. SƠ ĐỒ TỔ CHỨC NHÓM AUTO 1 (조직도)       */}
      {/* =================================================================== */}
      <section
        id="report-slide-1"
        className="report-slide-sheet bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between"
      >
        <div>
          <div className="bg-[#1E3A8A] text-white px-6 py-5 border-b-4 border-[#0D9488]">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-teal-300">
                  MONTHLY WORK REPORT · 월간 업무 보고서
                </p>
                <h2 className="text-xl sm:text-2xl font-bold mt-1 tracking-tight">
                  BÁO CÁO CÔNG VIỆC THÁNG {report.metadata.monthLabelVi}
                  <span className="block sm:inline sm:ml-3 text-blue-200 font-medium text-base sm:text-lg">
                    | {report.metadata.monthLabelKr} 업무 보고
                  </span>
                </h2>
              </div>
              <div className="text-xs text-blue-100 space-y-0.5 font-mono md:text-right">
                <div>
                  Kỳ báo cáo: {formatDisplayDate(report.metadata.periodStart)} ~{' '}
                  {formatDisplayDate(report.metadata.periodEnd)}
                </div>
                <div>Ngày lập: {formatDisplayDate(report.metadata.preparedDate)}</div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-blue-800/70 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div>
                <span className="text-blue-300">Bộ phận (부서): </span>
                <span className="font-semibold text-white">
                  {report.metadata.departmentName}
                </span>
              </div>
              <div>
                <span className="text-blue-300">Người báo cáo (보고자): </span>
                <span className="font-semibold text-white">
                  {report.metadata.reporterName}
                </span>
              </div>
              <div>
                <span className="text-blue-300">Phạm vi (범위): </span>
                <span className="font-semibold text-white">
                  Nhóm AUTO 1 · AUTO 1팀
                </span>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1E3A8A]" />
                <h3 className="text-sm font-bold text-[#1E3A8A]">
                  1. SƠ ĐỒ TỔ CHỨC NHÓM AUTO 1 | AUTO 1팀 조직도 (
                  {report.orgNodes.length} thành viên)
                </h3>
              </div>
              {interactive && (
                <span className="text-[11px] text-slate-500 no-print-chrome">
                  Nhấp vào từng thành viên để sửa chức danh Hàn (과장/대리/계장/사원), SĐT, 입사일, ảnh thẻ
                </span>
              )}
            </div>

            {/* Tier 1 */}
            {leads.length > 0 && (
              <div className="flex flex-wrap justify-center gap-3">
                {leads.map((node) => (
                  <div key={node.memberId} className="w-full sm:w-72">
                    {renderMemberCard(node, 'bg-[#1E3A8A]')}
                  </div>
                ))}
              </div>
            )}

            {/* Connector line */}
            {leads.length > 0 && (tier2.length > 0 || tier3.length > 0) && (
              <div className="flex justify-center">
                <div className="w-px h-4 bg-slate-300" />
              </div>
            )}

            {/* Tier 2 */}
            {tier2.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-w-4xl mx-auto">
                {tier2.map((node) => renderMemberCard(node, 'bg-[#0D9488]'))}
              </div>
            )}

            {/* Tier 3 */}
            {tier3.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                {tier3.map((node) => renderMemberCard(node, 'bg-[#2563EB]'))}
              </div>
            )}
          </div>
        </div>
        <SlideFooterBar slideNumber={1} />
      </section>

      {/* =================================================================== */}
      {/* SLIDE 2: 2. TỔNG QUAN KẾT QUẢ THÁNG – CHỈ SỐ KPI (핵심 성과 지표)  */}
      {/* =================================================================== */}
      <section
        id="report-slide-2"
        className="report-slide-sheet bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between"
      >
        <div>
          <SlideHeaderBar
            titleVi="2. TỔNG QUAN KẾT QUẢ THÁNG – CHỈ SỐ KPI"
            titleKr="월간 핵심 성과 지표 (KPI)"
            metaLabel={metaShort}
          />
          <div className="p-5 sm:p-6 space-y-5">
            {/* Block A */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#1E3A8A]">
                Khối A · Hiệu suất Kế hoạch công việc | 업무 계획 실적
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-4 border-t-4 border-t-[#2563EB]">
                  <p className="text-xs font-bold text-slate-800">
                    Tổng đầu việc trong tháng
                  </p>
                  <p className="text-[11px] text-slate-500">총 업무 건수</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[#2563EB] mt-2">
                    {report.kpi.totalTasks}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
                    Hoàn thành: {report.kpi.completedTasks} · Tồn:{' '}
                    {report.kpi.carryOverTotal}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 border-t-4 border-t-[#0D9488]">
                  <p className="text-xs font-bold text-slate-800">
                    Tỷ lệ hoàn thành
                  </p>
                  <p className="text-[11px] text-slate-500">업무 완료율</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[#0D9488] mt-2">
                    {report.kpi.completionRatePct}%
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
                    {report.kpi.completedTasks} / {report.kpi.totalTasks} việc
                    đã đóng
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 border-t-4 border-t-emerald-600">
                  <p className="text-xs font-bold text-slate-800">
                    Hoàn thành đúng hạn
                  </p>
                  <p className="text-[11px] text-slate-500">납기 준수율</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-emerald-600 mt-2">
                    {report.kpi.onTimeRatePct}%
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
                    {report.kpi.onTimeCompletedTasks} / {report.kpi.totalTasks}{' '}
                    đạt mốc mục tiêu
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 border-t-4 border-t-[#EA580C]">
                  <p className="text-xs font-bold text-slate-800">
                    Việc tồn chuyển tháng sau
                  </p>
                  <p className="text-[11px] text-slate-500">이월 미완료 업무</p>
                  <p
                    className={`text-3xl font-bold font-mono tabular-nums mt-2 ${
                      report.kpi.carryOverTotal > 0
                        ? 'text-[#EA580C]'
                        : 'text-emerald-600'
                    }`}
                  >
                    {report.kpi.carryOverTotal}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-1.5 font-mono">
                    Đang làm: {report.kpi.carryOverInProgress} · Chưa làm:{' '}
                    {report.kpi.carryOverNotStarted}
                  </p>
                </div>
              </div>
            </div>

            {/* Block B */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#0D9488]">
                Khối B · Tiến độ Dự án / Máy & Vận hành | 설비 프로젝트 및 운영 실적
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-4 border-t-4 border-t-[#1E3A8A]">
                  <p className="text-xs font-bold text-slate-800">
                    Tổng Máy / Dự án triển khai
                  </p>
                  <p className="text-[11px] text-slate-500">
                    총 설비 프로젝트 수
                  </p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[#1E3A8A] mt-2">
                    {report.kpi.totalProjects}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
                    Máy mới: {report.kpi.newProjectsCount} · Cải tiến:{' '}
                    {report.kpi.improvementProjectsCount}
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 border-t-4 border-t-emerald-600">
                  <p className="text-xs font-bold text-slate-800">
                    Hoàn thành bàn giao
                  </p>
                  <p className="text-[11px] text-slate-500">
                    설비 완료 및 인계
                  </p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-emerald-600 mt-2">
                    {report.kpi.deliveredProjects}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5 font-mono">
                    Trên {report.kpi.totalProjects} dự án AUTO 1
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 border-t-4 border-t-[#2563EB]">
                  <p className="text-xs font-bold text-slate-800">
                    Tiến độ TB 6 giai đoạn
                  </p>
                  <p className="text-[11px] text-slate-500">
                    6단계 평균 진척률
                  </p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[#2563EB] mt-2">
                    {report.kpi.avgSixStageProgressPct}%
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Tổng hợp GĐ1 → GĐ6 toàn dự án
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 border-t-4 border-t-[#DC2626]">
                  <p className="text-xs font-bold text-slate-800">
                    Sự cố xử lý &amp; Tăng ca
                  </p>
                  <p className="text-[11px] text-slate-500">
                    트러블 조치 / 잔업 시간
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
                    {report.kpi.resolvedIncidentsInMonth}/
                    {report.kpi.totalIncidentsInMonth}
                    <span className="text-sm font-semibold text-[#0D9488] ml-2">
                      · {report.kpi.overtimeHours}h OT
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-600 mt-1 font-mono">
                    Tổng tháng: {report.kpi.totalIncidentsInMonth} ·{' '}
                    <span
                      className={
                        report.kpi.criticalIncidentsInMonth > 0
                          ? 'text-[#DC2626] font-bold'
                          : 'text-slate-600'
                      }
                    >
                      Lỗi nghiêm trọng: {report.kpi.criticalIncidentsInMonth}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                    Quy đổi hệ số: {report.kpi.overtimeWeightedHours}h · Mở:{' '}
                    {report.kpi.openIncidentsCount}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <SlideFooterBar slideNumber={2} />
      </section>

      {/* =================================================================== */}
      {/* SLIDE 3: 3. KẾT QUẢ THEO PHÂN LOẠI CÔNG VIỆC AUTO 1 (업무 유형별 실적) */}
      {/* =================================================================== */}
      <section
        id="report-slide-3"
        className="report-slide-sheet bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between"
      >
        <div>
          <SlideHeaderBar
            titleVi="3. KẾT QUẢ THEO PHÂN LOẠI CÔNG VIỆC AUTO 1"
            titleKr="업무 유형별 실적 및 분석"
            metaLabel={metaShort}
          />
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left 7 cols: Horizontal bar chart */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div>
                  <h4 className="text-xs font-bold text-[#1E3A8A]">
                    Số lượng đầu việc & % Đúng hạn theo nhóm kỹ thuật
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    기술 업무 유형별 건수 및 납기 준수율
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  Tổng: {report.kpi.totalTasks} việc
                </span>
              </div>

              {report.categories.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Chưa có đầu việc nào trong kỳ báo cáo để phân loại.
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  {report.categories.map((cat) => {
                    const widthPct = Math.max(
                      6,
                      Math.round((cat.count / maxCategoryCount) * 100)
                    );
                    const onTimeColor =
                      cat.onTimeRatePct >= 80
                        ? 'text-emerald-600'
                        : cat.onTimeRatePct >= 50
                        ? 'text-[#EA580C]'
                        : 'text-[#DC2626]';
                    return (
                      <div key={cat.key} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-800">
                              {cat.labelVi}
                            </span>
                            <span className="text-[11px] text-slate-500 ml-1.5">
                              ({cat.labelKr})
                            </span>
                          </div>
                          <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                            <span className="font-bold text-slate-900">
                              {cat.count} việc
                            </span>
                            <span className={`font-bold ${onTimeColor}`}>
                              {cat.onTimeRatePct}% đúng hạn
                            </span>
                          </div>
                        </div>
                        <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor: `#${cat.colorHex}`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right 5 cols: Editable Strengths & Improvements */}
            <div className="lg:col-span-5 flex flex-col gap-3">
              {/* Điểm mạnh */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex-1">
                <div className="bg-[#0D9488] text-white px-3.5 py-2 flex items-center justify-between">
                  <span className="text-xs font-bold">
                    ĐIỂM MẠNH | 강점 (Strengths)
                  </span>
                  {interactive && (
                    <div className="flex items-center gap-1 no-print-chrome">
                      <button
                        type="button"
                        onClick={() => onResetSingleText?.('strengthsText')}
                        className="p-1 rounded hover:bg-white/15"
                        title="Tạo lại tự động"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingTextKey(
                            editingTextKey === 'strengthsText'
                              ? null
                              : 'strengthsText'
                          )
                        }
                        className="p-1 rounded hover:bg-white/15"
                        title="Chỉnh sửa"
                      >
                        {editingTextKey === 'strengthsText' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Edit3 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
                <div className="p-3.5">
                  {interactive && editingTextKey === 'strengthsText' ? (
                    <textarea
                      rows={5}
                      value={report.texts.strengthsText}
                      onChange={(e) =>
                        onUpdateMonthlyTexts?.({
                          strengthsText: e.target.value,
                        })
                      }
                      className="w-full text-xs text-slate-800 border border-slate-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                    />
                  ) : (
                    <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                      {report.texts.strengthsText}
                    </p>
                  )}
                </div>
              </div>

              {/* Cần cải thiện */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex-1">
                <div className="bg-[#EA580C] text-white px-3.5 py-2 flex items-center justify-between">
                  <span className="text-xs font-bold">
                    CẦN CẢI THIỆN | 개선 필요
                  </span>
                  {interactive && (
                    <div className="flex items-center gap-1 no-print-chrome">
                      <button
                        type="button"
                        onClick={() => onResetSingleText?.('improvementsText')}
                        className="p-1 rounded hover:bg-white/15"
                        title="Tạo lại tự động"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingTextKey(
                            editingTextKey === 'improvementsText'
                              ? null
                              : 'improvementsText'
                          )
                        }
                        className="p-1 rounded hover:bg-white/15"
                        title="Chỉnh sửa"
                      >
                        {editingTextKey === 'improvementsText' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Edit3 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
                <div className="p-3.5">
                  {interactive && editingTextKey === 'improvementsText' ? (
                    <textarea
                      rows={5}
                      value={report.texts.improvementsText}
                      onChange={(e) =>
                        onUpdateMonthlyTexts?.({
                          improvementsText: e.target.value,
                        })
                      }
                      className="w-full text-xs text-slate-800 border border-slate-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                    />
                  ) : (
                    <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                      {report.texts.improvementsText}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
        <SlideFooterBar slideNumber={3} />
      </section>

      {/* =================================================================== */}
      {/* SLIDE 4: 4. KHỐI LƯỢNG & ĐÚNG HẠN THEO TUẦN (주간 업무량 및 납기 현황) */}
      {/* =================================================================== */}
      <section
        id="report-slide-4"
        className="report-slide-sheet bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between"
      >
        <div>
          <SlideHeaderBar
            titleVi="4. KHỐI LƯỢNG CÔNG VIỆC & TỶ LỆ ĐÚNG HẠN THEO TUẦN"
            titleKr="주간 업무량 및 납기 현황"
            metaLabel={metaShort}
          />
          <div className="p-5 sm:p-6 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              {/* Legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-4 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <span className="w-3 h-3 rounded-xs bg-[#2563EB] inline-block" />
                    Khối lượng công việc (업무 건수)
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                    <span className="w-3 h-0.5 bg-[#0D9488] inline-block" />
                    Tỷ lệ đúng hạn (%) (납기 준수율)
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-mono">
                  Tuần 1 – Tuần 5 ({report.metadata.monthLabelVi})
                </span>
              </div>

              {/* SVG Combo Chart */}
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 760 230"
                  className="w-full h-56 min-w-[540px]"
                  role="img"
                  aria-label="Biểu đồ kết hợp khối lượng công việc và tỷ lệ đúng hạn theo tuần"
                >
                  {/* Grid lines */}
                  {[0, 25, 50, 75, 100].map((pct) => {
                    const y = 180 - (pct / 100) * 140;
                    return (
                      <g key={pct}>
                        <line
                          x1={60}
                          y1={y}
                          x2={700}
                          y2={y}
                          stroke="#E2E8F0"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={708}
                          y={y + 4}
                          fontSize="10"
                          fill="#0D9488"
                          fontFamily="monospace"
                        >
                          {pct}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Bars + X labels */}
                  {report.weeklyTrend.map((w, idx) => {
                    const slotW = 640 / 5;
                    const cx = 60 + idx * slotW + slotW / 2;
                    const barW = 44;
                    const barH = (w.taskCount / maxWeeklyTasks) * 140;
                    const barY = 180 - barH;
                    return (
                      <g key={w.weekNumber}>
                        <rect
                          x={cx - barW / 2}
                          y={barY}
                          width={barW}
                          height={Math.max(2, barH)}
                          rx={4}
                          fill="#2563EB"
                          opacity={0.88}
                        />
                        <text
                          x={cx}
                          y={barY - 6}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="700"
                          fill="#1E3A8A"
                          fontFamily="monospace"
                        >
                          {w.taskCount}
                        </text>
                        <text
                          x={cx}
                          y={200}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="700"
                          fill="#0F172A"
                        >
                          {w.labelVi} ({w.labelKr})
                        </text>
                        <text
                          x={cx}
                          y={215}
                          textAnchor="middle"
                          fontSize="10"
                          fill="#64748B"
                          fontFamily="monospace"
                        >
                          {w.dayRangeLabel}
                        </text>
                      </g>
                    );
                  })}

                  {/* Line for onTimeRatePct */}
                  <polyline
                    fill="none"
                    stroke="#0D9488"
                    strokeWidth="2.8"
                    points={report.weeklyTrend
                      .map((w, idx) => {
                        const slotW = 640 / 5;
                        const cx = 60 + idx * slotW + slotW / 2;
                        const cy = 180 - (w.onTimeRatePct / 100) * 140;
                        return `${cx},${cy}`;
                      })
                      .join(' ')}
                  />
                  {report.weeklyTrend.map((w, idx) => {
                    const slotW = 640 / 5;
                    const cx = 60 + idx * slotW + slotW / 2;
                    const cy = 180 - (w.onTimeRatePct / 100) * 140;
                    return (
                      <g key={`pt-${w.weekNumber}`}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={5}
                          fill="#FFFFFF"
                          stroke="#0D9488"
                          strokeWidth="2.5"
                        />
                        <text
                          x={cx + 10}
                          y={cy - 8}
                          fontSize="10.5"
                          fontWeight="700"
                          fill="#0D9488"
                          fontFamily="monospace"
                        >
                          {w.onTimeRatePct}%
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Peak Week & Weekly Breakdown Strip */}
            <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#1E3A8A]">
                  Tuần cao điểm (피크 주차):{' '}
                  {report.peakWeek
                    ? `${report.peakWeek.labelVi} (${report.peakWeek.labelKr}) — ${report.peakWeek.taskCount} việc · ${report.peakWeek.onTimeRatePct}% đúng hạn`
                    : 'Chưa có dữ liệu'}
                </span>
                <span className="font-mono font-semibold text-[#0D9488]">
                  Tổng tăng ca: {report.kpi.overtimeHours}h
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {report.weeklyTrend.map((w) => (
                  <div
                    key={w.weekNumber}
                    className="bg-white border border-blue-100 rounded-md px-2.5 py-1.5 text-[11px] font-mono tabular-nums"
                  >
                    <div className="font-bold text-slate-800">
                      {w.labelVi} · {w.dayRangeLabel}
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      {w.taskCount} việc ·{' '}
                      <span className="text-[#0D9488] font-semibold">
                        {w.onTimeRatePct}%
                      </span>{' '}
                      · {w.overtimeHours}h OT
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        <SlideFooterBar slideNumber={4} />
      </section>

      {/* =================================================================== */}
      {/* SLIDE 5: 5. DANH SÁCH CÔNG VIỆC TỒN CHUYỂN THÁNG SAU (이월 미완료 업무) */}
      {/* =================================================================== */}
      <section
        id="report-slide-5"
        className="report-slide-sheet bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between"
      >
        <div>
          <SlideHeaderBar
            titleVi="5. DANH SÁCH CÔNG VIỆC TỒN CHUYỂN SANG THÁNG SAU"
            titleKr="이월 미완료 업무 목록"
            metaLabel={metaShort}
          />
          <div className="p-5 sm:p-6 space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              {report.carryOverTasks.length === 0 ? (
                <div className="p-8 text-center text-sm font-semibold text-emerald-700 bg-emerald-50/50">
                  Không có công việc tồn đọng chuyển sang tháng sau (이월 미완료 업무 없음).
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#1E3A8A] text-white">
                        <th className="py-2.5 px-3 font-semibold text-center w-12">
                          STT
                        </th>
                        <th className="py-2.5 px-3 font-semibold">
                          Công việc / 업무 내용
                        </th>
                        <th className="py-2.5 px-3 font-semibold w-40">
                          Người phụ trách / 담당자
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-center w-28">
                          Hạn / 마감일
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-center w-36">
                          Trạng thái / 상태
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {report.carryOverTasks.map((row, idx) => (
                        <tr
                          key={row.id}
                          className={
                            row.isOverdue ? 'bg-red-50/60' : 'hover:bg-slate-50'
                          }
                        >
                          <td className="py-2 px-3 text-center font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 text-slate-900 font-medium">
                            {row.title}
                          </td>
                          <td className="py-2 px-3 text-slate-700">
                            {row.assigneeNames}
                          </td>
                          <td
                            className={`py-2 px-3 text-center font-mono tabular-nums ${
                              row.isOverdue
                                ? 'text-[#DC2626] font-bold'
                                : 'text-slate-700'
                            }`}
                          >
                            {formatDisplayDate(row.targetDate)}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span
                              className={`text-[11px] font-semibold ${
                                row.statusKind === 'not_started' || row.isOverdue
                                  ? 'text-[#DC2626]'
                                  : row.statusKind === 'paused'
                                  ? 'text-[#EA580C]'
                                  : 'text-[#2563EB]'
                              }`}
                            >
                              {row.statusLabelVi}
                              <span className="block text-[10px] opacity-80">
                                {row.statusLabelKr}
                              </span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Editable Root-cause note */}
            <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-[#EA580C]">
                  Ghi chú nguyên nhân & phương án xử lý | 참고 및 대책
                </span>
                {interactive && (
                  <div className="flex items-center gap-1 no-print-chrome">
                    <button
                      type="button"
                      onClick={() => onResetSingleText?.('carryOverNote')}
                      className="p-1 rounded text-amber-700 hover:bg-amber-100"
                      title="Khôi phục gợi ý"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTextKey(
                          editingTextKey === 'carryOverNote'
                            ? null
                            : 'carryOverNote'
                        )
                      }
                      className="p-1 rounded text-amber-700 hover:bg-amber-100"
                      title="Sửa ghi chú"
                    >
                      {editingTextKey === 'carryOverNote' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Edit3 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </div>
              {interactive && editingTextKey === 'carryOverNote' ? (
                <textarea
                  rows={3}
                  value={report.texts.carryOverNote}
                  onChange={(e) =>
                    onUpdateMonthlyTexts?.({ carryOverNote: e.target.value })
                  }
                  className="w-full text-xs text-slate-800 bg-white border border-amber-300 rounded-md p-2 focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                />
              ) : (
                <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                  {report.texts.carryOverNote}
                </p>
              )}
            </div>
          </div>
        </div>
        <SlideFooterBar slideNumber={5} />
      </section>

      {/* =================================================================== */}
      {/* SLIDE 6: 6. TIẾN ĐỘ 6 GIAI ĐOẠN CÁC MÁY / DỰ ÁN (설비 6단계 진척 현황) */}
      {/* =================================================================== */}
      <section
        id="report-slide-6"
        className="report-slide-sheet bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between"
      >
        <div>
          <SlideHeaderBar
            titleVi="6. TIẾN ĐỘ 6 GIAI ĐOẠN CÁC MÁY / DỰ ÁN AUTO 1"
            titleKr="설비 6단계 진척 현황"
            metaLabel={metaShort}
          />
          <div className="p-5 sm:p-6 space-y-3">
            {interactive && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 no-print-chrome">
                <span>
                  Nhấp vào ô giai đoạn (GĐ1–GĐ6) để cập nhật trạng thái (✓ / % / Trống) hoặc nhấp cột Line / Mục tiêu để chỉnh nhanh.
                </span>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              {report.machineRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Chưa có Máy / Dự án AUTO 1 nào.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#1E3A8A] text-white">
                        <th className="py-2.5 px-3 font-semibold min-w-[200px]">
                          Máy / Dự án (설비명)
                        </th>
                        <th className="py-2.5 px-2.5 font-semibold text-center w-24">
                          Line
                        </th>
                        <th className="py-2.5 px-2.5 font-semibold text-center w-24">
                          Mục tiêu
                        </th>
                        {SIX_STAGE_DEFS.map((st) => (
                          <th
                            key={st.key}
                            className="py-2 px-1.5 font-semibold text-center w-20"
                          >
                            <div>{st.code}</div>
                            <div className="text-[10px] text-blue-200 font-normal">
                              {st.labelKr}
                            </div>
                          </th>
                        ))}
                        <th className="py-2.5 px-2.5 font-semibold text-center bg-[#0D9488] w-20">
                          Tổng %
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {report.machineRows.map((row) => {
                        const isMetaEditing =
                          interactive && editingMachineMetaId === row.machine.id;
                        return (
                          <tr key={row.machine.id} className="hover:bg-slate-50/60">
                            <td className="py-2 px-3">
                              <div className="font-bold text-slate-900">
                                {row.machine.code} · {row.machine.name}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {row.projectKind === 'improvement'
                                  ? 'Cải tiến (개선)'
                                  : 'Máy mới (신규)'}{' '}
                                · {row.machine.status}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-center">
                              {isMetaEditing ? (
                                <input
                                  type="text"
                                  value={row.line}
                                  onChange={(e) =>
                                    onUpdateMachineOverride?.(row.machine.id, {
                                      line: e.target.value,
                                    })
                                  }
                                  className="w-20 px-1.5 py-1 text-[11px] text-center border border-blue-300 rounded bg-white"
                                />
                              ) : (
                                <button
                                  type="button"
                                  disabled={!interactive}
                                  onClick={() =>
                                    interactive &&
                                    setEditingMachineMetaId(row.machine.id)
                                  }
                                  className="text-[11px] font-medium text-slate-700 hover:text-blue-700"
                                >
                                  {row.line}
                                </button>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center font-mono tabular-nums">
                              {isMetaEditing ? (
                                <div className="flex flex-col items-center gap-1">
                                  <input
                                    type="date"
                                    value={row.targetDate}
                                    onChange={(e) =>
                                      onUpdateMachineOverride?.(row.machine.id, {
                                        targetDate: e.target.value,
                                      })
                                    }
                                    className="w-28 px-1 py-0.5 text-[10px] border border-blue-300 rounded bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setEditingMachineMetaId(null)}
                                    className="text-[10px] text-blue-700 font-semibold"
                                  >
                                    Xong
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!interactive}
                                  onClick={() =>
                                    interactive &&
                                    setEditingMachineMetaId(row.machine.id)
                                  }
                                  className="text-[11px] text-slate-700 hover:text-blue-700"
                                >
                                  {formatDisplayDate(row.targetDate)}
                                </button>
                              )}
                            </td>
                            {SIX_STAGE_DEFS.map((st) => {
                              const state = row.stages[st.key];
                              const isEditingThis =
                                interactive &&
                                editingStageCell?.machineId === row.machine.id &&
                                editingStageCell?.stageKey === st.key;
                              const cellClass =
                                state.kind === 'done'
                                  ? 'bg-emerald-50 text-emerald-700 font-bold'
                                  : state.kind === 'in_progress'
                                  ? 'bg-amber-50 text-[#EA580C] font-bold font-mono tabular-nums'
                                  : 'bg-white text-slate-300';

                              return (
                                <td
                                  key={st.key}
                                  className={`py-2 px-1 text-center border-l border-slate-100 relative ${cellClass}`}
                                >
                                  {isEditingThis ? (
                                    <div className="flex flex-col items-center gap-1 p-1 bg-white border border-blue-300 rounded shadow-sm z-10 no-print-chrome">
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onUpdateStageState?.(
                                              row.machine.id,
                                              st.key,
                                              { kind: 'done', progress: 100 }
                                            );
                                            setEditingStageCell(null);
                                          }}
                                          className="px-1.5 py-0.5 text-[10px] bg-emerald-600 text-white rounded"
                                        >
                                          ✓
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onUpdateStageState?.(
                                              row.machine.id,
                                              st.key,
                                              { kind: 'todo', progress: 0 }
                                            );
                                            setEditingStageCell(null);
                                          }}
                                          className="px-1.5 py-0.5 text-[10px] bg-slate-200 text-slate-700 rounded"
                                        >
                                          0%
                                        </button>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <input
                                          type="number"
                                          min={5}
                                          max={95}
                                          step={5}
                                          value={editingStageCell.progress}
                                          onChange={(e) =>
                                            setEditingStageCell({
                                              ...editingStageCell,
                                              progress: clampProgress(
                                                Number(e.target.value)
                                              ),
                                            })
                                          }
                                          className="w-11 px-1 py-0.5 text-[10px] border border-slate-300 rounded text-center font-mono"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const p = Math.max(
                                              5,
                                              Math.min(
                                                99,
                                                editingStageCell.progress || 50
                                              )
                                            );
                                            onUpdateStageState?.(
                                              row.machine.id,
                                              st.key,
                                              {
                                                kind: 'in_progress',
                                                progress: p,
                                              }
                                            );
                                            setEditingStageCell(null);
                                          }}
                                          className="px-1 py-0.5 text-[10px] bg-amber-500 text-white rounded"
                                        >
                                          OK
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={!interactive}
                                      onClick={() =>
                                        interactive &&
                                        setEditingStageCell({
                                          machineId: row.machine.id,
                                          stageKey: st.key,
                                          progress:
                                            state.kind === 'in_progress'
                                              ? state.progress
                                              : 50,
                                        })
                                      }
                                      className={`w-full h-full py-1 ${
                                        interactive ? 'cursor-pointer' : ''
                                      }`}
                                    >
                                      {state.kind === 'done'
                                        ? '✓'
                                        : state.kind === 'in_progress'
                                        ? `${state.progress}%`
                                        : ''}
                                    </button>
                                  )}
                                </td>
                              );
                            })}
                            <td className="py-2 px-2 text-center font-mono font-bold tabular-nums bg-teal-50 text-[#0D9488] border-l border-slate-200">
                              {row.overallProgressPct}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 h-5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold inline-flex items-center justify-center">
                  ✓
                </span>
                Hoàn thành giai đoạn (완료)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="px-1.5 h-5 rounded bg-amber-50 border border-amber-200 text-[#EA580C] font-bold font-mono inline-flex items-center justify-center">
                  60%
                </span>
                Đang triển khai (진행 중)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 h-5 rounded bg-white border border-slate-200 inline-block" />
                Chưa bắt đầu (미착수)
              </span>
            </div>
          </div>
        </div>
        <SlideFooterBar slideNumber={6} />
      </section>

      {/* =================================================================== */}
      {/* SLIDE 7: 7. CHI TIẾT TIẾN ĐỘ TỪNG MÁY / DỰ ÁN (프로젝트별 진척 현황) */}
      {/* =================================================================== */}
      <section
        id="report-slide-7"
        className="report-slide-sheet bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between"
      >
        <div>
          <SlideHeaderBar
            titleVi="7. CHI TIẾT TIẾN ĐỘ TỪNG MÁY / DỰ ÁN"
            titleKr="프로젝트별 진척 현황"
            metaLabel={metaShort}
          />
          <div className="p-5 sm:p-6">
            {report.machineRows.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                Chưa có Máy / Dự án AUTO 1 để hiển thị.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {report.machineRows.map((row) => {
                  const barColor =
                    row.machine.status === 'Đã bàn giao'
                      ? 'bg-emerald-600'
                      : row.machine.status === 'Chạy thử FAT/SAT'
                      ? 'bg-[#0D9488]'
                      : row.machine.status === 'Tạm dừng'
                      ? 'bg-[#EA580C]'
                      : 'bg-[#2563EB]';
                  const pctColor =
                    row.machine.status === 'Đã bàn giao'
                      ? 'text-emerald-600'
                      : row.machine.status === 'Chạy thử FAT/SAT'
                      ? 'text-[#0D9488]'
                      : row.machine.status === 'Tạm dừng'
                      ? 'text-[#EA580C]'
                      : 'text-[#2563EB]';

                  return (
                    <div
                      key={row.machine.id}
                      className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono font-bold text-[#1E3A8A]">
                              {row.machine.code} · {row.line}
                            </div>
                            <h4 className="text-sm font-bold text-slate-900 mt-0.5 line-clamp-2">
                              {row.machine.name}
                            </h4>
                          </div>
                          <span
                            className={`text-xl font-bold font-mono tabular-nums shrink-0 ${pctColor}`}
                          >
                            {row.overallProgressPct}%
                          </span>
                        </div>

                        <div className="mt-3 h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${row.overallProgressPct}%` }}
                          />
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600 font-mono">
                          <span>Mục tiêu: {formatDisplayDate(row.targetDate)}</span>
                          <span className="font-sans font-semibold text-slate-700">
                            {row.machine.status}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-[11px] text-slate-600">
                        <div className="flex items-center justify-between font-mono">
                          <span>
                            Việc: {row.completedTasksCount}/
                            {row.linkedTasksCount}
                          </span>
                          <span>
                            Vật tư chờ: {row.pendingMaterialsCount}/
                            {row.totalMaterialsCount}
                          </span>
                          <span>Sự cố mở: {row.openIncidentsCount}</span>
                        </div>
                        <p className="text-slate-600 line-clamp-2">
                          {row.summaryNote}
                        </p>
                        {interactive && (
                          <div className="flex items-center justify-between pt-1 no-print-chrome">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateMachineOverride?.(row.machine.id, {
                                  projectKind:
                                    row.projectKind === 'new'
                                      ? 'improvement'
                                      : 'new',
                                })
                              }
                              className="text-[10px] font-medium text-blue-700 hover:underline"
                            >
                              Loại:{' '}
                              {row.projectKind === 'new'
                                ? 'Máy mới'
                                : 'Cải tiến'}{' '}
                              (đổi)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <SlideFooterBar slideNumber={7} />
      </section>

      {/* =================================================================== */}
      {/* SLIDE 8: 8. TÌNH HÌNH VẬT TƯ, SỰ CỐ & KẾ HOẠCH THÁNG TỚI            */}
      {/* =================================================================== */}
      <section
        id="report-slide-8"
        className="report-slide-sheet bg-[#F8FAFC] border border-slate-200 rounded-xl overflow-hidden shadow-xs flex flex-col justify-between"
      >
        <div>
          <SlideHeaderBar
            titleVi="8. TÌNH HÌNH VẬT TƯ, SỰ CỐ & KẾ HOẠCH THÁNG TỚI"
            titleKr="자재·트러블 현황 및 차월 계획"
            metaLabel={metaShort}
          />
          <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left column */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
              <div className="bg-[#EA580C] text-white px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  <span className="text-xs font-bold">
                    VẤN ĐỀ TỒN TẠI, VẬT TƯ & SỰ CỐ | 문제점 · 자재 · 트러블
                  </span>
                </div>
                {interactive && (
                  <div className="flex items-center gap-1 no-print-chrome">
                    <button
                      type="button"
                      onClick={() =>
                        onResetSingleText?.('issuesAndMaterialsText')
                      }
                      className="p-1 rounded hover:bg-white/15"
                      title="Làm mới từ dữ liệu live"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTextKey(
                          editingTextKey === 'issuesAndMaterialsText'
                            ? null
                            : 'issuesAndMaterialsText'
                        )
                      }
                      className="p-1 rounded hover:bg-white/15"
                      title="Chỉnh sửa nội dung"
                    >
                      {editingTextKey === 'issuesAndMaterialsText' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Edit3 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                {interactive && editingTextKey === 'issuesAndMaterialsText' ? (
                  <textarea
                    rows={9}
                    value={report.texts.issuesAndMaterialsText}
                    onChange={(e) =>
                      onUpdateMonthlyTexts?.({
                        issuesAndMaterialsText: e.target.value,
                      })
                    }
                    className="w-full text-xs text-slate-800 border border-slate-200 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                  />
                ) : (
                  <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                    {report.texts.issuesAndMaterialsText}
                  </p>
                )}

                <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-4 text-[11px] font-mono text-slate-600">
                  <span className="inline-flex items-center gap-1 text-[#EA580C] font-semibold">
                    <Package className="w-3.5 h-3.5" />
                    Vật tư chờ về: {report.pendingMaterials.length}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                    <Wrench className="w-3.5 h-3.5 text-slate-500" />
                    Phát sinh tháng: {report.kpi.totalIncidentsInMonth} (Mở:{' '}
                    {report.kpi.openIncidentsCount})
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-bold ${
                      report.kpi.criticalIncidentsInMonth > 0
                        ? 'text-[#DC2626]'
                        : 'text-slate-500'
                    }`}
                  >
                    Lỗi nghiêm trọng: {report.kpi.criticalIncidentsInMonth}
                  </span>
                </div>
              </div>
            </div>

            {/* Right column */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
              <div className="bg-[#0F172A] text-white px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-bold">
                  KẾ HOẠCH TRỌNG TÂM THÁNG TỚI | 차월 중점 계획
                </span>
                {interactive && (
                  <div className="flex items-center gap-1 no-print-chrome">
                    <button
                      type="button"
                      onClick={() => onResetSingleText?.('nextMonthPlanText')}
                      className="p-1 rounded hover:bg-white/15"
                      title="Làm mới từ dữ liệu live"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTextKey(
                          editingTextKey === 'nextMonthPlanText'
                            ? null
                            : 'nextMonthPlanText'
                        )
                      }
                      className="p-1 rounded hover:bg-white/15"
                      title="Chỉnh sửa kế hoạch"
                    >
                      {editingTextKey === 'nextMonthPlanText' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Edit3 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                {interactive && editingTextKey === 'nextMonthPlanText' ? (
                  <textarea
                    rows={9}
                    value={report.texts.nextMonthPlanText}
                    onChange={(e) =>
                      onUpdateMonthlyTexts?.({
                        nextMonthPlanText: e.target.value,
                      })
                    }
                    className="w-full text-xs text-slate-800 border border-slate-200 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                ) : (
                  <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                    {report.texts.nextMonthPlanText}
                  </p>
                )}

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono text-[#0D9488] font-semibold">
                  <span>Người lập: {report.metadata.reporterName}</span>
                  <span>
                    Ngày: {formatDisplayDate(report.metadata.preparedDate)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <SlideFooterBar slideNumber={8} />
      </section>
    </div>
  );
}
