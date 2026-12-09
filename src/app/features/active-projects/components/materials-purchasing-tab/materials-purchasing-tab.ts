import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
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
  readonly rejectReqReason = signal<string>('');

  // Curate Owner Brand Options Modal State
  readonly brandTitle = signal<string>('');
  readonly brandDesc = signal<string>('');
  readonly brandDueDate = signal<string>('');
  readonly brandOptions = signal<CreateBrandDecisionOptionDto[]>([]);

  // Request Material Advance Modal State
  readonly advanceAmountLkr = signal<number>(50000);
  readonly advanceNotes = signal<string>('');

  // Disburse PO Modal State
  readonly disburseTargetPo = signal<ExternalPurchaseOrder | null>(null);
  readonly disbursePayMode = signal<string>('BankTransfer');
  readonly disbursePayRef = signal<string>('');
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

  readonly selectedVendor = computed(() =>
    this.vendors().find((v) => v.id === this.poVendorId()),
  );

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

  canIssuePoForReq(req: MaterialRequest): boolean {
    if (!req.requiresOwnerSelection) return true;
    return req.selectionStatus === 'OwnerSelected' || req.selectionStatus === 'OwnerConfirmed';
  }

  openPoDrawer(req?: MaterialRequest): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
    if (req) {
      if (!this.canIssuePoForReq(req)) {
        this.actionError.set(this.i18n.t('materials.errOwnerSelectionPending'));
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
    const defaultVendor = this.vendors()[0];
    if (defaultVendor) {
      this.poVendorId.set(defaultVendor.id);
    }
    this.poDeliveryDate.set(new Date().toISOString().slice(0, 10));
    this.showPoDrawer.set(true);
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
  }

  confirmRejectReq(): void {
    const req = this.targetReqForAction();
    if (!req) return;
    const res = this.procurementService.reviewMaterialRequest(
      this.projectId(),
      req.id,
      'Reject',
      this.rejectReqReason(),
    );
    if (res.ok) {
      this.actionSuccess.set(this.i18n.t('materials.msgReqRejected', { name: req.materialName }));
      this.closeRejectReq();
    } else {
      this.actionError.set(res.error || this.i18n.t('materials.errReqReject'));
    }
  }

  // --- Curate Owner Brand Options ---
  openBrandCurateModal(req: MaterialRequest): void {
    this.actionError.set(null);
    this.targetReqForAction.set(req);
    this.brandTitle.set(`${req.materialName} (${req.requestedQty} ${req.unit})`);
    this.brandDesc.set(
      req.specification ||
        'Select your preferred brand & specification. Any cost difference above contract baseline is tracked separately as an approved milestone variation.',
    );
    this.brandDueDate.set(req.needByDate || new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
    this.brandOptions.set([
      {
        optionName: 'Standard Contract Spec',
        brand: 'Standard Brand',
        unitCostImpactLkr: 0,
        description: 'Included in agreed milestone baseline budget',
        isRecommended: true,
      },
      {
        optionName: 'Premium Upgrade Brand',
        brand: 'Premium Brand',
        unitCostImpactLkr: 15000,
        description: 'Upgraded finish / brand — adds transparent variation cost',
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
      { optionName: '', brand: '', unitCostImpactLkr: 0, description: '', isRecommended: false },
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

  confirmPublishBrandDecision(): void {
    const req = this.targetReqForAction();
    this.procurementService.createOwnerBrandDecision(
      {
        projectId: this.projectId(),
        materialRequestId: req?.id,
        milestoneId: req?.milestoneId,
        title: this.brandTitle(),
        description: this.brandDesc(),
        category: 'MaterialSpec',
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

  issuePoFromDecision(decision: OwnerBrandDecision): void {
    const linkedReq = this.matRequests().find((r) => r.linkedDecisionId === decision.id);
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

  // --- Request Material Advance ---
  openAdvanceModal(req: MaterialRequest): void {
    this.actionError.set(null);
    this.targetReqForAction.set(req);
    this.advanceAmountLkr.set(50000);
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
      `Material Advance: ${req.materialName}`,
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

  // --- Vendor PO Disbursement ---
  openDisburseModal(po: ExternalPurchaseOrder): void {
    this.actionError.set(null);
    this.disburseTargetPo.set(po);
    this.disbursePayMode.set('BankTransfer');
    this.disbursePayRef.set(po.poNumber);
    this.disburseNotes.set('');
    this.showDisburseModal.set(true);
  }

  closeDisburseModal(): void {
    this.showDisburseModal.set(false);
    this.disburseTargetPo.set(null);
  }

  confirmDisbursePo(): void {
    const po = this.disburseTargetPo();
    if (!po) return;
    this.procurementService.disbursePurchaseOrder(
      this.projectId(),
      po.id,
      {
        paymentMode: this.disbursePayMode(),
        paymentRef: this.disbursePayRef(),
        notes: this.disburseNotes(),
      },
      (exp) => {
        this.actionSuccess.set(
          this.i18n.t('materials.msgPoDisbursed', {
            po: po.poNumber,
            amount: this.formatMoney(exp.amountLkr),
          }),
        );
        this.closeDisburseModal();
      },
      (err) => {
        this.actionError.set(err);
      },
    );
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
