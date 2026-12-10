export type CompanyAiPricingStyle = 'ValueFocused' | 'Balanced' | 'LuxuryTurnkey';

export type KnowledgeDocType =
  | 'PastBOQ'
  | 'SupplierRateCard'
  | 'LabourCostSheet'
  | 'StandardTerms';

export interface CompanyAiVaultDocument {
  id: string;
  orgId: string;
  title: string;
  docType: KnowledgeDocType;
  fileName: string;
  sizeLabel: string;
  fileAssetId?: string | null;
  downloadUrl?: string | null;
  uploadedAt: string;
  parsedSummary: string;
  isIndexed: boolean;
  status: 'Queued' | 'Processing' | 'Indexed' | 'Failed';
}

export interface CompanyAiVaultProfile {
  orgId: string;
  isConfigured: boolean;
  pricingStyle: CompanyAiPricingStyle;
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
  documents: CompanyAiVaultDocument[];
  lastTrainedAt: string;
}

export interface UploadKnowledgeDocRequest {
  orgId: string;
  title: string;
  docType: KnowledgeDocType;
  fileName: string;
  sizeLabel: string;
  customNotes?: string;
  fileAssetId?: string | null;
}

export interface VaultKpiSummary {
  baseRatePerSqFtLkr: number;
  pricingStyle: CompanyAiPricingStyle;
  overheadPct: number;
  targetProfitMarginPct: number;
  indexedDocsCount: number;
  sampleEstimateLkr: number;
}
