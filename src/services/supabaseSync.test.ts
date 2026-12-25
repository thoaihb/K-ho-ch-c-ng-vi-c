import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractSupabaseErrorInfo,
  formatSupabaseError,
} from './supabaseClient';
import {
  ATTACHMENT_SELECT_COLUMNS,
  AUDIT_LOGS_SETUP_SQL,
  AuditLogSyncError,
  DEFAULT_AUDIT_DAYS_BACK,
  INCIDENT_BASE_SELECT_COLUMNS,
  INCIDENT_WITH_SEVERITY_SELECT_COLUMNS,
  MACHINE_SELECT_COLUMNS,
  MATERIALS_SETUP_SQL,
  MATERIAL_SELECT_COLUMNS,
  MaterialSyncError,
  OVERTIME_SELECT_COLUMNS,
  TEAM_MEMBER_SELECT_COLUMNS,
  WORK_TASK_SELECT_COLUMNS,
  applyAttachmentRealtimeToIncidents,
  applyAttachmentRealtimeToTasks,
  applyRealtimeChangeToAuditLogs,
  assembleWorkspaceFromRows,
  buildDailyReportsFromEntries,
  buildSupabaseInsertSql,
  extractMissingColumnNameFromError,
  extractMissingMaterialColumn,
  extractMissingMemberColumn,
  getAuditCutoffIso,
  getYearDateRange,
  isAuditSchemaOrPermissionError,
  mapAttachmentFromRow,
  mapAttachmentToRow,
  mapAuditLogFromRow,
  mapAuditLogToInsertPayload,
  mapIncidentFromRow,
  mapIncidentToRow,
  mapMachineFromRow,
  mapMachineToRow,
  mapMaterialFromRow,
  mapMaterialToRow,
  mapMemberFromRow,
  mapMemberToRow,
  mapOvertimeFromRow,
  mapOvertimeToRow,
  mapTaskFromRow,
  mapTaskToRow,
  mergeRecordsById,
  prepareAttachmentRowsForUpsert,
  prepareNormalizedSupabaseRows,
  removeRecordById,
  sanitizeSafeDataUrl,
  sanitizeSafeExternalUrl,
  stripColumnsFromMaterialRows,
  toAuditLogErrorState,
  toMaterialErrorState,
  upsertRecordById,
} from './supabaseSync';
import { createAuditEntry } from '../utils/auditLog';
import {
  encodeMachineDescriptionWithAttachments,
  extractMachinesFromTasks,
  parseMachineDescriptionAndAttachments,
} from '../utils/machines';
import {
  DEFAULT_INCIDENT_ENTRIES,
  DEFAULT_MATERIAL_ITEMS,
} from '../utils/operations';
import { DEFAULT_OVERTIME_ENTRIES } from '../utils/overtime';
import {
  DEFAULT_TEAM_MEMBERS,
  DEFAULT_WORK_TASKS,
} from '../utils/workplan';
import {
  attachMemberPermMeta,
  encodeMemberRoleWithMeta,
  extractMemberPermMeta,
  getDefaultMemberPermissions,
  parseMemberRoleAndMeta,
} from '../utils/rbac';
import { encodeOvertimeNotes } from '../types/overtimeReport';

test('URL sanitizers accept safe http/https/data URLs and reject javascript schemes', () => {
  assert.equal(
    sanitizeSafeExternalUrl('https://drive.google.com/file/d/123/view'),
    'https://drive.google.com/file/d/123/view'
  );
  assert.equal(sanitizeSafeExternalUrl('javascript:alert(1)'), undefined);
  assert.equal(
    sanitizeSafeDataUrl('data:image/png;base64,AAAA'),
    'data:image/png;base64,AAAA'
  );
  assert.equal(sanitizeSafeDataUrl('javascript:void(0)'), undefined);
});

test('row mappers convert foreign keys and clamp numeric fields cleanly', () => {
  const validMachines = new Set(['mac-1']);
  const validMembers = new Set(['mem-1']);

  const taskRow = mapTaskToRow(
    {
      id: 'task-1',
      createdAt: '2026-11-20',
      machineId: 'missing-machine',
      mainContent: 'Trạm cấp phôi',
      detailContent: 'Chi tiết',
      targetDate: '2026-11-30',
      assigneeId: '',
      status: 'Đang thực hiện',
      progress: 145,
      attachments: [],
      notes: '',
    },
    validMachines,
    validMembers
  );

  assert.equal(taskRow.machine_id, null);
  assert.equal(taskRow.assignee_id, null);
  assert.equal(taskRow.progress, 100);

  const validTaskRow = mapTaskToRow(
    {
      id: 'task-2',
      createdAt: '2026-11-20',
      machineId: 'mac-1',
      mainContent: 'Trạm cấp phôi',
      detailContent: '',
      targetDate: '2026-11-30',
      assigneeId: 'mem-1',
      status: 'Hoàn thành',
      progress: 100,
      attachments: [],
      notes: '',
    },
    validMachines,
    validMembers
  );
  assert.equal(validTaskRow.machine_id, 'mac-1');
  assert.equal(validTaskRow.assignee_id, 'mem-1');
});

