/**
 * BuildZync Construction Collaboration Platform
 * Reusable Confirmation & Governance Modal Component
 *
 * Implements:
 * - Configurable visual tones: 'warning' | 'danger' | 'info' | 'success'
 * - Accessible dialog backdrop and focus containment
 * - Mandatory audit reason validation (trimmed length >= minReasonLength)
 * - Error message display on insufficient reason
 */

import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BzIconComponent } from '../bz-icon/bz-icon';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent],
  templateUrl: './confirm-modal.html',
  styleUrls: ['./confirm-modal.scss'],
})
export class ConfirmModalComponent {
  readonly i18n = inject(I18nService);

  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input<string>('');
  readonly tone = input<'warning' | 'danger' | 'info' | 'success'>('warning');
  readonly bannerText = input<string>('');
  readonly requireReason = input<boolean>(false);
  readonly reasonLabel = input<string>('');
  readonly reasonPlaceholder = input<string>('');
  readonly minReasonLength = input<number>(5);

  readonly confirm = output<string>();
  readonly cancel = output<void>();

  reasonValue = '';
  readonly errorMsg = signal<string>('');

  readonly resolvedConfirmLabel = computed(
    () => this.confirmLabel() || this.i18n.t('shared.confirmDefault'),
  );
  readonly resolvedReasonLabel = computed(
    () => this.reasonLabel() || this.i18n.t('shared.mandatoryAuditReason'),
  );
  readonly resolvedReasonPlaceholder = computed(
    () => this.reasonPlaceholder() || this.i18n.t('shared.auditReasonPlaceholder'),
  );

  handleConfirm(): void {
    const trimmed = this.reasonValue.trim();
    if (this.requireReason() && trimmed.length < this.minReasonLength()) {
      this.errorMsg.set(
        this.i18n.t('shared.auditReasonMinLength', { min: this.minReasonLength() }),
      );
      return;
    }
    this.errorMsg.set('');
    this.confirm.emit(trimmed);
  }
}
