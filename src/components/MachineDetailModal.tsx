import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ClipboardList,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  PackagePlus,
  Paperclip,
  Pencil,
  Plus,
  QrCode,
  Save,
  Wrench,
  X,
} from 'lucide-react';
import {
  isCadFile,
  isExcelFile,
  isImageFile,
  isPdfFile,
  isWordFile,
} from '../utils/imageCompressor';
import {
  extractGoogleDriveFileId,
  getGoogleDriveDirectImageUrl,
  getGoogleDriveLh3ImageUrl,
  isDriveAttachment,
} from '../services/googleDriveWebhook';
import { ImageLightboxModal } from './ImageLightboxModal';
import {
  AttachmentItem,
  AuditLogEntry,
  INCIDENT_SEVERITY_LABELS,
  IncidentEntry,
  MachineProject,
  MachineStageKey,
  MaterialItem,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  AUDIT_ACTION_LABELS,
  findMemberForAuditLog,
} from '../utils/auditLog';
import {
  BomMaterialSelection,
  computeMachineProfile,
  getProductionLineBadgeClass,
} from '../utils/machines';
import { MemberAvatar } from './MemberAvatar';
import {
  computeSixStageAveragePct,
  getResolvedSixStageProgress,
} from '../utils/machineQr';
import { normalizeMaterialUnit, sanitizeSafeHttpUrl } from '../utils/materialExcel';
import { SIX_STAGE_DEFS } from '../utils/monthlyReport';
import { getIncidentSeverity } from '../utils/operations';
import { clampProgress, formatFileSize } from '../utils/workplan';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayTimeRangeText,
} from '../utils/dateFormat';
import {
  BomPickerSourceTab,
  MachineMaterialPickerModal,
} from './MachineMaterialPickerModal';

interface MachineDetailModalProps {
  machine: MachineProject | null;
  allMachines?: MachineProject[];
  tasks: WorkTask[];
  materials: MaterialItem[];
  incidents: IncidentEntry[];
  members: TeamMember[];
  auditLogs?: AuditLogEntry[];
  onClose: () => void;
  onEditMachine: (machine: MachineProject) => void;
  onQuickAddTask: (machine: MachineProject) => void;
  onQuickAddMaterial: (machine: MachineProject) => void;
  onAddMaterialsToBom?: (
    machine: MachineProject,
    selections: BomMaterialSelection[],
    options?: { deductFromSpareStock?: boolean }
  ) => Promise<void>;
  onQuickAddIncident: (machine: MachineProject) => void;
  onPreviewAttachment: (attachment: AttachmentItem) => void;
  onOpenMachineQr?: (machine: MachineProject) => void;
  onUpdateMachineStages?: (
    machine: MachineProject,
    nextStageProgress: Record<MachineStageKey, number>
  ) => Promise<void> | void;
  canEditStages?: boolean;
}

