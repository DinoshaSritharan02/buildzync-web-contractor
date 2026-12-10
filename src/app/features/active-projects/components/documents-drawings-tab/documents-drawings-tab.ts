import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { formatDateShort, formatDateTime } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { DocumentPreviewModalComponent } from '../../../../shared/components/document-preview-modal/document-preview-modal';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  DocumentCategory,
  DocumentRevision,
  MAX_DOCUMENT_SIZE_BYTES,
  ProjectDocument,
} from '../../../../shared/models/document.model';
import { DocumentService } from '../../../../shared/services/document.service';
import { FileStorageService } from '../../../../shared/services/file-storage.service';

@Component({
  selector: 'app-documents-drawings-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    DocumentPreviewModalComponent,
    TranslatePipe,
  ],
  templateUrl: './documents-drawings-tab.html',
  styleUrls: ['./documents-drawings-tab.scss'],
})
export class DocumentsDrawingsTabComponent implements OnInit {
  readonly projectId = input.required<string>();

  private readonly docService = inject(DocumentService);
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  private readonly auth = inject(AuthContextService);
  private readonly i18n = inject(I18nService);

  ngOnInit(): void {
    this.docService.loadProjectDocuments(this.projectId());
  }

  readonly formatDt = formatDateShort;
  readonly formatDtTime = formatDateTime;

  // Selection & Filters
  readonly selectedDocId = signal<string | null>(null);
  readonly filterCategory = signal<string>('ALL');
  readonly searchTerm = signal<string>('');