test('overtime, machine, material, incident, and attachment mappers round-trip accurately', () => {
  const member = mapMemberFromRow({
    id: 'mem-1',
    name: 'Nguyễn Minh Tuấn',
    role: 'Trưởng nhóm PLC',
  });
  assert.equal(member.name, 'Nguyễn Minh Tuấn');

  const machineRow = mapMachineToRow({
    id: 'mac-1',
    code: 'MAY-01',
    name: 'Máy hàn tự động',
    description: 'Mô tả',
    startDate: '2026-11-01',
    status: 'Đang triển khai',
    updatedAt: '2026-11-20',
  });
  assert.equal(machineRow.description, 'Mô tả');
  const machine = mapMachineFromRow({
    ...machineRow,
    updated_at: '2026-11-20T09:00:00Z',
  });
  assert.equal(machine.updatedAt, '2026-11-20');
  assert.equal(machine.attachments, undefined);

  const machineWithAttRow = mapMachineToRow({
    id: 'mac-2',
    code: 'MAY-02',
    name: 'Máy nhỏ keo',
    description: 'Mô tả kèm ảnh',
    startDate: '2026-12-08',
    status: 'Đang triển khai',
    attachments: [
      {
        id: 'drv-1',
        name: 'Clipboard_20261208_133500.png',
        size: 12345,
        mimeType: 'image/png',
        driveFileId: 'file123',
        directImageUrl: 'https://lh3.googleusercontent.com/d/file123',
        viewUrl: 'https://drive.google.com/file/d/file123/view',
        addedAt: '2026-12-08',
      },
    ],
    updatedAt: '2026-12-08',
  });
  const roundTrippedMachine = mapMachineFromRow({
    ...machineWithAttRow,
    updated_at: '2026-12-08T08:00:00Z',
  });
  assert.equal(roundTrippedMachine.description, 'Mô tả kèm ảnh');
  assert.equal(roundTrippedMachine.attachments?.length, 1);
  assert.equal(roundTrippedMachine.attachments?.[0].name, 'Clipboard_20261208_133500.png');
  assert.equal(
    roundTrippedMachine.attachments?.[0].directImageUrl,
    'https://lh3.googleusercontent.com/d/file123'
  );

  const otRow = mapOvertimeToRow({
    id: 'ot-1',
    date: '2026-11-18',
    memberId: 'mem-1',
    hours: 2.5,
    dayType: 'Cuối tuần',
    content: 'Test FAT',
    notes: '',
    createdAt: '2026-11-18',
  });
  const ot = mapOvertimeFromRow({
    ...otRow,
    created_at: '2026-11-18T10:00:00Z',
  });
  assert.equal(ot.hours, 2.5);
  assert.equal(ot.dayType, 'Cuối tuần');

  const matRow = mapMaterialToRow(
    {
      id: 'mat-1',
      name: 'Cảm biến M12',
      specCode: 'E2E',
      quantity: 4,
      unit: 'Cái',
      machineId: 'mac-1',
      projectName: 'Máy hàn tự động',
      status: 'Cần đặt',
      notes: '',
      updatedAt: '2026-11-20',
    },
    new Set(['mac-1'])
  );
  assert.equal(matRow.machine_id, 'mac-1');

  const incRow = mapIncidentToRow(
    {
      id: 'inc-1',
      occurredAt: '2026-11-20',
      repairTime: '1 giờ',
      machineId: 'mac-1',
      machineName: 'Máy hàn tự động',
      description: 'Lỗi cảm biến',
      resolution: 'Thay mới',
      assigneeId: 'mem-1',
      status: 'Đã khắc phục',
      attachments: [],
    },
    new Set(['mac-1']),
    new Set(['mem-1'])
  );
  assert.equal(incRow.repair_time, '1 giờ');

  const attRow = mapAttachmentToRow(
    {
      id: 'att-1',
      name: 'SoDo.pdf',
      size: 2048,
      mimeType: 'application/pdf',
      externalUrl: 'https://drive.google.com/file/d/abc/view',
      addedAt: '2026-11-20',
    },
    { taskId: 'task-1' }
  );
  const att = mapAttachmentFromRow(attRow);
  assert.equal(att.externalUrl, 'https://drive.google.com/file/d/abc/view');
  assert.equal(att.size, 2048);
});

test('assembleWorkspaceFromRows groups attachments into tasks and incidents and detects empty state', () => {
  const empty = assembleWorkspaceFromRows({
    members: [],
    machines: [],
    tasks: [],
    overtimeEntries: [],
    materials: [],
    incidents: [],
    attachments: [],
  });
  assert.equal(empty.isEmpty, true);

  const populated = assembleWorkspaceFromRows({
    members: [{ id: 'mem-1', name: 'Tuấn', role: 'PLC' }],
    machines: [
      {
        id: 'mac-1',
        code: 'MAY-01',
        name: 'Máy 01',
        description: '',
        start_date: '2026-11-01',
        status: 'Đang triển khai',
      },
    ],
    tasks: [
      {
        id: 'task-1',
        created_date: '2026-11-01',
        machine_id: 'mac-1',
        main_content: 'Máy 01',
        detail_content: 'Chi tiết',
        target_date: '2026-11-25',
        assignee_id: 'mem-1',
        status: 'Đang thực hiện',
        progress: 50,
        notes: '',
      },
    ],
    overtimeEntries: [],
    materials: [],
    incidents: [
      {
        id: 'inc-1',
        occurred_at: '2026-11-10',
        repair_time: '09:00 - 10:00',
        machine_id: 'mac-1',
        machine_name: 'Máy 01',
        description: 'Lỗi PLC',
        resolution: 'Reset',
        assignee_id: 'mem-1',
        status: 'Đã khắc phục',
      },
    ],
    attachments: [
      {
        id: 'att-t1',
        task_id: 'task-1',
        incident_id: null,
        name: 'task.pdf',
        size_bytes: 100,
        mime_type: 'application/pdf',
        external_url: null,
        data_url: null,
        added_at: '2026-11-01',
      },
      {
        id: 'att-i1',
        task_id: null,
        incident_id: 'inc-1',
        name: 'inc.png',
        size_bytes: 200,
        mime_type: 'image/png',
        external_url: 'https://drive.google.com/file/d/xyz/view',
        data_url: null,
        added_at: '2026-11-10',
      },
    ],
  });

  assert.equal(populated.isEmpty, false);
  assert.equal(populated.data.tasks[0].attachments.length, 1);
  assert.equal(populated.data.tasks[0].attachments[0].name, 'task.pdf');
  assert.equal(populated.data.incidents[0].attachments.length, 1);
  assert.equal(
    populated.data.incidents[0].attachments[0].externalUrl,
    'https://drive.google.com/file/d/xyz/view'
  );
});

test('prepareNormalizedSupabaseRows links default tasks to extracted machines by name and deduplicates codes', () => {
  const defaultMachines = extractMachinesFromTasks(DEFAULT_WORK_TASKS, '2026-11-20');
  const prepared = prepareNormalizedSupabaseRows({
    members: DEFAULT_TEAM_MEMBERS,
    machines: [
      ...defaultMachines,
      {
        ...defaultMachines[0],
        id: 'mac-dup',
        name: 'Máy trùng mã',
      },
    ],
    tasks: DEFAULT_WORK_TASKS,
    overtimeEntries: DEFAULT_OVERTIME_ENTRIES,
    materials: DEFAULT_MATERIAL_ITEMS,
    incidents: DEFAULT_INCIDENT_ENTRIES,
  });

  assert.equal(prepared.members.length, DEFAULT_TEAM_MEMBERS.length);
  assert.equal(prepared.machines.length, 7);
  assert.equal(prepared.machines[6].code, 'MAY-01-2');
  assert.equal(prepared.tasks[0].machine_id, 'mac-seed-1');
  assert.equal(prepared.overtimeEntries.length, 5);
  assert.equal(prepared.materials.length, 5);
  assert.equal(prepared.incidents.length, 4);
  assert.equal(prepared.attachments.length, 6);
});

