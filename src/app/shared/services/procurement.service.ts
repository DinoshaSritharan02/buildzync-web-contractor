import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import {
  AttestGateReceiptDto,
  CreateMaterialRequestDto,
  CreateOwnerDecisionDto,
  DisbursePoDto,
  ExternalPurchaseOrder,
  ExternalVendor,
  IssuePurchaseOrderDto,
  MaterialReceipt,
  MaterialRequest,
  OwnerBrandDecision,
  ProcurementOpResult,
  ResolveDiscrepancyDto,
} from '../models/procurement.model';
import { ContractorExpense, MilestoneClaim } from '../models/finance.model';
import { FinanceService } from './finance.service';

@Injectable({
  providedIn: 'root',
})
export class ProcurementService {
  private readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly financeService = inject(FinanceService, { optional: true });

  readonly materialRequests = signal<MaterialRequest[]>([]);
  readonly purchaseOrders = signal<ExternalPurchaseOrder[]>([]);
  readonly materialReceipts = signal<MaterialReceipt[]>([]);
  readonly vendors = signal<ExternalVendor[]>([]);
  readonly decisions = signal<OwnerBrandDecision[]>([]);
  readonly lastError = signal<string | null>(null);
  private useFixturesOnly = false;

  private extractHttpError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const e = err as { error?: { error?: string; detail?: string; message?: string }; message?: string };
      return e.error?.error || e.error?.detail || e.error?.message || e.message || fallback;
    }
    return fallback;
  }

  loadProjectProcurement(projectId: string): void {
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.http
      .get<{
        materialRequests: MaterialRequest[];
        purchaseOrders: ExternalPurchaseOrder[];
        materialReceipts: MaterialReceipt[];
        vendors: ExternalVendor[];
        decisions?: OwnerBrandDecision[];
      }>(`/v1/contractor/projects/${encodeURIComponent(projectId)}/procurement`, {
        withCredentials: true,
      })
      .subscribe({
        next: (res) => {
          this.lastError.set(null);
          const mergeByProject = <T extends { projectId: string }>(prev: T[], incoming: T[]): T[] => [
            ...prev.filter((item) => item.projectId !== projectId),
            ...incoming,
          ];
          if (res?.materialRequests) this.materialRequests.update((prev) => mergeByProject(prev, res.materialRequests));
          if (res?.purchaseOrders) this.purchaseOrders.update((prev) => mergeByProject(prev, res.purchaseOrders));
          if (res?.materialReceipts) this.materialReceipts.update((prev) => mergeByProject(prev, res.materialReceipts));
          if (res?.decisions) this.decisions.update((prev) => mergeByProject(prev, res.decisions!));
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
    this.decisions.set([]);
    this.lastError.set(null);
  }

  getRequestsByProject(projectId: string): MaterialRequest[] {
    return this.materialRequests().filter((r) => r.projectId === projectId);
  }

  getDecisionsByProject(projectId: string): OwnerBrandDecision[] {
    return this.decisions().filter((d) => d.projectId === projectId);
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
      selectionStatus: dto.requiresOwnerSelection ? 'PendingCuration' : 'NotRequired',
    };

    const prevReqs = this.materialRequests();
    this.lastError.set(null);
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
          error: (err) => {
            this.materialRequests.set(prevReqs);
            this.lastError.set(this.extractHttpError(err, 'Failed to submit material requisition.'));
          },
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

    const trimmedVendorName = dto.vendorName?.trim() ?? '';
    if (!trimmedVendorName) {
      return { ok: false, error: 'An approved external vendor must be selected or entered.' };
    }
    const resolvedVendorId =
      dto.vendorId && dto.vendorId !== '__custom__'
        ? dto.vendorId
        : `ven-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const linkedReq = dto.materialRequestId
      ? this.materialRequests().find((r) => r.id === dto.materialRequestId)
      : undefined;
    if (linkedReq) {
      if (
        linkedReq.requiresOwnerSelection &&
        linkedReq.selectionStatus !== 'OwnerSelected' &&
        linkedReq.selectionStatus !== 'OwnerConfirmed'
      ) {
        return {
          ok: false,
          error:
            'Owner brand/specification choice must be confirmed before issuing a Purchase Order for this requisition.',
        };
      }
      const isPaidAck =
        linkedReq.advanceClaimStatus === 'PaidAcknowledged' ||
        linkedReq.advanceClaimStatus === 'Paid';
      if (!linkedReq.requiresOwnerSelection && (!linkedReq.linkedClaimId || !isPaidAck)) {
        return {
          ok: false,
          error:
            'Request full payment from Owner and acknowledge receipt in Finance before issuing a Purchase Order for Standard Raw Material.',
        };
      }
      if (linkedReq.requiresOwnerSelection && linkedReq.linkedClaimId && !isPaidAck) {
        return {
          ok: false,
          error:
            'Acknowledge Owner payment receipt in Finance before issuing a Purchase Order.',
        };
      }
    }

    const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
    const totalPoLkr = Math.round(orderedQty * unitPriceLkr * 100) / 100;

    const resolvedMilestoneId = dto.milestoneId ?? linkedReq?.milestoneId;
    const newPo: ExternalPurchaseOrder = {
      id: `po-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      projectId: dto.projectId,
      materialRequestId: dto.materialRequestId,
      milestoneId: resolvedMilestoneId,
      vendorId: resolvedVendorId,
      vendorName: trimmedVendorName,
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
      paymentStatus: 'PendingDisbursement',
      approvedByPmName: user.fullName,
      createdAt: new Date().toISOString(),
    };

    const prevPos = this.purchaseOrders();
    const prevReqs = this.materialRequests();
    this.lastError.set(null);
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
          milestoneId: resolvedMilestoneId ?? null,
          vendorId: dto.vendorId === '__custom__' ? '' : dto.vendorId,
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
            const persistedVendorId = persisted?.vendorId;
            const persistedVendorName = persisted?.vendorName;
            if (
              persistedVendorId &&
              persistedVendorName &&
              !this.vendors().some((v) => v.id === persistedVendorId)
            ) {
              this.vendors.update((prev) => [
                ...prev,
                { id: persistedVendorId, orgId: user.organisationId, name: persistedVendorName, specialty: 'Materials' },
              ]);
            }
            this.financeService?.syncPoCommitmentDelta(dto.projectId, persisted?.milestoneId ?? resolvedMilestoneId, totalPoLkr);
          },
          error: (err) => {
            this.purchaseOrders.set(prevPos);
            this.materialRequests.set(prevReqs);
            this.lastError.set(this.extractHttpError(err, 'Failed to issue Purchase Order.'));
          },
        });
    } else {
      if (!this.vendors().some((v) => v.id === resolvedVendorId || v.name.trim().toLowerCase() === trimmedVendorName.toLowerCase())) {
        this.vendors.update((prev) => [
          ...prev,
          { id: resolvedVendorId, orgId: user.organisationId, name: trimmedVendorName, specialty: 'Materials' },
        ]);
      }
      this.financeService?.syncPoCommitmentDelta(dto.projectId, resolvedMilestoneId, totalPoLkr);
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

    const prevReceipts = this.materialReceipts();
    const prevPos = this.purchaseOrders();
    const prevReqs = this.materialRequests();
    this.lastError.set(null);

    this.materialReceipts.update((prev) => [receipt, ...prev]);

    this.purchaseOrders.update((prev) =>
      prev.map((p) =>
        p.id === po.id
          ? {
              ...p,
              receivedQty: newTotalAccepted,
              status: nextStatus,
              hasUnresolvedDispute: Boolean(p.hasUnresolvedDispute || isDisputed),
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
          error: (err) => {
            this.materialReceipts.set(prevReceipts);
            this.purchaseOrders.set(prevPos);
            this.materialRequests.set(prevReqs);
            this.lastError.set(this.extractHttpError(err, 'Failed to attest physical gate receipt.'));
          },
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

    const prevReceipts = this.materialReceipts();
    const prevPos = this.purchaseOrders();
    this.lastError.set(null);

    this.materialReceipts.update((prev) =>
      prev.map((r) => (r.id === dto.receiptId ? updatedReceipt : r)),
    );
    const stillHasDisputeForPo = this.materialReceipts().some(
      (r) => r.poId === receipt.poId && Boolean(r.pmDisputed),
    );
    this.purchaseOrders.update((prev) =>
      prev.map((p) => (p.id === receipt.poId ? { ...p, hasUnresolvedDispute: stillHasDisputeForPo } : p)),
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
          error: (err) => {
            this.materialReceipts.set(prevReceipts);
            this.purchaseOrders.set(prevPos);
            this.lastError.set(this.extractHttpError(err, 'Failed to resolve delivery discrepancy.'));
          },
        });
    }

    return { ok: true, data: updatedReceipt };
  }

  /**
   * Contractor PM reviews or rejects a supervisor Material Requisition.
   */
  reviewMaterialRequest(
    projectId: string,
    requestId: string,
    decision: 'ApproveForQuote' | 'Reject',
    notes?: string,
    onSuccess?: (updated: MaterialRequest) => void,
    onError?: (error: string) => void,
  ): ProcurementOpResult<MaterialRequest> {
    const user = this.auth.currentUser();
    if (!user || user.role !== UserRole.ContractorPM) {
      const msg = 'Only Contractor PM can review or reject material requisitions.';
      onError?.(msg);
      return { ok: false, error: msg };
    }
    if (decision === 'Reject' && (!notes || !notes.trim())) {
      const msg = 'A rejection reason is required when declining a requisition.';
      onError?.(msg);
      return { ok: false, error: msg };
    }

    const req = this.materialRequests().find((r) => r.id === requestId && r.projectId === projectId);
    if (!req) {
      const msg = 'Material requisition not found.';
      onError?.(msg);
      return { ok: false, error: msg };
    }
    if (decision === 'Reject') {
      if (req.status === 'Ordered' || req.status === 'Fulfilled') {
        const msg = 'Cannot reject a requisition after a Purchase Order has been issued.';
        onError?.(msg);
        return { ok: false, error: msg };
      }
      if (
        (req.linkedDecisionId && req.selectionStatus !== 'RejectedByOwner') ||
        (req.linkedClaimId && req.advanceClaimStatus !== 'Rejected')
      ) {
        const msg = 'Cannot reject a requisition after an Owner brand decision or Material Advance claim has been linked.';
        onError?.(msg);
        return { ok: false, error: msg };
      }
    }

    const updated: MaterialRequest = {
      ...req,
      status: decision === 'Reject' ? 'Rejected' : 'ApprovedForQuote',
      pmDecisionNotes: notes?.trim() || req.pmDecisionNotes,
    };
    this.materialRequests.update((prev) => prev.map((r) => (r.id === requestId ? updated : r)));

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<MaterialRequest>(
          `/v1/contractor/projects/${encodeURIComponent(projectId)}/procurement/requests/${encodeURIComponent(requestId)}/review`,
          {
            decision,
            rejectionReason: decision === 'Reject' ? notes?.trim() : undefined,
            notes: notes?.trim() || undefined,
          },
          { withCredentials: true },
        )
        .subscribe({
          next: (persisted) => {
            const merged = persisted?.id ? { ...updated, ...persisted } : updated;
            if (persisted?.id) {
              this.materialRequests.update((prev) => prev.map((r) => (r.id === requestId ? merged : r)));
            }
            onSuccess?.(merged);
          },
          error: (err) => {
            this.materialRequests.update((prev) => prev.map((r) => (r.id === requestId ? req : r)));
            const msg = this.extractHttpError(err, 'Failed to update requisition status.');
            this.lastError.set(msg);
            onError?.(msg);
          },
        });
    } else {
      onSuccess?.(updated);
    }
    return { ok: true, data: updated };
  }

  /**
   * Contractor PM curates 2+ Brand/Finish Options and publishes to Project Owner Mobile App.
   */
  createOwnerBrandDecision(
    dto: CreateOwnerDecisionDto,
    onSuccess?: (decision: OwnerBrandDecision) => void,
    onError?: (msg: string) => void,
  ): ProcurementOpResult<OwnerBrandDecision | null> {
    const user = this.auth.currentUser();
    if (!user || user.role !== UserRole.ContractorPM) {
      const msg = 'Only Contractor PM can publish Owner brand selections.';
      onError?.(msg);
      return { ok: false, error: msg };
    }
    if (!dto.title?.trim() || !dto.options || dto.options.length < 2) {
      const msg = 'Provide a title and at least 2 brand/specification options.';
      onError?.(msg);
      return { ok: false, error: msg };
    }
    if (dto.options.some((o) => !o.brand.trim() || !o.optionName.trim())) {
      const msg = 'Every option requires both brand and option name.';
      onError?.(msg);
      return { ok: false, error: msg };
    }

    if (this.useFixturesOnly || !this.http || !this.auth.isAuthenticated()) {
      const localDec: OwnerBrandDecision = {
        id: `dec-${Date.now()}`,
        projectId: dto.projectId,
        decisionCode: `DEC-${Math.floor(100 + Math.random() * 900)}`,
        title: dto.title.trim(),
        description: dto.description?.trim() || '',
        category: dto.category || 'MaterialSpec',
        milestoneId: dto.milestoneId ?? null,
        dueDate: dto.dueDate || new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
        status: 'Pending',
        costImpactLkr: 0,
        createdAt: new Date().toISOString(),
        options: dto.options.map((o, i) => ({
          id: `opt-${Date.now()}-${i}`,
          optionName: o.optionName.trim(),
          brand: o.brand.trim(),
          supplierName: o.supplierName,
          unitCostImpactLkr: Number(o.unitCostImpactLkr) || 0,
          imageUrl: o.imageUrl || '/assets/images/material-sample.jpg',
          description: o.description,
          isRecommended: !!o.isRecommended,
          isSelected: false,
        })),
      };
      this.decisions.update((prev) => [localDec, ...prev]);
      if (dto.materialRequestId) {
        this.materialRequests.update((prev) =>
          prev.map((r) =>
            r.id === dto.materialRequestId
              ? {
                  ...r,
                  requiresOwnerSelection: true,
                  linkedDecisionId: localDec.id,
                  selectionStatus: 'PublishedToOwner',
                }
              : r,
          ),
        );
      }
      onSuccess?.(localDec);
      return { ok: true, data: localDec };
    }

    this.http
      .post<OwnerBrandDecision>(
        `/v1/contractor/projects/${encodeURIComponent(dto.projectId)}/decisions`,
        {
          materialRequestId: dto.materialRequestId || undefined,
          milestoneId: dto.milestoneId || undefined,
          title: dto.title.trim(),
          description: dto.description?.trim() || undefined,
          category: dto.category || 'MaterialSpec',
          dueDate: dto.dueDate || undefined,
          options: dto.options.map((o) => ({
            optionName: o.optionName.trim(),
            brand: o.brand.trim(),
            unitCostImpactLkr: Math.round(Number(o.unitCostImpactLkr) || 0),
            supplierName: o.supplierName?.trim() || undefined,
            imageUrl: o.imageUrl?.trim() || undefined,
            description: o.description?.trim() || undefined,
            isRecommended: !!o.isRecommended,
          })),
        },
        { withCredentials: true },
      )
      .subscribe({
        next: (created) => {
          this.decisions.update((prev) => [created, ...prev]);
          if (dto.materialRequestId) {
            this.materialRequests.update((prev) =>
              prev.map((r) =>
                r.id === dto.materialRequestId
                  ? {
                      ...r,
                      requiresOwnerSelection: true,
                      linkedDecisionId: created.id,
                      selectionStatus: 'PublishedToOwner',
                    }
                  : r,
              ),
            );
          }
          onSuccess?.(created);
        },
        error: (err) => {
          const msg = this.extractHttpError(err, 'Failed to publish Owner brand options.');
          this.lastError.set(msg);
          onError?.(msg);
        },
      });
    return { ok: true, data: null };
  }

  updatePurchaseOrder(
    projectId: string,
    poId: string,
    dto: Omit<IssuePurchaseOrderDto, 'projectId' | 'materialRequestId' | 'milestoneId'>,
  ): ProcurementOpResult<ExternalPurchaseOrder> {
    const user = this.auth.currentUser();
    if (!user || user.role !== UserRole.ContractorPM) {
      return { ok: false, error: 'Only Contractor PM can edit Purchase Orders.' };
    }
    const existing = this.purchaseOrders().find((p) => p.id === poId && p.projectId === projectId);
    if (!existing) {
      return { ok: false, error: 'Purchase Order not found.' };
    }
    if (existing.receivedQty > 0 || existing.status !== 'IssuedExternal' || existing.paymentStatus === 'PaidDisbursed') {
      return { ok: false, error: 'Purchase Order cannot be edited after gate delivery or supplier payment.' };
    }
    if (!dto.materialName?.trim() || dto.orderedQty <= 0 || dto.unitPriceLkr <= 0) {
      return { ok: false, error: 'Material name, ordered quantity > 0, and unit rate > 0 are required.' };
    }

    const newTotal = Math.round(dto.orderedQty * dto.unitPriceLkr * 100) / 100;
    const oldTotal = existing.totalPoLkr;
    const updated: ExternalPurchaseOrder = {
      ...existing,
      vendorId: dto.vendorId,
      vendorName: dto.vendorName.trim(),
      materialName: dto.materialName.trim(),
      selectedSpecification: dto.specification?.trim() || undefined,
      unit: dto.unit?.trim() || existing.unit,
      orderedQty: dto.orderedQty,
      unitPriceLkr: dto.unitPriceLkr,
      totalPoLkr: newTotal,
      expectedDeliveryDate: dto.expectedDeliveryDate || existing.expectedDeliveryDate,
    };

    const prevPos = this.purchaseOrders();
    this.purchaseOrders.update((list) => list.map((p) => (p.id === poId ? updated : p)));
    if (newTotal !== oldTotal) {
      this.financeService?.syncPoCommitmentDelta(projectId, existing.milestoneId, newTotal - oldTotal);
    }

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .patch<ExternalPurchaseOrder>(
          `/v1/contractor/projects/${encodeURIComponent(projectId)}/procurement/purchase-orders/${encodeURIComponent(poId)}`,
          {
            vendorId: dto.vendorId,
            vendorName: dto.vendorName.trim(),
            materialName: dto.materialName.trim(),
            specification: dto.specification?.trim() || undefined,
            unit: dto.unit?.trim() || existing.unit,
            orderedQty: dto.orderedQty,
            unitPriceLkr: dto.unitPriceLkr,
            expectedDeliveryDate: dto.expectedDeliveryDate || existing.expectedDeliveryDate,
          },
          { withCredentials: true },
        )
        .subscribe({
          next: (persisted) => {
            if (persisted?.id) {
              this.purchaseOrders.update((list) => list.map((p) => (p.id === poId ? { ...updated, ...persisted } : p)));
            }
          },
          error: (err) => {
            this.purchaseOrders.set(prevPos);
            if (newTotal !== oldTotal) {
              this.financeService?.syncPoCommitmentDelta(projectId, existing.milestoneId, oldTotal - newTotal);
            }
            this.lastError.set(this.extractHttpError(err, 'Failed to update Purchase Order on server.'));
          },
        });
    }

    return { ok: true, data: updated };
  }

  markRequestAdvanceVerifiedLocal(
    requestId: string,
    actualAmountLkr: number,
    officialReceiptNumber?: string,
  ): void {
    const now = new Date().toISOString();
    const user = this.auth.currentUser();
    this.materialRequests.update((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              advanceClaimStatus: 'PaidAcknowledged',
              advanceRemittance: r.advanceRemittance
                ? {
                    ...r.advanceRemittance,
                    contractorAcknowledged: true,
                    amountAcknowledgedLkr: actualAmountLkr,
                    acknowledgedAt: now,
                    acknowledgedByName: user?.fullName || user?.email || 'Contractor PM',
                    officialReceiptNumber: officialReceiptNumber ?? r.advanceRemittance.officialReceiptNumber,
                  }
                : r.advanceRemittance,
            }
          : r,
      ),
    );
  }

  /**
   * Contractor PM creates a linked MaterialAdvance Claim to Owner for a Requisition.
   */
  requestMaterialAdvance(
    projectId: string,
    requestId: string,
    amountLkr: number,
    title?: string,
    notes?: string,
    onSuccess?: (claim: MilestoneClaim) => void,
    onError?: (msg: string) => void,
  ): ProcurementOpResult {
    const user = this.auth.currentUser();
    if (!user || user.role !== UserRole.ContractorPM) {
      const msg = 'Only Contractor PM can request Material Advance claims from Owner.';
      onError?.(msg);
      return { ok: false, error: msg };
    }
    if (!Number.isFinite(amountLkr) || amountLkr <= 0) {
      const msg = 'Advance amount must be greater than zero LKR.';
      onError?.(msg);
      return { ok: false, error: msg };
    }

    if (this.useFixturesOnly || !this.http || !this.auth.isAuthenticated()) {
      const fakeClaimId = `clm-mat-${Date.now()}`;
      this.materialRequests.update((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: r.status === 'PendingPM' ? 'ApprovedForQuote' : r.status,
                linkedClaimId: fakeClaimId,
                advanceClaimStatus: 'Submitted',
                advanceClaimAmountLkr: Math.round(amountLkr),
              }
            : r,
        ),
      );
      return { ok: true };
    }

    this.http
      .post<MilestoneClaim>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/procurement/requests/${encodeURIComponent(requestId)}/advance-claim`,
        { amountLkr: Math.round(amountLkr), title: title?.trim() || undefined, notes: notes?.trim() || undefined },
        { withCredentials: true },
      )
      .subscribe({
        next: (claim) => {
          this.materialRequests.update((prev) =>
            prev.map((r) =>
              r.id === requestId
                ? {
                    ...r,
                    status: r.status === 'PendingPM' ? 'ApprovedForQuote' : r.status,
                    linkedClaimId: claim.id,
                    advanceClaimStatus: claim.status,
                    advanceClaimAmountLkr: claim.claimAmountLkr ?? Math.round(amountLkr),
                  }
                : r,
            ),
          );
          if (this.financeService) {
            this.financeService.claims.update((prev) => [claim, ...prev]);
          }
          onSuccess?.(claim);
        },
        error: (err) => {
          const msg = this.extractHttpError(err, 'Failed to request Material Advance claim.');
          this.lastError.set(msg);
          onError?.(msg);
        },
      });
    return { ok: true };
  }

  /**
   * Contractor PM disburses vendor payment for a delivered/attested PO into Stage Materials Expense.
   */
  disbursePurchaseOrder(
    projectId: string,
    poId: string,
    dto: DisbursePoDto,
    onSuccess?: (expense: ContractorExpense) => void,
    onError?: (msg: string) => void,
  ): ProcurementOpResult<ContractorExpense> {
    const user = this.auth.currentUser();
    if (!user || user.role !== UserRole.ContractorPM) {
      const msg = 'Only Contractor PM can disburse vendor PO payments.';
      onError?.(msg);
      return { ok: false, error: msg };
    }

    const po = this.purchaseOrders().find((p) => p.id === poId && p.projectId === projectId);
    if (!po) {
      const msg = 'Purchase Order not found.';
      onError?.(msg);
      return { ok: false, error: msg };
    }
    if (po.paymentStatus === 'PaidDisbursed') {
      const msg = 'This Purchase Order has already been disbursed to the vendor.';
      onError?.(msg);
      return { ok: false, error: msg };
    }
    const poReceipts = this.materialReceipts().filter((r) => r.poId === poId);
    if (po.receivedQty <= 0 && poReceipts.length === 0) {
      const msg = 'Site Supervisor must verify and attest at least one Gate Delivery Receipt before vendor disbursement.';
      onError?.(msg);
      return { ok: false, error: msg };
    }
    if (po.hasUnresolvedDispute || poReceipts.some((r) => Boolean(r.pmDisputed))) {
      const msg = 'Resolve active gate delivery discrepancies before disbursing vendor payment.';
      onError?.(msg);
      return { ok: false, error: msg };
    }

    if (this.useFixturesOnly || !this.http || !this.auth.isAuthenticated()) {
      const exp: ContractorExpense = {
        id: `exp-po-${Date.now()}`,
        projectId,
        milestoneId: po.milestoneId,
        category: 'Materials',
        description: `PO ${po.poNumber} Vendor Settlement`,
        vendorOrRecipient: po.vendorName,
        amountLkr: po.totalPoLkr,
        date: new Date().toISOString().slice(0, 10),
        receiptNumber: dto.paymentRef?.trim() || po.poNumber,
        isPaid: true,
      };
      this.purchaseOrders.update((prev) =>
        prev.map((p) =>
          p.id === poId
            ? {
                ...p,
                paymentStatus: 'PaidDisbursed',
                expenseId: exp.id,
                paidAt: new Date().toISOString(),
                status: p.status === 'Delivered' ? 'Closed' : p.status,
              }
            : p,
        ),
      );
      this.financeService?.expenses.update((prev) => [exp, ...prev]);
      this.financeService?.syncPoCommitmentDelta(projectId, po.milestoneId, -po.totalPoLkr);
      onSuccess?.(exp);
      return { ok: true, data: exp };
    }

    this.http
      .post<{ poId: string; status: ExternalPurchaseOrder['status']; paymentStatus: 'PaidDisbursed'; expense: ContractorExpense }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/procurement/purchase-orders/${encodeURIComponent(poId)}/disburse`,
        {
          paymentMode: dto.paymentMode || 'BankTransfer',
          paymentRef: dto.paymentRef?.trim() || undefined,
          notes: dto.notes?.trim() || undefined,
        },
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          this.purchaseOrders.update((prev) =>
            prev.map((p) =>
              p.id === poId
                ? {
                    ...p,
                    status: res.status,
                    paymentStatus: res.paymentStatus,
                    expenseId: res.expense?.id ?? null,
                    paidAt: new Date().toISOString(),
                  }
                : p,
            ),
          );
          if (res?.expense && this.financeService) {
            this.financeService.expenses.update((prev) => [res.expense, ...prev]);
          }
          this.financeService?.syncPoCommitmentDelta(
            projectId,
            res?.expense?.milestoneId ?? po.milestoneId,
            -(res?.expense?.amountLkr ?? po.totalPoLkr),
          );
          if (res?.expense) onSuccess?.(res.expense);
        },
        error: (err) => {
          const msg = this.extractHttpError(err, 'Failed to disburse Purchase Order to stage expenses.');
          this.lastError.set(msg);
          onError?.(msg);
        },
      });
    return { ok: true };
  }
}
