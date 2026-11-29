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
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ProjectTask } from '../../../../shared/models/project.model';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';

@Component({
  selector: 'app-task-evidence-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    ImageUploadDropzoneComponent,
    TranslatePipe,
  ],
  templateUrl: './task-evidence-modal.html',
  styleUrls: ['./task-evidence-modal.scss'],
})
export class TaskEvidenceModalComponent {
  public readonly auth = inject(AuthContextService);
  public readonly opsService = inject(SupervisorOperationsService);
  readonly i18n = inject(I18nService);

  public readonly task = input<ProjectTask | null>(null);
  public readonly isOpen = input<boolean>(false);
  public readonly siteName = input<string>('');

  public readonly close = output<void>();
  public readonly submitted = output<ProjectTask>();

  // Form State
  public readonly stagedPhotos = signal<string[]>([]);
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
    () => this.currentUser()?.role === UserRole.SiteSupervisor,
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
        this.stagedPhotos.set(currentTask.evidencePhotos ? [...currentTask.evidencePhotos] : []);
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

    const supervisorName =
      this.currentUser()?.fullName || 'Sunil Silva (Site Supervisor)';

    this.isSubmitting.set(true);
    try {
      const updated = this.opsService.submitTaskCompletion(taskData.id, {
        photos,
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
