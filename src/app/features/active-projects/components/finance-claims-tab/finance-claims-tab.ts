import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort, formatDateTime, formatLkr } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { DocumentPreviewModalComponent } from '../../../../shared/components/document-preview-modal/document-preview-modal';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import {
  ClaimCategory,
  ClaimRemittance,
  ContractorExpense,
  EnrichedPaymentRow,
  FinanceSubTab,
  MilestoneClaim,
  StageCostSummary,
} from '../../../../shared/models/finance.model';
import { Milestone } from '../../../../shared/models/project.model';
import { FinanceService } from '../../../../shared/services/finance.service';

export interface AccruedPoolShift {
  id: string;
  date: string;
  workerName: string;
  trade: string;
  milestoneId: string;
  shiftHours: number;
  calculatedWageLkr: number;
}

@Component({
  selector: 'app-finance-claims-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    DocumentPreviewModalComponent,
    TranslatePipe,
  ],
  templateUrl: './finance-claims-tab.html',
  styleUrls: ['./finance-claims-tab.scss'],
})
export class FinanceClaimsTabComponent implements OnInit {
  readonly projectId = input.required<string>();

  private readonly financeService = inject(FinanceService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly auth = inject(AuthContextService);
  readonly i18n = inject(I18nService);

  constructor() {
    effect(() => {
      const msList = this.milestones();
      if (msList.length > 0) {
        const ids = new Set(msList.map((m) => m.id));
        if (!ids.has(this.claimMsId())) {
          this.claimMsId.set(msList.find((m) => m.status === 'InProgress')?.id ?? msList[0].id);
        }
        if (!ids.has(this.rentalStageId())) {
          this.rentalStageId.set(msList[0].id);
        }
        if (!ids.has(this.selectedLabourDrawMsId())) {
          const readyMs = msList.find((m) => m.status === 'InProgress' || (m.percentComplete ?? 0) > 0) ?? msList[0];
          this.selectedLabourDrawMsId.set(readyMs.id);
        }
      }
      const syncErr = this.financeService.lastSyncError();
      if (syncErr) {
        this.actionError.set(syncErr);
      }
    });
  }

  ngOnInit(): void {
    this.financeService.loadProjectFinance(this.projectId());
  }

  readonly formatMoney = formatLkr;
  readonly formatDt = formatDateShort;
  readonly formatDtTime = formatDateTime;
  readonly Math = Math;

  // Active sub-tab
  readonly activeSection = signal<FinanceSubTab>('stages');
  readonly claimFilter = signal<string>('ALL');
  readonly expenseFilter = signal<string>('ALL');
  readonly showCustomClaimForm = signal<boolean>(false);

  // Alerts & Feedback
  readonly actionSuccess = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly claimError = signal<string | null>(null);
  readonly poolError = signal<string | null>(null);

  // Claim Composer Form
  readonly claimMsId = signal<string>('ms-002');
  readonly claimCategory = signal<ClaimCategory>('MilestoneProgress');
  readonly claimTitle = signal<string>('');
  readonly plannedBaseCostLkr = signal<number>(2000000);
  readonly variationExtraCostLkr = signal<number>(0);
  readonly unforeseenExtraCostLkr = signal<number>(0);
  readonly extraReason = signal<string>('');
  readonly supportingEvidenceTitle = signal<string>('');

  // PM Bank Verification Modal
  readonly showVerifyModal = signal<boolean>(false);
  readonly targetRemittance = signal<ClaimRemittance | null>(null);
  readonly targetClaim = signal<MilestoneClaim | null>(null);
  readonly verifyAmountInput = signal<number>(0);
  readonly verifyBankRefInput = signal<string>('');
  readonly verifyNoteInput = signal<string>('');

  // Payment Dispute Modal
  readonly showDisputeModal = signal<boolean>(false);
  readonly targetDisputeRemittance = signal<ClaimRemittance | null>(null);
  readonly targetDisputeClaim = signal<MilestoneClaim | null>(null);
  readonly disputeNotesInput = signal<string>('');

  // Preview Modal
  readonly previewItem = signal<{ title: string; file: string; url?: string } | null>(null);

  // Machinery Rental Logger
  readonly rentalDesc = signal<string>('');
  readonly rentalVendor = signal<string>('');
  readonly rentalStageId = signal<string>('ms-001');
  readonly rentalDays = signal<number>(2);
  readonly rentalDailyRateLkr = signal<number>(35000);
  readonly rentalPaymentRef = signal<string>('HIRE-2026-05');

  // Accrued Salary Pool State (populated from attendance/finance backend endpoints)
  readonly salaryPoolShifts = signal<AccruedPoolShift[]>([]);
  readonly selectedPoolShiftIds = signal<string[]>([]);
  readonly selectedLabourDrawMsId = signal<string>('ms-002');

  readonly labourDrawGateStatus = computed(() => {
    const msId = this.selectedLabourDrawMsId();
    const allTasks = this.projectsService.getTasksForProject(this.projectId());
    const msTasks = allTasks.filter((t) => t.milestoneId === msId);
    if (msTasks.length === 0) {
      return { eligible: true, completedCount: 0, totalCount: 0 };
    }
    const progressedCount = msTasks.filter(
      (t) =>
        t.reportedPercentage > 0 ||
        t.publishedToOwner ||
        t.status === 'ReportedComplete' ||
        t.status === 'Accepted' ||
        t.status === 'Completed',
    ).length;
    return {
      eligible: progressedCount > 0,
      completedCount: progressedCount,
      totalCount: msTasks.length,
    };
  });

  // Permissions
  readonly isPm = computed(() => this.auth.isPM());
  readonly isSupervisor = computed(() => this.auth.isSupervisor());

  // Data queries
  readonly localMilestones = signal<Milestone[]>([]);
  readonly milestones = computed<Milestone[]>(() => {
    const local = this.localMilestones();
    return local.length > 0 ? local : this.projectsService.getMilestonesForProject(this.projectId());
  });
  readonly claims = computed(() => this.financeService.getClaimsByProject(this.projectId()));
  readonly expenses = computed(() => this.financeService.getExpensesByProject(this.projectId()));
  readonly enrichedPayments = computed(() =>
    this.financeService.getEnrichedPayments(this.projectId()),
  );

  // Filtered Claims
  readonly filteredClaims = computed(() => {
    const filter = this.claimFilter();
    const list = this.claims();

    if (filter === 'ALL') return list;
    if (filter === 'AwaitingVerification') {
      return list.filter((c) =>
        c.remittances.some((r) => !r.contractorAcknowledged && !r.isDiscrepancy),
      );
    }
    return list.filter((c) => c.status === filter);
  });

  // Filtered Expenses
  readonly filteredExpenses = computed(() => {
    const cat = this.expenseFilter();
    const list = this.expenses();
    if (cat === 'ALL') return list;
    return list.filter((e) => e.category === cat);
  });

  // 4 Executive Financial KPIs
  readonly quotationBaselineTotal = computed(() =>
    this.financeService.getQuotationBaselineTotal(this.projectId()),
  );

  readonly approvedAddonsTotal = computed(() =>
    this.financeService.getApprovedAddonsTotal(this.projectId()),
  );

  readonly revisedContractValue = computed(() =>
    this.financeService.getRevisedContractValue(this.projectId()),
  );

  readonly totalDirectExpensesSpent = computed(() =>
    this.financeService.getTotalActualSpent(this.projectId()),
  );

  readonly openPosCommitmentTotal = computed(
    () =>
      this.financeService.serverOpenPosCommitmentLkr() ??
      (this.financeService.isLiveContext() ? 0 : 1450000),
  );

  readonly totalVerifiedReceived = computed(() =>
    this.financeService.getTotalVerifiedReceived(this.projectId()),
  );

  readonly totalInTransitPayments = computed(() =>
    this.financeService.getTotalInTransitPayments(this.projectId()),
  );

  readonly inTransitVerificationCount = computed(() =>
    this.financeService.getInTransitVerificationCount(this.projectId()),
  );

  readonly balanceReceivable = computed(() =>
    this.financeService.getBalanceReceivable(this.projectId()),
  );

  readonly collectionProgressPct = computed(() =>
    this.financeService.getCollectionProgressPct(this.projectId()),
  );

  readonly totalSalaryPoolAccrued = computed(() =>
    this.salaryPoolShifts().reduce((sum, s) => sum + s.calculatedWageLkr, 0),
  );

  readonly selectedSalaryPoolTotal = computed(() => {
    const picked = new Set(this.selectedPoolShiftIds());
    return this.salaryPoolShifts()
      .filter((s) => picked.has(s.id))
      .reduce((sum, s) => sum + s.calculatedWageLkr, 0);
  });

  readonly totalActualAndAccruedCost = computed(() => {
    const directExpenses = this.financeService.getTotalActualSpent(this.projectId());
    const accruedSalaries = this.totalSalaryPoolAccrued();
    const openPos =
      this.financeService.serverOpenPosCommitmentLkr() ??
      (this.financeService.isLiveContext() ? 0 : 1450000);
    return directExpenses + accruedSalaries + openPos;
  });

  readonly overallBurnPct = computed(() => {
    const base = this.quotationBaselineTotal();
    return base > 0 ? Math.round((this.totalActualAndAccruedCost() / base) * 100) : 0;
  });

  readonly projectedNetMargin = computed(
    () => this.revisedContractValue() - this.totalActualAndAccruedCost(),
  );

  readonly projectedMarginPct = computed(() => {
    const rev = this.revisedContractValue();
    return rev > 0 ? Math.round((this.projectedNetMargin() / rev) * 100) : 0;
  });

  // Stage Summaries for Tab 1
  readonly stageSummaries = computed<StageCostSummary[]>(() => {
    const msList = this.milestones();
    const claims = this.claims();
    const expenses = this.expenses();
    const shifts = this.salaryPoolShifts();
    const isFixtureMilestones = msList.some((m) => m.id === 'ms-001' || m.id === 'ms-002');
    const openPosTotal =
      this.financeService.serverOpenPosCommitmentLkr() ??
      (this.financeService.isLiveContext() ? 0 : 1450000);
    const activePoTargetId =
      (isFixtureMilestones ? 'ms-002' : null) ??
      msList.find((m) => m.status === 'InProgress')?.id ??
      msList[0]?.id;
    const msCount = msList.length;

    return msList.map((ms, idx) => {
      let weightPct: number;
      if (isFixtureMilestones) {
        weightPct = ms.id === 'ms-001' ? 30 : ms.id === 'ms-002' ? 40 : 30;
      } else {
        const baseWeight = msCount > 0 ? Math.floor(100 / msCount) : 100;
        const remainder = msCount > 0 ? 100 - baseWeight * msCount : 0;
        weightPct = baseWeight + (idx === msCount - 1 ? remainder : 0);
      }

      const agreedPriceLkr = Math.round(this.quotationBaselineTotal() * (weightPct / 100));
      const percentComplete = ms.percentComplete ?? (ms.status === 'Completed' ? 100 : ms.status === 'InProgress' ? 65 : 0);
      const msExpenses = expenses.filter((e) => e.milestoneId === ms.id);
      const materialsDisbursedLkr = msExpenses
        .filter((e) => e.category === 'Materials' || e.category === 'VendorInvoice')
        .reduce((sum, e) => sum + e.amountLkr, 0);
      const materialsCommittedPoLkr = ms.id === activePoTargetId ? openPosTotal : 0;
      const materialsTotalLkr = materialsDisbursedLkr + materialsCommittedPoLkr;
      const salariesPaidLkr = msExpenses
        .filter((e) => e.category === 'Labor')
        .reduce((sum, e) => sum + e.amountLkr, 0);
      const matchedShifts = shifts.filter((s) => s.milestoneId === ms.id);
      const unmatchedShifts =
        idx === 0
          ? shifts.filter((s) => !msList.some((m) => m.id === s.milestoneId))
          : [];
      const salariesAccruedLkr = isFixtureMilestones
        ? ms.id === 'ms-002'
          ? this.totalSalaryPoolAccrued()
          : 0
        : [...matchedShifts, ...unmatchedShifts].reduce((sum, s) => sum + s.calculatedWageLkr, 0);
      const salariesTotalLkr = salariesPaidLkr + salariesAccruedLkr;
      const machineryLkr = msExpenses
        .filter((e) => e.category === 'Equipment')
        .reduce((sum, e) => sum + e.amountLkr, 0);
      const overheadLkr = msExpenses
        .filter((e) => e.category === 'Overhead')
        .reduce((sum, e) => sum + e.amountLkr, 0);
      const totalCostLkr = materialsTotalLkr + salariesTotalLkr + machineryLkr + overheadLkr;
      const burnPct = agreedPriceLkr > 0 ? Math.round((totalCostLkr / agreedPriceLkr) * 100) : 0;
      const remainingBudgetLkr = agreedPriceLkr - totalCostLkr;
      const healthTone: StageCostSummary['healthTone'] =
        burnPct > 100 ? 'overrun' : burnPct >= 80 ? 'warning' : 'healthy';

      const msClaims = claims.filter((c) => c.milestoneId === ms.id);
      const ownerVerifiedReceivedLkr = msClaims.reduce((s, c) => s + c.verifiedAmountLkr, 0);
      const ownerClaimedInFlightLkr = msClaims
        .filter((c) => c.status === 'Submitted' || c.status === 'PaidSent')
        .reduce((s, c) => s + c.claimAmountLkr, 0);

      return {
        milestoneId: ms.id,
        milestoneTitle: ms.title,
        weightPct,
        percentComplete,
        status: ms.status,
        agreedPriceLkr,
        materialsDisbursedLkr,
        materialsCommittedPoLkr,
        materialsTotalLkr,
        salariesPaidLkr,
        salariesAccruedLkr,
        salariesTotalLkr,
        machineryLkr,
        overheadLkr,
        totalCostLkr,
        burnPct,
        remainingBudgetLkr,
        ownerVerifiedReceivedLkr,
        ownerClaimedInFlightLkr,
        healthTone,
      };
    });
  });

  // UI Actions
  toggleCustomClaimForm(): void {
    this.showCustomClaimForm.set(!this.showCustomClaimForm());
    this.claimError.set(null);
  }

  submitNewClaim(isDraft: boolean): void {
    this.claimError.set(null);
    this.actionError.set(null);
    this.actionSuccess.set(null);

    const title = this.claimTitle().trim();
    if (!title) {
      this.claimError.set(this.i18n.t('finance.errClaimTitleReq'));
      return;
    }

    const base = Number(this.plannedBaseCostLkr()) || 0;
    const variation = Number(this.variationExtraCostLkr()) || 0;
    const unforeseen = Number(this.unforeseenExtraCostLkr()) || 0;

    const res = this.financeService.createClaim({
      projectId: this.projectId(),
      milestoneId: this.claimMsId(),
      claimCategory: this.claimCategory(),
      title,
      supportingEvidenceTitle: this.supportingEvidenceTitle().trim(),
      plannedBaseCostLkr: base,
      variationExtraCostLkr: variation,
      unforeseenExtraCostLkr: unforeseen,
      extraCostReason: this.extraReason().trim() || undefined,
      isDraft,
    });

    if (!res.ok) {
      this.claimError.set(res.error || this.i18n.t('finance.errClaimSubmitFailed'));
      return;
    }

    this.actionSuccess.set(
      isDraft
        ? this.i18n.t('finance.msgClaimDraftSaved', { title })
        : this.i18n.t('finance.msgClaimSubmitted', {
            title,
            amount: this.formatMoney(base + variation + unforeseen),
          }),
    );

    this.claimTitle.set('');
    this.extraReason.set('');
    this.showCustomClaimForm.set(false);
  }

  openVerifyModal(claim: MilestoneClaim, remittance: ClaimRemittance): void {
    this.targetClaim.set(claim);
    this.targetRemittance.set(remittance);
    this.verifyAmountInput.set(remittance.amountSentLkr);
    this.verifyBankRefInput.set(remittance.referenceNumber);
    this.verifyNoteInput.set('');
    this.actionError.set(null);
    this.showVerifyModal.set(true);
  }

  cancelVerify(): void {
    this.showVerifyModal.set(false);
    this.targetClaim.set(null);
    this.targetRemittance.set(null);
  }

  confirmBankCreditVerification(): void {
    const claim = this.targetClaim();
    const rem = this.targetRemittance();
    if (!claim || !rem) return;

    const actual = Number(this.verifyAmountInput()) || 0;
    if (actual <= 0) {
      this.actionError.set(this.i18n.t('finance.errBankCreditZero'));
      return;
    }

    const res = this.financeService.verifyBankCredit({
      claimId: claim.id,
      remittanceId: rem.id,
      actualAmountLkr: actual,
      bankTransactionRef: this.verifyBankRefInput().trim() || rem.referenceNumber,
      verificationNote: this.verifyNoteInput().trim() || undefined,
    });

    this.showVerifyModal.set(false);
    this.targetClaim.set(null);
    this.targetRemittance.set(null);

    if (!res.ok) {
      this.actionError.set(res.error || this.i18n.t('finance.errVerifyFailed'));
      return;
    }

    this.actionSuccess.set(
      actual === rem.amountSentLkr
        ? this.i18n.t('finance.msgVerifiedCreditFull', {
            amount: this.formatMoney(actual),
            ref: rem.referenceNumber,
            receipt: res.data?.officialReceiptNumber ?? '',
          })
        : this.i18n.t('finance.msgVerifiedCreditPartial', {
            actual: this.formatMoney(actual),
            sent: this.formatMoney(rem.amountSentLkr),
          }),
    );
  }

  openDisputeModal(claim: MilestoneClaim, remittance: ClaimRemittance): void {
    this.targetDisputeClaim.set(claim);
    this.targetDisputeRemittance.set(remittance);
    this.disputeNotesInput.set(remittance.disputeNotes || '');
    this.showDisputeModal.set(true);
  }

  cancelDispute(): void {
    this.showDisputeModal.set(false);
    this.targetDisputeClaim.set(null);
    this.targetDisputeRemittance.set(null);
  }

  confirmDispute(): void {
    const claim = this.targetDisputeClaim();
    const rem = this.targetDisputeRemittance();
    if (!claim || !rem) return;

    const notes = this.disputeNotesInput().trim();
    if (!notes) {
      this.actionError.set(this.i18n.t('finance.errDisputeReasonReq'));
      return;
    }

    const res = this.financeService.recordPaymentDispute({
      claimId: claim.id,
      remittanceId: rem.id,
      disputeNotes: notes,
    });

    this.showDisputeModal.set(false);
    this.targetDisputeClaim.set(null);
    this.targetDisputeRemittance.set(null);

    if (!res.ok) {
      this.actionError.set(res.error || this.i18n.t('finance.errDisputeFailed'));
      return;
    }

    this.actionSuccess.set(this.i18n.t('finance.msgRemittanceDisputed', { ref: rem.referenceNumber }));
  }

  previewSlip(title: string, fileName?: string, url?: string): void {
    this.previewItem.set({
      title,
      file: fileName || 'bank-transfer-slip.pdf',
      url: url || '/assets/documents/bank-slips/sample-slip.pdf',
    });
  }

  closePreview(): void {
    this.previewItem.set(null);
  }

  logMachineryRental(): void {
    const desc = this.rentalDesc().trim();
    const vendor = this.rentalVendor().trim();
    const days = Number(this.rentalDays()) || 1;
    const rate = Number(this.rentalDailyRateLkr()) || 0;
    const total = days * rate;

    if (!desc || !vendor || total <= 0) {
      this.actionError.set(this.i18n.t('finance.errRentalInputsReq'));
      return;
    }

    const res = this.financeService.logMachineryRental(
      this.projectId(),
      this.rentalStageId(),
      desc,
      vendor,
      total,
      this.rentalPaymentRef().trim(),
    );

    if (!res.ok) {
      this.actionError.set(res.error || this.i18n.t('finance.errRentalFailed'));
      return;
    }

    this.actionSuccess.set(
      this.i18n.t('finance.msgRentalLogged', { desc, amount: this.formatMoney(total) }),
    );
    this.rentalDesc.set('');
    this.rentalVendor.set('');
  }

  // Salary Pool Selection
  toggleShiftSelection(shiftId: string): void {
    this.selectedPoolShiftIds.update((ids) =>
      ids.includes(shiftId) ? ids.filter((id) => id !== shiftId) : [...ids, shiftId],
    );
  }

  selectAllShifts(): void {
    this.selectedPoolShiftIds.set(this.salaryPoolShifts().map((s) => s.id));
  }

  requestLabourDrawFromPool(): void {
    this.poolError.set(null);
    const total = this.selectedSalaryPoolTotal();
    if (total <= 0) {
      this.poolError.set(this.i18n.t('finance.errSelectShiftPool'));
      return;
    }

    const gate = this.labourDrawGateStatus();
    if (!gate.eligible) {
      this.poolError.set(
        'Selected milestone has no Supervisor-reported or verified task progress yet. Complete at least one task before requesting a Labour Salary Draw.',
      );
      return;
    }

    const count = this.selectedPoolShiftIds().length;
    const targetMsId =
      this.selectedLabourDrawMsId() ||
      this.milestones().find((m) => m.id === 'ms-002' || m.status === 'InProgress')?.id ||
      this.milestones()[0]?.id ||
      'ms-002';
    const res = this.financeService.createClaim({
      projectId: this.projectId(),
      milestoneId: targetMsId,
      claimCategory: 'LabourDraw',
      title: this.i18n.t('finance.labourDrawClaimTitle', { count }),
      supportingEvidenceTitle: this.i18n.t('finance.labourDrawEvidenceTitle'),
      plannedBaseCostLkr: total,
    });

    if (!res.ok) {
      this.poolError.set(res.error || this.i18n.t('finance.errLabourDrawFailed'));
      return;
    }

    // Remove claimed shifts from pending pool
    const claimed = new Set(this.selectedPoolShiftIds());
    this.salaryPoolShifts.update((list) => list.filter((s) => !claimed.has(s.id)));
    this.selectedPoolShiftIds.set([]);
    this.actionSuccess.set(
      this.i18n.t('finance.msgLabourDrawSubmitted', { amount: this.formatMoney(total) }),
    );
  }
}
