import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { StaffService } from '../../../staff/services/staff.service';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Milestone, ProjectTask } from '../../../../shared/models/project.model';

export interface VisualCheckItem {
  label: string;
  pass: boolean;
  detail: string;
}

export interface AiVisualAssessment {
  readinessScore: number;
  stageMatch: string;
  checks: VisualCheckItem[];
  suggestedNote?: string;
  disclaimer: string;
}

@Component({
  selector: 'app-wbs-planning-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    TranslatePipe,
  ],
  templateUrl: './wbs-planning-tab.html',
  styleUrls: ['./wbs-planning-tab.scss'],
})
export class WbsPlanningTabComponent {
  public readonly auth = inject(AuthContextService);
  private readonly staffService = inject(StaffService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly i18n = inject(I18nService);

  public readonly projectId = input<string>('proj-active-001');

  public readonly milestones = this.projectsService.milestones;
  public readonly tasks = this.projectsService.tasks;
  public readonly selectedMilestoneId = signal<string>('');

  constructor() {
    effect(() => {
      const list = this.milestones();
      if (!this.selectedMilestoneId() && list.length > 0) {
        this.selectedMilestoneId.set(list[0].id);
      }
    });
  }

  public readonly showAddMilestone = signal<boolean>(false);
  public readonly showAddTask = signal<boolean>(false);
  public readonly showRectificationModal = signal<boolean>(false);
  public readonly previewPhoto = signal<string | null>(null);

  // Available staff supervisors for task assignment
  public readonly availableSupervisors = computed(() => {
    const list = this.staffService.supervisors();
    return list.map((s) => ({
      id: s.id,
      name: `${s.fullName} (Site Supervisor)`,
      email: s.email,
      status: s.accountStatus,
    }));
  });

  // Form inputs
  public newMsTitle = '';
  public newMsPhase = 'Superstructure';
  public newMsDate = '';

  public newTaskTitle = '';
  public newTaskDesc = '';
  public newTaskAssignee = '';
  public newTaskDueDate = '';
  public newTaskInstruction = '';

  public activeRectificationTask = signal<ProjectTask | null>(null);
  public rectTaskTitle = '';
  public rectTaskInstruction = '';

  // AI Visual Pre-Check state
  public readonly aiAssessments = signal<Record<string, AiVisualAssessment>>({});

  public readonly isPm = computed(() => this.auth.isPM());
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());

  public readonly selectedMilestone = computed(() => {
    return (
      this.milestones().find((m) => m.id === this.selectedMilestoneId()) ??
      this.milestones()[0]
    );
  });

  public readonly currentMilestoneTasks = computed(() => {
    const msId = this.selectedMilestoneId();
    return this.tasks().filter((t) => t.milestoneId === msId);
  });

  public selectMilestone(id: string): void {
    this.selectedMilestoneId.set(id);
    this.showAddTask.set(false);
  }

  public createMilestone(): void {
    const title = this.newMsTitle.trim();
    if (!title) return;

    const newMs: Milestone = {
      id: `ms-${Date.now().toString().slice(-4)}`,
      projectId: this.projectId(),
      title,
      orderIndex: this.milestones().length + 1,
      phaseName: this.newMsPhase,
      targetCompletionDate: this.newMsDate || '2026-09-30',
      percentComplete: 0,
      status: 'Pending',
      tasks: [],
    };

    this.milestones.update((list) => [...list, newMs]);
    this.selectedMilestoneId.set(newMs.id);
    this.newMsTitle = '';
    this.newMsDate = '';
    this.showAddMilestone.set(false);
  }

