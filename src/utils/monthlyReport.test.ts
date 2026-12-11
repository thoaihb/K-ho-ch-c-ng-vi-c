import assert from 'node:assert/strict';
import test from 'node:test';
import {
  IncidentEntry,
  MachineProject,
  MaterialItem,
  OvertimeEntry,
  TeamMember,
  WorkTask,
} from '../types/workplan';
import {
  DEFAULT_MONTHLY_REPORT_CONFIG,
  buildMonthlyReportData,
  buildOrgChartMembers,
} from './monthlyReport';
import {
  buildAuto1MonthlyPresentation,
  getAuto1PptxFilename,
} from './monthlyReportPptx';

const MEMBERS: TeamMember[] = [
  {
    id: 'm1',
    name: 'Bùi Văn Thoại',
    role: 'Trưởng nhóm Tự động hoá',
    username: 'admin',
    isAdmin: true,
    isLocked: false,
    avatarColor: '#2563EB',
  },
  {
    id: 'm2',
    name: 'Nguyễn Văn Bằng',
    role: 'Kỹ sư Lắp ráp & Cơ khí',
    username: 'bang.nguyen',
    isAdmin: false,
    isLocked: false,
    avatarColor: '#0D9488',
  },
];

const MACHINES: MachineProject[] = [
  {
    id: 'mac-1',
    code: 'MAY-01',
    name: 'Máy cấp phôi tự động Line 1',
    description: 'Cấp phôi đầu line',
    startDate: '2026-11-01',
    status: 'Đã bàn giao',
    updatedAt: '2026-12-10',
  },
  {
    id: 'mac-2',
    code: 'MAY-02',
    name: 'Cải tiến cụm camera kiểm tra nhãn',
    description: 'Nâng cấp Vision line 2',
    startDate: '2026-11-15',
    status: 'Chạy thử FAT/SAT',
    updatedAt: '2026-12-18',
  },
  {
    id: 'mac-jig',
    code: 'JIG-01',
    name: 'Gia công JIG hàn sản phẩm A',
    description: 'Gia công JIG cơ khí',
    startDate: '2026-12-01',
    status: 'Đang triển khai',
    updatedAt: '2026-12-12',
  },
];

const TASKS: WorkTask[] = [
  {
    id: 't1',
    createdAt: '2026-12-02',
    machineId: 'mac-1',
    mainContent: 'Lập trình PLC S7-1500 cấp phôi',
    detailContent: 'Hoàn thiện liên động cảm biến',
    targetDate: '2026-12-06',
    assigneeId: 'm1',
    status: 'Hoàn thành',
    progress: 100,
    attachments: [],
    notes: '',
  },
  {
    id: 't2',
    createdAt: '2026-12-08',
    machineId: 'mac-2',
    mainContent: 'Thiết kế 3D giá đỡ camera',
    detailContent: 'Xuất bản vẽ SolidWorks',
    targetDate: '2026-12-12',
    assigneeId: 'm2',
    status: 'Đang thực hiện',
    progress: 60,
    attachments: [],
    notes: 'Chờ gia công khung',
  },
  {
    id: 't3',
    createdAt: '2026-12-15',
    machineId: 'mac-2',
    mainContent: 'Chạy thử FAT camera vision',
    detailContent: 'Test tốc độ 60 sp/phút',
    targetDate: '2026-12-26',
    assigneeId: 'm1',
    status: 'Tạm dừng',
    progress: 0,
    attachments: [],
    notes: 'Chờ ống kính mới',
  },
  {
    id: 't-jig',
    createdAt: '2026-12-04',
    machineId: 'mac-jig',
    mainContent: 'Gia công JIG định vị lỗ',
    detailContent: 'Phay CNC đồ gá JIG',
    targetDate: '2026-12-10',
    assigneeId: 'm2',
    status: 'Hoàn thành',
    progress: 100,
    attachments: [],
    notes: '',
  },
];

const OVERTIME: OvertimeEntry[] = [
  {
    id: 'ot1',
    memberId: 'm1',
    date: '2026-12-10',
    hours: 3,
    dayType: 'Ngày thường',
    content: 'Chạy thử line 1',
    notes: '',
    createdAt: '2026-12-10',
  },
  {
    id: 'ot2',
    memberId: 'm2',
    date: '2026-12-20',
    hours: 4,
    dayType: 'Cuối tuần',
    content: 'Lắp đặt cụm camera',
    notes: '',
    createdAt: '2026-12-20',
  },
];

