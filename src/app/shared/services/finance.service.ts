import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import {
  AccruedPoolShift,
  ClaimCategory,
  ClaimRemittance,
  ContractorExpense,
  CreateClaimDto,
  EnrichedPaymentRow,
  FinanceOpResult,
  MilestoneClaim,
  RecordPaymentDisputeDto,
  SettlePayrollDto,
  SettlePayrollResponse,
  VerifyBankCreditDto,
} from '../models/finance.model';

@Injectable({
  providedIn: 'root',
})
export class FinanceService {
  private readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });

  readonly claims = signal<MilestoneClaim[]>([]);
  readonly expenses = signal<ContractorExpense[]>([]);
  readonly salaryPoolShifts = signal<AccruedPoolShift[]>([]);

  private receiptCounter = 3;
  private useFixturesOnly = false;
  private readonly hasLiveProjectContext = signal<boolean>(false);
  readonly isLiveContext = this.hasLiveProjectContext.asReadonly();
  readonly lastSyncError = signal<string | null>(null);
  private loadedProjectId: string | null = null;
  readonly serverBaselineContractLkr = signal<number | null>(null);
  readonly serverApprovedAddonsLkr = signal<number | null>(null);
  readonly serverOpenPosCommitmentLkr = signal<number | null>(null);
  readonly serverOpenPosByMilestone = signal<Record<string, number>>({});
  readonly serverRetentionPct = signal<number | null>(null);
  readonly serverRetentionOutstandingLkr = signal<number | null>(null);

  private extractHttpError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const e = err as { error?: { error?: string; detail?: string; message?: string }; message?: string };
      return e.error?.error || e.error?.detail || e.error?.message || e.message || fallback;
    }
    return fallback;
  }

  loadProjectFinance(projectId: string): void {
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.hasLiveProjectContext.set(true);
    if (this.loadedProjectId !== projectId) {
      this.loadedProjectId = projectId;
      this.salaryPoolShifts.set([]);
      this.serverBaselineContractLkr.set(null);
      this.serverApprovedAddonsLkr.set(null);
      this.serverOpenPosCommitmentLkr.set(null);
      this.serverOpenPosByMilestone.set({});
      this.serverRetentionPct.set(null);
      this.serverRetentionOutstandingLkr.set(null);
    }
    this.http
      .get<{
        claims: MilestoneClaim[];
        expenses: ContractorExpense[];
        salaryPoolShifts?: AccruedPoolShift[];
        baselineContractLkr?: number;
        approvedVariationsLkr?: number;
        openPosCommitmentLkr?: number;
        openPosByMilestone?: Record<string, number>;
        retentionPct?: number;
        retentionOutstandingLkr?: number;
      }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/finance`,
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          this.lastSyncError.set(null);
          if (res?.claims) this.claims.set(res.claims);
          if (res?.expenses) this.expenses.set(res.expenses);
          if (Array.isArray(res?.salaryPoolShifts)) {
            this.salaryPoolShifts.set(res.salaryPoolShifts);
          }
          if (typeof res?.baselineContractLkr === 'number' && res.baselineContractLkr >= 0) {
            this.serverBaselineContractLkr.set(res.baselineContractLkr);
          }
          if (typeof res?.approvedVariationsLkr === 'number') {
            this.serverApprovedAddonsLkr.set(res.approvedVariationsLkr);
          }
          if (typeof res?.openPosCommitmentLkr === 'number') {
            this.serverOpenPosCommitmentLkr.set(res.openPosCommitmentLkr);
          }
          if (res?.openPosByMilestone && typeof res.openPosByMilestone === 'object') {
            this.serverOpenPosByMilestone.set(res.openPosByMilestone);
          }
          if (typeof res?.retentionPct === 'number') {
            this.serverRetentionPct.set(res.retentionPct);
          }
          if (typeof res?.retentionOutstandingLkr === 'number') {
            this.serverRetentionOutstandingLkr.set(res.retentionOutstandingLkr);
          }
        },
        error: (err) => {
          this.lastSyncError.set(this.extractHttpError(err, 'Unable to load project finance data from server.'));
        },
      });
  }

  hydrateForTesting(
    claims: MilestoneClaim[],
    expenses: ContractorExpense[] = [],
    salaryPoolShifts: AccruedPoolShift[] = [],
  ): void {
    this.useFixturesOnly = true;
    this.claims.set([...claims]);
    this.expenses.set([...expenses]);
    this.salaryPoolShifts.set([...salaryPoolShifts]);
    this.receiptCounter = 3;
  }

  /**
   * Retrieves all claims for a given project.
   */
  getClaimsByProject(projectId: string): MilestoneClaim[] {
    return this.claims().filter((c) => c.projectId === projectId);
  }

  /**
   * Retrieves all contractor expenses for a given project.
   */
  getExpensesByProject(projectId: string): ContractorExpense[] {
    return this.expenses().filter((e) => e.projectId === projectId);
  }

  /**
   * Retrieves all external remittances across all claims for a given project.
   */
  getRemittancesByProject(projectId: string): ClaimRemittance[] {
    const projectClaims = this.getClaimsByProject(projectId);
    const remittances: ClaimRemittance[] = [];
    for (const c of projectClaims) {
      remittances.push(...c.remittances);
    }
    return remittances.sort((a, b) => b.dateSent.localeCompare(a.dateSent));
  }

  /**
   * Enriched rows for the Owner Payment History ledger.
   */
  getEnrichedPayments(projectId: string): EnrichedPaymentRow[] {
    const claims = this.getClaimsByProject(projectId);
    const claimsMap = new Map(claims.map((c) => [c.id, c]));
    const remittances = this.getRemittancesByProject(projectId);

    return remittances.map((payment) => {
      const claim = claimsMap.get(payment.claimId);
      const categoryLabel = this.formatClaimCategory(claim?.claimCategory);
      const purposeTitle =
        claim?.supportingEvidenceTitle ||
        claim?.title ||
        `Owner Payment (Ref: ${payment.referenceNumber})`;
      const stageTitle = claim?.milestoneTitle || 'Project Work Stage';
      return {
        payment,
        claim,
        categoryLabel,
        purposeTitle,
        stageTitle,
      };
    });
  }

  /**
   * Financial KPI Calculations
   */
  getQuotationBaselineTotal(projectId: string): number {
    return this.serverBaselineContractLkr() ?? (this.hasLiveProjectContext() ? 0 : 14100000);
  }

  getApprovedAddonsTotal(projectId: string): number {
    return this.serverApprovedAddonsLkr() ?? (this.hasLiveProjectContext() ? 0 : 300000);
  }

  getRevisedContractValue(projectId: string): number {
    return this.getQuotationBaselineTotal(projectId) + this.getApprovedAddonsTotal(projectId);
  }

  /**
   * CORE FINANCIAL INVARIANT:
   * Only PM-verified bank credits (`contractorAcknowledged: true`) contribute to Verified Cash Inflow!
   * Owner-recorded proof slips awaiting verification are strictly excluded.
   */
  getTotalVerifiedReceived(projectId: string): number {
    const remittances = this.getRemittancesByProject(projectId);
    return remittances
      .filter((r) => r.contractorAcknowledged)
      .reduce((sum, r) => sum + (r.amountAcknowledgedLkr ?? r.amountSentLkr), 0);
  }

  getTotalInTransitPayments(projectId: string): number {
    const remittances = this.getRemittancesByProject(projectId);
    return remittances
      .filter((r) => !r.contractorAcknowledged)
      .reduce((sum, r) => sum + r.amountSentLkr, 0);
  }

  getInTransitVerificationCount(projectId: string): number {
    const remittances = this.getRemittancesByProject(projectId);
    return remittances.filter((r) => !r.contractorAcknowledged).length;
  }

  getBalanceReceivable(projectId: string): number {
    return Math.max(
      0,
      this.getRevisedContractValue(projectId) - this.getTotalVerifiedReceived(projectId),
    );
  }

  getCollectionProgressPct(projectId: string): number {
    const revised = this.getRevisedContractValue(projectId);
    const verified = this.getTotalVerifiedReceived(projectId);
    return revised > 0 ? Math.round((verified / revised) * 100) : 0;
  }

  getTotalActualSpent(projectId: string): number {
    return this.getExpensesByProject(projectId).reduce((sum, e) => sum + e.amountLkr, 0);
  }

  /**
   * Adjusts cached open PO commitment totals immediately when a PO is issued or disbursed
   * so Finance KPIs and Stage cards stay synchronized without double-counting.
   */
  syncPoCommitmentDelta(projectId: string, milestoneId: string | undefined, deltaLkr: number): void {
    if (!Number.isFinite(deltaLkr) || deltaLkr === 0) return;
    if (this.loadedProjectId !== null && this.loadedProjectId !== projectId) return;

    const currentTotal = this.serverOpenPosCommitmentLkr();
    if (currentTotal !== null) {
      this.serverOpenPosCommitmentLkr.set(Math.max(0, Math.round((currentTotal + deltaLkr) * 100) / 100));
    }

    if (milestoneId) {
      this.serverOpenPosByMilestone.update((prev) => {
        const nextVal = Math.max(0, Math.round(((prev[milestoneId] ?? 0) + deltaLkr) * 100) / 100);
        return { ...prev, [milestoneId]: nextVal };
      });
    }
  }

  /**
   * Issue New Owner Claim (PM Authority Only)
   */
  createClaim(dto: CreateClaimDto): FinanceOpResult<MilestoneClaim> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role === UserRole.SiteSupervisor || user.role === UserRole.SiteEngineer) {
      return {
        ok: false,
        error: 'Site Supervisors and Site Engineers are strictly restricted from financial claims authority.',
      };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor Project Managers hold claim submission authority.',
      };
    }

    const title = (dto.title || '').trim();
    if (!title) {
      return { ok: false, error: 'Claim title is required.' };
    }

    const baseCost = Number(dto.plannedBaseCostLkr) || 0;
    const variationCost = Number(dto.variationExtraCostLkr) || 0;
    const unforeseenCost = Number(dto.unforeseenExtraCostLkr) || 0;
    const totalAmount = baseCost + variationCost + unforeseenCost;

    if (totalAmount <= 0) {
      return { ok: false, error: 'Total claim amount must be greater than zero LKR.' };
    }

    if ((variationCost > 0 || unforeseenCost > 0) && !dto.extraCostReason?.trim()) {
      return {
        ok: false,
        error: 'Mandatory extra cost justification is required when claiming variation or unforeseen extras.',
      };
    }

    const claimNum = `CLM-${String(this.claims().length + 1).padStart(3, '0')}`;
    const now = new Date().toISOString();

    const newClaim: MilestoneClaim = {
      id: `clm-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      projectId: dto.projectId,
      claimNumber: claimNum,
      milestoneId: dto.milestoneId,
      milestoneTitle: this.resolveMilestoneTitle(dto.milestoneId),
      claimCategory: dto.claimCategory,
      title,
      supportingEvidenceTitle: dto.supportingEvidenceTitle?.trim() || `${title} Breakdown & Sign-Off`,
      evidenceFiles: [],
      claimAmountLkr: totalAmount,
      plannedBaseCostLkr: baseCost,
      variationExtraCostLkr: variationCost,
      unforeseenExtraCostLkr: unforeseenCost,
      extraCostReason: dto.extraCostReason?.trim() || null,
      status: dto.isDraft ? 'Draft' : 'Submitted',
      submittedAt: now,
      verifiedAmountLkr: 0,
      outstandingBalanceLkr: totalAmount,
      remittances: [],
    };

    const prevClaims = this.claims();
    this.lastSyncError.set(null);
    this.claims.update((list) => [newClaim, ...list]);
    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<MilestoneClaim>(`/v1/contractor/projects/${encodeURIComponent(dto.projectId)}/claims`, {
          milestoneId: dto.milestoneId,
          milestoneTitle: newClaim.milestoneTitle,
          claimCategory: dto.claimCategory,
          title,
          supportingEvidenceTitle: newClaim.supportingEvidenceTitle,
          plannedBaseCostLkr: dto.plannedBaseCostLkr,
          variationExtraCostLkr: dto.variationExtraCostLkr,
          unforeseenExtraCostLkr: dto.unforeseenExtraCostLkr,
          extraCostReason: dto.extraCostReason?.trim() || null,
          isDraft: !!dto.isDraft,
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            this.lastSyncError.set(null);
            if (persisted?.id) {
              this.claims.update((list) => list.map((c) => (c.id === newClaim.id ? { ...newClaim, ...persisted } : c)));
            }
          },
          error: (err) => {
            this.claims.set(prevClaims);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to save milestone claim on server.'));
          },
        });
    }
    return { ok: true, data: newClaim };
  }

  /**
   * PM Bank Credit Verification (PM Authority Only)
   * Acknowledges incoming bank transfer, generates official receipt, and updates balances.
   */
  verifyBankCredit(dto: VerifyBankCreditDto): FinanceOpResult<ClaimRemittance> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role === UserRole.SiteSupervisor || user.role === UserRole.SiteEngineer) {
      return {
        ok: false,
        error: 'Site Supervisors and Site Engineers are strictly restricted from bank credit verification.',
      };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor Project Managers hold receipt acknowledgment authority.',
      };
    }

    const actualAmt = Number(dto.actualAmountLkr);
    if (!actualAmt || actualAmt <= 0) {
      return { ok: false, error: 'Actual verified credit amount must be greater than zero LKR.' };
    }

    const claim = this.claims().find((c) => c.id === dto.claimId);
    if (!claim) {
      if (dto.projectIdFallback && !this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
        this.http
          .post<ClaimRemittance>(`/v1/contractor/payments/${encodeURIComponent(dto.remittanceId)}/verify`, {
            actualAmountLkr: dto.actualAmountLkr,
            verificationNote: dto.verificationNote ?? null,
            notes: dto.bankTransactionRef ?? null,
          }, { withCredentials: true })
          .subscribe({
            next: () => this.loadProjectFinance(dto.projectIdFallback!),
            error: (err) => {
              this.lastSyncError.set(this.extractHttpError(err, 'Failed to verify bank credit on server.'));
            },
          });
        return { ok: true };
      }
      return { ok: false, error: `Claim '${dto.claimId}' not found.` };
    }

    const remittance = claim.remittances.find((r) => r.id === dto.remittanceId);
    if (!remittance) {
      return { ok: false, error: `Remittance '${dto.remittanceId}' not found for this claim.` };
    }

    if (remittance.contractorAcknowledged) {
      return { ok: false, error: 'This external remittance has already been verified and acknowledged.' };
    }

    if (actualAmt > remittance.amountSentLkr) {
      return {
        ok: false,
        error: `Verified amount (LKR ${actualAmt.toLocaleString()}) cannot exceed the Owner reported transfer (LKR ${remittance.amountSentLkr.toLocaleString()}).`,
      };
    }

    const now = new Date().toISOString();
    const receiptNum = `REC-2026-${String(this.receiptCounter++).padStart(3, '0')}`;
    const isShortPay = actualAmt < remittance.amountSentLkr;

    const updatedRemittance: ClaimRemittance = {
      ...remittance,
      contractorAcknowledged: true,
      amountAcknowledgedLkr: actualAmt,
      acknowledgedAt: now,
      acknowledgedByName: user.fullName || user.email,
      isDiscrepancy: isShortPay,
      disputeNotes: isShortPay
        ? (dto.verificationNote?.trim() || `Short payment: received LKR ${actualAmt.toLocaleString()} vs LKR ${remittance.amountSentLkr.toLocaleString()} sent.`)
        : dto.verificationNote?.trim() || undefined,
      officialReceiptNumber: receiptNum,
    };

    // Recalculate claim verified amount and balance
    const updatedRemittances = claim.remittances.map((r) =>
      r.id === remittance.id ? updatedRemittance : r,
    );

    const totalVerified = updatedRemittances
      .filter((r) => r.contractorAcknowledged)
      .reduce((sum, r) => sum + (r.amountAcknowledgedLkr ?? r.amountSentLkr), 0);

    const outstanding = Math.max(0, claim.claimAmountLkr - totalVerified);
    const newStatus: MilestoneClaim['status'] =
      outstanding === 0 ? 'PaidAcknowledged' : 'PartiallyPaid';

    const updatedClaim: MilestoneClaim = {
      ...claim,
      verifiedAmountLkr: totalVerified,
      outstandingBalanceLkr: outstanding,
      status: newStatus,
      remittances: updatedRemittances,
    };

    const prevClaims = this.claims();
    this.lastSyncError.set(null);
    this.claims.update((list) =>
      list.map((c) => (c.id === claim.id ? updatedClaim : c)),
    );

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<ClaimRemittance>(`/v1/contractor/payments/${encodeURIComponent(dto.remittanceId)}/verify`, {
          actualAmountLkr: dto.actualAmountLkr,
          verificationNote: dto.verificationNote ?? null,
          notes: dto.bankTransactionRef ?? null,
        }, { withCredentials: true })
        .subscribe({
          next: () => this.loadProjectFinance(claim.projectId),
          error: (err) => {
            this.claims.set(prevClaims);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to verify bank credit on server.'));
          },
        });
    }

    return { ok: true, data: updatedRemittance };
  }

  /**
   * Record Discrepancy or Dispute on an External Payment Remittance (PM Only)
   */
  recordPaymentDispute(dto: RecordPaymentDisputeDto): FinanceOpResult<ClaimRemittance> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor Project Managers hold payment dispute authority.',
      };
    }

    const notes = (dto.disputeNotes || '').trim();
    if (!notes) {
      return { ok: false, error: 'Discrepancy note is required explaining the mismatch or issue.' };
    }

    const claim = this.claims().find((c) => c.id === dto.claimId);
    if (!claim) {
      return { ok: false, error: `Claim '${dto.claimId}' not found.` };
    }

    const remittance = claim.remittances.find((r) => r.id === dto.remittanceId);
    if (!remittance) {
      return { ok: false, error: `Remittance '${dto.remittanceId}' not found.` };
    }

    const updatedRemittance: ClaimRemittance = {
      ...remittance,
      isDiscrepancy: true,
      disputeNotes: notes,
    };

    const updatedClaim: MilestoneClaim = {
      ...claim,
      status: 'Disputed',
      remittances: claim.remittances.map((r) =>
        r.id === remittance.id ? updatedRemittance : r,
      ),
    };

    const prevClaims = this.claims();
    this.lastSyncError.set(null);
    this.claims.update((list) =>
      list.map((c) => (c.id === claim.id ? updatedClaim : c)),
    );

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<ClaimRemittance>(`/v1/contractor/payments/${encodeURIComponent(dto.remittanceId)}/dispute`, {
          disputeNotes: dto.disputeNotes,
        }, { withCredentials: true })
        .subscribe({
          next: () => this.loadProjectFinance(claim.projectId),
          error: (err) => {
            this.claims.set(prevClaims);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to record payment dispute on server.'));
          },
        });
    }

    return { ok: true, data: updatedRemittance };
  }

  /**
   * Log Machinery & Plant Hire Expense (PM Only)
   */
  logMachineryRental(
    projectId: string,
    milestoneId: string,
    description: string,
    vendor: string,
    amountLkr: number,
    receiptRef: string,
  ): FinanceOpResult<ContractorExpense> {
    const user = this.auth.currentUser();
    if (!user || user.role !== UserRole.ContractorPM) {
      return { ok: false, error: 'Only Contractor PM can log commercial site expenses.' };
    }

    const newExpense: ContractorExpense = {
      id: `exp-${Date.now()}`,
      projectId,
      milestoneId,
      category: 'Equipment',
      description,
      vendorOrRecipient: vendor,
      amountLkr,
      date: new Date().toISOString().split('T')[0],
      receiptNumber: receiptRef,
      isPaid: true,
    };

    const prevExpenses = this.expenses();
    this.lastSyncError.set(null);
    this.expenses.update((list) => [newExpense, ...list]);
    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<ContractorExpense>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/expenses`, {
          milestoneId,
          category: 'Equipment',
          description,
          vendorOrRecipient: vendor,
          amountLkr,
          date: newExpense.date,
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.expenses.update((list) => list.map((e) => (e.id === newExpense.id ? { ...newExpense, ...persisted } : e)));
            }
          },
          error: (err) => {
            this.expenses.set(prevExpenses);
            this.lastSyncError.set(this.extractHttpError(err, 'Failed to log equipment expense on server.'));
          },
        });
    }
    return { ok: true, data: newExpense };
  }

  /**
   * Settle Verified Crew Payroll Shifts into Persisted Labor Expenses (PM Only, Option B)
   */
  settleCrewPayroll(
    dto: SettlePayrollDto,
    onSettled?: (res: SettlePayrollResponse) => void,
    onError?: (error: string) => void,
  ): FinanceOpResult<SettlePayrollResponse | null> {
    const user = this.auth.currentUser();
    if (!user || user.role !== UserRole.ContractorPM) {
      const msg = 'Only Contractor PM can settle crew payroll.';
      onError?.(msg);
      return { ok: false, error: msg };
    }

    const uniqueIds = Array.from(new Set(dto.shiftIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      const msg = 'Select at least one verified attendance shift to settle payroll.';
      onError?.(msg);
      return { ok: false, error: msg };
    }

    const selected = this.salaryPoolShifts().filter((s) => uniqueIds.includes(s.id));
    if (selected.some((s) => s.isMusterVerified === false)) {
      const msg = 'All selected shifts must have PM VerifiedLocked morning muster before payroll settlement.';
      onError?.(msg);
      return { ok: false, error: msg };
    }

    if (this.useFixturesOnly || !this.http || !this.auth.isAuthenticated()) {
      const payDate = dto.paymentDate || new Date().toISOString().split('T')[0];
      const byMilestone = new Map<string, AccruedPoolShift[]>();
      for (const s of selected) {
        const key = s.milestoneId || 'ms-general';
        byMilestone.set(key, [...(byMilestone.get(key) ?? []), s]);
      }

      const createdExpenses: ContractorExpense[] = [];
      let totalPaidLkr = 0;
      let idx = 0;
      for (const [milestoneId, group] of byMilestone.entries()) {
        const amountLkr = Math.round(group.reduce((sum, s) => sum + s.calculatedWageLkr, 0) * 100) / 100;
        if (amountLkr <= 0) continue;
        idx += 1;
        const exp: ContractorExpense = {
          id: `exp-pay-${Date.now()}-${idx}`,
          projectId: dto.projectId,
          milestoneId,
          category: 'Labor',
          description: `Crew Payroll (${group.length} shifts · ${group[0]?.milestoneTitle || milestoneId})`,
          vendorOrRecipient: `${new Set(group.map((g) => g.workerName)).size} Site Crew`,
          amountLkr,
          date: payDate,
          receiptNumber: dto.notes?.trim() || undefined,
          isPaid: true,
        };
        createdExpenses.push(exp);
        totalPaidLkr += amountLkr;
      }

      const settledSet = new Set(uniqueIds);
      this.expenses.update((list) => [...createdExpenses, ...list]);
      this.salaryPoolShifts.update((list) => list.filter((s) => !settledSet.has(s.id)));
      const response: SettlePayrollResponse = {
        settledShiftIds: uniqueIds,
        expensesCreated: createdExpenses,
        totalPaidLkr,
      };
      onSettled?.(response);
      return { ok: true, data: response };
    }

    this.lastSyncError.set(null);
    this.http
      .post<SettlePayrollResponse>(
        `/v1/contractor/projects/${encodeURIComponent(dto.projectId)}/payroll/settle`,
        {
          shiftIds: uniqueIds,
          paymentMode: dto.paymentMode || 'Cash',
          paymentDate: dto.paymentDate,
          notes: dto.notes?.trim() || undefined,
        },
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          const settledSet = new Set(res?.settledShiftIds ?? uniqueIds);
          this.salaryPoolShifts.update((list) => list.filter((s) => !settledSet.has(s.id)));
          if (Array.isArray(res?.expensesCreated) && res.expensesCreated.length > 0) {
            this.expenses.update((list) => [...res.expensesCreated, ...list]);
          }
          onSettled?.(res);
        },
        error: (err) => {
          const msg = this.extractHttpError(err, 'Failed to settle crew payroll.');
          this.lastSyncError.set(msg);
          onError?.(msg);
        },
      });

    return { ok: true, data: null };
  }

  /**
   * Format claim category labels for presentation
   */
  formatClaimCategory(cat?: ClaimCategory): string {
    switch (cat) {
      case 'LabourDraw':
        return 'Labour Salary Claim';
      case 'MaterialAdvance':
        return 'Material Full Payment';
      case 'MachineryExtra':
        return 'Machinery Extra';
      default:
        return 'Milestone Progress';
    }
  }

  private resolveMilestoneTitle(milestoneId: string): string {
    switch (milestoneId) {
      case 'ms-001':
        return 'Substructure & Foundation Footings';
      case 'ms-002':
        return 'Ground Floor Reinforced Concrete Slabs';
      case 'ms-003':
        return 'First Floor Masonry & Plastering';
      default:
        return 'General Work Stage';
    }
  }

  resetState(): void {
    this.claims.set([]);
    this.expenses.set([]);
    this.salaryPoolShifts.set([]);
    this.receiptCounter = 3;
  }
}
