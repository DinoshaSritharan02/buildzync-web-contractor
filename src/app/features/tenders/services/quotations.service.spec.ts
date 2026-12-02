import { TEST_QUOTATIONS_STORE, TEST_REVISION_HISTORY } from '../../../../testing/fixtures/commercial.fixture';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QuotationsService } from './quotations.service';
import { AuthContextService } from '../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER } from '../../../../testing/test-auth.fixtures';

describe('QuotationsService (M2-10 BOQ & Quotations Engine)', () => {
  let service: QuotationsService;
  let authContext: AuthContextService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        QuotationsService,
        AuthContextService,
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(QuotationsService);
    authContext = TestBed.inject(AuthContextService);
    httpMock = TestBed.inject(HttpTestingController);
    authContext.setUser(TEST_CONTRACTOR_PM_USER);
    service.hydrateForTesting(TEST_QUOTATIONS_STORE, TEST_REVISION_HISTORY, 'inv_apex_lakeside');
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created and have active tender set by default', () => {
    expect(service).toBeTruthy();
    expect(service.activeTenderId()).toBe('inv_apex_lakeside');
    const quote = service.currentQuotation();
    expect(quote).toBeTruthy();
    expect(quote?.tenderId).toBe('inv_apex_lakeside');
    expect(quote?.status).toBe('Submitted');
  });

  describe('Draft Management & Saving', () => {
    it('should load draft for direct request tender', () => {
      service.setActiveTenderId('inv_direct_peradeniya');
      const quote = service.currentQuotation();
      expect(quote).toBeTruthy();
      expect(quote?.status).toBe('Draft');
      expect(quote?.version).toBe(1);
    });

    it('should save draft changes and recompute totals and unpriced count', () => {
      service.setActiveTenderId('inv_direct_peradeniya');
      const res = service.saveDraft('inv_direct_peradeniya', {
        lineItems: [
          { id: '1', title: 'Preliminaries', description: 'Site works', amountLkr: 2000000 },
          { id: '2', title: 'Solar Package', description: 'Unpriced fixture', amountLkr: null },
        ],
        durationMonths: 7,
      });

      expect(res.ok).toBe(true);
      expect(res.draft?.totalAmountLkr).toBe(2000000);
      expect(res.draft?.unpricedLinesCount).toBe(1);
      expect(res.draft?.durationMonths).toBe(7);

      const updated = service.currentQuotation();
      expect(updated?.totalAmountLkr).toBe(2000000);
      expect(updated?.unpricedLinesCount).toBe(1);
    });

    it('should reject saving draft if quote is already in Submitted status', () => {
      service.setActiveTenderId('inv_apex_lakeside'); // Already 'Submitted'
      const res = service.saveDraft('inv_apex_lakeside', {
        durationMonths: 10,
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Cannot edit quotation');
      expect(service.errorMsg()).toContain('immutable');
    });
  });

  describe('Quotation Submission & Validation', () => {
    it('should reject submission if expected version does not match', () => {
      service.setActiveTenderId('inv_direct_peradeniya'); // Version 1 Draft
      const res = service.submitQuotation('inv_direct_peradeniya', 99, 1);
      expect(res.ok).toBe(false);
      expect(res.error).toContain('Concurrency Conflict');
    });

    it('should reject submission if latest scope addendum is not acknowledged', () => {
      service.setActiveTenderId('inv_direct_peradeniya');
      // Current scope is v1, but passing acknowledged 0
      const res = service.submitQuotation('inv_direct_peradeniya', 1, 0);
      expect(res.ok).toBe(false);
      expect(res.error).toContain('addendum');
    });

    it('should submit valid draft, transition to Submitted, and create immutable revision record', () => {
      service.setActiveTenderId('inv_direct_peradeniya');
      const res = service.submitQuotation('inv_direct_peradeniya', 1, 1);

      expect(res.ok).toBe(true);
      expect(res.receipt?.status).toBe('Submitted');
      expect(res.receipt?.version).toBe(1);
      expect(res.receipt?.totalAmountLkr).toBeGreaterThan(0);

      const quote = service.currentQuotation();
      expect(quote?.status).toBe('Submitted');
      expect(quote?.submittedAt).toBeDefined();

      const history = service.revisionHistory();
      expect(history.length).toBeGreaterThanOrEqual(1);
      const v1Record = history.find((r) => r.version === 1);
      expect(v1Record).toBeDefined();
      expect(v1Record?.status).toBe('Submitted');
      expect(v1Record?.snapshot.totalAmountLkr).toBe(quote?.totalAmountLkr);
    });
  });

  describe('Revision Creation (Submit Revision v(N+1))', () => {
    it('should reject revision creation if current quote is still in Draft status', () => {
      service.setActiveTenderId('inv_direct_peradeniya'); // Draft
      const res = service.createRevision('inv_direct_peradeniya');
      expect(res.ok).toBe(false);
      expect(res.error).toContain('must be Submitted');
    });

    it('should create new editable Draft v2 from Submitted v1 without modifying v1 history', () => {
      service.setActiveTenderId('inv_apex_lakeside'); // Currently Submitted v1
      const initialHistory = service.revisionHistory();
      const initialV1Snapshot = { ...initialHistory[0].snapshot };

      const res = service.createRevision('inv_apex_lakeside', 'Owner requested clarification on MEP');
      expect(res.ok).toBe(true);
      expect(res.newDraft?.version).toBe(2);
      expect(res.newDraft?.status).toBe('Draft');
      expect(res.newDraft?.basedOnVersionId).toBe('quote-lake-v1');

      // Active quote is now editable v2
      const activeQuote = service.currentQuotation();
      expect(activeQuote?.version).toBe(2);
      expect(activeQuote?.status).toBe('Draft');

      // Immutable v1 history snapshot must remain completely intact
      const historyAfter = service.revisionHistory();
      const v1After = historyAfter.find((h) => h.version === 1);
      expect(v1After).toBeDefined();
      expect(v1After?.status).toBe('Submitted');
      expect(v1After?.snapshot.id).toBe(initialV1Snapshot.id);
      expect(v1After?.snapshot.totalAmountLkr).toBe(initialV1Snapshot.totalAmountLkr);
    });
  });

  describe('Clarifications & Revision Inspection', () => {
    it('should append clarification message to current quotation', () => {
      service.setActiveTenderId('inv_apex_lakeside');
      const res = service.sendClarification(
        'inv_apex_lakeside',
        'We confirm our rates include outstation delivery of steel reinforcement to Kandy.',
      );

      expect(res.ok).toBe(true);
      expect(res.clarification?.message).toContain('outstation delivery');
      expect(res.clarification?.senderRole).toBe('ContractorPM');

      const updated = service.currentQuotation();
      expect(updated?.clarifications.some((c) => c.id === res.clarification?.id)).toBe(true);
    });

    it('should allow inspecting historical revision snapshot', () => {
      service.setActiveTenderId('inv_apex_lakeside');
      const v1Record = service.revisionHistory()[0];
      service.inspectRevision(v1Record);

      expect(service.inspectedRevision()).toBe(v1Record);

      service.inspectRevision(null);
      expect(service.inspectedRevision()).toBeNull();
    });
  });

  describe('Approved v2.4 API Contract Operations', () => {
    it('should invoke POST /v1/contractor/tenders/{tenderId}/quotes', () => {
      service.createQuotationDraftApi('inv_test_01', {
        boqLines: [{ title: 'Earthwork', description: 'Excavation', amountLkr: 500000, id: '1' }],
        proposedStartDate: '2027-01-01',
        exclusions: [],
      }).subscribe();

      const req = httpMock.expectOne('/v1/contractor/tenders/inv_test_01/quotes');
      expect(req.request.method).toBe('POST');
      req.flush({ id: 'q_test_1', tenderId: 'inv_test_01', version: 1, status: 'Draft' });
    });

    it('should invoke PATCH /v1/contractor/quotations/{quotationId}', () => {
      service.patchQuotationDraftApi('q_test_1', {
        durationMonths: 8,
      }).subscribe();

      const req = httpMock.expectOne('/v1/contractor/quotations/q_test_1');
      expect(req.request.method).toBe('PATCH');
      req.flush({ id: 'q_test_1', version: 1, status: 'Draft', durationMonths: 8 });
    });

    it('should invoke POST /v1/contractor/quotations/{quotationId}/submit with QuotationSubmitConfirmation', () => {
      service.submitQuotationApi('q_test_1', { expectedVersion: 1 }).subscribe((res) => {
        expect(res.status).toBe('Submitted');
      });

      const req = httpMock.expectOne('/v1/contractor/quotations/q_test_1/submit');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ expectedVersion: 1 });
      req.flush({ quotationId: 'q_test_1', version: 1, status: 'Submitted', totalAmountLkr: 1000000, unpricedCount: 0 });
    });

    it('should invoke POST /v1/contractor/quotations/{quotationId}/revisions with QuotationRevisionRequest', () => {
      service.createRevisionApi('q_test_1', {
        basedOnVersionId: 'q_test_1',
        reason: 'Scope addendum v2 adjustment',
      }).subscribe((res) => {
        expect(res.version).toBe(2);
      });

      const req = httpMock.expectOne('/v1/contractor/quotations/q_test_1/revisions');
      expect(req.request.method).toBe('POST');
      expect(req.request.body.basedOnVersionId).toBe('q_test_1');
      req.flush({ id: 'q_test_2', version: 2, status: 'Draft', basedOnVersionId: 'q_test_1' });
    });

    it('should invoke POST /v1/tender-clarifications and GET /v1/tender-clarifications/{quotationId}', () => {
      service.postClarificationApi({
        quotationId: 'q_test_1',
        messageText: 'Delivery to Central Province confirmed.',
      }).subscribe();

      const postReq = httpMock.expectOne('/v1/tender-clarifications');
      expect(postReq.request.method).toBe('POST');
      postReq.flush({ clarificationId: 'c1', quotationId: 'q_test_1', timestamp: new Date().toISOString() });

      service.getClarificationsApi('q_test_1').subscribe((items) => {
        expect(items.length).toBe(1);
      });

      const getReq = httpMock.expectOne('/v1/tender-clarifications/q_test_1');
      expect(getReq.request.method).toBe('GET');
      getReq.flush([{ id: 'c1', quotationId: 'q_test_1', messageText: 'Delivery confirmed' }]);
    });

    it('should omit estimatedDurationDays and chain saveDraft -> submitQuotation with real server quotationId in live mode', async () => {
      // Fresh non-fixture service instance
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          QuotationsService,
          AuthContextService,
          provideHttpClient(),
          provideHttpClientTesting(),
        ],
      });
      const liveService = TestBed.inject(QuotationsService);
      const liveAuth = TestBed.inject(AuthContextService);
      const liveHttp = TestBed.inject(HttpTestingController);
      liveAuth.setUser(TEST_CONTRACTOR_PM_USER);

      liveService.setActiveTenderId('tin_live_001');
      liveService.saveDraft(
        'tin_live_001',
        {
          durationMonths: 8,
          proposedStartDate: '2026-12-15',
          proposedEndDate: '2027-08-15',
          validityDate: '2026-12-30',
          lineItems: [{ id: 'li_1', title: 'Substructure', description: 'Piling', amountLkr: 350000 }],
        },
        { skipHttp: true },
      );
      liveService.submitQuotation('tin_live_001', 1, 1);

      const createReq = liveHttp.expectOne('/v1/contractor/tenders/tin_live_001/quotes');
      expect(createReq.request.method).toBe('POST');
      expect(createReq.request.body.estimatedDurationDays).toBeUndefined();
      expect(createReq.request.body.proposedDurationMonths).toBe(8);
      createReq.flush({ quotationId: 'quo_server_999', versionNo: 1, eTag: '"1"', status: 'Draft' });

      await Promise.resolve();
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 0));

      const submitReq = liveHttp.expectOne('/v1/contractor/quotations/quo_server_999/submit');
      expect(submitReq.request.method).toBe('POST');
      expect(submitReq.request.headers.get('If-Match')).toBe('"1"');
      submitReq.flush({
        quotationId: 'quo_server_999',
        versionNo: 1,
        status: 'Submitted',
        eTag: '"2"',
        submittedAt: '2026-12-01T01:00:00Z',
      });

      await new Promise((r) => setTimeout(r, 0));
      expect(liveService.currentQuotation()?.id).toBe('quo_server_999');
      expect(liveService.currentQuotation()?.status).toBe('Submitted');
      expect(liveService.successMsg()).toContain('formally submitted');
      liveHttp.verify();
    });
  });
});
