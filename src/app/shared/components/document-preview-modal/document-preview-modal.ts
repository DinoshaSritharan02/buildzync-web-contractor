import { Component, computed, inject, input, output, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BzIconComponent } from '../bz-icon/bz-icon';
import { FileStorageService } from '../../services/file-storage.service';

@Component({
  selector: 'app-document-preview-modal',
  standalone: true,
  imports: [BzIconComponent],
  templateUrl: './document-preview-modal.html',
  styleUrl: './document-preview-modal.scss',
})
export class DocumentPreviewModalComponent {
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  readonly i18n = inject(I18nService);

  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly fileName = input<string>('buildzync-document.pdf');
  readonly previewImageUrl = input<string>('');
  readonly fileAssetId = input<string>('');
  readonly downloadUrl = input<string>('');
  readonly disclaimer = input<string | null>(null);
  readonly close = output<void>();

  readonly zoomed = signal(false);
  readonly busyAction = signal(false);
  readonly actionError = signal<string | null>(null);

  readonly effectiveFileAssetId = computed(() => {
    const direct = this.fileAssetId().trim();
    if (direct) return direct;
    const match = /\/v1\/files\/([^/?#]+)\/download-url/i.exec(this.downloadUrl());
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  });

  readonly hasLiveObjectStorage = computed(
    () => !!this.effectiveFileAssetId() || /^https?:\/\//i.test(this.downloadUrl()),
  );

  readonly resolvedDisclaimer = computed(() => {
    const raw = this.disclaimer();
    if (raw === '') return '';
    return raw ?? this.i18n.t('shared.documentPreviewDisclaimer');
  });

  toggleZoom(): void {
    this.zoomed.update((z) => !z);
  }

  async openPresignedFile(): Promise<void> {
    this.actionError.set(null);
    const url = await this.resolvePresignedUrl(true);
    if (url) {
      window.open(url, '_blank', 'noopener');
    }
  }

  async triggerDownload(): Promise<void> {
    this.actionError.set(null);
    const liveUrl = await this.resolvePresignedUrl(false);
    if (liveUrl) {
      const a = document.createElement('a');
      a.href = liveUrl;
      a.download = this.fileName();
      a.target = '_blank';
      a.rel = 'noopener';
      a.click();
      return;
    }

    const content = `BuildZync Prototype Export\nTitle: ${this.title()}\nFile: ${this.fileName()}\nGenerated: ${new Date().toISOString()}\nNotice: ${this.resolvedDisclaimer()}`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.fileName().endsWith('.txt') ? this.fileName() : `${this.fileName()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private async resolvePresignedUrl(inline: boolean): Promise<string | null> {
    const assetId = this.effectiveFileAssetId();
    if (assetId && this.fileStorage?.canUploadOverHttp()) {
      this.busyAction.set(true);
      try {
        const res = await this.fileStorage.getDownloadUrl(assetId, inline);
        return res.downloadUrl;
      } catch (err) {
        this.actionError.set(
          err instanceof Error ? err.message : 'Unable to generate Cloudflare R2 download link.',
        );
        return null;
      } finally {
        this.busyAction.set(false);
      }
    }

    const directUrl = this.downloadUrl().trim();
    if (/^https?:\/\//i.test(directUrl)) {
      return directUrl;
    }
    return null;
  }
}