test('buildSupabaseInsertSql produces valid idempotent INSERT statements for all 7 tables and escapes single quotes', () => {
  const defaultMachines = extractMachinesFromTasks(DEFAULT_WORK_TASKS, '2026-11-20');
  const sql = buildSupabaseInsertSql({
    members: DEFAULT_TEAM_MEMBERS,
    machines: defaultMachines,
    tasks: [
      {
        ...DEFAULT_WORK_TASKS[0],
        notes: "Kiểm tra tín hiệu 'E-Stop' trước FAT",
      },
    ],
    overtimeEntries: DEFAULT_OVERTIME_ENTRIES,
    materials: DEFAULT_MATERIAL_ITEMS,
    incidents: DEFAULT_INCIDENT_ENTRIES,
  });

  assert.ok(sql.includes('BEGIN;'));
  assert.ok(sql.includes('COMMIT;'));
  assert.ok(sql.includes('INSERT INTO public.team_members (id, name, role)'));
  assert.ok(sql.includes('INSERT INTO public.machines (id, code, name, description, start_date, status)'));
  assert.ok(sql.includes('INSERT INTO public.work_tasks (id, created_date, machine_id, main_content, detail_content, target_date, assignee_id, status, progress, notes)'));
  assert.ok(sql.includes('INSERT INTO public.overtime_entries (id, overtime_date, member_id, hours, day_type, content, notes)'));
  assert.ok(sql.includes('INSERT INTO public.materials (id, name, spec_code, quantity, unit, machine_id, project_name, status, notes)'));
  assert.ok(sql.includes('INSERT INTO public.incidents (id, occurred_at, repair_time, machine_id, machine_name, description, resolution, assignee_id, status)'));
  assert.ok(sql.includes('INSERT INTO public.attachments (id, task_id, incident_id, name, size_bytes, mime_type, external_url, data_url, added_at)'));
  assert.ok(sql.includes("Kiểm tra tín hiệu ''E-Stop'' trước FAT"));
  assert.equal(sql.includes('weighted_hours,'), false);
});

test('audit log mappers preserve non-admin member attribution and map Supabase audit_logs rows cleanly', () => {
  const member = DEFAULT_TEAM_MEMBERS[1]; // Nguyễn Văn Bằng - Kỹ sư Lắp ráp & Cơ khí
  const entry = createAuditEntry(
    {
      id: member.id,
      name: member.name,
      username: member.username,
      role: member.role,
    },
    'status_change',
    'task',
    'task-2',
    'Máy cấp phôi tự động',
    'Công việc "Máy cấp phôi tự động": Đổi trạng thái từ "Đang thực hiện" -> "Hoàn thành"',
    'MAY-01',
    'Máy cấp phôi tự động'
  );

  const payload = mapAuditLogToInsertPayload(entry);
  assert.equal(payload.user_name, 'Nguyễn Văn Bằng');
  assert.equal(payload.user_role, 'Kỹ sư Lắp ráp & Cơ khí');
  assert.equal(payload.action, 'status_change');
  assert.equal(payload.entity_type, 'task');
  assert.equal(payload.machine_name, 'Máy cấp phôi tự động');
  assert.ok(payload.details.includes('Hoàn thành'));

  const mapped = mapAuditLogFromRow(
    {
      id: 42,
      created_at: '2026-12-04T10:30:00.000Z',
      user_name: 'Lê Mạnh Chiến',
      user_role: 'Kỹ sư Hàn tự động',
      action: 'create',
      entity_type: 'incident',
      machine_name: 'Robot hàn MIG',
      details: 'Báo cáo sự cố mới máy "Robot hàn MIG": Lỗi cấp dây',
    },
    DEFAULT_TEAM_MEMBERS
  );

  assert.equal(mapped.id, '42');
  assert.equal(mapped.userId, 'mem-3');
  assert.equal(mapped.userName, 'Lê Mạnh Chiến');
  assert.equal(mapped.userUsername, 'chien.le');
  assert.equal(mapped.userRole, 'Kỹ sư Hàn tự động');
  assert.equal(mapped.targetType, 'incident');
  assert.equal(mapped.machineName, 'Robot hàn MIG');
  assert.equal(mapped.details, 'Báo cáo sự cố mới máy "Robot hàn MIG": Lỗi cấp dây');
});

test('extractSupabaseErrorInfo and formatSupabaseError preserve real error code, message, details, and hint', () => {
  const rawErr = {
    code: '42501',
    message: 'permission denied for table audit_logs',
    details: 'role anon has no GRANT on table public.audit_logs',
    hint: 'GRANT ALL ON TABLE public.audit_logs TO anon, authenticated;',
  };
  const info = extractSupabaseErrorInfo(rawErr);
  assert.equal(info.code, '42501');
  assert.equal(info.message, 'permission denied for table audit_logs');
  assert.equal(info.details, 'role anon has no GRANT on table public.audit_logs');
  assert.equal(
    info.hint,
    'GRANT ALL ON TABLE public.audit_logs TO anon, authenticated;'
  );

  const formatted = formatSupabaseError(rawErr, 'Lỗi tải audit_logs');
  assert.ok(formatted.includes('[42501]'));
  assert.ok(formatted.includes('permission denied for table audit_logs'));
  assert.ok(formatted.includes('Details: role anon has no GRANT on table public.audit_logs'));
  assert.equal(formatted.includes('chưa có policy cho anon'), false);
});

test('AuditLogSyncError and toAuditLogErrorState detect missing table/column/grant codes and expose standard SQL', () => {
  for (const code of ['42P01', 'PGRST205', '42703', 'PGRST204', '42501']) {
    const err = new AuditLogSyncError('Không thể tải audit_logs', {
      code,
      message: `Raw error ${code}`,
      details: 'Schema details',
      hint: '',
    });
    assert.equal(err.needsSqlSetup, true);
    assert.equal(isAuditSchemaOrPermissionError({ code, message: '', details: '', hint: '' }), true);

    const state = toAuditLogErrorState(err);
    assert.equal(state.code, code);
    assert.equal(state.message, `Raw error ${code}`);
    assert.equal(state.details, 'Schema details');
    assert.equal(state.needsSqlSetup, true);
  }

  const networkState = toAuditLogErrorState(new Error('Failed to fetch'));
  assert.equal(networkState.needsSqlSetup, false);
  assert.equal(networkState.message, 'Failed to fetch');

  assert.ok(AUDIT_LOGS_SETUP_SQL.includes('CREATE TABLE IF NOT EXISTS public.audit_logs'));
  assert.ok(AUDIT_LOGS_SETUP_SQL.includes('GRANT ALL ON TABLE public.audit_logs TO anon, authenticated;'));
});

