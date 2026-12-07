import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canDeleteTask,
  canEditTask,
  canManageOvertime,
  getDefaultAdminPermissions,
  getDefaultMemberPermissions,
  getPermissionsPreset,
  hasPermission,
  isUserAdmin,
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
});

test('Non-admin member cannot access settings module regardless of permission overrides', () => {
  assert.equal(hasPermission(mockMember, 'settings', 'view'), false);
  assert.equal(hasPermission(mockMember, 'settings', 'create'), false);
  assert.equal(hasPermission(mockReadOnlyMember, 'settings', 'view'), false);
});

test('Standard member has default permissions (view, create, update) on regular modules but not delete', () => {
  assert.equal(hasPermission(mockMember, 'workplan', 'view'), true);
  assert.equal(hasPermission(mockMember, 'workplan', 'create'), true);
  assert.equal(hasPermission(mockMember, 'workplan', 'update'), true);
  assert.equal(hasPermission(mockMember, 'workplan', 'delete'), false);
  assert.equal(hasPermission(mockMember, 'workplan', 'export'), true);
});

test('Read-only preset member only has view permission', () => {
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'view'), true);
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'create'), false);
  assert.equal(hasPermission(mockReadOnlyMember, 'machines', 'update'), false);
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
    status: 'Đang làm',
    progress: 50,
    priority: 'high',
    assigneeId: 'mem-user',
    assigneeIds: ['mem-user'],
    createdAt: '2026-12-01',
    targetDate: '2026-12-10',
    attachments: [],
  };

  const taskAssignedToOther: WorkTask = {
    id: 't-2',
    mainContent: 'Cài đặt PLC',
    status: 'Chưa bắt đầu',
    progress: 0,
    priority: 'medium',
    assigneeId: 'mem-other',
    assigneeIds: ['mem-other'],
    createdAt: '2026-12-01',
    targetDate: '2026-12-10',
    attachments: [],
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
  // Member cannot edit task assigned to another if they lack global update
  assert.equal(canEditTask(mockReadOnlyMember, taskAssignedToOther), false);
});

test('normalizeTeamMember backfills default fields and permissions', () => {
  const legacyMember = {
    id: 'mem-99',
    name: 'Test Member',
    username: 'test',
  };
  const normalized = normalizeTeamMember(legacyMember as unknown as TeamMember);
  assert.equal(normalized.isAdmin, false);
  assert.ok(normalized.permissions);
  assert.equal(normalized.permissions.workplan.view, true);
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

test('canManageOvertime accurately detects admin or overtime managers', () => {
  assert.equal(canManageOvertime(mockAdmin), true);
  assert.equal(canManageOvertime({ ...mockMember, role: 'Quản lý (Chấm OT)' }), true);
  assert.equal(canManageOvertime({ ...mockMember, role: 'Trưởng nhóm' }), true);
  assert.equal(canManageOvertime(mockMember), false);
  assert.equal(canManageOvertime(mockReadOnlyMember), false);
  assert.equal(canManageOvertime(null), false);
});
