import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { StaffAssignment, SupervisorAccount } from '../../../staff/models/staff.model';
import { StaffService } from '../../../staff/services/staff.service';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { DualProgressBarComponent } from '../../../../shared/components/svg-charts/dual-progress-bar';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { CommunicationService } from '../../../../shared/services/communication.service';
import { FileStorageService } from '../../../../shared/services/file-storage.service';
import { TaskEvidenceModalComponent } from '../../../supervisor/components/task-evidence-modal/task-evidence-modal';
import { SupervisorOperationsService } from '../../../supervisor/services/supervisor-operations.service';
import { ChatMessage } from '../../../../shared/models/communication.model';
import { Milestone, ProjectTask, TaskEvidenceDocument } from '../../../../shared/models/project.model';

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

export interface StaffProfileView {
  fullName: string;
  roleLabel: string;
  avatarUrl?: string;
  email?: string;
  phone?: string;
  accountStatus?: string;
  packageScope?: string;
  canAttestReceipt?: boolean;
  assignedSitesCount?: number;
  lastLoginAt?: string | null;
  invitedAt?: string;
  taskTitle: string;
  taskDueDate: string;
}

@Component({
  selector: 'app-wbs-planning-tab',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    DualProgressBarComponent,
    TaskEvidenceModalComponent,
    TranslatePipe,
  ],
  templateUrl: './wbs-planning-tab.html',
  styleUrls: ['./wbs-planning-tab.scss'],
})
export class WbsPlanningTabComponent {
  public readonly auth = inject(AuthContextService);
  private readonly staffService = inject(StaffService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly opsService = inject(SupervisorOperationsService);
  private readonly fileStorage = inject(FileStorageService, { optional: true });
  public readonly comms = inject(CommunicationService);
  private readonly i18n = inject(I18nService);

  public readonly projectId = input<string>('proj-active-001');

  public readonly milestones = this.projectsService.milestones;
  public readonly tasks = this.projectsService.tasks;
  public readonly projectsError = this.projectsService.error;
  public readonly selectedMilestoneId = signal<string>('');

  private directoryLoadAttempted = false;
  public readonly staffLoading = this.staffService.loading;

  constructor() {
    effect(() => {
      if (
        !this.directoryLoadAttempted &&
        this.staffService.isHttpBacked &&
        this.auth.isPM() &&
        this.staffService.supervisors().length === 0 &&
        !this.staffService.loading()
      ) {
        this.directoryLoadAttempted = true;
        void this.staffService.loadDirectory();
      }
    });
    effect(() => {
      const list = this.milestones();
      if (!this.selectedMilestoneId() && list.length > 0) {
        this.selectedMilestoneId.set(list[0].id);
      }
      const sups = this.availableSupervisors();
      const currentUserId = this.auth.currentUser()?.id;
      const activeSiteSup = sups.find((s) => s.status === 'Active' && s.id !== currentUserId);
      const needsReset =
        !this.newTaskAssignee ||
        !sups.some((s) => s.id === this.newTaskAssignee) ||
        (this.newTaskAssignee === currentUserId && !!activeSiteSup);
      if (sups.length > 0 && needsReset) {
        this.newTaskAssignee = (activeSiteSup ?? sups[0]).id;
      }
    });
  }

  public readonly showAddMilestone = signal<boolean>(false);
  public readonly showAddTask = signal<boolean>(false);
  public readonly editingMilestoneId = signal<string | null>(null);
  public readonly editingTaskId = signal<string | null>(null);
  public readonly openMilestoneChat = signal<boolean>(false);
  public readonly openChatTaskId = signal<string | null>(null);
  public milestoneChatDraft = '';
  public taskChatDraft = '';
  public readonly showRectificationModal = signal<boolean>(false);
  public readonly returnModalTask = signal<ProjectTask | null>(null);
  public returnReasonDraft = '';
  public readonly inspectModalTaskId = signal<string | null>(null);
  public readonly evidenceUploadTask = signal<ProjectTask | null>(null);
  public readonly selectedInspectPhoto = signal<string | null>(null);
  public readonly activeInspectTask = computed<ProjectTask | null>(() => {
    const id = this.inspectModalTaskId();
    return id ? (this.tasks().find((t) => t.id === id) ?? null) : null;
  });
  public readonly staffProfileTask = signal<ProjectTask | null>(null);
  public readonly activeStaffProfile = computed<StaffProfileView | null>(() => {
    const task = this.staffProfileTask();
    if (!task) return null;
    const sup = this.resolveSupervisorForTask(task);
    const assignment: StaffAssignment | undefined = this.staffService.assignments().find(
      (a) =>
        a.projectId === this.projectId() &&
        (a.userId === sup?.userId || a.userId === sup?.id || a.userId === task.assignedSupervisorId),
    );
    if (sup) {
      return {
        fullName: sup.fullName,
        roleLabel: sup.role === 'SiteEngineer' ? 'Site Engineer' : 'Site Supervisor',
        avatarUrl: sup.avatarUrl || task.assigneeAvatarUrl,
        email: sup.email || task.assigneeEmail,
        phone: sup.phone || task.assigneePhone,
        accountStatus: sup.accountStatus || task.assigneeStatus,
        packageScope: assignment?.packageScope || 'Full Site Execution',
        canAttestReceipt: assignment?.canAttestReceipt,
        assignedSitesCount: sup.assignedProjectIds?.length ?? 1,
        lastLoginAt: sup.lastLoginAt ?? task.assigneeLastLoginAt,
        invitedAt: sup.invitedAt,
        taskTitle: task.title,
        taskDueDate: task.dueDate,
      };
    }
    if (task.assigneeEmail || task.assigneePhone || task.assigneeAvatarUrl) {
      return {
        fullName: this.resolveAssigneeDisplayName(task),
        roleLabel:
          task.assigneeRole === 'SiteEngineer'
            ? 'Site Engineer'
            : task.assigneeRole === 'ContractorPM' || task.assigneeRole === 'ContractorPm'
              ? 'Contractor PM'
              : 'Site Supervisor',
        avatarUrl: task.assigneeAvatarUrl,
        email: task.assigneeEmail,
        phone: task.assigneePhone,
        accountStatus: task.assigneeStatus || 'Active',
        packageScope: assignment?.packageScope,
        canAttestReceipt: assignment?.canAttestReceipt,
        lastLoginAt: task.assigneeLastLoginAt,
        taskTitle: task.title,
        taskDueDate: task.dueDate,
      };
    }
    const me = this.auth.currentUser();
    if (me && task.assignedSupervisorId && task.assignedSupervisorId === me.id) {
      return {
        fullName: me.fullName || this.resolveAssigneeDisplayName(task),
        roleLabel: me.role || 'Contractor PM',
        email: me.email,
        accountStatus: 'Active',
        taskTitle: task.title,
        taskDueDate: task.dueDate,
      };
    }
    return {
      fullName: this.resolveAssigneeDisplayName(task),
      roleLabel: 'Assigned Site Staff',
      packageScope: assignment?.packageScope,
      canAttestReceipt: assignment?.canAttestReceipt,
      taskTitle: task.title,
      taskDueDate: task.dueDate,
    };
  });
  public readonly activeChatTask = computed<ProjectTask | null>(() => {
    const id = this.openChatTaskId();
    return id ? (this.tasks().find((t) => t.id === id) ?? null) : null;
  });
  public readonly previewPhoto = signal<string | null>(null);
  public readonly evidenceDocError = signal<string | null>(null);
  public readonly aiLoadingTaskId = signal<string | null>(null);
  public readonly aiErrorByTask = signal<Record<string, string>>({});

  // Available staff supervisors for task assignment (aligned with Web Contractor prototype)
  public readonly availableSupervisors = computed(() => {
    const list = this.staffService
      .supervisors()
      .filter((s) => s.accountStatus !== 'Revoked' && s.accountStatus !== 'Disabled')
      .map((s) => {
        const roleLabel = s.role || 'SiteSupervisor';
        const pendingTag = s.accountStatus === 'InvitationPending' ? ' · Pending Invite' : '';
        return {
          id: s.userId || s.id,
          name: `${s.fullName} (${roleLabel}${pendingTag})`,
          email: s.email,
          status: s.accountStatus,
        };
      })
      .sort((a, b) => (a.status === 'Active' ? 0 : 1) - (b.status === 'Active' ? 0 : 1));

    const currentUser = this.auth.currentUser();
    if (currentUser && !list.some((s) => s.id === currentUser.id)) {
      list.push({
        id: currentUser.id,
        name: `${currentUser.fullName || 'Contractor PM'} (ContractorPM — Self)`,
        email: currentUser.email,
        status: 'Active',
      });
    }

    return list;
  });

  public readonly hasInvitedSupervisors = computed(() =>
    this.staffService
      .supervisors()
      .some((s) => s.accountStatus !== 'Revoked' && s.accountStatus !== 'Disabled'),
  );

  // Form inputs
  public newMsTitle = '';
  public newMsPhase = 'Superstructure';
  public newMsDate = '';

  public editMsTitle = '';
  public editMsPhase = 'Superstructure';
  public editMsDate = '';

  public newTaskTitle = '';
  public newTaskDesc = '';
  public newTaskAssignee = '';
  public newTaskDueDate = '';
  public newTaskInstruction = '';

  public editTaskTitle = '';
  public editTaskDesc = '';
  public editTaskAssignee = '';
  public editTaskDueDate = '';

  public activeRectificationTask = signal<ProjectTask | null>(null);
  public rectTaskTitle = '';
  public rectTaskInstruction = '';

  // AI Visual Pre-Check state (hydrated once from persisted backend task assessments)
  public readonly aiAssessments = signal<Record<string, AiVisualAssessment>>({});

  private readonly hydrateAiAssessmentsEffect = effect(() => {
    const loadedTasks = this.tasks();
    const current = untracked(() => this.aiAssessments());
    const updates: Record<string, AiVisualAssessment> = {};
    for (const t of loadedTasks) {
      if (t.aiVisualCheck && !current[t.id]) {
        updates[t.id] = {
          readinessScore: t.aiVisualCheck.readinessScore,
          stageMatch: t.aiVisualCheck.stageContextAlignment || t.aiVisualCheck.summary,
          checks: (t.aiVisualCheck.checkItems ?? []).map((item) => ({
            label: item.category,
            pass: item.passed,
            detail: item.observation,
          })),
          suggestedNote: t.aiVisualCheck.summary,
          disclaimer: t.aiVisualCheck.disclaimer,
        };
      }
    }
    if (Object.keys(updates).length > 0) {
      this.aiAssessments.update((prev) => ({ ...updates, ...prev }));
    }
  });

  public readonly isPm = computed(() => this.auth.isPM());
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());

