import { Component, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  AgreementDetailResponse,
  AgreementActivationReceipt,
  ServerConflictAuditReceipt,
  LocalValidationDiagnostic,
  ChangedVersionAuditReceipt,
} from '../../models/agreements.model';
import { formatLkr } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-agreement-review-card',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, BzIconComponent, StatusBadgeComponent, TranslatePipe],
  templateUrl: './agreement-review-card.html',
  styleUrl: './agreement-review-card.scss',
})
export class AgreementReviewCardComponent {
  readonly agreement = input.required<AgreementDetailResponse>();
  readonly isStale = input<boolean>(false);
  readonly reviewedVersion = input<number>(1);
  readonly canConfirm = input<boolean>(true);
  readonly isSubmittingConfirm = input<boolean>(false);
  readonly isSubmittingReturn = input<boolean>(false);
  readonly lastConfirmationReceipt = input<AgreementActivationReceipt | null>(null);
  readonly lastLocalDiagnostic = input<LocalValidationDiagnostic | null>(null);
  readonly lastServerRejection = input<ServerConflictAuditReceipt | null>(null);
  readonly lastRejectionReceipt = input<ChangedVersionAuditReceipt | null>(null); // compatibility
  readonly errorMsg = input<string | null>(null);
  readonly successMsg = input<string | null>(null);

  readonly inspectDocument = output<string>();
  readonly openConfirmModal = output<void>();
  readonly returnForAmendment = output<string>();
  readonly declineAward = output<string>();
  readonly refreshVersion = output<string>();
  readonly openActiveProject = output<string>();
  readonly acknowledgeVersion = output<number>();

  // Component UI State
  readonly isReturningOpen = signal<boolean>(false);
  readonly isDecliningOpen = signal<boolean>(false);
  readonly isMilestonesExpanded = signal<boolean>(false);
  readonly isHistoryExpanded = signal<boolean>(false);
  amendmentReason = '';
  declineReason = '';

  formatMoney(amount: number): string {
    return formatLkr(amount);
  }

  formatDt(isoString?: string | null): string {
    if (!isoString) return '—';
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  }

  toggleReturnPanel(): void {
    this.isReturningOpen.update((open) => !open);
    if (this.isReturningOpen()) {
      this.isDecliningOpen.set(false);
      this.declineReason = '';
    } else {
      this.amendmentReason = '';
    }
  }

  submitReturn(): void {
    if (this.amendmentReason.trim().length >= 5) {
      this.returnForAmendment.emit(this.amendmentReason.trim());
      this.amendmentReason = '';
      this.isReturningOpen.set(false);
    }
  }

  toggleDeclinePanel(): void {
    this.isDecliningOpen.update((open) => !open);
    if (this.isDecliningOpen()) {
      this.isReturningOpen.set(false);
      this.amendmentReason = '';
    } else {
      this.declineReason = '';
    }
  }

  submitDecline(): void {
    if (this.declineReason.trim().length >= 5) {
      this.declineAward.emit(this.declineReason.trim());
      this.declineReason = '';
      this.isDecliningOpen.set(false);
    }
  }

  toggleMilestones(): void {
    this.isMilestonesExpanded.update((v) => !v);
  }

  toggleHistory(): void {
    this.isHistoryExpanded.update((v) => !v);
  }

  onAcknowledgeTerms(): void {
    this.acknowledgeVersion.emit(this.agreement().version);
  }
}
