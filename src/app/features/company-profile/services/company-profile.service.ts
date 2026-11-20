import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { API_CONFIG } from '../../../core/http/api-config';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import {
  CompanyProfileUpdateRequest,
  Organisation,
  PortfolioBuildItem,
  ServiceCategory,
  VerificationEvidenceVersion,
  VerificationFile,
  VerificationRequest,
} from '../models/company-profile.model';

const SEED_SERVICE_CATEGORIES: ServiceCategory[] = [
  { id: 'cat-01', nameEn: 'Residential', status: 'Active' },
  { id: 'cat-02', nameEn: 'Eco Villas', status: 'Active' },
  { id: 'cat-03', nameEn: 'Renovations', status: 'Active' },
  { id: 'cat-04', nameEn: 'Commercial', status: 'Active' },
  { id: 'cat-05', nameEn: 'Civil & Earthworks', status: 'Active' },
  { id: 'cat-06', nameEn: 'MEP Engineering', status: 'Active' },
];

const SEED_ORGANISATION: Organisation = {
  id: 'org-cont-001',
  legalName: 'Apex Build Contractors (Pvt) Ltd',
  tradingName: 'Apex Build Contractors',
  businessRegNo: 'PV-00284910',
  cidaGrade: 'CIDA CS-1 / C2 (National Building)',
  ownerPmUserId: 'usr_pm_nimal',
  locationSummary: 'Colombo, Kandy & Western/Central Provinces',
  headOfficeAddress: 'No. 145 Nawala Road, Narahenpita, Colombo 05',
  serviceCategories: ['Residential', 'Eco Villas', 'Renovations', 'Commercial'],
  serviceDistricts: ['Colombo', 'Kandy', 'Kurunegala', 'Galle', 'Jaffna'],
  experienceYears: 14,
  onTimeRatePct: 97,
  ratingAvg: 4.8,
  reviewCount: 34,
  bio: 'ISO-aligned Sri Lankan turnkey civil engineering and architectural residential builder delivering concrete superstructures, boutique villas, and commercial refurbishments.',
  coverImageUrl: '/assets/images/phase1/contractor_cover.png',
  completedBuildsCount: 18,
  portfolio: [
    {
      id: 'pf_01',
      title: 'Lotus Grove Luxury Villa',
      category: 'Residential',
      year: '2025',
      size: '4,500 sq.ft',
      imageUrl: '/assets/images/phase1/portfolio_1.png',
      description:
        'Two-storey reinforced concrete structure with cantilevered balconies, infinity plunge pool and teak timber finishes.',
    },
    {
      id: 'pf_02',
      title: 'Colombo 07 Modern Residence',
      category: 'Residential',
      year: '2024',
      size: '3,800 sq.ft',
      imageUrl: '/assets/images/phase1/portfolio_2.png',
      description:
        'Architectural concrete residence with terrazzo flooring, acoustic glazing and smart home conduits.',
    },
    {
      id: 'pf_03',
      title: 'Marine Drive Studio Retrofit',
      category: 'Commercial',
      year: '2023',
      size: '6,200 sq.ft',
      imageUrl: '/assets/images/phase1/portfolio_3.png',
      description: 'Structural retrofitting, HVAC ductwork integration and curtain wall glazing.',
    },
  ],
  verifiedReviews: [
    {
      id: 'rev_01',
      author: 'Dr. Asela Perera',
      project: 'Two-Storey Residence in Thalawathugoda',
      rating: 5.0,
      date: 'Dec 2025',
      comment:
        'Apex Build delivered exceptional structural craftsmanship. Completed the roof slab and MEP 1st fix right on schedule with clean milestone reporting.',
      isVerifiedOwner: true,
    },
    {
      id: 'rev_02',
      author: 'Nimal Fernando',
      project: 'Modern Villa in Rajagiriya',
      rating: 4.8,
      date: 'Aug 2025',
      comment:
        'Very professional contractor. Tender quotation matched the final baseline with no hidden surprises. Highly recommended for concrete engineering.',
      isVerifiedOwner: true,
    },
    {
      id: 'rev_03',
      author: 'Dilani Senanayake',
      project: 'Eco Residence in Kandy',
      rating: 4.7,
      date: 'May 2025',
      comment:
        'Clean communication throughout the build. Daily logs and supervisor attendance receipts gave us complete transparency.',
      isVerifiedOwner: true,
    },
  ],
  verificationState: 'Verified',
  verifiedScopeLabel: 'CIDA CS-1 · Unlimited Value Public/Private Building & Structural Works',
  verificationExpiresAt: '2027-08-31T23:59:59Z',
};

