import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthContextService } from '../../../../core/auth/auth-context.service';
import { formatDateShort } from '../../../../core/formatters';
import { BzIconComponent } from '../../../../shared/components/bz-icon/bz-icon';
import { StatusBadgeComponent } from '../../../../shared/components/status-badge/status-badge';
import {
  MOCK_PROJECTS_LIST,
  MOCK_TASKS,
} from '../../../../shared/fixtures/active-project.fixture';
import { Project, ProjectTask, TaskStatus } from '../../../../shared/models/project.model';

export type TaskFilterStatus = 'ALL' | 'NOT_STARTED' | 'IN_PROGRESS' | 'BLOCKED' | 'COMPLETED';

@Component({
  selector: 'app-supervisor-tasks',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    BzIconComponent,
    StatusBadgeComponent,
  ],
  templateUrl: './supervisor-tasks.html',
  styleUrls: ['./supervisor-tasks.scss'],
})
export class SupervisorTasksComponent {
  public readonly auth = inject(AuthContextService);
  private readonly router = inject(Router);

  public readonly tasks = signal<ProjectTask[]>(MOCK_TASKS);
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

  public readonly isSupervisor = computed(() => this.auth.isSupervisor());

  public readonly assignedSites = computed<Project[]>(() => {
    return MOCK_PROJECTS_LIST.filter((p) => this.auth.hasProjectAccess(p.id));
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
        matchesStatus = task.status === 'InProgress';
      } else if (statusFilter === 'BLOCKED') {
        matchesStatus = task.status === 'Blocked';
      } else if (statusFilter === 'COMPLETED') {
        matchesStatus = task.status === 'Completed';
      }

      const matchesSearch =
        !query ||
        task.title.toLowerCase().includes(query) ||
        task.id.toLowerCase().includes(query) ||
        (task.blockerReason && task.blockerReason.toLowerCase().includes(query));

      return matchesSite && matchesStatus && matchesSearch;
    });
  });

  // Summary Counters
  public readonly totalTasksCount = computed(() => this.siteScopedTasks().length);

  public readonly inProgressCount = computed(
    () => this.siteScopedTasks().filter((t) => t.status === 'InProgress').length,
  );

  public readonly blockedCount = computed(
    () => this.siteScopedTasks().filter((t) => t.status === 'Blocked').length,
  );

  public readonly completedCount = computed(
    () => this.siteScopedTasks().filter((t) => t.status === 'Completed').length,
  );

  public getSiteName(projectId: string): string {
    const p = this.assignedSites().find((site) => site.id === projectId);
    return p ? p.name : projectId;
  }

  public setStatusFilter(filter: TaskFilterStatus): void {
    this.selectedStatusFilter.set(filter);
  }

  public acknowledgeTask(taskId: string): void {
    this.tasks.update((list) =>
      list.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'InProgress' as const,
            acknowledgedAt: new Date().toISOString(),
          };
        }
        return t;
      }),
    );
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

    this.tasks.update((list) =>
      list.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'Blocked' as const,
            blockerCategory: this.selectedBlockerCategory(),
            blockerReason: reason,
          };
        }
        return t;
      }),
    );

    this.closeBlockerModal();
  }

  public resolveBlocker(taskId: string): void {
    this.tasks.update((list) =>
      list.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'InProgress' as const,
            blockerReason: undefined,
            blockerCategory: undefined,
          };
        }
        return t;
      }),
    );
  }

  public completeTask(taskId: string): void {
    this.tasks.update((list) =>
      list.map((t) => {
        if (t.id === taskId) {
          return {
            ...t,
            status: 'Completed' as const,
          };
        }
        return t;
      }),
    );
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
