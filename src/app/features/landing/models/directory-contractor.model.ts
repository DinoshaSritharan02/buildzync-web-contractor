export interface PortfolioShowcaseItem {
  id: string;
  title: string;
  category: string;
  year: string;
  size: string;
  imageUrl: string;
  description: string;
}

export interface DirectoryOrganisation {
  id: string;
  legalName: string;
  tradingName: string;
  businessRegNo: string;
  cidaGrade: string;
  locationSummary: string;
  serviceCategories: string[];
  serviceDistricts: string[];
  experienceYears: number;
  onTimeRatePct: number;
  ratingAvg: number;
  reviewCount: number;
  bio: string;
  coverImageUrl: string;
  verificationState: string;
  verifiedScopeLabel: string;
  portfolio: PortfolioShowcaseItem[];
}