  // Upload Panel State
  readonly showUploadPanel = signal<boolean>(false);
  readonly uploadTargetDocId = signal<string | null>(null);
  readonly uploadError = signal<string | null>(null);
  readonly actionSuccess = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);

  // Upload Form Inputs
  readonly formTitle = signal<string>('');
  readonly formCategory = signal<DocumentCategory>('Architectural');
  readonly formRevision = signal<string>('');
  readonly formFileName = signal<string>('');
  readonly formFileSizeBytes = signal<number>(2048000);
  readonly formFileMimeType = signal<string>('application/pdf');
  readonly selectedFile = signal<File | null>(null);
  readonly isUploadingFile = signal<boolean>(false);
  readonly formRequiresAck = signal<boolean>(false);
  readonly formPublishNow = signal<boolean>(false);

  // Modals State
  readonly previewItem = signal<{
    title: string;
    file: string;
    url?: string;
    fileAssetId?: string | null;
  } | null>(null);
  readonly showPublishModal = signal<boolean>(false);
  readonly targetPublish = signal<{ doc: ProjectDocument; rev: DocumentRevision } | null>(null);
  readonly showWithdrawModal = signal<boolean>(false);
  readonly targetWithdraw = signal<{ doc: ProjectDocument; rev: DocumentRevision } | null>(null);
  readonly withdrawReason = signal<string>('');

  // Clarification Comments State
  readonly commentRevision = signal<string>('');
  readonly commentText = signal<string>('');

  // Permissions
  readonly isPm = computed(() => this.auth.isPM());
  readonly isSupervisor = computed(() => this.auth.isSupervisor());
  readonly isSiteEngineer = computed(
    () => this.auth.currentUser()?.role === UserRole.SiteEngineer,
  );

  // Project documents query
  readonly projectDocs = computed(() =>
    this.docService.getDocumentsByProject(this.projectId()),
  );

  // Filtered documents
  readonly filteredDocs = computed(() => {
    const cat = this.filterCategory();
    const query = this.searchTerm().trim().toLowerCase();

    return this.projectDocs().filter((doc) => {
      const matchesCat = cat === 'ALL' || doc.category === cat;
      const matchesQuery =
        !query ||
        doc.title.toLowerCase().includes(query) ||
        doc.category.toLowerCase().includes(query) ||
        doc.revisions.some((r) => r.fileName.toLowerCase().includes(query) || r.revision.toLowerCase().includes(query));

      return matchesCat && matchesQuery;
    });
  });

  // Currently selected document (master-detail)
  readonly selectedDoc = computed<ProjectDocument | null>(() => {
    const list = this.filteredDocs();
    const targetId = this.selectedDocId();
    if (!list.length) return null;

    if (targetId) {
      const match = list.find((d) => d.id === targetId);
      if (match) return match;
    }

    const syncedId = this.docService.lastCreatedDocId();
    if (syncedId) {
      const synced = list.find((d) => d.id === syncedId);
      if (synced) return synced;
    }
    return list[0];
  });

  // KPI Metrics for the Project
  readonly totalDocSets = computed(() => this.projectDocs().length);

  readonly totalRevisions = computed(() =>
    this.projectDocs().reduce((sum, d) => sum + d.revisions.length, 0),
  );

  readonly publishedCount = computed(
    () =>
      this.projectDocs().filter((d) =>
        d.revisions.some((r) => r.isPublishedToOwner && !r.isWithdrawn),
      ).length,
  );

  readonly internalReviewCount = computed(
    () =>
      this.projectDocs().filter(
        (d) => !d.revisions.some((r) => r.isPublishedToOwner && !r.isWithdrawn),
      ).length,
  );

  readonly ownerAckCount = computed(
    () =>
      this.projectDocs().filter((d) =>
        d.revisions.some((r) => r.isAcknowledgedByOwner && !r.isWithdrawn),
      ).length,
  );

  selectDoc(docId: string): void {
    this.selectedDocId.set(docId);
    this.actionError.set(null);
    this.actionSuccess.set(null);

    const doc = this.projectDocs().find((d) => d.id === docId);
    if (doc && doc.revisions.length) {
      this.commentRevision.set(doc.revisions[0].revision);
    }
  }

  openNewDocumentForm(): void {
    if (this.showUploadPanel() && !this.uploadTargetDocId()) {
      this.closeUploadPanel();
      return;
    }
    this.uploadTargetDocId.set(null);
    this.formTitle.set('');
    this.formCategory.set('Architectural');
    this.formRevision.set('v1.0');
    this.formFileName.set('');
    this.selectedFile.set(null);
    this.formRequiresAck.set(false);
    this.formPublishNow.set(false);
    this.uploadError.set(null);
    this.showUploadPanel.set(true);
  }

  openNewRevisionForDoc(doc: ProjectDocument): void {
    this.uploadTargetDocId.set(doc.id);
    this.formTitle.set(doc.title);
    this.formCategory.set(doc.category);
    // suggest next revision tag
    const nextTag = `v${doc.revisions.length + 1}.0`;
    this.formRevision.set(nextTag);
    this.formFileName.set('');
    this.selectedFile.set(null);
    this.formRequiresAck.set(true);
    this.formPublishNow.set(false);
    this.uploadError.set(null);
    this.showUploadPanel.set(true);
  }

  closeUploadPanel(): void {
    this.showUploadPanel.set(false);
    this.uploadTargetDocId.set(null);
    this.selectedFile.set(null);
    this.uploadError.set(null);
  }

  onFileSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    if (!inputEl.files || inputEl.files.length === 0) return;

    const file = inputEl.files[0];
    const fileName = file.name;
    const dotIndex = fileName.lastIndexOf('.');
    const ext = dotIndex !== -1 ? fileName.substring(dotIndex).toLowerCase() : '';

    if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(ext)) {
      this.uploadError.set(
        this.i18n.t('documents.errUnsupportedExt', { ext: ext || 'unknown' }),
      );
      this.formFileName.set('');
      this.selectedFile.set(null);
      return;
    }

    if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
      this.uploadError.set(this.i18n.t('documents.errFileSize'));
      this.formFileName.set('');
      this.selectedFile.set(null);
      return;
    }

    this.uploadError.set(null);
    this.selectedFile.set(file);
    this.formFileName.set(fileName);
    this.formFileSizeBytes.set(file.size);
    this.formFileMimeType.set(file.type || 'application/pdf');
  }

  async submitUpload(): Promise<void> {
    this.actionError.set(null);
    this.actionSuccess.set(null);

    const title = this.formTitle().trim();
    const revision = this.formRevision().trim();
    const fileName = this.formFileName().trim();
    const targetDocId = this.uploadTargetDocId();

    if (!targetDocId && !title) {
      this.uploadError.set(this.i18n.t('documents.errTitleReq'));
      return;
    }

    if (!revision) {
      this.uploadError.set(this.i18n.t('documents.errRevReq'));
      return;
    }

    if (!fileName) {
      this.uploadError.set(this.i18n.t('documents.errFileReq'));
      return;
    }

    let uploadedAssetId: string | null = null;
    let uploadedFileUrl: string | undefined;
    const rawFile = this.selectedFile();
    if (rawFile && this.docService.isLiveSyncEnabled() && this.fileStorage?.canUploadOverHttp()) {
      this.isUploadingFile.set(true);
      this.uploadError.set(null);
      try {
        const completed = await this.fileStorage.uploadFile(rawFile, {
          category: 'ProjectDocument',
          projectId: this.projectId(),
          accessClass: this.formPublishNow() ? 'OwnerShared' : 'ContractorPrivate',
        });
        uploadedAssetId = completed.fileAssetId;
        uploadedFileUrl = completed.downloadUrlEndpoint;
      } catch (err) {
        this.uploadError.set(
          err instanceof Error
            ? err.message
            : 'Failed to upload file bytes to Cloudflare R2 object storage.',
        );
        return;
      } finally {
        this.isUploadingFile.set(false);
      }
    }

    const res = this.docService.uploadDocumentRevision({
      projectId: this.projectId(),
      docId: targetDocId || undefined,
      title,
      category: this.formCategory(),
      revision,
      fileName,
      fileSizeBytes: this.formFileSizeBytes(),
      fileMimeType: this.formFileMimeType(),
      fileUrl: uploadedFileUrl,
      fileAssetId: uploadedAssetId,
      requiresAcknowledgement: this.formRequiresAck(),
      publishImmediately: this.formPublishNow(),
    });

    if (!res.ok) {
      this.uploadError.set(res.error || this.i18n.t('documents.errUploadFailed'));
      return;
    }

    this.actionSuccess.set(
      targetDocId
        ? this.i18n.t('documents.msgRevUploaded', { rev: revision })
        : this.i18n.t('documents.msgDocRegistered', { title }),
    );

    if (res.data) {
      this.selectedDocId.set(res.data.id);
    }
    this.closeUploadPanel();
  }

  onTechCheck(docId: string, revisionId: string): void {
    this.actionError.set(null);
    this.actionSuccess.set(null);

    const res = this.docService.technicalCheckRevision({
      docId,
      revisionId,
      outcome: this.i18n.t('documents.techOutcomeDefault'),
    });

    if (!res.ok) {
      this.actionError.set(res.error || this.i18n.t('documents.errTechCheckFailed'));
      return;
    }

    this.actionSuccess.set(
      this.i18n.t('documents.msgTechCheckDone', { rev: res.data?.revision ?? '' }),
    );
  }

  initiatePublish(doc: ProjectDocument, rev: DocumentRevision): void {
    this.actionError.set(null);
    this.targetPublish.set({ doc, rev });
    this.showPublishModal.set(true);
  }

  confirmPublish(): void {
    const target = this.targetPublish();
    if (!target) return;

    const res = this.docService.publishRevisionToOwner({
      docId: target.doc.id,
      revisionId: target.rev.id,
    });

    this.showPublishModal.set(false);
    this.targetPublish.set(null);

    if (!res.ok) {
      this.actionError.set(res.error || this.i18n.t('documents.errPublishFailed'));
      return;
    }

    this.actionSuccess.set(
      this.i18n.t('documents.msgPublishedOwner', {
        rev: res.data?.revision ?? '',
        title: target.doc.title,
      }),
    );
  }

  cancelPublish(): void {
    this.showPublishModal.set(false);
    this.targetPublish.set(null);
  }

  initiateWithdraw(doc: ProjectDocument, rev: DocumentRevision): void {
    this.actionError.set(null);
    this.targetWithdraw.set({ doc, rev });
    this.withdrawReason.set('');
    this.showWithdrawModal.set(true);
  }

  confirmWithdraw(): void {
    const target = this.targetWithdraw();
    if (!target) return;

    const reason = this.withdrawReason().trim();
    if (!reason) {
      this.actionError.set(this.i18n.t('documents.errWithdrawReasonReq'));
      return;
    }

    const res = this.docService.withdrawRevision({
      docId: target.doc.id,
      revisionId: target.rev.id,
      reason,
    });

    this.showWithdrawModal.set(false);
    this.targetWithdraw.set(null);
    this.withdrawReason.set('');

    if (!res.ok) {
      this.actionError.set(res.error || this.i18n.t('documents.errWithdrawFailed'));
      return;
    }

    this.actionSuccess.set(
      this.i18n.t('documents.msgWithdrawn', { rev: res.data?.revision ?? '' }),
    );
  }

  cancelWithdraw(): void {
    this.showWithdrawModal.set(false);
    this.targetWithdraw.set(null);
    this.withdrawReason.set('');
  }

  previewRevision(doc: ProjectDocument, rev: DocumentRevision): void {
    this.previewItem.set({
      title: `${doc.title} (${rev.revision})`,
      file: rev.fileName,
      url: rev.fileUrl,
      fileAssetId: rev.fileAssetId ?? null,
    });
  }

  closePreview(): void {
    this.previewItem.set(null);
  }

  postNote(docId: string): void {
    const text = this.commentText().trim();
    if (!text) return;

    const doc = this.projectDocs().find((d) => d.id === docId);
    const revTag = this.commentRevision() || doc?.revisions[0]?.revision || 'v1.0';

    const res = this.docService.postClarificationNote({
      docId,
      revision: revTag,
      text,
    });

    if (!res.ok) {
      this.actionError.set(res.error || this.i18n.t('documents.errPostNoteFailed'));
      return;
    }

    this.commentText.set('');
    this.actionSuccess.set(this.i18n.t('documents.msgNotePosted'));
  }

  getDocTitleById(id: string): string {
    return this.projectDocs().find((d) => d.id === id)?.title || this.i18n.t('documents.docTitleFallback');
  }
}
