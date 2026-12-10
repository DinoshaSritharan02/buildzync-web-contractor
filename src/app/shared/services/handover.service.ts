/**
 * BuildZync Construction Collaboration Platform
 * Milestone M8-02 — Contractor Handover Package Service
 *
 * Implements centralized reactive state using Angular Signals for Contractor PM
 * Handover Package assembly, completion evidence review, Owner return/correction workflow,
 * and exact-version publication to Owner mobile app.
 *
 * CRITICAL INVARIANTS ENFORCED:
 * 1. Draft ≠ Submitted.
 * 2. Submitted ≠ Owner Acknowledged.
 * 3. Returned ≠ Accepted (Returned package v1.0 remains immutable history; v2.0 is a correction draft).
 * 4. Owner Acknowledged ≠ Automatic frontend-controlled Project Completed (Dev2 M8-04 gate).
 * 5. PM-ONLY AUTHORITY: Non-PM roles (Site Supervisor, Site Engineer) are strictly forbidden from publishing.
 * 6. EXACT-VERSION PUBLICATION: Missing required items blocks publication with detailed error messages.
 */

import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { ContractorProjectsService } from './contractor-projects.service';
import {
  HandoverAsBuiltDrawing,
  HandoverChecklistCategory,
  HandoverChecklistItem,
  HandoverDocumentItem,
  HandoverOpResult,
  HandoverPackage,
  HandoverReadiness,
  HandoverWarrantyItem,
  PublishHandoverDto,
} from '../models/handover.model';

@Injectable({
  providedIn: 'root',
})
export class HandoverService {
  private readonly auth = inject(AuthContextService);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly projectsService = inject(ContractorProjectsService, { optional: true });

  // Reactive state
  readonly packages = signal<HandoverPackage[]>([]);
  readonly selectedProjectId = signal<string>('proj-active-001');
  readonly selectedPackageId = signal<string | null>(null);
  readonly activeCategoryFilter = signal<'ALL' | HandoverChecklistCategory>('ALL');
  readonly milestonesGate = signal<{ milestonesCompleted: boolean; completedCount: number; totalCount: number }>({
    milestonesCompleted: false,
    completedCount: 0,
    totalCount: 0,
  });
  private useFixturesOnly = false;

