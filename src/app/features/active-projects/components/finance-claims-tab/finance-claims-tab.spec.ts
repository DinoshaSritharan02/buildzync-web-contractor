import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { MOCK_CONTRACTOR_EXPENSES, MOCK_MILESTONE_CLAIMS } from '../../../../../testing/fixtures/finance.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../../../core/auth/auth.models';
import { FinanceService } from '../../../../shared/services/finance.service';
import { FinanceClaimsTabComponent } from './finance-claims-tab';

describe('FinanceClaimsTabComponent (M6-10)', () => {
  let component: FinanceClaimsTabComponent;
  let fixture: ComponentFixture<FinanceClaimsTabComponent>;
  let financeService: FinanceService;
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

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FinanceClaimsTabComponent],
      providers: [FinanceService, AuthContextService],
    }).compileComponents();

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    fixture = TestBed.createComponent(FinanceClaimsTabComponent);
    component = fixture.componentInstance;
    financeService = TestBed.inject(FinanceService);
    authContext = TestBed.inject(AuthContextService);

    financeService.hydrateForTesting(MOCK_MILESTONE_CLAIMS, MOCK_CONTRACTOR_EXPENSES);
    authContext.setUser(mockPmUser);
    fixture.componentRef.setInput('projectId', 'proj-active-001');
    fixture.detectChanges();
  });

  it('renders top commercial finance command header and 4 KPI cards', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Commercial Finance, Stage Budget Control & Owner Claims');
    expect(el.textContent).toContain('REVISED CONTRACT VALUE');
    expect(el.textContent).toContain('OWNER CASH VERIFIED');
    expect(el.textContent).toContain('ACTUAL COST + ACCRUED');
    expect(el.textContent).toContain('PROJECTED NET MARGIN');
  });

  it('renders payment invariant safeguard banner stating no in-app money transfers', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Payment Invariant:');
    expect(el.textContent).toContain('No automated wallet or in-app money transfer gateway');
  });

  it('renders 4 finance navigation sub-tabs and switches between them', () => {
    expect(component.activeSection()).toBe('stages');

    component.activeSection.set('claims');
    fixture.detectChanges();
    expect(component.activeSection()).toBe('claims');

    component.activeSection.set('history');
    fixture.detectChanges();
    expect(component.activeSection()).toBe('history');

    component.activeSection.set('expenses');
    fixture.detectChanges();
    expect(component.activeSection()).toBe('expenses');
  });

  describe('Sub-Tab 1: Stage Budget & Cost Control', () => {
    it('renders stage summaries with agreed budget cap, burn percentage and breakdown tiles', () => {
      component.activeSection.set('stages');
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Agreed Stage Budget vs Actual Cost Burn');
      expect(el.textContent).toContain('Substructure & Foundation');
      expect(el.textContent).toContain('Materials (PO + Disbursed)');
      expect(el.textContent).toContain('Worker Salaries');
    });
  });

  describe('Sub-Tab 2: Pending Claims & Salary Pool', () => {
    beforeEach(() => {
      component.activeSection.set('claims');
      fixture.detectChanges();
    });

    it('renders accrued salary pool, gates unverified muster shifts, and settles verified crew payroll into stage Labor expenses', () => {
      component.salaryPoolShifts.set([
        { id: 'ps-1', date: '2026-11-20', workerName: 'K. G. Sarath Kumara', trade: 'Steel Fixer', milestoneId: 'ms-002', milestoneTitle: 'Ground Floor Slabs', shiftHours: 8, overtimeHours: 2, calculatedWageLkr: 6875, isMusterVerified: true },
        { id: 'ps-2', date: '2026-11-20', workerName: 'N. M. Gamini Bandara', trade: 'Mason', milestoneId: 'ms-002', milestoneTitle: 'Ground Floor Slabs', shiftHours: 8, calculatedWageLkr: 4800, isMusterVerified: true },
        { id: 'ps-3', date: '2026-11-21', workerName: 'P. Ravindran', trade: 'Carpenter', milestoneId: 'ms-002', milestoneTitle: 'Ground Floor Slabs', shiftHours: 8, calculatedWageLkr: 4900, isMusterVerified: true },
        { id: 'ps-4', date: '2026-11-21', workerName: 'S. Kumara', trade: 'Helper', milestoneId: 'ms-002', milestoneTitle: 'Ground Floor Slabs', shiftHours: 8, calculatedWageLkr: 3200, isMusterVerified: false },
      ]);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Accrued Workforce Salary Pool');
      expect(el.textContent).toContain('Superstructure & Masonry');
      expect(el.querySelector('.pool-table-wrap')).toBeNull();
      expect(el.querySelector('.fin-ms-salary-card')).toBeTruthy();

      const groups = component.milestoneSalaryGroups();
      const msGroup = groups.find((g) => g.milestoneId === 'ms-002');
      expect(msGroup).toBeDefined();
      expect(msGroup?.verifiedAccruedLkr).toBe(16575);
      expect(msGroup?.pendingAccruedLkr).toBe(3200);

      // Select only verified shifts (3 of 4)
      component.selectAllShifts();
      fixture.detectChanges();
      expect(component.selectedPoolShiftIds().length).toBe(3);
      expect(component.selectedSalaryPoolTotal()).toBe(16575);

      const initialExpenses = component.expenses().length;
      component.settleSelectedCrewPayroll();
      fixture.detectChanges();

      expect(component.actionSuccess()).toContain('Crew payroll');
      expect(component.selectedPoolShiftIds().length).toBe(0);
      expect(component.salaryPoolShifts().map((s) => s.id)).toEqual(['ps-4']);
      expect(component.expenses().length).toBe(initialExpenses + 1);
      expect(component.expenses()[0].category).toBe('Labor');
      expect(component.expenses()[0].milestoneId).toBe('ms-002');
      expect(component.expenses()[0].amountLkr).toBe(16575);
    });

    it('settles verified payroll overall for a milestone via settleMilestonePayroll', () => {
      component.salaryPoolShifts.set([
        { id: 'ps-m1', date: '2026-11-22', workerName: 'Worker A', trade: 'Mason', milestoneId: 'ms-002', milestoneTitle: 'Ground Floor Slabs', shiftHours: 8, calculatedWageLkr: 5000, isMusterVerified: true },
        { id: 'ps-m2', date: '2026-11-22', workerName: 'Worker B', trade: 'Helper', milestoneId: 'ms-002', milestoneTitle: 'Ground Floor Slabs', shiftHours: 8, calculatedWageLkr: 3500, isMusterVerified: true },
      ]);
      fixture.detectChanges();

      const msGroup = component.milestoneSalaryGroups().find((g) => g.milestoneId === 'ms-002')!;
      expect(msGroup.verifiedAccruedLkr).toBe(8500);

      component.settleMilestonePayroll(msGroup);
      fixture.detectChanges();

      expect(component.actionSuccess()).toContain('Crew payroll');
      expect(component.salaryPoolShifts().length).toBe(0);
      expect(component.expenses()[0].amountLkr).toBe(8500);
    });

    it('renders claims pipeline with filter pills and active claims', () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Owner Claims Pipeline & PM Bank Verification');
      expect(el.textContent).toContain('Substructure Foundation Progress Claim #1');
    });

    it('filters claims when AwaitingVerification pill is selected', () => {
      component.claimFilter.set('AwaitingVerification');
      fixture.detectChanges();

      const filtered = component.filteredClaims();
      expect(filtered.length).toBeGreaterThan(0);
      expect(
        filtered.every((c) =>
          c.remittances.some((r) => !r.contractorAcknowledged && !r.isDiscrepancy),
        ),
      ).toBe(true);
    });

    it('opens and closes claim composer form', () => {
      expect(component.showCustomClaimForm()).toBe(false);

      component.toggleCustomClaimForm();
      fixture.detectChanges();
      expect(component.showCustomClaimForm()).toBe(true);

      component.toggleCustomClaimForm();
      fixture.detectChanges();
      expect(component.showCustomClaimForm()).toBe(false);
    });

    it('rejects claim submission without title', () => {
      component.showCustomClaimForm.set(true);
      component.claimTitle.set('');
      component.submitNewClaim(false);
      fixture.detectChanges();

      expect(component.claimError()).toContain('Claim Title is required');
    });

    it('submits a new claim and updates claims list', () => {
      component.showCustomClaimForm.set(true);
      component.claimTitle.set('Second Floor Column Reinforcement Progress');
      component.plannedBaseCostLkr.set(1900000);
      component.variationExtraCostLkr.set(0);
      component.unforeseenExtraCostLkr.set(0);

      component.submitNewClaim(false);
      fixture.detectChanges();

      expect(component.actionSuccess()).toContain('submitted to Owner');
      expect(component.showCustomClaimForm()).toBe(false);
    });

    it('opens bank credit verification modal, confirms verification, and issues official receipt', () => {
      const claim = component.claims().find((c) => c.id === 'clm-002')!;
      const rem = claim.remittances[0];

      component.openVerifyModal(claim, rem);
      fixture.detectChanges();

      expect(component.showVerifyModal()).toBe(true);
      expect(component.targetRemittance()?.id).toBe(rem.id);

      component.verifyAmountInput.set(1800000);
      component.verifyBankRefInput.set('HNB-TX-99120');
      component.verifyNoteInput.set('Confirmed in bank statement');

      component.confirmBankCreditVerification();
      fixture.detectChanges();

      expect(component.showVerifyModal()).toBe(false);
      expect(component.actionSuccess()).toContain('Verified incoming bank credit');
      expect(component.actionSuccess()).toContain('Official Receipt');

      const updatedClaim = component.claims().find((c) => c.id === 'clm-002');
      expect(updatedClaim?.status).toBe('PaidAcknowledged');
      expect(updatedClaim?.verifiedAmountLkr).toBe(1800000);
    });

    it('records partial payment and flags discrepancy on short pay', () => {
      const claim = component.claims().find((c) => c.id === 'clm-002')!;
      const rem = claim.remittances[0];

      component.openVerifyModal(claim, rem);
      component.verifyAmountInput.set(1500000); // 1.5M instead of 1.8M

      component.confirmBankCreditVerification();
      fixture.detectChanges();

      expect(component.actionSuccess()).toContain('Recorded partial payment / discrepancy');

      const updatedClaim = component.claims().find((c) => c.id === 'clm-002');
      expect(updatedClaim?.status).toBe('PartiallyPaid');
      expect(updatedClaim?.outstandingBalanceLkr).toBe(300000);
    });

    it('flags payment as disputed with explanatory notes', () => {
      const claim = component.claims().find((c) => c.id === 'clm-002')!;
      const rem = claim.remittances[0];

      component.openDisputeModal(claim, rem);
      fixture.detectChanges();
      expect(component.showDisputeModal()).toBe(true);

      component.disputeNotesInput.set('Unmatched bank deposit reference number');
      component.confirmDispute();
      fixture.detectChanges();

      expect(component.showDisputeModal()).toBe(false);
      expect(component.actionSuccess()).toContain('flagged as Disputed');

      const updatedClaim = component.claims().find((c) => c.id === 'clm-002');
      expect(updatedClaim?.status).toBe('Disputed');
    });

    it('triggers slip preview modal when View Bank Slip is clicked', () => {
      component.previewSlip('Test Slip', 'bank-slip.pdf');
      fixture.detectChanges();

      expect(component.previewItem()).toBeTruthy();
      expect(component.previewItem()?.file).toBe('bank-slip.pdf');

      component.closePreview();
      fixture.detectChanges();
      expect(component.previewItem()).toBeNull();
    });
  });

  describe('Sub-Tab 3: Owner Payment History Ledger', () => {
    it('renders collection progress and chronological receipt ledger table with receipts', () => {
      component.activeSection.set('history');
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Owner Payment Collection Summary');
      expect(el.textContent).toContain('Chronological Owner Receipt Ledger');
      expect(el.textContent).toContain('REC-2026-001');
    });
  });

  describe('Sub-Tab 4: Machinery Rentals & Direct Site Expenses', () => {
    beforeEach(() => {
      component.activeSection.set('expenses');
      fixture.detectChanges();
    });

    it('renders equipment hire tracker and direct expenses table', () => {
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('External Machinery & Equipment Rental Tracker');
      expect(el.textContent).toContain('Direct Project Site Expenses');
    });

    it('logs external machinery rental expense', () => {
      component.rentalDesc.set('Mobile Boom Placer Hire');
      component.rentalVendor.set('Lanka Concrete Machinery');
      component.rentalDays.set(3);
      component.rentalDailyRateLkr.set(40000);

      component.logMachineryRental();
      fixture.detectChanges();

      expect(component.actionSuccess()).toContain('Equipment rental "Mobile Boom Placer Hire"');
    });
  });

  describe('Per-Milestone Open PO Commitment Attribution', () => {
    it('attributes serverOpenPosByMilestone per stage rather than dumping all onto InProgress stage', () => {
      financeService.serverOpenPosCommitmentLkr.set(850000);
      financeService.serverOpenPosByMilestone.set({
        'ms-001': 350000,
        'ms-002': 500000,
      });
      fixture.detectChanges();

      expect(component.openPosCommitmentTotal()).toBe(850000);
      const summaries = component.stageSummaries();
      const ms1 = summaries.find((s) => s.milestoneId === 'ms-001')!;
      const ms2 = summaries.find((s) => s.milestoneId === 'ms-002')!;
      expect(ms1.materialsCommittedPoLkr).toBe(350000);
      expect(ms2.materialsCommittedPoLkr).toBe(500000);

      // Syncing a disbursement delta updates both aggregate and milestone commitment cleanly
      financeService.syncPoCommitmentDelta('proj-active-001', 'ms-001', -350000);
      fixture.detectChanges();

      expect(component.openPosCommitmentTotal()).toBe(500000);
      expect(component.stageSummaries().find((s) => s.milestoneId === 'ms-001')?.materialsCommittedPoLkr).toBe(0);
    });
  });
});
