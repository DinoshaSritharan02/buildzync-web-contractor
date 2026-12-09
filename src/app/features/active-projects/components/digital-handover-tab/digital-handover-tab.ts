/**
 * BuildZync Construction Collaboration Platform
 * Milestone M8-02 — Contractor Handover Package Assembly, Completion Evidence & Publication UI
 * Screen: CON-SCR-024 (/contractor/projects/:projectId?tab=quality)
 *
 * Implements:
 * - Executive Digital Handover Ribbon & KPI Cards (Version, Checklist, Warranties, As-Builts)
 * - Prototype-exact Returned Reason Danger Banner & "Start Package Correction" CTA
 * - Missing Required Items Blocking Alerts & Handover Readiness Indicator
 * - Categorized Closeout Checklist (Drawings, Statutory, Warranties, Manuals, Signoffs)
 * - As-Built Drawing Sets Register with Discipline Badges & Document Preview
 * - Manufacturer Warranty Certificates Register with Coverage Durations
 * - Construction Completion Evidence & Rectification Sign-offs
 * - Exact-Version Publish to Owner Modal with Mandatory Confirmation Checkbox
 * - Immutable Version History Audit Trail (v1.0 -> v2.0)
 * - Role-Scoped Security: Site Supervisor has strict read-only access with zero commercial data
 * - Strict Invariant: Front-end NEVER directly mutates Project status to COMPLETED (Dev2 M8-04 gate)
 */

import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  HandoverAsBuiltDrawing,
  HandoverChecklistCategory,
  HandoverChecklistItem,
  HandoverDocumentCategory,
  HandoverDocumentItem,
  HandoverPackage,
  HandoverWarrantyItem,
} from '../../../../shared/models/handover.model';
import { FileStorageService } from '../../../../shared/services/file-storage.service';
import { HandoverService } from '../../../../shared/services/handover.service';

@Component({
  selector: 'app-digital-handover-tab',
  standalone: true,
  imports: [CommonModule, FormsModule, BzIconComponent, StatusBadgeComponent, TranslatePipe],
  templateUrl: './digital-handover-tab.html',
  styleUrls: ['./digital-handover-tab.scss'],
})
export class DigitalHandoverTabComponent implements OnInit {
  readonly projectId = input.required<string>();
  readonly handoverService = inject(HandoverService);
  private readonly fileStorage = inject(FileStorageService);
  private readonly auth = inject(AuthContextService);
  readonly i18n = inject(I18nService);

  // Active section inside Digital Handover tab
  readonly activeSection = signal<'checklist' | 'drawings' | 'warranties' | 'documents' | 'evidence' | 'history'>('checklist');
  readonly milestonesGate = computed(() => this.handoverService.milestonesGate());
  readonly uploadingModalFile = signal<boolean>(false);

  // Role permissions
  readonly isPm = computed<boolean>(() => this.handoverService.isPm());
  readonly isSupervisor = computed<boolean>(() => this.auth.isSupervisor());

  // Package computed shortcuts
  readonly currentPackage = computed<HandoverPackage | null>(() => this.handoverService.currentPackage());
  readonly packages = computed<HandoverPackage[]>(() => this.handoverService.currentProjectPackages());
  readonly readiness = computed(() => this.handoverService.readiness());
  readonly progress = computed(() => this.handoverService.checklistProgress());
  readonly isHistorical = computed<boolean>(() => this.handoverService.isHistoricalVersion());
  readonly canEdit = computed<boolean>(() => this.handoverService.canEdit());
  readonly canPublish = computed<boolean>(() => this.handoverService.canPublish());

  // Category filter
  readonly activeCategory = computed(() => this.handoverService.activeCategoryFilter());
  readonly filteredChecklist = computed(() => this.handoverService.filteredChecklistItems());

  // UI Modals
  readonly showPublishModal = signal<boolean>(false);
  readonly publishConfirmAck = signal<boolean>(false);
  readonly publishNotes = signal<string>('');
  readonly publishErrorMessage = signal<string | null>(null);
  readonly publishSuccessMessage = signal<string | null>(null);

  // Add Warranty Modal
  readonly showAddWarrantyModal = signal<boolean>(false);
  readonly warrantyForm = signal<{
    title: string;
    provider: string;
    durationYears: number;
    issueDate: string;
    expiryDate: string;
    fileName: string;
    documentUrl?: string;
    fileAssetId?: string;
  }>({
    title: '',
    provider: '',
    durationYears: 5,
    issueDate: new Date().toISOString().slice(0, 10),
    expiryDate: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    fileName: '',
    documentUrl: '',
    fileAssetId: '',
  });

