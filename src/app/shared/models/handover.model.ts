/**
 * BuildZync Construction Collaboration Platform
 * Milestone M8-02 — Contractor Handover Package Models & DTOs
 *
 * Governs:
 * - CON-SCR-024: Digital Handover & Closeout Workspace
 * - Closeout Checklist with category groupings and required/optional flags
 * - Manufacturer Warranty Certificates & As-Built Drawing Sets
 * - Construction Completion Evidence references
 * - Handover Readiness Validation & Missing Required Items
 * - Exact-Version Publication to Owner Mobile App (OWN-SCR-031)
 * - Owner Return-for-Correction Workflow with danger banner & reason
 * - Immutable Package Version History (v1.0 -> v2.0)
 * - Final Project Completion State Display (Dev2 M8-04 authoritative gate)
 */

export type HandoverStatus =
  | 'Draft'
  | 'Submitted'
  | 'ReturnedForCompletion'
  | 'Acknowledged'
  | 'Completed';

export type HandoverChecklistCategory =
  | 'Drawings'
  | 'Statutory'
  | 'Warranties'
  | 'Manuals'
  | 'Signoffs';

export interface HandoverChecklistItem {
  id: string;
  category: HandoverChecklistCategory;
  title: string;
  description: string;
  isRequired: boolean;
  isCompleted: boolean;
  completedAt?: string | null;
  completedByName?: string | null;
  linkedDocId?: string | null;
  linkedDocTitle?: string | null;
  linkedDocType?: 'AsBuilt' | 'Warranty' | 'Manual' | 'StatutoryCertificate' | 'TaskEvidence';
}

export interface HandoverWarrantyItem {
  id: string;
  title: string;
  provider: string; // e.g. "Sika Waterproofing Lanka", "SolarTech PV"
  durationYears: number;
  issueDate: string;
  expiryDate: string;
  documentUrl?: string;
  fileName: string;
  fileSizeBytes?: number;
  docId?: string; // Links to M6-06 Document Library
  revisionId?: string;
}

export interface HandoverAsBuiltDrawing {
  id: string;
  drawingNumber: string;
  title: string;
  discipline: 'Architectural' | 'Structural' | 'MEP';
  revision: string;
  publishedDate: string;
  documentUrl?: string;
  fileName: string;
  docId?: string; // Links to M6-06 Document Library
  revisionId?: string;
  status: 'APPROVED_FOR_CONSTRUCTION' | 'AS_BUILT_FINAL';
}

export type HandoverDocumentCategory =
  | 'Warranty'
  | 'CompletionCertificate'
  | 'StatutoryCOC'
  | 'Manual'
  | 'TestReport'
  | 'Other';

export interface HandoverDocumentItem {
  id: string;
  title: string;
  category: HandoverDocumentCategory;
  fileName: string;
  documentUrl?: string;
  fileAssetId?: string;
  uploadedAt: string;
  notes?: string;
}

export interface HandoverCompletionEvidence {
  id: string;
  milestoneId: string;
  milestoneTitle: string;
  taskId?: string;
  taskTitle?: string;
  description: string;
  verifiedBy: string;
  verifiedAt: string;
  photoUrls: string[];
  isRectificationResolved: boolean;
}

export interface HandoverPackage {
  id: string;
  projectId: string;
  version: string; // e.g. "v1.0", "v2.0"
  status: HandoverStatus;
  submissionDate: string | null;
  submittedByName?: string | null;
  acknowledgedAt: string | null;
  acknowledgedByOwnerName?: string | null;
  returnReason: string | null;
  returnedAt?: string | null;
  returnedByOwnerName?: string | null;
  checklistItems: HandoverChecklistItem[];
  warranties: HandoverWarrantyItem[];
  asBuiltDrawings: HandoverAsBuiltDrawing[];
  documents?: HandoverDocumentItem[];
  manualDocuments: string[];
  completionEvidences: HandoverCompletionEvidence[];
  outstandingIssues: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
  isCurrentVersion: boolean;
}

export interface HandoverReadiness {
  isReady: boolean;
  missingRequiredItems: string[];
  milestonesComplete: boolean;
  checklistComplete: boolean;
  warrantiesAttached: boolean;
  asBuiltsAttached: boolean;
  unresolvedRectificationsCount: number;
  summary: string;
}

export interface PublishHandoverDto {
  handoverId: string;
  projectId: string;
  version: string;
  confirmationAcknowledgement: boolean;
  notes?: string;
}

export interface HandoverOpResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}
