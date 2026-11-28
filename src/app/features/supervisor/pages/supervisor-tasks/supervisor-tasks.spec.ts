import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { MOCK_ATTENDANCE_RECORDS, MOCK_DAILY_REPORTS, MOCK_MUSTER_RECORDS, MOCK_SITE_WORKERS } from '../../../../../testing/fixtures/supervisor-operations.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { ProjectTask } from '../../../../shared/models/project.model';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';
import { SupervisorTasksComponent } from './supervisor-tasks';

describe('SupervisorTasksComponent (CON-SCR-028)', () => {
  let component: SupervisorTasksComponent;
  let fixture: ComponentFixture<SupervisorTasksComponent>;
  let opsService: SupervisorOperationsService;
  let mockAuthService: {
    isSupervisor: ReturnType<typeof vi.fn>;
    hasProjectAccess: ReturnType<typeof vi.fn>;
    currentUser: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockAuthService = {
      isSupervisor: vi.fn().mockReturnValue(true),
      hasProjectAccess: vi.fn().mockImplementation((id: string) => id === 'proj-active-001'),
      currentUser: vi.fn().mockReturnValue({
        id: 'usr-sup-01',
        fullName: 'Sunil Perera',
        email: 'sunil.p@buildzync.com',
        role: UserRole.SiteSupervisor,
        organisationId: 'org-cont-001',
        assignedProjectIds: ['proj-active-001'],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [SupervisorTasksComponent],
      providers: [
        SupervisorOperationsService,
        { provide: AuthContextService, useValue: mockAuthService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: { get: () => null } },
            queryParams: of({}),
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    opsService = TestBed.inject(SupervisorOperationsService);
    opsService.hydrateForTesting(MOCK_SITE_WORKERS, MOCK_ATTENDANCE_RECORDS, MOCK_MUSTER_RECORDS, MOCK_DAILY_REPORTS, MOCK_TASKS);
    fixture = TestBed.createComponent(SupervisorTasksComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('Initial View & Commercial Privacy', () => {
    it('should create the component and render page header', () => {
      expect(component).toBeTruthy();
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).toContain('Field Work Tasks & Directives');
      expect(compiled.textContent).toContain('ZERO COMMERCIAL DATA');
    });

    it('must NOT expose contract values or commercial financial figures', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      const text = compiled.textContent || '';
      expect(text).not.toContain('78,500,000');
      expect(text).not.toContain('7850000000');
      expect(text).not.toContain('LKR');
    });

    it('should scope tasks only to assigned projects', () => {
      const tasks = component.siteScopedTasks();
      for (const t of tasks) {
        expect(t.projectId).toBe('proj-active-001');
      }
    });
  });

  describe('Filtering & Searching', () => {
    it('should filter tasks by status pills', () => {
      component.setStatusFilter('IN_PROGRESS');
      fixture.detectChanges();
      for (const t of component.filteredTasks()) {
        expect(t.status).toBe('InProgress');
      }

      component.setStatusFilter('BLOCKED');
      fixture.detectChanges();
      for (const t of component.filteredTasks()) {
        expect(t.status).toBe('Blocked');
      }
    });

    it('should show empty state when search finds no matches', () => {
      component.searchQuery.set('xyzNonExistentTask999');
      fixture.detectChanges();

      expect(component.filteredTasks().length).toBe(0);
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.bz-empty-state')).toBeTruthy();
      expect(compiled.textContent).toContain('No matching field tasks');

      component.clearFilters();
      fixture.detectChanges();
      expect(component.searchQuery()).toBe('');
      expect(component.filteredTasks().length).toBeGreaterThan(0);
    });
  });

  describe('Field Operations & Blocker Management', () => {
    it('should acknowledge an instruction and update status to InProgress with timestamp', () => {
      const task = component.siteScopedTasks()[0];
      component.acknowledgeTask(task.id);
      fixture.detectChanges();

      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('InProgress');
      expect(updated?.acknowledgedAt).toBeTruthy();
    });

    it('should flag a blocker via modal and update task status to Blocked', () => {
      const task = component.siteScopedTasks()[0];
      component.openBlockerModal(task.id);
      expect(component.blockerModalOpen()).toBe(true);

      component.selectedBlockerCategory.set('Material Delay');
      component.blockerReasonText.set('Grade 40 ready-mix batch delayed at factory');
      component.submitBlocker();
      fixture.detectChanges();

      expect(component.blockerModalOpen()).toBe(false);
      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('Blocked');
      expect(updated?.blockerCategory).toBe('Material Delay');
      expect(updated?.blockerReason).toBe('Grade 40 ready-mix batch delayed at factory');
    });

    it('should resolve a blocker and transition back to InProgress', () => {
      const task = component.siteScopedTasks()[0];
      opsService.flagBlocker(task.id, 'Material Delay', 'Shortage of tie wire');
      fixture.detectChanges();

      component.resolveBlocker(task.id);
      fixture.detectChanges();

      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('InProgress');
      expect(updated?.blockerReason).toBeUndefined();
    });

    it('should open task evidence modal when completeTask is called', () => {
      const task = component.siteScopedTasks().find((t) => t.status === 'InProgress') || component.siteScopedTasks()[0];
      component.completeTask(task.id);
      fixture.detectChanges();

      expect(component.evidenceModalOpen()).toBe(true);
      expect(component.activeEvidenceTask()?.id).toBe(task.id);

      component.closeEvidenceModal();
      expect(component.evidenceModalOpen()).toBe(false);
      expect(component.activeEvidenceTask()).toBeNull();
    });

    it('should handle onEvidenceSubmitted and display feedback confirmation banner', () => {
      const task = component.siteScopedTasks().find((t) => t.status === 'InProgress') || component.siteScopedTasks()[0];
      component.openEvidenceModal(task);

      const updatedTask: ProjectTask = {
        ...task,
        status: 'ReportedComplete',
        pmReviewStatus: 'AwaitingReview',
        evidencePhotos: ['evidence1.webp'],
      };

      component.onEvidenceSubmitted(updatedTask);
      fixture.detectChanges();

      expect(component.evidenceModalOpen()).toBe(false);
      expect(component.feedbackMessage()).toContain('completion evidence submitted');
    });

    it('should render Awaiting PM Review and Published to Owner indications correctly', () => {
      const awaitingTask = component.siteScopedTasks().find((t) => t.pmReviewStatus === 'AwaitingReview');
      expect(awaitingTask).toBeDefined();

      const publishedTask = component.siteScopedTasks().find((t) => t.pmReviewStatus === 'Published');
      expect(publishedTask).toBeDefined();

      // Ensure no PM-only controls ("Approve & Make Visible to Owner" or "Publish to Owner") are present
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).not.toContain('Approve & Make Visible to Owner');
      expect(compiled.textContent).not.toContain('Publish to Owner');
    });

    it('should open and close the photo lightbox modal', () => {
      const testUrl = '/assets/images/sample.webp';
      component.openLightbox(testUrl, 'Column casting evidence');
      expect(component.lightboxUrl()).toBe(testUrl);
      expect(component.lightboxCaption()).toBe('Column casting evidence');

      component.closeLightbox();
      expect(component.lightboxUrl()).toBeNull();
    });
  });
});
