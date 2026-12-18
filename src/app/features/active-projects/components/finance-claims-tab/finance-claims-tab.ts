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
  AccruedPoolShift,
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
import { ProcurementService } from '../../../../shared/services/procurement.service';

export type { AccruedPoolShift } from '../../../../shared/models/finance.model';

export interface MilestoneSalaryGroup {
  milestoneId: string;
  milestoneTitle: string;
  status: string;
  totalShiftsCount: number;
  verifiedShiftIds: string[];
  pendingShiftsCount: number;
  verifiedAccruedLkr: number;
  pendingAccruedLkr: number;
  totalAccruedLkr: number;
  settledSalaryLkr: number;
  claimedBaseSalaryLkr: number;
  remainingClaimableSalaryLkr: number;
  extraSalaryClaimedLkr: number;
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
  private readonly procurementService = inject(ProcurementService, { optional: true });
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
  readonly previewItem = signal<{
    title: string;
    file: string;
    url?: string;
    fileAssetId?: string;
    mimeType?: string;
  } | null>(null);

  // Machinery Rental Logger
  readonly rentalDesc = signal<string>('');
  readonly rentalVendor = signal<string>('');
  readonly rentalStageId = signal<string>('ms-001');
  readonly rentalDays = signal<number>(2);
  readonly rentalDailyRateLkr = signal<number>(35000);
  readonly rentalPaymentRef = signal<string>('HIRE-2026-05');

  // Accrued Salary Pool & Internal Crew Payroll State (hydrated live from FinanceService)
  readonly salaryPoolShifts = this.financeService.salaryPoolShifts;
  readonly selectedPoolShiftIds = signal<string[]>([]);
  readonly payrollPaymentMode = signal<string>('Cash');
  readonly payrollNotes = signal<string>('');
  readonly payrollSettling = signal<boolean>(false);

  readonly verifiedPoolShifts = computed(() =>
    this.salaryPoolShifts().filter((s) => s.isMusterVerified !== false),
  );
  readonly verifiedTotalAccruedLkr = computed(() =>
    this.verifiedPoolShifts().reduce((sum, s) => sum + s.calculatedWageLkr, 0),
  );
  readonly unverifiedPoolCount = computed(
    () => this.salaryPoolShifts().filter((s) => s.isMusterVerified === false).length,
  );

