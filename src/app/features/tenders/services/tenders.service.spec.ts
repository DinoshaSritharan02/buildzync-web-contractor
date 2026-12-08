import { INITIAL_TEST_TENDERS, TEST_ORGANISATION, TEST_SERVICE_CATEGORIES, TEST_VERIFICATION_REQUEST } from '../../../../testing/fixtures/commercial.fixture';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TendersService } from './tenders.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../testing/test-auth.fixtures';
import { CompanyProfileService } from '../../company-profile/services/company-profile.service';
import { UserRole } from '../../../core/auth/auth.models';
import { ContractorTenderPackage } from '../models/tenders.model';

describe('TendersService', () => {
  let service: TendersService;
  let httpTesting: HttpTestingController;
  let authContext: AuthContextService;
  let companyService: CompanyProfileService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TendersService,
        AuthContextService,
        TendersService,
        AuthContextService,
        CompanyProfileService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(TendersService);
    httpTesting = TestBed.inject(HttpTestingController);
    authContext = TestBed.inject(AuthContextService);
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    service.hydrateForTesting(INITIAL_TEST_TENDERS, 'inv_apex_direct_kandy');
    companyService = TestBed.inject(CompanyProfileService);
    companyService.hydrateForTesting(TEST_ORGANISATION, TEST_VERIFICATION_REQUEST, TEST_SERVICE_CATEGORIES);
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should be created and initialise with multi-tenant isolated mock tenders', () => {
    expect(service).toBeTruthy();
    const invites = service.allInvitations();
    expect(invites.length).toBeGreaterThan(0);
    // Verifies tenant isolation: rival firm 'org_ceylon' tender must NOT be in Apex firm inbox!
    expect(invites.some((i) => i.contractorOrgId === 'org-ceylon-999')).toBe(false);
    expect(invites.every((i) => i.contractorOrgId === 'org-cont-001')).toBe(true);
  });

  it('should filter tenders correctly by ALL, TENDER, and DIRECT', () => {
    service.setFilter('ALL');
    const all = service.filteredInvitations();
    expect(all.length).toBe(service.allInvitations().length);

    service.setFilter('TENDER');
    const tenders = service.filteredInvitations();
    expect(tenders.every((t) => !t.isDirectRequest)).toBe(true);

    service.setFilter('DIRECT');
    const direct = service.filteredInvitations();
    expect(direct.every((t) => t.isDirectRequest)).toBe(true);
  });

  it('should select tender by ID and update selectedTender', () => {
    service.selectTender('inv_apex_lakeside');
    expect(service.selectedTenderId()).toBe('inv_apex_lakeside');
    expect(service.selectedTender()?.projectTitle).toBe('Lakeside Villa');
  });

  it('should decline tender invitation with valid reasonCode and explanation', async () => {
    const resPromise = new Promise((resolve) => {
      service
        .declineInvitation('inv_apex_direct_kandy', {
          reasonCode: 'CAPACITY_CONSTRAINTS',
          explanation: 'Firm is currently operating at 100% capacity in Kandy district.',
        })
        .subscribe(resolve);
    });
    const req = httpTesting.expectOne('/v1/contractor/tenders/inv_apex_direct_kandy/decline');
    expect(req.request.method).toBe('POST');
    req.flush({ ok: true });
    const res = await resPromise;

    expect(res).toEqual(expect.objectContaining({ ok: true }));
    const updated = service.allInvitations().find((t) => t.id === 'inv_apex_direct_kandy');
    expect(updated?.status).toBe('Declined');
    expect(updated?.declineReasonCode).toBe('CAPACITY_CONSTRAINTS');
    expect(updated?.declineExplanation).toContain('100% capacity');
  });

  it('should reject decline submission with empty or short explanation (< 5 chars)', async () => {
    const res = await new Promise((resolve) => {
      service
        .declineInvitation('inv_apex_direct_kandy', {
          reasonCode: 'OTHER',
          explanation: 'No',
        })
        .subscribe(resolve);
    });

    expect(res).toEqual(
      expect.objectContaining({
        ok: false,
        message: 'Mandatory explanation must be at least 5 characters.',
      }),
    );
  });

  it('should acknowledge addendum and update acknowledgedScopeVersion to match scopeVersion', async () => {
    const target = service.allInvitations().find((t) => t.id === 'inv_apex_addendum_pending');
    expect(target?.acknowledgedScopeVersion).toBe(1);
    expect(target?.scopeVersion).toBe(2);

    const resPromise = new Promise((resolve) => {
      service
        .acknowledgeAddendum('inv_apex_addendum_pending', {
          addendumId: 'ad_col_02',
          version: 2,
        })
        .subscribe(resolve);
    });
    const req = httpTesting.expectOne('/v1/contractor/tenders/inv_apex_addendum_pending/acknowledge-addendum');
    expect(req.request.method).toBe('POST');
    req.flush({ ok: true });
    const res = await resPromise;

    expect(res).toEqual(expect.objectContaining({ ok: true }));
    const updated = service.allInvitations().find((t) => t.id === 'inv_apex_addendum_pending');
    expect(updated?.acknowledgedScopeVersion).toBe(2);
  });

  describe('computeBidEligibility', () => {
    it('should grant ELIGIBLE status when firm is Verified, role is PM, and scope is complete', () => {
      const target = service.allInvitations().find((t) => t.id === 'inv_apex_direct_kandy')!;
      const eligibility = service.computeBidEligibility(target);
      expect(eligibility.eligible).toBe(true);
      expect(eligibility.code).toBe('ELIGIBLE');
    });

    it('should restrict bid eligibility when company verification is Unverified or Pending', () => {
      const org = companyService.currentOrganisation()!;
      vi.spyOn(companyService, 'currentOrganisation').mockReturnValue({
        ...org,
        verificationState: 'Pending Review',
      });

      const target = service.allInvitations().find((t) => t.id === 'inv_apex_direct_kandy')!;
      const eligibility = service.computeBidEligibility(target);

      expect(eligibility.eligible).toBe(false);
      expect(eligibility.code).toBe('VERIFICATION_REQUIRED');
      expect(eligibility.title).toContain('Verification Required');
      expect(eligibility.reason).toContain('Pending Review');
      expect(eligibility.actionRoute).toBe('/contractor/verification');
    });

    it('should restrict bid eligibility when scope addendum is unacknowledged', () => {
      const target = service.allInvitations().find((t) => t.id === 'inv_apex_addendum_pending')!;
      const eligibility = service.computeBidEligibility(target);

      expect(eligibility.eligible).toBe(false);
      expect(eligibility.code).toBe('ADDENDUM_ACKNOWLEDGMENT_REQUIRED');
      expect(eligibility.title).toContain('Addendum Acknowledgment Required');
    });

    it('should automatically remove expired tenders and identify EXPIRED in computeBidEligibility', () => {
      // Expired sample from INITIAL_TEST_TENDERS must be automatically excluded from inbox
      expect(service.allInvitations().some((t) => t.id === 'inv_apex_expired_sample')).toBe(false);

      const expiredSample = INITIAL_TEST_TENDERS.find((t) => t.id === 'inv_apex_expired_sample')!;
      const eligibility = service.computeBidEligibility(expiredSample);

      expect(eligibility.eligible).toBe(false);
      expect(eligibility.code).toBe('EXPIRED');
      expect(eligibility.title).toContain('Expired');
    });

    it('should restrict bid eligibility when tender scope is missing/incomplete', () => {
      const missingScopeTender: ContractorTenderPackage = {
        ...service.allInvitations()[0],
        id: 'inv_missing_scope_pkg',
        scope: null,
      };

      const eligibility = service.computeBidEligibility(missingScopeTender);
      expect(eligibility.eligible).toBe(false);
      expect(eligibility.code).toBe('SCOPE_INCOMPLETE');
      expect(eligibility.title).toContain('Scope Incomplete');
    });

    it('should restrict bid eligibility when user does not possess ContractorPM role', () => {
      authContext.setUser(TEST_SUPERVISOR_USER);
      const target = service.allInvitations().find((t) => t.id === 'inv_apex_direct_kandy')!;
      const eligibility = service.computeBidEligibility(target);

      expect(eligibility.eligible).toBe(false);
      expect(eligibility.code).toBe('UNAUTHORIZED_ROLE');
    });

    it('should restrict bid eligibility when tender belongs to another organisation', () => {
      const foreignTender: ContractorTenderPackage = {
        ...service.allInvitations()[0],
        id: 'inv_foreign_ceylon',
        contractorOrgId: 'org_ceylon',
      };

      const eligibility = service.computeBidEligibility(foreignTender);
      expect(eligibility.eligible).toBe(false);
      expect(eligibility.code).toBe('UNAUTHORIZED_ORG');
    });

    it('should restrict bid eligibility and show closed banner when tender is NotSelected or Cancelled', () => {
      const notSelectedTender: ContractorTenderPackage = {
        ...service.allInvitations()[0],
        id: 'inv_not_selected',
        status: 'NotSelected',
      };
      const notSelectedElig = service.computeBidEligibility(notSelectedTender);
      expect(notSelectedElig.eligible).toBe(false);
      expect(notSelectedElig.code).toBe('NOT_SELECTED');
      expect(notSelectedElig.title).toContain('Not Selected');

      const cancelledTender: ContractorTenderPackage = {
        ...service.allInvitations()[0],
        id: 'inv_cancelled',
        status: 'Cancelled',
      };
      const cancelledElig = service.computeBidEligibility(cancelledTender);
      expect(cancelledElig.eligible).toBe(false);
      expect(cancelledElig.code).toBe('WITHDRAWN');
      expect(cancelledElig.title).toContain('Cancelled');
    });
  });
});
