import { Component, computed, inject, input, output, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BzIconComponent } from '../bz-icon/bz-icon';

@Component({
  selector: 'app-document-preview-modal',
  standalone: true,
  imports: [BzIconComponent],
  templateUrl: './document-preview-modal.html',
  styleUrl: './document-preview-modal.scss',
})
export class DocumentPreviewModalComponent {
  readonly i18n = inject(I18nService);

  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly fileName = input<string>('buildzync-document.pdf');
  readonly previewImageUrl = input<string>('');
  readonly disclaimer = input<string | null>(null);
  readonly close = output<void>();

  readonly zoomed = signal(false);

  readonly resolvedDisclaimer = computed(() => {
    const raw = this.disclaimer();
    if (raw === '') return '';
    return raw ?? this.i18n.t('shared.documentPreviewDisclaimer');
  });

  toggleZoom(): void {
    this.zoomed.update((z) => !z);
  }

  triggerDownload(): void {
    const content = `BuildZync Prototype Export\nTitle: ${this.title()}\nFile: ${this.fileName()}\nGenerated: ${new Date().toISOString()}\nNotice: ${this.resolvedDisclaimer()}`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.fileName().endsWith('.txt') ? this.fileName() : `${this.fileName()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
