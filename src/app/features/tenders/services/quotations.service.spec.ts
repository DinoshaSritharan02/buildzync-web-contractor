import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { beforeEach, describe, expect, it } from 'vitest';
import { QuotationsService } from './quotations.service';
import { AuthContextService, MOCK_CONTRACTOR_PM_USER } from '../../../core/auth/auth-context.service';

describe('QuotationsService (M2-10 BOQ & Quotations Engine)', () => {
  let service: QuotationsService;
  let authContext: AuthContextService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [QuotationsService, AuthContextService, provideHttpClient()],
    });
    service = TestBed.inject(QuotationsService);
    authContext = TestBed.inject(AuthContextService);
    authContext.setUser(MOCK_CONTRACTOR_PM_USER);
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
});