  readonly milestoneSalaryGroups = computed<MilestoneSalaryGroup[]>(() => {
    const msList = this.milestones();
    const shifts = this.salaryPoolShifts();
    const expenses = this.expenses();
    const claims = this.claims();
    const msIds = new Set(msList.map((m) => m.id));

    const groups: MilestoneSalaryGroup[] = [];
    for (let i = 0; i < msList.length; i++) {
      const ms = msList[i];
      const matched = shifts.filter((s) => s.milestoneId === ms.id);
      const unmatched = i === 0 ? shifts.filter((s) => !msIds.has(s.milestoneId)) : [];
      const msShifts = [...matched, ...unmatched];
      const settledSalaryLkr = expenses
        .filter((e) => e.milestoneId === ms.id && e.category === 'Labor')
        .reduce((sum, e) => sum + e.amountLkr, 0);
      const activeSalaryClaims = claims.filter(
        (c) =>
          c.milestoneId === ms.id &&
          c.claimCategory === 'LabourDraw' &&
          c.status !== 'Rejected' &&
          c.status !== 'Draft',
      );
      const claimedBaseSalaryLkr = activeSalaryClaims.reduce(
        (sum, c) =>
          sum +
          (c.plannedBaseCostLkr ??
            Math.max(0, (c.claimAmountLkr || 0) - (c.variationExtraCostLkr || 0) - (c.unforeseenExtraCostLkr || 0))),
        0,
      );
      const extraSalaryClaimedLkr = activeSalaryClaims.reduce(
        (sum, c) => sum + (c.variationExtraCostLkr || 0) + (c.unforeseenExtraCostLkr || 0),
        0,
      );

      if (msShifts.length === 0 && settledSalaryLkr === 0 && claimedBaseSalaryLkr === 0 && extraSalaryClaimedLkr === 0) {
        continue;
      }

      const verified = msShifts.filter((s) => s.isMusterVerified !== false);
      const pending = msShifts.filter((s) => s.isMusterVerified === false);
      const verifiedAccruedLkr = verified.reduce((sum, s) => sum + s.calculatedWageLkr, 0);
      const pendingAccruedLkr = pending.reduce((sum, s) => sum + s.calculatedWageLkr, 0);
      const totalAccruedLkr = verifiedAccruedLkr + pendingAccruedLkr;
      const remainingClaimableSalaryLkr = Math.max(0, totalAccruedLkr + settledSalaryLkr - claimedBaseSalaryLkr);

      groups.push({
        milestoneId: ms.id,
        milestoneTitle: ms.title,
        status: ms.status,
        totalShiftsCount: msShifts.length,
        verifiedShiftIds: verified.map((s) => s.id),
        pendingShiftsCount: pending.length,
        verifiedAccruedLkr,
        pendingAccruedLkr,
        totalAccruedLkr,
        settledSalaryLkr,
        claimedBaseSalaryLkr,
        remainingClaimableSalaryLkr,
        extraSalaryClaimedLkr,
      });
    }

    if (groups.length === 0 && shifts.length > 0) {
      const verified = shifts.filter((s) => s.isMusterVerified !== false);
      const pending = shifts.filter((s) => s.isMusterVerified === false);
      const verifiedAccruedLkr = verified.reduce((sum, s) => sum + s.calculatedWageLkr, 0);
      const pendingAccruedLkr = pending.reduce((sum, s) => sum + s.calculatedWageLkr, 0);
      const fallbackMsId = shifts[0].milestoneId || 'ms-general';
      const fallbackClaimed = claims
        .filter(
          (c) =>
            c.milestoneId === fallbackMsId &&
            c.claimCategory === 'LabourDraw' &&
            c.status !== 'Rejected' &&
            c.status !== 'Draft',
        )
        .reduce(
          (sum, c) =>
            sum +
            (c.plannedBaseCostLkr ??
              Math.max(0, (c.claimAmountLkr || 0) - (c.variationExtraCostLkr || 0) - (c.unforeseenExtraCostLkr || 0))),
          0,
        );
      const totalAccrued = verifiedAccruedLkr + pendingAccruedLkr;
      groups.push({
        milestoneId: fallbackMsId,
        milestoneTitle: shifts[0].milestoneTitle || this.i18n.t('finance.defaultStagePill'),
        status: 'InProgress',
        totalShiftsCount: shifts.length,
        verifiedShiftIds: verified.map((s) => s.id),
        pendingShiftsCount: pending.length,
        verifiedAccruedLkr,
        pendingAccruedLkr,
        totalAccruedLkr: totalAccrued,
        settledSalaryLkr: 0,
        claimedBaseSalaryLkr: fallbackClaimed,
        remainingClaimableSalaryLkr: Math.max(0, totalAccrued - fallbackClaimed),
        extraSalaryClaimedLkr: 0,
      });
    }

    return groups;
  });

