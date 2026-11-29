/**
 * BuildZync Construction Collaboration Platform
 * Milestone M6-13 — Contractor Scope Variations & Owner Change Authorizations
 * Screen: CON-SCR-023 (/contractor/projects/:projectId?tab=variations)
 *
 * Implements:
 * - 4 Executive Baseline Ribbon Cards (Original, Approved Additions, Revised Value, Pending)
 * - Invariant Safeguard Alert (Submitting ≠ Auto-Apply)
 * - Left Card: Propose Contractor Variation (Composer with draft saving & validation)
 * - Right Card: Project Variations & Owner Decisions (Register with filter pills, status badges, and baseline indicators)
 * - Owner-Initiated Variation Assessment
 * - Returned-for-Rework Resubmission Flow (v1 -> v2)
 * - Formal Submission Confirmation Modal
 * - Version & Audit History Modal
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  CostBreakdownItem,
  CreateVariationDraftDto,
  ReviseVariationDto,
  VariationOrder,
  VariationReasonCategory,
  VariationStatus,
} from '../../../../shared/models/variation.model';
import { VariationService } from '../../../../shared/services/variation.service';

@Component({
  selector: 'app-variations-decisions-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent, StatusBadgeComponent],
  templateUrl: './variations-decisions-tab.html',
  styleUrls: ['./variations-decisions-tab.scss'],
})
export class VariationsDecisionsTabComponent implements OnInit {
  readonly projectId = input.required<string>();
  readonly variationService = inject(VariationService);
  private readonly auth = inject(AuthContextService);

  ngOnInit(): void {
    this.variationService.loadProjectVariations(this.projectId());
  }

  // Form Signals (Prototype matching)
  readonly varTitle = signal<string>('');
  readonly varCost = signal<number | null>(180000);
  readonly varDays = signal<number | null>(4);
  readonly varNotes = signal<string>('');
  readonly varCategory = signal<VariationReasonCategory>('ClientUpgrade');
  readonly varMilestoneId = signal<string>('ms-001');
  readonly varDocRef = signal<string>('');
  readonly showBreakdown = signal<boolean>(false);
  readonly breakdownItems = signal<CostBreakdownItem[]>([
    { category: 'Materials', amountLkr: 120000, description: 'Direct materials & fittings' },
    { category: 'Labour', amountLkr: 40000, description: 'Specialist trade crew wages' },
    { category: 'Preliminaries', amountLkr: 20000, description: 'Testing & site logistics' },
  ]);

  // Editing draft state
  readonly editingVariationId = signal<string | null>(null);

  // Submission Confirmation Modal Signals
  readonly showConfirmModal = signal<boolean>(false);
  readonly targetVariationForSubmit = signal<VariationOrder | null>(null);
  readonly confirmCheckbox = signal<boolean>(false);

  // Rework / Revision Modal Signals
  readonly showReworkModal = signal<boolean>(false);
  readonly targetVariationForRework = signal<VariationOrder | null>(null);
  readonly reworkCost = signal<number>(0);
  readonly reworkDays = signal<number>(0);
  readonly reworkJustification = signal<string>('');
  readonly reworkDocRef = signal<string>('');

  // History / Audit Modal Signals
  readonly showHistoryModal = signal<boolean>(false);
  readonly selectedVariationForHistory = signal<VariationOrder | null>(null);

  // User Feedback alerts
  readonly actionError = signal<string | null>(null);
  readonly actionSuccess = signal<string | null>(null);

  // Computed state
  readonly baseline = computed(() => this.variationService.baselineSummary());
  readonly filteredVariations = computed(() => this.variationService.filteredVariations());
  readonly activeFilter = computed(() => this.variationService.activeFilter());
  readonly isPm = computed(() => this.variationService.isContractorPm());

  // Milestones list for linking
  readonly milestones = [
    { id: 'ms-001', title: 'Substructure & Foundation Completion' },
    { id: 'ms-002', title: 'Superstructure & Masonry' },
    { id: 'ms-general', title: 'General Project Scope' },
  ];

  readonly reasonCategories: { value: VariationReasonCategory; label: string }[] = [
    { value: 'ClientUpgrade', label: 'Client Specification Upgrade' },
    { value: 'SiteCondition', label: 'Unforeseen Site Condition' },
    { value: 'DesignOmission', label: 'Engineering / Design Discrepancy' },
    { value: 'RegulatoryCompliance', label: 'Regulatory / Municipal Requirement' },
    { value: 'ValueEngineering', label: 'Value Engineering / Cost Optimization' },
  ];

  setFilter(
    filter: 'ALL' | 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Returned' | 'AppliedToBaseline',
  ): void {
    this.variationService.activeFilter.set(filter);
  }

  // --- FORM ACTIONS ---

  saveDraft(): void {
    this.clearAlerts();

    if (!this.varTitle().trim()) {
      this.actionError.set('Work item title is required and cannot be blank.');
      return;
    }

    if (this.varCost() === null || isNaN(this.varCost()!)) {
      this.actionError.set('Cost impact must be a valid number in LKR.');
      return;
    }

    if (this.varDays() === null || !Number.isInteger(Number(this.varDays()))) {
      this.actionError.set('Schedule impact must be a valid integer number of days.');
      return;
    }

    const editId = this.editingVariationId();
    if (editId) {
      // Update existing draft
      const res = this.variationService.updateDraft(editId, {
        title: this.varTitle().trim(),
        category: this.varCategory(),
        costImpactLkr: Number(this.varCost()),
        scheduleDays: Number(this.varDays()),
        justification: this.varNotes().trim(),
        relatedMilestoneId: this.varMilestoneId(),
        supportingDocumentRef: this.varDocRef().trim(),
        breakdown: this.showBreakdown() ? this.breakdownItems() : undefined,
      });

      if (res.ok) {
        this.actionSuccess.set(`Draft "${res.data?.voNumber}" updated successfully.`);
        this.cancelEdit();
      } else {
        this.actionError.set(res.error || 'Failed to update draft.');
      }
    } else {
      // Create new draft
      const dto: CreateVariationDraftDto = {
        projectId: this.projectId(),
        title: this.varTitle().trim(),
        category: this.varCategory(),
        costImpactLkr: Number(this.varCost()),
        scheduleDays: Number(this.varDays()),
        justification: this.varNotes().trim(),
        relatedMilestoneId: this.varMilestoneId(),
        supportingDocumentRef: this.varDocRef().trim(),
        breakdown: this.showBreakdown() ? this.breakdownItems() : undefined,
      };

      const res = this.variationService.createDraft(dto);
      if (res.ok) {
        this.actionSuccess.set(
          `Draft "${res.data?.voNumber} — ${res.data?.title}" saved successfully. Not submitted to Owner.`,
        );
        this.resetForm();
      } else {
        this.actionError.set(res.error || 'Failed to create variation draft.');
      }
    }
  }

  initiateSubmitFromForm(): void {
    this.clearAlerts();

    if (!this.varTitle().trim()) {
      this.actionError.set('Work item title is required.');
      return;
    }

    if (this.varCost() === null || isNaN(this.varCost()!)) {
      this.actionError.set('Cost impact must be a valid number in LKR.');
      return;
    }

    if (this.varDays() === null || !Number.isInteger(Number(this.varDays()))) {
      this.actionError.set('Schedule impact must be a valid integer number of days.');
      return;
    }

    // Save as draft first if new, then open confirm modal
    if (!this.editingVariationId()) {
      const dto: CreateVariationDraftDto = {
        projectId: this.projectId(),
        title: this.varTitle().trim(),
        category: this.varCategory(),
        costImpactLkr: Number(this.varCost()),
        scheduleDays: Number(this.varDays()),
        justification: this.varNotes().trim(),
        relatedMilestoneId: this.varMilestoneId(),
        supportingDocumentRef: this.varDocRef().trim(),
        breakdown: this.showBreakdown() ? this.breakdownItems() : undefined,
      };

      const res = this.variationService.createDraft(dto);
      if (res.ok && res.data) {
        this.openSubmitModal(res.data);
        this.resetForm();
      } else {
        this.actionError.set(res.error || 'Failed to save variation draft before submission.');
      }
    } else {
      const editId = this.editingVariationId()!;
      this.variationService.updateDraft(editId, {
        title: this.varTitle().trim(),
        category: this.varCategory(),
        costImpactLkr: Number(this.varCost()),
        scheduleDays: Number(this.varDays()),
        justification: this.varNotes().trim(),
        relatedMilestoneId: this.varMilestoneId(),
        supportingDocumentRef: this.varDocRef().trim(),
      });
      const vo = this.variationService.variations().find((v) => v.id === editId);
      if (vo) {
        this.openSubmitModal(vo);
        this.cancelEdit();
      }
    }
  }

  editDraft(vo: VariationOrder): void {
    this.clearAlerts();
    this.editingVariationId.set(vo.id);
    this.varTitle.set(vo.title);
    this.varCategory.set(vo.category);
    this.varCost.set(vo.assessedCostImpactLkr);
    this.varDays.set(vo.assessedScheduleDays);
    this.varNotes.set(vo.contractorNotes || vo.description);
    this.varMilestoneId.set(vo.relatedMilestoneId || 'ms-001');
    this.varDocRef.set(vo.supportingDocumentRef || '');
  }

  cancelEdit(): void {
    this.editingVariationId.set(null);
    this.resetForm();
  }

  resetForm(): void {
    this.varTitle.set('');
    this.varCost.set(180000);
    this.varDays.set(4);
    this.varNotes.set('');
    this.varCategory.set('ClientUpgrade');
    this.varMilestoneId.set('ms-001');
    this.varDocRef.set('');
    this.showBreakdown.set(false);
  }

  discardDraft(vo: VariationOrder): void {
    this.clearAlerts();
    const res = this.variationService.discardDraft(vo.id);
    if (res.ok) {
      this.actionSuccess.set(`Draft "${vo.voNumber}" discarded.`);
      if (this.editingVariationId() === vo.id) {
        this.cancelEdit();
      }
    } else {
      this.actionError.set(res.error || 'Failed to discard draft.');
    }
  }

  // --- SUBMISSION CONFIRMATION MODAL ---

  openSubmitModal(vo: VariationOrder): void {
    this.clearAlerts();
    this.targetVariationForSubmit.set(vo);
    this.confirmCheckbox.set(false);
    this.showConfirmModal.set(true);
  }

  closeSubmitModal(): void {
    this.showConfirmModal.set(false);
    this.targetVariationForSubmit.set(null);
    this.confirmCheckbox.set(false);
  }

  confirmFormalSubmission(): void {
    const vo = this.targetVariationForSubmit();
    if (!vo) {
      return;
    }

    if (!this.confirmCheckbox()) {
      this.actionError.set('You must confirm the submission acknowledgement checkbox.');
      return;
    }

    const res = this.variationService.submitVariation(vo.id);
    this.closeSubmitModal();

    if (res.ok) {
      this.actionSuccess.set(
        `Variation "${res.data?.voNumber}" formally submitted for Project Owner mobile sign-off. Baseline remains unchanged until Owner approves.`,
      );
    } else {
      this.actionError.set(res.error || 'Failed to submit variation.');
    }
  }

  // --- REVISE RETURNED PROPOSAL MODAL ---

  openReworkModal(vo: VariationOrder): void {
    this.clearAlerts();
    this.targetVariationForRework.set(vo);
    this.reworkCost.set(vo.assessedCostImpactLkr);
    this.reworkDays.set(vo.assessedScheduleDays);
    this.reworkJustification.set('');
    this.reworkDocRef.set(vo.supportingDocumentRef || '');
    this.showReworkModal.set(true);
  }

  closeReworkModal(): void {
    this.showReworkModal.set(false);
    this.targetVariationForRework.set(null);
  }

  submitRevisedProposal(): void {
    const vo = this.targetVariationForRework();
    if (!vo) {
      return;
    }

    if (!this.reworkJustification().trim()) {
      this.actionError.set('Revised engineering justification is required before resubmitting.');
      return;
    }

    const dto: ReviseVariationDto = {
      variationId: vo.id,
      newCostImpactLkr: Number(this.reworkCost()),
      newScheduleDays: Number(this.reworkDays()),
      revisedJustification: this.reworkJustification().trim(),
      supportingDocumentRef: this.reworkDocRef().trim(),
    };

    const res = this.variationService.reviseReturnedVariation(dto);
    this.closeReworkModal();

    if (res.ok) {
      this.actionSuccess.set(
        `Revision version v${res.data?.currentVersion} for "${res.data?.voNumber}" resubmitted for Owner authorization.`,
      );
    } else {
      this.actionError.set(res.error || 'Failed to resubmit revised variation.');
    }
  }

  // --- AUDIT HISTORY MODAL ---

  openHistoryModal(vo: VariationOrder): void {
    this.selectedVariationForHistory.set(vo);
    this.showHistoryModal.set(true);
  }

  closeHistoryModal(): void {
    this.showHistoryModal.set(false);
    this.selectedVariationForHistory.set(null);
  }

  // --- WITHDRAW ACTION ---

  withdrawProposal(vo: VariationOrder): void {
    this.clearAlerts();
    const reason = prompt(`Enter reason for withdrawing variation ${vo.voNumber}:`, 'Scope cancelled by agreement.');
    if (reason === null) {
      return;
    }

    const res = this.variationService.withdrawVariation(vo.id, reason);
    if (res.ok) {
      this.actionSuccess.set(`Variation "${vo.voNumber}" withdrawn.`);
    } else {
      this.actionError.set(res.error || 'Failed to withdraw variation.');
    }
  }

  // Formatting utilities
  formatLkr(amount: number | null | undefined): string {
    if (amount === null || amount === undefined || isNaN(amount)) {
      return 'LKR 0';
    }
    const sign = amount >= 0 ? '+' : '-';
    return `${sign}LKR ${Math.abs(amount).toLocaleString('en-US')}`;
  }

  formatPlainLkr(amount: number): string {
    return `LKR ${amount.toLocaleString('en-US')}`;
  }

  formatDays(days: number | null | undefined): string {
    if (days === null || days === undefined || isNaN(days)) {
      return '0 Days';
    }
    const sign = days >= 0 ? '+' : '';
    return `${sign}${days} Days`;
  }

  clearAlerts(): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
  }

  trackByVo(_index: number, vo: VariationOrder): string {
    return vo.id;
  }
}
