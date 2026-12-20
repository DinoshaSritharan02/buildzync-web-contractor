export type InvitationStatus =
  | 'PendingResponse'
  | 'Accepted'
  | 'QuoteSubmitted'
  | 'Awarded'
  | 'NotSelected'
  | 'Declined'
  | 'Expired'
  | 'Withdrawn'
  | 'Cancelled';

export type TenderFilterMode = 'ALL' | 'TENDER' | 'DIRECT';

export type TenderDeclineReasonCode =
  | 'CAPACITY_CONSTRAINTS'
  | 'OUT_OF_GEOGRAPHIC_SCOPE'
  | 'TIMELINE_MISALIGNMENT'
  | 'SCOPE_OUTSIDE_SPECIALIZATION'
  | 'BUDGET_MISALIGNMENT'
  | 'OTHER';

export interface TenderDeclineReasonOption {
  code: TenderDeclineReasonCode;
  label: string;
}

export const TENDER_DECLINE_REASONS: readonly TenderDeclineReasonOption[] = [
  { code: 'CAPACITY_CONSTRAINTS', label: 'Lack of Current Operational Capacity / High Workload' },
  { code: 'OUT_OF_GEOGRAPHIC_SCOPE', label: 'Outside Active Regional / District Coverage' },
  { code: 'TIMELINE_MISALIGNMENT', label: 'Unable to Meet Requested Start or Completion Schedule' },
  { code: 'SCOPE_OUTSIDE_SPECIALIZATION', label: 'Outside Core Trade Specialization or CIDA Scope' },
  { code: 'BUDGET_MISALIGNMENT', label: 'Target Budget / Commercial Terms Unfeasible' },
  { code: 'OTHER', label: 'Other Commercial or Technical Reason' },
] as const;

export interface TenderDeclineRequest {
  reasonCode: TenderDeclineReasonCode;
  explanation: string;
}

export interface TenderAddendumAcknowledgeRequest {
  addendumId: string;
  version: number;
}

export interface CommandReceipt {
  ok: boolean;
  message?: string;
  timestamp?: string;
}

export interface TenderAttachment {
  id: string;
  fileAssetId?: string;
  name: string;
  sizeLabel: string;
  type?: string;
  url?: string;
}

export interface TenderAddendumNote {
  version: number;
  note: string;
  issuedAt: string;
  addendumId?: string;
}

export interface TenderScopeBrief {
  category: string;
  district: string;
  sizeDescription: string;
  requestedStartDate: string;
  targetCompletionDate: string;
  scopeSummary: string;
  isBudgetDisclosed: boolean;
  ownerBudgetLkr: number | null;
  privateSiteAddress: string;
  unlockedSiteAddress?: string;
  attachments: TenderAttachment[];
}

export interface ContractorTenderSummary {
  id: string;
  projectId: string;
  projectTitle: string;
  projectDistrict: string;
  projectCategory: string;
  contractorOrgId: string;
  contractorName: string;
  isDirectRequest: boolean;
  isProjectActivated?: boolean;
  scopeVersion: number;
  acknowledgedScopeVersion: number;
  submissionWindowDays: number;
  acceptanceValidityDays: number;
  awardWindowDays?: number;
  sentAt: string;
  expiresAt: string;
  awardClosesAt: string;
  status: InvitationStatus;
  ownerBudgetDisclosedLkr: number | null;
  addendumNotes: TenderAddendumNote[];
  declineReasonCode?: TenderDeclineReasonCode;
  declineExplanation?: string;
  coverImageUrl?: string;
}

export interface ContractorTenderPackage extends ContractorTenderSummary {
  ownerName: string;
  ownerUserId?: string;
  scope: TenderScopeBrief | null;
  quotationDraftPreview?: {
    lineItems: { id: string; title: string; description: string; amountLkr: number | null }[];
    totalAmountLkr: number;
  } | null;
}

export type BidEligibilityCode =
  | 'ELIGIBLE'
  | 'VERIFICATION_REQUIRED'
  | 'ADDENDUM_ACKNOWLEDGMENT_REQUIRED'
  | 'SCOPE_INCOMPLETE'
  | 'EXPIRED'
  | 'DECLINED'
  | 'NOT_SELECTED'
  | 'WITHDRAWN'
  | 'UNAUTHORIZED_ROLE'
  | 'UNAUTHORIZED_ORG';

export interface BidEligibilityStatus {
  eligible: boolean;
  code: BidEligibilityCode;
  title: string;
  reason: string;
  actionLabel?: string;
  actionRoute?: string;
}
