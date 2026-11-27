import { TEST_COMPANY_AI_PROFILES } from '../../../../testing/fixtures/commercial.fixture';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CompanyAiService } from './company-ai.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../testing/test-auth.fixtures';
import { ContractorTenderPackage } from '../models/tenders.model';

describe('CompanyAiService (M2-10 AI BOQ Drafter)', () => {
  let service: CompanyAiService;
  let authContext: AuthContextService;
  let httpMock: HttpTestingController;

  const mockTender: ContractorTenderPackage = {
    id: 'tender-101',
    projectId: 'proj-101',
    projectTitle: 'Kandy Hillside Residence',
    projectDistrict: 'Kandy',
    projectCategory: 'Residential',
    contractorOrgId: 'org-cont-001',
    contractorName: 'PrimeBuild Construction Ltd',
    ownerName: 'Sunil Weerasinghe',
    isDirectRequest: false,
    scopeVersion: 1,
    acknowledgedScopeVersion: 1,
    submissionWindowDays: 14,
    acceptanceValidityDays: 30,
    sentAt: '2026-11-15T09:00:00Z',
    expiresAt: '2026-12-01T17:00:00Z',
    awardClosesAt: '2026-12-10T17:00:00Z',
    status: 'Accepted',
    ownerBudgetDisclosedLkr: 20000000,
    addendumNotes: [],
    scope: {
      category: 'Residential',
      district: 'Kandy',
      sizeDescription: '2,800 sq.ft double-storey',
      requestedStartDate: '2027-01-15',
      targetCompletionDate: '2027-09-15',
      scopeSummary: 'Construction of 2,800 sq.ft residential house on sloping site.',
      isBudgetDisclosed: true,
      ownerBudgetLkr: 20000000,
      privateSiteAddress: '12 Temple Rd, Kandy',
      attachments: [],
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        CompanyAiService,
        AuthContextService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(CompanyAiService);
    authContext = TestBed.inject(AuthContextService);
    httpMock = TestBed.inject(HttpTestingController);
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    service.hydrateProfileForTesting(TEST_COMPANY_AI_PROFILES['org-cont-001']);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created and return default vault profile for org-cont-001', () => {
    expect(service).toBeTruthy();
    const profile = service.getProfileForOrg('org-cont-001');
    expect(profile.orgId).toBe('org-cont-001');
    expect(profile.isConfigured).toBe(true);
    expect(profile.baseRatePerSqFtLkr).toBe(7200);
    expect(profile.targetProfitMarginPct).toBe(12);
    expect(profile.documents.length).toBeGreaterThan(0);
  });

  it('should generate personalized BOQ draft for PM with StandardVault strategy', () => {
    const draft = service.generatePersonalizedBoqDraft({
      orgId: 'org-cont-001',
      companyName: 'PrimeBuild Construction Ltd',
      tender: mockTender,
      bidStrategy: 'StandardVault',
      flagAmbiguousAsUnpriced: false,
    });

    expect(draft).toBeTruthy();
    expect(draft.orgId).toBe('org-cont-001');
    expect(draft.bidStrategy).toBe('StandardVault');
    expect(draft.effectiveMarginPct).toBe(12);
    expect(draft.lineItems.length).toBe(5);
    expect(draft.recommendedTotalLkr).toBeGreaterThan(0);
    expect(draft.inclusions.length).toBeGreaterThan(0);
    expect(draft.exclusions.length).toBeGreaterThan(0);
    expect(draft.suggestedClarificationQuestion).toContain('sanitary');
  });

  it('should lower margin by 3% for CompetitiveWin strategy', () => {
    const draft = service.generatePersonalizedBoqDraft({
      orgId: 'org-cont-001',
      companyName: 'PrimeBuild Construction Ltd',
      tender: mockTender,
      bidStrategy: 'CompetitiveWin',
      flagAmbiguousAsUnpriced: false,
    });

    expect(draft.effectiveMarginPct).toBe(9); // 12% - 3%
  });

  it('should raise margin by 3% for Conservative strategy', () => {
    const draft = service.generatePersonalizedBoqDraft({
      orgId: 'org-cont-001',
      companyName: 'PrimeBuild Construction Ltd',
      tender: mockTender,
      bidStrategy: 'Conservative',
      flagAmbiguousAsUnpriced: false,
    });

    expect(draft.effectiveMarginPct).toBe(15); // 12% + 3%
  });

  it('should flag ambiguous MEP items as Unpriced (null) when flagAmbiguousAsUnpriced is true', () => {
    const draft = service.generatePersonalizedBoqDraft({
      orgId: 'org-cont-001',
      companyName: 'PrimeBuild Construction Ltd',
      tender: mockTender,
      bidStrategy: 'StandardVault',
      flagAmbiguousAsUnpriced: true,
    });

    const unpricedLine = draft.lineItems.find((li) => li.title.includes('MEP'));
    expect(unpricedLine).toBeDefined();
    expect(unpricedLine?.amountLkr).toBeNull();
  });

  it('should throw an error if the user is not a ContractorPM', () => {
    authContext.setUser(TEST_SUPERVISOR_USER);

    expect(() =>
      service.generatePersonalizedBoqDraft({
        orgId: 'org-cont-001',
        companyName: 'PrimeBuild Construction Ltd',
        tender: mockTender,
        bidStrategy: 'StandardVault',
        flagAmbiguousAsUnpriced: false,
      }),
    ).toThrowError(/Unauthorized/);
  });

  it('should invoke approved v2.4 POST /v1/contractor/projects/{projectId}/ai-estimator/generate-boq', () => {
    service.generateBoqFromDrawings('proj-101', {
      buildingType: 'Residential',
      areaSqFt: 2800,
    }).subscribe((res) => {
      expect(res.items.length).toBe(1);
    });

    const req = httpMock.expectOne('/v1/contractor/projects/proj-101/ai-estimator/generate-boq');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ buildingType: 'Residential', areaSqFt: 2800 });
    req.flush({ items: [{ id: '1', title: 'Frame', description: 'RCC', amountLkr: 5000000 }] });
  });
});
