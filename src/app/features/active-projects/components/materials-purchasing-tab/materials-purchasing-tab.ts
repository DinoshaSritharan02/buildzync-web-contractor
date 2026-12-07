import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  ExternalPurchaseOrder,
  ExternalVendor,
  MaterialReceipt,
  MaterialRequest,
} from '../../../../shared/models/procurement.model';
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
  private readonly auth = inject(AuthContextService);
  private readonly i18n = inject(I18nService);

  ngOnInit(): void {
    this.procurementService.loadProjectProcurement(this.projectId());
  }

  readonly activeFilter = signal<MaterialsPipelineStage>('requests');
  readonly showPoDrawer = signal<boolean>(false);
  readonly showResolveModal = signal<boolean>(false);
  readonly selectedReceiptForDispute = signal<MaterialReceipt | null>(null);
  readonly disputeResolutionText = signal<string>('');
  readonly actionError = signal<string | null>(null);
  readonly actionSuccess = signal<string | null>(null);

  // PO Drawer Form State
  readonly poTargetReqId = signal<string | null>(null);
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

  openPoDrawer(req?: MaterialRequest): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);
    if (req) {
      this.poTargetReqId.set(req.id);
      this.poMaterialName.set(req.materialName);
      this.poSpec.set(req.specification);
      this.poUnit.set(req.unit);
      this.poQty.set(req.requestedQty);
    } else {
      this.poTargetReqId.set(null);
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
