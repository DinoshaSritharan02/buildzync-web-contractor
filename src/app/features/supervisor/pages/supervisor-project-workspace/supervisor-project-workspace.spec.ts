import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';
import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { MOCK_ATTENDANCE_RECORDS, MOCK_DAILY_REPORTS, MOCK_MUSTER_RECORDS, MOCK_SITE_WORKERS } from '../../../../../testing/fixtures/supervisor-operations.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { SupervisorProjectWorkspaceComponent } from './supervisor-project-workspace';

describe('SupervisorProjectWorkspaceComponent (CON-SCR-027)', () => {
  let component: SupervisorProjectWorkspaceComponent;
  let fixture: ComponentFixture<SupervisorProjectWorkspaceComponent>;
  let mockAuthService: {
    isSupervisor: ReturnType<typeof vi.fn>;
    isPM: ReturnType<typeof vi.fn>;
    isAuthenticated: ReturnType<typeof vi.fn>;
    currentRole: ReturnType<typeof vi.fn>;
    hasProjectAccess: ReturnType<typeof vi.fn>;
    currentUser: ReturnType<typeof vi.fn>;
  };

  const setupTestBed = async (projectId: string, hasAccess: boolean) => {
    mockAuthService = {
      isSupervisor: vi.fn().mockReturnValue(true),
      isPM: vi.fn().mockReturnValue(false),
      isAuthenticated: vi.fn().mockReturnValue(true),
      currentRole: vi.fn().mockReturnValue(UserRole.SiteSupervisor),
      hasProjectAccess: vi.fn().mockImplementation((id: string) => hasAccess && id === projectId),
      currentUser: vi.fn().mockReturnValue({
        id: 'usr-sup-01',
        fullName: 'Sunil Perera',
        email: 'sunil.p@buildzync.com',
        role: UserRole.SiteSupervisor,
        organisationId: 'org-cont-001',
        assignedProjectIds: hasAccess ? [projectId] : [],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [SupervisorProjectWorkspaceComponent],
      providers: [
        { provide: AuthContextService, useValue: mockAuthService },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: (key: string) => (key === 'projectId' ? projectId : null),
              },
              queryParamMap: {
                get: (key: string) => null,
              },
            },
            queryParams: of({}),
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    TestBed.inject(SupervisorOperationsService).hydrateForTesting(MOCK_SITE_WORKERS, MOCK_ATTENDANCE_RECORDS, MOCK_MUSTER_RECORDS, MOCK_DAILY_REPORTS, MOCK_TASKS);
    fixture = TestBed.createComponent(SupervisorProjectWorkspaceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  describe('Access Control & 403 Enforcement', () => {
    it('should display 403 Access Denied when supervisor is not assigned to the project', async () => {
      await setupTestBed('proj-unassigned-999', false);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(component.hasAccess()).toBe(false);
      expect(compiled.querySelector('.bz-access-denied-card')).toBeTruthy();
      expect(compiled.textContent).toContain('403 · Access Denied');
      expect(compiled.textContent).toContain('strictly restricted to your assigned construction sites');
    }, 15000);

    it('should grant access and render workspace when supervisor is assigned to the project', async () => {
      await setupTestBed('proj-active-001', true);

      const compiled = fixture.nativeElement as HTMLElement;
      expect(component.hasAccess()).toBe(true);
      expect(compiled.querySelector('.bz-access-denied-card')).toBeNull();
      expect(compiled.querySelector('.bz-workspace-hero')).toBeTruthy();
      expect(compiled.textContent).toContain('ZERO COMMERCIAL DATA');
    }, 15000);
  });

  describe('Commercial Data Privacy Guarantee', () => {
    beforeEach(async () => {
      await setupTestBed('proj-active-001', true);
    });

    it('must NOT expose contract value or LKR monetary figures in supervisor view', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      const text = compiled.textContent || '';

      // Check that contract value (78,500,000) or minor units (7850000000) are never rendered
      expect(text).not.toContain('78,500,000');
      expect(text).not.toContain('7850000000');
      expect(text).not.toContain('LKR');
    });
  });

  describe('Operational Execution & Priority Tabs', () => {
    beforeEach(async () => {
      await setupTestBed('proj-active-001', true);
    });

    it('should render 4 daily priority action cards and switch tabs on selection', () => {
      expect(component.activeTab()).toBe('tasks');

      component.setTab('attendance');
      fixture.detectChanges();
      expect(component.activeTab()).toBe('attendance');
      const attendanceEl = fixture.nativeElement.querySelector('app-supervisor-attendance');
      expect(attendanceEl).toBeTruthy();

      component.setTab('receipts');
      fixture.detectChanges();
      expect(component.activeTab()).toBe('receipts');
      const receiptsEl = fixture.nativeElement.querySelector('app-supervisor-gate-receipts');
      expect(receiptsEl).toBeTruthy();

      component.setTab('chat');
      fixture.detectChanges();
      expect(component.showDirectivesDrawer()).toBe(true);
      expect(fixture.nativeElement.querySelector('.wbs-side-chat-drawer')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.bz-voice-bridge-card')).toBeNull();
      component.closeDirectivesDrawer();
      fixture.detectChanges();
      expect(component.showDirectivesDrawer()).toBe(false);
    }, 15000);

    it('should display 2 project-level tabs with Site-to-PM Directives in hero card and show attendance & gate receipts inside right execution pane', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      const projectTabs = compiled.querySelectorAll('.bz-tab-btn');
      expect(projectTabs.length).toBe(2);
      expect(compiled.textContent).toContain('Work Tasks');
      expect(compiled.textContent).toContain('Approved Drawings');
      expect(compiled.querySelector('.sup-hero-chat-btn')?.textContent).toContain('Site-to-PM Directives');
      expect(compiled.querySelector('.bz-progress-box')).toBeNull();
      expect(compiled.querySelector('app-dual-progress-bar')).toBeNull();
      expect(compiled.querySelector('.bz-tasks-split-layout')).toBeTruthy();

      const task = component.projectTasks()[0];
      expect(task).toBeDefined();
      component.selectTask(task.id);
      fixture.detectChanges();

      const subTabs = compiled.querySelectorAll('.bz-subtab-btn');
      expect(subTabs.length).toBe(2);
      expect(compiled.querySelector('.bz-task-focus-bar')?.textContent).toContain(task.title);
      expect(compiled.textContent).toContain('Crew & Attendance');
      expect(compiled.textContent).not.toContain('Daily Site Diary');
      expect(compiled.querySelector('app-supervisor-daily-reports')).toBeNull();
      expect(compiled.textContent).toContain('Material Gate Receipts');
      expect(compiled.querySelector('#work-stage')).toBeNull();
      expect(compiled.querySelector('.bz-split-header-right')).toBeNull();
      expect(compiled.querySelector('.bz-tasks-pane .bz-task-card-actions')).toBeNull();
      expect(compiled.querySelector('.bz-tasks-pane .bz-version-pill')).toBeNull();
      expect(compiled.querySelector('.bz-tasks-pane')?.textContent).not.toContain('Target:');
      expect(compiled.querySelector('.bz-summary-bar')).toBeNull();
    });

    it('should allow acknowledging an assigned task and stamp acknowledgedAt', () => {
      const task = component.projectTasks()[0];
      expect(task).toBeDefined();

      component.acknowledgeTask(task.id);
      fixture.detectChanges();

      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('InProgress');
      expect(updated?.acknowledgedAt).toBeTruthy();
    });

    it('should flag a blocker with category and reason, updating task status to Blocked', () => {
      const task = component.projectTasks()[0];

      component.openBlockerModal(task.id);
      expect(component.blockerModalOpen()).toBe(true);

      component.selectedBlockerCategory.set('Weather Interruption');
      component.blockerReasonText.set('Heavy monsoon downpour halted external plastering');
      component.submitBlocker();
      fixture.detectChanges();

      expect(component.blockerModalOpen()).toBe(false);
      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('Blocked');
      expect(updated?.blockerCategory).toBe('Weather Interruption');
      expect(updated?.blockerReason).toBe('Heavy monsoon downpour halted external plastering');
    });

    it('should resolve a blocker and transition task back to InProgress', () => {
      const task = component.projectTasks()[0];
      component.opsService.tasks.update((list) =>
        list.map((t) =>
          t.id === task.id
            ? { ...t, status: 'Blocked' as const, blockerReason: 'Access road flooded' }
            : t,
        ),
      );

      component.resolveBlocker(task.id);
      fixture.detectChanges();

      const updated = component.tasks().find((t) => t.id === task.id);
      expect(updated?.status).toBe('InProgress');
      expect(updated?.blockerReason).toBeUndefined();
    });

    it('should open task evidence modal when completeTask is triggered and close it via modal close event', () => {
      const task = component.projectTasks()[0];
      component.completeTask(task.id);
      fixture.detectChanges();
      expect(component.evidenceModalOpen()).toBe(true);
      expect(component.activeEvidenceTask()?.id).toBe(task.id);

      const closeBtn = fixture.nativeElement.querySelector('app-task-evidence-modal .bz-modal-head button');
      expect(closeBtn).toBeTruthy();
      (closeBtn as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(component.evidenceModalOpen()).toBe(false);
      expect(component.activeEvidenceTask()).toBeNull();
    });

    it('should keep top action cards and right execution subtabs synchronized', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      const subTabs = compiled.querySelectorAll('.bz-subtab-btn');
      expect(subTabs.length).toBe(2);

      (subTabs[1] as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(component.activeTaskSubTab()).toBe('receipts');
      expect(component.activeTab()).toBe('receipts');

      (subTabs[0] as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(component.activeTaskSubTab()).toBe('attendance');
      expect(component.activeTab()).toBe('attendance');
    });

    it('should post a direct Site-to-PM message without AI voice bridge card', () => {
      component.setTab('chat');
      fixture.detectChanges();

      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.querySelector('.bz-voice-bridge-card')).toBeNull();

      component.newDirectiveText.set('Columns C1-C4 poured cleanly, 10 crew active.');
      component.postDirectiveMessage();
      fixture.detectChanges();

      expect(component.newDirectiveText()).toBe('');
      expect(component.directives().some((m) => m.message.includes('Columns C1-C4'))).toBe(true);
    });

    it('should handle evidence submission and display feedback banner', () => {
      const task = component.projectTasks()[0];
      component.onEvidenceSubmitted({ ...task, status: 'ReportedComplete' });
      expect(component.evidenceModalOpen()).toBe(false);
      expect(component.feedbackMessage()).toContain('evidence submitted');
    });

    it('should open and close the photo enlargement lightbox', () => {
      component.openLightbox('https://images.unsplash.com/test.jpg', 'Rebar inspection');
      expect(component.lightboxUrl()).toBe('https://images.unsplash.com/test.jpg');
      expect(component.lightboxCaption()).toBe('Rebar inspection');

      component.closeLightbox();
      expect(component.lightboxUrl()).toBeNull();
    });

    it('INVARIANT: should never render PM publication controls to supervisor', () => {
      const compiled = fixture.nativeElement as HTMLElement;
      expect(compiled.textContent).not.toContain('Publish to Owner');
      expect(compiled.textContent).not.toContain('Approve & Make Visible to Owner');
      expect(compiled.textContent).not.toContain('Rectify & Resubmit');
    });
  });
});
