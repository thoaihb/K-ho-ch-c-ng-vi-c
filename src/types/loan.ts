import { MaterialItem } from './workplan';

export type LoanDirection = 'OUT' | 'IN';

export type LoanRawStatus = 'BORROWING' | 'RETURNED';

export type LoanComputedStatus = 'BORROWING' | 'OVERDUE' | 'RETURNED';

export type LoanDirectionFilter = 'all' | LoanDirection;

export type LoanStatusFilter =
  | 'all'
  | 'UNRETURNED'
  | 'BORROWING'
  | 'OVERDUE'
  | 'RETURNED';

export interface LoanMetadata {
  loanDirection: LoanDirection;
  itemName: string;
  specs: string;
  quantity: number;
  unit: string;
  borrowTime: string;
  expectedReturnDate: string; // YYYY-MM-DD
  actualReturnDate?: string;
  borrowerName: string;
  lenderName: string;
  status: LoanComputedStatus;
  userNote: string;
}

export interface LoanViewItem {
  raw: MaterialItem;
  id: string;
  loanDirection: LoanDirection;
  itemName: string;
  specs: string;
  quantity: number;
  unit: string;
  borrowTime: string;
  expectedReturnDate: string;
  actualReturnDate?: string;
  borrowerName: string;
  lenderName: string;
  status: LoanComputedStatus;
  overdueDays: number;
  imageUrl?: string;
  userNote: string;
  updatedAt: string;
}

export interface LoanFilter {
  direction: LoanDirectionFilter;
  status: LoanStatusFilter;
  search: string;
}

export interface LoanSummaryStats {
  total: number;
  outBorrowing: number;
  inBorrowing: number;
  overdue: number;
  returned: number;
}

export interface LoanFormPayloadInput {
  loanDirection: LoanDirection;
  itemName: string;
  specs: string;
  quantity: number;
  unit: string;
  borrowTime: string;
  expectedReturnDate: string;
  actualReturnDate?: string;
  borrowerName: string;
  lenderName: string;
  status: LoanRawStatus;
  imageUrl?: string;
  userNote: string;
}