test('audit_logs mappers support timestamp fallback and strip undefined values from insert payload', () => {
  const fromTimestampRow = mapAuditLogFromRow(
    {
      id: 'row-ts-1',
      timestamp: '2026-12-04T08:15:00.000Z',
      user_name: 'Phạm Hữu Thái',
      user_role: 'Kỹ sư Tự động hóa',
      action: 'update',
      entity_type: 'material',
      details: 'Cập nhật vật tư PLC',
    },
    DEFAULT_TEAM_MEMBERS
  );
  assert.equal(fromTimestampRow.timestamp, '2026-12-04T08:15:00.000Z');
  assert.equal(fromTimestampRow.userName, 'Phạm Hữu Thái');

  const payload = mapAuditLogToInsertPayload(fromTimestampRow);
  assert.deepEqual(Object.keys(payload).sort(), [
    'action',
    'details',
    'entity_type',
    'machine_name',
    'user_name',
    'user_role',
  ]);
  for (const value of Object.values(payload)) {
    assert.notEqual(value, undefined);
  }
});

test('material mappers round-trip bilingual name_cn, supplier_link, and image_url cleanly and expose SQL migration helper', () => {
  const row = mapMaterialToRow(
    {
      id: 'mat-cn-1',
      name: 'Hộp số Servo chữ T 400W',
      nameCn: 'T型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机',
      specCode: '60伺服二级速比 1:60',
      quantity: 2,
      unit: 'Bộ',
      supplierLink: 'https://item.taobao.com/item.htm?id=123',
      imageUrl: 'https://drive.google.com/file/d/abcXYZ/view',
      machineId: 'mac-1',
      projectName: 'Máy cấp phôi',
      status: 'Cần đặt',
      notes: 'Giao gấp',
      updatedAt: '2026-12-04',
    },
    new Set(['mac-1'])
  );

  assert.equal(row.name_cn, 'T型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机');
  assert.equal(row.supplier_link, 'https://item.taobao.com/item.htm?id=123');
  assert.equal(row.image_url, 'https://drive.google.com/file/d/abcXYZ/view');

  const roundTrip = mapMaterialFromRow({
    ...row,
    updated_at: '2026-12-04T12:00:00Z',
  });
  assert.equal(roundTrip.nameCn, 'T型双出轴伺服步进无刷电机换向器直角转向齿轮箱90度行星减速机');
  assert.equal(roundTrip.supplierLink, 'https://item.taobao.com/item.htm?id=123');
  assert.equal(
    roundTrip.imageUrl,
    'https://drive.google.com/thumbnail?id=abcXYZ&sz=w1600'
  );

  const missingColErr = new MaterialSyncError('Lỗi lưu vật tư', {
    code: 'PGRST204',
    message: "Could not find the 'name_cn' column of 'materials' in the schema cache",
    details: '',
    hint: '',
  });
  const errState = toMaterialErrorState(missingColErr);
  assert.equal(errState.needsSqlSetup, true);
  assert.equal(errState.code, 'PGRST204');
  assert.ok(MATERIALS_SETUP_SQL.includes('ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS name_cn TEXT;'));
  assert.ok(MATERIALS_SETUP_SQL.includes('ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS supplier_link TEXT;'));
  assert.ok(MATERIALS_SETUP_SQL.includes('ALTER TABLE public.materials ADD COLUMN IF NOT EXISTS image_url TEXT;'));
});

test('mapMaterialToRow rejects raw Base64 data URLs and preserves lh3 Google Drive directImageUrl', () => {
  const base64Attempt = mapMaterialToRow({
    id: 'mat-b64-1',
    name: 'Vật tư test Base64',
    specCode: 'ABC-123',
    quantity: 1,
    unit: 'Cái',
    imageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    projectName: 'Máy test',
    status: 'Cần đặt',
    notes: '',
    updatedAt: '2026-12-04',
  });
  assert.equal(base64Attempt.image_url, null);

  const driveRow = mapMaterialToRow({
    id: 'mat-drv-1',
    name: 'Vật tư Drive',
    specCode: 'DRV-1',
    quantity: 2,
    unit: 'Cái',
    imageUrl: 'https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOpQrStUvWxYz',
    projectName: 'Máy test',
    status: 'Cần đặt',
    notes: '',
    updatedAt: '2026-12-04',
  });
  assert.equal(driveRow.image_url, 'https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOpQrStUvWxYz');

  const roundTripDrive = mapMaterialFromRow({
    ...driveRow,
    updated_at: '2026-12-04T12:00:00Z',
  });
  assert.equal(
    roundTripDrive.imageUrl,
    'https://lh3.googleusercontent.com/d/1AbCdEfGhIjKlMnOpQrStUvWxYz'
  );
});

test('extractMissingMaterialColumn and stripColumnsFromMaterialRows handle PGRST204 and 42703 missing optional columns', () => {
  assert.equal(
    extractMissingMaterialColumn({
      code: 'PGRST204',
      message: "Could not find the 'image_url' column of 'materials' in the schema cache",
      details: '',
      hint: '',
    }),
    'image_url'
  );
  assert.equal(
    extractMissingMaterialColumn({
      code: '42703',
      message: 'column "name_cn" of relation "materials" does not exist',
      details: '',
      hint: '',
    }),
    'name_cn'
  );
  assert.equal(
    extractMissingMaterialColumn({
      code: 'PGRST204',
      message: "Could not find the 'supplier_link' column of 'materials' in the schema cache",
      details: '',
      hint: '',
    }),
    'supplier_link'
  );
  // Required core column should NOT be stripped dynamically
  assert.equal(
    extractMissingMaterialColumn({
      code: 'PGRST204',
      message: "Could not find the 'name' column of 'materials' in the schema cache",
      details: '',
      hint: '',
    }),
    null
  );

  const row = mapMaterialToRow({
    id: 'mat-strip-1',
    name: 'Van điện từ',
    nameCn: '电磁阀',
    specCode: '4V210-08',
    quantity: 5,
    unit: 'Cái',
    supplierLink: 'https://item.taobao.com/item.htm?id=999',
    imageUrl: 'https://lh3.googleusercontent.com/d/abc123',
    projectName: 'Máy test',
    status: 'Cần đặt',
    notes: 'Ghi chú',
    updatedAt: '2026-12-05',
  });

  const stripped = stripColumnsFromMaterialRows(
    [row],
    new Set(['image_url', 'supplier_link'])
  );
  assert.equal(stripped.length, 1);
  assert.equal('image_url' in stripped[0], false);
  assert.equal('supplier_link' in stripped[0], false);
  assert.equal(stripped[0].name, 'Van điện từ');
  assert.equal(stripped[0].name_cn, '电磁阀');
  assert.equal(stripped[0].spec_code, '4V210-08');
  assert.equal(stripped[0].quantity, 5);
  assert.ok(MATERIALS_SETUP_SQL.includes("NOTIFY pgrst, 'reload schema';"));
});

