import { Component, EventEmitter, HostListener, Input, Output } from '@angular/core';
import { formatDateShort, formatLkr } from '../../../../core/formatters';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';

@Component({
  selector: 'app-quotation-submit-modal',
  standalone: true,
  imports: [BzIconComponent, TranslatePipe],
  templateUrl: './quotation-submit-modal.html',
  styleUrl: './quotation-submit-modal.scss',
})
export class QuotationSubmitModalComponent {
  @Input({ required: true }) projectTitle!: string;
  @Input({ required: true }) version!: number;
  @Input({ required: true }) scopeVersion!: number;
  @Input({ required: true }) totalAmountLkr!: number;
  @Input({ required: true }) lineItemsCount!: number;
  @Input({ required: true }) unpricedCount!: number;
  @Input({ required: true }) durationMonths!: number;
  @Input({ required: true }) validityDate!: string;
  @Input() isSubmitting = false;
  @Input() errorMessage: string | null = null;

  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  readonly formatMoney = formatLkr;
  readonly formatDt = formatDateShort;

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.isSubmitting) {
      this.cancel.emit();
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if ((event.target as HTMLElement).classList.contains('bz-overlay') && !this.isSubmitting) {
      this.cancel.emit();
    }
  }
}