  loadProjectHandover(projectId: string): void {
    this.selectedProjectId.set(projectId);
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.http
      .get<{
        packages: HandoverPackage[];
        milestonesCompleted?: boolean;
        completedMilestonesCount?: number;
        totalMilestonesCount?: number;
      }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/handover`,
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          if (typeof res?.milestonesCompleted === 'boolean' || typeof res?.totalMilestonesCount === 'number') {
            this.milestonesGate.set({
              milestonesCompleted: res.milestonesCompleted === true,
              completedCount: res.completedMilestonesCount ?? 0,
              totalCount: res.totalMilestonesCount ?? 0,
            });
          }
          if (res?.packages) {
            this.packages.set(res.packages);
          }
        },
        error: () => {
          /* keep state */
        },
      });
  }

  initializeHandoverDraft(projectId: string): HandoverOpResult<HandoverPackage> {
    if (!this.isPm()) {
      return { ok: false, error: 'Only Contractor PM can initialize handover dossier.' };
    }
    const existing = this.packages().filter((p) => p.projectId === projectId);
    if (existing.length > 0) {
      return { ok: true, data: existing[0] };
    }
    const now = new Date().toISOString();
    const draft: HandoverPackage = {
      id: `hnd-pkg-${Date.now()}`,
      projectId,
      version: 'v1.0',
      status: 'Draft',
      submissionDate: null,
      submittedByName: null,
      acknowledgedAt: null,
      acknowledgedByOwnerName: null,
      returnReason: null,
      checklistItems: [
        {
          id: 'chk-warranties',
          category: 'Warranties',
          title: 'Manufacturer Equipment, Paint & Waterproofing Warranties',
          description: 'Signed product and applicator warranty certificates for Owner.',
          isRequired: true,
          isCompleted: false,
        },
        {
          id: 'chk-asbuilt',
          category: 'Drawings',
          title: 'Final As-Built Drawings & Technical Records',
          description: 'Final architectural, structural, or MEP record drawings.',
          isRequired: true,
          isCompleted: false,
        },
        {
          id: 'chk-completion',
          category: 'Statutory',
          title: 'Completion Certificate & Closeout Manuals',
          description: 'Practical completion confirmation, COC, and operating manuals.',
          isRequired: true,
          isCompleted: false,
        },
      ],
      warranties: [],
      asBuiltDrawings: [],
      documents: [],
      manualDocuments: [],
      completionEvidences: [],
      outstandingIssues: [],
      createdAt: now,
      updatedAt: now,
      isCurrentVersion: true,
    };
    this.packages.update((prev) => [draft, ...prev]);
    this.selectedPackageId.set(draft.id);
    this.syncHandoverAction(projectId, { action: 'save', notes: JSON.stringify(draft) });
    return { ok: true, data: draft };
  }

  hydrateForTesting(pkgs: HandoverPackage[], selectedProjectId = 'proj-active-001'): void {
    this.useFixturesOnly = true;
    this.packages.set([...pkgs]);
    this.selectedProjectId.set(selectedProjectId);
    this.selectedPackageId.set(null);
    this.activeCategoryFilter.set('ALL');
  }

  private syncHandoverAction(projectId: string, body: Record<string, unknown>): void {
    if (this.useFixturesOnly || !this.http || !projectId || !(this.auth?.isAuthenticated?.() ?? false)) return;
    this.http
      .post<{ packages?: HandoverPackage[] }>(
        `/v1/contractor/projects/${encodeURIComponent(projectId)}/handover/package`,
        body,
        { withCredentials: true },
      )
      .subscribe({
        next: (res) => {
          if (res?.packages) this.packages.set(res.packages);
        },
        error: () => undefined,
      });
  }

  /**
   * Computed list of packages for the selected project, sorted by creation date / version descending.
   */
  readonly currentProjectPackages = computed<HandoverPackage[]>(() => {
    const projId = this.selectedProjectId();
    return this.packages()
      .filter((pkg) => pkg.projectId === projId)
      .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
  });

  /**
   * Computed current package: either explicitly selected or defaults to the isCurrentVersion === true package.
   */
  readonly currentPackage = computed<HandoverPackage | null>(() => {
    const pkgs = this.currentProjectPackages();
    if (pkgs.length === 0) {
      return null;
    }

    const explicitId = this.selectedPackageId();
    if (explicitId) {
      const match = pkgs.find((p) => p.id === explicitId);
      if (match) {
        return match;
      }
    }

    // Default to the current version package or latest
    const current = pkgs.find((p) => p.isCurrentVersion);
    return current ?? pkgs[0];
  });

  /**
   * Computed flag indicating whether currently selected package is an immutable historical version.
   */
  readonly isHistoricalVersion = computed<boolean>(() => {
    const pkg = this.currentPackage();
    if (!pkg) {
      return false;
    }
    return !pkg.isCurrentVersion;
  });

  /**
   * Computed check if user is PM
   */
  readonly isPm = computed<boolean>(() => {
    return this.auth.isPM();
  });

  /**
   * Computed checklist progress for current package
   */
  readonly checklistProgress = computed(() => {
    const pkg = this.currentPackage();
    if (!pkg || !pkg.checklistItems) {
      return { total: 0, completed: 0, requiredTotal: 0, requiredCompleted: 0, percent: 0 };
    }

    const items = pkg.checklistItems;
    const total = items.length;
    const completed = items.filter((i) => i.isCompleted).length;
    const requiredTotal = items.filter((i) => i.isRequired).length;
    const requiredCompleted = items.filter((i) => i.isRequired && i.isCompleted).length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

    return { total, completed, requiredTotal, requiredCompleted, percent };
  });

  /**
   * Filtered checklist items by category
   */
  readonly filteredChecklistItems = computed<HandoverChecklistItem[]>(() => {
    const pkg = this.currentPackage();
    if (!pkg) {
      return [];
    }
    const filter = this.activeCategoryFilter();
    if (filter === 'ALL') {
      return pkg.checklistItems;
    }
    return pkg.checklistItems.filter((item) => item.category === filter);
  });

  /**
   * Computed Handover Readiness assessment
   * Strict validation rule:
   * - All required checklist items MUST be completed.
   * - At least 1 warranty certificate attached.
   * - At least 1 as-built drawing attached.
   * - All completion evidence rectifications must be resolved.
   */
  readonly readiness = computed<HandoverReadiness>(() => {
    const pkg = this.currentPackage();
    if (!pkg) {
      return {
        isReady: false,
        missingRequiredItems: ['No handover package loaded.'],
        milestonesComplete: false,
        checklistComplete: false,
        warrantiesAttached: false,
        asBuiltsAttached: false,
        unresolvedRectificationsCount: 0,
        summary: 'No handover package found for project.',
      };
    }

    const missing: string[] = [];

    // 1. Required Checklist items
    const incompleteRequired = pkg.checklistItems.filter((i) => i.isRequired && !i.isCompleted);
    for (const item of incompleteRequired) {
      missing.push(`Required Checklist: ${item.title}`);
    }
    const checklistComplete = incompleteRequired.length === 0;

    // 2. Warranties attached
    const warrantiesAttached = pkg.warranties.length > 0;
    if (!warrantiesAttached) {
      missing.push('Manufacturer Warranty Certificates: At least 1 warranty document required.');
    }

    // 3. As-Built Drawings attached
    const asBuiltsAttached = pkg.asBuiltDrawings.length > 0;
    if (!asBuiltsAttached) {
      missing.push('As-Built Drawings: At least 1 approved as-built drawing required.');
    }

    // 4. Rectifications
    const unresolvedRectifications = pkg.completionEvidences.filter(
      (ev) => !ev.isRectificationResolved,
    );
    if (unresolvedRectifications.length > 0) {
      missing.push(
        `Completion Evidence: ${unresolvedRectifications.length} unresolved defect/rectification item(s).`,
      );
    }

    // 5. Milestones completion gate
    const gate = this.milestonesGate();
    const projectMilestones =
      this.projectsService?.milestones().filter((m) => m.projectId === pkg.projectId) ?? [];
    const milestonesComplete = this.useFixturesOnly
      ? (projectMilestones.length > 0
          ? projectMilestones.every(
              (m) =>
                m.status === 'QualityAccepted' ||
                m.status === 'Completed' ||
                (m.percentComplete ?? 0) >= 100,
            )
          : true)
      : gate.totalCount > 0
        ? gate.milestonesCompleted
        : projectMilestones.length > 0
          ? projectMilestones.every(
              (m) =>
                m.status === 'QualityAccepted' ||
                m.status === 'Completed' ||
                (m.percentComplete ?? 0) >= 100,
            )
          : false;
    if (!milestonesComplete) {
      const doneStr = gate.totalCount > 0 ? ` (${gate.completedCount}/${gate.totalCount} milestones completed)` : '';
      missing.push(`Milestones${doneStr}: All project milestones & tasks must reach 100% Owner acceptance before publishing Handover.`);
    }

    const isReady =
      milestonesComplete &&
      checklistComplete &&
      warrantiesAttached &&
      asBuiltsAttached &&
      unresolvedRectifications.length === 0;

    let summary = 'Handover package meets all closeout readiness criteria.';
    if (!isReady) {
      summary = `Handover package has ${missing.length} blocking requirement(s) before Owner publication.`;
    }

    return {
      isReady,
      missingRequiredItems: missing,
      milestonesComplete,
      checklistComplete,
      warrantiesAttached,
      asBuiltsAttached,
      unresolvedRectificationsCount: unresolvedRectifications.length,
      summary,
    };
  });

  /**
   * Computed canEdit: PM only, current version, editable status (Draft or ReturnedForCompletion)
   */
  readonly canEdit = computed<boolean>(() => {
    const pkg = this.currentPackage();
    if (!pkg) {
      return false;
    }
    const isPmUser = this.isPm();
    const isCurrent = pkg.isCurrentVersion;
    const isEditableStatus =
      pkg.status === 'Draft' || pkg.status === 'ReturnedForCompletion';
    return isPmUser && isCurrent && isEditableStatus;
  });

  /**
   * Computed canPublish: PM only, canEdit, readiness.isReady
   */
  readonly canPublish = computed<boolean>(() => {
    const pkg = this.currentPackage();
    if (!pkg) {
      return false;
    }
    return this.canEdit() && this.readiness().isReady;
  });

  // --- ACTIONS ---

  /**
   * Switch active project ID
   */
  selectProject(projectId: string): void {
    this.selectedProjectId.set(projectId);
    this.selectedPackageId.set(null);
    this.activeCategoryFilter.set('ALL');
  }

  /**
   * Switch active package version
   */
  selectPackage(packageId: string | null): void {
    this.selectedPackageId.set(packageId);
  }

  /**
   * Set category filter
   */
  setCategoryFilter(category: 'ALL' | HandoverChecklistCategory): void {
    this.activeCategoryFilter.set(category);
  }

  /**
   * Toggle checklist item completion status (PM only, editable status)
   */
  toggleChecklistItem(handoverId: string, itemId: string): HandoverOpResult<HandoverChecklistItem> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can modify handover checklist items.' };
    }

    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }

    const pkg = pkgs[pkgIndex];
    if (!pkg.isCurrentVersion) {
      return { ok: false, error: 'Historical package versions are immutable.' };
    }

    if (pkg.status !== 'Draft' && pkg.status !== 'ReturnedForCompletion') {
      return {
        ok: false,
        error: `Cannot modify checklist in current status: ${pkg.status}. Package is already published or completed.`,
      };
    }

    const itemIndex = pkg.checklistItems.findIndex((i) => i.id === itemId);
    if (itemIndex === -1) {
      return { ok: false, error: 'Checklist item not found.' };
    }

    const item = pkg.checklistItems[itemIndex];
    const newStatus = !item.isCompleted;
    const currentUser = this.auth.currentUser();

    const updatedItem: HandoverChecklistItem = {
      ...item,
      isCompleted: newStatus,
      completedAt: newStatus ? new Date().toISOString() : null,
      completedByName: newStatus ? (currentUser?.fullName ?? 'Contractor PM') : null,
    };

    const updatedChecklist = [...pkg.checklistItems];
    updatedChecklist[itemIndex] = updatedItem;

    const updatedPackage: HandoverPackage = {
      ...pkg,
      checklistItems: updatedChecklist,
      updatedAt: new Date().toISOString(),
    };

    const newPackages = [...pkgs];
    newPackages[pkgIndex] = updatedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'toggleChecklist',
      checklistItemId: itemId,
      notes: JSON.stringify(updatedPackage),
    });

    return { ok: true, data: updatedItem };
  }

  /**
   * Add a new checklist item (PM only)
   */
  addChecklistItem(
    handoverId: string,
    item: Omit<HandoverChecklistItem, 'id'>,
  ): HandoverOpResult<HandoverChecklistItem> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can add checklist items.' };
    }

    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }

    const pkg = pkgs[pkgIndex];
    if (!pkg.isCurrentVersion || (pkg.status !== 'Draft' && pkg.status !== 'ReturnedForCompletion')) {
      return { ok: false, error: 'Package cannot be edited in current state.' };
    }

    const newItem: HandoverChecklistItem = {
      ...item,
      id: `chk-custom-${Date.now()}`,
    };

    const updatedPackage: HandoverPackage = {
      ...pkg,
      checklistItems: [...pkg.checklistItems, newItem],
      updatedAt: new Date().toISOString(),
    };

    const newPackages = [...pkgs];
    newPackages[pkgIndex] = updatedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'addChecklistItem',
      title: newItem.title,
      category: newItem.category,
      isRequired: newItem.isRequired,
      notes: JSON.stringify(updatedPackage),
    });

    return { ok: true, data: newItem };
  }

  /**
   * Add a warranty item (PM only, editable state)
   */
  addWarranty(
    handoverId: string,
    warranty: Omit<HandoverWarrantyItem, 'id'>,
  ): HandoverOpResult<HandoverWarrantyItem> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can attach warranty documents.' };
    }

    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }

    const pkg = pkgs[pkgIndex];
    if (!pkg.isCurrentVersion || (pkg.status !== 'Draft' && pkg.status !== 'ReturnedForCompletion')) {
      return { ok: false, error: 'Package cannot be edited in current state.' };
    }

    if (!warranty.title || !warranty.title.trim()) {
      return { ok: false, error: 'Warranty title is required.' };
    }

    if (!warranty.provider || !warranty.provider.trim()) {
      return { ok: false, error: 'Warranty provider is required.' };
    }

    const newWarranty: HandoverWarrantyItem = {
      ...warranty,
      id: `war-${Date.now()}`,
    };

    const updatedPackage: HandoverPackage = {
      ...pkg,
      warranties: [...pkg.warranties, newWarranty],
      updatedAt: new Date().toISOString(),
    };

    const newPackages = [...pkgs];
    newPackages[pkgIndex] = updatedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'addWarranty',
      title: newWarranty.title,
      provider: newWarranty.provider,
      durationYears: newWarranty.durationYears,
      issueDate: newWarranty.issueDate,
      expiryDate: newWarranty.expiryDate,
      fileName: newWarranty.fileName,
      notes: JSON.stringify(updatedPackage),
    });

    return { ok: true, data: newWarranty };
  }

  /**
   * Remove a warranty item (PM only, editable state)
   */
  removeWarranty(handoverId: string, warrantyId: string): HandoverOpResult<void> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can remove warranty documents.' };
    }

    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }

    const pkg = pkgs[pkgIndex];
    if (!pkg.isCurrentVersion || (pkg.status !== 'Draft' && pkg.status !== 'ReturnedForCompletion')) {
      return { ok: false, error: 'Package cannot be edited in current state.' };
    }

    const updatedPackage: HandoverPackage = {
      ...pkg,
      warranties: pkg.warranties.filter((w) => w.id !== warrantyId),
      updatedAt: new Date().toISOString(),
    };

    const newPackages = [...pkgs];
    newPackages[pkgIndex] = updatedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'removeWarranty',
      warrantyId,
      notes: JSON.stringify(updatedPackage),
    });

    return { ok: true };
  }

  /**
   * Add an as-built drawing (PM only, editable state)
   */
  addAsBuiltDrawing(
    handoverId: string,
    drawing: Omit<HandoverAsBuiltDrawing, 'id'>,
  ): HandoverOpResult<HandoverAsBuiltDrawing> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can attach as-built drawings.' };
    }

    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }

    const pkg = pkgs[pkgIndex];
    if (!pkg.isCurrentVersion || (pkg.status !== 'Draft' && pkg.status !== 'ReturnedForCompletion')) {
      return { ok: false, error: 'Package cannot be edited in current state.' };
    }

    if (!drawing.drawingNumber || !drawing.drawingNumber.trim()) {
      return { ok: false, error: 'Drawing number is required.' };
    }

    if (!drawing.title || !drawing.title.trim()) {
      return { ok: false, error: 'Drawing title is required.' };
    }

    const newDrawing: HandoverAsBuiltDrawing = {
      ...drawing,
      id: `asb-${Date.now()}`,
    };

    const updatedPackage: HandoverPackage = {
      ...pkg,
      asBuiltDrawings: [...pkg.asBuiltDrawings, newDrawing],
      updatedAt: new Date().toISOString(),
    };

    const newPackages = [...pkgs];
    newPackages[pkgIndex] = updatedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'addDrawing',
      drawingNumber: newDrawing.drawingNumber,
      title: newDrawing.title,
      discipline: newDrawing.discipline,
      revision: newDrawing.revision,
      fileName: newDrawing.fileName,
      notes: JSON.stringify(updatedPackage),
    });

    return { ok: true, data: newDrawing };
  }

  /**
   * Remove an as-built drawing (PM only, editable state)
   */
  removeAsBuiltDrawing(handoverId: string, drawingId: string): HandoverOpResult<void> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can remove as-built drawings.' };
    }

    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }

    const pkg = pkgs[pkgIndex];
    if (!pkg.isCurrentVersion || (pkg.status !== 'Draft' && pkg.status !== 'ReturnedForCompletion')) {
      return { ok: false, error: 'Package cannot be edited in current state.' };
    }

    const updatedPackage: HandoverPackage = {
      ...pkg,
      asBuiltDrawings: pkg.asBuiltDrawings.filter((d) => d.id !== drawingId),
      updatedAt: new Date().toISOString(),
    };

    const newPackages = [...pkgs];
    newPackages[pkgIndex] = updatedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'removeDrawing',
      drawingId,
      notes: JSON.stringify(updatedPackage),
    });

    return { ok: true };
  }

  addHandoverDocument(
    handoverId: string,
    doc: Omit<HandoverDocumentItem, 'id' | 'uploadedAt'>,
  ): HandoverOpResult<HandoverDocumentItem> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can attach handover documents.' };
    }
    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }
    const pkg = pkgs[pkgIndex];
    if (!pkg.isCurrentVersion || (pkg.status !== 'Draft' && pkg.status !== 'ReturnedForCompletion')) {
      return { ok: false, error: 'Package cannot be edited in current state.' };
    }
    if (!doc.title || !doc.title.trim()) {
      return { ok: false, error: 'Document title is required.' };
    }

    const newDoc: HandoverDocumentItem = {
      ...doc,
      id: `hdoc-${Date.now()}`,
      uploadedAt: new Date().toISOString().slice(0, 10),
    };
    const updatedPackage: HandoverPackage = {
      ...pkg,
      documents: [...(pkg.documents ?? []), newDoc],
      manualDocuments: [...pkg.manualDocuments, newDoc.title],
      updatedAt: new Date().toISOString(),
    };
    const newPackages = [...pkgs];
    newPackages[pkgIndex] = updatedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'addDocument',
      title: newDoc.title,
      category: newDoc.category,
      fileName: newDoc.fileName,
      notes: JSON.stringify(updatedPackage),
    });

    return { ok: true, data: newDoc };
  }

  removeHandoverDocument(handoverId: string, docId: string): HandoverOpResult<void> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can remove handover documents.' };
    }
    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }
    const pkg = pkgs[pkgIndex];
    if (!pkg.isCurrentVersion || (pkg.status !== 'Draft' && pkg.status !== 'ReturnedForCompletion')) {
      return { ok: false, error: 'Package cannot be edited in current state.' };
    }
    const updatedDocs = (pkg.documents ?? []).filter((d) => d.id !== docId);
    const updatedPackage: HandoverPackage = {
      ...pkg,
      documents: updatedDocs,
      updatedAt: new Date().toISOString(),
    };
    const newPackages = [...pkgs];
    newPackages[pkgIndex] = updatedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'removeDocument',
      notes: JSON.stringify(updatedPackage),
    });
    return { ok: true };
  }

  /**
   * Start Package Correction Workflow:
   * When an Owner returns a package (status: 'ReturnedForCompletion'):
   * 1. The returned package (e.g. v1.0) remains IMMUTABLE in history (isCurrentVersion becomes false).
   * 2. Spawns a new package revision (e.g. v2.0) with status 'Draft'.
   * 3. Retains all items from previous package so PM can add/correct missing items.
   */
  startCorrectionDraft(handoverId: string): HandoverOpResult<HandoverPackage> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can initiate package corrections.' };
    }

    const pkgs = this.packages();
    const pkg = pkgs.find((p) => p.id === handoverId);
    if (!pkg) {
      return { ok: false, error: 'Handover package not found.' };
    }

    if (pkg.status !== 'ReturnedForCompletion') {
      return {
        ok: false,
        error: `Cannot start correction on package with status '${pkg.status}'. Package must be 'ReturnedForCompletion'.`,
      };
    }

    // Determine next version number (e.g. v1.0 -> v2.0)
    const match = pkg.version.match(/v(\d+)\.(\d+)/);
    const major = match ? parseInt(match[1], 10) + 1 : 2;
    const newVersion = `v${major}.0`;

    // Mark current package as not current
    const updatedOldPackage: HandoverPackage = {
      ...pkg,
      isCurrentVersion: false,
      updatedAt: new Date().toISOString(),
    };

    // Deep copy checklist, warranties, and as-built drawings
    const newPackage: HandoverPackage = {
      id: `hnd-pkg-${Date.now()}-${newVersion}`,
      projectId: pkg.projectId,
      version: newVersion,
      status: 'Draft',
      submissionDate: null,
      submittedByName: null,
      acknowledgedAt: null,
      acknowledgedByOwnerName: null,
      returnReason: null,
      returnedAt: null,
      returnedByOwnerName: null,
      checklistItems: pkg.checklistItems.map((item) => ({ ...item })),
      warranties: pkg.warranties.map((w) => ({ ...w })),
      asBuiltDrawings: pkg.asBuiltDrawings.map((d) => ({ ...d })),
      manualDocuments: [...pkg.manualDocuments],
      completionEvidences: pkg.completionEvidences.map((e) => ({ ...e })),
      outstandingIssues: [],
      notes: `Corrected revision addressing Owner feedback: "${pkg.returnReason}"`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isCurrentVersion: true,
    };

    // Replace old package in list and prepend new package
    const updatedList = pkgs.map((p) => (p.id === pkg.id ? updatedOldPackage : p));
    updatedList.unshift(newPackage);

    this.packages.set(updatedList);
    this.selectedPackageId.set(newPackage.id);
    this.syncHandoverAction(pkg.projectId, { action: 'openCorrection' });

    return { ok: true, data: newPackage };
  }

  /**
   * Publish Handover Package to Owner (Exact-Version Publication)
   * Enforces:
   * 1. PM Authority
   * 2. Package readiness: 0 missing required items
   * 3. Exact version matching
   * 4. Confirmation acknowledgement checkbox checked
   * 5. Transitions status to 'Submitted'
   */
  publishHandover(dto: PublishHandoverDto): HandoverOpResult<HandoverPackage> {
    if (!this.isPm()) {
      return { ok: false, error: 'Unauthorized: Only Contractor PM can publish handover packages to the Owner.' };
    }

    if (!dto.confirmationAcknowledgement) {
      return {
        ok: false,
        error: 'Confirmation acknowledgement is required before publishing handover package.',
      };
    }

    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === dto.handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }

    const pkg = pkgs[pkgIndex];
    if (pkg.projectId !== dto.projectId) {
      return { ok: false, error: 'Handover package does not belong to the active project.' };
    }

    if (pkg.version !== dto.version) {
      return {
        ok: false,
        error: `Exact version mismatch: requested '${dto.version}' but package is '${pkg.version}'.`,
      };
    }

    if (pkg.status === 'Submitted' || pkg.status === 'Acknowledged' || pkg.status === 'Completed') {
      return {
        ok: false,
        error: `Cannot publish package in current status '${pkg.status}'. It has already been submitted or completed.`,
      };
    }

    if (!this.readiness().milestonesComplete) {
      return {
        ok: false,
        error: 'All project milestones & tasks must reach 100% Owner acceptance before publishing Handover.',
      };
    }

    // Verify readiness
    const incompleteRequired = pkg.checklistItems.filter((i) => i.isRequired && !i.isCompleted);
    if (incompleteRequired.length > 0) {
      const titles = incompleteRequired.map((i) => i.title).join(', ');
      return {
        ok: false,
        error: `Missing required closeout items: ${titles}. All required checklist items must be completed before publication.`,
      };
    }

    if (pkg.warranties.length === 0) {
      return {
        ok: false,
        error: 'Missing warranty documents. At least one manufacturer warranty certificate must be attached.',
      };
    }

    if (pkg.asBuiltDrawings.length === 0) {
      return {
        ok: false,
        error: 'Missing as-built drawings. At least one approved as-built drawing must be attached.',
      };
    }

    const unresolved = pkg.completionEvidences.filter((e) => !e.isRectificationResolved);
    if (unresolved.length > 0) {
      return {
        ok: false,
        error: `Cannot publish: ${unresolved.length} completion rectifications remain unresolved.`,
      };
    }

    const currentUser = this.auth.currentUser();
    const now = new Date().toISOString();

    const publishedPackage: HandoverPackage = {
      ...pkg,
      status: 'Submitted',
      submissionDate: now,
      submittedByName: currentUser?.fullName ?? 'Kasun Perera (PM)',
      notes: dto.notes ?? pkg.notes,
      updatedAt: now,
    };

    const newPackages = [...pkgs];
    newPackages[pkgIndex] = publishedPackage;
    this.packages.set(newPackages);
    this.syncHandoverAction(pkg.projectId, {
      action: 'publish',
      notes: JSON.stringify(publishedPackage),
    });

    return { ok: true, data: publishedPackage };
  }

  /**
   * Simulate Owner decision for dev / testing workflow:
   * Decision 'Acknowledge':
   * - Transitions to 'Acknowledged' with owner details.
   * - NOTE: Does NOT mutate project status to Completed! Backend Dev2 M8-04 owns final completion gate.
   *
   * Decision 'Return':
   * - Transitions to 'ReturnedForCompletion' with returnReason and timestamp.
   */
  simulateOwnerDecision(
    handoverId: string,
    decision: 'Acknowledge' | 'Return',
    returnReason?: string,
  ): HandoverOpResult<HandoverPackage> {
    const pkgs = this.packages();
    const pkgIndex = pkgs.findIndex((p) => p.id === handoverId);
    if (pkgIndex === -1) {
      return { ok: false, error: 'Handover package not found.' };
    }

    const pkg = pkgs[pkgIndex];
    const now = new Date().toISOString();

    if (decision === 'Acknowledge') {
      const updated: HandoverPackage = {
        ...pkg,
        status: 'Acknowledged',
        acknowledgedAt: now,
        acknowledgedByOwnerName: 'Dr. Priyantha Silva (Owner)',
        updatedAt: now,
      };
      const newPackages = [...pkgs];
      newPackages[pkgIndex] = updated;
      this.packages.set(newPackages);
      return { ok: true, data: updated };
    } else {
      const reason =
        returnReason ||
        'Owner review indicated outstanding item: please attach signed municipal COC and drainage warranty.';
      const updated: HandoverPackage = {
        ...pkg,
        status: 'ReturnedForCompletion',
        returnReason: reason,
        returnedAt: now,
        returnedByOwnerName: 'Dr. Priyantha Silva (Owner)',
        updatedAt: now,
      };
      const newPackages = [...pkgs];
      newPackages[pkgIndex] = updated;
      this.packages.set(newPackages);
      return { ok: true, data: updated };
    }
  }

  /**
   * Reset state to empty defaults
   */
  resetState(): void {
    this.packages.set([]);
    this.selectedProjectId.set('proj-active-001');
    this.selectedPackageId.set(null);
    this.activeCategoryFilter.set('ALL');
  }
}
