export type PersonalNoteLabel =
  | 'Bản nháp'
  | 'Ý tưởng kỹ thuật'
  | 'Việc cần nhớ'
  | 'Thông số máy'
  | 'Khác';

export const PERSONAL_NOTE_LABELS: readonly PersonalNoteLabel[] = [
  'Bản nháp',
  'Ý tưởng kỹ thuật',
  'Việc cần nhớ',
  'Thông số máy',
  'Khác',
] as const;

export type PersonalNoteColor =
  | 'default'
  | 'yellow'
  | 'sky'
  | 'mint'
  | 'peach';

export interface PersonalNoteColorMeta {
  id: PersonalNoteColor;
  label: string;
  swatchClass: string;
  cardClass: string;
  footerBorderClass: string;
}

export const PERSONAL_NOTE_COLORS: readonly PersonalNoteColorMeta[] = [
  {
    id: 'default',
    label: 'Trắng mặc định',
    swatchClass: 'bg-white border-slate-300 dark:bg-slate-800 dark:border-slate-600',
    cardClass:
      'preserve-light-surface bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-700',
    footerBorderClass: 'border-slate-100 dark:border-slate-800',
  },
  {
    id: 'yellow',
    label: 'Vàng nhạt',
    swatchClass: 'bg-[#FEF9C3] border-amber-300 dark:bg-amber-900/60 dark:border-amber-600',
    cardClass:
      'preserve-light-surface bg-[#FEF9C3] border-[#FDE047] dark:bg-amber-950/40 dark:border-amber-700/60',
    footerBorderClass: 'border-amber-200/70 dark:border-amber-800/50',
  },
  {
    id: 'sky',
    label: 'Xanh trời nhạt',
    swatchClass: 'bg-[#E0F2FE] border-sky-300 dark:bg-sky-900/60 dark:border-sky-600',
    cardClass:
      'preserve-light-surface bg-[#E0F2FE] border-[#7DD3FC] dark:bg-sky-950/40 dark:border-sky-700/60',
    footerBorderClass: 'border-sky-200/70 dark:border-sky-800/50',
  },
  {
    id: 'mint',
    label: 'Xanh lá nhạt',
    swatchClass: 'bg-[#DCFCE7] border-emerald-300 dark:bg-emerald-900/60 dark:border-emerald-600',
    cardClass:
      'preserve-light-surface bg-[#DCFCE7] border-[#86EFAC] dark:bg-emerald-950/40 dark:border-emerald-700/60',
    footerBorderClass: 'border-emerald-200/70 dark:border-emerald-800/50',
  },
  {
    id: 'peach',
    label: 'Cam nhạt',
    swatchClass: 'bg-[#FFEDD5] border-orange-300 dark:bg-orange-900/60 dark:border-orange-600',
    cardClass:
      'preserve-light-surface bg-[#FFEDD5] border-[#FDBA74] dark:bg-orange-950/40 dark:border-orange-700/60',
    footerBorderClass: 'border-orange-200/70 dark:border-orange-800/50',
  },
] as const;

export function getPersonalNoteColorMeta(
  color?: string
): PersonalNoteColorMeta {
  return (
    PERSONAL_NOTE_COLORS.find((item) => item.id === color) ??
    PERSONAL_NOTE_COLORS[0]
  );
}

export interface PersonalNote {
  id: string;
  userId: string;
  title: string;
  content: string;
  label: PersonalNoteLabel;
  color: PersonalNoteColor;
  machineId?: string;
  machineName?: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalNoteInput {
  title: string;
  content: string;
  label: PersonalNoteLabel;
  color: PersonalNoteColor;
  machineId?: string;
  machineName?: string;
  isPinned?: boolean;
}

export interface PersonalNoteFilter {
  search: string;
  label: 'all' | PersonalNoteLabel;
  machineId: string; // 'all', 'none', or specific machineId
}

export interface TaskPrefillDraft {
  machineId?: string;
  mainContent?: string;
  detailContent?: string;
  notes?: string;
}
