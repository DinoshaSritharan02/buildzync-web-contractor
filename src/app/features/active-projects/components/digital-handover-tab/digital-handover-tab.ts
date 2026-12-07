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
  HandoverPackage,
  HandoverWarrantyItem,
} from '../../../../shared/models/handover.model';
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
  private readonly auth = inject(AuthContextService);
  readonly i18n = inject(I18nService);

  // Active section inside Digital Handover tab
  readonly activeSection = signal<'checklist' | 'drawings' | 'warranties' | 'evidence' | 'history'>('checklist');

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
  }>({
    title: '',
    provider: '',
    durationYears: 5,
    issueDate: new Date().toISOString().slice(0, 10),
    expiryDate: new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    fileName: '',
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
  }>({
    drawingNumber: '',
    title: '',
    discipline: 'MEP',
    revision: 'Rev A',
    publishedDate: new Date().toISOString().slice(0, 10),
    fileName: '',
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
  setSection(section: 'checklist' | 'drawings' | 'warranties' | 'evidence' | 'history'): void {
    this.activeSection.set(section);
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
    });
    this.showAddWarrantyModal.set(true);
  }

  closeAddWarrantyModal(): void {
    this.showAddWarrantyModal.set(false);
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

    const result = this.handoverService.addWarranty(pkg.id, {
      title: form.title.trim(),
      provider: form.provider.trim(),
      durationYears: Number(form.durationYears),
      issueDate: form.issueDate,
      expiryDate: form.expiryDate,
      fileName,
      documentUrl: `/v1/contractor/projects/${encodeURIComponent(pkg.projectId)}/handover/documents/${encodeURIComponent(fileName)}`,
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

    const result = this.handoverService.addAsBuiltDrawing(pkg.id, {
      drawingNumber: form.drawingNumber.trim(),
      title: form.title.trim(),
      discipline: form.discipline,
      revision: form.revision.trim() || 'Rev A',
      publishedDate: form.publishedDate,
      fileName,
      status: 'AS_BUILT_FINAL',
      documentUrl: `/v1/contractor/projects/${encodeURIComponent(pkg.projectId)}/handover/documents/${encodeURIComponent(fileName)}`,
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

  // --- Document Preview ---
  previewDocument(doc: { title: string; type: string; fileName?: string; url?: string }): void {
    this.previewDoc.set(doc);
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
