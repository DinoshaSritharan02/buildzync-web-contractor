export type BusinessVerificationState =
  | 'Unverified'
  | 'Pending Review'
  | 'Needs Information'
  | 'Verified'
  | 'Rejected'
  | 'Expired'
  | 'Revoked'
  | 'Appealed';

export interface PortfolioBuildItem {
  id: string;
  title: string;
  category: string;
  year: string;
  size: string;
  imageUrl: string;
  description: string;
}

export interface VerifiedOwnerReview {
  id: string;
  author: string;
  project: string;
  rating: number;
  date: string;
  comment: string;
  isVerifiedOwner: boolean;
}

export interface Organisation {
  id: string;
  legalName: string;
  tradingName: string;
  businessRegNo: string;
  cidaGrade: string;
  ownerPmUserId: string;
  locationSummary: string;
  headOfficeAddress?: string;
  serviceCategories: string[];
  serviceDistricts: string[];
  experienceYears: number;
  onTimeRatePct: number;
  ratingAvg: number;
  reviewCount: number;
  bio: string;
  coverImageUrl?: string;
  completedBuildsCount?: number;
  portfolio: PortfolioBuildItem[];
  verifiedReviews?: VerifiedOwnerReview[];
  verificationState: BusinessVerificationState;
  verifiedScopeLabel: string;
  verificationExpiresAt: string | null;
}

export interface VerificationFile {
  docType: string;
  fileName: string;
  sizeLabel: string;
  fileAssetId?: string | null;
}

export interface VerificationEvidenceVersion {
  version: number;
  uploadedAt: string;
  files: VerificationFile[];
}

export interface VerificationChecklistItem {
  code: string;
  label: string;
  checked: boolean;
  notes: string;
}

export interface VerificationDecisionRecord {
  id: string;
  evidenceVersion: number;
  decision: BusinessVerificationState;
  verifiedScope: string;
  expiresAt: string | null;
  reason: string;
  adminName: string;
  timestamp: string;
}

export interface VerificationRequest {
  id: string;
  orgId: string;
  companyName: string;
  applicantName: string;
  applicantEmail: string;
  businessRegNo: string;
  cidaGrade: string;
  accountStateSnapshot: string;
  verificationState: BusinessVerificationState;
  currentEvidenceVersion: number;
  evidenceHistory: VerificationEvidenceVersion[];
  checklist?: VerificationChecklistItem[];
  decisionHistory?: VerificationDecisionRecord[];
  appealStatement?: string;
  submittedAt: string;
}

export interface CompanyProfileUpdateRequest {
  tradingName: string;
  locationSummary: string;
  headOfficeAddress?: string;
  bio: string;
  serviceCategories: string[];
  serviceDistricts: string[];
  experienceYears: number;
  coverImageUrl?: string;
}

export interface ServiceCategory {
  id: string;
  nameEn: string;
  nameSi?: string;
  nameTa?: string;
  status: 'Active' | 'Inactive';
}