  public readonly selectedMilestone = computed(() => {
    return (
      this.milestones().find((m) => m.id === this.selectedMilestoneId()) ??
      this.milestones()[0]
    );
  });

  public readonly taskFilter = signal<'ALL' | 'NEEDS_REVIEW' | 'PUBLISHED' | 'ISSUES'>('ALL');

  public readonly totalTasksCount = computed(() => this.tasks().length);

  public readonly publishedTasksCount = computed(
    () => this.tasks().filter((t) => t.publishedToOwner).length,
  );

  public readonly pendingReviewCount = computed(
    () =>
      this.tasks().filter(
        (t) =>
          !t.publishedToOwner &&
          (t.status === 'ReportedComplete' || (t.evidencePhotos && t.evidencePhotos.length > 0)),
      ).length,
  );

  public readonly currentMilestoneTasks = computed(() => {
    const msId = this.selectedMilestoneId();
    const list = this.tasks().filter((t) => t.milestoneId === msId);
    const filter = this.taskFilter();
    if (filter === 'NEEDS_REVIEW') {
      return list.filter(
        (t) =>
          !t.publishedToOwner &&
          (t.status === 'ReportedComplete' || (t.evidencePhotos && t.evidencePhotos.length > 0)),
      );
    }
    if (filter === 'PUBLISHED') {
      return list.filter((t) => !!t.publishedToOwner);
    }
    if (filter === 'ISSUES') {
      return list.filter(
        (t) => !!t.ownerIssueNote || t.status === 'Flagged' || t.status === 'FlaggedIssue' || t.status === 'Blocked',
      );
    }
    return list;
  });

