import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import {
  AttestGateReceiptDto,
  CreateMaterialRequestDto,
  ExternalPurchaseOrder,
  ExternalVendor,
  IssuePurchaseOrderDto,
  MaterialReceipt,
  MaterialRequest,
  ProcurementOpResult,
  ResolveDiscrepancyDto,
} from '../models/procurement.model';

@Injectable({
  providedIn: 'root',
})
export class ProcurementService {
  private readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });

  readonly materialRequests = signal<MaterialRequest[]>([]);
  readonly purchaseOrders = signal<ExternalPurchaseOrder[]>([]);
  readonly materialReceipts = signal<MaterialReceipt[]>([]);
  readonly vendors = signal<ExternalVendor[]>([]);
  private useFixturesOnly = false;

  loadProjectProcurement(projectId: string): void {
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.http
      .get<{
        materialRequests: MaterialRequest[];
        purchaseOrders: ExternalPurchaseOrder[];
        materialReceipts: MaterialReceipt[];
        vendors: ExternalVendor[];
      }>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/procurement`, {
        withCredentials: true,
      })
      .subscribe({
        next: (res) => {
          if (res?.materialRequests) this.materialRequests.set(res.materialRequests);
          if (res?.purchaseOrders) this.purchaseOrders.set(res.purchaseOrders);
          if (res?.materialReceipts) this.materialReceipts.set(res.materialReceipts);
          if (res?.vendors) this.vendors.set(res.vendors);
        },
        error: () => {
          /* keep state */
        },
      });
  }

  hydrateForTesting(
    materialRequests: MaterialRequest[],
    purchaseOrders: ExternalPurchaseOrder[],
    materialReceipts: MaterialReceipt[],
    vendors: ExternalVendor[],
  ): void {
    this.useFixturesOnly = true;
    this.materialRequests.set([...materialRequests]);
    this.purchaseOrders.set([...purchaseOrders]);
    this.materialReceipts.set([...materialReceipts]);
    this.vendors.set([...vendors]);
  }

  // Status and counts helpers
  readonly pendingRequestsCount = computed(
    () => this.materialRequests().filter((r) => r.status === 'PendingPM').length,
  );
  readonly disputedReceiptsCount = computed(
    () => this.materialReceipts().filter((r) => r.pmDisputed).length,
  );
  readonly activePurchaseOrdersCount = computed(
    () =>
      this.purchaseOrders().filter(
        (p) => p.status === 'IssuedExternal' || p.status === 'PartiallyDelivered',
      ).length,
  );

  resetState(): void {
    this.materialRequests.set([]);
    this.purchaseOrders.set([]);
    this.materialReceipts.set([]);
    this.vendors.set([]);
  }

  getRequestsByProject(projectId: string): MaterialRequest[] {
    return this.materialRequests().filter((r) => r.projectId === projectId);
  }

  getPurchaseOrdersByProject(projectId: string): ExternalPurchaseOrder[] {
    return this.purchaseOrders().filter((p) => p.projectId === projectId);
  }

  getReceiptsByProject(projectId: string): MaterialReceipt[] {
    return this.materialReceipts().filter((r) => r.projectId === projectId);
  }

  getReceivedQtyForPo(poId: string): number {
    return this.materialReceipts()
      .filter((r) => r.poId === poId)
      .reduce((sum, r) => sum + r.acceptedQty, 0);
  }

  getRemainingQtyForPo(poId: string, orderedQty: number): number {
    const received = this.getReceivedQtyForPo(poId);
    return Math.max(0, orderedQty - received);
  }

  /**
   * Supervisor or PM creates a site material requisition.
   * Gated: Site Engineer is read-only.
   */
  createMaterialRequest(dto: CreateMaterialRequestDto): ProcurementOpResult<MaterialRequest> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role === UserRole.SiteEngineer) {
      return {
        ok: false,
        error: 'Site Engineer is read-only and cannot submit material requisitions.',
      };
    }

    if (!dto.materialName || !dto.materialName.trim()) {
      return { ok: false, error: 'Material name and specification are required.' };
    }

    const requestedQty = Number(dto.requestedQty);
    if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
      return { ok: false, error: 'Requisition quantity must be greater than zero.' };
    }

    const newRequest: MaterialRequest = {
      id: `req-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      projectId: dto.projectId,
      taskId: dto.taskId,
      taskTitle: dto.taskId ? 'Site Requirement' : undefined,
      materialName: dto.materialName.trim(),
      specification: dto.specification?.trim() || 'SLS Standard Construction Grade',
      unit: dto.unit.trim() || 'Units',
      requestedQty,
      needByDate: dto.needByDate || new Date().toISOString().slice(0, 10),
      requestedByUserId: user.id,
      requestedByName: user.fullName,
      status: 'PendingPM',
      createdAt: new Date().toISOString(),
      requiresOwnerSelection: dto.requiresOwnerSelection ?? false,
    };

    this.materialRequests.update((prev) => [newRequest, ...prev]);
    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<MaterialRequest>(`/v1/contractor/projects/${encodeURIComponent(dto.projectId)}/procurement/requests`, {
          materialName: newRequest.materialName,
          specification: newRequest.specification,
          unit: newRequest.unit,
          requestedQty: newRequest.requestedQty,
          needByDate: newRequest.needByDate,
          taskId: dto.taskId ?? null,
          requiresOwnerSelection: dto.requiresOwnerSelection ?? false,
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.materialRequests.update((prev) => prev.map((r) => (r.id === newRequest.id ? { ...newRequest, ...persisted } : r)));
            }
          },
          error: () => undefined,
        });
    }
    return { ok: true, data: newRequest };
  }

  /**
   * Contractor PM Commercial Authority Only: Issue PO to external vendor.
   * Gated: Site Supervisor and Site Engineer are strictly denied.
   */
  issuePurchaseOrder(dto: IssuePurchaseOrderDto): ProcurementOpResult<ExternalPurchaseOrder> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor PM has commercial authority to issue Purchase Orders.',
      };
    }

    const orderedQty = Number(dto.orderedQty);
    if (!Number.isFinite(orderedQty) || orderedQty <= 0) {
      return { ok: false, error: 'Purchase Order quantity must be greater than zero.' };
    }

    const unitPriceLkr = Number(dto.unitPriceLkr);
    if (!Number.isFinite(unitPriceLkr) || unitPriceLkr <= 0) {
      return { ok: false, error: 'Unit price in LKR must be a positive decimal amount.' };
    }

    if (!dto.vendorId || !dto.vendorName.trim()) {
      return { ok: false, error: 'An approved external vendor must be selected.' };
    }

    const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const totalPoLkr = Math.round(orderedQty * unitPriceLkr * 100) / 100;

    const newPo: ExternalPurchaseOrder = {
      id: `po-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      projectId: dto.projectId,
      materialRequestId: dto.materialRequestId,
      vendorId: dto.vendorId,
      vendorName: dto.vendorName.trim(),
      poNumber,
      materialName: dto.materialName.trim(),
      selectedSpecification: dto.specification?.trim(),
      unit: dto.unit.trim() || 'Units',
      orderedQty,
      receivedQty: 0,
      unitPriceLkr,
      totalPoLkr,
      expectedDeliveryDate: dto.expectedDeliveryDate || new Date().toISOString().slice(0, 10),
      status: 'IssuedExternal',
      approvedByPmName: user.fullName,
      createdAt: new Date().toISOString(),
    };

    this.purchaseOrders.update((prev) => [newPo, ...prev]);

    // If linked to a material request, update its status
    if (dto.materialRequestId) {
      this.materialRequests.update((prev) =>
        prev.map((mr) =>
          mr.id === dto.materialRequestId
            ? {
                ...mr,
                status: 'Ordered',
                pmDecisionNotes: `${poNumber} issued to ${dto.vendorName.trim()}.`,
              }
            : mr,
        ),
      );
    }

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<ExternalPurchaseOrder>(`/v1/contractor/projects/${encodeURIComponent(dto.projectId)}/procurement/purchase-orders`, {
          materialRequestId: dto.materialRequestId ?? null,
          vendorId: dto.vendorId,
          vendorName: newPo.vendorName,
          materialName: newPo.materialName,
          specification: newPo.selectedSpecification ?? null,
          unit: newPo.unit,
          orderedQty: newPo.orderedQty,
          unitPriceLkr: newPo.unitPriceLkr,
          expectedDeliveryDate: newPo.expectedDeliveryDate,
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.purchaseOrders.update((prev) => prev.map((p) => (p.id === newPo.id ? { ...newPo, ...persisted } : p)));
            }
          },
          error: () => undefined,
        });
    }

    return { ok: true, data: newPo };
  }

  /**
   * Site Supervisor Gate Attestation: Inspect physical goods delivery.
   * INVARIANT: PM cannot forge or self-attest physical site receipts.
   * Gated: Only Site Supervisor can attest.
   */
  attestGateReceipt(dto: AttestGateReceiptDto): ProcurementOpResult<MaterialReceipt> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role === UserRole.ContractorPM) {
      return {
        ok: false,
        error:
          'Mandatory Governance Policy: Only the physically assigned Site Supervisor can inspect and attest gate goods receipts. PM purchasing authority cannot self-attest.',
      };
    }

    if (user.role === UserRole.SiteEngineer) {
      return {
        ok: false,
        error: 'Site Engineer is read-only and cannot attest gate receipts.',
      };
    }

    const po = this.purchaseOrders().find((p) => p.id === dto.poId);
    if (!po) {
      return { ok: false, error: 'Purchase Order not found.' };
    }

    if (!dto.deliveryNoteNo || !dto.deliveryNoteNo.trim()) {
      return { ok: false, error: 'Physical delivery note (docket) number is mandatory.' };
    }

    const acceptedQty = Number(dto.acceptedQty) || 0;
    const damagedQty = Number(dto.damagedQty) || 0;
    const rejectedQty = Number(dto.rejectedQty) || 0;

    if (acceptedQty + damagedQty + rejectedQty <= 0) {
      return { ok: false, error: 'Enter positive accepted, rejected, or damaged quantities.' };
    }

    if (!dto.photoUrls || dto.photoUrls.length === 0) {
      return {
        ok: false,
        error: 'Physical photographic evidence of delivery docket or arriving material is mandatory.',
      };
    }

    const isDisputed = damagedQty > 0 || rejectedQty > 0;
    const primaryPhoto = dto.photoUrls[0];

    const receipt: MaterialReceipt = {
      id: `rcp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      projectId: po.projectId,
      poId: po.id,
      poNumber: po.poNumber,
      materialName: po.materialName,
      deliveryNoteNo: dto.deliveryNoteNo.trim(),
      receivedDate: new Date().toISOString().slice(0, 10),
      acceptedQty,
      damagedQty,
      rejectedQty,
      photoUrl: primaryPhoto,
      photoUrls: dto.photoUrls,
      notes:
        dto.notes?.trim() ||
        (isDisputed
          ? `Discrepancy: ${damagedQty} damaged, ${rejectedQty} rejected at gate inspection.`
          : 'Gate inspection passed with delivery photo verification.'),
      attestedByUserId: user.id,
      attestedByName: user.fullName,
      attestedRole: 'SiteSupervisor',
      pmDisputed: isDisputed,
    };

    // Calculate updated received quantity on PO
    const currentAccepted = this.getReceivedQtyForPo(po.id);
    const newTotalAccepted = currentAccepted + acceptedQty;
    const nextStatus = newTotalAccepted >= po.orderedQty ? 'Delivered' : 'PartiallyDelivered';

    this.materialReceipts.update((prev) => [receipt, ...prev]);

    this.purchaseOrders.update((prev) =>
      prev.map((p) =>
        p.id === po.id
          ? {
              ...p,
              receivedQty: newTotalAccepted,
              status: nextStatus,
            }
          : p,
      ),
    );

    // If fully delivered, fulfill any linked material requisition
    if (nextStatus === 'Delivered' && po.materialRequestId) {
      this.materialRequests.update((prev) =>
        prev.map((mr) =>
          mr.id === po.materialRequestId ? { ...mr, status: 'Fulfilled' } : mr,
        ),
      );
    }

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<MaterialReceipt>(`/v1/contractor/projects/${encodeURIComponent(po.projectId)}/procurement/receipts`, {
          poId: dto.poId,
          deliveryNoteNo: dto.deliveryNoteNo,
          acceptedQty: dto.acceptedQty,
          damagedQty: dto.damagedQty,
          rejectedQty: dto.rejectedQty ?? 0,
          photoUrls: dto.photoUrls ?? [],
          notes: dto.notes ?? null,
        }, { withCredentials: true })
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.materialReceipts.update((prev) => prev.map((r) => (r.id === receipt.id ? { ...receipt, ...persisted } : r)));
            }
          },
          error: () => undefined,
        });
    }

    return { ok: true, data: receipt };
  }

  /**
   * Contractor PM Exception Resolution: Review disputed receipt, log notes and clear dispute.
   * Gated: Contractor PM Only.
   */
  resolveDiscrepancy(dto: ResolveDiscrepancyDto): ProcurementOpResult<MaterialReceipt> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor PM can review and resolve delivery receipt exceptions.',
      };
    }

    if (!dto.resolutionNotes || !dto.resolutionNotes.trim()) {
      return { ok: false, error: 'Resolution audit notes are mandatory to clear a delivery dispute.' };
    }

    const receipt = this.materialReceipts().find((r) => r.id === dto.receiptId);
    if (!receipt) {
      return { ok: false, error: 'Material receipt record not found.' };
    }

    const updatedReceipt: MaterialReceipt = {
      ...receipt,
      pmDisputed: false,
      disputeResolutionNotes: dto.resolutionNotes.trim(),
      resolvedAt: new Date().toISOString(),
      resolvedByName: user.fullName,
    };

    this.materialReceipts.update((prev) =>
      prev.map((r) => (r.id === dto.receiptId ? updatedReceipt : r)),
    );

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<MaterialReceipt>(
          `/v1/contractor/projects/${encodeURIComponent(receipt.projectId)}/procurement/receipts/${encodeURIComponent(dto.receiptId)}/resolve`,
          { resolutionNotes: dto.resolutionNotes },
          { withCredentials: true },
        )
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.materialReceipts.update((prev) => prev.map((r) => (r.id === dto.receiptId ? { ...updatedReceipt, ...persisted } : r)));
            }
          },
          error: () => undefined,
        });
    }

    return { ok: true, data: updatedReceipt };
  }
}
