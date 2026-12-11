import React, { useEffect, useState } from 'react';
import { TeamMember } from '../types/workplan';
import {
  getInitials,
  resolveMemberAvatarUrl,
  sanitizeAvatarHttpUrl,
} from '../utils/rbac';

export type MemberAvatarSize = '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

const SIZE_CLASSES: Record<MemberAvatarSize, string> = {
  '2xs': 'w-5 h-5 text-[9px]',
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-7 h-7 text-[11px]',
  md: 'w-8 h-8 text-xs',
  lg: 'w-10 h-10 text-sm',
  xl: 'w-14 h-14 text-lg',
  '2xl': 'w-16 h-16 text-xl',
};

interface MemberAvatarProps {
  member?: Partial<TeamMember> | null;
  name?: string;
  avatarUrl?: string;
  avatarColor?: string;
  size?: MemberAvatarSize;
  className?: string;
  ringClassName?: string;
  title?: string;
  alt?: string;
}

export const MemberAvatar: React.FC<MemberAvatarProps> = ({
  member,
  name,
  avatarUrl,
  avatarColor,
  size = 'sm',
  className = '',
  ringClassName = '',
  title,
  alt,
}) => {
  const resolvedName = (member?.name || name || 'TV').trim() || 'TV';
  const resolvedColor = member?.avatarColor || avatarColor || '#2563EB';
  const resolvedUrl =
    resolveMemberAvatarUrl(member) || sanitizeAvatarHttpUrl(avatarUrl);

  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolvedUrl]);

  const sizeClass = SIZE_CLASSES[size];

  if (resolvedUrl && !imgError) {
    return (
      <img
        src={resolvedUrl}
        alt={alt ?? resolvedName}
        title={title ?? resolvedName}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 bg-slate-100 dark:bg-slate-800 ${ringClassName} ${className}`.trim()}
      />
    );
  }

  return (
    <span
      title={title ?? resolvedName}
      aria-label={alt ?? resolvedName}
      className={`${sizeClass} rounded-full flex items-center justify-center font-bold text-white shrink-0 select-none ${ringClassName} ${className}`.trim()}
      style={{ backgroundColor: resolvedColor }}
    >
      {getInitials(resolvedName)}
    </span>
  );
};
