/**
 * BuildZync Commercial Finance, Owner Claims & Payment Verification Models (M6-10)
 *
 * Governs:
 * - 4 Executive Financial KPIs (Revised Contract Value, Owner Cash Verified, Actual Cost + Accrued, Projected Margin)
 * - 4 Finance Accounting Sub-Tabs (Budget Stages, Pending Claims, Payment History, Site Expenses)
 * - 3-Category Milestone Claims (Planned Base, Variation Extra, Unforeseen Extra)
 * - Owner External Remittance Proof (Bank slip evidence, transfer reference, sent amount)
 * - PM-Only Bank Credit Verification & Official Receipt Issuance
 * - Partial Payment Verification & Remaining Balance Tracking
 * - Payment Discrepancy & Reconciliation Exceptions
 * - Chronological Owner Payment History Ledger
 */

export type ClaimCategory =
  | 'MilestoneProgress'
  | 'MaterialAdvance'
  | 'LabourDraw'
  | 'MachineryExtra';

export type ClaimStatus =
  | 'Draft'
  | 'Submitted'
  | 'Approved'
  | 'Rejected'
  | 'ClarificationRequested'
  | 'PaidSent'
  | 'PartiallyPaid'
  | 'PaidAcknowledged'
  | 'Disputed';

export type PaymentMethod =
  | 'BankTransfer'
  | 'OnlineDeposit'
  | 'Cheque'
  | 'DirectRemittance';

export type FinanceSubTab = 'stages' | 'claims' | 'history' | 'expenses';

export type ExpenseCategory =
  | 'Materials'
  | 'Labor'
  | 'Equipment'
  | 'Overhead'
  | 'VendorInvoice'
  | 'RegulatoryFee';

export interface ClaimRemittance {
  id: string;
  claimId: string;
  projectId: string;
  referenceNumber: string; // External bank transfer reference (e.g. TXN-COM-88392)
  bankName: string; // Sending or clearing bank (e.g. Commercial Bank of Ceylon)
  paymentMethod: PaymentMethod;
  amountSentLkr: number;
  dateSent: string;
  slipUrl?: string;
  slipFileName?: string;
  slipFileAssetId?: string;
  receiptFileName?: string;
  receiptMimeType?: string;
  contractorAcknowledged: boolean;
  amountAcknowledgedLkr: number | null;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  isDiscrepancy: boolean;
  disputeNotes?: string;
  officialReceiptNumber?: string; // Synthetic receipt ref issued upon PM verification (e.g. REC-2026-001)
}

export interface MilestoneClaim {
  id: string;
  projectId: string;
  claimNumber: string; // e.g. CLM-001
  milestoneId: string;
  milestoneTitle: string;
  claimCategory: ClaimCategory;
  linkedAttendanceIds?: string[];
  title: string;
  supportingEvidenceTitle: string;
  evidenceFiles: string[];
  claimAmountLkr: number;
  plannedBaseCostLkr: number;
  variationExtraCostLkr: number;
  unforeseenExtraCostLkr: number;
  extraCostReason: string | null;
  status: ClaimStatus;
  ownerDecisionNotes?: string;
  submittedAt: string;
  verifiedAmountLkr: number;
  outstandingBalanceLkr: number;
  remittances: ClaimRemittance[];
}

export interface ContractorExpense {
  id: string;
  projectId: string;
  milestoneId?: string;
  category: ExpenseCategory;
  description: string;
  vendorOrRecipient: string;
  amountLkr: number;
  date: string;
  receiptNumber?: string;
  isPaid: boolean;
}

export interface StageCostSummary {
  milestoneId: string;
  milestoneTitle: string;
  weightPct: number;
  percentComplete: number;
  status: string;
  agreedPriceLkr: number;
  materialsDisbursedLkr: number;
  materialsCommittedPoLkr: number;
  materialsTotalLkr: number;
  salariesPaidLkr: number;
  salariesAccruedLkr: number;
  salariesTotalLkr: number;
  machineryLkr: number;
  overheadLkr: number;
  totalCostLkr: number;
  burnPct: number;
  remainingBudgetLkr: number;
  ownerVerifiedReceivedLkr: number;
  ownerClaimedInFlightLkr: number;
  healthTone: 'healthy' | 'warning' | 'overrun';
}

export interface EnrichedPaymentRow {
  payment: ClaimRemittance;
  claim?: MilestoneClaim;
  categoryLabel: string;
  purposeTitle: string;
  stageTitle: string;
}

export interface CreateClaimDto {
  projectId: string;
  milestoneId: string;
  claimCategory: ClaimCategory;
  title: string;
  supportingEvidenceTitle?: string;
  plannedBaseCostLkr: number;
  variationExtraCostLkr?: number;
  unforeseenExtraCostLkr?: number;
  extraCostReason?: string;
  isDraft?: boolean;
}

export interface VerifyBankCreditDto {
  claimId: string;
  remittanceId: string;
  actualAmountLkr: number;
  bankCreditDate?: string;
  bankTransactionRef?: string;
  verificationNote?: string;
  projectIdFallback?: string;
  amountSentFallbackLkr?: number;
}

export interface RecordPaymentDisputeDto {
  claimId: string;
  remittanceId: string;
  disputeNotes: string;
}

export interface AccruedPoolShift {
  id: string;
  date: string;
  workerName: string;
  trade: string;
  milestoneId: string;
  milestoneTitle?: string;
  taskId?: string | null;
  taskTitle?: string | null;
  shiftHours: number;
  overtimeHours?: number;
  overtimePayLkr?: number;
  calculatedWageLkr: number;
  isMusterVerified?: boolean;
  musterStatus?: string;
}

export interface SettlePayrollDto {
  projectId: string;
  shiftIds: string[];
  paymentMode: string;
  paymentDate?: string;
  notes?: string;
}

export interface SettlePayrollResponse {
  settledShiftIds: string[];
  expensesCreated: ContractorExpense[];
  totalPaidLkr: number;
}

export interface FinanceOpResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}
