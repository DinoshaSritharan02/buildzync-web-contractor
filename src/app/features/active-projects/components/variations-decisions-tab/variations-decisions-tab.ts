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
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { DocumentPreviewModalComponent } from '../../../../shared/components/document-preview-modal/document-preview-modal';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ClaimRemittance, MilestoneClaim } from '../../../../shared/models/finance.model';
import { FinanceService } from '../../../../shared/services/finance.service';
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
  imports: [CommonModule, FormsModule, BzIconComponent, StatusBadgeComponent, DocumentPreviewModalComponent, TranslatePipe],
  templateUrl: './variations-decisions-tab.html',
  styleUrls: ['./variations-decisions-tab.scss'],
})
export class VariationsDecisionsTabComponent implements OnInit {
  readonly projectId = input.required<string>();
  readonly navigateTab = output<'finance'>();
  readonly variationService = inject(VariationService);
  private readonly financeService = inject(FinanceService, { optional: true });
  private readonly auth = inject(AuthContextService);
  private readonly i18n = inject(I18nService);

  ngOnInit(): void {
    this.variationService.loadProjectVariations(this.projectId());
    this.financeService?.loadProjectFinance(this.projectId());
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

  // Inline Variation Payment Request & Receipt Acknowledge State
  readonly showVarVerifyModal = signal<boolean>(false);
  readonly targetVarClaim = signal<MilestoneClaim | null>(null);
  readonly targetVarRemittance = signal<ClaimRemittance | null>(null);
  readonly varVerifyAmountLkr = signal<number>(0);
  readonly varVerifyNote = signal<string>('');
  readonly varSlipPreview = signal<{
    title: string;
    file: string;
    url?: string;
    fileAssetId?: string;
    mimeType?: string;
  } | null>(null);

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

  reasonCategoryLabel(val: VariationReasonCategory | string): string {
    switch (val) {
      case 'ClientUpgrade':
        return this.i18n.t('variations.catClientUpgrade');
      case 'SiteCondition':
        return this.i18n.t('variations.catSiteCondition');
      case 'DesignOmission':
        return this.i18n.t('variations.catDesignOmission');
      case 'RegulatoryCompliance':
        return this.i18n.t('variations.catRegulatory');
      case 'ValueEngineering':
        return this.i18n.t('variations.catValueEng');
      default:
        return String(val);
    }
  }

  setFilter(
    filter: 'ALL' | 'Draft' | 'Submitted' | 'Approved' | 'Rejected' | 'Returned' | 'AppliedToBaseline',
  ): void {
    this.variationService.activeFilter.set(filter);
  }

  // --- FORM ACTIONS ---

  saveDraft(): void {
    this.clearAlerts();

    if (!this.varTitle().trim()) {
      this.actionError.set(this.i18n.t('variations.errTitleBlank'));
      return;
    }

    if (this.varCost() === null || isNaN(this.varCost()!)) {
      this.actionError.set(this.i18n.t('variations.errCostNumber'));
      return;
    }

    if (this.varDays() === null || !Number.isInteger(Number(this.varDays()))) {
      this.actionError.set(this.i18n.t('variations.errDaysInteger'));
      return;
    }

    const editId = this.editingVariationId();
    if (editId) {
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
        this.actionSuccess.set(
          this.i18n.t('variations.msgDraftUpdated', { vo: res.data?.voNumber ?? '' }),
        );
        this.cancelEdit();
      } else {
        this.actionError.set(res.error || this.i18n.t('variations.errDraftUpdateFailed'));
      }
    } else {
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
          this.i18n.t('variations.msgDraftCreated', {
            vo: res.data?.voNumber ?? '',
            title: res.data?.title ?? '',
          }),
        );
        this.resetForm();
      } else {
        this.actionError.set(res.error || this.i18n.t('variations.errDraftCreateFailed'));
      }
    }
  }

  initiateSubmitFromForm(): void {
    this.clearAlerts();

    if (!this.varTitle().trim()) {
      this.actionError.set(this.i18n.t('variations.errTitleReq'));
      return;
    }

    if (this.varCost() === null || isNaN(this.varCost()!)) {
      this.actionError.set(this.i18n.t('variations.errCostNumber'));
      return;
    }

    if (this.varDays() === null || !Number.isInteger(Number(this.varDays()))) {
      this.actionError.set(this.i18n.t('variations.errDaysInteger'));
      return;
    }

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
        this.actionError.set(res.error || this.i18n.t('variations.errDraftSaveBeforeSubmit'));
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
      this.actionSuccess.set(this.i18n.t('variations.msgDraftDiscarded', { vo: vo.voNumber }));
      if (this.editingVariationId() === vo.id) {
        this.cancelEdit();
      }
    } else {
      this.actionError.set(res.error || this.i18n.t('variations.errDraftDiscardFailed'));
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
      this.actionError.set(this.i18n.t('variations.errAckRequired'));
      return;
    }

    const res = this.variationService.submitVariation(vo.id);
    this.closeSubmitModal();

    if (res.ok) {
      this.actionSuccess.set(
        this.i18n.t('variations.msgVarSubmitted', { vo: res.data?.voNumber ?? '' }),
      );
    } else {
      this.actionError.set(res.error || this.i18n.t('variations.errVarSubmitFailed'));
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
      this.actionError.set(this.i18n.t('variations.errRevJustificationReq'));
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
        this.i18n.t('variations.msgRevSubmitted', {
          ver: res.data?.currentVersion ?? '',
          vo: res.data?.voNumber ?? '',
        }),
      );
    } else {
      this.actionError.set(res.error || this.i18n.t('variations.errRevFailed'));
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
    const reason = prompt(
      this.i18n.t('variations.withdrawPrompt', { vo: vo.voNumber }),
      this.i18n.t('variations.withdrawDefaultReason'),
    );
    if (reason === null) {
      return;
    }

    const res = this.variationService.withdrawVariation(vo.id, reason);
    if (res.ok) {
      this.actionSuccess.set(this.i18n.t('variations.msgWithdrawn', { vo: vo.voNumber }));
    } else {
      this.actionError.set(res.error || this.i18n.t('variations.errWithdrawFailed'));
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
      return this.i18n.t('variations.daysFormatted', { days: 0 });
    }
    const sign = days >= 0 ? '+' : '';
    return this.i18n.t('variations.daysFormatted', { days: `${sign}${days}` });
  }

  clearAlerts(): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
  }

  trackByVo(_index: number, vo: VariationOrder): string {
    return vo.id;
  }

  linkedClaimForVariation(vo: VariationOrder): MilestoneClaim | null {
    if (!this.financeService) return null;
    const claims = this.financeService.getClaimsByProject(this.projectId());
    const voKey = vo.voNumber.toUpperCase();
    return (
      claims.find(
        (c) =>
          (c.title || '').toUpperCase().includes(voKey) ||
          (c.extraCostReason || '').toUpperCase().includes(voKey) ||
          (c.supportingEvidenceTitle || '').toUpperCase().includes(voKey),
      ) ?? null
    );
  }

  requestVariationPaymentClaim(vo: VariationOrder): void {
    this.clearAlerts();
    if (!this.isPm() || !this.financeService) return;
    const amount = Number(vo.assessedCostImpactLkr) || 0;
    if (amount <= 0) {
      this.actionError.set('Variation cost impact must be greater than zero LKR to submit a payment claim.');
      return;
    }
    const res = this.financeService.createClaim({
      projectId: this.projectId(),
      milestoneId: vo.relatedMilestoneId || 'ms-001',
      claimCategory: 'MilestoneProgress',
      title: `${vo.voNumber}: ${vo.title}`,
      supportingEvidenceTitle: `${vo.voNumber} Approved Variation Order`,
      plannedBaseCostLkr: 0,
      variationExtraCostLkr: amount,
      extraCostReason: `${vo.voNumber} — ${vo.description || vo.title}`,
      isDraft: false,
    });
    if (!res.ok) {
      this.actionError.set(res.error || 'Failed to submit variation payment claim.');
      return;
    }
    this.actionSuccess.set(
      `Variation payment claim (${this.formatPlainLkr(amount)}) sent to Owner & synced with Finance Ledger.`,
    );
  }

  openVarVerifyModal(claim: MilestoneClaim, rem: ClaimRemittance): void {
    this.clearAlerts();
    this.targetVarClaim.set(claim);
    this.targetVarRemittance.set(rem);
    this.varVerifyAmountLkr.set(rem.amountSentLkr);
    this.varVerifyNote.set('');
    this.showVarVerifyModal.set(true);
  }

  closeVarVerifyModal(): void {
    this.showVarVerifyModal.set(false);
    this.targetVarClaim.set(null);
    this.targetVarRemittance.set(null);
  }

  confirmVarPaymentAcknowledge(): void {
    const claim = this.targetVarClaim();
    const rem = this.targetVarRemittance();
    if (!claim || !rem || !this.financeService) return;
    const actual = Number(this.varVerifyAmountLkr()) || 0;
    if (actual <= 0) {
      this.actionError.set('Verified payment amount must exceed zero LKR.');
      return;
    }
    const res = this.financeService.verifyBankCredit({
      claimId: claim.id,
      remittanceId: rem.id,
      actualAmountLkr: actual,
      bankTransactionRef: rem.referenceNumber,
      verificationNote: this.varVerifyNote().trim() || undefined,
      projectIdFallback: this.projectId(),
      amountSentFallbackLkr: rem.amountSentLkr,
    });
    if (!res.ok) {
      this.actionError.set(res.error || 'Failed to acknowledge variation payment.');
      return;
    }
    this.closeVarVerifyModal();
    this.actionSuccess.set(
      `Variation payment ${this.formatPlainLkr(actual)} acknowledged (Receipt ${res.data?.officialReceiptNumber ?? ''}) & saved in Finance Ledger.`,
    );
  }

  previewVarSlip(rem: ClaimRemittance): void {
    this.varSlipPreview.set({
      title: `Variation Payment Receipt (${rem.referenceNumber})`,
      file: rem.receiptFileName || rem.slipFileName || 'variation-payment-receipt.pdf',
      url: rem.slipUrl || '',
      fileAssetId: rem.slipFileAssetId || '',
      mimeType: rem.receiptMimeType || '',
    });
  }

  closeVarSlipPreview(): void {
    this.varSlipPreview.set(null);
  }

  goToFinanceTab(): void {
    this.navigateTab.emit('finance');
  }
}
