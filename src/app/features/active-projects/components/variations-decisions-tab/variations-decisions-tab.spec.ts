/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-13 — VariationsDecisionsTabComponent Automated Tests
 *
 * Verifies:
 * - 4 Executive Baseline Ribbon Cards & Invariant Banner
 * - Two-column layout matching prototype (Composer & Register)
 * - Form validation (title required, cost number, integer days)
 * - Draft vs Submitted status separation
 * - CRITICAL INVARIANT: No auto-apply on PM proposal (submitting does not change contract baseline)
 * - Formal submission confirmation modal with acknowledgement checkbox
 * - Rework / Revision resubmission flow (v1 -> v2)
 * - Audit timeline and version history modal
 * - Status filter pills
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { SEEDED_VARIATIONS } from '../../../../../testing/fixtures/variation.fixture';
import { VariationService } from '../../../../shared/services/variation.service';
import { VariationsDecisionsTabComponent } from './variations-decisions-tab';

describe('VariationsDecisionsTabComponent (M6-13)', () => {
  let component: VariationsDecisionsTabComponent;
  let fixture: ComponentFixture<VariationsDecisionsTabComponent>;
  let variationService: VariationService;

  const pmUser = {
    id: 'user-pm-001',
    fullName: 'Kasun Perera',
    email: 'kasun@apexbuilders.lk',
    role: 'ContractorPM',
    organisationId: 'org-apex-001',
  };

  let mockAuthService: {
    currentUser: ReturnType<typeof vi.fn>;
    isSupervisor: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAuthService = {
      currentUser: vi.fn().mockReturnValue(pmUser),
      isSupervisor: vi.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [VariationsDecisionsTabComponent],
      providers: [
        VariationService,
        { provide: AuthContextService, useValue: mockAuthService },
      ],
    }).compileComponents();

    variationService = TestBed.inject(VariationService);
    // Reset test data
    variationService.variations.set(JSON.parse(JSON.stringify(SEEDED_VARIATIONS)));
    variationService.activeFilter.set('ALL');

    fixture = TestBed.createComponent(VariationsDecisionsTabComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('projectId', 'proj-active-001');
    fixture.detectChanges();
  });

  describe('Header, Baseline Ribbon & Invariant Safeguard', () => {
    it('renders command header and 4 baseline ribbon cards', () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Scope Variations & Baseline Change Authorizations');
      expect(el.textContent).toContain('ORIGINAL BASELINE');
      expect(el.textContent).toContain('LKR 14,100,000');
      expect(el.textContent).toContain('APPROVED VARIATIONS');
      expect(el.textContent).toContain('+LKR 300,000');
      expect(el.textContent).toContain('REVISED CONTRACT VALUE');
      expect(el.textContent).toContain('LKR 14,400,000');
      expect(el.textContent).toContain('PENDING OWNER DECISIONS');
    });

    it('renders contract invariant safeguard banner stating no auto-apply on proposals', () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Contract & Baseline Governance Invariant');
      expect(el.textContent).toContain('Proposals do NOT automatically update the contract value or schedule baseline');
    });
  });

  describe('Left Card: Variation Composer & Form Validation', () => {
    it('renders all prototype form fields', () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Propose Contractor Variation');
      expect(el.querySelector('input[name="varTitle"]')).toBeTruthy();
      expect(el.querySelector('input[name="varCost"]')).toBeTruthy();
      expect(el.querySelector('input[name="varDays"]')).toBeTruthy();
      expect(el.querySelector('textarea[name="varNotes"]')).toBeTruthy();
    });

    it('rejects saving a draft with an empty title', () => {
      component.varTitle.set('');
      component.saveDraft();
      fixture.detectChanges();

      expect(component.actionError()).toContain('title is required');
    });

    it('rejects saving a draft with whitespace-only title', () => {
      component.varTitle.set('    ');
      component.saveDraft();
      fixture.detectChanges();

      expect(component.actionError()).toContain('title is required');
    });

    it('saves a new draft and updates variations list without affecting baseline', () => {
      const initialBaseline = component.baseline();

      component.varTitle.set('Security Guard Cabin Air Conditioning');
      component.varCost.set(145000);
      component.varDays.set(2);
      component.varNotes.set('Supply and install 12,000 BTU inverter AC unit.');
      component.saveDraft();
      fixture.detectChanges();

      expect(component.actionSuccess()).toContain('saved successfully. Not submitted to Owner');
      expect(component.actionError()).toBeNull();

      // Check variations list has the new draft
      const newDraft = variationService.variations().find((v) => v.title === 'Security Guard Cabin Air Conditioning');
      expect(newDraft).toBeTruthy();
      expect(newDraft?.status).toBe('Draft');
      expect(newDraft?.appliedToBaseline).toBe(false);

      // Invariant check: baseline completely unchanged
      const currentBaseline = component.baseline();
      expect(currentBaseline.revisedContractValueLkr).toBe(initialBaseline.revisedContractValueLkr);
      expect(currentBaseline.approvedVariationsCostLkr).toBe(initialBaseline.approvedVariationsCostLkr);
    });

    it('allows editing an existing draft and updating it', () => {
      const draftVo = variationService.variations().find((v) => v.status === 'Draft');
      expect(draftVo).toBeTruthy();

      component.editDraft(draftVo!);
      fixture.detectChanges();

      expect(component.editingVariationId()).toBe(draftVo!.id);
      expect(component.varTitle()).toBe(draftVo!.title);

      // Update values
      component.varCost.set(210000);
      component.saveDraft();
      fixture.detectChanges();

      expect(component.actionSuccess()).toContain('updated successfully');
      expect(component.editingVariationId()).toBeNull();

      const updated = variationService.variations().find((v) => v.id === draftVo!.id);
      expect(updated?.assessedCostImpactLkr).toBe(210000);
    });

    it('allows cancelling draft edit and resets form', () => {
      const draftVo = variationService.variations().find((v) => v.status === 'Draft');
      component.editDraft(draftVo!);
      fixture.detectChanges();

      expect(component.editingVariationId()).toBe(draftVo!.id);

      component.cancelEdit();
      fixture.detectChanges();

      expect(component.editingVariationId()).toBeNull();
      expect(component.varTitle()).toBe('');
    });

    it('allows discarding a draft', () => {
      const draftVo = variationService.variations().find((v) => v.status === 'Draft');
      expect(draftVo).toBeTruthy();

      component.discardDraft(draftVo!);
      fixture.detectChanges();

      expect(component.actionSuccess()).toContain('discarded');
      expect(variationService.variations().find((v) => v.id === draftVo!.id)).toBeUndefined();
    });
  });

  describe('Formal Submission & Invariant Confirmation Modal', () => {
    it('opens submission confirmation modal when clicking Submit Variation', () => {
      component.varTitle.set('Perimeter Fence Height Extension');
      component.varCost.set(310000);
      component.varDays.set(5);
      component.varNotes.set('Extra 600mm barbed wire and anti-climb mesh.');

      component.initiateSubmitFromForm();
      fixture.detectChanges();

      expect(component.showConfirmModal()).toBe(true);
      expect(component.targetVariationForSubmit()).toBeTruthy();
      expect(component.targetVariationForSubmit()?.title).toBe('Perimeter Fence Height Extension');

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Confirm Formal Variation Submission');
      expect(el.textContent).toContain('Submitting requests Owner authorization');
    });

    it('closes submission modal on cancel without submitting', () => {
      const draftVo = variationService.variations().find((v) => v.status === 'Draft');
      component.openSubmitModal(draftVo!);
      fixture.detectChanges();

      expect(component.showConfirmModal()).toBe(true);

      component.closeSubmitModal();
      fixture.detectChanges();

      expect(component.showConfirmModal()).toBe(false);
      expect(draftVo!.status).toBe('Draft');
    });

    it('submits variation when confirmation checkbox is checked and confirms submission', () => {
      const initialBaseline = component.baseline();
      const draftVo = variationService.variations().find((v) => v.status === 'Draft')!;

      component.openSubmitModal(draftVo);
      fixture.detectChanges();

      component.confirmCheckbox.set(true);
      component.confirmFormalSubmission();
      fixture.detectChanges();

      expect(component.showConfirmModal()).toBe(false);
      expect(component.actionSuccess()).toContain('formally submitted for Project Owner mobile sign-off');

      // Verify status transitioned to Submitted
      const submitted = variationService.variations().find((v) => v.id === draftVo.id);
      expect(submitted?.status).toBe('Submitted');
      expect(submitted?.appliedToBaseline).toBe(false);

      // CORE INVARIANT: Baseline MUST remain completely unchanged
      const currentBaseline = component.baseline();
      expect(currentBaseline.revisedContractValueLkr).toBe(initialBaseline.revisedContractValueLkr);
      expect(currentBaseline.approvedVariationsCostLkr).toBe(initialBaseline.approvedVariationsCostLkr);
      expect(currentBaseline.revisedDurationDays).toBe(initialBaseline.revisedDurationDays);
    });
  });

  describe('Right Card: Variation Register & Filtering', () => {
    it('renders all seeded variations with status badges and baseline indicators', () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Project Variations & Owner Decisions');
      expect(el.textContent).toContain('VO-2026-001');
      expect(el.textContent).toContain('VO-2026-002');
      expect(el.textContent).toContain('VO-2026-003');
      expect(el.textContent).toContain('Baseline Applied: Yes (Once)');
    });

    it('filters variations by filter pills', () => {
      component.setFilter('Approved');
      fixture.detectChanges();

      const filtered = component.filteredVariations();
      expect(filtered.length).toBe(1);
      expect(filtered[0].status).toBe('Approved');

      component.setFilter('Submitted');
      fixture.detectChanges();
      expect(component.filteredVariations().every((v) => v.status === 'Submitted')).toBe(true);

      component.setFilter('AppliedToBaseline');
      fixture.detectChanges();
      expect(component.filteredVariations().every((v) => v.appliedToBaseline)).toBe(true);
    });
  });

  describe('Rework & Revision Flow (v1 -> v2)', () => {
    it('opens rework modal for a Returned variation and submits revision version v2', () => {
      const returnedVo = variationService.variations().find((v) => v.status === 'Returned')!;
      expect(returnedVo.currentVersion).toBe(1);

      component.openReworkModal(returnedVo);
      fixture.detectChanges();

      expect(component.showReworkModal()).toBe(true);
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Revise & Resubmit Returned Variation');
      expect(el.textContent).toContain('Owner Return Directive');

      // Fill in rework form
      component.reworkCost.set(135000);
      component.reworkDays.set(2);
      component.reworkJustification.set('Structural engineer certified beam integrity with 150mm sleeve.');
      component.reworkDocRef.set('SE-CERT-REV2.pdf');

      component.submitRevisedProposal();
      fixture.detectChanges();

      expect(component.showReworkModal()).toBe(false);
      expect(component.actionSuccess()).toContain('Revision version v2');

      const revised = variationService.variations().find((v) => v.id === returnedVo.id);
      expect(revised?.status).toBe('Submitted');
      expect(revised?.currentVersion).toBe(2);
      expect(revised?.assessedCostImpactLkr).toBe(135000);
      expect(revised?.appliedToBaseline).toBe(false);
    });

    it('rejects rework submission with empty justification', () => {
      const returnedVo = variationService.variations().find((v) => v.status === 'Returned')!;
      component.openReworkModal(returnedVo);
      component.reworkJustification.set('   ');
      component.submitRevisedProposal();
      fixture.detectChanges();

      expect(component.actionError()).toContain('Revised engineering justification is required');
    });
  });

  describe('Version History & Audit Timeline Modal', () => {
    it('opens history modal and displays all revision events', () => {
      const approvedVo = variationService.variations().find((v) => v.id === 'vo-001')!;

      component.openHistoryModal(approvedVo);
      fixture.detectChanges();

      expect(component.showHistoryModal()).toBe(true);
      expect(component.selectedVariationForHistory()?.id).toBe('vo-001');

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Variation Audit History — VO-2026-001');
      expect(el.textContent).toContain('DraftCreated (v1)');
      expect(el.textContent).toContain('SubmittedForApproval (v1)');
      expect(el.textContent).toContain('OwnerApproved (v1)');
      expect(el.textContent).toContain('BaselineApplied (v1)');

      component.closeHistoryModal();
      fixture.detectChanges();
      expect(component.showHistoryModal()).toBe(false);
    });
  });
});