const SEED_VERIFICATION_REQUEST: VerificationRequest = {
  id: 'VER-2026-01',
  orgId: 'org-cont-001',
  companyName: 'Apex Build Contractors (Pvt) Ltd',
  applicantName: 'Eng. Nimal Perera',
  applicantEmail: 'nimal.perera@apexbuild.lk',
  businessRegNo: 'PV-00284910',
  cidaGrade: 'CIDA CS-1 / C2',
  accountStateSnapshot: 'Active',
  verificationState: 'Verified',
  currentEvidenceVersion: 1,
  evidenceHistory: [
    {
      version: 1,
      uploadedAt: '2025-08-14T10:00:00Z',
      files: [
        { docType: 'Company Registrar Form 1', fileName: 'Apex-ROC-Form1-v1.pdf', sizeLabel: '1.8 MB' },
        { docType: 'CIDA Registration Certificate', fileName: 'Apex-CIDA-CS1-v1.pdf', sizeLabel: '1.4 MB' },
        { docType: 'Public Liability Insurance', fileName: 'Apex-PLI-2025.pdf', sizeLabel: '2.1 MB' },
      ],
    },
  ],
  submittedAt: '2025-08-14T10:00:00Z',
};

@Injectable({
  providedIn: 'root',
})
export class CompanyProfileService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authContext = inject(AuthContextService);

  private readonly organisation = signal<Organisation>({ ...SEED_ORGANISATION });
  private readonly verificationRequest = signal<VerificationRequest | null>({
    ...SEED_VERIFICATION_REQUEST,
  });
  private readonly categories = signal<ServiceCategory[]>([...SEED_SERVICE_CATEGORIES]);

  public readonly currentOrganisation = this.organisation.asReadonly();
  public readonly currentVerificationCase = this.verificationRequest.asReadonly();
  public readonly serviceCategories = this.categories.asReadonly();

  /**
   * GET /v1/contractor/company
   */
  async loadCompanyProfile(): Promise<Organisation> {
    if (this.authContext.isDevEnvironment()) {
      return this.organisation();
    }

    try {
      const res = await firstValueFrom(
        this.http
          .get<Organisation>(`${this.apiConfig.baseUrl}/contractor/company`)
          .pipe(catchError(() => of(this.organisation()))),
      );
      this.organisation.set(res);
      return res;
    } catch {
      return this.organisation();
    }
  }

  /**
   * PATCH /v1/contractor/company
   */
  async updateCompanyProfile(data: CompanyProfileUpdateRequest): Promise<Organisation> {
    this.organisation.update((current) => ({
      ...current,
      tradingName: data.tradingName,
      locationSummary: data.locationSummary,
      headOfficeAddress: data.headOfficeAddress ?? current.headOfficeAddress,
      bio: data.bio,
      serviceCategories: data.serviceCategories,
      serviceDistricts: data.serviceDistricts,
      experienceYears: data.experienceYears,
      coverImageUrl: data.coverImageUrl ?? current.coverImageUrl,
    }));

    if (this.authContext.isDevEnvironment()) {
      return this.organisation();
    }

    try {
      const res = await firstValueFrom(
        this.http
          .patch<Organisation>(`${this.apiConfig.baseUrl}/contractor/company`, data)
          .pipe(catchError(() => of(this.organisation()))),
      );
      this.organisation.set(res);
      return res;
    } catch {
      return this.organisation();
    }
  }

  /**
   * GET /v1/contractor/company/verification
   */
  async loadVerificationCase(): Promise<VerificationRequest | null> {
    if (this.authContext.isDevEnvironment()) {
      return this.verificationRequest();
    }

    try {
      const res = await firstValueFrom(
        this.http
          .get<VerificationRequest>(`${this.apiConfig.baseUrl}/contractor/company/verification`)
          .pipe(catchError(() => of(this.verificationRequest()))),
      );
      this.verificationRequest.set(res);
      return res;
    } catch {
      return this.verificationRequest();
    }
  }

  /**
   * POST /v1/contractor/company/verification-submissions
   * Submits evidence and strictly sets status to Pending Review (no client-side auto-verification).
   */
  async submitVerificationEvidence(
    files: VerificationFile[],
    appealStatement?: string,
  ): Promise<VerificationRequest> {
    const currentCase = this.verificationRequest();
    const nextVersion = (currentCase?.currentEvidenceVersion || 0) + 1;
    const newEvidenceVersion: VerificationEvidenceVersion = {
      version: nextVersion,
      uploadedAt: new Date().toISOString(),
      files,
    };

    const updatedCase: VerificationRequest = {
      id: currentCase?.id || `VER-${new Date().getFullYear()}-${Math.floor(10 + Math.random() * 90)}`,
      orgId: this.organisation().id,
      companyName: this.organisation().legalName,
      applicantName: this.authContext.currentUser()?.fullName || 'Contractor PM',
      applicantEmail: this.authContext.currentUser()?.email || 'pm@buildzync.lk',
      businessRegNo: this.organisation().businessRegNo,
      cidaGrade: this.organisation().cidaGrade,
      accountStateSnapshot: 'Active',
      verificationState: 'Pending Review',
      currentEvidenceVersion: nextVersion,
      evidenceHistory: [...(currentCase?.evidenceHistory || []), newEvidenceVersion],
      appealStatement: appealStatement?.trim() || undefined,
      submittedAt: new Date().toISOString(),
    };

    this.verificationRequest.set(updatedCase);
    this.organisation.update((org) => ({
      ...org,
      verificationState: 'Pending Review',
    }));

    if (this.authContext.isDevEnvironment()) {
      return updatedCase;
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<VerificationRequest>(
            `${this.apiConfig.baseUrl}/contractor/company/verification-submissions`,
            {
              files,
              appealStatement,
            },
          )
          .pipe(catchError(() => of(updatedCase))),
      );
      return res;
    } catch {
      return updatedCase;
    }
  }

  /**
   * POST /v1/contractor/company/portfolio
   */
  async addPortfolioProject(item: Omit<PortfolioBuildItem, 'id'>): Promise<PortfolioBuildItem> {
    const newItem: PortfolioBuildItem = {
      ...item,
      id: `pf_${Date.now()}`,
    };

    this.organisation.update((org) => ({
      ...org,
      portfolio: [newItem, ...org.portfolio],
    }));

    if (this.authContext.isDevEnvironment()) {
      return newItem;
    }

    try {
      const res = await firstValueFrom(
        this.http
          .post<PortfolioBuildItem>(`${this.apiConfig.baseUrl}/contractor/company/portfolio`, item)
          .pipe(catchError(() => of(newItem))),
      );
      return res;
    } catch {
      return newItem;
    }
  }

  /**
   * DELETE /v1/contractor/company/portfolio/{portfolioId}
   */
  async removePortfolioProject(portfolioId: string): Promise<void> {
    this.organisation.update((org) => ({
      ...org,
      portfolio: org.portfolio.filter((p) => p.id !== portfolioId),
    }));

    if (this.authContext.isDevEnvironment()) {
      return;
    }

    try {
      await firstValueFrom(
        this.http
          .delete(`${this.apiConfig.baseUrl}/contractor/company/portfolio/${portfolioId}`)
          .pipe(catchError(() => of(null))),
      );
    } catch {
      // Handled silently
    }
  }
}
