import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  CreateBrandDecisionOptionDto,
  ExternalPurchaseOrder,
  ExternalVendor,
  MaterialReceipt,
  MaterialRequest,
  OwnerBrandDecision,
} from '../../../../shared/models/procurement.model';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { ProcurementService } from '../../../../shared/services/procurement.service';

export type MaterialsPipelineStage = 'requests' | 'decisions' | 'pos' | 'receipts';

@Component({
  selector: 'app-materials-purchasing-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent, StatusBadgeComponent, TranslatePipe],
  templateUrl: './materials-purchasing-tab.html',
  styleUrls: ['./materials-purchasing-tab.scss'],
})
export class MaterialsPurchasingTabComponent implements OnInit {
  readonly projectId = input.required<string>();

  private readonly procurementService = inject(ProcurementService);
  private readonly projectsService = inject(ContractorProjectsService);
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
  }

  readonly activeFilter = signal<MaterialsPipelineStage>('requests');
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

  readonly actionError = signal<string | null>(null);
  readonly actionSuccess = signal<string | null>(null);

  // PO Drawer Form State
  readonly poTargetReqId = signal<string | null>(null);
  readonly poMilestoneId = signal<string>('');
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

  setFilter(filter: MaterialsPipelineStage): void {
    this.activeFilter.set(filter);
    this.actionError.set(null);
    this.actionSuccess.set(null);
  }

  isSelectionConfirmed(req: MaterialRequest): boolean {
    return req.selectionStatus === 'OwnerSelected' || req.selectionStatus === 'OwnerConfirmed';
  }

  isPaymentAcknowledged(req: MaterialRequest): boolean {
    return req.advanceClaimStatus === 'PaidAcknowledged' || req.advanceClaimStatus === 'Paid';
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

  openPoDrawer(req?: MaterialRequest): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
    if (req) {
      if (!this.canIssuePoForReq(req)) {
        const hintKey = this.getPoBlockHintKey(req) ?? 'materials.errOwnerSelectionPending';
        this.actionError.set(this.i18n.t(hintKey));
        return;
      }
      this.poTargetReqId.set(req.id);
      this.poMilestoneId.set(req.milestoneId || '');
      this.poMaterialName.set(req.materialName);
      this.poSpec.set(
        req.selectedOptionName
          ? `${req.selectedOptionName}${req.specification ? ' · ' + req.specification : ''}`
          : req.specification,
      );
      this.poUnit.set(req.unit);
      this.poQty.set(req.requestedQty);
    } else {
      this.poTargetReqId.set(null);
      this.poMilestoneId.set(this.projectMilestones().find((m) => m.status === 'InProgress')?.id ?? this.projectMilestones()[0]?.id ?? '');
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
  }

  confirmIssuePo(): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);

    const vendor = this.selectedVendor();
    if (!vendor) {
      this.actionError.set(this.i18n.t('materials.errSelectVendor'));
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
    this.brandTitle.set(`${req.materialName} (${req.requestedQty} ${req.unit})`);
    this.brandCategory.set(req.selectionCategory?.trim() || 'Finishes');
    this.brandDesc.set(
      req.specification ||
        'Select your preferred brand & specification. Any cost difference above contract baseline is tracked separately as an approved milestone variation.',
    );
    this.brandDueDate.set(req.needByDate || new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
    this.brandOptions.set([
      {
        optionName: 'Standard Contract Spec',
        brand: 'Standard Brand',
        supplierName: '',
        unitCostImpactLkr: 0,
        description: 'Included in agreed milestone baseline budget',
        imageUrl: '',
        isRecommended: true,
      },
      {
        optionName: 'Premium Upgrade Brand',
        brand: 'Premium Brand',
        supplierName: '',
        unitCostImpactLkr: 15000,
        description: 'Upgraded finish / brand — adds transparent variation cost',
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
        unitCostImpactLkr: 0,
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
        options: this.brandOptions(),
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
