import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { AuthUser, UserRole } from '../../../../core/auth/auth.models';
import { ProjectTask } from '../../../../shared/models/project.model';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';
import { TaskEvidenceModalComponent } from './task-evidence-modal';

const MOCK_SITE_ENGINEER_USER: AuthUser = {
  id: 'usr-eng-001',
  email: 'engineer@buildzync.lk',
  fullName: 'Dinesh Bandara (Site Engineer)',
  role: UserRole.SiteEngineer,
  organisationId: 'org-cont-001',
  organisationName: 'PrimeBuild Construction Ltd',
  assignedProjectIds: ['proj-active-001'],
};

describe('TaskEvidenceModalComponent (M5-08)', () => {
  let component: TaskEvidenceModalComponent;
  let fixture: ComponentFixture<TaskEvidenceModalComponent>;
  let authService: AuthContextService;
  let opsService: SupervisorOperationsService;

  const testTask: ProjectTask = {
    id: 'task-test-01',
    projectId: 'proj-active-001',
    milestoneId: 'ms-002',
    title: 'Reinforcement Cage Fabrication',
    description: 'Fabricate 16mm rebar cages for columns C1 to C6',
    reportedPercentage: 60,
    publishedPercentage: 0,
    acceptedPercentage: 0,
    status: 'InProgress',
    dueDate: '2026-05-10',
    instructionText: 'Follow structural sheet STR-04 lap lengths.',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TaskEvidenceModalComponent],
      providers: [AuthContextService, SupervisorOperationsService],
    }).compileComponents();

    authService = TestBed.inject(AuthContextService);
    opsService = TestBed.inject(SupervisorOperationsService);
    authService.setUser(TEST_SUPERVISOR_USER);

    // Register testTask in opsService so it can be updated
    opsService.tasks.update((list) => [testTask, ...list.filter((t) => t.id !== testTask.id)]);

    fixture = TestBed.createComponent(TaskEvidenceModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('task', testTask);
    fixture.componentRef.setInput('isOpen', true);
    fixture.componentRef.setInput('siteName', 'Colombo Horizon Luxury Residence');
    fixture.detectChanges();
  });

  it('should create the TaskEvidenceModalComponent without rendering task ID, version, summary card, or gate notice', () => {
    expect(component).toBeTruthy();
    expect(component.task()?.id).toBe('task-test-01');
    expect(component.canSubmit()).toBe(true);

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('task-test-01');
    expect(el.textContent).not.toContain('(v1)');
    expect(el.querySelector('.bz-task-summary-card')).toBeNull();
    expect(el.querySelector('.bz-governance-notice')).toBeNull();
  });

  it('should validate minimum 1 photo required for completion', () => {
    component.stagedPhotos.set([]);
    component.submitCompletion();

    expect(component.errorMessage()).toContain('At least 1 verification photo is required');
  });

  it('should validate maximum 4 photos constraint', () => {
    component.stagedPhotos.set(['p1.jpg', 'p2.jpg', 'p3.jpg', 'p4.jpg', 'p5.jpg']);
    component.submitCompletion();

    expect(component.errorMessage()).toContain('Cannot upload more than 4 verification photos');
  });

  it('should forbid Site Engineer from submitting task evidence (feature-gated)', () => {
    authService.setUser(MOCK_SITE_ENGINEER_USER);
    expect(component.isSiteEngineer()).toBe(true);
    expect(component.canSubmit()).toBe(false);

    component.stagedPhotos.set(['valid_photo.jpg']);
    component.submitCompletion();

    expect(component.errorMessage()).toContain(
      'Task evidence submission is restricted to Site Supervisors. Site Engineer write access is feature-gated.',
    );
  });

  it('should successfully submit task completion evidence and emit submitted event', () => {
    let emittedTask: ProjectTask | undefined;
    component.submitted.subscribe((t) => {
      emittedTask = t;
    });

    component.stagedPhotos.set(['rebar_cage_tied.webp', 'cover_blocks_verified.webp']);
    component.completionNotes.set('Rebar fabrication inspected. 100% compliant with structural spec.');

    component.submitCompletion();

    expect(emittedTask).toBeDefined();
    expect(emittedTask?.status).toBe('ReportedComplete');
    expect(emittedTask?.pmReviewStatus).toBe('AwaitingReview');
    expect(emittedTask?.publishedToOwner).toBe(false);
    expect(emittedTask?.evidencePhotos?.length).toBe(2);
    expect(emittedTask?.supervisorCompletionNotes).toContain('Rebar fabrication inspected');
  });

  it('should attach supporting documents alongside photos on completion submission', () => {
    let emittedTask: ProjectTask | undefined;
    component.submitted.subscribe((t) => {
      emittedTask = t;
    });

    component.stagedPhotos.set(['slab_pour_01.webp']);
    component.stagedDocuments.set([
      {
        url: '/v1/files/ast_cube_01/download-url',
        fileName: 'cube-test-report.pdf',
        mimeType: 'application/pdf',
        fileAssetId: 'ast_cube_01',
      },
    ]);
    component.submitCompletion();

    expect(emittedTask?.evidencePhotos).toEqual(['slab_pour_01.webp']);
    expect(emittedTask?.evidenceDocuments?.length).toBe(1);
    expect(emittedTask?.evidenceDocuments?.[0].fileName).toBe('cube-test-report.pdf');
  });

  it('should handle rework resubmission with incremented version', () => {
    const reworkTask: ProjectTask = {
      ...testTask,
      status: 'InProgress',
      pmReviewStatus: 'Returned',
      pmReturnReason: 'Corner overlap photo missing. Please attach close-up photo.',
      version: 1,
    };
    opsService.tasks.update((list) => [reworkTask, ...list.filter((t) => t.id !== reworkTask.id)]);
    fixture.componentRef.setInput('task', reworkTask);
    fixture.detectChanges();

    expect(component.isRework()).toBe(true);
    expect(component.nextVersion()).toBe(2);

    let emittedTask: ProjectTask | undefined;
    component.submitted.subscribe((t) => {
      emittedTask = t;
    });

    component.stagedPhotos.set(['corrected_corner_overlap.webp']);
    component.completionNotes.set('Attached required close-up photo of corner overlap.');

    component.submitCompletion();

    expect(emittedTask?.version).toBe(2);
    expect(emittedTask?.pmReviewStatus).toBe('AwaitingReview');
  });

  it('should toggle history accordion and open/close photo lightbox', () => {
    expect(component.showHistoryAccordion()).toBe(false);
    component.toggleHistory();
    expect(component.showHistoryAccordion()).toBe(true);

    const testUrl = '/assets/images/sample.webp';
    component.openLightbox(testUrl, 'Close up photo');
    expect(component.lightboxPhotoUrl()).toBe(testUrl);
    expect(component.lightboxCaption()).toBe('Close up photo');

    component.closeLightbox();
    expect(component.lightboxPhotoUrl()).toBeNull();
  });
});
