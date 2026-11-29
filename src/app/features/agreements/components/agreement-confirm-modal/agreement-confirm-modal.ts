import { Component, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import {
  AgreementDetailResponse,
  ContractorAgreementConfirmRequest,
} from '../../models/agreements.model';
import { formatLkr } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-agreement-confirm-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent, TranslatePipe],
  templateUrl: './agreement-confirm-modal.html',
  styleUrl: './agreement-confirm-modal.scss',
})
export class AgreementConfirmModalComponent {
  readonly agreement = input.required<AgreementDetailResponse>();
  readonly isSubmitting = input<boolean>(false);
  readonly errorMessage = input<string | null>(null);
  readonly defaultSignatoryName = input<string>('Kamal Perera');

  readonly confirm = output<ContractorAgreementConfirmRequest>();
  readonly cancel = output<void>();

  signatoryName = '';
  legalAcknowledged = false;

  ngOnInit(): void {
    this.signatoryName = this.defaultSignatoryName();
  }

  formatMoney(amount: number): string {
    return formatLkr(amount);
  }

  onConfirm(): void {
    if (!this.legalAcknowledged || !this.signatoryName.trim() || this.isSubmitting()) {
      return;
    }

    const req: ContractorAgreementConfirmRequest = {
      agreementId: this.agreement().agreementId,
      expectedVersion: this.agreement().version,
      signatoryName: this.signatoryName.trim(),
      timestamp: new Date().toISOString(),
      legalAcknowledgment: true,
    };

    this.confirm.emit(req);
  }

  onCancel(): void {
    this.cancel.emit();
  }
}
