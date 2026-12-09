import { MOCK_EXTERNAL_VENDORS, MOCK_MATERIAL_RECEIPTS, MOCK_MATERIAL_REQUESTS, MOCK_PURCHASE_ORDERS } from '../../../testing/fixtures/procurement.fixture';
import { TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../core/auth/auth.models';
import { FinanceService } from './finance.service';
import { ProcurementService } from './procurement.service';

describe('ProcurementService (M6-03)', () => {
  let service: ProcurementService;
  let authContext: AuthContextService;
  let financeService: FinanceService;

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
      providers: [ProcurementService, AuthContextService],
    });
    service = TestBed.inject(ProcurementService);
    authContext = TestBed.inject(AuthContextService);
    financeService = TestBed.inject(FinanceService);
    financeService.hydrateForTesting([], []);
    service.hydrateForTesting(MOCK_MATERIAL_REQUESTS, MOCK_PURCHASE_ORDERS, MOCK_MATERIAL_RECEIPTS, MOCK_EXTERNAL_VENDORS);
  });

  describe('Material Requisitions', () => {
    it('allows Site Supervisor to submit a valid material requisition', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.createMaterialRequest({
        projectId: 'proj-active-001',
        materialName: 'Binding Wire 16 Gauge',
        specification: 'GI Binding Wire for rebar tying',
        unit: 'Rolls',
        requestedQty: 10,
        needByDate: '2026-11-30',
      });

      expect(res.ok).toBe(true);
      expect(res.data).toBeDefined();
      expect(res.data?.status).toBe('PendingPM');
      expect(res.data?.materialName).toBe('Binding Wire 16 Gauge');
      expect(service.materialRequests()[0].materialName).toBe('Binding Wire 16 Gauge');
    });

    it('rejects requisition if material name is blank', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.createMaterialRequest({
        projectId: 'proj-active-001',
        materialName: '   ',
        unit: 'Bags',
        requestedQty: 50,
        needByDate: '2026-11-30',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Material name');
    });

    it('rejects requisition if quantity is zero or negative', () => {
      authContext.setUser(mockSupervisorUser);

      const resZero = service.createMaterialRequest({
        projectId: 'proj-active-001',
        materialName: 'Cement Bags',
        unit: 'Bags',
        requestedQty: 0,
        needByDate: '2026-11-30',
      });
      expect(resZero.ok).toBe(false);
      expect(resZero.error).toContain('greater than zero');

      const resNeg = service.createMaterialRequest({
        projectId: 'proj-active-001',
        materialName: 'Cement Bags',
        unit: 'Bags',
        requestedQty: -5,
        needByDate: '2026-11-30',
      });
      expect(resNeg.ok).toBe(false);
      expect(resNeg.error).toContain('greater than zero');
    });

    it('forbids Site Engineer from submitting requisitions (read-only restriction)', () => {
      authContext.setUser(mockEngineerUser);

      const res = service.createMaterialRequest({
        projectId: 'proj-active-001',
        materialName: 'Concrete Admixture',
        unit: 'Liters',
        requestedQty: 25,
        needByDate: '2026-11-30',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Site Engineer is read-only');
    });
  });

  describe('Purchase Order Generation (PM Commercial Authority)', () => {
    it('allows Contractor PM to issue a valid Purchase Order', () => {
      authContext.setUser(mockPmUser);

      const res = service.issuePurchaseOrder({
        projectId: 'proj-active-001',
        materialRequestId: 'req-003',
        vendorId: 'ven-003',
        vendorName: 'Kandy Building Depot',
        materialName: 'River Sand Grade 1 (Washed)',
        unit: 'Cubes',
        orderedQty: 12,
        unitPriceLkr: 18500,
        expectedDeliveryDate: '2026-12-02',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.status).toBe('IssuedExternal');
      expect(res.data?.totalPoLkr).toBe(12 * 18500);
      expect(res.data?.approvedByPmName).toBe(mockPmUser.fullName);

      // Verify linked request status updated to 'Ordered'
      const linkedReq = service.materialRequests().find((r) => r.id === 'req-003');
      expect(linkedReq?.status).toBe('Ordered');
    });

    it('blocks Purchase Order on Standard Raw Material until Full Payment claim is acknowledged', () => {
      authContext.setUser(mockPmUser);

      const res = service.issuePurchaseOrder({
        projectId: 'proj-active-001',
        materialRequestId: 'req-004', // Standard Raw Material with no payment claim yet
        vendorId: 'ven-003',
        vendorName: 'Kandy Building Depot',
        materialName: 'Engineering Red Clay Bricks',
        unit: 'Pieces',
        orderedQty: 5000,
        unitPriceLkr: 45,
        expectedDeliveryDate: '2026-12-05',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Request full payment');
    });

    it('forbids Site Supervisor from issuing Purchase Orders', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.issuePurchaseOrder({
        projectId: 'proj-active-001',
        vendorId: 'ven-001',
        vendorName: 'Tokyo Super Cement Ltd',
        materialName: 'Cement Bags',
        unit: 'Bags',
        orderedQty: 100,
        unitPriceLkr: 2450,
        expectedDeliveryDate: '2026-11-25',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Only Contractor PM');
    });

    it('rejects Purchase Order when unit price or quantity is invalid', () => {
      authContext.setUser(mockPmUser);

      const resZeroPrice = service.issuePurchaseOrder({
        projectId: 'proj-active-001',
        vendorId: 'ven-001',
        vendorName: 'Tokyo Super Cement Ltd',
        materialName: 'Cement',
        unit: 'Bags',
        orderedQty: 100,
        unitPriceLkr: 0,
        expectedDeliveryDate: '2026-11-25',
      });
      expect(resZeroPrice.ok).toBe(false);
      expect(resZeroPrice.error).toContain('Unit price in LKR must be a positive decimal');

      const resZeroQty = service.issuePurchaseOrder({
        projectId: 'proj-active-001',
        vendorId: 'ven-001',
        vendorName: 'Tokyo Super Cement Ltd',
        materialName: 'Cement',
        unit: 'Bags',
        orderedQty: 0,
        unitPriceLkr: 2000,
        expectedDeliveryDate: '2026-11-25',
      });
      expect(resZeroQty.ok).toBe(false);
      expect(resZeroQty.error).toContain('Purchase Order quantity must be greater than zero');
    });
  });

  describe('Gate Goods Receipt (GRN) Physical Attestation', () => {
    it('allows Site Supervisor to attest physical receipt and updates PO status', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.attestGateReceipt({
        poId: 'po-003',
        deliveryNoteNo: 'DN-99412',
        acceptedQty: 5,
        damagedQty: 0,
        rejectedQty: 0,
        photoUrls: ['/assets/images/proof1.webp'],
        notes: 'Partial load of 5 cubes sand delivered in good condition.',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.deliveryNoteNo).toBe('DN-99412');
      expect(res.data?.attestedRole).toBe('SiteSupervisor');
      expect(res.data?.pmDisputed).toBe(false);

      // Verify PO updated to PartiallyDelivered
      const updatedPo = service.purchaseOrders().find((p) => p.id === 'po-003');
      expect(updatedPo?.receivedQty).toBe(5);
      expect(updatedPo?.status).toBe('PartiallyDelivered');
    });

    it('automatically transitions PO to Delivered when ordered quantity is fully met', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.attestGateReceipt({
        poId: 'po-003',
        deliveryNoteNo: 'DN-99415',
        acceptedQty: 10,
        damagedQty: 0,
        rejectedQty: 0,
        photoUrls: ['/assets/images/proof2.webp'],
      });

      expect(res.ok).toBe(true);
      const updatedPo = service.purchaseOrders().find((p) => p.id === 'po-003');
      expect(updatedPo?.status).toBe('Delivered');
    });

    it('flags pmDisputed = true when damaged or rejected goods are recorded', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.attestGateReceipt({
        poId: 'po-003',
        deliveryNoteNo: 'DN-99418',
        acceptedQty: 8,
        damagedQty: 2,
        rejectedQty: 0,
        photoUrls: ['/assets/images/proof-dmg.webp'],
        notes: '2 cubes contaminated with clay clumps.',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.pmDisputed).toBe(true);
    });

    it('enforces Governance Invariant: Contractor PM cannot self-attest gate delivery receipts', () => {
      authContext.setUser(mockPmUser);

      const res = service.attestGateReceipt({
        poId: 'po-003',
        deliveryNoteNo: 'DN-99419',
        acceptedQty: 10,
        photoUrls: ['/assets/images/proof.webp'],
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Mandatory Governance Policy');
      expect(res.error).toContain('Only the physically assigned Site Supervisor can inspect and attest');
    });

    it('rejects gate receipt if delivery note number is missing', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.attestGateReceipt({
        poId: 'po-003',
        deliveryNoteNo: '   ',
        acceptedQty: 10,
        photoUrls: ['/assets/images/proof.webp'],
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('delivery note (docket) number is mandatory');
    });

    it('rejects gate receipt if physical photographic evidence is missing', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.attestGateReceipt({
        poId: 'po-003',
        deliveryNoteNo: 'DN-99420',
        acceptedQty: 10,
        photoUrls: [],
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('photographic evidence');
    });
  });

  describe('Receipt Exception Resolution (PM Action)', () => {
    it('allows Contractor PM to resolve a disputed delivery with audit notes', () => {
      authContext.setUser(mockPmUser);

      const res = service.resolveDiscrepancy({
        receiptId: 'rcp-002',
        resolutionNotes: 'Credit note of LKR 48,000 agreed with Lanwa Steel for damaged 150kg rebar.',
      });

      expect(res.ok).toBe(true);
      expect(res.data?.pmDisputed).toBe(false);
      expect(res.data?.disputeResolutionNotes).toContain('Credit note');
      expect(res.data?.resolvedByName).toBe(mockPmUser.fullName);
    });

    it('forbids Site Supervisor from resolving delivery disputes', () => {
      authContext.setUser(mockSupervisorUser);

      const res = service.resolveDiscrepancy({
        receiptId: 'rcp-002',
        resolutionNotes: 'Attempting to resolve',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Only Contractor PM');
    });

    it('rejects resolution if resolution audit notes are blank', () => {
      authContext.setUser(mockPmUser);

      const res = service.resolveDiscrepancy({
        receiptId: 'rcp-002',
        resolutionNotes: '   ',
      });

      expect(res.ok).toBe(false);
      expect(res.error).toContain('Resolution audit notes are mandatory');
    });
  });

  describe('Finance Commitment Sync & Disbursement Guards', () => {
    it('blocks PO disbursement when a GRN discrepancy is unresolved, then allows after resolve', () => {
      authContext.setUser(mockPmUser);

      // po-002 has receivedQty: 2000 and unresolved dispute rcp-002
      const blocked = service.disbursePurchaseOrder('proj-active-001', 'po-002', {
        paymentMode: 'BankTransfer',
        paymentRef: 'TXN-001',
      });
      expect(blocked.ok).toBe(false);
      expect(blocked.error).toContain('Resolve active gate delivery discrepancies');

      const resolved = service.resolveDiscrepancy({
        receiptId: 'rcp-002',
        resolutionNotes: 'Credit note issued by vendor for 150kg damaged bar.',
      });
      expect(resolved.ok).toBe(true);

      const disbursed = service.disbursePurchaseOrder('proj-active-001', 'po-002', {
        paymentMode: 'BankTransfer',
        paymentRef: 'TXN-002',
      });
      expect(disbursed.ok).toBe(true);
      expect(disbursed.data?.amountLkr).toBe(1120000);
    });

    it('syncs open PO commitment deltas to FinanceService on PO issue and disburse without double-counting', () => {
      authContext.setUser(mockPmUser);
      financeService.serverOpenPosCommitmentLkr.set(0);
      financeService.serverOpenPosByMilestone.set({});

      const issued = service.issuePurchaseOrder({
        projectId: 'proj-active-001',
        milestoneId: 'ms-001',
        vendorId: 'ven-001',
        vendorName: 'Tokyo Super Cement Ltd',
        materialName: 'OPC Cement 50kg',
        specification: 'Grade 42.5N',
        unit: 'Bags',
        orderedQty: 100,
        unitPriceLkr: 2400,
        expectedDeliveryDate: '2026-12-15',
      });
      expect(issued.ok).toBe(true);
      expect(financeService.serverOpenPosCommitmentLkr()).toBe(240000);
      expect(financeService.serverOpenPosByMilestone()['ms-001']).toBe(240000);

      // Supervisor records delivery so PO can be disbursed
      authContext.setUser(mockSupervisorUser);
      const poId = issued.data!.id;
      const grn = service.attestGateReceipt({
        poId,
        deliveryNoteNo: 'DN-7788',
        acceptedQty: 100,
        photoUrls: ['/assets/images/docket.webp'],
      });
      expect(grn.ok).toBe(true);

      // PM disburses PO -> moves from committed open POs into Expenses cleanly (net commitment back to 0)
      authContext.setUser(mockPmUser);
      const disbursed = service.disbursePurchaseOrder('proj-active-001', poId, {
        paymentMode: 'BankTransfer',
        paymentRef: 'TXN-7788',
      });
      expect(disbursed.ok).toBe(true);
      expect(financeService.serverOpenPosCommitmentLkr()).toBe(0);
      expect(financeService.serverOpenPosByMilestone()['ms-001']).toBe(0);
      expect(financeService.expenses().some((e) => e.id === disbursed.data!.id)).toBe(true);
    });

    it('blocks rejecting a requisition that already has a linked Owner decision or advance claim', () => {
      authContext.setUser(mockPmUser);
      service.hydrateForTesting(
        [
          {
            ...MOCK_MATERIAL_REQUESTS[2],
            id: 'req-linked-001',
            linkedDecisionId: 'dec-123',
            status: 'ApprovedForQuote',
          },
        ],
        MOCK_PURCHASE_ORDERS,
        MOCK_MATERIAL_RECEIPTS,
        MOCK_EXTERNAL_VENDORS,
      );

      const res = service.reviewMaterialRequest('proj-active-001', 'req-linked-001', 'Reject', 'No longer needed');
      expect(res.ok).toBe(false);
      expect(res.error).toContain('Owner brand decision or Material Advance claim');
    });
  });
});
