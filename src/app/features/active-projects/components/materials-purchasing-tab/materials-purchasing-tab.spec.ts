import { MOCK_EXTERNAL_VENDORS, MOCK_MATERIAL_RECEIPTS, MOCK_MATERIAL_REQUESTS, MOCK_PURCHASE_ORDERS } from '../../../../../testing/fixtures/procurement.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../../../core/auth/auth.models';
import { ProcurementService } from '../../../../shared/services/procurement.service';
import { MaterialsPurchasingTabComponent } from './materials-purchasing-tab';

describe('MaterialsPurchasingTabComponent (CON-SCR-020 / M6-03)', () => {
  let component: MaterialsPurchasingTabComponent;
  let fixture: ComponentFixture<MaterialsPurchasingTabComponent>;
  let procurementService: ProcurementService;
  let authContext: AuthContextService;

  const mockPm: AuthUser = {
    id: 'usr-pm-001',
    email: 'pm@buildzync.lk',
    fullName: 'Kamal Perera (PM)',
    role: UserRole.ContractorPM,
    organisationId: 'org-cont-001',
    assignedProjectIds: ['proj-active-001'],
  };

  const mockSupervisor: AuthUser = {
    id: 'usr-sup-001',
    email: 'sup@buildzync.lk',
    fullName: 'Sunil Silva (Site Supervisor)',
    role: UserRole.SiteSupervisor,
    organisationId: 'org-cont-001',
    assignedProjectIds: ['proj-active-001'],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MaterialsPurchasingTabComponent],
      providers: [ProcurementService, AuthContextService],
    }).compileComponents();

    procurementService = TestBed.inject(ProcurementService);
    authContext = TestBed.inject(AuthContextService);
    authContext.setUser(mockPm);
    procurementService.hydrateForTesting(MOCK_MATERIAL_REQUESTS, MOCK_PURCHASE_ORDERS, MOCK_MATERIAL_RECEIPTS, MOCK_EXTERNAL_VENDORS);

    fixture = TestBed.createComponent(MaterialsPurchasingTabComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('projectId', 'proj-active-001');
    fixture.detectChanges();
  });

  it('should create the component and render title and 4 pipeline step cards', () => {
    expect(component).toBeTruthy();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.mat-title')?.textContent).toContain(
      'Materials Procurement & Physical GRN Pipeline',
    );
    const cards = compiled.querySelectorAll('.kpi-card');
    expect(cards.length).toBeGreaterThanOrEqual(4);
    expect(compiled.querySelectorAll('.mat-hero-stat-pill').length).toBe(3);
    expect(compiled.querySelectorAll('.kpi-step-tag').length).toBe(4);
  });

  it('should render 5 KPI summary cards including Damaged/Disputed if discrepancies exist', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    const cards = compiled.querySelectorAll('.kpi-card');
    expect(cards.length).toBeGreaterThanOrEqual(4);
    const disputeCard = compiled.querySelector('.kpi-card--dispute');
    expect(disputeCard).toBeTruthy();
    expect(disputeCard?.textContent).toContain('Damaged / Disputed');
  });

  it('should switch pipeline stage filters when clicking pills', () => {
    expect(component.activeFilter()).toBe('requests');

    component.setFilter('pos');
    fixture.detectChanges();
    expect(component.activeFilter()).toBe('pos');

    component.setFilter('receipts');
    fixture.detectChanges();
    expect(component.activeFilter()).toBe('receipts');
  });

  it('should list field requisitions with status badges in Stage 1', () => {
    component.setFilter('requests');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const items = compiled.querySelectorAll('.mat-item-card');
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(compiled.textContent).toContain('Portland Pozzolana Cement');
  });

  it('should allow PM to open PO drawer for a payment-acknowledged requisition and issue a PO', () => {
    component.setFilter('requests');
    fixture.detectChanges();

    const readyReq = component
      .matRequests()
      .find((r) => component.canIssuePoForReq(r));
    expect(readyReq).toBeDefined();

    component.openPoDrawer(readyReq);
    expect(component.showPoDrawer()).toBe(true);
    expect(component.poMaterialName()).toBe(readyReq!.materialName);

    // Enter valid rates and confirm
    component.poUnitPrice.set(2200);
    component.poQty.set(10);
    component.confirmIssuePo();
    fixture.detectChanges();

    expect(component.showPoDrawer()).toBe(false);
    expect(component.activeFilter()).toBe('pos');
    expect(component.actionSuccess()).toContain('issued successfully');
  });

  it('hides Curate Brand Options on Standard Raw Material and gates Issue PO until full payment is acknowledged', () => {
    procurementService.hydrateForTesting(
      [
        {
          ...MOCK_MATERIAL_REQUESTS[3], // req-004: Standard Raw Material, PendingPM, no claim yet
          id: 'req-std-unpaid',
          requiresOwnerSelection: false,
          linkedClaimId: undefined,
          advanceClaimStatus: undefined,
        },
        {
          ...MOCK_MATERIAL_REQUESTS[3],
          id: 'req-brand-choice',
          requiresOwnerSelection: true,
          linkedDecisionId: undefined,
        },
      ],
      MOCK_PURCHASE_ORDERS,
      MOCK_MATERIAL_RECEIPTS,
      MOCK_EXTERNAL_VENDORS,
    );
    component.setFilter('requests');
    fixture.detectChanges();

    const cards = Array.from(
      fixture.nativeElement.querySelectorAll('.mat-item-card'),
    ) as HTMLElement[];
    expect(cards.length).toBe(2);

    const stdCard = cards[0];
    expect(stdCard.textContent).toContain('Standard Raw Material');
    expect(stdCard.textContent).not.toContain('Curate Brand Options (Owner)');
    expect(stdCard.textContent).toContain('Request Full Payment');
    expect(stdCard.textContent).toContain('Request full payment before issuing PO');

    const issuePoBtn = Array.from(stdCard.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Issue PO for This Requisition'),
    ) as HTMLButtonElement | undefined;
    expect(issuePoBtn?.disabled).toBe(true);

    const brandCard = cards[1];
    expect(brandCard.textContent).toContain('Curate Brand Options (Owner)');
  });

  it('publishes complete Owner Mobile brand selection fields including category, supplier, recommended flag, cost variance, and notes', () => {
    const spy = vi.spyOn(procurementService, 'createOwnerBrandDecision');
    const clientReq = {
      ...MOCK_MATERIAL_REQUESTS[3],
      id: 'req-tile-01',
      materialName: 'Porcelain Floor Tiles',
      requestedQty: 400,
      unit: 'SqFt',
      requiresOwnerSelection: true,
    };

    component.openBrandCurateModal(clientReq);
    fixture.detectChanges();

    expect(component.showBrandModal()).toBe(true);
    component.brandCategory.set('Tiles');
    component.updateBrandOption(0, {
      brand: 'Rocell',
      optionName: 'Matte Slate 600x600mm',
      supplierName: 'Rocell Lanka PLC',
      unitCostImpactLkr: 0,
      description: 'Baseline ceramic grade with 5yr warranty',
    });
    component.toggleRecommendedOption(1);
    component.updateBrandOption(1, {
      brand: 'Lanka Tiles',
      optionName: 'Italian Marble Porcelain',
      supplierName: 'Lanka Walltile Depot',
      unitCostImpactLkr: 24500,
      description: 'Slip-resistant R11 premium finish',
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Finish / Material Category');
    expect(fixture.nativeElement.textContent).toContain('+LKR 24,500 Extra');

    component.confirmPublishBrandDecision();
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'Tiles',
        options: expect.arrayContaining([
          expect.objectContaining({
            brand: 'Rocell',
            supplierName: 'Rocell Lanka PLC',
            isRecommended: false,
          }),
          expect.objectContaining({
            brand: 'Lanka Tiles',
            supplierName: 'Lanka Walltile Depot',
            unitCostImpactLkr: 24500,
            isRecommended: true,
          }),
        ]),
      }),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('should display error if vendor is not selected or price is invalid', () => {
    component.openPoDrawer();
    component.poVendorId.set(''); // Empty vendor
    component.confirmIssuePo();

    expect(component.actionError()).toContain('select an approved external vendor');
  });

  it('opens Reject modal, updates reject reason via DOM textarea input, enables Confirm Rejection, and transitions requisition to Rejected', () => {
    procurementService.hydrateForTesting(
      [
        {
          ...MOCK_MATERIAL_REQUESTS[3],
          id: 'req-reject-dom',
          materialName: 'Tails semnth',
          status: 'PendingPM',
          linkedDecisionId: undefined,
          linkedClaimId: undefined,
        },
      ],
      MOCK_PURCHASE_ORDERS,
      MOCK_MATERIAL_RECEIPTS,
      MOCK_EXTERNAL_VENDORS,
    );
    component.setFilter('requests');
    fixture.detectChanges();

    const rejectBtn = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Reject',
    ) as HTMLButtonElement | undefined;
    expect(rejectBtn).toBeDefined();
    rejectBtn!.click();
    fixture.detectChanges();

    expect(component.showRejectReqModal()).toBe(true);
    const modal = fixture.nativeElement.querySelector('.bz-modal-card') as HTMLElement;
    const confirmBtn = Array.from(modal.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Rejection'),
    ) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    const textarea = modal.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'Incorrect grade requested for foundation batch';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.rejectReqReason()).toBe('Incorrect grade requested for foundation batch');
    expect(confirmBtn.disabled).toBe(false);

    confirmBtn.click();
    fixture.detectChanges();

    expect(component.showRejectReqModal()).toBe(false);
    const updated = component.matRequests().find((r) => r.id === 'req-reject-dom');
    expect(updated?.status).toBe('Rejected');
    expect(updated?.pmDecisionNotes).toBe('Incorrect grade requested for foundation batch');
    const card = fixture.nativeElement.querySelector('.mat-item-card.is-rejected') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Rejected Reason:');
  });

  it('should display purchase orders and total commercial cost for PM', () => {
    component.setFilter('pos');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.po-price')).toBeTruthy();
    expect(compiled.textContent).toContain('PO-2026-104');
  });

  it('must redact commercial pricing and PO button if viewed by non-PM', () => {
    authContext.setUser(mockSupervisor);
    fixture.detectChanges();

    component.setFilter('pos');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Pricing Redacted (PM Only)');
    // PM-only manual order button must NOT exist for supervisor
    expect(compiled.textContent).not.toContain('Record Manual Order Placed');
  });

  it('should display gate receipts and allow PM to resolve disputed delivery', () => {
    component.setFilter('receipts');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('DN-90114');
    expect(compiled.textContent).toContain('Disputed');

    const disputedReceipt = component
      .receipts()
      .find((r) => r.pmDisputed);
    expect(disputedReceipt).toBeDefined();

    component.openResolveDispute(disputedReceipt!);
    expect(component.showResolveModal()).toBe(true);

    component.disputeResolutionText.set('Vendor issued credit note for damaged goods.');
    component.confirmResolveDispute();
    fixture.detectChanges();

    expect(component.showResolveModal()).toBe(false);
    expect(component.actionSuccess()).toContain('marked resolved');
  });

  it('hides Reject button on requisitions linked to an Owner brand decision or Material Advance claim', () => {
    procurementService.hydrateForTesting(
      [
        {
          ...MOCK_MATERIAL_REQUESTS[2],
          id: 'req-plain',
          linkedDecisionId: undefined,
          linkedClaimId: undefined,
        },
        {
          ...MOCK_MATERIAL_REQUESTS[3],
          id: 'req-linked',
          linkedDecisionId: 'dec-001',
        },
      ],
      MOCK_PURCHASE_ORDERS,
      MOCK_MATERIAL_RECEIPTS,
      MOCK_EXTERNAL_VENDORS,
    );
    component.setFilter('requests');
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const rejectButtons = Array.from(compiled.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Reject'),
    );
    expect(rejectButtons.length).toBe(1);
  });

  it('shows unresolved GRN discrepancy warning pill on PO cards and omits Disburse & Post Expense button', () => {
    component.setFilter('pos');
    fixture.detectChanges();

    const po2 = component.purchaseOrders().find((p) => p.id === 'po-002')!;
    expect(component.poHasUnresolvedDispute(po2)).toBe(true);

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('GRN Discrepancy Unresolved');
    expect(compiled.textContent).not.toContain('Disburse & Post Expense');

    // Resolve discrepancy and verify warning pill clears
    procurementService.resolveDiscrepancy({
      receiptId: 'rcp-002',
      resolutionNotes: 'Credit note confirmed by supplier.',
    });
    fixture.detectChanges();

    expect(component.poHasUnresolvedDispute(component.purchaseOrders().find((p) => p.id === 'po-002')!)).toBe(false);
    expect(compiled.textContent).not.toContain('GRN Discrepancy Unresolved');
  });

  it('allows typing a custom external vendor when saved vendors list is empty or in custom mode', () => {
    procurementService.hydrateForTesting(MOCK_MATERIAL_REQUESTS, [], [], []);
    component.setFilter('pos');
    component.openPoDrawer();
    fixture.detectChanges();

    expect(component.poVendorId()).toBe('__custom__');
    const input = fixture.nativeElement.querySelector('input[placeholder*="Type supplier / vendor name"]') as HTMLInputElement;
    expect(input).toBeTruthy();

    component.poMaterialName.set('Coarse Sand');
    component.poCustomVendorName.set('Kandy Quarry Traders');
    component.poUnitPrice.set(18000);
    component.poQty.set(4);
    component.confirmIssuePo();
    fixture.detectChanges();

    expect(component.showPoDrawer()).toBe(false);
    expect(component.actionSuccess()).toContain('Kandy Quarry Traders');
    expect(component.vendors().some((v) => v.name === 'Kandy Quarry Traders')).toBe(true);
  });
});