function getStatusBadgeClass(status: string): string {
  if (
    status === 'Hoàn thành' ||
    status === 'Đã về kho' ||
    status === 'Đã khắc phục' ||
    status === 'Đã bàn giao'
  ) {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (
    status === 'Đang thực hiện' ||
    status === 'Đã đặt' ||
    status === 'Đang triển khai'
  ) {
    return 'bg-blue-50 text-blue-800 border-blue-200';
  }
  if (status === 'Chạy thử FAT/SAT') {
    return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  }
  if (status === 'Đang xử lý' || status === 'Huỷ bỏ') {
    return 'bg-red-50 text-red-700 border-red-200';
  }
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

export function MachineDetailModal({
  machine,
  allMachines,
  tasks,
  materials,
  incidents,
  members,
  auditLogs = [],
  onClose,
  onEditMachine,
  onQuickAddTask,
  onQuickAddMaterial,
  onAddMaterialsToBom,
  onQuickAddIncident,
  onPreviewAttachment,
  onOpenMachineQr,
  onUpdateMachineStages,
  canEditStages = true,
}: MachineDetailModalProps) {
  const [bomPickerSource, setBomPickerSource] =
    useState<BomPickerSourceTab | null>(null);
  const [isStagesPanelOpen, setIsStagesPanelOpen] = useState(false);
  const [highlightBom, setHighlightBom] = useState(false);
  const [isSavingStages, setIsSavingStages] = useState(false);
  const [stagesSavedMessage, setStagesSavedMessage] = useState<string | null>(null);
  const [machineLightboxIndex, setMachineLightboxIndex] = useState<number | null>(null);
  const [stageDraft, setStageDraft] = useState<Record<MachineStageKey, number>>({
    stage1: 0,
    stage2: 0,
    stage3: 0,
    stage4: 0,
    stage5: 0,
    stage6: 0,
  });

  const bomSectionRef = useRef<HTMLElement | null>(null);
  const stagesSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setBomPickerSource(null);
    setStagesSavedMessage(null);
    setMachineLightboxIndex(null);
  }, [machine?.id]);

  useEffect(() => {
    if (!machine || bomPickerSource !== null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelectorAll('[role="dialog"]').length > 1) return;
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [machine, bomPickerSource, onClose]);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const profile = useMemo(
    () =>
      machine
        ? computeMachineProfile(machine, tasks, materials, incidents)
        : null,
    [machine, tasks, materials, incidents]
  );

  const resolvedStages = useMemo(() => {
    if (!machine || !profile) {
      return {
        stage1: 0,
        stage2: 0,
        stage3: 0,
        stage4: 0,
        stage5: 0,
        stage6: 0,
      } as Record<MachineStageKey, number>;
    }
    return getResolvedSixStageProgress(machine, profile.tasks, profile.materials);
  }, [machine, profile]);

  useEffect(() => {
    setStageDraft(resolvedStages);
  }, [resolvedStages, machine?.id]);

  const stageAveragePct = useMemo(
    () => computeSixStageAveragePct(stageDraft),
    [stageDraft]
  );

  const isStagesDirty = useMemo(
    () => SIX_STAGE_DEFS.some((def) => stageDraft[def.key] !== resolvedStages[def.key]),
    [stageDraft, resolvedStages]
  );

  const machineLogs = useMemo(() => {
    if (!machine) return [];
    return auditLogs.filter(
      (l) =>
        l.machineCode === machine.code ||
        l.targetId === machine.id ||
        l.machineName === machine.name ||
        l.targetName === machine.name
    );
  }, [machine, auditLogs]);

  if (!machine || !profile) return null;

  const handleJumpToBom = () => {
    setHighlightBom(true);
    bomSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => setHighlightBom(false), 1800);
  };

  const handleOpenStagesPanel = () => {
    setIsStagesPanelOpen(true);
    window.setTimeout(() => {
      stagesSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  };

  const handleSaveStages = async () => {
    if (!onUpdateMachineStages || isSavingStages) return;
    setIsSavingStages(true);
    setStagesSavedMessage(null);
    try {
      await onUpdateMachineStages(machine, stageDraft);
      setStagesSavedMessage('Đã lưu tiến độ 6 giai đoạn lên hệ thống.');
      window.setTimeout(() => setStagesSavedMessage(null), 2600);
    } finally {
      setIsSavingStages(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="machine-detail-title"
    >
      <div className="bg-slate-50 border border-slate-200 rounded-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Sticky Top Header */}
        <div className="bg-white px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 text-xs font-mono font-bold text-slate-800 bg-slate-100 border border-slate-200 rounded">
                {machine.code}
              </span>
              {machine.line && (
                <span
                  className={`px-2 py-0.5 text-xs font-bold border rounded ${getProductionLineBadgeClass(
                    machine.line
                  )}`}
                >
                  {machine.line}
                </span>
              )}
              <span
                className={`px-2 py-0.5 text-xs font-semibold border rounded ${getStatusBadgeClass(
                  machine.status
                )}`}
              >
                {machine.status}
              </span>
              <span className="text-xs font-mono text-slate-500">
                Bắt đầu: {formatDisplayDate(machine.startDate)}
              </span>
              {machine.updatedAt && (
                <span className="text-xs font-mono text-slate-400">
                  · Cập nhật: {formatDisplayDate(machine.updatedAt)}
                </span>
              )}
            </div>
            <h2
              id="machine-detail-title"
              className="text-lg sm:text-xl font-bold text-slate-900 leading-snug"
            >
              Hồ sơ Máy: {machine.name}
            </h2>
            {machine.description && (
              <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                {machine.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenMachineQr && (
              <button
                type="button"
                onClick={() => onOpenMachineQr(machine)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                title="Xem & In tem mã QR dán tủ điện"
              >
                <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mã QR</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onEditMachine(machine)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sửa thông tin</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hồ sơ máy"
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Workshop One-Handed Quick Actions (QR Scan Ready) */}
          <section
            aria-label="Thao tác nhanh ngoài xưởng"
            data-testid="machine-qr-quick-actions"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          >
            <button
              type="button"
              onClick={() => onQuickAddIncident(machine)}
              className="min-h-[54px] px-4 py-3 rounded-xl bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-700 hover:to-orange-700 active:scale-[0.99] text-white font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>+ Báo sự cố máy này</span>
            </button>

            <button
              type="button"
              onClick={handleJumpToBom}
              className="min-h-[54px] px-4 py-3 rounded-xl bg-[#2563EB] hover:bg-blue-700 active:scale-[0.99] text-white font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Package className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Tra cứu BOM / Linh kiện ({profile.materials.length})</span>
            </button>

            <button
              type="button"
              onClick={handleOpenStagesPanel}
              className="min-h-[54px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Cập nhật tiến độ 6 giai đoạn</span>
            </button>
          </section>

          {/* Hình ảnh & File đính kèm của Máy / Dự án */}
          {(() => {
            const machineAtts = machine.attachments ?? [];
            const machineImages = machineAtts.filter((a) =>
              isImageFile(a.name, a.mimeType)
            );
            const machineDocs = machineAtts.filter(
              (a) => !isImageFile(a.name, a.mimeType)
            );
            return (
              <section
                aria-label="Hình ảnh và file đính kèm dự án"
                data-testid="machine-detail-attachments"
                className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs"
              >
                <div className="px-4 py-2.5 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Paperclip className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Hình ảnh &amp; File đính kèm ({machineAtts.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onEditMachine(machine)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Thêm / Quản lý file</span>
                  </button>
                </div>

                {machineAtts.length === 0 ? (
                  <div className="px-4 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>Chưa có hình ảnh hoặc tài liệu đính kèm cho dự án này.</span>
                    <button
                      type="button"
                      onClick={() => onEditMachine(machine)}
                      className="text-blue-700 font-semibold hover:underline cursor-pointer"
                    >
                      Tải ảnh / dán Ctrl+V ngay
                    </button>
                  </div>
                ) : (
                  <div className="p-4 space-y-3">
                    {machineImages.length > 0 && (
                      <div className="flex flex-wrap gap-2.5">
                        {machineImages.map((att, imgIdx) => {
                          const driveId =
                            att.driveFileId ||
                            extractGoogleDriveFileId(att.viewUrl) ||
                            extractGoogleDriveFileId(att.externalUrl);
                          const thumbSrc =
                            att.directImageUrl ||
                            att.dataUrl ||
                            (driveId ? getGoogleDriveLh3ImageUrl(driveId) : '') ||
                            att.viewUrl ||
                            att.externalUrl ||
                            '';
                          const isDrive = isDriveAttachment(att);
                          return (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => setMachineLightboxIndex(imgIdx)}
                              title={`Phóng to: ${att.name}`}
                              className="group relative w-20 h-20 sm:w-24 sm:h-24 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:ring-2 hover:ring-blue-500/60 transition-all cursor-pointer shrink-0"
                            >
                              {thumbSrc ? (
                                <img
                                  src={thumbSrc}
                                  alt={att.name}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    const imgEl = e.currentTarget;
                                    if (!driveId) return;
                                    const altUrl = imgEl.src.includes('lh3.googleusercontent.com')
                                      ? getGoogleDriveDirectImageUrl(driveId)
                                      : getGoogleDriveLh3ImageUrl(driveId);
                                    if (imgEl.src !== altUrl) {
                                      imgEl.src = altUrl;
                                    }
                                  }}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center">
                                  <ImageIcon className="w-6 h-6 text-slate-400" />
                                </div>
                              )}
                              {isDrive && (
                                <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[9px] font-bold shadow-xs">
                                  Drive
                                </span>
                              )}
                              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-900/75 to-transparent px-1.5 py-1 text-[9px] font-medium text-white truncate text-left">
                                {att.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {machineDocs.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {machineDocs.map((att) => {
                          const isCad = isCadFile(att.name);
                          const isPdf = isPdfFile(att.name, att.mimeType);
                          const isXls = isExcelFile(att.name, att.mimeType);
                          const isDoc = isWordFile(att.name);
                          const isDrive = isDriveAttachment(att);
                          const href = att.viewUrl || att.externalUrl;

                          const iconNode = isCad ? (
                            <Layers className="w-4 h-4 text-amber-600 shrink-0" />
                          ) : isPdf ? (
                            <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                          ) : isXls ? (
                            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : isDoc ? (
                            <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          ) : (
                            <Paperclip className="w-4 h-4 text-slate-500 shrink-0" />
                          );

                          if (href) {
                            return (
                              <a
                                key={att.id}
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-blue-50/70 hover:border-blue-300 transition-colors text-xs min-w-0"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {iconNode}
                                  <div className="min-w-0">
                                    <div className="font-semibold text-blue-700 truncate">
                                      {att.name}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-0.5">
                                      <span className="font-mono text-[10px] text-slate-500">
                                        {formatFileSize(att.size)}
                                      </span>
                                      {isDrive && (
                                        <span className="px-1 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[9px] font-semibold">
                                          Drive
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              </a>
                            );
                          }

                          return (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => onPreviewAttachment(att)}
                              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-100 transition-colors text-xs text-left min-w-0 cursor-pointer"
                            >
                              {iconNode}
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-800 truncate">
                                  {att.name}
                                </div>
                                <span className="font-mono text-[10px] text-slate-500">
                                  {formatFileSize(att.size)}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })()}

          {/* Interactive 6-Stage Machine Progress Panel */}
          <section
            ref={stagesSectionRef}
            aria-label="Tiến độ 6 giai đoạn máy"
            data-testid="machine-six-stages-section"
            className="bg-white border border-emerald-200/90 rounded-xl overflow-hidden shadow-2xs"
          >
            <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-200/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Layers className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">
                  Tiến độ 6 giai đoạn chế tạo &amp; lắp đặt
                </h3>
                <span
                  data-testid="machine-six-stages-avg"
                  className="px-2 py-0.5 text-xs font-mono font-bold text-emerald-800 bg-white border border-emerald-300 rounded-md"
                >
                  TB {stageAveragePct}%
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsStagesPanelOpen((prev) => !prev)}
                className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 cursor-pointer"
              >
                {isStagesPanelOpen ? 'Thu gọn 6 giai đoạn' : 'Mở bảng cập nhật %'}
              </button>
            </div>

            {!isStagesPanelOpen ? (
              <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {SIX_STAGE_DEFS.map((def) => {
                  const val = stageDraft[def.key];
                  return (
                    <button
                      key={def.key}
                      type="button"
                      onClick={() => setIsStagesPanelOpen(true)}
                      className="text-left p-2.5 rounded-lg border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 transition-colors cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-700">{def.code}</span>
                        <span className="font-mono font-bold text-emerald-700">{val}%</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate" title={def.labelVi}>
                        {def.labelVi}
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 rounded-full transition-all"
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 space-y-3.5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {SIX_STAGE_DEFS.map((def) => {
                    const val = stageDraft[def.key];
                    return (
                      <div
                        key={def.key}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={`machine-stage-${def.key}`}
                            className="text-xs font-bold text-slate-800"
                          >
                            <span className="font-mono text-emerald-700 mr-1.5">
                              {def.code}
                            </span>
                            {def.labelVi}
                          </label>
                          <span className="text-xs font-mono font-bold tabular-nums text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            {val}%
                          </span>
                        </div>
                        <input
                          id={`machine-stage-${def.key}`}
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          disabled={!canEditStages || !onUpdateMachineStages}
                          value={val}
                          onChange={(e) => {
                            const nextVal = clampProgress(Number(e.target.value));
                            setStageDraft((prev) => ({
                              ...prev,
                              [def.key]: nextVal,
                            }));
                          }}
                          className="w-full accent-emerald-600 cursor-pointer disabled:cursor-not-allowed"
                        />
                        <div className="flex items-center gap-1.5">
                          {[0, 25, 50, 75, 100].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={!canEditStages || !onUpdateMachineStages}
                              onClick={() =>
                                setStageDraft((prev) => ({
                                  ...prev,
                                  [def.key]: preset,
                                }))
                              }
                              className={`flex-1 py-1 text-[11px] font-mono font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-50 ${
                                val === preset
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-emerald-50'
                              }`}
                            >
                              {preset}%
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {stagesSavedMessage && (
                  <div
                    role="status"
                    className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{stagesSavedMessage}</span>
                  </div>
                )}

                {canEditStages && onUpdateMachineStages && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                    <span className="text-xs text-slate-500">
                      Tiến độ 6 giai đoạn sẽ đồng bộ trực tiếp với Supabase &amp; Báo cáo tháng.
                    </span>
                    <button
                      type="button"
                      disabled={!isStagesDirty || isSavingStages}
                      onClick={() => void handleSaveStages()}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isSavingStages ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {isSavingStages ? 'Đang lưu...' : 'Lưu tiến độ 6 giai đoạn'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 bg-white border border-slate-200 rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-200">
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-blue-700">
                  Tiến độ công việc trung bình
                </span>
                <span
                  data-testid="machine-detail-avg-progress"
                  className="text-xl font-bold font-mono tabular-nums text-slate-900"
                >
                  {profile.averageProgress}%
                </span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#2563EB] rounded-full transition-all"
                  style={{ width: `${profile.averageProgress}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {profile.tasks.length} đầu việc ({profile.completedTasks} hoàn thành)
              </p>
            </div>

            <div className="p-4 space-y-1.5">
              <p className="text-xs font-medium text-amber-700">
                Danh sách BOM (Vật tư & Linh kiện)
              </p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {profile.materials.length} mục
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Cần đặt: {profile.materialToOrder} · Đã đặt:{' '}
                {profile.materialOrdered} · Kho: {profile.materialInStock}
              </p>
            </div>

            <div className="p-4 space-y-1.5">
              <p className="text-xs font-medium text-red-700">
                Lịch sử sửa chữa & Sự cố
              </p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {profile.incidents.length} sự cố
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                Chưa xong: {profile.openIncidents} · Đã khắc phục:{' '}
                {profile.resolvedIncidents}
              </p>
            </div>
          </div>

          {/* Section 1: Tiến độ công việc */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ClipboardList
                  className="w-4 h-4 text-[#2563EB]"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-slate-900">
                  Phần 1 – Tiến độ công việc ({profile.tasks.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onQuickAddTask(machine)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Thêm công việc</span>
              </button>
            </div>

            {profile.tasks.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                Chưa có đầu việc nào gắn cho máy này.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3 w-10 text-center">STT</th>
                      <th className="py-2.5 px-3 min-w-[220px]">
                        Nội dung chi tiết
                      </th>
                      <th className="py-2.5 px-3 w-36">Người đảm nhận</th>
                      <th className="py-2.5 px-3 w-28 whitespace-nowrap">
                        Kế hoạch HT
                      </th>
                      <th className="py-2.5 px-3 w-28">Trạng thái</th>
                      <th className="py-2.5 px-3 w-28">Tiến độ</th>
                      <th className="py-2.5 px-3 min-w-[140px]">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {profile.tasks.map((task, idx) => {
                      const assignee = memberMap.get(task.assigneeId);
                      const pct = clampProgress(task.progress);
                      return (
                        <tr key={task.id} className="align-top">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 leading-relaxed whitespace-pre-line">
                            {task.detailContent || task.mainContent}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            {assignee ? (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <MemberAvatar member={assignee} size="2xs" />
                                <span className="truncate">{assignee.name}</span>
                              </div>
                            ) : (
                              <span className="text-slate-400">Chưa phân công</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {formatDisplayDate(task.targetDate)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold border rounded ${getStatusBadgeClass(
                                task.status
                              )}`}
                            >
                              {task.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="relative h-5 w-full bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                              <div
                                className={`h-full transition-all ${
                                  pct >= 100
                                    ? 'bg-emerald-600'
                                    : 'bg-[#2563EB]'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                              <span
                                className={`absolute inset-0 flex items-center justify-center text-[11px] font-mono font-bold ${
                                  pct >= 55 ? 'text-white' : 'text-slate-800'
                                }`}
                              >
                                {pct}%
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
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

          {/* Section 2: Danh sách BOM (Vật tư & Linh kiện) */}
          <section
            ref={bomSectionRef}
            className={`bg-white border rounded-lg overflow-hidden transition-all ${
              highlightBom
                ? 'border-blue-500 ring-2 ring-blue-300/80 shadow-md'
                : 'border-slate-200'
            }`}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package
                  className="w-4 h-4 text-amber-600"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-slate-900">
                  Phần 2 – Danh sách BOM / Vật tư &amp; Linh kiện (
                  {profile.materials.length})
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onAddMaterialsToBom && (
                  <>
                    <button
                      type="button"
                      onClick={() => setBomPickerSource('spare_parts')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Lấy từ Tồn kho dự phòng</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBomPickerSource('purchase')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                    >
                      <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>+ Chọn từ danh sách vật tư chung</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onQuickAddMaterial(machine)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Thêm nhanh vật tư vào BOM</span>
                </button>
              </div>
            </div>

            {profile.materials.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                Chưa có vật tư / linh kiện nào trong BOM của máy này.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3 w-10 text-center">STT</th>
                      <th className="py-2.5 px-2.5 w-16 text-center">Ảnh</th>
                      <th className="py-2.5 px-3 min-w-[180px]">Tên vật tư</th>
                      <th className="py-2.5 px-3 min-w-[150px]">
                        Mã hiệu / Thông số
                      </th>
                      <th className="py-2.5 px-3 w-24 text-right">Số lượng</th>
                      <th className="py-2.5 px-3 w-24 text-center">Nhà CC / Link</th>
                      <th className="py-2.5 px-3 w-28">Trạng thái</th>
                      <th className="py-2.5 px-3 min-w-[150px]">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {profile.materials.map((item, idx) => {
                      const safeLink = sanitizeSafeHttpUrl(item.supplierLink);
                      const safeImgRaw = sanitizeSafeHttpUrl(item.imageUrl);
                      const imgDriveId = extractGoogleDriveFileId(safeImgRaw);
                      const imgSrc = imgDriveId
                        ? getGoogleDriveDirectImageUrl(imgDriveId)
                        : safeImgRaw;
                      return (
                        <tr key={item.id} className="align-top">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            {imgSrc ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onPreviewAttachment({
                                    id: `bom-img-${item.id}`,
                                    name: item.name,
                                    size: 0,
                                    mimeType: 'image/png',
                                    directImageUrl: imgSrc,
                                    externalUrl: imgSrc,
                                    viewUrl: imgSrc,
                                    addedAt: item.updatedAt,
                                  })
                                }
                                title={`Xem ảnh ${item.name}`}
                                aria-label={`Xem ảnh ${item.name}`}
                                className="inline-block w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 hover:ring-2 hover:ring-blue-500 cursor-pointer"
                              >
                                <img
                                  src={imgSrc}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ) : (
                              <span className="inline-flex w-10 h-10 rounded-lg border border-dashed border-slate-200 bg-slate-50 items-center justify-center text-slate-300">
                                <ImageIcon className="w-4 h-4" aria-hidden="true" />
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900">
                              {item.name}
                            </div>
                            {item.nameCn && (
                              <div className="text-[11px] text-slate-500 mt-0.5 whitespace-pre-line">
                                {item.nameCn}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {item.specCode}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {item.quantity} {normalizeMaterialUnit(item.unit)}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            {safeLink ? (
                              <a
                                href={safeLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={safeLink}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 hover:bg-purple-100 rounded"
                              >
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                <span>Link</span>
                              </a>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold border rounded ${getStatusBadgeClass(
                                item.status
                              )}`}
                            >
                              {item.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {item.notes || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section 3: Lịch sử sửa chữa & Sự cố */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Wrench
                  className="w-4 h-4 text-red-600"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-slate-900">
                  Phần 3 – Lịch sử sửa chữa & Sự cố (
                  {profile.incidents.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onQuickAddIncident(machine)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ghi nhận sự cố</span>
              </button>
            </div>

            {profile.incidents.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500">
                Chưa có nhật ký sự cố hoặc sửa chữa nào cho máy này.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3 w-24 whitespace-nowrap">
                        Ngày gặp lỗi
                      </th>
                      <th className="py-2.5 px-3 w-28 whitespace-nowrap">
                        Thời gian sửa
                      </th>
                      <th className="py-2.5 px-3 min-w-[170px]">Mô tả lỗi</th>
                      <th className="py-2.5 px-3 min-w-[170px]">
                        Cách khắc phục
                      </th>
                      <th className="py-2.5 px-3 w-32">Người xử lý</th>
                      <th className="py-2.5 px-3 w-28 whitespace-nowrap">Cấp độ</th>
                      <th className="py-2.5 px-3 w-28">Trạng thái</th>
                      <th className="py-2.5 px-3 w-36">File đính kèm</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {profile.incidents.map((inc) => {
                      const member = memberMap.get(inc.assigneeId);
                      const atts = inc.attachments ?? [];
                      const isCritical = getIncidentSeverity(inc) === 'critical';
                      return (
                        <tr
                          key={inc.id}
                          className={`align-top ${
                            isCritical ? 'bg-red-50/40' : ''
                          }`}
                        >
                          <td
                            className={`py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap ${
                              isCritical ? 'border-l-4 border-l-[#DC2626]' : ''
                            }`}
                          >
                            {formatDisplayDateTime(inc.occurredAt)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                            {inc.repairTime
                              ? formatDisplayTimeRangeText(inc.repairTime)
                              : '-'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800 leading-relaxed whitespace-pre-line">
                            {inc.description}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 leading-relaxed whitespace-pre-line">
                            {inc.resolution || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            {member ? (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <MemberAvatar member={member} size="2xs" />
                                <span className="truncate">{member.name}</span>
                              </div>
                            ) : (
                              <span className="text-slate-400">Chưa phân công</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {isCritical ? (
                              <span className="inline-block px-2 py-0.5 text-[11px] font-bold rounded bg-[#DC2626] text-white">
                                {INCIDENT_SEVERITY_LABELS.critical}
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 text-[11px] font-medium rounded bg-slate-100 text-slate-700 border border-slate-200">
                                {INCIDENT_SEVERITY_LABELS.normal}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold border rounded ${getStatusBadgeClass(
                                inc.status
                              )}`}
                            >
                              {inc.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            {atts.length === 0 ? (
                              <span className="text-slate-400">Không có</span>
                            ) : (
                              <ul className="space-y-1">
                                {atts.map((att) => (
                                  <li key={att.id}>
                                    <button
                                      type="button"
                                      onClick={() => onPreviewAttachment(att)}
                                      className="text-left inline-flex items-start gap-1 text-blue-700 hover:underline cursor-pointer"
                                    >
                                      <Paperclip
                                        className="w-3 h-3 mt-0.5 shrink-0 text-slate-400"
                                        aria-hidden="true"
                                      />
                                      <span className="break-all">
                                        {att.name} ({formatFileSize(att.size)})
                                      </span>
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section 4: Machine Audit Logs */}
          <section
            aria-label="Lịch sử thay đổi của máy"
            className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-purple-50 text-purple-700 font-bold text-xs flex items-center justify-center shrink-0">
                  4
                </span>
                <h4 className="text-sm font-bold text-slate-900">
                  Lịch sử thay đổi của máy
                </h4>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  ({machineLogs.length} bản ghi)
                </span>
              </div>
            </div>

            {machineLogs.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-3 text-center">
                Chưa ghi nhận lịch sử thay đổi nào cho máy này.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th scope="col" className="py-2.5 px-3 w-36 whitespace-nowrap">
                        Thời gian
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-40">
                        Người thực hiện
                      </th>
                      <th scope="col" className="py-2.5 px-3 w-32 whitespace-nowrap">
                        Hành động
                      </th>
                      <th scope="col" className="py-2.5 px-3 min-w-[200px]">
                        Nội dung chi tiết thay đổi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {machineLogs.map((log) => {
                      const performer = findMemberForAuditLog(log, members);
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                            {formatDisplayDateTime(log.timestamp || log.formattedTime)}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-800">
                            <div className="flex items-center gap-2 min-w-0">
                              <MemberAvatar
                                member={performer}
                                name={log.userName}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <div className="truncate">{log.userName}</div>
                                <span className="text-[10px] text-slate-400 font-mono block truncate">
                                  @{log.userUsername}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">
                            {log.details}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="bg-white px-6 py-3.5 border-t border-slate-200 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Đóng hồ sơ
          </button>
        </div>
      </div>

      {onAddMaterialsToBom && (
        <MachineMaterialPickerModal
          isOpen={bomPickerSource !== null}
          machine={machine}
          allMaterials={materials}
          machines={allMachines && allMachines.length > 0 ? allMachines : [machine]}
          initialSource={bomPickerSource ?? 'purchase'}
          onClose={() => setBomPickerSource(null)}
          onConfirm={(selections, options) =>
            onAddMaterialsToBom(machine, selections, options)
          }
        />
      )}

      <ImageLightboxModal
        isOpen={machineLightboxIndex !== null}
        images={(machine.attachments ?? []).filter((a) =>
          isImageFile(a.name, a.mimeType)
        )}
        initialIndex={machineLightboxIndex ?? 0}
        onClose={() => setMachineLightboxIndex(null)}
      />
    </div>
  );
}
