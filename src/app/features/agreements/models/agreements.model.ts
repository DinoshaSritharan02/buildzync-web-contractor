/**
 * BuildZync Agreement Domain Models & Wire DTOs
 * Task M3-04 — Contractor Agreement Review & Exact-Version Dual Confirmation
 * Aligned with Shared API Contract v2.4, Database v3.2 & Master BRD v2.2
 */

export type AgreementStatus =
  | 'Draft'
  | 'PendingConfirmation'
  | 'ContractorConfirmed'
  | 'OwnerConfirmed'
  | 'ActiveConfirmed'
  | 'Active'
  | 'ReturnedForAmendment'
  | 'Superseded'
  | 'Cancelled';

export interface PaymentMilestoneScheduleItem {
  milestoneNumber: number;
  name: string;
  percentage: number;
  amountLkr: number;
  description: string;
}

export interface PartyConfirmationRecord {
  isConfirmed: boolean;
  confirmedBy?: string;
  confirmedAt?: string;
  role?: string;
  versionConfirmed?: number;
}

export interface AgreementAmendmentRecord {
  amendmentId: string;
  requestedBy: string;
  requestedRole: string;
  requestedAt: string;
  reason: string;
  version: number;
}

export interface AgreementDetailResponse {
  agreementId: string;
  agreementNumber: string;
  tenderId: string;
  projectId: string;
  projectTitle: string;
  contractorOrgId: string;
  contractorName: string;
  ownerName: string;
  selectedQuotationId: string;
  selectedQuotationVersion: number;
  version: number;
  contractSumLkr: number;
  currency: string;
  durationMonths: number;
  proposedStartDate?: string;
  proposedEndDate?: string;
  retentionPercentage: number;
  defectLiabilityMonths: number;
  hasUploadedDocument?: boolean;
  agreementDocumentName?: string | null;
  agreementDocumentUrl?: string | null;
  agreementDocumentFileAssetId?: string | null;
  agreementDocumentSizeBytes?: number | null;
  agreementDocumentUploadedAt?: string | null;
  paymentScheduleSummary: PaymentMilestoneScheduleItem[];
  contractorConfirmation: PartyConfirmationRecord;
  ownerConfirmation: PartyConfirmationRecord;
  status: AgreementStatus;
  fingerprint?: string;
  rowVersion?: string;
  isActivated: boolean;
  unlockedSiteAddress?: string;
  createdAt: string;
  updatedAt: string;
  amendmentHistory: AgreementAmendmentRecord[];
}

export interface ContractorAgreementConfirmRequest {
  agreementId: string;
  expectedVersion: number;
  expectedFingerprint?: string;
  expectedRowVersion?: number;
  signatoryName: string;
  timestamp: string;
  legalAcknowledgment: boolean;
}

/**
 * Authoritative server-issued confirmation receipt (Successful 200 OK)
 */
export interface AgreementActivationReceipt {
  receiptId: string;
  agreementId: string;
  agreementNumber: string;
  version: number;
  signatoryName: string;
  signatoryRole: string;
  confirmedAt: string;
  status: 'ContractorConfirmed' | 'ActiveConfirmed';
  isProjectActivated: boolean;
  activeProjectId?: string;
  unlockedSiteAddress?: string;
  isServerIssued?: boolean;
}

export interface AgreementReturnRequest {
  reason: string;
  expectedVersion: number;
  expectedRowVersion?: number;
}

/**
 * Client-Side Local Pre-Flight Validation Diagnostic
 * Emitted when local validation fails BEFORE sending to backend.
 * Carries NO fabricated server receipt ID.
 */
export interface LocalValidationDiagnostic {
  agreementId: string;
  attemptedVersion: number;
  authoritativeVersion: number;
  timestamp: string;
  reason: string;
  isLocalDiagnostic: true;
}

/**
 * Server-Issued Concurrency Conflict Receipt (HTTP 409 / 412)
 * Emitted only when backend rejects confirmation due to concurrent version conflict.
 */
export interface ServerConflictAuditReceipt {
  serverCorrelationId: string;
  agreementId: string;
  attemptedVersion: number;
  authoritativeVersion: number;
  rejectedAt: string;
  reason: string;
  status: 'Conflict_VersionMismatch' | 'Rejected_VersionMismatch';
  httpStatus?: number;
  isServerIssued: true;
}

/**
 * Backward compatibility alias for server conflict audit receipts
 */
export type ChangedVersionAuditReceipt = ServerConflictAuditReceipt;
