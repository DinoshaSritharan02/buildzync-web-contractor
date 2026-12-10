import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { UserRole } from '../../core/auth/auth.models';
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  DocumentCategory,
  DocumentComment,
  DocumentOpResult,
  DocumentRevision,
  MAX_DOCUMENT_SIZE_BYTES,
  PostClarificationNoteDto,
  ProjectDocument,
  PublishRevisionDto,
  TECHNICAL_DRAWING_CATEGORIES,
  TechnicalCheckDto,
  UploadDocumentRevisionDto,
  WithdrawRevisionDto,
} from '../models/document.model';

@Injectable({
  providedIn: 'root',
})
export class DocumentService {
  private readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });

  readonly documents = signal<ProjectDocument[]>([]);
  readonly lastCreatedDocId = signal<string | null>(null);
  readonly lastSyncError = signal<string | null>(null);
  private useFixturesOnly = false;

  isLiveSyncEnabled(): boolean {
    return !this.useFixturesOnly && !!this.http && (this.auth?.isAuthenticated?.() ?? false);
  }

  loadProjectDocuments(projectId: string): void {
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.http
      .get<{ items: ProjectDocument[] }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/documents`,
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          if (res?.items) this.documents.set(res.items);
        },
        error: () => {
          /* keep existing state */
        },
      });
  }

  hydrateForTesting(docs: ProjectDocument[]): void {
    this.useFixturesOnly = true;
    this.documents.set([...docs]);
  }

  // Global KPIs computed from active state
  readonly totalDocsCount = computed(() => this.documents().length);

  readonly totalRevisionsCount = computed(() =>
    this.documents().reduce((sum, d) => sum + d.revisions.length, 0),
  );

  readonly publishedDocsCount = computed(() =>
    this.documents().filter((d) => d.revisions.some((r) => r.isPublishedToOwner && !r.isWithdrawn)).length,
  );

  readonly internalOnlyCount = computed(() =>
    this.documents().filter((d) => !d.revisions.some((r) => r.isPublishedToOwner && !r.isWithdrawn)).length,
  );

  readonly ownerAckCount = computed(() =>
    this.documents().filter((d) =>
      d.revisions.some((r) => r.isAcknowledgedByOwner && !r.isWithdrawn),
    ).length,
  );

  /**
   * Returns all documents belonging to a specific project.
   */
  getDocumentsByProject(projectId: string): ProjectDocument[] {
    return this.documents().filter((d) => d.projectId === projectId);
  }

  /**
   * Finds a document by its unique ID.
   */
  getDocumentById(docId: string): ProjectDocument | undefined {
    return this.documents().find((d) => d.id === docId);
  }

  /**
   * Supervisor Site Drawings Filter:
   * Returns only technical drawings (Architectural, Structural, MEP)
   * that have actively published, non-withdrawn revisions for the project.
   * Strictly redacts commercial documents (QS / BOQ, Contracts, Agreements).
   */
  getPublishedDrawingsForSupervisor(projectId: string): ProjectDocument[] {
    return this.documents()
      .filter(
        (doc) =>
          doc.projectId === projectId &&
          TECHNICAL_DRAWING_CATEGORIES.has(doc.category),
      )
      .map((doc) => ({
        ...doc,
        revisions: doc.revisions.filter(
          (rev) => rev.isPublishedToOwner && !rev.isWithdrawn,
        ),
      }))
      .filter((doc) => doc.revisions.length > 0);
  }

  /**
   * Contractor PM Authority Only:
   * Upload a new controlled document set OR add a new revision to an existing document.
   */
  uploadDocumentRevision(dto: UploadDocumentRevisionDto): DocumentOpResult<ProjectDocument> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role === UserRole.SiteSupervisor || user.role === UserRole.SiteEngineer) {
      return {
        ok: false,
        error: 'Site Supervisors and Site Engineers cannot register drawings or upload revisions.',
      };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor Project Managers hold document registration authority.',
      };
    }

    if (!dto.projectId || !dto.projectId.trim()) {
      return { ok: false, error: 'Project ID is required.' };
    }

    const title = (dto.title || '').trim();
    if (!dto.docId && !title) {
      return { ok: false, error: 'Document / Drawing Title is required.' };
    }

    const revisionTag = (dto.revision || '').trim();
    if (!revisionTag) {
      return { ok: false, error: 'Revision tag is required (e.g., v1.0, Rev-2).' };
    }

    const fileName = (dto.fileName || '').trim();
    if (!fileName) {
      return { ok: false, error: 'A valid document or drawing file must be selected.' };
    }

    // Validate file extension
    const dotIndex = fileName.lastIndexOf('.');
    const ext = dotIndex !== -1 ? fileName.substring(dotIndex).toLowerCase() : '';
    if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(ext)) {
      return {
        ok: false,
        error: `Unsupported file format '${ext || 'unknown'}'. Allowed formats: ${ALLOWED_DOCUMENT_EXTENSIONS.join(', ')}.`,
      };
    }

    // Validate file size limit (25 MB)
    if (dto.fileSizeBytes && dto.fileSizeBytes > MAX_DOCUMENT_SIZE_BYTES) {
      return {
        ok: false,
        error: 'Attachment size exceeds the 25 MB limit.',
      };
    }

    const now = new Date().toISOString();
    const isPublish = dto.publishImmediately === true;

    // 1. Adding revision to existing document
    if (dto.docId) {
      const existingDoc = this.documents().find((d) => d.id === dto.docId);
      if (!existingDoc) {
        return { ok: false, error: `Target document '${dto.docId}' not found.` };
      }

      // Check for duplicate revision code
      const duplicate = existingDoc.revisions.some(
        (r) => r.revision.toLowerCase() === revisionTag.toLowerCase(),
      );
      if (duplicate) {
        return {
          ok: false,
          error: `Revision '${revisionTag}' already exists for document '${existingDoc.title}'.`,
        };
      }

      // Mark older active revisions as superseded if this one is published or being added as latest
      const updatedRevisions = existingDoc.revisions.map((r) =>
        isPublish && !r.isWithdrawn ? { ...r, isSuperseded: true } : r,
      );

      const newRev: DocumentRevision = {
        id: `rev-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        revision: revisionTag,
        fileName,
        fileUrl: dto.fileUrl || `/assets/documents/${fileName}`,
        fileAssetId: dto.fileAssetId ?? null,
        fileSizeBytes: dto.fileSizeBytes ?? 2048000,
        fileMimeType: dto.fileMimeType ?? 'application/pdf',
        uploadedByUserId: user.id,
        uploadedByName: user.fullName || user.email,
        uploadedAt: now,
        techReviewerName: null,
        techReviewDate: null,
        techReviewOutcome: null,
        isTechnicallyVerified: false,
        isPublishedToOwner: isPublish,
        publishedAt: isPublish ? now : null,
        publishedByName: isPublish ? (user.fullName || user.email) : null,
        isSuperseded: false,
        isWithdrawn: false,
        requiresAcknowledgement: dto.requiresAcknowledgement ?? false,
        isAcknowledgedByOwner: false,
        acknowledgedAt: null,
      };

      const updatedDoc: ProjectDocument = {
        ...existingDoc,
        revisions: [newRev, ...updatedRevisions],
      };

      this.documents.update((docs) =>
        docs.map((d) => (d.id === existingDoc.id ? updatedDoc : d)),
      );

      this.syncUploadToServer(dto, existingDoc.id, newRev.id);
      return { ok: true, data: updatedDoc };
    }

    // 2. Creating brand-new document entry
    const newDocId = `doc-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newRev: DocumentRevision = {
      id: `rev-${Date.now()}-01`,
      revision: revisionTag,
      fileName,
      fileUrl: dto.fileUrl || `/assets/documents/${fileName}`,
      fileAssetId: dto.fileAssetId ?? null,
      fileSizeBytes: dto.fileSizeBytes ?? 2048000,
      fileMimeType: dto.fileMimeType ?? 'application/pdf',
      uploadedByUserId: user.id,
      uploadedByName: user.fullName || user.email,
      uploadedAt: now,
      techReviewerName: null,
      techReviewDate: null,
      techReviewOutcome: null,
      isTechnicallyVerified: false,
      isPublishedToOwner: isPublish,
      publishedAt: isPublish ? now : null,
      publishedByName: isPublish ? (user.fullName || user.email) : null,
      isSuperseded: false,
      isWithdrawn: false,
      requiresAcknowledgement: dto.requiresAcknowledgement ?? false,
      isAcknowledgedByOwner: false,
      acknowledgedAt: null,
    };

    const newDoc: ProjectDocument = {
      id: newDocId,
      projectId: dto.projectId,
      title,
      category: dto.category,
      revisions: [newRev],
      comments: [],
      createdAt: now,
    };

    this.documents.update((docs) => [newDoc, ...docs]);
    this.syncUploadToServer(dto, undefined, newRev.id, newDoc.id);
    return { ok: true, data: newDoc };
  }

  private syncUploadToServer(
    dto: UploadDocumentRevisionDto,
    existingDocId?: string,
    tempRevId?: string,
    tempDocId?: string,
  ): void {
    if (this.useFixturesOnly || !this.http || !this.auth.isAuthenticated()) return;
    this.lastSyncError.set(null);
    this.http
      .post<{ items?: ProjectDocument[]; documentId?: string }>(
        `/v1/contractor/projects/${encodeURIComponent(dto.projectId)}/documents/upload`,
        {
          docId: existingDocId ?? dto.docId ?? null,
          title: dto.title,
          category: dto.category,
          revision: dto.revision,
          fileName: dto.fileName,
          fileSizeBytes: dto.fileSizeBytes ?? 2048000,
          fileMimeType: dto.fileMimeType ?? 'application/pdf',
          fileUrl: dto.fileUrl ?? `/assets/documents/${dto.fileName}`,
          fileAssetId: dto.fileAssetId ?? null,
          requiresAcknowledgement: dto.requiresAcknowledgement ?? false,
          publishImmediately: dto.publishImmediately ?? false,
        },
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          if (res?.items && (tempDocId || existingDocId || tempRevId)) {
            this.documents.set(res.items);
          }
          if (res?.documentId) {
            this.lastCreatedDocId.set(res.documentId);
          }
        },
        error: (err: unknown) => {
          this.lastSyncError.set(
            err instanceof Error ? err.message : 'Failed to save document revision metadata to PostgreSQL.',
          );
        },
      });
  }

  /**
   * Contractor PM Authority:
   * Perform technical check on a specific revision (internal engineering sign-off).
   */
  technicalCheckRevision(dto: TechnicalCheckDto): DocumentOpResult<DocumentRevision> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor Project Managers can sign off on technical review verification.',
      };
    }

    const doc = this.documents().find((d) => d.id === dto.docId);
    if (!doc) {
      return { ok: false, error: `Document '${dto.docId}' not found.` };
    }

    const rev = doc.revisions.find((r) => r.id === dto.revisionId);
    if (!rev) {
      return { ok: false, error: `Revision '${dto.revisionId}' not found.` };
    }

    if (rev.isWithdrawn) {
      return { ok: false, error: 'Cannot technical-check a withdrawn revision.' };
    }

    const updatedRev: DocumentRevision = {
      ...rev,
      isTechnicallyVerified: true,
      techReviewerName: user.fullName || 'Contractor PM Technical Lead',
      techReviewDate: new Date().toISOString().split('T')[0],
      techReviewOutcome: dto.outcome || 'Approved by Contractor Technical Lead',
    };

    const updatedDoc: ProjectDocument = {
      ...doc,
      revisions: doc.revisions.map((r) => (r.id === rev.id ? updatedRev : r)),
    };

    this.documents.update((docs) =>
      docs.map((d) => (d.id === doc.id ? updatedDoc : d)),
    );

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<{ items?: ProjectDocument[] }>(
          `/v1/contractor/projects/${encodeURIComponent(doc.projectId)}/documents/${encodeURIComponent(dto.docId)}/revisions/${encodeURIComponent(dto.revisionId)}/tech-check`,
          { outcome: dto.outcome },
          { withCredentials: true },
        )
        .subscribe({
          next: (res) => {
            if (res?.items) this.documents.set(res.items);
          },
          error: () => undefined,
        });
    }

    return { ok: true, data: updatedRev };
  }

  /**
   * Contractor PM Authority Only:
   * Publish an exact drawing revision to the Owner and field circulation.
   * Automatically supersedes any older published revisions of this document set.
   */
  publishRevisionToOwner(dto: PublishRevisionDto): DocumentOpResult<DocumentRevision> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor Project Managers hold publication authority to the Owner app.',
      };
    }

    const doc = this.documents().find((d) => d.id === dto.docId);
    if (!doc) {
      return { ok: false, error: `Document '${dto.docId}' not found.` };
    }

    const targetRev = doc.revisions.find((r) => r.id === dto.revisionId);
    if (!targetRev) {
      return { ok: false, error: `Revision '${dto.revisionId}' not found.` };
    }

    if (targetRev.isWithdrawn) {
      return { ok: false, error: 'Cannot publish a withdrawn revision to the Owner.' };
    }

    if (targetRev.isPublishedToOwner && !targetRev.isSuperseded) {
      return { ok: false, error: 'This revision is already published to the Owner.' };
    }

    const now = new Date().toISOString();

    // Mark other revisions as superseded
    const updatedRevisions = doc.revisions.map((r) => {
      if (r.id === targetRev.id) {
        return {
          ...r,
          isPublishedToOwner: true,
          publishedAt: now,
          publishedByName: user.fullName || user.email,
          isSuperseded: false,
        };
      }
      return r.isPublishedToOwner && !r.isWithdrawn ? { ...r, isSuperseded: true } : r;
    });

    const publishedRev = updatedRevisions.find((r) => r.id === targetRev.id)!;
    const updatedDoc: ProjectDocument = {
      ...doc,
      revisions: updatedRevisions,
    };

    this.documents.update((docs) =>
      docs.map((d) => (d.id === doc.id ? updatedDoc : d)),
    );

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<{ items?: ProjectDocument[] }>(
          `/v1/contractor/projects/${encodeURIComponent(doc.projectId)}/documents/${encodeURIComponent(dto.docId)}/revisions/${encodeURIComponent(dto.revisionId)}/publish`,
          {},
          { withCredentials: true },
        )
        .subscribe({
          next: (res) => { if (res?.items) this.documents.set(res.items); },
          error: () => undefined,
        });
    }

    return { ok: true, data: publishedRev };
  }

  /**
   * Contractor PM Authority Only:
   * Withdraw a revision from active circulation (keeps immutable audit history).
   */
  withdrawRevision(dto: WithdrawRevisionDto): DocumentOpResult<DocumentRevision> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    if (user.role !== UserRole.ContractorPM) {
      return {
        ok: false,
        error: 'Only Contractor Project Managers hold document withdrawal authority.',
      };
    }

    const doc = this.documents().find((d) => d.id === dto.docId);
    if (!doc) {
      return { ok: false, error: `Document '${dto.docId}' not found.` };
    }

    const targetRev = doc.revisions.find((r) => r.id === dto.revisionId);
    if (!targetRev) {
      return { ok: false, error: `Revision '${dto.revisionId}' not found.` };
    }

    if (targetRev.isWithdrawn) {
      return { ok: false, error: 'Revision is already marked as withdrawn.' };
    }

    const now = new Date().toISOString();
    const updatedRev: DocumentRevision = {
      ...targetRev,
      isWithdrawn: true,
      withdrawnAt: now,
      withdrawnByName: user.fullName || user.email,
      withdrawalReason: (dto.reason || '').trim() || 'Withdrawn by Contractor PM',
    };

    const updatedDoc: ProjectDocument = {
      ...doc,
      revisions: doc.revisions.map((r) => (r.id === targetRev.id ? updatedRev : r)),
    };

    this.documents.update((docs) =>
      docs.map((d) => (d.id === doc.id ? updatedDoc : d)),
    );

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      const url = `/v1/contractor/projects/${encodeURIComponent(doc.projectId)}/documents/${encodeURIComponent(dto.docId)}/revisions/${encodeURIComponent(dto.revisionId)}/withdraw`;
      this.http
        .post<{ items?: ProjectDocument[] }>(url, { reason: dto.reason }, { withCredentials: true })
        .subscribe({
          next: (res) => { if (res?.items) this.documents.set(res.items); },
          error: () => undefined,
        });
    }

    return { ok: true, data: updatedRev };
  }

  /**
   * Post clarification note or drawing markup discussion item.
   * Accessible by authenticated Project team members.
   */
  postClarificationNote(dto: PostClarificationNoteDto): DocumentOpResult<DocumentComment> {
    const user = this.auth.currentUser();
    if (!user) {
      return { ok: false, error: 'Authentication session required.' };
    }

    const text = (dto.text || '').trim();
    if (!text) {
      return { ok: false, error: 'Clarification note text cannot be blank.' };
    }

    const doc = this.documents().find((d) => d.id === dto.docId);
    if (!doc) {
      return { ok: false, error: `Document '${dto.docId}' not found.` };
    }

    const newComment: DocumentComment = {
      id: `com-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      authorId: user.id,
      authorRole: user.role,
      authorName: user.fullName || user.email,
      text,
      revision: dto.revision || doc.revisions[0]?.revision || 'v1.0',
      timestamp: new Date().toISOString(),
    };

    const updatedDoc: ProjectDocument = {
      ...doc,
      comments: [newComment, ...doc.comments],
    };

    this.documents.update((docs) =>
      docs.map((d) => (d.id === doc.id ? updatedDoc : d)),
    );

    if (!this.useFixturesOnly && this.http && this.auth.isAuthenticated()) {
      this.http
        .post<{ items?: ProjectDocument[] }>(
          `/v1/contractor/projects/${encodeURIComponent(doc.projectId)}/documents/${encodeURIComponent(dto.docId)}/notes`,
          { text: dto.text, revision: dto.revision },
          { withCredentials: true },
        )
        .subscribe({
          next: (res) => { if (res?.items) this.documents.set(res.items); },
          error: () => undefined,
        });
    }

    return { ok: true, data: newComment };
  }

  /**
   * Helper to simulate Owner sign-off acknowledgment (for integration testing).
   */
  mockOwnerAcknowledgeRevision(docId: string, revisionId: string): DocumentOpResult<DocumentRevision> {
    const doc = this.documents().find((d) => d.id === docId);
    if (!doc) return { ok: false, error: 'Document not found.' };

    const rev = doc.revisions.find((r) => r.id === revisionId);
    if (!rev) return { ok: false, error: 'Revision not found.' };

    const updatedRev: DocumentRevision = {
      ...rev,
      isAcknowledgedByOwner: true,
      acknowledgedAt: new Date().toISOString(),
    };

    const updatedDoc: ProjectDocument = {
      ...doc,
      revisions: doc.revisions.map((r) => (r.id === rev.id ? updatedRev : r)),
    };

    this.documents.update((docs) =>
      docs.map((d) => (d.id === doc.id ? updatedDoc : d)),
    );

    return { ok: true, data: updatedRev };
  }

  /**
   * Reset documents signal to empty state.
   */
  resetState(): void {
    this.documents.set([]);
  }
}