test('material Supabase mappers parse TEXT/NUMERIC quantities to PCS and detect 22P02 numeric error for SQL guidance', () => {
  const fromTextPcs = mapMaterialFromRow({
    id: 'mat-pcs-1',
    name: 'Khớp nối',
    spec_code: 'D25',
    quantity: '10 cái',
    unit: '',
    machine_id: null,
    project_name: 'Máy A',
    status: 'Cần đặt',
    notes: '',
  });
  assert.equal(fromTextPcs.quantity, 10);
  assert.equal(fromTextPcs.unit, 'PCS');

  const fromNumericCais = mapMaterialFromRow({
    id: 'mat-pcs-2',
    name: 'Bulong M6',
    spec_code: 'M6x20',
    quantity: 4,
    unit: 'Cái',
    machine_id: null,
    project_name: 'Máy A',
    status: 'Cần đặt',
    notes: '',
  });
  assert.equal(fromNumericCais.quantity, 4);
  assert.equal(fromNumericCais.unit, 'PCS');

  const fromCustomUnit = mapMaterialFromRow({
    id: 'mat-m-1',
    name: 'Dây điện đơn',
    spec_code: '0.75mm2',
    quantity: '50 m',
    unit: 'Cái',
    machine_id: null,
    project_name: 'Máy A',
    status: 'Cần đặt',
    notes: '',
  });
  assert.equal(fromCustomUnit.quantity, 50);
  assert.equal(fromCustomUnit.unit, 'm');

  const numericErr = new MaterialSyncError('Lỗi chuẩn hóa đơn vị PCS', {
    code: '22P02',
    message: 'invalid input syntax for type numeric: "2 PCS"',
    details: '',
    hint: '',
  });
  const errState = toMaterialErrorState(numericErr);
  assert.equal(errState.code, '22P02');
  assert.equal(errState.needsSqlSetup, true);
  assert.ok(
    MATERIALS_SETUP_SQL.includes(
      'ALTER TABLE public.materials ALTER COLUMN quantity TYPE TEXT USING quantity::TEXT;'
    )
  );
});

test('mapMaterialFromRow reads supplier_link, supplier, and link fallbacks and normalizes Taobao/1688 URLs', () => {
  assert.equal(
    sanitizeSafeExternalUrl('item.taobao.com/item.htm?id=445566'),
    'https://item.taobao.com/item.htm?id=445566'
  );

  const fromSupplierLink = mapMaterialFromRow({
    id: 'mat-link-1',
    name: 'Vật tư 1',
    spec_code: 'S1',
    quantity: 2,
    unit: 'PCS',
    supplier_link: 'https://item.taobao.com/item.htm?id=111',
    supplier: 'https://item.taobao.com/item.htm?id=222',
    machine_id: null,
    project_name: 'Máy A',
    status: 'Cần đặt',
    notes: '',
  });
  assert.equal(
    fromSupplierLink.supplierLink,
    'https://item.taobao.com/item.htm?id=111'
  );

  const fromLegacySupplierCol = mapMaterialFromRow({
    id: 'mat-link-2',
    name: 'Vật tư 2',
    spec_code: 'S2',
    quantity: 3,
    unit: 'PCS',
    supplier_link: null,
    supplier: 'detail.1688.com/offer/777.html',
    machine_id: null,
    project_name: 'Máy A',
    status: 'Cần đặt',
    notes: '',
  });
  assert.equal(
    fromLegacySupplierCol.supplierLink,
    'https://detail.1688.com/offer/777.html'
  );

  const fromFallbackLinkCol = mapMaterialFromRow({
    id: 'mat-link-3',
    name: 'Vật tư 3',
    spec_code: 'S3',
    quantity: 1,
    unit: 'PCS',
    supplier_link: '',
    supplier: '',
    link: '//item.taobao.com/item.htm?id=333',
    machine_id: null,
    project_name: 'Máy A',
    status: 'Cần đặt',
    notes: '',
  });
  assert.equal(
    fromFallbackLinkCol.supplierLink,
    'https://item.taobao.com/item.htm?id=333'
  );
});

test('mapMemberToRow and mapMemberFromRow round-trip assign_assignee permissions cleanly', () => {
  const basePermissions = getDefaultMemberPermissions();
  basePermissions.workplan.assign_assignee = true;
  basePermissions.incidents.assign_assignee = true;

  const row = mapMemberToRow({
    id: 'mem-assign-1',
    name: 'Kỹ sư Phân công',
    role: 'Tổ trưởng kỹ thuật',
    username: 'assign.user',
    password: '123',
    isAdmin: false,
    isLocked: false,
    avatarColor: '#2563EB',
    permissions: basePermissions,
  });

  const roundTrip = mapMemberFromRow(row);
  assert.equal(roundTrip.permissions?.workplan?.assign_assignee, true);
  assert.equal(roundTrip.permissions?.incidents?.assign_assignee, true);
  assert.equal(roundTrip.permissions?.machines?.assign_assignee, false);
  assert.equal(roundTrip.permissions?.overtime?.assign_assignee, false);
  assert.equal(roundTrip.permissions?.audit?.assign_assignee, false);
  assert.equal(roundTrip.permissions?.summary?.assign_assignee, false);
});

