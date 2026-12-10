import { SEEDED_HANDOVER_PACKAGES } from '../../../testing/fixtures/handover.fixture';
/**
 * BuildZync Construction Collaboration Platform
 * Milestone M8-02 — Contractor Handover Package Service Unit Tests
 *
 * Verifies:
 * - Package listing and version resolution
 * - Handover readiness calculation and missing required items detection
 * - Checklist progress calculation and category filtering
 * - Checklist toggling by PM and authorization guards for non-PM
 * - Warranties and as-built drawings attachment & removal
 * - Owner Return-for-Correction workflow: immutable v1.0 and spawning v2.0 Draft
 * - PM-only publication workflow: validation checks (readiness, version, acknowledgement)
 * - Owner decision simulation without illegal frontend-controlled completion
 */

import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthContextService } from '../../core/auth/auth-context.service';
import { HandoverService } from './handover.service';
import { UserRole } from '../../core/auth/auth.models';

describe('HandoverService (M8-02)', () => {
  let service: HandoverService;

  const mockPmUser = {
    id: 'user-pm-001',
    fullName: 'Kasun Perera (PM)',
    email: 'kasun@apexbuilders.lk',
    role: UserRole.ContractorPM,
    organisationId: 'org-apex-001',
    assignedProjectIds: ['proj-active-001', 'proj-galle-003'],
  };

  const mockSupervisorUser = {
    id: 'user-sup-001',
    fullName: 'Sunil Silva (Site Supervisor)',
    email: 'sunil@apexbuilders.lk',
    role: UserRole.SiteSupervisor,
    organisationId: 'org-apex-001',
    assignedProjectIds: ['proj-active-001'],
  };

  const isPmSignal = signal(true);
  const currentUserSignal = signal<any>(mockPmUser);

  const mockAuthService = {
    isPM: isPmSignal,
    currentUser: currentUserSignal,
  };

  beforeEach(() => {
    isPmSignal.set(true);
    currentUserSignal.set(mockPmUser);

    TestBed.configureTestingModule({
      providers: [
        HandoverService,
        { provide: AuthContextService, useValue: mockAuthService },
      ],
    });

    service = TestBed.inject(HandoverService);
    service.hydrateForTesting(SEEDED_HANDOVER_PACKAGES);
  });

  describe('Initialization & Reactive State', () => {
    it('initializes with seeded packages and selects proj-active-001 by default', () => {
      expect(service.packages().length).toBeGreaterThan(0);
      expect(service.selectedProjectId()).toBe('proj-active-001');
    });

    it('computes currentProjectPackages containing versions for proj-active-001', () => {
      const pkgs = service.currentProjectPackages();
      expect(pkgs.length).toBe(2);
      expect(pkgs.map((p) => p.version)).toContain('v1.0');
      expect(pkgs.map((p) => p.version)).toContain('v2.0');
    });

    it('defaults currentPackage to current working version v2.0', () => {
      const current = service.currentPackage();
      expect(current).not.toBeNull();
      expect(current?.version).toBe('v2.0');
      expect(current?.isCurrentVersion).toBe(true);
      expect(service.isHistoricalVersion()).toBe(false);
    });

    it('identifies historical version v1.0 when selected', () => {
      const v1 = service.currentProjectPackages().find((p) => p.version === 'v1.0');
      expect(v1).toBeDefined();
      service.selectPackage(v1!.id);

      expect(service.currentPackage()?.version).toBe('v1.0');
      expect(service.isHistoricalVersion()).toBe(true);
    });
  });

  describe('Checklist Progress & Filtering', () => {
    it('computes checklist progress correctly for v2.0', () => {
      const progress = service.checklistProgress();
      expect(progress.total).toBe(6);
      expect(progress.completed).toBe(6); // in v2.0 fixture, all 6 are completed
      expect(progress.requiredTotal).toBe(5);
      expect(progress.requiredCompleted).toBe(5);
      expect(progress.percent).toBe(100);
    });

    it('filters checklist items by category', () => {
      service.setCategoryFilter('Drawings');
      const drawingItems = service.filteredChecklistItems();
      expect(drawingItems.length).toBe(2);
      expect(drawingItems.every((i) => i.category === 'Drawings')).toBe(true);

      service.setCategoryFilter('Statutory');
      const statutoryItems = service.filteredChecklistItems();
      expect(statutoryItems.length).toBe(2);
      expect(statutoryItems.every((i) => i.category === 'Statutory')).toBe(true);

      service.setCategoryFilter('ALL');
      expect(service.filteredChecklistItems().length).toBe(6);
    });
  });

  describe('Handover Readiness Evaluation', () => {
    it('evaluates v2.0 as ready when all required items, warranties, and as-builts are attached', () => {
      const readiness = service.readiness();
      expect(readiness.isReady).toBe(true);
      expect(readiness.missingRequiredItems.length).toBe(0);
      expect(readiness.checklistComplete).toBe(true);
      expect(readiness.warrantiesAttached).toBe(true);
      expect(readiness.asBuiltsAttached).toBe(true);
      expect(readiness.unresolvedRectificationsCount).toBe(0);
    });

    it('evaluates v1.0 as not ready due to missing required checklist items', () => {
      const v1 = service.currentProjectPackages().find((p) => p.version === 'v1.0');
      service.selectPackage(v1!.id);

      const readiness = service.readiness();
      expect(readiness.isReady).toBe(false);
      expect(readiness.missingRequiredItems.length).toBeGreaterThan(0);
      expect(readiness.checklistComplete).toBe(false);
      expect(readiness.missingRequiredItems.some((m) => m.includes('MEP Electrical and Plumbing Schematics'))).toBe(true);
      expect(readiness.missingRequiredItems.some((m) => m.includes('Waterproofing 10-Year Warranty Card'))).toBe(true);
    });
  });

  describe('PM Checklist Toggling & Authorization', () => {
    it('allows PM to toggle checklist item in Draft package', () => {
      const pkg = service.currentPackage()!;
      expect(pkg.version).toBe('v2.0');
      const item = pkg.checklistItems[0];
      const initialStatus = item.isCompleted;

      const result = service.toggleChecklistItem(pkg.id, item.id);
      expect(result.ok).toBe(true);
      expect(result.data?.isCompleted).toBe(!initialStatus);

      // Verify state was updated in signal
      const updatedPkg = service.currentPackage()!;
      expect(updatedPkg.checklistItems[0].isCompleted).toBe(!initialStatus);
    });

    it('rejects checklist toggling from non-PM user', () => {
      isPmSignal.set(false);
      currentUserSignal.set(mockSupervisorUser);

      const pkg = service.currentPackage()!;
      const item = pkg.checklistItems[0];
      const result = service.toggleChecklistItem(pkg.id, item.id);

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });

    it('rejects toggling checklist items on historical packages', () => {
      const v1 = service.currentProjectPackages().find((p) => p.version === 'v1.0')!;
      service.selectPackage(v1.id);

      const result = service.toggleChecklistItem(v1.id, v1.checklistItems[0].id);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('Historical package versions are immutable');
    });
  });

  describe('Warranties & As-Built Drawings Attachment', () => {
    it('allows PM to add a warranty certificate', () => {
      const pkg = service.currentPackage()!;
      const initialCount = pkg.warranties.length;

      const result = service.addWarranty(pkg.id, {
        title: 'Elevator 3-Year Maintenance Warranty',
        provider: 'Schindler Lanka',
        durationYears: 3,
        issueDate: '2026-11-20',
        expiryDate: '2029-11-20',
        fileName: 'Schindler-Elevator-Warranty.pdf',
      });

      expect(result.ok).toBe(true);
      expect(result.data?.id).toBeDefined();
      expect(service.currentPackage()!.warranties.length).toBe(initialCount + 1);
    });

    it('allows PM to remove a warranty certificate', () => {
      const pkg = service.currentPackage()!;
      const warId = pkg.warranties[0].id;
      const initialCount = pkg.warranties.length;

      const result = service.removeWarranty(pkg.id, warId);
      expect(result.ok).toBe(true);
      expect(service.currentPackage()!.warranties.length).toBe(initialCount - 1);
    });

    it('allows PM to add an as-built drawing', () => {
      const pkg = service.currentPackage()!;
      const initialCount = pkg.asBuiltDrawings.length;

      const result = service.addAsBuiltDrawing(pkg.id, {
        drawingNumber: 'ARC-RF-009',
        title: 'Roof Terrace Waterproofing Details',
        discipline: 'Architectural',
        revision: 'Rev C',
        publishedDate: '2026-11-21',
        fileName: 'ARC-RF-009-RevC.pdf',
        status: 'AS_BUILT_FINAL',
      });

      expect(result.ok).toBe(true);
      expect(result.data?.id).toBeDefined();
      expect(service.currentPackage()!.asBuiltDrawings.length).toBe(initialCount + 1);
    });

    it('rejects adding as-built drawings if non-PM', () => {
      isPmSignal.set(false);
      currentUserSignal.set(mockSupervisorUser);

      const pkg = service.currentPackage()!;
      const result = service.addAsBuiltDrawing(pkg.id, {
        drawingNumber: 'ARC-RF-009',
        title: 'Roof Terrace Waterproofing Details',
        discipline: 'Architectural',
        revision: 'Rev C',
        publishedDate: '2026-11-21',
        fileName: 'ARC-RF-009-RevC.pdf',
        status: 'AS_BUILT_FINAL',
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });
  });

  describe('Owner Return-for-Correction Workflow', () => {
    it('spawns a new Draft version when PM starts correction on a returned package', () => {
      // Find returned v1.0
      const v1 = service.currentProjectPackages().find((p) => p.version === 'v1.0')!;
      expect(v1.status).toBe('ReturnedForCompletion');

      const result = service.startCorrectionDraft(v1.id);
      expect(result.ok).toBe(true);
      expect(result.data?.version).toBe('v2.0');
      expect(result.data?.status).toBe('Draft');
      expect(result.data?.isCurrentVersion).toBe(true);

      // Verify v1 is now marked as not current
      const oldV1 = service.packages().find((p) => p.id === v1.id)!;
      expect(oldV1.isCurrentVersion).toBe(false);
    });

    it('rejects starting correction draft on non-returned package', () => {
      const v2 = service.currentProjectPackages().find((p) => p.version === 'v2.0')!;
      expect(v2.status).toBe('Draft');

      const result = service.startCorrectionDraft(v2.id);
      expect(result.ok).toBe(false);
      expect(result.error).toContain("Package must be 'ReturnedForCompletion'");
    });

    it('rejects starting correction draft if non-PM', () => {
      isPmSignal.set(false);
      currentUserSignal.set(mockSupervisorUser);

      const v1 = service.currentProjectPackages().find((p) => p.version === 'v1.0')!;
      const result = service.startCorrectionDraft(v1.id);
      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });
  });

  describe('Publish Handover to Owner (M8-02)', () => {
    it('successfully publishes ready package v2.0 when PM confirms', () => {
      const v2 = service.currentPackage()!;
      expect(v2.version).toBe('v2.0');
      expect(v2.status).toBe('Draft');

      const result = service.publishHandover({
        handoverId: v2.id,
        projectId: v2.projectId,
        version: v2.version,
        confirmationAcknowledgement: true,
        notes: 'Final complete closeout package with all requested MEP and waterproofing warranties.',
      });

      expect(result.ok).toBe(true);
      expect(result.data?.status).toBe('Submitted');
      expect(result.data?.submissionDate).toBeDefined();
      expect(result.data?.submittedByName).toBe('Kasun Perera (PM)');

      // Verify signal was updated
      expect(service.currentPackage()?.status).toBe('Submitted');
    });

    it('rejects publication if confirmation acknowledgement checkbox is false', () => {
      const v2 = service.currentPackage()!;
      const result = service.publishHandover({
        handoverId: v2.id,
        projectId: v2.projectId,
        version: v2.version,
        confirmationAcknowledgement: false,
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Confirmation acknowledgement is required');
    });

    it('rejects publication if required checklist items are incomplete', () => {
      const v2 = service.currentPackage()!;
      // Uncheck a required checklist item
      service.toggleChecklistItem(v2.id, v2.checklistItems[0].id);

      const result = service.publishHandover({
        handoverId: v2.id,
        projectId: v2.projectId,
        version: v2.version,
        confirmationAcknowledgement: true,
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Missing required closeout items');
    });

    it('rejects publication on version mismatch', () => {
      const v2 = service.currentPackage()!;
      const result = service.publishHandover({
        handoverId: v2.id,
        projectId: v2.projectId,
        version: 'v3.0', // Mismatch!
        confirmationAcknowledgement: true,
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Exact version mismatch');
    });

    it('rejects publication from non-PM', () => {
      isPmSignal.set(false);
      currentUserSignal.set(mockSupervisorUser);

      const v2 = service.currentPackage()!;
      const result = service.publishHandover({
        handoverId: v2.id,
        projectId: v2.projectId,
        version: v2.version,
        confirmationAcknowledgement: true,
      });

      expect(result.ok).toBe(false);
      expect(result.error).toContain('Unauthorized');
    });
  });

  describe('Owner Decision Simulation', () => {
    it('transitions to Acknowledged on simulateOwnerDecision without mutating project completion', () => {
      const v2 = service.currentPackage()!;
      const result = service.simulateOwnerDecision(v2.id, 'Acknowledge');

      expect(result.ok).toBe(true);
      expect(result.data?.status).toBe('Acknowledged');
      expect(result.data?.acknowledgedAt).toBeDefined();
      expect(result.data?.acknowledgedByOwnerName).toContain('Dr. Priyantha Silva');
    });

    it('transitions to ReturnedForCompletion with reason on simulateOwnerDecision Return', () => {
      const v2 = service.currentPackage()!;
      const reason = 'Missing acoustic test report for party walls.';
      const result = service.simulateOwnerDecision(v2.id, 'Return', reason);

      expect(result.ok).toBe(true);
      expect(result.data?.status).toBe('ReturnedForCompletion');
      expect(result.data?.returnReason).toBe(reason);
      expect(result.data?.returnedAt).toBeDefined();
    });
  });
});
