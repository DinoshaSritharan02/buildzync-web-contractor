import { CommonModule } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { StaffService } from '../../../staff/services/staff.service';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { MOCK_MILESTONES, MOCK_TASKS } from '../../../../shared/fixtures/active-project.fixture';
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
  ],
  templateUrl: './wbs-planning-tab.html',
  styleUrls: ['./wbs-planning-tab.scss'],
})
export class WbsPlanningTabComponent {
  public readonly auth = inject(AuthContextService);
  private readonly staffService = inject(StaffService);

  public readonly projectId = input<string>('proj-active-001');

  public readonly milestones = signal<Milestone[]>(MOCK_MILESTONES);
  public readonly tasks = signal<ProjectTask[]>(MOCK_TASKS);
  public readonly selectedMilestoneId = signal<string>(MOCK_MILESTONES[0]?.id || 'ms-001');

  public readonly showAddMilestone = signal<boolean>(false);
  public readonly showAddTask = signal<boolean>(false);
  public readonly showRectificationModal = signal<boolean>(false);
  public readonly previewPhoto = signal<string | null>(null);

  // Available staff supervisors for task assignment
  public readonly availableSupervisors = computed(() => {
    const list = this.staffService.supervisors();
    if (!list || list.length === 0) {
      return [
        { id: 'usr-sup-001', name: 'Sunil Silva (Site Supervisor)' },
        { id: 'usr-sup-002', name: 'K. Ruwan Kumara (Site Supervisor)' },
        { id: 'usr-sup-003', name: 'Tharindu Silva (Site Supervisor)' },
      ];
    }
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
  public newTaskAssignee = 'Sunil Silva (Site Supervisor)';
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
    this.rectTaskTitle = `Rectification: Fix ${task.title}`;
    this.rectTaskInstruction = task.ownerIssueNote || 'Remedy alignment according to structural specs.';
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
      description: `Dispatched to Site Supervisor to resolve Owner issue: ${parent.ownerIssueNote}`,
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
      stageMatch: 'Aligned with Superstructure Specs',
      checks: [
        { label: 'Structural Dimensions', pass: true, detail: 'Column verticality and lintel levels verified within ±3mm.' },
        { label: 'Material Finish & Mortar', pass: true, detail: 'Uniform 1:4 cement-sand mortar jointing observed.' },
        { label: 'MEP Conduits Clearance', pass: true, detail: 'PVC conduits embedded without cutting main structural rebar.' },
        { label: 'Safety & Debris Cleared', pass: false, detail: 'Scaffolding toe-boards missing on north elevation edge.' },
      ],
      suggestedNote: 'Remedy scaffolding toe-boards on north elevation before casting slab.',
      disclaimer: 'Advisory AI Visual Pre-Check only. Does not replace statutory engineering inspection or PM sign-off.',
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