test('mapIncidentToRow and mapIncidentFromRow sync severity natively and via schema-safe resolution fallback', () => {
  const validMachines = new Set(['mac-1']);
  const validMembers = new Set(['mem-1']);

  const criticalIncident = {
    id: 'inc-crit-1',
    occurredAt: '2026-12-05',
    repairTime: '14:00 - 16:00',
    machineId: 'mac-1',
    machineName: 'Máy 01',
    description: 'Dừng dây chuyền đột ngột',
    resolution: 'Thay biến tần mới',
    assigneeId: 'mem-1',
    status: 'Đang xử lý' as const,
    severity: 'critical' as const,
    attachments: [],
  };

  // Mode 1: DB has severity column
  const nativeRow = mapIncidentToRow(criticalIncident, validMachines, validMembers, {
    includeSeverityCol: true,
  });
  assert.equal(nativeRow.severity, 'critical');
  assert.equal(nativeRow.resolution, 'Thay biến tần mới');
  const fromNative = mapIncidentFromRow(nativeRow, []);
  assert.equal(fromNative.severity, 'critical');
  assert.equal(fromNative.resolution, 'Thay biến tần mới');

  // Mode 2: Legacy DB without severity column encodes cleanly into resolution marker
  const fallbackRow = mapIncidentToRow(criticalIncident, validMachines, validMembers, {
    includeSeverityCol: false,
  });
  assert.equal('severity' in fallbackRow, false);
  assert.ok(fallbackRow.resolution.includes('<!--INC_META:'));
  const fromFallback = mapIncidentFromRow(fallbackRow, []);
  assert.equal(fromFallback.severity, 'critical');
  assert.equal(fromFallback.resolution, 'Thay biến tần mới');

  // Switching back to normal clears marker
  const normalFallbackRow = mapIncidentToRow(
    { ...criticalIncident, severity: 'normal', resolution: fallbackRow.resolution },
    validMachines,
    validMembers,
    { includeSeverityCol: false }
  );
  assert.equal(normalFallbackRow.resolution, 'Thay biến tần mới');
  assert.equal(mapIncidentFromRow(normalFallbackRow, []).severity, 'normal');

  // Legacy row missing both severity column and marker defaults to normal
  const legacyMapped = mapIncidentFromRow(
    {
      id: 'inc-legacy-row',
      occurred_at: '2026-11-10',
      repair_time: '',
      machine_id: 'mac-1',
      machine_name: 'Máy 01',
      description: 'Cảnh báo nhẹ',
      resolution: 'Đã kiểm tra',
      assignee_id: 'mem-1',
      status: 'Đã khắc phục',
    },
    []
  );
  assert.equal(legacyMapped.severity, 'normal');
});

test('extractMissingMemberColumn parses PostgREST PGRST204 and Postgres 42703 missing column errors', () => {
  assert.equal(
    extractMissingMemberColumn({
      code: 'PGRST204',
      message: "Could not find the 'address' column of 'team_members' in the schema cache",
    }),
    'address'
  );
  assert.equal(
    extractMissingMemberColumn({
      code: '42703',
      message: 'column "employee_code" of relation "team_members" does not exist',
    }),
    'employee_code'
  );
  assert.equal(
    extractMissingMemberColumn({
      code: '42501',
      message: 'permission denied for table team_members',
    }),
    null
  );
});

test('mapMemberFromRow restores custom passwords from native column, permissions metadata, and role metadata cleanly', () => {
  const perms = getDefaultMemberPermissions();
  perms.workplan.update = true;

  // 1. Native password column present
  const nativeMapped = mapMemberFromRow({
    id: 'mem-pwd-1',
    name: 'Bùi Văn Thoại',
    role: 'Quản lý dự án (PM)',
    username: 'admin',
    password: 'MyStrongPassword!2026',
    is_admin: true,
    permissions: perms,
  });
  assert.equal(nativeMapped.password, 'MyStrongPassword!2026');
  assert.equal(nativeMapped.role, 'Quản lý dự án (PM)');
  assert.equal(nativeMapped.permissions?.workplan?.update, true);

  // 2. Fallback inside permissions.__memberMeta when password column is absent from DB schema
  const permsWithMeta = attachMemberPermMeta(perms, {
    password: 'SavedInPermissions#99',
    username: 'thoai.admin',
    isAdmin: true,
  });
  const permMetaMapped = mapMemberFromRow({
    id: 'mem-pwd-2',
    name: 'Bùi Văn Thoại',
    role: 'Quản lý dự án (PM)',
    permissions: permsWithMeta,
  });
  assert.equal(permMetaMapped.password, 'SavedInPermissions#99');
  assert.equal(permMetaMapped.username, 'thoai.admin');
  assert.equal(permMetaMapped.isAdmin, true);
  assert.equal(permMetaMapped.permissions?.workplan?.update, true);
  assert.deepEqual(extractMemberPermMeta(permMetaMapped.permissions).meta, {});

  // 3. Fallback inside role <!--MEM_META:...--> when both password and permissions columns are absent
  const encodedRole = encodeMemberRoleWithMeta('Kỹ sư Tự động hóa', {
    password: 'RoleMetaPwd@88',
    username: 'kysu.a',
    isLocked: false,
  });
  const roleMetaMapped = mapMemberFromRow({
    id: 'mem-pwd-3',
    name: 'Kỹ sư A',
    role: encodedRole,
  });
  assert.equal(roleMetaMapped.password, 'RoleMetaPwd@88');
  assert.equal(roleMetaMapped.username, 'kysu.a');
  assert.equal(roleMetaMapped.role, 'Kỹ sư Tự động hóa');
  assert.equal(parseMemberRoleAndMeta(encodedRole).role, 'Kỹ sư Tự động hóa');
});

test('explicit column selectors omit data_url and define non-empty explicit field lists', () => {
  const attachmentCols = ATTACHMENT_SELECT_COLUMNS.split(',').map((s) => s.trim());
  assert.ok(attachmentCols.includes('id'));
  assert.ok(attachmentCols.includes('external_url'));
  assert.equal(attachmentCols.includes('data_url'), false);
  assert.equal(ATTACHMENT_SELECT_COLUMNS.includes('*'), false);

  assert.ok(TEAM_MEMBER_SELECT_COLUMNS.length >= 10);
  assert.ok(MATERIAL_SELECT_COLUMNS.length >= 10);
  assert.equal((MATERIAL_SELECT_COLUMNS as readonly string[]).includes('supplier'), false);
  assert.equal((MATERIAL_SELECT_COLUMNS as readonly string[]).includes('link'), false);
  assert.ok((MATERIAL_SELECT_COLUMNS as readonly string[]).includes('supplier_link'));
  assert.equal(MACHINE_SELECT_COLUMNS.includes('*'), false);
  assert.equal(WORK_TASK_SELECT_COLUMNS.includes('*'), false);
  assert.equal(OVERTIME_SELECT_COLUMNS.includes('*'), false);
  assert.equal(INCIDENT_BASE_SELECT_COLUMNS.includes('*'), false);
  assert.ok(INCIDENT_WITH_SEVERITY_SELECT_COLUMNS.includes('severity'));

  // Dotted Postgres 42703 missing-column error parsing across tables
  assert.equal(
    extractMissingColumnNameFromError({
      code: '42703',
      message: 'column materials.supplier does not exist',
      details: '',
      hint: '',
    }),
    'supplier'
  );
  assert.equal(
    extractMissingMaterialColumn({
      code: '42703',
      message: 'column materials.name_cn does not exist',
      details: '',
      hint: '',
    }),
    'name_cn'
  );
  assert.equal(
    extractMissingMemberColumn({
      code: '42703',
      message: 'column team_members.ui_preferences does not exist',
    }),
    'ui_preferences'
  );
});

