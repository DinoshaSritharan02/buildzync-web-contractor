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
  VerificationSubmitMetadata,
} from '../models/company-profile.model';

const EMPTY_ORGANISATION: Organisation = {
  id: '',
  legalName: '',
  tradingName: '',
  businessRegNo: '',
  cidaGrade: '',
  ownerPmUserId: '',
  locationSummary: '',
  headOfficeAddress: '',
  serviceCategories: [],
  serviceDistricts: [],
  experienceYears: 0,
  onTimeRatePct: 0,
  ratingAvg: 0,
  reviewCount: 0,
  bio: '',
  coverImageUrl: '',
  completedBuildsCount: 0,
  portfolio: [],
  verifiedReviews: [],
  verificationState: 'Unverified',
  verifiedScopeLabel: '',
  verificationExpiresAt: '',
};

@Injectable({
  providedIn: 'root',
})
export class CompanyProfileService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly authContext = inject(AuthContextService);

  private readonly organisation = signal<Organisation>({ ...EMPTY_ORGANISATION });
  private readonly verificationRequest = signal<VerificationRequest | null>(null);
  private readonly categories = signal<ServiceCategory[]>([]);

  public readonly currentOrganisation = this.organisation.asReadonly();
  public readonly currentVerificationCase = this.verificationRequest.asReadonly();
  public readonly serviceCategories = this.categories.asReadonly();

  public hydrateForTesting(
    org: Organisation,
    verification: VerificationRequest | null = null,
    categories: ServiceCategory[] = [],
  ): void {
    this.organisation.set(JSON.parse(JSON.stringify(org)));
    this.verificationRequest.set(verification ? JSON.parse(JSON.stringify(verification)) : null);
    this.categories.set([...categories]);
  }

  /**
   * GET /v1/contractor/company
   */
  async loadCompanyProfile(): Promise<Organisation> {
    const res = await firstValueFrom(
      this.http.get<Organisation>(`${this.apiConfig.baseUrl}/contractor/company`, {
        withCredentials: true,
      }),
    );
    this.organisation.set(res);
    return res;
  }

  /**
   * GET /v1/contractor/company/service-categories
   */
  async loadServiceCategories(): Promise<ServiceCategory[]> {
    const res = await firstValueFrom(
      this.http.get<ServiceCategory[] | { items?: ServiceCategory[] }>(
        `${this.apiConfig.baseUrl}/contractor/company/service-categories`,
        { withCredentials: true },
      ),
    );
    const list = Array.isArray(res) ? res : (res?.items ?? []);
    if (list.length > 0) {
      this.categories.set(list);
    }
    return list;
  }

  /**
   * PATCH /v1/contractor/company
   */
  async updateCompanyProfile(data: CompanyProfileUpdateRequest): Promise<Organisation> {
    const res = await firstValueFrom(
      this.http.patch<Organisation>(`${this.apiConfig.baseUrl}/contractor/company`, data, {
        withCredentials: true,
      }),
    );
    this.organisation.set(res);
    return res;
  }

  /**
   * GET /v1/contractor/company/verification
   */
  async loadVerificationCase(): Promise<VerificationRequest | null> {
    const res = await firstValueFrom(
      this.http.get<VerificationRequest>(
        `${this.apiConfig.baseUrl}/contractor/company/verification`,
        { withCredentials: true },
      ),
    );
    this.verificationRequest.set(res);
    return res;
  }

  /**
   * POST /v1/contractor/company/verification-submissions
   */
  async submitVerificationEvidence(
    files: VerificationFile[],
    appealStatement?: string,
    metadata?: VerificationSubmitMetadata,
  ): Promise<VerificationRequest> {
    const res = await firstValueFrom(
      this.http.post<VerificationRequest>(
        `${this.apiConfig.baseUrl}/contractor/company/verification-submissions`,
        {
          files,
          appealStatement,
          ...(metadata ?? {}),
        },
        { withCredentials: true },
      ),
    );
    this.verificationRequest.set(res);
    this.organisation.update((org) => ({
      ...org,
      verificationState: res.verificationState,
      businessRegNo: res.businessRegNo || org.businessRegNo,
      cidaGrade: res.cidaGrade || org.cidaGrade,
      cidaRegNo: res.cidaRegNo ?? org.cidaRegNo,
      cidaSpecialty: res.cidaSpecialty ?? org.cidaSpecialty,
      cidaExpiresAt: res.cidaExpiresAt ?? org.cidaExpiresAt,
      ownerNicNumber: res.applicantNicNumber ?? org.ownerNicNumber,
      ownerFullName: res.applicantName || org.ownerFullName,
    }));
    return res;
  }

  /**
   * POST /v1/contractor/company/portfolio
   */
  async addPortfolioProject(item: Omit<PortfolioBuildItem, 'id'>): Promise<PortfolioBuildItem> {
    const res = await firstValueFrom(
      this.http.post<PortfolioBuildItem>(`${this.apiConfig.baseUrl}/contractor/company/portfolio`, item, {
        withCredentials: true,
      }),
    );
    this.organisation.update((org) => ({
      ...org,
      portfolio: [res, ...org.portfolio],
    }));
    return res;
  }

  /**
   * DELETE /v1/contractor/company/portfolio/{portfolioId}
   */
  async removePortfolioProject(portfolioId: string): Promise<void> {
    await firstValueFrom(
      this.http.delete(`${this.apiConfig.baseUrl}/contractor/company/portfolio/${portfolioId}`, {
        withCredentials: true,
      }),
    );
    this.organisation.update((org) => ({
      ...org,
      portfolio: org.portfolio.filter((p) => p.id !== portfolioId),
    }));
  }
}
