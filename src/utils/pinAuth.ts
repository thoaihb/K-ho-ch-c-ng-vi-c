import { TeamMember } from '../types/workplan';

export const DEFAULT_MEMBER_PIN = '1234';
export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 8;

export const TEAM_MEMBERS_PIN_SQL =
  "ALTER TABLE public.team_members ADD COLUMN IF NOT EXISTS pin text DEFAULT '1234';";

export const INVALID_PIN_ERROR_MESSAGE =
  'Mã PIN không chính xác, vui lòng thử lại';

const VALID_PIN_PATTERN = /^[a-zA-Z0-9]{4,8}$/;

/**
 * Resolves the effective login PIN/password for a member.
 * Backwards-compatible order:
 * 1. Explicit `pin` field (if non-empty)
 * 2. Legacy `password` field (if non-empty)
 * 3. Default first-time PIN `'1234'`
 */
export function resolveEffectiveMemberPin(
  member: Pick<TeamMember, 'pin' | 'password'> | null | undefined
): string {
  if (!member) return DEFAULT_MEMBER_PIN;
  const rawPin = typeof member.pin === 'string' ? member.pin.trim() : '';
  if (rawPin.length > 0) return rawPin;
  const rawPwd =
    typeof member.password === 'string' ? member.password.trim() : '';
  if (rawPwd.length > 0) return rawPwd;
  return DEFAULT_MEMBER_PIN;
}

/**
 * Returns true if the member has not configured a custom PIN/password yet
 * (or is still using the default first-time PIN '1234').
 */
export function isUsingDefaultPin(
  member: Pick<TeamMember, 'pin' | 'password' | 'hasCustomPin'> | null | undefined
): boolean {
  if (!member) return true;
  if (member.hasCustomPin === false) return true;
  return resolveEffectiveMemberPin(member) === DEFAULT_MEMBER_PIN;
}

export function verifyMemberPin(
  member: Pick<TeamMember, 'pin' | 'password' | 'isLocked'> | null | undefined,
  inputPin: string
): boolean {
  if (!member || member.isLocked) return false;
  const expected = resolveEffectiveMemberPin(member);
  return inputPin === expected;
}

export interface PinValidationResult {
  ok: boolean;
  error?: string;
  normalizedPin?: string;
}

export function validateNewPinFormat(rawPin: string): PinValidationResult {
  const trimmed = rawPin.trim();
  if (!trimmed) {
    return { ok: false, error: 'Vui lòng nhập mã PIN mới.' };
  }
  if (trimmed.length < PIN_MIN_LENGTH || trimmed.length > PIN_MAX_LENGTH) {
    return {
      ok: false,
      error: `Mã PIN mới phải có từ ${PIN_MIN_LENGTH} đến ${PIN_MAX_LENGTH} ký tự (số hoặc chữ).`,
    };
  }
  if (!VALID_PIN_PATTERN.test(trimmed)) {
    return {
      ok: false,
      error: 'Mã PIN chỉ được chứa chữ cái không dấu và chữ số (không có khoảng trắng).',
    };
  }
  return { ok: true, normalizedPin: trimmed };
}

export function validateSelfPinChange(params: {
  member: Pick<TeamMember, 'pin' | 'password' | 'isLocked'>;
  currentPin: string;
  newPin: string;
  confirmPin: string;
}): PinValidationResult {
  const { member, currentPin, newPin, confirmPin } = params;
  if (!currentPin.trim()) {
    return { ok: false, error: 'Vui lòng nhập mã PIN hiện tại.' };
  }
  if (!verifyMemberPin(member, currentPin.trim())) {
    return { ok: false, error: 'Mã PIN hiện tại không chính xác.' };
  }

  const formatCheck = validateNewPinFormat(newPin);
  if (!formatCheck.ok || !formatCheck.normalizedPin) {
    return formatCheck;
  }

  if (confirmPin.trim() !== formatCheck.normalizedPin) {
    return {
      ok: false,
      error: 'Xác nhận mã PIN mới không khớp. Vui lòng kiểm tra lại.',
    };
  }

  if (formatCheck.normalizedPin === resolveEffectiveMemberPin(member)) {
    return {
      ok: false,
      error: 'Mã PIN mới phải khác với mã PIN hiện tại.',
    };
  }

  return { ok: true, normalizedPin: formatCheck.normalizedPin };
}

export function buildSelfPinChangeAuditMessage(): string {
  return 'Đã đổi mã PIN đăng nhập';
}

export function buildAdminResetPinAuditMessage(
  targetMember: Pick<TeamMember, 'name' | 'username'>,
  isDefaultReset: boolean
): string {
  return isDefaultReset
    ? `Quản trị viên đã đặt lại mã PIN đăng nhập về mặc định cho "${targetMember.name}" (@${targetMember.username})`
    : `Quản trị viên đã cấp lại mã PIN đăng nhập mới cho "${targetMember.name}" (@${targetMember.username})`;
}