  // Add Drawing Modal
  readonly showAddDrawingModal = signal<boolean>(false);
  readonly drawingForm = signal<{
    drawingNumber: string;
    title: string;
    discipline: 'Architectural' | 'Structural' | 'MEP';
    revision: string;
    publishedDate: string;
    fileName: string;
    documentUrl?: string;
    fileAssetId?: string;
  }>({
    drawingNumber: '',
    title: '',
    discipline: 'MEP',
    revision: 'Rev A',
    publishedDate: new Date().toISOString().slice(0, 10),
    fileName: '',
    documentUrl: '',
    fileAssetId: '',
  });

  // Add General Handover Document / COC / Manual Modal
  readonly showAddDocModal = signal<boolean>(false);
  readonly docForm = signal<{
    title: string;
    category: HandoverDocumentCategory;
    fileName: string;
    documentUrl: string;
    fileAssetId: string;
    notes: string;
  }>({
    title: '',
    category: 'CompletionCertificate',
    fileName: '',
    documentUrl: '',
    fileAssetId: '',
    notes: '',
  });

  // Document Preview Modal
  readonly showPreviewModal = signal<boolean>(false);
  readonly previewDoc = signal<{
    title: string;
    type: string;
    fileName?: string;
    url?: string;
  } | null>(null);

  // Dev / Testing Owner Simulation Modal
  readonly showSimulateModal = signal<boolean>(false);
  readonly simulateDecision = signal<'Acknowledge' | 'Return'>('Acknowledge');
  readonly simulateReason = signal<string>(
    'As-built drainage drawing is incomplete and waterproofing warranty card is required.',
  );

  constructor() {
    // Keep project selection in sync when input changes
    effect(() => {
      const pid = this.projectId();
      if (pid) {
        this.handoverService.loadProjectHandover(pid);
      }
    });
  }

  ngOnInit(): void {
    if (this.projectId()) {
      this.handoverService.loadProjectHandover(this.projectId());
    }
  }

  // --- Filter & Navigation ---
  setSection(section: 'checklist' | 'drawings' | 'warranties' | 'documents' | 'evidence' | 'history'): void {
    this.activeSection.set(section);
  }

  initializeDraftPackage(): void {
    this.clearAlerts();
    const res = this.handoverService.initializeHandoverDraft(this.projectId());
    if (!res.ok && res.error) {
      this.publishErrorMessage.set(res.error);
    }
  }

  setCategoryFilter(category: 'ALL' | HandoverChecklistCategory): void {
    this.handoverService.setCategoryFilter(category);
  }

  selectVersion(packageId: string): void {
    this.handoverService.selectPackage(packageId);
  }

  // --- Checklist Toggle ---
  toggleItem(itemId: string): void {
    const pkg = this.currentPackage();
    if (!pkg) return;
    this.publishErrorMessage.set(null);
    const result = this.handoverService.toggleChecklistItem(pkg.id, itemId);
    if (!result.ok && result.error) {
      this.publishErrorMessage.set(result.error);
    }
  }

  // --- Correction Draft ---
  onStartCorrection(): void {
    const pkg = this.currentPackage();
    if (!pkg) return;
    this.publishErrorMessage.set(null);
    const result = this.handoverService.startCorrectionDraft(pkg.id);
    if (result.ok && result.data) {
      this.publishSuccessMessage.set(
        this.i18n.t('handover.msgCorrectionCreated', { ver: result.data.version }),
      );
      this.activeSection.set('checklist');
    } else if (result.error) {
      this.publishErrorMessage.set(result.error);
    }
  }

  // --- Publish Modal Actions ---
  openPublishModal(): void {
    this.publishConfirmAck.set(false);
    this.publishNotes.set('');
    this.publishErrorMessage.set(null);
    this.showPublishModal.set(true);
  }

  closePublishModal(): void {
    this.showPublishModal.set(false);
    this.publishErrorMessage.set(null);
  }

  confirmPublish(): void {
    const pkg = this.currentPackage();
    if (!pkg) return;

    this.publishErrorMessage.set(null);

    const result = this.handoverService.publishHandover({
      handoverId: pkg.id,
      projectId: pkg.projectId,
      version: pkg.version,
      confirmationAcknowledgement: this.publishConfirmAck(),
      notes: this.publishNotes(),
    });

    if (result.ok) {
      this.showPublishModal.set(false);
      this.publishSuccessMessage.set(
        this.i18n.t('handover.msgHandoverPublished', { ver: pkg.version }),
      );
    } else {
      this.publishErrorMessage.set(result.error ?? this.i18n.t('handover.errPublishFailed'));
    }
  }