const MATERIALS: MaterialItem[] = [
  {
    id: 'mat-1',
    name: 'Ống kính telecentric 12mm',
    specCode: 'MV-12M-C',
    quantity: 2,
    unit: 'PCS',
    machineId: 'mac-2',
    projectName: 'Cải tiến cụm camera kiểm tra nhãn',
    status: 'Đã đặt',
    notes: '',
    updatedAt: '2026-12-10',
  },
  {
    id: 'mat-spare',
    name: 'Cảm biến dự phòng M12',
    specCode: 'E2E-X3D1',
    quantity: 2,
    unit: 'PCS',
    projectName: '[SPARE_PART] Kho dự phòng',
    status: 'Cần đặt',
    notes: '',
    updatedAt: '2026-12-10',
  },
];

const INCIDENTS: IncidentEntry[] = [
  {
    id: 'inc-1',
    machineId: 'mac-2',
    machineName: 'Cải tiến cụm camera kiểm tra nhãn',
    occurredAt: '2026-12-14',
    repairTime: '2026-12-14',
    description: 'Nhiễu ánh sáng đèn LED buổi chiều',
    resolution: 'Bổ sung chụp che sáng nhôm anodized',
    status: 'Đã khắc phục',
    assigneeId: 'm2',
    attachments: [],
  },
];

test('AUTO 1 Monthly Report aggregates KPIs accurately with 100% real actual data', () => {
  const report = buildMonthlyReportData({
    tasks: TASKS,
    members: MEMBERS,
    machines: MACHINES,
    overtimeEntries: OVERTIME,
    materials: MATERIALS,
    incidents: INCIDENTS,
    monthIso: '2026-12',
    config: DEFAULT_MONTHLY_REPORT_CONFIG,
    todayIso: '2026-12-20',
  });

  // 100% tasks and machines included without exclusions
  assert.equal(report.kpi.excludedJigCount, 0);
  assert.equal(report.kpi.totalTasks, 4);
  assert.equal(report.kpi.completedTasks, 2);
  assert.equal(report.kpi.completionRatePct, 50);
  assert.equal(report.kpi.onTimeCompletedTasks, 2);
  assert.equal(report.kpi.carryOverTotal, 2);
  assert.equal(report.kpi.carryOverInProgress, 1);
  assert.equal(report.kpi.carryOverNotStarted, 1);

  // Projects: all 3 machines included
  assert.equal(report.kpi.totalProjects, 3);
  assert.equal(report.kpi.deliveredProjects, 1);

  // Overtime & incidents
  assert.equal(report.kpi.overtimeHours, 7);
  assert.equal(report.kpi.overtimeWeightedHours, 12.5);
  assert.equal(report.kpi.totalIncidentsInMonth, 1);
  assert.equal(report.kpi.resolvedIncidentsInMonth, 1);

  // Weekly combo array has 5 weeks
  assert.equal(report.weeklyTrend.length, 5);
  assert.equal(report.weeklyTrend[0].taskCount, 1); // t1 target 2026-12-06
  assert.equal(report.weeklyTrend[1].taskCount, 2); // t2 (2026-12-12) & t-jig (2026-12-10)
  assert.equal(report.weeklyTrend[3].taskCount, 1); // t3 target 2026-12-26

  // Carry-over sorted ascending by targetDate
  assert.equal(report.carryOverTasks.length, 2);
  assert.equal(report.carryOverTasks[0].id, 't2');
  assert.equal(report.carryOverTasks[1].id, 't3');

  // Slide 8 pending materials excludes [SPARE_PART]
  assert.equal(report.pendingMaterials.length, 1);
  assert.equal(report.pendingMaterials[0].id, 'mat-1');

  // Slide 1 org nodes assign Korean ranks
  assert.equal(report.orgNodes[0].rankKr, '과장');
  assert.equal(report.orgNodes[1].rankKr, '대리');

  // Slide 6 6-stage matrix honors Delivered = 100% and overrides
  const mac1Row = report.machineRows.find((r) => r.machine.id === 'mac-1')!;
  assert.equal(mac1Row.overallProgressPct, 100);
  assert.equal(mac1Row.stages.stage6.kind, 'done');
});

