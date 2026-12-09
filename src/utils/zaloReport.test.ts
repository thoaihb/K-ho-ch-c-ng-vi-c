import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDashboardZaloReportText,
  buildIncidentZaloMessage,
} from './zaloReport';
import {
  IncidentEntry,
  MachineProject,
  MaterialItem,
  TeamMember,
  WorkTask,
} from '../types/workplan';

const members: TeamMember[] = [
  {
    id: 'm1',
    name: 'Bùi Văn Thoại',
    role: 'Trưởng nhóm',
    username: 'thoai',
    isAdmin: true,
  },
];

const machines: MachineProject[] = [
  {
    id: 'mac-1',
    code: 'MAY-01',
    name: 'Máy kiểm tra từ hóa',
    description: '',
    startDate: '2026-10-01',
    status: 'Đang triển khai',
    updatedAt: '2026-12-09',
  },
];

const tasks: WorkTask[] = [
  {
    id: 't1',
    createdAt: '2026-12-01',
    mainContent: 'Lắp tủ điện MAY-01',
    detailContent: 'Đấu nối biến tần',
    targetDate: '2026-12-05',
    assigneeId: 'm1',
    status: 'Đang thực hiện',
    progress: 60,
    attachments: [],
    notes: '',
  },
  {
    id: 't2',
    createdAt: '2026-12-01',
    mainContent: 'Hoàn thiện bản vẽ 3D',
    detailContent: '',
    targetDate: '2026-12-08',
    assigneeId: 'm1',
    status: 'Hoàn thành',
    progress: 100,
    attachments: [],
    notes: '',
  },
];

const incidents: IncidentEntry[] = [
  {
    id: 'inc-1',
    occurredAt: '2026-12-09',
    repairTime: '09:00 - 10:15',
    machineId: 'mac-1',
    machineName: 'Máy kiểm tra từ hóa',
    description: 'Cảm biến tiệm cận đầu vào không nhận phôi',
    resolution: 'Thay mới cảm biến M12 và căn chỉnh khoảng cách',
    assigneeId: 'm1',
    status: 'Đang xử lý',
    severity: 'critical',
    attachments: [],
    usedSpareParts: [
      {
        sparePartId: 'sp-1',
        partCode: 'LK-001',
        name: 'Cảm biến tiệm cận M12',
        unit: 'PCS',
        quantity: 2,
      },
    ],
  },
];

const spareParts: MaterialItem[] = [
  {
    id: 'sp-1',
    name: 'Cảm biến tiệm cận M12',
    specCode: 'PR12-4DN',
    quantity: 1,
    unit: 'PCS',
    projectName: '[SPARE_PART] Kho dự phòng',
    status: 'Đã về kho',
    notes: '[SP_META]{"partCode":"LK-001","location":"Tủ A2","category":"Cảm biến","minStock":2}[/SP_META]',
    updatedAt: '2026-12-09',
  },
];

test('buildDashboardZaloReportText formats date, task counts, open incidents, and low-stock parts cleanly', () => {
  const text = buildDashboardZaloReportText({
    todayIso: '2026-12-09',
    tasks,
    machines,
    incidents,
    sparePartMaterials: spareParts,
    members,
  });

  assert.ok(text.includes('09/12/2026'));
  assert.ok(text.includes('Hoàn thành: 1'));
  assert.ok(text.includes('Đang chạy: 1'));
  assert.ok(text.includes('Quá hạn: 1'));
  assert.ok(text.includes('[Lỗi nghiêm trọng] Máy kiểm tra từ hóa'));
  assert.ok(text.includes('[LK-001] Cảm biến tiệm cận M12: còn 1/2 PCS'));
});

test('buildIncidentZaloMessage formats severity, machine, description, replaced spare parts, and status', () => {
  const msg = buildIncidentZaloMessage(incidents[0], {
    assigneeName: 'Bùi Văn Thoại',
  });

  assert.ok(msg.includes('[Lỗi nghiêm trọng] Máy kiểm tra từ hóa - Cảm biến tiệm cận đầu vào không nhận phôi'));
  assert.ok(msg.includes('Linh kiện đã thay: Cảm biến tiệm cận M12 (x2)'));
  assert.ok(msg.includes('Trạng thái xử lý: Đang xử lý'));
  assert.ok(msg.includes('Người xử lý: Bùi Văn Thoại'));
});