  public selectMilestone(id: string): void {
    this.selectedMilestoneId.set(id);
    this.taskFilter.set('ALL');
    this.showAddTask.set(false);
    this.editingMilestoneId.set(null);
    this.editingTaskId.set(null);
    this.openChatTaskId.set(null);
  }

  public isTaskPending(task: ProjectTask): boolean {
    return (
      (task.status === 'NotStarted' || task.status === 'Pending') &&
      (task.reportedPercentage ?? 0) === 0 &&
      (task.publishedPercentage ?? 0) === 0 &&
      (task.acceptedPercentage ?? 0) === 0 &&
      !task.publishedToOwner &&
      !task.acknowledgedAt &&
      (!task.evidencePhotos || task.evidencePhotos.length === 0)
    );
  }

  public canEditMilestone(ms: Milestone): boolean {
    if (!this.isPm()) return false;
    const isPending = ms.status === 'Pending' || ms.status === 'Planned';
    if (!isPending || (ms.percentComplete ?? 0) > 0) return false;
    const msTasks = this.tasks().filter((t) => t.milestoneId === ms.id);
    return !msTasks.some((t) => !this.isTaskPending(t));
  }

  public canEditTask(task: ProjectTask): boolean {
    return this.isPm() && this.isTaskPending(task);
  }

