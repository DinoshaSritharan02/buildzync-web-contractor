import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { formatDateShort } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { ImageUploadDropzoneComponent } from '../../../../shared/components/image-upload-dropzone/image-upload-dropzone';
import { ProjectTask, TaskEvidenceDocument } from '../../../../shared/models/project.model';
import { FileStorageService } from '../../../../shared/services/file-storage.service';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';

const ALLOWED_DOC_EXTENSIONS = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt'];
const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

@Component({
  selector: 'app-task-evidence-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    ImageUploadDropzoneComponent,
    TranslatePipe,
  ],
  templateUrl: './task-evidence-modal.html',
  styleUrls: ['./task-evidence-modal.scss'],
})
export class TaskEvidenceModalComponent {
  public readonly auth = inject(AuthContextService);
  public readonly opsService = inject(SupervisorOperationsService);
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  readonly i18n = inject(I18nService);

  public readonly task = input<ProjectTask | null>(null);
  public readonly isOpen = input<boolean>(false);
  public readonly siteName = input<string>('');

  public readonly close = output<void>();
  public readonly submitted = output<ProjectTask>();

  // Form State
  public readonly stagedPhotos = signal<string[]>([]);
  public readonly stagedDocuments = signal<TaskEvidenceDocument[]>([]);
  public readonly isUploadingDoc = signal<boolean>(false);
  public readonly completionNotes = signal<string>('');
  public readonly errorMessage = signal<string | null>(null);
  public readonly successMessage = signal<string | null>(null);
  public readonly isSubmitting = signal<boolean>(false);

  // History Accordion & Lightbox
  public readonly showHistoryAccordion = signal<boolean>(false);
  public readonly lightboxPhotoUrl = signal<string | null>(null);
  public readonly lightboxCaption = signal<string>('');

  // Role Computeds
  public readonly currentUser = computed(() => this.auth.currentUser());
  public readonly currentRole = computed(() => this.currentUser()?.role ?? null);
  public readonly isSiteEngineer = computed(
    () => this.currentUser()?.role === UserRole.SiteEngineer,
  );
  public readonly canSubmit = computed(
    () =>
      this.currentUser()?.role === UserRole.SiteSupervisor ||
      this.currentUser()?.role === UserRole.ContractorPM,
  );

  // Task Status Computeds
  public readonly isRework = computed(
    () => this.task()?.pmReviewStatus === 'Returned',
  );
  public readonly currentVersion = computed(() => this.task()?.version || 1);
  public readonly nextVersion = computed(() => (this.task()?.version || 0) + 1);

  constructor() {
    effect(() => {
      const currentTask = this.task();
      if (currentTask) {
        this.errorMessage.set(null);
        this.successMessage.set(null);
        this.completionNotes.set(currentTask.supervisorCompletionNotes || '');
        const photos = currentTask.evidencePhotos ?? currentTask.photoUrls ?? [];
        this.stagedPhotos.set([...photos]);
        this.stagedDocuments.set([...(currentTask.evidenceDocuments ?? [])]);
      }
    });
  }

  public onPhotosChanged(photos: string[]): void {
    this.stagedPhotos.set(photos);
    this.errorMessage.set(null);
  }

  public onUploadError(errorMsg: string): void {
    this.errorMessage.set(errorMsg);
  }