  readonly extraCostsByMilestone = computed<Record<string, { variationLkr: number; unforeseenLkr: number; totalLkr: number }>>(() => {
    const out: Record<string, { variationLkr: number; unforeseenLkr: number; totalLkr: number }> = {};
    for (const c of this.claims()) {
      if (c.status === 'Rejected' || c.status === 'Draft') continue;
      const v = c.variationExtraCostLkr || 0;
      const u = c.unforeseenExtraCostLkr || 0;
      if (v <= 0 && u <= 0) continue;
      const cur = out[c.milestoneId] ?? { variationLkr: 0, unforeseenLkr: 0, totalLkr: 0 };
      cur.variationLkr += v;
      cur.unforeseenLkr += u;
      cur.totalLkr += v + u;
      out[c.milestoneId] = cur;
    }
    return out;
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

  readonly openPosCommitmentTotal = computed(() => {
    const serverTotal = this.financeService.serverOpenPosCommitmentLkr();
    if (serverTotal !== null) {
      return serverTotal;
    }
    if (this.financeService.isLiveContext() && this.procurementService) {
      const liveOpenPos = this.procurementService
        .getPurchaseOrdersByProject(this.projectId())
        .filter((p) => p.status !== 'Closed' && p.paymentStatus !== 'PaidDisbursed');
      if (liveOpenPos.length > 0) {
        return liveOpenPos.reduce((sum, p) => sum + p.totalPoLkr, 0);
      }
    }
    return this.financeService.isLiveContext() ? 0 : 1450000;
  });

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
    const openPos = this.openPosCommitmentTotal();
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
    const openPosTotal = this.openPosCommitmentTotal();
    const activePoTargetId =
      (isFixtureMilestones ? 'ms-002' : null) ??
      msList.find((m) => m.status === 'InProgress')?.id ??
      msList[0]?.id;
    const serverByMs = this.financeService.serverOpenPosByMilestone();
    const hasServerByMs = Object.keys(serverByMs).length > 0;
    const liveOpenPos =
      !hasServerByMs && this.financeService.isLiveContext() && this.procurementService
        ? this.procurementService
            .getPurchaseOrdersByProject(this.projectId())
            .filter((p) => p.status !== 'Closed' && p.paymentStatus !== 'PaidDisbursed')
        : [];
    const openPosByMs: Record<string, number> = { ...serverByMs };
    if (liveOpenPos.length > 0) {
      for (const po of liveOpenPos) {
        const key = po.milestoneId || activePoTargetId || '';
        openPosByMs[key] = (openPosByMs[key] ?? 0) + po.totalPoLkr;
      }
    }
    const useMappedPos = hasServerByMs || liveOpenPos.length > 0;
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
      const materialsCommittedPoLkr = useMappedPos
        ? (openPosByMs[ms.id] ?? 0) +
          (ms.id === activePoTargetId
            ? (openPosByMs[''] ?? 0) + (openPosByMs['unassigned'] ?? 0)
            : 0)
        : ms.id === activePoTargetId
          ? openPosTotal
          : 0;
      const materialsTotalLkr = materialsDisbursedLkr + materialsCommittedPoLkr;
      const salariesPaidLkr = msExpenses
        .filter((e) => e.category === 'Labor')
        .reduce((sum, e) => sum + e.amountLkr, 0);
      const matchedShifts = shifts.filter((s) => s.milestoneId === ms.id);
      const unmatchedShifts =
        idx === 0
          ? shifts.filter((s) => !msList.some((m) => m.id === s.milestoneId))
          : [];
      const salariesAccruedLkr = [...matchedShifts, ...unmatchedShifts].reduce(
        (sum, s) => sum + s.calculatedWageLkr,
        0,
      );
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

  previewSlip(
    title: string,
    fileName?: string,
    url?: string,
    fileAssetId?: string,
    mimeType?: string,
  ): void {
    this.previewItem.set({
      title,
      file: fileName || 'bank-transfer-receipt.pdf',
      url: url || '',
      fileAssetId: fileAssetId || '',
      mimeType: mimeType || '',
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

  // Salary Pool Selection & Crew Payroll Settlement
  isShiftVerified(shift: AccruedPoolShift): boolean {
    return shift.isMusterVerified !== false;
  }

  shiftStageLabel(shift: AccruedPoolShift): string {
    return (
      shift.milestoneTitle ||
      this.milestones().find((m) => m.id === shift.milestoneId)?.title ||
      this.i18n.t('finance.defaultStagePill')
    );
  }

  toggleShiftSelection(shiftId: string): void {
    const shift = this.salaryPoolShifts().find((s) => s.id === shiftId);
    if (shift && !this.isShiftVerified(shift)) {
      this.poolError.set(this.i18n.t('finance.errPayrollUnverified'));
      return;
    }
    this.poolError.set(null);
    this.selectedPoolShiftIds.update((ids) =>
      ids.includes(shiftId) ? ids.filter((id) => id !== shiftId) : [...ids, shiftId],
    );
  }

  selectAllShifts(): void {
    this.poolError.set(null);
    this.selectedPoolShiftIds.set(this.verifiedPoolShifts().map((s) => s.id));
  }

  claimMilestoneSalaryToOwner(group: MilestoneSalaryGroup): void {
    this.poolError.set(null);
    this.actionError.set(null);
    this.actionSuccess.set(null);

    const amount = Math.round(group.remainingClaimableSalaryLkr);
    if (amount <= 0) {
      this.poolError.set(
        group.claimedBaseSalaryLkr > 0
          ? `Salary for "${group.milestoneTitle}" (${this.formatMoney(group.claimedBaseSalaryLkr)}) has already been claimed. Log new attendance shifts to claim additional wages.`
          : 'No calculated or settled salary amount available to claim for this milestone.',
      );
      return;
    }

    const title = `Milestone Salary Claim — ${group.milestoneTitle}`;
    const res = this.financeService.createClaim({
      projectId: this.projectId(),
      milestoneId: group.milestoneId,
      claimCategory: 'LabourDraw',
      title,
      supportingEvidenceTitle: `Daily Workforce Salary (${group.totalShiftsCount || 1} shift(s))`,
      plannedBaseCostLkr: amount,
      variationExtraCostLkr: 0,
      unforeseenExtraCostLkr: 0,
      isDraft: false,
    });

    if (!res.ok) {
      this.poolError.set(res.error || 'Failed to send salary claim to Owner.');
      return;
    }

    this.actionSuccess.set(
      `Salary Claim (${this.formatMoney(amount)}) sent to Project Owner Mobile App for "${group.milestoneTitle}".`,
    );
  }

  settleMilestonePayroll(group: MilestoneSalaryGroup): void {
    this.poolError.set(null);
    this.actionError.set(null);
    this.actionSuccess.set(null);

    if (group.verifiedShiftIds.length === 0 || group.verifiedAccruedLkr <= 0) {
      this.poolError.set(this.i18n.t('finance.errPayrollUnverified'));
      return;
    }

    this.payrollSettling.set(true);
    const res = this.financeService.settleCrewPayroll(
      {
        projectId: this.projectId(),
        shiftIds: group.verifiedShiftIds,
        paymentMode: this.payrollPaymentMode(),
        notes: `Milestone salary settlement: ${group.milestoneTitle}`,
      },
      (settled) => {
        this.payrollSettling.set(false);
        this.selectedPoolShiftIds.update((ids) => ids.filter((id) => !group.verifiedShiftIds.includes(id)));
        const settledCount = settled?.settledShiftIds?.length ?? group.verifiedShiftIds.length;
        const paidAmount = settled?.totalPaidLkr ?? group.verifiedAccruedLkr;
        this.actionSuccess.set(
          this.i18n.t('finance.msgPayrollSettled', {
            amount: this.formatMoney(paidAmount),
            count: settledCount,
          }),
        );
      },
      (errMsg) => {
        this.payrollSettling.set(false);
        this.poolError.set(errMsg || this.i18n.t('finance.errPayrollSettleFailed'));
      },
    );

    if (!res.ok) {
      this.payrollSettling.set(false);
      this.poolError.set(res.error || this.i18n.t('finance.errPayrollSettleFailed'));
    }
  }

  settleSelectedCrewPayroll(): void {
    this.poolError.set(null);
    this.actionError.set(null);
    this.actionSuccess.set(null);

    const selectedIds = this.selectedPoolShiftIds();
    const total = this.selectedSalaryPoolTotal();
    if (selectedIds.length === 0 || total <= 0) {
      this.poolError.set(this.i18n.t('finance.errSelectShiftPool'));
      return;
    }

    const selectedShifts = this.salaryPoolShifts().filter((s) => selectedIds.includes(s.id));
    if (selectedShifts.some((s) => s.isMusterVerified === false)) {
      this.poolError.set(this.i18n.t('finance.errPayrollUnverified'));
      return;
    }

    this.payrollSettling.set(true);
    const res = this.financeService.settleCrewPayroll(
      {
        projectId: this.projectId(),
        shiftIds: selectedIds,
        paymentMode: this.payrollPaymentMode(),
        notes: this.payrollNotes().trim() || undefined,
      },
      (settled) => {
        this.payrollSettling.set(false);
        this.selectedPoolShiftIds.set([]);
        this.payrollNotes.set('');
        const settledCount = settled?.settledShiftIds?.length ?? selectedIds.length;
        const paidAmount = settled?.totalPaidLkr ?? total;
        this.actionSuccess.set(
          this.i18n.t('finance.msgPayrollSettled', {
            amount: this.formatMoney(paidAmount),
            count: settledCount,
          }),
        );
      },
      (errMsg) => {
        this.payrollSettling.set(false);
        this.poolError.set(errMsg || this.i18n.t('finance.errPayrollSettleFailed'));
      },
    );

    if (!res.ok) {
      this.payrollSettling.set(false);
      this.poolError.set(res.error || this.i18n.t('finance.errPayrollSettleFailed'));
    }
  }
}
