import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_MEMBER_PIN,
  INVALID_PIN_ERROR_MESSAGE,
  TEAM_MEMBERS_PIN_SQL,
  buildAdminResetPinAuditMessage,
  buildSelfPinChangeAuditMessage,
  isUsingDefaultPin,
  resolveEffectiveMemberPin,
  validateNewPinFormat,
  validateSelfPinChange,
  verifyMemberPin,
} from './pinAuth';
import { mapMemberFromRow, mapMemberToRow } from '../services/supabaseSync';

test('resolveEffectiveMemberPin supports explicit pin, legacy password, and 1234 backwards-compatible fallback', () => {
  assert.equal(resolveEffectiveMemberPin({ pin: '8899', password: '123' }), '8899');
  assert.equal(resolveEffectiveMemberPin({ pin: '', password: 'legacy99' }), 'legacy99');
  assert.equal(resolveEffectiveMemberPin({ pin: undefined, password: '' }), DEFAULT_MEMBER_PIN);
  assert.equal(resolveEffectiveMemberPin({ pin: undefined, password: undefined }), '1234');
  assert.equal(resolveEffectiveMemberPin(null), '1234');
});

test('verifyMemberPin authenticates matching PINs and blocks wrong PINs or locked accounts', () => {
  const activeMember = { pin: '4567', password: '4567', isLocked: false };
  assert.equal(verifyMemberPin(activeMember, '4567'), true);
  assert.equal(verifyMemberPin(activeMember, '1234'), false);

  const defaultMember = { pin: undefined, password: undefined, isLocked: false };
  assert.equal(verifyMemberPin(defaultMember, '1234'), true);
  assert.equal(isUsingDefaultPin(defaultMember), true);

  const lockedMember = { pin: '1234', password: '1234', isLocked: true };
  assert.equal(verifyMemberPin(lockedMember, '1234'), false);
  assert.equal(INVALID_PIN_ERROR_MESSAGE, 'Mã PIN không chính xác, vui lòng thử lại');
});

test('validateNewPinFormat enforces 4 to 8 alphanumeric characters without spaces', () => {
  assert.equal(validateNewPinFormat('123').ok, false);
  assert.equal(validateNewPinFormat('123456789').ok, false);
  assert.equal(validateNewPinFormat('12 34').ok, false);
  assert.equal(validateNewPinFormat('12@#').ok, false);
  assert.deepEqual(validateNewPinFormat(' 5678 '), {
    ok: true,
    normalizedPin: '5678',
  });
  assert.deepEqual(validateNewPinFormat('auto2026'), {
    ok: true,
    normalizedPin: 'auto2026',
  });
});

test('validateSelfPinChange verifies current PIN, format, confirmation, and non-duplicate rule', () => {
  const member = { pin: '1234', password: '1234', isLocked: false };

  assert.equal(
    validateSelfPinChange({
      member,
      currentPin: '9999',
      newPin: '5678',
      confirmPin: '5678',
    }).ok,
    false
  );

  assert.equal(
    validateSelfPinChange({
      member,
      currentPin: '1234',
      newPin: '5678',
      confirmPin: '5679',
    }).ok,
    false
  );

  assert.equal(
    validateSelfPinChange({
      member,
      currentPin: '1234',
      newPin: '1234',
      confirmPin: '1234',
    }).ok,
    false
  );

  assert.deepEqual(
    validateSelfPinChange({
      member,
      currentPin: '1234',
      newPin: '2468',
      confirmPin: '2468',
    }),
    { ok: true, normalizedPin: '2468' }
  );
});

test('audit log messages never contain sensitive PIN values', () => {
  const selfLog = buildSelfPinChangeAuditMessage();
  assert.equal(selfLog, 'Đã đổi mã PIN đăng nhập');

  const resetDefaultLog = buildAdminResetPinAuditMessage(
    { name: 'Nguyễn Văn Bằng', username: 'bang.nguyen' },
    true
  );
  assert.ok(resetDefaultLog.includes('Nguyễn Văn Bằng'));
  assert.equal(resetDefaultLog.includes('1234'), false);

  const resetCustomLog = buildAdminResetPinAuditMessage(
    { name: 'Lê Mạnh Chiến', username: 'chien.le' },
    false
  );
  assert.ok(resetCustomLog.includes('Lê Mạnh Chiến'));
  assert.equal(resetCustomLog.includes('9876'), false);
});

test('Supabase member mappers round-trip pin column, default null pin to 1234, and expose exact ALTER TABLE SQL', () => {
  const nullPinMember = mapMemberFromRow({
    id: 'mem-null-pin',
    name: 'Kỹ sư Mới',
    role: 'Kỹ sư PLC',
    username: 'kysu.moi',
    pin: null,
    password: '',
  });
  assert.equal(nullPinMember.pin, '1234');
  assert.equal(nullPinMember.hasCustomPin, false);
  assert.equal(isUsingDefaultPin(nullPinMember), true);

  const customPinMember = mapMemberFromRow({
    id: 'mem-custom-pin',
    name: 'Bùi Văn Thoại',
    role: 'Trưởng nhóm',
    username: 'admin',
    pin: '202699',
  });
  assert.equal(customPinMember.pin, '202699');
  assert.equal(customPinMember.hasCustomPin, true);

  const row = mapMemberToRow(customPinMember);
  assert.equal(row.pin, '202699');
  assert.equal(row.password, '202699');

  assert.equal(
    TEAM_MEMBERS_PIN_SQL,
    "ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS pin text DEFAULT '1234';"
  );
});
