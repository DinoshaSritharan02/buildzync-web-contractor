import { TEST_AGREEMENTS_STORE, TEST_COMPANY_AI_PROFILES, TEST_ORGANISATION, TEST_QUOTATIONS_STORE, TEST_REVISION_HISTORY, TEST_SERVICE_CATEGORIES, TEST_VERIFICATION_REQUEST } from '../../../../../testing/fixtures/commercial.fixture';
import { INITIAL_TEST_TENDERS } from '../../../../../testing/fixtures/commercial.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { TendersQuotationsComponent } from './tenders-quotations';
import { TendersService } from '../../services/tenders.service';
import { AgreementsService } from '../../../agreements/services/agreements.service';
import { QuotationsService } from '../../services/quotations.service';
import { CompanyAiService } from '../../services/company-ai.service';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER } from '../../../../../testing/test-auth.fixtures';
import { CompanyProfileService } from '../../../company-profile/services/company-profile.service';
import { ContractorTenderPackage } from '../../models/tenders.model';

describe('TendersQuotationsComponent (CON-SCR-012 / M2-09 & M2-10)', () => {
  let component: TendersQuotationsComponent;
  let fixture: ComponentFixture<TendersQuotationsComponent>;
  let tendersService: TendersService;
  let quotationsService: QuotationsService;
  let companyAiService: CompanyAiService;
  let authContext: AuthContextService;
  let companyService: CompanyProfileService;
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TendersQuotationsComponent],
      providers: [
        TendersService,
        QuotationsService,
        CompanyAiService,
        AuthContextService,
        CompanyProfileService,
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TendersQuotationsComponent);
    component = fixture.componentInstance;
    tendersService = TestBed.inject(TendersService);
    quotationsService = TestBed.inject(QuotationsService);
    companyAiService = TestBed.inject(CompanyAiService);
    authContext = TestBed.inject(AuthContextService);
    companyService = TestBed.inject(CompanyProfileService);
    httpTesting = TestBed.inject(HttpTestingController);

    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    tendersService.hydrateForTesting(INITIAL_TEST_TENDERS, 'inv_apex_direct_kandy');
    quotationsService.hydrateForTesting(TEST_QUOTATIONS_STORE, TEST_REVISION_HISTORY, 'inv_apex_lakeside');
    companyService.hydrateForTesting(TEST_ORGANISATION, TEST_VERIFICATION_REQUEST, TEST_SERVICE_CATEGORIES);
    companyAiService.hydrateProfileForTesting(TEST_COMPANY_AI_PROFILES['org-cont-001']);

    const agreementsService = TestBed.inject(AgreementsService);
    agreementsService.hydrateForTesting(TEST_AGREEMENTS_STORE['inv_apex_lakeside']);

    fixture.detectChanges();
    httpTesting.match('/v1/contractor/tenders/inbox').forEach((r) => r.flush({ items: INITIAL_TEST_TENDERS }));
    httpTesting.match((r) => r.url.startsWith('/v1/agreements/') || r.url.endsWith('/agreement')).forEach((r) => {
      const parts = r.request.url.split('/');
      const id = r.request.url.endsWith('/agreement') ? (parts[parts.length - 2] ?? '') : (parts[parts.length - 1] ?? '');
      r.flush(TEST_AGREEMENTS_STORE[id] ?? null);
    });
    fixture.detectChanges();
    await fixture.whenStable();
  });

  const flushAgreements = (tenderId: string) => {
    const match = TEST_AGREEMENTS_STORE[tenderId] ?? null;
    httpTesting.match((r) => r.url === `/v1/agreements/${tenderId}` || r.url === `/v1/contractor/tenders/${tenderId}/agreement`).forEach((r) => r.flush(match));
    fixture.detectChanges();
  };

  it('should create and render page title and subtitle', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.bz-page-title')?.textContent).toContain(
      'Tenders, Direct Requests & Agreements',
    );
    expect(compiled.querySelector('.bz-page-sub')?.textContent).toContain(
      'Inspect project briefs, acknowledge scope addenda',
    );
  });

  describe('Tender Inbox & Filters', () => {
    it('should list incoming invitations and display correct count on tab', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      const cards = compiled.querySelectorAll('.bz-inv-card');
      expect(cards.length).toBeGreaterThan(0);
      expect(compiled.querySelector('.bz-tab-count')?.textContent).toContain(
        cards.length.toString(),
      );
    });

    it('should filter between Competitive Tenders and Direct 1-on-1 Requests', () => {
      component.tendersService.setFilter('TENDER');
      fixture.detectChanges();

      let compiled = fixture.nativeElement as HTMLElement;
      let badges = compiled.querySelectorAll('.inbox-column .bz-badge');
      badges.forEach((b) => {
        if (b.textContent?.includes('Request') || b.textContent?.includes('Tender')) {
          expect(b.textContent).toContain('Competitive Tender');
        }
      });

      component.tendersService.setFilter('DIRECT');
      fixture.detectChanges();

      compiled = fixture.nativeElement as HTMLElement;
      badges = compiled.querySelectorAll('.inbox-column .bz-badge');
      badges.forEach((b) => {
        if (b.textContent?.includes('Request') || b.textContent?.includes('Tender')) {
          expect(b.textContent).toContain('Direct Request');
        }
      });
    });

    it('should select an invitation when clicked and apply is-selected styling', () => {
      component.selectInvitation('inv_apex_lakeside');
      fixture.detectChanges();

      expect(component.selectedTenderId()).toBe('inv_apex_lakeside');
      const compiled = fixture.nativeElement as HTMLElement;
      const selectedCard = compiled.querySelector('.bz-inv-card.is-selected');
      expect(selectedCard?.textContent).toContain('Lakeside Villa');
    });

    it('should show empty inbox message when filter returns zero results', () => {
      (tendersService as any).tenderStore.set([]);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.empty-inbox-card')).toBeTruthy();
      expect(compiled.querySelector('.empty-inbox-card')?.textContent).toContain(
        'No Invitations Found',
      );
    });
  });

  describe('Scope Viewing & Addenda Acknowledgment', () => {
    it('should display missing scope warning when scope is null', () => {
      const missingScopeTender: ContractorTenderPackage = {
        ...INITIAL_TEST_TENDERS[0],
        id: 'inv_null_scope_sample',
        scope: null,
      };

      (tendersService as any).tenderStore.update((list: any) => [...list, missingScopeTender]);
      component.selectInvitation(missingScopeTender.id);
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.missing-scope-panel')).toBeTruthy();
      expect(compiled.querySelector('.missing-scope-panel')?.textContent).toContain(
        'Incomplete Tender Scope Information',
      );
    });

    it('should show addendum alert banner when acknowledgedScopeVersion < scopeVersion', () => {
      component.selectInvitation('inv_apex_addendum_pending');
      fixture.detectChanges();

      const tender = component.selectedTender();
      expect(tender).toBeTruthy();
      expect(tender!.acknowledgedScopeVersion).toBeLessThan(tender!.scopeVersion);

      const compiled = fixture.nativeElement as HTMLElement;
      const alertBanner = compiled.querySelector('.addendum-alert-banner');
      expect(alertBanner).toBeTruthy();
      expect(alertBanner?.textContent).toContain('Addendum Alert: Owner updated project scope to v2');
    });

    it('should call acknowledgeAddendum and advance acknowledgedScopeVersion', () => {
      component.selectInvitation('inv_apex_addendum_pending');
      fixture.detectChanges();

      flushAgreements('inv_apex_addendum_pending');
      const tender = component.selectedTender()!;
      component.acknowledgeAddendum(tender);
      const req = httpTesting.expectOne('/v1/contractor/tenders/inv_apex_addendum_pending/acknowledge-addendum');
      req.flush({ ok: true });
      fixture.detectChanges();

      const updated = component.selectedTender();
      expect(updated?.acknowledgedScopeVersion).toBe(updated?.scopeVersion);
    });
  });

  describe('Accept / Decline Workflows', () => {
    it('should enable Accept button for eligible verified contractor', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      expect(component.eligibility().eligible).toBe(true);
      const compiled = fixture.nativeElement as HTMLElement;
      const acceptBtn = compiled.querySelector('.bz-banner--info .bz-btn-primary') as HTMLButtonElement;
      expect(acceptBtn?.disabled).toBe(false);
    });

    it('should transition to Accepted state and render BOQ composer workspace', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      flushAgreements('inv_apex_direct_kandy');

      component.acceptInvitation('inv_apex_direct_kandy');
      const req = httpTesting.expectOne('/v1/contractor/tenders/inv_apex_direct_kandy/accept');
      req.flush({ ok: true });
      fixture.detectChanges();

      expect(component.selectedTender()?.status).toBe('Accepted');
      expect(component.lifecycleStage()).toBeGreaterThanOrEqual(2);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.boq-workspace-container')).toBeTruthy();
      expect(compiled.querySelector('.bz-boq-head')?.textContent).toContain('Itemized BOQ Quotation');
    });

    it('should restrict acceptance when company verification is not Verified', () => {
      (companyService as any).organisation.update((org: any) => ({
        ...org,
        verificationState: 'Unverified',
      }));

      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      expect(component.eligibility().eligible).toBe(false);
      expect(component.eligibility().code).toBe('VERIFICATION_REQUIRED');

      const compiled = fixture.nativeElement as HTMLElement;
      const acceptBtn = compiled.querySelector('.bz-banner--info .bz-btn-primary') as HTMLButtonElement;
      expect(acceptBtn?.disabled).toBe(true);
      expect(compiled.querySelector('.bz-banner--warning')?.textContent).toContain(
        'Business Verification Required',
      );
    });

    it('should toggle decline panel and submit decline with reason', () => {
      component.selectInvitation('inv_apex_direct_kandy');
      fixture.detectChanges();

      component.toggleDeclinePanel();
      fixture.detectChanges();

      expect(component.decliningInv()).toBe(true);
      component.declineReasonCode = 'CAPACITY_CONSTRAINTS';
      component.declineExplanation = 'Firm fully booked for Q1.';

      component.submitDecline('inv_apex_direct_kandy');
      const req = httpTesting.expectOne('/v1/contractor/tenders/inv_apex_direct_kandy/decline');
      req.flush({ ok: true });
      fixture.detectChanges();

      expect(component.selectedTender()?.status).toBe('Declined');
    });
  });

  describe('M2-10 Structured BOQ Builder & Calculations', () => {
    beforeEach(() => {
      // Select the accepted Lakeside tender which has an active quote
      component.selectInvitation('inv_apex_lakeside');
      fixture.detectChanges();
    });

    it('should render the BOQ lines and calculate priced total correctly', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.boq-workspace-container')).toBeTruthy();

      const totalPill = compiled.querySelector('.bz-total-pill strong');
      expect(totalPill?.textContent).toContain('10,200,000');
      expect(component.computedQuoteTotal()).toBe(10200000);
      expect(component.unpricedCount()).toBe(1);
    });

    it('should add a new line item and recalculate total', () => {
      const initialCount = component.draftLines().length;
      component.addLine();
      fixture.detectChanges();

      expect(component.draftLines().length).toBe(initialCount + 1);
      expect(component.computedQuoteTotal()).toBe(10200000 + 350000);
    });

    it('should remove a line item and recalculate total', () => {
      component.removeLine(0); // Removes 3,800,000 line
      fixture.detectChanges();

      expect(component.computedQuoteTotal()).toBe(6400000);
    });

    it('should toggle unpriced state to null and recompute total without that line', () => {
      const line = component.draftLines()[0]; // Currently 3,800,000
      component.toggleUnpriced(line);
      fixture.detectChanges();

      expect(line.amountLkr).toBeNull();
      expect(component.computedQuoteTotal()).toBe(6400000);
      expect(component.unpricedCount()).toBe(2);

      // Toggle back to priced
      component.toggleUnpriced(line);
      fixture.detectChanges();
      expect(line.amountLkr).toBe(500000);
      expect(component.computedQuoteTotal()).toBe(6400000 + 500000);
    });

    it('should add and remove inclusions and exclusions', () => {
      component.newInclusionText = 'Dedicated HSE Safety Officer';
      component.addInclusion();
      expect(component.inclusions()).toContain('Dedicated HSE Safety Officer');

      component.removeInclusion(component.inclusions().length - 1);
      expect(component.inclusions()).not.toContain('Dedicated HSE Safety Officer');

      component.newExclusionText = 'Piling & Dewatering';
      component.addExclusion();
      expect(component.exclusions()).toContain('Piling & Dewatering');

      component.removeExclusion(component.exclusions().length - 1);
      expect(component.exclusions()).not.toContain('Piling & Dewatering');
    });

    it('should save draft through QuotationsService', () => {
      // Create mutable revision v2 from submitted v1
      component.handleCreateRevision(1);
      fixture.detectChanges();

      component.quoteDurationMonths = 9;
      component.saveDraft();
      fixture.detectChanges();

      const saved = quotationsService.currentQuotation();
      expect(saved?.durationMonths).toBe(9);
    });
  });

  describe('M2-10 Company AI BOQ Drafter', () => {
    beforeEach(() => {
      component.selectInvitation('inv_apex_lakeside');
      fixture.detectChanges();
    });

    it('should render the Company AI Drafter card with vault summary', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      const aiPanel = compiled.querySelector('.bz-ai-panel');
      expect(aiPanel).toBeTruthy();
      expect(aiPanel?.textContent).toContain('COMPANY AI BOQ DRAFTER');
      expect(aiPanel?.textContent).toContain('7,200');
    });

    it('should generate personalized AI draft and allow applying it to editor', () => {
      component.aiBidStrategy = 'StandardVault';
      component.generateAiDraft();
      fixture.detectChanges();

      const draft = component.lastAiDraft();
      expect(draft).toBeTruthy();
      expect(draft?.recommendedTotalLkr).toBeGreaterThan(0);
      expect(draft?.lineItems.length).toBeGreaterThan(0);

      const initialTotal = component.computedQuoteTotal();
      component.applyAiDraftToEditor();
      fixture.detectChanges();

      expect(component.draftLines().length).toBe(draft!.lineItems.length);
      expect(component.computedQuoteTotal()).not.toBe(initialTotal);
    });
  });

  describe('M2-10 Submission & Immutable Revisions', () => {
    beforeEach(() => {
      component.selectInvitation('inv_apex_lakeside');
      fixture.detectChanges();
    });

    it('should open and close the submit confirmation modal', () => {
      component.openSubmitModal();
      fixture.detectChanges();

      expect(component.showSubmitModal()).toBe(true);
      const modal = fixture.nativeElement.querySelector('app-quotation-submit-modal');
      expect(modal).toBeTruthy();

      component.closeSubmitModal();
      fixture.detectChanges();
      expect(component.showSubmitModal()).toBe(false);
    });

    it('should render revision history pills and switch between submitted v1 and draft v2', () => {
      const historyComponent = fixture.nativeElement.querySelector('app-quotation-revision-history');
      expect(historyComponent).toBeTruthy();
      expect(historyComponent.textContent).toContain('v1 · Submitted');

      // Create Revision v2
      component.handleCreateRevision(1);
      fixture.detectChanges();

      const activeQuote = component.activeQuote();
      expect(activeQuote?.version).toBe(2);
      expect(activeQuote?.status).toBe('Draft');
    });
  });

  describe('Version-bound Clarifications Thread', () => {
    beforeEach(() => {
      component.selectInvitation('inv_apex_lakeside');
      fixture.detectChanges();
    });

    it('should display clarifications feed and post reply', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.bz-thread-card')).toBeTruthy();

      component.clarificationText = 'Foundation works will utilize Grade 25 ready-mix concrete.';
      component.sendClarification();
      fixture.detectChanges();

      const activeQuote = component.activeQuote();
      const lastClar = activeQuote?.clarifications[activeQuote.clarifications.length - 1];
      expect(lastClar?.message).toContain('Grade 25 ready-mix');
      expect(lastClar?.senderRole).toBe('ContractorPM');
      expect(component.clarificationText).toBe('');
    });
  });

  describe('Agreement Review & Dual Confirmation (M3-04)', () => {
    beforeEach(() => {
      component.selectInvitation('inv_apex_lakeside');
      flushAgreements('inv_apex_lakeside');
    });

    it('should render Agreement Review Card and set lifecycleStage to 3', () => {
      expect(component.lifecycleStage()).toBe(3);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-agreement-review-card')).toBeTruthy();
      expect(compiled.textContent).toContain('AGR-2026-LAKE-01');
      expect(compiled.textContent).toContain('LKR 10,200,000');
    });

    it('should open and close Agreement Confirmation Modal', () => {
      expect(component.showAgreementConfirmModal()).toBe(false);

      component.openAgreementConfirmModal();
      fixture.detectChanges();

      expect(component.showAgreementConfirmModal()).toBe(true);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('app-agreement-confirm-modal')).toBeTruthy();

      component.closeAgreementConfirmModal();
      fixture.detectChanges();
      expect(component.showAgreementConfirmModal()).toBe(false);
      expect(compiled.querySelector('app-agreement-confirm-modal')).toBeFalsy();
    });

    it('should confirm agreement and transition to Active when both parties confirmed', () => {
      // In seed data for Lakeside Villa, Owner is already confirmed for v1
      const initialAg = component.agreementsService.activeAgreement();
      expect(initialAg?.ownerConfirmation.isConfirmed).toBe(true);

      component.openAgreementConfirmModal();
      fixture.detectChanges();

      component.handleContractorAgreementConfirm({
        agreementId: 'agr_lake_2026_01',
        expectedVersion: 1,
        signatoryName: 'Kamal Perera',
        timestamp: new Date().toISOString(),
        legalAcknowledgment: true,
      });

      const req = httpTesting.expectOne('/v1/contractor/agreements/agr_lake_2026_01/sign');
      expect(req.request.method).toBe('POST');
      req.flush({
        receiptId: 'REC-ACT-001',
        agreementId: 'agr_lake_2026_01',
        agreementNumber: 'AGR-2026-LAKE-01',
        version: 1,
        signatoryName: 'Kamal Perera',
        signatoryRole: 'ContractorPM',
        confirmedAt: new Date().toISOString(),
        status: 'ActiveConfirmed',
        isProjectActivated: true,
        activeProjectId: 'proj_lake_01',
        unlockedSiteAddress: 'No. 42 Lake View Sanctuary, Kurunegala',
      });
      fixture.detectChanges();

      expect(component.showAgreementConfirmModal()).toBe(false);
      const updatedAg = component.agreementsService.activeAgreement();
      expect(updatedAg?.contractorConfirmation.isConfirmed).toBe(true);
      expect(updatedAg?.isActivated).toBe(true);
      expect(component.lifecycleStage()).toBe(4); // Lifecycle reaches Active Site!
    });

    it('should handle Return for Amendment and update agreement state', () => {
      component.handleReturnForAmendment('Need adjusted retention percentage from 5% to 3%.');

      const req = httpTesting.expectOne('/v1/contractor/agreements/agr_lake_2026_01/return');
      expect(req.request.method).toBe('POST');
      req.flush({ success: true });
      fixture.detectChanges();

      const ag = component.agreementsService.activeAgreement();
      expect(ag?.status).toBe('ReturnedForAmendment');
      expect(ag?.amendmentHistory.length).toBe(1);
      expect(ag?.amendmentHistory[0].reason).toContain('adjusted retention percentage');
    });

    it('should lock non-selected contractor UI to read-only Stage 1 when Owner enters Agreement with another firm', () => {
      const base = component.tendersService.allInvitations()[0];
      const closedTender: ContractorTenderPackage = {
        ...base,
        id: 'inv_closed_rival',
        status: 'NotSelected',
      };
      tendersService.hydrateForTesting([closedTender], 'inv_closed_rival');
      quotationsService.hydrateForTesting(
        {
          inv_closed_rival: {
            ...TEST_QUOTATIONS_STORE['inv_apex_lakeside'],
            tenderId: 'inv_closed_rival',
            status: 'Submitted',
          },
        },
        {},
        'inv_closed_rival',
      );
      component.selectInvitation('inv_closed_rival');
      flushAgreements('inv_closed_rival');
      fixture.detectChanges();

      expect(component.isInvitationClosed()).toBe(true);
      expect(component.lifecycleStage()).toBe(1);
      expect(component.canAccessStep(2)).toBe(false);
      expect(component.canAccessStep(3)).toBe(false);
      const compiled = fixture.nativeElement as HTMLElement;
      const dangerBanner = compiled.querySelector('.bz-banner--danger');
      expect(dangerBanner?.textContent).toContain('Tender Closed — Not Selected');
    });

    it('should lock Accepted draft tender to Stage 1 and show expired banner once submission deadline passes', () => {
      const base = component.tendersService.allInvitations()[0];
      const expiredDraftTender: ContractorTenderPackage = {
        ...base,
        id: 'inv_accepted_expired',
        status: 'Accepted',
        expiresAt: '2026-10-01T18:00:00Z',
        awardClosesAt: '2026-10-15T18:00:00Z',
      };
      tendersService.hydrateForTesting([expiredDraftTender], 'inv_accepted_expired');
      component.selectInvitation('inv_accepted_expired');
      flushAgreements('inv_accepted_expired');
      fixture.detectChanges();

      expect(component.isInvitationClosed()).toBe(true);
      expect(component.lifecycleStage()).toBe(1);
      expect(component.canAccessStep(2)).toBe(false);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Tender Submission Window Closed');
    });

    it('should show Award Window Expired banner and hide revision button when QuoteSubmitted award window lapses', () => {
      const base = component.tendersService.allInvitations()[0];
      const lapsedQuoteTender: ContractorTenderPackage = {
        ...base,
        id: 'inv_quote_lapsed',
        status: 'QuoteSubmitted',
        expiresAt: '2026-10-01T18:00:00Z',
        awardClosesAt: '2026-10-15T18:00:00Z',
      };
      tendersService.hydrateForTesting([lapsedQuoteTender], 'inv_quote_lapsed');
      quotationsService.hydrateForTesting(
        {
          inv_quote_lapsed: {
            ...TEST_QUOTATIONS_STORE['inv_apex_lakeside'],
            tenderId: 'inv_quote_lapsed',
            status: 'Submitted',
            validityDate: '2026-10-15',
          },
        },
        {},
        'inv_quote_lapsed',
      );
      component.selectInvitation('inv_quote_lapsed');
      flushAgreements('inv_quote_lapsed');
      fixture.detectChanges();

      expect(component.isSubmittedQuoteExpired(lapsedQuoteTender)).toBe(true);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Owner Award Window / Bid Validity Lapsed');
      expect(compiled.textContent).not.toContain('Submit Revision');
    });
  });
});
