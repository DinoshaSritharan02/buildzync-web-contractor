import { TenderAttachment } from './tenders.model';

export type QuotationStatus =
  | 'Draft'
  | 'Submitted'
  | 'UnderReview'
  | 'RevisionRequested'
  | 'Selected'
  | 'Superseded'
  | 'Withdrawn'
  | 'Declined';

export interface BoqLineItem {
  id: string;
  title: string;
  description: string;
  quantity?: number;
  unit?: string;
  unitRate?: number;
  amountLkr: number | null;
}

export interface QuotationClarification {
  id: string;
  quotationId: string;
  scopeVersion: number;
  senderRole: 'ContractorPM' | 'Owner' | 'Admin';
  senderName: string;
  message: string;
  timestamp: string;
}

export interface QuotationAttachment {
  id: string;
  fileAssetId?: string;
  name: string;
  type: 'pdf' | 'image' | 'spreadsheet' | 'document';
  mimeType?: string;
  sizeBytes: number;
  url?: string;
  uploadedAt?: string;
}

export interface QuotationDraft {
  id: string;
  tenderId: string;
  projectId: string;
  contractorOrgId: string;
  version: number;
  status: QuotationStatus;
  scopeVersion: number;
  durationMonths: number;
  estimatedDurationDays?: number;
  proposedStartDate: string;
  proposedEndDate: string;
  validityDate: string;
  lineItems: BoqLineItem[];
  inclusions: string[];
  exclusions: string[];
  attachments?: QuotationAttachment[];
  totalAmountLkr: number;
  unpricedLinesCount: number;
  submittedAt?: string;
  submittedBy?: string;
  ownerFeedback?: string;
  rejectionReason?: string;
  basedOnVersionId?: string;
  clarifications: QuotationClarification[];
}

export interface QuotationRevisionRecord {
  version: number;
  quotationId: string;
  submittedAt: string;
  submittedBy: string;
  totalAmountLkr: number;
  lineItemsCount: number;
  unpricedLinesCount: number;
  durationMonths: number;
  estimatedDurationDays?: number;
  proposedStartDate: string;
  proposedEndDate: string;
  validityDate: string;
  status: QuotationStatus;
  scopeVersion: number;
  ownerFeedback?: string;
  snapshot: QuotationDraft;
}

export interface QuotationCreateRequest {
  tenderId?: string;
  projectId?: string;
  boqLines: {
    id?: string;
    title?: string;
    description: string;
    quantity?: number;
    unit?: string;
    unitRate?: number;
    amountLkr: number | null;
  }[];
  estimatedDurationDays?: number;
  durationMonths?: number;
  proposedStartDate: string;
  proposedEndDate?: string;
  validityDate?: string;
  inclusions?: string[];
  exclusions?: string[];
  attachments?: QuotationAttachment[];
}

export interface QuotationDraftUpdate {
  boqLines?: BoqLineItem[];
  estimatedDurationDays?: number;
  durationMonths?: number;
  proposedStartDate?: string;
  proposedEndDate?: string;
  validityDate?: string;
  inclusions?: string[];
  exclusions?: string[];
  attachments?: QuotationAttachment[];
}

export interface QuotationSubmitConfirmation {
  expectedVersion: number;
}

export interface QuotationReceipt {
  quotationId: string;
  version: number;
  status: 'Submitted';
  submittedAt: string;
  totalAmountLkr: number;
  unpricedCount: number;
}

export interface QuotationRevisionRequest {
  basedOnVersionId: string;
  reason?: string;
}

export interface ClarificationMessageRequest {
  quotationId: string;
  messageText: string;
}

export interface ClarificationMessageReceipt {
  clarificationId: string;
  quotationId: string;
  timestamp: string;
  senderRole: string;
  senderName: string;
}

export interface ClarificationMessageItem {
  id: string;
  quotationId: string;
  messageText: string;
  senderRole: string;
  senderName: string;
  timestamp: string;
  scopeVersion?: number;
}

export interface AiBoqEstimateRequest {
  drawingUrl?: string;
  buildingType: string;
  areaSqFt: number;
}

export interface AiBoqEstimateResponse {
  items: BoqLineItem[];
  estimatedDurationDays?: number;
  summary?: string;
}

export type BidStrategyMode = 'Conservative' | 'StandardVault' | 'CompetitiveWin';

export interface CompanyAiDocument {
  id: string;
  orgId: string;
  title: string;
  docType: 'PastBOQ' | 'SupplierRateCard' | 'LabourCostSheet' | 'StandardTerms';
  fileName: string;
  sizeLabel: string;
  uploadedAt: string;
  parsedSummary: string;
  isIndexed: boolean;
}

export interface CompanyAiProfile {
  orgId: string;
  isConfigured: boolean;
  pricingStyle: 'Balanced' | 'Aggressive' | 'QualityLeader';
  baseRatePerSqFtLkr: number;
  targetProfitMarginPct: number;
  overheadPct: number;
  masonDailyRateLkr: number;
  helperDailyRateLkr: number;
  preferredFinishBrands: string;
  warrantyMonths: number;
  standardInclusions: string[];
  standardExclusions: string[];
  costNotes: string;
  documents: CompanyAiDocument[];
  lastTrainedAt: string;
}

export interface GeneratedCompanyQuoteDraft {
  orgId: string;
  companyName: string;
  bidStrategy: BidStrategyMode;
  estimatedSqFt: number;
  directCostLkr: number;
  overheadAmountLkr: number;
  profitMarginAmountLkr: number;
  recommendedTotalLkr: number;
  effectiveMarginPct: number;
  recommendedMonths: number;
  lineItems: BoqLineItem[];
  inclusions: string[];
  exclusions: string[];
  companyDnaSummary: string;
  budgetComparisonNote: string | null;
  suggestedClarificationQuestion: string;
}

export interface QuotationValidationResult {
  valid: boolean;
  errors: string[];
  unpricedCount: number;
  pricedCount: number;
  totalLkr: number;
}
