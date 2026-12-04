import { MOCK_MILESTONES, MOCK_PROJECTS_LIST, MOCK_TASKS } from '../../../../../testing/fixtures/active-project.fixture';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { StaffService } from '../../../staff/services/staff.service';
import { SEEDED_STAFF_ASSIGNMENTS, SEEDED_SUPERVISORS } from '../../../../../testing/fixtures/staff.fixture';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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
      providers: [AuthContextService],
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

  it('should run AI visual pre-check and record assessment', () => {
    const taskId = 'task-002';
    expect(component.aiAssessments()[taskId]).toBeUndefined();

    component.runAiVisualCheck(taskId);

    const assessment = component.aiAssessments()[taskId];
    expect(assessment).toBeDefined();
    expect(assessment.readinessScore).toBe(88);
    expect(assessment.checks.length).toBe(4);
    expect(assessment.disclaimer).toContain('Advisory AI Visual Pre-Check');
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
});
