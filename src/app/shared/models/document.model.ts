/**
 * BuildZync Document Control & Drawing Revisions Models (M6-06)
 *
 * Governs:
 * - Controlled Drawing Register (Architectural, Structural, MEP)
 * - Controlled Project Documents (QS / BOQ, Contracts, Agreements)
 * - Immutable Revision History (v1.0, v2.0, Rev-A, etc.)
 * - Technical Verification Gate
 * - PM-only Publication and Withdrawal to/from Owner & Field Circulation
 * - Owner Acknowledgment Tracking
 * - Revision-linked Clarification & Markup Notes
 */

export type DocumentCategory =
  | 'Architectural'
  | 'Structural'
  | 'MEP'
  | 'QS / BOQ'
  | 'Contracts'
  | 'Agreement';

export const TECHNICAL_DRAWING_CATEGORIES: ReadonlySet<DocumentCategory> = new Set([
  'Architectural',
  'Structural',
  'MEP',
]);

export interface DocumentRevision {
  id: string;
  revision: string;
  fileName: string;
  fileUrl: string;
  fileAssetId?: string | null;
  fileSizeBytes?: number;
  fileMimeType?: string;
  uploadedByUserId: string;
  uploadedByName: string;
  uploadedAt: string;
  techReviewerName: string | null;
  techReviewDate: string | null;
  techReviewOutcome: string | null;
  isTechnicallyVerified: boolean;
  isPublishedToOwner: boolean;
  publishedAt?: string | null;
  publishedByName?: string | null;
  isSuperseded: boolean;
  isWithdrawn: boolean;
  withdrawnAt?: string | null;
  withdrawnByName?: string | null;
  withdrawalReason?: string | null;
  requiresAcknowledgement: boolean;
  isAcknowledgedByOwner: boolean;
  acknowledgedAt: string | null;
}

export interface DocumentComment {
  id: string;
  authorId: string;
  authorRole: string;
  authorName: string;
  text: string;
  revision: string;
  timestamp: string;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  title: string;
  category: DocumentCategory;
  revisions: DocumentRevision[];
  comments: DocumentComment[];
  createdAt: string;
}

export interface UploadDocumentRevisionDto {
  projectId: string;
  docId?: string; // Optional: if omitted, creates a new document entry in register
  title: string;
  category: DocumentCategory;
  revision: string;
  fileName: string;
  fileSizeBytes?: number;
  fileMimeType?: string;
  fileUrl?: string;
  fileAssetId?: string | null;
  requiresAcknowledgement?: boolean;
  publishImmediately?: boolean;
}

export interface TechnicalCheckDto {
  docId: string;
  revisionId: string;
  outcome?: string;
}

export interface PublishRevisionDto {
  docId: string;
  revisionId: string;
}

export interface WithdrawRevisionDto {
  docId: string;
  revisionId: string;
  reason?: string;
}

export interface PostClarificationNoteDto {
  docId: string;
  revision: string;
  text: string;
}

export interface DocumentOpResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export const ALLOWED_DOCUMENT_EXTENSIONS = [
  '.pdf',
  '.dwg',
  '.dxf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
];

export const MAX_DOCUMENT_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
