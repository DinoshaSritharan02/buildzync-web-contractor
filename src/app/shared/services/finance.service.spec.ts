import { MOCK_CONTRACTOR_EXPENSES, MOCK_MILESTONE_CLAIMS } from '../../../testing/fixtures/finance.fixture';
import { TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../core/auth/auth.models';
import { FinanceService } from './finance.service';

describe('FinanceService (M6-10)', () => {
  let service: FinanceService;
  let authContext: AuthContextService;

  const mockPmUser: AuthUser = {
    id: 'usr-pm-001',
    email: 'pm@buildzync.lk',
    fullName: 'Kamal Perera (PM)',
    role: UserRole.ContractorPM,
    organisationId: 'org-cont-001',
    organisationName: 'PrimeBuild Construction Ltd',
    assignedProjectIds: ['proj-active-001'],
  };

  const mockSupervisorUser: AuthUser = {
    id: 'usr-sup-001',
    email: 'supervisor@buildzync.lk',
    fullName: 'Sunil Silva (Site Supervisor)',
    role: UserRole.SiteSupervisor,
    organisationId: 'org-cont-001',
    organisationName: 'PrimeBuild Construction Ltd',
    assignedProjectIds: ['proj-active-001'],
  };

  const mockEngineerUser: AuthUser = {
    id: 'usr-eng-001',
    email: 'engineer@buildzync.lk',
    fullName: 'Anura Kumara (Site Engineer)',
    role: UserRole.SiteEngineer,
    organisationId: 'org-cont-001',
    organisationName: 'PrimeBuild Construction Ltd',
    assignedProjectIds: ['proj-active-001'],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [FinanceService, AuthContextService],
    });
    service = TestBed.inject(FinanceService);
    authContext = TestBed.inject(AuthContextService);
    service.hydrateForTesting(MOCK_MILESTONE_CLAIMS, MOCK_CONTRACTOR_EXPENSES);
  });

  describe('Financial Queries and KPI Projections', () => {
    it('returns all claims for the authorized project', () => {
      const claims = service.getClaimsByProject('proj-active-001');
      expect(claims.length).toBeGreaterThan(0);
      expect(claims.every((c) => c.projectId === 'proj-active-001')).toBe(true);
    });

    it('returns all remittances across claims for the project', () => {
      const remittances = service.getRemittancesByProject('proj-active-001');
      expect(remittances.length).toBeGreaterThan(0);
    });

    it('computes Revised Contract Value including baseline and approved addons', () => {
      const baseline = service.getQuotationBaselineTotal('proj-active-001');
      const revised = service.getRevisedContractValue('proj-active-001');
      expect(baseline).toBe(14100000);
      expect(revised).toBeGreaterThan(baseline);
    });

    it('Core Financial Invariant: Only PM-verified bank credits contribute to verified cash', () => {
      const verifiedCash = service.getTotalVerifiedReceived('proj-active-001');
      const inTransit = service.getTotalInTransitPayments('proj-active-001');
      const inTransitCount = service.getInTransitVerificationCount('proj-active-001');

      // clm-001 (3.2M) + clm-003 tranche 1 (1.2M) = 4.4M verified
      expect(verifiedCash).toBe(4400000);

      // Unverified remittances (clm-002: 1.8M + clm-003 tranche 2: 1.3M) = 3.1M in-transit
      expect(inTransit).toBeGreaterThan(0);
      expect(inTransitCount).toBeGreaterThan(0);

      // Verify unverified remittances are NOT counted in verifiedCash
      const remittances = service.getRemittancesByProject('proj-active-001');
      const sumAll = remittances.reduce((s, r) => s + r.amountSentLkr, 0);
      expect(verifiedCash).toBeLessThan(sumAll);
    });

    it('calculates Collection Progress Percentage accurately', () => {
      const pct = service.getCollectionProgressPct('proj-active-001');
      expect(pct).toBeGreaterThan(0);
      expect(pct).toBeLessThanOrEqual(100);
    });
  });

  describe('Claim Creation & Validation (PM Authority Only)', () => {
    beforeEach(() => {
      authContext.setUser(mockPmUser);
    });

    it('allows Contractor PM to issue a valid milestone claim', () => {
      const res = service.createClaim({
        projectId: 'proj-active-001',
        milestoneId: 'ms-003',
        claimCategory: 'MilestoneProgress',
        title: 'First Floor Brickwork Progress Claim',
        plannedBaseCostLkr: 1500000,
        variationExtraCostLkr: 0,
        unforeseenExtraCostLkr: 0,
      });

      expect(res.ok).toBe(true);
      expect(res.data).toBeDefined();
      expect(res.data?.claimAmountLkr).toBe(1500000);
      expect(res.data?.status).toBe('Submitted');
      expect(res.data?.outstandingBalanceLkr).toBe(1500000);
    });

    it('creates claim in Draft state when isDraft is true', () => {
      const res = service.createClaim({
        projectId: 'proj-active-001',
        milestoneId: 'ms-003',
        claimCategory: 'MilestoneProgress',
        title: 'Draft Progress Tranche',
        plannedBaseCostLkr: 800000,
        isDraft: true,
      });

      expect(res.ok).toBe(true);
      expect(res.data?.status).toBe('Draft');
    });

    it('rejects claim with zero or negative total amount', () => {
      const res = service.createClaim({
        projectId: 'proj-active-001',
        milestoneId: 'ms-003',
        claimCategory: 'MilestoneProgress',
        title: 'Invalid Amount Claim',
        plannedBaseCostLkr: 0,
        variationExtraCostLkr: 0,
        unforeseenExtraCostLkr: 0,
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('greater than zero LKR');
    });

    it('rejects claim with empty title', () => {
      const res = service.createClaim({
        projectId: 'proj-active-001',
        milestoneId: 'ms-003',
        claimCategory: 'MilestoneProgress',
        title: '   ',
        plannedBaseCostLkr: 500000,
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Claim title is required');
    });

    it('requires mandatory extra justification when claiming variation or unforeseen costs', () => {
      const res = service.createClaim({
        projectId: 'proj-active-001',
        milestoneId: 'ms-003',
        claimCategory: 'MilestoneProgress',
        title: 'Unforeseen Wall Extra',
        plannedBaseCostLkr: 500000,
        unforeseenExtraCostLkr: 200000,
        extraCostReason: '', // missing
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('justification is required');
    });
  });

  describe('Role-Based Authority Enforcement', () => {
    it('strictly forbids Site Supervisor from creating claims', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.createClaim({
        projectId: 'proj-active-001',
        milestoneId: 'ms-003',
        claimCategory: 'MilestoneProgress',
        title: 'Supervisor Claim Attempt',
        plannedBaseCostLkr: 500000,
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Site Supervisors and Site Engineers are strictly restricted');
    });

    it('strictly forbids Site Engineer from creating claims', () => {
      authContext.setUser(mockEngineerUser);

      const res = service.createClaim({
        projectId: 'proj-active-001',
        milestoneId: 'ms-003',
        claimCategory: 'MilestoneProgress',
        title: 'Engineer Claim Attempt',
        plannedBaseCostLkr: 500000,
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Site Supervisors and Site Engineers are strictly restricted');
    });

    it('strictly forbids Site Supervisor from verifying incoming bank credit', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.verifyBankCredit({
        claimId: 'clm-002',
        remittanceId: 'rem-002',
        actualAmountLkr: 1800000,
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Site Supervisors and Site Engineers are strictly restricted');
    });
  });

  describe('PM Bank Credit Verification & Official Receipt Issuance', () => {
    beforeEach(() => {
      authContext.setUser(mockPmUser);
    });

    it('allows Contractor PM to verify bank credit and issues synthetic official receipt', () => {
      const initialVerified = service.getTotalVerifiedReceived('proj-active-001');

      const res = service.verifyBankCredit({
        claimId: 'clm-002',
        remittanceId: 'rem-002',
        actualAmountLkr: 1800000,
        bankTransactionRef: 'HNB-CR-99881',
        verificationNote: 'Confirmed cleared in Commercial Bank account',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.contractorAcknowledged).toBe(true);
      expect(res.data?.amountAcknowledgedLkr).toBe(1800000);
      expect(res.data?.officialReceiptNumber).toMatch(/^REC-2026-\d{3}$/);

      // Verify claim status updated to PaidAcknowledged
      const updatedClaim = service.claims().find((c) => c.id === 'clm-002');
      expect(updatedClaim?.status).toBe('PaidAcknowledged');
      expect(updatedClaim?.verifiedAmountLkr).toBe(1800000);
      expect(updatedClaim?.outstandingBalanceLkr).toBe(0);

      // Verified cash KPI updated
      expect(service.getTotalVerifiedReceived('proj-active-001')).toBe(initialVerified + 1800000);
    });

    it('rejects verification if actual amount is zero or negative', () => {
      const res = service.verifyBankCredit({
        claimId: 'clm-002',
        remittanceId: 'rem-002',
        actualAmountLkr: 0,
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('greater than zero LKR');
    });

    it('rejects verification if actual amount exceeds the Owner reported remittance', () => {
      const res = service.verifyBankCredit({
        claimId: 'clm-002',
        remittanceId: 'rem-002',
        actualAmountLkr: 2000000, // remittance was 1,800,000
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('cannot exceed the Owner reported transfer');
    });

    it('prevents double-counting by rejecting duplicate verification of the same remittance', () => {
      const res = service.verifyBankCredit({
        claimId: 'clm-001',
        remittanceId: 'rem-001', // already verified in fixtures
        actualAmountLkr: 3200000,
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('already been verified and acknowledged');
    });
  });

  describe('Partial Payment Reconciliation & Multiple Remittances', () => {
    beforeEach(() => {
      authContext.setUser(mockPmUser);
    });

    it('handles multiple remittances on the same claim and updates remaining balance', () => {
      // clm-003: claimed 2.5M. Remittance 3a (1.2M) was already verified in fixtures.
      const claimBefore = service.claims().find((c) => c.id === 'clm-003');
      expect(claimBefore?.verifiedAmountLkr).toBe(1200000);
      expect(claimBefore?.outstandingBalanceLkr).toBe(1300000);
      expect(claimBefore?.status).toBe('PartiallyPaid');

      // Now verify Remittance 3b (1.3M)
      const res = service.verifyBankCredit({
        claimId: 'clm-003',
        remittanceId: 'rem-003b',
        actualAmountLkr: 1300000,
      });

      expect(res.ok).toBe(true);

      const claimAfter = service.claims().find((c) => c.id === 'clm-003');
      expect(claimAfter?.verifiedAmountLkr).toBe(2500000);
      expect(claimAfter?.outstandingBalanceLkr).toBe(0);
      expect(claimAfter?.status).toBe('PaidAcknowledged');
    });

    it('flags discrepancy when actual received credit is short-paid', () => {
      const res = service.verifyBankCredit({
        claimId: 'clm-002',
        remittanceId: 'rem-002',
        actualAmountLkr: 1500000, // Sent 1.8M, cleared 1.5M
        verificationNote: 'Short pay by LKR 300,000 due to bank transfer fee withholding',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.isDiscrepancy).toBe(true);
      expect(res.data?.amountAcknowledgedLkr).toBe(1500000);

      const updatedClaim = service.claims().find((c) => c.id === 'clm-002');
      expect(updatedClaim?.status).toBe('PartiallyPaid');
      expect(updatedClaim?.outstandingBalanceLkr).toBe(300000);
    });
  });

  describe('Payment Discrepancy & Dispute Workflow', () => {
    beforeEach(() => {
      authContext.setUser(mockPmUser);
    });

    it('allows PM to flag a remittance as disputed with explanation notes', () => {
      const res = service.recordPaymentDispute({
        claimId: 'clm-002',
        remittanceId: 'rem-002',
        disputeNotes: 'Bank transaction reference not recognized by accounts department.',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.isDiscrepancy).toBe(true);
      expect(res.data?.disputeNotes).toContain('not recognized');

      const claim = service.claims().find((c) => c.id === 'clm-002');
      expect(claim?.status).toBe('Disputed');
    });

    it('rejects dispute without explanatory notes', () => {
      const res = service.recordPaymentDispute({
        claimId: 'clm-002',
        remittanceId: 'rem-002',
        disputeNotes: '   ',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Discrepancy note is required');
    });
  });

  describe('Machinery Rental Logging', () => {
    it('allows PM to log external machinery hire expense', () => {
      authContext.setUser(mockPmUser);

      const res = service.logMachineryRental(
        'proj-active-001',
        'ms-002',
        'Mobile Crane Hire 25T for Precast Beam Lifting',
        'Colombo Heavy Machinery Co',
        185000,
        'HIRE-2026-09',
      );

      expect(res.ok).toBe(true);
      expect(res.data?.amountLkr).toBe(185000);
      expect(res.data?.category).toBe('Equipment');

      const expenses = service.getExpensesByProject('proj-active-001');
      expect(expenses.some((e) => e.receiptNumber === 'HIRE-2026-09')).toBe(true);
    });
  });
});
