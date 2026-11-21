import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TendersService } from '../../services/tenders.service';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import {
  BidEligibilityStatus,
  ContractorTenderPackage,
  TENDER_DECLINE_REASONS,
  TenderDeclineReasonCode,
  TenderFilterMode,
} from '../../models/tenders.model';
import { formatDateShort, formatLkr, formatLkrCompact } from '../../../../core/formatters';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DocumentPreviewModalComponent } from '../../../../shared/components/document-preview-modal/document-preview-modal';

@Component({
  selector: 'app-tenders-quotations',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DocumentPreviewModalComponent,
  ],
  templateUrl: './tenders-quotations.html',
  styleUrl: './tenders-quotations.scss',
})
export class TendersQuotationsComponent implements OnInit {
  readonly tendersService = inject(TendersService);
  readonly authContext = inject(AuthContextService);
  private readonly route = inject(ActivatedRoute);

  readonly formatDt = formatDateShort;
  readonly formatMoney = formatLkr;
  readonly formatCompact = formatLkrCompact;

  readonly declineOptions = TENDER_DECLINE_REASONS;

  readonly previewDoc = signal<string>('');
  readonly decliningInv = signal<boolean>(false);
  readonly isAccepting = signal<boolean>(false);
  readonly isAcknowledging = signal<boolean>(false);
  readonly isSubmittingDecline = signal<boolean>(false);

  declineReasonCode: TenderDeclineReasonCode = 'CAPACITY_CONSTRAINTS';
  declineExplanation = '';

  readonly selectedTenderId = computed(() => this.tendersService.selectedTenderId());
  readonly selectedTender = computed<ContractorTenderPackage | null>(() =>
    this.tendersService.selectedTender(),
  );

  readonly eligibility = computed<BidEligibilityStatus>(() => {
    const t = this.selectedTender();
    if (!t) {
      return {
        eligible: false,
        code: 'SCOPE_INCOMPLETE',
        title: 'No Tender Selected',
        reason: 'Please select an invitation from the inbox list.',
      };
    }
    return this.tendersService.computeBidEligibility(t);
  });

  readonly lifecycleStage = computed<number>(() => {
    const t = this.selectedTender();
    if (!t) return 1;
    if (t.status === 'Accepted') return 2;
    return 1;
  });

  readonly isDeclineDisabled = computed<boolean>(
    () => !this.declineReasonCode || this.declineExplanation.trim().length < 5,
  );

  ngOnInit(): void {
    // Check route param if tenderId was provided via deep-link
    const paramId = this.route.snapshot.paramMap.get('tenderId');
    if (paramId) {
      this.tendersService.selectTender(paramId);
    }
    this.tendersService.fetchTenders().subscribe();
  }

  selectInvitation(id: string): void {
    this.tendersService.selectTender(id);
    this.decliningInv.set(false);
    this.declineExplanation = '';
    this.declineReasonCode = 'CAPACITY_CONSTRAINTS';
  }

  retryLoad(): void {
    this.tendersService.fetchTenders().subscribe();
  }

  toggleDeclinePanel(): void {
    this.decliningInv.update((d) => !d);
    if (!this.decliningInv()) {
      this.declineExplanation = '';
    }
  }

  submitDecline(tenderId: string): void {
    if (this.isDeclineDisabled()) return;

    this.isSubmittingDecline.set(true);
    this.tendersService
      .declineInvitation(tenderId, {
        reasonCode: this.declineReasonCode,
        explanation: this.declineExplanation,
      })
      .subscribe(() => {
        this.isSubmittingDecline.set(false);
        this.decliningInv.set(false);
        this.declineExplanation = '';
      });
  }

  acknowledgeAddendum(tender: ContractorTenderPackage): void {
    this.isAcknowledging.set(true);
    const addendumId = tender.addendumNotes[0]?.addendumId || `ad_${tender.id}_${tender.scopeVersion}`;
    this.tendersService
      .acknowledgeAddendum(tender.id, {
        addendumId,
        version: tender.scopeVersion,
      })
      .subscribe(() => {
        this.isAcknowledging.set(false);
      });
  }

  acceptInvitation(tenderId: string): void {
    if (!this.eligibility().eligible) return;

    this.isAccepting.set(true);
    this.tendersService.acceptInvitation(tenderId).subscribe(() => {
      this.isAccepting.set(false);
    });
  }

  openDocPreview(docName: string): void {
    this.previewDoc.set(docName);
  }
}