  // --- Warranty Actions ---
  openAddWarrantyModal(): void {
    this.warrantyForm.set({
      title: '',
      provider: '',
      durationYears: 5,
      issueDate: new Date().toISOString().slice(0, 10),
      expiryDate: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      fileName: '',
      documentUrl: '',
      fileAssetId: '',
    });
    this.showAddWarrantyModal.set(true);
  }

  closeAddWarrantyModal(): void {
    this.showAddWarrantyModal.set(false);
  }

  async onModalFilePicked(target: 'warranty' | 'drawing' | 'document', event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) return;
    this.uploadingModalFile.set(true);
    this.publishErrorMessage.set(null);
    try {
      let fileUrl = `/v1/contractor/projects/${encodeURIComponent(this.projectId())}/handover/documents/${encodeURIComponent(file.name)}`;
      let fileAssetId = '';
      if (this.fileStorage.canUploadOverHttp()) {
        const uploaded = await this.fileStorage.uploadFile(file, {
          category: 'ProjectDocument',
          projectId: this.projectId(),
          accessClass: 'OwnerShared',
        });
        fileAssetId = uploaded.fileAssetId;
        fileUrl = `/v1/files/${encodeURIComponent(uploaded.fileAssetId)}/download-url`;
      }
      if (target === 'warranty') {
        this.warrantyForm.update((f) => ({ ...f, fileName: file.name, documentUrl: fileUrl, fileAssetId }));
      } else if (target === 'drawing') {
        this.drawingForm.update((f) => ({ ...f, fileName: file.name, documentUrl: fileUrl, fileAssetId }));
      } else {
        this.docForm.update((f) => ({ ...f, fileName: file.name, documentUrl: fileUrl, fileAssetId }));
      }
    } catch (err) {
      this.publishErrorMessage.set(err instanceof Error ? err.message : 'Failed to upload handover file.');
    } finally {
      this.uploadingModalFile.set(false);
      if (input) input.value = '';
    }
  }

  saveWarranty(): void {
    const pkg = this.currentPackage();
    if (!pkg) return;
    const form = this.warrantyForm();

    if (!form.title.trim()) {
      this.publishErrorMessage.set(this.i18n.t('handover.errWarrantyTitleReq'));
      return;
    }
    if (!form.provider.trim()) {
      this.publishErrorMessage.set(this.i18n.t('handover.errWarrantyProviderReq'));
      return;
    }

    const fileName = form.fileName.trim() || `${form.title.replace(/\s+/g, '-')}-Warranty.pdf`;
    const documentUrl =
      (form.documentUrl ?? '').trim() ||
      `/v1/contractor/projects/${encodeURIComponent(pkg.projectId)}/handover/documents/${encodeURIComponent(fileName)}`;

    const result = this.handoverService.addWarranty(pkg.id, {
      title: form.title.trim(),
      provider: form.provider.trim(),
      durationYears: Number(form.durationYears),
      issueDate: form.issueDate,
      expiryDate: form.expiryDate,
      fileName,
      documentUrl,
      docId: form.fileAssetId || undefined,
    });

    if (result.ok) {
      this.showAddWarrantyModal.set(false);
      this.publishSuccessMessage.set(
        this.i18n.t('handover.msgWarrantyAdded', { title: form.title }),
      );
    } else {
      this.publishErrorMessage.set(result.error ?? this.i18n.t('handover.errAddWarranty'));
    }
  }

  removeWarranty(warrantyId: string): void {
    const pkg = this.currentPackage();
    if (!pkg) return;
    this.handoverService.removeWarranty(pkg.id, warrantyId);
  }

  // --- As-Built Drawing Actions ---
  openAddDrawingModal(): void {
    this.drawingForm.set({
      drawingNumber: '',
      title: '',
      discipline: 'MEP',
      revision: 'Rev A',
      publishedDate: new Date().toISOString().slice(0, 10),
      fileName: '',
      documentUrl: '',
      fileAssetId: '',
    });
    this.showAddDrawingModal.set(true);
  }

  closeAddDrawingModal(): void {
    this.showAddDrawingModal.set(false);
  }

  saveDrawing(): void {
    const pkg = this.currentPackage();
    if (!pkg) return;
    const form = this.drawingForm();

    if (!form.drawingNumber.trim()) {
      this.publishErrorMessage.set(this.i18n.t('handover.errDrawingNumReq'));
      return;
    }
    if (!form.title.trim()) {
      this.publishErrorMessage.set(this.i18n.t('handover.errDrawingTitleReq'));
      return;
    }

    const fileName =
      form.fileName.trim() || `${form.drawingNumber.replace(/\s+/g, '-')}-AsBuilt.pdf`;
    const documentUrl =
      (form.documentUrl ?? '').trim() ||
      `/v1/contractor/projects/${encodeURIComponent(pkg.projectId)}/handover/documents/${encodeURIComponent(fileName)}`;

    const result = this.handoverService.addAsBuiltDrawing(pkg.id, {
      drawingNumber: form.drawingNumber.trim(),
      title: form.title.trim(),
      discipline: form.discipline,
      revision: form.revision.trim() || 'Rev A',
      publishedDate: form.publishedDate,
      fileName,
      status: 'AS_BUILT_FINAL',
      documentUrl,
      docId: form.fileAssetId || undefined,
    });

    if (result.ok) {
      this.showAddDrawingModal.set(false);
      this.publishSuccessMessage.set(
        this.i18n.t('handover.msgDrawingAdded', { num: form.drawingNumber }),
      );
    } else {
      this.publishErrorMessage.set(result.error ?? this.i18n.t('handover.errAddDrawing'));
    }
  }

  removeDrawing(drawingId: string): void {
    const pkg = this.currentPackage();
    if (!pkg) return;
    this.handoverService.removeAsBuiltDrawing(pkg.id, drawingId);
  }

  // --- General Closeout Documents Actions ---
  openAddDocModal(): void {
    this.docForm.set({
      title: '',
      category: 'CompletionCertificate',
      fileName: '',
      documentUrl: '',
      fileAssetId: '',
      notes: '',
    });
    this.showAddDocModal.set(true);
  }

  closeAddDocModal(): void {
    this.showAddDocModal.set(false);
  }

  saveHandoverDoc(): void {
    const pkg = this.currentPackage();
    if (!pkg) return;
    const form = this.docForm();
    if (!form.title.trim()) {
      this.publishErrorMessage.set('Document title is required.');
      return;
    }
    const fileName = form.fileName.trim() || `${form.title.trim().replace(/\s+/g, '-')}.pdf`;
    const documentUrl =
      form.documentUrl.trim() ||
      `/v1/contractor/projects/${encodeURIComponent(pkg.projectId)}/handover/documents/${encodeURIComponent(fileName)}`;

    const result = this.handoverService.addHandoverDocument(pkg.id, {
      title: form.title.trim(),
      category: form.category,
      fileName,
      documentUrl,
      fileAssetId: form.fileAssetId || undefined,
      notes: form.notes.trim() || undefined,
    });
    if (result.ok) {
      this.showAddDocModal.set(false);
      this.publishSuccessMessage.set(`Attached "${form.title.trim()}" to Digital Handover Dossier.`);
    } else {
      this.publishErrorMessage.set(result.error ?? 'Failed to attach handover document.');
    }
  }

  removeHandoverDoc(docId: string): void {
    const pkg = this.currentPackage();
    if (!pkg) return;
    this.handoverService.removeHandoverDocument(pkg.id, docId);
  }

  // --- Document Preview ---
  async previewDocument(doc: { title: string; type: string; fileName?: string; url?: string }): Promise<void> {
    let resolvedUrl = doc.url;
    const assetMatch = doc.url?.match(/\/v1\/files\/([^/?#]+)\/download-url/i);
    if (assetMatch?.[1] && this.fileStorage.canUploadOverHttp()) {
      try {
        const res = await this.fileStorage.getDownloadUrl(decodeURIComponent(assetMatch[1]), true);
        resolvedUrl = res.downloadUrl;
      } catch {
        // Fallback to raw url
      }
    }
    this.previewDoc.set({ ...doc, url: resolvedUrl });
    this.showPreviewModal.set(true);
  }

  closePreviewModal(): void {
    this.showPreviewModal.set(false);
    this.previewDoc.set(null);
  }

  // --- Simulate Owner Decision ---
  openSimulateModal(): void {
    this.showSimulateModal.set(true);
  }

  closeSimulateModal(): void {
    this.showSimulateModal.set(false);
  }

  confirmSimulate(): void {
    const pkg = this.currentPackage();
    if (!pkg) return;

    const result = this.handoverService.simulateOwnerDecision(
      pkg.id,
      this.simulateDecision(),
      this.simulateReason(),
    );

    if (result.ok) {
      this.showSimulateModal.set(false);
      if (this.simulateDecision() === 'Acknowledge') {
        this.publishSuccessMessage.set(
          this.i18n.t('handover.msgSimAcknowledged', { ver: pkg.version }),
        );
      } else {
        this.publishSuccessMessage.set(
          this.i18n.t('handover.msgSimReturned', { ver: pkg.version }),
        );
      }
    }
  }

  clearAlerts(): void {
    this.publishErrorMessage.set(null);
    this.publishSuccessMessage.set(null);
  }
}