  public async onDocumentsSelected(ev: Event): Promise<void> {
    if (this.isSubmitting() || this.isSiteEngineer()) return;
    const inputEl = ev.target as HTMLInputElement;
    if (!inputEl.files || inputEl.files.length === 0) return;

    const files = Array.from(inputEl.files);
    inputEl.value = '';
    this.errorMessage.set(null);

    if (this.stagedDocuments().length + files.length > 4) {
      this.errorMessage.set('Maximum 4 supporting documents can be attached per task.');
      return;
    }

    for (const file of files) {
      const lower = file.name.toLowerCase();
      const hasValidExt = ALLOWED_DOC_EXTENSIONS.some((ext) => lower.endsWith(ext));
      if (!hasValidExt) {
        this.errorMessage.set(`Unsupported document format "${file.name}". Allowed: PDF, Word, Excel, CSV, TXT.`);
        return;
      }
      if (file.size > MAX_DOC_BYTES) {
        this.errorMessage.set(`Document "${file.name}" exceeds the 10 MB limit.`);
        return;
      }
    }

    this.isUploadingDoc.set(true);
    try {
      const uploadedDocs: TaskEvidenceDocument[] = [];
      for (const file of files) {
        if (this.fileStorage?.canUploadOverHttp()) {
          const completed = await this.fileStorage.uploadFile(file, {
            category: 'TaskEvidence',
            projectId: this.task()?.projectId ?? null,
            accessClass: 'OwnerShared',
          });
          uploadedDocs.push({
            url: completed.downloadUrlEndpoint,
            fileName: file.name,
            mimeType: completed.mimeType || file.type || 'application/pdf',
            fileAssetId: completed.fileAssetId,
          });
        } else {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
            reader.readAsDataURL(file);
          });
          if (dataUrl) {
            uploadedDocs.push({
              url: dataUrl,
              fileName: file.name,
              mimeType: file.type || 'application/pdf',
              fileAssetId: null,
            });
          }
        }
      }
      if (uploadedDocs.length > 0) {
        this.stagedDocuments.update((prev) => [...prev, ...uploadedDocs]);
      }
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Failed to upload supporting document.');
    } finally {
      this.isUploadingDoc.set(false);
    }
  }

  public removeDocument(index: number): void {
    if (this.isSubmitting() || this.isSiteEngineer()) return;
    this.stagedDocuments.update((list) => list.filter((_, i) => i !== index));
    this.errorMessage.set(null);
  }

  public async openDocument(doc: TaskEvidenceDocument): Promise<void> {
    if (doc.fileAssetId && this.fileStorage?.canUploadOverHttp()) {
      try {
        const res = await this.fileStorage.getDownloadUrl(doc.fileAssetId, true);
        if (res.downloadUrl) {
          window.open(res.downloadUrl, '_blank', 'noopener');
          return;
        }
      } catch (err) {
        this.errorMessage.set(err instanceof Error ? err.message : 'Unable to open document.');
        return;
      }
    }
    if (doc.url) {
      window.open(doc.url, '_blank', 'noopener');
    }
  }

  public handleClose(): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.close.emit();
  }

  public submitCompletion(): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const taskData = this.task();
    if (!taskData) {
      this.errorMessage.set(this.i18n.t('taskEvidence.errNoTask'));
      return;
    }

    // 1. Role-Based Security: Site Engineer write access is feature-gated
    if (this.isSiteEngineer()) {
      this.errorMessage.set(this.i18n.t('taskEvidence.errEngineerGated'));
      return;
    }

    // 2. Photo Validation: Minimum 1 photo required, maximum 4 photos
    const photos = this.stagedPhotos();
    if (!photos || photos.length === 0) {
      this.errorMessage.set(this.i18n.t('taskEvidence.errMinPhoto'));
      return;
    }
    if (photos.length > 4) {
      this.errorMessage.set(this.i18n.t('taskEvidence.errMaxPhotos'));
      return;
    }

    const documents = this.stagedDocuments();
    if (documents.length > 4) {
      this.errorMessage.set('Cannot attach more than 4 supporting documents.');
      return;
    }

    const supervisorName =
      this.currentUser()?.fullName ||
      (this.currentUser()?.role === UserRole.ContractorPM
        ? 'Contractor PM (Self)'
        : 'Sunil Silva (Site Supervisor)');

    this.isSubmitting.set(true);
    try {
      const updated = this.opsService.submitTaskCompletion(taskData.id, {
        photos,
        documents,
        notes: this.completionNotes().trim() || undefined,
        supervisorName,
        userRole: this.currentUser()?.role,
      });

      this.successMessage.set(
        this.i18n.t('taskEvidence.msgSubmitted', { id: taskData.id, count: photos.length }),
      );

      this.submitted.emit(updated);
      this.handleClose();
    } catch (err: any) {
      this.errorMessage.set(err.message || this.i18n.t('taskEvidence.errSubmitFailed'));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  public toggleHistory(): void {
    this.showHistoryAccordion.update((v) => !v);
  }

  public openLightbox(url: string, caption?: string): void {
    this.lightboxPhotoUrl.set(url);
    this.lightboxCaption.set(caption || this.i18n.t('taskEvidence.defaultLightboxCaption'));
  }

  public closeLightbox(): void {
    this.lightboxPhotoUrl.set(null);
    this.lightboxCaption.set('');
  }

  public formatDate(iso?: string): string {
    return iso ? formatDateShort(iso) : '—';
  }
}