  public createChildTask(): void {
    const title = this.newTaskTitle.trim();
    if (!title) return;

    const matchedSup = this.availableSupervisors().find(
      (s) => s.name === this.newTaskAssignee || s.id === this.newTaskAssignee
    );
    const assignedSupervisorId = matchedSup ? matchedSup.id : 'usr-sup-001';
    const assigneeName = matchedSup ? matchedSup.name : this.newTaskAssignee;

    const newTask: ProjectTask = {
      id: `task-${Date.now().toString().slice(-4)}`,
      projectId: this.projectId(),
      milestoneId: this.selectedMilestoneId(),
      title,
      description: this.newTaskDesc.trim() || title,
      reportedPercentage: 0,
      publishedPercentage: 0,
      acceptedPercentage: 0,
      status: 'NotStarted',
      assignedSupervisorId,
      assigneeName,
      dueDate: this.newTaskDueDate || '2026-06-30',
      instructionText: this.newTaskInstruction.trim(),
      publishedToOwner: false,
    };

    this.tasks.update((list) => [...list, newTask]);
    this.newTaskTitle = '';
    this.newTaskDesc = '';
    this.newTaskInstruction = '';
    this.showAddTask.set(false);
  }

  public publishTaskToOwner(taskId: string): void {
    this.tasks.update((list) =>
      list.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            publishedPercentage: t.reportedPercentage,
            publishedToOwner: true,
            status: t.reportedPercentage === 100 ? 'Published' : t.status,
          };
        }
        return t;
      }),
    );
  }

  public returnTaskForCorrection(taskId: string): void {
    this.tasks.update((list) =>
      list.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'InProgress',
            publishedPercentage: Math.max(0, t.publishedPercentage - 20),
          };
        }
        return t;
      }),
    );
  }

  public openRectification(task: ProjectTask): void {
    this.activeRectificationTask.set(task);
    this.rectTaskTitle = this.i18n.t('wbs.rectTitlePrefix', { title: task.title });
    this.rectTaskInstruction = task.ownerIssueNote || this.i18n.t('wbs.rectDefaultInstruction');
    this.showRectificationModal.set(true);
  }

  public submitRectificationTask(): void {
    const parent = this.activeRectificationTask();
    if (!parent) return;

    const rectTask: ProjectTask = {
      id: `rect-${Date.now().toString().slice(-4)}`,
      projectId: this.projectId(),
      milestoneId: parent.milestoneId,
      title: this.rectTaskTitle,
      description: this.i18n.t('wbs.rectDescPrefix', { issue: parent.ownerIssueNote ?? '' }),
      reportedPercentage: 0,
      publishedPercentage: 0,
      acceptedPercentage: 0,
      status: 'InProgress',
      assignedSupervisorId: parent.assignedSupervisorId,
      assigneeName: parent.assigneeName,
      dueDate: parent.dueDate,
      instructionText: this.rectTaskInstruction,
      isRectificationTask: true,
      parentTaskId: parent.id,
      publishedToOwner: false,
    };

    // Add rectification child task and update parent task
    this.tasks.update((list) => [
      ...list.map((t) => (t.id === parent.id ? { ...t, status: 'InProgress' as const } : t)),
      rectTask,
    ]);

    this.showRectificationModal.set(false);
    this.activeRectificationTask.set(null);
  }

  public runAiVisualCheck(taskId: string): void {
    const assessment: AiVisualAssessment = {
      readinessScore: 88,
      stageMatch: this.i18n.t('wbs.aiStageMatchText'),
      checks: [
        { label: this.i18n.t('wbs.aiCheck1Lbl'), pass: true, detail: this.i18n.t('wbs.aiCheck1Detail') },
        { label: this.i18n.t('wbs.aiCheck2Lbl'), pass: true, detail: this.i18n.t('wbs.aiCheck2Detail') },
        { label: this.i18n.t('wbs.aiCheck3Lbl'), pass: true, detail: this.i18n.t('wbs.aiCheck3Detail') },
        { label: this.i18n.t('wbs.aiCheck4Lbl'), pass: false, detail: this.i18n.t('wbs.aiCheck4Detail') },
      ],
      suggestedNote: this.i18n.t('wbs.aiSuggestedNote'),
      disclaimer: this.i18n.t('wbs.aiDisclaimer'),
    };

    this.aiAssessments.update((current) => ({
      ...current,
      [taskId]: assessment,
    }));
  }

  public openLightbox(url: string): void {
    this.previewPhoto.set(url);
  }

  public closeLightbox(): void {
    this.previewPhoto.set(null);
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}
