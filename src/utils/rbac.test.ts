import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAssignAssignee,
  canDeleteTask,
  canEditTask,
  canManageOvertime,
  getDefaultAdminPermissions,
  getDefaultMemberPermissions,
  getPermissionsPreset,
  hasPermission,
  isUserAdmin,
  mergePermissions,
  moduleSupportsAssignAssignee,
  normalizeTeamMember,
} from './rbac';
import { TeamMember, WorkTask } from '../types/workplan';

const mockAdmin: TeamMember = {
  id: 'mem-admin',
  name: 'Bùi Văn Thoại',
  username: 'thoai.bv',
  employeeCode: 'AT-001',
  role: 'Trưởng nhóm / Admin',
  isAdmin: true,
  permissions: getDefaultAdminPermissions(),
};

const mockMember: TeamMember = {
  id: 'mem-user',
  name: 'Nguyễn Văn A',
  username: 'anv',
  employeeCode: 'AT-002',
  role: 'Kỹ sư tự động hóa',
  isAdmin: false,
  permissions: getDefaultMemberPermissions(),
};

const mockReadOnlyMember: TeamMember = {
  id: 'mem-readonly',
  name: 'Khách Xem',
  username: 'viewer',
  employeeCode: 'AT-003',
  role: 'Khách',
  isAdmin: false,
  permissions: getPermissionsPreset('readonly'),
};

test('Admin has all permissions on all modules including settings', () => {
  assert.equal(hasPermission(mockAdmin, 'settings', 'view'), true);
  assert.equal(hasPermission(mockAdmin, 'settings', 'create'), true);
  assert.equal(hasPermission(mockAdmin, 'settings', 'update'), true);
  assert.equal(hasPermission(mockAdmin, 'settings', 'delete'), true);
  assert.equal(hasPermission(mockAdmin, 'workplan', 'delete'), true);
  assert.equal(hasPermission(mockAdmin, 'materials', 'export'), true);
  assert.equal(hasPermission(mockAdmin, 'workplan', 'assign_assignee'), true);
  assert.equal(hasPermission(mockAdmin, 'incidents', 'assign_assignee'), true);
});

test('Non-admin member cannot access settings module regardless of permission overrides', () => {
  assert.equal(hasPermission(mockMember, 'settings', 'view'), false);
  assert.equal(hasPermission(mockMember, 'settings', 'create'), false);
  assert.equal(hasPermission(mockReadOnlyMember, 'settings', 'view'), false);
});

test('Standard member has default permissions (view, create, update) on regular modules but not delete or assign_assignee', () => {
  assert.equal(hasPermission(mockMember, 'workplan', 'view'), true);
  assert.equal(hasPermission(mockMember, 'workplan', 'create'), true);
  assert.equal(hasPermission(mockMember, 'workplan', 'update'), true);
  assert.equal(hasPermission(mockMember, 'workplan', 'assign_assignee'), false);
  assert.equal(hasPermission(mockMember, 'incidents', 'assign_assignee'), false);
  assert.equal(hasPermission(mockMember, 'machines', 'assign_assignee'), false);
  assert.equal(hasPermission(mockMember, 'workplan', 'delete'), false);
  assert.equal(hasPermission(mockMember, 'workplan', 'export'), true);
});

test('Read-only preset member only has view permission', () => {
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'view'), true);
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'create'), false);
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'update'), false);
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'assign_assignee'), false);
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'delete'), false);
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'export'), false);
});

test('Permission alias mapping works for add/create and edit/update', () => {
  assert.equal(hasPermission(mockMember, 'workplan', 'add'), true);
  assert.equal(hasPermission(mockMember, 'workplan', 'edit'), true);
});

test('canEditTask and canDeleteTask enforce role-based rules', () => {
  const taskAssignedToMember: WorkTask = {
    id: 't-1',
    mainContent: 'Lắp ráp jig',
    status: 'Đang thực hiện',
    progress: 50,
    createdAt: '2026-12-01',
    detailContent: '',
    targetDate: '2026-12-10',
    assigneeId: 'mem-user',
    assigneeIds: ['mem-user'],
    attachments: [],
    notes: '',
  };

  const taskAssignedToOther: WorkTask = {
    id: 't-2',
    mainContent: 'Cài đặt PLC',
    status: 'Đang thực hiện',
    progress: 0,
    createdAt: '2026-12-01',
    detailContent: '',
    targetDate: '2026-12-10',
    assigneeId: 'mem-other',
    assigneeIds: ['mem-other'],
    attachments: [],
    notes: '',
  };

  // Admin can edit and delete any task
  assert.equal(canEditTask(mockAdmin, taskAssignedToMember), true);
  assert.equal(canDeleteTask(mockAdmin, taskAssignedToMember), true);
  assert.equal(canEditTask(mockAdmin, taskAssignedToOther), true);
  assert.equal(canDeleteTask(mockAdmin, taskAssignedToOther), true);

  // Assigned member can edit their own task
  assert.equal(canEditTask(mockMember, taskAssignedToMember), true);
  // Assigned member cannot delete task by default
  assert.equal(canDeleteTask(mockMember, taskAssignedToMember), false);
  // Member cannot edit task assigned to another if they lack global update or assign_assignee
  assert.equal(canEditTask(mockMember, taskAssignedToOther), false);
  assert.equal(canEditTask(mockReadOnlyMember, taskAssignedToOther), false);

  // Member granted assign_assignee + update on workplan can edit & reassign any task
  const memberWithAssign: TeamMember = {
    ...mockMember,
    permissions: {
      ...getDefaultMemberPermissions(),
      workplan: {
        ...getDefaultMemberPermissions().workplan,
        assign_assignee: true,
      },
    },
  };
  assert.equal(canAssignAssignee(memberWithAssign, 'workplan'), true);
  assert.equal(canAssignAssignee(memberWithAssign, 'incidents'), false);
  assert.equal(canEditTask(memberWithAssign, taskAssignedToOther), true);
});

