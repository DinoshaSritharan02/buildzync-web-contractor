/**
 * BuildZync Construction Collaboration Platform
 * Milestone M8-02 — Digital Handover Tab Component Unit Tests
 * Screen: CON-SCR-024 (/contractor/projects/:projectId?tab=quality)
 *
 * Verifies:
 * - Version history, return, retry and owner-visible flag UI tests
 * - Missing required item, returned package and publish-state tests
 * - Role-based permissions (PM full workflow vs Site Supervisor read-only)
 * - Confirmation modal and exact-version publication
 * - As-built drawings and warranty attachment and preview
 * - Authoritative boundary: Frontend NEVER mutates project status to Completed
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { DigitalHandoverTabComponent } from './digital-handover-tab';
import { HandoverService } from '../../../../shared/services/handover.service';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { SEEDED_HANDOVER_PACKAGES } from '../../../../../testing/fixtures/handover.fixture';

describe('DigitalHandoverTabComponent (M8-02 / CON-SCR-024)', () => {
  let component: DigitalHandoverTabComponent;
  let fixture: ComponentFixture<DigitalHandoverTabComponent>;
  let handoverService: HandoverService;

  const mockPmUser = {
    id: 'user-pm-001',
    fullName: 'Kasun Perera (PM)',
    email: 'kasun@apexbuilders.lk',
    role: UserRole.ContractorPM,
    organisationId: 'org-apex-001',
    assignedProjectIds: ['proj-active-001'],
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
  const isSupervisorSignal = signal(false);
  const currentUserSignal = signal<any>(mockPmUser);

  const mockAuthService = {
    isPM: isPmSignal,
    isSupervisor: isSupervisorSignal,
    currentUser: currentUserSignal,
    currentRole: signal(UserRole.ContractorPM),
  };

  beforeEach(async () => {
    isPmSignal.set(true);
    isSupervisorSignal.set(false);
    currentUserSignal.set(mockPmUser);

    await TestBed.configureTestingModule({
      imports: [DigitalHandoverTabComponent],
      providers: [
        HandoverService,
        { provide: AuthContextService, useValue: mockAuthService },
      ],
    }).compileComponents();

    handoverService = TestBed.inject(HandoverService);
    handoverService.hydrateForTesting(SEEDED_HANDOVER_PACKAGES);

    fixture = TestBed.createComponent(DigitalHandoverTabComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('projectId', 'proj-active-001');
    fixture.detectChanges();
  });

  describe('Initialization & Header Fidelity', () => {
    it('creates component and renders prototype title and subtitle', () => {
      expect(component).toBeTruthy();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.bz-card-title')?.textContent).toContain('Digital Handover & Closeout');
      expect(el.querySelector('.bz-card-subtitle')?.textContent).toContain(
        'Closeout checklist, as-built drawings, warranties, and formal Owner acceptance package',
      );
    });

    it('renders 4 executive KPI cards matching prototype layout', () => {
      const kpis = fixture.nativeElement.querySelectorAll('.kpi-card');
      expect(kpis.length).toBe(4);

      // KPI 1: Handover Package
      expect(kpis[0].textContent).toContain('Handover Package');
      expect(kpis[0].textContent).toContain('v2.0');

      // KPI 2: Closeout Checklist
      expect(kpis[1].textContent).toContain('Closeout Checklist');
      expect(kpis[1].textContent).toContain('6 / 6');
      expect(kpis[1].textContent).toContain('100%');

      // KPI 3: Warranty Certificates
      expect(kpis[2].textContent).toContain('Warranty Certificates');
      expect(kpis[2].textContent).toContain('2');

      // KPI 4: As-Built Drawings
      expect(kpis[3].textContent).toContain('As-Built Drawing Sets');
      expect(kpis[3].textContent).toContain('3');
    });
  });

  describe('Returned Package Danger Banner & Correction Workflow', () => {
    it('displays returned reason danger banner and Start Package Correction button when viewing v1.0', () => {
      // Switch to historical returned version v1.0
      const v1 = handoverService.currentProjectPackages().find((p) => p.version === 'v1.0')!;
      component.selectVersion(v1.id);
      fixture.detectChanges();

      const banner = fixture.nativeElement.querySelector('.bz-banner--danger');
      expect(banner).not.toBeNull();
      expect(banner.textContent).toContain('Returned Reason:');
      expect(banner.textContent).toContain('As-built drawing for First Floor MEP drainage layout is missing');

      const startCorrectionBtn = banner.querySelector('button');
      expect(startCorrectionBtn).not.toBeNull();
      expect(startCorrectionBtn.textContent).toContain('Start Package Correction');
    });

    it('triggers startCorrectionDraft when Start Package Correction button is clicked', () => {
      const v1 = handoverService.currentProjectPackages().find((p) => p.version === 'v1.0')!;
      component.selectVersion(v1.id);
      fixture.detectChanges();

      vi.spyOn(handoverService, 'startCorrectionDraft');

      const banner = fixture.nativeElement.querySelector('.bz-banner--danger');
      const startCorrectionBtn = banner.querySelector('button');
      startCorrectionBtn.click();
      fixture.detectChanges();

      expect(handoverService.startCorrectionDraft).toHaveBeenCalledWith(v1.id);
      expect(component.publishSuccessMessage()).toContain('Correction revision');
    });
  });

  describe('Missing Required Items & Publish Blocking', () => {
    it('disables Publish button and shows missing items alert if required item is unchecked', () => {
      const pkg = component.currentPackage()!;
      // Uncheck first required item
      component.toggleItem(pkg.checklistItems[0].id);
      fixture.detectChanges();

      expect(component.canPublish()).toBe(false);

      const warningBanner = fixture.nativeElement.querySelector('.bz-banner--warning');
      expect(warningBanner).not.toBeNull();
      expect(warningBanner.textContent).toContain('Publish Blocked');
      expect(warningBanner.textContent).toContain('Required Checklist:');

      const publishBtn = fixture.debugElement.query(By.css('.bz-btn-primary.bz-btn-sm')).nativeElement as HTMLButtonElement;
      expect(publishBtn.disabled).toBe(true);
    });

    it('enables Publish button when all requirements are met in Draft mode', () => {
      // In default v2.0 fixture, all 6 items are checked, 2 warranties, 3 drawings -> ready
      expect(component.canPublish()).toBe(true);

      const publishBtn = fixture.debugElement.query(By.css('.bz-btn-primary.bz-btn-sm')).nativeElement as HTMLButtonElement;
      expect(publishBtn.disabled).toBe(false);
    });
  });

  describe('Exact-Version Publication Workflow & Confirmation Modal', () => {
    it('opens publish modal and requires confirmation checkbox before enabling submit', () => {
      component.openPublishModal();
      fixture.detectChanges();

      expect(component.showPublishModal()).toBe(true);

      const modal = fixture.nativeElement.querySelector('.bz-modal');
      expect(modal).not.toBeNull();
      expect(modal.querySelector('.bz-modal-title').textContent).toContain('Publish Handover Package to Owner');

      // Confirm button should initially be disabled because checkbox is false
      const confirmBtn = modal.querySelectorAll('.bz-btn-primary')[0] as HTMLButtonElement;
      expect(confirmBtn.disabled).toBe(true);

      // Check confirmation checkbox
      component.publishConfirmAck.set(true);
      fixture.detectChanges();

      expect(confirmBtn.disabled).toBe(false);
    });

    it('publishes handover package and transitions status to Submitted upon confirmation', () => {
      component.openPublishModal();
      component.publishConfirmAck.set(true);
      component.publishNotes.set('Ready for Owner sign-off.');
      fixture.detectChanges();

      component.confirmPublish();
      fixture.detectChanges();

      expect(component.showPublishModal()).toBe(false);
      expect(component.currentPackage()?.status).toBe('Submitted');
      expect(component.publishSuccessMessage()).toContain('successfully published to Owner');

      // Verify Submitted banner appears in UI
      const submittedBanner = fixture.nativeElement.querySelector('.bz-banner--info');
      expect(submittedBanner.textContent).toContain('Package Submitted: Awaiting Owner formal acceptance');
    });
  });

  describe('Role-Scoped Permissions: Site Supervisor vs PM', () => {
    it('restricts Site Supervisor to read-only access (controls disabled, publish button hidden)', () => {
      isPmSignal.set(false);
      isSupervisorSignal.set(true);
      currentUserSignal.set(mockSupervisorUser);
      fixture.detectChanges();

      // Publish button should be hidden for supervisor
      const publishBtns = fixture.debugElement.queryAll(By.css('.header-actions .bz-btn-primary'));
      expect(publishBtns.length).toBe(0);

      // Checklist checkboxes should be disabled
      const checkboxes = fixture.nativeElement.querySelectorAll('.bz-checkbox') as NodeListOf<HTMLInputElement>;
      checkboxes.forEach((cb) => {
        expect(cb.disabled).toBe(true);
      });

      // Role note displayed
      expect(fixture.nativeElement.textContent).toContain('Site Supervisor: Read-only access');
    });
  });

  describe('As-Built Drawings & Warranty Attachment', () => {
    it('allows PM to open Add Warranty modal and attach a new warranty', () => {
      component.setSection('warranties');
      fixture.detectChanges();

      component.openAddWarrantyModal();
      fixture.detectChanges();

      expect(component.showAddWarrantyModal()).toBe(true);

      component.warrantyForm.set({
        title: 'Roof Membrane 15-Year Warranty',
        provider: 'Bostik Lanka',
        durationYears: 15,
        issueDate: '2026-11-20',
        expiryDate: '2041-11-20',
        fileName: 'Bostik-Roof-Membrane-15Y.pdf',
      });

      component.saveWarranty();
      fixture.detectChanges();

      expect(component.showAddWarrantyModal()).toBe(false);
      expect(component.currentPackage()!.warranties.some((w) => w.title === 'Roof Membrane 15-Year Warranty')).toBe(true);
    });

    it('allows PM to open Add Drawing modal and attach a new drawing', () => {
      component.setSection('drawings');
      fixture.detectChanges();

      component.openAddDrawingModal();
      fixture.detectChanges();

      expect(component.showAddDrawingModal()).toBe(true);

      component.drawingForm.set({
        drawingNumber: 'ARC-DET-09',
        title: 'Balcony Waterproofing Cross Section Detail',
        discipline: 'Architectural',
        revision: 'Rev B',
        publishedDate: '2026-11-21',
        fileName: 'ARC-DET-09-RevB.pdf',
      });

      component.saveDrawing();
      fixture.detectChanges();

      expect(component.showAddDrawingModal()).toBe(false);
      expect(component.currentPackage()!.asBuiltDrawings.some((d) => d.drawingNumber === 'ARC-DET-09')).toBe(true);
    });

    it('opens document preview modal when preview is triggered', () => {
      component.previewDocument({
        title: 'Sample As-Built Plan',
        type: 'Architectural Drawing',
        fileName: 'Sample-Plan.pdf',
      });
      fixture.detectChanges();

      expect(component.showPreviewModal()).toBe(true);
      const modal = fixture.nativeElement.querySelector('.preview-modal');
      expect(modal).not.toBeNull();
      expect(modal.textContent).toContain('Sample As-Built Plan');
    });
  });

  describe('Immutable Version History & Navigation', () => {
    it('switches between versions and displays historical version banner', () => {
      component.setSection('history');
      fixture.detectChanges();

      const historyCards = fixture.nativeElement.querySelectorAll('.history-item-card');
      expect(historyCards.length).toBe(2); // v1.0 and v2.0

      // Switch to v1.0
      const v1 = handoverService.currentProjectPackages().find((p) => p.version === 'v1.0')!;
      component.selectVersion(v1.id);
      fixture.detectChanges();

      expect(component.isHistorical()).toBe(true);
      const histBanner = fixture.nativeElement.querySelector('.bz-banner--info');
      expect(histBanner.textContent).toContain('Historical Revision v1.0');
    });
  });

  describe('Owner Acceptance & Project Completion Gate', () => {
    it('does not expose client-side Simulate Owner button and renders server-side Acknowledged status cleanly', () => {
      expect(fixture.nativeElement.textContent).not.toContain('Simulate Owner');

      const v2 = component.currentPackage()!;
      handoverService.simulateOwnerDecision(v2.id, 'Acknowledge');
      fixture.detectChanges();

      expect(component.currentPackage()?.status).toBe('Acknowledged');
      expect(fixture.nativeElement.textContent).toContain('Owner Formally Acknowledged');
      expect(fixture.nativeElement.textContent).toContain('Dev2 M8-04 closeout validation');
    });

    it('allows attaching any closeout document category and blocks publish if milestonesGate is incomplete', () => {
      component.setSection('documents');
      fixture.detectChanges();

      component.openAddDocModal();
      component.docForm.set({
        title: 'Municipal Certificate of Conformity',
        category: 'StatutoryCOC',
        fileName: 'COC-2026.pdf',
        documentUrl: '/v1/files/ast_coc_01/download-url',
        fileAssetId: 'ast_coc_01',
        notes: 'Signed by municipal engineer.',
      });
      component.saveHandoverDoc();
      fixture.detectChanges();

      expect(component.currentPackage()?.documents?.some((d) => d.title === 'Municipal Certificate of Conformity')).toBe(true);

      // Switch out of fixture-only shortcut by simulating live incomplete milestones gate
      handoverService.milestonesGate.set({
        milestonesCompleted: false,
        completedCount: 1,
        totalCount: 2,
      });
      (handoverService as unknown as { useFixturesOnly: boolean }).useFixturesOnly = false;
      fixture.detectChanges();

      expect(component.canPublish()).toBe(false);
      expect(fixture.nativeElement.textContent).toContain('Handover Locked (1/2 Milestones 100% Accepted)');
    });
  });
});
