import { Component, input, output, signal } from '@angular/core';
import { BzIconComponent } from '../bz-icon/bz-icon';

@Component({
  selector: 'app-document-preview-modal',
  standalone: true,
  imports: [BzIconComponent],
  templateUrl: './document-preview-modal.html',
  styleUrl: './document-preview-modal.scss',
})
export class DocumentPreviewModalComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly fileName = input<string>('buildzync-document.pdf');
  readonly previewImageUrl = input<string>('');
  readonly disclaimer = input<string>(
    'BuildZync Business Verification & Document Preview confirms uploaded documentation only — not structural certification, title guarantee, or workmanship warranty.',
  );
  readonly close = output<void>();

  readonly zoomed = signal(false);

  toggleZoom(): void {
    this.zoomed.update((z) => !z);
  }

  triggerDownload(): void {
    const content = `BuildZync Prototype Export\nTitle: ${this.title()}\nFile: ${this.fileName()}\nGenerated: ${new Date().toISOString()}\nNotice: ${this.disclaimer()}`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.fileName().endsWith('.txt') ? this.fileName() : `${this.fileName()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