test('normalizeTeamMember backfills default fields and permissions', () => {
  const legacyMember = {
    id: 'mem-99',
    name: 'Test Member',
    username: 'test',
  };
  const normalized = normalizeTeamMember(legacyMember as unknown as TeamMember);
  assert.ok(normalized);
  assert.equal(normalized.isAdmin, false);
  assert.ok(normalized.permissions);
  assert.equal(normalized.permissions.workplan?.view, true);
  assert.equal(normalized.permissions.workplan?.assign_assignee, false);
  assert.equal(normalized.status, 'Đang làm việc');
});

test('isUserAdmin accurately detects admin by flag, role name, or admin username', () => {
  assert.equal(isUserAdmin(mockAdmin), true);
  assert.equal(isUserAdmin({ ...mockMember, isAdmin: true }), true);
  assert.equal(isUserAdmin({ ...mockMember, role: 'Quản trị viên' }), true);
  assert.equal(isUserAdmin({ ...mockMember, role: 'Admin cấp cao' }), true);
  assert.equal(isUserAdmin({ ...mockMember, role: 'admin' }), true);
  assert.equal(isUserAdmin({ ...mockMember, username: 'admin' }), true);
  assert.equal(isUserAdmin({ ...mockMember, username: 'thoai.bv' }), true);
  assert.equal(isUserAdmin(mockMember), false);
  assert.equal(isUserAdmin(mockReadOnlyMember), false);
  assert.equal(isUserAdmin(null), false);
  assert.equal(isUserAdmin(undefined), false);
  assert.equal(isUserAdmin({ ...mockAdmin, isLocked: true }), false);
});

test('canManageOvertime accurately detects admin, assign_assignee grant, or overtime managers', () => {
  assert.equal(canManageOvertime(mockAdmin), true);
  assert.equal(canManageOvertime({ ...mockMember, role: 'Quản lý (Chấm OT)' }), true);
  assert.equal(canManageOvertime({ ...mockMember, role: 'Trưởng nhóm' }), true);
  assert.equal(
    canManageOvertime({
      ...mockMember,
      permissions: {
        ...getDefaultMemberPermissions(),
        overtime: { ...getDefaultMemberPermissions().overtime, assign_assignee: true },
      },
    }),
    true
  );
  assert.equal(canManageOvertime(mockMember), false);
  assert.equal(canManageOvertime(mockReadOnlyMember), false);
  assert.equal(canManageOvertime(null), false);
});

test('assign_assignee only applies to personnel-assignment modules and survives mergePermissions round-trip', () => {
  assert.equal(moduleSupportsAssignAssignee('workplan'), true);
  assert.equal(moduleSupportsAssignAssignee('incidents'), true);
  assert.equal(moduleSupportsAssignAssignee('machines'), true);
  assert.equal(moduleSupportsAssignAssignee('overtime'), true);
  assert.equal(moduleSupportsAssignAssignee('audit'), false);
  assert.equal(moduleSupportsAssignAssignee('summary'), false);
  assert.equal(moduleSupportsAssignAssignee('materials'), false);
  assert.equal(moduleSupportsAssignAssignee('spare-parts'), false);

  const merged = mergePermissions(
    {
      workplan: { view: true, create: true, update: true, assign_assignee: true },
      incidents: { view: true, create: true, update: true, assign_assignee: true },
      summary: { view: true, assign_assignee: true },
      audit: { view: true, assign_assignee: true },
    },
    false
  );
  assert.equal(merged.workplan.assign_assignee, true);
  assert.equal(merged.incidents.assign_assignee, true);
  assert.equal(merged.machines.assign_assignee, false);
  assert.equal(merged.summary.assign_assignee, false);
  assert.equal(merged.audit.assign_assignee, false);
});