  public openEditMilestone(ms: Milestone): void {
    if (!this.canEditMilestone(ms)) return;
    this.showAddMilestone.set(false);
    this.editingMilestoneId.set(ms.id);
    this.editMsTitle = ms.title;
    this.editMsPhase = ms.phaseName || 'Superstructure';
    this.editMsDate = ms.targetCompletionDate || '';
  }

  public cancelEditMilestone(): void {
    this.editingMilestoneId.set(null);
  }

  public saveMilestoneEdit(ms: Milestone): void {
    if (!this.canEditMilestone(ms)) {
      this.editingMilestoneId.set(null);
      return;
    }
    const title = this.editMsTitle.trim();
    if (!title) return;
    this.projectsService.updateMilestone(this.projectId(), ms.id, {
      title,
      phaseName: this.editMsPhase,
      targetCompletionDate: this.editMsDate || ms.targetCompletionDate,
    });
    this.editingMilestoneId.set(null);
  }

  public openEditTask(task: ProjectTask): void {
    if (!this.canEditTask(task)) return;
    this.showAddTask.set(false);
    this.editingTaskId.set(task.id);
    this.editTaskTitle = task.title;
    this.editTaskDesc = task.description || '';
    this.editTaskAssignee =
      task.assignedSupervisorId ||
      this.availableSupervisors().find((s) => s.name === task.assigneeName)?.id ||
      '';
    this.editTaskDueDate = task.dueDate || '';
  }

  public cancelEditTask(): void {
    this.editingTaskId.set(null);
  }

  public saveTaskEdit(task: ProjectTask): void {
    if (!this.canEditTask(task)) {
      this.editingTaskId.set(null);
      return;
    }
    const title = this.editTaskTitle.trim();
    if (!title) return;
    const matchedSup = this.availableSupervisors().find(
      (s) => s.id === this.editTaskAssignee || s.name === this.editTaskAssignee,
    );
    this.projectsService.updateChildTask(this.projectId(), task.id, {
      title,
      description: this.editTaskDesc.trim() || title,
      assignedSupervisorId: matchedSup?.id ?? (this.editTaskAssignee || task.assignedSupervisorId),
      assigneeName: matchedSup?.name ?? task.assigneeName,
      dueDate: this.editTaskDueDate || task.dueDate,
    });
    this.editingTaskId.set(null);
  }

  public toggleMilestoneChat(): void {
    this.openMilestoneChat.update((v) => !v);
    if (this.openMilestoneChat()) {
      this.openChatTaskId.set(null);
    }
  }

  public closeMilestoneChat(): void {
    this.openMilestoneChat.set(false);
  }

  public toggleTaskChat(taskId: string): void {
    this.openChatTaskId.update((cur) => (cur === taskId ? null : taskId));
    if (this.openChatTaskId()) {
      this.openMilestoneChat.set(false);
    }
    this.taskChatDraft = '';
  }

  public openStaffProfile(task: ProjectTask): void {
    this.staffProfileTask.set(task);
    if (
      this.staffService.isHttpBacked &&
      this.auth.isPM() &&
      this.staffService.supervisors().length === 0 &&
      !this.staffService.loading()
    ) {
      void this.staffService.loadDirectory();
    }
  }

  public closeStaffProfile(): void {
    this.staffProfileTask.set(null);
  }

