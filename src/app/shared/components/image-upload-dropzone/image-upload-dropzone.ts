import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { BzIconComponent } from '../bz-icon/bz-icon';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

@Component({
  selector: 'app-image-upload-dropzone',
  standalone: true,
  imports: [CommonModule, BzIconComponent],
  templateUrl: './image-upload-dropzone.html',
  styleUrls: ['./image-upload-dropzone.scss'],
})
export class ImageUploadDropzoneComponent {
  readonly i18n = inject(I18nService);

  readonly label = input<string>('');
  readonly required = input<boolean>(false);
  readonly multiple = input<boolean>(false);
  readonly maxPhotos = input<number>(4);
  readonly maxSizeMb = input<number>(5);
  readonly photos = input<string[]>([]);
  readonly disabled = input<boolean>(false);

  readonly resolvedLabel = computed(
    () => this.label() || this.i18n.t('shared.uploadPhotoLabel'),
  );

  readonly photosHint = computed(() =>
    this.i18n.t('shared.photoFormatsHint', {
      maxMb: this.maxSizeMb(),
      extra: this.multiple()
        ? this.i18n.t('shared.photoMaxExtra', { count: this.maxPhotos() })
        : '',
    }),
  );

  readonly photosChange = output<string[]>();
  readonly filesSelected = output<File[]>();
  readonly uploadError = output<string>();

  readonly dragging = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  onDragOver(ev: DragEvent): void {
    if (this.disabled()) return;
    ev.preventDefault();
    this.dragging.set(true);
  }

  onDragLeave(): void {
    this.dragging.set(false);
  }

  onDrop(ev: DragEvent): void {
    if (this.disabled()) return;
    ev.preventDefault();
    this.dragging.set(false);
    const files = ev.dataTransfer?.files;
    if (files && files.length > 0) {
      this.processFiles(Array.from(files));
    }
  }

  onFilesSelected(ev: Event): void {
    if (this.disabled()) return;
    const inputEl = ev.target as HTMLInputElement;
    if (inputEl.files && inputEl.files.length > 0) {
      this.processFiles(Array.from(inputEl.files));
      inputEl.value = '';
    }
  }

  removePhoto(index: number): void {
    if (this.disabled()) return;
    const updated = this.photos().filter((_, i) => i !== index);
    this.photosChange.emit(updated);
    this.errorMessage.set(null);
  }

  private processFiles(files: File[]): void {
    this.errorMessage.set(null);
    const validFiles: File[] = [];

    const currentCount = this.photos().length;
    const maxAllowed = this.multiple() ? this.maxPhotos() : 1;

    for (const file of files) {
      // 1. Validate MIME type
      if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
        const msg = this.i18n.t('shared.invalidFileFormat', { name: file.name });
        this.errorMessage.set(msg);
        this.uploadError.emit(msg);
        return;
      }

      // 2. Validate file size (<= maxSizeMb)
      const maxBytes = this.maxSizeMb() * 1024 * 1024;
      if (file.size > maxBytes) {
        const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
        const msg = this.i18n.t('shared.fileSizeExceeded', {
          name: file.name,
          sizeMb,
          maxMb: this.maxSizeMb(),
        });
        this.errorMessage.set(msg);
        this.uploadError.emit(msg);
        return;
      }

      validFiles.push(file);
    }

    // 3. Validate maximum photo limit
    if (currentCount + validFiles.length > maxAllowed) {
      const unit =
        maxAllowed > 1
          ? this.i18n.t('shared.photoPlural')
          : this.i18n.t('shared.photoSingular');
      const msg = this.i18n.t('shared.maxPhotosExceeded', { max: maxAllowed, unit });
      this.errorMessage.set(msg);
      this.uploadError.emit(msg);
      return;
    }

    // Convert valid images to data URLs
    Promise.all(
      validFiles.map(
        (file) =>
          new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(file);
          }),
      ),
    ).then((urls) => {
      const cleanUrls = urls.filter(Boolean);
      if (cleanUrls.length === 0) return;

      if (this.multiple()) {
        this.photosChange.emit([...this.photos(), ...cleanUrls]);
      } else {
        this.photosChange.emit([cleanUrls[0]]);
      }
      this.filesSelected.emit(validFiles);
    });
  }
}