test('Stage overrides recalculate 6-stage progress and PPTX binary exports cleanly', async () => {
  const report = buildMonthlyReportData({
    tasks: TASKS,
    members: MEMBERS,
    machines: MACHINES,
    overtimeEntries: OVERTIME,
    materials: MATERIALS,
    incidents: INCIDENTS,
    monthIso: '2026-12',
    config: {
      ...DEFAULT_MONTHLY_REPORT_CONFIG,
      machineOverrides: {
        'mac-2': {
          line: 'LINE-02',
          stages: {
            stage5: { kind: 'done', progress: 100 },
            stage6: { kind: 'in_progress', progress: 50 },
          },
        },
      },
    },
  });

  const mac2Row = report.machineRows.find((r) => r.machine.id === 'mac-2')!;
  assert.equal(mac2Row.line, 'LINE-02');
  assert.equal(mac2Row.stages.stage5.kind, 'done');
  assert.equal(mac2Row.stages.stage6.kind, 'in_progress');
  assert.equal(mac2Row.stages.stage6.progress, 50);

  assert.equal(getAuto1PptxFilename('2026-12'), 'Bao-cao-AUTO1-Thang-12-2026.pptx');

  const pres = buildAuto1MonthlyPresentation(report);
  const bytes = (await pres.write({ outputType: 'uint8array' })) as Uint8Array;
  assert.ok(bytes.byteLength > 10000);
  // Standard ZIP / PPTX header PK (0x50, 0x4B)
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
});

test('Monthly report separates total incidents and critical severity incidents accurately', async () => {
  const incidentsWithSeverity: IncidentEntry[] = [
    ...INCIDENTS,
    {
      id: 'inc-crit-open',
      machineId: 'mac-2',
      machineName: 'Cải tiến cụm camera kiểm tra nhãn',
      occurredAt: '2026-12-22',
      repairTime: 'Đang kiểm tra',
      description: 'Lỗi mất kết nối PLC dừng line',
      resolution: 'Kiểm tra switch công nghiệp',
      status: 'Đang xử lý',
      severity: 'critical',
      assigneeId: 'm1',
      attachments: [],
    },
    {
      id: 'inc-crit-prev-open',
      machineId: 'mac-1',
      machineName: 'Máy cấp phôi tự động Line 1',
      occurredAt: '2026-11-28',
      repairTime: 'Chờ linh kiện',
      description: 'Lỗi biến tần trục chính từ tháng trước',
      resolution: 'Chờ thay thế',
      status: 'Theo dõi thêm',
      severity: 'critical',
      assigneeId: 'm2',
      attachments: [],
    },
  ];

  const report = buildMonthlyReportData({
    tasks: TASKS,
    members: MEMBERS,
    machines: MACHINES,
    overtimeEntries: OVERTIME,
    materials: MATERIALS,
    incidents: incidentsWithSeverity,
    monthIso: '2026-12',
    config: DEFAULT_MONTHLY_REPORT_CONFIG,
    todayIso: '2026-12-23',
  });

  assert.equal(report.kpi.totalIncidentsInMonth, 2);
  assert.equal(report.kpi.criticalIncidentsInMonth, 1);
  assert.equal(report.kpi.openIncidentsCount, 2);
  assert.equal(report.kpi.criticalOpenIncidentsCount, 2);
  assert.ok(report.texts.issuesAndMaterialsText.includes('Lỗi nghiêm trọng: 1'));
  assert.ok(report.texts.issuesAndMaterialsText.includes('[NGHIÊM TRỌNG]'));

  const pres = buildAuto1MonthlyPresentation(report);
  const bytes = (await pres.write({ outputType: 'uint8array' })) as Uint8Array;
  assert.ok(bytes.byteLength > 10000);
});

test('buildOrgChartMembers automatically inherits Drive avatarUrl from TeamMember and MEM_META', () => {
  const membersWithAvatars: TeamMember[] = [
    {
      ...MEMBERS[0],
      avatarUrl: 'https://lh3.googleusercontent.com/d/avatarThoai123',
    },
    {
      ...MEMBERS[1],
      role: 'Kỹ sư Lắp ráp & Cơ khí <!--MEM_META:{"avatar":"https://drive.google.com/file/d/avatarBang456/view"}-->',
    },
  ];

  const nodes = buildOrgChartMembers(membersWithAvatars, {
    m2: {
      roleVi: 'Phó nhóm Cơ khí',
    },
  });

  assert.equal(
    nodes[0].photoUrl,
    'https://lh3.googleusercontent.com/d/avatarThoai123'
  );
  assert.equal(
    nodes[1].photoUrl,
    'https://lh3.googleusercontent.com/d/avatarBang456'
  );
  assert.equal(nodes[1].roleVi, 'Phó nhóm Cơ khí');

  // Override takes precedence if valid HTTPS, otherwise falls back to synced member avatar
  const nodesWithOverride = buildOrgChartMembers(membersWithAvatars, {
    m1: { photoUrl: 'data:image/png;base64,bad' },
    m2: { photoUrl: 'https://lh3.googleusercontent.com/d/customSlideAvatar' },
  });
  assert.equal(
    nodesWithOverride[0].photoUrl,
    'https://lh3.googleusercontent.com/d/avatarThoai123'
  );
  assert.equal(
    nodesWithOverride[1].photoUrl,
    'https://lh3.googleusercontent.com/d/customSlideAvatar'
  );
});