test('Base64 data URLs are stripped from team member avatars and machine descriptions while preserving https links', () => {
  const mappedMember = mapMemberToRow({
    id: 'mem-avatar-strip',
    name: 'Nguyễn Văn A',
    role: 'Kỹ sư',
    avatarUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
  });
  assert.equal(mappedMember.avatar_url, undefined);
  assert.equal(mappedMember.role.includes('data:image'), false);
  assert.equal(mappedMember.role.includes('MEM_META'), false);

  const mappedDriveAvatar = mapMemberToRow({
    id: 'mem-avatar-drive',
    name: 'Nguyễn Văn B',
    role: 'Kỹ sư',
    avatarUrl: 'https://drive.google.com/uc?id=abc123',
  });
  assert.equal(mappedDriveAvatar.avatar_url, 'https://drive.google.com/uc?id=abc123');
  assert.ok(mappedDriveAvatar.role.includes('<!--MEM_META:'));
  assert.ok(mappedDriveAvatar.role.includes('https://lh3.googleusercontent.com/d/abc123'));
  assert.equal(mappedDriveAvatar.role.includes('data:image'), false);

  const roundTripped = mapMemberFromRow({
    id: 'mem-avatar-drive',
    name: 'Nguyễn Văn B',
    role: mappedDriveAvatar.role,
  });
  assert.equal(roundTripped.avatarUrl, 'https://lh3.googleusercontent.com/d/abc123');
  assert.equal(roundTripped.role, 'Kỹ sư');

  const encodedDesc = encodeMachineDescriptionWithAttachments('Máy lắp ráp số 1', [
    {
      id: 'att-base64',
      name: 'anh_chup.jpg',
      size: 1024,
      mimeType: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      externalUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      directImageUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      addedAt: '2026-12-01',
    },
    {
      id: 'att-drive',
      name: 'ban_ve.pdf',
      size: 2048,
      mimeType: 'application/pdf',
      externalUrl: 'https://drive.google.com/file/d/file123/view',
      viewUrl: 'https://drive.google.com/file/d/file123/view',
      addedAt: '2026-12-01',
    },
  ]);

  assert.equal(encodedDesc.includes('data:image'), false);
  const parsed = parseMachineDescriptionAndAttachments(encodedDesc);
  assert.equal(parsed.description, 'Máy lắp ráp số 1');
  assert.equal(parsed.attachments.length, 2);
  assert.equal(parsed.attachments[0].externalUrl, undefined);
  assert.equal(parsed.attachments[0].directImageUrl, undefined);
  assert.equal(
    parsed.attachments[1].externalUrl,
    'https://drive.google.com/file/d/file123/view'
  );
});

test('getYearDateRange and getAuditCutoffIso compute accurate scoped query boundaries', () => {
  assert.deepEqual(getYearDateRange(2026), {
    year: 2026,
    startIso: '2026-01-01',
    endIso: '2026-12-31',
    nextYearStartIso: '2027-01-01',
  });

  const ref = new Date('2026-12-10T12:00:00.000Z');
  const cutoffIso = getAuditCutoffIso(DEFAULT_AUDIT_DAYS_BACK, ref);
  const diffDays = (ref.getTime() - new Date(cutoffIso).getTime()) / (24 * 60 * 60 * 1000);
  assert.equal(diffDays, 90);
});

test('upsertRecordById, mergeRecordsById, and removeRecordById update state without duplicating IDs', () => {
  const initial = [
    { id: '1', label: 'A' },
    { id: '2', label: 'B' },
  ];

  const updated = upsertRecordById(initial, { id: '2', label: 'B-new' });
  assert.deepEqual(updated, [
    { id: '1', label: 'A' },
    { id: '2', label: 'B-new' },
  ]);

  const insertedStart = upsertRecordById(updated, { id: '3', label: 'C' }, 'start');
  assert.equal(insertedStart[0].id, '3');
  assert.equal(insertedStart.length, 3);

  const merged = mergeRecordsById(
    insertedStart,
    [
      { id: '1', label: 'A-old-year' },
      { id: '4', label: 'D' },
    ],
    'end'
  );
  assert.equal(merged.length, 4);
  assert.equal(merged.find((x) => x.id === '1')?.label, 'A-old-year');
  assert.equal(merged[3].id, '4');

  const removed = removeRecordById(merged, '2');
  assert.equal(removed.some((x) => x.id === '2'), false);
  assert.equal(removed.length, 3);
});

test('Realtime delta helpers update task attachments, incident attachments, and audit logs cleanly', () => {
  const baseTasks = [
    {
      ...DEFAULT_WORK_TASKS[0],
      id: 'task-rt-1',
      attachments: [],
    },
  ];

  const afterInsertTaskAtt = applyAttachmentRealtimeToTasks(
    baseTasks,
    'INSERT',
    {
      id: 'att-1',
      task_id: 'task-rt-1',
      incident_id: null,
      name: 'photo.jpg',
      size_bytes: 1200,
      mime_type: 'image/jpeg',
      external_url: 'https://drive.google.com/uc?id=photo1',
      added_at: '2026-12-10',
    },
    null
  );
  assert.equal(afterInsertTaskAtt[0].attachments.length, 1);
  assert.equal(afterInsertTaskAtt[0].attachments[0].name, 'photo.jpg');

  const afterDeleteTaskAtt = applyAttachmentRealtimeToTasks(
    afterInsertTaskAtt,
    'DELETE',
    null,
    { id: 'att-1' }
  );
  assert.equal(afterDeleteTaskAtt[0].attachments.length, 0);

  const baseIncidents = [
    {
      ...DEFAULT_INCIDENT_ENTRIES[0],
      id: 'inc-rt-1',
      attachments: [],
    },
  ];
  const afterInsertIncAtt = applyAttachmentRealtimeToIncidents(
    baseIncidents,
    'INSERT',
    {
      id: 'att-inc-1',
      task_id: null,
      incident_id: 'inc-rt-1',
      name: 'error.jpg',
      size_bytes: 2400,
      mime_type: 'image/jpeg',
      external_url: 'https://drive.google.com/uc?id=err1',
      added_at: '2026-12-10',
    },
    null
  );
  assert.equal(afterInsertIncAtt[0].attachments.length, 1);

  const afterDeleteIncAtt = applyAttachmentRealtimeToIncidents(
    afterInsertIncAtt,
    'DELETE',
    null,
    { id: 'att-inc-1' }
  );
  assert.equal(afterDeleteIncAtt[0].attachments.length, 0);

  const existingLogs = [
    {
      ...createAuditEntry(
        { id: 'mem-1', name: 'Bùi Văn Thoại', username: 'admin' },
        'create',
        'task',
        't-1',
        'Máy 01',
        'Cũ hơn'
      ),
      id: 'log-1',
      timestamp: '2026-12-09T08:00:00.000Z',
    },
  ];

  const afterAuditInsert = applyRealtimeChangeToAuditLogs(existingLogs, {
    table: 'audit_logs',
    eventType: 'INSERT',
    newRow: {
      id: 'log-2',
      created_at: '2026-12-10T09:00:00.000Z',
      user_name: 'Kỹ sư A',
      user_role: 'Kỹ sư',
      action: 'update',
      entity_type: 'incident',
      machine_name: 'Máy 02',
      details: 'Mới hơn',
    },
    oldRow: null,
  });
  assert.equal(afterAuditInsert.length, 2);
  assert.equal(afterAuditInsert[0].id, 'log-2');

  const afterAuditDelete = applyRealtimeChangeToAuditLogs(afterAuditInsert, {
    table: 'audit_logs',
    eventType: 'DELETE',
    newRow: null,
    oldRow: { id: 'log-1' },
  });
  assert.equal(afterAuditDelete.length, 1);
  assert.equal(afterAuditDelete[0].id, 'log-2');
});

