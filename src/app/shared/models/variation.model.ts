/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-13 — Contractor Variation Cost/Schedule Preparation, Version Submission & Accepted-Baseline
 *
 * Types, interfaces, and DTOs for Contractor PM Scope Variations workspace (CON-SCR-023).
 */

export type VariationOriginRole = 'ContractorPM' | 'Owner';

export type VariationStatus =
  | 'Draft'
  | 'Submitted'
  | 'Approved'
  | 'Rejected'
  | 'Returned'
  | 'Withdrawn';

export type VariationReasonCategory =
  | 'ClientUpgrade'
  | 'SiteCondition'
  | 'DesignOmission'
  | 'RegulatoryCompliance'
  | 'ValueEngineering';

export interface CostBreakdownItem {
  category: 'Materials' | 'Labour' | 'Machinery' | 'Subcontract' | 'Preliminaries';
  amountLkr: number;
  description: string;
}

export type VariationRevisionAction =
  | 'DraftCreated'
  | 'DraftUpdated'
  | 'SubmittedForApproval'
  | 'OwnerApproved'
  | 'OwnerRejected'
  | 'OwnerReturned'
  | 'Withdrawn'
  | 'BaselineApplied';

export interface VariationRevisionEvent {
  id: string;
  version: number;
  action: VariationRevisionAction;
  actorName: string;
  actorRole: 'ContractorPM' | 'Owner' | 'System';
  timestamp: string;
  costImpactLkr: number;
  scheduleImpactDays: number;
  notes: string;
  authReference?: string;
}

export interface VariationOrder {
  id: string;
  projectId: string;
  voNumber: string;
  title: string;
  description: string;
  reason: string;
  category: VariationReasonCategory;
  originRole: VariationOriginRole;
  status: VariationStatus;
  currentVersion: number;
  assessedCostImpactLkr: number;
  assessedScheduleDays: number;
  breakdownItems?: CostBreakdownItem[];
  contractorNotes: string;
  ownerDecisionNotes?: string;
  ownerApprovalRef?: string;
  appliedToBaseline: boolean;
  appliedAt?: string;
  relatedMilestoneId?: string;
  relatedMilestoneTitle?: string;
  supportingDocumentRef?: string;
  createdAt: string;
  submittedAt?: string;
  decidedAt?: string;
  history: VariationRevisionEvent[];
}

export interface CreateVariationDraftDto {
  projectId: string;
  title: string;
  category: VariationReasonCategory;
  costImpactLkr: number;
  scheduleDays: number;
  justification: string;
  relatedMilestoneId?: string;
  supportingDocumentRef?: string;
  breakdown?: CostBreakdownItem[];
}

export interface UpdateVariationDraftDto {
  title?: string;
  category?: VariationReasonCategory;
  costImpactLkr?: number;
  scheduleDays?: number;
  justification?: string;
  relatedMilestoneId?: string;
  supportingDocumentRef?: string;
  breakdown?: CostBreakdownItem[];
}

export interface SubmitVariationDto {
  variationId: string;
  confirmationAcknowledged: boolean;
}

export interface AssessOwnerVariationDto {
  variationId: string;
  assessedCostImpactLkr: number;
  assessedScheduleDays: number;
  contractorNotes: string;
  breakdown?: CostBreakdownItem[];
}

export interface ReviseVariationDto {
  variationId: string;
  newCostImpactLkr: number;
  newScheduleDays: number;
  revisedJustification: string;
  supportingDocumentRef?: string;
}

export interface VariationBaselineSummary {
  originalContractValueLkr: number;
  approvedVariationsCostLkr: number;
  revisedContractValueLkr: number;
  originalDurationDays: number;
  approvedScheduleExtensionDays: number;
  revisedDurationDays: number;
  originalTargetCompletionDate: string;
  revisedTargetCompletionDate: string;
  appliedVariationsCount: number;
  pendingOwnerDecisionsCount: number;
  draftCount: number;
}

export interface VariationOpResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}
