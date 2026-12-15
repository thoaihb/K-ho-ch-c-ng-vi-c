import test from 'node:test';
import assert from 'node:assert/strict';
import { MaterialItem } from '../types/workplan';
import {
  DEFAULT_LOAN_IN_PROJECT_NAME,
  DEFAULT_LOAN_OUT_PROJECT_NAME,
  buildLoanMaterialPayload,
  buildLoanReturnPayload,
  buildLoanZaloMessage,
  computeEffectiveLoanStatus,
  computeLoanOverdueDays,
  computeLoanSummaryStats,
  filterLoanItems,
  isLoanItem,
  isLoanProject,
  parseLoanNotes,
  toLoanViewItem,
} from './loans';
import {
  DEFAULT_SPARE_PART_PROJECT_NAME,
  splitMaterialsAndSpareParts,
  splitMaterialsByCategory,
} from './spareParts';

test('isLoanProject and splitMaterialsByCategory isolate loan records from purchase and spare-part lists', () => {
  assert.equal(isLoanProject('[LOAN_OUT] Cho nhóm khác vay'), true);
  assert.equal(isLoanProject('[LOAN_IN] Nhóm mình đi vay'), true);
  assert.equal(isLoanProject(DEFAULT_SPARE_PART_PROJECT_NAME), false);
  assert.equal(isLoanProject('Máy cắt phôi AUTO 1'), false);

  const items: MaterialItem[] = [
    {
      id: 'm1',
      name: 'Xy lanh SMC',
      specCode: 'CDJ2B16-50Z',
      quantity: 2,
      unit: 'PCS',
      projectName: 'Máy lắp ráp A1',
      status: 'Cần đặt',
      notes: '',
      updatedAt: '2026-04-01',
    },
    {
      id: 'sp1',
      name: 'Cảm biến Omron',
      specCode: 'E2E-X5ME1',
      quantity: 5,
      unit: 'PCS',
      projectName: DEFAULT_SPARE_PART_PROJECT_NAME,
      status: 'Đã về kho',
      notes: '[SP_META]{"partCode":"LK-001","minStock":2}[/SP_META]',
      updatedAt: '2026-04-01',
    },
    {
      id: 'ln1',
      name: 'Phôi Bakelite',
      specCode: '10mm 300x400',
      quantity: 3,
      unit: 'tấm',
      projectName: DEFAULT_LOAN_OUT_PROJECT_NAME,
      status: 'Cần đặt',
      notes: '',
      updatedAt: '2026-04-01',
    },
  ];

  const legacySplit = splitMaterialsAndSpareParts(items);
  assert.equal(legacySplit.purchaseMaterials.length, 1);
  assert.equal(legacySplit.purchaseMaterials[0]?.id, 'm1');
  assert.equal(legacySplit.sparePartMaterials.length, 1);
  assert.equal(legacySplit.sparePartMaterials[0]?.id, 'sp1');

  const fullSplit = splitMaterialsByCategory(items);
  assert.equal(fullSplit.purchaseMaterials.length, 1);
  assert.equal(fullSplit.sparePartMaterials.length, 1);
  assert.equal(fullSplit.loanMaterials.length, 1);
  assert.equal(fullSplit.loanMaterials[0]?.id, 'ln1');
  assert.equal(isLoanItem(fullSplit.loanMaterials[0]!), true);
});

test('buildLoanMaterialPayload and toLoanViewItem round-trip metadata and compute overdue days', () => {
  const payload = buildLoanMaterialPayload(
    {
      loanDirection: 'OUT',
      itemName: 'Máy cắt cầm tay',
      specs: 'Makita GA4030',
      quantity: 1,
      unit: 'cái',
      borrowTime: '2026-04-01 08:30',
      expectedReturnDate: '2026-04-05',
      borrowerName: 'Anh Hùng - Nhóm JIG',
      lenderName: 'Bùi Văn Thoại - AUTO 1',
      status: 'BORROWING',
      imageUrl: 'https://lh3.googleusercontent.com/d/abc123',
      userNote: 'Kèm 2 đá cắt',
    },
    '2026-04-08'
  );

  assert.equal(payload.projectName, DEFAULT_LOAN_OUT_PROJECT_NAME);
  assert.equal(payload.status, 'Cần đặt');

  const parsed = parseLoanNotes(payload.notes, payload);
  assert.equal(parsed.loanDirection, 'OUT');
  assert.equal(parsed.borrowerName, 'Anh Hùng - Nhóm JIG');
  assert.equal(parsed.lenderName, 'Bùi Văn Thoại - AUTO 1');
  assert.equal(parsed.userNote, 'Kèm 2 đá cắt');

  const viewOnTime = toLoanViewItem(
    { ...payload, id: 'ln-test-1', updatedAt: '2026-04-01' },
    '2026-04-05'
  );
  assert.equal(viewOnTime.status, 'BORROWING');
  assert.equal(viewOnTime.overdueDays, 0);

  const viewOverdue = toLoanViewItem(
    { ...payload, id: 'ln-test-1', updatedAt: '2026-04-01' },
    '2026-04-08'
  );
  assert.equal(viewOverdue.status, 'OVERDUE');
  assert.equal(viewOverdue.overdueDays, 3);
  assert.equal(computeLoanOverdueDays('2026-04-05', '2026-04-08'), 3);
  assert.equal(computeEffectiveLoanStatus('RETURNED', '2026-04-05', '2026-04-08'), 'RETURNED');
});

