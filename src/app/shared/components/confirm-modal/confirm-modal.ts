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
import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BzIconComponent } from '../bz-icon/bz-icon';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent],
  templateUrl: './confirm-modal.html',
  styleUrls: ['./confirm-modal.scss'],
})
export class ConfirmModalComponent {
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input<string>('Confirm');
  readonly tone = input<'warning' | 'danger' | 'info' | 'success'>('warning');
  readonly bannerText = input<string>('');
  readonly requireReason = input<boolean>(false);
  readonly reasonLabel = input<string>('Mandatory Governance / Audit Reason');
  readonly reasonPlaceholder = input<string>('Enter concise explanation for immutable audit log...');
  readonly minReasonLength = input<number>(5);

  readonly confirm = output<string>();
  readonly cancel = output<void>();

  reasonValue = '';
  readonly errorMsg = signal<string>('');

  handleConfirm(): void {
    const trimmed = this.reasonValue.trim();
    if (this.requireReason() && trimmed.length < this.minReasonLength()) {
      this.errorMsg.set(`Enter at least ${this.minReasonLength()} characters for the mandatory audit reason.`);
      return;
    }
    this.errorMsg.set('');
    this.confirm.emit(trimmed);
  }
}
