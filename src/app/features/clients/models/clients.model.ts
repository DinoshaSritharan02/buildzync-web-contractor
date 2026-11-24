export interface ClientProjectSummary {
  id: string;
  title: string;
  category: string;
  district: string;
  privateSiteAddress: string;
  sizeDescription: string;
  status: 'Active' | 'OnHold' | 'Completed' | 'HandedOver' | 'Closed';
  reportedProgressPercent: number;
  acceptedProgressPercent: number;
  originalContractLkr: number;
  approvedContractLkr: number;
  targetCompletionDate: string;
  coverImageUrl?: string;
  agreementDocumentName?: string;
}

export interface ClientSummary {
  key: string;
  ownerUserId: string;
  fullName: string;
  initials: string;
  email: string;
  phone: string;
  classification: string;
  accountState: 'Active' | 'Suspended' | 'PendingVerification' | 'Deactivated';
  preferredLocale: 'en' | 'ta' | 'si';
  primaryDistrict: string;
  projects: ClientProjectSummary[];
  activeCount: number;
  completedCount: number;
  totalContractLkr: number;
  acknowledgedPaidLkr: number;
  pendingPaymentLkr: number;
  pendingDecisionsCount: number;
}

export type ClientFilterMode = 'ALL' | 'ACTIVE' | 'COMPLETED';

export interface ClientsKpiSummary {
  verifiedClientsCount: number;
  activeSitesCount: number;
  completedHandoverCount: number;
}

export interface ClientFinancialSummary {
  totalContractPortfolioLkr: number;
  verifiedCashReceivedLkr: number;
  pendingClaimValueLkr: number;
  pendingDecisionsCount: number;
  activeProjectsCount: number;
  totalProjectsCount: number;
}