  public resolveSupervisorForTask(task: ProjectTask): SupervisorAccount | undefined {
    const list = this.staffService.supervisors();
    if (task.assignedSupervisorId) {
      const byId = list.find(
        (s) => s.id === task.assignedSupervisorId || s.userId === task.assignedSupervisorId,
      );
      if (byId) return byId;
    }
    const rawName = (task.assigneeName || task.completedByName || '').trim();
    if (rawName && rawName.toLowerCase() !== 'assigned staff' && rawName.toLowerCase() !== 'unassigned') {
      const normalized = rawName.split('(')[0].trim().toLowerCase();
      const byName = list.find((s) => s.fullName.trim().toLowerCase() === normalized);
      if (byName) return byName;
    }

    // Fallback: match active staff assigned to this project when task has generic "Assigned Staff" or null ID
    const projId = this.projectId();
    const projectAssignment = this.staffService
      .assignments()
      .find((a) => a.projectId === projId && a.status === 'Active');
    if (projectAssignment) {
      const byAssign = list.find(
        (s) => s.userId === projectAssignment.userId || s.id === projectAssignment.userId,
      );
      if (byAssign) return byAssign;
    }

    const byProject =
      list.find((s) => s.assignedProjectIds.includes(projId) && s.accountStatus === 'Active') ??
      list.find((s) => s.assignedProjectIds.includes(projId));
    if (byProject) return byProject;

    const activeList = list.filter((s) => s.accountStatus === 'Active');
    return activeList.length === 1 ? activeList[0] : list.length === 1 ? list[0] : undefined;
  }

  public resolveAssigneeDisplayName(task: ProjectTask): string {
    const raw = (task.assigneeName || '').trim();
    if (raw && raw.toLowerCase() !== 'assigned staff') {
      return raw;
    }
    const sup = this.resolveSupervisorForTask(task);
    return sup?.fullName || raw || 'Assigned Staff';
  }

  public closeTaskChat(): void {
    this.openChatTaskId.set(null);
  }

  public getMilestoneChatMessages(ms: Milestone): ChatMessage[] {
    if (!this.isPm()) return [];
    const tag = `[${ms.title.toLowerCase()}]`;
    const altTag = `[milestone: ${ms.title.toLowerCase()}]`;
    return this.comms
      .getProjectMessages(this.projectId(), 'OwnerContractor')
      .filter((m) => {
        const lower = (m.text || '').toLowerCase();
        return (
          lower.includes(tag) ||
          lower.includes(altTag) ||
          lower.includes(ms.title.toLowerCase()) ||
          (m.senderRole === 'ProjectOwner' && !lower.startsWith('['))
        );
      });
  }

  public getTaskChatMessages(task: ProjectTask): ChatMessage[] {
    if (!this.isPm()) return [];
    const lowerTitle = task.title.toLowerCase();
    return this.comms
      .getProjectMessages(this.projectId(), 'OwnerContractor')
      .filter((m) => (m.text || '').toLowerCase().includes(lowerTitle));
  }

  public sendMilestoneChatMessage(ms: Milestone): void {
    const trimmed = this.milestoneChatDraft.trim();
    if (!trimmed || !this.isPm()) return;
    const payload = `[${ms.title}] ${trimmed}`;
    const res = this.comms.sendMessage({
      projectId: this.projectId(),
      channel: 'OwnerContractor',
      text: payload,
    });
    if (res.ok) {
      this.milestoneChatDraft = '';
    }
  }

  public sendTaskChatMessage(task: ProjectTask, ms?: Milestone): void {
    const trimmed = this.taskChatDraft.trim();
    if (!trimmed || !this.isPm()) return;
    const prefix = ms ? `[${ms.title} · ${task.title}]` : `[${task.title}]`;
    const res = this.comms.sendMessage({
      projectId: this.projectId(),
      channel: 'OwnerContractor',
      text: `${prefix} ${trimmed}`,
    });
    if (res.ok) {
      this.taskChatDraft = '';
    }
  }

  public formatChatTime(iso: string): string {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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

    this.projectsService.createMilestone(this.projectId(), newMs);
    this.selectedMilestoneId.set(newMs.id);
    this.newMsTitle = '';
    this.newMsDate = '';
    this.showAddMilestone.set(false);
  }

