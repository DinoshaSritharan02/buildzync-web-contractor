import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { StaffService } from '../../../staff/services/staff.service';
import { SEEDED_STAFF_ASSIGNMENTS, SEEDED_SUPERVISORS } from '../../../../../testing/fixtures/staff.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { TEST_CONTRACTOR_PM_USER, TEST_SUPERVISOR_USER } from '../../../../../testing/test-auth.fixtures';
import { WbsPlanningTabComponent } from './wbs-planning-tab';

describe('WbsPlanningTabComponent (CON-SCR-018)', () => {
  let component: WbsPlanningTabComponent;
  let fixture: ComponentFixture<WbsPlanningTabComponent>;
  let authService: AuthContextService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WbsPlanningTabComponent],
      providers: [provideRouter([]), AuthContextService],
    }).compileComponents();

    TestBed.inject(ContractorProjectsService).hydrateForTesting(MOCK_PROJECTS_LIST, MOCK_MILESTONES, MOCK_TASKS);
    TestBed.inject(StaffService).hydrateForTesting(SEEDED_SUPERVISORS, SEEDED_STAFF_ASSIGNMENTS, MOCK_PROJECTS_LIST);
    fixture = TestBed.createComponent(WbsPlanningTabComponent);
    component = fixture.componentInstance;
    authService = TestBed.inject(AuthContextService);
    authService.setUser(TEST_CONTRACTOR_PM_USER);
    fixture.detectChanges();
  });

  it('should create the WbsPlanningTabComponent', () => {
    expect(component).toBeTruthy();
  });

  it('should have initial milestones loaded and default to first milestone', () => {
    expect(component.milestones().length).toBeGreaterThan(0);
    expect(component.selectedMilestoneId()).toBe(component.milestones()[0].id);
    expect(component.selectedMilestone()).toBeTruthy();
  });

  it('should allow selecting another milestone and filter current tasks', () => {
    const secondMs = component.milestones()[1];
    if (secondMs) {
      component.selectMilestone(secondMs.id);
      expect(component.selectedMilestoneId()).toBe(secondMs.id);
      expect(component.selectedMilestone()?.id).toBe(secondMs.id);

      const tasks = component.currentMilestoneTasks();
      for (const t of tasks) {
        expect(t.milestoneId).toBe(secondMs.id);
      }
    }
  });

  it('should create a new milestone when valid data is provided by PM', () => {
    const initialCount = component.milestones().length;
    component.newMsTitle = 'Roof Structure & Waterproofing';
    component.newMsPhase = 'Roofing';
    component.newMsDate = '2026-08-31';

    component.createMilestone();

    expect(component.milestones().length).toBe(initialCount + 1);
    const addedMs = component.milestones().find((m) => m.title === 'Roof Structure & Waterproofing');
    expect(addedMs).toBeTruthy();
    expect(addedMs?.phaseName).toBe('Roofing');
    expect(component.selectedMilestoneId()).toBe(addedMs?.id);
    expect(component.showAddMilestone()).toBe(false);
  });

  it('should not create a milestone if title is empty', () => {
    const initialCount = component.milestones().length;
    component.newMsTitle = '   ';
    component.createMilestone();
    expect(component.milestones().length).toBe(initialCount);
  });

  it('should create a new child field task for the current milestone', () => {
    const initialCount = component.tasks().length;
    component.newTaskTitle = 'Install Conduit Boxes';
    component.newTaskDesc = 'Wall boxes for switches and sockets';
    component.newTaskAssignee = 'Sunil Silva (Site Supervisor)';
    component.newTaskDueDate = '2026-07-15';
    component.newTaskInstruction = 'Check heights from finished floor level.';

    component.createChildTask();

    expect(component.tasks().length).toBe(initialCount + 1);
    const addedTask = component.tasks().find((t) => t.title === 'Install Conduit Boxes');
    expect(addedTask).toBeTruthy();
    expect(addedTask?.milestoneId).toBe(component.selectedMilestoneId());
    expect(addedTask?.publishedToOwner).toBe(false);
    expect(component.showAddTask()).toBe(false);
  });

  it('should provide available supervisors for task assignment dropdown and assign correctly', () => {
    expect(component.availableSupervisors().length).toBeGreaterThan(0);
    const supervisors = component.availableSupervisors();
    expect(supervisors.some((s) => s.name.includes('Sunil Silva'))).toBe(true);

    const secondSup = supervisors[1] || supervisors[0];
    component.newTaskTitle = 'Perimeter Wall Plastering';
    component.newTaskAssignee = secondSup.name;
    component.createChildTask();

    const created = component.tasks().find((t) => t.title === 'Perimeter Wall Plastering');
    expect(created).toBeTruthy();
    expect(created?.assigneeName).toBe(secondSup.name);
    expect(created?.assignedSupervisorId).toBe(secondSup.id);
  });

  it('should publish supervisor-reported task progress to Owner', () => {
    const targetTask = component.tasks().find((t) => t.reportedPercentage > t.publishedPercentage);
    if (targetTask) {
      const taskId = targetTask.id;
      component.publishTaskToOwner(taskId);

      const updated = component.tasks().find((t) => t.id === taskId);
      expect(updated?.publishedToOwner).toBe(true);
      expect(updated?.publishedPercentage).toBe(targetTask.reportedPercentage);
    }
  });

  it('should allow returning a task for revision and reduce published percentage', () => {
    const taskId = 'task-002';
    const beforeTask = component.tasks().find((t) => t.id === taskId);
    const beforePub = beforeTask?.publishedPercentage ?? 0;

    component.returnTaskForCorrection(taskId);

    const afterTask = component.tasks().find((t) => t.id === taskId);
    expect(afterTask?.status).toBe('InProgress');
    expect(afterTask?.publishedPercentage).toBe(Math.max(0, beforePub - 20));
  });

  it('should open rectification modal and submit a linked child rectification task', () => {
    const flaggedTask = component.tasks().find((t) => !!t.ownerIssueNote) || component.tasks()[0];
    component.openRectification(flaggedTask);

    expect(component.showRectificationModal()).toBe(true);
    expect(component.activeRectificationTask()?.id).toBe(flaggedTask.id);
    expect(component.rectTaskTitle).toContain('Rectification:');

    const initialTasksCount = component.tasks().length;
    component.submitRectificationTask();

    expect(component.tasks().length).toBe(initialTasksCount + 1);
    const rectTask = component.tasks().find((t) => t.parentTaskId === flaggedTask.id);
    expect(rectTask).toBeTruthy();
    expect(rectTask?.isRectificationTask).toBe(true);
    expect(component.showRectificationModal()).toBe(false);
  });

  it('should run AI visual pre-check once, hide re-run button, and preserve saved assessment', () => {
    const task = component.tasks().find((t) => t.id === 'task-002') ?? component.tasks()[0];
    const taskId = task.id;
    expect(component.aiAssessments()[taskId]).toBeUndefined();

    component.openInspectModal(task);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.ai-precheck-section .ai-btn')).toBeTruthy();

    component.runAiVisualCheck(taskId);
    fixture.detectChanges();

    const assessment = component.aiAssessments()[taskId];
    expect(assessment).toBeDefined();
    expect(assessment.readinessScore).toBe(88);
    expect(assessment.checks.length).toBe(4);
    expect(assessment.disclaimer).toContain('Advisory AI Visual Pre-Check');
    expect(el.querySelector('.ai-precheck-section .ai-btn')).toBeNull();
    expect(el.querySelector('.ai-precheck-section .ai-locked-pill')?.textContent).toContain('Analysis Saved');

    // Re-running again is a no-op and does not mutate or trigger another call
    const projectsService = TestBed.inject(ContractorProjectsService);
    const spy = vi.spyOn(projectsService, 'runMilestoneVisualPrecheck');
    component.runAiVisualCheck(taskId);
    expect(spy).not.toHaveBeenCalled();

    // Closing and reopening modal preserves the exact saved assessment without re-run button
    component.closeInspectModal();
    fixture.detectChanges();
    component.openInspectModal(task);
    fixture.detectChanges();
    expect(el.querySelector('.ai-precheck-section .ai-results-card')).toBeTruthy();
    expect(el.querySelector('.ai-precheck-section .ai-btn')).toBeNull();
  });

  it('should hydrate persisted task aiVisualCheck from backend on load and lock re-analysis', () => {
    const persistedTask = {
      ...component.currentMilestoneTasks()[0],
      id: 'task-persisted-ai',
      aiVisualCheck: {
        jobId: 'job_saved',
        outputId: 'out_saved',
        readinessScore: 75,
        summary: 'Saved photographic pre-check',
        stageContextAlignment: 'Roof Full Work — Column Rebur',
        checkItems: [
          { category: 'Column / Beam Reinforcement Tying', observation: 'Bars bound tightly', passed: true },
        ],
        disclaimer: 'Visual photo aid only.',
      },
    };
    TestBed.inject(ContractorProjectsService).tasks.update((list) => [...list, persistedTask]);
    fixture.detectChanges();

    expect(component.aiAssessments()['task-persisted-ai']?.readinessScore).toBe(75);
    component.openInspectModal(persistedTask);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.ai-precheck-section .ai-btn')).toBeNull();
    expect(el.querySelector('.ai-precheck-section .ai-locked-pill')).toBeTruthy();
    expect(el.querySelector('.ai-precheck-section')?.textContent).toContain('75% Readiness');
  });

  it('should open and close the photo lightbox modal', () => {
    const testUrl = '/assets/images/sample.webp';
    component.openLightbox(testUrl);
    expect(component.previewPhoto()).toBe(testUrl);

    component.closeLightbox();
    expect(component.previewPhoto()).toBeNull();
  });

  it('should restrict PM actions when acting as Site Supervisor', () => {
    authService.setUser(TEST_SUPERVISOR_USER);
    expect(component.isSupervisor()).toBe(true);
    expect(component.isPm()).toBe(false);
  });

  it('should allow PM to send inline milestone and task client chat messages and hide from Site Supervisor', () => {
    component.comms.hydrateForTesting([]);
    const ms = component.selectedMilestone()!;
    component.milestoneChatDraft = 'Foundation curing complete, ready for inspection.';
    component.sendMilestoneChatMessage(ms);

    const msMsgs = component.getMilestoneChatMessages(ms);
    expect(msMsgs.length).toBe(1);
    expect(msMsgs[0].text).toContain(`[${ms.title}]`);
    expect(component.milestoneChatDraft).toBe('');

    const task = component.currentMilestoneTasks()[0];
    if (task) {
      component.toggleTaskChat(task.id);
      expect(component.openChatTaskId()).toBe(task.id);
      component.taskChatDraft = 'Confirming steel bar diameter.';
      component.sendTaskChatMessage(task, ms);
      expect(component.getTaskChatMessages(task).length).toBe(1);
    }

    authService.setUser(TEST_SUPERVISOR_USER);
    expect(component.getMilestoneChatMessages(ms).length).toBe(0);
  });

  it('allows editing a milestone and task only while Pending, and removes edit actions once work starts', () => {
    component.newMsTitle = 'External Plastering';
    component.newMsPhase = 'Finishes';
    component.newMsDate = '2026-10-15';
    component.createMilestone();

    const pendingMs = component.milestones().find((m) => m.title === 'External Plastering')!;
    expect(component.canEditMilestone(pendingMs)).toBe(true);

    component.newTaskTitle = 'Wall Scaffolding Setup';
    component.newTaskDesc = 'Erect scaffolding on east elevation';
    component.newTaskDueDate = '2026-09-20';
    component.createChildTask();

    const pendingTask = component.tasks().find((t) => t.title === 'Wall Scaffolding Setup')!;
    expect(component.canEditTask(pendingTask)).toBe(true);
    expect(component.canEditMilestone(pendingMs)).toBe(true);

    fixture.detectChanges();
    const hostTextBefore = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(hostTextBefore).toContain('Edit Milestone');
    expect(hostTextBefore).toContain('Edit Task');

    // Edit while Pending succeeds
    component.openEditMilestone(pendingMs);
    component.editMsTitle = 'External Plastering Revised';
    component.saveMilestoneEdit(pendingMs);
    expect(component.milestones().find((m) => m.id === pendingMs.id)?.title).toBe('External Plastering Revised');

    component.openEditTask(pendingTask);
    component.editTaskTitle = 'Wall Scaffolding Revised';
    component.saveTaskEdit(pendingTask);
    expect(component.tasks().find((t) => t.id === pendingTask.id)?.title).toBe('Wall Scaffolding Revised');

    // Simulate work starting on the task -> both task and milestone lose edit permission & buttons vanish
    const projectsService = TestBed.inject(ContractorProjectsService);
    projectsService.tasks.update((list) =>
      list.map((t) => (t.id === pendingTask.id ? { ...t, status: 'InProgress', reportedPercentage: 10 } : t)),
    );
    projectsService.milestones.update((list) =>
      list.map((m) => (m.id === pendingMs.id ? { ...m, status: 'InProgress', percentComplete: 10 } : m)),
    );
    fixture.detectChanges();

    const startedTask = component.tasks().find((t) => t.id === pendingTask.id)!;
    const startedMs = component.milestones().find((m) => m.id === pendingMs.id)!;
    expect(component.canEditTask(startedTask)).toBe(false);
    expect(component.canEditMilestone(startedMs)).toBe(false);

    const bannerActionsText =
      ((fixture.nativeElement as HTMLElement).querySelector('.banner-actions')?.textContent || '');
    expect(bannerActionsText).not.toContain('Edit Milestone');
    const startedCard = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.task-review-card'),
    ).find((el) => el.textContent?.includes('Wall Scaffolding Revised'));
    expect(startedCard?.textContent || '').not.toContain('Edit Task');
  });

  it('should filter work packages using the quick filter bar and render overview KPIs', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.wbs-header-card')).toBeTruthy();
    expect(el.querySelector('.progress-matrix-bar')).toBeNull();
    expect(el.querySelectorAll('.wbs-filter-pill').length).toBe(4);

    const allCount = component.currentMilestoneTasks().length;
    component.taskFilter.set('PUBLISHED');
    fixture.detectChanges();
    const publishedList = component.currentMilestoneTasks();
    expect(publishedList.every((t) => !!t.publishedToOwner)).toBe(true);
    expect(publishedList.length).toBeLessThanOrEqual(allCount);

    component.taskFilter.set('ALL');
    fixture.detectChanges();
    expect(component.currentMilestoneTasks().length).toBe(allCount);
  });

  it('should render evidence photos and AI Visual Pre-Check inside the dedicated popup modal instead of inline on task cards', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.task-review-card .ai-precheck-section')).toBeNull();
    expect(el.querySelector('.task-review-card .photos-grid')).toBeNull();

    const taskWithPhotos = component.tasks().find((t) => t.evidencePhotos && t.evidencePhotos.length > 0);
    expect(taskWithPhotos).toBeDefined();

    component.openInspectModal(taskWithPhotos!);
    fixture.detectChanges();

    expect(component.activeInspectTask()?.id).toBe(taskWithPhotos!.id);
    expect(el.querySelector('.bz-modal-card--wide .ai-precheck-section')).toBeTruthy();
    expect(el.querySelector('.inspect-photo-stage')).toBeTruthy();

    component.closeInspectModal();
    fixture.detectChanges();
    expect(component.activeInspectTask()).toBeNull();
  });

  it('should open assigned staff profile modal with profile image and details when clicking the assignee chip', () => {
    const task = component.currentMilestoneTasks()[0];
    expect(task).toBeDefined();

    component.openStaffProfile(task);
    fixture.detectChanges();

    const profile = component.activeStaffProfile();
    expect(profile).toBeTruthy();
    expect(profile?.taskTitle).toBe(task.title);

    const modalEl = (fixture.nativeElement as HTMLElement).querySelector('.wbs-staff-modal');
    expect(modalEl).toBeTruthy();
    expect(modalEl?.querySelector('.wbs-staff-avatar')).toBeTruthy();
    expect(modalEl?.textContent).toContain(profile!.fullName);

    component.closeStaffProfile();
    fixture.detectChanges();
    expect(component.activeStaffProfile()).toBeNull();
  });

  it('should resolve assigned staff details via project assignment fallback when task has generic Assigned Staff', () => {
    const task = {
      ...component.currentMilestoneTasks()[0],
      assignedSupervisorId: undefined,
      assigneeName: 'Assigned Staff',
    };

    const resolvedName = component.resolveAssigneeDisplayName(task);
    expect(resolvedName).not.toBe('Assigned Staff');

    component.openStaffProfile(task);
    fixture.detectChanges();

    const profile = component.activeStaffProfile();
    expect(profile?.email).toBeTruthy();
    expect(profile?.phone).toBeTruthy();
    expect(profile?.fullName).toBe(resolvedName);
  });
});
