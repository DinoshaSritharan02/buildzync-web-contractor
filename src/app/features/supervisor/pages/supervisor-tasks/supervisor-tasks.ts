import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { UserRole } from '../../../../core/auth/auth.models';
import { formatDateShort } from '../../../../core/formatters';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/translate.pipe';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StateFeedbackComponent } from '../../../../shared/components/state-feedback/state-feedback';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import { ContractorProjectsService } from '../../../../shared/services/contractor-projects.service';
import { Project, ProjectTask } from '../../../../shared/models/project.model';
import { TaskEvidenceModalComponent } from '../../components/task-evidence-modal/task-evidence-modal';
import { SupervisorOperationsService } from '../../services/supervisor-operations.service';

export type TaskFilterStatus =
  | 'ALL'
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'AWAITING_REVIEW'
  | 'RETURNED'
  | 'PUBLISHED'
  | 'BLOCKED'
  | 'COMPLETED';

@Component({
  selector: 'app-supervisor-tasks',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
    TaskEvidenceModalComponent,
    StateFeedbackComponent,
    TranslatePipe,
  ],
  templateUrl: './supervisor-tasks.html',
  styleUrls: ['./supervisor-tasks.scss'],
})
export class SupervisorTasksComponent implements OnInit {
  public readonly auth = inject(AuthContextService);
  public readonly opsService = inject(SupervisorOperationsService);
  private readonly projectsService = inject(ContractorProjectsService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  ngOnInit(): void {
    this.projectsService.loadProjects().subscribe((list) => {
      const assigned = list.filter((p) => this.auth.hasProjectAccess(p.id));
      for (const site of assigned) {
        this.opsService.loadProjectOperations(site.id);
      }
    });
  }

  public readonly tasks = computed(() => this.opsService.tasks());
  public readonly isLoading = computed(
    () => this.projectsService.isLoading() || this.opsService.isLoading(),
  );
  public readonly loadError = computed(
    () => this.projectsService.error() || this.opsService.loadError(),
  );
  public readonly skeletonSlots = [1, 2, 3] as const;

  public retryLoad(): void {
    this.projectsService.loadProjects().subscribe((list) => {
      const assigned = list.filter((p) => this.auth.hasProjectAccess(p.id));
      for (const site of assigned) {
        this.opsService.loadProjectOperations(site.id);
      }
    });
  }
  public readonly selectedSiteId = signal<string>('ALL');
  public readonly selectedStatusFilter = signal<TaskFilterStatus>('ALL');
  public readonly searchQuery = signal<string>('');

  // Blocker Modal state
  public readonly blockerModalOpen = signal<boolean>(false);
  public readonly activeBlockerTaskId = signal<string | null>(null);
  public readonly selectedBlockerCategory = signal<
    'Material Delay' | 'Weather Interruption' | 'Drawing Clarification' | 'Labour Shortage' | 'Safety Concern'
  >('Material Delay');
  public readonly blockerReasonText = signal<string>('');

  // Evidence & Completion Modal State (M5-08)
  public readonly evidenceModalOpen = signal<boolean>(false);
  public readonly activeEvidenceTask = signal<ProjectTask | null>(null);
  public readonly feedbackMessage = signal<string | null>(null);

  // Photo Lightbox State
  public readonly lightboxUrl = signal<string | null>(null);
  public readonly lightboxCaption = signal<string>('');

  // Role and Authorization Computeds
  public readonly isSupervisor = computed(() => this.auth.isSupervisor());
  public readonly currentUser = computed(() => this.auth.currentUser());
  public readonly isSiteEngineer = computed(
    () => this.auth.currentUser()?.role === UserRole.SiteEngineer,
  );
  public readonly canSubmitEvidence = computed(
    () => this.auth.currentUser()?.role === UserRole.SiteSupervisor,
  );

  public readonly assignedSites = computed<Project[]>(() => {
    return this.projectsService.projects().filter((p) => this.auth.hasProjectAccess(p.id));
  });

  public readonly assignedSiteIds = computed<Set<string>>(() => {
    return new Set(this.assignedSites().map((s) => s.id));
  });

  public readonly siteScopedTasks = computed<ProjectTask[]>(() => {
    const validSites = this.assignedSiteIds();
    return this.tasks().filter((t) => validSites.has(t.projectId));
  });

  public readonly filteredTasks = computed<ProjectTask[]>(() => {
    const siteId = this.selectedSiteId();
    const statusFilter = this.selectedStatusFilter();
    const query = this.searchQuery().trim().toLowerCase();

    return this.siteScopedTasks().filter((task) => {
      const matchesSite = siteId === 'ALL' || task.projectId === siteId;

      let matchesStatus = true;
      if (statusFilter === 'NOT_STARTED') {
        matchesStatus = task.status === 'NotStarted';
      } else if (statusFilter === 'IN_PROGRESS') {
        matchesStatus = task.status === 'InProgress' && task.pmReviewStatus !== 'Returned';
      } else if (statusFilter === 'AWAITING_REVIEW') {
        matchesStatus =
          task.pmReviewStatus === 'AwaitingReview' || task.status === 'ReportedComplete';
      } else if (statusFilter === 'RETURNED') {
        matchesStatus = task.pmReviewStatus === 'Returned';
      } else if (statusFilter === 'PUBLISHED') {
        matchesStatus =
          task.publishedToOwner === true ||
          task.status === 'Published' ||
          task.pmReviewStatus === 'Published';
      } else if (statusFilter === 'BLOCKED') {
        matchesStatus = task.status === 'Blocked';
      } else if (statusFilter === 'COMPLETED') {
        matchesStatus =
          task.status === 'Completed' ||
          task.status === 'ReportedComplete' ||
          task.status === 'Published' ||
          task.status === 'Accepted';
      }

      const matchesSearch =
        !query ||
        task.title.toLowerCase().includes(query) ||
        task.id.toLowerCase().includes(query) ||
        (task.blockerReason && task.blockerReason.toLowerCase().includes(query)) ||
        (task.instructionText && task.instructionText.toLowerCase().includes(query));

      return matchesSite && matchesStatus && matchesSearch;
    });
  });

  // Summary Counters
  public readonly totalTasksCount = computed(() => this.siteScopedTasks().length);

  public readonly inProgressCount = computed(
    () =>
      this.siteScopedTasks().filter(
        (t) => t.status === 'InProgress' && t.pmReviewStatus !== 'Returned',
      ).length,
  );

  public readonly awaitingReviewCount = computed(
    () =>
      this.siteScopedTasks().filter(
        (t) => t.pmReviewStatus === 'AwaitingReview' || t.status === 'ReportedComplete',
      ).length,
  );

  public readonly returnedCount = computed(
    () => this.siteScopedTasks().filter((t) => t.pmReviewStatus === 'Returned').length,
  );

  public readonly publishedCount = computed(
    () =>
      this.siteScopedTasks().filter(
        (t) => t.publishedToOwner || t.status === 'Published' || t.status === 'Accepted',
      ).length,
  );

  public readonly blockedCount = computed(
    () => this.siteScopedTasks().filter((t) => t.status === 'Blocked').length,
  );

  public readonly completedCount = computed(
    () =>
      this.siteScopedTasks().filter(
        (t) =>
          t.status === 'Completed' ||
          t.status === 'ReportedComplete' ||
          t.status === 'Published' ||
          t.status === 'Accepted',
      ).length,
  );

  public getSiteName(projectId: string): string {
    const p = this.assignedSites().find((site) => site.id === projectId);
    return p ? p.name : projectId;
  }

  public setStatusFilter(filter: TaskFilterStatus): void {
    this.selectedStatusFilter.set(filter);
  }

  public acknowledgeTask(taskId: string): void {
    const supervisorName = this.auth.currentUser()?.fullName || 'Sunil Silva (Site Supervisor)';
    try {
      this.opsService.acknowledgeTask(taskId, supervisorName);
      this.feedbackMessage.set(this.i18n.t('supTasks.ackFeedback', { id: taskId }));
    } catch (err: any) {
      this.feedbackMessage.set(err.message || this.i18n.t('supTasks.ackError'));
    }
  }

  public openEvidenceModal(task: ProjectTask): void {
    this.activeEvidenceTask.set(task);
    this.evidenceModalOpen.set(true);
  }

  public closeEvidenceModal(): void {
    this.evidenceModalOpen.set(false);
    this.activeEvidenceTask.set(null);
  }

  public onEvidenceSubmitted(updatedTask: ProjectTask): void {
    this.closeEvidenceModal();
    this.feedbackMessage.set(this.i18n.t('supTasks.evidenceFeedback', { id: updatedTask.id }));
  }

  public completeTask(taskId: string): void {
    const task = this.opsService.getTask(taskId);
    if (task) {
      this.openEvidenceModal(task);
    }
  }

  public openBlockerModal(taskId: string): void {
    this.activeBlockerTaskId.set(taskId);
    this.blockerReasonText.set('');
    this.selectedBlockerCategory.set('Material Delay');
    this.blockerModalOpen.set(true);
  }

  public closeBlockerModal(): void {
    this.blockerModalOpen.set(false);
    this.activeBlockerTaskId.set(null);
  }

  public submitBlocker(): void {
    const taskId = this.activeBlockerTaskId();
    const reason = this.blockerReasonText().trim();
    if (!taskId || !reason) return;

    try {
      this.opsService.flagBlocker(taskId, this.selectedBlockerCategory(), reason);
      this.feedbackMessage.set(this.i18n.t('supTasks.blockerFeedback', { id: taskId }));
    } catch (err: any) {
      this.feedbackMessage.set(err.message || this.i18n.t('supTasks.blockerError'));
    }

    this.closeBlockerModal();
  }

  public resolveBlocker(taskId: string): void {
    try {
      this.opsService.resolveBlocker(taskId);
      this.feedbackMessage.set(this.i18n.t('supTasks.resolveFeedback', { id: taskId }));
    } catch (err: any) {
      this.feedbackMessage.set(err.message || this.i18n.t('supTasks.resolveError'));
    }
  }

  public openLightbox(url: string, caption?: string): void {
    this.lightboxUrl.set(url);
    this.lightboxCaption.set(caption || this.i18n.t('supTasks.defaultLightboxCaption'));
  }

  public closeLightbox(): void {
    this.lightboxUrl.set(null);
    this.lightboxCaption.set('');
  }

  public clearFilters(): void {
    this.selectedSiteId.set('ALL');
    this.selectedStatusFilter.set('ALL');
    this.searchQuery.set('');
  }

  public formatDate(iso: string): string {
    return formatDateShort(iso);
  }
}
