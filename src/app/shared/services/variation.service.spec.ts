/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-13 — Variation State Management Service Unit Tests
 *
 * Verifies:
 * - Baseline calculations (14.1M base + 300K approved = 14.4M revised)
 * - Draft creation, validation & edit workflows
 * - Draft vs Submitted status separation
 * - CRITICAL INVARIANT: No auto-apply on PM proposal (submitting does not change contract baseline)
 * - CRITICAL INVARIANT: Once-only baseline application (prevents double counting)
 * - PM-only role authorization & non-PM denial
 * - Version history tracking (v1 -> v2 on rework)
 */

import { TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { VariationService } from './variation.service';
import { SEEDED_VARIATIONS } from '../../../testing/fixtures/variation.fixture';
import { CreateVariationDraftDto, ReviseVariationDto } from '../models/variation.model';

describe('VariationService (M6-13)', () => {
  let service: VariationService;
  let mockAuthService: {
    currentUser: ReturnType<typeof vi.fn>;
    isSupervisor: ReturnType<typeof vi.fn>;
  };

  const pmUser = {
    id: 'user-pm-001',
    fullName: 'Kasun Perera',
    email: 'kasun@apexbuilders.lk',
    role: 'ContractorPM',
    organisationId: 'org-apex-001',
  };

  const supervisorUser = {
    id: 'user-sup-001',
    fullName: 'Sunil Silva',
    email: 'sunil@apexbuilders.lk',
    role: 'SiteSupervisor',
    organisationId: 'org-apex-001',
  };

  beforeEach(() => {
    mockAuthService = {
      currentUser: vi.fn().mockReturnValue(pmUser),
      isSupervisor: vi.fn().mockReturnValue(false),
    };

    TestBed.configureTestingModule({
      providers: [
        VariationService,
        { provide: AuthContextService, useValue: mockAuthService },
      ],
    });

    service = TestBed.inject(VariationService);
    // Reset variations to seed clone
    service.variations.set(JSON.parse(JSON.stringify(SEEDED_VARIATIONS)));
    service.activeFilter.set('ALL');
  });

  describe('Baseline Calculation & Financial Metrics', () => {
    it('computes initial baseline summary matching prototype values', () => {
      const summary = service.baselineSummary();

      expect(summary.originalContractValueLkr).toBe(14100000);
      expect(summary.approvedVariationsCostLkr).toBe(300000); // Only VO-001 is Approved & Applied
      expect(summary.revisedContractValueLkr).toBe(14400000); // 14.1M + 300K

      expect(summary.originalDurationDays).toBe(180);
      expect(summary.approvedScheduleExtensionDays).toBe(5); // VO-001 +5 Days
      expect(summary.revisedDurationDays).toBe(185);

      expect(summary.appliedVariationsCount).toBe(1);
      expect(summary.pendingOwnerDecisionsCount).toBe(2); // VO-002 and VO-003 are Submitted
      expect(summary.draftCount).toBe(1); // VO-004 is Draft
    });

    it('filters variations by activeFilter signal', () => {
      service.activeFilter.set('Approved');
      expect(service.filteredVariations().length).toBe(1);
      expect(service.filteredVariations()[0].id).toBe('vo-001');

      service.activeFilter.set('Submitted');
      expect(service.filteredVariations().length).toBe(2);

      service.activeFilter.set('AppliedToBaseline');
      expect(service.filteredVariations().length).toBe(1);
      expect(service.filteredVariations()[0].appliedToBaseline).toBe(true);

      service.activeFilter.set('ALL');
      expect(service.filteredVariations().length).toBe(6);
    });
  });

  describe('Draft Creation & Validation', () => {
    it('creates a new variation draft when user is Contractor PM', () => {
      const dto: CreateVariationDraftDto = {
        projectId: 'proj-active-001',
        title: 'Generator Room Acoustic Panelling',
        category: 'ClientUpgrade',
        costImpactLkr: 220000,
        scheduleDays: 3,
        justification: 'Soundproofing generator room to under 65dB at boundary.',
      };

      const result = service.createDraft(dto);

      expect(result.ok).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.status).toBe('Draft');
      expect(result.data?.appliedToBaseline).toBe(false);
      expect(result.data?.currentVersion).toBe(1);
      expect(result.data?.history.length).toBe(1);
      expect(result.data?.history[0].action).toBe('DraftCreated');

      expect(service.variations()[0].title).toBe('Generator Room Acoustic Panelling');
    });

    it('INVARIANT: Creating a draft does NOT change revised contract value or schedule baseline', () => {
      const initialSummary = service.baselineSummary();

      service.createDraft({
        projectId: 'proj-active-001',
        title: 'Expensive Luxury Chandelier Wiring',
        category: 'ClientUpgrade',
        costImpactLkr: 1500000, // Large draft amount
        scheduleDays: 14,
        justification: 'Internal PM draft not submitted.',
      });

      const updatedSummary = service.baselineSummary();
      expect(updatedSummary.revisedContractValueLkr).toBe(initialSummary.revisedContractValueLkr);
      expect(updatedSummary.approvedVariationsCostLkr).toBe(initialSummary.approvedVariationsCostLkr);
      expect(updatedSummary.revisedDurationDays).toBe(initialSummary.revisedDurationDays);
    });

    it('rejects draft creation with empty or whitespace-only title', () => {
      const result = service.createDraft({
        projectId: 'proj-active-001',
        title: '   ',
        category: 'ClientUpgrade',
        costImpactLkr: 100000,
        scheduleDays: 2,
        justification: 'Test',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('title is required');
    });

    it('rejects draft creation with invalid cost impact', () => {
      const result = service.createDraft({
        projectId: 'proj-active-001',
        title: 'Valid Title',
        category: 'ClientUpgrade',
        costImpactLkr: NaN,
        scheduleDays: 2,
        justification: 'Test',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Cost impact must be a valid number');
    });

    it('rejects draft creation with non-integer schedule days', () => {
      const result = service.createDraft({
        projectId: 'proj-active-001',
        title: 'Valid Title',
        category: 'ClientUpgrade',
        costImpactLkr: 100000,
        scheduleDays: 2.5,
        justification: 'Test',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('valid integer number of days');
    });

    it('rejects draft creation if user is not Contractor PM', () => {
      mockAuthService.currentUser.mockReturnValue(supervisorUser);

      const result = service.createDraft({
        projectId: 'proj-active-001',
        title: 'Supervisor Variation Attempt',
        category: 'ClientUpgrade',
        costImpactLkr: 100000,
        scheduleDays: 2,
        justification: 'Forbidden',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });
  });

  describe('Draft Editing & Discarding', () => {
    it('allows Contractor PM to update an existing draft', () => {
      const result = service.updateDraft('vo-004', {
        title: 'Rainwater Tank Capacity Tripling (Updated)',
        costImpactLkr: 240000,
        scheduleDays: 6,
        justification: 'Updated tank dimension calculation.',
      });

      expect(result.ok).toBe(true);
      expect(result.data?.title).toBe('Rainwater Tank Capacity Tripling (Updated)');
      expect(result.data?.assessedCostImpactLkr).toBe(240000);
      expect(result.data?.assessedScheduleDays).toBe(6);
      expect(result.data?.history.some((h) => h.action === 'DraftUpdated')).toBe(true);
    });

    it('prevents updating non-draft variations (e.g. Approved or Submitted)', () => {
      const result = service.updateDraft('vo-001', {
        title: 'Trying to edit approved variation',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Only Draft or Returned variations can be edited');
    });

    it('allows discarding a draft variation and removes it from the store', () => {
      const initialCount = service.variations().length;
      const result = service.discardDraft('vo-004');

      expect(result.ok).toBe(true);
      expect(service.variations().length).toBe(initialCount - 1);
      expect(service.variations().find((v) => v.id === 'vo-004')).toBeUndefined();
    });

    it('prevents discarding a non-draft variation', () => {
      const result = service.discardDraft('vo-002'); // vo-002 is Submitted

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Only Draft variations can be discarded');
    });
  });

  describe('Formal Versioned Submission (CRITICAL INVARIANT)', () => {
    it('submits a draft variation and transitions status to Submitted', () => {
      const result = service.submitVariation('vo-004');

      expect(result.ok).toBe(true);
      expect(result.data?.status).toBe('Submitted');
      expect(result.data?.submittedAt).toBeDefined();
      expect(result.data?.appliedToBaseline).toBe(false);

      const latestEvent = result.data?.history[result.data.history.length - 1];
      expect(latestEvent?.action).toBe('SubmittedForApproval');
      expect(latestEvent?.version).toBe(1);
    });

    it('CORE TEST: Submitting a variation proposal does NOT auto-apply or change contract baseline', () => {
      const beforeBaseline = service.baselineSummary();

      // Submit vo-004 (LKR 180,000, 4 days)
      service.submitVariation('vo-004');

      const afterBaseline = service.baselineSummary();

      // Baseline MUST be completely unchanged
      expect(afterBaseline.revisedContractValueLkr).toBe(beforeBaseline.revisedContractValueLkr);
      expect(afterBaseline.approvedVariationsCostLkr).toBe(beforeBaseline.approvedVariationsCostLkr);
      expect(afterBaseline.revisedDurationDays).toBe(beforeBaseline.revisedDurationDays);
      expect(afterBaseline.approvedScheduleExtensionDays).toBe(beforeBaseline.approvedScheduleExtensionDays);
    });

    it('rejects duplicate submission of an already submitted variation', () => {
      const result = service.submitVariation('vo-002'); // Already 'Submitted'

      expect(result.ok).toBe(false);
      expect(result.error).toContain("Cannot submit a variation in 'Submitted' status");
    });

    it('rejects submission if user is not Contractor PM', () => {
      mockAuthService.currentUser.mockReturnValue(supervisorUser);

      const result = service.submitVariation('vo-004');

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });
  });

  describe('Owner-Initiated Variation Assessment', () => {
    it('allows Contractor PM to assess and submit impact for Owner-initiated variation', () => {
      // Create an owner-initiated draft variation
      const ownerReq = service.variations().find((v) => v.id === 'vo-003');
      expect(ownerReq?.originRole).toBe('Owner');

      const result = service.assessOwnerVariation({
        variationId: 'vo-003',
        assessedCostImpactLkr: 320000,
        assessedScheduleDays: 4,
        contractorNotes: 'Revised pergola glass thickness to 12mm laminated.',
      });

      expect(result.ok).toBe(true);
      expect(result.data?.status).toBe('Submitted');
      expect(result.data?.assessedCostImpactLkr).toBe(320000);
      expect(result.data?.assessedScheduleDays).toBe(4);
      expect(result.data?.appliedToBaseline).toBe(false);
    });

    it('rejects assessment if variation was not initiated by Owner', () => {
      const result = service.assessOwnerVariation({
        variationId: 'vo-004', // ContractorPM initiated
        assessedCostImpactLkr: 200000,
        assessedScheduleDays: 2,
        contractorNotes: 'Invalid attempt',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('not initiated by the Project Owner');
    });
  });

  describe('Returned Variation Revision (v1 -> v2 Lifecycle)', () => {
    it('revises a Returned variation, bumps version to v2, and resubmits for Owner review', () => {
      const returnedVo = service.variations().find((v) => v.id === 'vo-006');
      expect(returnedVo?.status).toBe('Returned');
      expect(returnedVo?.currentVersion).toBe(1);

      const dto: ReviseVariationDto = {
        variationId: 'vo-006',
        newCostImpactLkr: 135000,
        newScheduleDays: 2,
        revisedJustification: 'Attached structural engineer endorsement letter (Doc ref: ENG-SE-CORING-OK.pdf).',
        supportingDocumentRef: 'ENG-SE-CORING-OK.pdf',
      };

      const result = service.reviseReturnedVariation(dto);

      expect(result.ok).toBe(true);
      expect(result.data?.status).toBe('Submitted');
      expect(result.data?.currentVersion).toBe(2); // Bumped to v2
      expect(result.data?.assessedCostImpactLkr).toBe(135000);
      expect(result.data?.supportingDocumentRef).toBe('ENG-SE-CORING-OK.pdf');
      expect(result.data?.appliedToBaseline).toBe(false);

      const latestEvent = result.data?.history[result.data.history.length - 1];
      expect(latestEvent?.version).toBe(2);
      expect(latestEvent?.action).toBe('SubmittedForApproval');
    });

    it('rejects revision with empty justification note', () => {
      const result = service.reviseReturnedVariation({
        variationId: 'vo-006',
        newCostImpactLkr: 135000,
        newScheduleDays: 2,
        revisedJustification: '   ',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Revised engineering justification is required');
    });
  });

  describe('Withdrawal & Baseline Application Semantics', () => {
    it('allows withdrawing a draft or submitted variation before Owner approval', () => {
      const result = service.withdrawVariation('vo-002', 'Design altered by mutual agreement');

      expect(result.ok).toBe(true);
      expect(result.data?.status).toBe('Withdrawn');
      expect(result.data?.appliedToBaseline).toBe(false);
    });

    it('rejects withdrawing an already approved variation', () => {
      const result = service.withdrawVariation('vo-001', 'Trying to withdraw approved');

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Cannot withdraw an approved variation');
    });

    it('applies an approved variation to baseline exactly once', () => {
      // Simulate an unapplied approved variation
      service.variations.update((list) => [
        {
          ...list[0],
          id: 'vo-test-approved',
          voNumber: 'VO-2026-099',
          status: 'Approved',
          appliedToBaseline: false,
          assessedCostImpactLkr: 200000,
          assessedScheduleDays: 3,
        },
        ...list,
      ]);

      const beforeBaseline = service.baselineSummary();
      const result = service.applyApprovedVariationToBaseline('vo-test-approved');

      expect(result.ok).toBe(true);
      expect(result.data?.appliedToBaseline).toBe(true);

      const afterBaseline = service.baselineSummary();
      expect(afterBaseline.approvedVariationsCostLkr).toBe(beforeBaseline.approvedVariationsCostLkr + 200000);
      expect(afterBaseline.revisedContractValueLkr).toBe(beforeBaseline.revisedContractValueLkr + 200000);
      expect(afterBaseline.approvedScheduleExtensionDays).toBe(beforeBaseline.approvedScheduleExtensionDays + 3);
    });

    it('INVARIANT: Rejects applying an already-applied variation to prevent double counting', () => {
      const result = service.applyApprovedVariationToBaseline('vo-001'); // vo-001 is already appliedToBaseline: true

      expect(result.ok).toBe(false);
      expect(result.error).toContain('already been applied to the baseline');
    });

    it('INVARIANT: Rejects applying an unapproved variation (e.g. Draft or Submitted) to baseline', () => {
      const result = service.applyApprovedVariationToBaseline('vo-002'); // vo-002 is Submitted

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Cannot apply unapproved variation to contract baseline');
    });
  });
});