  public createChildTask(): void {
    const title = this.newTaskTitle.trim();
    if (!title) return;

    const matchedSup = this.availableSupervisors().find(
      (s) => s.id === this.newTaskAssignee || s.name === this.newTaskAssignee,
    );
    const fallbackSup = this.availableSupervisors()[0];
    const assignedSupervisorId = matchedSup?.id ?? fallbackSup?.id ?? this.auth.currentUser()?.id ?? '';
    const assigneeName = matchedSup?.name ?? fallbackSup?.name ?? this.newTaskAssignee;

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

    this.projectsService.createChildTask(this.projectId(), newTask);
    this.newTaskTitle = '';
    this.newTaskDesc = '';
    this.newTaskInstruction = '';
    this.showAddTask.set(false);
  }

  public publishTaskToOwner(taskId: string): void {
    this.projectsService.publishTaskToOwner(this.projectId(), taskId);
  }

  public returnTaskForCorrection(taskId: string, reason?: string): void {
    this.projectsService.returnTaskForCorrection(
      this.projectId(),
      taskId,
      reason || 'Returned by PM for site rework',
    );
  }

  public openReturnModal(task: ProjectTask): void {
    this.returnModalTask.set(task);
    this.returnReasonDraft = task.pmReturnReason || '';
  }

  public confirmReturnForCorrection(): void {
    const t = this.returnModalTask();
    if (!t || !this.returnReasonDraft.trim()) return;
    this.returnTaskForCorrection(t.id, this.returnReasonDraft.trim());
    this.returnModalTask.set(null);
    this.returnReasonDraft = '';
  }

  public getMilestoneAcceptedPct(ms: Milestone): number {
    const msTasks = this.tasks().filter((t) => t.milestoneId === ms.id);
    if (ms.status === 'QualityAccepted') return 100;
    if (msTasks.length === 0) return 0;
    const sum = msTasks.reduce((acc, t) => acc + (t.status === 'Accepted' ? 100 : (t.acceptedPercentage ?? 0)), 0);
    return Math.round(sum / msTasks.length);
  }

  public getLinkedRectificationTask(parentTaskId: string): ProjectTask | undefined {
    return this.tasks().find((t) => t.parentTaskId === parentTaskId && t.isRectificationTask);
  }

  public getWorkflowStageIndex(task: ProjectTask): number {
    if (task.status === 'Accepted' || task.acceptedPercentage >= 100) return 5;
    if (task.status === 'Flagged' || task.status === 'FlaggedIssue' || !!task.ownerIssueNote) return 4;
    if (task.publishedToOwner) return 4;
    if (task.status === 'ReportedComplete' || (task.evidencePhotos && task.evidencePhotos.length > 0)) return 3;
    if (task.status === 'InProgress' || !!task.acknowledgedAt) return 2;
    return 1;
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
    this.projectsService.dispatchRectificationTask(this.projectId(), parent.id, rectTask);

    this.showRectificationModal.set(false);
    this.activeRectificationTask.set(null);
  }

  public runAiVisualCheck(taskId: string): void {
    const task = this.tasks().find((t) => t.id === taskId);
    if (this.aiAssessments()[taskId] || task?.aiVisualCheck || this.aiLoadingTaskId() === taskId) {
      return;
    }

    const ms = this.selectedMilestone();

    if (this.projectsService.isFixturesOnlyMode() || !this.auth.isAuthenticated()) {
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
      this.aiAssessments.update((current) => ({ ...current, [taskId]: assessment }));
      this.projectsService.recordTaskVisualPrecheck(taskId, {
        readinessScore: assessment.readinessScore,
        summary: assessment.suggestedNote ?? '',
        stageContextAlignment: assessment.stageMatch,
        checkItems: assessment.checks.map((c) => ({ category: c.label, observation: c.detail, passed: c.pass })),
        disclaimer: assessment.disclaimer,
      });
      return;
    }

    const milestoneId = task?.milestoneId || ms?.id;
    if (!milestoneId) return;

    this.aiLoadingTaskId.set(taskId);
    this.aiErrorByTask.update((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });

    this.projectsService
      .runMilestoneVisualPrecheck(
        this.projectId(),
        milestoneId,
        `${ms?.phaseName || ms?.title || ''} — ${task?.title || ''}`,
        task?.evidencePhotos ?? task?.photoUrls,
        taskId,
      )
      .subscribe((res) => {
        this.aiLoadingTaskId.set(null);
        if (!res) {
          this.aiErrorByTask.update((prev) => ({
            ...prev,
            [taskId]:
              this.projectsService.visualPrecheckError() ||
              'AI Visual Pre-Check service is unavailable right now. Please retry.',
          }));
          return;
        }
        const assessment: AiVisualAssessment = {
          readinessScore: res.readinessScore,
          stageMatch: res.stageContextAlignment || res.summary,
          checks: (res.checkItems ?? []).map((item) => ({
            label: item.category,
            pass: item.passed,
            detail: item.observation,
          })),
          suggestedNote: res.summary,
          disclaimer: res.disclaimer,
        };
        this.aiAssessments.update((current) => ({ ...current, [taskId]: assessment }));
        this.projectsService.recordTaskVisualPrecheck(taskId, res);
      });
  }

