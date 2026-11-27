import { MOCK_EXTERNAL_VENDORS, MOCK_MATERIAL_RECEIPTS, MOCK_MATERIAL_REQUESTS, MOCK_PURCHASE_ORDERS } from '../../../testing/fixtures/procurement.fixture';
import { TestBed } from '@angular/core/testing';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { AuthUser, UserRole } from '../../core/auth/auth.models';
import { ProcurementService } from './procurement.service';

describe('ProcurementService (M6-03)', () => {
  let service: ProcurementService;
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
      providers: [ProcurementService, AuthContextService],
    });
    service = TestBed.inject(ProcurementService);
    authContext = TestBed.inject(AuthContextService);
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
});
