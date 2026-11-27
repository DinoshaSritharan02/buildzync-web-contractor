import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import {
  ClaimCategory,
  ClaimRemittance,
  ContractorExpense,
  CreateClaimDto,
  EnrichedPaymentRow,
  FinanceOpResult,
  MilestoneClaim,
  RecordPaymentDisputeDto,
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

  private receiptCounter = 3;

  loadProjectFinance(projectId: string): void {
    if (!this.http || !projectId) return;
    this.http
      .get<{ claims: MilestoneClaim[]; expenses: ContractorExpense[] }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/finance`,
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          if (res?.claims) this.claims.set(res.claims);
          if (res?.expenses) this.expenses.set(res.expenses);
        },
        error: () => {
          /* keep current state */
        },
      });
  }

  hydrateForTesting(claims: MilestoneClaim[], expenses: ContractorExpense[] = []): void {
    this.claims.set([...claims]);
    this.expenses.set([...expenses]);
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
    return 14100000; // Baseline agreed contract sum (LKR 14,100,000 for proj-active-001)
  }

  getApprovedAddonsTotal(projectId: string): number {
    // Approved scope variations & owner finish upgrade decisions
    return 300000; // LKR 300,000 lighting & conduit variation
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

    this.claims.update((list) => [newClaim, ...list]);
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

    this.claims.update((list) =>
      list.map((c) => (c.id === claim.id ? updatedClaim : c)),
    );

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

    this.claims.update((list) =>
      list.map((c) => (c.id === claim.id ? updatedClaim : c)),
    );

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

    this.expenses.update((list) => [newExpense, ...list]);
    return { ok: true, data: newExpense };
  }

  /**
   * Format claim category labels for presentation
   */
  formatClaimCategory(cat?: ClaimCategory): string {
    switch (cat) {
      case 'LabourDraw':
        return 'Labour Draw';
      case 'MaterialAdvance':
        return 'Material Advance';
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
    this.receiptCounter = 3;
  }
}