  public canUploadSelfEvidence(task: ProjectTask): boolean {
    if (!this.isPm() || task.publishedToOwner) return false;
    const hasEvidence =
      (task.evidencePhotos && task.evidencePhotos.length > 0) ||
      (task.evidenceDocuments && task.evidenceDocuments.length > 0) ||
      task.reportedPercentage >= 100;
    if (hasEvidence) return false;
    const currentUserId = this.auth.currentUser()?.id;
    const hasExternalSupervisor = this.availableSupervisors().some(
      (s) => s.id !== currentUserId && s.status === 'Active',
    );
    return task.assignedSupervisorId === currentUserId || !task.assignedSupervisorId || !hasExternalSupervisor;
  }

  public openPmEvidenceModal(task: ProjectTask): void {
    this.opsService.ensureTaskPresent(task);
    this.evidenceUploadTask.set(task);
  }

  public closePmEvidenceModal(): void {
    this.evidenceUploadTask.set(null);
  }

  public onPmEvidenceSubmitted(updated: ProjectTask): void {
    this.evidenceUploadTask.set(null);
    this.projectsService.tasks.update((list) =>
      list.map((t) => (t.id === updated.id ? updated : t)),
    );
    this.projectsService.loadProjectWorkspace(this.projectId()).subscribe();
  }

  public openInspectModal(task: ProjectTask): void {
    this.inspectModalTaskId.set(task.id);
    this.evidenceDocError.set(null);
    const photos = task.evidencePhotos ?? task.photoUrls ?? [];
    this.selectedInspectPhoto.set(photos[0] ?? null);
  }

  public closeInspectModal(): void {
    this.inspectModalTaskId.set(null);
    this.selectedInspectPhoto.set(null);
    this.evidenceDocError.set(null);
  }

  public formatEvidenceButtonLabel(task: ProjectTask): string {
    const pCount = task.evidencePhotos?.length ?? 0;
    const dCount = task.evidenceDocuments?.length ?? 0;
    if (pCount > 0 && dCount > 0) {
      return `Photos (${pCount}) & Docs (${dCount})`;
    }
    if (dCount > 0) {
      return `Documents (${dCount})`;
    }
    return `View Photos (${pCount})`;
  }

  public getDocExtensionBadge(doc: TaskEvidenceDocument): string {
    const ext = doc.fileName?.split('.').pop()?.trim().toUpperCase();
    return ext && ext.length <= 5 ? ext : 'DOC';
  }

  public async openEvidenceDocument(doc: TaskEvidenceDocument, inline: boolean): Promise<void> {
    this.evidenceDocError.set(null);
    let targetUrl = doc.url;

    const assetId =
      doc.fileAssetId?.trim() ||
      (/\/v1\/files\/([^/?#]+)\/download-url/i.exec(doc.url || '')?.[1] ?? '');

    if (assetId && this.fileStorage?.canUploadOverHttp()) {
      try {
        const res = await this.fileStorage.getDownloadUrl(decodeURIComponent(assetId), inline);
        if (res.downloadUrl) {
          targetUrl = res.downloadUrl;
        }
      } catch (err) {
        this.evidenceDocError.set(
          err instanceof Error ? err.message : 'Unable to resolve document download link.',
        );
        return;
      }
    }

    if (!targetUrl) {
      this.evidenceDocError.set('Document URL is unavailable.');
      return;
    }

    if (inline) {
      window.open(targetUrl, '_blank', 'noopener');
    } else {
      const a = document.createElement('a');
      a.href = targetUrl;
      a.download = doc.fileName || 'evidence-document';
      a.target = '_blank';
      a.rel = 'noopener';
      a.click();
    }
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