test('buildDailyReportsFromEntries preserves blank endTime and enforces Full time strictly for Bùi Văn Thoại', () => {
  const members = [
    { ...DEFAULT_TEAM_MEMBERS[0], id: 'mem-thoai', name: 'Bùi Văn Thoại', role: 'Trưởng nhóm' },
    { ...DEFAULT_TEAM_MEMBERS[1], id: 'mem-a', name: 'Nguyễn Văn A', role: 'Kỹ sư' },
    { ...DEFAULT_TEAM_MEMBERS[2], id: 'mem-b', name: 'Trần Văn B', role: 'Kỹ sư' },
  ];

  const allDay = [
    {
      memberId: 'mem-thoai',
      memberName: 'Bùi Văn Thoại',
      memberRole: 'Trưởng nhóm',
      isAttending: false,
      isLeave: false,
      isFullTime: true,
      startTime: '16h10',
      endTime: '',
      hours: 0,
      notes: '',
    },
    {
      memberId: 'mem-a',
      memberName: 'Nguyễn Văn A',
      memberRole: 'Kỹ sư',
      isAttending: true,
      isLeave: false,
      isFullTime: false,
      startTime: '16h10',
      endTime: '18h10',
      hours: 2,
      notes: '',
    },
    {
      memberId: 'mem-b',
      memberName: 'Trần Văn B',
      memberRole: 'Kỹ sư',
      isAttending: true,
      isLeave: false,
      isFullTime: true, // stale flag should be stripped for non-Thoai
      startTime: '16h10',
      endTime: '',
      hours: 0,
      actualEndTime: '',
      notes: '',
    },
  ];

  const reportsMap = buildDailyReportsFromEntries(
    [
      {
        id: 'ot-2026-12-10-mem-a',
        date: '2026-12-10',
        memberId: 'mem-a',
        hours: 2,
        dayType: 'Ngày thường',
        content: 'Tăng ca dự án',
        notes: encodeOvertimeNotes(allDay[1], allDay),
        createdAt: '2026-12-10',
      },
    ],
    members
  );

  const report = reportsMap['2026-12-10'];
  assert.ok(report);
  const thoaiRow = report.members.find((m) => m.memberId === 'mem-thoai')!;
  const aRow = report.members.find((m) => m.memberId === 'mem-a')!;
  const bRow = report.members.find((m) => m.memberId === 'mem-b')!;

  assert.equal(thoaiRow.isFullTime, true);
  assert.equal(aRow.hours, 2);
  assert.equal(aRow.isFullTime, false);
  assert.equal(bRow.isFullTime, false);
  assert.equal(bRow.endTime, '');
  assert.equal(bRow.hours, 0);
});

test('prepareAttachmentRowsForUpsert ensures every attachment row has a unique non-empty id', () => {
  const rows = prepareAttachmentRowsForUpsert(
    [
      {
        id: 'att-dup',
        name: 'file-1.pdf',
        size: 100,
        mimeType: 'application/pdf',
        externalUrl: 'https://drive.google.com/file/d/1/view',
        addedAt: '2026-12-24',
      },
      {
        id: 'att-dup',
        name: 'file-2.pdf',
        size: 200,
        mimeType: 'application/pdf',
        externalUrl: 'https://drive.google.com/file/d/2/view',
        addedAt: '2026-12-24',
      },
      {
        id: '   ',
        name: 'file-3.png',
        size: 300,
        mimeType: 'image/png',
        externalUrl: 'https://drive.google.com/file/d/3/view',
        addedAt: '2026-12-24',
      },
    ],
    { taskId: 'task-1' }
  );

  assert.equal(rows.length, 3);
  assert.equal(rows[0].id, 'att-dup');
  assert.ok(rows[1].id.length > 0);
  assert.notEqual(rows[1].id, 'att-dup');
  assert.ok(rows[2].id.length > 0);
  assert.equal(new Set(rows.map((r) => r.id)).size, 3);
  assert.ok(rows.every((r) => r.task_id === 'task-1' && r.incident_id === null));
});

test('mapTaskToRow and mapTaskFromRow persist completedAt cleanly via TASK_META without polluting notes', () => {
  const completedTask = {
    ...DEFAULT_WORK_TASKS[0],
    id: 'task-late-meta',
    targetDate: '2026-12-18',
    completedAt: '2026-12-21',
    status: 'Hoàn thành' as const,
    progress: 100,
    notes: 'Đã test xong tại xưởng',
  };

  const row = mapTaskToRow(completedTask);
  assert.ok(row.notes.includes('<!--TASK_META:'));
  assert.ok(row.notes.includes('2026-12-21'));

  const restored = mapTaskFromRow(row, []);
  assert.equal(restored.completedAt, '2026-12-21');
  assert.equal(restored.notes, 'Đã test xong tại xưởng');

  // Explicit DB column completed_at takes precedence when available
  const fromCol = mapTaskFromRow(
    { ...row, completed_at: '2026-12-22' },
    []
  );
  assert.equal(fromCol.completedAt, '2026-12-22');

  // Reopening task strips completedAt metadata from row.notes
  const reopenedRow = mapTaskToRow({
    ...restored,
    status: 'Đang thực hiện',
    completedAt: undefined,
  });
  assert.equal(reopenedRow.notes, 'Đã test xong tại xưởng');
  assert.equal(reopenedRow.notes.includes('TASK_META'), false);
});