test('buildLoanReturnPayload marks item returned with timestamp and appends return note', () => {
  const payload = buildLoanMaterialPayload(
    {
      loanDirection: 'IN',
      itemName: 'Đồng hồ so Mitutoyo',
      specs: '0.01mm',
      quantity: 2,
      unit: 'cái',
      borrowTime: '2026-04-02 09:00',
      expectedReturnDate: '2026-04-04',
      borrowerName: 'Nguyễn Văn A - AUTO 1',
      lenderName: 'Bảo trì',
      status: 'BORROWING',
      userNote: 'Cân chỉnh băng tải',
    },
    '2026-04-06'
  );
  assert.equal(payload.projectName, DEFAULT_LOAN_IN_PROJECT_NAME);

  const view = toLoanViewItem(
    { ...payload, id: 'ln-in-1', updatedAt: '2026-04-02' },
    '2026-04-06'
  );
  assert.equal(view.status, 'OVERDUE');

  const returnedPayload = buildLoanReturnPayload(view, {
    actualReturnDate: '2026-04-06 15:20',
    returnNote: 'Đồ nguyên vẹn, đầy đủ hộp',
  });
  assert.equal(returnedPayload.status, 'Đã về kho');

  const returnedView = toLoanViewItem(
    { ...returnedPayload, id: 'ln-in-1', updatedAt: '2026-04-06' },
    '2026-04-10'
  );
  assert.equal(returnedView.status, 'RETURNED');
  assert.equal(returnedView.overdueDays, 0);
  assert.equal(returnedView.actualReturnDate, '2026-04-06 15:20');
  assert.match(returnedView.userNote, /Đồ nguyên vẹn, đầy đủ hộp/);
});

test('computeLoanSummaryStats, filterLoanItems, and buildLoanZaloMessage behave accurately', () => {
  const mkItem = (
    id: string,
    dir: 'OUT' | 'IN',
    expectedReturnDate: string,
    status: 'BORROWING' | 'RETURNED',
    name: string,
    borrowerName: string
  ) =>
    toLoanViewItem(
      {
        ...buildLoanMaterialPayload(
          {
            loanDirection: dir,
            itemName: name,
            specs: '',
            quantity: 1,
            unit: 'PCS',
            borrowTime: '2026-04-01 08:00',
            expectedReturnDate,
            borrowerName,
            lenderName: 'Nhóm AUTO 1',
            status,
            userNote: '',
          },
          '2026-04-10'
        ),
        id,
        updatedAt: '2026-04-01',
      },
      '2026-04-10'
    );

  const list = [
    mkItem('1', 'OUT', '2026-04-12', 'BORROWING', 'Máy khoan pin', 'Nhóm JIG'),
    mkItem('2', 'OUT', '2026-04-05', 'BORROWING', 'Phôi Bakelite', 'Nhóm AUTO 2'),
    mkItem('3', 'IN', '2026-04-08', 'BORROWING', 'Máy cưa', 'AUTO 1'),
    mkItem('4', 'OUT', '2026-04-02', 'RETURNED', 'Thước cặp', 'KCS'),
  ];

  const stats = computeLoanSummaryStats(list);
  assert.equal(stats.total, 4);
  assert.equal(stats.outBorrowing, 2);
  assert.equal(stats.inBorrowing, 1);
  assert.equal(stats.overdue, 2);
  assert.equal(stats.returned, 1);

  const overdueOnly = filterLoanItems(list, {
    direction: 'all',
    status: 'OVERDUE',
    search: '',
  });
  assert.deepEqual(
    overdueOnly.map((i) => i.id),
    ['2', '3']
  );

  const searchJig = filterLoanItems(list, {
    direction: 'OUT',
    status: 'UNRETURNED',
    search: 'nhom jig',
  });
  assert.deepEqual(
    searchJig.map((i) => i.id),
    ['1']
  );

  const zaloMsg = buildLoanZaloMessage(list[1]!);
  assert.match(zaloMsg, /\[CHO VAY ĐỒ - AUTO 1\]/);
  assert.match(zaloMsg, /Phôi Bakelite/);
  assert.match(zaloMsg, /Quá hạn 5 ngày/);
});
