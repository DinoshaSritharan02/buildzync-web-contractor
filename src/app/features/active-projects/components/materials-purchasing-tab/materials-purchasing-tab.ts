import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { DocumentPreviewModalComponent } from '../../../../shared/components/document-preview-modal/document-preview-modal';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ClaimRemittance } from '../../../../shared/models/finance.model';
import {
  CreateBrandDecisionOptionDto,
  ExternalPurchaseOrder,
  ExternalVendor,
  MaterialReceipt,
  MaterialRequest,
  OwnerBrandDecision,
} from '../../../../shared/models/procurement.model';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { FinanceService } from '../../../../shared/services/finance.service';
import { ProcurementService } from '../../../../shared/services/procurement.service';

export type MaterialsPipelineStage = 'requests' | 'decisions' | 'pos' | 'receipts';

@Component({
  selector: 'app-materials-purchasing-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent, StatusBadgeComponent, DocumentPreviewModalComponent, TranslatePipe],
  templateUrl: './materials-purchasing-tab.html',
  styleUrls: ['./materials-purchasing-tab.scss'],
})
export class MaterialsPurchasingTabComponent implements OnInit {
  readonly projectId = input.required<string>();
  readonly navigateTab = output<'finance' | 'planning' | 'siteops'>();

  private readonly procurementService = inject(ProcurementService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly financeService = inject(FinanceService, { optional: true });
  private readonly auth = inject(AuthContextService);
  private readonly i18n = inject(I18nService);

  constructor() {
    effect(() => {
      const err = this.procurementService.lastError();
      if (err) {
        this.actionError.set(err);
      }
    });
  }

  ngOnInit(): void {
    this.procurementService.loadProjectProcurement(this.projectId());
    this.financeService?.loadProjectFinance(this.projectId());
  }

  readonly activeFilter = signal<MaterialsPipelineStage>('requests');
  readonly searchQuery = signal<string>('');
  readonly subStatusFilter = signal<string>('ALL');
  readonly showPoDrawer = signal<boolean>(false);
  readonly showResolveModal = signal<boolean>(false);
  readonly showRejectReqModal = signal<boolean>(false);
  readonly showBrandModal = signal<boolean>(false);
  readonly showAdvanceModal = signal<boolean>(false);
  readonly showDisburseModal = signal<boolean>(false);

  readonly selectedReceiptForDispute = signal<MaterialReceipt | null>(null);
  readonly disputeResolutionText = signal<string>('');
  readonly targetReqForAction = signal<MaterialRequest | null>(null);
  readonly targetPoForDisburse = signal<ExternalPurchaseOrder | null>(null);
  readonly rejectReqReason = signal<string>('');

  // Curate Owner Brand Options Modal State
  readonly brandTitle = signal<string>('');
  readonly brandCategory = signal<string>('Finishes');
  readonly brandDesc = signal<string>('');
  readonly brandDueDate = signal<string>('');
  readonly brandOptions = signal<CreateBrandDecisionOptionDto[]>([]);
  readonly brandCategoryOptions = [
    'Tiles',
    'Sanitaryware',
    'Paint & Coatings',
    'Hardware & Fittings',
    'Electrical & Lighting',
    'Doors & Windows',
    'Flooring & Timber',
    'Finishes',
    'MaterialSpec',
  ];

  // Request Full Material Payment Modal State
  readonly advanceAmountLkr = signal<number>(0);
  readonly advanceNotes = signal<string>('');

  // Disburse Supplier PO Modal State
  readonly disburseMode = signal<'BankTransfer' | 'Cheque' | 'Cash'>('BankTransfer');
  readonly disburseRef = signal<string>('');
  readonly disburseNotes = signal<string>('');

  // Inline Acknowledge Payment Receipt Modal & Slip Preview
  readonly showAckPaymentModal = signal<boolean>(false);
  readonly ackTargetReq = signal<MaterialRequest | null>(null);
  readonly ackTargetRemittance = signal<ClaimRemittance | null>(null);
  readonly ackAmountLkr = signal<number>(0);
  readonly ackNoteInput = signal<string>('');
  readonly previewSlipItem = signal<{
    title: string;
    file: string;
    url?: string;
    fileAssetId?: string;
    mimeType?: string;
  } | null>(null);

  readonly actionError = signal<string | null>(null);
  readonly actionSuccess = signal<string | null>(null);

  // PO Drawer Form State
  readonly editingPoId = signal<string | null>(null);
  readonly poTargetReqId = signal<string | null>(null);
  readonly poMilestoneId = signal<string>('');
  readonly poMilestoneTitle = signal<string>('');
  readonly poMaterialName = signal<string>('');
  readonly poSpec = signal<string>('');
  readonly poUnit = signal<string>('Units');
  readonly poQty = signal<number>(100);
  readonly poVendorId = signal<string>('ven-001');
  readonly poCustomVendorName = signal<string>('');
  readonly poUnitPrice = signal<number>(2500);
  readonly poDeliveryDate = signal<string>(new Date().toISOString().slice(0, 10));

  readonly isPm = computed(() => this.auth.isPM());
  readonly isSupervisor = computed(() => this.auth.isSupervisor());

  readonly matRequests = computed(() =>
    this.procurementService.getRequestsByProject(this.projectId()),
  );

  readonly purchaseOrders = computed(() =>
    this.procurementService.getPurchaseOrdersByProject(this.projectId()),
  );

  readonly receipts = computed(() =>
    this.procurementService.getReceiptsByProject(this.projectId()),
  );

  readonly vendors = computed(() => this.procurementService.vendors());

  readonly pendingReqs = computed(
    () => this.matRequests().filter((r) => r.status === 'PendingPM').length,
  );

  readonly ownerDecisions = computed(() =>
    this.procurementService.getDecisionsByProject(this.projectId()),
  );

  readonly confirmedDecisionsCount = computed(
    () =>
      this.ownerDecisions().filter(
        (d) =>
          d.status === 'Selected' ||
          d.status === 'Approved' ||
          d.status === 'Confirmed',
      ).length,
  );

  readonly projectMilestones = computed(() =>
    this.projectsService.getMilestonesForProject(this.projectId()),
  );

  readonly ownerSelectionRequests = computed(() =>
    this.matRequests().filter((r) => r.requiresOwnerSelection || !!r.linkedDecisionId),
  );

  readonly disputedReceipts = computed(
    () => this.receipts().filter((r) => r.pmDisputed).length,
  );

  // Stage-aware Sub-Filters & Search
  readonly actionNeededReqCount = computed(() =>
    this.matRequests().filter(
      (r) => r.status === 'PendingPM' || r.status === 'ApprovedForQuote',
    ).length,
  );

  readonly filteredRequests = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const sub = this.subStatusFilter();
    return this.matRequests().filter((r) => {
      if (sub === 'ActionNeeded' && r.status !== 'PendingPM' && r.status !== 'ApprovedForQuote') {
        return false;
      }
      if (sub === 'ClientChoice' && !r.requiresOwnerSelection) return false;
      if (sub === 'StandardRaw' && r.requiresOwnerSelection) return false;
      if (sub === 'Ordered' && r.status !== 'Ordered' && r.status !== 'Fulfilled') return false;
      if (sub === 'Rejected' && r.status !== 'Rejected') return false;
      if (!q) return true;
      return (
        r.materialName.toLowerCase().includes(q) ||
        (r.specification || '').toLowerCase().includes(q) ||
        (r.taskTitle || '').toLowerCase().includes(q) ||
        (r.milestoneTitle || '').toLowerCase().includes(q) ||
        (r.requestedByName || '').toLowerCase().includes(q)
      );
    });
  });

  readonly filteredDecisions = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const sub = this.subStatusFilter();
    return this.ownerDecisions().filter((d) => {
      if (sub === 'Pending' && d.status !== 'Pending') return false;
      if (sub === 'Confirmed' && d.status !== 'Selected' && d.status !== 'Approved' && d.status !== 'Confirmed') {
        return false;
      }
      if (sub === 'Rejected' && d.status !== 'Rejected') return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.decisionCode.toLowerCase().includes(q) ||
        (d.category || '').toLowerCase().includes(q) ||
        (d.milestoneTitle || '').toLowerCase().includes(q)
      );
    });
  });

  readonly filteredPurchaseOrders = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const sub = this.subStatusFilter();
    return this.purchaseOrders().filter((po) => {
      if (sub === 'Awaiting' && (po.status === 'Delivered' || po.status === 'Closed')) return false;
      if (sub === 'Delivered' && po.status !== 'Delivered' && po.status !== 'Closed') return false;
      if (sub === 'ReadyToPay' && (po.receivedQty <= 0 || po.paymentStatus === 'PaidDisbursed' || this.poHasUnresolvedDispute(po))) {
        return false;
      }
      if (sub === 'Disputed' && !this.poHasUnresolvedDispute(po)) return false;
      if (!q) return true;
      return (
        po.poNumber.toLowerCase().includes(q) ||
        po.materialName.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q) ||
        (po.milestoneTitle || '').toLowerCase().includes(q)
      );
    });
  });

  readonly filteredReceipts = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const sub = this.subStatusFilter();
    return this.receipts().filter((rcp) => {
      if (sub === 'Disputed' && !rcp.pmDisputed) return false;
      if (sub === 'Accepted' && rcp.pmDisputed) return false;
      if (!q) return true;
      return (
        rcp.deliveryNoteNo.toLowerCase().includes(q) ||
        rcp.poNumber.toLowerCase().includes(q) ||
        rcp.materialName.toLowerCase().includes(q) ||
        (rcp.attestedByName || '').toLowerCase().includes(q)
      );
    });
  });

  readonly totalPoCommitmentLkr = computed(() =>
    this.purchaseOrders().reduce((sum, p) => sum + p.totalPoLkr, 0),
  );

  readonly selectedVendor = computed(() => {
    const vendorId = this.poVendorId();
    if (vendorId === '__custom__') {
      const customName = this.poCustomVendorName().trim();
      if (!customName) return undefined;
      return (
        this.vendors().find((v) => v.name.trim().toLowerCase() === customName.toLowerCase()) ?? {
          id: '__custom__',
          name: customName,
          specialty: 'Materials',
        }
      );
    }
    return this.vendors().find((v) => v.id === vendorId);
  });

  readonly livePoTotalLkr = computed(() => {
    const q = Number(this.poQty()) || 0;
    const r = Number(this.poUnitPrice()) || 0;
    return Math.round(q * r * 100) / 100;
  });

  setFilter(filter: MaterialsPipelineStage, subStatus = 'ALL'): void {
    this.activeFilter.set(filter);
    this.subStatusFilter.set(subStatus);
    this.actionError.set(null);
    this.actionSuccess.set(null);
  }

  resetSubFilters(): void {
    this.searchQuery.set('');
    this.subStatusFilter.set('ALL');
  }

  goToFinanceTab(): void {
    this.navigateTab.emit('finance');
  }

  reqStepIndex(req: MaterialRequest): number {
    if (req.status === 'Rejected') return 0;
    if (req.status === 'Ordered' || req.status === 'Fulfilled') return 5;
    if (req.requiresOwnerSelection) {
      if (!req.linkedDecisionId) return 1;
      if (!this.isSelectionConfirmed(req)) return 2;
      if (!req.linkedClaimId) return 3;
      if (!this.isPaymentAcknowledged(req)) return 4;
      return 5;
    }
    if (!req.linkedClaimId) return 1;
    if (!this.isPaymentAcknowledged(req)) return 2;
    return 3;
  }

  reqNextActionText(req: MaterialRequest): string {
    if (req.status === 'Rejected') return 'Declined by Contractor PM';
    if (req.status === 'Ordered' || req.status === 'Fulfilled') {
      return 'Order placed — Track supplier arrival & Gate GRN in Stage 3 / Stage 4';
    }
    if (req.requiresOwnerSelection) {
      if (!req.linkedDecisionId) {
        return 'Next: Publish 2–4 brand options so Owner can choose on Mobile App';
      }
      if (!this.isSelectionConfirmed(req)) {
        return 'Waiting: Owner needs to pick a brand on Mobile before requesting payment';
      }
      if (!req.linkedClaimId) {
        return 'Next: Owner selected brand — Request full payment from Owner';
      }
      if (!this.isPaymentAcknowledged(req)) {
        return 'Next: Confirm Owner payment receipt in Finance before issuing PO';
      }
      return 'Next: Payment settled — Issue Supplier Purchase Order (Stage 3)';
    }
    if (!req.linkedClaimId) {
      return 'Next: Request full material payment from Owner';
    }
    if (!this.isPaymentAcknowledged(req)) {
      return 'Next: Owner pays & PM confirms receipt in Finance tab before PO';
    }
    return 'Next: Payment settled — Issue Supplier Purchase Order (Stage 3)';
  }

  goToDecisionForReq(req: MaterialRequest): void {
    this.setFilter('decisions');
  }

  hasPoDisburseReadyCount = computed(() =>
    this.purchaseOrders().filter(
      (po) => po.receivedQty > 0 && po.paymentStatus !== 'PaidDisbursed' && !this.poHasUnresolvedDispute(po),
    ).length,
  );

  isSelectionConfirmed(req: MaterialRequest): boolean {
    if (req.selectionStatus === 'OwnerSelected' || req.selectionStatus === 'OwnerConfirmed') {
      return true;
    }
    if (req.linkedDecisionId) {
      const dec = this.ownerDecisions().find((d) => d.id === req.linkedDecisionId);
      if (dec && (dec.status === 'Selected' || dec.status === 'Approved' || dec.status === 'Confirmed')) {
        return true;
      }
    }
    return false;
  }

  canRequestPaymentForReq(req: MaterialRequest): boolean {
    if (req.linkedClaimId) return false;
    if (req.requiresOwnerSelection) {
      return this.isSelectionConfirmed(req);
    }
    return true;
  }

  isPaymentAcknowledged(req: MaterialRequest): boolean {
    if (req.advanceRemittance?.contractorAcknowledged) return true;
    const rem = this.getRemittanceForReq(req);
    if (rem?.contractorAcknowledged) return true;
    return req.advanceClaimStatus === 'PaidAcknowledged' || req.advanceClaimStatus === 'Paid';
  }

  getRemittanceForReq(req: MaterialRequest): ClaimRemittance | null {
    if (req.advanceRemittance) return req.advanceRemittance;
    if (!req.linkedClaimId || !this.financeService) return null;
    const claim = this.financeService.getClaimsByProject(this.projectId()).find((c) => c.id === req.linkedClaimId);
    if (!claim || claim.remittances.length === 0) return null;
    return claim.remittances.find((r) => !r.contractorAcknowledged) ?? claim.remittances[0];
  }

  previewPaymentSlip(rem: ClaimRemittance): void {
    this.previewSlipItem.set({
      title: `Payment Receipt (${rem.referenceNumber})`,
      file: rem.receiptFileName || rem.slipFileName || 'owner-payment-receipt.pdf',
      url: rem.slipUrl || '',
      fileAssetId: rem.slipFileAssetId || '',
      mimeType: rem.receiptMimeType || '',
    });
  }

  closeSlipPreview(): void {
    this.previewSlipItem.set(null);
  }

  openAckPaymentModal(req: MaterialRequest, rem: ClaimRemittance): void {
    this.actionError.set(null);
    this.ackTargetReq.set(req);
    this.ackTargetRemittance.set(rem);
    this.ackAmountLkr.set(rem.amountSentLkr);
    this.ackNoteInput.set('');
    this.showAckPaymentModal.set(true);
  }

  closeAckPaymentModal(): void {
    this.showAckPaymentModal.set(false);
    this.ackTargetReq.set(null);
    this.ackTargetRemittance.set(null);
  }

  confirmAckPayment(): void {
    const req = this.ackTargetReq();
    const rem = this.ackTargetRemittance();
    if (!req || !rem || !req.linkedClaimId) return;
    const actual = Number(this.ackAmountLkr()) || 0;
    if (actual <= 0) {
      this.actionError.set('Verified payment amount must be greater than zero LKR.');
      return;
    }
    if (!this.financeService) {
      this.actionError.set('Finance service unavailable.');
      return;
    }
    const res = this.financeService.verifyBankCredit({
      claimId: req.linkedClaimId,
      remittanceId: rem.id,
      actualAmountLkr: actual,
      bankTransactionRef: rem.referenceNumber,
      verificationNote: this.ackNoteInput().trim() || undefined,
      projectIdFallback: this.projectId(),
      amountSentFallbackLkr: rem.amountSentLkr,
    });
    if (!res.ok) {
      this.actionError.set(res.error || 'Failed to acknowledge payment receipt.');
      return;
    }
    this.procurementService.markRequestAdvanceVerifiedLocal(
      req.id,
      actual,
      res.data?.officialReceiptNumber,
    );
    this.procurementService.loadProjectProcurement(this.projectId());
    this.closeAckPaymentModal();
    this.actionSuccess.set(
      `Payment of ${this.formatMoney(actual)} acknowledged for ${req.materialName}. Purchase Order unlocked & Finance Ledger updated.`,
    );
  }

  canIssuePoForReq(req: MaterialRequest): boolean {
    if (!req.requiresOwnerSelection) {
      return Boolean(req.linkedClaimId) && this.isPaymentAcknowledged(req);
    }
    return this.isSelectionConfirmed(req) && (!req.linkedClaimId || this.isPaymentAcknowledged(req));
  }

  getPoBlockHintKey(
    req: MaterialRequest,
  ):
    | 'materials.awaitingPaymentRequestLbl'
    | 'materials.awaitingOwnerPayAndAckLbl'
    | 'materials.awaitingOwnerBrandLbl'
    | null {
    if (!req.requiresOwnerSelection) {
      if (!req.linkedClaimId) return 'materials.awaitingPaymentRequestLbl';
      if (!this.isPaymentAcknowledged(req)) return 'materials.awaitingOwnerPayAndAckLbl';
      return null;
    }
    if (req.linkedDecisionId && !this.isSelectionConfirmed(req)) {
      return 'materials.awaitingOwnerBrandLbl';
    }
    if (req.linkedClaimId && !this.isPaymentAcknowledged(req)) {
      return 'materials.awaitingOwnerPayAndAckLbl';
    }
    return null;
  }

  poHasUnresolvedDispute(po: ExternalPurchaseOrder): boolean {
    return (
      Boolean(po.hasUnresolvedDispute) ||
      this.receipts().some((r) => r.poId === po.id && Boolean(r.pmDisputed))
    );
  }

  readonly poMilestoneLabel = computed(() => {
    const direct = this.poMilestoneTitle().trim();
    if (direct) return direct;
    const msId = this.poMilestoneId();
    if (!msId) return 'Auto-assigned Project Stage';
    return this.projectMilestones().find((m) => m.id === msId)?.title ?? msId;
  });

  openPoDrawer(req?: MaterialRequest): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
    this.editingPoId.set(null);
    if (req) {
      if (!this.canIssuePoForReq(req)) {
        const hintKey = this.getPoBlockHintKey(req) ?? 'materials.errOwnerSelectionPending';
        this.actionError.set(this.i18n.t(hintKey));
        return;
      }
      const resolvedMsId =
        req.milestoneId ||
        this.projectMilestones().find((m) => m.status === 'InProgress')?.id ||
        this.projectMilestones()[0]?.id ||
        '';
      this.poTargetReqId.set(req.id);
      this.poMilestoneId.set(resolvedMsId);
      this.poMilestoneTitle.set(
        req.milestoneTitle ||
          this.projectMilestones().find((m) => m.id === resolvedMsId)?.title ||
          '',
      );
      this.poMaterialName.set(req.materialName);
      this.poSpec.set(
        req.selectedOptionName
          ? `${req.selectedOptionName}${req.specification ? ' · ' + req.specification : ''}`
          : req.specification,
      );
      this.poUnit.set(req.unit);
      this.poQty.set(req.requestedQty);
      this.activeFilter.set('pos');
    } else {
      const activeMs =
        this.projectMilestones().find((m) => m.status === 'InProgress') ??
        this.projectMilestones()[0];
      this.poTargetReqId.set(null);
      this.poMilestoneId.set(activeMs?.id ?? '');
      this.poMilestoneTitle.set(activeMs?.title ?? '');
      this.poMaterialName.set('');
      this.poSpec.set('');
      this.poUnit.set('Units');
      this.poQty.set(50);
    }
    this.poCustomVendorName.set('');
    const defaultVendor = this.vendors()[0];
    if (defaultVendor) {
      this.poVendorId.set(defaultVendor.id);
    } else {
      this.poVendorId.set('__custom__');
    }
    this.poDeliveryDate.set(new Date().toISOString().slice(0, 10));
    this.showPoDrawer.set(true);
  }

  useCustomVendorMode(): void {
    this.poVendorId.set('__custom__');
  }

  useSavedVendorMode(): void {
    const first = this.vendors()[0];
    if (first) {
      this.poVendorId.set(first.id);
      this.poCustomVendorName.set('');
    }
  }

  closePoDrawer(): void {
    this.showPoDrawer.set(false);
    this.editingPoId.set(null);
  }

  canEditPo(po: ExternalPurchaseOrder): boolean {
    return (
      this.isPm() &&
      po.status === 'IssuedExternal' &&
      po.receivedQty === 0 &&
      po.paymentStatus !== 'PaidDisbursed'
    );
  }

  openEditPoDrawer(po: ExternalPurchaseOrder): void {
    if (!this.canEditPo(po)) return;
    this.actionError.set(null);
    this.actionSuccess.set(null);
    this.editingPoId.set(po.id);
    this.poTargetReqId.set(po.materialRequestId ?? null);
    this.poMilestoneId.set(po.milestoneId ?? '');
    this.poMilestoneTitle.set(
      po.milestoneTitle ||
        this.projectMilestones().find((m) => m.id === po.milestoneId)?.title ||
        '',
    );
    this.poMaterialName.set(po.materialName);
    this.poSpec.set(po.selectedSpecification ?? '');
    this.poUnit.set(po.unit);
    this.poQty.set(po.orderedQty);
    this.poUnitPrice.set(po.unitPriceLkr);
    this.poDeliveryDate.set(po.expectedDeliveryDate?.slice(0, 10) || new Date().toISOString().slice(0, 10));
    const savedVendor = this.vendors().find((v) => v.id === po.vendorId || v.name.toLowerCase() === po.vendorName.toLowerCase());
    if (savedVendor) {
      this.poVendorId.set(savedVendor.id);
      this.poCustomVendorName.set('');
    } else {
      this.poVendorId.set('__custom__');
      this.poCustomVendorName.set(po.vendorName);
    }
    this.activeFilter.set('pos');
    this.showPoDrawer.set(true);
  }

  confirmIssuePo(): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);

    const vendor = this.selectedVendor();
    if (!vendor) {
      this.actionError.set(this.i18n.t('materials.errSelectVendor'));
      return;
    }

    const editId = this.editingPoId();
    if (editId) {
      const upd = this.procurementService.updatePurchaseOrder(this.projectId(), editId, {
        vendorId: vendor.id,
        vendorName: vendor.name,
        materialName: this.poMaterialName(),
        specification: this.poSpec(),
        unit: this.poUnit(),
        orderedQty: this.poQty(),
        unitPriceLkr: this.poUnitPrice(),
        expectedDeliveryDate: this.poDeliveryDate(),
      });
      if (upd.ok && upd.data) {
        this.actionSuccess.set(`Purchase Order ${upd.data.poNumber} updated successfully.`);
        this.closePoDrawer();
      } else {
        this.actionError.set(upd.error || 'Failed to update Purchase Order.');
      }
      return;
    }

    const res = this.procurementService.issuePurchaseOrder({
      projectId: this.projectId(),
      materialRequestId: this.poTargetReqId() ?? undefined,
      milestoneId: this.poMilestoneId() || undefined,
      vendorId: vendor.id,
      vendorName: vendor.name,
      materialName: this.poMaterialName(),
      specification: this.poSpec(),
      unit: this.poUnit(),
      orderedQty: this.poQty(),
      unitPriceLkr: this.poUnitPrice(),
      expectedDeliveryDate: this.poDeliveryDate(),
    });

    if (res.ok && res.data) {
      this.actionSuccess.set(
        this.i18n.t('materials.msgPoIssued', {
          po: res.data.poNumber,
          vendor: res.data.vendorName,
        }),
      );
      this.showPoDrawer.set(false);
      this.activeFilter.set('pos');
    } else {
      this.actionError.set(res.error || this.i18n.t('materials.errIssuePo'));
    }
  }

  openResolveDispute(receipt: MaterialReceipt): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
    this.selectedReceiptForDispute.set(receipt);
    this.disputeResolutionText.set(
      receipt.disputeResolutionNotes ||
        this.i18n.t('materials.defaultDisputeRes', { qty: receipt.damagedQty }),
    );
    this.showResolveModal.set(true);
  }

  closeResolveDispute(): void {
    this.showResolveModal.set(false);
    this.selectedReceiptForDispute.set(null);
  }

  confirmResolveDispute(): void {
    const receipt = this.selectedReceiptForDispute();
    if (!receipt) return;

    const res = this.procurementService.resolveDiscrepancy({
      receiptId: receipt.id,
      resolutionNotes: this.disputeResolutionText(),
    });

    if (res.ok) {
      this.actionSuccess.set(
        this.i18n.t('materials.msgDiscrepancyResolved', { docket: receipt.deliveryNoteNo }),
      );
      this.closeResolveDispute();
    } else {
      this.actionError.set(res.error || this.i18n.t('materials.errResolveDiscrepancy'));
    }
  }

  // --- Reject Requisition ---
  openRejectReq(req: MaterialRequest): void {
    this.actionError.set(null);
    this.targetReqForAction.set(req);
    this.rejectReqReason.set('');
    this.showRejectReqModal.set(true);
  }

  closeRejectReq(): void {
    this.showRejectReqModal.set(false);
    this.targetReqForAction.set(null);
    this.actionError.set(null);
  }

  confirmRejectReq(): void {
    const req = this.targetReqForAction();
    if (!req) return;
    this.actionError.set(null);
    this.procurementService.reviewMaterialRequest(
      this.projectId(),
      req.id,
      'Reject',
      this.rejectReqReason(),
      () => {
        this.actionSuccess.set(this.i18n.t('materials.msgReqRejected', { name: req.materialName }));
        this.closeRejectReq();
      },
      (errMsg) => {
        this.actionError.set(errMsg || this.i18n.t('materials.errReqReject'));
      },
    );
  }

  // --- Curate Owner Brand Options ---
  openBrandCurateModal(req: MaterialRequest): void {
    this.actionError.set(null);
    this.targetReqForAction.set(req);
    this.brandTitle.set('');
    this.brandCategory.set('');
    this.brandDesc.set('');
    this.brandDueDate.set('');
    this.brandOptions.set([
      {
        optionName: '',
        brand: '',
        supplierName: '',
        unitCostImpactLkr: undefined as unknown as number,
        description: '',
        imageUrl: '',
        isRecommended: false,
      },
      {
        optionName: '',
        brand: '',
        supplierName: '',
        unitCostImpactLkr: undefined as unknown as number,
        description: '',
        imageUrl: '',
        isRecommended: false,
      },
    ]);
    this.showBrandModal.set(true);
  }

  closeBrandModal(): void {
    this.showBrandModal.set(false);
    this.targetReqForAction.set(null);
  }

  addBrandOption(): void {
    if (this.brandOptions().length >= 4) return;
    this.brandOptions.update((list) => [
      ...list,
      {
        optionName: '',
        brand: '',
        supplierName: '',
        unitCostImpactLkr: undefined as unknown as number,
        description: '',
        imageUrl: '',
        isRecommended: false,
      },
    ]);
  }

  removeBrandOption(index: number): void {
    if (this.brandOptions().length <= 2) return;
    this.brandOptions.update((list) => list.filter((_, i) => i !== index));
  }

  updateBrandOption(index: number, patch: Partial<CreateBrandDecisionOptionDto>): void {
    this.brandOptions.update((list) =>
      list.map((opt, i) => (i === index ? { ...opt, ...patch } : opt)),
    );
  }

  toggleRecommendedOption(index: number): void {
    this.brandOptions.update((list) =>
      list.map((opt, i) => ({
        ...opt,
        isRecommended: i === index ? !opt.isRecommended : false,
      })),
    );
  }

  onBrandOptionPhotoSelected(index: number, ev: Event): void {
    const inputEl = ev.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      this.actionError.set('Please select a PNG, JPG, or WEBP sample photo.');
      inputEl.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.actionError.set('Sample photo must be smaller than 5 MB.');
      inputEl.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (dataUrl) {
        this.updateBrandOption(index, { imageUrl: dataUrl });
      }
    };
    reader.readAsDataURL(file);
    inputEl.value = '';
  }

  removeBrandOptionPhoto(index: number): void {
    this.updateBrandOption(index, { imageUrl: '' });
  }

  isBrandPublishValid(): boolean {
    if (!this.brandTitle().trim()) return false;
    const opts = this.brandOptions();
    if (opts.length < 2) return false;
    return opts.every((o) => Boolean(o.brand.trim()) && Boolean(o.optionName.trim()));
  }

  confirmPublishBrandDecision(): void {
    if (!this.isBrandPublishValid()) {
      this.actionError.set('Enter Selection Title, Brand Name, and Spec / Option Name for every option.');
      return;
    }
    const req = this.targetReqForAction();
    this.procurementService.createOwnerBrandDecision(
      {
        projectId: this.projectId(),
        materialRequestId: req?.id,
        milestoneId: req?.milestoneId,
        title: this.brandTitle(),
        description: this.brandDesc(),
        category: this.brandCategory() || 'Finishes',
        dueDate: this.brandDueDate(),
        options: this.brandOptions().map((o) => ({
          ...o,
          unitCostImpactLkr: Number(o.unitCostImpactLkr) || 0,
        })),
      },
      (created) => {
        this.actionSuccess.set(
          this.i18n.t('materials.msgBrandPublished', { code: created.decisionCode }),
        );
        this.closeBrandModal();
        this.activeFilter.set('decisions');
      },
      (err) => {
        this.actionError.set(err);
      },
    );
  }

  linkedReqForDecision(decision: OwnerBrandDecision): MaterialRequest | undefined {
    return this.matRequests().find((r) => r.linkedDecisionId === decision.id);
  }

  openFullPaymentFromDecision(decision: OwnerBrandDecision): void {
    const linkedReq = this.linkedReqForDecision(decision);
    if (!linkedReq) return;
    this.openAdvanceModal(linkedReq);
  }

  issuePoFromDecision(decision: OwnerBrandDecision): void {
    const linkedReq = this.linkedReqForDecision(decision);
    this.activeFilter.set('pos');
    if (linkedReq) {
      this.openPoDrawer(linkedReq);
    } else {
      this.openPoDrawer();
      this.poMilestoneId.set(decision.milestoneId || '');
      this.poMaterialName.set(decision.title);
      this.poSpec.set(decision.selectedOptionName || decision.title);
    }
  }

  // --- Request Full Material Payment ---
  openAdvanceModal(req: MaterialRequest): void {
    this.actionError.set(null);
    if (!this.canRequestPaymentForReq(req)) {
      this.actionError.set(
        this.i18n.t('materials.awaitingOwnerBrandLbl'),
      );
      return;
    }
    this.targetReqForAction.set(req);
    const linkedPo = this.purchaseOrders().find((p) => p.materialRequestId === req.id);
    this.advanceAmountLkr.set(linkedPo && linkedPo.totalPoLkr > 0 ? linkedPo.totalPoLkr : 0);
    this.advanceNotes.set('');
    this.showAdvanceModal.set(true);
  }

  closeAdvanceModal(): void {
    this.showAdvanceModal.set(false);
    this.targetReqForAction.set(null);
  }

  confirmRequestAdvance(): void {
    const req = this.targetReqForAction();
    if (!req) return;
    this.procurementService.requestMaterialAdvance(
      this.projectId(),
      req.id,
      this.advanceAmountLkr(),
      `Material Full Payment: ${req.materialName}`,
      this.advanceNotes(),
      () => {
        this.actionSuccess.set(
          this.i18n.t('materials.msgAdvanceRequested', {
            amount: this.formatMoney(this.advanceAmountLkr()),
            name: req.materialName,
          }),
        );
        this.closeAdvanceModal();
      },
      (err) => {
        this.actionError.set(err);
      },
    );
  }

  // --- Record Supplier PO Payment (Disburse & Post Expense) ---
  openDisburseModal(po: ExternalPurchaseOrder): void {
    this.actionError.set(null);
    this.targetPoForDisburse.set(po);
    this.disburseMode.set('BankTransfer');
    this.disburseRef.set('');
    this.disburseNotes.set('');
    this.showDisburseModal.set(true);
  }

  closeDisburseModal(): void {
    this.showDisburseModal.set(false);
    this.targetPoForDisburse.set(null);
  }

  confirmDisbursePo(): void {
    const po = this.targetPoForDisburse();
    if (!po) return;
    const res = this.procurementService.disbursePurchaseOrder(
      this.projectId(),
      po.id,
      {
        paymentMode: this.disburseMode(),
        paymentRef: this.disburseRef().trim() || undefined,
        notes: this.disburseNotes().trim() || undefined,
      },
      () => {
        this.actionSuccess.set(
          this.i18n.t('materials.msgPoDisbursed', {
            po: po.poNumber,
            amount: this.formatMoney(po.totalPoLkr),
          }),
        );
        this.closeDisburseModal();
      },
      (err: string) => {
        this.actionError.set(err);
      },
    );
    if (!res.ok && res.error) {
      this.actionError.set(res.error);
    }
  }

  formatMoney(amount: number): string {
    return `LKR ${amount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  formatDate(dateStr: string): string {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  }
}
